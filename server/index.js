'use strict';

// Приём платежей «Кубикус»: Yandex Cloud Function (HTTP).
// action=checkout — создать заказ и параметры формы ЮMoney
// action=status   — узнать, оплачен ли заказ, и получить код активации
// action=notify   — HTTP-уведомление ЮMoney о переводе

const crypto = require('crypto');
const { buildStore } = require('./store');

const DAY_MS = 24 * 60 * 60 * 1000;
const ORDER_TTL_MS = 24 * 60 * 60 * 1000;
const PLAN_LETTER = { basic: 'S', pro: 'M', max: 'A' };
const DEFAULT_PRICES = { basic: 50, pro: 100, max: 150 };
const QUICKPAY_URL = 'https://yoomoney.ru/quickpay/confirm.xml';
const SUBSCRIPTION_MODE_KEY = 'subscriptionMode';
const ADMIN_PASSWORD_HASH_KEY = 'adminPasswordHash';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const env = (name, fallback = '') => String(process.env[name] || fallback).trim();

function prices() {
  const raw = env('PLAN_PRICES');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const out = {};
      for (const id of Object.keys(DEFAULT_PRICES)) {
        const value = Number(parsed[id]);
        out[id] = Number.isFinite(value) && value > 0 ? Math.round(value) : DEFAULT_PRICES[id];
      }
      return out;
    } catch (_) {
      /* некорректный JSON — остаёмся на значениях по умолчанию */
    }
  }
  return { ...DEFAULT_PRICES };
}

function planDays() {
  const value = Number(env('PLAN_DAYS', '7'));
  if (!Number.isFinite(value)) return 7;
  return Math.max(1, Math.min(365, Math.round(value)));
}

function signature(msg) {
  return crypto.createHmac('sha256', env('KUB_SECRET')).update(msg).digest('hex').toUpperCase();
}

// Код зависит только от плана, срока и номера заказа: повторное уведомление
// выдаёт тот же код, поэтому вебхук идемпотентен без транзакций.
function activationCode(plan, days, label) {
  const letter = PLAN_LETTER[plan];
  const nonce = signature(`nonce:${label}`).slice(0, 4);
  const sig = signature(`${letter}${days}${nonce}`).slice(0, 8);
  return `KUB-${letter}${days}-${nonce}-${sig}`;
}

function json(statusCode, payload) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
    body: JSON.stringify(payload),
    isBase64Encoded: false,
  };
}

function okText() {
  return { statusCode: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS }, body: '*ok*', isBase64Encoded: false };
}

function rawBody(event) {
  const body = event.body || '';
  return event.isBase64Encoded ? Buffer.from(body, 'base64').toString('utf8') : String(body);
}

function returnUrl(label) {
  const base = env('RETURN_URL', 'https://dimchik-marta.github.io/kubikus/');
  return `${base}${base.includes('?') ? '&' : '?'}paid=${encodeURIComponent(label)}`;
}

async function checkout(event) {
  const wallet = env('YOOMONEY_WALLET');
  if (!wallet) return json(500, { error: 'wallet-not-configured' });
  if (!env('KUB_SECRET')) return json(500, { error: 'secret-not-configured' });

  let payload;
  try {
    payload = JSON.parse(rawBody(event) || '{}');
  } catch (_) {
    return json(400, { error: 'bad-json' });
  }
  const plan = String(payload.plan || '').trim();
  if (!PLAN_LETTER[plan]) return json(400, { error: 'bad-plan' });

  const amount = prices()[plan];
  const days = planDays();
  const label = crypto.randomBytes(8).toString('hex');

  const db = buildStore();
  await db.createOrder({
    label, plan, amount, days, status: 'pending', code: '', op_id: '',
    created_at: Date.now(), paid_at: 0,
  });

  const payParams = {
    receiver: wallet,
    'quickpay-form': 'button',
    targets: `Кубикус — тариф ${plan}`,
    sum: `${amount}.00`,
    label,
    successURL: returnUrl(label),
  };

  return json(200, {
    label, plan, amount, days,
    payUrl: `${QUICKPAY_URL}?${new URLSearchParams(payParams)}`,
    payParams,
    expiresAt: Date.now() + ORDER_TTL_MS,
  });
}

// ЮMoney подписывает уведомление SHA-1; набор полей в разных версиях формы
// отличается, поэтому проверяем несколько вариантов строки.
function signatureValid(form) {
  const secret = env('YOOMONEY_NOTIFY_SECRET');
  const given = String(form.get('sha1_hash') || '').toLowerCase();
  if (!secret || given.length !== 40) return false;
  const get = (key) => String(form.get(key) || '');
  const variants = [
    ['notification_type', 'operation_id', 'amount', 'currency', 'datetime', 'sender', 'codepro'],
    ['notification_type', 'operation_id', 'amount', 'withdraw_amount', 'currency', 'datetime', 'sender', 'codepro'],
    ['notification_type', 'operation_id', 'amount', 'withdraw_amount', 'currency', 'datetime', 'sender', 'codepro', 'unaccepted'],
  ];
  return variants.some((fields) => {
    const line = [...fields.map(get), secret, get('label')].join('&');
    const expected = crypto.createHash('sha1').update(line).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(given, 'hex'));
  });
}

async function notify(query, event) {
  const secret = env('YOOMONEY_NOTIFY_SECRET');
  if (!secret) return json(500, { error: 'notify-secret-not-configured' });
  if (String(query.secret || '') !== secret) return json(403, { error: 'forbidden' });

  const form = new URLSearchParams(rawBody(event));
  if (form.get('test_notification') === 'true') return okText();
  if (!signatureValid(form)) return json(403, { error: 'bad-signature' });
  if (form.get('codepro') === 'true') return okText();
  if (form.get('unaccepted') === 'true') return okText();

  const label = String(form.get('label') || '').trim().toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(label)) return okText();

  const db = buildStore();
  const order = await db.getOrder(label);
  if (!order) return okText();

  const paid = Math.max(Number(form.get('amount')) || 0, Number(form.get('withdraw_amount')) || 0);
  if (paid + 0.001 < Number(order.amount)) return okText();

  await db.markPaid(label, activationCode(order.plan, Number(order.days), label), String(form.get('operation_id') || ''));
  return okText();
}

async function status(query) {
  const label = String(query.order || '').trim().toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(label)) return json(400, { error: 'bad-order' });

  const order = await buildStore().getOrder(label);
  if (!order) return json(200, { status: 'unknown' });
  if (order.status === 'paid') {
    return json(200, { status: 'paid', plan: order.plan, days: Number(order.days), code: order.code });
  }
  if (Date.now() - Number(order.created_at) > ORDER_TTL_MS) {
    return json(200, { status: 'expired', plan: order.plan, days: Number(order.days) });
  }
  return json(200, { status: 'pending', plan: order.plan, days: Number(order.days) });
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPasswordHash(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(String(password), parts[1], 32);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function subscriptionValue(raw) {
  if (raw === '1') return true;
  if (raw === '0') return false;
  return null;
}

async function settings() {
  const raw = await buildStore().getSetting(SUBSCRIPTION_MODE_KEY);
  return json(200, { subscriptionMode: subscriptionValue(raw) });
}

async function admin(event) {
  let payload;
  try {
    payload = JSON.parse(rawBody(event) || '{}');
  } catch (_) {
    return json(400, { error: 'bad-json' });
  }

  const db = buildStore();
  const storedHash = await db.getSetting(ADMIN_PASSWORD_HASH_KEY);
  const envPassword = env('ADMIN_PASSWORD');
  if (!storedHash && !envPassword) return json(500, { error: 'admin-not-configured' });

  const password = String(payload.password || '');
  const valid = password && (storedHash ? verifyPasswordHash(password, storedHash) : safeEqual(password, envPassword));
  if (!valid) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return json(403, { error: 'bad-password' });
  }

  const action = String(payload.action || 'login').toLowerCase();
  if (action === 'login') {
    const raw = await db.getSetting(SUBSCRIPTION_MODE_KEY);
    return json(200, { ok: true, subscriptionMode: subscriptionValue(raw) });
  }
  if (action === 'set') {
    if (typeof payload.subscriptionMode !== 'boolean') return json(400, { error: 'bad-settings' });
    await db.setSetting(SUBSCRIPTION_MODE_KEY, payload.subscriptionMode ? '1' : '0');
    return json(200, { ok: true, subscriptionMode: payload.subscriptionMode });
  }
  if (action === 'password') {
    const next = String(payload.newPassword || '');
    if (next.length < 8 || next.length > 128) return json(400, { error: 'bad-password-length' });
    await db.setSetting(ADMIN_PASSWORD_HASH_KEY, hashPassword(next));
    return json(200, { ok: true });
  }
  return json(400, { error: 'bad-admin-action' });
}

exports.handler = async (event = {}) => {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  const query = event.queryStringParameters || {};
  if (method === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '', isBase64Encoded: false };

  const action = String(query.action || '').toLowerCase();
  try {
    if (action === 'checkout' && method === 'POST') return await checkout(event);
    if (action === 'status') return await status(query);
    if (action === 'notify' && method === 'POST') return await notify(query, event);
    if (action === 'settings') return await settings();
    if (action === 'admin' && method === 'POST') return await admin(event);
    if (action === 'health') return json(200, { ok: true });
    return json(404, { error: 'not-found' });
  } catch (err) {
    console.error('handler failed', err);
    return json(500, { error: 'internal' });
  }
};

exports.activationCode = activationCode;
exports.signatureValid = signatureValid;
exports.checkout = checkout;
exports.notify = notify;
exports.status = status;
exports.settings = settings;
exports.admin = admin;

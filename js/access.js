// Доступ: пробный период, тарифы, коды активации, админ-настройки.
import { PLANS } from './catalog.js';
import { state, save } from './store.js';

const DAY = 86400000;

// Секрет подписи кодов. Должен совпадать с KUB_SECRET облачной функции,
// иначе коды, выданные сервером, не пройдут проверку в браузере.
const DEFAULT_CODE_SECRET = 'kubikus/offline-activation/2026-01';

export const DEFAULT_CONFIG = {
  subscriptionMode: true,
  trialDays: 5,
  defaultPlanDays: 7,
  contact: 'администратору игры',
  plans: {
    basic: { price: 50 },
    pro: { price: 100 },
    max: { price: 150 },
  },
  paymentNote:
    'Онлайн-оплата пока не подключена. Получите код заказа и передайте его администратору — после оплаты он выдаст код активации.',
  payments: {
    enabled: false,
    apiUrl: '',
    yoomoneyWallet: '',
    codeSecret: '',
    pollSeconds: 5,
    support: { note: '', links: [] },
  },
};

export const config = JSON.parse(JSON.stringify(DEFAULT_CONFIG));

// Настройки приёма платежей: заполняются из game-config.json.
export const payments = config.payments;

export async function loadConfig() {
  try {
    const res = await fetch(`./game-config.json?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return config;
    const remote = await res.json();
    if (typeof remote.subscriptionMode === 'boolean') config.subscriptionMode = remote.subscriptionMode;
    if (Number.isFinite(remote.trialDays)) config.trialDays = Math.max(0, Math.min(60, remote.trialDays));
    if (Number.isFinite(remote.defaultPlanDays)) config.defaultPlanDays = Math.max(1, Math.min(365, remote.defaultPlanDays));
    if (typeof remote.contact === 'string') config.contact = remote.contact;
    if (typeof remote.paymentNote === 'string') config.paymentNote = remote.paymentNote;
    if (remote.plans) {
      for (const id of Object.keys(config.plans)) {
        const price = remote.plans[id]?.price;
        if (Number.isFinite(price) && price > 0) config.plans[id].price = price;
      }
    }
    if (remote.payments && typeof remote.payments === 'object') {
      const p = remote.payments;
      if (typeof p.enabled === 'boolean') payments.enabled = p.enabled;
      if (typeof p.apiUrl === 'string') payments.apiUrl = p.apiUrl.trim();
      if (typeof p.yoomoneyWallet === 'string') payments.yoomoneyWallet = p.yoomoneyWallet.replace(/\D/g, '');
      if (typeof p.codeSecret === 'string' && p.codeSecret.trim()) payments.codeSecret = p.codeSecret.trim();
      const poll = Number(p.pollSeconds);
      if (Number.isFinite(poll)) payments.pollSeconds = Math.max(2, Math.min(30, Math.round(poll)));
      if (p.support) {
        if (typeof p.support.note === 'string') payments.support.note = p.support.note;
        if (Array.isArray(p.support.links)) {
          payments.support.links = p.support.links
            .filter((link) => link && typeof link.url === 'string' && /^https?:\/\//i.test(link.url))
            .map((link) => ({ label: String(link.label || 'Поддержать'), url: link.url }));
        }
      }
    }
  } catch (_) {
    /* офлайн — работаем на значениях по умолчанию */
  }
  await loadGlobalSettings();
  return config;
}

function apiUrlAllowed() {
  const url = payments.apiUrl || '';
  return (/^https:\/\//i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(url)) && !url.includes('PLACEHOLDER');
}

// Глобальный переключатель подписки хранится на сервере, поэтому действует на всех игроков.
export async function loadGlobalSettings() {
  if (!apiUrlAllowed()) return false;
  try {
    const data = await apiRequest(apiEndpoint('settings'));
    if (typeof data.subscriptionMode === 'boolean') {
      const changed = config.subscriptionMode !== data.subscriptionMode;
      config.subscriptionMode = data.subscriptionMode;
      return changed;
    }
  } catch (_) {
    /* сервер недоступен — остаёмся на значении из game-config.json */
  }
  return false;
}

// Автоматическая оплата включается только с настоящим адресом функции:
// заглушка в конфиге оставляет ручной режим с кодами от администратора.
export function paymentsReady() {
  return !!payments.enabled && apiUrlAllowed();
}

function apiEndpoint(action, params = {}) {
  const url = new URL(payments.apiUrl);
  url.searchParams.set('action', action);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return url.toString();
}

async function apiRequest(url, init) {
  const res = await fetch(url, { cache: 'no-store', ...init });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }
  if (!res.ok) {
    const error = new Error((data && data.error) || `http-${res.status}`);
    error.code = (data && data.error) || `http-${res.status}`;
    throw error;
  }
  return data || {};
}

export async function createOrder(planId) {
  const data = await apiRequest(apiEndpoint('checkout'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: planId }),
  });
  if (!data || !data.label) throw new Error('empty-order');
  rememberOrder(data.label, data.plan || planId);
  return data;
}

export async function fetchOrder(label) {
  return apiRequest(apiEndpoint('status', { order: label }));
}

function rememberOrder(label, plan) {
  const list = Array.isArray(state.user.orders) ? state.user.orders : [];
  state.user.orders = [{ label, plan, at: Date.now() }, ...list.filter((order) => order.label !== label)].slice(0, 10);
  save();
}

export function lastOrder() {
  const list = Array.isArray(state.user.orders) ? state.user.orders : [];
  return list[0] || null;
}

export function subscriptionModeOn() {
  return !!config.subscriptionMode;
}

export function resolveAccess() {
  const now = Date.now();
  const subMode = subscriptionModeOn();
  const until = state.user.planUntil || 0;
  const planId = state.user.plan;

  if (!subMode) {
    return {
      mode: 'free', subMode, locked: false, planId: 'max', plan: PLANS.max,
      planUntil: 0, daysLeft: null, field: PLANS.max.field, label: 'Свободный режим',
    };
  }
  if (planId && PLANS[planId] && until > now) {
    return {
      mode: 'active', subMode, locked: false, planId, plan: PLANS[planId],
      planUntil: until, daysLeft: (until - now) / DAY, field: PLANS[planId].field,
      label: `Тариф «${PLANS[planId].name}»`,
    };
  }
  const trialLeftMs = (state.user.firstSeen || now) + config.trialDays * DAY - now;
  if (trialLeftMs > 0) {
    return {
      mode: 'trial', subMode, locked: false, planId: 'max', plan: PLANS.max,
      planUntil: (state.user.firstSeen || now) + config.trialDays * DAY,
      daysLeft: trialLeftMs / DAY, field: PLANS.max.field,
      label: 'Пробный период',
    };
  }
  return {
    mode: 'expired', subMode, locked: true, planId: null, plan: null,
    planUntil: 0, daysLeft: 0, field: 0, label: 'Подписка не активна',
  };
}

export function activatePlan(planId, days) {
  if (!PLANS[planId]) return false;
  const now = Date.now();
  const base = state.user.plan === planId && state.user.planUntil > now ? state.user.planUntil : now;
  state.user.plan = planId;
  state.user.planUntil = base + Math.max(1, days) * DAY;
  save();
  return true;
}

export function extendTrial(days) {
  state.user.firstSeen = (state.user.firstSeen || Date.now()) - Math.max(0, days) * DAY;
  save();
}

export function resetTrial() {
  state.user.firstSeen = Date.now();
  save();
}

/* --------------------------------------------------------------- пароли */

export async function adminLogin(password) {
  const data = await apiRequest(apiEndpoint('admin'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', password }),
  });
  if (typeof data.subscriptionMode === 'boolean') config.subscriptionMode = data.subscriptionMode;
  return data;
}

export async function adminSetSubscriptionMode(subscriptionMode, password) {
  const data = await apiRequest(apiEndpoint('admin'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'set', subscriptionMode: !!subscriptionMode, password }),
  });
  if (typeof data.subscriptionMode === 'boolean') config.subscriptionMode = data.subscriptionMode;
  return data;
}

export async function adminChangePassword(password, newPassword) {
  return apiRequest(apiEndpoint('admin'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'password', password, newPassword }),
  });
}

/* ------------------------------------------------------- коды активации */

const PLAN_LETTER = { basic: 'S', pro: 'M', max: 'A' };
const LETTER_PLAN = { S: 'basic', M: 'pro', A: 'max' };

async function hmac(text) {
  const secret = payments.codeSecret || DEFAULT_CODE_SECRET;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

export async function generateCode(planId, days) {
  const letter = PLAN_LETTER[planId];
  if (!letter) return null;
  const nonce = randHex(2);
  const payload = `${letter}${days}${nonce}`;
  const sig = (await hmac(payload)).slice(0, 8).toUpperCase();
  return `KUB-${letter}${days}-${nonce}-${sig}`;
}

export async function redeemCode(raw) {
  const code = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  const m = code.match(/^KUB-([SMA])(\d{1,3})-([0-9A-F]{4})-([0-9A-F]{8})$/);
  if (!m) return { ok: false, reason: 'format' };
  const [, letter, daysStr, nonce, sig] = m;
  const days = Number(daysStr);
  if (!days || days > 365) return { ok: false, reason: 'format' };
  const expected = (await hmac(`${letter}${days}${nonce}`)).slice(0, 8).toUpperCase();
  if (expected !== sig) return { ok: false, reason: 'signature' };
  if (state.user.usedCodes.includes(code)) return { ok: false, reason: 'used' };
  const planId = LETTER_PLAN[letter];
  state.user.usedCodes.push(code);
  if (state.user.usedCodes.length > 200) state.user.usedCodes.shift();
  activatePlan(planId, days);
  return { ok: true, planId, days };
}

export function orderCode(planId) {
  return `ЗАКАЗ-${(PLAN_LETTER[planId] || 'X')}${randHex(2)}-${String(Date.now()).slice(-4)}`;
}

export function formatLeft(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return '';
  const ms = Math.max(0, daysLeft * DAY);
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (d > 0) return `${d} дн. ${h} ч`;
  if (h > 0) return `${h} ч ${m} мин`;
  return `${m} мин`;
}

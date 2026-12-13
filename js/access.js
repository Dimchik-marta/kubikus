// Доступ: пробный период, тарифы, коды активации, админ-настройки.
import { PLANS } from './catalog.js';
import { state, save } from './store.js';

const DAY = 86400000;
const SECRET = 'kubikus/offline-activation/2026-01';

export const DEFAULT_ADMIN_PASSWORD = 'kubikus2026';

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
};

export const config = JSON.parse(JSON.stringify(DEFAULT_CONFIG));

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
  } catch (_) {
    /* офлайн — работаем на значениях по умолчанию */
  }
  return config;
}

export function subscriptionModeOn() {
  if (state.admin.localSubMode !== null && state.admin.localSubMode !== undefined) return !!state.admin.localSubMode;
  return !!config.subscriptionMode;
}

export function setLocalSubMode(value) {
  state.admin.localSubMode = value;
  save();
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

export async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyAdmin(password) {
  if (!password) return false;
  if (!state.admin.passwordHash) return password === DEFAULT_ADMIN_PASSWORD;
  return (await sha256(password)) === state.admin.passwordHash;
}

export async function setAdminPassword(password) {
  state.admin.passwordHash = await sha256(password);
  save();
}

/* ------------------------------------------------------- коды активации */

const PLAN_LETTER = { basic: 'S', pro: 'M', max: 'A' };
const LETTER_PLAN = { S: 'basic', M: 'pro', A: 'max' };

async function hmac(text) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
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

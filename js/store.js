// Состояние игры: модель, монеты, прогресс, сохранения.
import { ITEM_MAP, PLANS } from './catalog.js';
import { buildOccupancy, canPlace, footprint, maxTop, usedColors, usedTypes } from './rules.js';

const KEY = 'kubikus.state.v1';
const DAY = 86400000;

let uidCounter = 0;
export const newUid = () => `b${Date.now().toString(36)}${(uidCounter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeDaily(dateKey) {
  const rnd = mulberry32(hashStr(dateKey));
  const kinds = [
    () => {
      const n = 8 + Math.floor(rnd() * 18);
      return { kind: 'count', n, text: `Поставьте ${n} деталей за сегодня` };
    },
    () => {
      const n = 3 + Math.floor(rnd() * 5);
      return { kind: 'colors', n, text: `Используйте ${n} разных цветов` };
    },
    () => {
      const n = 9 + Math.floor(rnd() * 16);
      return { kind: 'height', n, text: `Поднимите постройку на ${n} плит вверх` };
    },
    () => {
      const pool = ['b1x1', 'b1x2', 'b1x4', 'b2x2', 'b2x4', 'p1x2', 's2x2'];
      const id = pool[Math.floor(rnd() * pool.length)];
      const n = 4 + Math.floor(rnd() * 7);
      return { kind: 'type', type: id, n, text: `Поставьте ${n} шт. «${ITEM_MAP[id].name}»` };
    },
  ];
  const order = [0, 1, 2, 3].sort(() => rnd() - 0.5).slice(0, 3);
  return {
    date: dateKey,
    goals: order.map((i) => kinds[i]()),
    placed: 0,
    colors: [],
    types: {},
    done: false,
    claimed: false,
    reward: 30,
  };
}

function defaults() {
  return {
    version: 1,
    user: {
      firstSeen: Date.now(),
      plan: null,
      planUntil: 0,
      coins: 60,
      streak: 0,
      lastDaily: '',
      unlocked: [],
      usedCodes: [],
      orders: [],
      seenIntro: false,
    },
    settings: {
      sound: true,
      grid: true,
      studs: true,
      group: 'bricks',
      color: 'red',
      autoRotate: false,
    },
    admin: { localSubMode: null, passwordHash: '' },
    model: { name: 'Моя постройка', field: 20, bricks: [] },
    saved: [],
    progress: { achievements: [], placedTotal: 0, daily: makeDaily(todayKey()) },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw);
    const base = defaults();
    const merged = {
      ...base,
      ...parsed,
      user: { ...base.user, ...(parsed.user || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
      admin: { ...base.admin, ...(parsed.admin || {}) },
      model: { ...base.model, ...(parsed.model || {}) },
      progress: { ...base.progress, ...(parsed.progress || {}) },
      saved: Array.isArray(parsed.saved) ? parsed.saved : [],
    };
    if (!merged.model.bricks) merged.model.bricks = [];
    if (!merged.progress.daily) merged.progress.daily = makeDaily(todayKey());
    return merged;
  } catch (e) {
    console.warn('Не удалось прочитать сохранение', e);
    return defaults();
  }
}

export const state = load();

export const ACHIEVEMENTS = [
  { id: 'first', name: 'Первый кубик', desc: 'Поставьте первую деталь', coins: 10, test: (s, m) => m.bricks.length >= 1 },
  { id: 'ten', name: 'Разогрев', desc: '10 деталей в постройке', coins: 15, test: (s, m) => m.bricks.length >= 10 },
  { id: 'fifty', name: 'Строитель', desc: '50 деталей в постройке', coins: 30, test: (s, m) => m.bricks.length >= 50 },
  { id: 'hundred', name: 'Прораб', desc: '100 деталей в постройке', coins: 60, test: (s, m) => m.bricks.length >= 100 },
  { id: 'twohundred', name: 'Архитектор', desc: '200 деталей в постройке', coins: 120, test: (s, m) => m.bricks.length >= 200 },
  { id: 'colors5', name: 'Радуга', desc: '5 цветов одновременно', coins: 25, test: (s, m) => usedColors(m.bricks).size >= 5 },
  { id: 'colors10', name: 'Художник', desc: '10 цветов одновременно', coins: 60, test: (s, m) => usedColors(m.bricks).size >= 10 },
  { id: 'height15', name: 'Высотка', desc: 'Стойка высотой 15 плит', coins: 30, test: (s, m) => maxTop(m.bricks) >= 15 },
  { id: 'height30', name: 'Небоскрёб', desc: 'Высота 30 плит', coins: 70, test: (s, m) => maxTop(m.bricks) >= 30 },
  { id: 'types10', name: 'Универсал', desc: '10 разных типов деталей', coins: 50, test: (s, m) => usedTypes(m.bricks).size >= 10 },
  { id: 'firstset', name: 'Коллекционер', desc: 'Откройте набор декора', coins: 20, test: (s) => s.user.unlocked.length >= 1 },
  { id: 'streak3', name: 'Постоянство', desc: '3 дня заданий подряд', coins: 40, test: (s) => s.user.streak >= 3 },
];

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(reason, payload) {
  for (const fn of listeners) fn(reason, payload);
}

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Не удалось сохранить', e);
    }
  }, 250);
}

/* --------------------------------------------------------------- модель */

let occCache = null;
export function occupancy() {
  if (!occCache) occCache = buildOccupancy(state.model.bricks, state.model.field);
  return occCache;
}
function invalidate() {
  occCache = null;
}

export function itemAllowance(counts, type) {
  // Буквы-плитки и бесплатные детали (плита 1×1 для ручного набора слов) не входят в запас.
  if (typeof type === 'string' && type.startsWith('ltr:')) return Infinity;
  if (type && ITEM_MAP[type]?.free) return Infinity;
  return counts?.[type] ?? 0;
}

export function usedCount(type) {
  let n = 0;
  for (const b of state.model.bricks) if (b.type === type) n++;
  return n;
}

export function canAdd(counts, type) {
  return usedCount(type) < itemAllowance(counts, type);
}

const undoStack = [];
const redoStack = [];

function snapshot() {
  return JSON.stringify(state.model.bricks);
}
export function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
}
export function undo() {
  if (!undoStack.length) return false;
  redoStack.push(snapshot());
  state.model.bricks = JSON.parse(undoStack.pop());
  invalidate();
  save();
  emit('model');
  return true;
}
export function redo() {
  if (!redoStack.length) return false;
  undoStack.push(snapshot());
  state.model.bricks = JSON.parse(redoStack.pop());
  invalidate();
  save();
  emit('model');
  return true;
}
export function canUndo() {
  return undoStack.length > 0;
}
export function canRedo() {
  return redoStack.length > 0;
}

export function validatePlacement({ item, x, z, level, rot, ignoreUid = null }) {
  return canPlace({
    bricks: state.model.bricks,
    occ: occupancy(),
    field: state.model.field,
    item, x, z, level, rot, ignoreUid,
  });
}

export function addBrick({ type, x, z, level, rot = 0, color = 'red' }) {
  const item = ITEM_MAP[type];
  if (!item) return null;
  const check = validatePlacement({ item, x, z, level, rot });
  if (!check.ok) return null;
  pushUndo();
  const brick = { uid: newUid(), type, x, z, level, rot, color: item.fixed ? 'fixed' : color };
  state.model.bricks.push(brick);
  invalidate();
  state.progress.placedTotal++;
  bumpDaily(brick);
  save();
  emit('model');
  checkAchievements();
  return brick;
}

export function takeBrick(uid) {
  const idx = state.model.bricks.findIndex((b) => b.uid === uid);
  if (idx < 0) return null;
  pushUndo();
  const [brick] = state.model.bricks.splice(idx, 1);
  invalidate();
  save();
  emit('model');
  return brick;
}

export function restoreBrick(brick) {
  if (!brick) return;
  const exists = state.model.bricks.some((b) => b.uid === brick.uid);
  if (!exists) state.model.bricks.push(brick);
  invalidate();
  save();
  emit('model');
}

export function removeBrick(uid) {
  const idx = state.model.bricks.findIndex((b) => b.uid === uid);
  if (idx < 0) return null;
  pushUndo();
  const [brick] = state.model.bricks.splice(idx, 1);
  invalidate();
  save();
  emit('model');
  return brick;
}

export function paintBrick(uid, color) {
  const brick = state.model.bricks.find((b) => b.uid === uid);
  const item = brick && ITEM_MAP[brick.type];
  if (!brick || !item || item.fixed || brick.color === color) return false;
  pushUndo();
  brick.color = color;
  save();
  emit('model');
  checkAchievements();
  return true;
}

export function moveBrick(uid, { x, z, level, rot }) {
  const brick = state.model.bricks.find((b) => b.uid === uid);
  if (!brick) return { ok: false, reason: 'missing' };
  const item = ITEM_MAP[brick.type];
  if (!item) return { ok: false, reason: 'no-item' };
  const nextRot = ((rot ?? brick.rot ?? 0) % 4 + 4) % 4;
  const check = validatePlacement({ item, x, z, level, rot: nextRot, ignoreUid: uid });
  if (!check.ok) return check;
  if (brick.x === x && brick.z === z && brick.level === level && (brick.rot || 0) === nextRot) {
    return { ok: true };
  }
  pushUndo();
  Object.assign(brick, { x, z, level, rot: nextRot });
  invalidate();
  save();
  emit('model');
  return { ok: true };
}

export function rotateBrick(uid, delta = 1) {
  const brick = state.model.bricks.find((b) => b.uid === uid);
  const item = brick && ITEM_MAP[brick.type];
  if (!brick || !item) return { ok: false, reason: 'missing' };
  const rot = ((brick.rot || 0) + delta) % 4;
  const check = validatePlacement({ item, x: brick.x, z: brick.z, level: brick.level, rot, ignoreUid: uid });
  if (!check.ok) return check;
  pushUndo();
  brick.rot = rot;
  invalidate();
  save();
  emit('model');
  return { ok: true, rot };
}

export function clearModel() {
  if (!state.model.bricks.length) return false;
  pushUndo();
  state.model.bricks = [];
  invalidate();
  save();
  emit('model');
  return true;
}

export function setField(field) {
  if (state.model.field === field) return;
  state.model.field = field;
  const out = state.model.bricks.filter((b) => {
    const f = footprint(b);
    return b.x >= 0 && b.z >= 0 && b.x + f.w <= field && b.z + f.d <= field;
  });
  state.model.bricks = out;
  invalidate();
  save();
  emit('model');
}

export function modelStats() {
  return {
    count: state.model.bricks.length,
    colors: usedColors(state.model.bricks).size,
    top: maxTop(state.model.bricks),
  };
}

/* ------------------------------------------------------------- прогресс */

function checkAchievements() {
  const earned = [];
  for (const a of ACHIEVEMENTS) {
    if (state.progress.achievements.includes(a.id)) continue;
    let ok = false;
    try {
      ok = a.test(state, state.model);
    } catch (_) {
      ok = false;
    }
    if (ok) {
      state.progress.achievements.push(a.id);
      state.user.coins += a.coins;
      earned.push(a);
    }
  }
  if (earned.length) {
    save();
    emit('achievement', earned);
  }
  return earned;
}

export function bumpDaily(brick) {
  const key = todayKey();
  const d = state.progress.daily;
  if (d.date !== key) {
    state.progress.daily = makeDaily(key);
  }
  const daily = state.progress.daily;
  daily.placed++;
  if (brick && !ITEM_MAP[brick.type]?.fixed && !daily.colors.includes(brick.color)) daily.colors.push(brick.color);
  if (brick) daily.types[brick.type] = (daily.types[brick.type] || 0) + 1;
  save();
}

export function dailyProgress() {
  const key = todayKey();
  if (state.progress.daily.date !== key) {
    state.progress.daily = makeDaily(key);
    save();
  }
  const d = state.progress.daily;
  const top = maxTop(state.model.bricks);
  const colors = new Set(d.colors).size;
  const goals = d.goals.map((g) => {
    let value = 0;
    if (g.kind === 'count') value = d.placed;
    else if (g.kind === 'colors') value = Math.max(colors, d.colors.length);
    else if (g.kind === 'height') value = top;
    else if (g.kind === 'type') value = d.types[g.type] || 0;
    return { ...g, value, done: value >= g.n };
  });
  return { date: d.date, goals, done: goals.every((g) => g.done), claimed: d.claimed, streak: state.user.streak, reward: d.reward };
}

export function claimDaily() {
  const p = dailyProgress();
  if (!p.done || p.claimed) return null;
  const d = state.progress.daily;
  d.claimed = true;
  const yesterday = todayKey(new Date(Date.now() - DAY));
  state.user.streak = state.user.lastDaily === yesterday ? state.user.streak + 1 : 1;
  state.user.lastDaily = todayKey();
  const bonus = Math.min(state.user.streak, 7) * 5;
  const coins = d.reward + bonus;
  state.user.coins += coins;
  save();
  emit('progress');
  checkAchievements();
  return { coins, streak: state.user.streak };
}

export function addCoins(n) {
  state.user.coins += n;
  save();
  emit('progress');
}

export function buySet(set) {
  if (state.user.unlocked.includes(set.id)) return { ok: false, reason: 'owned' };
  if (state.user.coins < set.price) return { ok: false, reason: 'coins' };
  state.user.coins -= set.price;
  state.user.unlocked.push(set.id);
  save();
  emit('progress');
  checkAchievements();
  return { ok: true };
}

export function addBricksBatch(list) {
  if (!Array.isArray(list) || !list.length) return 0;
  const occ = buildOccupancy(state.model.bricks, state.model.field);
  const pending = [];
  const accepted = [];
  for (const cand of list) {
    const item = ITEM_MAP[cand.type];
    if (!item) continue;
    const check = canPlace({
      bricks: state.model.bricks, occ, field: state.model.field, item,
      x: cand.x, z: cand.z, level: cand.level, rot: cand.rot || 0,
    });
    if (!check.ok) continue;
    const brick = {
      uid: newUid(), type: cand.type, x: cand.x, z: cand.z,
      level: cand.level, rot: cand.rot || 0, color: cand.color || 'red',
    };
    pending.push(brick);
    accepted.push(brick);
    const key = `${brick.x},${brick.z}`;
    const cell = occ.get(key) || [];
    cell.push(brick);
    occ.set(key, cell);
  }
  if (!accepted.length) return 0;
  pushUndo();
  state.model.bricks.push(...pending);
  invalidate();
  state.progress.placedTotal += accepted.length;
  for (const b of accepted) bumpDaily(b);
  save();
  emit('model');
  checkAchievements();
  return accepted.length;
}

/* ------------------------------------------------------------ сохранения */

export function saveSlot(name, thumb) {
  const slot = {
    id: newUid(),
    name: (name || state.model.name || 'Постройка').slice(0, 40),
    date: Date.now(),
    field: state.model.field,
    bricks: JSON.parse(JSON.stringify(state.model.bricks)),
    thumb: thumb || null,
  };
  state.saved.unshift(slot);
  if (state.saved.length > 12) state.saved.length = 12;
  save();
  emit('saved');
  return slot;
}

export function loadSlot(id) {
  const slot = state.saved.find((s) => s.id === id);
  if (!slot) return false;
  pushUndo();
  state.model = { name: slot.name, field: slot.field, bricks: JSON.parse(JSON.stringify(slot.bricks)) };
  invalidate();
  save();
  emit('model');
  emit('field');
  return true;
}

export function deleteSlot(id) {
  state.saved = state.saved.filter((s) => s.id !== id);
  save();
  emit('saved');
}

export function exportModel() {
  return JSON.stringify({ app: 'kubikus', version: 1, model: state.model }, null, 1);
}

export function importModel(text) {
  try {
    const data = JSON.parse(text);
    const model = data.model || data;
    if (!model || !Array.isArray(model.bricks)) throw new Error('bad model');
    const bricks = model.bricks.filter((b) => ITEM_MAP[b.type]).map((b) => ({
      uid: newUid(),
      type: b.type,
      x: Math.round(b.x),
      z: Math.round(b.z),
      level: Math.max(0, Math.round(b.level)),
      rot: ((b.rot || 0) % 4 + 4) % 4,
      color: ITEM_MAP[b.type].fixed ? 'fixed' : b.color || 'red',
    }));
    pushUndo();
    state.model = { name: model.name || 'Импорт', field: Math.min(60, Math.max(20, model.field || state.model.field)), bricks };
    invalidate();
    save();
    emit('model');
    emit('field');
    return true;
  } catch (e) {
    console.warn(e);
    return false;
  }
}

export function ensureDaily() {
  dailyProgress();
}

export { PLANS };

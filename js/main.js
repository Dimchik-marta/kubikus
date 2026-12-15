// Кубикус — сборка приложения.
import {
  COLORS, COLOR_MAP, GROUPS, ITEMS, ITEM_MAP, PLANS, PLAN_ORDER, DECOR_SETS,
  paletteFor, iconSVG, isItemUnlocked,
} from './catalog.js';
import {
  state, subscribe, save, addBrick, removeBrick, paintBrick, restoreBrick,
  moveBrick, rotateBrick,
  undo, redo, canUndo, canRedo, clearModel, setField, usedCount, canAdd, itemAllowance,
  validatePlacement, modelStats, dailyProgress, claimDaily, buySet,
  saveSlot, loadSlot, deleteSlot, exportModel, importModel, addBricksBatch,
} from './store.js';
import {
  config, loadConfig, loadGlobalSettings, resolveAccess, activatePlan, extendTrial, resetTrial,
  adminLogin, adminSetSubscriptionMode, adminChangePassword, generateCode, redeemCode, orderCode, formatLeft,
  subscriptionModeOn,
  payments, paymentsReady, createOrder, fetchOrder, lastOrder,
} from './access.js';
import { Studio } from './engine.js';
import { registerLetterItems, registerLetterItem, letterType, layoutWord } from './words.js';
import { buildOccupancy } from './rules.js';
import { sound } from './audio.js';
import {
  toast, openModal, closeModal, isModalOpen, confetti, fmtDate, copyText, ICONS, el,
} from './ui.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let studio = null;
let access = null;
let palette = { counts: {}, total: 0 };
let activeGroup = state.settings.group || 'bricks';
let selectedType = state.settings.type || null;
let adminAuthed = false;
let adminPassword = '';
let lastSettingsCheck = 0;
let galleryOpen = false;

/* --------------------------------------------------------------- доступ */

function refreshAccess() {
  access = resolveAccess();
  const plan = access.plan || PLANS.basic;
  palette = paletteFor(plan, state.user.unlocked);
  if (studio) studio.setPaletteCounts(palette.counts);
}

function lockReason() {
  if (access.locked) return 'expired';
  if (state.model.field > (access.field || 0)) return 'field';
  return null;
}

function usedTotal() {
  let n = 0;
  for (const item of ITEMS) if (!item.free) n += usedCount(item.id);
  return n;
}

/* ------------------------------------------------------------------ init */

async function init() {
  await loadConfig();
  lastSettingsCheck = Date.now();
  sound.setEnabled(!!state.settings.sound);
  refreshAccess();
  if (!state.user.firstSeen) state.user.firstSeen = Date.now();
  save();

  buildColors();
  buildTabs();
  buildToolbar();
  bindNudgePad();
  refreshAccess();
  updateStats();
  updatePlanBadge();
  updateLock();
  updateUndoRedo();
  renderFieldButtons();
  updateDailyDot();

  const paidLabel = new URLSearchParams(location.search).get('paid');
  if (paidLabel && /^[0-9a-f]{16}$/i.test(paidLabel)) {
    history.replaceState(null, '', location.pathname + location.hash);
    watchOrder(paidLabel.toLowerCase());
  }

  studio = new Studio($('#scene'), {
    validate: ({ item, x, z, level, rot, uid }) => {
      if (lockReason()) return { ok: false, reason: 'locked' };
      if (!uid && !canAdd(palette.counts, item.id)) return { ok: false, reason: 'empty' };
      return validatePlacement({ item, x, z, level, rot, ignoreUid: uid || null });
    },
    onPlace: handlePlace,
    onRemove: handleRemove,
    onPaint: handlePaint,
    onPickUp: handlePickUp,
    onMove: handleMove,
    onCancelHeld: handleCancelHeld,
    onInvalid: handleInvalid,
  });
  studio.setBoardOption('grid', !!state.settings.grid);
  studio.setBoardOption('studs', true);
  window.KUBIKUS = {
    studio,
    get state() { return state; },
    get access() { return access; },
    get palette() { return palette; },
  };

  if (!selectedType) {
    selectedType = palette.counts.b2x4 > 0 ? 'b2x4' : ITEMS.find((i) => !i.set)?.id;
  }
  studio.setSelected(selectedType, state.settings.color);
  syncStudio();
  studio.resize();
  studio.fit('iso', true);
  renderPalette();
  updateStats();
  updateToolState();

  new ResizeObserver(() => studio.resize()).observe($('#stage'));
  window.addEventListener('resize', () => studio.resize());

  $('#boot').classList.add('hidden');
  $('#app').setAttribute('aria-hidden', 'false');

  setTimeout(() => {
    if (!state.user.seenIntro) openIntro();
    else if (lockReason() === 'expired') openSubscribe();
  }, 650);

  setInterval(tickAccess, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tickAccess();
  });
  window.addEventListener('beforeunload', save);

  if (location.search.includes('admin')) setTimeout(openAdmin, 900);
}

function syncStudio() {
  if (!studio) return;
  registerLetterItems(state.model.bricks);
  studio.setModel(state.model.bricks, state.model.field);
}

/* ---------------------------------------------------------------- слова */

const LETTER_CHARS = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789';

function areaFree(x, z, width, height, occ) {
  for (let dz = 0; dz < height; dz++) {
    for (let dx = 0; dx < width; dx++) {
      if (occ.get(`${x + dx},${z + dz}`)) return false;
    }
  }
  return true;
}

function findFreeArea(width, height, occ, field) {
  // Центр поля выглядит лучше, чем первый свободный угол: слово не уезжает в край.
  const cx = Math.floor((field - width) / 2);
  const cz = Math.floor((field - height) / 2);
  if (cx >= 0 && cz >= 0 && areaFree(cx, cz, width, height, occ)) return { x: cx, z: cz };
  for (let z = 0; z + height <= field; z++) {
    for (let x = 0; x + width <= field; x++) {
      if (areaFree(x, z, width, height, occ)) return { x, z };
    }
  }
  return null;
}

function stampWord(text) {
  const field = state.model.field;
  const { cells, width, height } = layoutWord(text, field);
  if (!cells.length) {
    toast('Введите слово буквами или цифрами', 'bad', 'error');
    return;
  }
  if (height > field) {
    toast('Слово слишком длинное для этого поля', 'bad', 'error');
    return;
  }
  const color = state.settings.color;
  const occ = buildOccupancy(state.model.bricks, state.model.field);
  const spot = findFreeArea(width, height, occ, state.model.field);
  if (!spot) {
    toast('Не нашлось свободного места — очистите участок поля', 'bad', 'error');
    return;
  }
  const list = cells.map((c) => {
    registerLetterItem(c.char, color);
    return { type: letterType(c.char, color), x: spot.x + c.x, z: spot.z + c.z, level: 0, rot: 0, color };
  });
  const placed = addBricksBatch(list);
  if (!placed) {
    toast('Не удалось поставить слово', 'bad', 'error');
    return;
  }
  syncStudio();
  sound.place();
  toast(`Слово «${[...text.toUpperCase()].join('')}» собрано`, 'good', 'check');
}

function prepareManualLetters() {
  if (lockReason()) return openSubscribe();
  activeGroup = 'plates';
  state.settings.group = activeGroup;
  save();
  $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.group === activeGroup));
  renderPalette();
  selectItem('p1x1');
  if (window.matchMedia('(max-width: 900px)').matches) $('#palette').classList.add('open');
  const top = document.querySelector('.viewbar button[data-view="top"]');
  if (top) top.click();
  toast('Выложите слово плитками 1×1: каждая плитка — как пиксель', 'info');
}

function openWords() {
  if (lockReason()) return openSubscribe();
  openModal({
    title: 'Собрать слово',
    subtitle: 'Буквы выкладываются плитками на свободный участок поля. Это бесплатно — буквы не тратят запас деталей.',
    body: `
      <div class="field"><label>Слово целиком</label><input id="wordInput" class="input" maxlength="24" placeholder="ПРИВЕТ" value=""></div>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" id="wordPlace">Поставить на поле</button>
        <button class="btn gold" id="wordManual">Выложить вручную</button>
        <button class="btn ghost" id="wordErase">Убрать все буквы</button>
      </div>
      <div class="field" style="margin-top:16px">
        <label>Или соберите слово из букв — нажимайте по буквам</label>
        <div id="letterPick" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(36px,1fr));gap:6px">
          ${[...LETTER_CHARS].map((c) => `<button class="btn ghost" data-letter="${c}" style="padding:6px 0;font-weight:700">${c}</button>`).join('')}
          <button class="btn ghost" data-letter=" " style="padding:6px 0;font-weight:700">Пробел</button>
          <button class="btn ghost" id="letterBack" style="padding:6px 0;font-weight:700">⌫</button>
        </div>
      </div>
      <p style="margin-top:14px;font-size:12px;color:var(--muted-2)">
        Подсказка: включите вид «Сверху», чтобы читать слово как на плакате. Буквы можно перекрашивать и удалять как обычные детали.
        А чтобы выложить слово самому, нажмите «Выложить вручную» — включится бесплатная «Плита 1×1», каждая плитка ставится отдельно, как пиксель.
      </p>
    `,
    onMount: (body) => {
      const input = body.querySelector('#wordInput');
      input.focus();
      const run = () => {
        stampWord(input.value);
        closeModal();
      };
      body.querySelector('#wordPlace').addEventListener('click', run);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
      body.querySelector('#wordManual').addEventListener('click', () => {
        closeModal();
        prepareManualLetters();
      });
      body.querySelector('#letterPick').addEventListener('click', (e) => {
        if (e.target.closest('#letterBack')) {
          input.value = [...input.value].slice(0, -1).join('');
          input.focus();
          return;
        }
        const btn = e.target.closest('[data-letter]');
        if (!btn) return;
        input.value = ([...input.value].slice(0, 24).join('') + btn.dataset.letter);
        input.focus();
      });
      body.querySelector('#wordErase').addEventListener('click', () => {
        const letters = state.model.bricks.filter((b) => String(b.type).startsWith('ltr:'));
        if (!letters.length) {
          toast('На поле нет букв', 'bad');
          return;
        }
        for (const b of letters) removeBrick(b.uid);
        syncStudio();
        toast(`Убрано букв: ${letters.length}`, 'good', 'check');
        closeModal();
      });
    },
  });
}

/* ------------------------------------------------------------- обработка */

function handlePlace(cand) {
  if (lockReason()) {
    openSubscribe();
    return;
  }
  if (!canAdd(palette.counts, cand.type)) {
    toast('Детали этого вида закончились — поставьте другую или удалите лишние', 'bad', 'error');
    sound.error();
    return;
  }
  const brick = addBrick(cand);
  if (!brick) {
    toast('Сюда нельзя поставить деталь', 'bad', 'error');
    sound.error();
    return;
  }
  sound.place();
  if (studio.held) studio.setHeld(null);
}

function handleRemove(uid) {
  if (lockReason()) {
    openSubscribe();
    return;
  }
  const brick = removeBrick(uid);
  if (brick) sound.remove();
}

function handlePaint(uid, color) {
  if (lockReason()) return openSubscribe();
  const brick = state.model.bricks.find((b) => b.uid === uid);
  const item = brick && ITEM_MAP[brick.type];
  if (item?.fixed) {
    toast('Эту деталь нельзя перекрасить', 'info', 'info');
    return;
  }
  if (paintBrick(uid, color)) {
    sound.click();
    studio?.selectBrick(uid);
  }
}

function handlePickUp(uid) {
  if (lockReason()) return openSubscribe();
  const brick = state.model.bricks.find((b) => b.uid === uid);
  if (!brick || studio.held) return;
  studio.setHeld({ ...brick, lifted: true });
  updateToolState();
  sound.click();
  toast('Деталь в руке. Кликните, куда поставить, R — повернуть, ПКМ или Esc — вернуть.', 'info', 'cube');
}

function handleMove(uid, target) {
  if (lockReason()) return openSubscribe();
  studio.setHeld(null);
  const res = moveBrick(uid, target);
  if (!res.ok) {
    updateToolState();
    handleInvalid(res.reason);
    sound.error();
    return;
  }
  sound.place();
  studio.selectBrick(uid);
  updateToolState();
}

function handleCancelHeld(brick) {
  if (!brick) return;
  updateToolState();
  if (brick.lifted) {
    toast('Деталь вернулась на прежнее место', 'info');
    return;
  }
  restoreBrick(brick);
}

function handleInvalid(reason) {
  if (reason === 'empty') toast('Детали этого вида закончились', 'bad');
  else if (reason === 'support') toast('Нужна опора — поставьте деталь на другую или на поле', 'info');
  else if (reason === 'bounds') toast('Деталь выходит за край поля', 'info');
  else if (reason === 'collision') toast('Здесь уже стоит деталь', 'info');
  else if (reason === 'no-target') toast('Наведите курсор на деталь', 'info');
  else if (reason === 'no-item') toast('Сначала выберите деталь в палитре справа', 'info');
}

/* ---------------------------------------------------------------- палитра */

function buildColors() {
  const row = $('#colorRow');
  row.innerHTML = COLORS.map((c) => `<button class="swatch" data-color="${c.id}" title="${c.name}" style="background:${c.hex}"></button>`).join('');
  row.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-color]');
    if (!btn) return;
    selectColor(btn.dataset.color);
  });
  updateColorRow();
}

function updateColorRow() {
  $$('#colorRow .swatch').forEach((s) => s.classList.toggle('active', s.dataset.color === state.settings.color));
  const c = COLOR_MAP[state.settings.color] || COLORS[0];
  $('#colorName').textContent = c.name;
}

function selectColor(id) {
  state.settings.color = id;
  save();
  updateColorRow();
  if (studio) {
    studio.setColor(id);
    if (selectedType) studio.setSelected(selectedType, id);
  }
  renderPalette();
  sound.click();
}

function buildTabs() {
  $('#tabs').innerHTML = GROUPS.map(
    (g) => `<button data-group="${g.id}" class="${g.id === activeGroup ? 'active' : ''}">${g.name}</button>`,
  ).join('');
  $('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-group]');
    if (!btn) return;
    activeGroup = btn.dataset.group;
    state.settings.group = activeGroup;
    save();
    $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.group === activeGroup));
    renderPalette();
    sound.click();
  });
}

function renderPalette() {
  const list = $('#items');
  const scroll = list.scrollTop;
  const locked = lockReason();
  const unlocked = state.user.unlocked;
  const items = ITEMS.filter((i) => i.group === activeGroup);
  const colorHex = (COLOR_MAP[state.settings.color] || COLORS[0]).hex;

  list.innerHTML = items.map((item) => {
    const allowed = isItemUnlocked(item, unlocked);
    const free = !!item.free;
    const total = palette.counts[item.id] || 0;
    const left = free ? Infinity : Math.max(0, total - usedCount(item.id));
    const isActive = selectedType === item.id;
    const zero = free ? false : (left <= 0 || !allowed || !!locked);
    const cls = ['item', isActive ? 'active' : '', zero ? 'zero' : '', !allowed ? 'locked' : ''].filter(Boolean).join(' ');
    const flag = !allowed ? '<span class="lock-flag">в наборе</span>' : '';
    return `<button class="${cls}" data-type="${item.id}" ${!allowed ? 'data-locked="1"' : ''} title="${free ? 'Бесплатно: не тратит запас деталей' : ''}">
      ${iconSVG(item, colorHex)}
      <span class="nm">${item.name}</span>
      <span class="ct">${allowed ? (free ? '∞' : left) : '—'}</span>
      ${flag}
    </button>`;
  }).join('');

  if (!items.length) {
    list.innerHTML = '<div class="empty-state">Здесь пока пусто</div>';
  }
  list.scrollTop = scroll;

  const used = usedTotal();
  $('#paletteMeta').textContent = locked
    ? 'Постройка заблокирована'
    : `${used} из ${palette.total} деталей`;
}

function selectItem(type) {
  const item = ITEM_MAP[type];
  if (!item) return;
  if (item.set && !state.user.unlocked.includes(item.set)) {
    openShop();
    return;
  }
  if (lockReason()) {
    openSubscribe();
    return;
  }
  if (itemAllowance(palette.counts, type) - usedCount(type) <= 0) {
    toast('Эта деталь закончилась', 'bad', 'error');
    sound.error();
    return;
  }
  selectedType = type;
  state.settings.type = type;
  save();
  if (studio?.held) studio.setHeld(null);
  studio.setSelected(type, state.settings.color);
  renderPalette();
  updateToolState();
  sound.click();
  if (window.matchMedia('(max-width: 900px)').matches) $('#palette').classList.remove('open');
}

/* ---------------------------------------------------------------- счётчики */

function updateStats() {
  const s = modelStats();
  $('#statPieces').textContent = s.count;
  $('#statColors').textContent = s.colors;
  $('#statCoins').textContent = state.user.coins;
  const used = usedTotal();
  $('#paletteMeta').textContent = lockReason()
    ? 'Постройка заблокирована'
    : `${used} из ${palette.total} деталей`;
}

function updateUndoRedo() {
  $('#btnUndo').disabled = !canUndo();
  $('#btnRedo').disabled = !canRedo();
}

function updatePlanBadge() {
  const badge = $('#planBadge');
  const text = $('#planText');
  badge.classList.remove('trial', 'expired');
  if (access.mode === 'free') {
    badge.classList.remove('trial');
    text.textContent = 'Свободный режим';
  } else if (access.mode === 'active') {
    text.textContent = `${access.plan.name} · ${formatLeft(access.daysLeft)}`;
  } else if (access.mode === 'trial') {
    badge.classList.add('trial');
    text.textContent = `Пробный доступ · ${formatLeft(access.daysLeft)}`;
  } else {
    badge.classList.add('expired');
    text.textContent = 'Подписка не активна';
  }
}

function updateLock() {
  const overlay = $('#lockOverlay');
  const reason = lockReason();
  if (!reason) {
    overlay.classList.add('hidden');
    return;
  }
  overlay.classList.remove('hidden');
  const title = $('#lockTitle');
  const txt = $('#lockText');
  const newBtn = $('#lockNew');
  newBtn.classList.add('hidden');
  if (reason === 'field') {
    title.textContent = 'Постройка больше поля тарифа';
    txt.textContent = `Поле этой постройки ${state.model.field}×${state.model.field}, а тариф допускает ${access.field}×${access.field}. Оформите тариф повыше или начните новую постройку.`;
    newBtn.classList.remove('hidden');
  } else {
    title.textContent = 'Пробный период завершён';
    txt.textContent = 'Постройка сохранена и никуда не денется. Чтобы продолжить собирать, выберите тариф — от 50 ₽ в неделю.';
  }
}

function updateDailyDot() {
  const p = dailyProgress();
  $('#dailyDot').hidden = !(p.done && !p.claimed);
}

const TOOL_HINTS = {
  build: 'ЛКМ — поставить деталь, ПКМ — убрать. Деталь встаёт углом в клетку под курсором, подсвеченную квадратом. R — повернуть, Esc — снять выбор.',
  paint: 'Кликните по детали на поле — она покрасится в цвет, выбранный в палитре справа. Подсветка показывает цвет заранее.',
  erase: 'Кликните по детали, чтобы убрать её с поля. Ctrl+Z вернёт деталь обратно.',
  move: 'Кликните по детали, чтобы взять её, и кликните, куда поставить. Или перетащите мышкой. Стрелки сдвигают на клетку, Page Up/Down — по высоте, R — повернуть.',
};

const ARROW_STEPS = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };

// Горячие клавиши по физической клавише (e.code): работают и в русской, и в английской раскладке.
const KEY_BY_CODE = {
  KeyB: 'b', KeyP: 'p', KeyX: 'x', KeyM: 'm', KeyW: 'w', KeyR: 'r', KeyZ: 'z', KeyY: 'y',
};
function hotkeyName(e) {
  return KEY_BY_CODE[e.code] || String(e.key || '').toLowerCase();
}

function updateToolState() {
  const tool = studio?.tool || 'build';
  $$('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  const pad = $('#nudgePad');
  if (pad) pad.hidden = tool !== 'move' && !studio?.held;
  const hint = $('#toolHint');
  if (!hint) return;
  hint.textContent = studio?.held
    ? 'Деталь в руке: кликните, куда поставить · стрелки сдвинут её по клеткам · R — повернуть · ПКМ или Esc — вернуть'
    : (TOOL_HINTS[tool] || TOOL_HINTS.build);
  hint.dataset.tool = studio?.held ? 'held' : tool;
}

function renderFieldButtons() {
  const allowed = access?.field || 0;
  const cur = state.model.field;
  $('#fieldBtns').innerHTML = [20, 40, 60].map((v) => {
    const ok = v <= allowed;
    return `<button data-field="${v}" class="${v === cur ? 'active' : ''}" ${ok ? '' : 'disabled'} title="${ok ? '' : 'Доступно на старшем тарифе'}">${v}×${v}</button>`;
  }).join('');
}

function updateSoundGrid() {
  $('#btnSound').classList.toggle('off', !state.settings.sound);
  $('#btnGrid').classList.toggle('off', !state.settings.grid);
}

async function tickAccess() {
  const prev = access?.mode;
  if (Date.now() - lastSettingsCheck >= 60000) {
    lastSettingsCheck = Date.now();
    await loadGlobalSettings();
  }
  refreshAccess();
  renderPalette();
  renderFieldButtons();
  updatePlanBadge();
  updateLock();
  updateStats();
  if (prev !== 'expired' && access.mode === 'expired') {
    toast('Пробный период закончился. Постройка сохранена.', 'gold', 'lock');
  }
}

/* ---------------------------------------------------------------- поле */

async function changeField(v) {
  if (v > (access.field || 0)) return openSubscribe();
  if (v === state.model.field) return;
  const outside = state.model.bricks.filter((b) => {
    const item = ITEM_MAP[b.type];
    const w = b.rot % 2 ? item.d : item.w;
    const d = b.rot % 2 ? item.w : item.d;
    return b.x + w > v || b.z + d > v;
  }).length;
  if (outside > 0) {
    const ok = await askConfirm(
      'Уменьшить поле?',
      `За пределами нового поля окажутся ${outside} деталей — они будут удалены. Это действие можно отменить кнопкой «Отменить».`,
      'Уменьшить',
    );
    if (!ok) return;
  }
  setField(v);
  studio.fit('iso');
  renderFieldButtons();
  toast(`Поле ${v}×${v}`, 'info', 'cube');
}

/* ------------------------------------------------------------- модальные */

function askConfirm(title, text, confirmLabel = 'Подтвердить') {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    openModal({
      title,
      size: 'small',
      body: `<p class="note warn">${text}</p>`,
      actions: [
        { label: 'Отмена', onClick: () => { finish(false); closeModal(); } },
        { label: confirmLabel, kind: 'primary', onClick: () => { finish(true); closeModal(); } },
      ],
      onClose: () => finish(false),
    });
  });
}

/* ------------------------------------------------------------- подписка */

function planFeatures(id) {
  const list = {
    basic: ['40 деталей', 'Поле 20×20', 'Все цвета'],
    pro: ['100 деталей', 'Поле 40×40', '2 человечка', 'Все цвета'],
    max: ['200 деталей', 'Поле 60×60', '5 человечков', '4 малых + 4 больших колеса', 'Все цвета'],
  };
  return (list[id] || []).map((t) => `<li>${t}</li>`).join('');
}

function supportLinksHTML() {
  const links = payments.support.links;
  if (!links.length) return '';
  return `<div class="support">
    <b>Поддержать автора</b>
    <p class="note">${payments.support.note || 'Игра работает и без подписки. Если хочется сказать спасибо — можно угостить автора кофе.'}</p>
    <div class="row">${links.map((link) => `<a class="btn" href="${link.url}" target="_blank" rel="noopener">${link.label}</a>`).join('')}</div>
  </div>`;
}

function openSubscribe(resumeLabel = null) {
  const auto = paymentsReady();
  const sub = access.mode === 'trial'
    ? `Пробный доступ ещё ${formatLeft(access.daysLeft)}.`
    : access.mode === 'active'
      ? `Сейчас активен тариф «${access.plan.name}». Продление добавит дни к текущему сроку.`
      : 'Выберите тариф, чтобы снова строить.';
  const note = auto
    ? '<p class="note">Оплата проходит на ЮMoney. Как только перевод придёт, код активации появится в этом окне — вводить ничего не нужно.</p>'
    : `<p class="note">Онлайн-оплата пока не подключена. Оформите заказ и передайте код заказа ${config.contact} — после оплаты вам выдадут код активации.</p>`;
  const body = `
    <div class="plans">${PLAN_ORDER.map((id) => {
      const p = PLANS[id];
      const price = config.plans[id]?.price || p.price;
      const featured = id === 'max';
      return `<div class="plan ${featured ? 'featured' : ''}">
        ${featured ? '<div class="plan-badge-top">Максимум</div>' : ''}
        <h3>${p.name}</h3>
        <div class="price">${price} ₽ <small>/ ${config.defaultPlanDays} дней</small></div>
        <ul>${planFeatures(id)}</ul>
        <button class="btn ${featured ? 'gold' : 'primary'}" data-plan="${id}">${auto ? 'Оплатить' : 'Оформить'}</button>
      </div>`;
    }).join('')}</div>
    <div class="field">
      <label>Код активации</label>
      <div class="row">
        <input id="actCode" class="input grow" placeholder="KUB-M7-XXXX-XXXXXXXX" autocomplete="off">
        <button class="btn" id="actBtn">Активировать</button>
      </div>
    </div>
    ${note}
    ${supportLinksHTML()}
  `;
  openModal({
    title: 'Подписка «Кубикус»',
    subtitle: sub,
    body,
    size: 'wide',
    onMount: (bodyEl) => {
      bodyEl.querySelectorAll('[data-plan]').forEach((b) => {
        b.addEventListener('click', () => {
          if (auto) startCheckout(b.dataset.plan);
          else openPayment(b.dataset.plan);
        });
      });
      const act = () => applyCode(bodyEl.querySelector('#actCode').value);
      bodyEl.querySelector('#actBtn').addEventListener('click', act);
      bodyEl.querySelector('#actCode').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') act();
      });
    },
  });
  if (resumeLabel) watchOrder(resumeLabel);
}

function submitQuickpay(params) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'https://yoomoney.ru/quickpay/confirm.xml';
  form.target = '_blank';
  form.rel = 'noopener';
  for (const [name, value] of Object.entries(params)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
  setTimeout(() => form.remove(), 0);
}

function openPayWindow(order) {
  if (order.payParams) submitQuickpay(order.payParams);
  else if (order.payUrl) window.open(order.payUrl, '_blank', 'noopener');
}

function startCheckout(planId) {
  const plan = PLANS[planId];
  const price = config.plans[planId]?.price || plan.price;
  const st = { label: null, timer: null, stopped: false };
  const view = openModal({
    title: `Оплата тарифа «${plan.name}»`,
    subtitle: `${price} ₽ · ${config.defaultPlanDays} дней доступа`,
    size: 'small',
    body: '<div class="paybox"><span class="spin"></span><span>Готовим счёт…</span></div>',
    onClose: () => {
      st.stopped = true;
      clearTimeout(st.timer);
    },
  });
  createOrder(planId).then((order) => {
    if (st.stopped) return;
    st.label = order.label;
    renderPayState(view.body, order, st);
  }).catch(() => {
    if (st.stopped) return;
    view.body.innerHTML = '<p class="note warn">Не удалось создать счёт. Проверьте интернет и нажмите «Оплатить» ещё раз.</p>';
  });
}

async function watchOrder(label) {
  let res = null;
  try {
    res = await fetchOrder(label);
  } catch (_) {
    res = null;
  }
  const known = lastOrder();
  const planId = (res && res.plan) || (known && known.label === label ? known.plan : 'basic');
  const st = { label, timer: null, stopped: false };
  const view = openModal({
    title: res && res.status === 'paid' ? 'Оплата получена' : 'Проверка оплаты',
    subtitle: `Заказ ${label}`,
    size: 'small',
    body: '<div class="paybox"><span class="spin"></span><span>Проверяем заказ…</span></div>',
    onClose: () => {
      st.stopped = true;
      clearTimeout(st.timer);
    },
  });
  if (res && res.status === 'paid') {
    showPaid(view.body, res, st);
    return;
  }
  renderPayState(view.body, {
    label, plan: planId, amount: config.plans[planId]?.price, days: config.defaultPlanDays,
  }, st);
}

function renderPayState(bodyEl, order, st) {
  const planId = order.plan || 'basic';
  const plan = PLANS[planId] || PLANS.basic;
  const sum = order.amount || config.plans[planId]?.price || plan.price;
  const days = order.days || config.defaultPlanDays;
  bodyEl.innerHTML = `
    <div class="paybox">
      <div class="pay-sum">${sum} ₽</div>
      <div class="pay-sub">тариф «${plan.name}» · ${days} дней</div>
      ${order.payUrl ? '<button class="btn primary wide" id="payGo">Перейти к оплате</button>' : ''}
      <div class="pay-meta">
        <span>Заказ <code>${order.label}</code></span>
        ${order.payUrl ? '<button class="btn sm ghost" id="payCopyLink">Ссылка</button>' : ''}
      </div>
      <div class="pay-state" id="payState"><span class="spin"></span><span>Ожидаем оплату…</span></div>
      <div class="row pay-actions">
        <button class="btn sm" id="payCheck">Проверить оплату</button>
        <button class="btn sm ghost" id="payHaveCode">У меня уже есть код</button>
      </div>
    </div>
    <p class="note">Код активации появится здесь автоматически после перевода. Окно можно не закрывать.</p>
  `;

  const go = bodyEl.querySelector('#payGo');
  if (go) go.addEventListener('click', () => openPayWindow(order));
  const copy = bodyEl.querySelector('#payCopyLink');
  if (copy) copy.addEventListener('click', async () => {
    const ok = await copyText(order.payUrl);
    toast(ok ? 'Ссылка на оплату скопирована' : 'Не удалось скопировать', ok ? 'good' : 'bad');
  });
  bodyEl.querySelector('#payCheck').addEventListener('click', () => tick(true));
  bodyEl.querySelector('#payHaveCode').addEventListener('click', () => openSubscribe());

  const setState = (html) => {
    const node = bodyEl.querySelector('#payState');
    if (node) node.innerHTML = html;
  };

  async function tick(manual) {
    if (st.stopped) return;
    clearTimeout(st.timer);
    try {
      const res = await fetchOrder(order.label);
      if (st.stopped) return;
      if (res.status === 'paid') {
        showPaid(bodyEl, res, st);
        return;
      }
      if (res.status === 'expired' || res.status === 'unknown') {
        setState('<span class="pay-bad">Счёт устарел — создайте новый в разделе тарифов.</span>');
        return;
      }
      if (manual) setState('<span class="spin"></span><span>Оплата ещё не пришла. Продолжаем проверять…</span>');
    } catch (_) {
      if (manual) setState('<span class="pay-bad">Сервер недоступен — попробуйте позже.</span>');
    }
    st.timer = setTimeout(() => tick(false), payments.pollSeconds * 1000);
  }
  tick(false);
}

function showPaid(bodyEl, res, st) {
  st.stopped = true;
  clearTimeout(st.timer);
  const plan = PLANS[res.plan] || PLANS.basic;
  bodyEl.innerHTML = `
    <div class="paybox paid">
      <div class="pay-ok"><span class="ico">${ICONS.check}</span> Оплата получена</div>
      <div class="pay-sub">тариф «${plan.name}» · ${res.days} дней</div>
      <div class="pay-code-label">Код активации</div>
      <code class="pay-code">${res.code}</code>
      <button class="btn primary wide" id="payActivate">Активировать сейчас</button>
      <button class="btn ghost wide" id="payCopyCode">Скопировать код</button>
    </div>
    <p class="note">Код сохранён в этом браузере: если закрыть окно, его можно ввести вручную в разделе «Подписка».</p>
  `;
  bodyEl.querySelector('#payActivate').addEventListener('click', () => applyCode(res.code));
  bodyEl.querySelector('#payCopyCode').addEventListener('click', async () => {
    const ok = await copyText(res.code);
    toast(ok ? 'Код скопирован' : 'Не удалось скопировать', ok ? 'good' : 'bad');
  });
  sound.unlock();
  confetti(0.6);
}

function openSupport() {
  const links = payments.support.links;
  const wallet = payments.yoomoneyWallet;
  const body = `
    <p class="note">${payments.support.note || 'Игра работает и без подписки. Если хочется сказать спасибо — можно угостить автора кофе.'}</p>
    ${links.length ? `<div class="row">${links.map((link) => `<a class="btn primary" href="${link.url}" target="_blank" rel="noopener">${link.label}</a>`).join('')}</div>` : ''}
    ${wallet ? `<div class="field">
      <label>Или переводом на ЮMoney</label>
      <div class="row">
        <input id="supSum" class="input grow" type="number" min="10" step="10" value="100">
        <button class="btn" id="supGo">Перевести</button>
      </div>
      <p class="hint-sm">Перевод идёт напрямую автору и не выдаёт код активации.</p>
    </div>` : ''}
  `;
  openModal({
    title: 'Поддержать «Кубикус»',
    subtitle: 'Спасибо, что играете',
    body,
    size: 'small',
    onMount: (bodyEl) => {
      const go = bodyEl.querySelector('#supGo');
      if (!go) return;
      go.addEventListener('click', () => {
        const sum = Math.max(10, Math.round(Number(bodyEl.querySelector('#supSum').value) || 0));
        submitQuickpay({
          receiver: wallet,
          'quickpay-form': 'button',
          targets: 'Поддержка Кубикуса',
          sum: `${sum}.00`,
        });
      });
    },
  });
}

function openPayment(planId) {
  const p = PLANS[planId];
  const price = config.plans[planId]?.price || p.price;
  const code = orderCode(planId);
  openModal({
    title: `Тариф «${p.name}»`,
    subtitle: `${price} ₽ в неделю · ${p.tagline}`,
    size: 'small',
    body: `
      <div class="field">
        <label>Код заказа</label>
        <div class="row">
          <input id="orderCode" class="input grow" readonly value="${code}">
          <button class="btn" id="copyOrder">Скопировать</button>
        </div>
      </div>
      <p class="note warn">${config.paymentNote}</p>
      <div class="field">
        <label>Код активации</label>
        <input id="actCode2" class="input" placeholder="KUB-${planId === 'max' ? 'A' : planId === 'pro' ? 'M' : 'S'}7-XXXX-XXXXXXXX" autocomplete="off">
      </div>
      <p class="note">Передайте код заказа ${config.contact} и укажите тариф «${p.name}». После оплаты введите код активации — подписка включится сразу.</p>
    `,
    actions: [
      { label: 'Активировать код', kind: 'primary', onClick: ({ body }) => applyCode(body.querySelector('#actCode2').value) },
    ],
    onMount: (bodyEl) => {
      bodyEl.querySelector('#copyOrder').addEventListener('click', async () => {
        const ok = await copyText(code);
        toast(ok ? 'Код заказа скопирован' : 'Не удалось скопировать', ok ? 'good' : 'bad');
      });
    },
  });
}

async function applyCode(raw) {
  const res = await redeemCode(raw);
  if (!res.ok) {
    const msg = res.reason === 'signature' ? 'Код недействителен' : res.reason === 'used' ? 'Этот код уже использован' : 'Проверьте код — он выглядит иначе';
    toast(msg, 'bad', 'error');
    sound.error();
    return;
  }
  const plan = PLANS[res.planId];
  closeModal();
  refreshAccess();
  renderFieldButtons();
  updatePlanBadge();
  updateLock();
  updateStats();
  renderPalette();
  syncStudio();
  sound.unlock();
  confetti(1);
  toast(`Тариф «${plan.name}» активирован на ${res.days} дн.`, 'good', 'check');
}

/* ---------------------------------------------------------------- задания */

function openDaily() {
  const p = dailyProgress();
  const goalRows = p.goals.map((g) => `
    <div class="goal ${g.done ? 'done' : ''}">
      <span class="check">${ICONS.check}</span>
      <span class="txt">${g.text}</span>
      <span class="num">${Math.min(g.n, g.value)} / ${g.n}</span>
    </div>`).join('');
  const body = `
    <div class="streak-strip">
      <span class="flame">🔥</span>
      <div><b>Серия: ${p.streak} ${p.streak === 1 ? 'день' : p.streak >= 2 && p.streak <= 4 ? 'дня' : 'дней'}</b>
      <div style="font-size:11.5px;color:var(--muted);margin-top:2px">Выполните все задания — получите ${p.reward} монет и +5 за каждый день серии.</div></div>
    </div>
    <div class="goals">${goalRows}</div>
    <p class="note">Монеты тратятся в разделе «Наборы»: окна, деревья, фонари и другие детали.</p>
  `;
  openModal({
    title: 'Задание дня',
    subtitle: new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }),
    body,
    actions: p.claimed
      ? [{ label: 'Готово', kind: 'ghost', onClick: () => closeModal() }]
      : [{ label: `Забрать награду${p.done ? '' : ' (не всё готово)'}`, kind: p.done ? 'gold' : '', onClick: () => {
        const res = claimDaily();
        if (!res) {
          toast('Сначала выполните все задания', 'info');
          return;
        }
        sound.coin();
        confetti(0.8);
        toast(`+${res.coins} монет! Серия: ${res.streak}`, 'gold', 'coin');
        updateStats();
        updateDailyDot();
        openDaily();
      } }],
  });
}

/* ------------------------------------------------------------------- наборы */

function openShop() {
  const cards = DECOR_SETS.map((set) => {
    const owned = state.user.unlocked.includes(set.id);
    return `<div class="shop-card">
      <div class="art">${iconSVG(ITEMS.find((i) => i.set === set.id))}</div>
      <h4>${set.name}</h4>
      <p>${set.desc}</p>
      <div class="buy">
        <span class="price-tag">${owned ? 'Открыто' : `${set.price} монет`}</span>
        <button class="btn sm ${owned ? '' : 'gold'}" data-set="${set.id}" ${owned ? 'disabled' : ''}>${owned ? 'Есть' : 'Открыть'}</button>
      </div>
    </div>`;
  }).join('');
  openModal({
    title: 'Наборы деталей',
    subtitle: `У вас ${state.user.coins} монет. Монеты дают задания дня и достижения.`,
    body: `<div class="shop-grid">${cards}</div><p class="note">После покупки детали появятся во вкладке «Декор».</p>`,
    size: 'wide',
    onMount: (bodyEl) => {
      bodyEl.querySelectorAll('[data-set]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const set = DECOR_SETS.find((s) => s.id === btn.dataset.set);
          const res = buySet(set);
          if (!res.ok) {
            toast(res.reason === 'coins' ? 'Не хватает монет — выполните задания дня' : 'Набор уже открыт', 'bad', 'coin');
            return;
          }
          sound.unlock();
          confetti(0.7);
          toast(`Набор «${set.name}» открыт!`, 'good', 'gift');
          activeGroup = 'decor';
          state.settings.group = 'decor';
          save();
          $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.group === activeGroup));
          refreshAccess();
          updateStats();
          renderPalette();
          openShop();
        });
      });
    },
  });
}

/* ----------------------------------------------------------------- галерея */

function slotsHTML() {
  if (!state.saved.length) return '<div class="empty-state">Пока пусто. Сохраните первую постройку — она появится здесь.</div>';
  return state.saved.map((s) => `
    <div class="slot">
      <div class="thumb" style="${s.thumb ? `background-image:url(${s.thumb})` : 'background:linear-gradient(135deg,#1b2942,#0d1524)'}"></div>
      <div class="meta">
        <b title="${s.name}">${s.name}</b>
        <small>${s.bricks.length} деталей · поле ${s.field}×${s.field} · ${fmtDate(s.date)}</small>
        <div class="acts">
          <button class="btn sm" data-open="${s.id}">Открыть</button>
          <button class="btn sm ghost" data-del="${s.id}">Удалить</button>
        </div>
      </div>
    </div>`).join('');
}

function openGallery() {
  galleryOpen = true;
  openModal({
    title: 'Галерея построек',
    subtitle: 'Сохраняйте модели, возвращайтесь к ним и обменивайтесь файлами.',
    size: 'wide',
    body: `
      <div class="row">
        <div class="field grow"><label>Название постройки</label><input id="slotName" class="input" maxlength="40" value="${state.model.name || 'Моя постройка'}"></div>
        <button class="btn primary" id="saveCurrent">Сохранить текущую</button>
      </div>
      <div class="gallery-grid" id="galleryGrid">${slotsHTML()}</div>
      <div class="row">
        <button class="btn ghost sm" id="exportBtn">Скачать .json</button>
        <button class="btn ghost sm" id="importBtn">Загрузить .json</button>
        <span style="font-size:11.5px;color:var(--muted-2)">Файл можно передать другому игроку.</span>
      </div>
    `,
    onMount: (bodyEl) => {
      const grid = bodyEl.querySelector('#galleryGrid');
      const rerender = () => {
        grid.innerHTML = slotsHTML();
      };
      bodyEl.querySelector('#saveCurrent').addEventListener('click', () => {
        const name = bodyEl.querySelector('#slotName').value.trim() || 'Моя постройка';
        state.model.name = name;
        saveSlot(name, studio.thumbnail());
        toast('Постройка сохранена в галерею', 'good', 'camera');
        rerender();
      });
      grid.addEventListener('click', async (e) => {
        const openBtn = e.target.closest('[data-open]');
        const delBtn = e.target.closest('[data-del]');
        if (openBtn) {
          const ok = loadSlot(openBtn.dataset.open);
          if (ok) {
            closeModal();
            syncStudio();
            studio.fit('iso');
            updateStats();
            updateDailyDot();
            toast('Постройка загружена', 'good', 'check');
          }
        } else if (delBtn) {
          const ok = await askConfirm('Удалить постройку?', 'Сохранённая копия будет удалена безвозвратно. Текущая модель на поле останется.', 'Удалить');
          if (ok) {
            deleteSlot(delBtn.dataset.del);
            openGallery();
          }
        }
      });
      bodyEl.querySelector('#exportBtn').addEventListener('click', () => {
        const blob = new Blob([exportModel()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${(state.model.name || 'kubikus').replace(/[^\wа-яА-Я\- ]+/g, '')}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
      bodyEl.querySelector('#importBtn').addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.addEventListener('change', async () => {
          const file = input.files?.[0];
          if (!file) return;
          const text = await file.text();
          if (importModel(text)) {
            closeModal();
            syncStudio();
            studio.fit('iso');
            updateStats();
            renderFieldButtons();
            toast('Постройка загружена из файла', 'good', 'check');
          } else {
            toast('Не удалось прочитать файл', 'bad', 'error');
          }
        });
        input.click();
      });
    },
    onClose: () => {
      galleryOpen = false;
    },
  });
}

/* -------------------------------------------------------------------- админ */

function openAdmin() {
  if (adminAuthed) return renderAdmin();
  openModal({
    title: 'Админ-панель',
    subtitle: 'Доступ только у владельца игры',
    size: 'small',
    body: `
      <div class="field"><label>Пароль</label><input id="admLogin" class="input" type="password" placeholder="••••••••" autocomplete="current-password"></div>
      <p class="note">Пароль проверяется на сервере и действует с любого устройства.</p>
    `,
    actions: [{ label: 'Войти', kind: 'primary', onClick: tryLogin }],
    onMount: (bodyEl) => {
      bodyEl.querySelector('#admLogin').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') tryLogin();
      });
      setTimeout(() => bodyEl.querySelector('#admLogin')?.focus(), 60);
    },
  });
  async function tryLogin() {
    const input = document.querySelector('#admLogin');
    const pwd = input?.value || '';
    if (!pwd) {
      toast('Введите пароль', 'bad');
      return;
    }
    try {
      await adminLogin(pwd);
    } catch (err) {
      if (err.code === 'bad-password') toast('Неверный пароль', 'bad', 'error');
      else toast('Сервер админки недоступен или не настроен', 'bad', 'error');
      sound.error();
      return;
    }
    adminPassword = pwd;
    adminAuthed = true;
    sound.success();
    refreshAccess();
    renderPalette();
    renderFieldButtons();
    updatePlanBadge();
    updateLock();
    updateStats();
    renderAdmin();
  }
}

function renderAdmin() {
  const planOptions = PLAN_ORDER.map((id) => `<option value="${id}">${PLANS[id].name} — ${config.plans[id].price} ₽</option>`).join('');
  const trialLeft = access.mode === 'trial' ? formatLeft(access.daysLeft) : 'не активен';
  const body = `
    <div class="switch-row">
      <div class="txt">
        <strong>Режим подписки</strong>
        <span>Включён: 5 дней пробно, затем тарифы 50 / 100 / 150 ₽ в неделю. Выключен: всё открыто и бесплатно.</span>
      </div>
      <label class="switch"><input type="checkbox" id="subToggle" ${subscriptionModeOn() ? 'checked' : ''}><span class="track"></span></label>
    </div>
    <div class="note">
      Переключатель действует на всех игроков сразу: значение хранится на сервере и подгружается у каждого при входе в игру.
    </div>

    <div class="section-title">Доступ и тарифы на этом устройстве</div>
    <p class="note">Пробный период на этом устройстве: <b>${trialLeft}</b>. Сейчас: <b>${access.label}</b>.</p>
    <div class="row">
      <div class="field grow"><label>Тариф</label><select id="admPlan" class="select">${planOptions}</select></div>
      <div class="field" style="width:104px"><label>Дней</label><input id="admDays" class="input" type="number" min="1" max="365" value="${config.defaultPlanDays}"></div>
      <button class="btn primary" id="admActivate">Активировать</button>
    </div>
    <div class="row">
      <button class="btn" id="admGen">Сгенерировать код</button>
      <button class="btn ghost" id="admTrialReset">Сбросить пробный период</button>
      <button class="btn ghost" id="admTrialPlus">+5 дней пробно</button>
    </div>
    <div id="admCodeBox"></div>

    <div class="section-title">Администратор</div>
    <div class="row">
      <div class="field grow"><label>Новый пароль</label><input id="admPass" class="input" type="password" placeholder="не короче 8 символов" autocomplete="new-password"></div>
      <button class="btn" id="admPassBtn">Сменить пароль</button>
    </div>
    <div class="row">
      <button class="btn ghost" id="admCopyCfg">Скопировать настройку для конфига</button>
      <button class="btn" id="admReset" style="color:#ff9aa5">Сбросить данные устройства</button>
    </div>
  `;

  openModal({
    title: 'Админ-панель',
    subtitle: 'Управление режимом подписки и доступом',
    body,
    size: '',
    onMount: (bodyEl) => {
      bodyEl.querySelector('#subToggle').addEventListener('change', async (e) => {
        const want = e.target.checked;
        e.target.disabled = true;
        try {
          await adminSetSubscriptionMode(want, adminPassword);
          sound.click();
          refreshAccess();
          renderPalette();
          renderFieldButtons();
          updatePlanBadge();
          updateLock();
          updateStats();
          toast(want ? 'Режим подписки включён для всех игроков' : 'Режим подписки выключен для всех — всё открыто', 'good', 'lock');
        } catch (err) {
          e.target.checked = !want;
          if (err.code === 'bad-password') {
            adminAuthed = false;
            adminPassword = '';
            toast('Сессия администратора истекла — войдите заново', 'bad', 'error');
          } else {
            toast('Не удалось сохранить настройку', 'bad', 'error');
          }
        } finally {
          e.target.disabled = false;
        }
      });
      const days = () => Math.max(1, Math.min(365, Number(bodyEl.querySelector('#admDays').value) || 7));
      bodyEl.querySelector('#admActivate').addEventListener('click', () => {
        const plan = bodyEl.querySelector('#admPlan').value;
        activatePlan(plan, days());
        refreshAccess();
        renderFieldButtons();
        updatePlanBadge();
        updateLock();
        updateStats();
        renderPalette();
        updateDailyDot();
        toast(`Тариф «${PLANS[plan].name}» активирован на ${days()} дн.`, 'good', 'check');
        confetti(0.6);
      });
      bodyEl.querySelector('#admGen').addEventListener('click', async () => {
        const plan = bodyEl.querySelector('#admPlan').value;
        const code = await generateCode(plan, days());
        const box = bodyEl.querySelector('#admCodeBox');
        box.innerHTML = `<div class="field" style="margin-top:10px">
          <label>Код активации для игрока</label>
          <div class="row">
            <input class="input grow" readonly value="${code}">
            <button class="btn" id="copyGen">Скопировать</button>
          </div>
        </div>`;
        box.querySelector('#copyGen').addEventListener('click', async () => {
          const ok = await copyText(code);
          toast(ok ? 'Код скопирован' : 'Не удалось скопировать', ok ? 'good' : 'bad');
        });
        toast('Код создан — передайте его игроку', 'good', 'check');
      });
      bodyEl.querySelector('#admTrialReset').addEventListener('click', () => {
        resetTrial();
        refreshAccess();
        renderAdmin();
        toast('Пробный период начат заново', 'good');
      });
      bodyEl.querySelector('#admTrialPlus').addEventListener('click', () => {
        extendTrial(5);
        refreshAccess();
        renderAdmin();
        toast('Пробный период продлён на 5 дней', 'good');
      });
      bodyEl.querySelector('#admPassBtn').addEventListener('click', async () => {
        const v = bodyEl.querySelector('#admPass').value;
        if (v.length < 8) {
          toast('Пароль должен быть не короче 8 символов', 'bad');
          return;
        }
        try {
          await adminChangePassword(adminPassword, v);
        } catch (err) {
          if (err.code === 'bad-password') {
            adminAuthed = false;
            adminPassword = '';
            toast('Сессия администратора истекла — войдите заново', 'bad', 'error');
          } else {
            toast('Не удалось изменить пароль', 'bad', 'error');
          }
          return;
        }
        adminPassword = v;
        toast('Пароль администратора изменён', 'good', 'check');
        bodyEl.querySelector('#admPass').value = '';
      });
      bodyEl.querySelector('#admCopyCfg').addEventListener('click', async () => {
        const snippet = JSON.stringify({ subscriptionMode: subscriptionModeOn(), trialDays: config.trialDays }, null, 2);
        const ok = await copyText(snippet);
        toast(ok ? 'Скопировано — вставьте в game-config.json' : 'Не удалось скопировать', ok ? 'good' : 'bad');
      });
      bodyEl.querySelector('#admReset').addEventListener('click', async () => {
        const ok = await askConfirm('Сбросить всё?', 'Будут удалены постройки, монеты, подписка и настройки этого устройства. Действие необратимо.', 'Сбросить');
        if (!ok) return;
        localStorage.removeItem('kubikus.state.v1');
        location.reload();
      });
    },
  });
}

/* ------------------------------------------------------------- приветствие */

function openIntro() {
  openModal({
    title: 'Добро пожаловать в «Кубикус»',
    subtitle: '3D-конструктор: собирайте фигуры, дома, машины и целые слова.',
    body: `
      <div class="goals">
        <div class="goal"><span class="check" style="color:#9dc0ff">${ICONS.cube}</span><span class="txt"><b>Выбирайте детали</b> справа — кирпичи, плиты, скосы, человечки и колёса.</span></div>
        <div class="goal"><span class="check" style="color:#9dc0ff">${ICONS.spark}</span><span class="txt"><b>Ставьте на поле</b>: ЛКМ — поставить, ПКМ — убрать. Деталь встаёт углом в подсвеченную клетку, клавиша <b>R</b> поворачивает.</span></div>
        <div class="goal"><span class="check" style="color:#ffd166">${ICONS.check}</span><span class="txt"><b>Инструмент «Двигать»</b> — кликните деталь, чтобы взять её, и кликните, куда поставить (или перетащите). <b>R</b> повернёт, <b>Delete</b> удалит.</span></div>
        <div class="goal"><span class="check" style="color:#9ccf9f">${ICONS.check}</span><span class="txt"><b>Крутите камеру</b> мышью или одним пальцем, приближайте колесом. Вверху есть виды «Сверху», «Спереди», «Сбоку».</span></div>
      </div>
      <p class="note">Первые <b>5 дней</b> открыто всё: 200 деталей и поле до 60×60. Дальше — тарифы 50, 100 или 150 ₽ в неделю. Постройки сохраняются в галерее и не пропадают.</p>
      <p class="note">Выполняйте задания дня, получайте монеты и открывайте наборы декора: окна, деревья, фонари.</p>
    `,
    actions: [{ label: 'Поехали', kind: 'primary', onClick: () => closeModal() }],
    onClose: () => {
      state.user.seenIntro = true;
      save();
    },
  });
}

/* ------------------------------------------------------------------ экшены */

function buildToolbar() {
  $$('.tool').forEach((btn) => {
    btn.addEventListener('click', () => {
      studio?.setTool(btn.dataset.tool);
      updateToolState();
      sound.click();
    });
  });
  $('#btnRotate').addEventListener('click', () => rotateAction());
  $('#btnUndo').addEventListener('click', () => {
    if (undo()) sound.click();
  });
  $('#btnRedo').addEventListener('click', () => {
    if (redo()) sound.click();
  });
  $('#btnGrid').addEventListener('click', () => {
    state.settings.grid = !state.settings.grid;
    save();
    studio?.setBoardOption('grid', state.settings.grid);
    updateSoundGrid();
    sound.click();
  });
  $('#btnSound').addEventListener('click', () => {
    state.settings.sound = !state.settings.sound;
    save();
    sound.setEnabled(state.settings.sound);
    updateSoundGrid();
    if (state.settings.sound) sound.click();
  });
  $('#btnShot').addEventListener('click', () => {
    if (!studio) return;
    const a = document.createElement('a');
    a.href = studio.screenshot();
    a.download = `kubikus-${Date.now()}.png`;
    a.click();
    toast('Снимок сохранён', 'good', 'camera');
  });
  $('#btnClear').addEventListener('click', async () => {
    if (!state.model.bricks.length) return;
    const ok = await askConfirm('Очистить поле?', 'Все детали будут убраны. Действие можно отменить кнопкой «Отменить».', 'Очистить');
    if (ok) {
      clearModel();
      toast('Поле очищено', 'info');
    }
  });
  updateSoundGrid();

  $$('.viewbar button').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.viewbar button').forEach((b) => b.classList.toggle('active', b === btn));
      studio?.fit(btn.dataset.view);
      sound.click();
    });
  });

  $('#fieldBtns').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-field]');
    if (!btn || btn.disabled) {
      if (btn?.disabled) openSubscribe();
      return;
    }
    changeField(Number(btn.dataset.field));
  });

  $('#planBadge').addEventListener('click', () => {
    if (access.mode === 'free') openAdmin();
    else openSubscribe();
  });
  $('#btnDaily').addEventListener('click', openDaily);
  $('#btnShop').addEventListener('click', openShop);
  $('#btnGallery').addEventListener('click', openGallery);
  $('#btnWords').addEventListener('click', openWords);
  $('#btnAdmin').addEventListener('click', openAdmin);
  $('#btnSupport').addEventListener('click', openSupport);
  $('#lockPay').addEventListener('click', () => openSubscribe());
  $('#lockCode').addEventListener('click', () => openSubscribe());
  $('#lockNew').addEventListener('click', async () => {
    const ok = await askConfirm('Начать новую постройку?', 'Текущая постройка будет очищена, поле уменьшится до доступного. Сохранённые копии в галерее останутся.', 'Начать заново');
    if (!ok) return;
    clearModel();
    setField(Math.min(20, access.field || 20));
    studio.fit('iso');
    renderFieldButtons();
    updateStats();
    updateLock();
    toast('Новая постройка', 'good');
  });

  $('#paletteFab').addEventListener('click', () => $('#palette').classList.toggle('open'));
  $('#paletteClose').addEventListener('click', () => $('#palette').classList.remove('open'));
  $('#items').addEventListener('click', (e) => {
    const card = e.target.closest('[data-type]');
    if (!card) return;
    if (card.dataset.locked) {
      openShop();
      return;
    }
    selectItem(card.dataset.type);
  });

  document.addEventListener('keydown', (e) => {
    if (isModalOpen()) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const k = hotkeyName(e);
    if (studio && (studio.tool === 'move' || studio.held)) {
      const arrow = ARROW_STEPS[k];
      if (arrow) {
        e.preventDefault();
        const { dx, dz } = studio.screenStep(arrow[0], arrow[1]);
        nudgeAction(dx, dz, 0);
        return;
      }
      if (k === 'pageup' || k === 'pagedown') {
        e.preventDefault();
        nudgeAction(0, 0, k === 'pageup' ? 1 : -1);
        return;
      }
    }
    if (k === 'b') { studio?.setTool('build'); updateToolState(); }
    else if (k === 'p') { studio?.setTool('paint'); updateToolState(); }
    else if (k === 'x') { studio?.setTool('erase'); updateToolState(); }
    else if (k === 'm') { studio?.setTool('move'); updateToolState(); }
    else if (k === 'w') { openWords(); }
    else if (k === 'r') { rotateAction(); }
    else if (k === 'delete' || k === 'backspace') {
      if (studio?.selUid) {
        e.preventDefault();
        removeBrick(studio.selUid);
        studio.selectBrick(null);
        updateToolState();
        sound.remove();
      }
    } else if (k === 'escape') {
      if (studio?.held) {
        const b = studio.held;
        studio.setHeld(null);
        if (!b.lifted) restoreBrick(b);
        updateToolState();
      } else if (studio?.selUid) {
        studio.selectBrick(null);
        updateToolState();
      } else if (selectedType) {
        selectedType = null;
        studio?.setSelected(null, state.settings.color);
        renderPalette();
      }
    } else if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (k === 'y') { e.preventDefault(); redo(); }
    }
  });
}

function rotateAction() {
  if (!studio) return;
  if (studio.held) {
    studio.setRotation(studio.rot + 1);
    sound.click();
    return;
  }
  if (studio.selUid) {
    const res = rotateBrick(studio.selUid, 1);
    if (res.ok) {
      sound.click();
      studio.selectBrick(studio.selUid);
    } else {
      sound.error();
      handleInvalid(res.reason);
    }
    return;
  }
  studio.setRotation(studio.rot + 1);
  sound.click();
}

/* ------------------------------------------------- сдвиг готовой детали */

let nudgeMissAt = 0;

function nudgeAction(dx, dz, dy) {
  if (!studio) return;
  if (lockReason()) return openSubscribe();

  let uid = studio.selUid;
  if (!uid && studio.held?.lifted) {
    const heldUid = studio.held.uid;
    studio.setHeld(null);
    uid = heldUid;
  }
  if (!uid) uid = studio.hover?.entry?.uid || null;
  if (!uid) {
    toast('Кликните по детали инструментом «Двигать» — и сдвигайте её стрелками', 'info', 'cube');
    return;
  }
  studio.selectBrick(uid);
  updateToolState();

  const brick = state.model.bricks.find((b) => b.uid === uid);
  const item = brick && ITEM_MAP[brick.type];
  if (!brick || !item) return;

  const rot = ((brick.rot || 0) % 4 + 4) % 4;
  const eff = rot % 2 ? { w: item.d, d: item.w } : { w: item.w, d: item.d };
  const N = state.model.field;
  const step = item.h || 3;

  let x = brick.x;
  let z = brick.z;
  if (!dy) {
    x = Math.min(Math.max(0, brick.x + dx), Math.max(0, N - eff.w));
    z = Math.min(Math.max(0, brick.z + dz), Math.max(0, N - eff.d));
  }
  // Кандидаты по высоте: свой шаг, затем «на верх стопки» — так деталь сама
  // заезжает на соседнюю постройку или спрыгивает с неё.
  const top = studio.topAt(x, z, uid);
  const levels = dy > 0
    ? [brick.level + step, top]
    : dy < 0
      ? [brick.level - step, 0]
      : [brick.level, top];

  let last = null;
  for (const level of levels) {
    if (!Number.isFinite(level) || level < 0) continue;
    const res = moveBrick(uid, { x, z, level, rot });
    if (res.ok) {
      studio.selectBrick(uid);
      sound.click();
      return;
    }
    last = res;
  }
  if (performance.now() - nudgeMissAt > 1400) {
    nudgeMissAt = performance.now();
    sound.error();
    const msg = last?.reason === 'bounds'
      ? 'Дальше — край поля'
      : last?.reason === 'support'
        ? (dy > 0 ? 'Выше некуда: сверху нет опоры' : 'Внизу нет опоры')
        : 'Здесь уже стоит деталь';
    toast(msg, 'info');
  }
}

function bindNudgePad() {
  const pad = $('#nudgePad');
  if (!pad) return;
  pad.addEventListener('click', (e) => {
    const btn = e.target.closest('.nudge-btn');
    if (!btn) return;
    if (btn.dataset.ny) {
      nudgeAction(0, 0, Number(btn.dataset.ny));
      return;
    }
    const dirX = Number(btn.dataset.nx) || 0;
    const dirZ = Number(btn.dataset.nz) || 0;
    const { dx, dz } = studio?.screenStep(dirX, dirZ) || { dx: 0, dz: 0 };
    nudgeAction(dx, dz, 0);
  });
}

/* ------------------------------------------------------------------- события */

subscribe((reason, payload) => {
  if (reason === 'model') {
    syncStudio();
    updateStats();
    renderPalette();
    updateUndoRedo();
    updateDailyDot();
    updateToolState();
  } else if (reason === 'field') {
    syncStudio();
    renderFieldButtons();
  } else if (reason === 'progress') {
    updateStats();
    updateDailyDot();
  } else if (reason === 'achievement') {
    for (const a of payload) {
      toast(`Достижение «${a.name}» · +${a.coins} монет`, 'gold', 'star');
    }
    sound.coin();
    confetti(0.5);
    updateStats();
  } else if (reason === 'saved' && galleryOpen) {
    const grid = document.querySelector('#galleryGrid');
    if (grid) grid.innerHTML = slotsHTML();
  }
});

init().catch((err) => {
  console.error(err);
  const boot = document.getElementById('boot');
  if (boot) {
    boot.querySelector('.boot-sub').textContent = 'Ошибка запуска — обновите страницу';
    boot.querySelector('.boot-sub').style.color = '#ff8c98';
  }
});

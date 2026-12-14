// Каталог деталей, цвета и тарифы.

export const COLORS = [
  { id: 'red', name: 'Красный', hex: '#d8382c' },
  { id: 'orange', name: 'Оранжевый', hex: '#f4711f' },
  { id: 'yellow', name: 'Жёлтый', hex: '#f5c518' },
  { id: 'lime', name: 'Лайм', hex: '#9ccb3b' },
  { id: 'green', name: 'Зелёный', hex: '#2e9e4b' },
  { id: 'teal', name: 'Бирюзовый', hex: '#12a3a3' },
  { id: 'azure', name: 'Голубой', hex: '#2f9bdc' },
  { id: 'blue', name: 'Синий', hex: '#2b4bc4' },
  { id: 'violet', name: 'Фиолетовый', hex: '#7a45c9' },
  { id: 'pink', name: 'Розовый', hex: '#e07aa8' },
  { id: 'tan', name: 'Песочный', hex: '#d7b071' },
  { id: 'brown', name: 'Коричневый', hex: '#7a4a26' },
  { id: 'dgray', name: 'Тёмно-серый', hex: '#4c5666' },
  { id: 'lgray', name: 'Светло-серый', hex: '#b7c0cc' },
  { id: 'white', name: 'Белый', hex: '#eef1f5' },
  { id: 'black', name: 'Чёрный', hex: '#262b33' },
];

export const COLOR_MAP = Object.fromEntries(COLORS.map((c) => [c.id, c]));

// Толщина плитки-буквы: общая для геометрии и раскладки, иначе буквы висят в воздухе.
export const LETTER_THICKNESS = 0.62;

// h — высота в «плитах»: обычный кирпич = 3, низкий = 2, плита = 1, колонна = 6.
export const ITEMS = [
  { id: 'b1x1', name: 'Кирпич 1×1', group: 'bricks', kind: 'brick', w: 1, d: 1, h: 3, weight: 12 },
  { id: 'b1x2', name: 'Кирпич 1×2', group: 'bricks', kind: 'brick', w: 1, d: 2, h: 3, weight: 14 },
  { id: 'b1x3', name: 'Кирпич 1×3', group: 'bricks', kind: 'brick', w: 1, d: 3, h: 3, weight: 9 },
  { id: 'b1x4', name: 'Кирпич 1×4', group: 'bricks', kind: 'brick', w: 1, d: 4, h: 3, weight: 9 },
  { id: 'b1x6', name: 'Кирпич 1×6', group: 'bricks', kind: 'brick', w: 1, d: 6, h: 3, weight: 4 },
  { id: 'b2x2', name: 'Кирпич 2×2', group: 'bricks', kind: 'brick', w: 2, d: 2, h: 3, weight: 12 },
  { id: 'b2x3', name: 'Кирпич 2×3', group: 'bricks', kind: 'brick', w: 2, d: 3, h: 3, weight: 7 },
  { id: 'b2x4', name: 'Кирпич 2×4', group: 'bricks', kind: 'brick', w: 2, d: 4, h: 3, weight: 12 },
  { id: 'b2x6', name: 'Кирпич 2×6', group: 'bricks', kind: 'brick', w: 2, d: 6, h: 3, weight: 6 },
  { id: 'b2x8', name: 'Кирпич 2×8', group: 'bricks', kind: 'brick', w: 2, d: 8, h: 3, weight: 3 },
  { id: 'b1x1low', name: 'Кирпич 1×1 низкий', group: 'bricks', kind: 'brick', w: 1, d: 1, h: 2, weight: 6 },
  { id: 'b2x2low', name: 'Кирпич 2×2 низкий', group: 'bricks', kind: 'brick', w: 2, d: 2, h: 2, weight: 5 },
  { id: 'b1x1tall', name: 'Колонна 1×1', group: 'bricks', kind: 'brick', w: 1, d: 1, h: 6, weight: 3 },
  { id: 'b2x2tall', name: 'Кирпич 2×2 высокий', group: 'bricks', kind: 'brick', w: 2, d: 2, h: 6, weight: 3 },

  { id: 'p1x1', name: 'Плита 1×1', group: 'plates', kind: 'plate', w: 1, d: 1, h: 1, free: true, weight: 0 },
  { id: 'p1x2', name: 'Плита 1×2', group: 'plates', kind: 'plate', w: 1, d: 2, h: 1, weight: 6 },
  { id: 'p1x3', name: 'Плита 1×3', group: 'plates', kind: 'plate', w: 1, d: 3, h: 1, weight: 4 },
  { id: 'p1x4', name: 'Плита 1×4', group: 'plates', kind: 'plate', w: 1, d: 4, h: 1, weight: 4 },
  { id: 'p2x2', name: 'Плита 2×2', group: 'plates', kind: 'plate', w: 2, d: 2, h: 1, weight: 5 },
  { id: 'p2x3', name: 'Плита 2×3', group: 'plates', kind: 'plate', w: 2, d: 3, h: 1, weight: 3 },
  { id: 'p2x4', name: 'Плита 2×4', group: 'plates', kind: 'plate', w: 2, d: 4, h: 1, weight: 5 },
  { id: 'p2x6', name: 'Плита 2×6', group: 'plates', kind: 'plate', w: 2, d: 6, h: 1, weight: 2 },
  { id: 'p3x3', name: 'Плита 3×3', group: 'plates', kind: 'plate', w: 3, d: 3, h: 1, weight: 2 },

  { id: 's2x2', name: 'Скос 2×2', group: 'shapes', kind: 'slope', w: 2, d: 2, h: 3, weight: 4 },
  { id: 's2x4', name: 'Скос 2×4', group: 'shapes', kind: 'slope', w: 2, d: 4, h: 3, weight: 2 },
  { id: 'slope1x2', name: 'Скос 1×2', group: 'shapes', kind: 'slope', w: 1, d: 2, h: 2, weight: 4 },
  { id: 'cyl1', name: 'Цилиндр 1×1', group: 'shapes', kind: 'cylinder', w: 1, d: 1, h: 3, weight: 6 },
  { id: 'cyl2', name: 'Цилиндр 2×2', group: 'shapes', kind: 'cylinder', w: 2, d: 2, h: 3, weight: 4 },
  { id: 'cone1', name: 'Конус 1×1', group: 'shapes', kind: 'cone', w: 1, d: 1, h: 3, weight: 3 },
  { id: 'dome2', name: 'Купол 2×2', group: 'shapes', kind: 'dome', w: 2, d: 2, h: 2, weight: 2 },
  { id: 'arch1x4', name: 'Арка 1×4', group: 'shapes', kind: 'arch', w: 1, d: 4, h: 3, weight: 2 },
  { id: 'roof2x2', name: 'Крыша 2×2', group: 'shapes', kind: 'roof', w: 2, d: 2, h: 3, weight: 2 },
  { id: 'rplate1', name: 'Плита круглая 1×1', group: 'shapes', kind: 'roundPlate', w: 1, d: 1, h: 1, weight: 4 },

  { id: 'fig', name: 'Человечек', group: 'special', kind: 'figure', w: 2, d: 2, h: 10, fixed: true },
  { id: 'wheelS', name: 'Колесо малое с осью', group: 'special', kind: 'wheelS', w: 1, d: 1, h: 3, fixed: true, studColor: 'dgray' },
  { id: 'wheelL', name: 'Колесо большое с осью', group: 'special', kind: 'wheelL', w: 2, d: 2, h: 5, fixed: true, studColor: 'dgray' },

  { id: 'window', name: 'Окно', group: 'decor', kind: 'decor', decor: 'window', set: 'city', w: 2, d: 2, h: 3, fixed: true, decorCount: 4 },
  { id: 'door', name: 'Дверь', group: 'decor', kind: 'decor', decor: 'door', set: 'city', w: 2, d: 1, h: 3, fixed: true, decorCount: 2 },
  { id: 'fence', name: 'Забор', group: 'decor', kind: 'decor', decor: 'fence', set: 'city', w: 1, d: 4, h: 3, fixed: true, decorCount: 4 },
  { id: 'tree', name: 'Дерево', group: 'decor', kind: 'decor', decor: 'tree', set: 'nature', w: 2, d: 2, h: 8, fixed: true, decorCount: 3 },
  { id: 'bush', name: 'Куст', group: 'decor', kind: 'decor', decor: 'bush', set: 'nature', w: 1, d: 1, h: 3, fixed: true, decorCount: 4 },
  { id: 'flower', name: 'Цветок', group: 'decor', kind: 'decor', decor: 'flower', set: 'nature', w: 1, d: 1, h: 3, fixed: true, decorCount: 4 },
  { id: 'lamp', name: 'Фонарь', group: 'decor', kind: 'decor', decor: 'lamp', set: 'town', w: 1, d: 1, h: 9, fixed: true, decorCount: 4 },
  { id: 'bench', name: 'Скамейка', group: 'decor', kind: 'decor', decor: 'bench', set: 'town', w: 2, d: 1, h: 3, fixed: true, decorCount: 3 },
  { id: 'flag', name: 'Флаг', group: 'decor', kind: 'decor', decor: 'flag', set: 'town', w: 1, d: 1, h: 9, fixed: true, decorCount: 2 },
];

export const ITEM_MAP = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export const GROUPS = [
  { id: 'bricks', name: 'Кирпичи' },
  { id: 'plates', name: 'Плиты' },
  { id: 'shapes', name: 'Формы' },
  { id: 'special', name: 'Особые' },
  { id: 'decor', name: 'Декор' },
];

// Где у детали шипы: сетка клеток (в координатах детали, sx/sz могут быть дробными).
export function itemStudCells(item) {
  if (!item) return [];
  const grid = [];
  if (item.kind === 'brick' || item.kind === 'plate' || item.kind === 'arch') {
    for (let x = 0; x < item.w; x++) for (let z = 0; z < item.d; z++) grid.push([x, z]);
    return grid;
  }
  const cx = (item.w - 1) / 2;
  const cz = (item.d - 1) / 2;
  if (item.kind === 'cylinder' || item.kind === 'cone' || item.kind === 'dome' || item.kind === 'roundPlate') {
    return [[cx, cz]];
  }
  if (item.kind === 'wheelS') return [[cx, cz]];
  if (item.kind === 'wheelL') {
    for (let x = 0; x < item.w; x++) for (let z = 0; z < item.d; z++) grid.push([x, z]);
    return grid;
  }
  return grid;
}

export const PLANS = {
  basic: {
    id: 'basic', name: 'Старт', price: 50, pieces: 40, field: 20,
    figures: 0, wheelsS: 0, wheelsL: 0, accent: '#57a6ff',
    tagline: '40 деталей · поле 20×20',
  },
  pro: {
    id: 'pro', name: 'Мастер', price: 100, pieces: 100, field: 40,
    figures: 2, wheelsS: 0, wheelsL: 0, accent: '#5ad0a8',
    tagline: '100 деталей · 2 человечка · поле 40×40',
  },
  max: {
    id: 'max', name: 'Архитектор', price: 150, pieces: 200, field: 60,
    figures: 5, wheelsS: 4, wheelsL: 4, accent: '#ffc44d',
    tagline: '200 деталей · 5 человечков · 8 колёс · поле 60×60',
  },
};

export const PLAN_ORDER = ['basic', 'pro', 'max'];

export const DECOR_SETS = [
  { id: 'city', name: 'Окна и двери', price: 150, icon: 'window', desc: 'Окна, двери и забор — чтобы дом стал домом.' },
  { id: 'nature', name: 'Природа', price: 250, icon: 'tree', desc: 'Деревья, кусты и цветы для уюта.' },
  { id: 'town', name: 'Город', price: 400, icon: 'lamp', desc: 'Фонари, скамейки и флаги.' },
];

/* ---------------------------------------------------------------- палитра */

export function paletteFor(plan, unlockedSets = []) {
  const counts = {};
  const specialPieces = (plan.figures || 0) + (plan.wheelsS || 0) + (plan.wheelsL || 0);
  const brickBudget = Math.max(0, plan.pieces - specialPieces);
  const weighted = ITEMS.filter((i) => !i.set && i.weight);
  const weightSum = weighted.reduce((a, i) => a + i.weight, 0) || 1;

  // Каждому виду деталей — хотя бы по одной, остаток делим по весам.
  const base = brickBudget >= weighted.length ? 1 : 0;
  let rest = brickBudget - base * weighted.length;
  const shares = weighted.map((item) => {
    const exact = (rest * item.weight) / weightSum;
    const whole = Math.floor(exact);
    counts[item.id] = base + whole;
    return { id: item.id, rem: exact - whole };
  });
  rest -= weighted.reduce((a, item) => a + (counts[item.id] - base), 0);
  shares.sort((a, b) => b.rem - a.rem);
  for (let i = 0; rest > 0 && shares.length; i = (i + 1) % shares.length) {
    counts[shares[i].id]++;
    rest--;
  }

  counts.fig = plan.figures || 0;
  counts.wheelS = plan.wheelsS || 0;
  counts.wheelL = plan.wheelsL || 0;

  for (const set of DECOR_SETS) {
    if (!unlockedSets.includes(set.id)) continue;
    for (const item of ITEMS) {
      if (item.set === set.id) counts[item.id] = item.decorCount || 0;
    }
  }

  let total = 0;
  for (const n of Object.values(counts)) total += n;
  return { counts, total };
}

/* ------------------------------------------------------------------ иконки */

const esc = (s) => String(s).replace(/"/g, '&quot;');

function studsSVG(w, d, cell, x0, y0) {
  let out = '';
  for (let x = 0; x < w; x++) {
    for (let z = 0; z < d; z++) {
      const cx = x0 + (x + 0.5) * cell;
      const cy = y0 + (z + 0.5) * cell;
      out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(cell * 0.27).toFixed(1)}" fill="rgba(255,255,255,.30)"/>`;
      out += `<circle cx="${cx.toFixed(1)}" cy="${(cy - cell * 0.06).toFixed(1)}" r="${(cell * 0.19).toFixed(1)}" fill="rgba(255,255,255,.16)"/>`;
    }
  }
  return out;
}

function bodySVG(w, d, color, { slope = false } = {}) {
  const span = Math.max(w, d);
  const cell = 64 / span;
  const bw = w * cell;
  const bd = d * cell;
  const x0 = (88 - bw) / 2 + 6;
  const y0 = (88 - bd) / 2 + 6;
  if (slope) {
    const pts = `${x0},${y0} ${x0 + bw},${y0} ${x0 + bw},${y0 + bd} ${x0},${y0 + bd * 0.18}`;
    return `<polygon points="${pts}" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>`;
  }
  return (
    `<rect x="${x0}" y="${y0}" width="${bw}" height="${bd}" rx="${Math.min(6, cell * 0.22)}" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>` +
    studsSVG(w, d, cell, x0, y0)
  );
}

function figureSVG(color) {
  return `
    <circle cx="44" cy="23" r="11" fill="#f2c53d" stroke="rgba(0,0,0,.25)"/>
    <rect x="37" y="12" width="14" height="6" rx="3" fill="#2b2f38"/>
    <path d="M33 36 h22 l3 24 h-8 l-2 -14 -2 14 h-8 l-1 -14 -2 14 h-8 z" fill="${color}" stroke="rgba(0,0,0,.18)"/>
    <rect x="30" y="36" width="8" height="19" rx="4" fill="${color}" opacity=".85"/>
    <rect x="50" y="36" width="8" height="19" rx="4" fill="${color}" opacity=".85"/>
    <rect x="35" y="62" width="8" height="22" rx="3" fill="#39404d"/>
    <rect x="45" y="62" width="8" height="22" rx="3" fill="#39404d"/>
    <circle cx="31" cy="57" r="4" fill="#f2c53d"/><circle cx="57" cy="57" r="4" fill="#f2c53d"/>
  `;
}

function roundSVG(color) {
  return `<circle cx="45" cy="45" r="33" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>` +
    `<circle cx="45" cy="45" r="16" fill="rgba(255,255,255,.22)"/>` +
    `<circle cx="45" cy="43" r="10" fill="rgba(255,255,255,.24)"/>`;
}

function coneSVG(color) {
  return `<ellipse cx="45" cy="72" rx="23" ry="7" fill="${color}" opacity=".75"/>` +
    `<path d="M45 12 L68 72 H22 Z" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<circle cx="45" cy="18" r="5" fill="rgba(255,255,255,.32)"/>`;
}

function domeSVG(color) {
  return `<path d="M11 66 A34 40 0 0 1 79 66 Z" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>` +
    `<rect x="11" y="62" width="68" height="10" rx="5" fill="${color}" stroke="rgba(255,255,255,.25)"/>` +
    `<circle cx="45" cy="20" r="5" fill="rgba(255,255,255,.3)"/>`;
}

function archSVG(color) {
  return `<path d="M18 78 V40 A27 27 0 0 1 72 40 V78 H54 V46 A9 9 0 0 0 36 46 V78 Z" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-linejoin="round"/>`;
}

function roofSVG(color) {
  return `<polygon points="45,12 80,76 10,76" fill="${color}" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<line x1="45" y1="12" x2="45" y2="76" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>`;
}

function wheelSVG(big) {
  const r = big ? 24 : 20;
  const bw = big ? 34 : 26;
  const top = big ? 12 : 16;
  const bottom = big ? 40 : 38;
  return `
    <circle cx="45" cy="${top - 4}" r="5" fill="#6b778a"/>
    <rect x="${45 - bw / 2}" y="${top}" width="${bw}" height="${bottom - top}" rx="5" fill="#4c5666" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>
    <circle cx="45" cy="60" r="${r}" fill="#22262e" stroke="#4a515e" stroke-width="3"/>
    <circle cx="45" cy="60" r="${r * 0.48}" fill="#b7c0cc" stroke="rgba(0,0,0,.3)" stroke-width="2"/>
    <circle cx="45" cy="60" r="${r * 0.18}" fill="#8e97a5"/>
    ${[0, 60, 120].map((a) => `<line x1="45" y1="60" x2="${45 + Math.cos((a * Math.PI) / 180) * r * 0.42}" y2="${60 + Math.sin((a * Math.PI) / 180) * r * 0.42}" stroke="#6b778a" stroke-width="3"/>`).join('')}
  `;
}

const DECOR_ART = {
  window: `<rect x="24" y="20" width="40" height="46" rx="4" fill="#e9eef5" stroke="rgba(0,0,0,.2)"/><rect x="30" y="26" width="28" height="34" fill="#8ec7e8"/><line x1="44" y1="26" x2="44" y2="60" stroke="#e9eef5" stroke-width="4"/><line x1="30" y1="43" x2="58" y2="43" stroke="#e9eef5" stroke-width="4"/>`,
  door: `<rect x="30" y="16" width="30" height="56" rx="3" fill="#8a5a34" stroke="rgba(0,0,0,.25)"/><rect x="35" y="22" width="20" height="20" fill="#a9754a"/><rect x="35" y="46" width="20" height="18" fill="#a9754a"/><circle cx="55" cy="48" r="2.4" fill="#f5c518"/>`,
  fence: `<rect x="18" y="32" width="52" height="6" rx="2" fill="#eef1f5"/><rect x="18" y="48" width="52" height="6" rx="2" fill="#eef1f5"/>${[20, 34, 48, 62].map((x) => `<rect x="${x}" y="24" width="7" height="40" rx="2" fill="#f7f9fc"/>`).join('')}`,
  tree: `<rect x="40" y="52" width="10" height="28" rx="3" fill="#7a4a26"/><circle cx="45" cy="36" r="20" fill="#2e9e4b"/><circle cx="31" cy="44" r="13" fill="#38b158"/><circle cx="59" cy="44" r="13" fill="#38b158"/><circle cx="45" cy="26" r="12" fill="#4ec46c"/>`,
  bush: `<circle cx="34" cy="52" r="14" fill="#2e9e4b"/><circle cx="56" cy="52" r="14" fill="#38b158"/><circle cx="45" cy="42" r="14" fill="#4ec46c"/>`,
  flower: `<rect x="43" y="46" width="4" height="34" fill="#2e9e4b"/>${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse cx="${45 + Math.cos((a * Math.PI) / 180) * 11}" cy="${42 + Math.sin((a * Math.PI) / 180) * 11}" rx="7" ry="7" fill="#ef6fa8"/>`).join('')}<circle cx="45" cy="42" r="7" fill="#f5c518"/>`,
  lamp: `<rect x="42" y="26" width="6" height="54" fill="#4c5666"/><rect x="34" y="78" width="22" height="5" rx="2" fill="#4c5666"/><rect x="32" y="14" width="26" height="16" rx="4" fill="#ffd97a"/><rect x="32" y="14" width="26" height="5" rx="2" fill="#4c5666"/>`,
  bench: `<rect x="20" y="40" width="50" height="7" rx="2" fill="#b07a45"/><rect x="20" y="52" width="50" height="7" rx="2" fill="#b07a45"/><rect x="24" y="59" width="6" height="20" fill="#4c5666"/><rect x="60" y="59" width="6" height="20" fill="#4c5666"/>`,
  flag: `<rect x="42" y="12" width="4" height="68" fill="#9aa4b2"/><path d="M46 16 h32 l-8 12 8 12 h-32 z" fill="#d8382c"/>`,
};

export function iconSVG(item, colorHex = '#d8382c') {
  if (!item) return '';
  let art = '';
  if (item.kind === 'brick' || item.kind === 'plate') art = bodySVG(item.w, item.d, colorHex);
  else if (item.kind === 'slope') art = bodySVG(item.w, item.d, colorHex, { slope: true });
  else if (item.kind === 'cylinder' || item.kind === 'roundPlate') art = roundSVG(colorHex);
  else if (item.kind === 'cone') art = coneSVG(colorHex);
  else if (item.kind === 'dome') art = domeSVG(colorHex);
  else if (item.kind === 'arch') art = archSVG(colorHex);
  else if (item.kind === 'roof') art = roofSVG(colorHex);
  else if (item.kind === 'figure') art = figureSVG(colorHex);
  else if (item.kind === 'wheelS') art = wheelSVG(false);
  else if (item.kind === 'wheelL') art = wheelSVG(true);
  else art = DECOR_ART[item.decor] || '';
  return `<svg viewBox="0 0 90 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${art}</svg>`;
}

export function setIconSVG(iconId) {
  const item = ITEMS.find((i) => i.decor === iconId) || { decor: iconId };
  return iconSVG(item);
}

export const GROUP_ITEMS = (group, unlockedSets = []) =>
  ITEMS.filter((i) => {
    if (i.group !== group) return false;
    if (i.set && !unlockedSets.includes(i.set)) return true; // показываем как заблокированное
    return true;
  });

export const isItemUnlocked = (item, unlockedSets) => !item.set || unlockedSets.includes(item.set);

export const itemColorizable = (item) => !item.fixed;

export { esc };

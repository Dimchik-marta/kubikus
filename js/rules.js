// Чистые правила расстановки — используются и движком, и хранилищем.
import { ITEM_MAP } from './catalog.js';

export const itemOf = (brick) => ITEM_MAP[brick.type] || ITEM_MAP.b1x2;

export function footprint(brick) {
  const item = itemOf(brick);
  const rot = ((brick.rot || 0) % 4 + 4) % 4;
  return rot % 2 ? { w: item.d, d: item.w, h: item.h } : { w: item.w, d: item.d, h: item.h };
}

export const cellKey = (x, z) => `${x},${z}`;

export function buildOccupancy(bricks, field) {
  const map = new Map();
  for (const b of bricks) {
    const f = footprint(b);
    for (let dx = 0; dx < f.w; dx++) {
      for (let dz = 0; dz < f.d; dz++) {
        const x = b.x + dx;
        const z = b.z + dz;
        if (x < 0 || z < 0 || x >= field || z >= field) continue;
        const key = cellKey(x, z);
        let list = map.get(key);
        if (!list) map.set(key, (list = []));
        list.push(b);
      }
    }
  }
  return map;
}

export function canPlace({ bricks, occ, field, item, x, z, level, rot, ignoreUid = null }) {
  if (!item) return { ok: false, reason: 'no-item' };
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(level)) return { ok: false, reason: 'bounds' };
  const eff = rot % 2 ? { w: item.d, d: item.w, h: item.h } : { w: item.w, d: item.d, h: item.h };
  if (level < 0) return { ok: false, reason: 'level' };
  if (x < 0 || z < 0 || x + eff.w > field || z + eff.d > field) return { ok: false, reason: 'bounds' };

  const top = level + eff.h;
  let support = level === 0;

  for (let dx = 0; dx < eff.w; dx++) {
    for (let dz = 0; dz < eff.d; dz++) {
      const list = occ.get(cellKey(x + dx, z + dz));
      if (!list) continue;
      for (const other of list) {
        if (other.uid === ignoreUid) continue;
        const of = footprint(other);
        const oTop = other.level + of.h;
        if (level < oTop && other.level < top) return { ok: false, reason: 'collision' };
        if (oTop === level) support = true;
      }
    }
  }
  if (!support) return { ok: false, reason: 'support' };
  return { ok: true, eff };
}

export function maxTop(bricks) {
  let m = 0;
  for (const b of bricks) {
    const f = footprint(b);
    m = Math.max(m, b.level + f.h);
  }
  return m;
}

export function usedTypes(bricks) {
  const set = new Set();
  for (const b of bricks) set.add(b.type);
  return set;
}

export function usedColors(bricks) {
  const set = new Set();
  for (const b of bricks) if (!itemOf(b).fixed) set.add(b.color);
  return set;
}

export function fitBrickToField(brick, field) {
  const f = footprint(brick);
  return {
    ...brick,
    x: Math.min(Math.max(0, brick.x), Math.max(0, field - f.w)),
    z: Math.min(Math.max(0, brick.z), Math.max(0, field - f.d)),
  };
}

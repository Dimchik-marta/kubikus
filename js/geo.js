// Геометрия деталей: тела, шипы, фигурки, колёса, декор.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LETTER_THICKNESS } from './catalog.js';

const cache = new Map();

function paint(geo, hex) {
  const color = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function box(w, h, d, hex, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y + h / 2, z);
  return paint(g, hex);
}

// Заготовка без цвета для цветных деталей (окрашиваются цветом экземпляра).
function rawBox(w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y + h / 2, z);
  return g;
}

function cyl(rTop, rBot, h, seg, hex, x = 0, y = 0, z = 0, axis = 'y') {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return paint(g, hex);
}

function sphere(r, hex, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(r, 18, 12);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return paint(g, hex);
}

function merge(parts) {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('merge failed');
  merged.computeVertexNormals();
  return merged;
}

/* ------------------------------------------------------------------ кирпич */

function brickBody(item) {
  const gap = 0.035;
  const g = new RoundedBoxGeometry(item.w - gap, item.h - gap, item.d - gap, 2, 0.055);
  g.translate(0, item.h / 2, 0);
  return g;
}

function slopeBody(item) {
  const { w, d, h } = item;
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0);
  shape.lineTo(d / 2, 0);
  shape.lineTo(-d / 2, h - 0.03);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: w - 0.04, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -(w - 0.04) / 2);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function cylinderBody(item) {
  const radius = Math.min(item.w, item.d) / 2 - 0.035;
  const h = item.h - 0.035;
  const g = new THREE.CylinderGeometry(radius, radius, h, 28, 1);
  g.translate(0, h / 2, 0);
  return g;
}

function coneBody(item) {
  const radius = Math.min(item.w, item.d) / 2 - 0.035;
  const h = item.h - 0.035;
  const g = new THREE.CylinderGeometry(radius * 0.34, radius, h, 26, 1);
  g.translate(0, h / 2, 0);
  return g;
}

function domeBody(item) {
  const radius = Math.min(item.w, item.d) / 2 - 0.035;
  const top = item.h - 0.035;
  const dome = new THREE.SphereGeometry(radius, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, top / radius, 1);
  const base = new THREE.CylinderGeometry(radius, radius, 0.12, 28, 1);
  base.translate(0, 0.06, 0);
  const g = mergeGeometries([dome, base], false);
  if (!g) throw new Error('merge failed');
  g.computeVertexNormals();
  return g;
}

function archBody(item) {
  const gap = 0.04;
  const legW = Math.min(0.55, item.d / 5);
  const beamH = Math.min(1.2, item.h * 0.4);
  const parts = [
    rawBox(item.w - gap, beamH, item.d - gap, 0, item.h - beamH, 0),
    rawBox(item.w - gap, item.h - beamH, legW, 0, 0, -item.d / 2 + legW / 2 + gap / 2),
    rawBox(item.w - gap, item.h - beamH, legW, 0, 0, item.d / 2 - legW / 2 - gap / 2),
  ];
  return merge(parts);
}

function roofBody(item) {
  const { w, d, h } = item;
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2 + 0.02, 0);
  shape.lineTo(d / 2 - 0.02, 0);
  shape.lineTo(0, h - 0.02);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: w - 0.04, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -(w - 0.04) / 2);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

export function studGeometry() {
  if (cache.has('stud')) return cache.get('stud');
  const parts = [];
  const body = new THREE.CylinderGeometry(0.29, 0.315, 0.4, 18);
  body.translate(0, 0.2, 0);
  parts.push(body);
  const cap = new THREE.SphereGeometry(0.29, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(1, 0.5, 1);
  cap.translate(0, 0.4, 0);
  parts.push(cap);
  const g = mergeGeometries(parts, false);
  cache.set('stud', g);
  return g;
}

/* ----------------------------------------------------------------- колёса */

function wheelGeometry(item) {
  const key = `wheel:${item.id}`;
  if (cache.has(key)) return cache.get(key);
  const big = item.kind === 'wheelL';
  const outerR = big ? 1.45 : 1.0;
  const tube = big ? 0.34 : 0.25;
  const r = outerR - tube;
  const tireW = big ? 0.86 : 0.62;
  const cy = outerR;
  const tire = new THREE.TorusGeometry(r, tube, 12, 30);
  tire.rotateY(Math.PI / 2);
  tire.translate(0, cy, 0);
  paint(tire, '#23262d');
  const hub = cyl(r * 0.52, r * 0.52, tireW * 1.02, 18, '#b9c1cc', 0, cy, 0, 'x');
  const inner = cyl(r * 0.24, r * 0.24, tireW * 1.1, 12, '#8e97a5', 0, cy, 0, 'x');
  const axle = cyl(0.1, 0.1, tireW + 0.36, 10, '#d6dde8', 0, cy, 0, 'x');
  const parts = [tire, hub, inner, axle];
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.BoxGeometry(tireW * 0.9, r * 0.9, 0.1);
    spoke.rotateX((i * Math.PI) / 3);
    spoke.translate(0, cy, 0);
    paint(spoke, '#9aa4b2');
    parts.push(spoke);
  }
  // Ось-платформа над колесом: на её шипы ставится корпус, а колесо даёт зазор до земли.
  const mountH = item.h - outerR * 2;
  parts.push(box(item.w - 0.1, mountH, item.d - 0.1, '#4c5666', 0, outerR * 2, 0));
  parts.push(cyl(0.26, 0.3, 0.34, 14, '#39404d', 0, outerR * 2 - 0.1, 0));
  const g = merge(parts);
  cache.set(key, g);
  return g;
}

/* --------------------------------------------------------------- человечек */

function figureGeometry() {
  if (cache.has('figure')) return cache.get('figure');
  const legs = '#39404d';
  const hip = '#2d323c';
  const shirt = '#d8382c';
  const skin = '#f2c53d';
  const hair = '#2b2f38';
  const parts = [
    box(0.62, 3.2, 0.66, legs, -0.4, 0, 0),
    box(0.62, 3.2, 0.66, legs, 0.4, 0, 0),
    box(1.45, 0.75, 0.76, hip, 0, 3.15, 0),
    box(1.5, 2.9, 0.86, shirt, 0, 3.85, 0),
    box(0.44, 2.5, 0.6, shirt, -0.97, 4.1, 0),
    box(0.44, 2.5, 0.6, shirt, 0.97, 4.1, 0),
    box(0.5, 0.5, 0.55, skin, -0.97, 3.6, 0),
    box(0.5, 0.5, 0.55, skin, 0.97, 3.6, 0),
    cyl(0.4, 0.4, 0.35, 14, skin, 0, 6.75, 0),
    cyl(0.62, 0.62, 1.35, 20, skin, 0, 7.2, 0),
    sphere(0.62, skin, 0, 7.9, 0, 1, 0.5, 1),
    box(1.3, 0.42, 1.26, hair, 0, 8.15, 0),
    box(1.32, 0.55, 0.26, hair, 0, 7.75, -0.55),
    box(0.13, 0.16, 0.06, '#23262d', -0.24, 8.0, 0.6),
    box(0.13, 0.16, 0.06, '#23262d', 0.24, 8.0, 0.6),
    box(0.36, 0.07, 0.06, '#8a5a34', 0, 7.75, 0.6),
  ];
  const g = merge(parts);
  cache.set('figure', g);
  return g;
}

/* ------------------------------------------------------------------ декор */

function windowGeometry() {
  if (cache.has('decor:window')) return cache.get('decor:window');
  const frame = '#eef1f5';
  const glass = '#8ec7e8';
  const parts = [
    box(1.9, 2.9, 0.3, frame, 0, 0.02, 0),
    box(1.45, 2.3, 0.34, glass, 0, 0.32, 0.005),
    box(0.14, 2.3, 0.4, frame, 0, 0.32, 0.01),
    box(1.45, 0.12, 0.4, frame, 0, 1.39, 0.01),
  ];
  const g = merge(parts);
  cache.set('decor:window', g);
  return g;
}

function doorGeometry() {
  if (cache.has('decor:door')) return cache.get('decor:door');
  const wood = '#8a5a34';
  const dark = '#6d4526';
  const parts = [
    box(1.85, 2.9, 0.3, wood, 0, 0.02, 0),
    box(1.5, 2.55, 0.34, dark, 0, 0.2, 0.005),
    box(1.2, 1.05, 0.4, '#a9754a', 0, 1.5, 0.01),
    box(1.2, 0.95, 0.4, '#a9754a', 0, 0.35, 0.01),
    sphere(0.11, '#f5c518', 0.55, 1.45, 0.22),
  ];
  const g = merge(parts);
  cache.set('decor:door', g);
  return g;
}

function fenceGeometry() {
  if (cache.has('decor:fence')) return cache.get('decor:fence');
  const parts = [
    box(0.24, 0.18, 3.9, '#eef1f5', 0, 2.35, 0),
    box(0.24, 0.18, 3.9, '#eef1f5', 0, 0.85, 0),
  ];
  for (let i = 0; i < 4; i++) {
    parts.push(box(0.28, 2.9, 0.28, '#f7f9fc', 0, 0, -1.42 + i * 0.95));
  }
  const g = merge(parts);
  cache.set('decor:fence', g);
  return g;
}

function treeGeometry() {
  if (cache.has('decor:tree')) return cache.get('decor:tree');
  const parts = [
    cyl(0.26, 0.34, 3.4, 12, '#7a4a26', 0, 1.7, 0),
    sphere(1.6, '#2e9e4b', 0, 4.6, 0, 1, 0.95, 1),
    sphere(1.05, '#3cb45c', -0.75, 3.7, 0.15),
    sphere(1.0, '#3cb45c', 0.78, 3.55, -0.2),
    sphere(0.85, '#5ac96f', 0.1, 5.6, 0.1),
    sphere(0.7, '#4ec46c', -0.55, 4.9, -0.7),
  ];
  const g = merge(parts);
  cache.set('decor:tree', g);
  return g;
}

function bushGeometry() {
  if (cache.has('decor:bush')) return cache.get('decor:bush');
  const parts = [
    sphere(0.72, '#2e9e4b', 0, 0.8, 0, 1, 0.85, 1),
    sphere(0.55, '#3cb45c', -0.4, 0.55, 0.25),
    sphere(0.52, '#4ec46c', 0.42, 0.5, -0.2),
    sphere(0.45, '#5ac96f', 0.05, 1.15, 0.05),
  ];
  const g = merge(parts);
  cache.set('decor:bush', g);
  return g;
}

function flowerGeometry() {
  if (cache.has('decor:flower')) return cache.get('decor:flower');
  const parts = [cyl(0.07, 0.09, 2.2, 8, '#2e9e4b', 0, 1.1, 0)];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    parts.push(sphere(0.3, '#ef6fa8', Math.cos(a) * 0.36, 2.25, Math.sin(a) * 0.36, 1, 0.7, 1));
  }
  parts.push(sphere(0.24, '#f5c518', 0, 2.28, 0, 1, 0.8, 1));
  parts.push(box(0.36, 0.1, 0.2, '#3cb45c', 0.18, 1.1, 0.1));
  const g = merge(parts);
  cache.set('decor:flower', g);
  return g;
}

function lampGeometry() {
  if (cache.has('decor:lamp')) return cache.get('decor:lamp');
  const parts = [
    cyl(0.34, 0.42, 0.24, 12, '#4c5666', 0, 0.12, 0),
    cyl(0.13, 0.16, 8.4, 10, '#4c5666', 0, 4.4, 0),
    box(0.8, 0.16, 0.8, '#4c5666', 0, 8.6, 0),
    box(0.6, 0.55, 0.6, '#ffd97a', 0, 8.15, 0),
  ];
  const g = merge(parts);
  cache.set('decor:lamp', g);
  return g;
}

function benchGeometry() {
  if (cache.has('decor:bench')) return cache.get('decor:bench');
  const parts = [
    box(1.9, 0.16, 0.55, '#b07a45', 0, 1.25, 0),
    box(1.9, 0.16, 0.24, '#b07a45', 0, 1.85, -0.26),
    box(1.9, 0.16, 0.24, '#b07a45', 0, 2.25, -0.26),
    box(0.18, 1.25, 0.5, '#4c5666', -0.78, 0, 0),
    box(0.18, 1.25, 0.5, '#4c5666', 0.78, 0, 0),
    box(0.16, 2.4, 0.16, '#4c5666', -0.78, 0.2, -0.3),
    box(0.16, 2.4, 0.16, '#4c5666', 0.78, 0.2, -0.3),
  ];
  const g = merge(parts);
  cache.set('decor:bench', g);
  return g;
}

function flagGeometry() {
  if (cache.has('decor:flag')) return cache.get('decor:flag');
  const parts = [
    cyl(0.28, 0.36, 0.28, 12, '#4c5666', 0, 0.14, 0),
    cyl(0.08, 0.1, 8.4, 10, '#9aa4b2', 0, 4.3, 0),
    box(1.5, 1.05, 0.08, '#d8382c', 0.75, 7.1, 0),
    sphere(0.16, '#f5c518', 0, 8.6, 0),
  ];
  const g = merge(parts);
  cache.set('decor:flag', g);
  return g;
}

const DECOR_BUILDERS = {
  window: windowGeometry,
  door: doorGeometry,
  fence: fenceGeometry,
  tree: treeGeometry,
  bush: bushGeometry,
  flower: flowerGeometry,
  lamp: lampGeometry,
  bench: benchGeometry,
  flag: flagGeometry,
};

export function itemGeometry(item) {
  if (cache.has(item.id)) return cache.get(item.id);
  let g;
  switch (item.kind) {
    case 'brick':
    case 'plate':
      g = brickBody(item);
      break;
    case 'slope':
      g = slopeBody(item);
      break;
    case 'cylinder':
    case 'roundPlate':
      g = cylinderBody(item);
      break;
    case 'cone':
      g = coneBody(item);
      break;
    case 'dome':
      g = domeBody(item);
      break;
    case 'arch':
      g = archBody(item);
      break;
    case 'roof':
      g = roofBody(item);
      break;
    case 'letter':
      g = letterGeometry();
      break;
    case 'figure':
      g = figureGeometry();
      break;
    case 'wheelS':
    case 'wheelL':
      g = wheelGeometry(item);
      break;
    default:
      g = (DECOR_BUILDERS[item.decor] || bushGeometry)();
  }
  cache.set(item.id, g);
  return g;
}

export function letterGeometry() {
  if (cache.has('letter')) return cache.get('letter');
  // Высота чуть больше шипа базы, иначе шипы торчат из плитки.
  const g = new RoundedBoxGeometry(0.96, LETTER_THICKNESS, 0.96, 2, 0.05);
  g.translate(0, LETTER_THICKNESS / 2, 0);
  cache.set('letter', g);
  return g;
}

export function createBodyMaterial() {
  return new THREE.MeshStandardMaterial({
    roughness: 0.32,
    metalness: 0.05,
    envMapIntensity: 0.85,
  });
}

export function createFixedMaterial() {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.4,
    metalness: 0.06,
    envMapIntensity: 0.85,
  });
}

export function createGhostMaterial(hex) {
  return new THREE.MeshStandardMaterial({
    color: hex,
    transparent: true,
    opacity: 0.58,
    roughness: 0.3,
    metalness: 0.05,
    emissive: new THREE.Color(hex),
    emissiveIntensity: 0.3,
    depthWrite: false,
  });
}

export { cache as geometryCache };

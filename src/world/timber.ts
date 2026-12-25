import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { std } from '../core/materials';
import { patch } from './teachmats';
import { fadedPaint } from './aging';
import { canvas, toTex } from '../core/textures';
import { lathe } from './stone';

/* Parts of traditional timber buildings: ridge beasts, bracket sets, rafters, open fretwork, leaning benches, the dragon panel.
   Which parts the buildings have, their colours and proportions follow the photographs kept with the project (not in this repository, see
   research/README.md); profiles too small to make out there are the customary ones (清式做法). */
type Adder = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, o?: any) => unknown };
const plain = { cast: false };
const memo = <T>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };

/** flat outline, given thickness, its middle on z = 0 */
function cut(pts: [number, number][], depth: number, bevel = 0, smooth = false) {
  const v = pts.map(([x, y]) => new THREE.Vector2(x, y)), s = new THREE.Shape();
  if (smooth) { s.moveTo(v[0].x, v[0].y); s.splineThru(v.slice(1)); s.closePath(); } else s.setFromPoints(v);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: smooth ? 2 : 4 });
  return g.translate(0, 0, -depth / 2 + bevel);
}

/** 正吻: the dragon at the end of the main ridge, 1 high; it bites the ridge on its -x side and curls its tail back over it */
const owl = memo(() => cut([[0.30, 0], [0.34, 0.30], [0.32, 0.58], [0.22, 0.82], [0.04, 0.97], [-0.16, 1.0], [-0.30, 0.92], [-0.31, 0.80], [-0.20, 0.76], [-0.12, 0.82], [-0.05, 0.74], [-0.08, 0.60], [-0.20, 0.52], [-0.34, 0.50], [-0.46, 0.42], [-0.38, 0.34], [-0.24, 0.30], [-0.38, 0.20], [-0.42, 0.06], [-0.34, 0]], 0.26, 0.035, true));
/** 走兽: a small seated beast, 1 high, looking along +x */
export const ridgeBeast = memo(() => cut([[-0.30, 0], [-0.40, 0.22], [-0.52, 0.48], [-0.42, 0.52], [-0.30, 0.36], [-0.20, 0.58], [-0.06, 0.74], [-0.10, 0.96], [0.02, 0.88], [0.12, 0.98], [0.20, 0.84], [0.40, 0.76], [0.38, 0.66], [0.20, 0.62], [0.16, 0.44], [0.22, 0.10], [0.32, 0]], 0.36, 0.05));
/** 仙人: the rider at the very corner */
const rider = memo(() => cut([[-0.36, 0], [-0.44, 0.34], [-0.20, 0.44], [-0.14, 0.76], [-0.08, 1.0], [0.06, 1.0], [0.08, 0.80], [0.16, 0.52], [0.40, 0.56], [0.50, 0.44], [0.34, 0.32], [0.24, 0]], 0.34, 0.05));

/** Ridge end at `F` (x points away from the ridge), h high. */
export function ridgeEnd(b: Adder, F: THREE.Matrix4, h: number, m: THREE.Material) { b.add(owl(), m, F.clone().multiply(mat4(0, 0, 0, 0, h, h, h))); }
/** Row of beasts down a hip: `at` gives a point for t = 0 (top) .. 1 (corner). */
export function hipBeasts(b: Adder, at: (t: number) => THREE.Vector3, F: THREE.Matrix4, h: number, m: THREE.Material, n = 5) {
  for (let k = 0; k <= n; k++) {
    const t = 0.97 - k * 0.045 - (k === n ? 0.05 : 0), p = at(t), q = at(t + 0.02), ry = Math.atan2(-(q.z - p.z), q.x - p.x), s = k === n ? h * 1.7 : h; // the last one, higher up, is the large 垂兽
    b.add(k ? ridgeBeast() : rider(), m, F.clone().multiply(mat4(p.x, p.y, p.z, ry, s, s, s)), plain);
  }
}

/** 须弥 ridge: base course, body and round top, along x */
export function ridgeBar(b: Adder, F: THREE.Matrix4, len: number, h: number, m: THREE.Material) {
  for (const [y, k, d] of [[0.10, 0.20, 0.86], [0.42, 0.46, 0.52], [0.72, 0.16, 0.74]]) b.add(new THREE.BoxGeometry(len, h * k, h * d), m, F.clone().multiply(mat4(0, h * y, 0)));
  b.add(new THREE.CylinderGeometry(h * 0.24, h * 0.24, len, 10).rotateZ(Math.PI / 2), m, F.clone().multiply(mat4(0, h * 0.88, 0)));
}

const blockG = memo(() => new THREE.CylinderGeometry(0.7071, 0.52, 1, 4).rotateY(Math.PI / 4)); // 斗: square block, narrower at the foot
const armG = memo(() => cut([[-1, 0.42], [-0.94, 0.16], [-0.78, 0.02], [-0.6, 0], [0.6, 0], [0.78, 0.02], [0.94, 0.16], [1, 0.42], [1, 1], [-1, 1]], 1)); // 拱
const beakG = memo(() => cut([[-1, 0], [0.45, 0], [1.35, -0.62], [1.42, -0.42], [0.95, 0.5], [0.8, 1], [-1, 1]], 1)); // 昂: its beak points down and out (+x)
/** One bracket set (斗拱), its foot at the origin of F, reaching out along +z. About 1.65 × s high. */
export function bracketSet(b: Adder, F: THREE.Matrix4, s: number, main: THREE.Material, second: THREE.Material) {
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) => b.add(g, m, F.clone().multiply(mat4(x * s, y * s, z * s, ry, sx * s, sy * s, sz * s)), plain);
  const w = 0.24, out = -Math.PI / 2; put(blockG(), main, 0, 0.2, 0, 0.8, 0.4, 0.8);
  put(armG(), second, 0, 0.36, 0, 0.95, 0.34, w); put(beakG(), second, 0, 0.36, 0.05, 0.78, 0.34, w, out);
  for (const x of [-0.8, 0, 0.8]) put(blockG(), main, x, 0.79, 0, 0.34, 0.2, 0.34); put(blockG(), main, 0, 0.79, 0.72, 0.34, 0.2, 0.34);
  put(armG(), second, 0, 0.86, 0, 1.35, 0.34, w); put(armG(), second, 0, 0.86, 0.72, 0.95, 0.34, w); put(beakG(), second, 0, 0.86, 0.35, 1.0, 0.34, w, out);
  for (const x of [-1.2, -0.6, 0.6, 1.2]) put(blockG(), main, x, 1.29, 0, 0.3, 0.2, 0.3); for (const x of [-0.8, 0, 0.8]) put(blockG(), main, x, 1.29, 0.72, 0.3, 0.2, 0.3);
}
/** Bracket sets round a rectangle at height y (foot), looking outwards on every side and diagonally at the corners; purlins lie on them. */
export function bracketRing(b: Adder, m0: THREE.Matrix4, w: number, d: number, y: number, spacing: number, s: number, blue: THREE.Material, green: THREE.Material) {
  const set = (x: number, z: number, ry: number, i: number, k = 1) => bracketSet(b, m0.clone().multiply(mat4(x, y, z, ry)), s * k, i % 2 ? blue : green, i % 2 ? green : blue);
  const row = (len: number, f: (u: number, i: number) => void) => { const n = Math.max(1, Math.round(len / spacing)); for (let i = 1; i < n; i++) f(-len / 2 + len * i / n, i); };
  row(w, (u, i) => { set(u, d / 2, 0, i); set(u, -d / 2, Math.PI, i); }); row(d, (u, i) => { set(w / 2, u, Math.PI / 2, i); set(-w / 2, u, -Math.PI / 2, i); });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) set(sx * w / 2, sz * d / 2, Math.atan2(sx, sz), 0, 1.05);
  const t = 0.2 * s, o = 0.72 * s;
  for (const e of [-1, 1]) { b.add(new THREE.BoxGeometry(w + 2 * o + 0.5, t, t), green, m0.clone().multiply(mat4(0, y + 1.49 * s, e * (d / 2 + o))), plain); b.add(new THREE.BoxGeometry(t, t, d + 2 * o + 0.5), green, m0.clone().multiply(mat4(e * (w / 2 + o), y + 1.49 * s, 0)), plain); }
}

const stick = memo(() => new THREE.BoxGeometry(1, 1, 1));
/** Square bar between two points of a frame. */
export function bar(b: Adder, F: THREE.Matrix4, p: THREE.Vector3, q: THREE.Vector3, t: number, m: THREE.Material) {
  const d = q.clone().sub(p), l = d.length(); if (l < 0.02) return;
  b.add(stick(), m, F.clone().multiply(mat4((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, Math.atan2(d.x, d.z), t, t, l, -Math.asin(d.y / l))), plain);
}

/** 柱础: drum-shaped column base for a column of radius r */
export const drum = (r: number) => lathe([[r * 1.62, 0], [r * 1.62, r * 0.22], [r * 1.34, r * 0.28], [r * 1.42, r * 0.34], [r * 1.56, r * 0.56], [r * 1.56, r * 0.70], [r * 1.42, r * 0.92], [r * 1.24, r * 0.98], [r * 1.0, r * 1.0]], 20);

/** 挂落: open fretwork hanging under a beam; top edge on y = 0, `len` along x, h deep, legs a little longer at both ends */
export function fretwork(b: Adder, F: THREE.Matrix4, len: number, h: number, m: THREE.Material, t = 0.035) {
  const line = (x0: number, y0: number, x1: number, y1: number) => { const w = Math.abs(x1 - x0), k = Math.abs(y1 - y0); b.add(stick(), m, F.clone().multiply(mat4((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, w + t, k + t, t * 1.3)), plain); };
  line(-len / 2, -t / 2, len / 2, -t / 2); for (const e of [-1, 1]) line(e * (len / 2 - t / 2), 0, e * (len / 2 - t / 2), -h * 1.5);
  const n = Math.max(2, Math.round(len / (h * 1.7))), c = len / n;
  for (let i = 0; i < n; i++) { const x = -len / 2 + i * c, a = x + c * 0.2, d = x + c * 0.8, y1 = -h * 0.34, y2 = -h * 0.68; // meander: a frame in every bay, tied to the next one
    line(a, 0, a, -h); line(d, 0, d, -h); line(a, -h, d, -h); line(x, y1, a, y1); line(d, y1, x + c, y1); line(x + c * 0.36, y1, x + c * 0.64, y1); line(x + c * 0.36, y2, x + c * 0.64, y2); line(x + c * 0.36, y1, x + c * 0.36, y2); line(x + c * 0.64, y1, x + c * 0.64, y2); line(x + c * 0.5, 0, x + c * 0.5, y1); line(x + c * 0.5, y2, x + c * 0.5, -h); }
}

const WING: [number, number][] = [[0, 0], [1, 0], [0.96, -0.12], [0.86, -0.15], [0.82, -0.27], [0.66, -0.27], [0.58, -0.38], [0.42, -0.36], [0.34, -0.47], [0.2, -0.46], [0.16, -0.62], [0, -0.62]];
const wing = memo(() => cut(WING, 1));
/** 雀替: painted brace in the corner of column and beam; F at the corner, reaching along +x */
export function brace(b: Adder, F: THREE.Matrix4, len: number) { b.add(wing(), bracePaint(), F.clone().multiply(mat4(0, 0, 0, 0, len, len, 0.12)), plain); }

/** 坐凳: seat board on short posts with a rail under it, between two columns. F: middle of its length on the floor, +z outwards. */
export function seatRail(b: Adder, F: THREE.Matrix4, len: number, m: THREE.Material) {
  const box = (w: number, h: number, d: number, x: number, y: number) => b.add(new THREE.BoxGeometry(w, h, d), m, F.clone().multiply(mat4(x, y, 0)), plain);
  box(len, 0.07, 0.34, 0, 0.5); box(len, 0.09, 0.07, 0, 0.42); box(len, 0.06, 0.06, 0, 0.1); const n = Math.max(2, Math.round(len / 0.45)); for (let i = 0; i <= n; i++) box(0.05, 0.4, 0.05, -len / 2 + 0.03 + (len - 0.06) * i / n, 0.25);
}

/** 宝顶 of a pointed roof, h high */
export const finial = (h: number, k = 1) => lathe(([[0.30, 0], [0.30, 0.10], [0.20, 0.14], [0.15, 0.20], [0.20, 0.25], [0.29, 0.33], [0.31, 0.42], [0.27, 0.52], [0.16, 0.60], [0.10, 0.64], [0.13, 0.69], [0.17, 0.75], [0.15, 0.82], [0.08, 0.89], [0.03, 0.95], [0.001, 1]] as [number, number][]).map(([r, y]) => [r * h * k, y * h] as [number, number]), 20);

/** 团龙 panel of the east gate: yellow brick frame, teal ground with blue clouds in the corners, a red ring and a red dragon on yellow */
export const dragonPanel = memo(() => {
  const S = 1024, { c, g } = canvas(S), TAU = Math.PI * 2, C = S / 2; g.lineCap = g.lineJoin = 'round';
  const RED = '#b8432e', TAN = '#cf9f5c', rect = (i: number, f: string) => { g.fillStyle = f; g.fillRect(i, i, S - 2 * i, S - 2 * i); };
  rect(0, '#d9a01e'); g.fillStyle = '#7a4a12'; for (let i = 0; i < 4; i++) { g.save(); g.translate(C, C); g.rotate(i * Math.PI / 2); for (let k = 0; k <= 14; k++) g.fillRect(-C + k * S / 14 - 4, -C, 8, 62); g.restore(); }
  rect(62, '#2c4f9c'); rect(78, '#e9e2c4'); rect(86, '#4fa79a');
  for (let i = 0; i < 4; i++) { g.save(); g.translate(C, C); g.rotate(i * Math.PI / 2); g.translate(-C + 96, -C + 96); // a cloud in every corner
    for (const [w, f] of [[44, '#e9e2c4'], [32, '#2f55b4']] as [number, string][]) { g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.moveTo(24, 210); g.quadraticCurveTo(20, 24, 210, 24); g.moveTo(40, 40); g.lineTo(96, 96); g.stroke(); for (const [x, y] of [[190, 40], [40, 190], [100, 100]]) { g.beginPath(); g.arc(x, y, 14, 0, TAU); g.stroke(); } }
    g.strokeStyle = '#d9708c'; g.lineWidth = 9; for (const [x, y] of [[190, 40], [40, 190], [100, 100]]) { g.beginPath(); g.arc(x, y, 10, 0.5, 5.4); g.stroke(); } g.restore(); }
  const disc = (r: number, f: string) => { g.beginPath(); g.arc(C, C, r, 0, TAU); g.fillStyle = f; g.fill(); }; disc(392, '#e9e2c4'); disc(382, RED); disc(346, TAN);
  // small clouds round the dragon
  g.strokeStyle = RED; g.lineWidth = 11; for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + 0.25, r = 300 + (k % 2) * 14, x = C + Math.cos(a) * r, y = C + Math.sin(a) * r; g.beginPath(); g.arc(x, y, 17, a, a + 4.6); g.stroke(); g.beginPath(); g.arc(x + Math.cos(a + 1.6) * 30, y + Math.sin(a + 1.6) * 30, 12, a + 2, a + 6.2); g.stroke(); }
  // body: from the head near the middle once round and out to the tail
  const P: [number, number, number][] = []; for (let i = 0; i <= 150; i++) { const t = i / 150, a = -0.75 + t * 6.6, r = 84 + 158 * Math.pow(t, 0.75) + 20 * Math.sin(t * 21); P.push([C + Math.cos(a) * r, C + 10 + Math.sin(a) * r, 30 * Math.min(1, 0.72 + t * 1.4) * Math.pow(1 - t, 0.5) + 6]); }
  g.strokeStyle = RED; for (const [i, side, bend] of [[30, -1, 0.9], [50, 1, -1.0], [88, -1, 0.9], [106, 1, -1.0]]) { const [x, y] = P[i], [x2, y2] = P[i + 2], a = Math.atan2(y2 - y, x2 - x) + side * 1.25, kx = x + Math.cos(a) * 62, ky = y + Math.sin(a) * 62, q = a + bend, fx = kx + Math.cos(q) * 40, fy = ky + Math.sin(q) * 40;
    g.lineWidth = 19; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke(); g.lineWidth = 9; for (const o of [-1.1, -0.4, 0.35, 1.05]) { g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + Math.cos(q + o) * 20, fy + Math.sin(q + o) * 20, fx + Math.cos(q + o * 1.35) * 36, fy + Math.sin(q + o * 1.35) * 36); g.stroke(); } }
  g.fillStyle = RED; for (let i = 6; i < 146; i += 4) { const [x, y, w] = P[i], [x2, y2] = P[i + 2], a = Math.atan2(y2 - y, x2 - x) - Math.PI / 2, o = w + 17; g.beginPath(); g.moveTo(x + Math.cos(a - 0.55) * w, y + Math.sin(a - 0.55) * w); g.lineTo(x + Math.cos(a + 0.35) * o, y + Math.sin(a + 0.35) * o); g.lineTo(x + Math.cos(a + 0.6) * w, y + Math.sin(a + 0.6) * w); g.fill(); }
  for (const [x, y, w] of P) { g.beginPath(); g.arc(x, y, w, 0, TAU); g.fill(); } g.lineWidth = 4; g.strokeStyle = TAN; // scales
  for (let i = 3; i < 140; i += 2) { const [x, y, w] = P[i], [x2, y2] = P[i + 2], a = Math.atan2(y2 - y, x2 - x); for (const k of i % 4 === 3 ? [-0.55, 0.1] : [-0.22, 0.42]) { g.beginPath(); g.arc(x - Math.sin(a) * w * k, y + Math.cos(a) * w * k, w * 0.32, a - 1.35, a + 1.35); g.stroke(); } }
  // head from the front: mane, horns, snout, eyes, whiskers
  g.save(); g.translate(C, C - 6); g.scale(1.3, 1.3); g.strokeStyle = RED; g.lineWidth = 9; for (let k = 0; k < 13; k++) { const a = Math.PI * (0.92 + k / 12 * 1.16); g.beginPath(); g.moveTo(Math.cos(a) * 40, Math.sin(a) * 34); g.quadraticCurveTo(Math.cos(a) * 72, Math.sin(a) * 58, Math.cos(a - 0.22) * 88, Math.sin(a - 0.22) * 76); g.stroke(); }
  for (const e of [-1, 1]) { g.lineWidth = 12; g.beginPath(); g.moveTo(e * 18, -34); g.quadraticCurveTo(e * 30, -66, e * 54, -84); g.moveTo(e * 30, -60); g.lineTo(e * 28, -84); g.stroke(); }
  const oval = (x: number, y: number, a: number, b: number, f: string) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fillStyle = f; g.fill(); }; oval(0, -4, 51, 45, TAN); oval(0, -4, 45, 39, RED); oval(0, 34, 42, 29, TAN); oval(0, 32, 37, 24, RED); oval(0, 47, 24, 8, TAN);
  for (const e of [-1, 1]) { oval(e * 21, -10, 14, 11, TAN); oval(e * 19, -9, 6, 6.5, RED); oval(e * 12, 23, 5, 4, TAN); g.strokeStyle = RED; g.lineWidth = 6; g.beginPath(); g.moveTo(e * 26, 26); g.bezierCurveTo(e * 62, 20, e * 58, 58, e * 88, 44); g.stroke(); } g.restore();
  return patch(std({ map: toTex(c, { wrap: false }), roughness: 0.45, snow: 0 }), 'fadedpaint', fadedPaint);
});

/** Painted beam of the east gate, one bay wide: blue, teal and white zigzags at both ends, a flower, a long cartouche in the middle. `box`: the short field beside the name board */
export const gateBeam = memo(() => {
  const make = (W: number, box: boolean) => { const H = 160, { c, g } = canvas(W, H), M = H / 2; g.fillStyle = '#3f9d90'; g.fillRect(0, 0, W, H); g.lineJoin = 'miter';
    const flower = (x: number, y: number, r: number, f: string, k: string) => { g.fillStyle = f; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.36, 0, 7); g.fill(); } g.fillStyle = k; g.beginPath(); g.arc(x, y, r * 0.42, 0, 7); g.fill(); };
    const scrolls = (x0: number, x1: number, f: string) => { g.strokeStyle = f; g.lineWidth = 7; for (let x = x0, i = 0; x < x1; x += 34, i++) { g.beginPath(); g.arc(x, M + (i % 2 ? 9 : -9), 14, i % 2 ? 0.4 : 3.4, i % 2 ? 4.6 : 7.6); g.stroke(); } };
    if (box) for (const e of [0, 1]) { const x = e ? W - 170 : 10; g.fillStyle = '#1f6d55'; g.fillRect(x, 0, 160, H); g.fillStyle = '#efe7cc'; g.fillRect(x + 16, 14, 128, H - 28); g.fillStyle = '#6fae7c'; g.fillRect(x + 24, 22, 112, H - 44); flower(x + 80, M, 46, '#e6c94f', '#c9566e'); }
    else { for (const e of [0, 1]) { g.save(); if (e) { g.translate(W, 0); g.scale(-1, 1); }
        for (const [x, w, f] of [[22, 16, '#efe7cc'], [44, 18, '#2747a6'], [66, 10, '#efe7cc'], [262, 14, '#efe7cc'], [284, 18, '#2747a6'], [306, 12, '#7fd0d2']] as [number, number, string][]) { g.strokeStyle = f; g.lineWidth = w; g.beginPath(); for (let k = 0; k <= 4; k++) g.lineTo(x + (k % 2 ? 26 : 0), H * k / 4); g.stroke(); }
        flower(172, M, 52, '#e6c94f', '#3b7f58'); g.restore(); }
      g.fillStyle = '#e8c65a'; g.beginPath(); g.moveTo(350, M); g.lineTo(390, 26); g.lineTo(W - 390, 26); g.lineTo(W - 350, M); g.lineTo(W - 390, H - 26); g.lineTo(390, H - 26); g.fill(); g.fillStyle = '#d98aa0'; g.beginPath(); g.moveTo(364, M); g.lineTo(396, 36); g.lineTo(W - 396, 36); g.lineTo(W - 364, M); g.lineTo(W - 396, H - 36); g.lineTo(396, H - 36); g.fill(); scrolls(412, W - 400, '#f3e08a'); }
    g.fillStyle = '#d9b84f'; g.fillRect(0, 0, W, 7); g.fillRect(0, H - 7, W, 7); return patch(std({ map: toTex(c, { wrap: false }), roughness: 0.55, snow: 0 }), 'fadedpaint', fadedPaint); };
  return { side: make(1024, false), mid: make(1024, true) };
});
/** The gate's braces: pink and blue scrolls on red with a gold and green edge; laid out over the outline of `wing` */
const bracePaint = memo(() => {
  const S = 512, { c, g } = canvas(S, S); g.fillStyle = '#ad4038'; g.fillRect(0, 0, S, S); const pts = WING.map(([x, y]) => [x * S, -y * S]); g.lineJoin = 'round'; g.lineCap = 'round';
  const path = () => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  for (const [w, f] of [[62, '#e2c25a'], [40, '#3f9d84'], [16, '#efe7cc']] as [number, string][]) { path(); g.strokeStyle = f; g.lineWidth = w; g.stroke(); }
  for (const [x, y, r, f] of [[70, 82, 34, '#3550b8'], [78, 190, 30, '#d98aa8'], [170, 70, 30, '#d98aa8'], [180, 128, 24, '#3550b8'], [270, 68, 26, '#7a55b0'], [350, 58, 20, '#d98aa8'], [430, 40, 14, '#e2c25a']] as [number, number, number, string][]) for (const [w, k] of [[15, '#efe0b0'], [9, f]] as [number, string][]) { g.strokeStyle = k; g.lineWidth = w; g.beginPath(); for (let t = 0; t <= 1; t += 0.05) g.lineTo(x + Math.cos(t * 8) * r * (1 - t * 0.8), y + Math.sin(t * 8) * r * (1 - t * 0.8)); g.stroke(); }
  return patch(std({ map: toTex(c), roughness: 0.55, snow: 0 }), 'fadedpaint', fadedPaint);
});
/** Boards between the bracket sets (垫栱板): red, with a gold flame */
export const flameBoard = memo(() => { const { c, g } = canvas(128, 128); g.fillStyle = '#5e1f1a'; g.fillRect(0, 0, 128, 128); for (const [k, f] of [[1, '#a8763c'], [0.78, '#7c2a20'], [0.5, '#b0843f'], [0.3, '#2a5a4a']] as [number, string][]) { g.fillStyle = f; g.beginPath(); g.moveTo(64, 112 - 96 * k); g.bezierCurveTo(64 + 16 * k, 112 - 50 * k, 64 + 58 * k, 112 - 34 * k, 64 + 50 * k, 112); g.lineTo(64 - 50 * k, 112); g.bezierCurveTo(64 - 58 * k, 112 - 34 * k, 64 - 16 * k, 112 - 50 * k, 64, 112 - 96 * k); g.fill(); } return patch(std({ map: toTex(c), roughness: 0.6, snow: 0 }), 'fadedpaint', fadedPaint); });

/** Tube through rings of different size, for figures: every ring a point and two half-widths (sideways, up). */
export function limb(rings: [number, number, number, number, number?][], sides = 12, steps = 5) {
  const at = new THREE.CatmullRomCurve3(rings.map(r => new THREE.Vector3(r[0], r[1], r[2]))), n = (rings.length - 1) * steps, P: number[] = [], I: number[] = [], up = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { const t = i / n, k = Math.min(rings.length - 2, Math.floor(t * (rings.length - 1))), f = t * (rings.length - 1) - k, e = f * f * (3 - 2 * f), a = rings[k], b = rings[k + 1], p = at.getPoint(t), d = at.getTangent(t), rs = a[3] + (b[3] - a[3]) * e, ru = (a[4] ?? a[3]) + ((b[4] ?? b[3]) - (a[4] ?? a[3])) * e;
    side.set(0, 0, 1).addScaledVector(d, -d.z).normalize(); up.crossVectors(side, d).normalize(); for (let j = 0; j < sides; j++) { const q = j / sides * Math.PI * 2, c = Math.cos(q) * rs, s = Math.sin(q) * ru; P.push(p.x + side.x * c + up.x * s, p.y + side.y * c + up.y * s, p.z + side.z * c + up.z * s); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides; I.push(a, b, c, b, d, c); }
  for (const [o, f] of [[0, 0], [n * sides, 1]]) { const m = P.length / 3; let x = 0, y = 0, z = 0; for (let j = 0; j < sides; j++) { x += P[(o + j) * 3]; y += P[(o + j) * 3 + 1]; z += P[(o + j) * 3 + 2]; } P.push(x / sides, y / sides, z / sides); for (let j = 0; j < sides; j++) f ? I.push(m, o + j, o + (j + 1) % sides) : I.push(m, o + (j + 1) % sides, o + j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  g.computeBoundingBox(); return g;
}

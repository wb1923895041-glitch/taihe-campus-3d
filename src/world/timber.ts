import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { std } from '../core/materials';
import { canvas, toTex } from '../core/textures';
import { lathe } from './stone';

/* Parts of traditional timber buildings: ridge beasts, bracket sets, rafters, open fretwork, leaning benches, the dragon panel.
   Which parts the school's buildings have follows research/README.md; the shape of each part is the customary one (清式做法), not
   measured from the real buildings. */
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
const beast = memo(() => cut([[-0.30, 0], [-0.40, 0.22], [-0.52, 0.48], [-0.42, 0.52], [-0.30, 0.36], [-0.20, 0.58], [-0.06, 0.74], [-0.10, 0.96], [0.02, 0.88], [0.12, 0.98], [0.20, 0.84], [0.40, 0.76], [0.38, 0.66], [0.20, 0.62], [0.16, 0.44], [0.22, 0.10], [0.32, 0]], 0.36, 0.05));
/** 仙人: the rider at the very corner */
const rider = memo(() => cut([[-0.36, 0], [-0.44, 0.34], [-0.20, 0.44], [-0.14, 0.76], [-0.08, 1.0], [0.06, 1.0], [0.08, 0.80], [0.16, 0.52], [0.40, 0.56], [0.50, 0.44], [0.34, 0.32], [0.24, 0]], 0.34, 0.05));

/** Ridge end at `F` (x points away from the ridge), h high. */
export function ridgeEnd(b: Adder, F: THREE.Matrix4, h: number, m: THREE.Material) { b.add(owl(), m, F.clone().multiply(mat4(0, 0, 0, 0, h, h, h))); }
/** Row of beasts down a hip: `at` gives a point for t = 0 (top) .. 1 (corner). */
export function hipBeasts(b: Adder, at: (t: number) => THREE.Vector3, F: THREE.Matrix4, h: number, m: THREE.Material, n = 5) {
  for (let k = 0; k <= n; k++) {
    const t = 0.97 - k * 0.045 - (k === n ? 0.05 : 0), p = at(t), q = at(t + 0.02), ry = Math.atan2(-(q.z - p.z), q.x - p.x), s = k === n ? h * 1.7 : h; // the last one, higher up, is the large 垂兽
    b.add(k ? beast() : rider(), m, F.clone().multiply(mat4(p.x, p.y, p.z, ry, s, s, s)), plain);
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

const wing = memo(() => cut([[0, 0], [1, 0], [0.98, -0.1], [0.84, -0.13], [0.74, -0.26], [0.58, -0.24], [0.48, -0.38], [0.34, -0.36], [0.26, -0.5], [0.12, -0.52], [0.08, -0.62], [0, -0.62]], 1));
/** 雀替: carved brace in the corner of column and beam; F at the corner, reaching along +x */
export function brace(b: Adder, F: THREE.Matrix4, len: number, gold: THREE.Material, paint: THREE.Material) { b.add(wing(), gold, F.clone().multiply(mat4(0, 0, 0, 0, len, len, 0.1)), plain); b.add(wing(), paint, F.clone().multiply(mat4(len * 0.04, -len * 0.03, 0, 0, len * 0.86, len * 0.84, 0.13)), plain); }

/** 美人靠: bench with a back of bent slats leaning out over the edge. F: middle of its length on the floor, +z outwards. */
export function leaningBench(b: Adder, F: THREE.Matrix4, len: number, m: THREE.Material) {
  const at = (x: number, y: number, z: number, rx = 0) => F.clone().multiply(mat4(x, y, z, 0, 1, 1, 1, rx)), box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => b.add(new THREE.BoxGeometry(w, h, d), m, at(x, y, z, rx), plain);
  box(len, 0.06, 0.42, 0, 0.45, -0.1); box(len, 0.09, 0.05, 0, 0.39, -0.27); box(len, 0.05, 0.05, 0, 0.05, 0);
  const n = Math.max(2, Math.round(len / 0.17)); for (let i = 0; i <= n; i++) { const x = -len / 2 + 0.03 + (len - 0.06) * i / n; if (i % 2 === 0) box(0.03, 0.36, 0.03, x, 0.24, 0); box(0.03, 0.24, 0.035, x, 0.58, 0.115, 0.22); box(0.03, 0.24, 0.035, x, 0.80, 0.21, 0.6); }
  box(len, 0.055, 0.075, 0, 0.92, 0.28); box(len, 0.035, 0.045, 0, 0.69, 0.15);
}

/** 宝顶 of a pointed roof, h high */
export const finial = (h: number) => lathe(([[0.30, 0], [0.30, 0.10], [0.20, 0.14], [0.15, 0.20], [0.20, 0.25], [0.29, 0.33], [0.31, 0.42], [0.27, 0.52], [0.16, 0.60], [0.10, 0.64], [0.13, 0.69], [0.17, 0.75], [0.15, 0.82], [0.08, 0.89], [0.03, 0.95], [0.001, 1]] as [number, number][]).map(([r, y]) => [r * h, y * h] as [number, number]), 20);

/** 团龙: coiled dragon in a roundel on a red panel with a blue border */
export const dragonPanel = memo(() => {
  const S = 1024, { c, g } = canvas(S), TAU = Math.PI * 2, C = S / 2; g.lineCap = g.lineJoin = 'round';
  const rect = (i: number, f: string) => { g.fillStyle = f; g.fillRect(i, i, S - 2 * i, S - 2 * i); };
  rect(0, '#cfa544'); rect(26, '#24508f'); rect(74, '#d9b252'); rect(86, '#b3241a');
  g.strokeStyle = '#e3bd5c'; g.lineWidth = 7; for (let i = 0; i < 4; i++) { g.save(); g.translate(C, C); g.rotate(i * Math.PI / 2); // meander on the border, cloud scrolls in the corners
    for (let k = -8; k <= 8; k++) { const x = k * 52; g.beginPath(); g.moveTo(x - 18, -C + 62); g.lineTo(x - 18, -C + 38); g.lineTo(x + 18, -C + 38); g.lineTo(x + 18, -C + 56); g.lineTo(x - 2, -C + 56); g.stroke(); }
    g.save(); g.translate(-C + 100, -C + 100); g.lineWidth = 9; for (const [x, y, r, a] of [[62, 62, 34, 0], [128, 44, 24, 0.6], [44, 128, 24, -2.2]]) { g.beginPath(); for (let t = 0; t <= 1; t += 0.05) { const q = a + t * 9; g.lineTo(x + Math.cos(q) * r * (1 - t * 0.85), y + Math.sin(q) * r * (1 - t * 0.85)); } g.stroke(); } g.beginPath(); g.moveTo(16, 215); g.quadraticCurveTo(20, 20, 215, 16); g.stroke(); g.restore(); g.restore(); }
  const disc = (r: number, f: string) => { g.beginPath(); g.arc(C, C, r, 0, TAU); g.fillStyle = f; g.fill(); }; disc(372, '#d9b252'); disc(358, '#24508f'); disc(330, '#d9b252'); disc(320, '#a81f17');
  g.strokeStyle = '#d9b252'; g.lineWidth = 6; for (let k = 0; k < 40; k++) { const a = k / 40 * TAU; g.beginPath(); g.arc(C + Math.cos(a) * 344, C + Math.sin(a) * 344, 8, 0, TAU); g.stroke(); }
  // clouds
  g.strokeStyle = '#3f6fae'; g.lineWidth = 11; for (const [x, y, k] of [[330, 300, 1], [735, 420, -1], [690, 745, 1], [300, 640, -1], [520, 235, 1]]) { g.beginPath(); g.arc(x, y, 20, 0.4, 5.2); g.stroke(); g.beginPath(); g.arc(x + 34 * k, y + 8, 15, 3.4, 8.2); g.stroke(); g.beginPath(); g.moveTo(x - 30 * k, y + 22); g.quadraticCurveTo(x, y + 34, x + 62 * k, y + 22); g.stroke(); }
  // body: from the head near the middle once round and out to the tail
  const P: [number, number, number][] = []; for (let i = 0; i <= 150; i++) { const t = i / 150, a = -0.75 + t * 7.0, r = 92 + 172 * Math.pow(t, 0.72) + 14 * Math.sin(t * 19); P.push([C + Math.cos(a) * r, C + 14 + Math.sin(a) * r * 0.97, 37 * Math.min(1, 0.72 + t * 1.4) * Math.pow(1 - t, 0.5) + 6]); }
  const run = (k: number, add: number, f: string) => { g.fillStyle = f; for (const [x, y, w] of P) { g.beginPath(); g.arc(x, y, w * k + add, 0, TAU); g.fill(); } };
  const leg = (i: number, side: number, bend: number) => { const [x, y] = P[i], [x2, y2] = P[i + 2], a = Math.atan2(y2 - y, x2 - x) + side * 1.25, kx = x + Math.cos(a) * 58, ky = y + Math.sin(a) * 58, q = a + bend, fx = kx + Math.cos(q) * 48, fy = ky + Math.sin(q) * 48;
    for (const [w, f] of [[27, '#5e140d'], [18, '#efc65f']] as [number, string][]) { g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke(); g.lineWidth = w * 0.5; for (const o of [-1.1, -0.4, 0.35, 1.05]) { g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + Math.cos(q + o) * 24, fy + Math.sin(q + o) * 24, fx + Math.cos(q + o * 1.35) * 40, fy + Math.sin(q + o * 1.35) * 40); g.stroke(); } } };
  leg(34, -1, 0.9); leg(52, 1, -1.0); leg(92, -1, 0.9); leg(108, 1, -1.0);
  // back fin, outline, body, belly, scales
  g.fillStyle = '#3f8a68'; for (let i = 6; i < 146; i += 3) { const [x, y, w] = P[i], [x2, y2] = P[i + 2], a = Math.atan2(y2 - y, x2 - x) - Math.PI / 2, o = w + 17; g.beginPath(); g.moveTo(x + Math.cos(a - 0.55) * w, y + Math.sin(a - 0.55) * w); g.lineTo(x + Math.cos(a + 0.35) * o, y + Math.sin(a + 0.35) * o); g.lineTo(x + Math.cos(a + 0.6) * w, y + Math.sin(a + 0.6) * w); g.fill(); }
  run(1, 5, '#5e140d'); run(1, 0, '#e9bb52'); g.lineWidth = 3.4; g.strokeStyle = '#9a5f1c';
  for (let i = 3; i < 140; i += 2) { const [x, y, w] = P[i], [x2, y2] = P[i + 2], a = Math.atan2(y2 - y, x2 - x); for (const k of i % 4 === 3 ? [-0.55, 0.1] : [-0.22, 0.42]) { const u = x - Math.sin(a) * w * k, v = y + Math.cos(a) * w * k; g.beginPath(); g.arc(u, v, w * 0.32, a - 1.35, a + 1.35); g.stroke(); } }
  { const [x, y] = P[150]; g.strokeStyle = '#3f8a68'; g.lineWidth = 9; for (const o of [-0.7, -0.2, 0.3, 0.8]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 24, y - 10 + o * 30, x + 40 + o * 8, y - 28 + o * 52); g.stroke(); } }
  // head, seen from the front: mane, horns, snout, eyes, whiskers
  g.save(); g.translate(C, C - 6); g.scale(1.36, 1.36); g.strokeStyle = '#3f8a68'; g.lineWidth = 9; for (let k = 0; k < 13; k++) { const a = Math.PI * (0.92 + k / 12 * 1.16); g.beginPath(); g.moveTo(Math.cos(a) * 40, Math.sin(a) * 34); g.quadraticCurveTo(Math.cos(a) * 72, Math.sin(a) * 58, Math.cos(a - 0.22) * 90, Math.sin(a - 0.22) * 78); g.stroke(); }
  for (const e of [-1, 1]) { for (const [w, f] of [[17, '#5e140d'], [10, '#f7e3a4']] as [number, string][]) { g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.moveTo(e * 18, -34); g.quadraticCurveTo(e * 30, -66, e * 54, -84); g.moveTo(e * 30, -60); g.lineTo(e * 28, -84); g.stroke(); } }
  const oval = (x: number, y: number, a: number, b: number, f: string) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fillStyle = f; g.fill(); }; oval(0, -4, 51, 45, '#5e140d'); oval(0, -4, 45, 39, '#efc65f'); oval(0, 34, 42, 29, '#5e140d'); oval(0, 32, 37, 24, '#f0ca68'); oval(0, 47, 24, 10, '#7a140e'); g.fillStyle = '#fff6df'; for (const e of [-1, 1]) { g.beginPath(); g.moveTo(e * 12, 40); g.lineTo(e * 20, 40); g.lineTo(e * 15, 54); g.fill(); }
  for (const e of [-1, 1]) { oval(e * 21, -10, 14, 11, '#5e140d'); oval(e * 21, -10, 11, 8.5, '#fff6df'); oval(e * 19, -9, 5, 5.5, '#160c08'); oval(e * 12, 23, 5, 4, '#7a140e'); g.strokeStyle = '#3f8a68'; g.lineWidth = 8; g.beginPath(); g.moveTo(e * 8, -26); g.quadraticCurveTo(e * 24, -36, e * 40, -22); g.stroke(); g.strokeStyle = '#f7e3a4'; g.lineWidth = 5; g.beginPath(); g.moveTo(e * 26, 26); g.bezierCurveTo(e * 62, 20, e * 58, 58, e * 88, 44); g.stroke(); } g.restore();
  return std({ map: toTex(c, { wrap: false }), roughness: 0.45, snow: 0 });
});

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

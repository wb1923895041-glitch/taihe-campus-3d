import * as THREE from 'three';
import { mat4 } from '../core/batch';

import type { Cell, Plan, Porch } from './plan';
import type { Shell, Surf } from './shell';
import { KEJI_LIFT } from './hulls';

/* Round and bridging parts built onto the houses: the glazed rotunda and the open stair tower of 南排楼, the half-round stair bay and the
   observatory of 科技楼, the two links of 新教学楼. Outside they follow the photographs (research/README.md); how they are divided and
   furnished inside, and the windows of the links, is a guess. Their outsides are made in annexout.ts.
   Each one is a small plan of its own for walking (levels.ts); what it looks like inside is raised storey by storey with its house (enter.ts).
   Coordinates: x and z of the part, z pointing away from the house; angles are measured from +z toward +x. */
export type Annex = Plan & { id: string; within: (x: number, z: number, y: number) => boolean; /** f: storey of the house */ raise: (sh: Shell, f: number) => void };

const D = Math.PI / 180, UP = 0.5, NONE = -1e9;
/** middle of the wall it stands at (or of the circle), radius outside and inside */
/** the rotunda, by the drone shot and the satellite tile: 12.8 m across; the entrance storey stands back (`low`) behind four pillars, the top one
    swells to a drum (`drum`) from `brow` up to `top`; `wall`: how much thinner than outside it is inside */
export const ROTUNDA = { x: -62.08, z: 64, R: 6.4, r: 6.18, low: 5.0, wall: 0.22, drum: 6.85, brow: 9.0, top: 14.5, door: 0.95, pillar: 0.487 };
export const TOWER = { x: -20.32, z: 69.4, R: 2.4, r: 2.3, post: 0.3, from: -130 * D, sweep: 260 * D, side: 1.2, door: 0.5, under: 0.788 };
export const BAY = { x: 37, z: -5, R: 3.6, r: 3.35, gap: 0.2, core: 1.35, from: -70 * D, sweep: 140 * D, open: 55 * D, edge: 1.0 };
/** size and height from the photograph of the court and the satellite tile: some 8.5 m across, the shell starts some 5 m above the roof */
export const DOME = { x: 40, z: -19, r: 4.0, base: 18.2 + KEJI_LIFT, level: 18.3 + KEJI_LIFT, wall: 6.4, shaft: { x: 37.7, z: -17.54, r: 1.2, post: 0.09, from: 125 * D, sweep: 290 * D } };
export const LINK = { x: 77, z: 61, ry: -0.112, x0: -4.9, x1: 6.9, zc: 22, half: 2.7, rail: 2.65, column: [3.05, 3.55, 2.5], door: { z: { N: 20.95, S: 22.3 }, w: 1.5 } };

/* ---------------- shapes ---------------- */
type H = number | ((a: number) => number);
/** A solid bent round the middle: from radius r0 to r1 and angle a0 to a1, its lower and upper edge may climb with the angle. */
export function bent(r0: number, r1: number, a0: number, a1: number, lo: H, hi: H, n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.09))): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], y = (h: H, a: number) => typeof h === 'number' ? h : h(a), P = (r: number, a: number, h: number) => [r * Math.sin(a), h, r * Math.cos(a)];
  const face = (p: number[][], m: number[][], t: number[][]) => { const [a, b, , d] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], w = (u[1] * v[2] - u[2] * v[1]) * m[0][0] + (u[2] * v[0] - u[0] * v[2]) * m[0][1] + (u[0] * v[1] - u[1] * v[0]) * m[0][2];
    for (const i of w > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...p[i]); nor.push(...m[i]); uv.push(...t[i]); } };
  if (a1 < a0) [a0, a1] = [a1, a0];
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, la = y(lo, a), lb = y(lo, b), ha = y(hi, a), hb = y(hi, b);
    for (const [r, s] of [[r0, -1], [r1, 1]]) { if (r < 0.02) continue; const na = [s * Math.sin(a), 0, s * Math.cos(a)], nb = [s * Math.sin(b), 0, s * Math.cos(b)]; face([P(r, a, la), P(r, b, lb), P(r, b, hb), P(r, a, ha)], [na, nb, nb, na], [[r * a, la], [r * b, lb], [r * b, hb], [r * a, ha]]); }
    for (const [h, k, s] of [[la, lb, -1], [ha, hb, 1]]) { const p = [P(r0, a, h), P(r1, a, h), P(r1, b, k), P(r0, b, k)], m = [0, s, 0]; face(p, [m, m, m, m], p.map(q => [q[0], -q[2]])); }
  }
  for (const [a, s] of [[a0, -1], [a1, 1]]) { const m = [s * Math.cos(a), 0, -s * Math.sin(a)], l = y(lo, a), h = y(hi, a); face([P(r0, a, l), P(r1, a, l), P(r1, a, h), P(r0, a, h)], [m, m, m, m], [[r0, l], [r1, l], [r1, h], [r0, h]]); }
  const g = new THREE.BufferGeometry(); for (const [k, l, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(l, s)); return g;
}
type Rect = [a0: number, a1: number, y0: number, y1: number];
/** what is left of a wall when its openings are cut out */
export function pieces([a0, a1, y0, y1]: Rect, holes: Rect[]): Rect[] {
  const cut = (lo: number, hi: number, l: number[]) => [lo, ...[...new Set(l)].filter(v => v > lo + 1e-4 && v < hi - 1e-4).sort((p, q) => p - q), hi], A = cut(a0, a1, holes.flatMap(h => [h[0], h[1]])), out: Rect[] = [];
  for (let i = 0; i + 1 < A.length; i++) { const m = (A[i] + A[i + 1]) / 2, on = holes.filter(h => m > h[0] && m < h[1]), Y = cut(y0, y1, on.flatMap(h => [h[2], h[3]])); for (let j = 0; j + 1 < Y.length; j++) { const v = (Y[j] + Y[j + 1]) / 2; if (!on.some(h => v > h[2] && v < h[3])) out.push([A[i], A[i + 1], Y[j], Y[j + 1]]); } }
  return out;
}
/** windows of the rotunda, storey by storey, heights from the ground; its front door; glazing of the stair bay (bands of 3.7 m) */
export const rotundaGlass = (f: number): Rect[] => { const two = (a: number, c: number, y0: number, y1: number): Rect[] => [[-c, -a, y0, y1], [a, c, y0, y1]];
  return f === 0 ? [...two(0.66, 1.3, 1.1, 2.55), [-0.5, 0.5, 0.62, 2.7]] : f === 1 ? [...two(0.56, 1.36, 4.2, 6.0), [-0.43, 0.43, 4.2, 6.0]] : f === 2 ? [...two(0.56, 1.36, 7.5, 8.85), ...two(0.31, 0.43, 7.5, 8.85)] : [[-0.72, 0.72, 10.3, 12.95], ...two(0.72, 1.02, 10.3, 12.15)]; };
/** radius of the wall on a storey: outside, as far as the rooms go */
export const rotundaR = (f: number) => f ? ROTUNDA.R : ROTUNDA.low;
export const rotundaDoor = (): Rect => { const a = Math.asin(ROTUNDA.door / ROTUNDA.low); return [-a, a, 0.6, 2.7]; };
export const bayGlass = (f: number): Rect => [-Math.PI / 2 + BAY.gap, Math.PI / 2 - BAY.gap, f * 3.7 + KEJI_LIFT + 0.518, f * 3.7 + KEJI_LIFT + 3.182];

/* ---------------- plans ---------------- */
type Made = Pick<Cell, 'segs'> & Partial<Pick<Cell, 'kind' | 'low' | 'tread'>> & { name: string };
/** `levels`: floors of the part, `first`: number of its lowest storey in the house */
function part(id: string, host: Plan, at: [number, number, number], hx: number, hz: number, levels: number[], first: number, cells: Made[], within: Annex['within'], raise: Annex['raise'], porches: Porch[] = []): Annex {
  const frame = mat4(at[0], 0, at[1], at[2]), inv = frame.clone().invert(), box = new THREE.Box3();
  const floors = cells.map((c, i): Cell[] => { const m = frame.clone().multiply(mat4(-hx, levels[i], hz)); return [{ hull: host.hull, kind: 'hall', f: first + i, x0: -hx, x1: hx, z0: -hz, z1: hz, turn: false, L: 2 * hx, D: 2 * hz, H: 3, y: levels[i], rise: 0, top: i === cells.length - 1, gaps: { W: [], C: [], A: [], B: [] }, m, inv: m.clone().invert(), board: '', light: [0.9, 0.4, 1], out: new THREE.Vector3(0, 0, 1).transformDirection(frame), flip: false, mid: new THREE.Vector3(0, levels[i] + 1.5, 0).applyMatrix4(frame), key: id + i, solid: [], ...c }]; });
  for (const a of [-hx, hx]) for (const b of [-hz, hz]) for (const y of [0, levels[levels.length - 1] + 3]) box.expandByPoint(new THREE.Vector3(a, y, b).applyMatrix4(frame));
  return { id, hull: host.hull, frame, inv, floors, levels, porches, hx, hz, box, sides: [], covered: [], within, raise };
}
/** a wall for walkers along a circle */
const ring = (r: number, a0: number, a1: number, cz = 0, cx = 0) => { const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.2)), l: number[][] = []; for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n; l.push([cx + r * Math.sin(a), cz + r * Math.cos(a), cx + r * Math.sin(b), cz + r * Math.cos(b)]); } return l; };
const spoke = (r0: number, r1: number, a: number, cz = 0, cx = 0) => [cx + r0 * Math.sin(a), cz + r0 * Math.cos(a), cx + r1 * Math.sin(a), cz + r1 * Math.cos(a)];
/** how far round a stair a point is: 0 at its foot, 1 at its head, more on the landing between them */
const round = (x: number, z: number, from: number, sweep: number) => { let a = (Math.atan2(x, z) - from) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a / sweep; };

/* ---------------- inside ---------------- */
/** lets the shell build in the coordinates of a part, y from its floor; the shell keeps its room private, but nothing else sets it from outside */
function begin(sh: Shell, a: Annex, i: number, light: [number, number, number]) {
  const c = a.floors[i][0], m = a.frame.clone().multiply(mat4(0, a.levels[i], 0)), e = m.elements; sh['c'] = { ...c, m }; sh['cs'] = e[0]; sh['sn'] = -e[2]; sh['lit'] = [...light, 2]; sh['fit'] = null; sh['bend'] = []; return m;
}
const ID = new THREE.Matrix4(), POOL = { wood: 0xb08a5a, steel: 0x9aa3a8, dark: 0x2b2f33, blue: 0x3a5f94, white: 0xe9ebe8, grey: 0xb9bebf, green: 0x3c6b4c, red: 0x9c2b22 };
const lamp = (sh: Shell, x: number, y: number, z: number, w = 0.6) => { sh.box('frame', x - w, y - 0.05, z - 0.07, x + w, y, z + 0.07, 0xffffff, 'Y'); sh.box('lamp', x - w + 0.03, y - 0.075, z - 0.025, x + w - 0.03, y - 0.05, z + 0.025, 0xffffff, 'Y'); };
const card = (sh: Shell, m: THREE.Matrix4, name: string, x: number, y: number, z: number, ry: number, w: number, h: number) => { sh.prints.push({ name, at: m.clone().multiply(mat4(x, y, z, ry)), w, h }); };
/** a lining in front of the house's outside wall, z = 0.17 because of its plinth and ledges; openings go through to the wall */
function lining(sh: Shell, x0: number, x1: number, y0: number, y1: number, holes: Rect[], cz: number) {
  const z = cz + 0.17; for (const [a, b, c, d] of pieces([x0, x1, y0, y1], holes)) sh.quad('corridorWall', [a, c, z], [b, c, z], [b, d, z], [a, d, z], [0, 0, 1]);
  for (const [a, b, c, d] of holes) { sh.quad('corridorWall', [a, c, cz], [a, c, z], [a, d, z], [a, d, cz], [1, 0, 0]); sh.quad('corridorWall', [b, c, cz], [b, c, z], [b, d, z], [b, d, cz], [-1, 0, 0]); sh.quad('corridorWall', [a, d, cz], [b, d, cz], [b, d, z], [a, d, z], [0, -1, 0]); sh.quad(c < 0.1 ? 'corridorFloor' : 'stair', [a, c + 0.003, cz], [b, c + 0.003, cz], [b, c + 0.003, z], [a, c + 0.003, z], [0, 1, 0]); }
}
/** the inside of a curved outer wall with its panes; rectangles as seen on the wall, heights from this floor */
function curved(sh: Shell, r: number, R: number, wall: Rect, glass: Rect[], doors: Rect[], m: THREE.Matrix4, s: Surf = 'corridorWall') {
  for (const [a, b, c, d] of pieces(wall, [...glass, ...doors])) sh.geo(s, bent(r, R - 0.02, a, b, c, d), m);
  for (const g of glass) for (const [a, b, c, d] of pieces([g[0], g[1], Math.max(g[2], wall[2]), Math.min(g[3], wall[3])], doors)) if (d - c > 0.02) { const n = Math.ceil((b - a) / 0.12); for (let i = 0; i < n; i++) { const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n, e = (p + q) / 2, P = (t: number, y: number): [number, number, number] => [m.elements[12] + (R - 0.01) * Math.sin(t), y, m.elements[14] + (R - 0.01) * Math.cos(t)]; sh.quad('glass', P(p, c), P(q, c), P(q, d), P(p, d), [-Math.sin(e), 0, -Math.cos(e)]); } }
}
/** posts and a handrail along a climbing or level curve */
function railing(sh: Shell, r: number, a0: number, a1: number, y: (a: number) => number, m: THREE.Matrix4, gap = 0.17) {
  const n = Math.max(1, Math.round(Math.abs(a1 - a0) * r / gap)); for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; sh.geo('rail', new THREE.CylinderGeometry(0.011, 0.011, 0.95, 6), m.clone().multiply(mat4(r * Math.sin(a), y(a) + 0.475, r * Math.cos(a)))); }
  sh.geo('door', bent(r - 0.03, r + 0.03, a0, a1, a => y(a) + 0.94, a => y(a) + 0.99), m);
}
/** the same, straight */
function rail(sh: Shell, x0: number, z0: number, x1: number, z1: number) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 0.13)); for (let i = 0; i <= n; i++) sh.geo('rail', new THREE.CylinderGeometry(0.011, 0.011, 0.95, 6), mat4(x0 + (x1 - x0) * i / n, 0.475, z0 + (z1 - z0) * i / n));
  sh.geo('door', new THREE.BoxGeometry(L + 0.06, 0.05, 0.06), mat4((x0 + x1) / 2, 0.965, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)));
}
/** boxes of furniture that also stand in the way; the cell is that of the part */
const block = (c: Cell, x0: number, z0: number, x1: number, z1: number) => { c.solid!.push([x0 - c.x0, z0 - c.z1, x1 - c.x0, z1 - c.z1]); };
type Bit = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number];
const bench = (x: number, z: number, w: number, d: number, col = POOL.wood): Bit[] => [[x - w / 2, 0.4, z - d / 2, x + w / 2, 0.45, z + d / 2, col], [x - w / 2 + 0.06, 0, z - d / 2 + 0.05, x - w / 2 + 0.12, 0.4, z + d / 2 - 0.05, POOL.steel], [x + w / 2 - 0.12, 0, z - d / 2 + 0.05, x + w / 2 - 0.06, 0.4, z + d / 2 - 0.05, POOL.steel]];
const table = (x: number, z: number, w: number, d: number): Bit[] => [[x - w / 2, 0.71, z - d / 2, x + w / 2, 0.75, z + d / 2, POOL.wood], ...[-1, 1].flatMap(a => [-1, 1].map((b): Bit => [x + a * (w / 2 - 0.05) - 0.02, 0, z + b * (d / 2 - 0.05) - 0.02, x + a * (w / 2 - 0.05) + 0.02, 0.71, z + b * (d / 2 - 0.05) + 0.02, POOL.steel]))];
/** one arching leaf along +z, seen from both sides */
const blade = (long: number, wide: number, rise: number) => {
  const n = 6, at = (t: number) => [long * Math.sin(t * 1.25) / Math.sin(1.25), rise * Math.sin(t * 2.3) / 0.9], half = (t: number) => wide / 2 * Math.max(0.04, Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7), pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { // folded along the middle rib
    const [t, u] = [i / n, (i + 1) / n], [z0, y0] = at(t), [z1, y1] = at(u), a = [0, y0, z0], b = [0, y1, z1], c = [s * half(u), y1 + half(u) * 0.35, z1], d = [s * half(t), y0 + half(t) * 0.35, z0], w = new THREE.Vector3(-s * 0.33, z1 - z0, y0 - y1).setX(-s * 0.33 * Math.hypot(z1 - z0, y1 - y0)).normalize();
    for (const up of [1, -1]) for (const q of (s * up > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c])) { pos.push(q[0], q[1] - (up < 0 ? 0.0015 : 0), q[2]); nor.push(w.x * up, w.y * up, w.z * up); uv.push(0, 0); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, v, m] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, m)); return g;
};
/** a potted plant: long leaves that rise round a short stem and hang over */
const plant = (sh: Shell, x: number, z: number) => {
  sh.geo('plain', new THREE.CylinderGeometry(0.185, 0.135, 0.34, 20), mat4(x, 0.17, z), 0xd9d6cc); sh.geo('plain', new THREE.CylinderGeometry(0.195, 0.195, 0.035, 20), mat4(x, 0.335, z), 0xe4e1d8); sh.geo('plain', new THREE.CylinderGeometry(0.165, 0.165, 0.006, 16), mat4(x, 0.353, z), 0x3a2b20);
  for (const e of [-1, 1]) sh.geo('plain', new THREE.CylinderGeometry(0.012, 0.018, 0.4 + e * 0.1, 6), mat4(x + e * 0.03, 0.54 + e * 0.05, z), 0x5d5238);
  for (let i = 0; i < 30; i++) { const k = i / 29, d = (i * 7 % 11) / 11, L = 0.24 + 0.16 * (1 - k) + d * 0.07; sh.geo('plain', blade(L, 0.075 + d * 0.02, 0.10 + k * 0.17), mat4(x + (i % 2 ? 0.03 : -0.03), 0.42 + k * 0.42, z, i * 2.4 + x), [0x356b2f, 0x447d3a, 0x2a5527, 0x4c8740][i % 4]); }
};

/* ---------------- 南排楼（中）: the glazed rotunda, an entrance hall and above it a round room on every storey ---------------- */
function rotunda(host: Plan): Annex {
  const { x, z, R, door, wall } = ROTUNDA, hz = R / 2, cz = -hz, levels = host.levels.slice(0, 4), quarter = Math.PI / 2, out = (f: number) => rotundaR(f), inr = (f: number) => rotundaR(f) - wall, away = Math.asin(door / inr(0)), front = cz + ROTUNDA.low;
  // openings of the house behind it: the way in and the windows of the rooms on either side of it
  const way: [number, number] = [-8.56 - 0.96 + 10.08, -8.56 + 0.96 + 10.08], panes: [number, number][] = [[-3.45, -0.37], [3.4, 6.48]], low = (y: number) => y < levels[1] - UP, inside = (px: number, pz: number, y: number) => pz > cz - 1e-6 && Math.hypot(px, pz - cz) < (low(y) ? ROTUNDA.low : R) || low(y) && Math.abs(px) < door && pz > 0 && pz < hz;
  const cells = levels.map((lv, f): Made => { const q = inr(f); return { name: f ? '圆厅' : '圆形门厅', tread: () => lv, segs: [[-out(f), cz + 0.17, way[0], cz + 0.17], [way[1], cz + 0.17, out(f), cz + 0.17], [way[0], cz, way[0], cz + 0.17], [way[1], cz, way[1], cz + 0.17], ...(f ? ring(q, -quarter, quarter, cz) : [...ring(q, -quarter, -away, cz), ...ring(q, away, quarter, cz), ...[-1, 1].map(s => [s * door, cz + q * Math.cos(away), s * door, front])])] }; });
  // tables with a bench on either side; [x, distance from the house, length]
  const sets = [[-3.5, 2.0, 1.5], [3.9, 2.3, 1.4], [-1.9, 4.3, 1.5], [1.6, 4.5, 1.5]], pots = (f: number) => f ? [[5.3, cz + 0.75], [-5.5, cz + 0.75]] : [[-1.55, cz + 3.95], [1.55, cz + 3.95]], bits = (f: number): { boxes: Bit[]; solid: number[][] } => f === 0 // a bench along the glass on either side of the door, plants
    ? { boxes: [...bench(-2.85, cz + 3.0, 1.5, 0.4), ...bench(2.85, cz + 3.0, 1.5, 0.4)], solid: [[-3.6, cz + 2.8, -2.1, cz + 3.2], [2.1, cz + 2.8, 3.6, cz + 3.2], ...pots(0).map(([a, c]) => [a - 0.2, c - 0.2, a + 0.2, c + 0.2])] }
    : { boxes: sets.flatMap(([a, c, l]) => [...table(a, cz + c, l, 0.8), ...bench(a, cz + c - 0.66, l - 0.2, 0.32), ...bench(a, cz + c + 0.66, l - 0.2, 0.32)]), solid: [...sets.map(([a, c, l]) => [a - l / 2, cz + c - 0.82, a + l / 2, cz + c + 0.82]), ...pots(f).map(([a, c]) => [a - 0.2, c - 0.2, a + 0.2, c + 0.2])] };
  const a = part('rotunda', host, [x, z + hz, 0], R, hz, levels, 0, cells, (px, pz, y) => y > levels[0] - UP && inside(px, pz, y), (sh, f) => {
    const R = out(f), r = inr(f), m = begin(sh, a, f, f ? [1.5, 0.6, 1] : [1.3, 0.6, 1]), lv = levels[f], H = host.levels[f + 1] - lv - 0.17, C = mat4(0, 0, cz), rel = (g: Rect): Rect => [g[0], g[1], g[2] - lv, g[3] - lv], d = rel(rotundaDoor());
    sh.geo('corridorFloor', bent(0.01, R - 0.03, -quarter, quarter, -0.12, 0), C); sh.geo('ceiling', bent(0.01, R - 0.03, -quarter, quarter, H, H + 0.03), C);
    curved(sh, r, R, [-quarter, quarter, 0, H], rotundaGlass(f).map(rel), f ? [] : [[d[0], d[1], 0, d[3]]], C);
    const top = f * 3.3 + 0.792 + 1.914 - lv, edge = Math.sqrt(r * r - 0.17 * 0.17) - 0.02; lining(sh, -r, r, 0, H, [[way[0], way[1], 0, top], ...panes.map(([p, q]): Rect => [p, Math.min(q, edge), f * 3.3 + 0.792 - lv, top])], cz); sh.quad('corridorWall', [edge, 0, cz + 0.13], [6.85, 0, cz + 0.13], [6.85, H, cz + 0.13], [edge, H, cz + 0.13], [0, 0, -1]); // the last: the back of the lining, seen through a classroom window that the round wall cuts
    for (const [lx, lz] of f ? [[-3, 1.6], [3, 1.6], [-1.6, 4.2], [1.6, 4.2]] : [[-2.1, 1.5], [2.1, 1.5], [0, 3.1]]) lamp(sh, lx, H, cz + lz);
    for (const b of bits(f).boxes) sh.box('plain', ...b); for (const [px, pz] of pots(f)) plant(sh, px, pz);
    if (!f) for (const s of [-1, 1]) { const px = s * (ROTUNDA.door - 0.03), z0 = cz + R - 1.04, y0 = 0.6 - lv; sh.quad('glass', [px, y0 + 0.24, z0 + 0.07], [px, y0 + 0.24, z0 + 0.77], [px, y0 + 1.94, z0 + 0.77], [px, y0 + 1.94, z0 + 0.07], [-s, 0, 0]); } // panes of the two open leaves
    card(sh, m, f ? 'study' : 'honour', f ? -4.7 : -4.05, f ? 1.95 : 1.55, cz + 0.2, 0, f ? 1.5 : 1.1, f ? 0.375 : 0.55);
  }, [{ x0: -door - 0.25, x1: door + 0.25, z0: front - 0.5, z1: front + 3.6, axis: 'z', sign: 1, wall: front, flat: 0.05, end: 3.6, g: 0.6, half: door, mid: 0, steps: [[0.05, 0.6], [0.35, 0.45], [2.4, 0.45], [3.25, 0]] }]);
  a.floors.forEach(([c], f) => bits(f).solid.forEach(s => block(c, s[0], s[1], s[2], s[3]))); return a;
}

/* ---------------- 南排楼（东）: the open stair tower; it stands outdoors, so all of it is made in annexout.ts ---------------- */
function tower(host: Plan): Annex {
  const T = TOWER, { x, z, R, r } = T, levels = host.levels.slice(0, 5), end = T.from + T.sweep, meet = Math.PI - Math.asin(T.side / r), top = levels.length - 1, e = Math.asin(T.door / r), east = Math.PI / 2;
  const cells = levels.map((lv, f): Made => ({ name: '旋转楼梯', kind: 'gallery', tread: (px, pz, y) => { const t = round(px, pz, T.from, T.sweep); if (Math.hypot(px, pz) < T.post) return NONE; if (t >= 1 || Math.abs(px) < T.side + 0.05 && pz < -Math.sqrt(r * r - T.side * T.side)) return lv; if (f < top) { const h = lv + t * (levels[f + 1] - lv); if (h <= y + UP) return h; } return !f && t > T.under ? lv : NONE; },
    segs: [...ring(T.post, -Math.PI, Math.PI), ...(f ? ring(r, -meet, meet) : [...ring(r, -meet, east - e), ...ring(r, east + e, meet), ...[-1, 1].map(s => [r * Math.cos(e), s * T.door, R, s * T.door])]), ...[-1, 1].flatMap(s => [[s * T.side, -R, s * T.side, r * Math.cos(meet)], [s * 0.96, -R, s * T.side, -R]]), ...(f === top ? [spoke(T.post, r, T.from)] : [])],
    low: f ? [] : [spoke(T.post, r, T.from + T.under * T.sweep)] }));
  void end; return part('tower', host, [x, z, 0], R, R, levels, 0, cells, (px, pz, y) => y > levels[0] - UP && (Math.hypot(px, pz) < R || Math.abs(px) < T.side + 0.1 && pz < 0 || Math.abs(pz) < T.door && px > 0), () => {},
    [{ x0: R - 0.5, x1: R + 1.75, z0: -0.75, z1: 0.75, axis: 'x', sign: 1, wall: R, flat: 0.5, end: 1.75, g: 0.6, half: T.door, mid: 0, steps: [[0.5, 0.6], [1.4, 0]] }]);
}

/* ---------------- 科技楼: the half-round bay on the south side, a stair that winds round an open well ---------------- */
function bay(host: Plan): Annex {
  const B = BAY, { r, core, edge } = B, hz = B.R / 2, cz = -hz, levels = host.levels.slice(0, 5), top = 4, end = B.from + B.sweep, half = 0.75, quarter = Math.PI / 2, brow = Math.sqrt(core * core - edge * edge);
  const well = [...ring(core, -B.open, -Math.atan2(brow, edge), cz), [-brow, cz + edge, brow, cz + edge], ...ring(core, Math.atan2(brow, edge), B.open, cz)];
  const cells = levels.map((lv, f): Made => ({ name: '圆弧楼梯', tread: (px, pz, y) => { const u = pz - cz, a = Math.atan2(px, u), t = (a - B.from) / B.sweep; if (Math.hypot(px, u) < core) return !f || u < edge ? lv : NONE; if (t < 0 || t > 1) return lv; if (f === top) return NONE; const h = lv + t * (levels[f + 1] - lv); return h <= y + UP ? h : NONE; },
    segs: [...ring(r, -quarter, quarter, cz), [-r, cz + 0.17, -half, cz + 0.17], [half, cz + 0.17, r, cz + 0.17], [-half, cz, -half, cz + 0.17], [half, cz, half, cz + 0.17], ...ring(core, -B.open, B.open, cz), ...(f ? well : []), ...(f === top ? [spoke(core, r, B.from, cz), ...ring(core, B.from, -B.open, cz)] : [])],
    low: f ? [] : [spoke(core, r, end, cz), ...ring(core, B.open, end, cz)] }));
  const a = part('bay', host, [B.x, B.z + hz, 0], B.R, hz, levels, 0, cells, (px, pz, y) => y > levels[0] - UP && pz > cz - 1e-6 && Math.hypot(px, pz - cz) < B.R, (sh, f) => {
    const m = begin(sh, a, f, [1.1, 0.5, 1]), lv = levels[f], C = mat4(0, 0, cz), up = f < top ? levels[f + 1] - lv : 4.5, land = (y0: number, y1: number, s: Surf) => { sh.geo(s, bent(core, r + 0.1, -quarter, B.from, y0, y1), C); sh.geo(s, bent(core, r + 0.1, end, quarter, y0, y1), C); if (!f && y1 === 0) { sh.geo(s, bent(0.01, core, -quarter, quarter, y0, y1), C); return; }
      const p = new THREE.Shape(); p.absarc(0, 0, core, 0, quarter - Math.atan2(brow, edge), false); p.lineTo(-brow, edge); p.absarc(0, 0, core, quarter + Math.atan2(brow, edge), Math.PI, false); p.closePath(); const g = new THREE.ExtrudeGeometry(p, { depth: y1 - y0, bevelEnabled: false, curveSegments: 10 }); g.rotateX(quarter); sh.geo(s, g, mat4(0, y1, cz)); };
    land(-0.14, 0, 'corridorFloor'); if (f) land(-0.17, -0.141, 'ceiling');
    const glass = [1, 2, 3, 4].map(bayGlass).map((g): Rect => [g[0], g[1], g[2] - lv, g[3] - lv]).filter(g => g[3] > 0.01 && g[2] < up - 0.01).map((g): Rect => [g[0], g[1], Math.max(0, g[2]), Math.min(up, g[3])]);
    curved(sh, r, B.R, [-quarter, quarter, 0, up], glass, [], C); lining(sh, -r, r, 0, up, [[-half, half, 0, 2.4]], cz);
    if (f < top) { const n = 22, rh = up / n, y = (q: number) => up * (q - B.from) / B.sweep; for (let i = 0; i < n; i++) { const q0 = B.from + B.sweep * i / n, q1 = B.from + B.sweep * (i + 1) / n; sh.geo('stair', bent(core, r + 0.02, q0, q1, Math.max(-0.02, i * rh - 0.1), (i + 1) * rh, 2), C); sh.geo('rail', bent(core + 0.05, r - 0.05, q0 + 0.008, q0 + 0.02, (i + 1) * rh, (i + 1) * rh + 0.003, 1), C); }
      railing(sh, core, -B.open, B.open, y, C); sh.geo('door', bent(r - 0.07, r - 0.02, B.from, end, q => y(q) + 0.88, q => y(q) + 0.93), C);
      if (!f) { sh.geo('corridorWall', bent(core + 0.025, core + 0.06, B.from + 0.12, end, 0, q => Math.max(0.01, y(q) - 0.12)), C); sh.geo('corridorWall', bent(core, r, end, end + 0.012, 0, up - 0.17, 1), C); } // the space under the flight is closed off
    } else { rail(sh, core * Math.sin(B.from), cz + core * Math.cos(B.from), r * Math.sin(B.from), cz + r * Math.cos(B.from)); railing(sh, core, B.from, -B.open, () => 0, C); sh.geo('ceiling', bent(0.01, r + 0.1, -quarter, quarter, up, up + 0.05), C); }
    if (f) { rail(sh, -brow, cz + edge, brow, cz + edge); for (const s of [-1, 1]) railing(sh, core, s * Math.atan2(brow, edge), s * B.open, () => 0, C); }
    lamp(sh, 0, f < top ? up - 0.171 : up, cz + 0.55, 0.5); card(sh, m, 'F' + (f + 1), 1.15, 1.75, cz + 0.182, 0, 0.34, 0.34); card(sh, m, 'slow', -1.85, 1.75, cz + 0.182, 0, 1.3, 0.152);
  });
  return a;
}

/* ---------------- 科技楼: the observatory on the roof, reached by a spiral stair from the top storey ---------------- */
function dome(host: Plan): Annex {
  const S = DOME.shaft, r = DOME.r, sx = S.x - DOME.x, sz = S.z - DOME.z, lv = host.levels[4], up = DOME.level - lv, end = S.from + S.sweep, C = mat4(sx, 0, sz), full = Math.PI, rings = (y: number, tall: number, w: number) => bent(r - w, r + 0.02, -full, full, y, y + tall, 64);
  const cells: Made[] = [{ name: '天文台楼梯', segs: [...ring(S.post, -full, full, sz, sx), ...ring(S.r, S.from + 0.12 * S.sweep, end, sz, sx)], tread: (px, pz, y) => { const t = round(px - sx, pz - sz, S.from, S.sweep); if (t >= 1) return lv; const h = lv + t * up; return h <= y + UP ? h : NONE; } },
    { name: '天文台', segs: [...ring(r, -full, full), ...ring(S.r, S.from, end, sz, sx), spoke(S.post, S.r, S.from, sz, sx)], tread: (px, pz) => Math.hypot(px - sx, pz - sz) < S.r && round(px - sx, pz - sz, S.from, S.sweep) < 1 ? NONE : DOME.level }];
  const desk: Bit[] = [...table(-0.6, 2.95, 1.7, 0.65), [-0.95, 0.75, 3.05, -0.35, 1.15, 3.09, POOL.dark], [-0.72, 0.75, 3.02, -0.58, 0.8, 3.12, POOL.dark], [-0.95, 0.75, 2.75, -0.4, 0.765, 2.9, 0x3a3e42], ...bench(-0.6, 2.3, 0.4, 0.4, POOL.blue), [2.95, 0, 0.5, 3.4, 1.85, 1.5, POOL.grey], [2.94, 0.05, 0.995, 2.95, 1.8, 1.005, POOL.dark]];
  const a = part('dome', host, [DOME.x, DOME.z, 0], r, r, [lv, DOME.level], 4, cells, (px, pz, y) => y > DOME.level - 0.55 && Math.hypot(px, pz) < r || y > lv - UP && Math.hypot(px - sx, pz - sz) < S.r, (sh, f) => {
    if (f !== 4) return; begin(sh, a, 0, [0.4, 0.2, 1]); const H = host.levels[5] - lv - 0.17, n = 22, rh = up / n, y = (q: number) => up * (q - S.from) / S.sweep;
    for (let i = 0; i < n; i++) sh.geo('stair', bent(S.post, S.r - 0.02, S.from + S.sweep * i / n, S.from + S.sweep * (i + 1) / n + 0.02, (i + 1) * rh - 0.05, (i + 1) * rh, 3), C);
    sh.geo('rail', new THREE.CylinderGeometry(S.post, S.post, up + 1, 16), mat4(sx, (up + 1) / 2, sz)); railing(sh, S.r - 0.03, S.from + 0.1 * S.sweep, end, y, C, 0.2);
    const h = 1.25; for (const [x0, z0, x1, z1, nx, nz] of [[sx - h, sz - h, sx + h, sz - h, 0, 1], [sx - h, sz + h, sx + h, sz + h, 0, -1], [sx - h, sz - h, sx - h, sz + h, 1, 0], [sx + h, sz - h, sx + h, sz + h, -1, 0]]) sh.quad('ceiling', [x0, H, z0], [x1, H, z1], [x1, up, z1], [x0, up, z0], [nx, 0, nz]);
    const m = begin(sh, a, 1, [0.35, 0.15, 1]), p = new THREE.Shape().absarc(0, 0, r + 0.1, 0, 2 * full, false), o = new THREE.Path(); // the floor, open where the stair comes up
    { const q = (t: number, k = S.r) => [sx + k * Math.sin(t), -(sz + k * Math.cos(t))] as [number, number]; o.moveTo(...q(S.from, 0.02)); for (let i = 0; i <= 40; i++) o.lineTo(...q(S.from + S.sweep * i / 40)); o.closePath(); p.holes.push(o); } sh.geo('corridorFloor', new THREE.ShapeGeometry(p, 40).rotateX(-full / 2), ID); sh.geo('ceiling', flip(new THREE.ShapeGeometry(p, 40).rotateX(-full / 2)), mat4(0, -0.05, 0));
    railing(sh, S.r + 0.02, S.from, end, () => 0, C); rail(sh, sx + S.post * Math.sin(S.from), sz + S.post * Math.cos(S.from), sx + S.r * Math.sin(S.from), sz + S.r * Math.cos(S.from));
    sh.geo('corridorWall', rings(0, DOME.wall - 0.1, 0), ID); sh.geo('plain', rings(DOME.wall - 0.18, 0.2, 0.14), ID, 0x8d9498); // the rail the dome turns on
    const shell = r + 0.12, y0 = DOME.wall; sh.geo('plain', flip(new THREE.SphereGeometry(shell, 64, 20, 0, 2 * full, 0, full / 2)), mat4(0, y0, 0), 0xc4c8c9);
    for (let i = 0; i < 18; i++) sh.geo('plain', new THREE.TorusGeometry(shell - 0.03, 0.03, 5, 18, full / 2), mat4(0, y0, 0, (i / 18) * 2 * full), 0xa7adaf);
    for (const e of [-0.6, 0.6]) sh.geo('rail', new THREE.TorusGeometry(Math.sqrt(shell * shell - e * e) - 0.06, 0.05, 6, 28, full * 0.62).rotateY(-full / 2).translate(e, 0, 0), mat4(0, y0, 0)); // the closed shutter, where the outside shows it
    sh.geo('plain', flip(new THREE.SphereGeometry(shell - 0.05, 10, 24, full / 2 - 0.13, 0.26, 0, full / 2)), mat4(0, y0, 0), 0x9aa1a4);
    // pier, fork and tube of a small telescope
    const G = (g: THREE.BufferGeometry, at: THREE.Matrix4, col: number) => sh.geo('plain', g, at, col), tilt = mat4(0.35, 1.72, 0.2, 0.5).multiply(mat4(0, 0, 0, 0, 1, 1, 1, 0.75)); G(new THREE.CylinderGeometry(0.24, 0.32, 1.0, 24), mat4(0.35, 0.5, 0.2), 0xb9bebf); G(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 24), mat4(0.35, 1.04, 0.2), POOL.dark);
    for (const e of [-0.3, 0.3]) G(new THREE.BoxGeometry(0.07, 0.8, 0.22), mat4(0.35, 1.45, 0.2, 0.5).multiply(mat4(e)), 0xe3e5e3); G(new THREE.CylinderGeometry(0.21, 0.21, 1.7, 28), tilt.clone().multiply(mat4(0, 0.25, 0)), 0xeceeed); for (const e of [-0.55, 1.05]) G(new THREE.CylinderGeometry(0.225, 0.225, 0.1, 28), tilt.clone().multiply(mat4(0, e, 0)), POOL.blue); G(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 12), tilt.clone().multiply(mat4(0, 0.1, 0.27)), POOL.dark); G(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 12), tilt.clone().multiply(mat4(0, -0.7, 0)), POOL.dark);
    for (const b of desk) sh.box('plain', ...b);
    for (let i = 0; i < 6; i++) { const q = (i + 0.5) / 6 * 2 * full, w = mat4(0, 0, 0, q).multiply(mat4(0, 2.75, r - 0.07)); sh.geo('frame', new THREE.BoxGeometry(0.9, 0.1, 0.12), w); sh.geo('lamp', new THREE.BoxGeometry(0.84, 0.05, 0.03), w.clone().multiply(mat4(0, 0, -0.075))); }
    card(sh, m, 'study', Math.sin(2.6) * (r - 0.13), 1.75, Math.cos(2.6) * (r - 0.13), 2.6 + full, 1.6, 0.4);
  });
  const c = a.floors[1][0]; block(c, 0.02, -0.13, 0.68, 0.53); block(c, -1.45, 2.6, 0.25, 3.3); block(c, -0.8, 2.1, -0.4, 2.5); block(c, 2.95, 0.5, 3.4, 1.5); return a;
}
/** the other side of a surface */
function flip(g0: THREE.BufferGeometry) { const g = g0.index ? g0.toNonIndexed() : g0; for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], s = a.itemSize, v = a.array as Float32Array; for (let i = 0; i < a.count; i += 3) for (let j = 0; j < s; j++) { const p = (i + 1) * s + j, q = (i + 2) * s + j, t = v[p]; v[p] = v[q]; v[q] = t; } if (k === 'normal') for (let i = 0; i < v.length; i++) v[i] = -v[i]; } return g; }

/* ---------------- 新教学楼: the links between the two blocks, an open gallery on the four upper storeys; it stands outdoors, so its floors and rails are made in campus.ts ---------------- */
/** `side` -1: the northern one. Each house puts up lamps and seats in the half that stands at it. */
function link(host: Plan, other: Plan, side: number): [Annex, Annex] {
  const K = LINK, hx = (K.x1 - K.x0) / 2, hz = K.half, cx = (K.x0 + K.x1) / 2, levels = host.levels.slice(1, 5), c = Math.cos(K.ry), s = Math.sin(K.ry), at: [number, number, number] = [K.x + c * cx + s * side * K.zc, K.z - s * cx + c * side * K.zc, K.ry];
  const [d0, d1] = linkDoor(side), dz = (d0 + d1) / 2, back = -Math.sign(dz), y0 = levels[0] - UP, seats = [-1.9, 1.9].map(x => [x, back * (K.rail - 0.5)] as [number, number]), pot: [number, number] = [0, back * (K.rail - 0.4)];
  const [k0, k1, kz] = K.column, cells = levels.map((lv): Made => ({ name: '连廊', kind: 'gallery', tread: () => lv, segs: [...[-1, 1].flatMap(q => [[-hx, q * K.rail, hx, q * K.rail], ...[-1, 1].flatMap(o => [[o * k0, q * K.rail, o * k0, q * kz], [o * k0, q * kz, o * k1, q * kz], [o * k1, q * kz, o * k1, q * K.rail]])]), ...[-1, 1].flatMap(q => [[q * hx, -hz, q * hx, d0], [q * hx, d1, q * hx, hz]])] }));
  const raise = (me: () => Annex, half: number) => (sh: Shell, f: number) => {
    if (f < 1 || f > levels.length) return; const a = me(), m = begin(sh, a, f - 1, [1.5, 0.8, 1]), last = f === levels.length, H = last ? 3.4 : 3.73, i = (f + (half > 0 ? 1 : 0)) % 4;
    for (const q of [-1.5, 1.5]) { lamp(sh, half * 2.4, H, q); if (last) for (const o of [-0.4, 0.4]) sh.box('frame', half * 2.4 + o - 0.006, H, q - 0.006, half * 2.4 + o + 0.006, 4.4, q + 0.006); } // under the open gable they hang on rods
    const [bx, bz] = seats[half < 0 ? 0 : 1]; for (const b of bench(bx, bz, 2.0, 0.42)) sh.box('plain', ...b); if (half < 0) plant(sh, ...pot);
    card(sh, m, ['notice', 'times', 'study', 'rules'][i], half * (hx - 0.02), 1.65, back * 1.5, -half * Math.PI / 2, ...([[2.2, 1.1], [1.15, 0.9], [2.1, 0.525], [0.95, 0.95]] as [number, number][])[i]);
  };
  const a: Annex = part('link' + (side < 0 ? 'N' : 'S'), host, at, hx, hz, levels, 1, cells, (_x, _z, y) => y > y0, raise(() => a, -1)); a.floors.forEach(([q]) => { for (const [x, z] of seats) block(q, x - 1, z - 0.21, x + 1, z + 0.21); block(q, pot[0] - 0.2, pot[1] - 0.2, pot[0] + 0.2, pot[1] + 0.2); });
  const b: Annex = part(a.id + '2', other, at, hx, hz, levels, 1, cells, () => false, raise(() => b, 1)); return [a, b];
}
/** the doorways of a link, across it from its middle line */
const linkDoor = (side: number): [number, number] => { const z = side * ((side < 0 ? LINK.door.z.N : LINK.door.z.S) - LINK.zc); return [z - LINK.door.w / 2, z + LINK.door.w / 2]; };

/** Adds the parts to the plans of their houses. */
export function annexes(plans: Plan[]) {
  const by = (id: string) => plans.find(p => p.hull.id === id), on = (id: string, make: (p: Plan) => Annex) => { const p = by(id); if (p) (p.annexes ??= []).push(make(p)); };
  on('southM', rotunda); on('southE', tower); on('kejiE', bay); on('kejiE', dome);
  const k = by('kejiE'); if (k) { const v = new THREE.Vector3(DOME.shaft.x, 0, DOME.shaft.z).applyMatrix4(k.inv), c = k.floors[4].find(c => c.kind === 'hall' && v.x > c.x0 && v.x < c.x1 && v.z > c.z0 && v.z < c.z1); if (c) c.hatch = [v.x - 1.25, v.z - 1.25, v.x + 1.25, v.z + 1.25]; else console.warn('no hall under the observatory'); }
  for (const [a, b, s] of [['new1', 'new4', -1], ['new3', 'new6', 1]] as [string, string, number][]) { const p = by(a), q = by(b); if (p && q) { const [x, y] = link(p, q, s); (p.annexes ??= []).push(x); (q.annexes ??= []).push(y); } }
}


import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { HULLS, SIDES, type Hull, type Hole, type Side, storeyOf, storeyY } from './hulls';
import type { Annex } from './annex';
import { SUITES, type Suite } from './suites';

/* Floor plans. Outer walls, storeys and every window come from the building (hulls.ts); how the space between is divided
   is a usual school plan (rooms along a corridor, stairs at the ends), not a survey of the real rooms. */
export type Kind = 'class' | 'lab' | 'office' | 'strip' | 'meeting' | 'store' | 'read' | 'art' | 'wc' | 'dorm' | 'shed' | 'corr' | 'hall' | 'stair' | 'gallery' | Suite;
export type Gap = { a: number; b: number; y0: number; y1: number; k: 'win' | 'pane' | 'door' | 'open'; /** goes through an outer wall */ outer?: boolean };
/** A cell in its own frame: x 0..L, z 0..-D (0 is the window side, -D the door side), y 0..H */
export type Cell = {
  hull: Hull; kind: Kind; f: number; x0: number; x1: number; z0: number; z1: number; turn: boolean; L: number; D: number; H: number; y: number; rise: number; top: boolean;
  gaps: { W: Gap[]; C: Gap[]; A: Gap[]; B: Gap[] }; m: THREE.Matrix4; inv: THREE.Matrix4; name: string; board: string; light: [number, number, number]; out: THREE.Vector3; flip: boolean; mid: THREE.Vector3; key: string; segs: number[][];
  /** furniture without a kit: [x0, z0, x1, z1] in the cell's frame (z negative), filled in by furn.ts, blocks the way */
  solid?: number[][];
  /** round parts (annex.ts): height of the floor at a point of the plan for somebody at height y, -1e9 where there is none; walls that only stop somebody on the storey's own floor */
  tread?: (x: number, z: number, y: number) => number; low?: number[][];
  /** an opening in the ceiling, in plan coordinates */
  hatch?: number[];
};
export type Porch = { x0: number; x1: number; z0: number; z1: number; axis: 'x' | 'z'; sign: number; wall: number; flat: number; end: number; g: number; half: number; mid: number; /** walking line down the steps: [distance from the wall, height] */ steps: number[][] };
export type Plan = { hull: Hull; frame: THREE.Matrix4; inv: THREE.Matrix4; floors: Cell[][]; levels: number[]; porches: Porch[]; hx: number; hz: number; box: THREE.Box3; /** building side seen at plan +z, +x, -z, -x */ sides: Side[]; /** windows with no room behind them (they look straight onto another building, or a neighbour's corner stands there): put something dark behind the glass */ covered: Hole[]; /** round and bridging parts built onto this house */ annexes?: Annex[] };

const EXT = 0.04, HALF = 0.1; // lining of the outer wall; half an inner wall
const TURN: Record<Side, number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
/** Buildings whose porch is modelled by hand (campus.ts): where its floor ends and how its steps run down. */
const STEPS: Record<string, number[][]> = { mainS: [[3.4, 0.65]], mainN: [[3.4, 0.65]], kejiE: [[4.7, 0.46], [6.2, 0]], kejiS: [[3.3, 0.6], [3.65, 0.45], [4.9, 0.45], [6.4, 0]], zonghe: [[4.4, 0.6], [5.84, 0]], annex: [[2.35, 0.6], [3.4, 0]] };
const NAMES: Partial<Record<Kind, string[]>> = { office: ['教师办公室'], strip: ['教师办公室', '备课室', '年级组办公室'], meeting: ['会议室', '研讨室', '备课室'], store: ['器材室', '资料室', '保管室'], dorm: ['宿舍'], shed: ['活动室'], read: ['图书阅览室'], art: ['书法教室', '美术教室'] };
/** 综合楼: offices on the two lower storeys, above them rooms every class comes to. Which is where is made up. */
const SHARED = ['多媒体教室', '录播教室', '语音教室', '选修课教室', '竞赛辅导室', '自习室'], upstairs = (h: Hull, f: number, far: boolean) => h.id === 'zonghe' && (f > 1 || (f === 1 && far));
const ROMAN = ['一', '二', '三', '四', '五', '六'];

/** Built masses that are not buildings to enter: survey-free world boxes [x, z, turn, half width, half depth, top]. */
const MASSES: Slab[] = [[119, -27.3, 0, 6, 19.3, 22.8], ...[-23.5, 23.5].map((z): Slab => { const c = Math.cos(-0.112), s = Math.sin(-0.112); return [77 + c + s * z, 61 - s + c * z, -0.112, 5.9, 4.5, 19.5]; })];
type Slab = [x: number, z: number, turn: number, w: number, d: number, top: number]; // centre, turn, half width, half depth, height
/** what a building fills on the ground (the north wing leaves its court open) */
const slabs = (b: Hull): Slab[] => { const top = storeyY(b, b.floors), part = (x: number, z: number, w: number, d: number): Slab => { const c = Math.cos(b.ry), s = Math.sin(b.ry); return [b.x + c * x + s * z, b.z - s * x + c * z, b.ry, w, d, top]; };
  return b.use === 'wing' ? [part(0, -2, 25, b.d / 2 - 2), ...[-1, 1].map(e => part(e * (b.w / 2 + 25) / 2, 0, (b.w / 2 - 25) / 2, b.d / 2))] : [part(0, 0, b.w / 2, b.d / 2)]; };
const others = (h: Hull): Slab[] => [...HULLS.filter(b => b.id !== h.id).flatMap(slabs), ...MASSES];
/** Does this opening look straight onto another building? (half a metre out, most of its width) */
function hidden(h: Hull, q: Side, o: Hole, near: Slab[]) {
  const a = TURN[q] + h.ry, half = (q === 's' || q === 'n' ? h.d : h.w) / 2 + 0.5, c = Math.cos(a), s = Math.sin(a), y = o.y + o.h / 2; let n = 0;
  for (const e of [-0.4, 0, 0.4]) { const k = o.k + e * o.w, x = h.x + c * k + s * half, z = h.z - s * k + c * half;
    if (near.some(([X, Z, ry, w, d, top]) => { const dx = x - X, dz = z - Z, C = Math.cos(ry), S = Math.sin(ry); return y < top && Math.abs(C * dx - S * dz) < w && Math.abs(S * dx + C * dz) < d; })) n++; }
  return n > 1;
}
/** Parts of a building's own rectangle that a neighbour stands in (blocks that meet at a corner), in plan coordinates. */
function shared(near: Slab[], inv: THREE.Matrix4, hx: number, hz: number): number[][] {
  const v = new THREE.Vector3(), r: number[][] = [];
  for (const [X, Z, ry, w, d] of near) { const c = Math.cos(ry), s = Math.sin(ry), xs: number[] = [], zs: number[] = []; for (const a of [-w, w]) for (const b of [-d, d]) { v.set(X + c * a + s * b, 0, Z - s * a + c * b).applyMatrix4(inv); xs.push(v.x); zs.push(v.z); }
    if (Math.max(...xs) - Math.min(...xs) > 2 * Math.max(w, d) + 0.1) continue; // turned against this one: they only touch
    const q = [Math.max(-hx, Math.min(...xs)), Math.max(-hz, Math.min(...zs)), Math.min(hx, Math.max(...xs)), Math.min(hz, Math.max(...zs))]; if (q[2] - q[0] > 0.2 && q[3] - q[1] > 0.2) r.push(q); }
  return r;
}

export function makePlan(h: Hull): Plan {
  const wing = h.use === 'wing', room: Side = wing ? 'n' : h.rooms ?? 's', r = SIDES.indexOf(room), sides = [0, 1, 2, 3].map(i => SIDES[(r + i) % 4]), near = others(h).filter(b => Math.hypot(b[0] - h.x, b[1] - h.z) < Math.hypot(b[3], b[4]) + Math.hypot(h.w, h.d) / 2 + 1), covered = wing ? [] : SIDES.flatMap(q => h.holes[q].filter(o => !o.way && !(o.door && h.use === 'main') && hidden(h, q, o, near))), side = (i: number) => h.holes[sides[i]].filter(o => !covered.includes(o));
  const lx = room === 's' || room === 'n' ? h.w : h.d, lz = room === 's' || room === 'n' ? h.d : h.w, frame = mat4(h.x, 0, h.z, h.ry).multiply(mat4(0, 0, 0, TURN[room])), inv = frame.clone().invert();
  const X0 = -lx / 2 + h.t + EXT, X1 = -X0, Z0 = -lz / 2 + h.t + EXT, Z1 = -Z0, levels = Array.from({ length: h.floors + 1 }, (_, f) => f === 0 ? h.g + 0.012 : f === h.floors ? storeyY(h, f) + 0.12 : storeyY(h, f) + (wing ? 0.095 : 0.03));
  const taken = shared(near, inv, lx / 2, lz / 2);
  /** how far a row of rooms (z0..z1) can run before it meets a neighbour's walls */
  const reach = (z0: number, z1: number) => { let lo = X0, hi = X1; for (const [a, b, c, d] of taken) if (d > z0 - 0.05 && b < z1 + 0.05) { if (a + c > 0) hi = Math.min(hi, a - 0.06); else lo = Math.max(lo, c + 0.06); } return [lo, hi]; };
  const floors: Cell[][] = []; let nClass = 0, nShared = 0; const counts: Record<string, number> = {};
  const outward = new THREE.Vector3(0, 0, 1).transformDirection(frame);
  /** openings of the outer wall that fall into a stretch: i = 0 window side (+z), 1 +x, 2 -z, 3 -x; positions in plan coordinates */
  const used = new Set<Hole>(), outer = (i: number, f: number, lo: number, hi: number, take = false): Gap[] => side(i).filter(o => f === 0 ? o.y < storeyY(h, 1) - 0.4 : o.y + o.h / 2 > storeyY(h, f) && o.y + o.h / 2 < storeyY(h, f + 1)).map((o: Hole) => { const c = i === 0 || i === 3 ? o.k : -o.k; if (take && c > lo && c < hi) used.add(o); return { a: Math.max(lo, c - o.w / 2 + 0.02), b: Math.min(hi, c + o.w / 2 - 0.02), y0: Math.max(0, o.y - levels[f]), y1: o.y + o.h - levels[f] - 0.02, k: o.door ? 'open' as const : 'win' as const, outer: true }; }).filter(g => g.b - g.a > 0.25);

  for (let f = 0; f < h.floors; f++) {
    const cells: Cell[] = [], y = levels[f], top = f === h.floors - 1, H = levels[f + 1] - y - 0.17;
    const add = (kind: Kind, x0: number, x1: number, z0: number, z1: number, turn = false, o: Partial<Cell> = {}) => {
      if (x1 - x0 < 0.8 || z1 - z0 < 0.8) return null; const L = x1 - x0, D = z1 - z0;
      const local = turn ? mat4(x1, y, z0, Math.PI) : mat4(x0, y, z1), m = frame.clone().multiply(local);
      const c: Cell = { hull: h, kind, f, x0, x1, z0, z1, turn, L, D, H, y, rise: levels[f + 1] - y, top, gaps: { W: [], C: [], A: [], B: [] }, m, inv: m.clone().invert(), name: '', board: '', light: [1, 1, 1], out: outward.clone().multiplyScalar(turn ? -1 : 1), flip: false, mid: new THREE.Vector3((x0 + x1) / 2, y + 1.5, (z0 + z1) / 2).applyMatrix4(frame), key: '', segs: [], ...o };
      const lp = (p: number) => turn ? x1 - p : p - x0, lz2 = (p: number) => turn ? z0 - p : p - z1;
      const put = (to: Gap[], g: Gap, map: (p: number) => number) => { const a = map(g.a), b = map(g.b); to.push({ ...g, a: Math.min(a, b), b: Math.max(a, b) }); };
      if (Math.abs(z1 - Z1) < 0.01) outer(0, f, x0 + 0.05, x1 - 0.05, true).forEach(g => put(turn ? c.gaps.C : c.gaps.W, g, lp));
      if (Math.abs(z0 - Z0) < 0.01) outer(2, f, x0 + 0.05, x1 - 0.05, true).forEach(g => put(turn ? c.gaps.W : c.gaps.C, g, lp));
      if (Math.abs(x1 - X1) < 0.01) outer(1, f, z0 + 0.05, z1 - 0.05, true).forEach(g => put(turn ? c.gaps.A : c.gaps.B, g, lz2));
      if (Math.abs(x0 - X0) < 0.01) outer(3, f, z0 + 0.05, z1 - 0.05, true).forEach(g => put(turn ? c.gaps.B : c.gaps.A, g, lz2));
      cells.push(c); return c;
    };
    /** a doorway between two cells that lie one behind the other (shared wall runs along x), or side by side */
    const join = (p: Cell | null, q: Cell | null, a: number, b: number, kind: 'door' | 'open' | 'pane', y0 = 0, y1 = 2.2, out = false) => { for (const c of [p, q]) { if (!c) continue; const o = c === p ? q : p; if (!o) continue;
      const g: Gap = { a: 0, b: 0, y0, y1, k: kind, ...(out && { outer: true }) }; if (o.z0 > c.z1 - 0.01 || o.z1 < c.z0 + 0.01) { const A = c.turn ? c.x1 - b : a - c.x0; g.a = A; g.b = A + b - a; (((o.z0 > c.z1 - 0.01) !== c.turn) ? c.gaps.W : c.gaps.C).push(g); }
      else { const A = c.turn ? c.z0 - b : a - c.z1; g.a = A; g.b = A + b - a; (((o.x0 > c.x1 - 0.01) !== c.turn) ? c.gaps.B : c.gaps.A).push(g); } } };
    const label = (c: Cell | null, n: number) => { if (!c) return; const no = `${f + 1}${String(n).padStart(2, '0')}`, K = c.kind;
      if (K === 'class' && h.id === 'zonghe') { c.name = SHARED[(nShared++) % SHARED.length]; } else if (K === 'class') { nClass++; c.name = `${h.grade ?? '高一'}(${nClass})班`; } else if (K === 'lab') { const l = ['化学实验室', '生物实验室', '物理实验室']; counts.lab = (counts.lab ?? 0) + 1; c.name = `${l[counts.lab % 3]}${ROMAN[Math.floor(counts.lab / 3) % 6]}`; }
      else c.name = K === 'wc' ? (n % 2 ? '男卫生间' : '女卫生间') : (NAMES[K]?.[(n + f) % NAMES[K]!.length] ?? ''); if (K === 'store' && h.use === 'lab') c.name = ['仪器室', '准备室', '标本室'][(n + f) % 3]; if (c.name) c.board = K === 'class' && h.id !== 'zonghe' ? c.name : `${no} ${c.name}`; };

    if (wing) { // open gallery on the court side, five classrooms, an inner passage, teachers' rooms to the north; stairs in both towers
      const e0 = X0 + 6.86, e1 = X1 - 6.86, w0 = e0 + 0.6, w1 = e1 - 0.6, zo = Z1 - 2.9, zi0 = zo - 0.2 - 1.75, zc1 = zi0 - 0.2, zc0 = -lz / 2 + (287.4 - 280.6) + 0.3 + EXT, P = 50 / 5; void w0; void w1;
      const inner = add('corr', X0, X1, zi0, zo - 0.2, false, { light: [0.1, 0, 1] })!;
      const gal = add('gallery', -25 + EXT, 25 - EXT, zc0 - 0.34 - 2.62, zc0 - 0.34, false)!;
      for (let i = 0; i < 5; i++) {
        const a = -25 + i * P + 0.1, b = a + P - 0.2, c = add('class', a, b, zc0, zc1, false, { flip: true, light: [0.55, 0.25, 1] })!; label(c, i + 1);
        // the wall to the gallery is an outer wall set back from the building's south line
        for (const o of h.holes.s) { const px = -o.k; if (Math.floor(o.y / h.fh) !== f || px < a || px > b) continue; const g: Gap = { a: px - o.w / 2 + 0.02 - a, b: px + o.w / 2 - 0.02 - a, y0: Math.max(0, o.y - y), y1: o.y + o.h - y - 0.02, k: o.door ? 'open' : 'win', outer: true }; c.gaps.C.push(g); if (o.door) gal.gaps.W.push({ ...g, a: g.a + a - gal.x0, b: g.b + a - gal.x0 }); }
        const s = add(i === 2 ? 'meeting' : 'strip', a, b, zo, Z1)!; label(s, i + 11); join(s, inner, a + 0.7, a + 1.65, 'door'); join(c, inner, b - 1.75, b - 0.8, 'door'); for (const k of [2.2, 5.1]) join(c, inner, a + k, a + k + 2.2, 'pane', 1.25, 2.55);
      }
      for (const e of [0, 1]) {
        const a = e ? X1 - 6.82 : X0, b = e ? X1 : X0 + 6.82, wc = add('wc', a, b, zo, Z1)!; label(wc, e + 1); join(wc, inner, a + 2.9, a + 3.8, 'door');
        const st = add('stair', a, b, zc0, zc1, false, { light: [0.1, 0, 1] })!, back = taken.filter(q => q[0] < b && q[2] > a && q[1] < zc0).reduce((m, q) => Math.max(m, q[3] + 0.04), Z0), hall = add('hall', a, b, back, zc0 - 0.2, false, { light: [0.5, 0, 1] })!; join(st, hall, a + 0.15, b - 0.15, 'open', 0, H - 0.25);
        const g = { a: Math.max(zc0 - 0.34 - 2.4, back + 0.02), b: zc0 - 0.34 - 0.2 }; if (f && back === Z0) (e ? hall.gaps.A : hall.gaps.B).push({ a: -8.93 - hall.z1, b: -7.47 - hall.z1, y0: f * h.fh + 1 - y, y1: f * h.fh + 2.48 - y, k: 'win', outer: true }); join(hall, { ...gal, x0: e ? -99 : b + 1, x1: e ? a - 1 : 99, z0: Z0, z1: zc0 } as Cell, g.a, g.b, 'open', 0, 2.5, true); (e ? gal.gaps.B : gal.gaps.A).push({ a: g.a - gal.z1, b: g.b - gal.z1, y0: 0, y1: 2.5, k: 'open', outer: true });
      }
    } else if (h.id === 'mainN') { // 教学楼主楼 north of the passage: two rooms with their doors on it and one behind each; what they are for is a guess
      const zm = Z1 - 5.1, put = (k: Kind, a: number, b: number, z0: number, z1: number, n: string) => { const c = add(k, a, b, z0, z1)!; c.name = c.board = n; return c; };
      for (const [a, b, k, n, m] of [[X0, -0.1, 'strip', '值班室', '值班休息室'], [0.1, X1, 'store', '保管室', '器材室']] as [number, number, Kind, string, string][]) join(put(k, a, b, zm, Z1, n), put(k === 'strip' ? 'dorm' : 'store', a, b, Z0, zm - 0.2, m), a + 0.5, a + 1.4, 'door');
    } else if (h.use === 'main') { // 教学楼主楼 south of the passage: entrance hall, above it a classroom beside the void; stairs at the south-west corner. The division is a guess, no plan is known
      const XR = 4.94; /* the south-east block stands in the last metre */ const zv = -lz / 2 + 4.4 + h.t + EXT, z = [f ? zv : Z0, 0.3, 0.5, 2.9, 3.1, Z1], corr = add('corr', X0, XR, z[2], z[3], false, { light: [0.3, 0.2, 1] })!, st = add('stair', X0, -1.87, z[4], z[5], false, { light: [0.7, 0.2, 1] })!; join(st, corr, X0 + 0.12, -1.99, 'open', 0, H - 0.3);
      if (!f) { const s = add('hall', X0, XR, z[0], z[1], true, { light: [1.4, 0.5, 1.35] })!; join(s, corr, X0 + 1.2, XR - 1.2, 'open', 0, H - 0.3); }
      else { const c = add('class', X0, XR, z[0], z[1], true)!; label(c, 1); // the blackboard hangs on the east wall
        if (f > 1 && f < 5) c.gaps.W.push({ a: c.x1 - 0.88, b: c.x1 + 0.88, y0: f * h.fh + 0.95 - y, y1: f * h.fh + 2.48 - y, k: 'win', outer: true });
        const at = (s: number, e: number) => [c.x1 - e, c.x1 - s] as [number, number]; join(c, corr, ...at(0.45, 1.45), 'door'); join(c, corr, ...at(c.L - 1.45, c.L - 0.45), 'door'); for (const [s, e] of [[2.4, 4.4], [5.6, 7.6]]) join(c, corr, ...at(s, e), 'pane', 1.25, 2.5); }
      [[-1.67, 1.67], [1.87, XR]].forEach(([a, b], i) => { const s = add(i ? 'wc' : 'store', a, b, z[4], z[5])!; label(s, i ? f + 1 : 2); join(s, corr, a + 0.35, a + 1.3, 'door'); });
    } else if (SUITES[h.id]) SUITES[h.id]({ f, X0, X1, Z0, Z1, H, levels, fh: h.fh, add, join, outer }); // 食堂, 报告厅, 办公楼 (suites.ts)
    else if (h.use === 'shed') { const s = add('shed', X0, X1, Z0, Z1)!; label(s, 1); }
    else {
      const span = Z1 - Z0, deep = span > 22, two = !deep && h.use !== 'dorm' && span > 12.9, f1 = Math.min(1, h.floors - 1);
      // depth of the rooms and width of the corridor: walls meet the end walls between the windows, not in one
      const ends = [1, 3].flatMap(i => side(i).filter(o => !o.door).map(o => { const c = i === 3 ? o.k : -o.k; return [c - o.w / 2, c + o.w / 2]; })), cuts = (w1: number) => ends.reduce((n, [a, b]) => n + (w1 > a && w1 - 0.2 < b ? 0.1 + Math.min(0.5, Math.max(0, Math.min(w1 - a, b - w1 + 0.2))) : 0), 0) / h.floors;
      let D = 0, c = 0, D2 = 0, best = 1e9; const ideal = h.use === 'dorm' ? span - 2.2 : span < 10 ? span - 2.2 : two && span < 15 ? 7.4 : 8;
      for (let d = span < 10 && h.use !== 'dorm' ? 6.1 : Math.min(6.9, ideal); d <= 8.85; d += 0.05) for (let w = 1.9; w <= 3.6; w += 0.05) {
        let q = 0, far = 0; const wall = Z1 - d;
        if (deep) { far = d; q = cuts(wall) + cuts(wall - 0.2 - w) + cuts(Z0 + d + 0.4 + w) + cuts(Z0 + d + 0.2); } else if (two) { far = span - d - w - 0.4; if (far < 2.8 || far > 8.85) continue; q = cuts(wall) + cuts(wall - 0.2 - w) + Math.max(0, 3.4 - far) * 0.6 + Math.max(0, far - 8) * 0.3; } else { if (Math.abs(span - d - 0.2 - w) > 0.026) continue; q = cuts(wall); }
        q = q * 4 + Math.abs(d - ideal) * 0.5 + Math.abs(w - 2.4) * (two ? 0.8 : 0.3); if (q < best) { best = q; D = d; c = w; D2 = far; }
      }
      if (!deep && !two) c = span - D - 0.2;
      const zr = Z1 - D, zcor1 = zr - 0.2, zcor0 = zcor1 - c, [a0, a1] = reach(zcor0, zcor1), corr = add('corr', a0, a1, zcor0, zcor1, false, { light: [D2 ? 0.12 : 0.9, D2 ? 0 : 0.5, 1], flip: !D2 })!, corr2 = deep ? add('corr', X0, X1, Z0 + D + 0.2, Z0 + D + 0.2 + c, false, { light: [0.12, 0, 1] })! : corr;
      /** one bay per window; a neighbour's corner shortens the row */
      const bays = (i: number, lo: number, hi: number) => { const w = h.holes[sides[i]].filter(o => storeyOf(h, o.y + o.h / 2) === f1).map(o => i ? -o.k : o.k).sort((p, q) => p - q), n = w.length > 1 ? w.length : Math.round((X1 - X0) / 3.5), B = [lo]; for (let k = 1; k < n; k++) { const v = w.length > 1 ? (w[k - 1] + w[k]) / 2 : X0 + (X1 - X0) * k / n; if (v > lo + 1.9 && v < hi - 1.9) B.push(v); } B.push(hi); return B; };
      type Tag = 'stair' | 'hall' | 'wc' | '';
      const lay = (far: boolean) => {
        const z0 = far ? Z0 : zr, z1 = far ? Z0 + D2 : Z1, depth = z1 - z0, face = far ? 2 : 0, [lo, hi] = reach(z0, z1), E = bays(face, lo, hi), n = E.length - 1, way = far ? corr2 : corr, T: Tag[] = Array(n).fill('');
        const A = (k: number) => E[k] + (k ? HALF : 0), B = (k: number) => E[k + 1] - (k < n - 1 ? HALF : 0), glass = (g: number, k: number) => outer(face, g, A(k), B(k)).some(o => o.b - o.a > 0.6) || (k === 0 && lo === X0 && outer(3, g, z0, z1).length > 0) || (k === n - 1 && hi === X1 && outer(1, g, z0, z1).length > 0);
        const door = f ? undefined : outer(face, 0, X0, X1).find(g => g.k === 'open'), m = door ? (door.a + door.b) / 2 : 1e9; for (let k = 0; k < n; k++) if (door && m > E[k] && m < E[k + 1]) { T[k] = 'hall'; if (k) E[k] = Math.min(E[k], door.a - 0.25); if (k < n - 1) E[k + 1] = Math.max(E[k + 1], door.b + 0.25); break; }
        for (const q of h.halls ?? []) if (q.side === sides[face] && (q.f ?? f) === f) { const p = face ? -q.k : q.k, k = T.findIndex((_, i) => p > E[i] && p < E[i + 1]); if (k >= 0) T[k] = 'hall'; }
        // stairs at the ends of the main row, where there is least daylight to lose; toilets next to them, or at the ends of the row behind the corridor
        const wide = (k: number) => E[k + 1] - E[k] > 3, back = !far && !deep && !two;
        let first = n - 1; if (!wide(first) || (!glass(f1, 0) && glass(f1, n - 1) && wide(0))) first = 0; if (!far && h.stairAt !== undefined) first = h.stairAt;
        const step = first ? -1 : 1; if (!far) { T[first] = 'stair'; if (n > 13) T[n - 1 - first] = 'stair'; }
        if (back) { if (!T[first + step]) T[first + step] = 'wc'; } else if (far && !deep) { const end = E[E.length - 1] > 0 && first ? n - 1 : 0, s = end ? -1 : 1, put = (k: number, s: number) => { for (let q = 0; q < 2; q++) { while (T[k]) k += s; T[k] = 'wc'; } }; put(end, s); if (n > 13) put(n - 1 - end, -s); }
        let no = far ? 20 : 0, i = 0, wcs = 0;
        while (i < n) {
          if (T[i] === 'stair' || T[i] === 'hall') { const st = T[i] === 'stair', s = add(st ? 'stair' : 'hall', A(i), B(i), z0, z1, far, { light: st ? [0.7, 0.2, 1] : [0.9, 0.4, 1] })!; join(s, way, A(i) + 0.12, B(i) - 0.12, 'open', 0, H - 0.3); i++; continue; }
          if (T[i] === 'wc') { const w = add('wc', A(i), B(i), z0, z1, far); label(w, back ? f + 1 : ++wcs); if (w) { w.board = `${f + 1}${String(++no).padStart(2, '0')} ${w.name}`; join(w, way, ...(far ? [w.x1 - 1.3, w.x1 - 0.35] : [w.x0 + 0.35, w.x0 + 1.3]) as [number, number], 'door'); } i++; continue; }
          const lit = glass(f, i); let run = 1; while (i + run < n && !T[i + run] && glass(f, i + run) === lit) run++;
          const want = !lit ? 2 : h.use === 'dorm' ? 1 : h.use === 'lab' && depth > 6.8 ? 4 : 3; let take = Math.min(want, run); if (lit && run === 4 && want === 3 && (h.use !== 'class' || depth < 5.95)) take = 2; if (want === 4 && run === 5) take = 3; if (want === 4 && take === 4 && B(i + 3) - A(i) < 11.4) take = 3;
          const L = B(i + take - 1) - A(i), K: Kind = !lit ? 'store' : h.use === 'dorm' ? 'dorm' : depth > 5.95 ? (h.use === 'lab' && L > 11.4 ? 'lab' : h.use === 'class' && L > 9.2 ? 'class' : L > 9.2 && upstairs(h, f, far) ? 'class' : L > 8.9 ? 'office' : L > 5.5 ? 'meeting' : 'store') : L > 8.9 ? 'strip' : L > 5.5 && depth > 3.2 ? 'meeting' : 'store';
          const K2: Kind = h.id !== 'zonghe' ? K : f === 0 && K === 'office' ? 'read' : f > 1 && K === 'meeting' ? 'art' : K, c1 = add(K2, A(i), B(i + take - 1), z0, z1, far); label(c1, ++no); if (c1) {
            const big = K === 'class' || K === 'lab' || K2 === 'office', from = far ? c1.x1 : c1.x0, dir = far ? -1 : 1, at = (s: number, e: number) => [Math.min(from + dir * s, from + dir * e), Math.max(from + dir * s, from + dir * e)] as [number, number], l = c1.L;
            if (big) { join(c1, way, ...(K === 'office' ? at(0.95, 1.95) : at(0.45, 1.45)), 'door'); /* a tall plant stands in the first corner of an office */ if (K !== 'office') join(c1, way, ...at(l - 1.45, l - 0.45), 'door'); const wins: [number, number][] = K === 'office' ? [[2.7, 5.4]] : K === 'lab' ? [[2.4, 4.6]] : [[2.4, 4.4], [5.6, 7.6]]; for (const [s, e] of wins) join(c1, way, ...at(s, e), 'pane', 1.25, 2.5); }
            else join(c1, way, ...at(0.35, Math.min(1.3, l - 0.3)), 'door');
          }
          i += take;
        }
        return E;
      };
      const E = lay(false); if (D2 > 0) lay(true);
      // a very deep block has two corridors round a core of toilets and store rooms; the corridors meet at both ends and behind the entrance
      if (deep) { const n = E.length - 1, z0 = corr2.z1 + 0.2, z1 = zcor0 - 0.2, mid = n >> 1; let k = 0, no = 40, wcs = 0;
        while (k < n) { const link = k === 0 || k === mid || k === n - 1, e = link ? k + 1 : Math.min(k + 2, k < mid ? mid : n - 1), a = E[k] + (k ? HALF : 0), b = E[e] - (e < n ? HALF : 0);
          if (link) { const s = add('hall', a, b, z0, z1, false, { light: [0.3, 0, 1] })!; for (const q of [corr, corr2]) join(s, q, a + 0.12, b - 0.12, 'open', 0, H - 0.3); }
          else { const wc = k === 1 || e === n - 1, s = add(wc ? 'wc' : 'store', a, b, z0, z1)!; label(s, wc ? ++wcs : ++no); join(s, corr, a + 0.35, a + 1.3, 'door'); }
          k = e; } }
    }
    // what stops a walker: every wall except where a door or an open side is
    for (const c of cells) {
      const P = (x: number, z: number) => c.turn ? [c.x1 - x, c.z0 - z] : [c.x0 + x, c.z1 + z];
      const run = (gaps: Gap[], lo: number, hi: number, at: (v: number) => number[]) => { let p = lo; for (const g of gaps.filter(g => g.k === 'door' || g.k === 'open').sort((a, b) => a.a - b.a)) { if (g.a > p) c.segs.push([...at(p), ...at(g.a)]); p = Math.max(p, g.b); } if (hi > p) c.segs.push([...at(p), ...at(hi)]); };
      run(c.gaps.W, 0, c.L, v => P(v, 0)); if (!(c.kind === 'gallery' && c.f === 0)) run(c.gaps.C, 0, c.L, v => P(v, -c.D)); else for (let i = 1; i < 10; i++) c.segs.push([-25 + i * 5 - 0.21, c.z0 - 0.02, -25 + i * 5 + 0.21, c.z0 - 0.02]); run(c.gaps.A, -c.D, 0, v => P(0, v)); run(c.gaps.B, -c.D, 0, v => P(c.L, v));
      const q = (v: number) => v.toFixed(2), s = (l: Gap[]) => l.map(g => `${g.k}${q(g.a)},${q(g.b)},${q(g.y0)},${q(g.y1)}`).join(';'); c.key = [c.kind, q(c.L), q(c.D), q(c.H), c.top && c.kind === 'stair' ? 't' : '', c.kind === 'stair' ? q(c.rise) + (f ? 'u' : 'g') : '', s(c.gaps.W), s(c.gaps.C), s(c.gaps.A), s(c.gaps.B)].join('|');
    }
    floors.push(cells);
  }
  if (!wing) for (const q of SIDES) for (const o of h.holes[q]) if (!used.has(o) && !covered.includes(o) && !o.door) covered.push(o);
  // the way in: over the threshold and down the steps
  const porches: Porch[] = [], n = Math.max(1, Math.round(h.g / 0.15)), own = STEPS[h.id];
  const steps = own ?? (wing ? [[0.5, h.g], [1.66, 0]] : h.g < 0.2 ? [[0.05, h.g], [0.35, 0]] : [[1.1, h.g], [1.1 + n * 0.34, 0]]), flat = steps[0][0], end = steps[steps.length - 1][0] + 0.35;
  if (!wing) for (let i = 0; i < 4; i++) for (const o of side(i)) { if (!o.door || o.way || o.y > 1) continue; const c = i === 0 || i === 3 ? o.k : -o.k, axis = i % 2 ? 'x' as const : 'z' as const, sign = i === 0 || i === 1 ? 1 : -1, wall = (i % 2 ? lx : lz) / 2, half = o.w / 2; const lo = sign > 0 ? wall - h.t - 0.2 : -wall - end, hi = sign > 0 ? wall + end : -wall + h.t + 0.2;
    porches.push(axis === 'z' ? { x0: c - half - 0.25, x1: c + half + 0.25, z0: lo, z1: hi, axis, sign, wall, flat, end, g: h.g, half, mid: c, steps } : { z0: c - half - 0.25, z1: c + half + 0.25, x0: lo, x1: hi, axis, sign, wall, flat, end, g: h.g, half, mid: c, steps }); }
  else { const w = -lz / 2 + 4; porches.push({ x0: -25, x1: 25, z0: w - end, z1: w + 0.2, axis: 'z', sign: -1, wall: -w, flat, end, g: h.g, half: 25, mid: 0, steps }); }
  const hx = lx / 2, hz = lz / 2, box = new THREE.Box3(); for (const a of [-1, 1]) for (const b of [-1, 1]) for (const v of [0, storeyY(h, h.floors)]) box.expandByPoint(new THREE.Vector3(a * hx, v, b * hz).applyMatrix4(frame));
  return { hull: h, frame, inv, floors, levels, porches, hx, hz, box, sides, covered };
}

/** The stair in a 'stair' cell, in the cell's frame (it opens to the corridor at z = -D). Going up: the near-x half climbs from z = foot (y 0)
   to z = land (y rise/2), the landing lies between z = land and 0, the far-x half climbs back to z = foot (y rise). Storeys above the ground
   floor have no floor between z = foot and 0 (the flights from below arrive there); `below` is the rise of the storey underneath. */
export function stairOf(p: Plan, c: Cell) { const foot = -Math.min(5.1, c.D - 1.2), land = -1.5; return { foot, land, mid: c.L / 2, gap: 0.08, rise: c.top ? 0 : c.rise, below: c.f ? p.levels[c.f] - p.levels[c.f - 1] : 0 }; }

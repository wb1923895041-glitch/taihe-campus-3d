import type { Cell, Gap, Kind } from './plan';

/* 食堂 (westN), 报告厅 (jxE) and 办公楼 (south): floor plans and furniture that fit what the school's own site plan calls these three houses.
   The use of each house has a source (research/README.md); how it is divided and furnished has none and is assumed. The outer walls, windows,
   doors and storeys are the building's own. How the rooms are drawn and lit is in suitelook.ts. */
export type Suite = 'mess' | 'galley' | 'wash' | 'audi' | 'forum' | 'bureau' | 'chief' | 'lounge' | 'print' | 'archive';
const KINDS = new Set<string>(['mess', 'galley', 'wash', 'audi', 'forum', 'bureau', 'chief', 'lounge', 'print', 'archive']);
export const isSuite = (c: Cell) => KINDS.has(c.kind);

/* ------------------------------ floor plans ------------------------------ */
/** what plan.ts lends: the free inner rectangle of the storey and its tools for making cells and doorways */
export type Site = {
  f: number; X0: number; X1: number; Z0: number; Z1: number; H: number; levels: number[]; fh: number;
  add: (kind: Kind, x0: number, x1: number, z0: number, z1: number, turn?: boolean, o?: Partial<Cell>) => Cell | null;
  join: (p: Cell | null, q: Cell | null, a: number, b: number, kind: 'door' | 'open' | 'pane', y0?: number, y1?: number) => void;
  outer: (side: number, f: number, lo: number, hi: number, take?: boolean) => Gap[];
};
const name = (c: Cell | null, n: string, no = '') => { if (c) { c.name = n; c.board = (no && no + ' ') + n; } return c!; };
const ONE = ['一', '二', '三', '四'];

/* Dining halls along the street, the kitchen behind the stretch of the west face that has no windows, stairs under the two towers on the roof. */
function canteen(s: Site) {
  const { f, X0, X1, Z0, Z1, H } = s, zs = -5.1, zr = -4.9, xk = 14, no = (n: number) => `${f + 1}0${n}`;
  const hall = name(s.add('mess', X0, xk - 0.1, zr, Z1, false, { light: [1, 0.4, 1] }), f === 2 ? '教工餐厅' : `学生餐厅${ONE[f]}层`), kitchen = name(s.add('galley', xk + 0.1, X1, -2.3, Z1, false, { light: [0.8, 0.3, 1] }), f ? '备餐间' : '厨房', no(1));
  const pass = s.add('corr', xk + 0.1, X1, zr, -2.5, false, { light: [0.12, 0, 1] }); s.join(hall, pass, zr + 0.2, -2.7, 'open', 0, 2.7); s.join(pass, kitchen, 21.5, 22.6, 'door');
  for (let i = 0; i < 4; i++) s.join(hall, kitchen, -1.7 + i * 3.6, 1.2 + i * 3.6, 'pane', 0.95, 2.15);
  for (const [a, b, to] of [[X0, -17.65, hall], [17.65, X1, pass]] as [number, number, Cell][]) s.join(s.add('stair', a, b, Z0, zs, true, { light: [0.7, 0.2, 1] }), to, a + 0.12, b - 0.12, 'open', 0, H - 0.3);
  const wash = name(s.add('wash', -17.45, -7.15, Z0, zs, true, { light: [1, 0.3, 1] }), '洗手区'); s.join(wash, hall, -16.6, -8, 'open', 0, 2.9);
  if (!f) { const foyer = s.add('hall', -6.95, 3.42, Z0, zs, true, { light: [0.9, 0.4, 1] }); s.join(foyer, hall, -6.2, 2.7, 'open', 0, 2.9); }
  else { const side = name(s.add(f === 1 ? 'lounge' : 'store', -6.95, 3.42, Z0, zs, true), f === 1 ? '休息区' : '餐具库房', no(2)); s.join(side, hall, 2, 3, 'door'); }
  for (const [a, b, n] of [[3.62, 6.95, '男卫生间'], [7.15, 10.5, '女卫生间']] as [number, number, string][]) s.join(name(s.add('wc', a, b, Z0, zs, true), n, no(a < 7 ? 3 : 4)), hall, b - 1.3, b - 0.35, 'door');
  s.join(name(s.add('store', 10.7, 17.45, Z0, zs, true), f ? '保管室' : '粮油库房', no(5)), pass, 16.1, 17.05, 'door');
}

/* A lecture hall two storeys high beside a corridor; foyer, stair and toilets toward the court; rooms for meetings above. */
function lecture(s: Site) {
  const { f, X0, X1, Z0, Z1, H, levels } = s, zs = -3.96, zc0 = -3.76, zc1 = -1.56, zh = -1.36, no = (n: number) => `${f + 1}0${n}`;
  const corr = s.add('corr', X0, X1, zc0, zc1, false, { light: [0.15, 0, 1] });
  s.join(s.add('stair', 5.95, X1, Z0, zs, true, { light: [0.7, 0.2, 1] }), corr, 6.07, X1 - 0.12, 'open', 0, H - 0.3);
  s.join(name(s.add('wc', X0, -5.95, Z0, zs, true), f % 2 ? '女卫生间' : '男卫生间', no(3)), corr, -7.25, -6.3, 'door');
  if (!f) s.join(s.add('hall', -5.75, 5.75, Z0, zs, true, { light: [0.9, 0.4, 1] }), corr, -5.2, 5.2, 'open', 0, H - 0.3);
  else { const k: [Kind, string] = ([['lounge', '休息室'], ['bureau', '会务办公室'], ['print', '资料室'], ['store', '设备间']] as [Kind, string][])[f - 1]; s.join(name(s.add(k[0], -5.75, 5.75, Z0, zs, true), k[1], no(2)), corr, 4.3, 5.3, 'door'); }
  if (!f) {
    const c = name(s.add('audi', X0, X1, zh, Z1, false, { light: [0.7, 0.2, 1], H: levels[2] - levels[0] - 0.17 }), '报告厅', no(1)); c.tread = (x, z) => levels[0] + rake(c, x - c.x0, z - c.z1); up = [];
    const lift = levels[1] - levels[0], more = (i: number, lo: number, hi: number, map: (v: number) => number, to: Gap[]) => s.outer(i, 1, lo, hi, true).forEach(g => { const a = map(g.a), b = map(g.b); to.push({ ...g, a: Math.min(a, b), b: Math.max(a, b), y0: g.y0 + lift, y1: g.y1 + lift }); });
    more(0, c.x0 + 0.05, c.x1 - 0.05, v => v - c.x0, c.gaps.W); more(1, c.z0 + 0.05, c.z1 - 0.05, v => v - c.z1, c.gaps.B); more(3, c.z0 + 0.05, c.z1 - 0.05, v => v - c.z1, c.gaps.A);
    for (const x of [5.3, 10.1]) s.join(c, corr, X0 + x, X0 + x + 1, 'door'); for (const x of [6.6, 11.6]) { const g: Gap = { a: x, b: x + 2.6, y0: lift + 1.05, y1: lift + 2.4, k: 'pane' }; c.gaps.C.push(g); up.push({ ...g, y0: 1.05, y1: 2.4 }); }
  } else if (f === 1) corr!.gaps.W.push(...up); // from the upper corridor one looks down into the hall
  else if (f === 2) { const c = name(s.add('forum', X0, X1, zh, Z1, false, { light: [1, 0.4, 1] }), '会议厅', no(1)); for (const x of [0.6, 17.6]) s.join(c, corr, X0 + x, X0 + x + 1, 'door'); }
  else for (const [i, a, b] of [[0, X0, 1.85], [1, 2.05, X1]]) { const c = name(s.add('forum', a, b, zh, Z1, false, { light: [1, 0.4, 1] }), f === 3 ? ['多媒体教室', '研讨室'][i] : ['培训室', '研讨室'][i], no(i ? 4 : 1)); s.join(c, corr, b - 1.5, b - 0.5, 'door'); }
}
let up: Gap[] = [];

/* Offices on the south side of one corridor; fourteen window bays, stairs in the first and the last. */
const DESKS: [Kind, string, number][][] = [
  [['wc', '男卫生间', 1], ['bureau', '综合办公室', 3], ['lounge', '接待室', 2], ['bureau', '教务办公室', 3], ['bureau', '总务办公室', 2], ['print', '文印室', 1]],
  [['wc', '女卫生间', 1], ['chief', '办公室', 2], ['bureau', '学生工作办公室', 3], ['forum', '会议室', 3], ['chief', '办公室', 2], ['archive', '档案室', 1]],
  [['wc', '男卫生间', 1], ['bureau', '教研办公室', 3], ['chief', '办公室', 2], ['lounge', '谈话室', 1], ['chief', '办公室', 1], ['bureau', '年级办公室', 3], ['store', '保管室', 1]],
];
function offices(s: Site) {
  const { f, X0, X1, Z0, Z1, H } = s, bay = 54 / 14, zr = -1.9, corr = s.add('corr', X0, X1, Z0, zr - 0.2, false, { light: [0.9, 0.5, 1], flip: true }), at = (i: number) => i <= 0 ? X0 : i >= 14 ? X1 : -27 + i * bay, cell = (k: Kind, i: number, n: number, o: Partial<Cell> = {}) => s.add(k, at(i) + (i ? 0.1 : 0), at(i + n) - (i + n < 14 ? 0.1 : 0), zr, Z1, false, o)!;
  for (const i of [0, 13]) { const c = cell('stair', i, 1, { light: [0.7, 0.2, 1] }); s.join(c, corr, c.x0 + 0.12, c.x1 - 0.12, 'open', 0, H - 0.3); }
  let i = 1, no = 0; for (const [k, n, w] of DESKS[f]) { const c = name(cell(k, i, w, { light: [1, 0.5, 1] }), n, `${f + 1}${String(++no).padStart(2, '0')}`); s.join(c, corr, c.x0 + 0.35, c.x0 + 1.3, 'door'); if (w === 3) { s.join(c, corr, c.x1 - 1.45, c.x1 - 0.5, 'door'); for (const x of [2.6, 6.2]) s.join(c, corr, c.x0 + x, c.x0 + x + 2.4, 'pane', 1.25, 2.5); } i += w; }
}
export const SUITES: Record<string, (s: Site) => void> = { westN: canteen, jxE: lecture, south: offices };

/* The lecture hall: stage at the near end, four rows on the flat, an aisle across, eight rows on steps. x along the hall from the stage wall. */
export const HALL = { stage: 4.2, rise: 0.8, step: 0.3, flat: 6.55, rows: 4, pitch: 0.92, tier: 11.35, deep: 0.95, up: 0.16, tiers: 8, seats: 7, seat: 0.56, gangway: 1.3 };
/** height of its floor above the storey */
export function rake(c: Cell, x: number, z: number) {
  const q = HALL; if (x < q.stage) return q.rise; const side = Math.min(-z, c.D + z);
  if (x < q.stage + 3 * q.step && side > 0.3 && side < 1.5) return q.rise * (3 - Math.floor((x - q.stage) / q.step)) / 4;
  return x < q.tier ? 0 : Math.min(q.tiers, 1 + Math.floor((x - q.tier) / q.deep)) * q.up;
}

/* ------------------------------ furniture ------------------------------ */
/** what a thing is made of: painted or plastic, veneer, cloth, brushed steel, polished stone, a lit face */
export type Stuff = 'plain' | 'oak' | 'cloth' | 'steel' | 'stone' | 'glow';
export type Form = 'rod' | 'disc' | 'round' | 'pad' | 'ball' | 'fold' | 'leaf';
export type Box = [Stuff, number, number, number, number, number, number, number];
/** a round or soft thing: its middle, half sizes and turn about y */
export type Bit = [Stuff, Form, number, number, number, number, number, number, number, number];
export type Card = [name: string, x: number, y: number, z: number, ry: number, w: number, h: number];
export type Lamp = [x: number, z: number, halfX: number, halfZ: number, y: number];
type Seat = [number, number, number];
const STEEL = 0xb9bec0, DARK = 0x2a2e31, WHITE = 0xe8e9e5, OAK = 0xb98d5c, WALNUT = 0x6e4a30, PAPER = 0xf1efe7, GREEN = 0x3f7236;

class Outfit {
  boxes: Box[] = []; bits: Bit[] = []; cards: Card[] = []; lamps: Lamp[] = []; seats: Seat[] = []; solids: number[][] = []; private n = 0;
  constructor(readonly c: Cell) { this.n = Math.abs(c.x0 * 31.7 + c.z0 * 17.3 + c.f * 71.9) % 1000; }
  /** the same row of chances every time a room is made */
  rnd() { const v = Math.sin(++this.n * 91.733 + 3.1) * 43758.5453; return v - Math.floor(v); }
  pick<T>(l: T[]) { return l[Math.floor(this.rnd() * l.length)]; }
  box(s: Stuff, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) { this.boxes.push([s, Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), col]); }
  /** by middle and size, standing on y */
  put(s: Stuff, x: number, y: number, z: number, w: number, h: number, d: number, col: number) { this.box(s, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, col); }
  bit(s: Stuff, f: Form, x: number, y: number, z: number, a: number, b: number, d: number, col: number, ry = 0) { this.bits.push([s, f, x, y, z, a, b, d, col, ry]); }
  rod(x: number, z: number, y0: number, y1: number, r: number, col = STEEL, s: Stuff = 'steel') { this.bit(s, 'rod', x, (y0 + y1) / 2, z, r, (y1 - y0) / 2, r, col); }
  /** blocks the way; the last number is how high it stands */
  solid(x0: number, z0: number, x1: number, z1: number, top = 0.8) { this.solids.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), top]); }
  card(name: string, x: number, y: number, z: number, ry: number, w: number, h: number) { this.cards.push([name, x, y, z, ry, w, h]); }
  /** is this stretch of a wall free of doors (and of windows, for tall things)? */
  free(w: 'W' | 'C' | 'A' | 'B', a: number, b: number, tall = false) { return this.c.gaps[w].every(g => (!tall && g.y0 > 0.7) || g.b < a - 0.12 || g.a > b + 0.12); }
  lamp(x: number, z: number, hx = 0.6, hz = 0.15, y = this.c.H - 0.05) { this.lamps.push([x, z, hx, hz, y]); }

  /** somebody may eat here: a seat looking along `to`, and before it a steel tray with rice and two dishes */
  meal(x: number, z: number, to: number, y: number, reach = 0.42) {
    if (this.rnd() > 0.15) return; this.seats.push([x, z, to]); const u = x + Math.sin(to) * reach, v = z + Math.cos(to) * reach, a = Math.abs(Math.sin(to)) > 0.7; this.put('steel', u, y, v, a ? 0.27 : 0.38, 0.018, a ? 0.38 : 0.27, 0xd3d8d9);
    for (const [k, col] of [[-1, 0xf2efe4], [0, 0x6f8f3a], [1, 0xb5622f]]) { const p = u + (a ? 0 : k * 0.115), q = v + (a ? k * 0.115 : 0); this.bit('plain', 'ball', p, y + 0.02, q, 0.05, k < 0 ? 0.035 : 0.02, 0.05, col); } this.put('oak', u + (a ? 0 : 0.2), y + 0.019, v + (a ? 0.2 : 0), a ? 0.23 : 0.012, 0.008, a ? 0.012 : 0.23, 0xc9a36c);
  }
  plant(x: number, z: number, k = 1) {
    this.bit('plain', 'disc', x, 0.17 * k, z, 0.18 * k, 0.17 * k, 0.18 * k, 0xd9d4c8); this.bit('plain', 'disc', x, 0.33 * k, z, 0.155 * k, 0.012, 0.155 * k, 0x3a2b20);
    for (let i = 0; i < 20; i++) { const l = i % 3, r = (0.44 - l * 0.05 + this.rnd() * 0.1) * k; this.bit('plain', 'leaf', x, (0.42 + l * 0.2 + this.rnd() * 0.08) * k, z, r, r * [0.8, 1.2, 1.6][l], r, this.pick([GREEN, 0x2f5a2c, 0x4a7a3c]), i * 2.4 + x); }
    this.solid(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 1.2);
  }
  /** a chair on four feet; it looks along `to` (0 = +z, 1 = +x, 2 = -z, 3 = -x) */
  chair(x: number, z: number, to: number, col: number, cloth = true, y = 0) {
    const s: Stuff = cloth ? 'cloth' : 'oak', [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][to], a = to % 2 ? Math.PI / 2 : 0;
    this.bit(s, 'pad', x, y + 0.45, z, 0.22, 0.035, 0.215, col, a); this.bit(s, 'pad', x - fx * 0.21, y + 0.74, z - fz * 0.21, to % 2 ? 0.025 : 0.2, 0.19, to % 2 ? 0.2 : 0.025, col);
    for (const u of [-0.18, 0.18]) for (const v of [-0.18, 0.18]) this.put('steel', x + u, y, z + v, 0.022, v * (fz || 0) + u * (fx || 0) < 0 ? 0.86 : 0.42, 0.022, 0x8c9294);
    this.solid(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.9);
  }
  /** an office chair on castors */
  swivel(x: number, z: number, to: number, col = 0x33383c, high = false) {
    const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][to], h = high ? 0.36 : 0.25; for (let i = 0; i < 5; i++) { const a = i * 1.2566 + x; this.bit('plain', 'pad', x + Math.cos(a) * 0.15, 0.07, z + Math.sin(a) * 0.15, 0.15, 0.018, 0.022, DARK, -a); }
    this.rod(x, z, 0.08, 0.42, 0.025); this.bit('cloth', 'pad', x, 0.47, z, 0.24, 0.045, 0.24, col); this.bit('cloth', 'pad', x - fx * 0.23, 0.58 + h, z - fz * 0.23, to % 2 ? 0.04 : 0.23, h, to % 2 ? 0.23 : 0.04, col);
    for (const e of [-1, 1]) { const u = x + fz * e * 0.27, v = z + fx * e * 0.27; this.put('plain', u, 0.66, v, to % 2 ? 0.26 : 0.045, 0.03, to % 2 ? 0.045 : 0.26, DARK); this.put('plain', u, 0.46, v, 0.03, 0.2, 0.03, DARK); }
    this.solid(x - 0.22, z - 0.22, x + 0.22, z + 0.22, 1);
  }
  /** screen, keyboard, mouse, papers and a cup; the user sits on the side `e` (+1: toward +z) of the desk */
  work(x: number, z: number, e: number, y = 0.75) {
    this.put('plain', x, y + 0.13, z - e * 0.18, 0.54, 0.32, 0.028, 0x1b1e20); this.put('glow', x, y + 0.145, z - e * 0.18 + e * 0.0145, 0.51, 0.29, 0.002, this.pick([0x1c2f44, 0x23413c, 0x101316, 0x2a3350])); if (this.rnd() < 0.7) { const s = z - e * 0.18 + e * 0.0165, u = x + (this.rnd() - 0.5) * 0.14; this.put('glow', u, y + 0.17, s, 0.33, 0.24, 0.002, 0xb9bfc4); this.put('glow', u, y + 0.395, s + e * 0.001, 0.33, 0.015, 0.002, 0x2f5f9a); for (let i = 0; i < 6; i++) { const w = 0.1 + this.rnd() * 0.17; this.put('glow', u - 0.14 + w / 2, y + 0.36 - i * 0.03, s + e * 0.001, w, 0.007, 0.002, 0x5b6268); } } this.put('plain', x, y, z - e * 0.2, 0.05, 0.16, 0.03, DARK); this.put('plain', x, y, z - e * 0.19, 0.2, 0.012, 0.15, DARK);
    this.put('plain', x - 0.04, y, z + e * 0.13, 0.42, 0.018, 0.13, this.pick([0x25282a, 0xd8d9d4])); this.bit('plain', 'pad', x + e * 0.27, y + 0.014, z + e * 0.13, 0.03, 0.014, 0.05, DARK);
    for (let i = 0, h = y; i < 1 + this.rnd() * 5; i++) { const t = 0.008 + this.rnd() * 0.026; this.put('plain', x - 0.52 + this.rnd() * 0.03, h, z + this.rnd() * 0.05, 0.21, t, 0.29, this.pick([PAPER, PAPER, 0x37598c, 0x9a3a32, 0xd3c49c])); h += t; }
    if (this.rnd() < 0.7) this.bit('plain', 'disc', x + 0.46, y + 0.05, z - 0.05, 0.036, 0.05, 0.036, this.pick([WHITE, 0x3a5f94, 0xc7a06a, 0x55735c]));
  }
  /** a cupboard against a wall, back at z = back, front toward `e` */
  cupboard(x: number, w: number, back: number, e: number, h = 1.85, wood = false) {
    const d = 0.42, z = back + e * d / 2, face = back + e * d, col = wood ? 0x8a6240 : 0xc6cac9, s: Stuff = wood ? 'oak' : 'plain', tall = h > 1.5, m = tall ? 0.84 : h; this.put(s, x + w / 2, 0.06, z, w, h - 0.06, d, col); this.put('plain', x + w / 2, 0, z, w - 0.04, 0.06, d - 0.05, DARK);
    for (const q of [0, 1]) { const a = x + 0.015 + q * w / 2, b = a + w / 2 - 0.03, u = q ? a + 0.05 : b - 0.05; this.box(s, a, 0.09, face, b, m - 0.02, face + e * 0.014, col); this.box('steel', u - 0.008, m * 0.52, face + e * 0.014, u + 0.008, m * 0.52 + 0.12, face + e * 0.032, 0x8c9294); if (!tall) continue;
      this.box('plain', a, m, face, b, h - 0.03, face + e * 0.003, 0x30373a); for (const y of [m + 0.02, m + 0.49]) for (let p = a + 0.03; p < b - 0.07;) { const t = 0.03 + this.rnd() * 0.035; if (this.rnd() > 0.12) this.box('plain', p, y, face, p + t - 0.004, y + 0.27 + this.rnd() * 0.08, face + e * 0.008, this.pick([0x37598c, 0x2b3a4f, 0xd8d5c8, 0x8c3a34, 0x55735c, 0xbca878])); p += t; }
      for (const y of [m, m + 0.47, h - 0.05]) this.box(s, a, y, face, b, y + 0.025, face + e * 0.014, col); for (const p of [a, b - 0.025]) this.box(s, p, m, face, p + 0.025, h - 0.03, face + e * 0.014, col); }
    this.solid(x, back, x + w, face, h);
  }
  table(x0: number, z0: number, x1: number, z1: number, col: number, s: Stuff = 'oak', h = 0.75) { this.box(s, x0, h - 0.03, z0, x1, h, z1, col); for (const x of [x0 + 0.06, x1 - 0.06]) for (const z of [Math.min(z0, z1) + 0.06, Math.max(z0, z1) - 0.06]) this.put('steel', x, 0, z, 0.04, h - 0.03, 0.04, 0x7f8688); this.solid(x0, z0, x1, z1, h); }
  /** a sofa for n, its back at z = back, facing `e` */
  sofa(x: number, back: number, e: number, n: number, col: number) {
    const w = n * 0.62 + 0.3; this.put('plain', x + w / 2, 0.02, back + e * 0.4, w - 0.1, 0.1, 0.66, DARK); this.bit('cloth', 'pad', x + w / 2, 0.24, back + e * 0.41, w / 2, 0.13, 0.39, col); this.bit('cloth', 'pad', x + w / 2, 0.6, back + e * 0.12, w / 2, 0.24, 0.11, col);
    for (let i = 0; i < n; i++) this.bit('cloth', 'pad', x + 0.15 + (i + 0.5) * 0.62, 0.42, back + e * 0.47, 0.3, 0.07, 0.31, col); for (const q of [0.08, w - 0.08]) this.bit('cloth', 'pad', x + q, 0.42, back + e * 0.4, 0.08, 0.18, 0.39, col); this.solid(x, back, x + w, back + e * 0.82, 0.84);
  }
  tea(x: number, z: number, w = 1.1) { this.box('oak', x - w / 2, 0.37, z - 0.28, x + w / 2, 0.41, z + 0.28, WALNUT); this.box('oak', x - w / 2 + 0.05, 0.14, z - 0.23, x + w / 2 - 0.05, 0.16, z + 0.23, WALNUT); for (const a of [-1, 1]) for (const b of [-1, 1]) this.put('oak', x + a * (w / 2 - 0.05), 0, z + b * 0.23, 0.05, 0.37, 0.05, WALNUT); this.bit('plain', 'disc', x, 0.42, z, 0.17, 0.01, 0.17, 0x7a5a3a); for (const a of [0, 2.1, 4.2]) this.bit('plain', 'disc', x + Math.cos(a) * 0.1, 0.455, z + Math.sin(a) * 0.1, 0.028, 0.03, 0.028, WHITE); this.solid(x - w / 2, z - 0.28, x + w / 2, z + 0.28, 0.42); }
  /** an air conditioner standing in a corner */
  cooler(x: number, z: number, to: number) { this.put('plain', x, 0.03, z, 0.5, 1.78, 0.34, 0xe5e6e2); for (let i = 0; i < 7; i++) this.put('plain', x, 1.42 + i * 0.045, z + to * 0.171, 0.42, 0.018, 0.006, 0x777d7f); this.put('plain', x, 0.2, z + to * 0.171, 0.42, 0.5, 0.004, 0xcdd0cd); this.solid(x - 0.25, z - 0.17, x + 0.25, z + 0.17, 1.8); }
  /** curtains drawn back to both sides of the windows of the bright wall */
  drapes(col: number, share = 0.24) { for (const g of this.c.gaps.W) if (g.k === 'win') { const w = g.b - g.a, h = Math.min(g.y1 + 0.18, this.c.H - 0.1), lo = Math.max(0.12, g.y0 - 0.15); this.box('steel', g.a - 0.2, h, -0.1, g.b + 0.2, h + 0.025, -0.075, 0x8c9294); for (const [a, b] of [[g.a - 0.15, g.a + w * share], [g.b - w * share, g.b + 0.15]]) this.bit('cloth', 'fold', (a + b) / 2, (lo + h) / 2, -0.09, (b - a) / 2, (h - lo) / 2, 0.045, col); } }
}

/** four stools on one frame round a table; both ends stay open so that one gets in */
function set4(o: Outfit, x: number, z: number, top: number, seat: number) {
  o.put('plain', x, 0.725, z, 1.2, 0.03, 0.6, top); o.put('steel', x, 0.7, z, 1.21, 0.026, 0.61, STEEL);
  for (const e of [-0.36, 0.36]) { o.put('steel', x + e, 0.03, z, 0.05, 0.67, 0.05, STEEL); o.put('steel', x + e, 0, z, 0.06, 0.03, 1.1, STEEL); o.put('steel', x + e, 0.27, z, 0.04, 0.04, 1.02, STEEL); for (const s of [-1, 1]) { const zs = z + s * 0.56; o.rod(x + e, zs, 0.03, 0.42, 0.022); o.bit('plain', 'disc', x + e, 0.435, zs, 0.155, 0.018, 0.155, seat); o.meal(x + e, zs, s > 0 ? Math.PI : 0, 0.755, 0.41); } }
  o.solid(x - 0.6, z - 0.72, x + 0.6, z + 0.72, 0.75);
}
function booth(o: Outfit, x: number, z: number, seat: number) { // two padded benches back to back with their neighbours
  o.box('oak', x - 0.36, 0.72, z - 0.6, x + 0.36, 0.75, z + 0.6, 0xc49a69); o.rod(x, z, 0.02, 0.72, 0.04); o.bit('steel', 'disc', x, 0.015, z, 0.26, 0.015, 0.26, STEEL);
  for (const e of [-1, 1]) { o.put('oak', x + e * 0.68, 0, z, 0.4, 0.34, 1.16, WALNUT); o.bit('cloth', 'pad', x + e * 0.67, 0.4, z, 0.215, 0.06, 0.58, seat); o.bit('cloth', 'pad', x + e * 0.9, 0.74, z, 0.045, 0.3, 0.58, seat); for (const q of [-0.3, 0.3]) o.meal(x + e * 0.66, z + q, e > 0 ? -Math.PI / 2 : Math.PI / 2, 0.75, 0.47); }
  o.solid(x - 0.95, z - 0.6, x + 0.95, z + 0.6, 1.05);
}
function round8(o: Outfit, x: number, z: number, cloth: number) {
  o.bit('oak', 'round', x, 0.735, z, 0.78, 0.016, 0.78, 0xa9784a); o.bit('steel', 'round', x, 0.77, z, 0.38, 0.012, 0.38, 0xcfd8d9); o.rod(x, z, 0.03, 0.72, 0.06); o.bit('steel', 'disc', x, 0.02, z, 0.34, 0.02, 0.34, STEEL);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3, u = x + Math.sin(a) * 1.02, v = z + Math.cos(a) * 1.02; o.bit('cloth', 'pad', u, 0.44, v, 0.21, 0.04, 0.21, cloth, a); o.bit('cloth', 'pad', u + Math.sin(a) * 0.21, 0.74, v + Math.cos(a) * 0.21, 0.2, 0.22, 0.03, cloth, a); for (const [p, q] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) o.put('oak', u + p, 0, v + q, 0.03, 0.41, 0.03, WALNUT); o.meal(u, v, a + Math.PI, 0.752, 0.42); }
  o.solid(x - 1.05, z - 1.05, x + 1.05, z + 1.05, 0.9);
}
function bench(o: Outfit, x: number, z: number, top: number) { // a long table with two benches
  o.box('oak', x - 1.05, 0.71, z - 0.34, x + 1.05, 0.75, z + 0.34, top); for (const e of [-0.85, 0.85]) { o.put('steel', x + e, 0, z, 0.05, 0.71, 0.5, 0x5b6265); for (const s of [-1, 1]) o.put('steel', x + e, 0, z + s * 0.6, 0.05, 0.41, 0.22, 0x5b6265); }
  for (const s of [-1, 1]) { o.box('oak', x - 1.05, 0.41, z + s * 0.6 - 0.14, x + 1.05, 0.45, z + s * 0.6 + 0.14, top); for (const q of [-0.72, 0, 0.72]) o.meal(x + q, z + s * 0.6, s > 0 ? Math.PI : 0, 0.75, 0.42); } o.solid(x - 1.05, z - 0.74, x + 1.05, z + 0.74, 0.75);
}

function mess(o: Outfit) {
  const { c } = o, { L, D, H, f } = c, bay = 49.4 / 7, cols: number[][] = [];
  // two rows of tiled columns on the lines between the windows
  for (const z of [-5.9, -11.8]) for (let i = 0; i < 5; i++) { const x = 24.66 - 3 * bay + i * bay; if (x > L - 3.6) break; cols.push([x, z]); o.put('stone', x, 0, z, 0.62, 1.5, 0.62, [0xd8d2c4, 0xcfd6d3, 0xcdbfa8, 0xd6d6d0][f]); o.put('steel', x, 1.5, z, 0.64, 0.03, 0.64, STEEL); o.put('plain', x, 1.53, z, 0.6, H - 1.53, 0.6, 0xe3e3dc); o.solid(x - 0.31, z - 0.31, x + 0.31, z + 0.31, H);
    o.card(['thrift', 'plate', 'queue', 'hygiene'][(i + f + (z < -8 ? 2 : 0)) % 4], x, 2.02, z + (z < -8 ? -0.31 : 0.31), z < -8 ? Math.PI : 0, 0.46, 0.62); }
  const clear = (x: number, z: number, a: number, b: number) => cols.every(([u, v]) => Math.abs(u - x) > a + 0.42 || Math.abs(v - z) > b + 0.42);
  const tops = [0xdfe3e0, 0xe8e2d2][f % 2], X1 = L - 4.3, tint = [[0x2f6fa8, 0x2f6fa8, 0xd98a2b], [0x4c8a5d], [], []][f] ?? [];
  if (f === 0) for (let x = 1.5, i = 0; x < X1; x += i % 6 === 5 ? 2.7 : 1.66, i++) for (let z = -1.35; z > -D + 2.5; z -= 2.02) { if (clear(x, z, 0.6, 0.72)) set4(o, x, z, tops, tint[Math.floor(i / 6) % 3 === 1 ? 2 : 0]); }
  if (f === 1) { for (let x = 1.5; x < X1; x += 2.0) booth(o, x, -0.95, o.c.x0 + x < -4 ? 0x8f5a42 : 0x3f6b5a); for (let x = 1.5, i = 0; x < X1; x += i % 5 === 4 ? 2.8 : 1.7, i++) for (let z = -3.6; z > -D + 2.5; z -= 2.1) if (clear(x, z, 0.6, 0.72)) set4(o, x, z, tops, tint[0]); }
  if (f === 2) for (let x = 2.1, i = 0; x < X1; x += 3.52, i++) for (let z = -1.9; z > -D + 2.6; z -= 2.95) if (clear(x, z, 1.05, 1.05)) round8(o, x, z, i % 2 ? 0x7b2f2a : 0x6b5a46);
  if (f === 3) for (let x = 2.1; x < X1; x += 2.95) for (let z = -1.5; z > -D + 2.6; z -= 2.2) if (clear(x, z, 1.05, 0.74)) bench(o, x, z, 0xb98752);
  // the serving side: a tiled front, a steel ledge for trays, glass and a lit sign over every window
  const wins = c.gaps.B.filter(g => g.k === 'pane').sort((a, b) => b.a - a.a); wins.forEach((g, i) => { const m = (g.a + g.b) / 2; o.box('stone', L - 0.02, 0, g.a - 0.35, L - 0.05, 0.93, g.b + 0.35, 0xb7bcbc); o.box('steel', L - 0.42, 0.9, g.a, L, 0.935, g.b, 0xcdd2d3); for (const q of [0.12, 0.2, 0.28]) o.box('steel', L - 0.42 - q, 0.88, g.a, L - 0.4 - q, 0.9, g.b, STEEL); for (const z of [g.a + 0.1, g.b - 0.1]) { o.box('steel', L - 0.7, 0.86, z - 0.015, L - 0.02, 0.88, z + 0.015, STEEL); o.box('steel', L - 0.42, 0.62, z - 0.015, L - 0.4, 0.9, z + 0.015, STEEL); }
    o.solid(L - 0.7, g.a, L, g.b, 0.93); o.card('window' + (i % 4), L - 0.03, 2.62, m, -Math.PI / 2, 2.5, 0.42); o.box('plain', L - 0.026, 2.38, g.a, L, 2.86, g.b, 0x8a1d18); o.card('menu' + (i + f) % 2, L - 0.02, 1.62, g.b + 0.36, -Math.PI / 2, 0.46, 0.64); o.lamp(L - 0.55, m, 0.08, 1.1, 2.95);
    if (i < 3) { const z = g.a - 0.35; for (const x of [L - 1, L - 1.9, L - 2.8]) { o.rod(x, z, 0, 0.95, 0.02); o.bit('steel', 'disc', x, 0.01, z, 0.14, 0.01, 0.14, STEEL); } for (const y of [0.55, 0.92]) o.put('steel', L - 1.9, y, z, 1.8, 0.025, 0.025, STEEL); o.solid(L - 2.85, z - 0.05, L - 0.95, z + 0.05, 0.95); } });
  // clean trays and chopsticks by the queue, the return for used ones by the washing place, soup in between
  { const z = -D + 0.42, x = 9.5; if (o.free('C', x, x + 2.6)) { o.box('steel', x, 0.08, z - 0.36, x + 2.6, 0.86, z + 0.3, 0xc4c9ca); for (let i = 0; i < 4; i++) { const u = x + 0.35 + i * 0.63; for (let k = 0; k < 6 + i % 3 * 3; k++) o.put('steel', u, 0.862 + k * 0.022, z, 0.42, 0.012, 0.3, k % 2 ? 0xd4d8d8 : 0xaeb4b5); } o.solid(x, z - 0.4, x + 2.6, z + 0.32, 1.1); } }
  { const x = L - 3.4; for (const [u, k] of [[x - 1.2, 0x4f7f4a], [x - 0.5, 0x5b6063]]) if (o.free('C', u - 0.3, u + 0.3)) { o.put('plain', u, 0, -D + 0.36, 0.5, 0.82, 0.5, k); o.put('plain', u, 0.82, -D + 0.36, 0.54, 0.05, 0.54, 0x34383a); o.solid(u - 0.27, -D, u + 0.27, -D + 0.62, 0.87); } }
  o.box('plain', 0, 2.62, -D * 0.5 - 2.65, 0.03, 3.1, -D * 0.5 + 2.65, 0x8a1d18); o.card('grain', 0.034, 2.89, -D / 2, Math.PI / 2, 5.2, 0.41);
  if (o.free('A', -D / 2 - 1.2, -D / 2 + 1.2, true)) o.card('thrift', 0.02, 1.7, -D / 2, Math.PI / 2, 0.7, 0.95);
  // strip lamps and ceiling fans in turn, two screens hung from the ceiling
  for (let i = 0; i < 9; i++) for (let k = 0; k < 4; k++) { const x = 2.2 + i * (L - 4) / 8.5, z = -(k + 0.5) * D / 4; if (x < L - 1.6) o.lamp(x, z); }
  for (let i = 0; i < 5; i++) for (const z of [-D / 4, -D * 0.75]) { const x = 2.2 + (i * 2 + 0.5) * (L - 4) / 8.5; if (x > L - 2) continue; o.rod(x, z, H - 0.42, H, 0.014, 0xd8dad6, 'plain'); o.bit('plain', 'disc', x, H - 0.46, z, 0.11, 0.06, 0.11, 0xdcded9); for (let b = 0; b < 3; b++) { const a = b * 2.094 + i; o.bit('plain', 'pad', x + Math.cos(a) * 0.38, H - 0.47, z - Math.sin(a) * 0.38, 0.29, 0.006, 0.07, 0xe4e5e1, a); } }
  for (const x of [L * 0.34, L * 0.72]) { const z = -D + 1.5; for (const e of [-0.4, 0.4]) o.rod(x + e, z, 2.95, H, 0.012); o.put('plain', x, 2.2, z, 1.3, 0.76, 0.06, 0x17191b); o.put('glow', x, 2.23, z + 0.031, 1.24, 0.7, 0.002, 0x2a5876); }
}

function galley(o: Outfit) {
  const { c } = o, { L, D, H, f } = c, FOOD = [0xb5532a, 0x6f8f3a, 0xd8a93c, 0x8a4a26, 0xe9e2cf, 0xa8342a, 0x4f7a36, 0xc98d4a], pan = (x: number, z: number, y: number, col: number) => { o.put('steel', x, y, z, 0.34, 0.03, 0.52, 0xc9cecf); o.bit('plain', 'ball', x, y + 0.03, z, 0.145, 0.05, 0.235, col); for (let i = 0; i < 6; i++) o.bit('plain', 'ball', x + (o.rnd() - 0.5) * 0.2, y + 0.07, z + (o.rnd() - 0.5) * 0.36, 0.03, 0.018, 0.035, o.pick([col, col, 0xd9b45a, 0x4f7a36, 0xb23a2a])); };
  for (const g of c.gaps.A.filter(g => g.k === 'pane')) { o.box('steel', 0.02, 0.1, g.a, 0.72, 0.88, g.b, 0xb4babb); o.box('steel', 0, 0.88, g.a - 0.05, 0.76, 0.91, g.b + 0.05, 0xd0d5d6); for (let z = g.a + 0.3; z < g.b - 0.2; z += 0.58) pan(0.4, z, 0.91, o.pick(FOOD)); for (const z of [g.a + 0.1, g.b - 0.1]) o.rod(0.62, z, 0.91, 1.5, 0.012); o.box('steel', 0.3, 1.5, g.a, 0.64, 1.53, g.b, STEEL); o.solid(0, g.a - 0.05, 0.76, g.b + 0.05, 1); }
  const hood = (x0: number, x1: number, z: number) => { o.box('steel', x0, 2.05, z - 0.65, x1, 2.4, z + 0.65, 0xc6cbcc); o.box('steel', x0 + 0.3, 2.4, z - 0.4, x1 - 0.3, H - 0.02, z + 0.4, 0xaeb4b5); for (let x = x0 + 0.5; x < x1; x += 1.2) o.put('glow', x, 2.035, z, 0.5, 0.012, 0.12, 0xffffff); };
  if (!f) { // big woks on a tiled range under the hood
    const x0 = 3.2, x1 = L - 1.6, z = -4.2; o.box('steel', x0, 0, z - 0.5, x1, 0.8, z + 0.5, 0xaab0b1); for (let x = x0 + 0.62; x < x1 - 0.4; x += 1.16) { o.bit('plain', 'disc', x, 0.83, z, 0.43, 0.03, 0.43, 0x2b2c2d); o.bit('plain', 'disc', x, 0.862, z, 0.37, 0.004, 0.37, 0x47494a); o.bit('steel', 'disc', x, 0.5, z + 0.505, 0.03, 0.03, 0.03, 0x6b7173); o.rod(x, z - 0.42, 0.8, 1.12, 0.014); } o.solid(x0, z - 0.52, x1, z + 0.52, 1.1); hood(x0 - 0.1, x1 + 0.1, z);
  } else { const x = L - 0.5; for (let z = -2; z > -6; z -= 1.3) { o.put('steel', x, 0.05, z, 0.8, 1.8, 1.1, 0xc3c8c9); o.put('steel', x - 0.41, 0.15, z, 0.02, 1.6, 1.0, 0xd2d6d7); o.put('plain', x - 0.43, 0.9, z + 0.4, 0.02, 0.3, 0.03, DARK); o.solid(x - 0.45, z - 0.56, L, z + 0.56, 1.85); } }
  for (const [x0, x1, z] of [[3.2, 5.6, -7.6], [6.8, L - 1.8, -7.6], [3.2, L - 1.8, f ? -4.2 : -10.2]]) { o.box('steel', x0, 0.82, z - 0.4, x1, 0.86, z + 0.4, 0xd0d5d6); o.box('steel', x0 + 0.05, 0.22, z - 0.34, x1 - 0.05, 0.25, z + 0.34, STEEL); for (const x of [x0 + 0.05, x1 - 0.05]) for (const e of [-0.35, 0.35]) o.put('steel', x, 0, z + e, 0.045, 0.82, 0.045, STEEL); o.solid(x0, z - 0.42, x1, z + 0.42, 0.9);
    for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.55 + o.rnd() * 0.4) { const q = o.rnd(); if (q < 0.4) o.bit('steel', 'disc', x, 0.93, z, 0.2, 0.07, 0.2, 0xc9cecf); else if (q < 0.7) { o.put('oak', x, 0.86, z, 0.42, 0.04, 0.3, 0xcfa873); o.put('steel', x + 0.05, 0.9, z, 0.24, 0.004, 0.09, 0xdfe3e4); } else for (let i = 0; i < 5; i++) o.bit('plain', 'ball', x + (o.rnd() - 0.5) * 0.24, 0.905, z + (o.rnd() - 0.5) * 0.24, 0.045, 0.045, 0.045, o.pick([0xb23a2a, 0x4f7a36, 0xd8a93c, 0xc9b28a])); if (o.rnd() < 0.5) o.bit('steel', 'disc', x, 0.38, z, 0.22, 0.13, 0.22, 0xb4babb); }
    for (let i = 0; i < 7; i++) if (o.rnd() < 0.75) o.bit('plain', 'disc', x1 - 0.12 - i * 0.09, 0.96, z + 0.3, 0.034, 0.1, 0.034, o.pick([0x3a2418, 0xb98a3a, 0xd9d3c2, 0x7a2a1c])); for (let i = 0; i < 9; i++) o.bit('plain', 'disc', x0 + 0.16, 0.875 + i * 0.022, z - 0.24, 0.1, 0.012, 0.1, i % 2 ? 0xe6e4dc : 0xcfd6d8); }
  { const z = -D + 0.38, x0 = 1.6; if (o.free('C', x0, x0 + 4)) { o.box('steel', x0, 0.5, z - 0.36, x0 + 4, 0.84, z + 0.3, 0xbfc5c6); for (let i = 0; i < 3; i++) { o.put('plain', x0 + 0.7 + i * 1.3, 0.841, z, 1.05, 0.003, 0.5, 0x6d7577); o.rod(x0 + 0.7 + i * 1.3, z - 0.28, 0.84, 1.16, 0.014); o.put('steel', x0 + 0.7 + i * 1.3, 1.14, z - 0.17, 0.024, 0.024, 0.24, STEEL); } for (const u of [0.1, 3.9]) o.put('steel', x0 + u, 0, z, 0.05, 0.5, 0.5, STEEL); o.solid(x0, -D, x0 + 4, z + 0.32, 1.2); } }
  o.card('hygiene', 0.02, 1.7, -D + 0.35, Math.PI / 2, 0.4, 0.54); for (const x of [2.4, L / 2 + 0.6, L - 1.4]) for (const z of [-2, -6, -9, -12.6]) o.lamp(x, z);
}
function wash(o: Outfit) { // two long basins one washes hands and bowls at from both sides
  const { L, D } = o.c; for (const z of [-2.1, -4.9]) if (z > -D + 1.6) { const x0 = 1.5, x1 = L - 1.5; o.box('stone', x0, 0, z - 0.3, x1, 0.62, z + 0.3, 0xcfd3d0); o.box('steel', x0 - 0.05, 0.62, z - 0.52, x1 + 0.05, 0.8, z + 0.52, 0xc3c9ca); for (const e of [-0.27, 0.27]) o.box('plain', x0 + 0.05, 0.8, z + e - 0.19, x1 - 0.05, 0.803, z + e + 0.19, 0x7f8789); o.box('steel', x0, 0.8, z - 0.05, x1, 1.12, z + 0.05, 0xcfd5d6);
    for (let x = x0 + 0.4; x < x1 - 0.2; x += 0.72) for (const e of [-1, 1]) { o.put('steel', x, 0.98, z + e * 0.13, 0.026, 0.026, 0.17, 0xd9dedf); o.bit('steel', 'disc', x, 0.95, z + e * 0.21, 0.013, 0.035, 0.013, 0xd9dedf); o.bit('steel', 'disc', x, 1.03, z + e * 0.1, 0.022, 0.018, 0.022, 0xd9dedf); if (o.rnd() < 0.2) o.bit('plain', 'disc', x + 0.3, 1.18, z, 0.03, 0.06, 0.03, o.pick([0x6fae8f, 0xe5dfd0])); } o.solid(x0 - 0.05, z - 0.52, x1 + 0.05, z + 0.52, 1.12); }
  for (const s of ['A', 'B'] as const) o.card('hands', s === 'A' ? 0.02 : L - 0.02, 1.65, -D / 2, s === 'A' ? Math.PI / 2 : -Math.PI / 2, 0.6, 0.81);
  for (const x of [L / 4, L / 2, L * 0.75]) for (const z of [-2.1, -5]) o.lamp(x, z);
}

/** the red folds behind the stage, the hall's seats and lamps; its floor and panelling are in suitelook.ts */
function audi(o: Outfit) {
  const { c } = o, { L, D, H } = c, q = HALL, y0 = q.rise, red = 0x7d1a1c, blue = 0x3f5470;
  for (let z = -0.55; z > -D + 0.3; z -= 1.1) o.bit('cloth', 'fold', 0.42, y0 + 2.45, z - 0.0, 0.56, 2.45, 0.08, red, Math.PI / 2); for (const e of [0, 1]) for (const x of [1.5, 2.9]) o.bit('cloth', 'fold', x, y0 + 2.45, e ? -D + 0.55 : -0.55, 0.5, 2.45, 0.07, red); o.bit('cloth', 'fold', q.stage - 0.25, y0 + 5.0, -D / 2, D / 2 - 0.05, 0.42, 0.06, red, Math.PI / 2);
  o.box('plain', 0.6, y0 + 1.35, -D / 2 - 2.6, 0.66, y0 + 4.3, -D / 2 + 2.6, 0x1b1d1f); o.card('screen', 0.672, y0 + 2.825, -D / 2, Math.PI / 2, 5.0, 2.8);
  // a table for the panel under a dark cloth, a lectern, loudspeakers
  for (const z of [-D / 2 - 1.35, -D / 2, -D / 2 + 1.35]) { o.put('oak', 2.3, y0 + 0.72, z, 0.6, 0.035, 1.3, WALNUT); o.bit('cloth', 'fold', 2.6, y0 + 0.37, z, 0.65, 0.36, 0.02, 0x24405f, Math.PI / 2); for (const e of [-0.33, 0.33]) { o.chair(1.75, z + e, 1, 0x5a2f24, true, y0); o.put('plain', 2.35, y0 + 0.755, z + e, 0.1, 0.1, 0.2, WHITE); o.bit('plain', 'disc', 2.2, y0 + 0.81, z + e + 0.18, 0.035, 0.055, 0.035, WHITE); o.put('plain', 2.42, y0 + 0.755, z + e - 0.18, 0.05, 0.02, 0.07, DARK); o.put('steel', 2.4, y0 + 0.77, z + e - 0.18, 0.008, 0.26, 0.008, 0x3a3f42); } o.solid(2, z - 0.65, 2.6, z + 0.65, y0 + 1); }
  { const z = -2.3, x = 3.3; o.put('oak', x, y0, z, 0.42, 1.02, 0.62, 0x8a5a35); o.put('oak', x - 0.02, y0 + 1.02, z, 0.52, 0.04, 0.72, WALNUT); o.put('steel', x + 0.12, y0 + 1.06, z, 0.01, 0.3, 0.01, 0x3a3f42); o.solid(x - 0.24, z - 0.34, x + 0.26, z + 0.34, y0 + 1.1); }
  for (const z of [-2.9, -D + 2.9]) { o.put('plain', 4.75, 0, z, 0.55, 1.15, 0.6, 0x1d1f21); o.put('plain', 5.03, 0.1, z, 0.01, 0.95, 0.5, 0x33373a); o.solid(4.45, z - 0.3, 5.04, z + 0.3, 1.15); }
  // rows of tip-up seats, each with its number of the row at the aisle
  const row = (x: number, y: number, r: number) => { for (const s of [-1, 1]) { const z0 = -D / 2 + s * (q.gangway / 2 + q.seats * q.seat / 2), a = z0 - q.seats * q.seat / 2; for (let i = 0; i < q.seats; i++) { const z = a + (i + 0.5) * q.seat, down = o.rnd() < 0.12; if (down) o.bit('cloth', 'pad', x + 0.02, y + 0.44, z, 0.22, 0.05, 0.225, blue); else o.bit('cloth', 'pad', x + 0.2, y + 0.6, z, 0.05, 0.21, 0.225, blue); o.bit('cloth', 'pad', x + 0.31, y + 0.72, z, 0.045, 0.29, 0.235, blue); o.put('plain', x + 0.365, y + 0.36, z, 0.02, 0.6, 0.45, 0x24272b); }
      for (let i = 0; i <= q.seats; i++) { const z = a + i * q.seat; o.put('oak', x + 0.08, y + 0.62, z, 0.36, 0.03, 0.05, 0x8a5a35); o.put('plain', x + 0.16, y, z, 0.14, 0.62, 0.035, 0x24272b); } for (const z of [a - 0.022, a + q.seats * q.seat + 0.022]) o.put('oak', x + 0.14, y + 0.05, z, 0.42, 0.56, 0.016, 0x9a6b42); o.solid(x - 0.12, a - 0.03, x + 0.38, a + q.seats * q.seat + 0.03, y + 1.02); if (r % 3 === 0) o.put('glow', x + 0.14, y + 0.14, s > 0 ? a - 0.032 : a + q.seats * q.seat + 0.032, 0.09, 0.03, 0.006, 0xffd9a0); } };
  for (let i = 0; i < q.rows; i++) row(q.flat + i * q.pitch, 0, i); for (let i = 0; i < q.tiers; i++) row(q.tier + i * q.deep + 0.45, (i + 1) * q.up, q.rows + i);
  for (let x = 5.6; x < L - 1; x += 2.75) for (const z of [-D * 0.2, -D / 2, -D * 0.8]) o.lamp(x, z, 0.09, 0.85, H - 0.42); for (let z = -1.6; z > -D + 1; z -= 1.6) { o.bit('plain', 'disc', 4.75, H - 0.72, z, 0.1, 0.16, 0.1, 0x1b1d1f); o.put('glow', 4.75, H - 0.885, z, 0.13, 0.004, 0.13, 0xffffff); } o.put('steel', 4.75, H - 0.55, -D / 2, 0.05, 0.05, D - 0.6, 0x3a3f42); o.lamp(1.9, -D / 2, 0.2, 2.6, H - 0.42);
  for (const g of c.gaps.W) if (g.k === 'win' && g.a > q.stage && g.y0 < 2) { const h = 6.25; for (const [a, b] of [[g.a - 0.3, g.a + 0.75], [g.b - 0.75, g.b + 0.3]]) o.bit('cloth', 'fold', (a + b) / 2, (h + 0.1) / 2 + rake(c, a, 0) / 2, -0.12, (b - a) / 2, (h - 0.1 - rake(c, a, 0)) / 2, 0.06, 0x6d3a2c); }
}

function forum(o: Outfit) {
  const { c } = o, { L, D } = c, big = L > 14, ring = big || c.name === '会议室' || c.name === '研讨室', cloth = [0x3a4c63, 0x5a3a30, 0x3d5548][c.f % 3];
  o.box('plain', 0.0, 1.0, -D / 2 - 1.35, 0.05, 2.55, -D / 2 + 1.35, 0x17191b); o.card(ring ? 'agenda' : 'slide', 0.056, 1.775, -D / 2, Math.PI / 2, 2.6, 1.46);
  if (ring) { // tables round an open middle
    const x0 = big ? 4.2 : 2.6, x1 = L - (big ? 3.4 : 1.7), zc = -D / 2, h = Math.min(D / 2 - 1.75, big ? 2.9 : 1.75), w = 0.7, col = big ? 0x8a5c38 : 0x9c6d45;
    if (big) { for (const s of [-1, 1]) o.table(x0, zc + s * h, x1, zc + s * (h - w), col); for (const x of [x0, x1 - w]) o.table(x, zc - h + w, x + w, zc + h - w, col); o.box('cloth', x0 + w + 0.3, 0.004, zc - h + w + 0.3, x1 - w - 0.3, 0.012, zc + h - w - 0.3, 0x6b3a34); for (let x = x0 + w + 1; x < x1 - w - 0.6; x += 1.5) o.plant(x, zc, 0.72); }
    else { o.box('oak', x0, 0.71, zc - 0.7, x1, 0.75, zc + 0.7, col); o.box('oak', x0 + 0.5, 0, zc - 0.3, x1 - 0.5, 0.71, zc + 0.3, WALNUT); o.solid(x0, zc - 0.7, x1, zc + 0.7, 0.75); }
    const e = big ? h : 0.7; for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.78) for (const s of [-1, 1]) { o.swivel(x, zc + s * (e + 0.36), s > 0 ? 2 : 0, cloth); if (o.rnd() < 0.6) o.put('plain', x, 0.752, zc + s * (e - 0.25), 0.21, 0.004, 0.29, PAPER); o.bit('plain', 'disc', x + 0.24, 0.8, zc + s * (e - 0.22), 0.035, 0.05, 0.035, WHITE); }
    if (big) for (let z = zc - h + 0.75; z < zc + h - 0.4; z += 0.8) o.swivel(x1 + 0.36, z, 3, cloth); if (big) for (let x = 3.6; x < L - 2.4; x += 0.62) if (o.free('W', x, x)) o.chair(x, -0.42, 2, cloth);
  } else { // rows of tables for two toward the screen
    o.put('oak', 1.35, 0, -1.7, 0.55, 1.0, 0.8, 0x9a6b42); o.solid(1.07, -2.1, 1.63, -1.3, 1); const n = Math.floor((D - 2.3) / 1.95);
    for (let x = 3.1; x < L - 1.2; x += 1.32) for (let i = 0; i < n; i++) { const z = -1.0 - i * ((D - 3.1) / Math.max(1, n - 1)) - 0.35; o.table(x - 0.22, z - 0.7, x + 0.22, z + 0.7, c.f === 3 ? 0xd2c3a5 : 0xb58a5a); o.box('plain', x - 0.2, 0.35, z - 0.62, x - 0.185, 0.7, z + 0.62, 0xa9aeb0); for (const e of [-0.34, 0.34]) o.chair(x + 0.5, z + e, 3, cloth); if (o.rnd() < 0.4) o.put('plain', x, 0.75, z + 0.3, 0.29, 0.02, 0.2, o.pick([PAPER, 0x37598c, 0x9a3a32])); }
  }
  o.drapes(ring ? 0x8c7f6a : 0x7d92a3); o.cooler(0.45, -0.35, -1); if (o.free('B', -0.8, -0.2)) o.plant(L - 0.4, -0.4); if (o.free('B', -D / 2 - 1, -D / 2 + 1, true)) o.card('ink', L - 0.03, 1.75, -D / 2, -Math.PI / 2, 2.2, 0.78);
  const nx = Math.max(2, Math.round(L / 3.2)), nz = Math.max(2, Math.round(D / 3.4)); for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) o.lamp((i + 0.5) * L / nx, -(k + 0.5) * D / nz, 0.3, 0.3);
}

function bureau(o: Outfit) { // desks in facing pairs behind low screens, cupboards on the inner wall
  const { c } = o, { L, D } = c, deep = D > 7, zs = deep ? [-1.75, -4.75] : [-2.3], tint = [0x5f7f95, 0x6d8a6f, 0x8a7a62][Math.floor(Math.abs(c.x0)) % 3];
  for (const z of zs) for (let x = 1.55, i = 0; x < L - 1.2; x += i % 2 ? 1.95 : 1.42, i++) { for (const e of [-1, 1]) { o.box('oak', x - 0.7, 0.72, z, x + 0.7, 0.75, z + e * 0.68, 0xcfae83); o.box('plain', x - 0.7, 0.05, z + e * 0.02, x - 0.68, 0.72, z + e * 0.66, 0xb9bdbb); o.put('plain', x + 0.46, 0.04, z + e * 0.36, 0.4, 0.58, 0.5, 0xc3c7c6); for (const y of [0.22, 0.42]) o.put('steel', x + 0.46, y, z + e * 0.615, 0.12, 0.012, 0.012, 0x7f8688); if (o.rnd() < 0.88) o.work(x - 0.05, z + e * 0.34, e); if (o.rnd() < 0.9) { o.swivel(x - 0.05 + (o.rnd() - 0.5) * 0.2, z + e * 1.0, e > 0 ? 2 : 0); if (o.rnd() < 0.5) o.seats.push([x - 0.05, z + e * 0.98, e > 0 ? Math.PI : 0]); } }
    o.box('cloth', x - 0.7, 0.75, z - 0.012, x + 0.7, 1.12, z + 0.012, tint); o.solid(x - 0.7, z - 0.68, x + 0.7, z + 0.68, 1.15); }
  for (let x = 1.7; x < L - 1.2; x += 0.92) if (o.free('C', x, x + 0.9, true)) o.cupboard(x, 0.9, -D + 0.01, 1); if (deep) for (let x = 2.65; x < L - 2; x += 0.92) if (!o.free('C', x, x + 0.9, true) && o.free('C', x, x + 0.9)) o.cupboard(x, 0.9, -D + 0.01, 1, 0.95);
  o.plant(L - 0.4, -0.42); o.cooler(0.4, -0.4, -1); { const z = -D + 0.3, x = L - 0.32; if (o.free('B', z - 0.3, z + 0.3) && o.free('C', x - 0.3, x + 0.3)) { o.put('plain', x, 0, z, 0.32, 0.98, 0.34, WHITE); o.bit('plain', 'disc', x, 1.16, z, 0.135, 0.18, 0.135, 0x8fb7cf); o.solid(x - 0.17, z - 0.18, L, z + 0.18, 1.35); } }
  if (!c.gaps.A.length) { o.box('plain', 0, 1.0, -D / 2 - 0.95, 0.03, 2.0, -D / 2 + 0.95, 0xb9bec0); o.card('plan', 0.034, 1.5, -D / 2, Math.PI / 2, 1.8, 0.92); } if (!c.gaps.B.length) o.card(c.f % 2 ? 'ink' : 'map', L - 0.02, 1.65, -D / 2, -Math.PI / 2, 1.5, c.f % 2 ? 0.53 : 0.98);
  o.drapes(0x9aa88f, 0.18); const n = Math.max(2, Math.round(L / 2.8)); for (let i = 0; i < n; i++) for (const z of deep ? [-1.75, -4.75, -7] : [-1.7, -4.4]) o.lamp((i + 0.5) * L / n, z, 0.6, 0.15);
}
function chief(o: Outfit) { // one large desk, a wall of books, a place to sit with visitors
  const { c } = o, { L, D } = c, small = L < 5, x = L - (small ? 1.75 : 2.3), z = -2.1; o.box('oak', x - 0.42, 0.72, z - 0.95, x + 0.42, 0.77, z + 0.95, 0x7a4d2e); for (const e of [-0.7, 0.7]) o.put('oak', x, 0.03, z + e, 0.7, 0.69, 0.42, 0x6b4227); o.box('oak', x - 0.36, 0.2, z - 0.5, x - 0.34, 0.72, z + 0.5, 0x6b4227); o.solid(x - 0.42, z - 0.95, x + 0.42, z + 0.95, 0.8);
  o.put('plain', x + 0.05, 0.9, z + 0.35, 0.028, 0.32, 0.54, 0x1b1e20); o.put('plain', x + 0.05, 0.77, z + 0.35, 0.14, 0.14, 0.05, DARK); o.put('plain', x + 0.25, 0.77, z + 0.33, 0.13, 0.016, 0.42, 0x25282a); for (let i = 0, y = 0.77; i < 5; i++, y += 0.02) o.put('plain', x + 0.05, y, z - 0.55 + o.rnd() * 0.03, 0.29, 0.018, 0.21, o.pick([PAPER, PAPER, 0x37598c, 0x9a3a32])); o.bit('plain', 'disc', x - 0.2, 0.83, z - 0.2, 0.036, 0.06, 0.036, WHITE); o.bit('plain', 'disc', x - 0.25, 0.81, z + 0.8, 0.045, 0.04, 0.045, 0x7a5a3a);
  o.swivel(x + 0.72, z, 3, 0x2a2320, true); for (const e of [-0.45, 0.45]) o.chair(x - 0.95, z + e, 1, 0x5a4636);
  for (let q = small ? 1.6 : 1.7; q < L - 0.9; q += 0.92) if (o.free('C', q, q + 0.9, true)) o.cupboard(q, 0.9, -D + 0.01, 1, 2.0, true);
  if (!small) { o.sofa(0.6, -0.5, -1, 3, 0x4c3a30); o.tea(1.7, -2.0); { const q = -1.95; o.bit('cloth', 'pad', 3.35, 0.27, q, 0.36, 0.16, 0.36, 0x4c3a30); o.bit('cloth', 'pad', 3.66, 0.56, q, 0.08, 0.26, 0.36, 0x4c3a30); o.solid(2.98, q - 0.37, 3.75, q + 0.37, 0.84); } } o.plant(L - 0.42, -0.42); o.card('ink', small ? L - 0.02 : 0.02, 1.8, small ? -2.1 : -2.4, small ? -Math.PI / 2 : Math.PI / 2, 1.7, 0.6);
  if (!small) o.card('map', L - 0.02, 1.7, -2.1, -Math.PI / 2, 1.5, 0.98); o.drapes(0x8a7a62); for (const u of small ? [L / 2] : [L * 0.27, L * 0.73]) for (const v of [-2, -5.4]) o.lamp(u, v, 0.3, 0.3);
}
function lounge(o: Outfit) {
  const { c } = o, { L, D } = c, col = [0x5b6b5a, 0x6b4a38, 0x46566b][c.f % 3], n = L > 9 ? 2 : 1; if (L < 5) { o.sofa(0.45, -0.45, -1, 3, col); o.tea(1.6, -1.95); for (const x of [1.15, 2.05]) o.chair(x, -2.75, 0, 0x7a6248); o.cupboard(1.6, 0.9, -D + 0.01, 1, 0.9, true); }
  else for (let i = 0; i < n; i++) { const x = 0.7 + i * (L / n), w = Math.min(4, L / n - 1.6), m = x + w / 2; o.sofa(m - 1.08, -0.5, -1, 3, col); o.sofa(m - 1.08, -4.0, 1, 3, col); o.tea(m, -2.25, 1.4); { const u = m - 1.75; o.bit('cloth', 'pad', u, 0.27, -2.25, 0.36, 0.16, 0.36, col); o.bit('cloth', 'pad', u - 0.3, 0.56, -2.25, 0.08, 0.26, 0.36, col); o.solid(u - 0.38, -2.62, u + 0.36, -1.88, 0.84); } }
  if (L > 5 && D > 7) for (let q = 1.7; q < L - 0.9; q += 0.92) if (o.free('C', q, q + 0.9)) o.cupboard(q, 0.9, -D + 0.01, 1, 0.95, true); o.plant(L - 0.42, -0.42); if (L > 5) o.card('ink', 0.02, 1.8, -2.25, Math.PI / 2, 1.7, 0.6); o.card('map', L - 0.02, 1.65, -D * 0.55, -Math.PI / 2, 1.3, 0.85);
  o.drapes(0x9a8d78); const m = Math.max(1, Math.round(L / 3.4)); for (let i = 0; i < m; i++) for (const z of [-D * 0.27, -D * 0.73]) o.lamp((i + 0.5) * L / m, z, 0.3, 0.3);
}
function print(o: Outfit) { // copiers under the window, paper on shelves
  const { L, D } = o.c; for (let x = 0.65; x < L - 0.6; x += 1.15) { const z = -0.62; if (!o.free('W', x - 0.4, x + 0.4)) continue; o.put('plain', x, 0.04, z, 0.68, 0.86, 0.68, 0xd5d7d4); o.put('plain', x, 0.9, z, 0.66, 0.16, 0.6, 0x4a5053); for (const y of [0.18, 0.36, 0.54]) o.put('plain', x, y, z - 0.342, 0.58, 0.012, 0.006, 0x8a9092); o.put('glow', x + 0.16, 1.061, z - 0.2, 0.2, 0.003, 0.12, 0x3a7fa0); o.box('plain', x - 0.6, 0.62, z - 0.2, x - 0.34, 0.65, z + 0.2, 0xbfc3c1); o.solid(x - 0.4, z - 0.36, x + 0.36, -0.2, 1.06); }
  const deep = -D + 0.02; for (let x = 1.6; x < L - 0.85; x += 0.95) if (o.free('C', x, x + 0.9, true)) { for (const y of [0.1, 0.55, 1.0, 1.45]) { o.box('steel', x, y, deep, x + 0.9, y + 0.025, deep + 0.4, 0xaeb4b5); for (let q = x + 0.03; q < x + 0.62; q += 0.3) if (o.rnd() > 0.2) { const h = 0.06 + Math.floor(o.rnd() * 5) * 0.055; o.box('plain', q, y + 0.025, deep + 0.05, q + 0.27, y + 0.025 + h, deep + 0.36, o.pick([0xd9dde0, 0xc9d6e2, 0xe5dfcf, 0xb8936a])); } } for (const u of [x, x + 0.87]) for (const v of [deep, deep + 0.37]) o.box('steel', u, 0, v, u + 0.03, 1.8, v + 0.03, 0x7f8688); o.solid(x, deep, x + 0.9, deep + 0.4, 1.8); }
  if (D > 5) { const z = -D * 0.5; o.table(L - 0.95, z - 1, L - 0.05, z + 1, 0xcfae83); o.put('plain', L - 0.5, 0.75, z + 0.4, 0.5, 0.06, 0.36, 0x3b6b4c); o.put('steel', L - 0.3, 0.8, z + 0.4, 0.08, 0.05, 0.4, STEEL); for (let i = 0; i < 6; i++) o.put('plain', L - 0.5 + o.rnd() * 0.02, 0.75 + i * 0.03, z - 0.45, 0.3, 0.028, 0.22, PAPER); }
  if (L > 5) for (let x = 3; x < L - 2; x += 2.6) { const z = -D / 2 - 0.2; o.table(x - 0.7, z - 0.4, x + 0.7, z + 0.4, 0xcfae83); o.work(x, z, -1); o.swivel(x, z - 0.72, 0); } for (const x of L > 5 ? [L * 0.2, L / 2, L * 0.8] : [L / 2]) for (const z of [-D * 0.25, -D * 0.7]) o.lamp(x, z);
}
function archive(o: Outfit) { // sliding racks on rails
  const { L, D } = o.c, x0 = 1.55, x1 = L - 0.06; for (const x of [x0 + 0.2, x1 - 0.2]) o.box('steel', x - 0.02, 0.002, -D + 1.6, x + 0.02, 0.012, -0.9, 0x8c9294); let z = -1.2, k = 0; for (; z > -D + 2.0; z -= k === 3 ? 1.55 : 0.6, k++) { o.box('plain', x0, 0.06, z - 0.28, x1, 2.15, z + 0.28, 0xc9cdca); o.box('plain', x0 - 0.02, 0.05, z - 0.285, x0, 2.17, z + 0.285, 0x7d93a3); o.put('steel', x0 - 0.05, 1.02, z, 0.08, 0.06, 0.06, 0x5b6063); for (let i = 0; i < 26; i++) { const a = i * Math.PI / 13; o.bit('steel', 'ball', x0 - 0.08, 1.05 + Math.sin(a) * 0.15, z + Math.cos(a) * 0.15, 0.012, 0.024, 0.024, 0x4a5053); } o.put('steel', x0 - 0.08, 0.9, z, 0.012, 0.3, 0.022, 0x7f8688); o.put('steel', x0 - 0.08, 1.04, z, 0.012, 0.022, 0.3, 0x7f8688); o.put('plain', x0 - 0.022, 1.45, z, 0.004, 0.1, 0.18, PAPER); o.solid(x0 - 0.08, z - 0.29, x1, z + 0.29, 2.17); }
  o.lamp(L / 2, -D * 0.27); o.lamp(L / 2, -D * 0.73);
}

const MAKE: Record<Suite, (o: Outfit) => void> = { mess, galley, wash, audi, forum, bureau, chief, lounge, print, archive };
/** A meeting room whose front wall has windows, while the far one has none, is furnished the other way round: made for the mirrored room and then mirrored back. */
function mirrored(c: Cell) {
  const { L, gaps: G } = c, turn = (l: Gap[]) => l.map(g => ({ ...g, a: L - g.b, b: L - g.a })), o = new Outfit({ ...c, gaps: { W: turn(G.W), C: turn(G.C), A: G.B, B: G.A } }); MAKE[c.kind as Suite](o);
  for (const b of o.boxes) [b[1], b[4]] = [L - b[4], L - b[1]]; for (const b of o.bits) { b[2] = L - b[2]; b[9] = -b[9]; } for (const k of o.cards) { k[1] = L - k[1]; k[4] = -k[4]; } for (const l of o.lamps) l[0] = L - l[0]; for (const q of o.seats) { q[0] = L - q[0]; q[2] = -q[2]; } for (const q of o.solids) [q[0], q[2]] = [L - q[2], L - q[0]];
  return o;
}
export function outfit(c: Cell) {
  const wall = (w: 'A' | 'B') => c.gaps[w].every(g => g.b < -c.D / 2 - 1.4 || g.a > -c.D / 2 + 1.4), back = c.kind === 'forum' && !wall('A') && wall('B'), o = back ? mirrored(c) : new Outfit(c); if (!back) MAKE[c.kind as Suite](o); c.solid = o.solids; return o;
}
/** where people may sit: x, z and the way they face */
const seated = new WeakMap<Cell, Seat[]>();
export function seatsOf(c: Cell) { let s = seated.get(c); if (!s) seated.set(c, s = outfit(c).seats); return s; }

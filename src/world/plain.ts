/* The lie of the land round the town, out to where the haze takes it: rivers, roads, canals, blocks of fields, villages. Nothing is stored. A place is
   worked out from its coordinates alone, once here (where houses and trees stand, what one runs into) and once in the ground's shader (PLAIN_GLSL).
   The two must stay the same line for line, which is why both draw their numbers from the same whole-number hash.
   It is a made-up plain of the kind that lies round 太和 (flat, cut by straight canals, narrow strips of field, a village every kilometre), not a survey. */
import { wx, wz } from './layout';
import { SHARP_GLSL } from '../core/photoproject';
import { TOWN_BLOCKS } from './city';
import { AIRBASE, RING_BOUNDS, WORLD_SPAN, inTheWay } from './roadplan';

/** the ground is laid this far out, metres from the middle; the haze has closed long before */
export const PLAIN = 180000;
/** rows of land and the cells in them, metres */
const ROW = 1500, COL = 1700, DEEP = 4, SMALL = 90000;
/* The plain comes round to itself every WORLD_SPAN metres: every curve goes a whole number of times into it, the numbers of rows and cells are taken
   round, and what is drawn by noise is asked for at the place within the middle span. So the land is without end and nobody meets a seam. */
const ROWS = WORLD_SPAN / ROW, COLS = WORLD_SPAN / COL, home = (v: number) => v - WORLD_SPAN * Math.round(v / WORLD_SPAN), round_ = (n: number, of: number) => n - of * Math.floor(n / of + 0.5);
/** a curve as long as wished, `metres` being the divisor inside its sine, stretched a little so that it goes a whole number of times into the span */
const L = (metres: number) => WORLD_SPAN / (2 * Math.PI * Math.round(WORLD_SPAN / (2 * Math.PI * metres)));
const B = [L(1900), L(730), L(4100), L(2300), L(810), L(3700)], R1 = [L(5200), L(1900)], R2 = [L(6100), L(1500)], MW = L(6500), BACK = WORLD_SPAN / 2 - 22000;

/** 0…1 from two whole numbers and the number of the question */
export function H(x: number, y: number, s: number) {
  let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(s, 0xc2b2ae3d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0; h = (h ^ (h >>> 15)) >>> 0;
  return (h >>> 8) / 16777216;
}
const N = (x: number, y: number, s: number) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = H(i, j, s), b = H(i + 1, j, s), c = H(i, j + 1, s), d = H(i + 1, j + 1, s); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };

/** no road out here is quite straight: the pattern of the land is bent a little */
export const bend = (x: number, z: number): [number, number] => [x + 140 * Math.sin(z / B[0] + 0.7) + 60 * Math.sin(z / B[1] + 2.1 + x / B[2]), z + 120 * Math.sin(x / B[3] + 1.3) + 50 * Math.sin(x / B[4] + 0.4 + z / B[5])];
/** the way back: where in the world a place of the pattern lies */
export function unbend(px: number, pz: number): [number, number] { let x = px, z = pz; for (let i = 0; i < 9; i++) { const [a, b] = bend(x, z); x += px - a; z += pz - b; } return [x, z]; }

/* the two rivers, the highway, and the roads that carry on the four roads out of the town: metres from the middle of each */
const river1 = (x: number) => 3700 + 850 * Math.sin(x / R1[0] + 0.6) + 330 * Math.sin(x / R1[1] + 2), river2 = (x: number) => -8300 + 900 * Math.sin(x / R2[0] + 2.2) + 260 * Math.sin(x / R2[1]), motorway = (x: number) => -5300 + 420 * Math.sin(x / MW + 0.3);
const S0 = wz(300), N0 = wz(200), away = (a: number, l: number, by: number) => by * (1 - Math.cos(Math.max(a - 1400, 0) / l));
/** the four roads out of the town meet again at the back of the world */
const meet = (a: number) => { const t = Math.min(Math.max((a - BACK) / 20000, 0), 1); return t * t * (3 - 2 * t); }, MEET = (S0 + N0) / 2;
const eastWest = (x: number) => { x = home(x); const y = x < 0 ? S0 + away(-x, 3100, 330) : N0 - away(x, 2700, 280); return y + (MEET - y) * meet(Math.abs(x)); }, northSouth = (z: number) => { z = home(z); return -201 + (z < 0 ? away(-z, 2900, 300) : -away(z, 3300, 260)) * (1 - meet(Math.abs(z))); };
const off = (f: (t: number) => number, along: number, across: number) => { const s = (f(along + 4) - f(along - 4)) / 8; return Math.abs(across - f(along)) / Math.sqrt(1 + s * s); };
/** half widths: water, foot of the bank, all of it */
export const RIVERS: [number, number, number][] = [[68, 116, 150], [30, 58, 80]];
export const riverAt = (x: number, z: number): [number, number] => { const a = off(river1, x, z), b = off(river2, x, z); return a < b * 1.8 ? [a, 0] : [b, 1]; };
/** the water of a river, along the same winding line as `shore` in the shader, and not on a bridge (the road to the south and north has them) */
export const inRiver = (x: number, z: number) => {
  z = home(z); const k = Math.abs(z - 3700) < 1300 ? 0 : Math.abs(z + 8300) < 1300 ? 1 : -1; if (k < 0) return false; x = home(x); const w = RIVERS[k][0], d = off(k ? river2 : river1, x, z); if (d > w * 1.25 + 4) return false;
  return d < w + (N(x * 0.013, z * 0.013, 69) - 0.5) * w * 0.5 + (N(x * 0.09, z * 0.09, 70) - 0.5) * 7 - 1 && Math.abs(x - northSouth(z)) > 7.4;
};
/** is that spot taken by a river, the highway or a main road (with their trees)? */
export const taken = (x: number, z: number, room = 0) => { x = home(x); z = home(z); const [d, k] = riverAt(x, z); return d < RIVERS[k][2] + room || off(motorway, x, z) < 26 + room || off(eastWest, x, z) < 18 + room || off(northSouth, z, x) < 18 + room; };
export const mainRoads = { eastWest, northSouth, motorway, river1, river2 };

const rowAt = (j: number) => ROW * (j + 0.5 * (H(round_(j, ROWS), 0, 1) - 0.5)), colAt = (i: number, j: number) => COL * (i + 0.5 * (H(round_(i, COLS), round_(j, ROWS), 2) - 0.5));
/** what runs along an edge: half width of the paving, of the water, how far from the middle the trees stand (0: none), half width of it all */
export function edge(kind: number, h: number): [number, number, number, number] {
  if (kind === 0) return h < 0.5 ? [3.2, 0, 6, 9.5] : [0, 8, 13, 17];
  if (kind === 1) return h < 0.6 ? [2.6, 0, 5.2, 8.5] : [0, 2.6, 6, 9];
  if (kind === 2) return [1.8, 0, h < 0.65 ? 4.6 : 0, 7];
  return [1.3, 0, h < 0.25 ? 3.6 : 0, h < 0.25 ? 6 : 2.6];
}
export type Use = 'field' | 'village' | 'wood' | 'tunnels' | 'works';
/** a piece of land: its four sides (west, north, east, south; in the pattern's metres), what runs along each */
export interface Leaf { key: string; a: number; b: number; r: [number, number, number, number]; kind: number[]; h: number[]; use: Use; town: boolean; /** how many metres it lies from its place within the middle span */ off: [number, number] }
const useOf = (a: number, b: number, i: number, j: number, r: Leaf['r']): [Use, boolean] => { const near = outskirts((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), town = near || H(i, j, 20) < 0.07, u = near ? H(a, b, 21) * 0.66 : H(a, b, 21); return u < (town ? 0.6 : 0.16) ? ['village', town] : u > 0.965 ? ['wood', town] : u > 0.940 ? ['tunnels', town] : u > (town ? 0.86 : 0.930) ? ['works', town] : ['field', town]; };

/** all the pieces of one cell */
function cell(i: number, j: number): Leaf[] {
  const out: Leaf[] = [], ri = i, rj = j, rows = [rowAt(j), rowAt(j + 1)], cols = [colAt(i, j), colAt(i + 1, j)]; i = round_(i, COLS); j = round_(j, ROWS); const off: Leaf['off'] = [(ri - i) * COL, (rj - j) * ROW];
  const go = (r: Leaf['r'], kind: number[], h: number[], node: number, l: number) => {
    const w = r[2] - r[0], d = r[3] - r[1], a = i * 32 + node;
    if (l === DEEP || w * d < SMALL) { const [use, town] = useOf(a, j, i, j, r); out.push({ key: ri * 32 + node + '/' + rj, a, b: j, r, kind, h, use, town, off }); return; }
    const t = 0.36 + 0.28 * H(a, j, 3), g = H(a, j, 4), k = l < 2 ? 2 : 3, v = w > d * 1.05, m = v ? r[0] + w * t : r[1] + d * t, lo = v ? 2 : 3, hi = v ? 0 : 1;
    const with_ = <T>(x: T[], n: number, y: T) => { const c = x.slice(); c[n] = y; return c; };
    go(with_(r, lo, m) as Leaf['r'], with_(kind, lo, k), with_(h, lo, g), node * 2, l + 1); go(with_(r, hi, m) as Leaf['r'], with_(kind, hi, k), with_(h, hi, g), node * 2 + 1, l + 1);
  };
  const i1 = round_(i + 1, COLS), j1 = round_(j + 1, ROWS); go([cols[0], rows[0], cols[1], rows[1]], [1, 0, 1, 0], [H(i, j, 5), H(j, 0, 6), H(i1, j, 5), H(j1, 0, 6)], 1, 0);
  return out;
}
const kept = new Map<string, Leaf[]>();
const cellOf = (i: number, j: number) => { const k = i + '/' + j; let c = kept.get(k); if (!c) { if (kept.size > 900) kept.clear(); kept.set(k, c = cell(i, j)); } return c; };
/** the pieces of land within `reach` metres of a place in the world */
export const leavesNear = (x: number, z: number, reach: number) => leavesBy(...bend(x, z), reach);
/** the same round a place of the pattern */
function leavesBy(px: number, pz: number, reach: number): Leaf[] {
  const out: Leaf[] = [];
  for (let j = Math.floor((pz - reach) / ROW) - 1; j <= Math.floor((pz + reach) / ROW) + 1; j++) for (let i = Math.floor((px - reach) / COL) - 1; i <= Math.floor((px + reach) / COL) + 1; i++)
    for (const l of cellOf(i, j)) if (Math.hypot(Math.max(l.r[0] - px, 0, px - l.r[2]), Math.max(l.r[1] - pz, 0, pz - l.r[3])) < reach) out.push(l);
  return out;
}

/* ---- inside a village: rows of plots, the house along the north side of each, its yard to the south ---- */
export const PLOT = 25;
/** is that place of the pattern inside the outline of the village? */
export const inVillage = (l: Leaf, px: number, pz: number) => { const cx = (l.r[0] + l.r[2]) / 2, cz = (l.r[1] + l.r[3]) / 2, k = outskirts(cx, cz) ? 0.72 : 1, u = k * (px - cx) / ((l.r[2] - l.r[0]) / 2 - 8), v = k * (pz - cz) / ((l.r[3] - l.r[1]) / 2 - 8); return Math.sqrt(Math.sqrt(u * u * u * u + v * v * v * v)) + (N((px - l.off[0]) / 45, (pz - l.off[1]) / 45, 30) - 0.5) * 0.4 < 0.88; };
/** houses: middle, half sizes, height of the walls, kind of roof (0 grey tiles, 1 red tiles, 2 flat, 3 blue sheet), a side wing or not */
export interface House { x: number; z: number; w: number; d: number; h: number; roof: number; wing: boolean; tone: number }
export function housesOf(l: Leaf): House[] {
  const out: House[] = [];
  if (l.use === 'village') {
    const w = 13 + 3 * H(l.a, l.b, 31);
    for (let j = 0; (j + 1) * PLOT < l.r[3] - l.r[1]; j++) for (let i = 0; (i + 1) * w < l.r[2] - l.r[0]; i++) {
      const a = l.a * 97 + i, b = l.b * 89 + j, t = H(a, b, 32), x = l.r[0] + (i + 0.5) * w, z = l.r[1] + (j + 0.5) * PLOT; if (i % 6 === 5 || t < 0.14 || !inVillage(l, x, z)) continue;
      const u = H(a, b, 33), tall = l.town ? t > 0.4 : t > 0.52, roof = tall ? (u < 0.45 ? 2 : u < 0.8 ? 1 : 0) : u < 0.45 ? 0 : u < 0.88 ? 1 : 3;
      out.push({ x, z: l.r[1] + j * PLOT + 8, w: w / 2 - 0.5, d: 4, h: tall ? (l.town && u < 0.3 ? 12.5 : 6.4) : 3.5, roof, wing: H(a, b, 34) < 0.55, tone: H(a, b, 35) });
    }
  } else if (l.use === 'works') for (let j = 0; (j + 1) * 44 < l.r[3] - l.r[1] - 24; j++) for (let i = 0; (i + 1) * 84 < l.r[2] - l.r[0] - 24; i++) {
    const a = l.a * 97 + i, b = l.b * 89 + j; if (H(a, b, 32) < 0.3) continue;
    out.push({ x: l.r[0] + 12 + (i + 0.5) * 84, z: l.r[1] + 12 + (j + 0.5) * 44, w: 34, d: 13, h: 7.5, roof: H(a, b, 33) < 0.75 ? 3 : 0, wing: false, tone: H(a, b, 35) });
  }
  return out;
}
/* A wheel asks what stands at 16 000 places of every piece of ground it is given (physics.ts): to go through the pieces of land each time
   took 80 ms, a jolt every second or two on the way across the fields. So it is kept by blocks of the pattern, and most blocks have nothing. */
const BLOCK = 32, EDGE = 1, blocks = new Map<string, Block>();
interface Block { homes: Pick<House, 'x' | 'z' | 'w' | 'd' | 'h' | 'roof' | 'wing'>[]; trunks: [number, number][] }
/** what reaches into that block, or comes within EDGE metres of it */
function blockAt(i: number, j: number): Block {
  const k = i + '/' + j; let o = blocks.get(k); if (o) return o; if (blocks.size > 2000) blocks.clear(); const x0 = i * BLOCK - EDGE, z0 = j * BLOCK - EDGE, side = BLOCK + 2 * EDGE, x1 = x0 + side, z1 = z0 + side, lie = leavesBy(x0 + side / 2, z0 + side / 2, side);
  blocks.set(k, o = { homes: lie.flatMap(l => l.use === 'village' || l.use === 'works' ? standing(l) : l.use === 'tunnels' ? tunnelsOf(l) : []).filter(p => p.x + p.w > x0 && p.x - p.w < x1 && p.z + Math.max(p.d, p.wing ? 12 : 0) > z0 && p.z - p.d < z1),
    trunks: lie.flatMap(trunksOf).filter(t => t[0] > x0 && t[0] < x1 && t[1] > z0 && t[1] < z1) }); return o;
}
/** the plastic tunnels of a piece of land, as farmland.ts puts them up */
function tunnelsOf(l: Leaf): Block['homes'] {
  const w = l.r[2] - l.r[0], d = l.r[3] - l.r[1], turned = (w > d) !== (H(l.a, l.b, 10) < 0.18), wide = turned ? d : w, long = turned ? w : d, out: Block['homes'] = [];
  for (let k = 1; (k + 1) * 10 < wide - 8; k++) for (let m = 0; (m + 1) * 62 < long - 12; m++) { if (H(l.a * 131 + k, m + l.b * 57, 18) <= 0.12) continue; const a = (k + 0.5) * 10, b = m * 62 + 32.5, px = l.r[0] + (turned ? b : a), pz = l.r[1] + (turned ? a : b), [x, z] = unbend(px, pz); if (taken(x, z, 30) || farmed(x, z) < 60 || used(x, z, 30)) continue;
    out.push({ x: px, z: pz, w: turned ? 29 : 3.6, d: turned ? 3.6 : 29, h: 2.1, roof: 2, wing: false }); }
  return out;
}
const rooted = new Map<string, [number, number][]>();
/** the trees of a piece of land that farmland.ts puts up */
function trunksOf(l: Leaf) { let o = rooted.get(l.key); if (!o) { if (rooted.size > 400) rooted.clear(); rooted.set(l.key, o = treesOf(l).filter(([px, pz]) => { const [x, z] = unbend(px, pz); return farmed(x, z) >= 12 && !taken(x, z, 2) && !used(x, z, 5); }).map(t => [t[0], t[1]])); } return o; }
const blockBy = (px: number, pz: number) => blockAt(Math.floor(px / BLOCK), Math.floor(pz / BLOCK));
/** does a house, a plastic tunnel or the trunk of a tree stand in the way out there? */
export function countryBlocks(x: number, z: number, pad = 0): boolean {
  if (farmed(x, z) < 0) return false; const [px, pz] = bend(x, z); return houseBy(px, pz, pad) > 0 || blockBy(px, pz).trunks.some(t => Math.hypot(t[0] - px, t[1] - pz) < TRUNK);
}
const TRUNK = 0.34;
/** the height of the country house at a place in the world, 0 where there is none */
export function countryHouse(x: number, z: number, pad = 0): number {
  if (farmed(x, z) < 0) return 0; // the town
  const [px, pz] = bend(x, z); return houseBy(px, pz, pad);
}
function houseBy(px: number, pz: number, pad: number) {
  let h = 0; for (const o of blockBy(px, pz).homes) {
    if (Math.abs(px - o.x) < o.w + pad && Math.abs(pz - o.z) < o.d + pad) h = Math.max(h, o.h + (o.roof === 2 ? 0.6 : 1.6));
    if (o.wing && Math.abs(px - o.x + o.w - 2) < 2 + pad && Math.abs(pz - o.z - 8) < 4 + pad) h = Math.max(h, 3);
  }
  return h;
}
const built = new Map<string, House[]>();
/** the houses of a piece of land that really stand: not in a river, on a main road or in the town */
export function standing(l: Leaf): House[] { let o = built.get(l.key); if (!o) { if (built.size > 400) built.clear(); built.set(l.key, o = housesOf(l).filter(p => { const [x, z] = unbend(p.x, p.z); return !taken(x, z, p.w + 4) && farmed(x, z) > 24 && !used(x, z, p.w + 6); })); } return o; }

/** metres outside the streets of the town as they are modelled (city.ts); below 0 inside them */
const DENSE = [wx(-335), wz(-435), wx(815), wz(815)];
export const farmed = (x: number, z: number) => { const ox = Math.abs(x - (DENSE[0] + DENSE[2]) / 2) - (DENSE[2] - DENSE[0]) / 2, oz = Math.abs(z - (DENSE[1] + DENSE[3]) / 2) - (DENSE[3] - DENSE[1]) / 2; return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0); };
/** metres outside the ring road, in the straight pattern: between the streets and the ring lie the outskirts, nearly all of it built on */
const MID = bend((RING_BOUNDS.west + RING_BOUNDS.east) / 2, (RING_BOUNDS.north + RING_BOUNDS.south) / 2), REACH = [(RING_BOUNDS.east - RING_BOUNDS.west) / 2, (RING_BOUNDS.south - RING_BOUNDS.north) / 2];
const outskirts = (px: number, pz: number) => Math.abs(px - MID[0]) < REACH[0] && Math.abs(pz - MID[1]) < REACH[1];
/** does the ring road, the airfield or a tower of the town take that spot? */
export const used = (x: number, z: number, room: number) => Math.abs(x) < 2000 && Math.abs(z) < 2000 && (inTheWay(x, z, room) || TOWN_BLOCKS.some(b => x > b[0] - room && x < b[2] + room && z > b[1] - room && z < b[3] + room));

/** what grows at a place of the pattern in a block of fields: number of the crop as in the shader's cropOf (summer: 0 maize, 1 soya, 2 sesame, 3 greens, 4 stubble, 5 bare earth), which way the rows run */
export function cropAt(l: Leaf, px: number, pz: number, autumn: boolean): [number, boolean] | null {
  if (l.use !== 'field' && !(l.use === 'village' && !inVillage(l, px, pz))) return null; const w = l.r[2] - l.r[0], d = l.r[3] - l.r[1], a = l.a, j = l.b, turned = (w > d) !== (H(a, j, 10) < 0.18), x = turned ? pz - l.r[1] : px - l.r[0];
  for (let e = 0; e < 4; e++) { const gap = Math.abs((e % 2 ? pz : px) - l.r[e]); if (gap < edge(l.kind[e], l.h[e])[3] + 0.6) return null; }
  const wide = 6.5 + 10 * H(a, j, 8) * H(a, j, 11) * 1.6, n = x / wide, k = Math.floor(n), rim = Math.min(n - k, k + 1 - n) * wide; if (rim < 0.4) return null;
  const group = 2 + Math.floor(5 * H(a, j, 12)), gk = a * 131 + 7000 + Math.floor(n / group), key = a * 131 + k, t = H(key, j, 13) < 0.22 ? H(key, j, 14) : H(gk, j, 15) < 0.66 ? H(a, j, 9) : H(gk, j, 16);
  return [autumn ? (t < 0.2 ? 0 : t < 0.55 ? 5 : t < 0.8 ? 5 : t < 0.9 ? 4 : 3) : t < 0.5 ? 0 : t < 0.75 ? 1 : t < 0.85 ? 2 : t < 0.91 ? 3 : t < 0.945 ? 4 : 5, turned];
}

/** the trees of a piece of land: place in the pattern, height, 0 a slim poplar … 1 a round village tree. Those along its edges stand in the shader as well */
export function treesOf(l: Leaf): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], [x0, z0, x1, z1] = l.r;
  for (let e = 0; e < 4; e++) {
    const [, , at, all] = edge(l.kind[e], l.h[e]); if (!at) continue; const up = e % 2 === 0, from = up ? z0 : x0, to = up ? z1 : x1, tag = Math.floor(l.h[e] * 4096), side = e < 2 ? 1 : -1, line = l.r[e] + side * at, whole = l.off[up ? 1 : 0] / 5; void all;
    for (let n = Math.ceil((from + 9) / 5); n * 5 + 5 < to - 6; n++) { const a = n * 5 + 2.5, m = n - whole; if (H(Math.floor(m / 9), tag, 7) < 0.22) continue; const h = 11 + 6 * H(m, tag, 8); out.push(up ? [line, a, h, 0] : [a, line, h, 0]); }
  }
  const w = x1 - x0, d = z1 - z0;
  if (l.use === 'village') { const n = Math.round(w * d / 420), pw = 13 + 3 * H(l.a, l.b, 31); for (let i = 0; i < n; i++) { const x = x0 + w * H(l.a, i, 40), z = z0 + d * H(l.b, i + l.a * 3, 41); if (!inVillage(l, x, z)) continue; const row = (z - z0) % PLOT, col = Math.floor((x - x0) / pw); if (row > 1.5 && row < 15 && col % 6 !== 5) continue; out.push([x, z, 6 + 7 * H(i, l.a, 42), 0.4 + 0.6 * H(i, l.b, 43)]); } }
  else if (l.use === 'wood') for (let z = z0 + 14; z < z1 - 12; z += 9) for (let x = x0 + 14; x < x1 - 12; x += 9) { const u = Math.floor(x - l.off[0]), v = Math.floor(z - l.off[1]); out.push([x + 3 * H(u, v, 44), z + 3 * H(u, v, 45), 12 + 5 * H(v, u, 46), 0]); }
  return out;
}

const f = (n: number) => n.toFixed(4);
/** the same in the shader; `vec3 plainAt(q, wet, how)`: colour of the ground (as on a photograph from the air) at a place in the world */
export const PLAIN_GLSL = /* glsl */ `
uniform vec3 uFarSun; uniform float uAutumn, uSnowed; uniform vec4 uShadeBox;
${SHARP_GLSL}
float H(int x, int y, uint s){ uint h = uint(x) * 0x9e3779b1u ^ uint(y) * 0x85ebca77u ^ s * 0xc2b2ae3du; h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; h ^= h >> 15u; return float(h >> 8u) / 16777216.0; }
float pn(vec2 p, uint s){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); ivec2 k = ivec2(i); return mix(mix(H(k.x, k.y, s), H(k.x + 1, k.y, s), f.x), mix(H(k.x, k.y + 1, s), H(k.x + 1, k.y + 1, s), f.x), f.y); }
vec2 bend(vec2 q){ return q + vec2(140.0 * sin(q.y / ${f(B[0])} + 0.7) + 60.0 * sin(q.y / ${f(B[1])} + 2.1 + q.x / ${f(B[2])}), 120.0 * sin(q.x / ${f(B[3])} + 1.3) + 50.0 * sin(q.x / ${f(B[4])} + 0.4 + q.y / ${f(B[5])})); }
float river1(float x){ return 3700.0 + 850.0 * sin(x / ${f(R1[0])} + 0.6) + 330.0 * sin(x / ${f(R1[1])} + 2.0); }
float river2(float x){ return -8300.0 + 900.0 * sin(x / ${f(R2[0])} + 2.2) + 260.0 * sin(x / ${f(R2[1])}); }
float motorway(float x){ return -5300.0 + 420.0 * sin(x / ${f(MW)} + 0.3); }
float away(float a, float l, float by){ return by * (1.0 - cos(max(a - 1400.0, 0.0) / l)); }
float meet(float a){ return smoothstep(${f(BACK)}, ${f(BACK + 20000)}, a); }
float eastWest(float x){ return mix(x < 0.0 ? ${f(S0)} + away(-x, 3100.0, 330.0) : ${f(N0)} - away(x, 2700.0, 280.0), ${f(MEET)}, meet(abs(x))); }
float northSouth(float z){ return -201.0 + (z < 0.0 ? away(-z, 2900.0, 300.0) : -away(z, 3300.0, 260.0)) * (1.0 - meet(abs(z))); }
float farmed(vec2 q){ vec2 o = abs(q - vec2(${f((DENSE[0] + DENSE[2]) / 2)}, ${f((DENSE[1] + DENSE[3]) / 2)})) - vec2(${f((DENSE[2] - DENSE[0]) / 2)}, ${f((DENSE[3] - DENSE[1]) / 2)}); return length(max(o, 0.0)) + min(max(o.x, o.y), 0.0); }
int turnOf(int n, int of){ return n - of * int(floor(float(n) / float(of) + 0.5)); }
float rowAt(int j){ return ${f(ROW)} * (float(j) + 0.5 * (H(turnOf(j, ${ROWS}), 0, 1u) - 0.5)); }
float colAt(int i, int j){ return ${f(COL)} * (float(i) + 0.5 * (H(turnOf(i, ${COLS}), turnOf(j, ${ROWS}), 2u) - 0.5)); }
vec4 edgeOf(float k, float h){ // paving, water, trees, all
  if (k < 0.5) return h < 0.5 ? vec4(3.2, 0.0, 6.0, 9.5) : vec4(0.0, 8.0, 13.0, 17.0);
  if (k < 1.5) return h < 0.6 ? vec4(2.6, 0.0, 5.2, 8.5) : vec4(0.0, 2.6, 6.0, 9.0);
  if (k < 2.5) return vec4(1.8, 0.0, h < 0.65 ? 4.6 : 0.0, 7.0);
  return vec4(1.3, 0.0, h < 0.25 ? 3.6 : 0.0, h < 0.25 ? 6.0 : 2.6); }
/* what grows on a strip: colour and height. Summer: maize, soya, sesame and peanuts, greens, stubble, bare earth. Autumn: most of it cut, wheat coming up. Winter: wheat */
vec4 cropOf(float t){
  vec4 maize = vec4(0.245, 0.312, 0.150, 2.2), soya = vec4(0.322, 0.385, 0.190, 0.7), nuts = vec4(0.390, 0.420, 0.240, 0.4), greens = vec4(0.255, 0.350, 0.205, 0.4), stubble = vec4(0.530, 0.465, 0.325, 0.1), earth = vec4(0.365, 0.312, 0.245, 0.0);
  vec4 c = t < 0.50 ? maize : t < 0.75 ? soya : t < 0.85 ? nuts : t < 0.91 ? greens : t < 0.945 ? stubble : earth;
  if (uAutumn > 0.5) c = t < 0.20 ? vec4(0.560, 0.470, 0.290, 2.0) : t < 0.55 ? vec4(0.475, 0.395, 0.295, 0.0) : t < 0.80 ? vec4(0.400, 0.440, 0.240, 0.1) : t < 0.90 ? stubble : greens;
  if (uSnowed > 0.0) c = mix(c, t < 0.82 ? vec4(0.300, 0.400, 0.190, 0.1) : t < 0.9 ? greens : earth, min(uSnowed * 4.0, 1.0));
  return c; }
/* a row of trees at \`at\` metres from the middle of an edge, seen from above: cover, light on it; z the shadow it throws. d: metres from that middle, a: metres along, cot: how far a metre of height throws its shadow (across, along) */
vec3 rowOf(float d, float a, float at, int tag, float cot, float px, float half_){
  float n = floor(a / 5.0), gap = step(0.22, H(int(floor(n / 9.0)), tag, 7u)), c = (a / 5.0 - n - 0.5) * 5.0, r = length(vec2(c, d - at)), far = clamp(px / 2.5 - 0.4, 0.0, 1.0);
  float near = 1.0 - smoothstep(half_ - 0.9, half_ + 0.5, r), band = (1.0 - smoothstep(half_ * 0.6, half_ + 0.4 + px, abs(d - at))) * 0.86 * min(1.0, 2.0 * half_ / max(px, 0.1));
  vec2 s = d + cot * vec2(3.0, 14.0); float lo = min(s.x, s.y) - 2.0, hi = max(s.x, s.y) + 2.0, sh = 0.0;
  for (int i = 0; i < 2; i++) { float t = i == 0 ? at : -at; sh = max(sh, smoothstep(lo - 0.6 - px, lo + 0.6, t) * (1.0 - smoothstep(hi - 0.6, hi + 0.6 + px, t))); }
  return vec3(mix(near, band, far) * gap, 0.82 + 0.35 * clamp((d - at) * -sign(cot) / half_, -1.0, 1.0) * (1.0 - far), sh * gap * (1.0 - 0.35 * far)); }
float inVillage(vec2 p, vec4 r){ vec2 m = (r.xy + r.zw) * 0.5, o = abs(m - vec2(${f(MID[0])}, ${f(MID[1])})), u = (o.x < ${f(REACH[0])} && o.y < ${f(REACH[1])} ? 0.72 : 1.0) * (p - m) / ((r.zw - r.xy) * 0.5 - 8.0); /* the outskirts are built up to the lanes */ u *= u; return sqrt(sqrt(dot(u, u))) + (pn(p / 45.0, 30u) - 0.5) * 0.4; }
float box(vec2 p, vec2 h, float px){ vec2 d = abs(p) - h; return 1.0 - smoothstep(-0.5 * px, 0.5 * px + 0.02, max(d.x, d.y)); }

vec3 plainAt(vec2 q, vec2 dqx, vec2 dqy, out float wet, out float smoothly){
  wet = 0.0; smoothly = 0.0; vec2 qs = q; q -= ${f(WORLD_SPAN)} * floor(q / ${f(WORLD_SPAN)} + 0.5); /* the place within the middle span */ vec2 p = bend(q), fw = abs(dqx) + abs(dqy); float px = max(max(fw.x, fw.y) * 0.75, 0.004), fine = max(min(length(dqx), length(dqy)), 0.004);
  vec2 cot = uFarSun.xz / max(uFarSun.y, 0.22); vec4 sb = uShadeBox; vec2 so = (qs - sb.xz) / (2.0 * sb.w), sf = normalize(uFarSun.xz + 1e-5); float drawn = 1.0 - sharpAt(qs) * (1.0 - smoothstep(0.44, 0.49, max(abs(so.x * sf.y - so.y * sf.x), abs(dot(so, sf)) * uFarSun.y))); /* where the real shadows fall (same rim as in shade() of the photo look) the ground draws none */
  int j = int(floor(p.y / ${f(ROW)})); if (p.y < rowAt(j)) j--; else if (p.y >= rowAt(j + 1)) j++;
  int i = int(floor(p.x / ${f(COL)})); if (p.x < colAt(i, j)) i--; else if (p.x >= colAt(i + 1, j)) i++;
  { ivec2 w = ivec2(turnOf(i, ${COLS}), turnOf(j, ${ROWS})); p -= vec2(ivec2(i, j) - w) * vec2(${f(COL)}, ${f(ROW)}); i = w.x; j = w.y; }
  vec4 r = vec4(colAt(i, j), rowAt(j), colAt(i + 1, j), rowAt(j + 1)), kind = vec4(1.0, 0.0, 1.0, 0.0), eh = vec4(H(i, j, 5u), H(j, 0, 6u), H(turnOf(i + 1, ${COLS}), j, 5u), H(turnOf(j + 1, ${ROWS}), 0, 6u)); int node = 1;
  for (int l = 0; l < ${DEEP}; l++) { vec2 s = r.zw - r.xy; if (s.x * s.y < ${f(SMALL)}) break; int a = i * 32 + node; float t = 0.36 + 0.28 * H(a, j, 3u), g = H(a, j, 4u), k = l < 2 ? 2.0 : 3.0;
    if (s.x > s.y * 1.05) { float m = r.x + s.x * t; if (p.x < m) { r.z = m; kind.z = k; eh.z = g; node *= 2; } else { r.x = m; kind.x = k; eh.x = g; node = node * 2 + 1; } }
    else { float m = r.y + s.y * t; if (p.y < m) { r.w = m; kind.w = k; eh.w = g; node *= 2; } else { r.y = m; kind.y = k; eh.y = g; node = node * 2 + 1; } } }
  int a = i * 32 + node; vec2 size = r.zw - r.xy; vec2 mid_ = abs((r.xy + r.zw) * 0.5 - vec2(${f(MID[0])}, ${f(MID[1])})); bool near_ = mid_.x < ${f(REACH[0])} && mid_.y < ${f(REACH[1])}; float town = near_ ? 1.0 : step(H(i, j, 20u), 0.07), u = H(a, j, 21u) * (near_ ? 0.66 : 1.0); vec3 c; float shade = 1.0;
  bool village = u < mix(0.16, 0.6, town), wood = !village && u > 0.965, tunnels = !village && !wood && u > 0.940, works = !village && !wood && !tunnels && u > mix(0.930, 0.86, town);
  float inside = village ? inVillage(p, r) : 9.0; bool homes = inside < 0.88;
  float grown = pn(q * 0.011, 50u) * 0.6 + pn(q * 0.037, 51u) * 0.4, tuft = px < 0.6 ? pn(q * 1.7, 52u) * 0.6 + pn(q * 5.3, 53u) * 0.4 : 0.5;
  vec3 turf = mix(vec3(0.29, 0.36, 0.17), vec3(0.45, 0.43, 0.27), smoothstep(0.35, 0.75, grown + uAutumn * 0.3)) * (0.8 + 0.4 * tuft);
  if (!homes && !works && !wood) {
    /* strips of field, each a family's: they run the long way of the block */
    bool turned = (size.x > size.y) != (H(a, j, 10u) < 0.18); vec2 s = turned ? p.yx - r.yx : p - r.xy, fs = turned ? fw.yx : fw; float w = tunnels ? 10.0 : 6.5 + 10.0 * H(a, j, 8u) * H(a, j, 11u) * 1.6;
    float n = s.x / w; int k = int(floor(n)); float at = (n - float(k)) * w, pw = max(fs.x, 0.004), main_ = H(a, j, 9u), group = 2.0 + floor(5.0 * H(a, j, 12u));
    int key = a * 131 + k, gk = a * 131 + 7000 + int(floor(n / group)); float own = H(key, j, 13u) < 0.22 ? H(key, j, 14u) : H(gk, j, 15u) < 0.66 ? main_ : H(gk, j, 16u);
    vec4 crop = cropOf(own); vec3 mean = mix(cropOf(main_).rgb, vec3(0.305, 0.360, 0.190), 0.42 * (1.0 - 0.8 * max(uAutumn, min(uSnowed * 4.0, 1.0))));
    float tone = H(key, j, 17u), along = pn(vec2(s.x * 0.11 + 3.0, s.y * 0.021) + float(k & 63) * 1.7, 54u);
    c = crop.rgb * (0.86 + 0.26 * tone) * (0.86 + 0.28 * along);  { vec2 z = mat2(0.8, 0.6, -0.6, 0.8) * p; float patch_ = pn(z * 0.021 + 31.0, 56u) * 0.5 + pn(z * 0.057, 56u) * 0.3 + pn(z * 0.16, 56u) * 0.2; c *= 0.86 + 0.28 * patch_; c = mix(c, c * vec3(1.16, 1.04, 0.82), smoothstep(0.58, 0.72, patch_) * 0.7); }
    if (pw < 0.5 && crop.w > 0.05) { float gap = crop.w > 1.0 ? 0.65 : 0.45, rows = 0.5 + 0.5 * cos(at / gap * 6.2832), on = 1.0 - smoothstep(0.12, 0.34, pw / gap); c = mix(c, c * mix(0.62, 1.16, rows), on * 0.75); c = mix(c, vec3(0.40, 0.335, 0.25), on * (1.0 - rows) * (crop.w > 1.0 ? 0.55 * (1.0 - smoothstep(0.03, 0.10, pw)) : 0.34)); }
    c *= mix(1.0, 0.66 + 0.68 * tuft, (1.0 - smoothstep(0.15, 0.6, px)) * min(0.35 + crop.w * 0.4, 1.0));
    if (crop.w < 0.15 && uSnowed <= 0.0) c *= 1.0 + 0.045 * sin(at * 2.856) * (1.0 - smoothstep(0.5, 1.6, pw)); /* the plough's way up and down */
    float side = at < w * 0.5 ? -1.0 : 1.0, rim = min(at, w - at), next = 0.0; { int nk = a * 131 + k + int(side), ng = a * 131 + 7000 + int(floor((n + side) / group)); float o2 = H(nk, j, 13u) < 0.22 ? H(nk, j, 14u) : H(ng, j, 15u) < 0.66 ? main_ : H(ng, j, 16u); next = cropOf(o2).w; }
    float cs = (turned ? cot.y : cot.x) * side; if (cs > 0.0 && next > crop.w + 0.3) c *= 1.0 - 0.42 * (1.0 - smoothstep(0.0, 0.3 + pw, rim - (next - crop.w) * cs)); /* the shadow of the taller strip beside it */
    float balk = (1.0 - smoothstep(0.16, 0.30 + pw, rim)) * min(1.0, 0.5 / pw); c = mix(c, turf * 0.92, balk * 0.62);
    if (tunnels) { float len = 62.0, m = s.y / len, bay = (m - floor(m)) * len, bow = (at - 5.0) / 3.8; if (abs(bow) < 1.0 && bay > 3.0 && s.y < (turned ? size.x : size.y) - 12.0 && H(key, int(floor(m)) + j * 57, 18u) > 0.12) { vec2 ax = turned ? vec2(0.0, 1.0) : vec2(1.0, 0.0); float up = sqrt(1.0 - bow * bow * 0.8), li = dot(uFarSun, normalize(vec3(ax.x * bow * 0.9, up, ax.y * bow * 0.9))); c = vec3(0.70, 0.73, 0.72) * clamp(0.55 + 0.6 * li, 0.4, 1.15) * (0.9 + 0.14 * tone) * (1.0 - 0.10 * step(0.82, fract(bay / 2.0)) * (1.0 - smoothstep(0.3, 1.0, fs.y))); } else c = vec3(0.45, 0.42, 0.31) * (0.85 + 0.3 * tuft); mean = vec3(0.62, 0.64, 0.60); }
    { vec3 some = mix(cropOf(H(gk, j, 15u) < 0.66 ? main_ : H(gk, j, 16u)).rgb, mean, 0.35) * (0.90 + 0.18 * H(gk, j, 17u)); c = mix(c, some * (0.93 + 0.14 * along), smoothstep(0.45, 1.5, pw / w)); c = mix(c, mean, smoothstep(0.6, 2.0, pw / (w * group))); }
  } else if (homes) {
    vec2 s = p - r.xy; float w = 13.0 + 3.0 * H(a, j, 31u); vec3 green = vec3(0.205, 0.255, 0.125) * (0.8 + 0.4 * pn(p * 0.35, 57u)), yard = mix(vec3(0.53, 0.50, 0.44), vec3(0.43, 0.37, 0.28), smoothstep(0.3, 0.7, pn(p * 0.10, 58u))) * (0.88 + 0.24 * tuft);
    c = mix(yard, green, smoothstep(0.50, 0.60, pn(p * 0.13, 59u) + 0.10 * smoothstep(0.6, 0.88, inside)) * 0.9);
    float lane = max(1.0 - smoothstep(1.3, 1.6 + px, abs(mod(s.y, ${f(PLOT)}) - 23.6)), step(4.5, mod(floor(s.x / w), 6.0)) * (1.0 - smoothstep(1.8, 2.2 + px, abs(fract(s.x / w) - 0.5) * w))); c = mix(c, vec3(0.56, 0.545, 0.51), lane * 0.85);
    for (int m = 0; m < 2; m++) { /* first the shadow a house throws, looked up where the sun comes from, then the house itself */
      vec2 o = m == 0 ? cot * 4.2 : vec2(0.0), t = s + o; ivec2 id = ivec2(floor(t / vec2(w, ${f(PLOT)}))); vec2 mid = (vec2(id) + 0.5) * vec2(w, ${f(PLOT)}); int ha = a * 97 + id.x, hb = j * 89 + id.y; float hh = H(ha, hb, 32u);
      if (id.x < 0 || id.y < 0 || id.x % 6 == 5 || hh < 0.14 || (vec2(id) + 1.0) != min(vec2(id) + 1.0, size / vec2(w, ${f(PLOT)})) || inVillage(r.xy + mid, r) >= 0.88) continue;
      vec2 hp = vec2(t.x - mid.x, t.y - float(id.y) * ${f(PLOT)} - 8.0); bool tall = hh > mix(0.52, 0.4, town); if (m == 0) { shade = min(shade, 1.0 - 0.60 * box(hp, vec2(w * 0.5 - 0.5, 4.0 + (tall ? 1.5 : 0.0)), px + 0.4) * drawn); continue; }
      float cov = box(hp, vec2(w * 0.5 - 0.1, 4.4), px), v = H(ha, hb, 33u), tn = H(ha, hb, 35u); int kd = tall ? (v < 0.45 ? 2 : v < 0.8 ? 1 : 0) : v < 0.45 ? 0 : v < 0.88 ? 1 : 3;
      vec3 roof = kd == 0 ? vec3(0.375, 0.375, 0.380) : kd == 1 ? vec3(0.520, 0.285, 0.215) : kd == 2 ? vec3(0.590, 0.575, 0.545) : vec3(0.275, 0.420, 0.590); roof *= 0.80 + 0.36 * tn;
      if (kd != 2) { float pitch = kd == 3 ? 0.2 : 0.42, li = dot(uFarSun, normalize(vec3(0.0, 1.0, hp.y > 0.0 ? pitch : -pitch))) / max(uFarSun.y, 0.25); roof *= clamp(li, 0.55, 1.3); }
      float wing = H(ha, hb, 34u) < 0.55 ? box(hp - vec2(-(w * 0.5 - 0.5) + 2.0, 8.0), vec2(2.0, 4.0), px) : 0.0; c = mix(c, vec3(0.54, 0.51, 0.47) * (0.8 + 0.4 * tn), wing); c = mix(c, roof, cov); shade = mix(shade, 1.0, cov); }
    c = mix(c, mix(vec3(0.385, 0.355, 0.290), vec3(0.22, 0.27, 0.13), 0.42), smoothstep(6.0, 22.0, px));
  } else if (works) {
    vec2 s = p - r.xy - 12.0; c = vec3(0.53, 0.52, 0.49) * (0.85 + 0.25 * pn(p * 0.06, 60u)); 
    for (int m = 0; m < 2; m++) { vec2 t = s + (m == 0 ? cot * 7.5 : vec2(0.0)); ivec2 id = ivec2(floor(t / vec2(84.0, 44.0))); vec2 e = (vec2(id) + 1.0) * vec2(84.0, 44.0), hp = t - (vec2(id) + 0.5) * vec2(84.0, 44.0); int ha = a * 97 + id.x, hb = j * 89 + id.y; if (id.x < 0 || id.y < 0 || e.x >= size.x - 24.0 || e.y >= size.y - 24.0 || H(ha, hb, 32u) < 0.3) continue;
      float cov = box(hp, vec2(34.4, 13.4), px); if (m == 0) shade = 1.0 - 0.6 * cov * drawn; else { vec3 roof = H(ha, hb, 33u) < 0.75 ? vec3(0.235, 0.385, 0.565) : vec3(0.52, 0.53, 0.54); roof *= (0.85 + 0.25 * H(ha, hb, 35u)) * (hp.y > 0.0 ? 1.06 : 0.90); c = mix(c, roof, cov); shade = mix(shade, 1.0, cov); } }
  } else { vec2 s = p / 9.0; c = mix(vec3(0.105, 0.165, 0.055), vec3(0.20, 0.29, 0.10), smoothstep(0.25, 0.75, pn(p * 0.22, 61u))) * (0.75 + 0.5 * tuft); if (uAutumn > 0.5) c = mix(c, vec3(0.42, 0.33, 0.14), 0.5); }
  /* what runs along the four sides */
  for (int e = 0; e < 4; e++) { bool up = e == 0 || e == 2; float side = e < 2 ? 1.0 : -1.0, d = ((up ? p.x : p.y) - r[e]) * side, al = up ? p.y : p.x, ph = max(up ? fw.x : fw.y, 0.004); if (d > 56.0 + 2.0 * ph) continue; vec4 k = edgeOf(kind[e], eh[e]); int tag = int(floor(eh[e] * 4096.0));
    c = mix(c, turf, 1.0 - smoothstep(k.w - 0.4 - 0.5 * ph, k.w + 0.3 + 0.5 * ph, d));
    if (k.y > 0.0) { float bank = 1.0 - smoothstep(k.y, k.y + 2.0 + ph, d + (pn(q * 0.2, 62u) - 0.5) * 1.6); c = mix(c, vec3(0.37, 0.33, 0.24), bank * 0.7); float wa = 1.0 - smoothstep(k.y - 0.5 * ph, k.y + 0.5 * ph, d + (pn(q * 0.11, 63u) - 0.5) * 1.5); c = mix(c, vec3(0.245, 0.275, 0.225), wa); /* too narrow to mirror more than its own banks and trees */ }
    if (k.x > 0.0) { float pave = (1.0 - smoothstep(k.x - 0.2, k.x + 0.2 + ph, d)) * min(1.0, 2.0 * k.x / ph); vec3 way = kind[e] > 2.5 ? mix(vec3(0.53, 0.46, 0.35), turf, 0.55 * (1.0 - smoothstep(0.25, 0.5 + ph, d))) : kind[e] > 1.5 ? vec3(0.60, 0.585, 0.55) : vec3(0.43, 0.43, 0.425); way *= 0.88 + 0.24 * pn(vec2(al * 0.05, d * 0.7), 64u); c = mix(c, way, pave * 0.95); wet *= 1.0 - pave; }
    if (k.z > 0.0 && (!homes || d < k.w)) { vec3 t = rowOf(d, al, k.z, tag, (up ? cot.x : cot.y) * side, ph, 2.6); if (al > (up ? r.y : r.x) + 6.0 && al < (up ? r.w : r.z) - 6.0) { shade = min(shade, 1.0 - 0.55 * t.z * drawn); vec3 leafy = mix(vec3(0.165, 0.255, 0.085), vec3(0.44, 0.34, 0.13), uAutumn * 0.6) * t.y; c = mix(c, leafy, t.x * mix(0.9, 0.35, 1.0 - drawn)); shade = mix(shade, 1.0, t.x * 0.8); wet *= 1.0 - t.x; } } }
  c *= shade;
  /* main roads, the highway, rivers: laid over the pattern, in the world's own metres */
  for (int m = 0; m < 3; m++) { bool up = m == 1; float al = up ? q.y : q.x, ac = up ? q.x : q.y, y0 = m == 0 ? eastWest(al) : m == 1 ? northSouth(al) : motorway(al); if (abs(ac - y0) > 120.0) continue; float sl = ((m == 0 ? eastWest(al + 4.0) : m == 1 ? northSouth(al + 4.0) : motorway(al + 4.0)) - y0) / 4.0, d = abs(ac - y0) / sqrt(1.0 + sl * sl), ph = max(up ? fw.x : fw.y, 0.004), wide = m == 2 ? 14.0 : 7.0, all = m == 2 ? 26.0 : 18.0;
    c = mix(c, turf, 1.0 - smoothstep(all - 1.0, all + 1.0 + ph, d)); vec3 t = rowOf(d, al, m == 2 ? 21.0 : 11.5, 900 + m, 0.0, ph, 2.8); c = mix(c, vec3(0.16, 0.245, 0.085) * t.y, t.x * mix(0.9, 0.35, 1.0 - drawn));
    float road = (1.0 - smoothstep(wide - 0.3, wide + 0.3 + ph, d)) * min(1.0, 2.0 * wide / ph); vec3 tar = vec3(0.335, 0.34, 0.345) * (0.9 + 0.2 * pn(vec2(al * 0.02, ac * 0.6), 65u)); float paint = ph < 1.2 ? (1.0 - smoothstep(0.08, 0.14 + ph, abs(d - wide + 0.7))) * min(1.0, 0.2 / ph) : 0.0; if (m < 2) paint = max(paint, (1.0 - smoothstep(0.08, 0.14 + ph, d)) * min(1.0, 0.2 / ph)); else { paint = max(paint, step(0.6, fract(al / 15.0)) * (1.0 - smoothstep(0.08, 0.14 + ph, abs(d - 7.6))) * min(1.0, 0.2 / ph)); tar = mix(tar, vec3(0.20, 0.29, 0.13), 1.0 - smoothstep(1.2, 1.5 + ph, d)); }
    c = mix(c, mix(tar, vec3(0.80), paint), road); wet *= 1.0 - road; }
  { vec2 b = vec2(${f((RING_BOUNDS.west + RING_BOUNDS.east) / 2)}, ${f((RING_BOUNDS.north + RING_BOUNDS.south) / 2)}), o = abs(q - b) - vec2(${f(REACH[0])}, ${f(REACH[1])}) + ${f(RING_BOUNDS.cornerR)}; float d = abs(length(max(o, 0.0)) + min(max(o.x, o.y), 0.0) - ${f(RING_BOUNDS.cornerR)}); /* the ring road's own strip, and the airfield: mown grass */
    vec2 h = abs(q - vec2(${f((AIRBASE.runwayX - 100 - 890) / 2)}, ${f((AIRBASE.runwayZMin + AIRBASE.runwayZMax) / 2)})) - vec2(${f((-890 - AIRBASE.runwayX + 100) / 2)}, ${f((AIRBASE.runwayZMax - AIRBASE.runwayZMin) / 2 + 220)}); vec3 mown = mix(vec3(0.335, 0.385, 0.205), vec3(0.42, 0.42, 0.265), smoothstep(0.3, 0.7, grown)) * (0.85 + 0.3 * tuft);
    float strip = 1.0 - smoothstep(44.0, 50.0 + px, d); c = mix(c, mown, strip); c = mix(c, vec3(0.335, 0.34, 0.345) * (0.92 + 0.16 * pn(q * 0.05, 72u)), 1.0 - smoothstep(13.7, 14.3 + px, d)); c = mix(c, mown, 1.0 - smoothstep(-2.0, 2.0 + px, max(h.x, h.y))); if (max(h.x, h.y) < 0.0) c = mix(c, vec3(0.40, 0.40, 0.395), 1.0 - smoothstep(22.5, 23.5 + px, max(abs(q.x - ${f(AIRBASE.runwayX)}), abs(q.y - ${f((AIRBASE.runwayZMin + AIRBASE.runwayZMax) / 2)}) - ${f((AIRBASE.runwayZMax - AIRBASE.runwayZMin) / 2 - 23)}))); }
  for (int m = 0; m < 2; m++) { float y0 = m == 0 ? river1(q.x) : river2(q.x), ac = q.y - y0; vec3 b = m == 0 ? vec3(${RIVERS[0].map(f).join(', ')}) : vec3(${RIVERS[1].map(f).join(', ')}); if (abs(ac) > b.z * 1.4) continue; float sl = ((m == 0 ? river1(q.x + 4.0) : river2(q.x + 4.0)) - y0) / 4.0, d = abs(ac) / sqrt(1.0 + sl * sl), ph = max(fw.y, 0.004);
    float road = max(1.0 - smoothstep(6.8, 7.4 + ph, abs(q.x - northSouth(q.y))), 0.0); /* the bridge */
    float in_ = 1.0 - smoothstep(b.z - 1.0, b.z + 1.0 + ph, d); vec3 g = mix(turf, vec3(0.24, 0.32, 0.13), smoothstep(0.45, 0.6, pn(q * 0.03, 66u)));
    float levee = b.y + (b.z - b.y) * 0.35; g *= 1.0 + 0.16 * sign(uFarSun.z * ac) * -smoothstep(4.0, 12.0, abs(d - levee)) * step(abs(d - levee), 18.0); g = mix(g, vec3(0.58, 0.56, 0.52), (1.0 - smoothstep(2.2, 2.6 + ph, abs(d - levee))) * min(1.0, 5.0 / ph));
    float grove = smoothstep(0.52, 0.62, pn(vec2(q.x * 0.02, d * 0.05), 67u)) * smoothstep(b.x + 14.0, b.x + 20.0, d) * (1.0 - smoothstep(levee - 12.0, levee - 6.0, d)); g = mix(g, vec3(0.14, 0.215, 0.07) * (0.7 + 0.6 * pn(q * 0.3, 68u)), grove);
    float shore = b.x + (pn(q * 0.013, 69u) - 0.5) * b.x * 0.5 + (pn(q * 0.09, 70u) - 0.5) * 7.0; g = mix(g, vec3(0.50, 0.45, 0.34), (1.0 - smoothstep(shore + 3.0, shore + 9.0, d)) * 0.75); float wa = 1.0 - smoothstep(shore - 0.5 - 0.5 * ph, shore + 0.5 + 0.5 * ph, d);
    g = mix(g, mix(vec3(0.27, 0.285, 0.215), vec3(0.20, 0.235, 0.185), smoothstep(0.0, 30.0, shore - d)), wa); in_ *= 1.0 - road; c = mix(c, g, in_); wet = mix(wet, wa, in_); }
  c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.80 + 0.12 * smoothstep(0.4, 1.5, px)); /* the picture's own curve gives the colour back */
  c *= 0.90 + 0.20 * pn(q * 0.0011 + 5.0, 71u); return c;
}
`;

/* The lie of the land round the town, out to where the haze takes it: the blocks of fields between the villages. Nothing of them is stored. A place is
   worked out from its coordinates alone, once here (where houses and trees stand, what one runs into) and once in the ground's shader (PLAIN_GLSL).
   The two must stay the same line for line, which is why both draw their numbers from the same whole-number hash.
   Roads, rivers, towns and villages are the real ones (taihe.ts, landpaint.ts). What lies between them, the blocks of fields with their lanes, ditches
   and rows of trees, is made up after the kind of plain it is: flat, cut by straight canals into narrow strips. */
import { wx, wz } from './layout';
import { REAL_GLSL } from './landglsl';
import { SHARP_GLSL } from '../core/photoproject';
import { NEAR_GLSL } from './neartex';
import { TOWN_BLOCKS } from './city';
import { AIRBASE, RING_BOUNDS, WORLD_SPAN, inTheWay } from './roadplan';

/** the ground is laid this far out, metres from the middle; the haze has closed long before */
export const PLAIN = 180000;
/** rows of land and the cells in them, metres */
const ROW = 1500, COL = 1700, DEEP = 4, SMALL = 90000;
/* The plain comes round to itself every WORLD_SPAN metres: every curve goes a whole number of times into it, the numbers of rows and cells are taken
   round, and what is drawn by noise is asked for at the place within the middle span. So the land is without end and nobody meets a seam. */
const ROWS = WORLD_SPAN / ROW, COLS = WORLD_SPAN / COL, round_ = (n: number, of: number) => n - of * Math.floor(n / of + 0.5);
/** a curve as long as wished, `metres` being the divisor inside its sine, stretched a little so that it goes a whole number of times into the span */
const L = (metres: number) => WORLD_SPAN / (2 * Math.PI * Math.round(WORLD_SPAN / (2 * Math.PI * metres)));
const B = [L(1900), L(730), L(4100), L(2300), L(810), L(3700)];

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

const rowAt = (j: number) => ROW * (j + 0.5 * (H(round_(j, ROWS), 0, 1) - 0.5)), colAt = (i: number, j: number) => COL * (i + 0.5 * (H(round_(i, COLS), round_(j, ROWS), 2) - 0.5));
/** what runs along an edge: half width of the paving, of the water, how far from the middle the trees stand (0: none), half width of it all */
export function edge(kind: number, h: number): [number, number, number, number] {
  if (kind === 0) return h < 0.5 ? [1.9, 0, 6, 9.5] : [0, 8, 13, 17];
  if (kind === 1) return h < 0.6 ? [1.7, 0, 5.2, 8.5] : [0, 2.6, 6, 9];
  if (kind === 2) return [1.8, 0, h < 0.65 ? 4.6 : 0, 7];
  return [1.3, 0, h < 0.25 ? 3.6 : 0, h < 0.25 ? 6 : 2.6];
}
export type Use = 'field' | 'wood' | 'tunnels';
/** a piece of land: its four sides (west, north, east, south; in the pattern's metres), what runs along each */
export interface Leaf { key: string; a: number; b: number; r: [number, number, number, number]; kind: number[]; h: number[]; use: Use; /** how many metres it lies from its place within the middle span */ off: [number, number] }
const useOf = (a: number, b: number): Use => { const u = H(a, b, 21); return u > 0.965 ? 'wood' : u > 0.940 ? 'tunnels' : 'field'; };

/** all the pieces of one cell */
function cell(i: number, j: number): Leaf[] {
  const out: Leaf[] = [], ri = i, rj = j, rows = [rowAt(j), rowAt(j + 1)], cols = [colAt(i, j), colAt(i + 1, j)]; i = round_(i, COLS); j = round_(j, ROWS); const off: Leaf['off'] = [(ri - i) * COL, (rj - j) * ROW];
  const go = (r: Leaf['r'], kind: number[], h: number[], node: number, l: number) => {
    const w = r[2] - r[0], d = r[3] - r[1], a = i * 32 + node;
    if (l === DEEP || w * d < SMALL) { out.push({ key: ri * 32 + node + '/' + rj, a, b: j, r, kind, h, use: useOf(a, j), off }); return; }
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

/** metres outside the streets of the town as they are modelled (city.ts); below 0 inside them */
const DENSE = [wx(-335), wz(-435), wx(815), wz(815)];
export const farmed = (x: number, z: number) => { const ox = Math.abs(x - (DENSE[0] + DENSE[2]) / 2) - (DENSE[2] - DENSE[0]) / 2, oz = Math.abs(z - (DENSE[1] + DENSE[3]) / 2) - (DENSE[3] - DENSE[1]) / 2; return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0); };
const REACH = [(RING_BOUNDS.east - RING_BOUNDS.west) / 2, (RING_BOUNDS.south - RING_BOUNDS.north) / 2];
/** does the ring road, the airfield or a tower of the town take that spot? */
export const used = (x: number, z: number, room: number) => Math.abs(x) < 2000 && Math.abs(z) < 2000 && (inTheWay(x, z, room) || TOWN_BLOCKS.some(b => x > b[0] - room && x < b[2] + room && z > b[1] - room && z < b[3] + room));

/** what grows at a place of the pattern in a block of fields: number of the crop as in the shader's cropOf (summer: 0 maize, 1 soya, 2 sesame, 3 greens, 4 stubble, 5 bare earth), which way the rows run */
export function cropAt(l: Leaf, px: number, pz: number, autumn: boolean): [number, boolean] | null {
  if (l.use !== 'field') return null; const w = l.r[2] - l.r[0], d = l.r[3] - l.r[1], a = l.a, j = l.b, turned = (w > d) !== (H(a, j, 10) < 0.18), x = turned ? pz - l.r[1] : px - l.r[0];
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
  if (l.use === 'wood') for (let z = z0 + 14; z < z1 - 12; z += 9) for (let x = x0 + 14; x < x1 - 12; x += 9) { const u = Math.floor(x - l.off[0]), v = Math.floor(z - l.off[1]); out.push([x + 3 * H(u, v, 44), z + 3 * H(u, v, 45), 12 + 5 * H(v, u, 46), 0]); }
  return out;
}

const f = (n: number) => n.toFixed(4);
/** the same in the shader; `vec3 plainAt(q, wet, how)`: colour of the ground (as on a photograph from the air) at a place in the world */
export const PLAIN_GLSL = /* glsl */ `
${REAL_GLSL}
uniform vec3 uFarSun; uniform float uAutumn, uSnowed; uniform vec4 uShadeBox;
${SHARP_GLSL}
${NEAR_GLSL}
/* how soil, grass and cast concrete look right here, as against their mean */
vec3 dSoil = vec3(1.0), dGrass = vec3(1.0), dCast = vec3(1.0); bool near_ = false;
float H(int x, int y, uint s){ uint h = uint(x) * 0x9e3779b1u ^ uint(y) * 0x85ebca77u ^ s * 0xc2b2ae3du; h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; h ^= h >> 15u; return float(h >> 8u) / 16777216.0; }
float pn(vec2 p, uint s){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); ivec2 k = ivec2(i); return mix(mix(H(k.x, k.y, s), H(k.x + 1, k.y, s), f.x), mix(H(k.x, k.y + 1, s), H(k.x + 1, k.y + 1, s), f.x), f.y); }
vec2 bend(vec2 q){ return q + vec2(140.0 * sin(q.y / ${f(B[0])} + 0.7) + 60.0 * sin(q.y / ${f(B[1])} + 2.1 + q.x / ${f(B[2])}), 120.0 * sin(q.x / ${f(B[3])} + 1.3) + 50.0 * sin(q.x / ${f(B[4])} + 0.4 + q.y / ${f(B[5])})); }
float farmed(vec2 q){ vec2 o = abs(q - vec2(${f((DENSE[0] + DENSE[2]) / 2)}, ${f((DENSE[1] + DENSE[3]) / 2)})) - vec2(${f((DENSE[2] - DENSE[0]) / 2)}, ${f((DENSE[3] - DENSE[1]) / 2)}); return length(max(o, 0.0)) + min(max(o.x, o.y), 0.0); }
int turnOf(int n, int of){ return n - of * int(floor(float(n) / float(of) + 0.5)); }
float rowAt(int j){ return ${f(ROW)} * (float(j) + 0.5 * (H(turnOf(j, ${ROWS}), 0, 1u) - 0.5)); }
float colAt(int i, int j){ return ${f(COL)} * (float(i) + 0.5 * (H(turnOf(i, ${COLS}), turnOf(j, ${ROWS}), 2u) - 0.5)); }
vec4 edgeOf(float k, float h){ // paving, water, trees, all
  if (k < 0.5) return h < 0.5 ? vec4(1.9, 0.0, 6.0, 9.5) : vec4(0.0, 8.0, 13.0, 17.0);
  if (k < 1.5) return h < 0.6 ? vec4(1.7, 0.0, 5.2, 8.5) : vec4(0.0, 2.6, 6.0, 9.0);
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
float box(vec2 p, vec2 h, float px){ vec2 d = abs(p) - h; return 1.0 - smoothstep(-0.5 * px, 0.5 * px + 0.02, max(d.x, d.y)); }

/* what is really there, laid over the fields: waters with their banks, the ground of towns and villages with the houses' roofs, roads */
vec3 onIt(vec3 c, vec3 turf, vec2 at, vec2 q, vec2 dx, vec2 dy, float px, vec2 cot, float drawn, inout float wet, out float paved){
  paved = 0.0; Real m = real(at, dx, dy); if (m.road < -90.0) return c; vec3 bare_ = c; float n1 = pn(q * 0.09, 70u), n2 = pn(q * 0.03, 66u), n3 = pn(q * 0.35, 57u);
  float close_ = smoothstep(0.52, 0.72, m.dense), town = smoothstep(0.38, 0.46, m.dense); vec3 dGrit = vec3(1.0), dTar = vec3(1.0);
  if (near_ && (m.road > -7.0 || m.house > 0.02 || town > 0.0)) { dGrit = nearBy(2.0, gNear, dx, dy, 3.0, 8.0); if (m.road > -0.2 && m.made > 0.4) dTar = nearBy(4.0, gNear, dx, dy, 4.0, 12.0); }
  float lumpy = near_ ? dGrit.g - 1.0 : 0.0; /* where one kind of ground gives way to another the grains decide, not a soft edge */
  if (m.water > 0.02) { float d = (1.0 - m.water) * 32.0 + (n1 - 0.5) * 3.0; vec3 g = mix(turf, vec3(0.24, 0.32, 0.13) * dGrass, smoothstep(0.42, 0.62, n2)); float grove = smoothstep(0.55, 0.66, pn(q * 0.045, 67u)) * smoothstep(7.0, 10.0, d) * (1.0 - smoothstep(20.0, 24.0, d)); g = mix(g, vec3(0.15, 0.225, 0.075) * (0.7 + 0.6 * n3), grove);
    g = mix(g, vec3(0.46, 0.42, 0.31) * dSoil, (1.0 - smoothstep(3.0, 7.0, d)) * 0.7); c = mix(c, g, 1.0 - smoothstep(17.0, 25.0, d + (n2 - 0.5) * 8.0)); float wa = 1.0 - smoothstep(1.6 - 0.5 * px, 2.1 + 0.5 * px, d); c = mix(c, mix(vec3(0.275, 0.29, 0.22), vec3(0.20, 0.235, 0.185), smoothstep(0.985, 1.0, m.water)), wa); wet = wa; }
  float tuft = px < 0.6 ? pn(q * 1.7, 52u) : 0.5;
  /* concrete cast in bays of four metres by six, each of its own day, the joints full of dirt */
  vec3 slab = vec3(0.545, 0.530, 0.495); { vec2 b = vec2(4.0, 6.0), s = gNear / b, id = floor(q / b); vec2 f = abs(fract(s) - 0.5) * b; float fw = max(px, 0.008), gap = min(1.0, 0.016 / fw) * (1.0 - smoothstep(0.008, 0.012 + fw, min(b.x * 0.5 - f.x, b.y * 0.5 - f.y)));
    slab *= (0.93 + 0.14 * H(int(id.x), int(id.y), 76u) * (1.0 - smoothstep(1.0, 4.0, px)) + 0.07 * smoothstep(1.0, 4.0, px)) * dCast * (0.93 + 0.14 * n3); slab = mix(slab, vec3(0.30, 0.285, 0.24), near_ ? gap * 0.8 : 0.0); }
  vec3 dirt = mix(vec3(0.47, 0.415, 0.325), vec3(0.415, 0.355, 0.265), smoothstep(0.3, 0.7, pn(q * 0.10, 58u))) * mix(dSoil, dGrit, smoothstep(0.35, 0.65, n3)) * (0.92 + 0.16 * tuft);
  { float waste = town * (1.0 - wet); if (waste > 0.0) { /* between the houses of a town nobody sows: most of it is paved one way or another, the rest trodden or gone wild */
      float k = pn(q * 0.045, 75u) * 0.6 + n1 * 0.4 + lumpy * 0.10 + 0.13 * smoothstep(-11.0, -4.0, m.road); vec3 wild = mix(turf, vec3(0.245, 0.305, 0.140) * dGrass, 0.5) * (0.88 + 0.24 * n3); vec3 g = mix(wild, dirt, smoothstep(0.34, 0.37 + px * 0.05, k)); g = mix(g, slab, smoothstep(0.43, 0.445 + px * 0.05, k)); c = mix(c, g, waste); } }
  float yard = smoothstep(0.22, 0.34, max(m.house * (1.0 - wet), close_ * 0.9 * step(0.02, m.house) ) + (n1 - 0.5) * 0.24) * (1.0 - wet);
  if (yard > 0.0) { vec3 green = vec3(0.215, 0.265, 0.130) * (0.8 + 0.4 * n3) * dGrass;
    float k = pn(q * 0.11, 59u) + 0.22 * (1.0 - smoothstep(0.3, 0.75, m.house)) - 0.14 * close_ + lumpy * 0.14; vec3 g = mix(dirt, green, smoothstep(0.52, 0.56 + px * 0.05, k) * 0.94);
    float pad_ = smoothstep(0.70, 0.715 + px * 0.01, m.house * 0.8 + close_ * 0.22 + (n1 - 0.5) * 0.30 + lumpy * 0.03); g = mix(g, slab, pad_); /* swept concrete before the houses */
    float roof = smoothstep(0.900 - 0.02 * min(px, 1.5), 0.930, m.house), over = smoothstep(0.88, 0.92, real(at + cot * 4.5, dx, dy).house); g *= 1.0 - 0.5 * over * (1.0 - roof) * drawn;
    if (roof > 0.0) { float v = m.made - 0.06, kd = clamp(floor(v / 0.22), 0.0, 3.0), tn = clamp((v - kd * 0.22) / 0.16, 0.0, 1.0); vec3 top = kd < 0.5 ? vec3(0.375, 0.375, 0.380) : kd < 1.5 ? vec3(0.520, 0.285, 0.215) : kd < 2.5 ? vec3(0.590, 0.575, 0.545) : vec3(0.300, 0.410, 0.530); g = mix(g, mix(top, vec3(0.44, 0.40, 0.37), smoothstep(3.0, 9.0, px)) * (0.80 + 0.36 * tn), roof); }
    /* from far off, where houses are finer than a picture point, roofs and trees run into one speckled tone */
    vec3 blend_ = mix(vec3(0.335, 0.335, 0.235), vec3(0.455, 0.430, 0.395), clamp(m.dense * 1.1 + 0.35 * (pn(q * 0.021, 60u) - 0.5) + 0.3 * (pn(q * 0.0057, 61u) - 0.5), 0.0, 1.0)); g = mix(g, blend_, smoothstep(5.0, 14.0, px)); c = mix(c, g, yard); }
  { float a = m.made, tar = smoothstep(0.40, 0.50, a), d = (1.0 - clamp((a - 0.5) * 2.0, 0.0, 1.0)) * 8.0, edge_ = m.road + (1.0 - tar) * lumpy * 0.16; if (edge_ > -5.9) { float half_ = max(px * 0.5, 0.06), pave = smoothstep(-half_, half_, edge_); pave = min(pave * mix(1.0, 0.8, smoothstep(6.0, 30.0, px)), 1.0);
    c = mix(c, turf, smoothstep(-4.2, -2.6, edge_) * tar * (1.0 - yard)); c = mix(c, vec3(0.165, 0.25, 0.088) * (0.75 + 0.5 * n3) * dGrass, smoothstep(-5.6, -4.6, edge_) * (1.0 - smoothstep(-2.4, -1.6, edge_)) * tar * (1.0 - yard) * 0.5 * smoothstep(0.35, 0.5, pn(q * 0.07, 74u)) * drawn);
    c = mix(c, vec3(0.455, 0.425, 0.365) * dGrit, tar * (1.0 - town) * smoothstep(-1.05, -0.75, edge_ + (n3 - 0.5) * 1.1 + lumpy * 0.3)); /* gravel washed to the side of a country road */
    c = mix(c, vec3(0.495, 0.485, 0.460) * dCast, tar * town * smoothstep(-3.5, -3.3, edge_)); /* under the pavement that street.ts lays near the eye, and in its place further off */
    vec3 way = a < 0.10 ? vec3(0.36, 0.33, 0.30) * dGrit : a < 0.22 ? mix(vec3(0.50, 0.435, 0.33) * dSoil, turf, 0.3) : vec3(0.555, 0.54, 0.505) * dCast; way = mix(way, vec3(0.315, 0.320, 0.325) * dTar, tar) * (0.90 + 0.20 * pn(q * vec2(0.23, 0.19), 64u)) * (0.95 + 0.1 * n3);
    way *= mix(vec3(1.0), vec3(0.86, 0.83, 0.77), (1.0 - smoothstep(0.1, 0.7, edge_ + (n3 - 0.5) * 0.5)) * (near_ ? 0.8 : 0.4)); /* dust along the edges */
    if (tar > 0.5 && near_) { float w = pn(q * 0.16, 77u), g1 = abs(w - 0.5) / max(length(vec2(pn(q * 0.16 + vec2(0.02, 0.0), 77u) - w, pn(q * 0.16 + vec2(0.0, 0.02), 77u) - w)) / 0.125, 0.02) + 0.02 * (pn(q * 6.0, 78u) - 0.5); way = mix(way, vec3(0.15), (1.0 - smoothstep(0.022, 0.034 + px, g1)) * 0.75 * min(1.0, 0.05 / px) * smoothstep(0.45, 0.6, n2)); } /* long cracks, filled with bitumen */
    if (tar > 0.5 && px < 1.5) { float fade = min(1.0, 0.22 / max(px, 0.05)), line_ = (1.0 - smoothstep(0.07, 0.13 + px * 0.7, abs(edge_ - 0.55))), mid_ = a > 0.9 ? (1.0 - smoothstep(0.07, 0.13 + px * 0.7, d)) * (near_ ? 0.0 : 1.0) : 0.0; /* near the eye street.ts lays the dashes */ way = mix(way, vec3(0.78) * mix(vec3(1.0), dTar, 0.35), max(line_, mid_) * fade * 0.85 * (near_ ? smoothstep(0.62, 0.86, dTar.g + 0.35 * n3 + 0.1) : 1.0)); }
    c = mix(c, way, pave); paved = pave * uRealIn; wet *= 1.0 - pave; } }
  wet *= uRealIn; return mix(bare_, c, uRealIn); }

vec3 plainAt(vec2 q, vec2 dqx, vec2 dqy, out float wet, out float smoothly){
  wet = 0.0; smoothly = 0.0; vec2 qs = q; q -= ${f(WORLD_SPAN)} * floor(q / ${f(WORLD_SPAN)} + 0.5); /* the place within the middle span */ vec2 p = bend(q), fw = abs(dqx) + abs(dqy); float px = max(max(fw.x, fw.y) * 0.75, 0.004), fine = max(min(length(dqx), length(dqy)), 0.004);
  vec2 cot = uFarSun.xz / max(uFarSun.y, 0.22); vec4 sb = uShadeBox; vec2 so = (qs - sb.xz) / (2.0 * sb.w), sf = normalize(uFarSun.xz + 1e-5); float drawn = 1.0 - sharpAt(qs) * (1.0 - smoothstep(0.44, 0.49, max(abs(so.x * sf.y - so.y * sf.x), abs(dot(so, sf)) * uFarSun.y))); /* where the real shadows fall (same rim as in shade() of the photo look) the ground draws none */
  near_ = uNearIn > 0.0 && fine < 0.05; if (near_) { dSoil = nearBy(0.0, gNear, dqx, dqy, 2.0, 6.0); dGrass = nearBy(1.0, gNear, dqx, dqy, 2.0, 6.0); dCast = nearBy(3.0, gNear, dqx, dqy, 4.0, 12.0); }
  int j = int(floor(p.y / ${f(ROW)})); if (p.y < rowAt(j)) j--; else if (p.y >= rowAt(j + 1)) j++;
  int i = int(floor(p.x / ${f(COL)})); if (p.x < colAt(i, j)) i--; else if (p.x >= colAt(i + 1, j)) i++;
  { ivec2 w = ivec2(turnOf(i, ${COLS}), turnOf(j, ${ROWS})); p -= vec2(ivec2(i, j) - w) * vec2(${f(COL)}, ${f(ROW)}); i = w.x; j = w.y; }
  vec4 r = vec4(colAt(i, j), rowAt(j), colAt(i + 1, j), rowAt(j + 1)), kind = vec4(1.0, 0.0, 1.0, 0.0), eh = vec4(H(i, j, 5u), H(j, 0, 6u), H(turnOf(i + 1, ${COLS}), j, 5u), H(turnOf(j + 1, ${ROWS}), 0, 6u)); int node = 1;
  for (int l = 0; l < ${DEEP}; l++) { vec2 s = r.zw - r.xy; if (s.x * s.y < ${f(SMALL)}) break; int a = i * 32 + node; float t = 0.36 + 0.28 * H(a, j, 3u), g = H(a, j, 4u), k = l < 2 ? 2.0 : 3.0;
    if (s.x > s.y * 1.05) { float m = r.x + s.x * t; if (p.x < m) { r.z = m; kind.z = k; eh.z = g; node *= 2; } else { r.x = m; kind.x = k; eh.x = g; node = node * 2 + 1; } }
    else { float m = r.y + s.y * t; if (p.y < m) { r.w = m; kind.w = k; eh.w = g; node *= 2; } else { r.y = m; kind.y = k; eh.y = g; node = node * 2 + 1; } } }
  int a = i * 32 + node; vec2 size = r.zw - r.xy; float u = H(a, j, 21u); vec3 c; float shade = 1.0;
  bool wood = u > 0.965, tunnels = !wood && u > 0.940;
  float grown = pn(q * 0.011, 50u) * 0.6 + pn(q * 0.037, 51u) * 0.4, tuft = px < 0.6 ? pn(q * 1.7, 52u) * 0.6 + pn(q * 5.3, 53u) * 0.4 : 0.5;
  vec3 turf = mix(vec3(0.29, 0.36, 0.17), vec3(0.45, 0.43, 0.27), smoothstep(0.35, 0.75, grown + uAutumn * 0.3)) * (0.8 + 0.4 * tuft) * dGrass;
  if (!wood) {
    /* strips of field, each a family's: they run the long way of the block */
    bool turned = (size.x > size.y) != (H(a, j, 10u) < 0.18); vec2 s = turned ? p.yx - r.yx : p - r.xy, fs = turned ? fw.yx : fw; float w = tunnels ? 10.0 : 6.5 + 10.0 * H(a, j, 8u) * H(a, j, 11u) * 1.6;
    float n = s.x / w; int k = int(floor(n)); float at = (n - float(k)) * w, pw = max(fs.x, 0.004), main_ = H(a, j, 9u), group = 2.0 + floor(5.0 * H(a, j, 12u));
    int key = a * 131 + k, gk = a * 131 + 7000 + int(floor(n / group)); float own = H(key, j, 13u) < 0.22 ? H(key, j, 14u) : H(gk, j, 15u) < 0.66 ? main_ : H(gk, j, 16u);
    vec4 crop = cropOf(own); vec3 mean = mix(cropOf(main_).rgb, vec3(0.305, 0.360, 0.190), 0.42 * (1.0 - 0.8 * max(uAutumn, min(uSnowed * 4.0, 1.0))));
    float tone = H(key, j, 17u), along = pn(vec2(s.x * 0.11 + 3.0, s.y * 0.021) + float(k & 63) * 1.7, 54u);
    c = crop.rgb * (0.86 + 0.26 * tone) * (0.86 + 0.28 * along);  { vec2 z = mat2(0.8, 0.6, -0.6, 0.8) * p; float patch_ = pn(z * 0.021 + 31.0, 56u) * 0.5 + pn(z * 0.057, 56u) * 0.3 + pn(z * 0.16, 56u) * 0.2; c *= 0.86 + 0.28 * patch_; c = mix(c, c * vec3(1.16, 1.04, 0.82), smoothstep(0.58, 0.72, patch_) * 0.7); }
    if (pw < 0.5 && crop.w > 0.05) { float gap = crop.w > 1.0 ? 0.65 : 0.45, rows = 0.5 + 0.5 * cos(at / gap * 6.2832), on = 1.0 - smoothstep(0.12, 0.34, pw / gap); c = mix(c, c * mix(0.62, 1.16, rows), on * 0.75); c = mix(c, vec3(0.40, 0.335, 0.25) * dSoil, on * (1.0 - rows) * (crop.w > 1.0 ? 0.55 * (1.0 - smoothstep(0.03, 0.10, pw)) : 0.34)); }
    c *= mix(1.0, 0.66 + 0.68 * tuft, (1.0 - smoothstep(0.15, 0.6, px)) * min(0.35 + crop.w * 0.4, 1.0));
    c *= crop.w < 0.15 ? dSoil : mix(vec3(1.0), dSoil, 0.5);
    if (crop.w < 0.15 && uSnowed <= 0.0) c *= 1.0 + 0.045 * sin(at * 2.856) * (1.0 - smoothstep(0.5, 1.6, pw)); /* the plough's way up and down */
    float side = at < w * 0.5 ? -1.0 : 1.0, rim = min(at, w - at), next = 0.0; { int nk = a * 131 + k + int(side), ng = a * 131 + 7000 + int(floor((n + side) / group)); float o2 = H(nk, j, 13u) < 0.22 ? H(nk, j, 14u) : H(ng, j, 15u) < 0.66 ? main_ : H(ng, j, 16u); next = cropOf(o2).w; }
    float cs = (turned ? cot.y : cot.x) * side; if (cs > 0.0 && next > crop.w + 0.3) c *= 1.0 - 0.42 * (1.0 - smoothstep(0.0, 0.3 + pw, rim - (next - crop.w) * cs)); /* the shadow of the taller strip beside it */
    float balk = (1.0 - smoothstep(0.16, 0.30 + pw, rim)) * min(1.0, 0.5 / pw); c = mix(c, turf * 0.92, balk * 0.62);
    if (tunnels) { float len = 62.0, m = s.y / len, bay = (m - floor(m)) * len, bow = (at - 5.0) / 3.8; if (abs(bow) < 1.0 && bay > 3.0 && s.y < (turned ? size.x : size.y) - 12.0 && H(key, int(floor(m)) + j * 57, 18u) > 0.12) { vec2 ax = turned ? vec2(0.0, 1.0) : vec2(1.0, 0.0); float up = sqrt(1.0 - bow * bow * 0.8), li = dot(uFarSun, normalize(vec3(ax.x * bow * 0.9, up, ax.y * bow * 0.9))); c = vec3(0.70, 0.73, 0.72) * clamp(0.55 + 0.6 * li, 0.4, 1.15) * (0.9 + 0.14 * tone) * (1.0 - 0.10 * step(0.82, fract(bay / 2.0)) * (1.0 - smoothstep(0.3, 1.0, fs.y))); } else c = vec3(0.45, 0.42, 0.31) * (0.85 + 0.3 * tuft); mean = vec3(0.62, 0.64, 0.60); }
    { vec3 some = mix(cropOf(H(gk, j, 15u) < 0.66 ? main_ : H(gk, j, 16u)).rgb, mean, 0.35) * (0.90 + 0.18 * H(gk, j, 17u)); c = mix(c, some * (0.93 + 0.14 * along), smoothstep(0.45, 1.5, pw / w)); c = mix(c, mean, smoothstep(0.6, 2.0, pw / (w * group))); }
  } else { vec2 s = p / 9.0; c = mix(vec3(0.105, 0.165, 0.055), vec3(0.20, 0.29, 0.10), smoothstep(0.25, 0.75, pn(p * 0.22, 61u))) * (0.75 + 0.5 * tuft); if (uAutumn > 0.5) c = mix(c, vec3(0.42, 0.33, 0.14), 0.5); }
  /* what runs along the four sides */
  for (int e = 0; e < 4; e++) { bool up = e == 0 || e == 2; float side = e < 2 ? 1.0 : -1.0, d = ((up ? p.x : p.y) - r[e]) * side, al = up ? p.y : p.x, ph = max(up ? fw.x : fw.y, 0.004); if (d > 56.0 + 2.0 * ph) continue; vec4 k = edgeOf(kind[e], eh[e]); int tag = int(floor(eh[e] * 4096.0));
    c = mix(c, turf, 1.0 - smoothstep(k.w - 0.4 - 0.5 * ph, k.w + 0.3 + 0.5 * ph, d));
    if (k.y > 0.0) { float bank = 1.0 - smoothstep(k.y, k.y + 2.0 + ph, d + (pn(q * 0.2, 62u) - 0.5) * 1.6); c = mix(c, vec3(0.37, 0.33, 0.24) * dSoil, bank * 0.7); float wa = 1.0 - smoothstep(k.y - 0.5 * ph, k.y + 0.5 * ph, d + (pn(q * 0.11, 63u) - 0.5) * 1.5); c = mix(c, vec3(0.245, 0.275, 0.225), wa); /* too narrow to mirror more than its own banks and trees */ }
    if (k.x > 0.0) { float pave = (1.0 - smoothstep(k.x - 0.2, k.x + 0.2 + ph, d)) * min(1.0, 2.0 * k.x / ph); vec3 way = kind[e] > 2.5 ? mix(vec3(0.53, 0.46, 0.35) * dSoil, turf, 0.55 * (1.0 - smoothstep(0.25, 0.5 + ph, d))) : vec3(0.60, 0.585, 0.55) * dCast; way *= 0.88 + 0.24 * pn(vec2(al * 0.05, d * 0.7), 64u); c = mix(c, way, pave * 0.95); wet *= 1.0 - pave; }
    if (k.z > 0.0) { vec3 t = rowOf(d, al, k.z, tag, (up ? cot.x : cot.y) * side, ph, 2.6); if (al > (up ? r.y : r.x) + 6.0 && al < (up ? r.w : r.z) - 6.0) { shade = min(shade, 1.0 - 0.55 * t.z * drawn); vec3 leafy = mix(vec3(0.165, 0.255, 0.085), vec3(0.44, 0.34, 0.13), uAutumn * 0.6) * t.y; c = mix(c, leafy, t.x * mix(0.9, 0.35, 1.0 - drawn)); shade = mix(shade, 1.0, t.x * 0.8); wet *= 1.0 - t.x; } } }
  c *= shade;
  float paved; c = onIt(c, turf, qs, q, dqx, dqy, px, cot, drawn, wet, paved);
  { vec2 b = vec2(${f((RING_BOUNDS.west + RING_BOUNDS.east) / 2)}, ${f((RING_BOUNDS.north + RING_BOUNDS.south) / 2)}), o = abs(q - b) - vec2(${f(REACH[0])}, ${f(REACH[1])}) + ${f(RING_BOUNDS.cornerR)}; float d = abs(length(max(o, 0.0)) + min(max(o.x, o.y), 0.0) - ${f(RING_BOUNDS.cornerR)}); /* the ring road's own strip, and the airfield: mown grass */
    vec2 h = abs(q - vec2(${f((AIRBASE.runwayX - 100 - 890) / 2)}, ${f((AIRBASE.runwayZMin + AIRBASE.runwayZMax) / 2)})) - vec2(${f((-890 - AIRBASE.runwayX + 100) / 2)}, ${f((AIRBASE.runwayZMax - AIRBASE.runwayZMin) / 2 + 220)}); vec3 mown = mix(vec3(0.335, 0.385, 0.205), vec3(0.42, 0.42, 0.265), smoothstep(0.3, 0.7, grown)) * (0.85 + 0.3 * tuft) * dGrass;
    float strip = (1.0 - smoothstep(44.0, 50.0 + px, d)) * (1.0 - paved); c = mix(c, mown, strip); c = mix(c, vec3(0.335, 0.34, 0.345) * (0.92 + 0.16 * pn(q * 0.05, 72u)), 1.0 - smoothstep(13.7, 14.3 + px, d)); c = mix(c, mown, 1.0 - smoothstep(-2.0, 2.0 + px, max(h.x, h.y))); if (max(h.x, h.y) < 0.0) c = mix(c, vec3(0.40, 0.40, 0.395), 1.0 - smoothstep(22.5, 23.5 + px, max(abs(q.x - ${f(AIRBASE.runwayX)}), abs(q.y - ${f((AIRBASE.runwayZMin + AIRBASE.runwayZMax) / 2)}) - ${f((AIRBASE.runwayZMax - AIRBASE.runwayZMin) / 2 - 23)}))); }
  c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.80 + 0.12 * smoothstep(0.4, 1.5, px)); /* the picture's own curve gives the colour back */
  c *= 0.90 + 0.20 * pn(q * 0.0011 + 5.0, 71u); return c;
}
`;

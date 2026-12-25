import * as THREE from 'three';
import type { Cell, Gap } from './plan';
import type { Shell } from './shell';
import { sunGate } from '../core/roomlight';
import { shapes, type Part } from './furn';
import { HALL, outfit, rake, type Box, type Card, type Form, type Lamp, type Stuff } from './suites';

/* How the rooms of suites.ts look: veneer, cloth, brushed steel and polished stone instead of plain paint, printed cards of their own, and
   daylight and lamplight worked out for every corner of floor, wall and furniture. Nothing here copies a photograph of the real rooms: none is known. */
export type Fabric = 'oak' | 'cloth' | 'steel' | 'stone' | 'glow';
export const COLOURED = new Set<string>(['oak', 'cloth', 'steel', 'stone', 'glow']);
export const isFabric = (n: string): n is Fabric => COLOURED.has(n);

/* ------------------------------ materials ------------------------------ */
/** a grey tile that repeats, near white, to be multiplied by the colour of the thing; `metres` is its size */
function tile(size: number, metres: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!; let sd = 7; g.fillStyle = '#eee'; g.fillRect(0, 0, size, size); draw(g, () => ((sd = (sd * 16807) % 2147483647) / 2147483647));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / metres, 1 / metres); t.anisotropy = 8; return t;
}
const grey = (v: number, a: number) => `rgba(${v},${v},${v},${a})`;
const GRAIN = (g: CanvasRenderingContext2D, r: () => number) => { // boards 12 cm wide, each cut from another tree
  for (let b = 0; b < 10; b++) { const y = b * 102.4; const l = 216 + r() * 30 | 0; g.fillStyle = `rgb(${l},${l - 5},${l - 11})`; g.fillRect(0, y, 1024, 102.4); for (let i = 0; i < 46; i++) { const v = y + r() * 102, w = 1 + r() * 3; g.strokeStyle = `rgba(96,66,42,${0.04 + r() * 0.09})`; g.lineWidth = w * 0.7; const p = r() * 6.28; g.beginPath(); for (let x = 0; x <= 1024; x += 64) g.lineTo(x, Math.min(y + 101, Math.max(y + 1, v + Math.sin(x / 1024 * 6.2832 + p) * 4 + Math.sin(x / 1024 * 12.566 + p * 2) * 2))); g.stroke(); } g.fillStyle = 'rgba(40,24,12,.32)'; g.fillRect(0, y, 1024, 1.6); g.fillRect(r() * 1024, y, 1.6, 102.4); }
};
const WEAVE = (g: CanvasRenderingContext2D, r: () => number) => { for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) { const v = 178 + ((x + y) / 4 % 2 ? 34 : 0) + r() * 40 | 0; g.fillStyle = grey(v, 1); g.fillRect(x, y, 4, 4); g.fillStyle = grey(40, 0.18); g.fillRect(x, y + 3, 4, 1); } };
const BRUSH = (g: CanvasRenderingContext2D, r: () => number) => { for (let i = 0; i < 1500; i++) { g.fillStyle = grey(r() < 0.5 ? 150 : 255, 0.03 + r() * 0.07); const x = r() * 512, w = 60 + r() * 300, y = r() * 512; g.fillRect(x, y, w, 1); g.fillRect(x - 512, y, w, 1); } for (let i = 0; i < 9; i++) { const s = g.createRadialGradient(256, 256, 0, 256, 256, 40 + r() * 60); s.addColorStop(0, grey(120, 0.07)); s.addColorStop(1, grey(120, 0)); g.setTransform(1, 0, 0, 1, r() * 200 - 100, r() * 200 - 100); g.fillStyle = s; g.fillRect(56, 56, 400, 400); } g.setTransform(1, 0, 0, 1, 0, 0); };
const CHIPS = (g: CanvasRenderingContext2D, r: () => number) => { // four polished tiles of 60 cm with small chips
  for (const [x, y] of [[0, 0], [512, 0], [0, 512], [512, 512]]) { g.save(); g.beginPath(); g.rect(x, y, 512, 512); g.clip(); const b = 226 + r() * 16 | 0; g.fillStyle = `rgb(${b},${b - 2},${b - 7})`; g.fillRect(x, y, 512, 512); for (let i = 0; i < 2600; i++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(150,142,130,${0.2 + r() * 0.3})` : v < 0.8 ? 'rgba(255,253,246,.6)' : `rgba(104,92,80,${0.2 + r() * 0.3})`; const s = 1.5 + r() * 5; g.beginPath(); g.ellipse(x + r() * 512, y + r() * 512, s, s * (0.4 + r() * 0.6), r() * 3, 0, 7); g.fill(); } g.restore(); g.fillStyle = 'rgba(90,86,78,.75)'; g.fillRect(x, y, 512, 2.5); g.fillRect(x, y, 2.5, 512); }
};
export function fabric(n: Fabric, std: (p: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial) {
  if (n === 'oak') return std({ vertexColors: true, map: tile(1024, 1.2, GRAIN), roughness: 0.42, envMapIntensity: 0.5 });
  if (n === 'cloth') { const map = tile(256, 0.18, WEAVE); return std({ vertexColors: true, map, bumpMap: map, bumpScale: 0.6, roughness: 0.96, envMapIntensity: 0.1 }); }
  if (n === 'steel') return std({ vertexColors: true, map: tile(512, 0.7, BRUSH), roughness: 0.34, metalness: 0.72, envMapIntensity: 1 });
  if (n === 'stone') return std({ vertexColors: true, map: tile(1024, 1.2, CHIPS), roughness: 0.24, envMapIntensity: 0.65 });
  const m = std({ color: 0x050505, emissive: 0xffffff, vertexColors: true, roughness: 0.3 }); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb * 1.7;\n#include <emissivemap_fragment>'); }; m.customProgramCacheKey = () => 'suiteglow'; return m;
}

/* ------------------------------ forms ------------------------------ */
function mesh(p: number[], n: number[]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g; }
/** plain uvs in metres are not known for a unit form: one tile per metre of a thing about 60 cm across looks right */
const uvs = (g: THREE.BufferGeometry) => { const P = g.attributes.position, N = g.attributes.normal, u: number[] = []; for (let i = 0; i < P.count; i++) { const a = [N.getX(i), N.getY(i), N.getZ(i)].map(Math.abs); u.push(...(a[1] > 0.6 ? [P.getX(i), P.getZ(i)] : a[0] > a[2] ? [P.getZ(i), P.getY(i)] : [P.getX(i), P.getY(i)]).map(v => v * 0.35)); } g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g; };
function pad() { // a cushion: a box whose edges are cut off, shaded round
  const p: number[] = [], n: number[] = [], k = 0.86, dir: number[][] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], put = (a: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(a[i][0], a[i][1], a[i][2]); n.push(a[i][3], a[i][4], a[i][5]); } };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const u = dir[(a + 1) % 3], v = dir[(a + 2) % 3], w = dir[a], at = (x: number, y: number, z: number) => [0, 1, 2].map(i => u[i] * x + v[i] * y + w[i] * z * s); put([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [...at(x * k, y * k, 1), ...at(x * 0.22, y * 0.22, 0.95)])); }
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const t of [-1, 1]) { const u = dir[(a + 1) % 3], v = dir[(a + 2) % 3], w = dir[a], at = (x: number, y: number, z: number) => [0, 1, 2].map(i => u[i] * x * s + v[i] * y * t + w[i] * z); put([[1, k, -k], [1, k, k], [k, 1, k], [k, 1, -k]].map(([x, y, z]) => [...at(x, y, z), ...at(x === 1 ? 0.95 : 0.3, y === 1 ? 0.95 : 0.3, 0)])); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (const [a, b, c] of [[1, k, k], [k, 1, k], [k, k, 1]]) { p.push(a * x, b * y, c * z); n.push(x * 0.58, y * 0.58, z * 0.58); }
  return uvs(mesh(p, n));
}
function lathe(sides: number, cap: boolean) { const p: number[] = [], n: number[] = []; for (let i = 0; i < sides; i++) { const a = i / sides * 6.28318, b = (i + 1) / sides * 6.28318, A = [Math.sin(a), Math.cos(a)], B = [Math.sin(b), Math.cos(b)]; for (const [q, y] of [[A, -1], [B, -1], [B, 1], [A, -1], [B, 1], [A, 1]] as [number[], number][]) { p.push(q[0], y, q[1]); n.push(q[0], 0, q[1]); } if (cap) { p.push(0, 1, 0, A[0], 1, A[1], B[0], 1, B[1]); n.push(0, 1, 0, 0, 1, 0, 0, 1, 0); } } return uvs(mesh(p, n)); }
function fold() { // hanging cloth in soft folds
  const p: number[] = [], n: number[] = [], N = 36, at = (i: number, y: number) => { const t = i / N * 2 - 1, a = i * 1.05; return [t, y, Math.sin(a) * (0.75 + 0.25 * (y < 0 ? 1 : 0.4))]; }, no = (i: number) => { const v = new THREE.Vector3(-Math.cos(i * 1.05) * 1.2, 0, 1).normalize(); return [v.x, v.y, v.z]; };
  for (let i = 0; i < N; i++) for (const [q, y] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) { p.push(...at(q, y)); n.push(...no(q)); } return uvs(mesh(p, n));
}
let forms: Record<Form, THREE.BufferGeometry> | null = null;
const FORMS = () => forms ??= { pad: pad(), rod: lathe(7, false), disc: lathe(14, true), round: lathe(32, true), ball: uvs(new THREE.SphereGeometry(1, 8, 5).toNonIndexed()), fold: fold(), leaf: shapes().leaf };

/* ------------------------------ light ------------------------------ */
/** Daylight from every window (falling off with distance and angle), light from the lamps overhead, both a little darker low between the furniture.
    The shader has its own simple falloff for such rooms (roomlight.ts, mode 2); the weights returned here make up for it. */
function daylight(c: Cell, lamps: Lamp[]) {
  const wins: number[][] = [], add = (l: Gap[], at: (v: number) => number[], nx: number, nz: number) => { for (const g of l) if (g.outer) { const [x, z] = at((g.a + g.b) / 2); wins.push([x, (g.y0 + g.y1) / 2, z, nx, nz, (g.b - g.a) * (g.y1 - g.y0)]); } };
  add(c.gaps.W, v => [v, 0], 0, -1); add(c.gaps.C, v => [v, -c.D], 0, 1); add(c.gaps.A, v => [0, v], 1, 0); add(c.gaps.B, v => [c.L, v], -1, 0);
  const nx = Math.ceil(c.L / 0.8) + 1, nz = Math.ceil(c.D / 0.8) + 1, G = new Float32Array(nx * nz * 4), lampAt = (x: number, z: number) => lamps.reduce((s, [a, b, hx, hz, y]) => { const u = Math.max(0, Math.abs(x - a) - hx), v = Math.max(0, Math.abs(z - b) - hz), h = Math.max(1, y - 0.8), q = h * h / (h * h + u * u + v * v); return s + q * q; }, 0); let mean = 0, high = 0;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const x = i / (nx - 1) * c.L, z = -k / (nz - 1) * c.D, o = (k * nx + i) * 4; let e = 0, dx = 0, dz = 0; for (const [a, y, b, p, q, A] of wins) { const u = a - x, w = b - z, v = y - 1, d2 = u * u + w * w + v * v, d = Math.sqrt(d2) + 1e-3, face = Math.max(0.03, -(u * p + w * q) / d), s = A * face / (Math.PI * (d2 + A * 0.45)); e += s; dx += s * u / d; dz += s * w / d; } G[o] = e; G[o + 1] = dx; G[o + 2] = dz; G[o + 3] = lampAt(x, z); mean += e; high = Math.max(high, G[o + 3]); }
  mean /= nx * nz; for (let i = 3; i < G.length; i += 4) G[i] /= high || 1; const [day, sun, lamp] = c.light, out = [0, 0, 0, sunGate(c)], floor = c.tread ? (x: number, z: number) => rake(c, x, z) : () => 0;
  return (x: number, y: number, z: number, a: number, b: number, d: number) => {
    const u = Math.min(nx - 1.001, Math.max(0, x / c.L * (nx - 1))), v = Math.min(nz - 1.001, Math.max(0, -z / c.D * (nz - 1))), i = u | 0, k = v | 0, s = u - i, t = v - k, o = (k * nx + i) * 4, w = nx * 4, at = (q: number) => (G[o + q] * (1 - s) + G[o + 4 + q] * s) * (1 - t) + (G[o + w + q] * (1 - s) + G[o + w + 4 + q] * s) * t;
    const e = at(0), lean = a * at(1) + d * at(2), h = Math.max(0, y - floor(x, z)), low = h < 0.72 && b < -0.5 ? 0.42 : b > 0.5 && h > 0.04 && h < 0.36 ? 0.55 : b < 0.5 && h < 1 ? 0.72 + 0.28 * h : 1, D = 0.62 * Math.max(0.12 * e, e * (0.52 + 0.1 * b) + lean * 0.62) + mean * 0.42, far = Math.max(-z, 0), L = b < -0.5 && h > 2 ? 0.66 + 0.2 * at(3) : 0.42 + at(3) * (b > 0.5 ? 0.72 : 0.56);
    out[0] = day * D * low / (0.3 * (0.14 + 0.86 * Math.exp(-far * 0.32)) * (0.8 + 0.34 * d + 0.1 * b)); out[1] = sun * Math.min(3, (0.2 + 1.1 * D) * low / Math.exp(-far * 0.3)); out[2] = lamp * L * low / (0.88 + 0.18 * b); return out; };
}

/** veneer and cloth as they look in a lit room: the picture's own contrast darkens and deepens the mixed colours */
const lift = (s: string, col: number) => { if (s !== 'cloth' && s !== 'oak') return col; const k = s === 'cloth' ? 1.42 : 1.12, m = s === 'cloth' ? 0.36 : 0.14, c = [col >> 16, col >> 8 & 255, col & 255], g = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, q = c.map(v => Math.min(236, Math.round((v + (g - v) * m) * k))); return q[0] << 16 | q[1] << 8 | q[2]; };

/* ------------------------------ a room ------------------------------ */
/** `yield`: a place to stop until the next picture (enter.ts raise) */
export function* suite(sh: Shell, c: Cell): Generator<void> {
  const o = outfit(c), { L, D, H, kind } = c, wet = kind === 'galley' || kind === 'wash', light = daylight(c, o.lamps), rects = o.solids, base: Stuff = kind === 'audi' ? 'cloth' : kind === 'chief' || kind === 'forum' || kind === 'lounge' ? 'oak' : 'stone', tone = kind === 'audi' ? 0x4a5058 : base === 'oak' ? [0x9c7148, 0xb08a60, 0x86603f][c.f % 3] : kind === 'mess' ? [0xd3ccbd, 0xc9cbc3, 0xcbb99c, 0xc6c6c0][c.f] : 0xc4c2b9;
  /** darker close to and under what stands there */
  const shade = (x: number, y: number, z: number, a: number, b: number, d: number) => { const l = light(x, y, z, a, b, d); if (b > 0.9 && flooring) { let k = 0; for (const [x0, z0, x1, z1] of rects) { const u = Math.max(x0 - x, 0, x - x1), v = Math.max(z0 - z, 0, z - z1); if (u < 0.4 && v < 0.4) k = Math.max(k, 1 - Math.hypot(u, v) / 0.4); } const q = (1 - 0.42 * k) * (wet ? 0.8 : 1); l[0] *= q; l[1] *= q; l[2] *= q; } return l; };
  let flooring = false; const laid = function* (s: Stuff | 'ceiling' | 'wc' | 'plain', x0: number, z0: number, x1: number, z1: number, y: number, up: boolean, step: number, col = 0xffffff): Generator<void> { const n = Math.max(1, Math.round((x1 - x0) / step)), m = Math.max(1, Math.round((z1 - z0) / step)), X = (i: number) => x0 + (x1 - x0) * i / n, Z = (i: number) => z0 + (z1 - z0) * i / m; for (let i = 0; i < n; i++) { for (let k = 0; k < m; k++) sh.quad(s, [X(i), y, Z(k)], [X(i + 1), y, Z(k)], [X(i + 1), y, Z(k + 1)], [X(i), y, Z(k + 1)], [0, up ? 1 : -1, 0], col); if (i % 4 === 3) yield; } }, plate = (...a: Parameters<typeof laid>) => { for (const _ of laid(...a)); };
  yield; sh.shade = shade; flooring = true; if (kind === 'audi') hallFloor(); else if (wet) yield* laid('wc', 0, -D, L, 0, 0, true, 0.6); else yield* laid(base, 0, -D, L, 0, 0, true, L * D > 200 ? 0.6 : 0.35, tone); flooring = false; yield;
  yield* laid('ceiling', 0, -D, L, 0, H, false, 1.2); yield; for (const w of ['W', 'C', 'A', 'B'] as const) { sh.wall(w, 0, H, wet ? 'wc' : 'wall'); yield; }
  if (kind === 'mess') for (const z of [-5.9, -11.8]) sh.box('ceiling', 0, H - 0.34, z - 0.16, L, H, z + 0.16, 0xffffff, 'YxX'); // beams over the columns
  if (kind === 'forum' || kind === 'chief' || kind === 'lounge' || kind === 'bureau') { const g = 0.6; for (let x = g; x < L - 0.05; x += g) sh.box('plain', x - 0.008, H - 0.006, -D, x + 0.008, H, 0, 0xc9cbc8, 'YzZ'); for (let z = -g; z > -D + 0.05; z -= g) sh.box('plain', 0, H - 0.006, z - 0.008, L, H, z + 0.008, 0xc9cbc8, 'YxX'); } // panels laid in a grid
  if (kind === 'forum' || kind === 'chief') dado(1.22);
  if (kind === 'audi') panels(); yield;
  const things = new Map<Stuff, Part[]>(); for (const [s, form, x, y, z, a, b, d, col, ry] of o.bits) { if (!things.has(s)) things.set(s, []); things.get(s)!.push([form, x, y, z, a, b, d, ry, lift(s, col)] as unknown as Part); }
  const draw = function* (glow: boolean): Generator<void> { let i = 0; for (const b of o.boxes) if ((b[0] === 'glow') === glow) { sh.box(b[0], b[1], b[2], b[3], b[4], b[5], b[6], lift(b[0], b[7])); if (++i % 60 === 0) yield; } for (const [s, l] of things) if ((s === 'glow') === glow) for (let k = 0; k < l.length; k += 60) { sh.parts(l.slice(k, k + 60), s, FORMS()); yield; } }; yield* draw(false);
  for (const [x, z, a, b, y] of o.lamps) sh.box('frame', x - a, y, z - b, x + a, y + 0.05, z + b); sh.shade = null; yield* draw(true);
  for (const [x, z, a, b, y] of o.lamps) { if (a > 0.25 && b < 0.2) for (const e of [-0.06, 0.06]) sh.box('lamp', x - a + 0.03, y - 0.022, z + e - 0.014, x + a - 0.03, y, z + e + 0.014, 0xffffff, 'Y'); else sh.box('lamp', x - a + 0.02, y - 0.004, z - b + 0.02, x + a - 0.02, y, z + b - 0.02, 0xffffff, 'Y'); if (y < H - 0.2 && kind !== 'audi') for (const e of [-1, 1]) sh.box('rail', x - 0.006, y + 0.05, z + e * b * 0.7 - 0.006, x + 0.006, H, z + e * b * 0.7 + 0.006); }
  for (const [name, x, y, z, ry, w, h] of o.cards as Card[]) sh.cards.push({ name, at: c.m.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)), w, h });

  /** wood up to the window sills */
  function dado(h: number) {
    for (const w of ['W', 'C', 'A', 'B'] as const) { const along = w === 'W' || w === 'C', hi = along ? L : 0;
      const piece = (a: number, b: number, y0: number, y1: number, t: number, col: number) => { const [x0, z0, x1, z1] = w === 'W' ? [a, -t, b, 0] : w === 'C' ? [a, -D, b, -D + t] : w === 'A' ? [0, a, t, b] : [L - t, a, L, b]; sh.box('oak', x0, y0, z0, x1, y1, z1, col); };
      const run = (a: number, b: number, y: number) => { if (b - a < 0.03) return; const n = Math.max(1, Math.round((b - a) / 0.8)), d = (b - a) / n; for (let i = 0; i < n; i++) piece(a + i * d + (i ? 0.0015 : 0), a + (i + 1) * d - 0.0015, 0.1, y - 0.04, 0.018, tone); piece(a, b, y - 0.04, y, 0.034, 0x7a5230); };
      let p = along ? 0 : -D; for (const g of [...c.gaps[w].filter(g => g.y0 < h).sort((a, b) => a.a - b.a), { a: hi + 0.07, b: hi, y0: 0 }]) { run(p, g.a - 0.07, h); if (g.y0 > 0.3) run(Math.max(p, g.a - 0.07), Math.min(hi, g.b + 0.07), g.y0 - 0.04); p = Math.max(p, g.b + 0.07); } }
  }
  function hallFloor() { // the stage with its steps, the flat, the aisle and the tiers
    const q = HALL, tierAt = (i: number) => q.tier + i * q.deep, OAK = 0xa87a4c; plate('oak', 0, -D, q.stage, 0, q.rise, true, 0.7, OAK); plate(base, q.stage, -D, q.tier, 0, 0, true, 0.45, tone);
    sh.box('oak', q.stage - 0.02, 0, -D, q.stage + 0.02, q.rise, 0, 0x7a5230, 'xYzZ'); sh.box('oak', q.stage - 0.06, q.rise - 0.05, -D, q.stage + 0.04, q.rise + 0.004, 0, 0x6e4a30, 'xzZ');
    for (const z of [-1.5, -D + 0.3]) for (let i = 0; i < 3; i++) sh.box('oak', q.stage + i * q.step, 0, z, q.stage + (i + 1) * q.step, q.rise * (3 - i) / 4, z + 1.2, i % 2 ? 0x96683f : OAK, 'x');
    for (let i = 0; i < q.tiers; i++) { const x0 = tierAt(i), x1 = i === q.tiers - 1 ? L : tierAt(i + 1), y = (i + 1) * q.up; plate(base, x0, -D, x1, 0, y, true, 0.48, tone); for (let z = -D; z < -0.01; z += D / 8) sh.quad(base, [x0, y - q.up, z], [x0, y - q.up, z + D / 8], [x0, y, z + D / 8], [x0, y, z], [-1, 0, 0], 0x3c4148); sh.box('steel', x0 - 0.012, y - 0.03, -D, x0 + 0.03, y + 0.003, 0, 0x8d8f8c, 'zZ'); }
  }
  function panels() { // veneered boards with dark joints between the windows, upholstered fields at the back, a stepped ceiling
    const skip = (w: 'W' | 'C', a: number, b: number, y0: number, y1: number) => c.gaps[w].some(g => g.a - 0.08 < b && g.b + 0.08 > a && g.y0 - 0.06 < y1 && g.y1 + 0.08 > y0);
    for (const w of ['W', 'C'] as const) { const z = w === 'W' ? 0 : -D, e = w === 'W' ? -1 : 1, X = [HALL.stage + 0.02]; for (const g of c.gaps[w]) X.push(g.a - 0.09, g.b + 0.09); X.push(L); X.sort((a, b) => a - b); const Y = [0.1, 1.2, 2.4, 3.6, 4.9, 6.2]; for (const g of c.gaps[w]) Y.push(g.y0 - 0.07, g.y1 + 0.09); Y.sort((a, b) => a - b);
      for (let i = 0; i < X.length - 1; i++) { const n = Math.max(1, Math.round((X[i + 1] - X[i]) / 0.62)), d = (X[i + 1] - X[i]) / n; if (d < 0.02 || X[i] < HALL.stage) continue; for (let j = 0; j < n; j++) for (let k = 0; k < Y.length - 1; k++) { const x0 = X[i] + j * d, x1 = x0 + d, y0 = Math.max(Y[k], 0.1), y1 = Y[k + 1]; if (y1 - y0 < 0.03 || y1 > 6.21 || skip(w, x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02)) continue; const t = 0.03 + ((i + j) % 2) * 0.035; sh.box('oak', x0 + 0.012, y0, Math.min(z, z + e * t), x1 - 0.012, y1, Math.max(z, z + e * t), [0xb58a5c, 0xa97f52, 0xbd9266][(i * 3 + j * 5 + k) % 3], w === 'W' ? 'Z' : 'z'); } } }
    for (let z = -D + 0.1; z < -0.2; z += (D - 0.2) / 10) for (const [y0, y1] of [[1.35, 2.9], [2.95, 4.5], [4.55, 6.2]]) if (!c.gaps.B.some(g => g.a < z + 1 && g.b > z && g.y0 < y1 && g.y1 > y0)) sh.box('cloth', L - 0.07, y0, z + 0.015, L, y1, z + (D - 0.2) / 10 - 0.015, 0x5c4a45, 'X');
    for (let i = 0, x = HALL.stage; x < L - 0.2; x += 2.75, i++) sh.box('ceiling', x + 0.12, H - 0.36 + (i % 2) * 0.06, -D + 0.5, Math.min(L - 0.2, x + 2.63), H - 0.3 + (i % 2) * 0.06, -0.5, 0xffffff);
  }
}

/* ------------------------------ printed cards ------------------------------ */
const S = 2048; type R = [number, number, number, number];
const CARD: Record<string, R> = { grain: [0, 0, 1640, 130], window0: [0, 140, 760, 128], window1: [770, 140, 760, 128], window2: [0, 278, 760, 128], window3: [770, 278, 760, 128], screen: [0, 420, 1000, 560], agenda: [1010, 420, 1000, 560], slide: [0, 990, 1000, 560], menu0: [1540, 0, 250, 350], menu1: [1795, 0, 250, 350], thrift: [1010, 990, 330, 446], plate: [1350, 990, 330, 446], queue: [1690, 990, 330, 446], hygiene: [1010, 1446, 330, 446], hands: [1350, 1446, 330, 446], plan: [0, 1560, 800, 410], ink: [1010, 1900, 420, 148], map: [1690, 1446, 350, 230] };
export const cardUV = (k: string): R => { const [x, y, w, h] = CARD[k]; return [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S]; };
/** Usual sayings and lists; nothing quotes a real board, menu or programme of the school. */
export function cardSheet() {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, KAI = '"STXingkai","华文行楷","STKaiti","KaiTi",serif', HEI = '"Microsoft YaHei","PingFang SC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const field = (k: string, col: string) => { const r = CARD[k]; g.fillStyle = col; g.fillRect(...r); return r; }, text = (t: string, x: number, y: number, size: number, col: string, font = HEI, max = 9999, bold = true) => { g.fillStyle = col; g.font = `${bold && font === HEI ? 600 : 400} ${size}px ${font}`; g.fillText(t, x, y, max); };
  { const [x, y, w, h] = field('grain', '#8f1c16'); text('一粥一饭　当思来处不易　　半丝半缕　恒念物力维艰', x + w / 2, y + h / 2, 62, '#f7dfa0', KAI, w - 60); }
  ['一号窗口　大众菜', '二号窗口　面食', '三号窗口　米饭套餐', '四号窗口　汤粥'].forEach((t, i) => { const [x, y, w, h] = field('window' + i, '#a3221b'); g.fillStyle = '#fbf0d2'; g.fillRect(x + 10, y + 10, w - 20, h - 20); text(t, x + w / 2, y + h / 2 + 3, 64, '#8f1c16', HEI, w - 60); });
  [['番茄炒蛋', '青椒肉丝', '土豆烧鸡', '清炒时蔬', '麻婆豆腐', '紫菜蛋汤'], ['米饭', '馒头', '面条', '包子', '小米粥', '豆浆']].forEach((l, i) => { const [x, y, w, h] = field('menu' + i, i ? '#22506b' : '#2f5b45'); text(i ? '主食' : '今日菜单', x + w / 2, y + 36, 34, '#fff3cf'); g.fillStyle = '#f6f2e4'; g.fillRect(x + 12, y + 64, w - 24, h - 76); l.forEach((t, k) => { text(t, x + w / 2, y + 90 + k * 45, 27, '#2a2f2c', HEI, w, false); g.fillStyle = '#d6d0bd'; g.fillRect(x + 24, y + 111 + k * 45, w - 48, 1.5); }); });
  const poster = (k: string, a: string, b: string[], bg: string, ink: string, draw: (x: number, y: number) => void) => { const [x, y, w, h] = field(k, '#c4c8c8'); g.fillStyle = bg; g.fillRect(x + 8, y + 8, w - 16, h - 16); draw(x + w / 2, y + 150); text(a, x + w / 2, y + 296, 58, ink, KAI, w - 40); b.forEach((t, i) => text(t, x + w / 2, y + 356 + i * 36, 24, ink, HEI, w - 40, false)); };
  const bowl = (x: number, y: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, 84, 0, Math.PI); g.fill(); g.fillRect(x - 34, y + 78, 68, 14); g.fillStyle = '#fffdf4'; g.beginPath(); g.ellipse(x, y, 84, 20, 0, 0, 7); g.fill(); };
  poster('thrift', '爱惜粮食', ['吃多少　取多少'], '#f5ecd2', '#7a2a1c', (x, y) => { bowl(x, y, '#b8452e'); g.strokeStyle = '#c79a35'; g.lineWidth = 5; for (const e of [-1, 0, 1]) { g.beginPath(); g.moveTo(x, y - 8); g.quadraticCurveTo(x + e * 20, y - 60, x + e * 52, y - 96); g.stroke(); g.fillStyle = '#d9ad45'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(x + e * (18 + i * 6) + (i % 2 ? 7 : -7), y - 46 - i * 9, 5, 10, e * 0.5, 0, 7); g.fill(); } } });
  poster('plate', '光盘行动', ['不剩饭　不剩菜'], '#e6efe2', '#2c5a3c', (x, y) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 92, 0, 7); g.fill(); g.strokeStyle = '#7ea588'; g.lineWidth = 5; g.stroke(); g.beginPath(); g.arc(x, y, 62, 0, 7); g.stroke(); g.lineWidth = 11; g.strokeStyle = '#3f8a57'; g.beginPath(); g.moveTo(x - 28, y + 2); g.lineTo(x - 6, y + 26); g.lineTo(x + 36, y - 24); g.stroke(); });
  poster('queue', '文明排队', ['先来后到　不推不挤'], '#e4ebf3', '#27466f', (x, y) => { for (let i = 0; i < 4; i++) { const u = x - 96 + i * 64; g.fillStyle = ['#3f6fa3', '#d08a3a', '#4c8a5d', '#a84a3c'][i]; g.beginPath(); g.arc(u, y - 46, 20, 0, 7); g.fill(); g.beginPath(); g.roundRect(u - 23, y - 20, 46, 92, 18); g.fill(); } });
  poster('hygiene', '讲究卫生', ['餐具放回　桌面擦净'], '#f3f1ea', '#40515a', (x, y) => { bowl(x, y + 10, '#5b88a0'); g.fillStyle = '#9cc4d4'; for (const [a, b, r] of [[-46, -50, 13], [-6, -76, 18], [40, -46, 11]]) { g.beginPath(); g.arc(x + a, y + b, r, 0, 7); g.fill(); } });
  poster('hands', '饭前洗手', ['湿　搓　冲　捧　擦'], '#e2eef2', '#1f5a72', (x, y) => { g.fillStyle = '#4f9cbc'; g.beginPath(); g.moveTo(x, y - 100); g.bezierCurveTo(x + 90, y + 10, x + 62, y + 84, x, y + 84); g.bezierCurveTo(x - 62, y + 84, x - 90, y + 10, x, y - 100); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(x - 24, y + 24, 11, 28, 0.4, 0, 7); g.fill(); });
  { const [x, y, w, h] = CARD.screen, k = g.createLinearGradient(x, y, x, y + h); k.addColorStop(0, '#123a66'); k.addColorStop(1, '#2f6c9c'); g.fillStyle = k; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x + i * 190, y + h); g.lineTo(x + i * 190 + 260, y); g.lineTo(x + i * 190 + 320, y); g.lineTo(x + i * 190 + 60, y + h); g.fill(); } text('太和中学', x + w / 2, y + 220, 118, '#fff', KAI); text('报　告　厅', x + w / 2, y + 370, 64, '#e4edf5'); }
  { const [x, y, w, h] = field('agenda', '#f3f5f6'); g.fillStyle = '#1f4e8c'; g.fillRect(x, y, w, 110); text('工作例会', x + w / 2, y + 58, 60, '#fff'); ['一、上周工作小结', '二、本周重点安排', '三、安全与后勤', '四、讨论'].forEach((t, i) => { g.textAlign = 'left'; text(t, x + 140, y + 190 + i * 84, 46, '#2b3238', HEI, w, false); g.textAlign = 'center'; }); void h; }
  { const [x, y] = field('slide', '#fbfaf5'); text('函数的图象与性质', x + 500, y + 74, 52, '#24435f'); g.strokeStyle = '#33454f'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 90, y + 330); g.lineTo(x + 560, y + 330); g.moveTo(x + 320, y + 130); g.lineTo(x + 320, y + 520); g.stroke(); g.strokeStyle = '#b8402e'; g.lineWidth = 5; g.beginPath(); for (let i = -190; i <= 190; i += 5) g.lineTo(x + 320 + i, y + 470 - i * i / 115); g.stroke(); g.textAlign = 'left'; ['y = -x² + 4', '对称轴 x = 0', '最大值 4'].forEach((t, i) => text(t, x + 640, y + 230 + i * 80, 40, '#2b3238', HEI, 340, false)); g.textAlign = 'center'; }
  { const [x, y] = field('plan', '#f6f8f8'); g.textAlign = 'left'; text('本周安排', x + 40, y + 50, 44, '#1f3f8f', KAI); ['周一　例会', '周二　巡查记录', '周三　资料归档', '周四　走访班级', '周五　小结'].forEach((t, i) => text(t, x + 60 + (i % 2) * 24, y + 120 + i * 56, 36, i === 2 ? '#b8322a' : '#23272b', KAI)); g.strokeStyle = '#1f3f8f'; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.strokeRect(x + 470, y + 80 + i * 74, 130, 44); if (i < 3) { g.beginPath(); g.moveTo(x + 535, y + 124 + i * 74); g.lineTo(x + 535, y + 154 + i * 74); g.stroke(); } } g.textAlign = 'center'; }
  { const [x, y, w, h] = field('ink', '#4a2f1f'); g.fillStyle = '#f1ead8'; g.fillRect(x + 9, y + 9, w - 18, h - 18); text('宁静致远', x + w / 2 - 10, y + h / 2 + 2, 78, '#1b1917', KAI); g.fillStyle = '#b3261c'; g.fillRect(x + w - 38, y + h - 40, 17, 17); }
  { const [x, y, w, h] = field('map', '#b9bec0'); g.fillStyle = '#f8f8f4'; g.fillRect(x + 6, y + 6, w - 12, h - 12); g.fillStyle = '#2f6b54'; g.fillRect(x + 6, y + 6, w - 12, 42); text('办公室守则', x + w / 2, y + 28, 26, '#fff'); ['热情接待　耐心答复', '资料归位　桌面整洁', '节约用电　人走灯灭', '下班关窗　锁好门柜'].forEach((t, i) => text(t, x + w / 2, y + 74 + i * 38, 22, '#2b2f33', HEI, w, false)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

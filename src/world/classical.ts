import * as THREE from 'three';
import { bmats } from './buildings';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { foldGate, panelDoor, rebuiltAt } from './fittings';
import { T, canvas, heightToNormal, textTexture, toTex, KAI } from '../core/textures';
import { patch } from './teachmats';
import { fadedPaint, oldBrick } from './aging';
import { tmats, curvedRoof, hipGable, RoofKind } from './traditional';
import { bar, brace, bracketRing, dragonPanel, drum, finial, flameBoard, fretwork, gateBeam, seatRail } from './timber';

/* Garden & gate architecture of 太和中学: corridor, pavilions, double-eave gate, old hall. */

type Adder = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, o?: any) => void };

/**
 * Polygonal curved roof (攒尖) built as a lathe: `sides` facets, concave profile with
 * upturned eaves. r1 > 0 makes a truncated skirt (lower eave of a double roof).
 */
export function polyRoof(b: Adder, o: { m: THREE.Matrix4; r: number; rise: number; sides: number; tiles: RoofKind; r1?: number; finial?: 'gourd' | 'spike' | false; up?: number }) {
  const mats = tmats(), rm = mats.ridge[o.tiles];
  const N = 14, r1 = o.r1 ?? 0, half = Math.PI / o.sides, ca = Math.cos(half), sa = Math.sin(half), lift = 0.085 * o.r * (o.up ?? 1), thick = 0.16;
  // t: 0 eave → 1 apex; k: 0 middle of a side → 1 corner, where the eave turns up
  const rad = (t: number) => Math.max(o.r - (o.r - r1) * t, 0.001);
  const high = (t: number, k: number) => o.rise * (0.25 * t + 0.75 * t * t) + 0.042 * o.r * Math.pow(1 - t, 4) + lift * Math.pow(Math.abs(k), 3.2) * Math.pow(1 - t, 2);
  const top: number[] = [], uv: number[] = [], bot: number[] = [], band: number[] = [], M = 10, slope = Math.hypot((o.r - r1) * ca, o.rise) * 1.06;
  const geo = (p: number[], u?: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (u) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return g; };
  for (let f = 0; f < o.sides; f++) {
    const am = 2 * f * half, nx = Math.sin(am), nz = Math.cos(am), at = (t: number, k: number, dy = 0): [number, number, number] => { const a = rad(t) * ca, w = rad(t) * sa * k; return [nx * a + nz * w, high(t, k) + dy, nz * a - nx * w]; };
    const V = (t: number, k: number, dy = 0) => new THREE.Vector3(...at(t, k, dy));
    for (let j = 0; j < M; j++) {
      const k0 = -1 + 2 * j / M, k1 = -1 + 2 * (j + 1) / M;
      for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, q = [[t0, k0], [t0, k1], [t1, k1], [t0, k0], [t1, k1], [t1, k0]]; for (const [t, k] of q) { top.push(...at(t, k)); uv.push(rad(t) * sa * k, t * slope); } for (const [t, k] of [...q].reverse()) bot.push(...at(t, k, -thick)); }
      band.push(...at(0, k0), ...at(0, k0, -thick - 0.08), ...at(0, k1, -thick - 0.08), ...at(0, k0), ...at(0, k1, -thick - 0.08), ...at(0, k1));
    }
    // rows of round tiles, each with its end cap and drip, and the rafters under them
    const wide = o.r * sa, n = Math.max(3, Math.round(2 * wide / 0.3)), into = (u: number) => Math.min(1, (o.r - Math.abs(u) / sa) / (o.r - r1));
    for (let i = 0; i < n; i++) {
      const u = -wide + (i + 0.5) * 2 * wide / n, end = into(u); if (end < 0.06) continue;
      const pts: THREE.Vector3[] = []; for (let q = 0; q <= 8; q++) { const t = end * q / 8; pts.push(V(t, THREE.MathUtils.clamp(u / Math.max(rad(t) * sa, 1e-3), -1, 1), 0.04)); }
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.07, 5, false), rm, o.m);
      b.add(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 12), rm, o.m.clone().multiply(mat4(pts[0].x, pts[0].y - 0.02, pts[0].z, am, 1, 1, 1, Math.PI / 2)), { cast: false });
      b.add(new THREE.BoxGeometry(0.2, 0.1, 0.045), rm, o.m.clone().multiply(mat4(pts[0].x + nz * 0.15, pts[0].y - 0.08, pts[0].z - nx * 0.15, am)), { cast: false });
    }
    const m = Math.round(2 * wide / 0.22); for (let i = 0; i < m; i++) { const u = -wide + (i + 0.5) * 2 * wide / m, t0 = 0.05 / ((o.r - r1) * ca), t1 = Math.min(1.1 / ((o.r - r1) * ca), into(u) - 0.03, 0.95); if (t1 > t0 + 0.04) bar(b, o.m, V(t0, u / (rad(t0) * sa), -thick - 0.035), V(t1, u / (rad(t1) * sa), -thick - 0.035), 0.065, mats.bracket); }
    // hip ridge, running out into a turned-up corner
    const hip = Array.from({ length: 13 }, (_, i) => V(i / 12, 1, 0.1)), tip = hip[0].clone().add(new THREE.Vector3(hip[0].x, 0, hip[0].z).normalize().multiplyScalar(0.16)); tip.y += 0.13 * (o.up ?? 1);
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([tip, ...hip]), 20, 0.085 + o.r * 0.008, 6, false), rm, o.m); b.add(new THREE.SphereGeometry(0.1 + o.r * 0.008, 8, 6), rm, o.m.clone().multiply(mat4(tip.x, tip.y, tip.z)), { cast: false });
  }
  b.add(geo(top, uv), mats.roof[o.tiles], o.m); b.add(geo(bot), mats.under, o.m); b.add(geo(band), rm, o.m);
  if (o.finial !== false && r1 === 0) { const spike = o.finial === 'spike'; b.add(finial(1.1, spike ? 0.45 : 1), spike ? rm : mats.gold, o.m.clone().multiply(mat4(0, o.rise - 0.06, 0))); }
}

/** Hexagonal pavilion with double eaves (重檐六角亭) on a stone base: a glazed storey with red frames between the two green roofs; `base` = platform height above ground. */
export function hexPavilion(b: Adder, o: { x: number; z: number; y?: number; r: number; colH: number; tiles: RoofKind; ry?: number }) {
  const mats = tmats();
  const m0 = mat4(o.x, o.y ?? 0, o.z, o.ry ?? 0);
  const L = (x: number, y: number, z: number, ry = 0) => m0.clone().multiply(mat4(x, y, z, ry));
  const P = 0.45;
  b.add(new THREE.CylinderGeometry(o.r + 0.9, o.r + 1.0, P, 6), mats.stone, L(0, P / 2, 0, Math.PI / 6), { uv: 'box', uvScale: 2.4 });
  for (let k = 0; k < 6; k++) { // the columns stand under the corners of the roof; the open side looks along +z
    const a = ((k - 0.5) / 6) * Math.PI * 2, am = (k / 6) * Math.PI * 2, ap = o.r * Math.cos(Math.PI / 6);
    const C = L(Math.sin(a) * o.r, 0, Math.cos(a) * o.r), S = (y: number, z = 0) => L(Math.sin(am) * (ap + z), y, Math.cos(am) * (ap + z), am);
    b.add(new THREE.CylinderGeometry(0.16, 0.18, o.colH, 14), mats.column, C.clone().multiply(mat4(0, P + o.colH / 2, 0)));
    b.add(drum(0.19), mats.whiteStone, C.clone().multiply(mat4(0, P, 0)));
    // painted beams, open fretwork under them, leaning benches on five sides
    b.add(new THREE.BoxGeometry(o.r + 0.2, 0.32, 0.2), mats.beam, S(P + o.colH - 0.16), { uvScale: [1, 1] });
    fretwork(b, S(P + o.colH - 0.32), o.r - 0.36, 0.3, mats.column);
    if (k !== 0) seatRail(b, S(P), o.r - 0.36, mats.column);
  }
  b.add(new THREE.CylinderGeometry(o.r + 0.28, o.r + 0.28, 0.14, 6), mats.bracket, L(0, P + o.colH + 0.07, 0, Math.PI / 6));
  const r2 = o.r * 0.8, y1 = P + o.colH + 0.05, y2 = y1 + 0.62, h2 = 1.3, pane = std({ color: 0xcfc9ba, roughness: 0.5, snow: 0 });
  polyRoof(b, { m: L(0, y1, 0), r: o.r + 1.3, r1: r2 - 0.1, rise: 0.85, sides: 6, tiles: o.tiles, up: 1.7 });
  for (let k = 0; k < 6; k++) { // the low upper storey: posts, pale panes in red frames, a painted beam under the eaves
    const a = ((k - 0.5) / 6) * Math.PI * 2, am = (k / 6) * Math.PI * 2, ap = r2 * Math.cos(Math.PI / 6), S = (x: number, y: number, z = 0) => L(Math.sin(am) * (ap + z), y, Math.cos(am) * (ap + z), am).multiply(mat4(x, 0, 0));
    b.add(new THREE.CylinderGeometry(0.11, 0.11, h2, 10), mats.column, L(Math.sin(a) * r2, y2 + h2 / 2, Math.cos(a) * r2)); b.add(new THREE.BoxGeometry(r2, h2, 0.06), pane, S(0, y2 + h2 / 2, -0.04));
    for (const y of [0.05, 0.42, 0.84]) b.add(new THREE.BoxGeometry(r2, 0.08, 0.1), mats.column, S(0, y2 + y)); for (const x of [-0.25, 0, 0.25]) b.add(new THREE.BoxGeometry(0.06, 0.84, 0.09), mats.column, S(x * r2, y2 + 0.42), { cast: false });
    b.add(new THREE.BoxGeometry(r2 + 0.15, 0.36, 0.16), mats.beam, S(0, y2 + h2 - 0.18), { uvScale: [1, 1] });
  }
  b.add(new THREE.CylinderGeometry(r2 + 0.2, r2 + 0.2, 0.12, 6), mats.bracket, L(0, y2 + h2 + 0.06, 0, Math.PI / 6));
  polyRoof(b, { m: L(0, y2 + h2 + 0.05, 0), r: r2 + 1.25, rise: 2.35, sides: 6, tiles: o.tiles, up: 2.2, finial: 'spike' });
  rebuiltAt(o.x, o.z, 2 * o.r + 3, 2 * o.r + 3, 9.8);
}

/**
 * Long covered corridor (长廊) from (x0,z0) to (x1,z1): red columns, painted beams,
 * benches and a green glazed gable roof. Returns the frame for adding a pavilion.
 */
export function corridorRun(b: Adder, x0: number, z0: number, x1: number, z1: number, o: { width?: number; colH?: number; tiles?: RoofKind; skip?: [number, number] } = {}) {
  const mats = tmats();
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const ry = Math.atan2(-dz, dx);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const m0 = mat4(cx, 0, cz, ry);
  const L = (x: number, y: number, z: number) => m0.clone().multiply(mat4(x, y, z));
  const w = o.width ?? 3, colH = o.colH ?? 2.9, P = 0.35;
  const skip = o.skip;
  const inSkip = (x: number) => skip && x > skip[0] && x < skip[1];
  b.add(new THREE.BoxGeometry(len + 0.8, P, w + 0.8), mats.stone, L(0, P / 2, 0), { uv: 'box', uvScale: 2.4 });
  const n = Math.max(2, Math.round(len / 3));
  const step = len / n;
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + i * step;
    if (inSkip(x)) continue;
    for (const s of [-1, 1]) {
      b.add(new THREE.CylinderGeometry(0.15, 0.16, colH, 10), mats.column, L(x, P + colH / 2, s * w / 2));
      b.add(drum(0.16), mats.whiteStone, L(x, P, s * w / 2));
    }
  }
  const segs: [number, number][] = skip ? [[-len / 2, skip[0]], [skip[1], len / 2]] : [[-len / 2, len / 2]];
  for (const [a, c] of segs) {
    const sl = c - a, sc = (a + c) / 2;
    if (sl < 0.5) continue;
    for (const s of [-1, 1]) {
      b.add(new THREE.BoxGeometry(sl, 0.34, 0.2), mats.beam, L(sc, P + colH - 0.17, s * w / 2), { uvScale: [sl / 3, 1] });
    }
    // between every two columns: open fretwork under the beam, a leaning bench below
    const bays = Math.max(1, Math.round(sl / step)), bw = sl / bays; for (let i = 0; i < bays; i++) for (const s of [-1, 1]) {
      const F = L(a + (i + 0.5) * bw, 0, s * w / 2).multiply(mat4(0, 0, 0, s > 0 ? 0 : Math.PI));
      fretwork(b, F.clone().multiply(mat4(0, P + colH - 0.34, 0)), bw - 0.32, 0.3, mats.column); seatRail(b, F.clone().multiply(mat4(0, P, 0)), bw - 0.32, mats.column);
    }
    curvedRoof(b as any as Batch, { x: 0, y: 0, z: 0, w: sl + 0.9, d: w + 1.6, rise: 1.25, kind: 'gable', tiles: o.tiles ?? 'glazedGreen', lift: 0.35, thick: 0.16, beasts: false, ...placeRoof(m0, sc, P + colH + 0.25) });
  }
  return { m0, len, ry, cx, cz, P, colH };
}

/** Helper: curvedRoof takes x,y,z,ry; compute those for a point in a rotated frame. */
function placeRoof(m0: THREE.Matrix4, lx: number, ly: number) {
  const p = new THREE.Vector3(lx, ly, 0).applyMatrix4(m0);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m0), 'YXZ');
  return { x: p.x, y: p.y, z: p.z, ry: e.y };
}

/** 双亭 in the middle of the corridor: two square pavilions set corner into corner (方胜), the first (−x, −z) nearer the water; each has its own pointed green roof (drone film). */
export function twinPavilion(b: Adder, m: THREE.Matrix4, size: number, colH: number, tiles: RoofKind) {
  const mats = tmats(), L = (x: number, y: number, z: number) => m.clone().multiply(mat4(x, y, z)), h = size / 2, off = 1.2, P = 0.35;
  for (const e of [-1, 1]) {
    const cx = e * off, cz = e * off; b.add(new THREE.BoxGeometry(size + 0.9, P + (e > 0 ? 0 : 0.004), size + 0.9), mats.stone, L(cx, P / 2, cz), { uv: 'box', uvScale: 2.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { if (sx === -e && sz === -e) continue; // the corner that stands inside the other pavilion has no post
      b.add(new THREE.CylinderGeometry(0.17, 0.19, colH, 14), mats.column, L(cx + sx * h, P + colH / 2, cz + sz * h)); b.add(drum(0.19), mats.whiteStone, L(cx + sx * h, P, cz + sz * h)); }
    for (const [x, z, w, d] of [[0, h, size, 0.2], [0, -h, size, 0.2], [h, 0, 0.2, size], [-h, 0, 0.2, size]] as number[][]) b.add(new THREE.BoxGeometry(w + 0.2, 0.36, d + (w > d ? 0 : 0.2)), mats.beam, L(cx + x, P + colH - 0.18, cz + z), { uvScale: [1, 1] });
    seatRail(b, L(cx + e * h, P, cz).multiply(mat4(0, 0, 0, e * Math.PI / 2)), size - 0.4, mats.column); // along the side away from the walk
    polyRoof(b, { m: L(cx, P + colH + 0.05, cz), r: (h + 0.95) * Math.SQRT2, rise: 2.75, sides: 4, tiles, up: 2.3, finial: 'spike' });
  }
  const c = m.elements; rebuiltAt(c[12], c[14], 8.6, 8.6, 8.4);
}

/**
 * 东大门: traditional gate facing +z in its local frame (rotate ry so +z faces the street).
 * five bays with six dark red columns in front, dragon panels in the outermost bays, painted beams with
 * large braces, blue "太和中学" board, double orange glazed roof with an LED screen across the upper storey.
 */
export function eastGate(b0: Batch, o: { x: number; z: number; ry: number }) {
  const mats = tmats();
  const m0 = mat4(o.x, 0, o.z, o.ry);
  const L = (x: number, y: number, z: number, ry = 0) => m0.clone().multiply(mat4(x, y, z, ry));
  const b = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, opt?: any) => b0.add(g, m, mm, opt) };
  const Wd = 16, D = 5.6, colH = 5.5, P = 0.35;
  const xs = [-8, -5.45, -2.9, 2.9, 5.45, 8], zs = [-D / 2, 0, D / 2];
  // the columns stand on two plinths; between them the drive runs through at the level of the street
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(Wd / 2 + 1.5 - 2.35, P, D + 3), mats.stone, L(s * (2.35 + (Wd / 2 + 1.5 - 2.35) / 2), P / 2, 0), { uv: 'box', uvScale: 2.4 });
  const post = patch(std({ color: 0x6e3a3f, roughness: 0.62, snow: 0 }), 'fadedpaint', fadedPaint), dark = patch(std({ color: 0x5a3334, roughness: 0.9, snow: 0 }), 'fadedpaint', fadedPaint), bBlue = std({ color: 0x35404f, roughness: 0.75, snow: 0 }), bGreen = std({ color: 0x3d524c, roughness: 0.75, snow: 0 }), beamRed = std({ color: 0x4f3836, roughness: 0.75, snow: 0 }), rafters: [THREE.Material, THREE.Material] = [std({ color: 0x47504c, roughness: 0.8, snow: 0 }), std({ color: 0x4c3936, roughness: 0.8, snow: 0 })], tips = std({ color: 0xd9d2bf, roughness: 0.7, snow: 0 }), green = std({ color: 0x465c56, roughness: 0.6, snow: 0 }), paint = gateBeam();
  for (const x of xs) for (const z of zs) {
    if (z === 0 && Math.abs(x) > 7) continue; // stands in the wall
    b.add(new THREE.CylinderGeometry(0.33, 0.35, colH, 18), post, L(x, P + colH / 2, z));
    b.add(drum(0.35), mats.whiteStone, L(x, P, z));
  }
  // the outermost bays are closed by a wall in the middle row, with a dragon panel and a small brass board on both faces
  const medalMat = dragonPanel(), gilt = mats.gold, plate = std({ color: 0xc9b083, roughness: 0.5, metalness: 0.2, snow: 0 });
  for (const sx of [-1, 1]) {
    const cx = sx * 6.72; b.add(new THREE.BoxGeometry(2.8, colH - 0.1, 0.4), dark, L(cx, P + colH / 2, 0), { uv: 'box', uvScale: 2 }); b.add(new THREE.BoxGeometry(2.9, 0.5, 0.5), mats.stone, L(cx, P + 0.25, 0), { uv: 'box', uvScale: 1.2 });
    for (const q of [1, -1]) {
      const F = L(cx, P + 2.0, q * 0.2, q > 0 ? 0 : Math.PI); b.add(new THREE.BoxGeometry(2.08, 2.08, 0.08), mats.stone, F, { cast: false }); b.add(new THREE.PlaneGeometry(2.08, 2.08), medalMat, F.clone().multiply(mat4(0, 0, 0.045)), { cast: false });
      b.add(new THREE.BoxGeometry(0.95, 0.56, 0.05), plate, F.clone().multiply(mat4(0, 1.62, 0.02)), { cast: false });
    }
  }
  // one painted beam in every bay under a green plate, with big braces that nearly meet
  const beamY = P + colH - 0.42;
  for (const z of zs) {
    b.add(new THREE.BoxGeometry(Wd + 0.8, 0.2, 0.5), green, L(0, P + colH - 0.1, z)); b.add(new THREE.BoxGeometry(Wd + 0.4, 0.4, 0.3), green, L(0, beamY, z));
    for (let i = 0; i + 1 < xs.length; i++) { const x0 = xs[i] + 0.3, x1 = xs[i + 1] - 0.3, w = x1 - x0, mid = i === 2, F = L((x0 + x1) / 2, beamY, z);
      b.add(new THREE.BoxGeometry(w, 0.42, 0.34), mid ? paint.mid : paint.side, F, { cast: false }); if (z || mid) for (const e of [-1, 1]) brace(b, L(e < 0 ? x0 : x1, beamY - 0.21, z, e < 0 ? 0 : Math.PI), mid ? 1.15 : w * 0.44); }
  }
  for (const x of xs) b.add(new THREE.BoxGeometry(0.34, 0.5, D), green, L(x, beamY + 0.05, 0));
  b.add(new THREE.BoxGeometry(Wd + 1.2, 0.22, D + 1.2), bGreen, L(0, P + colH + 0.11, 0));
  // the layers between beam and brackets: a painted band, a red moulding, a row of round pale rafter heads
  const band = (w: number, d: number, y: number, h: number) => { for (const [len, x, z, ry] of [[w, 0, d / 2, 0], [w, 0, -d / 2, Math.PI], [d, w / 2, 0, Math.PI / 2], [d, -w / 2, 0, -Math.PI / 2]]) {
    b.add(new THREE.BoxGeometry(len, h, 0.05), coinBand(), L(x, y + h / 2, z, ry), { uvScale: [Math.round(len / h / 4), 1], cast: false }); b.add(new THREE.BoxGeometry(len + 0.1, 0.05, 0.12), beamRed, L(x, y - 0.02, z, ry), { cast: false }); b.add(new THREE.BoxGeometry(len + 0.1, 0.04, 0.12), gilt2, L(x, y + h + 0.015, z, ry), { cast: false });
    for (let n = Math.round(len / 0.24), i = 0; i < n; i++) b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8).rotateX(Math.PI / 2), i % 2 ? rafters[1] : tips, L(x, 0, z, ry).multiply(mat4(-len / 2 + (i + 0.5) * len / n, y + h + 0.1, 0.02)), { cast: false }); } }, gilt2 = std({ color: 0x8f7c55, roughness: 0.6, snow: 0 });
  band(Wd + 1.24, D + 1.24, P + colH + 0.0, 0.2);
  // red boards with gilt flames between the bracket sets
  const flames = (w: number, d: number, y: number, h: number) => { for (const [len, x, z, ry] of [[w, 0, d / 2, 0], [w, 0, -d / 2, Math.PI], [d, w / 2, 0, Math.PI / 2], [d, -w / 2, 0, -Math.PI / 2]]) b.add(new THREE.PlaneGeometry(len, h), flameBoard(), L(x, y + h / 2, z, ry), { uvScale: [Math.max(1, Math.round(len / 1.0)), 1], cast: false }); };
  flames(Wd + 0.95, D + 0.95, P + colH + 0.22, 0.85); bracketRing(b, m0, Wd + 0.4, D + 0.4, P + colH + 0.22, 1.0, 0.5, bBlue, bGreen);
  // lower roof
  curvedRoof(b0, { x: o.x, y: P + colH + 1.0, z: o.z, w: Wd + 3.8, d: D + 4.4, rise: 2.4, kind: 'hip', tiles: 'glazedOrange', ry: o.ry, lift: 1.0, tips, rafterMats: rafters });
  // upper storey: a pair of columns at both ends, the LED screen across everything between them
  const uw = 12.2, ud = 3.0, uy0 = P + colH + 2.6, uh = 3.0;
  b.add(new THREE.BoxGeometry(uw, uh, ud), dark, L(0, uy0 + uh / 2, 0), { uv: 'box', uvScale: 2 });
  for (const z of [ud / 2 + 0.05, -ud / 2 - 0.05]) { const ry = z > 0 ? 0 : Math.PI;
    b.add(new THREE.BoxGeometry(uw + 0.6, 0.16, 0.42), bBlue, L(0, uy0 + uh - 0.02, z)); for (const [x, w] of [[-3.65, 2.7], [0, 4.3], [3.65, 2.7]]) b.add(new THREE.BoxGeometry(w, 0.32, 0.3), paint.side, L(x, uy0 + uh - 0.26, z, ry), { cast: false }); for (const e of [-1, 1]) b.add(new THREE.BoxGeometry(0.62, 0.32, 0.3), paint.mid, L(e * 5.62, uy0 + uh - 0.26, z, ry), { cast: false, uvScale: [0.17, 1] });
    for (const x of [-6, -5.2, 5.2, 6]) b.add(new THREE.CylinderGeometry(0.2, 0.2, uh, 14), post, L(x, uy0 + uh / 2, z));
  }
  b.add(new THREE.BoxGeometry(uw + 0.9, 0.16, ud + 0.9), bGreen, L(0, uy0 + uh + 0.2, 0)); flames(uw + 0.8, ud + 0.8, uy0 + uh + 0.28, 0.72); bracketRing(b, m0, uw + 0.3, ud + 0.3, uy0 + uh + 0.28, 0.95, 0.44, bBlue, bGreen);
  const ledMat = ledScreen(['欢迎来到安徽省太和中学', '求真  务实  奋进']), steel = ledCase();
  for (const q of [1, -1]) { const F = L(0, uy0 + 1.72, q * (ud / 2 + 0.1), q > 0 ? 0 : Math.PI); b.add(new THREE.BoxGeometry(10.0, 1.76, 0.16), steel, F, { cast: false }); b.add(new THREE.PlaneGeometry(9.86, 1.64), ledMat, F.clone().multiply(mat4(0, 0, 0.09)), { cast: false }); }
  curvedRoof(b0, { x: o.x, y: uy0 + uh + 0.35, z: o.z, w: uw + 4.0, d: ud + 4.6, rise: 3.0, kind: 'hip', tiles: 'glazedOrange', ry: o.ry, lift: 1.1, tips, rafterMats: rafters });
  // name board: deep blue, gilt characters read right-to-left, dull red frame; hangs in front of the bracket sets and the beam
  const plaque = textTexture('學中和太', { w: 1024, h: 226, bg: '#1a2160', color: '#c39c42', font: KAI, stroke: '#5a4310' });
  const pm = std({ map: plaque, roughness: 0.4, snow: 0, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: 0 });
  withNightEmissive(pm, 0.3); const rim = std({ color: 0x7a4a4c, roughness: 0.5, snow: 0 });
  for (const q of [1, -1]) { // leans forward a little
    const F = L(0, beamY + 0.24, q * (D / 2 + 0.62), q > 0 ? 0 : Math.PI).multiply(mat4(0, 0, 0, 0, 1, 1, 1, 0.09)), put = (w: number, h: number, d: number, x: number, y: number) => b.add(new THREE.BoxGeometry(w, h, d), rim, F.clone().multiply(mat4(x, y, 0)), { cast: false });
    b.add(new THREE.PlaneGeometry(3.7, 0.82), pm, F.clone().multiply(mat4(0, 0, 0.045)), { cast: false }); put(3.7, 0.82, 0.08, 0, 0); for (const e of [-1, 1]) { put(3.92, 0.09, 0.15, 0, e * 0.45); put(0.09, 0.99, 0.15, e * 1.9, 0); }
  }
  rebuiltAt(o.x, o.z, D + 5, Wd + 4.4, 15.6);
  // retractable gate across the central opening
  foldGate(b.add, L(1.15, 0.055, -D / 2 + 0.7, 0), 1.7, std({ color: 0xb9bcbf, roughness: 0.3, metalness: 0.9 }), std({ color: 0x24272a, roughness: 0.5, metalness: 0.4 }));
  // splayed screen walls (八字墙): white, orange tile coping, red lettering toward the street
  for (const [sd, text, dx, dz] of [[1, '自主发展', 4.2, 8.2], [-1, '以人为本', 1.2, 8.6]] as [number, string, number, number][]) {
    const x0 = sd * (Wd / 2 + 0.5), z0 = 0.6, len = Math.hypot(dx, dz), ry = Math.atan2(-dz, sd * dx), cx = x0 + sd * dx / 2, cz = z0 + dz / 2;
    b.add(new THREE.BoxGeometry(len, 3.0, 0.4), mats.whiteWall, L(cx, 1.5, cz, ry), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(len + 0.1, 0.5, 0.5), mats.greyBrick, L(cx, 0.25, cz, ry), { uv: 'box', uvScale: 1.2 });
    const p = new THREE.Vector3(cx, 0, cz).applyMatrix4(m0);
    curvedRoof(b0, { x: p.x, y: 3.0, z: p.z, w: len + 0.4, d: 1.5, rise: 0.55, kind: 'gable', tiles: 'glazedOrange', ry: o.ry + ry, lift: 0.1, thick: 0.12, beasts: false, rafters: false });
    const tex = textTexture(text, { w: 1024, h: 256, color: '#c4211a', font: KAI });
    const mt = std({ map: tex, transparent: true, alphaTest: 0.3, roughness: 0.5, snow: 0 });
    const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)); const f = n.x * sd < 0 ? 1 : -1;   // face the forecourt
    b.add(new THREE.PlaneGeometry(6.4, 1.6), mt, L(cx + n.x * 0.23 * f, 1.8, cz + n.z * 0.23 * f, f > 0 ? ry : ry + Math.PI), { cast: false });
  }
}

/** Brick of the old hall: small, dark grey-brown, every one a little different, in wide pale mortar; one tile = 1.2 m */
let _brick: THREE.Material | null = null;
function hallBrick() {
  if (_brick) return _brick; const S = 1024, { c, g } = canvas(S), h = canvas(S), rnd = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  g.fillStyle = '#6e6a62'; g.fillRect(0, 0, S, S); h.g.fillStyle = '#000'; h.g.fillRect(0, 0, S, S); const rows = 18, n = 5, bh = S / rows, bw = S / n;
  for (let y = 0; y < rows; y++) for (let x = -1; x < n; x++) { const k = (x + n) % n, a = rnd(k + 1, y + 3), t = rnd(k + 7, y + 1), v = 58 + 42 * a, X = x * bw + (y % 2) * bw / 2 + 4 + 5 * t, Y = y * bh + 5, w = bw - 9 - 4 * a, q = bh - 10; g.fillStyle = `rgb(${v + 5 * t | 0},${v | 0},${v - 5 * t | 0})`; h.g.fillStyle = '#fff'; for (const p of [g, h.g]) for (const o of [0, S]) { p.beginPath(); p.roundRect(X + o, Y, w, q, 6); p.fill(); } }
  for (let i = 0; i < 9000; i++) { g.fillStyle = i % 3 ? 'rgba(30,28,26,.35)' : 'rgba(170,164,150,.28)'; const z = 1 + 3 * rnd(i, 5); g.fillRect(rnd(i, 1) * S, rnd(i, 2) * S, z, z); }
  return (_brick = patch(std({ map: toTex(c), normalMap: toTex(heightToNormal(h.c, 1.6), { srgb: false }), roughness: 0.95, envMapIntensity: 0.8 }), 'oldbrick', oldBrick));
}

/** narrow painted band: linked coins in dull blue, green and gold */
let _coin: THREE.Material | null = null;
function coinBand() {
  if (_coin) return _coin; const { c, g } = canvas(256, 64); g.fillStyle = '#2f3c4c'; g.fillRect(0, 0, 256, 64); for (let i = 0; i < 4; i++) { const x = 32 + i * 64; for (const [r, f] of [[29, '#a59468'], [24, i % 2 ? '#4a5f56' : '#6b4640'], [12, '#a59468'], [7, '#2f3c4c']] as [number, string][]) { g.fillStyle = f; g.beginPath(); g.arc(x, 32, r, 0, 7); g.fill(); } }
  g.fillStyle = '#a59468'; g.fillRect(0, 0, 256, 3); g.fillRect(0, 61, 256, 3); return (_coin = std({ map: toTex(c), roughness: 0.75, snow: 0 }));
}

/** two lines of red dots on black, as on the gate's screen; what it says changes from day to day */
function ledScreen(lines: string[]) {
  const W = 2048, H = 340, paint = (ground: string) => { const { c, g } = canvas(W, H); g.fillStyle = ground; g.fillRect(0, 0, W, H); g.fillStyle = '#ff3a24'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff2a00'; g.shadowBlur = 8;
  lines.forEach((t, i) => { g.font = `bold ${i ? 138 : 118}px "SimHei", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif`; g.fillText(t, W / 2, i ? 244 : 92); }); g.shadowBlur = 0; g.fillStyle = 'rgba(16,16,18,0.42)'; for (let x = 0; x < W; x += 6) g.fillRect(x, 0, 1.6, H); for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 1.6);
  return toTex(c, { wrap: false }); };
  const m = std({ map: paint('#17181a'), emissive: 0xffffff, emissiveMap: paint('#000'), emissiveIntensity: 0.9, roughness: 0.4, snow: 0 }); withNightEmissive(m, 2.4); m.userData.minEmissive = 0.9; return m;
}
/** Red board with worn gilt writing. The characters on the hall's board and couplets cannot be read in any photograph we have, so only their size, number and wear are shown. */
function wornBoard(cols: number, rows: number, seed: number) {
  const u = 96, W = cols * u + 60, H = rows * u + 40, { c, g } = canvas(W, H); let k = seed; const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647; g.fillStyle = '#452e2b'; g.fillRect(0, 0, W, H); g.lineCap = 'round';
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = 30 + (i + 0.5) * u, y = 20 + (j + 0.5) * u; for (let q = 0; q < 7; q++) { const h = rnd() < 0.5, a = (rnd() - 0.5) * 52, d = (rnd() - 0.5) * 52, l = 12 + rnd() * 22; g.strokeStyle = `rgba(170,138,88,${0.25 + rnd() * 0.4})`; g.lineWidth = 4 + rnd() * 5; g.beginPath(); g.moveTo(x + (h ? -l : a), y + (h ? d : -l)); g.quadraticCurveTo(x + (h ? 0 : a), y + (h ? d - 4 : 0), x + (h ? l : a - 5), y + (h ? d : l)); g.stroke(); } }
  return std({ map: toTex(c, { wrap: false }), roughness: 0.6, snow: 0 });
}

/** Old brick hall: grey brick, round windows, red door, orange glazed 歇山 roof, side wings. */
export function oldHall(b0: Batch, o: { x: number; z: number; ry: number }) {
  const mats = tmats();
  const m0 = mat4(o.x, 0, o.z, o.ry);
  const L = (x: number, y: number, z: number, ry = 0) => m0.clone().multiply(mat4(x, y, z, ry));
  const b = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, opt?: any) => b0.add(g, m, mm, { ...opt, uvRot: o.ry }) };
  const w = 11, d = 9, h = 6.0, P = 0.5;
  b.add(new THREE.BoxGeometry(w + 1, P, d + 1), mats.stone, L(0, P / 2, 0), { uv: 'box', uvScale: 2.4 });
  b.add(new THREE.BoxGeometry(w, h, d), mats.greyBrick, L(0, P + h / 2, 0), { uv: 'box', uvScale: 1.2 });
  // red door with frame + plaque
  b.add(new THREE.BoxGeometry(2.6, 3.4, 0.2), std({ color: 0x8a1a12, roughness: 0.5 }), L(0, P + 1.7, d / 2 + 0.05));
  b.add(new THREE.BoxGeometry(3.2, 0.3, 0.35), mats.whiteStone, L(0, P + 3.55, d / 2 + 0.1));
  const plaque = textTexture('校史馆', { w: 512, h: 160, bg: '#7a1a12', color: '#f0cf6a', font: KAI, border: '#c49a3a' });
  b.add(new THREE.PlaneGeometry(2.2, 0.7), std({ map: plaque, roughness: 0.4, snow: 0 }), L(0, P + 4.25, d / 2 + 0.03));
  // round windows
  const rim = std({ color: 0xd8d2c4, roughness: 0.7 });
  const glass = std({ color: 0x23302f, roughness: 0.2, metalness: 0.5, snow: 0 });
  for (const sx of [-1, 1]) {
    b.add(new THREE.TorusGeometry(0.75, 0.13, 8, 24), rim, L(sx * 3.4, P + 3.4, d / 2 + 0.05));
    b.add(new THREE.CircleGeometry(0.72, 24), glass, L(sx * 3.4, P + 3.4, d / 2 + 0.02));
    for (const k of [-0.36, 0, 0.36]) b.add(new THREE.BoxGeometry(0.06, 1.4, 0.04), rim, L(sx * 3.4 + k, P + 3.4, d / 2 + 0.06), { cast: false });
  }
  curvedRoof(b0, { x: o.x, y: P + h + 0.15, z: o.z, w: w + 2.4, d: d + 2.4, rise: 3.4, kind: 'hip', tiles: 'glazedOrange', ry: o.ry, lift: 1.1 });
  // side wings (lower, plastered, red signboards)
  for (const sx of [-1, 1]) {
    const wx2 = sx * (w / 2 + 4.2);
    b.add(new THREE.BoxGeometry(8, 3.6, 7), mats.whiteWall, L(wx2, P + 1.8, 0.6), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(5.6, 0.7, 0.08), std({ color: 0xb3140e, roughness: 0.6, snow: 0 }), L(wx2, P + 2.9, 4.15));
    b.add(new THREE.BoxGeometry(1.6, 2.4, 0.1), std({ color: 0x3a2a22, roughness: 0.6 }), L(wx2 + sx * 1.8, P + 1.2, 4.12));
    curvedRoof(b0, { ...wpos(m0, wx2, P + 3.7, 0.6), w: 9.4, d: 8.4, rise: 1.8, kind: 'hip', tiles: 'glazedOrange', lift: 0.6, beasts: false });
  }
}
/**
 * 花戏楼 · 太和山西会馆 (1836), on the north side of the campus north lane. A hip-and-gable main hall
 * (weathered orange tiles, white gables, grey brick, round windows, recessed timber bay with a red door) stands forward
 * of two low flat-roofed ranges edged with orange tiles: porch with red steps on the west, a plain
 * range on the east. o.x/o.z is the main hall's centre; the lane is on the +z side.
 */
export function huaxilou(b0: Batch, o: { x: number; z: number }) {
  const mats = tmats();
  const red = std({ color: 0x8e1d14, roughness: 0.55 });
  const lacquer = std({ color: 0x9a2a1c, roughness: 0.45 });
  const plaster = std({ color: 0xe9e4d8, roughness: 0.9 });
  const P = 0.45, brick = hallBrick();
  // --- the hall itself: brick piers left and right of a recessed timber bay, 歇山 roof (photographs) ---
  const W = 13, D = 7.8, H = 5.2, fz = o.z + D / 2, bay = 4.8, back = 0.9, pier = (W - bay) / 2, bz = fz - back;
  b0.add(new THREE.BoxGeometry(W + 0.5, P, D + 0.7), mats.stone, mat4(o.x, P / 2, o.z + 0.1), { uv: 'box', uvScale: 2.4 });
  b0.add(new THREE.BoxGeometry(W, H, D - back), brick, mat4(o.x, P + H / 2, o.z - back / 2), { uv: 'box', uvScale: 1.2 });
  for (const e of [-1, 1]) b0.add(new THREE.BoxGeometry(pier, H, back + 0.02), brick, mat4(o.x + e * (bay + pier) / 2, P + H / 2, fz - back / 2), { uv: 'box', uvScale: 1.2 });
  hipGable(b0, { x: o.x, y: P + H + 0.08, z: o.z, w: W + 2.0, d: D + 2.0, rise: 3.2, skirt: 2.4, lift: 0.35 });
  const timber = std({ color: 0x3a2d2b, roughness: 0.75, snow: 0 }), doorRed = std({ color: 0x4d3936, roughness: 0.7, snow: 0 }), hole = std({ color: 0x17120f, roughness: 0.9, snow: 0 }), rim = std({ color: 0x857c6c, roughness: 0.9 }), wire = std({ color: 0x4a4238, roughness: 0.7, snow: 0 });
  // the walls carry on up to the underside of the roof, which rises inward: without this the loft and its white gables show from the lane
  b0.add(new THREE.BoxGeometry(W - 0.3, 0.42, D - back - 0.15), brick, mat4(o.x, P + H + 0.21, o.z - back / 2), { uv: 'box', uvScale: 1.2 });
  for (const e of [-1, 1]) b0.add(new THREE.BoxGeometry(pier - 0.15, 0.42, back), brick, mat4(o.x + e * ((bay + pier) / 2 - 0.075), P + H + 0.21, fz - back / 2 - 0.15), { uv: 'box', uvScale: 1.2 });
  b0.add(new THREE.BoxGeometry(bay, 0.62, 0.1), timber, mat4(o.x, P + H + 0.31, bz - 0.05), { cast: false });
  const at = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, opt: any = { cast: false }) => b0.add(new THREE.BoxGeometry(w, h, d), m, mat4(o.x + x, P + y, bz + z), opt);
  // timber frame of the bay: two posts, a beam at 3 m, the screen above it
  for (const e of [-1, 1]) at(0.2, H, 0.24, e * (bay / 2 - 0.1), H / 2, 0.12, timber); at(bay, 0.3, 0.3, 0, 3.0, 0.14, timber); at(bay, 0.26, 0.24, 0, H - 0.2, 0.12, timber); at(bay, H - 3.1, 0.06, 0, (H + 3.1) / 2, 0.02, hole);
  at(1.5, 1.62, 0.1, 0, 4.02, 0.08, doorRed); for (const e of [-1, 1]) for (const k of [1.12, 1.86]) { const w = 0.62, h = 1.46, y = 4.06; for (const q of [-1, 1]) { at(0.08, 1.8, 0.14, e * k + q * (w / 2 + 0.03), 4.05, 0.1, timber); at(w, 0.09, 0.14, e * k, y + q * h / 2, 0.1, timber); } for (let i = 1; i < 7; i++) at(0.022, h, 0.03, e * k - w / 2 + i * w / 7, y, 0.09, timber); for (let i = 1; i < 16; i++) at(w, 0.022, 0.03, e * k, y - h / 2 + i * h / 16, 0.09, timber); }
  b0.add(new THREE.BoxGeometry(2.4, 0.8, 0.06), wornBoard(7, 2, 77), mat4(o.x, P + 4.5, bz + 0.32, 0, 1, 1, 1, 0.12), { cast: false }); // the board: two lines, leaning forward
  // brick under the beam with a plain double door, couplet boards left and right of it
  at(2.1, 2.62, 0.1, 0, 1.31, 0.04, timber); for (const e of [-1, 1]) { at(0.92, 2.46, 0.08, e * 0.47, 1.25, 0.08, doorRed); at(0.92, 0.03, 0.1, e * 0.47, 0.5, 0.08, timber); at(0.92, 0.03, 0.1, e * 0.47, 2.1, 0.08, timber); b0.add(new THREE.TorusGeometry(0.05, 0.012, 6, 16), hole, mat4(o.x + e * 0.12, P + 1.25, bz + 0.14), { cast: false });
    at(0.24, 0.3, 0.3, e * 1.12, 0.15, 0.12, mats.stone); at(0.2, 0.16, 0.16, e * 1.0, 2.52, 0.1, mats.stone); at(0.44, 2.7, 0.06, e * 1.42, 1.62, 0.06, wornBoard(1, 10, e > 0 ? 31 : 53));
    // round windows with a stone rim and diagonal wire
    const x = o.x + e * (bay + pier) / 2, y = P + 3.35; b0.add(new THREE.TorusGeometry(0.60, 0.085, 10, 36).scale(1, 1, 0.7), rim, mat4(x, y, fz + 0.03)); b0.add(new THREE.TorusGeometry(0.5, 0.05, 8, 36), rim, mat4(x, y, fz + 0.03)); b0.add(new THREE.CircleGeometry(0.55, 32), hole, mat4(x, y, fz + 0.015), { cast: false });
    for (const t of [-1, 1]) for (let k = -4; k <= 4; k++) { const u = k * 0.11, l = 2 * Math.sqrt(0.49 * 0.49 - u * u); b0.add(new THREE.BoxGeometry(l, 0.012, 0.012), wire, mat4(x - Math.sin(t * Math.PI / 4) * u, y + Math.cos(t * Math.PI / 4) * u, fz + 0.03, 0, 1, 1, 1, 0, t * Math.PI / 4), { cast: false }); }
    for (let i = 0; i < 4; i++) b0.add(new THREE.BoxGeometry(0.34, 0.16, 0.2 + i * 0.14), i === 1 ? rim : brick, mat4(o.x + e * (bay / 2 + 0.17), P + H - 0.95 + i * 0.17, fz + 0.06 + i * 0.07), { uv: 'box', uvScale: 1.2 }); // corbels at the edge of the bay
  }
  b0.add(new THREE.BoxGeometry(W + 0.06, 0.5, 0.08), mats.stone, mat4(o.x, P + 0.1, fz + 0.03), { uv: 'box', uvScale: 1.2, cast: false }); b0.add(new THREE.BoxGeometry(bay - 0.4, 0.5, back + 0.2), mats.stone, mat4(o.x, P - 0.24, fz - back / 2 + 0.1), { uv: 'box', uvScale: 2.4 });
  // the bronze plate that names the building, on the brick beside the bay
  { const t = textTexture('太和县山西会馆（花戏楼）', { w: 768, h: 420, bg: '#3a2c22', color: '#c79a4a', font: KAI, size: 56 }); b0.add(new THREE.BoxGeometry(0.72, 0.42, 0.03), std({ map: t, roughness: 0.4, metalness: 0.3, snow: 0 }), mat4(o.x - bay / 2 - 0.62, P + 1.45, fz + 0.03), { cast: false }); }
  for (const [w, h, z] of [[5.0, 0.15, 0.62], [4.7, 0.3, 0.3]]) b0.add(new THREE.BoxGeometry(w, h, 0.4), mats.stone, mat4(o.x, h / 2, fz + 0.1 + z), { uv: 'box', uvScale: 2.4 });
  rebuiltAt(o.x, o.z, W + 3.4, D + 3.4, 11.5, false);
  // --- low flat-roofed ranges ---
  const glass = std({ color: 0x1f2826, roughness: 0.25, metalness: 0.4, snow: 0 });
  const range = (x0: number, x1: number, D2: number, porch: boolean) => {
    const LW = x1 - x0, lx = (x0 + x1) / 2, LH = 3.7, lz = o.z - 0.9, front = lz + D2 / 2;
    b0.add(new THREE.BoxGeometry(LW + 0.4, P, D2 + 0.6), mats.stone, mat4(lx, P / 2, lz), { uv: 'box', uvScale: 2.4 });
    const wallD = porch ? D2 - 1.9 : D2;
    b0.add(new THREE.BoxGeometry(LW, LH, wallD), mats.greyBrick, mat4(lx, P + LH / 2, lz - (D2 - wallD) / 2), { uv: 'box', uvScale: 1.2 });
    const wz0 = lz - (D2 - wallD) / 2 + wallD / 2, n = Math.max(3, Math.round(LW / 3.3)), bay = LW / n;
    for (let i = 0; i < n; i++) {
      const k = x0 + (i + 0.5) * bay, door = i === Math.floor(n / 2);
      if (door) panelDoor(b0.add.bind(b0), mat4(k, P, wz0), 1.9, 2.75, lacquer, lattice0(), glass, mats.stone); else b0.add(new THREE.BoxGeometry(1.8, 1.6, 0.1), glass, mat4(k, P + 1.95, wz0 + 0.02), { cast: false });
      if (!door) {
        for (let q = 0; q <= 6; q++) b0.add(new THREE.BoxGeometry(0.04, 1.6, 0.05), lattice0(), mat4(k - 0.9 + q * 0.3, P + 1.95, wz0 + 0.07), { cast: false });
        for (let q = 0; q <= 4; q++) b0.add(new THREE.BoxGeometry(1.8, 0.04, 0.05), lattice0(), mat4(k, P + 1.15 + q * 0.4, wz0 + 0.07), { cast: false });
        b0.add(new THREE.BoxGeometry(2.0, 0.1, 0.24), mats.stone, mat4(k, P + 1.1, wz0 + 0.08), { cast: false });
      }
    }
    if (porch) {
      for (let i = 0; i <= n; i++) {
        const k = x0 + 0.3 + (i * (LW - 0.6)) / n;
        b0.add(new THREE.CylinderGeometry(0.15, 0.17, LH, 14), lacquer, mat4(k, P + LH / 2, front - 0.3));
        b0.add(new THREE.CylinderGeometry(0.22, 0.25, 0.26, 14), mats.stone, mat4(k, P + 0.13, front - 0.3), { cast: false });
      }
      b0.add(new THREE.BoxGeometry(LW, 0.32, 0.22), mats.beam, mat4(lx, P + LH - 0.3, front - 0.3), { uvScale: [LW / 3, 1] });
      // red painted steps along the whole porch
      for (let i = 0; i < 3; i++) b0.add(new THREE.BoxGeometry(LW - 0.4, 0.15, 0.4), std({ color: 0xa8483a, roughness: 0.7 }), mat4(lx, P - 0.075 - i * 0.15, front + 0.45 + i * 0.32), { cast: false });
    }
    // flat dark felt roof behind a sloping skirt of orange tiles on the lane side and both ends
    const y = P + LH, felt = bmats().roofMembrane;
    b0.add(new THREE.BoxGeometry(LW + 0.3, 0.3, D2 + 0.3), mats.greyBrick, mat4(lx, y + 0.15, lz), { uv: 'box', uvScale: 1.2 });
    b0.add(new THREE.BoxGeometry(LW - 0.2, 0.12, D2 - 0.6), felt, mat4(lx, y + 0.95, lz - 0.2), { uv: 'box', uvScale: 4 });
    b0.add(new THREE.BoxGeometry(LW, 0.7, D2 - 0.4), mats.greyBrick, mat4(lx, y + 0.6, lz - 0.2), { uv: 'box', uvScale: 1.2 });
    const end = x0 < o.x ? x0 : x1, sd = x0 < o.x ? -1 : 1, back = lz - D2 / 2 - 0.2, inner = x0 < o.x ? x1 : x0, tip = end + sd * 0.62, eave = front + 0.62;
    skirt(b0, (tip + inner) / 2, y + 0.12, eave, Math.abs(tip - inner), 0, 1.5, sd);
    skirt(b0, tip, y + 0.12, (eave + back) / 2, eave - back, sd * Math.PI / 2, 1.5, -sd);
    // the hip where the two strips meet, and a low wall along the back of the roof
    b0.add(new THREE.CylinderGeometry(0.13, 0.13, Math.hypot(1.5, 1.5, 0.95), 10), mats.ridge.glazedOrange, new THREE.Matrix4().compose(new THREE.Vector3(tip - sd * 0.75, y + 0.72, eave - 0.75), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-sd * 1.5, 0.95, -1.5).normalize()), new THREE.Vector3(1, 1, 1)));
    b0.add(new THREE.BoxGeometry(LW, 0.55, 0.2), mats.greyBrick, mat4(lx, y + 1.2, lz - D2 / 2 + 0.1), { uv: 'box', uvScale: 1.2 }); b0.add(new THREE.BoxGeometry(LW + 0.1, 0.08, 0.32), mats.stone, mat4(lx, y + 1.5, lz - D2 / 2 + 0.1), { cast: false });
  };
  range(o.x - W / 2 - 20, o.x - W / 2 - 0.2, 7.2, true);
  range(o.x + W / 2 + 0.2, o.x + W / 2 + 15, 6.4, false);
}

/** Single sloping strip of orange tiles (eave of a flat-roofed range): lower edge at (x, y, z), rising inward. hip: at its left (-1) or right (1) end it meets another strip and is cut along the hip. */
function skirt(b: Batch, x: number, y: number, z: number, len: number, ry: number, run: number, hip: number) {
  const mats = tmats(), rise = 0.95, sl = Math.hypot(run, rise), a = Math.atan2(rise, run), F = mat4(x, y, z, ry);
  const at = (u: number, v: number, dy = 0, rx = 0) => F.clone().multiply(mat4(u, (v / sl) * rise + dy, -(v / sl) * run, 0, 1, 1, 1, rx));
  const slab = new THREE.BoxGeometry(len, 0.14, sl), p = slab.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0 && p.getX(i) * hip > 0) p.setX(i, p.getX(i) - hip * run);
  slab.computeVertexNormals(); b.add(slab, mats.roof.glazedOrange, at(0, sl / 2, 0, a), { uvScale: [len, sl] });
  for (let u = -len / 2 + 0.16; u < len / 2; u += 0.32) {
    const l = sl * Math.min(1, (len / 2 - u * hip) / run); if (l < 0.12) continue;
    b.add(new THREE.CylinderGeometry(0.075, 0.075, l, 8), mats.ridge.glazedOrange, at(u, l / 2, 0.1, a + Math.PI / 2));
    b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12), mats.ridge.glazedOrange, at(u, 0, 0.08, Math.PI / 2), { cast: false });
  }
  b.add(new THREE.BoxGeometry(len - run, 0.2, 0.24), mats.ridge.glazedOrange, at(-hip * run / 2, sl, 0.1));
  b.add(new THREE.BoxGeometry(len, 0.2, 0.1), mats.ridge.glazedOrange, at(0, 0.03, -0.1), { cast: false });
}

let _case: THREE.Material | null = null;
const ledCase = () => (_case ??= std({ color: 0x1b1c1f, roughness: 0.45, metalness: 0.5, snow: 0 }));
let _lat: THREE.Material | null = null;
function lattice0() { return (_lat ??= std({ color: 0x5c2a1c, roughness: 0.6 })); }

function wpos(m0: THREE.Matrix4, x: number, y: number, z: number) {
  const p = new THREE.Vector3(x, y, z).applyMatrix4(m0);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m0), 'YXZ');
  return { x: p.x, y: p.y, z: p.z, ry: e.y };
}

void T;

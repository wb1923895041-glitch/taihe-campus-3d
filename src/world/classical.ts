import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { foldGate, panelDoor, pictured } from './fittings';
import { T, canvas, toTex, textTexture, KAI } from '../core/textures';
import { tmats, curvedRoof, brackets, RoofKind } from './traditional';

/* Garden & gate architecture of 太和中学: corridor, pavilions, double-eave gate, old hall. */

type Adder = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, o?: any) => void };

/**
 * Polygonal curved roof (攒尖) built as a lathe: `sides` facets, concave profile with
 * upturned eaves. r1 > 0 makes a truncated skirt (lower eave of a double roof).
 */
export function polyRoof(b: Adder, o: { m: THREE.Matrix4; r: number; rise: number; sides: number; tiles: RoofKind; r1?: number; finial?: boolean }) {
  const mats = tmats();
  const N = 14, r1 = o.r1 ?? 0;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;                         // 0 eave → 1 apex
    const r = o.r - (o.r - r1) * t;
    const y = o.rise * (0.25 * t + 0.75 * t * t) + 0.35 * Math.pow(1 - t, 4) * o.r * 0.12;
    pts.push(new THREE.Vector2(Math.max(r, 0.001), y));
  }
  const slope = pts.reduce((a, p, i) => i ? a + p.distanceTo(pts[i - 1]) : 0, 0);
  const rot = mat4(0, 0, 0, Math.PI / o.sides);
  const top = new THREE.LatheGeometry(pts, o.sides);
  b.add(top, mats.roof[o.tiles], o.m.clone().multiply(rot), { uvScale: [o.r * 2 * Math.PI * 0.85, slope] });
  const under = new THREE.LatheGeometry([...pts].reverse().map(p => new THREE.Vector2(p.x, p.y - 0.18)), o.sides);
  b.add(under, mats.under, o.m.clone().multiply(rot));
  // hip ridges along the facet seams
  const rm = mats.ridge[o.tiles];
  for (let k = 0; k < o.sides; k++) {
    const a = (k / o.sides) * Math.PI * 2 + Math.PI / o.sides;
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(Math.sin(a) * p.x, p.y + 0.1, Math.cos(a) * p.x)));
    b.add(new THREE.TubeGeometry(curve, 16, 0.09 + o.r * 0.008, 5, false), rm, o.m);
  }
  if (o.finial !== false && r1 === 0) {
    b.add(new THREE.SphereGeometry(0.28, 12, 8), mats.gold, o.m.clone().multiply(mat4(0, o.rise + 0.25, 0)));
    b.add(new THREE.CylinderGeometry(0.06, 0.16, 0.9, 8), mats.gold, o.m.clone().multiply(mat4(0, o.rise + 0.8, 0)));
  }
}

/** Hexagonal pavilion (六角亭) on a stone base; `base` = platform height above ground. */
export function hexPavilion(b: Adder, o: { x: number; z: number; y?: number; r: number; colH: number; tiles: RoofKind; ry?: number }) {
  const mats = tmats();
  const m0 = mat4(o.x, o.y ?? 0, o.z, o.ry ?? 0);
  const L = (x: number, y: number, z: number, ry = 0) => m0.clone().multiply(mat4(x, y, z, ry));
  const P = 0.45;
  b.add(new THREE.CylinderGeometry(o.r + 0.9, o.r + 1.0, P, 6), mats.stone, L(0, P / 2, 0, Math.PI / 6), { uv: 'box', uvScale: 2.4 });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const cx = Math.sin(a) * o.r, cz = Math.cos(a) * o.r;
    b.add(new THREE.CylinderGeometry(0.17, 0.19, o.colH, 12), mats.column, L(cx, P + o.colH / 2, cz));
    const a2 = ((k + 1) / 6) * Math.PI * 2;
    const nx = Math.sin(a2) * o.r, nz = Math.cos(a2) * o.r;
    const mx = (cx + nx) / 2, mz = (cz + nz) / 2, ry = Math.atan2(nx - cx, nz - cz) + Math.PI / 2;
    // beam + 美人靠 seat on 5 sides
    b.add(new THREE.BoxGeometry(o.r, 0.32, 0.2), mats.beam, L(mx, P + o.colH - 0.16, mz, ry), { uvScale: [1, 1] });
    b.add(new THREE.BoxGeometry(o.r * 0.9, 0.22, 0.12), mats.gold, L(mx, P + o.colH - 0.48, mz, ry));
    if (k !== 0) {
      b.add(new THREE.BoxGeometry(o.r, 0.1, 0.42), mats.column, L(mx * 0.97, P + 0.45, mz * 0.97, ry));
      b.add(new THREE.BoxGeometry(o.r, 0.42, 0.06), mats.column, L(mx, P + 0.22, mz, ry));
    }
  }
  polyRoof(b, { m: L(0, P + o.colH + 0.05, 0), r: o.r + 1.5, rise: o.r * 1.05 + 1.2, sides: 6, tiles: o.tiles });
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
      b.add(new THREE.CylinderGeometry(0.24, 0.26, 0.16, 10), mats.whiteStone, L(x, P + 0.08, s * w / 2));
    }
  }
  const segs: [number, number][] = skip ? [[-len / 2, skip[0]], [skip[1], len / 2]] : [[-len / 2, len / 2]];
  for (const [a, c] of segs) {
    const sl = c - a, sc = (a + c) / 2;
    if (sl < 0.5) continue;
    for (const s of [-1, 1]) {
      b.add(new THREE.BoxGeometry(sl, 0.34, 0.2), mats.beam, L(sc, P + colH - 0.17, s * w / 2), { uvScale: [sl / 3, 1] });
      b.add(new THREE.BoxGeometry(sl, 0.12, 0.12), mats.gold, L(sc, P + colH - 0.5, s * w / 2));
      // seat + back rail (美人靠)
      b.add(new THREE.BoxGeometry(sl, 0.09, 0.42), mats.column, L(sc, P + 0.45, s * (w / 2 - 0.1)));
      b.add(new THREE.BoxGeometry(sl, 0.4, 0.07), mats.column, L(sc, P + 0.22, s * w / 2));
      b.add(new THREE.BoxGeometry(sl, 0.06, 0.06), mats.column, L(sc, P + 0.85, s * (w / 2 + 0.18)));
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

/** Square double-eave pavilion raised in the middle of a corridor. */
export function raisedPavilion(b: Adder, m: THREE.Matrix4, size: number, colH: number, tiles: RoofKind) {
  const mats = tmats();
  const L = (x: number, y: number, z: number) => m.clone().multiply(mat4(x, y, z));
  const s = size, P = 0.35;
  b.add(new THREE.BoxGeometry(s + 1.4, P, s + 1.4), mats.stone, L(0, P / 2, 0), { uv: 'box', uvScale: 2.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new THREE.CylinderGeometry(0.2, 0.22, colH, 12), mats.column, L(sx * s / 2, P + colH / 2, sz * s / 2));
  for (const [x, z, w, d] of [[0, s / 2, s, 0.24], [0, -s / 2, s, 0.24], [s / 2, 0, 0.24, s], [-s / 2, 0, 0.24, s]] as number[][]) {
    b.add(new THREE.BoxGeometry(w + 0.3, 0.38, d + 0.3), mats.beam, L(x, P + colH - 0.19, z), { uvScale: [2, 1] });
  }
  // lower eave skirt then upper pyramid
  polyRoof(b, { m: L(0, P + colH * 0.62, 0), r: s * 0.95 + 1.3, rise: 0.9, sides: 4, tiles, r1: s * 0.5 });
  polyRoof(b, { m: L(0, P + colH + 0.05, 0), r: s * 0.72 + 1.1, rise: s * 0.75 + 0.8, sides: 4, tiles });
}

/**
 * 东大门: traditional gate facing +z in its local frame (rotate ry so +z faces the street).
 * 12 vermilion columns (3 rows × 4), dragon medallion side bays, blue "太和中学" plaque,
 * double orange glazed roof with an LED marquee between the eaves.
 */
export function eastGate(b0: Batch, o: { x: number; z: number; ry: number }) {
  const mats = tmats();
  const m0 = mat4(o.x, 0, o.z, o.ry);
  const L = (x: number, y: number, z: number, ry = 0) => m0.clone().multiply(mat4(x, y, z, ry));
  const b = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, opt?: any) => b0.add(g, m, mm, opt) };
  const Wd = 16, D = 5.6, colH = 5.8, P = 0.35;
  const xs = [-7.4, -3.6, 3.6, 7.4], zs = [-D / 2, 0, D / 2];
  // the columns stand on two plinths; between them the drive runs through at the level of the street
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(Wd / 2 + 1.5 - 2.9, P, D + 3), mats.stone, L(s * (2.9 + (Wd / 2 + 1.5 - 2.9) / 2), P / 2, 0), { uv: 'box', uvScale: 2.4 });
  for (const x of xs) for (const z of zs) {
    b.add(new THREE.CylinderGeometry(0.36, 0.38, colH, 18), mats.column, L(x, P + colH / 2, z));
    b.add(new THREE.CylinderGeometry(0.55, 0.6, 0.34, 18), mats.whiteStone, L(x, P + 0.17, z));
  }
  // dragon medallion panels in the side bays (red ground, gold dragon roundel, blue border)
  const medal = (() => {
    const { c, g } = canvas(256);
    g.fillStyle = '#d6b04a'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#2c5aa0'; g.fillRect(8, 8, 240, 240);
    g.fillStyle = '#c0281c'; g.fillRect(20, 20, 216, 216);
    g.strokeStyle = '#f0cf6a'; g.lineWidth = 5; g.strokeRect(30, 30, 196, 196);
    g.beginPath(); g.arc(128, 128, 78, 0, Math.PI * 2); g.fillStyle = '#e6b84a'; g.fill();
    g.lineWidth = 7; g.strokeStyle = '#2c5aa0'; g.stroke();
    g.beginPath(); g.arc(128, 128, 60, 0, Math.PI * 2); g.fillStyle = '#d63a26'; g.fill();
    g.strokeStyle = '#f6d878'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); for (let k = 0; k < 46; k++) { const a = k * 0.36, r = 8 + k * 1.05; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.9); } g.stroke();
    g.fillStyle = '#f6d878'; for (const [x, y] of [[40, 40], [216, 40], [40, 216], [216, 216]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); }
    return toTex(c, { wrap: false });
  })();
  const medalMat = std({ map: medal, roughness: 0.45, snow: 0 });
  for (const sx of [-1, 1]) {
    const cx = sx * 5.5;
    b.add(new THREE.BoxGeometry(3.6, colH - 1.6, 0.5), mats.redWall, L(cx, P + (colH - 1.6) / 2, 0), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(3.7, 0.9, 0.6), mats.whiteWall, L(cx, P + 0.45, 0));
    for (const zs2 of [1, -1]) b.add(new THREE.PlaneGeometry(2.7, 2.7), medalMat, L(cx, P + 2.6, zs2 * 0.27, zs2 > 0 ? 0 : Math.PI), { cast: false });
  }
  // beams with 彩画, hanging fretwork in the central bay
  const beamY = P + colH - 0.4;
  for (const z of zs) {
    b.add(new THREE.BoxGeometry(Wd + 0.8, 0.8, 0.45), mats.beam, L(0, beamY, z), { uvScale: [Wd / 3, 1] });
    b.add(new THREE.BoxGeometry(Wd + 0.8, 0.42, 0.4), mats.beam, L(0, beamY - 1.1, z), { uvScale: [Wd / 3, 1] });
  }
  for (const z of [D / 2, -D / 2]) b.add(new THREE.BoxGeometry(6.8, 0.5, 0.1), mats.gold, L(0, beamY - 1.6, z));
  for (const x of xs) b.add(new THREE.BoxGeometry(0.45, 0.8, D), mats.beam, L(x, beamY, 0), { uvScale: [D / 3, 1] });
  b.add(new THREE.BoxGeometry(Wd + 1.2, 0.22, D + 1.2), mats.bracket, L(0, P + colH + 0.11, 0));
  brackets(b0, o.x, o.z, Wd + 0.6, D + 0.6, P + colH + 0.36, o.ry, 0.95, 0.44);
  // lower roof
  curvedRoof(b0, { x: o.x, y: P + colH + 1.0, z: o.z, w: Wd + 3.8, d: D + 4.4, rise: 2.4, kind: 'hip', tiles: 'glazedOrange', ry: o.ry, lift: 1.0 });
  // upper storey: framed LED marquee between the eaves
  const uw = 10.4, ud = 3.0, uy0 = P + colH + 2.6, uh = 3.0;
  b.add(new THREE.BoxGeometry(uw, uh, ud), mats.redWall, L(0, uy0 + uh / 2, 0), { uv: 'box', uvScale: 2 });
  for (const z of [ud / 2 + 0.05, -ud / 2 - 0.05]) {
    b.add(new THREE.BoxGeometry(uw + 0.6, 0.45, 0.3), mats.beam, L(0, uy0 + uh - 0.1, z), { uvScale: [uw / 3, 1] });
    b.add(new THREE.BoxGeometry(uw + 0.6, 0.35, 0.3), mats.beam, L(0, uy0 + 0.15, z), { uvScale: [uw / 3, 1] });
  }
  for (const x of [-uw / 2, uw / 2]) for (const z of [-ud / 2, ud / 2]) b.add(new THREE.CylinderGeometry(0.24, 0.24, uh, 12), mats.column, L(x, uy0 + uh / 2, z));
  const led = textTexture('欢迎来到安徽省太和中学  求真 务实 奋进', { w: 2048, h: 192, bg: '#0b0806', color: '#ff3a1c', font: KAI, glow: '#ff2a00' });
  const ledMat = std({ map: led, emissive: 0xffffff, emissiveMap: led, emissiveIntensity: 0.9, roughness: 0.3, snow: 0 });
  withNightEmissive(ledMat, 2.4); ledMat.userData.minEmissive = 0.9;
  for (const z of [1, -1]) b.add(new THREE.PlaneGeometry(uw - 1.2, 1.7), ledMat, L(0, uy0 + 1.45, z * (ud / 2 + 0.21), z > 0 ? 0 : Math.PI), { cast: false });
  curvedRoof(b0, { x: o.x, y: uy0 + uh + 0.35, z: o.z, w: uw + 4.2, d: ud + 4.6, rise: 3.0, kind: 'hip', tiles: 'glazedOrange', ry: o.ry, lift: 1.0 });
  // plaque: blue ground, gold characters (read right-to-left)
  const plaque = textTexture('學中和太', { w: 1024, h: 256, bg: '#22428a', color: '#f4d36e', border: '#e0b44c', font: KAI, stroke: '#6b4a0e' });
  const pm = std({ map: plaque, roughness: 0.35, snow: 0, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: 0 });
  withNightEmissive(pm, 0.6);
  for (const z of [1, -1]) b.add(new THREE.PlaneGeometry(5.2, 1.3), pm, L(0, beamY - 0.55, z * (D / 2 + 0.26), z > 0 ? 0 : Math.PI));
  for (const sx of [-1, 1]) { const e = L(sx * 5.4, 0, D / 2 + 2.6).elements; pictured.push({ x: e[12], z: e[14], w: 2.4, h: 3.2, d: 2.4 }); }
  // retractable gate across the central opening
  foldGate(b.add, L(1.15, 0.055, -D / 2 + 0.7, 0), 1.7, std({ color: 0xb9bcbf, roughness: 0.3, metalness: 0.9 }), std({ color: 0x24272a, roughness: 0.5, metalness: 0.4 }));
  // splayed screen walls (八字墙): white, orange tile coping, red lettering toward the street
  for (const [sd, text, dx, dz] of [[1, '自主发展', 4.2, 8.2], [-1, '以人为本', 1.2, 8.6]] as [number, string, number, number][]) {
    const x0 = sd * (Wd / 2 + 0.5), z0 = 0.6, len = Math.hypot(dx, dz), ry = Math.atan2(-dz, sd * dx), cx = x0 + sd * dx / 2, cz = z0 + dz / 2;
    b.add(new THREE.BoxGeometry(len, 3.0, 0.4), mats.whiteWall, L(cx, 1.5, cz, ry), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(len + 0.1, 0.5, 0.5), mats.greyBrick, L(cx, 0.25, cz, ry), { uv: 'box', uvScale: 1.2 });
    const p = new THREE.Vector3(cx, 0, cz).applyMatrix4(m0);
    curvedRoof(b0, { x: p.x, y: 3.0, z: p.z, w: len + 0.4, d: 1.5, rise: 0.55, kind: 'gable', tiles: 'glazedOrange', ry: o.ry + ry, lift: 0.1, thick: 0.12, beasts: false });
    const tex = textTexture(text, { w: 1024, h: 256, color: '#c4211a', font: KAI });
    const mt = std({ map: tex, transparent: true, alphaTest: 0.3, roughness: 0.5, snow: 0 });
    const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)); const f = n.x * sd < 0 ? 1 : -1;   // face the forecourt
    b.add(new THREE.PlaneGeometry(6.4, 1.6), mt, L(cx + n.x * 0.23 * f, 1.8, cz + n.z * 0.23 * f, f > 0 ? ry : ry + Math.PI), { cast: false });
  }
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
 * 花戏楼 · 太和山西会馆 (1836), on the north side of the campus north lane. A hard-gable main hall
 * (orange glazed tiles, white gables, grey brick, round windows, recessed red door) stands forward
 * of two low flat-roofed ranges edged with orange tiles: porch with red steps on the west, a plain
 * range on the east. o.x/o.z is the main hall's centre; the lane is on the +z side.
 */
export function huaxilou(b0: Batch, o: { x: number; z: number }) {
  const mats = tmats();
  const red = std({ color: 0x8e1d14, roughness: 0.55 });
  const lacquer = std({ color: 0x9a2a1c, roughness: 0.45 });
  const plaster = std({ color: 0xe9e4d8, roughness: 0.9 });
  const P = 0.45;
  // --- east hall (硬山) ---
  const W = 13, D = 10.4, H = 5.2;
  b0.add(new THREE.BoxGeometry(W + 1.2, P, D + 1.6), mats.stone, mat4(o.x, P / 2, o.z + 0.2), { uv: 'box', uvScale: 2.4 });
  b0.add(new THREE.BoxGeometry(W, H, D), mats.greyBrick, mat4(o.x, P + H / 2, o.z), { uv: 'box', uvScale: 1.2 });
  // white gable triangles + brick 山墙 copings at both ends
  const rise = 3.7;
  const tri = new THREE.Shape(); tri.moveTo(-D / 2 - 0.3, 0); tri.lineTo(D / 2 + 0.3, 0); tri.lineTo(0, rise); tri.closePath();
  for (const sd of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(tri, { depth: 0.5, bevelEnabled: false }); g.translate(0, 0, -0.25); g.rotateY(Math.PI / 2);
    b0.add(g, plaster, mat4(o.x + sd * (W / 2 + 0.05), P + H, o.z));
    b0.add(new THREE.BoxGeometry(0.7, 1.0, D + 0.8), mats.greyBrick, mat4(o.x + sd * (W / 2 + 0.05), P + H - 0.5, o.z), { uv: 'box', uvScale: 1.2 });
  }
  curvedRoof(b0, { x: o.x, y: P + H + 0.05, z: o.z, w: W + 0.9, d: D + 1.8, rise, kind: 'gable', tiles: 'glazedOrange', lift: 0.5 });
  // front: door, plaque, round windows, steps
  const fz = o.z + D / 2;
  b0.add(new THREE.BoxGeometry(2.8, 3.6, 0.25), lacquer, mat4(o.x, P + 1.8, fz + 0.02));
  for (const k of [-0.7, 0.7]) b0.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10).rotateX(Math.PI / 2), std({ color: 0xc9a040, metalness: 1, roughness: 0.3 }), mat4(o.x + k * 0.5, P + 1.8, fz + 0.16));
  b0.add(new THREE.BoxGeometry(3.6, 0.35, 0.4), mats.stone, mat4(o.x, P + 3.75, fz + 0.12));
  const plaque = textTexture('山西会馆', { w: 768, h: 200, bg: '#2b2620', color: '#e8c56a', font: KAI, border: '#a8843a' });
  b0.add(new THREE.PlaneGeometry(3.0, 0.8), std({ map: plaque, roughness: 0.45, snow: 0 }), mat4(o.x, P + 4.5, fz + 0.04), { cast: false });
  const rim = std({ color: 0xd8d2c4, roughness: 0.7 });
  const glass = std({ color: 0x1f2826, roughness: 0.25, metalness: 0.4, snow: 0 });
  for (const sx of [-1, 1]) {
    b0.add(new THREE.TorusGeometry(0.8, 0.14, 8, 28), rim, mat4(o.x + sx * 4.4, P + 3.2, fz + 0.05));
    b0.add(new THREE.CircleGeometry(0.78, 28), glass, mat4(o.x + sx * 4.4, P + 3.2, fz + 0.02));
    for (const k of [-0.4, 0, 0.4]) b0.add(new THREE.BoxGeometry(0.07, 1.5, 0.05), red, mat4(o.x + sx * 4.4 + k, P + 3.2, fz + 0.07), { cast: false });
    // flanking couplet boards
    b0.add(new THREE.BoxGeometry(0.5, 2.6, 0.06), std({ color: 0x8a1a12, roughness: 0.6 }), mat4(o.x + sx * 2.0, P + 1.9, fz + 0.04));
  }
  // door frame, 门钉 studs, 门枕石 and a pair of stone lions, red lanterns
  const brass = std({ color: 0xc9a040, metalness: 1, roughness: 0.3 });
  for (const e of [-1, 1]) b0.add(new THREE.BoxGeometry(0.22, 3.8, 0.35), mats.stone, mat4(o.x + e * 1.5, P + 1.9, fz + 0.1));
  b0.add(new THREE.BoxGeometry(3.2, 0.25, 0.35), mats.stone, mat4(o.x, P + 3.72, fz + 0.1));
  for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) for (const e of [-1, 1]) b0.add(new THREE.SphereGeometry(0.045, 8, 6), brass, mat4(o.x + e * (0.3 + c * 0.3), P + 0.6 + r * 0.45, fz + 0.16), { cast: false });
  b0.add(new THREE.BoxGeometry(0.04, 3.6, 0.05), std({ color: 0x3a120c, roughness: 0.5 }), mat4(o.x, P + 1.8, fz + 0.16), { cast: false });
  for (const e of [-1, 1]) {
    pictured.push({ x: o.x + e * 2.5, z: fz + 1.75, w: 1.7, h: 2.2, d: 2.0 });
    const lan = std({ color: 0xd02018, roughness: 0.5, emissive: 0xff3010, emissiveIntensity: 0.15, snow: 0 });
    b0.add(new THREE.SphereGeometry(0.32, 16, 12), lan, mat4(o.x + e * 1.2, P + 4.2, fz + 0.55, 0, 1, 0.85, 1));
    b0.add(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), brass, mat4(o.x + e * 1.2, P + 4.5, fz + 0.55));
    b0.add(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 4), brass, mat4(o.x + e * 1.2, P + 4.78, fz + 0.55));
  }
  // 墀头 corbelled brick heads and a carved 腰线 band on the front
  for (const e of [-1, 1]) for (let i = 0; i < 5; i++) b0.add(new THREE.BoxGeometry(0.75 + i * 0.06, 0.18, 0.5 + i * 0.12), mats.greyBrick, mat4(o.x + e * (W / 2 - 0.3), P + H - 1.0 + i * 0.2, fz + 0.15 + i * 0.06), { uv: 'box', uvScale: 1.2 });
  for (const e of [-1, 1]) b0.add(new THREE.BoxGeometry(0.62, 0.5, 0.1), plaster, mat4(o.x + e * (W / 2 - 0.3), P + H - 1.5, fz + 0.06), { cast: false });
  b0.add(new THREE.BoxGeometry(W + 0.1, 0.22, 0.12), mats.stone, mat4(o.x, P + 1.1, fz + 0.06), { cast: false });
  b0.add(new THREE.BoxGeometry(W + 0.1, 0.16, 0.16), mats.greyBrick, mat4(o.x, P + H - 0.1, fz + 0.08), { uv: 'box', uvScale: 1.2, cast: false });
  for (let i = 0; i < 3; i++) b0.add(new THREE.BoxGeometry(4.6 - i * 0.4, 0.15, 0.45), mats.stone, mat4(o.x, 0.075 + i * 0.15, fz + 1.3 - i * 0.4), { uv: 'box', uvScale: 2.4 });
  // carved timber screen above the door
  b0.add(new THREE.BoxGeometry(3.0, 0.9, 0.14), mats.lattice, mat4(o.x, P + 4.42, fz + 0.03), { cast: false });
  // --- low flat-roofed ranges ---
  const range = (x0: number, x1: number, D2: number, porch: boolean) => {
    const LW = x1 - x0, lx = (x0 + x1) / 2, LH = 3.7, lz = o.z - 1.4, front = lz + D2 / 2;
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
    } else {
      const t = textTexture('弘扬优秀传统文化', { w: 1200, h: 130, bg: '#b3140e', color: '#ffe8a0', font: KAI });
      b0.add(new THREE.PlaneGeometry(LW * 0.7, 0.75), std({ map: t, roughness: 0.7, snow: 0 }), mat4(lx, P + 3.25, wz0 + 0.1), { cast: false });
    }
    // flat dark felt roof behind a sloping skirt of orange tiles on the lane side and both ends
    const y = P + LH, felt = std({ color: 0x35373a, roughness: 0.95 });
    b0.add(new THREE.BoxGeometry(LW + 0.3, 0.3, D2 + 0.3), mats.greyBrick, mat4(lx, y + 0.15, lz), { uv: 'box', uvScale: 1.2 });
    b0.add(new THREE.BoxGeometry(LW - 0.2, 0.12, D2 - 0.6), felt, mat4(lx, y + 0.95, lz - 0.2));
    b0.add(new THREE.BoxGeometry(LW, 0.7, D2 - 0.4), mats.greyBrick, mat4(lx, y + 0.6, lz - 0.2), { uv: 'box', uvScale: 1.2 });
    skirt(b0, lx, y + 0.12, front + 0.62, LW + 0.9, 0, 1.5);
    const end = x0 < o.x ? x0 : x1, sd = x0 < o.x ? -1 : 1;
    skirt(b0, end + sd * 0.62, y + 0.12, lz, D2 + 0.9, sd * Math.PI / 2, 1.5);
  };
  range(o.x - W / 2 - 20, o.x - W / 2 - 0.2, 7.2, true);
  range(o.x + W / 2 + 0.2, o.x + W / 2 + 15, 6.4, false);
}

/** Single sloping strip of orange tiles (eave of a flat-roofed range): lower edge at (x, y, z), rising inward. */
function skirt(b: Batch, x: number, y: number, z: number, len: number, ry: number, run: number) {
  const mats = tmats(), rise = 0.95, sl = Math.hypot(run, rise), a = Math.atan2(rise, run);
  const F = mat4(x, y, z, ry);
  const at = (u: number, v: number, dy = 0, rx = 0) => F.clone().multiply(mat4(u, (v / sl) * rise + dy, -(v / sl) * run, 0, 1, 1, 1, rx));
  b.add(new THREE.BoxGeometry(len, 0.14, sl), mats.roof.glazedOrange, at(0, sl / 2, 0, a), { uvScale: [len, sl] });
  for (let u = -len / 2 + 0.16; u < len / 2; u += 0.32) {
    b.add(new THREE.CylinderGeometry(0.075, 0.075, sl, 8), mats.ridge.glazedOrange, at(u, sl / 2, 0.1, a + Math.PI / 2));
    b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12), mats.ridge.glazedOrange, at(u, 0, 0.08, Math.PI / 2), { cast: false });
  }
  b.add(new THREE.BoxGeometry(len + 0.1, 0.3, 0.3), mats.ridge.glazedOrange, at(0, sl, 0.12));
  b.add(new THREE.BoxGeometry(len, 0.2, 0.1), mats.ridge.glazedOrange, at(0, 0.03, -0.1), { cast: false });
}

let _lat: THREE.Material | null = null;
function lattice0() { return (_lat ??= std({ color: 0x5c2a1c, roughness: 0.6 })); }

function wpos(m0: THREE.Matrix4, x: number, y: number, z: number) {
  const p = new THREE.Vector3(x, y, z).applyMatrix4(m0);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m0), 'YXZ');
  return { x: p.x, y: p.y, z: p.z, ry: e.y };
}

void T;

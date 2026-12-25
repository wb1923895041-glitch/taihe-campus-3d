import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std } from '../core/materials';
import { T } from '../core/textures';
import { bmats, building, BuildingSpec, framed, Frame, STYLES, wallMat } from './buildings';
import { pictured } from './fittings';
import { near, nm } from './closeup';
import { patch, weatherFloor, weatherWall } from './teachmats';
import { fadedSheet } from './aging';
import { wx, wz } from './layout';

/* The lesser buildings along the edge of the campus and the ground round them: the block south of the west gate, the low house behind
   it, 后勤楼 on the lake's north shore, and the long shed in the south yard. Places and sizes from the satellite tile (its roofs lean about
   6 m east and 3.5 m north of the walls below, taken off here), looks from the drone films of 2021 and 2025. */

const R = (sx0: number, sy0: number, sx1: number, sy1: number, rest: Omit<BuildingSpec, 'x' | 'z' | 'w' | 'd'>): BuildingSpec => ({ x: wx((sx0 + sx1) / 2), z: wz((sy0 + sy1) / 2), w: sx1 - sx0, d: sy1 - sy0, ...rest });

/** one painted front, stepping back and forth in four parts */
const WEST = { name: '西侧楼（南）', floors: 5, style: 'lilac', plain: true } as const;
const wA = R(41, 368, 60, 398, { ...WEST, id: 'westS', rooms: 'w', doors: [{ side: 'e', i: 6 }], grade: '高一' });
const wB = R(60, 379, 72, 393, { ...WEST, id: 'westS2', use: 'office', rooms: 's', doors: [{ side: 'n', i: 1 }] });
const wC = R(72, 375, 85, 395, { ...WEST, id: 'westS3', use: 'office', rooms: 's', doors: [{ side: 'n', i: 0 }] });
const wD = R(85, 378, 112, 399, { ...WEST, id: 'westS4', rooms: 's', doors: [{ side: 'n', i: 3 }], grade: '高一' });
const lowHouse = R(61, 397.5, 82, 406, { name: '教职工楼', floors: 2, style: 'old', roof: 'own', id: 'staff', use: 'dorm', rooms: 's', doors: [{ side: 'n', i: 4 }] });
const logistics = R(116, 256.5, 150, 265.5, { name: '后勤楼', floors: 2, style: 'white', plain: true, id: 'annex', use: 'office', rooms: 'n', doors: [{ side: 's', i: 5 }], steps: false });
export const OUTER: BuildingSpec[] = [wA, wB, wC, wD, lowHouse, logistics];

/** the shed stands along the south wall, turned with it */
const YARD: Frame = { x: wx(181.8), z: wz(417.9), ry: -0.112 };
const shedSpec: BuildingSpec = { x: 0, z: 0, w: 31, d: 9.6, name: '南院平房', floors: 1, style: 'shed', roof: 'own', id: 'shed', use: 'shed', rooms: 's', doors: [{ side: 'n', i: 3 }], plinth: 0.3 };
/** what trees keep clear of (survey rectangle) */
export const SHED_GROUND = [164, 409, 214, 428] as const;

type B = { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, o?: any) => void };

/** painted sheet metal, streaked by years of rain */
const tin = (hex: number) => patch(std({ color: hex, roughness: 0.55, metalness: 0.1, snow: 0.9 }), 'sheet', fadedSheet);

/** Sheet-metal gable roof, ridge along x, with its standing seams. */
function gable(b: B, sheet: THREE.Material, x: number, y: number, z: number, w: number, d: number, rise: number, end: THREE.Material, inset = 0.5) {
  const a = Math.atan2(rise, d / 2), s = Math.hypot(rise, d / 2);
  for (const e of [-1, 1]) {
    const S = mat4(x, y + rise / 2, z + e * d / 4, 0, 1, 1, 1, e * a);
    b.add(new THREE.BoxGeometry(w, 0.07, s), sheet, S, { uv: 'box', uvScale: 3 });
    for (let k = -w / 2 + 0.02; k <= w / 2; k += 0.76) b.add(new THREE.BoxGeometry(0.05, 0.05, s), sheet, S.clone().multiply(mat4(k, 0.05, 0)), { cast: false });
    b.add(new THREE.BoxGeometry(w, 0.14, 0.16), bmats().pipe, mat4(x, y - 0.03, z + e * (d / 2 + 0.05)), { cast: false }); // gutter
    const t = new THREE.Shape(); t.moveTo(-d / 2 + inset, 0); t.lineTo(d / 2 - inset, 0); t.lineTo(0, rise * (1 - 2 * inset / d)); t.closePath();
    b.add(new THREE.ExtrudeGeometry(t, { depth: 0.2, bevelEnabled: false }).rotateY(Math.PI / 2), end, mat4(x + e * (w / 2 - inset) - 0.1, y - 0.04, z), { uv: 'box', uvScale: 6 });
  }
  b.add(new THREE.BoxGeometry(w, 0.08, 0.5), sheet, mat4(x, y + rise + 0.04, z), { cast: false });
}

/** place on a face: k along it (left to right from outside), y, distance out */
type Face = 'n' | 's' | 'e' | 'w';
const TURN: Record<Face, number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
const on = (s: BuildingSpec, side: Face) => { const ry = TURN[side], half = (side === 'n' || side === 's' ? s.d : s.w) / 2, c = Math.cos(ry), q = Math.sin(ry); return (k: number, y: number, out: number) => mat4(s.x + c * k + q * (half + out), y, s.z - q * k + c * (half + out), ry); };
const width = (s: BuildingSpec, side: Face) => (side === 'n' || side === 's' ? s.w : s.d);

function westBlock(b: Batch) {
  const M = bmats(), wall = wallMat('lilac'), white = std({ color: 0xe9e9e6, roughness: 0.6 }), fh = STYLES.lilac.floor, H = 5 * fh, blue = std({ color: 0x2743b8, roughness: 0.55, snow: 0.2 });
  // tall white fins between the windows (drone film 2025: west and north faces of the part by the street)
  for (const side of ['w', 'n', 's'] as Face[]) { const P = on(wA, side), len = width(wA, side) - 0.6, n = Math.round(len / STYLES.lilac.bay); for (let i = 1; i < n; i++) b.add(new THREE.BoxGeometry(0.24, H - fh + 0.9, 0.42), white, P(-len / 2 + i * len / n, fh + (H - fh + 0.9) / 2 - 0.1, 0.2)); }
  // on the street side two white lines run round the building between the storeys
  for (const side of ['w', 'n'] as Face[]) { const P = on(wA, side); for (let f = 2; f < 5; f++) for (const y of [-0.42, 0.42]) b.add(new THREE.BoxGeometry(width(wA, side) + 0.12, 0.13, 0.14), white, P(0, f * fh + 0.3 + y, 0.06), { cast: false }); }
  // blue boards above the ground floor on the street side
  for (const side of ['w', 'n'] as Face[]) { const P = on(wA, side); b.add(new THREE.BoxGeometry(width(wA, side) + 0.5, 0.7, 0.16), blue, P(0, fh + 0.02, 0.2), { cast: false }); }
  // white bands along the storeys of the two eastern parts
  for (const s of [wC, wD]) for (const side of (s === wC ? ['n'] : ['n', 'e', 's']) as Face[]) { const P = on(s, side); for (let f = 1; f < 5; f++) b.add(new THREE.BoxGeometry(width(s, side) + 0.1, 0.55, 0.2), white, P(0, f * fh + 0.12, 0.1)); }
  // half-round stair tower with its red door
  const tx = wx(75.6), tz = wz(375), r = 2.3, top = H + 2.6;
  b.add(new THREE.CylinderGeometry(r, r, top, 40, 1, false, Math.PI / 2, Math.PI), wall, mat4(tx, top / 2, tz + 0.05), { uv: 'box', uvScale: 6 }); b.add(new THREE.CylinderGeometry(r + 0.14, r + 0.14, 0.28, 40, 1, false, Math.PI / 2, Math.PI), white, mat4(tx, top, tz + 0.05));
  b.add(new THREE.BoxGeometry(2 * r, 2.4, 2.4), wall, mat4(tx, H + 1.4, tz + 1.2), { uv: 'box', uvScale: 6 });
  for (let f = 1; f < 5; f++) for (const a of [-0.5, 0.5]) { const F = mat4(tx + Math.sin(a) * r, f * fh + 0.6 + fh / 2 - 0.6, tz - Math.cos(a) * r, Math.PI - a); b.add(new THREE.BoxGeometry(0.75, 1.5, 0.12), white, F, { cast: false }); b.add(new THREE.BoxGeometry(0.63, 1.38, 0.14), M.darkGlass, F, { cast: false }); }
  { const F = mat4(tx, 0, tz - r + 0.03, Math.PI), red = std({ color: 0x8e1f1b, roughness: 0.5, metalness: 0.2, snow: 0 }); b.add(new THREE.BoxGeometry(1.7, 2.5, 0.24), white, F.clone().multiply(mat4(0, 1.25, 0))); for (const e of [-1, 1]) { b.add(new THREE.BoxGeometry(0.72, 2.28, 0.1), red, F.clone().multiply(mat4(e * 0.37, 1.2, 0.12)), { cast: false }); near.box(nm().steel, F.clone().multiply(mat4(e * 0.08, 1.1, 0.2)), 0.03, 0.3, 0.04); } b.add(new THREE.BoxGeometry(2.3, 0.12, 1.1), white, F.clone().multiply(mat4(0, 2.75, 0.5))); b.add(new THREE.BoxGeometry(2.1, 0.12, 0.9), M.granite, F.clone().multiply(mat4(0, 0.06, 0.5)), { uv: 'box', uvScale: 2.4 }); }
  // roofs: tarred dark, white frames of old pergolas, stair heads
  const tar = patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0x5c5a56, roughness: 0.95 }), 'floor', weatherFloor), ry = H + 0.62;
  for (const s of [wA, wB, wC, wD]) b.add(new THREE.BoxGeometry(s.w - 0.2, 0.06, s.d - 0.2), tar, mat4(s.x, ry, s.z), { uv: 'box', uvScale: 4, cast: false });
  const frame = (x0: number, z0: number, x1: number, z1: number) => { const h = 2.7, nx = Math.max(1, Math.round((x1 - x0) / 3.4)), nz = Math.max(1, Math.round((z1 - z0) / 3.4)); for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx; b.add(new THREE.BoxGeometry(0.16, 0.22, z1 - z0 + 0.4), white, mat4(x, ry + h, (z0 + z1) / 2)); for (let j = 0; j <= nz; j++) b.add(new THREE.BoxGeometry(0.16, h, 0.16), white, mat4(x, ry + h / 2, z0 + (z1 - z0) * j / nz)); } for (let j = 0; j <= nz; j++) b.add(new THREE.BoxGeometry(x1 - x0 + 0.4, 0.16, 0.12), white, mat4((x0 + x1) / 2, ry + h + 0.15, z0 + (z1 - z0) * j / nz)); };
  frame(wx(88), wz(381), wx(109), wz(388)); frame(wx(61.5), wz(381), wx(70.5), wz(391));
  for (const [sx, sy, w, d] of [[50.5, 376, 6.4, 5], [98, 394, 7, 4.6]]) { b.add(new THREE.BoxGeometry(w, 3, d), wall, mat4(wx(sx), ry + 1.5, wz(sy)), { uv: 'box', uvScale: 6 }); b.add(new THREE.BoxGeometry(w + 0.5, 0.2, d + 0.5), white, mat4(wx(sx), ry + 3.1, wz(sy))); b.add(new THREE.BoxGeometry(0.95, 2.05, 0.08), M.darkRail, mat4(wx(sx), ry + 1.05, wz(sy) + d / 2 + 0.02), { cast: false }); }
  for (const [sx, sy] of [[46, 390], [80, 390], [106, 392]]) { b.add(new THREE.CylinderGeometry(1, 1, 2, 24), M.tank, mat4(wx(sx), ry + 1.5, wz(sy))); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(new THREE.BoxGeometry(0.1, 0.5, 0.1), M.darkRail, mat4(wx(sx) + i * 0.6, ry + 0.25, wz(sy) + j * 0.6)); }
}

/** The bed before the middle part of the west block: lawn in a kerb, slabs to the doors, and the white bowed pergola of the drone film. */
function garden(b: Batch) {
  const g = T.grass('summer'), lawn = std({ map: g.map, normalMap: g.normal, roughness: 0.95, envMapIntensity: 0.4 }), M = bmats(), white = std({ color: 0xecebe6, roughness: 0.6 }), pave = std({ map: T.paving('warm').map, normalMap: T.paving('warm').normal, roughness: 0.85 });
  const slab = (x0: number, y0: number, x1: number, y1: number, m: THREE.Material, y: number, h: number, uv: number) => b.add(new THREE.BoxGeometry(x1 - x0, h, y1 - y0), m, mat4(wx((x0 + x1) / 2), y, wz((y0 + y1) / 2)), { uv: 'box', uvScale: uv, cast: false });
  slab(60.8, 364.4, 72, 378.2, M.concrete, 0.07, 0.14, 2); // what is walked on
  for (const [x0, y0, x1, y1] of [[61, 364.6, 71.8, 371.4], [68, 374.6, 71.8, 377.8], [62.2, 376.4, 64, 377.8]]) { slab(x0, y0, x1, y1, M.granite, 0.13, 0.22, 2.4); slab(x0 + 0.14, y0 + 0.14, x1 - 0.14, y1 - 0.14, lawn, 0.16, 0.2, 3); }
  slab(61, 371.4, 71.8, 374.6, pave, 0.1, 0.12, 2.4);
  // the long curved pergola between the drive and the building: seven tall white columns under one beam (measured in the film still: 19 m from end to end, bowed 1.5 m, some 4.7 m high)
  const n = 6, R = 31, cx = wx(78.5), cz = wz(370.4) - R, A = Math.asin(9.6 / R), h = 4.7, on = (t: number, y: number, q = 0) => { const a = -A + 2 * A * t; return mat4(cx + Math.sin(a) * (R + q), y, cz + Math.cos(a) * (R + q), a); };
  for (let i = 0; i <= n; i++) { b.add(new THREE.CylinderGeometry(0.17, 0.19, h, 18), white, on(i / n, h / 2)); b.add(new THREE.CylinderGeometry(0.27, 0.27, 0.16, 18), white, on(i / n, 0.1)); }
  for (let i = 0; i < 24; i++) b.add(new THREE.BoxGeometry(2 * A * R / 24 + 0.05, 0.34, 0.42), white, on((i + 0.5) / 24, h + 0.17));
  for (let i = 0; i <= 38; i++) b.add(new THREE.BoxGeometry(0.09, 0.13, 1.7), white, on(i / 38, h + 0.4), { cast: false });
  for (const [x0, x1] of [[79, 81.3], [84, 90.5]] /* the gap leads to the door */) { slab(x0, 368.2, x1, 373.6, M.granite, 0.12, 0.2, 2.4); slab(x0 + 0.14, 368.34, x1 - 0.14, 373.46, lawn, 0.15, 0.18, 3); }
}

/** 后勤楼: an open veranda on both storeys toward the lake and a dark red fascia round the flat roof (drone film 2021). */
function veranda(b: Batch) {
  const M = bmats(), s = logistics, white = wallMat('white'), fh = STYLES.white.floor, H = 2 * fh, D = 2.3, z0 = s.z + s.d / 2, z1 = z0 + D, len = s.w, zm = (z0 + z1) / 2, box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, uv = 0, o: object = {}) => b.add(new THREE.BoxGeometry(w, h, d), m, mat4(x, y, z), uv ? { uv: 'box', uvScale: uv, ...o } : o);
  box(len, 0.6, D, M.granite, s.x, 0.3, zm, 2.4); box(len, 0.28, D + 0.1, white, s.x, fh - 0.12, zm, 6); box(len + 0.5, 0.3, D + 0.4, white, s.x, H + 0.1, zm, 6);
  const n = Math.round((len - 0.6) / STYLES.white.bay), bay = (len - 0.6) / n, X = (i: number) => s.x - (len - 0.6) / 2 + i * bay;
  for (let i = 0; i <= n; i++) { box(0.36, H - 0.6, 0.36, white, X(i), 0.6 + (H - 0.6) / 2, z1 - 0.2, 6); if (i % 2 === 0 && i > 0 && i < n) for (const f of [0, 1]) { const y = f * fh + (f ? 0.02 : 0.6); box(0.98, 2.12, 0.05, M.tileWhite, X(i), y + 1.06, z0 + 0.02, 1, { cast: false }); box(0.86, 2.02, 0.06, M.darkRail, X(i), y + 1.01, z0 + 0.03, 0, { cast: false }); } }
  // upper storey: rail on slim bars between the columns
  for (const y of [0.12, 1.05]) box(len - 0.4, 0.06, 0.06, M.rail, s.x, fh + y, z1 - 0.12, 0, { cast: false }); for (let x = s.x - len / 2 + 0.3; x < s.x + len / 2; x += 0.14) box(0.022, 0.92, 0.022, M.rail, x, fh + 0.58, z1 - 0.12, 0, { cast: false });
  // fascia
  const trim = patch(std({ color: 0x5f1a1c, roughness: 0.7, snow: 0.2 }), 'wall', weatherWall);
  const x0 = s.x - len / 2 - 0.45, x1 = s.x + len / 2 + 0.45, a = s.z - s.d / 2 - 0.45, c = z1 + 0.35, fy = H + 0.85, h = 1.75;
  for (const z of [a, c]) box(x1 - x0, h, 0.24, trim, (x0 + x1) / 2, fy, z, 2); for (const x of [x0, x1]) box(0.24, h, c - a, trim, x, fy, (a + c) / 2, 2); for (const z of [a, c]) box(x1 - x0 + 0.2, 0.1, 0.4, M.tileWhite, (x0 + x1) / 2, fy + h / 2 + 0.03, z, 1, { cast: false });
  box(x1 - x0, 0.1, c - z0, M.roofMembrane, (x0 + x1) / 2, H + 0.45, (z0 + c) / 2, 4);
  // steps before the door
  const dx = X(5) + bay / 2; for (let i = 0; i < 4; i++) box(3.2, 0.15, 1.1 - i * 0.26, M.granite, dx, 0.075 + i * 0.15, z1 + (1.1 - i * 0.26) / 2, 2.4);
}

/** The shed, the vaulted lean-to at its east end, and the yard before it. */
function southYard(b0: Batch) {
  building(b0, shedSpec, YARD); const b = framed(b0, YARD), M = bmats(), { w, d } = shedSpec, H = STYLES.shed.floor + 0.5, sheet = tin(0x9b9f9f);
  gable(b, sheet, 0, H, 0, w + 0.9, d + 1, 1.75, wallMat('shed'), 0.45);
  b.add(new THREE.BoxGeometry(0.08, 1.05, 6.4), M.redSign, mat4(-w / 2 - 0.2, H - 0.75, 0), { cast: false }); // red board on the west gable; what is written on it cannot be read
  const poly = std({ color: 0x9fcbe0, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.75, side: THREE.DoubleSide, snow: 0.6 }), x0 = w / 2 + 0.7, len = 13.4, W = 6.6, ang = 1.0, r = W / 2 / Math.sin(ang), cy = 2.9 - r * Math.cos(ang);
  b.add(new THREE.CylinderGeometry(r, r, len, 24, 1, true, Math.PI / 2 - ang, 2 * ang).rotateZ(Math.PI / 2), poly, mat4(x0 + len / 2, cy, 0));
  for (let i = 0; i <= 6; i++) { const x = x0 + 0.1 + (len - 0.2) * i / 6; b.add(new THREE.TorusGeometry(r - 0.04, 0.035, 6, 20, 2 * ang).rotateZ(Math.PI / 2 - ang).rotateY(Math.PI / 2), M.steel, mat4(x, cy, 0)); for (const e of [-1, 1]) b.add(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 10), M.steel, mat4(x, 1.45, e * W / 2)); }
  for (const e of [-1, 1]) b.add(new THREE.BoxGeometry(len, 0.08, 0.08), M.steel, mat4(x0 + len / 2, 2.9, e * W / 2)); b.add(new THREE.BoxGeometry(len, 0.08, W + 0.4), M.concrete, mat4(x0 + len / 2, 0.16, 0), { uv: 'box', uvScale: 2, cast: false });
  // dashed white line across the yard
  const paint = std({ color: 0xe6e5dc, roughness: 0.8 }), P0 = [147, 401.5], P1 = [195, 407], L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), t = -Math.atan2(P1[1] - P0[1], P1[0] - P0[0]);
  for (let k = 0.5; k < L; k += 2) b0.add(new THREE.BoxGeometry(1, 0.012, 0.12), paint, mat4(wx(P0[0] + (P1[0] - P0[0]) * k / L), YARD_Y, wz(P0[1] + (P1[1] - P0[1]) * k / L), t), { cast: false });
}
const YARD_Y = 0.055;

export function buildOuter(b: Batch) {
  westBlock(b); garden(b); veranda(b); southYard(b);
  gable(b, tin(0x86b4cc), lowHouse.x, 2 * STYLES.old.floor + 0.5, lowHouse.z, lowHouse.w + 1, lowHouse.d + 1.1, 1.5, wallMat('old'), 0.5);
  // the pictures show what the model had here before; the new walls keep their own paint
  const cover = (x0: number, y0: number, x1: number, y1: number, h: number) => pictured.push({ x: wx((x0 + x1) / 2), z: wz((y0 + y1) / 2), w: x1 - x0, h, d: y1 - y0 });
  cover(37.5, 364, 115, 402.5, 27); cover(48, 390, 115, 409.5, 14); cover(113, 254, 153, 270.5, 11.5); cover(164, 411.5, 208, 427, 8.5); pictured.push({ x: YARD.x + 7, z: YARD.z + 0.8, w: 50, h: 8.5, d: 16, ry: YARD.ry });
}

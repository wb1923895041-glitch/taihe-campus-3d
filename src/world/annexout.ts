import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { bmats, wallMat, STYLES } from './buildings';
import { roomMat } from './rooms';
import { BAY, LINK, ROTUNDA, TOWER, bayGlass, bent, pieces, rotundaDoor, rotundaGlass } from './annex';

/* Outsides of the round and bridging parts that can be entered (annex.ts): walls with true openings where there were closed drums. */
type To = { add: (g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4, o?: any) => unknown };
type Rect = [number, number, number, number];
const Q = Math.PI / 2;
/** a curved skin with openings, seen from outside only */
function skin(b: To, x: number, z: number, R: number, y0: number, y1: number, holes: Rect[], m: THREE.Material, uvScale: number) {
  for (const [a0, a1, h0, h1] of pieces([-Q, Q, y0, y1], holes)) b.add(new THREE.CylinderGeometry(R, R, h1 - h0, Math.max(1, Math.ceil((a1 - a0) / 0.087)), 1, true, a0, a1 - a0), m, mat4(x, (h0 + h1) / 2, z), { uv: 'box', uvScale });
}
/** the panes are blue in every photograph; from inside the film is not seen */
let FILM: THREE.Material | null = null; const film = () => (FILM ??= new THREE.MeshStandardMaterial({ name: 'blue film', color: 0x4f9bd6, transparent: true, opacity: 0.26, roughness: 0.12, metalness: 0, depthWrite: false }));
/** white frames and the made-up rooms that are seen until the real ones stand */
function glazing(b: To, x: number, z: number, R: number, [a0, a1, y0, y1]: Rect, n: number, f: number, v: [number, number], width: number, door?: Rect) {
  const M = bmats(), h = y1 - y0, y = (y0 + y1) / 2;
  for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; if (door && t > door[0] && t < door[1]) continue; b.add(new THREE.BoxGeometry(0.07, h, 0.09), M.tileWhite, mat4(x + Math.sin(t) * R, y, z + Math.cos(t) * R, t), { cast: false }); }
  for (const [s, e] of door ? [[a0, door[0]], [door[1], a1]] : [[a0, a1]]) {
    for (const k of [-0.5, 0.16, 0.5]) b.add(bent(R - 0.04, R + 0.04, s, e, y + k * h - 0.035, y + k * h + 0.035), M.tileWhite, mat4(x, 0, z), { cast: false });
    const g = new THREE.CylinderGeometry(R, R, h, 36, 1, true, s, e - s), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (s - a0 + u.getX(i) * (e - s)) / (a1 - a0), f + v[0] + (v[1] - v[0]) * u.getY(i));
    b.add(g, roomMat({ kind: 'office', from: 'uv', width, storey: 3.7, bays: 4, share: 0.94, curtains: false, tint: 0x9fd4f4, round: true }), mat4(x, y, z), { cast: false });
    b.add(new THREE.CylinderGeometry(R + 0.012, R + 0.012, h, 36, 1, true, s, e - s), film(), mat4(x, y, z), { cast: false });
  }
}

/** 南排楼（中）: four glazed storeys, open doors under the canopy */
export function rotundaWalls(b: To) {
  const M = bmats(), { x, z, R } = ROTUNDA, door = rotundaDoor(), bands = [0, 1, 2, 3].map(rotundaGlass), c = mat4(x, 0, z);
  skin(b, x, z, R, 0, 13.2, [...bands, door], M.tileWhite, 1); b.add(new THREE.CylinderGeometry(R, R, 0.02, 40, 1, false, -Q, Math.PI), M.tileWhite, mat4(x, 13.19, z));
  bands.forEach((g, f) => glazing(b, x, z, R + 0.03, g, 9, f, [0.275, 0.825], Math.round(R * 29) / 10, f ? undefined : door));
  for (const s of [-1, 1]) { b.add(bent(R - 0.09, R + 0.05, s * door[1], s * (door[1] + 0.02), 0.6, door[3]), M.darkRail, c, { cast: false }); // frame and two leaves standing open into the hall
    b.add(new THREE.BoxGeometry(0.04, 2.02, 0.84), M.darkRail, c.clone().multiply(mat4(s * (ROTUNDA.door - 0.03), 0.6 + 1.02, R - 0.62)), { cast: false }); }
  b.add(bent(R - 0.09, R + 0.05, door[0], door[1], door[3] - 0.07, door[3]), M.darkRail, c, { cast: false }); b.add(bent(0.4, R + 0.3, -0.24, 0.24, 0.45, 0.592), M.granite, c, { uv: 'box', uvScale: 2.4 });
}

/** 科技楼: the stair bay */
export function bayWalls(b: To) {
  const { x, z, R } = BAY, H = 5 * STYLES.domeGrey.floor + 0.8, bands = [1, 2, 3, 4].map(bayGlass);
  skin(b, x, z, R, 0, H, bands, wallMat('domeGrey'), 6); b.add(new THREE.CylinderGeometry(R, R, 0.02, 36, 1, false, -Q, Math.PI), wallMat('domeGrey'), mat4(x, H - 0.01, z), { uv: 'box', uvScale: 6 });
  bands.forEach((g, i) => glazing(b, x, z, R + 0.05, g, 8, i + 1, [0.14, 0.86], Math.round(R * 27.4) / 10));
}

/** 南排楼（东）: an open spiral stair of five storeys between white curved parapets, a landing at the house on every storey */
export function stairTower(b: To, levels: number[], H: number) {
  const M = bmats(), T = TOWER, c = mat4(T.x, 0, T.z), end = T.from + T.sweep, box = { uv: 'box', uvScale: 1 }, meet = Math.PI - Math.asin(T.side / T.r), put = (g: THREE.BufferGeometry, m = M.tileWhite, o: any = box) => b.add(g, m, c, o), brick = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m = M.tileWhite) => b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, c.clone().multiply(mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), box);
  put(new THREE.CylinderGeometry(T.post, T.post, H + 2, 24).translate(0, (H + 2) / 2, 0)); put(new THREE.CylinderGeometry(T.R + 0.3, T.R + 0.3, 0.35, 48).translate(0, H + 2, 0));
  put(new THREE.CylinderGeometry(T.R, T.R, 0.6, 48).translate(0, 0.3, 0), M.concrete); brick(-T.side, 0, -T.R, T.side, 0.598, -1.4, M.concrete);
  levels.forEach((lv, f) => {
    const last = f === levels.length - 1, up = last ? 0 : levels[f + 1] - lv, y = (a: number) => lv + up * (a - T.from) / T.sweep, a0 = Math.PI - (Math.PI + T.from), foot = f ? lv - 0.28 : 0; void a0;
    if (f) { put(bent(T.post, T.r + 0.02, end, 2 * Math.PI + T.from, lv - 0.16, lv), M.concrete); brick(-T.side, lv - 0.162, -T.R, T.side, lv - 0.002, -Math.sqrt(T.r * T.r - T.side * T.side) + 0.1, M.concrete); }
    // parapet of the landing: two short curved ends and the cheeks at the house
    for (const s of [-1, 1]) { const [p, q] = s < 0 ? [-meet, T.from] : [end, meet]; put(bent(T.r, T.R, p, q, foot, lv + 1.05)); brick(s < 0 ? -T.side - 0.1 : T.side, foot, -T.R, s < 0 ? -T.side : T.side + 0.1, lv + 1.05, -Math.sqrt(T.r * T.r - T.side * T.side) + 0.06); }
    if (last) { put(bent(T.r, T.R, T.from, end, a => lv + 1.0, lv + 1.05)); for (const h of [0.35, 0.7, 1.0]) b.add(new THREE.CylinderGeometry(0.02, 0.02, T.r - T.post, 8).rotateZ(Q), M.steel, c.clone().multiply(mat4(0, lv + h, 0, T.from - Q)).multiply(mat4((T.r + T.post) / 2)), { cast: false }); return; }
    const n = f ? 20 : 17, rh = up / n; for (let i = 0; i < n; i++) put(bent(T.post - 0.02, T.r + 0.02, T.from + T.sweep * i / n, T.from + T.sweep * (i + 1) / n, Math.max(0.55, lv + i * rh - 0.1), lv + (i + 1) * rh, 2), M.concrete);
    const e = Math.asin(T.door / T.R), high = (a: number) => y(a) + 1.05, low = (a: number) => y(a) - 0.25;
    if (f) put(bent(T.r, T.R, T.from, end, low, high)); else { put(bent(T.r, T.R, T.from, Q - e, 0, high)); put(bent(T.r, T.R, Q - e, Q + e, low, high)); put(bent(T.r, T.R, Q + e, end, 0, high)); // the way in lies under the highest part of the first flight
      const shut = T.from + T.under * T.sweep; put(bent(T.post, T.r, shut - 0.04, shut, 0.6, a => y(a) - 0.05, 1)); }
    b.add(bent(T.r - 0.07, T.r - 0.03, T.from, end, a => y(a) + 0.9, a => y(a) + 0.94), M.steel, c, { cast: false });
  });
  for (let i = 0; i < 4; i++) brick(T.R - 0.25, 0.15 * i, -0.85, T.R + 0.35 + (3 - i) * 0.3, 0.15 * (i + 1), 0.85, M.granite);
}

/** 新教学楼: outer walls of the links, four storeys over the open passage; the windows are a guess after those of the blocks */
export function linkWalls(b: To, zc: number, H: number, fh: number) {
  const K = LINK, M = bmats(), w = K.x1 - K.x0, cx = (K.x0 + K.x1) / 2, box = { uv: 'box', uvScale: 1.2 }, put = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: THREE.Material, o: any = box) => b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), o), glass = roomMat({ kind: 'class', from: 'world', width: 9.6, storey: 3.9, curtains: false });
  const holes = [1, 2, 3, 4].flatMap(f => K.win.k.map((k): Rect => [cx + k - K.win.w / 2, cx + k + K.win.w / 2, f * fh + K.win.y, f * fh + K.win.y + K.win.h]));
  for (const s of [-1, 1]) {
    const o = zc + s * K.half, i = o - s * K.wall, a = Math.min(o, i), c = Math.max(o, i); for (const [x0, x1, y0, y1] of pieces([K.x0, K.x1, 0, H], [[-1, 3, 0, 3.3], ...holes])) put(x0, y0, a, x1, y1, c, M.neoStone);
    for (let f = 1; f <= 5; f++) put(K.x0, f * fh - 0.16, Math.min(o, o + s * 0.12), K.x1, f * fh + 0.16, Math.max(o, o + s * 0.12), M.neoStoneDark);
    for (const [x0, x1, y0, y1] of holes) { const z = o - s * 0.14, bar = (p0: number, q0: number, p1: number, q1: number) => put(p0, q0, z - 0.04, p1, q1, z + 0.04, M.darkRail, { cast: false }); bar(x0, y0, x1, y0 + 0.07); bar(x0, y1 - 0.07, x1, y1); for (let j = 0; j <= 3; j++) { const x = x0 + (x1 - x0) * j / 3; bar(Math.max(x0, x - 0.035), y0, Math.min(x1, x + 0.035), y1); } bar(x0, y0 + (y1 - y0) * 0.72 - 0.03, x1, y0 + (y1 - y0) * 0.72 + 0.03);
      put(x0 - 0.08, y0 - 0.07, Math.min(o - s * 0.1, o + s * 0.1), x1 + 0.08, y0, Math.max(o - s * 0.1, o + s * 0.1), M.neoStoneDark); b.add(new THREE.PlaneGeometry(x1 - x0, y1 - y0), glass, mat4((x0 + x1) / 2, (y0 + y1) / 2, o - s * 0.2, s < 0 ? Math.PI : 0), { cast: false }); }
  }
  put(K.x0, 3.3, zc - K.half + K.wall, K.x1, 3.72, zc + K.half - K.wall, M.neoStoneDark); put(K.x0 - 0.1, H - 0.04, zc - K.half, K.x1 + 0.1, H + 0.41, zc + K.half, M.neoStoneDark); put(K.x0, -0.4, zc - K.half, K.x1, 0.045, zc + K.half, M.neoStoneDark); void w;
}

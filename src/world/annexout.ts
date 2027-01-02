import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { std } from '../core/materials';
import { bmats, wallMat, STYLES } from './buildings';
import { roomMat } from './rooms';
import { pictured } from './fittings';
import { wx, wz } from './layout';
import { BAY, ROTUNDA, TOWER, bayGlass, bent, pieces, rotundaDoor, rotundaGlass } from './annex';
import { KEJI_LIFT } from './hulls';

/* Outsides of the round and bridging parts that can be entered (annex.ts): walls with true openings where there were closed drums. */
type To = { add: (g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4, o?: any) => unknown };
type Rect = [number, number, number, number];
const Q = Math.PI / 2;
/** a curved skin with openings, seen from outside only */
function skin(b: To, x: number, z: number, R: number, y0: number, y1: number, holes: Rect[], m: THREE.Material, uvScale: number) {
  for (const [a0, a1, h0, h1] of pieces([-Q, Q, y0, y1], holes)) b.add(new THREE.CylinderGeometry(R, R, h1 - h0, Math.max(1, Math.ceil((a1 - a0) / 0.087)), 1, true, a0, a1 - a0), m, mat4(x, (h0 + h1) / 2, z), { uv: 'box', uvScale });
}
/** the panes are blue in every photograph; from inside the film is not seen */
let FILM: THREE.Material | null = null; const film = () => (FILM ??= new THREE.MeshBasicMaterial({ name: 'blue film', color: new THREE.Color(0.42, 0.72, 0.92), transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, depthWrite: false, fog: false, toneMapped: false }));
/** white frames and the made-up rooms that are seen until the real ones stand */
function glazing(b: To, x: number, z: number, R: number, [a0, a1, y0, y1]: Rect, n: number, f: number, v: [number, number], width: number, door?: Rect) {
  const M = bmats(), h = y1 - y0, y = (y0 + y1) / 2;
  for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; if (door && t > door[0] && t < door[1]) continue; b.add(new THREE.BoxGeometry(0.07, h, 0.09), M.tileWhite, mat4(x + Math.sin(t) * R, y, z + Math.cos(t) * R, t), { cast: false }); }
  for (const [s, e] of door ? [[a0, door[0]], [door[1], a1]] : [[a0, a1]]) {
    for (const k of [-0.5, 0.16, 0.5]) b.add(bent(R - 0.04, R + 0.04, s, e, y + k * h - 0.035, y + k * h + 0.035), M.tileWhite, mat4(x, 0, z), { cast: false });
    const g = new THREE.CylinderGeometry(R, R, h, 36, 1, true, s, e - s), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (s - a0 + u.getX(i) * (e - s)) / (a1 - a0), f + v[0] + (v[1] - v[0]) * u.getY(i));
    b.add(g, roomMat({ kind: 'office', from: 'uv', width, storey: 3.7, bays: 4, share: 0.94, curtains: false, tint: 0x8fa3b8, round: true }), mat4(x, y, z), { cast: false });
    b.add(new THREE.CylinderGeometry(R + 0.012, R + 0.012, h, 36, 1, true, s, e - s), film(), mat4(x, y, z), { cast: false });
  }
}

/** 南排楼（中）: a glazed entrance set back behind pillars, two storeys over it, and a swelling drum with the large stepped window on top */
export function rotundaWalls(b: To) {
  const M = bmats(), { x, z, R, low, drum, brow, top, pillar } = ROTUNDA, door = rotundaDoor(), c = mat4(x, 0, z), g = [0, 1, 2, 3].map(rotundaGlass), tile = { uv: 'box', uvScale: 6 }, white = wallMat('strip');
  pictured.push({ x, z: z + drum / 2 + 0.8, w: 2 * drum + 3, h: 15, d: drum + 1.9 }); // the pictures were made of the closed drums and stacked discs of before: nothing here is taken from them
  skin(b, x, z, low, 0, 3.2, [...g[0], door], white, 6); skin(b, x, z, R, 3.1, brow + 0.05, [...g[1], ...g[2]], white, 6); skin(b, x, z, drum, brow, top, g[3], white, 6);
  b.add(bent(low - 0.1, R, -Q, Q, 3.1, 3.13), white, c, tile); b.add(bent(R - 0.1, drum, -Q, Q, brow, brow + 0.03), white, c, tile); // undersides
  for (const [a0, a1, y0, y1] of g[3]) for (const y of [y0 - 0.03, y1]) b.add(bent(R, drum, a0, a1, y, y + 0.03), white, c, tile); // depth of the large window
  for (const s of [-1, 1]) { b.add(bent(R, drum, s * 1.02, s * 1.025, 10.3, 12.15), white, c, tile); b.add(bent(R, drum, s * 0.72, s * 0.725, 12.15, 12.95), white, c, tile); }
  g.forEach((l, f) => l.forEach(q => { const r = f === 3 ? drum : f ? R : low, mid = !f && q[0] < 0 && q[1] > 0; glazing(b, x, z, r + 0.03, q, Math.max(1, Math.round((q[1] - q[0]) * r / 0.92)), f, [(q[2] - f * 3.3) / 3.3, (q[3] - f * 3.3) / 3.3], Math.round((q[1] - q[0]) * r * 10) / 10, mid ? door : undefined); }));
  for (const a of [-1.47, -pillar, pillar, 1.47]) { const P = c.clone().multiply(mat4((R - 0.1) * Math.sin(a), 0, (R - 0.1) * Math.cos(a), a)); b.add(new THREE.BoxGeometry(0.44, brow, 0.46), white, P.multiply(mat4(0, brow / 2)), tile); }
  for (const s of [-1, 1]) { b.add(bent(low - 0.09, low + 0.05, s * door[1], s * (door[1] + 0.02), 0.6, door[3]), M.steel, c, { cast: false }); // frame and two leaves standing open into the hall
    // aluminium frame of the leaf, its pane is with the room behind
    for (const [y0, y1, z0, z1] of [[0.6, 2.62, 0, 0.07], [0.6, 2.62, 0.77, 0.84], [0.6, 0.84, 0.07, 0.77], [2.54, 2.62, 0.07, 0.77], [1.55, 1.6, 0.07, 0.77]]) b.add(new THREE.BoxGeometry(0.045, y1 - y0, z1 - z0), M.steel, c.clone().multiply(mat4(s * (ROTUNDA.door - 0.03), (y0 + y1) / 2, low - 1.04 + (z0 + z1) / 2)), { cast: false });
    b.add(new THREE.BoxGeometry(0.11, 0.5, 0.025), M.steel, c.clone().multiply(mat4(s * (ROTUNDA.door - 0.03), 1.6, low - 0.95)), { cast: false }); }
  b.add(bent(low - 0.09, low + 0.05, door[0], door[1], door[3] - 0.07, door[3]), M.steel, c, { cast: false }); b.add(bent(0.4, low + 0.3, -0.24, 0.24, 0.45, 0.592), M.granite, c, { uv: 'box', uvScale: 2.4 });
}

/** 科技楼: the stair bay */
export function bayWalls(b: To) {
  { const { x, z, R } = BAY; pictured.push({ x, z: z + R / 2, w: 2 * R + 0.2, h: 5 * STYLES.domeGrey.floor + 0.9, d: R + 0.2 }); }
  pictured.push({ x: wx(240), z: wz(325) + 4.6, w: 16, h: 0.9, d: 4 }); // one picture shows the porch steps in grey stone, another in red: neither is painted on them
  const { x, z, R } = BAY, H = 5 * STYLES.domeGrey.floor + KEJI_LIFT + 0.8, bands = [1, 2, 3, 4].map(bayGlass);
  skin(b, x, z, R, 0, H, bands, wallMat('domeGrey'), 6); b.add(new THREE.CylinderGeometry(R, R, 0.02, 36, 1, false, -Q, Math.PI), wallMat('domeGrey'), mat4(x, H - 0.01, z), { uv: 'box', uvScale: 6 });
  bands.forEach((g, i) => glazing(b, x, z, R + 0.05, g, 8, i + 1, [0.14, 0.86], Math.round(R * 27.4) / 10));
}

/** 南排楼（东）: an open spiral stair of five storeys between white curved parapets, a landing at the house on every storey */
export function stairTower(b: To, levels: number[], H: number) {
  const M = bmats(), T = TOWER, c = mat4(T.x, 0, T.z), end = T.from + T.sweep, box = { uv: 'box', uvScale: 1 }, meet = Math.PI - Math.asin(T.side / T.r), put = (g: THREE.BufferGeometry, m = M.tileWhite, o: any = box) => b.add(g, m, c, o), brick = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m = M.tileWhite) => b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, c.clone().multiply(mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), box);
  put(new THREE.CylinderGeometry(T.post, T.post, H + 0.5, 24).translate(0, (H + 0.5) / 2, 0));
  { const w = T.R + 0.25, s = new THREE.Shape(); s.moveTo(-w, -T.R - 1.5); s.lineTo(w, -T.R - 1.5); s.lineTo(w, 1.5); s.quadraticCurveTo(w, T.R + 0.1, 0, T.R + 0.35); s.quadraticCurveTo(-w, T.R + 0.1, -w, 1.5); s.closePath(); const lid = (h: number, y: number, k: number, m: THREE.Material) => b.add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 20 }).rotateX(Q).scale(k, 1, k).translate(0, y + h, 0), m, c, { uv: 'box', uvScale: 4 }); lid(0.3, H + 0.45, 1, M.tileWhite); lid(0.14, H + 0.75, 1.02, M.roofMembrane); brick(-T.side - 0.1, H - 0.2, -T.R - 1.4, T.side + 0.1, H + 0.5, -T.R + 0.1); } // dark lid, running back over the roof of the house
  put(new THREE.CylinderGeometry(T.R, T.R, 0.6, 48).translate(0, 0.3, 0), M.concrete); brick(-T.side, 0, -T.R, T.side, 0.598, -1.4, M.concrete);
  const maroon = std({ color: 0x5c2326, roughness: 0.5, snow: 0.3 });
  levels.forEach((lv, f) => {
    const last = f === levels.length - 1, up = last ? 0 : levels[f + 1] - lv, y = (a: number) => lv + up * (a - T.from) / T.sweep, a0 = Math.PI - (Math.PI + T.from), foot = f ? lv - 0.28 : 0; void a0;
    if (f) { put(bent(T.post, T.r + 0.02, end, 2 * Math.PI + T.from, lv - 0.16, lv), M.concrete); brick(-T.side, lv - 0.162, -T.R, T.side, lv - 0.002, -Math.sqrt(T.r * T.r - T.side * T.side) + 0.1, M.concrete); }
    // parapet of the landing: two short curved ends and the cheeks at the house
    for (const s of [-1, 1]) { const [p, q] = s < 0 ? [-meet, T.from] : [end, meet]; put(bent(T.r, T.R, p, q, foot, lv + 1.05)); brick(s < 0 ? -T.side - 0.1 : T.side, foot, -T.R, s < 0 ? -T.side : T.side + 0.1, lv + 1.05, -Math.sqrt(T.r * T.r - T.side * T.side) + 0.06); }
    if (last) { for (const h of [0.35, 0.7, 1.0]) b.add(new THREE.CylinderGeometry(0.02, 0.02, T.r - T.post, 8).rotateZ(Q), M.steel, c.clone().multiply(mat4(0, lv + h, 0, T.from - Q)).multiply(mat4((T.r + T.post) / 2)), { cast: false }); return; }
    const n = f ? 20 : 17, rh = up / n; for (let i = 0; i < n; i++) put(bent(T.post - 0.02, T.r + 0.02, T.from + T.sweep * i / n, T.from + T.sweep * (i + 1) / n, Math.max(0.55, lv + i * rh - 0.1), lv + (i + 1) * rh, 2), M.concrete);
    const e = Math.asin(T.door / T.R), band = (p: number, q: number, y0: number, y1: number) => put(bent(T.r, T.R, p, q, y0, y1)); // level bands of white tile, the flight climbs behind them
    if (f) band(T.from, end, lv - 0.28, lv + 1.05); else { band(T.from, Q - e, 0, lv + 1.05); band(Q + e, end, 0, lv + 1.05);
      const shut = T.from + T.under * T.sweep; put(bent(T.post, T.r, shut - 0.04, shut, 0.6, a => y(a) - 0.05, 1)); }
    for (const [h, w] of [[1.05, 0.05], [0.9, 0.02]]) for (const [p, q] of f ? [[T.from, end]] : [[T.from, Q - e], [Q + e, end]]) b.add(bent(T.r - w, T.R + w, p, q, lv + h, lv + h + 0.07), maroon, c, { cast: false });
    b.add(bent(T.r - 0.07, T.r - 0.03, T.from, end, a => y(a) + 0.9, a => y(a) + 0.94), M.steel, c, { cast: false });
  });
  for (let i = 0; i < 4; i++) brick(T.R - 0.25, 0.15 * i, -0.85, T.R + 0.35 + (3 - i) * 0.3, 0.15 * (i + 1), 0.85, M.granite);
}

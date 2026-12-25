import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { plaster, patch, weatherWall } from './teachmats';
import { roomMat, RoomKind } from './rooms';
import { agedGlaze, fadedSheet, oldFelt, plainWear, rustySheet, stripTiles, veiledStone, wallWear } from './aging';
import { doorLights, near, nm, sashes, doorLeaf, stairRail, wallCamera } from './closeup';
import { addHull, core, noHoles, Hole, Hull, Use } from './hulls';
import { facade, FacadeStyle, T, textTexture, KAI, CALLI, rand, rr, seed, grimeWall, canvas, toTex } from '../core/textures';

/* Modern campus & city buildings: tiled facades, open corridors, parapets, rooftop plant. */

export const STYLES: Record<string, FacadeStyle> = {
  tGrey: { wall: [104, 108, 112], band: [92, 96, 100], glass: [52, 74, 92], frame: '#e8ecee', bay: 3.6, floor: 3.6, winW: 0.66, winH: 0.56, sill: 0.22, mullions: 3 },
  domeGrey: { wall: [142, 146, 150], band: [128, 132, 136], glass: [48, 72, 96], frame: '#f0f2f4', bay: 3.6, floor: 3.7, winW: 0.62, winH: 0.56, sill: 0.22, mullions: 3 },
  dWhite: { wall: [226, 228, 228], band: [212, 214, 214], glass: [52, 74, 92], frame: '#f4f4f2', bay: 3.6, floor: 3.7, winW: 0.62, winH: 0.56, sill: 0.22, mullions: 3 },
  zhGrey: { wall: [112, 117, 124], band: [102, 107, 114], glass: [70, 104, 132], frame: '#e8ecee', bay: 3.4, floor: 3.7, winW: 0.74, winH: 0.54, sill: 0.24, mullions: 3, ac: true },
  blueGrey: { wall: [118, 130, 150], band: [104, 116, 136], glass: [46, 70, 96], frame: '#f2f4f6', bay: 3.6, floor: 3.6, winW: 0.6, winH: 0.58, sill: 0.2, mullions: 2 },
  mess: { wall: [112, 116, 136], glass: [34, 46, 58], frame: '#5a626c', bay: 3.6, floor: 3.7, winW: 0.72, winH: 0.58, sill: 0.22, mullions: 2 },
  grey: { wall: [150, 152, 154], band: [132, 134, 136], glass: [52, 74, 92], frame: '#eef0f0', bay: 3.6, floor: 3.6, winW: 0.6, winH: 0.58, sill: 0.2, mullions: 2 },
  neo: { wall: [114, 116, 117], band: [108, 110, 111], glass: [40, 54, 64], frame: '#55595c', bay: 3.6, floor: 3.9, winW: 0.66, winH: 0.66, sill: 0.16, mullions: 3, pier: [128, 130, 131] },
  white: { wall: [222, 222, 216], band: [200, 202, 200], glass: [56, 92, 120], frame: '#f4f4f2', bay: 3.4, floor: 3.3, winW: 0.56, winH: 0.58, sill: 0.24, mullions: 2, ac: true },
  /* south row, 2021 drone picture: white strip tiles, long bands of dark blue glass between narrow piers */
  strip: { wall: [194, 195, 194], band: [188, 189, 188], glass: [36, 56, 84], frame: '#aeb6bd', bay: 3.4, floor: 3.3, winW: 0.9, winH: 0.5, sill: 0.3, mullions: 4, ac: true },
  canteen: { wall: [226, 226, 222], glass: [52, 84, 104], frame: '#d8dadc', bay: 4.8, floor: 4.6, winW: 0.8, winH: 0.66, sill: 0.15, mullions: 4 },
  curtain: { wall: [70, 96, 120], glass: [44, 82, 118], frame: '#b8c2ca', bay: 3.0, floor: 3.7, winW: 1, winH: 1, sill: 0, curtain: true },
  cityA: { wall: [204, 200, 190], band: [186, 182, 172], glass: [70, 90, 104], frame: '#f4f4f2', bay: 3.3, floor: 3.0, winW: 0.56, winH: 0.55, sill: 0.25, mullions: 2, ac: true },
  cityB: { wall: [192, 174, 150], glass: [64, 84, 96], frame: '#ece8e0', bay: 3.3, floor: 3.0, winW: 0.5, winH: 0.55, sill: 0.25, mullions: 2, ac: true, pier: [196, 182, 160] },
  cityC: { wall: [166, 170, 174], glass: [56, 76, 94], frame: '#e8eaec', bay: 3.3, floor: 3.0, winW: 0.62, winH: 0.6, sill: 0.22, mullions: 2, ac: true },
  cityD: { wall: [200, 188, 166], band: [176, 150, 120], glass: [60, 80, 92], frame: '#f0ece4', bay: 3.3, floor: 3.0, winW: 0.58, winH: 0.56, sill: 0.24, mullions: 2, ac: true },
  shop: { wall: [180, 172, 160], glass: [60, 74, 84], frame: '#555', bay: 4.2, floor: 4.2, winW: 0.86, winH: 0.72, sill: 0.08, mullions: 3 },
  lilac: { wall: [144, 146, 166], glass: [52, 72, 90], frame: '#f2f3f4', bay: 3.6, floor: 3.6, winW: 0.74, winH: 0.56, sill: 0.22, mullions: 4 },
  shed: { wall: [224, 222, 214], glass: [58, 70, 76], frame: '#e6e6e2', bay: 4.4, floor: 3.7, winW: 0.52, winH: 0.42, sill: 0.3, mullions: 3 },
  old: { wall: [196, 190, 178], glass: [58, 70, 76], frame: '#cfcac0', bay: 3.2, floor: 3.0, winW: 0.5, winH: 0.55, sill: 0.25, mullions: 2, ac: true },
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function facadeMat(key: string, nightStrength = 2.4) {
  let m = matCache.get(key);
  if (!m) {
    const f = facade(key, STYLES[key]);
    m = std({ map: f.map, roughnessMap: f.roughnessMap, metalnessMap: f.metalnessMap, normalMap: f.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: f.emissiveMap, emissiveIntensity: 0, envMapIntensity: 0.9, snow: 0.6 });
    m.userData.tileW = f.tileW; m.userData.tileH = f.tileH;
    withNightEmissive(m, nightStrength);
    matCache.set(key, m);
  }
  return m;
}

/* ---- realistic campus facades: recessed windows in a solid wall of piers and spandrels ---- */
/** Blocks that the photographs show as smooth painted render rather than tile. */
const PAINTED: Record<string, number> = { tGrey: 0x757475, domeGrey: 0x86868b, mess: 0x737a90, zhGrey: 0x77787e, lilac: 0x9092a6 };
const wallCache = new Map<string, THREE.MeshStandardMaterial>();
export function wallMat(key: string) {
  let m = wallCache.get(key);
  if (!m) {
    const st = STYLES[key];
    if (PAINTED[key]) { m = plaster(PAINTED[key], st.floor); wallCache.set(key, m); return m; }
    const t = grimeWall(st.wall);
    m = patch(std({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.84, envMapIntensity: 0.45, snow: 0.5 }), key === 'strip' || key === 'white' ? 'strip' : 'wall' + st.floor, key === 'strip' || key === 'white' ? stripTiles : wallWear(st.floor)); m.name = `wall_${key}`;
    wallCache.set(key, m);
  }
  return m;
}
const bandCache = new Map<string, THREE.MeshStandardMaterial>();
function bandMat(key: string) {
  const st = STYLES[key];
  if (!st.band || PAINTED[key]) return wallMat(key);
  let m = bandCache.get(key);
  if (!m) { const t = grimeWall(st.band); m = patch(std({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.84, envMapIntensity: 0.45, snow: 0.5 }), key === 'strip' || key === 'white' ? 'strip' : 'wall' + st.floor, key === 'strip' || key === 'white' ? stripTiles : wallWear(st.floor)); m.name = `band_${key}`; bandCache.set(key, m); }
  return m;
}
/** What the rooms are used for, by the look of the block: staff housing, offices in 综合楼, classrooms elsewhere. */
const USE: Record<string, RoomKind> = { zhGrey: 'office', old: 'home', white: 'office', strip: 'office' };
const roomWin = (key: string) => { const st = STYLES[key]; return roomMat({ kind: USE[key] ?? 'class', from: 'uv', width: st.bay * 3, storey: st.floor, share: st.winW, ...(key === 'strip' ? { tint: 0x6f8fb8, cloth: 1 } : key === 'zhGrey' ? { tint: 0xcfe4f6, sky: 0.6, coat: 0.36 } : key === 'neo' ? { tint: 0x7f878e, coat: 0.12 } : {}) }); };
const frameCache = new Map<string, THREE.MeshStandardMaterial>();
function frameMat(key: string) {
  let m = frameCache.get(key);
  if (!m) { m = std({ color: new THREE.Color(STYLES[key].frame), roughness: 0.38, metalness: 0.55, snow: 0.1 }); m.name = `frame_${key}`; frameCache.set(key, m); }
  return m;
}

const FACE: Record<Side, number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
const h0 = (h: number) => Math.min(h - 0.1, 2.5);
/** An open double door: frame, two glazed leaves folded back inside, a slim canopy and granite steps. */
function entrance(b: ReturnType<typeof framed>, P: (k: number, y: number, out: number) => THREE.Matrix4, k: number, w: number, top: number, g: number, R: number, steps: boolean, W: (k: number, y: number, out: number) => THREE.Matrix4) {
  for (const e of [-1, 1]) doorLeaf(W(k + e * (w / 2 - 0.06), g + 0.01, R + 0.02).multiply(mat4(0, 0, 0, -Math.PI / 2 + e * 0.16)), w / 2 - 0.09, h0(top - g), bmats().darkRail); // both leaves stand open
  { const N = nm(); near.box(N.lit, W(k, top + (steps ? 0.24 : -0.16), R + 0.03), 0.5, 0.16, 0.05); const e = W(k, top + 0.2, R + 0.6).elements; doorLights.push({ x: e[12], y: e[13], z: e[14], kind: 0 }); near.box(N.steel, W(k, g + 0.008, R / 2), w - 0.1, 0.016, 0.2); for (let i = 0; i < 9; i++) near.box(N.rubber, W(k, g + 0.012, R + 0.16 + i * 0.075), w - 0.4, 0.014, 0.05); if (steps) wallCamera(W(k + w / 2 + 0.55, top + 0.1, R)); }
  const M = bmats(), h = top - g, bar = (x: number, y: number, bw: number, bh: number, out = R / 2, d = 0.12) => b.add(new THREE.BoxGeometry(bw, bh, d), M.darkRail, P(k + x, y, out), { cast: false });
  bar(0, top - 0.04, w, 0.08); for (const e of [-1, 1]) bar(e * (w / 2 - 0.04), g + h / 2, 0.08, h);
  if (steps) {
    b.add(new THREE.BoxGeometry(w + 1.4, 0.14, 1.5), M.tileWhite, P(k, top + 0.42, R + 0.7), { uv: 'box', uvScale: 1 }); b.add(new THREE.BoxGeometry(w + 1.44, 0.05, 1.54), M.darkRail, P(k, top + 0.5, R + 0.7), { cast: false });
    const n = Math.max(1, Math.round(g / 0.15)); for (let i = 0; i < n; i++) b.add(new THREE.BoxGeometry(w + 0.9 + (n - 1 - i) * 0.5, g / n, 1.1 + (n - 1 - i) * 0.34), M.granite, P(k, (i + 0.5) * g / n, R + (1.1 + (n - 1 - i) * 0.34) / 2), { uv: 'box', uvScale: 2.4 });
    for (let i = 0; i < n; i++) for (const q of [0.05, 0.08]) near.box(nm().joint, W(k, (i + 1) * g / n + 0.001, R + 1.1 + (n - 1 - i) * 0.34 - q), w + 0.8 + (n - 1 - i) * 0.5, 0.004, 0.012); // grooves against slipping
    if (n > 2) for (const e of [-1, 1]) stairRail(W(k + e * (w / 2 + 0.36), g, R + 0.95), (n - 1) * 0.34, g * (n - 1) / n);
  }
}
/** Dirt that rain washes off a sill or an air conditioner: a ragged dark veil, thicker at the top. Four different ones side by side. */
function dripMat() {
  const W = 512, H = 256, { c, g } = canvas(W, H); seed(91);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 26; i++) {
    const x = k * 128 + 14 + rand() * 96, l = H * (0.2 + 0.75 * rand() * rand()), w = rr(2, 11), gr = g.createLinearGradient(0, 0, 0, l), a = rr(0.10, 0.34);
    gr.addColorStop(0, `rgba(52,48,42,${a})`); gr.addColorStop(0.45, `rgba(52,48,42,${a * 0.6})`); gr.addColorStop(1, 'rgba(52,48,42,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, l);
  }
  const m = std({ map: toTex(c, { wrap: false }), transparent: true, depthWrite: false, roughness: 0.95, envMapIntensity: 0.3, snow: 0 }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.name = 'drips'; return m;
}
/** how many of the upper windows have an air conditioner outside, from the photographs of each block */
const AC: Record<string, number> = { zhGrey: 0.62, strip: 0.12, white: 0.2, old: 0.4, tGrey: 0.12, domeGrey: 0.05 };
const lot = (a: number, b: number, c: number, d: number) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + d * 4.581) * 43758.5453; return v - Math.floor(v); };
/** What sets one bay apart from the next: the unit outside, where its owner had it hung, its pipe, and what has run down the wall. */
function weatheredBay(b: ReturnType<typeof framed>, P: (k: number, y: number, out: number) => THREE.Matrix4, s: BuildingSpec, side: Side, f: number, i: number, kc: number, ww: number, bw: number, yb: number, R: number) {
  const M = bmats(), q = (n: number) => lot(s.x + 'nsew'.indexOf(side) * 7, f, i, n), lane = (s.id === 'jxNE' || s.id === 'kejiN') && side === 'n', share = lane ? 0.94 : AC[s.style] ?? 0;
  const drip = (k: number, y: number, w: number, h: number, n: number) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv, v = Math.floor(q(n) * 4), flip = q(n + 1) < 0.5; for (let e = 0; e < 4; e++) u.setX(e, (v + (flip ? 1 - u.getX(e) : u.getX(e))) / 4); b.add(g, M.drip, P(k, y - h / 2, R + 0.006), { cast: false }); };
  if (q(1) < 0.62) drip(kc + (q(2) - 0.5) * 0.2 * ww, yb - 0.07, ww * (0.75 + 0.3 * q(3)), 0.5 + 1.3 * q(4) * q(5), 6);
  if (q(8) < 0.5) drip(kc + (q(9) < 0.5 ? -1 : 1) * ww * 0.5, yb - 0.05, 0.42, 0.9 + 1.0 * q(10), 11);
  if (!f || q(13) > share) return;
  const big = q(14) > 0.8, w = big ? 0.92 : 0.78 + 0.06 * q(15), h = big ? 0.72 : 0.54 + 0.04 * q(16), e = q(17) < 0.72 ? 1 : -1, beside = lane && q(18) < 0.65;
  const ax = kc + e * (beside ? (ww + (bw - ww) / 2 - 0.1) / 2 + 0.25 : ww * (0.22 + 0.2 * q(19))), ay = yb - 0.16 - h / 2 - 0.22 * q(20) + (beside ? 0.55 * q(21) : 0), m = M.acOld[Math.min(2, Math.floor(q(22) * q(22) * 3.4))], fan = q(23) < 0.8 ? -1 : 1;
  b.add(new THREE.BoxGeometry(w, h, 0.29), m, P(ax, ay, R + 0.25));
  b.add(new THREE.CylinderGeometry(h * 0.4, h * 0.4, 0.02, 20), M.acFan, P(ax + fan * 0.12, ay, R + 0.4).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), { cast: false });
  for (let r = 1; r < 4; r++) b.add(new THREE.TorusGeometry(h * 0.1 * r + 0.02, 0.006, 4, 18), m, P(ax + fan * 0.12, ay, R + 0.412), { cast: false }); b.add(new THREE.BoxGeometry(0.012, h * 0.8, 0.008), m, P(ax + fan * 0.12, ay, R + 0.414), { cast: false }); b.add(new THREE.BoxGeometry(h * 0.8, 0.012, 0.008), m, P(ax + fan * 0.12, ay, R + 0.414), { cast: false });
  for (const d of [-1, 1]) { b.add(new THREE.BoxGeometry(0.035, 0.035, 0.42), M.darkRail, P(ax + d * w * 0.38, ay - h / 2 - 0.02, R + 0.21), { cast: false }); b.add(new THREE.BoxGeometry(0.03, 0.34, 0.03), M.darkRail, P(ax + d * w * 0.38, ay - h / 2 - 0.16, R + 0.02), { cast: false }); }
  const px = ax - fan * w * 0.46, up = yb + 0.3 - ay; b.add(new THREE.CylinderGeometry(0.026, 0.026, up, 6), M.pipe, P(px, ay + up / 2, R + 0.05), { cast: false });
  if (q(24) < 0.7) drip(ax, ay - h / 2, w * 0.8, 0.8 + 1.4 * q(25), 26);
}
/** Builds the wall mass: inset core, corner columns, spandrel bands, piers, recessed glass, sills, AC units. */
function realFacade(b: ReturnType<typeof framed>, s: BuildingSpec, H: number, skip: Side | undefined, F: Frame, plinth: number) {
  const holes = noHoles();
  const st = STYLES[s.style], fh = st.floor;
  const M = bmats();
  const wm = wallMat(s.style), bm = bandMat(s.style), gm = roomWin(s.style);
  const R = 0.3;
  const WU = 6; // wall texture tile (m)
  const id = s.id ?? `b${Math.round(s.x)}_${Math.round(s.z)}`; core(id, s.w - 2 * R - 0.5, H - 0.3, s.d - 2 * R - 0.5, mat4(F.x, 0, F.z, F.ry).multiply(mat4(s.x, H / 2, s.z)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new THREE.BoxGeometry(R, H, R), wm, mat4(s.x + sx * (s.w / 2 - R / 2), H / 2, s.z + sz * (s.d / 2 - R / 2)), { uv: 'box', uvScale: WU });
  const sills = Array.from({ length: s.floors }, (_, f) => s.attic && f === s.floors - 1 ? [fh * 0.3, fh * 0.44] : [fh * st.sill, fh * st.winH]), FM = mat4(F.x, 0, F.z, F.ry);
  for (const side of ['n', 's', 'e', 'w'] as Side[]) {
    const ry = FACE[side];
    const along = side === 'n' || side === 's';
    const len = (along ? s.w : s.d) - 2 * R, half = (along ? s.d : s.w) / 2;
    const c = Math.cos(ry), sn = Math.sin(ry);
    // local (k along face, out from core surface) → world
    const P = (k: number, y: number, out: number) => mat4(s.x + c * k + sn * (half - R + out), y, s.z - sn * k + c * (half - R + out), ry);
    const W = (k: number, y: number, out: number) => FM.clone().multiply(P(k, y, out));
    const n = Math.max(1, Math.round(len / st.bay)), bw = len / n, ww = bw * st.winW, pw = bw - ww;
    const ways = (s.ways ?? []).filter(q => q.side === side).map(q => ({ ...q, k: q.k ?? -len / 2 + (q.i + 0.5) * bw, w: q.w ?? ww })), wayAt = (f: number) => ways.filter(q => f >= (q.f0 ?? 0) && f <= (q.f1 ?? 99) && f < s.floors);
    /** a strip along the face, left out where a way goes through on that storey */
    const strip = (f: number, y0: number, y1: number, d: number, out: number, m: THREE.Material, L = len, cast = true) => { let a = -L / 2; for (const q of [...wayAt(f), { k: L / 2 + 1, w: 2 }].sort((p, q) => p.k - q.k)) { const e = q.k - q.w / 2; if (e - a > 0.01) b.add(new THREE.BoxGeometry(e - a, y1 - y0, d), m, P((a + e) / 2, (y0 + y1) / 2, out), { uv: 'box', uvScale: WU, ...(cast ? {} : { cast }) }); a = q.k + q.w / 2; } };
    const glazed = side !== skip && !s.blind?.includes(side), doors = (s.doors ?? []).filter(q => q.side === side).map(q => q.i);
    if (!glazed) {
      const ks = (s.ports ?? []).filter(q => q.side === side).map(q => (side === 'e' ? s.z - q.at : q.at - s.z)).sort((p, q) => p - q), wall = (a: number, c: number, y0: number, y1: number) => b.add(new THREE.BoxGeometry(c - a, y1 - y0, R), wm, P((a + c) / 2, (y0 + y1) / 2, R / 2), { uv: 'box', uvScale: WU });
      let from = -len / 2; for (const k of ks) { wall(from, k - PORT.w / 2, 0, H); for (let f = 0; f < s.floors; f++) wall(k - PORT.w / 2, k + PORT.w / 2, f ? f * fh + PORT.h : 0, f === s.floors - 1 ? H : (f + 1) * fh); from = k + PORT.w / 2; }
      wall(from, len / 2, 0, H); for (const k of ks) for (let f = 1; f < s.floors; f++) holes[side].push({ k, y: f * fh + 0.03, w: PORT.w, h: PORT.h - 0.03, door: true, way: true }); continue; // the ways into the links (annex.ts)
    }
    // spandrel bands (full length)
    for (let f = 0; f <= s.floors; f++) {
      const y0 = f === 0 ? 0 : (f - 1) * fh + sills[f - 1][0] + sills[f - 1][1], y1 = f === s.floors ? H : f * fh + sills[f][0];
      if (y1 - y0 < 0.02) continue;
      if (wayAt(f).length) { const lv = f ? f * fh + 0.02 : plinth, m = f ? bm : wm; b.add(new THREE.BoxGeometry(len, lv - y0, R), m, P(0, (y0 + lv) / 2, R / 2), { uv: 'box', uvScale: WU }); strip(f, lv, y1, R, R / 2, m); continue; }
      const cut = f === 0 ? doors.map(i => -len / 2 + (i + 0.5) * bw).sort((p, q) => p - q) : []; let from = -len / 2;
      for (const c of cut) { // the wall stops at the door; below the threshold it goes on
        b.add(new THREE.BoxGeometry(c - ww / 2 - from, y1 - y0, R), wm, P((from + c - ww / 2) / 2, (y0 + y1) / 2, R / 2), { uv: 'box', uvScale: WU });
        b.add(new THREE.BoxGeometry(ww, plinth, R), wm, P(c, plinth / 2, R / 2), { uv: 'box', uvScale: WU }); from = c + ww / 2;
      }
      b.add(new THREE.BoxGeometry(len / 2 - from, y1 - y0, R), f === 0 ? wm : bm, P((from + len / 2) / 2, (y0 + y1) / 2, R / 2), { uv: 'box', uvScale: WU });
    }
    // floor-slab drip lines: a slim projecting ledge at every storey
    for (let f = 1; f < s.floors; f++) strip(f, f * fh - 0.06, f * fh + 0.1, 0.1, R + 0.05, bm, len + 0.1, false);
    // rain-water downpipes near both ends of long faces, with brackets
    if (len > 16) for (const e of [-1, 1]) {
      const kx = e * (len / 2 - 0.55);
      b.add(new THREE.CylinderGeometry(0.065, 0.065, H + 0.3, 8), M.pipe, P(kx, (H + 0.3) / 2, R + 0.12));
      for (let y = 1.5; y < H; y += 2.4) b.add(new THREE.BoxGeometry(0.2, 0.05, 0.14), M.pipe, P(kx, y, R + 0.06), { cast: false });
      b.add(new THREE.CylinderGeometry(0.16, 0.1, 0.3, 8), M.pipe, P(kx, H + 0.15, R + 0.12), { cast: false });
    }
    const fmt = frameMat(s.style), mul = Math.max(1, st.mullions ?? 2);
    for (let f = 0; f < s.floors; f++) {
      const [sillY, wh] = sills[f], yb = f * fh + sillY, yc = yb + wh / 2;
      for (let i = 0; i <= n; i++) {
        const k = -len / 2 + i * bw;
        const w = i === 0 || i === n ? pw / 2 : pw;
        const kc = i === 0 ? k + w / 2 : i === n ? k - w / 2 : k;
        b.add(new THREE.BoxGeometry(w, wh, R), wm, P(kc, yc, R / 2), { uv: 'box', uvScale: WU });
      }
      for (let i = 0; i < n; i++) {
        if (s.blank?.side === side && i >= s.blank.from && !(i === n - 1 && f < (s.blank.last ?? 0))) { b.add(new THREE.BoxGeometry(ww, wh, R), wm, P(-len / 2 + (i + 0.5) * bw, yc, R / 2), { uv: 'box', uvScale: WU }); continue; }
        const kc = -len / 2 + (i + 0.5) * bw, isDoor = f === 0 && doors.includes(i), way = wayAt(f).find(q => q.i === i);
        if (way) { // no window: an open doorway, walled up beside it
          const y0 = f ? f * fh + 0.03 : plinth, top = yb + wh; holes[side].push({ k: way.k, y: y0, w: way.w, h: top - y0, door: true, way: true });
          for (const [a, c] of [[kc - ww / 2, way.k - way.w / 2], [way.k + way.w / 2, kc + ww / 2]]) if (c - a > 0.01) b.add(new THREE.BoxGeometry(c - a, wh, R), wm, P((a + c) / 2, yc, R / 2), { uv: 'box', uvScale: WU });
          rand(); rand(); if (st.ac && f > 0 && rand() < 0.22) rand(); continue; // keeps the later random details where they were
        }
        holes[side].push(isDoor ? { k: kc, y: plinth, w: ww, h: yb + wh - plinth, door: true } : { k: kc, y: yb, w: ww, h: wh });
        if (isDoor) { rand(); rand(); entrance(b, P, kc, ww, yb + wh, plinth, R, s.steps !== false, W); continue; }
        const pg = new THREE.PlaneGeometry(ww, wh);
        rand(); rand(); // keeps the later random details where they were
        const uv = pg.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, (i + 0.5 + (uv.getX(q) - 0.5) * st.winW) / 3, f + (sillY + uv.getY(q) * wh) / fh);
        b.add(pg, gm, P(kc, yc, 0.06), { cast: false });
        // aluminium frame, mullions and transom as real geometry
        const ft = 0.07, fd = 0.1, fo = 0.09;
        b.add(new THREE.BoxGeometry(ww, ft, fd), fmt, P(kc, yb + wh - ft / 2, fo), { cast: false });
        b.add(new THREE.BoxGeometry(ww, ft, fd), fmt, P(kc, yb + ft / 2, fo), { cast: false });
        for (const e of [-1, 1]) b.add(new THREE.BoxGeometry(ft, wh, fd), fmt, P(kc + e * (ww / 2 - ft / 2), yc, fo), { cast: false });
        for (let m = 1; m < mul; m++) b.add(new THREE.BoxGeometry(0.05, wh - 2 * ft, 0.07), fmt, P(kc - ww / 2 + (m * ww) / mul, yc, fo), { cast: false });
        b.add(new THREE.BoxGeometry(ww - 2 * ft, 0.05, 0.07), fmt, P(kc, yb + wh * 0.72, fo), { cast: false });
        sashes(W, kc, yb, ww - 2 * ft, wh, yb + wh * 0.72, mul, fo, fmt);
        near.box(nm().rubber, W(kc, yb - 0.076, R + 0.105), ww + 0.12, 0.008, 0.012); // drip edge under the sill
        // reveal lintel shadow line
        b.add(new THREE.BoxGeometry(ww, 0.04, R - 0.05), bm, P(kc, yb + wh + 0.02, R / 2 + 0.02), { cast: false });
        b.add(new THREE.BoxGeometry(ww + 0.16, 0.07, R + 0.12), s.style === 'mess' || s.style === 'zhGrey' ? wm : M.tileWhite, P(kc, yb - 0.035, R / 2 + 0.06), { cast: false });
        if (st.ac && f > 0 && rand() < 0.22) rand(); // keeps the later random details where they were
        weatheredBay(b, P, s, side, f, i, kc, ww, bw, yb, R);
      }
    }
  }
  { const M = bmats(), a = 0.62; b.add(new THREE.BoxGeometry(s.w + 0.3 + 2 * a, 0.1, s.d + 0.3 + 2 * a), M.concrete, mat4(s.x, 0.05, s.z), { uv: 'box', uvScale: 2, cast: false }); // cement apron, a slotted channel at its rim
    for (const side of ['n', 's', 'e', 'w'] as Side[]) { const ry = FACE[side], along = side === 'n' || side === 's', L = (along ? s.w : s.d) + 0.3 + 2 * a, o = (along ? s.d : s.w) / 2 + 0.15, Q = (k: number, y: number, out: number) => FM.clone().multiply(mat4(s.x + Math.cos(ry) * k + Math.sin(ry) * (o + out), y, s.z - Math.sin(ry) * k + Math.cos(ry) * (o + out), ry));
      const dr = (s.doors ?? []).filter(q => q.side === side).map(q => { const len = (along ? s.w : s.d) - 2 * R, n = Math.max(1, Math.round(len / st.bay)); return -len / 2 + (q.i + 0.5) * len / n; });
      for (let k = -L / 2 + 0.25; k < L / 2; k += 0.5) near.box(nm().slot, Q(k, 0.101, a - 0.13), 0.49, 0.008, 0.2);
      for (let k = -L / 2 + 1.5; k < L / 2 - 1; k += 3) { near.box(nm().joint, Q(k, 0.1005, a / 2 - 0.1), 0.012, 0.004, a - 0.2); if (!dr.some(d => Math.abs(d - k) < 2.6) && Math.round(k * 7) % 5 === 0) { near.box(nm().dark, Q(k + 0.7, 0.34, 0.006), 0.26, 0.16, 0.012); for (let i = 0; i < 4; i++) near.box(nm().handle, Q(k + 0.7, 0.285 + i * 0.037, 0.014), 0.24, 0.012, 0.012); } }
      if ((along ? s.w : s.d) > 16) for (const e of [-1, 1]) { const kx = e * ((along ? s.w : s.d) / 2 - R - 0.55); near.cyl(M.pipe, Q(kx, 0.2, 0.1).multiply(mat4(0, 0, 0, 0, 1, 1, 1, 0.9)), 0.066, 0.3); near.box(M.pipe, Q(kx, 0.62, 0.02), 0.17, 0.07, 0.17); }
    } }
  if (s.closed) return; const c = Math.cos(F.ry), q = Math.sin(F.ry);
  addHull({ id, name: s.name ?? '楼栋', use: s.use ?? 'class', x: F.x + c * s.x + q * s.z, z: F.z - q * s.x + c * s.z, ry: F.ry, w: s.w, d: s.d, floors: s.floors, fh, g: plinth, t: R, holes, rooms: s.rooms, steps: s.steps, grade: s.grade, halls: s.halls });
}

let BM: ReturnType<typeof mk> | null = null;
function mk() {
  const ft = (rgb: number[]) => { const t = T.facadeTile(rgb); return patch(std({ map: t.map, normalMap: t.normal, roughness: 0.7 }), 'wall3.6', plainWear); };
  const clad = (rgb: number[]) => { const t = T.stoneClad(rgb); return patch(std({ map: t.map, normalMap: t.normal, roughness: 0.82 }), 'veil', veiledStone); };
  return {
    tileCream: ft([226, 214, 186]),
    tileWhite: ft([192, 192, 188]),
    tileRed: ft([168, 70, 52]),
    tileGrey: ft([170, 172, 172]),
    tileDark: ft([96, 100, 104]),
    tileMid: ft([138, 142, 146]),
    tileBlueGrey: ft([114, 126, 146]),
    neoStone: clad([130, 133, 138]),
    neoStoneDark: clad([110, 113, 118]),
    concrete: patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, roughness: 0.9 }), 'wall3.6', plainWear),
    granite: std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, roughness: 0.6, color: 0xc9c6c0 }),
    graniteDark: std({ color: 0x4a4846, roughness: 0.45 }),
    roofMembrane: patch(std({ color: 0x5a5c5f, roughness: 0.95, map: T.concrete().map, envMapIntensity: 0.4 }), 'felt', oldFelt),
    rail: std({ color: 0xeeeeea, roughness: 0.35, metalness: 0.6, snow: 0.2 }),
    darkRail: std({ color: 0x3a3e42, roughness: 0.4, metalness: 0.7, snow: 0.2 }),
    steel: std({ color: 0xb8bbbe, roughness: 0.28, metalness: 0.95, snow: 0.2 }),
    darkGlass: std({ color: 0x1d2a33, roughness: 0.06, metalness: 0.9, envMapIntensity: 1.4, snow: 0 }),
    blueGlass: std({ color: 0x2a5a80, roughness: 0.05, metalness: 0.85, envMapIntensity: 1.6, snow: 0 }),
    acUnit: std({ color: 0xe6e6e2, roughness: 0.6 }),
    acOld: [0xe6e7e4, 0xdddcd6, 0xcfcabd].map(c => std({ color: c, roughness: 0.62, snow: 0.6 })),
    drip: dripMat(),
    pipe: std({ color: 0xd9dbd8, roughness: 0.5, metalness: 0.1, snow: 0.2 }),
    awning: patch(std({ color: 0x452c22, roughness: 0.8 }), 'sheet', fadedSheet),
    acFan: std({ color: 0x73777a, roughness: 0.7 }),
    acGrille: std({ color: 0x2c2f31, roughness: 0.7, metalness: 0.3 }),
    tank: std({ color: 0xcfd3d6, roughness: 0.4, metalness: 0.7 }),
    solar: std({ color: 0x1b2a4a, roughness: 0.15, metalness: 0.6, snow: 0.9 }),
    blueRoof: patch(std({ color: 0x33709f, roughness: 0.55, metalness: 0.1 }), 'sheet', fadedSheet),
    rustRoof: patch(std({ color: 0xb9b6ae, roughness: 0.8, metalness: 0.05 }), 'rust', rustySheet),
    greenRoof: patch(std({ color: 0x2d5f50, roughness: 0.6, metalness: 0.1 }), 'sheet', fadedSheet),
    greyRoof: patch(std({ map: T.roofTiles('grey').map, normalMap: T.roofTiles('grey').normal, roughness: 0.8 }), 'glaze', agedGlaze),
    redSign: patch(std({ color: 0x64231d, roughness: 0.72, snow: 0 }), 'wall', weatherWall),
    blueSign: std({ color: 0x1d4f9a, roughness: 0.5, snow: 0 }),
    banner: new Map<string, THREE.Material>(),
  };
}
export function bmats() { return (BM ??= mk()); }

/** doorways from the upper corridors to a bridge */
export const PORT = { w: 1.5, h: 3.2 };
export type Side = 'n' | 's' | 'e' | 'w';
export type BuildingSpec = {
  name?: string;
  x: number; z: number; w: number; d: number;
  floors: number; style: string;
  corridor?: Side;
  stairs?: boolean;
  roof?: 'flat' | 'solar' | 'hip' | 'blue' | 'rust' | 'green' | 'own'; // own: the caller puts a roof on it
  plinth?: number;
  parapet?: THREE.Material;
  sign?: { text: string; side: Side; color?: string; size?: number };
  banners?: { side: Side; texts: string[]; at?: number };
  redBand?: { side: Side; text: string };
  plates?: boolean;
  dome?: { dx: number; dz: number };
  entrance?: Side;
  glassTop?: boolean;
  pilasters?: boolean;
  plain?: boolean;      // no penthouse / plant on the roof
  balustrade?: 'white';
  /** stretches of a side (from, to along the building's x or z) that another block stands against: no balconies or pilasters there */
  joined?: [Side, number, number][];
  blind?: Side[];       // outer walls without windows
  blank?: { side: Side; from: number; last?: number }; // bays without windows, from this one to the right end; the end bay keeps them on the lowest `last` storeys
  ports?: { side: 'e' | 'w'; at: number }[]; // in a blind wall: a doorway to a bridge on every upper storey, centred on this z
  attic?: boolean;      // lower windows in the top storey
  pitch?: 'gable' | 'south'; // sheet roof with a ridge along the building, or one slope falling to the south (otherwise hipped)
  capped?: boolean;     // another storey stands on the roof: no lightning rail, vents or trays
  id?: string; use?: Use; rooms?: Side; doors?: { side: Side; i: number }[]; steps?: boolean; closed?: boolean; grade?: string;
  /** windows that are doorways into a round or bridging part (annex.ts): bay, storeys f0 to f1 (all), and where in the bay the door is when it is narrower */
  ways?: { side: Side; i: number; f0?: number; f1?: number; k?: number; w?: number }[];
  halls?: Hull['halls'];
};

const sideVec = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] } as const;

export type Frame = { x: number; z: number; ry: number };

/** Helper wrapping a Batch so parts are placed inside a rotated frame. */
export function framed(b0: Batch, F: Frame) {
  const FM = mat4(F.x, 0, F.z, F.ry);
  return {
    add(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, opt: any = {}) {
      b0.add(geo, mat, FM.clone().multiply(m), { ...opt, uvRot: F.ry });
    },
  };
}

export function building(b0: Batch, s: BuildingSpec, F: Frame = { x: 0, z: 0, ry: 0 }) {
  const M = bmats();
  const b = framed(b0, F);
  const fm = facadeMat(s.style);
  const fh = STYLES[s.style].floor;
  const H = s.floors * fh;
  const tw = fm.userData.tileW, th = fm.userData.tileH;
  const plinth = s.plinth ?? 0.6;
  const par = s.parapet ?? (PAINTED[s.style] ? plaster(PAINTED[s.style]) : s.pilasters ? M.neoStone : s.capped ? wallMat(s.style) : M.tileWhite);
  if (STYLES[s.style].curtain) b.add(new THREE.BoxGeometry(s.w, H, s.d), fm, mat4(s.x, H / 2, s.z), { uv: 'box', uvScale: [tw, th] });
  else realFacade(b, s, H, undefined, F, plinth);
  b.add(new THREE.BoxGeometry(s.w + 0.3, plinth, s.d + 0.3), M.granite, mat4(s.x, plinth / 2, s.z), { uv: 'box', uvScale: 2.4 });
  const cor = 0.5;
  b.add(new THREE.BoxGeometry(s.w + 0.7, cor, s.d + 0.7), par, mat4(s.x, H + cor / 2, s.z), { uv: 'box', uvScale: 1 });
  const ph = 1.1, pt = 0.24;
  const ptop = H + cor;
  const pitched = s.roof === 'hip' || s.roof === 'blue' || s.roof === 'rust' || s.roof === 'green' || s.roof === 'own';
  if (!pitched) {
    b.add(new THREE.BoxGeometry(s.w + 0.5, ph, pt), par, mat4(s.x, ptop + ph / 2, s.z + s.d / 2 + 0.1), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(s.w + 0.5, ph, pt), par, mat4(s.x, ptop + ph / 2, s.z - s.d / 2 - 0.1), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(pt, ph, s.d + 0.5), par, mat4(s.x + s.w / 2 + 0.1, ptop + ph / 2, s.z), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(pt, ph, s.d + 0.5), par, mat4(s.x - s.w / 2 - 0.1, ptop + ph / 2, s.z), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(s.w, 0.1, s.d), M.roofMembrane, mat4(s.x, ptop + 0.05, s.z), { uv: 'box', uvScale: 4 });
    // coping stones on the parapet and a lightning-conductor rail on short posts
    const cy = ptop + ph + 0.04;
    for (const [dx, dz, w, d] of [[0, s.d / 2 + 0.1, s.w + 0.6, pt + 0.12], [0, -s.d / 2 - 0.1, s.w + 0.6, pt + 0.12], [s.w / 2 + 0.1, 0, pt + 0.12, s.d + 0.6], [-s.w / 2 - 0.1, 0, pt + 0.12, s.d + 0.6]] as number[][]) {
      if (s.capped) continue;
      b.add(new THREE.BoxGeometry(w, 0.08, d), M.granite, mat4(s.x + dx, cy, s.z + dz), { uv: 'box', uvScale: 2.4, cast: false });
      const along = d < w, L = along ? w : d;
      b.add(new THREE.BoxGeometry(along ? L : 0.03, 0.03, along ? 0.03 : L), M.steel, mat4(s.x + dx, cy + 0.2, s.z + dz), { cast: false });
      for (let k = -L / 2 + 0.3; k <= L / 2; k += 1.2) b.add(new THREE.BoxGeometry(0.025, 0.2, 0.025), M.steel, mat4(s.x + dx + (along ? k : 0), cy + 0.1, s.z + dz + (along ? 0 : k)), { cast: false });
    }
    // roof drains, vent stacks and a cable tray across the membrane
    if (!s.capped) for (let i = 0; i < Math.max(2, Math.floor(s.w / 9)); i++) {
      const vx = s.x - s.w / 2 + 3 + i * ((s.w - 6) / Math.max(1, Math.floor(s.w / 9) - 1 || 1));
      b.add(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 8), M.pipe, mat4(vx, ptop + 0.45, s.z + s.d * 0.32), { cast: false });
    }
    if (!s.capped) b.add(new THREE.BoxGeometry(s.w * 0.7, 0.12, 0.35), M.darkRail, mat4(s.x + s.w * 0.05, ptop + 0.35, s.z - s.d * 0.3), { cast: false });
  } else if (s.roof !== 'own') {
    const rm = s.roof === 'blue' ? M.blueRoof : s.roof === 'rust' ? M.rustRoof : s.roof === 'green' ? M.greenRoof : M.greyRoof;
    sheetRoof(b, rm, s.x, ptop, s.z, s.w + 1.4, s.d + 1.4, s.pitch ? 1.5 : Math.min(s.w, s.d) * 0.3, s.roof !== 'hip', s.pitch);
  }

  seed(Math.round(s.x * 13 + s.z * 7) >>> 0);
  if (!pitched && !s.plain) {
    const nPent = s.w > 50 ? 2 : 1;
    for (let i = 0; i < nPent; i++) {
      const px = s.x + (nPent === 1 ? -s.w * 0.25 : (i ? 1 : -1) * s.w * 0.3), pz = s.z + rr(-s.d * 0.12, s.d * 0.12);
      b.add(new THREE.BoxGeometry(6.4, 3.2, 5.0), par, mat4(px, ptop + 1.6, pz), { uv: 'box', uvScale: 1 });
      b.add(new THREE.BoxGeometry(6.8, 0.25, 5.4), M.tileWhite, mat4(px, ptop + 3.3, pz));
      stairHead(b, px, ptop, pz);
    }
    if (s.roof === 'solar') {
      for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) {
        b.add(new THREE.BoxGeometry(4.2, 0.08, 2.0), M.solar, mat4(s.x + i * 5.2, ptop + 0.9, s.z + j * 3.2, 0, 1, 1, 1, -0.35));
      }
    } else {
      for (let i = 0; i < Math.floor(s.w / 12); i++) {
        b.add(new THREE.BoxGeometry(1.0, 0.8, 0.5), M.acUnit, mat4(s.x - s.w / 2 + 6 + i * 11 + rr(-2, 2), ptop + 0.4, s.z + rr(-s.d * 0.3, s.d * 0.3)));
      }
      if (rand() < 0.6) b.add(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 16), M.tank, mat4(s.x + s.w * 0.35, ptop + 1.1, s.z - s.d * 0.2));
    }
  }

  if (s.glassTop) {
    const y0 = H - fh + 0.4, gh = fh - 0.8;
    for (const [dx, dz, w, d] of [[0, s.d / 2 + 0.06, s.w - 0.4, 0.1], [0, -s.d / 2 - 0.06, s.w - 0.4, 0.1], [s.w / 2 + 0.06, 0, 0.1, s.d - 0.4], [-s.w / 2 - 0.06, 0, 0.1, s.d - 0.4]] as number[][]) {
      b.add(new THREE.BoxGeometry(w, gh, d), M.blueGlass, mat4(s.x + dx, y0 + gh / 2, s.z + dz));
    }
  }

  if (s.corridor) {
    const [vx, vz] = sideVec[s.corridor];
    const along = vx === 0;
    const len = along ? s.w : s.d;
    const depth = 2.6;
    const cx = s.x + vx * (s.w / 2 + depth / 2), cz = s.z + vz * (s.d / 2 + depth / 2);
    const ox = s.x + vx * (s.w / 2 + depth - 0.1), oz = s.z + vz * (s.d / 2 + depth - 0.1);
    const balMat = s.balustrade ? M.tileWhite : (s.style === 'tGrey' ? M.tileDark : par);
    for (let f = 1; f <= s.floors; f++) {
      const by = (f - 1) * fh + (f === 1 ? 0.6 : 0);
      b.add(new THREE.BoxGeometry(along ? len : depth, 0.32, along ? depth : len), M.tileWhite, mat4(cx, by, cz), { uv: 'box', uvScale: 1 });
      if (f > 1) {
        b.add(new THREE.BoxGeometry(along ? len : 0.2, 1.0, along ? 0.2 : len), balMat, mat4(ox, by + 0.66, oz), { uv: 'box', uvScale: 1 });
        b.add(new THREE.BoxGeometry(along ? len : 0.12, 0.08, along ? 0.12 : len), M.rail, mat4(ox, by + 1.2, oz));
        b.add(new THREE.BoxGeometry(along ? len : 0.3, 0.06, along ? 0.3 : len), M.granite, mat4(ox, by + 1.19, oz), { uv: 'box', uvScale: 2.4, cast: false });
        for (let k = -len / 2 + 0.6; k < len / 2; k += 1.8) b.add(new THREE.BoxGeometry(0.04, 0.12, 0.04), M.rail, mat4(ox + (along ? k : 0), by + 1.29, oz + (along ? 0 : k)), { cast: false });
        if (s.plates) {
          const bay = STYLES[s.style].bay * 2;
          for (let k = -len / 2 + bay / 2; k < len / 2; k += bay) {
            b.add(new THREE.BoxGeometry(along ? 1.6 : 0.05, 0.42, along ? 0.05 : 1.6), M.blueSign, mat4(ox + vx * 0.13 + (along ? k : 0), by + 0.66, oz + vz * 0.13 + (along ? 0 : k)), { cast: false });
          }
        }
      }
    }
    b.add(new THREE.BoxGeometry(along ? len + 0.6 : depth + 0.6, cor, along ? depth + 0.6 : len + 0.6), par, mat4(cx, H + cor / 2, cz), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(along ? len + 0.5 : pt, ph, along ? pt : len + 0.5), par, mat4(ox + vx * 0.3, ptop + ph / 2, oz + vz * 0.3), { uv: 'box', uvScale: 1 });
    const bay = STYLES[s.style].bay * 2;
    for (let k = -len / 2; k <= len / 2 + 0.01; k += bay) {
      const qx = s.x + vx * (s.w / 2 + depth - 0.25) + (along ? k : 0), qz = s.z + vz * (s.d / 2 + depth - 0.25) + (along ? 0 : k);
      b.add(new THREE.BoxGeometry(0.55, H, 0.55), s.balustrade ? M.tileDark : balMat, mat4(qx, H / 2, qz), { uv: 'box', uvScale: 1 });
    }
    if (s.redBand) {
      const tex = textTexture(s.redBand.text, { w: 2048, h: 128, bg: '#b3140e', color: '#fff4dc', font: KAI });
      const mat = std({ map: tex, roughness: 0.6, snow: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
      withNightEmissive(mat, 0.25);
      b.add(new THREE.PlaneGeometry(len * 0.9, 1.25), mat, mat4(ox + vx * 0.32, ptop + 0.2, oz + vz * 0.32, Math.atan2(vx, vz)), { cast: false });
    }
  }

  if (s.stairs) {
    const along = s.w >= s.d;
    for (const e of [-1, 1]) {
      const tx = along ? s.x + e * (s.w / 2 + 2.2) : s.x, tz = along ? s.z : s.z + e * (s.d / 2 + 2.2);
      const tw2 = along ? 4.4 : 7.2, td2 = along ? 7.2 : 4.4;
      b.add(new THREE.BoxGeometry(tw2, H + 2.2, td2), par, mat4(tx, (H + 2.2) / 2, tz), { uv: 'box', uvScale: 1 });
      const gx = along ? tx + e * (tw2 / 2 + 0.02) : tx, gz = along ? tz : tz + e * (td2 / 2 + 0.02);
      b.add(new THREE.BoxGeometry(along ? 0.06 : 2.2, H - 2, along ? 2.2 : 0.06), M.darkGlass, mat4(gx, H / 2 + 1, gz));
    }
  }

  if (s.pilasters) {
    /* 新教学楼, after the 2026 photo: a flat pier between every two windows through the second to fourth storey, solid-panelled rails between
       the piers, string courses below and above them, an attic with low windows, and a sloping eave far out over it. The ground storey is hidden there. */
    // (no `cast: false` in here: the batch would then drop the shadow of everything made of the same stone, parapets included)
    const against = (side: Side, k: number, half: number) => (s.joined ?? []).some(([q, a, c]) => { const p = k + (side === 'n' || side === 's' ? s.x : s.z); return q === side && p + half > a && p - half < c; });
    const D = 0.95, bay = STYLES[s.style].bay, y0 = fh + 0.3, y1 = (s.floors - 1) * fh + 0.2, st = { uv: 'box', uvScale: 1.2 };
    for (const side of ['n', 's', 'e', 'w'] as Side[]) {
      const [vx, vz] = sideVec[side], along = vx === 0, len = along ? s.w : s.d, half = (along ? s.d : s.w) / 2;
      const put = (m: THREE.Material, k: number, y: number, out: number, w: number, h: number, d: number, o: any = st) => b.add(new THREE.BoxGeometry(along ? w : d, h, along ? d : w), m, mat4(s.x + vx * (half + out) + (along ? k : 0), y, s.z + vz * (half + out) + (along ? 0 : k)), o);
      const n = Math.max(1, Math.round((len - 0.6) / bay)), bw = (len - 0.6) / n, blind = s.blind?.includes(side);
      if (!blind) for (let i = 0; i <= n; i++) {
        const edge = i === 0 || i === n, w = edge ? 0.53 + D : 1.1, k = i === 0 ? -len / 2 + w / 2 - D : i === n ? len / 2 - w / 2 + D : -len / 2 + 0.3 + i * bw;
        if (!against(side, k, w / 2 - 0.5)) { put(M.neoStone, k, (y0 + y1) / 2, D / 2, w, y1 - y0, D); put(M.neoStone, k, y1 + 0.42 + (H - 0.55 - y1 - 0.42) / 2, 0.05, 0.86, H - 0.97 - y1 - 0.2, 0.1); }
        if (edge && i) continue; if (i === n) continue;
        const c = -len / 2 + 0.3 + (i + 0.5) * bw, span = bw - 1.1; if (against(side, c, span / 2)) continue;
        for (let f = 1; f < s.floors - 1; f++) { // rail: kerb, solid panels set back between posts, hand rail
          const y = f * fh + 0.3; put(M.neoStone, c, y - 0.06, (D - 0.06) / 2, span, 0.36, D - 0.06); put(M.neoStoneDark, c, y + 0.42, D - 0.22, span * 0.56, 0.6, 0.07); put(M.neoStone, c, y + 0.8, D - 0.2, span, 0.13, 0.17);
          b.add(new THREE.CylinderGeometry(0.045, 0.045, fh - 0.5, 8), M.pipe, mat4(s.x + vx * (half + 0.1) + (along ? c + span / 2 - 0.14 : 0), y + fh / 2 - 0.1, s.z + vz * (half + 0.1) + (along ? 0 : c + span / 2 - 0.14)), { cast: false });
          for (const q of [-0.5, -0.29, 0.29, 0.5]) put(M.neoStone, c + q * (span - 0.14), y + 0.43, D - 0.2, 0.13, 0.62, 0.13);
        }
      }
      // string courses run round the corners; where another block stands they are inside its wall
      for (const [y, h, o] of [[fh + 0.02, 0.2, D + 0.14], [fh + 0.2, 0.2, D + 0.06], [fh - 0.16, 0.14, D - 0.02], [y1 + 0.12, 0.24, D + 0.08], [y1 + 0.31, 0.12, D + 0.2], [H - 0.42, 0.18, 0.14]]) {
        const spans: [number, number][] = [[-len / 2 - o, len / 2 + o]], mid = along ? s.x : s.z;
        for (const [q, a, c] of s.joined ?? []) if (q === side) { const [u, v] = spans.pop()!; const e = a - mid, g = c - mid; if (e > u + 0.7) spans.push([u, e]); if (g < v - 0.7) spans.push([g, v]); if (!spans.length) spans.push([0, 0]); }
        for (const [u, v] of spans) if (v > u) put(M.neoStone, (u + v) / 2, y, o / 2, v - u, h, o);
      }
    }
    eaves(b, M.neoStoneDark, M.greyRoof, s.x, H, s.z, s.w, s.d);
  }

  if (s.entrance) {
    const [vx, vz] = sideVec[s.entrance];
    const ex = s.x + vx * (s.w / 2 + 3), ez = s.z + vz * (s.d / 2 + 3);
    const along = vx === 0;
    b.add(new THREE.BoxGeometry(along ? 12 : 6, 0.5, along ? 6 : 12), M.tileWhite, mat4(ex, 4.6, ez));
    for (const k of [-5, 5]) b.add(new THREE.CylinderGeometry(0.3, 0.3, 4.4, 16), M.steel, mat4(ex + (along ? k : vx * 2.4), 2.2, ez + (along ? vz * 2.4 : k)));
    b.add(new THREE.BoxGeometry(along ? 6 : 0.1, 3.2, along ? 0.1 : 6), M.darkGlass, mat4(s.x + vx * (s.w / 2 + 0.05), 1.6 + plinth, s.z + vz * (s.d / 2 + 0.05)));
    for (let i = 0; i < 3; i++) b.add(new THREE.BoxGeometry(along ? 14 - i : 2.4, 0.15 * (3 - i), along ? 2.4 : 14 - i), M.granite, mat4(ex + vx * (2.6 + i * 0.35), 0.075 * (3 - i), ez + vz * (2.6 + i * 0.35)), { uv: 'box', uvScale: 2.4 });
  }

  if (s.sign) {
    const [vx, vz] = sideVec[s.sign.side];
    const len = s.sign.size ?? Math.min(18, (vx === 0 ? s.w : s.d) * 0.4);
    const tex = textTexture(s.sign.text, { w: 1024, h: 200, color: s.sign.color ?? '#c0261c', font: CALLI });
    const sm = std({ map: tex, transparent: true, alphaTest: 0.3, roughness: 0.4, metalness: 0.2, snow: 0, emissive: 0xff3020, emissiveMap: tex, emissiveIntensity: 0 });
    withNightEmissive(sm, 1.5);
    const sx = s.x + vx * (s.w / 2 + 0.36), sz = s.z + vz * (s.d / 2 + 0.36);
    b.add(new THREE.PlaneGeometry(len, len * 0.2), sm, mat4(sx, ptop + 0.6, sz, Math.atan2(vx, vz)), { cast: false });
  }

  if (s.banners) {
    const [vx, vz] = sideVec[s.banners.side];
    const ry = Math.atan2(vx, vz);
    const n = s.banners.texts.length;
    const at = s.banners.at ?? 0;
    s.banners.texts.forEach((t, i) => {
      let mat = M.banner.get(t);
      if (!mat) {
        const tex = textTexture(t, { w: 160, h: 1200, bg: '#b3140e', color: '#ffe8a0', vertical: true, font: KAI });
        mat = std({ map: tex, roughness: 0.8, side: THREE.DoubleSide, snow: 0 });
        M.banner.set(t, mat);
      }
      const off = at + (i - (n - 1) / 2) * 4.2;
      const along = vx === 0;
      const bx = s.x + vx * (s.w / 2 + (s.corridor === s.banners!.side ? 2.85 : 0.25)) + (along ? off : 0);
      const bz = s.z + vz * (s.d / 2 + (s.corridor === s.banners!.side ? 2.85 : 0.25)) + (along ? 0 : off);
      const bh = Math.min(H - 6, 15);
      b.add(new THREE.PlaneGeometry(1.5, bh), mat, mat4(bx, H - 1.5 - bh / 2, bz, ry), { cast: false });
    });
  }

  if (s.dome) {
    const dx = s.x + s.dome.dx, dz = s.z + s.dome.dz;
    b.add(new THREE.CylinderGeometry(4.6, 4.6, 3.4, 40), par, mat4(dx, ptop + 1.7, dz), { uv: 'box', uvScale: 1 });
    b.add(new THREE.CylinderGeometry(4.9, 4.9, 0.3, 40), M.tileWhite, mat4(dx, ptop + 3.5, dz));
    const domeMat = std({ color: 0xe4e8ec, roughness: 0.22, metalness: 0.85, envMapIntensity: 1.3 });
    b.add(new THREE.SphereGeometry(4.7, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeMat, mat4(dx, ptop + 3.6, dz));
    b.add(new THREE.BoxGeometry(1.1, 0.08, 4.8), M.darkGlass, mat4(dx, ptop + 6.9, dz + 2.0, 0, 1, 1, 1, -0.75));
  }
  return { H, top: ptop + ph };
}

/** Plain hip roof (four slopes) over a rectangle, top at y + rise. */
export function hipRoof(b: { add: (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, o?: any) => void }, mat: THREE.Material, x: number, y: number, z: number, w: number, d: number, rise: number) {
  const r = Math.min(w, d) / 2;
  const hw = w / 2, hd = d / 2, ridge = Math.max(0, hw - r);
  const v = [
    -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd,
    -ridge, rise, 0, ridge, rise, 0,
  ];
  const idx = [0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  // ensure upward normals
  if (ng.attributes.normal.getY(3) < 0) { const p = ng.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } ng.computeVertexNormals(); }
  b.add(ng, mat, mat4(x, y, z), { uv: 'box', uvScale: 1 });
}

/** Eave far out over the wall all round: flat soffit, thin edge, a slope that rises to the parapet behind it. */
function eaves(b: ReturnType<typeof framed>, stone: THREE.Material, tile: THREE.Material, x: number, H: number, z: number, w: number, d: number) {
  const o = 1.35, up = 1.35, a = w / 2 + 0.24, c = d / 2 + 0.24, A = w / 2 + o, C = d / 2 + o;
  b.add(new THREE.BoxGeometry(2 * A, 0.16, 2 * C), stone, mat4(x, H + 0.08, z), { uv: 'box', uvScale: 1.2 });
  const g = new THREE.BufferGeometry(), v: number[] = [], quad = (p: number[], q: number[], r: number[], t: number[]) => v.push(...p, ...q, ...r, ...p, ...r, ...t), y0 = 0.17, y1 = 0.17 + up;
  quad([-A, y0, C], [A, y0, C], [a, y1, c], [-a, y1, c]); quad([A, y0, -C], [-A, y0, -C], [-a, y1, -c], [a, y1, -c]); quad([A, y0, C], [A, y0, -C], [a, y1, -c], [a, y1, c]); quad([-A, y0, -C], [-A, y0, C], [-a, y1, c], [-a, y1, -c]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); b.add(g, tile, mat4(x, H, z), { uv: 'box', uvScale: 1 });
}

/** Low roof of ribbed sheet with white gable walls: a ridge along x, or a single slope that falls to +z. */
function lowRoof(b: ReturnType<typeof framed>, mat: THREE.Material, x: number, y: number, z: number, w: number, d: number, rise: number, single: boolean) {
  const M = bmats(), F = mat4(x, y, z), put = (g: THREE.BufferGeometry, m: THREE.Material, q: THREE.Matrix4, o: any = {}) => b.add(g, m, F.clone().multiply(q), o), D = d - 0.6;
  const s = new THREE.Shape(); s.moveTo(-D / 2, 0); s.lineTo(D / 2, 0); if (single) s.lineTo(D / 2, rise); else s.lineTo(0, rise); s.closePath(); // x of the shape runs to the north
  put(new THREE.ExtrudeGeometry(s, { depth: w - 1.2, bevelEnabled: false }).translate(0, 0, -(w - 1.2) / 2).rotateY(Math.PI / 2), M.tileWhite, mat4(), { uv: 'box', uvScale: 1 });
  for (const e of single ? [1] : [-1, 1]) {
    const run = single ? d : d / 2, tilt = Math.atan2(rise, single ? D : D / 2), L = run / Math.cos(tilt), mid = mat4(0, rise / 2 + (single ? 0 : -0.3 * Math.tan(tilt) / 2) + 0.05, single ? 0 : e * d / 4, 0, 1, 1, 1, e * tilt);
    put(new THREE.BoxGeometry(w, 0.07, L), mat, mid);
    for (let k = -w / 2 + 0.2; k < w / 2; k += 0.76) put(new THREE.BoxGeometry(0.07, 0.05, L), mat, mid.clone().multiply(mat4(k, 0.05, 0)));
  }
  if (!single) put(new THREE.BoxGeometry(w, 0.06, 0.4), mat, mat4(0, rise + 0.12, 0));
}

/** Hip roof of a campus building: the ridge follows the longer side, the eaves are closed below and end in a fascia, sheet metal gets its ribs. */
function sheetRoof(b: ReturnType<typeof framed>, mat: THREE.Material, x: number, y: number, z: number, w: number, d: number, rise: number, ribs: boolean, pitch?: 'gable' | 'south') {
  if (pitch) return lowRoof(b, mat, x, y, z, w, d, rise, pitch === 'south');
  const turn = d > w, L = turn ? d : w, D = turn ? w : d, F = mat4(x, y, z, turn ? Math.PI / 2 : 0), r = D / 2, half = L / 2, up = Math.atan2(rise, r), slope = Math.hypot(rise, r);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, q: THREE.Matrix4, o: any = {}) => b.add(g, m, F.clone().multiply(q), o);
  hipRoof({ add: put }, mat, 0, 0, 0, L, D, rise);
  put(new THREE.BoxGeometry(L - 0.04, 0.05, D - 0.04), bmats().tileWhite, mat4(0, -0.03, 0), { uv: 'box', uvScale: 1, cast: false });
  for (const e of [-1, 1]) { put(new THREE.BoxGeometry(L + 0.06, 0.2, 0.05), mat, mat4(0, -0.05, e * r)); put(new THREE.BoxGeometry(0.05, 0.2, D), mat, mat4(e * half, -0.05, 0)); }
  if (!ribs) return;
  for (const e of [-1, 1]) {
    for (let k = -half + 0.45; k < half - 0.2; k += 0.76) { const t = Math.min(1, (half - Math.abs(k)) / r); put(new THREE.BoxGeometry(0.06, 0.05, slope * t), mat, mat4(k, rise * t / 2 + 0.02, e * (r - r * t / 2), 0, 1, 1, 1, e * up)); }
    for (let k = -r + 0.45; k < r - 0.2; k += 0.76) { const t = (r - Math.abs(k)) / r; put(new THREE.BoxGeometry(slope * t, 0.05, 0.06), mat, mat4(e * (half - r * t / 2), rise * t / 2 + 0.02, k, 0, 1, 1, 1, 0, -e * up)); }
  }
  // caps over ridge and hips
  if (half > r) put(new THREE.BoxGeometry(2 * (half - r) + 0.2, 0.08, 0.34), mat, mat4(0, rise + 0.03, 0));
  for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
    const from = new THREE.Vector3(ex * half, 0.03, ez * r), to = new THREE.Vector3(ex * (half - r), rise + 0.03, 0), dir = to.clone().sub(from), m = new THREE.Matrix4().lookAt(to, from, new THREE.Vector3(0, 1, 0)).setPosition(from.clone().add(to).multiplyScalar(0.5));
    put(new THREE.BoxGeometry(0.28, 0.07, dir.length()), mat, m);
  }
}

/** The stair head on a flat roof: a steel door with its step and hood on one side, a louvred vent on the others. */
function stairHead(b: ReturnType<typeof framed>, x: number, y: number, z: number) {
  const M = bmats(), o = { cast: false }, add = (m: THREE.Material, w: number, h: number, d: number, dx: number, dy: number, dz: number) => b.add(new THREE.BoxGeometry(w, h, d), m, mat4(x + dx, y + dy, z + dz), o);
  add(M.pipe, 1.12, 2.16, 0.06, 1.2, 1.18, 2.52); add(M.darkRail, 0.96, 2.04, 0.06, 1.2, 1.15, 2.54); add(M.steel, 0.04, 0.16, 0.06, 1.56, 1.15, 2.58); add(M.granite, 1.5, 0.14, 0.8, 1.2, 0.12, 2.9); add(M.tileWhite, 1.6, 0.1, 0.8, 1.2, 2.5, 2.88);
  for (const [dx, dz, along] of [[-1.5, 2.52, 1], [0, -2.52, 1], [3.22, 0, 0], [-3.22, 0, 0]]) {
    add(M.pipe, along ? 1.3 : 0.06, 0.9, along ? 0.06 : 1.3, dx, 2.2, dz); const s = Math.sign(along ? dz : dx) * 0.03;
    for (let i = 0; i < 6; i++) add(M.acGrille, along ? 1.16 : 0.06, 0.06, along ? 0.06 : 1.16, dx + (along ? 0 : s), 1.86 + i * 0.135, dz + (along ? s : 0));
  }
}

/** Simple residential tower for the surrounding city (low draw cost). */
export function tower(b: Batch, x: number, z: number, w: number, d: number, floors: number, style: string, ry = 0) {
  const fm = facadeMat(style, 1.6);
  const M = bmats();
  const H = floors * STYLES[style].floor;
  const F = mat4(x, 0, z, ry);
  b.add(new THREE.BoxGeometry(w, H, d), fm, F.clone().multiply(mat4(0, H / 2, 0)), { uv: 'box', uvScale: [fm.userData.tileW, fm.userData.tileH], uvRot: ry });
  b.add(new THREE.BoxGeometry(w + 0.6, 1.2, d + 0.6), M.tileWhite, F.clone().multiply(mat4(0, H + 0.6, 0)), { uv: 'box', uvScale: 1, uvRot: ry });
  if (floors > 10) {
    b.add(new THREE.BoxGeometry(w * 0.4, 4.2, d * 0.45), M.tileWhite, F.clone().multiply(mat4(0, H + 2.1, 0)), { uv: 'box', uvScale: 1, uvRot: ry });
  }
  seed(Math.round(x * 31 + z * 17) >>> 0);
  towerDetail(b, x, z, w, d, floors, STYLES[style].floor, !!STYLES[style].ac, ry);
  return H;
}

/** Balconies, AC units, solar water heaters and a stair hut on a plain box building. */
let _bg: THREE.MeshStandardMaterial | undefined;
/** Enclosed balconies of the neighbouring flats: pale reflective glass with curtains behind, not black. */
const balconyGlass = () => (_bg ??= patch(std({ color: 0x46586c, roughness: 0.2, metalness: 0.1, snow: 0 }), 'balcony', sh => { // closed-in balconies: white bars, every pane a little different, washing and curtains behind some
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { float al = (abs(vSnowN.x) > abs(vSnowN.z) ? vSnowP.z : vSnowP.x) / 0.78, y = vSnowP.y / 3.0, w = fwidth(al), v = fwidth(y); vec2 id = vec2(floor(al), floor(y)); float h = snowHash(id), g = snowHash(vec2(floor(al / 3.0), id.y) + 5.0), fy = fract(y);
      diffuseColor.rgb *= 0.55 + 0.9 * h; if (g > 0.6) diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.34, 0.33, 0.30), vec3(0.20, 0.26, 0.36), step(0.82, g)), 0.65);
      float bar = max(1.0 - smoothstep(0.035, 0.035 + w, min(fract(al), 1.0 - fract(al))), 1.0 - smoothstep(0.010, 0.010 + v, abs(fy - 0.74))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.63, 0.63), bar * min(1.0, 0.07 / max(w, 0.05))); }`); }));

/** The white staff flats along the north lane, from the drone picture of 花戏楼: closed-in balconies with dark blue glass standing out from the wall,
 * brown weather boards over some, iron cages at the windows between them, air conditioners and pipes wherever there was room. Which flat has what is guessed. */
function laneFlats(b: Batch, w: number, d: number, floors: number, fh: number, F: THREE.Matrix4) {
  const M = bmats(), at = (x: number, y: number, z: number, rx = 0) => F.clone().multiply(mat4(x, y, z, 0, 1, 1, 1, rx)), n = Math.max(2, Math.round(w / 7.6)), unit = w / n, bw = 3.9, out = 1.25, z = d / 2, o = { cast: false };
  const box = (m: THREE.Material, x: number, y: number, zz: number, ww: number, h: number, dd: number, rx = 0, cast = false) => b.add(new THREE.BoxGeometry(ww, h, dd), m, at(x, y, zz, rx), { uv: 'box', uvScale: 1, ...(cast ? {} : o) });
  for (let i = 0; i < n; i++) {
    const kx = -w / 2 + (i + 0.36) * unit, kw = kx + bw / 2 + (unit - bw) / 2;
    b.add(new THREE.CylinderGeometry(0.055, 0.055, floors * fh, 8), M.pipe, at(kx - bw / 2 - 0.18, floors * fh / 2, z + 0.09), o);
    for (let f = 0; f < floors; f++) {
      const y = f * fh, q = (a: number) => lot(w, f, i, a), cage = (x: number, ww: number, yy: number, h: number, zz: number, dd: number) => {
        for (let k = 0; k <= Math.round(ww / 0.17); k++) box(M.darkRail, x - ww / 2 + (k * ww) / Math.round(ww / 0.17), yy, zz + dd, 0.022, h, 0.022);
        for (const e of [-0.5, 0, 0.5]) box(M.darkRail, x, yy + e * h, zz + dd, ww, 0.03, 0.03); for (const e of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) box(M.darkRail, x + e * ww, yy + v * h, zz + dd / 2, 0.03, 0.03, dd); box(M.darkRail, x, yy - h / 2, zz + dd / 2, ww, 0.02, dd); };
      if (f) {
        box(M.tileWhite, kx, y + 0.42, z + out / 2, bw, 1.0, out, 0, true); // floor and solid breast
        box(balconyGlass(), kx, y + 1.72, z + out / 2 - 0.03, bw - 0.12, 1.6, out - 0.1); box(M.tileWhite, kx, y + 2.6, z + out / 2, bw, 0.2, out);
        if (q(1) < 0.38) { box(M.awning, kx, y + 2.62, z + out + 0.3, bw + 0.2, 0.04, 0.8, 0.38); } if (q(2) < 0.3) cage(kx, bw - 0.1, y + 1.7, 1.6, z + out, 0.32);
      }
      if (q(3) < 0.62) cage(kw, 1.75, y + 1.65, 1.6, z + 0.02, 0.28); if (q(4) < 0.4) box(M.awning, kw, y + 2.62, z + 0.32, 2.0, 0.04, 0.66, 0.42);
      if (f && q(5) < 0.8) { const m = M.acOld[Math.floor(q(6) * 2.99)], side = q(7) < 0.5, x = side ? kw + (q(8) - 0.5) * 1.2 : kx + (q(8) - 0.5) * 2.4, zz = side ? z + 0.24 : z + out + 0.2, yy = y + (side ? 0.45 : 0.3); box(m, x, yy, zz, 0.82, 0.56, 0.3); b.add(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 16), M.acFan, at(x - 0.12, yy, zz + 0.155, Math.PI / 2), o); }
    }
  }
}

export function towerDetail(b: Batch, x: number, z: number, w: number, d: number, floors: number, fh: number, resi: boolean, ry = 0, lane = false) {
  const M = bmats(), H = floors * fh, F = mat4(x, 0, z, ry);
  const at = (x: number, y: number, z: number, r = 0) => F.clone().multiply(mat4(x, y, z, r));
  // south-facing balconies: slab, solid lower panel, rail, occasional enclosed glass
  const all = b; if (lane) { laneFlats(b, w, d, floors, fh, F); b = { add() {} } as unknown as Batch; } // the same random numbers are drawn, so the rest of the town stays as it was
  if (resi && w > 8) {
    const bay = 3.3, nb = Math.floor((w - 1) / (bay * 2));
    for (let i = 0; i < nb; i++) {
      const kx = -w / 2 + bay + i * bay * 2 + 0.5;
      const closed = rand() < 0.55;
      for (let f = 1; f < floors; f++) {
        const y = f * fh;
        b.add(new THREE.BoxGeometry(bay * 1.4, 0.14, 1.3), M.tileWhite, at(kx, y, d / 2 + 0.65), { uv: 'box', uvScale: 1, uvRot: ry, cast: f % 3 === 0 });
        b.add(new THREE.BoxGeometry(bay * 1.4, 0.9, 0.08), M.tileWhite, at(kx, y + 0.52, d / 2 + 1.28), { uv: 'box', uvScale: 1, uvRot: ry, cast: false });
        if (closed) b.add(new THREE.BoxGeometry(bay * 1.4 - 0.1, fh - 1.1, 0.04), balconyGlass(), at(kx, y + 0.97 + (fh - 1.1) / 2, d / 2 + 1.27), { cast: false });
        else b.add(new THREE.BoxGeometry(bay * 1.4, 0.05, 0.06), M.steel, at(kx, y + 1.1, d / 2 + 1.28), { cast: false });
        if (rand() < 0.35) b.add(new THREE.BoxGeometry(0.8, 0.55, 0.3), M.acUnit, at(kx + bay * 0.75 + 0.5, y + 0.4, d / 2 + 0.2), { cast: false });
      }
    }
    // AC units scattered on the north face
    for (let f = 1; f < floors; f++) for (let k = -w / 2 + 2; k < w / 2 - 1; k += 3.3) if (rand() < 0.3) b.add(new THREE.BoxGeometry(0.8, 0.55, 0.3), M.acUnit, at(k, f * fh + 0.35, -d / 2 - 0.16), { cast: false });
  }
  b = all;
  // rooftop: solar water heaters (tube racks + tanks), stair hut, vents
  if (resi) {
    const n = Math.floor(rr(2, Math.max(3, w / 4)));
    for (let i = 0; i < n; i++) {
      const sx = rr(-w / 2 + 1.2, w / 2 - 1.2), sz = rr(-d / 2 + 1.2, d / 2 - 1.2);
      b.add(new THREE.BoxGeometry(1.8, 0.05, 1.5), M.solar, at(sx, H + 1.7, sz + 0.2, 0).multiply(new THREE.Matrix4().makeRotationX(-0.6)), { cast: false });
      b.add(new THREE.CylinderGeometry(0.22, 0.22, 1.9, 10), M.tank, at(sx, H + 2.15, sz - 0.35).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), { cast: false });
      for (const e of [-0.8, 0.8]) b.add(new THREE.BoxGeometry(0.04, 1.0, 0.04), M.steel, at(sx + e, H + 1.65, sz - 0.3), { cast: false });
    }
    if (floors <= 10) b.add(new THREE.BoxGeometry(3.2, 2.6, 4.0), M.tileWhite, at(rr(-w / 4, w / 4), H + 1.3, 0), { uv: 'box', uvScale: 1, uvRot: ry });
  }
}

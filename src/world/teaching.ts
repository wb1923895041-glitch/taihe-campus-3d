import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batch, mat4 } from '../core/batch';
import { std } from '../core/materials';
import { KAI, canvas, textTexture, toTex, seed, rand, rr } from '../core/textures';
import { bmats } from './buildings';
import { near, nm } from './closeup';
import { pictured } from './fittings';
import { wx, wz } from './layout';
import { addHull, core, KEJI_LIFT, noHoles, storeyY, type Hole } from './hulls';
import { DOME } from './annex';
import { alu, cladding, curtainGlass, darkPane, dullSteel, goldBall, groove, pavers, plaster, redGranite, roomGlass, shade, slabWhite, Zone } from './teachmats';

/*
 * The 教学楼 court, modelled from the ground-level frames in research/bili-teaching-dome.png:
 * smooth grey painted walls with a dark string groove at every storey, small white aluminium sliding
 * windows, a stone-clad ground storey under the great void of the main block, an open-corridor north
 * wing between two stair towers, and the three-storey south hall with full-height piers.
 */

export const FH = 3.6;
const GREY = 0x777876, GREY_LIGHT = 0x8a898c, GREY_DARK = 0x67666a;
type Dir = 'n' | 's' | 'e' | 'w';
const RY: Record<Dir, number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
const TH = 0.3;

/** Outer face plane: k runs left → right as seen from outside, z points outward, origin at the face centre. */
const plane = (dir: Dir, sx: number, sy: number) => mat4(wx(sx), 0, wz(sy), RY[dir]);
const at = (F: THREE.Matrix4, x: number, y: number, z: number, ry = 0) => F.clone().multiply(mat4(x, y, z, ry));

/** A wall slab with true openings; the extrusion gives every window its reveal. */
function wall(b: Batch, F: THREE.Matrix4, len: number, y0: number, y1: number, holes: Hole[], m: THREE.Material, th = TH) {
  const s = new THREE.Shape(); s.moveTo(-len / 2, y0); s.lineTo(len / 2, y0); s.lineTo(len / 2, y1); s.lineTo(-len / 2, y1); s.closePath();
  for (const h of holes) { const p = new THREE.Path(); p.moveTo(h.k - h.w / 2, h.y); p.lineTo(h.k - h.w / 2, h.y + h.h); p.lineTo(h.k + h.w / 2, h.y + h.h); p.lineTo(h.k + h.w / 2, h.y); p.closePath(); s.holes.push(p); }
  b.add(new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false }), m, at(F, 0, 0, -th), { uv: 'box', uvScale: 2.4 });
}

/** White aluminium sliding window: fixed lights over two sashes that overlap on separate tracks. */
function slider(b: Batch, F: THREE.Matrix4, h: Hole, zone: Zone, cols = 2) {
  const f = alu(), z = -0.17, yb = h.y, yc = h.y + h.h / 2, o = { cast: false };
  b.add(new THREE.PlaneGeometry(h.w, h.h), roomGlass(h.w, h.h, zone), at(F, h.k, yc, z), o);
  const bar = (x: number, y: number, w: number, hh: number, dz = 0.03, d = 0.07) => b.add(new THREE.BoxGeometry(w, hh, d), f, at(F, h.k + x, y, z + dz), o);
  bar(0, yb + 0.03, h.w, 0.06, 0.04, 0.1); bar(0, yb + h.h - 0.03, h.w, 0.06, 0.04, 0.1);
  for (const e of [-1, 1]) bar(e * (h.w / 2 - 0.03), yc, 0.06, h.h, 0.04, 0.1);
  const ty = h.h > 1.2 ? yb + h.h * 0.7 : yb + h.h; if (h.h > 1.2) bar(0, ty, h.w, 0.055);
  for (let i = 1; i < cols; i++) bar(-h.w / 2 + (i * h.w) / cols, yc, 0.06, h.h, i % 2 ? 0.05 : 0.02, 0.05);
  // sash rails sit on two depths, which is what makes a sliding window read as one
  for (let i = 0; i < cols; i++) { const cw = h.w / cols, x = -h.w / 2 + (i + 0.5) * cw, dz = i % 2 ? 0.055 : 0.015; bar(x, yb + 0.09, cw, 0.05, dz, 0.035); bar(x, ty - 0.05, cw, 0.045, dz, 0.035); bar(x + (i % 2 ? -1 : 1) * (cw / 2 - 0.035), (yb + ty) / 2, 0.05, ty - yb, dz, 0.035); }
  b.add(new THREE.BoxGeometry(h.w + 0.1, 0.045, 0.24), slabWhite(), at(F, h.k, yb - 0.02, -0.05), o);
}

/** Recessed string courses: a dark shadow line between two slim lips, one per storey. */
function courses(b: Batch, F: THREE.Matrix4, len: number, ys: number[]) {
  for (const y of ys) b.add(new THREE.BoxGeometry(len, 0.09, 0.016), groove(), at(F, 0, y, 0.004), { cast: false });
}
function pipes(b: Batch, F: THREE.Matrix4, k: number, H: number) {
  const M = bmats();
  b.add(new THREE.CylinderGeometry(0.055, 0.055, H, 10), M.pipe, at(F, k, H / 2 + 0.25, 0.1));
  for (let y = 1.2; y < H; y += 1.8) b.add(new THREE.BoxGeometry(0.16, 0.035, 0.1), M.pipe, at(F, k, y, 0.06), { cast: false });
}
function condenser(b: Batch, F: THREE.Matrix4, k: number, y: number) {
  const M = bmats();
  b.add(new THREE.BoxGeometry(0.8, 0.56, 0.3), M.acOld[Math.floor(Math.abs(Math.sin(k * 17.3 + y * 5.1)) * 2.99)], at(F, k, y, 0.24));
  b.add(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 24).rotateX(Math.PI / 2), M.acGrille, at(F, k - 0.12, y, 0.4), { cast: false });
  { const g = new THREE.PlaneGeometry(0.75, 1.5), u = g.attributes.uv, v = Math.floor(Math.abs(Math.sin(k * 7.7 + y)) * 3.99); for (let e = 0; e < 4; e++) u.setX(e, (v + u.getX(e)) / 4); b.add(g, M.drip, at(F, k, y - 1.05, 0.008), { cast: false }); }
  for (let i = 0; i < 6; i++) b.add(new THREE.TorusGeometry(0.035 + i * 0.034, 0.004, 4, 24), M.pipe, at(F, k - 0.12, y, 0.412), { cast: false });
  for (const e of [-0.3, 0.3]) b.add(new THREE.BoxGeometry(0.04, 0.04, 0.42), M.darkRail, at(F, k + e, y - 0.3, 0.2), { cast: false });
  b.add(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 6), M.pipe, at(F, k + 0.44, y + 0.35, 0.04), { cast: false });
}
const grid = (len: number, bay: number, w: number, h: number, sill: number, f0: number, f1: number, skip?: (k: number, f: number) => boolean, lift = 0): Hole[] => {
  const n = Math.max(1, Math.round((len - 0.8) / bay)), r: Hole[] = [];
  for (let f = f0; f < f1; f++) for (let i = 0; i < n; i++) { const k = ((i + 0.5) / n - 0.5) * (len - 0.8); if (!skip?.(k, f)) r.push({ k, y: storeyY({ fh: FH, lift }, f) + sill, w, h }); }
  return r;
};
/** Rectangular block: windowed skins on the chosen sides, solid core behind, parapet and roof deck. */
function block(b: Batch, r: [number, number, number, number], floors: number, o: { hex?: number; y0?: number; windows?: Partial<Record<Dir, Hole[] | 'auto'>>; zone?: Partial<Record<Dir, Zone>>; par?: number; ac?: number; core?: string; /** an opening in the roof deck, world x0, z0, x1, z1 */ hatch?: number[]; lift?: number; /** string courses above the floors */ course?: number }) {
  const [x0, z0, x1, z1] = r, H = storeyY({ fh: FH, lift: o.lift }, floors), top = H + (o.par ?? 1.2), m = plaster(o.hex ?? GREY), M = bmats(), y0 = o.y0 ?? 0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, holes = noHoles();
  for (const dir of ['n', 's', 'e', 'w'] as Dir[]) {
    const along = dir === 'n' || dir === 's', len = (along ? w : d) - (along ? 0 : 2 * TH);
    const F = plane(dir, along ? cx : dir === 'e' ? x1 : x0, along ? (dir === 's' ? z1 : z0) : cz);
    const q = o.windows?.[dir], hs = q === 'auto' ? grid(len, 3.3, 1.8, 1.55, 0.95, Math.ceil(y0 / FH), floors) : q ?? [];
    wall(b, F, len, y0, top, hs, m);
    const zone = o.zone?.[dir] ?? 'plaza';
    holes[dir] = hs; for (const h of hs) { if (h.door) continue; slider(b, F, h, zone); if (o.ac && h.y > FH && rand() < o.ac) condenser(b, F, h.k + (rand() < 0.5 ? -1 : 1) * 1.45, h.y + 0.1); }
    const ys: number[] = []; for (let f = Math.ceil(y0 / FH) || 1; f <= floors; f++) if (f * FH > y0 + 0.5) ys.push(storeyY({ fh: FH, lift: o.lift }, f) + (o.course ?? 0.35));
    courses(b, F, len, ys);
    if (len > 9) for (const e of [-1, 1]) pipes(b, F, e * (len / 2 - 0.35), H);
    b.add(new THREE.BoxGeometry(len + 0.12, 0.09, TH + 0.14), slabWhite(), at(F, 0, top + 0.03, -TH / 2), { uv: 'box', uvScale: 2, cast: false });
  }
  { const X = wx(cx) - w / 2 + TH, Z = wz(cz) - d / 2 + TH, X1 = X + w - 2 * TH, Z1 = Z + d - 2 * TH, q = o.hatch; for (const [a, e, c, f] of q ? [[X, Z, X1, q[1]], [X, q[3], X1, Z1], [X, q[1], q[0], q[3]], [q[2], q[1], X1, q[3]]] : [[X, Z, X1, Z1]]) b.add(new THREE.BoxGeometry(c - a, 0.12, f - e), M.roofMembrane, mat4((a + c) / 2, H + 0.12, (e + f) / 2), { uv: 'box', uvScale: 4 }); }
  core(o.core ?? `t${x0}_${z0}`, w - 2 * TH - 0.7, H - y0, d - 2 * TH - 0.7, mat4(wx(cx), (H + y0) / 2, wz(cz))); return holes;
}

const lettering = (ch: string) => { const t = textTexture(ch, { w: 256, h: 256, color: '#e2ab45', font: '"STXingkai","华文行楷","STKaiti","KaiTi",serif', stroke: '#5c3d0c' }); return std({ map: t, transparent: true, alphaTest: 0.35, metalness: 0.75, roughness: 0.34, color: 0xffdf9e, envMapIntensity: 1.6, snow: 0 }); };
/** Cut-metal character: a few stacked layers give the letter real thickness and a shadow on the wall. */
function goldChar(b: Batch, F: THREE.Matrix4, ch: string, k: number, y: number, s: number) {
  const m = lettering(ch); for (let i = 0; i < 5; i++) b.add(new THREE.PlaneGeometry(s, s), m, at(F, k, y, 0.05 + i * 0.018), { cast: i === 4 });
}
const cloth = (text: string, bg: string, color: string, w: number, h: number, vertical = false) => std({ map: textTexture(text, { w, h, bg, color, font: KAI, vertical }), roughness: 0.82, side: THREE.DoubleSide, snow: 0 });

/** The red sheets beside the court: a gold title over close rows of writing. The writing cannot be read in the frames; the school's slogans stand in for it. */
function redSheet(title: string, ratio: number) {
  const H = 1024, W = Math.round(H * ratio), { c, g } = canvas(W, H), row = ['勤学善思　明辨笃行', '青春无悔　奋斗有我', '厚德博学　自强不息', '今日我以太中为荣', '明日太中以我为荣'];
  g.fillStyle = '#b5140f'; g.fillRect(0, 0, W, H); g.strokeStyle = '#e9c35c'; g.lineWidth = 6; g.strokeRect(22, 22, W - 44, H - 44); g.lineWidth = 2; g.strokeRect(34, 34, W - 68, H - 68);
  g.fillStyle = '#f5d372'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `128px ${KAI}`; [...title].forEach((q, i, l) => g.fillText(q, W / 2 + (i - (l.length - 1) / 2) * 170, 136));
  const s = Math.min(58, (W - 130) / 9.4); g.font = `${s}px ${KAI}`; for (let i = 0; i < 10; i++) g.fillText(row[i % 5], W / 2, 268 + i * 74);
  return toTex(c, { wrap: false });
}

/** Banner hanging from cords: slightly rippled so it does not look like a sticker. */
function hung(w: number, h: number, amp = 0.05) {
  const g = new THREE.PlaneGeometry(w, h, 6, 28), p = g.attributes.position; seed(Math.round(h * 91 + w * 7));
  const ph = rand() * 6; for (let i = 0; i < p.count; i++) p.setZ(i, amp * (Math.sin(p.getY(i) * 1.9 + ph) + 0.5 * Math.sin(p.getX(i) * 4 + p.getY(i) * 0.8)) * (0.35 + 0.65 * (0.5 - p.getY(i) / h)));
  g.computeVertexNormals(); return g;
}
function redSteps(b: Batch, F: THREE.Matrix4, w: number, n: number, run = 0.34) {
  for (let i = 0; i < n; i++) { const d = (n - i) * run; b.add(new THREE.BoxGeometry(w + (n - i) * 0.5, 0.15, d + 0.02), redGranite(), at(F, 0, 0.075 + i * 0.15 + 0.05, d / 2), { uv: 'box', uvScale: 1 }); b.add(new THREE.BoxGeometry(w + (n - i) * 0.5, 0.02, 0.05), groove(), at(F, 0, 0.127 + i * 0.15 + 0.05, d - 0.04), { cast: false }); }
}

/* ------------------------------------------------------------------------------------------------ */
const C = { sx: 297.3 }; // axis of the void (survey y)

let LETTER_A: THREE.Material | null = null;
function mainBlock(b: Batch) {
  const M = bmats(), x0 = 328, x1 = 340, z0 = 283.4, z1 = 322, H = 6 * FH, top = H + 1.2, base = 4.9, vt = 17.2;
  const v0 = C.sx - 6.3, v1 = C.sx + 6.3, stone = cladding(), wl = plaster(GREY);
  // stone ground storey with a passage under the void
  const px = (x0 + x1) / 2, pw = 3.8;
  const zp = C.sx + pw / 2, zm = (zp + z1) / 2, holes4 = noHoles(); // south of the passage the block can be entered (hull 'mainS'): walls with true openings instead of a solid
  const zq = C.sx - pw / 2, zn = (z0 + zq) / 2, north = noHoles(), drs: Hole[] = [-2.9, 2.9].map(k => ({ k, y: 0.65, w: 1.1, h: 2.2, door: true })); north.s = drs; // north of it two rooms (hull 'mainN')
  wall(b, plane('s', px, zq), x1 - x0 - 0.1, 0, base, drs, stone); wall(b, plane('n', px, z0), x1 - x0 - 0.1, 0, base, [], stone);
  { const door: Hole = { k: 0, y: 0.65, w: 2.4, h: 2.45, door: true }; holes4.n = [door]; wall(b, plane('n', px, zp), x1 - x0 - 0.1, 0, base, [door], stone); wall(b, plane('s', px, z1), x1 - x0 - 0.1, 0, base, [], stone); }
  b.add(new THREE.BoxGeometry(x1 - x0 + 0.08, 0.65, pw), stone, mat4(wx(px), 0.325, wz(C.sx)), { uv: 'box', uvScale: 2.4 }); // floor of the passage, level with the top step
  b.add(new THREE.BoxGeometry(x1 - x0 - 0.1, base - 3.3, pw), stone, mat4(wx(px), (base + 3.3) / 2, wz(C.sx)), { uv: 'box', uvScale: 2.4 });
  { // how the lit passage looks from afar; close by, shell.ts lines it with the materials of the rooms, lamps included
    const lit = (m: THREE.Material, k: number) => { const s = m as THREE.MeshStandardMaterial, q = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, color: s.color, roughness: s.roughness, emissive: s.color, emissiveMap: s.map, emissiveIntensity: k }); q.name = 'passage'; return q; };
    const st = lit(stone, 2.4), so = new THREE.MeshStandardMaterial({ color: 0xdcdcd6, roughness: 0.9, emissive: 0xdcdcd6, emissiveIntensity: 1.5 }), L = x1 - x0 - 0.14;
    wall(b, mat4(wx(px), 0, wz(zp) - 0.012, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI)), L, 0.65, 3.3, [{ k: 0, y: 0.65, w: 2.4, h: 2.45 }], st, 0.01); wall(b, mat4(wx(px), 0, wz(zq) + 0.012), L, 0.65, 3.3, drs, st, 0.01);
    b.add(new THREE.BoxGeometry(L, 0.02, pw - 0.03), so, mat4(wx(px), 3.285, wz(C.sx)), { cast: false }); b.add(new THREE.BoxGeometry(L, 0.012, pw - 0.03), st, mat4(wx(px), 0.653, wz(C.sx)), { uv: 'box', uvScale: 2.4, cast: false });
  }
  for (const [dir, x, zone] of [['w', x0, 'court'], ['e', x1, 'plaza']] as [Dir, number, Zone][]) {
    const F = plane(dir, x, C.sx), sg = dir === 'w' ? 1 : -1; // k = +south on the court side
    const K = (sy: number) => (sy - C.sx) * sg;
    const low: Hole[] = [306.3, 309.5].map(z => ({ k: (z - zm) * sg, y: 1.5, w: 2.9, h: 2.1 })), G0 = plane(dir, x, zm); wall(b, G0, z1 - zp, 0, base, low, stone); low.forEach(h => slider(b, G0, h, zone, 3));
    { const G1 = plane(dir, x, zn), one: Hole = { k: (288.3 - zn) * sg, y: 1.5, w: 2.9, h: 2.1 }; wall(b, G1, zq - z0, 0, base, [one], stone); slider(b, G1, one, zone, 3); north[dir] = [one]; }
    holes4[dir] = [...low, { k: (305.1 - zm) * sg, y: base + 0.1, w: 2.7, h: 2.1 }, ...[2, 3, 4].map(f => ({ k: (305.1 - zm) * sg, y: f * FH + 0.12, w: 2.7, h: 3.1 })), ...[2, 3, 4].map(f => ({ k: (312.3 - zm) * sg, y: f * FH + 0.1, w: 1.2, h: 3.2 })), ...[10, 11].map(i => ({ k: (C.sx + (i - 5.5) * 1.62 - zm) * sg, y: 19.1, w: 0.72, h: 1.45 }))];
    b.add(new THREE.BoxGeometry(z1 - z0 + 0.1, 0.32, 0.5), stone, at(F, K((z0 + z1) / 2), base - 0.1, 0.06), { uv: 'box', uvScale: 2.4 });
    b.add(new THREE.BoxGeometry(z1 - z0 + 0.02, 0.5, 0.16), stone, at(F, K((z0 + z1) / 2), 0.25, 0.06), { uv: 'box', uvScale: 2.4 });
    for (const c of [-9, 9, 12.2]) { // dark ground-floor windows
      const k = c * sg;
      for (const e of [-1.45, -0.48, 0.48, 1.45]) b.add(new THREE.BoxGeometry(0.06, 2.1, 0.06), M.darkRail, at(F, k + e, 2.55, 0.09), { cast: false });
      for (const e of [-1.05, 0.35, 1.05]) b.add(new THREE.BoxGeometry(2.96, 0.06, 0.06), M.darkRail, at(F, k, 2.55 + e, 0.09), { cast: false });
      b.add(new THREE.BoxGeometry(3.3, 0.1, 0.24), stone, at(F, k, 1.45, 0.1), { uv: 'box', uvScale: 2.4 });
    }
    // glazed doors folded back beside the passage
    for (const e of [-1, 1]) {
      b.add(new THREE.BoxGeometry(0.34, 3.5, 0.34), stone, at(F, e * (pw / 2 + 0.16), 1.75, 0.12), { uv: 'box', uvScale: 2.4 });
      b.add(new THREE.BoxGeometry(0.05, 2.5, 1.5), darkPane(zone), at(F, e * (pw / 2 - 0.1), 1.35, -1.2), { cast: false });
      for (const q of [0.12, 1.3, 2.55]) b.add(new THREE.BoxGeometry(0.07, 0.08, 1.5), M.steel, at(F, e * (pw / 2 - 0.1), q, -1.2), { cast: false });
    }
    if (dir === 'w') { // the frames from the court: dark glass in the ground storey, glazed doors standing shut on either side of the way through
      for (const c of [-9, 9, 12.2]) b.add(new THREE.PlaneGeometry(2.9, 2.1), shade(), at(F, c, 2.55, 0.062), { cast: false });
      const N = nm();
      for (const e of [-1, 1]) {
        const c = e * 3.33, w = 2.0, y0 = 0.65, y1 = 3.3, y = (y0 + y1) / 2;
        b.add(new THREE.BoxGeometry(w, y1 - y0, 0.06), darkPane(zone), at(F, c, y, 0.03), { cast: false });
        for (const k of [-w / 2, 0, w / 2]) b.add(new THREE.BoxGeometry(k ? 0.09 : 0.11, y1 - y0, 0.1), M.darkRail, at(F, c + k, y, 0.06), { cast: false });
        for (const [h, t] of [[y0 + 0.06, 0.12], [2.72, 0.08], [y1 - 0.04, 0.08]]) b.add(new THREE.BoxGeometry(w + 0.09, t, 0.1), M.darkRail, at(F, c, h, 0.06), { cast: false });
        for (const s of [-1, 1]) { near.cyl(N.steel, at(F, c + s * 0.13, 1.7, 0.16), 0.016, 0.9); for (const h of [1.32, 2.08]) near.box(N.steel, at(F, c + s * 0.13, h, 0.125), 0.02, 0.02, 0.07); near.box(N.steel, at(F, c + s * 0.5, 0.86, 0.065), 0.84, 0.22, 0.006); }
        near.box(N.rubber, at(F, c, 1.7, 0.118), 0.012, 1.98, 0.006); near.box(N.steel, at(F, c, 0.66, 0.12), w, 0.02, 0.12);
      }
      b.add(new THREE.BoxGeometry(9.0, 0.22, 0.2), stone, at(F, 0, 3.55, 0.08), { uv: 'box', uvScale: 2.4 }); // lintel over doors and way
    }
    // upper walls either side of the void
    const side = (a: number, c: number, holes: Hole[]) => { const G = plane(dir, x, (a + c) / 2); wall(b, G, c - a, base, top, holes, wl); return G; };
    const s1 = v1 + 3, N = side(z0, v0 - 3, []), S = side(s1, z1, [{ k: (312.3 - (s1 + z1) / 2) * sg, y: 7.2, w: 1.2, h: 10.6 }]);
    b.add(new THREE.BoxGeometry(1.2, 10.6, 0.1), curtainGlass(zone, 0x7d9aa0), at(S, (312.3 - (s1 + z1) / 2) * sg, 12.5, -0.14), { cast: false });
    for (let y = 7.2; y <= 17.9; y += 1.75) b.add(new THREE.BoxGeometry(1.2, 0.06, 0.08), alu(), at(S, (312.3 - (s1 + z1) / 2) * sg, y, -0.06), { cast: false });
    const lines = [2, 3, 4, 5].map(f => f * FH + 0.35).filter(y => y < vt);
    courses(b, N, v0 - 3 - z0, lines); courses(b, S, z1 - s1, lines);
    // beam over the void with twelve slot windows
    const U = plane(dir, x, C.sx), slots: Hole[] = []; for (let i = 0; i < 12; i++) slots.push({ k: (i - 5.5) * 1.62, y: 19.1, w: 0.72, h: 1.45 });
    wall(b, U, v1 - v0 + 6, vt + 1.0, top, slots, wl);
    for (const h of slots) slider(b, U, h, zone, 1);
    b.add(new THREE.BoxGeometry(v1 - v0, 1.0, TH), wl, at(U, 0, vt + 0.5, -TH / 2), { uv: 'box', uvScale: 2.4 });
    courses(b, plane(dir, x, (z0 + z1) / 2), z1 - z0, [18.35, 21.3]);
    // tall curtain-wall bays that turn the corner into the void
    for (const e of [-1, 1]) {
      const k = e * (6.3 + 1.5), gh = vt + 1.0 - base;
      b.add(new THREE.BoxGeometry(2.96, gh, 0.12), curtainGlass(zone), at(F, k, base + gh / 2, 0.02));
      b.add(new THREE.BoxGeometry(0.12, vt - base, 3.4), curtainGlass(zone), at(F, e * 6.26, (base + vt) / 2, -1.7));
      for (const q of [-1.48, -0.5, 0.5, 1.48]) b.add(new THREE.BoxGeometry(0.06, gh, 0.09), alu(), at(F, k + q, base + gh / 2, 0.11), { cast: false });
      for (let i = 0; i <= 7; i++) { const y = base + (i * gh) / 7; b.add(new THREE.BoxGeometry(2.96, 0.06, 0.08), alu(), at(F, k, y, 0.11), { cast: false }); if (y < vt) b.add(new THREE.BoxGeometry(0.08, 0.06, 3.4), alu(), at(F, e * 6.18, y, -1.7), { cast: false }); }
      for (const q of [-1.1, -2.2, -3.35]) b.add(new THREE.BoxGeometry(0.08, vt - base, 0.06), alu(), at(F, e * 6.18, (base + vt) / 2, q), { cast: false });
    }
    // gold name, emblem, blue banner on the terrace rail
    if (dir === 'w') {
      const lx = 306.6 + 2.45; ['教', '学', '楼'].forEach((c, i) => goldChar(b, F, c, K(lx), 16.2 - i * 3.35, 2.5));
      b.add(new THREE.PlaneGeometry(1.15, 1.15), (LETTER_A ??= std({ map: textTexture('A', { w: 128, h: 128, color: '#26282b', font: 'Arial, Helvetica, sans-serif', size: 118 }), transparent: true, roughness: 0.5, snow: 0 })), at(F, K(lx), 6.05, 0.04), { cast: false }); // the block's letter below the name
      const e = at(F, K(312.4), 19.85, 0.05); b.add(new THREE.TorusGeometry(0.5, 0.05, 8, 40), M.darkRail, e, { cast: false });
      const half = new THREE.Shape(); half.absarc(0, 0, 0.46, -Math.PI / 2, Math.PI / 2, false); half.absarc(0, 0.23, 0.23, Math.PI / 2, -Math.PI / 2, true); half.absarc(0, -0.23, 0.23, Math.PI / 2, Math.PI * 1.5, false);
      b.add(new THREE.ShapeGeometry(half, 20), M.darkRail, e, { cast: false }); b.add(new THREE.CircleGeometry(0.47, 32), alu(), at(F, K(312.4), 19.85, 0.03), { cast: false });
    }
    if (dir === 'w') b.add(hung(v1 - v0 - 0.3, 1.25, 0.02), cloth('奋斗路上　今天的努力　明天的实力', '#1f78bd', '#f4f8fb', 2048, 210), at(F, 0, base + 0.78, 0.16), { cast: false });
    for (let k = -6.2; k <= 6.21; k += 1.24) b.add(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), M.steel, at(F, k, base + 0.75, 0.08), { cast: false });
    b.add(new THREE.CylinderGeometry(0.03, 0.03, v1 - v0, 8).rotateZ(Math.PI / 2), M.steel, at(F, 0, base + 1.5, 0.08), { cast: false });
    redSteps(b, at(F, 0, 0, 0.05), 17, 4);
  }
  // void: soffit with recessed downlights, terrace floor, plain jamb walls with one window per storey
  b.add(new THREE.BoxGeometry(x1 - x0 - 0.7, 0.2, v1 - v0), slabWhite(), mat4(wx(px), vt + 0.1, wz(C.sx)), { uv: 'box', uvScale: 2.4 });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.add(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 20), M.steel, mat4(wx(x0 + 2 + i * 2.7), vt - 0.01, wz(v0 + 1.6 + j * 3.1)), { cast: false });
  b.add(new THREE.BoxGeometry(x1 - x0, 0.1, v1 - v0), pavers('plaza'), mat4(wx(px), base + 0.05, wz(C.sx)), { uv: 'box', uvScale: 4.8 });
  for (const e of [-1, 1]) {
    const F = plane(e < 0 ? 's' : 'n', px, C.sx + e * 6.3), hs: Hole[] = [2, 3, 4].map(f => ({ k: 0, y: f * FH + 0.95, w: 1.8, h: 1.55 }));
    wall(b, F, x1 - x0 - 0.5, base, vt, hs, wl); hs.forEach(h => slider(b, F, h, 'court'));
  }
  // north and south gables, core, roof
  for (const [d, z] of [['n', z0], ['s', z1]] as [Dir, number][]) { const F = plane(d, px, z), hs = d === 's' ? grid(x1 - x0 - 0.6, 3.6, 1.8, 1.55, 0.95, 3, 6) : []; if (d === 's') holes4.s = hs; wall(b, F, x1 - x0 - 0.6, base, top, hs, wl); hs.forEach(h => slider(b, F, h, 'plaza')); courses(b, F, x1 - x0 - 0.6, [3, 4, 5].map(f => f * FH + 0.35)); }
  b.add(new THREE.BoxGeometry(x1 - x0 - 1.6, H - base, v0 - 0.7 - z0 - 0.8), groove(), mat4(wx(px), (H + base) / 2, wz((z0 + 0.8 + v0 - 0.7) / 2)), { cast: false });
  core('mainS', x1 - x0 - 1.6, H - base, z1 - v1 - 1.5, mat4(wx(px), (H + base) / 2, wz((v1 + z1 - 0.1) / 2)));
  core('mainN', x1 - x0 - 1.6, base - 0.4, zq - z0 - 0.8, mat4(wx(px), base / 2, wz(zn)));
  addHull({ id: 'mainN', name: '教学楼（主楼北侧）', use: 'main', x: wx(px), z: wz(zn), ry: 0, w: x1 - x0, d: zq - z0, floors: 1, fh: FH, g: 0.65, t: TH, holes: north, rooms: 's', steps: false });
  addHull({ id: 'mainS', name: '教学楼（主楼）', use: 'main', x: wx(px), z: wz(zm), ry: 0, w: x1 - x0, d: z1 - zp, floors: 6, fh: FH, g: 0.65, t: TH, holes: holes4, rooms: 's', steps: false, grade: '高二' });
  b.add(new THREE.BoxGeometry(x1 - x0 - 1.6, H - vt - 1.2, v1 - v0), groove(), mat4(wx(px), (H + vt + 1.2) / 2, wz(C.sx)), { cast: false });
  b.add(new THREE.BoxGeometry(x1 - x0 - 0.5, 0.12, z1 - z0 - 0.5), M.roofMembrane, mat4(wx(px), H + 0.1, wz((z0 + z1) / 2)), { uv: 'box', uvScale: 4 });
  for (const [w, d, x, z] of [[0.45, z1 - z0 + 0.1, x0 + 0.15, 0], [0.45, z1 - z0 + 0.1, x1 - 0.15, 0], [x1 - x0, 0.45, px, -1], [x1 - x0, 0.45, px, 1]] as number[][]) b.add(new THREE.BoxGeometry(w, 0.09, d), slabWhite(), mat4(wx(x), top + 0.03, wz(z === 0 ? (z0 + z1) / 2 : z < 0 ? z0 + 0.15 : z1 - 0.15)), { cast: false });
  // glazed rooftop hall: shallow curved front, raised grey shoulders behind it
  b.add(new THREE.BoxGeometry(6, 2.3, 20), wl, mat4(wx(x0 + 7.5), top + 1.0, wz(C.sx)), { uv: 'box', uvScale: 2.4 });
  const R = 12.5, half = Math.asin(6 / R), arc = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 32, 1, false, -Math.PI / 2 - half, half * 2);
  const cx = x0 + 3 + R * Math.cos(half) - 0.2;
  b.add(arc(R, 2.5), curtainGlass('plaza', 0xa9c4cc), mat4(wx(cx), top + 1.35, wz(C.sx)));
  b.add(arc(R + 0.25, 0.22), slabWhite(), mat4(wx(cx), top + 2.7, wz(C.sx)));
  for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 - half + (i / 14) * half * 2; b.add(new THREE.BoxGeometry(0.06, 2.5, 0.06), alu(), mat4(wx(cx) + Math.sin(a) * (R + 0.04), top + 1.35, wz(C.sx) + Math.cos(a) * (R + 0.04), a), { cast: false }); }
  b.add(arc(R + 0.05, 0.06), alu(), mat4(wx(cx), top + 1.4, wz(C.sx)), { cast: false });
}

function northWing(b: Batch) {
  const M = bmats(), x0 = 263, x1 = 328, zN = 267, zC = 280.6, zO = 283.4, zT = 287.4, H = 6 * FH;
  seed(77);
  // classroom range behind the corridor
  const L = 320.5 - 270.5, cxs = (320.5 + 270.5) / 2, inner: Hole[] = [];
  for (let f = 0; f < 6; f++) for (let r = 0; r < 5; r++) { const c = -L / 2 + (r + 0.5) * (L / 5); for (const k of [-2.1, 0.6]) inner.push({ k: c + k, y: f * FH + 1.0, w: 2.1, h: 1.55 }); }
  const doors: Hole[] = []; for (let f = 0; f < 6; f++) for (let r = 0; r < 5; r++) doors.push({ k: -L / 2 + (r + 0.5) * (L / 5) + 3.3, y: f ? f * FH + 0.09 : 0.52, w: 1.0, h: f ? 2.35 : 2.1, door: true });
  const FI = plane('s', cxs, zC), cream = plaster(0xb9b6ad);
  wall(b, FI, L, 0, H, [...inner, ...doors], cream);
  inner.forEach(h => slider(b, FI, h, 'court'));
    doors.forEach((h, i) => { b.add(new THREE.BoxGeometry(0.5, 0.2, 0.03), M.blueSign, at(FI, h.k - 0.9, h.y + 2.1, 0.03), { cast: false }); void i; });
  // corridor: slab edges, white parapet with a steel rail above, round-edged columns, ceiling lamps
  const FO = plane('s', cxs, zO), dep = zO - zC;
  for (let f = 0; f <= 6; f++) {
    const y = f ? f * FH : 0.43;
    b.add(new THREE.BoxGeometry(L, f === 6 ? 0.4 : 0.22, dep), slabWhite(), at(FO, 0, y - 0.02, -dep / 2), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(L, 0.42, 0.12), slabWhite(), at(FO, 0, y - 0.1, 0.02), { uv: 'box', uvScale: 2 });
    if (f > 0 && f < 6) {
      b.add(new THREE.BoxGeometry(L, 0.62, 0.12), slabWhite(), at(FO, 0, y + 0.55, -0.02), { uv: 'box', uvScale: 2 });
      for (const [q, r] of [[0.98, 0.018], [1.12, 0.03]]) b.add(new THREE.CylinderGeometry(r, r, L, 8).rotateZ(Math.PI / 2), M.steel, at(FO, 0, y + q, -0.02), { cast: false });
      for (let k = -L / 2 + 0.6; k < L / 2; k += 1.25) b.add(new THREE.BoxGeometry(0.035, 0.28, 0.035), M.steel, at(FO, k, y + 0.98, -0.02), { cast: false });
      for (let k = -L / 2 + 0.6; k < L / 2; k += 1.25) b.add(new THREE.BoxGeometry(0.06, 0.18, 0.08), slabWhite(), at(FO, k, y + 0.18, -0.02), { cast: false });
    }
    if (f < 6) for (let k = -L / 2 + 2.5; k < L / 2; k += 5) b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 20), alu(), at(FO, k, (f + 1) * FH - 0.17, -dep / 2), { cast: false });
  }
  for (let i = 0; i <= 10; i++) b.add(new THREE.BoxGeometry(0.42, H, 0.5), plaster(GREY_DARK), at(FO, -L / 2 + (i * L) / 10, H / 2, 0.08), { uv: 'box', uvScale: 2.4 });
  // rear and roof
  const FN = plane('n', cxs, zN), tall = (len: number, bay: number) => grid(len, bay, 1.7, 1.85, 0.9, 0, 6), rear = tall(L, 3.3), ends = tall(7.5, 3.6);
  wall(b, FN, L, 0, H + 1.2, rear, plaster(GREY)); 
  // the lane side: every window barred, one unit or two to each, hung wherever the bracket went in
  const laneWindow = (F: THREE.Matrix4, h: Hole, ends = false) => {
    if (!ends) slider(b, F, h, 'plaza'); for (let i = 1; i < 6; i++) b.add(new THREE.BoxGeometry(0.018, h.h, 0.018), alu(), at(F, h.k - h.w / 2 + (i * h.w) / 6, h.y + h.h / 2, -0.03), { cast: false }); for (const q of [0.25, 0.75]) b.add(new THREE.BoxGeometry(h.w, 0.02, 0.02), alu(), at(F, h.k, h.y + h.h * q, -0.03), { cast: false });
    if (h.y < FH) return; const q = rand(), v = Math.abs(Math.sin(h.k * 91.7 + h.y * 37.3)); if (q < 0.93) condenser(b, F, h.k + (v < 0.8 ? 1.34 : -1.34) + (v - 0.5) * 0.16, h.y + (q * 13 % 1 - 0.45) * 0.9);
  };
  rear.forEach(h => laneWindow(FN, h)); courses(b, FN, L, [1, 2, 3, 4, 5, 6].map(f => f * FH + 0.35)); for (let k = -L / 2 + 3.6; k < L / 2; k += 9.9) pipes(b, FN, k, H);
  // the west gable over the science block: two single windows and a broad one per storey (drone picture of the lane)
  const gable: Hole[] = [1, 2, 3, 4, 5].flatMap(f => [[-6.4, 1.2], [3.2, 1.5], [7.6, 3.2]].map(([k, w]) => ({ k, y: f * FH + 1.0, w, h: 1.45 })));
  core('wing', L, H - 0.2, zC - zN - 1.4, mat4(wx(cxs), H / 2, wz((zN + zC) / 2)));
  addHull({ id: 'wing', name: '教学楼北翼', use: 'wing', x: wx((x0 + x1) / 2), z: wz((zN + zT) / 2), ry: 0, w: x1 - x0, d: zT - zN, floors: 6, fh: FH, g: 0.54, t: TH, holes: { ...noHoles(), w: gable, n: [...rear, ...[-28.75, 28.75].flatMap(c => ends.map(h => ({ ...h, k: h.k + c })))], s: [...inner, ...doors].map(h => ({ ...h, k: h.k + cxs - (x0 + x1) / 2 })) }, grade: '高三' });
  b.add(new THREE.BoxGeometry(L, 0.14, zO - zN - 0.3), M.roofMembrane, mat4(wx(cxs), H + 0.25, wz((zN + zO) / 2)), { uv: 'box', uvScale: 4 });
  wall(b, FO, L, H + 0.15, H + 1.2, [], plaster(GREY)); b.add(new THREE.BoxGeometry(L, 0.09, 0.44), slabWhite(), at(FO, 0, H + 1.23, -0.15), { cast: false });
  // stair towers at both ends, standing proud of the corridor
  const tw = (a: number, c: number, faces: Partial<Record<Dir, Hole[]>>) => block(b, [a, zN, c, zT], 6, { windows: faces, zone: { s: 'court', w: 'court', e: 'court' }, ac: 0, core: 'wing' });
  const col = (k: number, f0 = 1) => Array.from({ length: 6 - f0 }, (_, i) => ({ k, y: (i + f0) * FH + 1.0, w: 1.5, h: 1.5 }));
  const way = (k: number): Hole[] => Array.from({ length: 6 }, (_, f) => ({ k, y: f ? f * FH + 0.09 : 0.54, w: 2.3, h: f ? 2.7 : 2.4, door: true }));
  const pass = (k: number): Hole[] => way(k).map(o => ({ ...o, w: 1.79, h: o.y > 1 ? 3.42 : 2.97 })); // the inner passage goes on into the towers
  tw(320.5, x1, { w: [...col(8.2), ...way(4.8), ...pass(-5.885)], n: ends }); tw(x0, 270.5, { e: [...col(-8.2), ...way(-4.8), ...pass(5.885)], w: gable, n: ends });
  for (const c of [324.25, 266.75]) for (const h of ends) laneWindow(plane('n', c, zN), h, true);
  for (const h of gable) if (h.w < 2 && rand() < 0.7) condenser(b, plane('w', x0, (zN + zT) / 2), h.k + 0.2, h.y - 0.45);
  { // along the foot: painted kerb with a cap, notice boards, a cloth over the ground-floor windows, a canopy
    const F = plane('n', (x0 + x1) / 2, zN), W = x1 - x0, kerb = plaster(0x8a97a3), red = std({ color: 0x9c2a22, roughness: 0.85, snow: 0 }), maroon = std({ color: 0x5e2a28, roughness: 0.7 });
    b.add(new THREE.BoxGeometry(W - 1, 0.42, 0.95), kerb, at(F, 0, 0.21, 0.5), { uv: 'box', uvScale: 2 }); b.add(new THREE.BoxGeometry(W - 0.9, 0.07, 1.05), kerb, at(F, 0, 0.45, 0.5), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(30, 0.55, 0.03), red, at(F, 12, 3.35, 0.06), { cast: false }); b.add(new THREE.BoxGeometry(5.4, 0.12, 1.6), maroon, at(F, -6, 3.2, 0.8)); for (const e of [-2.5, 2.5]) b.add(new THREE.CylinderGeometry(0.05, 0.05, 2.75, 8), M.steel, at(F, -6 + e, 1.83, 0.9));
    for (const k of [25, 19, -16, -22]) { b.add(new THREE.BoxGeometry(2.3, 1.35, 0.08), M.blueSign, at(F, k, 1.75, 0.8)); b.add(new THREE.BoxGeometry(2.0, 0.9, 0.02), std({ color: 0xb9c6d2, roughness: 0.6, snow: 0 }), at(F, k, 1.68, 0.85), { cast: false }); for (const e of [-1, 1]) b.add(new THREE.CylinderGeometry(0.035, 0.035, 1.8, 8), M.steel, at(F, k + e, 1.2, 0.76)); }
  }
  // stone foot and red notice boards on the towers
  const board = (F: THREE.Matrix4, k: number, w: number, t: string, h = 2.5) => {
    b.add(new THREE.BoxGeometry(w, h, 0.08), M.redSign, at(F, k, 1.1 + h / 2, 0.1)); const tx = t === '喜报' || t === '光荣榜' ? redSheet(t, w / h) : textTexture(t, { w: 512, h: 512, bg: '#b5140f', color: '#f3cf6a', font: KAI, size: h > 3 ? 150 : 58 });
    b.add(new THREE.PlaneGeometry(w - 0.16, h - 0.16), std({ map: tx, roughness: 0.5, snow: 0 }), at(F, k, 1.1 + h / 2, 0.145), { cast: false });
  };
  for (const [a, c] of [[x0, 270.5], [320.5, x1]]) { b.add(new THREE.BoxGeometry(c - a + 0.12, 4.0, 0.1), cladding(), mat4(wx((a + c) / 2), 2.0, wz(287.42)), { uv: 'box', uvScale: 2.4 }); for (const q of [a, c]) b.add(new THREE.BoxGeometry(0.12, 4.0, 4.0), cladding(), mat4(wx(q), 2.0, wz(285.42)), { uv: 'box', uvScale: 2.4 }); }
  board(plane('w', 320.44, 285.5), 0, 2.5, '校训'); board(plane('s', 324.2, zT + 0.07), 0, 2.2, '光荣榜'); board(plane('e', 270.56, 285.5), 0, 3.5, '喜报', 3.2); board(plane('s', 266.8, zT + 0.07), 0, 2.2, '公告');
  redSteps(b, at(FO, 0, 0, 0.3), L - 1, 3);
  // long vertical banners over the parapets
  const T0 = ['勤学善思　明辨笃行', '青春无悔　奋斗有我', '求真务实　奋进争先', '厚德博学　自强不息', '今日我以太中为荣', '明日太中以我为荣'];
  T0.forEach((t, i) => { const m = i % 2 ? cloth(t, '#c23a16', '#f6d27a', 160, 1920, true) : cloth(t, '#d9a017', '#8f1a0c', 160, 1920, true), k = -L / 2 + 5 + i * 8 + (i % 2 ? 1.4 : -0.6); b.add(hung(1.05, 14.4, 0.06), m, at(FO, k, 12.2, 0.46)); for (const y of [5.0, 19.42]) b.add(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 8).rotateZ(Math.PI / 2), M.steel, at(FO, k, y, 0.44), { cast: false }); });
}

function southHall(b: Batch) {
  const M = bmats(), x0 = 274, x1 = 328, z0 = 312, z1 = 324.5, H = 3 * FH, n = 14, L = x1 - x0, bay = L / n, H4 = noHoles();
  const wl = plaster(GREY), pier = cladding(0x6d6b67);
  const north = '立德树人育人为先身教胜于言传', south = '勤学善思明辨笃行求真务实奋进';
  for (const [dir, z, zone] of [['n', z0, 'court'], ['s', z1, 'plaza']] as [Dir, number, Zone][]) {
    const F = plane(dir, (x0 + x1) / 2, z), hs: Hole[] = [];
    for (let f = 0; f < 3; f++) for (let i = 0; i < n; i++) hs.push({ k: (i + 0.5 - n / 2) * bay, y: f * FH + (f === 0 ? 1.0 : 1.05), w: 1.9, h: 1.85 });
    H4[dir] = hs; wall(b, F, L, 0, H + 0.2, hs, wl); hs.forEach(h => slider(b, F, h, zone));
    for (let i = 0; i <= n; i++) { const k = (i - n / 2) * bay + (i === 0 ? 0.2 : i === n ? -0.2 : 0); b.add(new THREE.BoxGeometry(0.5, H, 0.62), pier, at(F, k, H / 2, 0.31), { uv: 'box', uvScale: 2.4 }); b.add(new THREE.BoxGeometry(0.62, 0.5, 0.74), pier, at(F, k, 0.25, 0.33), { uv: 'box', uvScale: 2.4 }); }
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5 - n / 2) * bay, ch = (dir === 'n' ? north : south)[i];
      const t = textTexture(ch, { w: 192, h: 224, bg: '#23639c', color: '#f2f6fa', font: KAI });
      b.add(new THREE.BoxGeometry(1.4, 1.5, 0.05), alu(), at(F, k, 2 * FH + 0.15, 0.05)); b.add(new THREE.PlaneGeometry(1.32, 1.42), std({ map: t, roughness: 0.45, snow: 0 }), at(F, k, 2 * FH + 0.15, 0.08), { cast: false });
      b.add(new THREE.BoxGeometry(1.9, 1.3, 0.04), slabWhite(), at(F, k, FH + 0.22, 0.03), { uv: 'box', uvScale: 2, cast: false });
    }
    seed(z); for (let i = 0; i < 5; i++) condenser(b, F, (Math.floor(rr(0, n)) + 0.5 - n / 2) * bay + 1.35, FH * (rand() < 0.5 ? 1 : 2) + 1.4);
    // slogan fascia on a steel frame, leaning slightly out over the eaves
    const tx = cloth(dir === 'n' ? '求真　务实　奋进　　今日我以太中为荣　明日太中以我为荣' : '树凌云志　卧薪尝胆　　蓄建瓴势　秣马厉兵', '#a81c1a', '#f1e6d8', 4096, 118);
    b.add(new THREE.BoxGeometry(L + 1.7, 1.35, 0.1), M.redSign, at(F, 0, H + 0.7, 0.82)); b.add(new THREE.PlaneGeometry(L + 1.6, 1.3), tx, at(F, 0, H + 0.7, 0.875), { cast: false });
    for (let k = -L / 2; k <= L / 2 + 0.1; k += bay) b.add(new THREE.BoxGeometry(0.05, 0.05, 0.9), M.darkRail, at(F, k, H + 1.1, 0.4), { cast: false });
    b.add(new THREE.BoxGeometry(L + 0.3, 0.25, 0.8), slabWhite(), at(F, 0, H + 0.02, 0.35), { uv: 'box', uvScale: 2 });
    // planting strip in a granite kerb; the shrubs themselves are instanced with the trees
    const kerbs = cladding(0x9a968c); if (dir === 'n') { b.add(new THREE.BoxGeometry(L - 4, 0.28, 0.14), kerbs, at(F, 0, 0.17, 1.75), { uv: 'box', uvScale: 2.4 }); b.add(new THREE.BoxGeometry(L - 4, 0.16, 1.1), std({ color: 0x3b2f22, roughness: 1 }), at(F, 0, 0.12, 1.15), { cast: false });
      for (const k of [-20, -13, 9, 16]) noticeBoard(b, at(F, k, 0, 2.3)); }
  }
  for (const [dir, x] of [['w', x0], ['e', x1]] as [Dir, number][]) { const F = plane(dir, x, (z0 + z1) / 2), hs: Hole[] = dir === 'w' ? grid(z1 - z0 - 0.6, 3.6, 1.9, 1.85, 1.05, 0, 3).map((h, i) => i === 0 ? { ...h, y: 0.12, h: 2.78, door: true } : h) : []; H4[dir] = hs; wall(b, F, z1 - z0 - 0.6, 0, H + 0.2, hs, wl); hs.forEach(h => { if (!h.door) slider(b, F, h, 'plaza'); }); if (dir === 'w') { b.add(new THREE.BoxGeometry(z1 - z0 + 1.7, 1.35, 0.1), M.redSign, at(F, 0, H + 0.7, 0.82)); b.add(new THREE.BoxGeometry(z1 - z0 + 0.3, 0.25, 0.8), slabWhite(), at(F, 0, H + 0.02, 0.35), { uv: 'box', uvScale: 2 }); } }
  core('south', L - 1.6, H - 0.2, z1 - z0 - 1.6, mat4(wx((x0 + x1) / 2), H / 2, wz((z0 + z1) / 2)));
  addHull({ id: 'south', name: '办公楼', use: 'class', x: wx((x0 + x1) / 2), z: wz((z0 + z1) / 2), ry: 0, w: L, d: z1 - z0, floors: 3, fh: FH, g: 0.12, t: TH, holes: H4, rooms: 's', steps: false, grade: '高三' });
  b.add(new THREE.BoxGeometry(L, 0.14, z1 - z0), M.roofMembrane, mat4(wx((x0 + x1) / 2), H + 0.2, wz((z0 + z1) / 2)), { uv: 'box', uvScale: 4 });
}
function noticeBoard(b: Batch, F: THREE.Matrix4) {
  const M = bmats(); for (const e of [-1.15, 1.15]) b.add(new THREE.CylinderGeometry(0.035, 0.035, 1.95, 10), M.steel, at(F, e, 1.0, 0));
  b.add(new THREE.BoxGeometry(2.3, 1.2, 0.07), M.steel, at(F, 0, 1.35, 0)); b.add(new THREE.BoxGeometry(2.6, 0.05, 0.4), M.steel, at(F, 0, 2.0, 0.05));
  const t = textTexture('校 园 公 告', { w: 512, h: 260, bg: '#dfe2e0', color: '#355a86', font: KAI, size: 84 }); b.add(new THREE.PlaneGeometry(2.18, 1.08), std({ map: t, roughness: 0.3, snow: 0 }), at(F, 0, 1.35, 0.04), { cast: false });
}

/** ground-floor windows of the 科技楼 range, under the ones above (k from the middle, north is +); campus.ts leaves the stone open there */
export const KEJI_LOW = [-18.61, -15.22, -11.84, -8.46, 15.22]; // four in a row south of the porch: a laboratory is behind them, and a mission leads there
/** middle of the porch, on the axis of the court as in the photograph (k as above) */
export const KEJI_PORCH = 304 - C.sx;
/** 科技楼 range facing the court: five plain storeys of small paired windows. The stone porch is added in campus.ts. */
function scienceEast(b: Batch) {
  const r: [number, number, number, number] = [250, 283, 266, 325];
  seed(12); const door: Hole = { k: 2.35, y: 0.45, w: 2.1, h: 2.2, door: true }; const hs = block(b, r, 5, { hex: GREY_LIGHT, core: 'kejiE', windows: { e: [...grid(41.4, 3.45, 1.85, 1.5, 1.0, 1, 5, undefined, KEJI_LIFT), ...KEJI_LOW.map(k => ({ k, y: 1.0, w: 1.85, h: 1.9 })), { ...door, k: KEJI_PORCH + 2.35 }], w: grid(41.4, 3.45, 1.85, 1.5, 1.0, 0, 5, undefined, KEJI_LIFT), s: [...grid(16, 3.4, 1.85, 1.5, 1.0, 1, 5, k => Math.abs(k) < 6 && k < -4, KEJI_LIFT), ...[0, 1, 2, 3, 4].map(f => ({ k: -6, y: f ? f * FH + KEJI_LIFT + 0.03 : 0.46, w: 1.5, h: 2.4, door: true, way: true }))], n: [] }, zone: { e: 'court' }, par: 2.1, lift: KEJI_LIFT, course: -0.13, hatch: [DOME.shaft.x - 1.25, DOME.shaft.z - 1.25, DOME.shaft.x + 1.25, DOME.shaft.z + 1.25], ac: 0.03 });
  addHull({ id: 'kejiE', name: '科技楼（东）', use: 'lab', x: wx(258), z: wz(304), ry: 0, w: 16, d: 42, floors: 5, fh: FH, lift: KEJI_LIFT, g: 0.46, t: TH, holes: hs, rooms: 'e', steps: false, halls: [{ side: 'w', k: 18.8 }, { side: 'w', k: 8.46, f: 4 }] }); // the stair bay on the south side, the way up to the observatory
  const M = bmats(), dx = wx(255), dz = wz(311), y = 5 * FH + KEJI_LIFT + 0.2;
  const R = DOME.r + 0.32, h = DOME.wall - 0.2;
  b.add(new THREE.CylinderGeometry(R - 0.1, R - 0.1, h, 48, 1, true), plaster(GREY_LIGHT), mat4(dx, y + h / 2, dz), { uv: 'box', uvScale: 2.4 });
  const skin = std({ color: 0xb4b8bb, roughness: 0.5, metalness: 0.35, envMapIntensity: 1.2 });
  b.add(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 1.7, 64, 1, true), skin, mat4(dx, y + h, dz)); b.add(new THREE.SphereGeometry(R, 72, 28, 0, Math.PI * 2, 0, Math.PI / 2), skin, mat4(dx, y + h + 0.8, dz));
  for (let i = 0; i < 36; i++) b.add(new THREE.TorusGeometry(R + 0.01, 0.045, 5, 20, Math.PI / 2), skin, mat4(dx, y + h + 0.8, dz, (i / 36) * Math.PI * 2), { cast: false });
  for (const e of [-0.6, 0.6]) b.add(new THREE.TorusGeometry(R + 0.08, 0.07, 6, 28, Math.PI * 0.62).rotateY(-Math.PI / 2).translate(e, 0, 0), M.steel, mat4(dx, y + h + 0.8, dz), { cast: false });
}

/**
 * Dull steel sculpture in front of 科技楼, traced from two photographs (looking east and looking west; u = south, y = up).
 * A leaning blade carries a cupped shell whose rim runs out into three horns; a spear with a small gilt ball passes between them.
 * The size comes from the eye height and the storeys behind it: base 3.4 m long, 6.6 m to the tip of the spear.
 */
export function sculpture(b: Batch) {
  const cx = wx(293), cz = wz(C.sx + 0.3), steel = dullSteel(), F = mat4(cx, 0, cz), V = (x: number, y: number, u: number) => new THREE.Vector3(x, y, u), box = { uv: 'box' as const, uvScale: 1 };
  b.add(new THREE.BoxGeometry(1.7, 0.8, 3.36), redGranite(), at(F, 0, 0.44, 0), box); b.add(new THREE.BoxGeometry(1.78, 0.06, 3.44), redGranite(), at(F, 0, 0.85, 0), box);
  /** grid of points to a surface; rows share their normals along the grid only, so edges between two sheets stay sharp */
  const sheet = (nu: number, nv: number, p: (i: number, j: number) => THREE.Vector3, flip = false) => {
    const pos: number[] = [], idx: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = p(i / nu, j / nv); pos.push(q.x, q.y, q.z); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const A = i * (nv + 1) + j, B = A + 1, E = A + nv + 1, G = E + 1; flip ? idx.push(A, B, E, B, G, E) : idx.push(A, E, B, B, E, G); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); b.add(g, steel, F, box);
  };
  // the leaning blade: flat bright top with rounded ends, a hollow line along it, a deep belly below
  const p0 = V(0, 0.80, 1.22), p1 = V(0, 2.44, -1.90), dir = p1.clone().sub(p0), up = V(0, -dir.z, dir.y).normalize(), wide = (t: number) => 0.52 * Math.pow(1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 2.4), 0.5) * (0.82 + 0.18 * Math.min(1, t * 2)), deep = (t: number) => 0.34 + 0.66 * Math.pow(1 - t, 0.8);
  const on = (t: number, x: number, d: number) => p0.clone().addScaledVector(dir, t).add(V(x, 0, 0)).addScaledVector(up, d + 0.16 * Math.sin(Math.PI * t));
  sheet(40, 16, (t, v) => { const k = v * 2 - 1; return on(t, k * wide(t), -0.07 * Math.exp(-Math.pow(k / 0.22, 2)) * Math.min(1, (1 - t) * 3)); }, true);
  sheet(40, 24, (t, v) => { const a = Math.PI * v; return on(t, -Math.cos(a) * wide(t), -Math.sin(a) * deep(t) * Math.min(1, wide(t) / 0.2)); });
  b.add(new THREE.SphereGeometry(1, 28, 18), steel, at(F, 0, 1.70, -0.30).multiply(new THREE.Matrix4().makeScale(0.20, 0.26, 0.42)), box); // where the shell rests on the blade
  // the shell: s runs from its back out along the horns, each a third of the way round
  const O = V(0, 2.56, -1.2), ax = V(0, 0.40, 0.916).normalize(), v1 = V(0, ax.z, -ax.y), v2 = V(1, 0, 0), S0 = 1.0, horns: [number, number, number][] = [[90, 4.05, 0.66], [207, 3.15, 0.34], [333, 3.2, 0.62]]; // direction round the axis, length, distance of the tip from the axis
  const rad = Math.PI / 180, R = (s: number, tip: number, len: number) => s < 0.9 ? 0.98 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - s / 0.9, 2))) : THREE.MathUtils.lerp(0.98, tip, THREE.MathUtils.smoothstep(s, 0.7, len));
  for (const [deg, len, tip] of horns) {
    const half = (s: number) => s <= S0 ? 60 : 60 * (1 - (0.72 * Math.pow((s - S0) / (len - S0), 0.42) + 0.28 * (s - S0) / (len - S0))), thick = (s: number) => Math.min(0.40, s * 0.6) * Math.pow(Math.max(0, 1 - Math.max(0, s - 0.9) / (len - 0.9)), 0.8) + 0.012;
    const P = (t: number, v: number, inner: number) => { const s = 0.002 + (len - 0.002) * (t < 0.35 ? t / 0.35 * S0 : S0 + (len - S0) * Math.pow((t - 0.35) / 0.65, 1.6)) / len, a = (deg + (v * 2 - 1) * half(s)) * rad, r = Math.max(0.001, R(s, tip, len) - inner * thick(s)); return O.clone().addScaledVector(ax, s + (s < 0.9 ? inner * thick(s) * (1 - s / 0.9) : 0)).addScaledVector(v1, Math.sin(a) * r).addScaledVector(v2, Math.cos(a) * r); };
    sheet(64, 20, (t, v) => P(t, v, 0)); sheet(64, 20, (t, v) => P(t, v, 1), true); // outside, inside
    for (const e of [0, 1]) sheet(44, 3, (t, k) => P(0.35 + 0.65 * t, e, k), e === 1); // the wide cut edge that catches the light
  }
  // the spear: thin at both ends, a thicker middle, and the ball on a short stem beside it
  const hi = V(-0.42, 6.6, -1.98), lo = V(0.3, 1.72, 2.32), l = hi.distanceTo(lo), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), hi.clone().sub(lo).normalize()), prof: [number, number][] = [[0.012, 0], [0.035, 0.5], [0.05, 1.25], [0.085, 1.3], [0.1, l * 0.5], [0.085, l - 1.35], [0.05, l - 1.3], [0.03, l - 0.4], [0.008, l]];
  const spear = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18); spear.applyQuaternion(q); spear.translate(lo.x, lo.y, lo.z); b.add(spear, steel, F, box);
  const ball = V(-0.32, 5.92, -0.86), near = lo.clone().lerp(hi, 0.80), stem = ball.clone().sub(near), g = new THREE.CylinderGeometry(0.035, 0.05, stem.length(), 10); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), stem.clone().normalize())); const mid = near.clone().add(ball).multiplyScalar(0.5); b.add(g, steel, at(F, mid.x, mid.y, mid.z));
  b.add(new THREE.SphereGeometry(0.31, 40, 28), goldBall(), at(F, ball.x, ball.y, ball.z));
}

/** Court paving: pale slabs with three blue-grey bands that run along the court (none run across it in the photographs). */
function paving(b: Batch) {
  const slab = (x0: number, z0: number, x1: number, z1: number, y: number, m: THREE.Material) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2); b.add(g, m, mat4(wx((x0 + x1) / 2), y, wz((z0 + z1) / 2)), { uv: 'box', uvScale: 4.8, cast: false }); };
  slab(266, 283.4, 328, 312, 0.075, pavers('beige'));
  for (const dz of [-6, 0, 6]) slab(269, C.sx + dz - 0.45, 326.5, C.sx + dz + 0.45, 0.085, pavers('band'));
  for (const [x, z, w, d] of [[93.4, -28.6, 4.4, 2.6], [94.4, -34.6, 6.6, 3.6]]) pictured.push({ x, z, w, h: 0.2, d }); // one picture leaves streaks of the sculpture on the paving in front of it
  pictured.push({ x: wx(293), z: wz(C.sx + 0.3), w: 2.6, h: 8.4, d: 6.6 }); // the pictures show the earlier, larger sculpture: without this its outline is painted on the paving behind it
}

/** Low shrubs in the strip at the foot of the south hall (survey x, y, scale). */
export const SHRUBS: [number, number, number][] = (() => { const r: [number, number, number][] = []; for (let i = 0; i < 34; i++) r.push([277 + i * 1.45, 310.85 + Math.sin(i * 7.3) * 0.12, 0.2 + 0.07 * Math.abs(Math.sin(i * 3.7))]); return r; })();

export function buildTeaching(root: THREE.Group) {
  const b = new Batch();
  mainBlock(b); northWing(b); southHall(b); scienceEast(b); sculpture(b); paving(b);
  root.add(b.build('teaching'));
}

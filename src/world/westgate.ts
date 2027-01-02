import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { T } from '../core/textures';
import { bmats } from './buildings';
import { near, nm, wallCamera } from './closeup';
import { foldGate, pictured, rebuiltAt } from './fittings';
import { letters } from './lettering';
import { wx, wz } from './layout';
import { curtainGlass } from './teachmats';

/*
 * 西大门 (opened October 2025). It fills the gap between the canteen and the block south of it: two white towers with three tall dark
 * window strips, a steel cage with a flat white roof on each, a beam whose roof is sunk behind parapets, the school's name standing on it,
 * and a wing on either side with a wide dark window over the way in for people on foot.
 * Sizes: two stills of the drone film were resected against the satellite tile; 16 points agree within about 0.3 m. The east side, which no
 * picture shows, is made like the street side.
 */
const X0 = 45.9, X1 = 52.3;                                    // street face and back of the towers (survey x)
const TOWERS = [[325, 331.1], [353.1, 359.2]] as const;        // survey y
const WINGS = [[317.7, 325], [359.2, 366.1]] as const;
const H = 13.8, WING = 10.5, SOFFIT = 8.5;                     // tops of towers and of beam and wings, underside of the beam

export function buildWestGate(root: THREE.Group) {
  const b = new Batch(), M = bmats(), tile = T.facadeTile([240, 240, 236]);
  const white = std({ map: tile.map, normalMap: tile.normal, roughness: 0.55, color: 0xffffff });
  const steel = std({ color: 0x3b3c43, roughness: 0.5, metalness: 0.35 }), dark = std({ color: 0x1b1d20, roughness: 0.4, metalness: 0.5 }), iron = std({ color: 0x25282b, roughness: 0.45, metalness: 0.6 });
  const glass = curtainGlass('plaza', 0x4b565d); // smoked panes that still catch the sky
  const deck = std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0x57534b, roughness: 0.95 });
  /** box from corner to corner: survey x, height, survey y */
  const box = (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, cast = true) =>
    b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, mat4(wx((x0 + x1) / 2), (y0 + y1) / 2, wz((z0 + z1) / 2)), { cast, ...(m === white || m === deck ? { uv: 'box', uvScale: m === white ? 1 : 3 } : {}) });
  /** a sunk roof: parapet all round with a thin coping that stands out a little */
  const parapet = (x0: number, z0: number, x1: number, z1: number, floor: number, top: number, ends = true) => {
    box(deck, x0 + 0.1, floor - 0.2, z0 + 0.1, x1 - 0.1, floor, z1 - 0.1);
    box(white, x0, floor, z0, x0 + 0.28, top, z1); box(white, x1 - 0.28, floor, z0, x1, top, z1);
    for (const x of [x0, x1 - 0.28]) box(white, x - 0.06, top - 0.16, z0 - (ends ? 0.06 : 0), x + 0.34, top, z1 + (ends ? 0.06 : 0));
    if (ends) for (const z of [z0, z1 - 0.28]) { box(white, x0 + 0.28, floor, z, x1 - 0.28, top - 0.16, z + 0.28); box(white, x0 + 0.34, top - 0.16, z - 0.06, x1 - 0.34, top, z + 0.34); }
  };

  /* ---------- towers ---------- */
  const sill = 0.95, head = 12.35, pane = 1.3, fin = 0.36, deep = 0.3;
  for (const [z0, z1] of TOWERS) {
    const zc = (z0 + z1) / 2, g0 = zc - (3 * pane + 2 * fin) / 2, g1 = zc + (3 * pane + 2 * fin) / 2;
    box(white, X0 + deep, 0, z0, X1 - deep, 13.1, z1);
    for (const [a, c, e] of [[X0, X0 + deep, 1], [X1 - deep, X1, -1]]) {
      box(white, a, 0, z0, c, 13.1, g0); box(white, a, 0, g1, c, 13.1, z1); box(white, a, 0, g0, c, sill, g1); box(white, a, head, g0, c, 13.1, g1);
      for (let i = 0; i < 3; i++) {
        const p = g0 + i * (pane + fin), x = e > 0 ? c : a; if (i) box(white, a, sill, p - fin, c, head, p);
        box(glass, x - 0.03, sill, p, x + 0.03, head, p + pane, false);
        for (let k = 1; k < 6; k++) box(dark, x - 0.06, sill + (head - sill) * k / 6 - 0.025, p, x + 0.06, sill + (head - sill) * k / 6 + 0.025, p + pane, false);
        for (const z of [p, p + pane - 0.05]) box(dark, x - 0.06, sill, z, x + 0.06, head, z + 0.05, false);
      }
    }
    box(white, X0 - 0.07, 12.72, z0 - 0.07, X1 + 0.07, 12.86, z1 + 0.07); // string course under the parapet
    parapet(X0, z0, X1, z1, 13.1, H);
    box(M.graniteDark, X0 - 0.08, 0, z0 - 0.08, X1 + 0.08, 0.42, z1 + 0.08);
    { // seen from close by: black seals round the panes, a drip edge under each strip, joints in the granite foot
      const N = nm(); for (const e of [-1, 1]) { const x = e < 0 ? X0 + deep - 0.034 : X1 - deep + 0.034, o = e < 0 ? X0 : X1;
        for (let i = 0; i < 3; i++) { const p = g0 + i * (pane + fin); for (const z of [p + 0.056, p + pane - 0.056]) near.box(N.rubber, mat4(wx(x), (sill + head) / 2, wz(z)), 0.012, head - sill, 0.012); for (let k = 1; k < 6; k++) for (const u of [-0.031, 0.031]) near.box(N.rubber, mat4(wx(x), sill + (head - sill) * k / 6 + u, wz(p + pane / 2)), 0.012, 0.012, pane - 0.1); near.box(M.tileWhite, mat4(wx(o + e * 0.03), sill - 0.03, wz(p + pane / 2)), 0.1, 0.05, pane + 0.1); near.box(N.rubber, mat4(wx(o + e * 0.06), sill - 0.058, wz(p + pane / 2)), 0.012, 0.008, pane + 0.08); }
        for (let z = z0 + 0.6; z < z1; z += 0.9) near.box(N.joint, mat4(wx(o + e * 0.081), 0.21, wz(z)), 0.004, 0.42, 0.008); }
      const zs = z0 < 340 ? 1 : -1, zq = zs > 0 ? z1 : z0; near.cyl(N.steel, mat4(wx(48.06), 1.1, wz(zq + zs * 0.1)), 0.014, 0.36); for (const y of [0.5, 1.15, 1.85]) near.box(N.steel, mat4(wx(47.24), y, wz(zq + zs * 0.055)), 0.03, 0.12, 0.02); near.box(N.rubber, mat4(wx(47.7), 1.7, wz(zq + zs * 0.053)), 0.7, 0.3, 0.004); near.box(N.steel, mat4(wx(47.7), 0.09, wz(zq + zs * 0.14)), 1.1, 0.03, 0.3); }
    // service door and a slim raised frame on the side toward the drive
    const s = z0 < 340 ? 1 : -1, zi = s > 0 ? z1 : z0;
    box(dark, 47.2, 0.1, zi - 0.05, 48.2, 2.2, zi + 0.05, false); box(steel, 48.6, 0.9, zi - 0.12, 49.5, 2.1, zi + 0.12, false);
    for (const x of [47.4, 48.9]) box(white, x, 10.9, zi - 0.04, x + 0.07, 12.3, zi + 0.04, false); for (const y of [10.9, 12.23]) box(white, 47.4, y, zi - 0.04, 48.97, y + 0.07, zi + 0.04, false);
    wallCamera(mat4(wx(48.4), 4.6, wz(zi), s > 0 ? 0 : Math.PI));
    // the steel cage: four stout posts, beams, louvres to north and south, a rack inside, a flat white roof
    const cx0 = 47.2, cx1 = 51.2, c0 = zc - 2.2, c1 = zc + 2.2, y0 = 13.1, y1 = 17.4, q = 0.34;
    for (const x of [cx0, cx1 - q]) for (const z of [c0, c1 - q]) box(steel, x, y0, z, x + q, y1, z + q);
    for (const y of [y0 + 0.35, y1 - 0.34]) { for (const x of [cx0 + 0.05, cx1 - q + 0.05]) box(steel, x, y, c0 + q, x + 0.24, y + 0.26, c1 - q); for (const z of [c0 + 0.05, c1 - q + 0.05]) box(steel, cx0 + q, y, z, cx1 - q, y + 0.26, z + 0.24); }
    for (const z of [c0 + 0.12, c1 - 0.2]) for (let y = y0 + 0.85; y < y1 - 0.45; y += 0.26) b.add(new THREE.BoxGeometry(cx1 - cx0 - 2 * q, 0.03, 0.2), steel, mat4(wx((cx0 + cx1) / 2), y, wz(z + 0.04), 0, 1, 1, 1, 0.6), { cast: false });
    for (const y of [y0 + 1.5, y0 + 2.4, y0 + 3.2]) { for (const x of [cx0 + 0.9, cx1 - 0.95]) box(M.steel, x, y, c0 + 0.7, x + 0.05, y + 0.05, c1 - 0.7, false); for (const z of [c0 + 0.7, zc, c1 - 0.75]) box(M.steel, cx0 + 0.9, y, z, cx1 - 0.9, y + 0.05, z + 0.05, false); }
    for (const x of [cx0 + 0.9, cx1 - 0.95]) for (const z of [c0 + 0.7, zc, c1 - 0.75]) box(M.steel, x, y0, z, x + 0.05, y0 + 3.4, z + 0.05, false);
    box(white, cx0 - 0.12, y1, c0 - 0.12, cx1 + 0.12, y1 + 0.2, c1 + 0.12);
  }

  /* ---------- the beam and the name on it ---------- */
  const a = TOWERS[0][1], c = TOWERS[1][0], mid = (a + c) / 2, BX = 50.6;
  box(white, X0, SOFFIT, a, BX, 9.75, c); parapet(X0, a, BX, c, 9.75, WING, false);
  for (const [y, h, o] of [[SOFFIT, 0.28, 0.07], [9.78, 0.1, 0.05]]) for (const x of [X0 - o, BX]) box(white, x, y, a, x + o, y + h, c, false);
  // 顾明远 wrote the name for the new gate; his hand is not published as a typeface, so an open brush script stands in for it.
  // The letters stand free on the sunk roof, a step behind the parapet, and look to the street
  const nameMat = std({ color: 0x8c1712, roughness: 0.5, metalness: 0.1, emissive: 0xff2a1a, emissiveIntensity: 0, snow: 0 }); withNightEmissive(nameMat, 0.9);
  const lx = 47.25, step = 2.48, size = 1.8, foot = WING - 0.05;
  for (const g of letters('安徽省太和中学', size, step, 0.12)) b.add(g, nameMat, mat4(wx(lx), foot + size / 2, wz(mid), -Math.PI / 2));
  for (const y of [foot + 0.42, foot + 1.3]) box(M.steel, lx + 0.03, y, mid - 8.2, lx + 0.06, y + 0.035, mid + 8.2, false);
  for (let i = -3; i <= 3; i++) for (const e of [-0.55, 0.55]) { const z = mid + i * step + e; box(M.steel, lx + 0.05, 9.75, z, lx + 0.1, foot + 1.5, z + 0.05, false); b.add(new THREE.BoxGeometry(0.04, 2.1, 0.04), M.steel, mat4(wx(lx + 0.75), 9.75 + 0.78, wz(z), 0, 1, 1, 1, 0, 0.72), { cast: false }); }
  const down = std({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 0, snow: 0 }); withNightEmissive(down, 4);
  for (let z = a + 1.5; z <= c - 1.4; z += 2.4) b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12), down, mat4(wx(48.2), SOFFIT - 0.03, wz(z)), { cast: false });

  /* ---------- wings ---------- */
  const spike = new THREE.ConeGeometry(0.035, 0.2, 4), flag = std({ color: 0xa3130f, roughness: 0.75, side: THREE.DoubleSide, snow: 0 });
  const wx0 = X0 + 0.25, wx1 = 50.6;
  for (const [z0, z1] of WINGS) {
    const outer = z0 < 340 ? z0 : z1, s = z0 < 340 ? 1 : -1, at = (d: number) => outer + s * d, len = z1 - z0, pier = 2.4, W = (m: THREE.Material, x0: number, y0: number, d0: number, x1: number, y1: number, d1: number, cast = true) => box(m, x0, y0, Math.min(at(d0), at(d1)), x1, y1, Math.max(at(d0), at(d1)), cast);
    W(white, wx0, 0, 0, wx1, 9.75, pier); W(white, wx0, 3.4, pier, wx1, 5.2, len); W(white, wx0, 9.0, pier, wx1, 9.75, len);
    for (const x of [wx0 + 0.22, wx1 - 0.28]) { W(glass, x, 5.2, pier, x + 0.06, 9.0, len, false); for (const d of [pier, pier + (len - pier) / 3, pier + 2 * (len - pier) / 3, len - 0.06]) W(dark, x - 0.04, 5.2, d, x + 0.1, 9.0, d + 0.06, false); for (const y of [5.2, 7.9, 8.94]) W(dark, x - 0.04, y, pier, x + 0.1, y + 0.06, len, false); }
    parapet(wx0, z0, wx1, z1, 9.75, WING);
    W(M.graniteDark, wx0 - 0.08, 0, -0.06, wx1 + 0.08, 0.42, pier + 0.08);
    // pointed iron fence across the way in
    for (let d = pier + 0.1; d < len; d += 0.17) { W(iron, 47.9, 0.12, d, 47.94, 1.75, d + 0.04, false); b.add(spike, iron, mat4(wx(47.92), 1.85, wz(at(d + 0.02))), { cast: false }); }
    for (const y of [0.22, 1.5]) W(iron, 47.89, y, pier, 47.95, y + 0.06, len, false);
    // red flags on short poles, hanging in folds
    for (let i = 0; i < 3; i++) {
      const d = 1 + i * (len - 2) / 2, open = i === 0 && s > 0 ? 1 : 0.4, g = new THREE.PlaneGeometry(1, 1.25, 14, 4), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const u = p.getX(k) + 0.5, v = 0.5 - p.getY(k) / 1.25; p.setXYZ(k, u * open * (1.1 - 0.35 * v * (1 - open)), -v * 1.25 - u * (0.25 + 0.3 * (1 - open)), Math.sin(u * 13 + v * 2) * 0.09 * (0.3 + u)); }
      g.computeVertexNormals(); const F = mat4(wx(46.7), 0, wz(at(d)), s > 0 ? 0.9 + i : 2.2 - i);
      b.add(new THREE.CylinderGeometry(0.022, 0.022, 2.5, 8), M.steel, F.clone().multiply(mat4(0, 9.75 + 1.25, 0))); b.add(g, flag, F.clone().multiply(mat4(0.02, 9.75 + 2.42, 0)));
    }
  }

  /* ---------- folding gate: on the film it is drawn right across; here it stands open, or nobody could drive in ---------- */
  const add = b.add.bind(b);
  foldGate(add, mat4(wx(47.4), 0.03, wz(a + 0.85), -Math.PI / 2), 2.9, iron, dark, true); foldGate(add, mat4(wx(47.4), 0.03, wz(c - 0.85), Math.PI / 2), 7.4, iron, dark, true);
  // the pictures were made of the earlier, smaller gate standing 5 m further north
  rebuiltAt(wx(49), wz(341.9), 9.4, 49.6, 18.4, true);
  pictured.push({ x: wx(87), z: wz(325), w: 13, h: 4.6, d: 13 }, { x: wx(93), z: wz(348.5), w: 28, h: 5, d: 36 });
  root.add(b.build('westgate'));
}

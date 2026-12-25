import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, phys, withNightEmissive } from '../core/materials';
import { letters } from './lettering';
import { T, textTexture, seed, rand, rr, pick } from '../core/textures';
import { bmats } from './buildings';
import { Hedges } from './hedge';
import { GATE_BED, wx, wz } from './layout';
import { shorePoints } from './lake';
import { buildFountain } from './fountain';
import { GARDEN_LAMP_Y, bench, bins, foldGate, gardenPost, pictured, raised, rebuiltAt, streetMast } from './fittings';
import { doorLights, gully, manhole, near, nm, wallCamera } from './closeup';
import { waterUniforms } from '../core/water';
import { setLamps } from '../core/lamplight';
import { limb } from './timber';

/* Fountain, garden furniture, sculptures, topiary, lamps, traffic and the new west gate. */

const glowSpots: { x: number; y: number; z: number; r: number; kind: 0 | 1 }[] = [];

type MS = ReturnType<typeof bmats>;
function streetLamp(b: Batch, x: number, z: number, ry: number, M: MS, head: THREE.Material) {
  b.piece('mast', x, 0, z, ry, p => { near.owner = p.near; streetMast(b.add.bind(b), x, z, ry, M.steel, head); near.owner = null; });
  glowSpots.push({ x: x + Math.cos(ry) * 1.45, z: z - Math.sin(ry) * 1.45, y: 7.74, r: 7, kind: 1 });
}
function gardenLamp(b: Batch, x: number, z: number, M: MS, head: THREE.Material) {
  b.piece('lamp', x, 0, z, 0, () => gardenPost(b.add.bind(b), x, z, head));
  pictured.push({ x, z, w: 0.95, h: 4.9, d: 0.95 });
  glowSpots.push({ x, y: GARDEN_LAMP_Y, z, r: 4, kind: 0 });
}

export function buildProps(root: THREE.Group) {
  const b = new Batch();
  const M = bmats();
  const head = std({ color: 0xfff6e2, emissive: 0xffe0b0, emissiveIntensity: 0, roughness: 0.3, snow: 0 });
  withNightEmissive(head, 5);
  const hedge = new Hedges(b);
  seed(777);

  /* ---------- fountain (round basin, tiered centre, ring of jets) ---------- */
  const fx = wx(206), fz = wz(303);
  waterUniforms.fountainAt.value.set(fx, fz); buildFountain(b, fx, fz);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    if (Math.abs(Math.cos(a)) < 0.32 || Math.cos(a) < -0.9) continue; // keep the E–W axis open
    hedge.box(fx + Math.cos(a) * 12.2, fz + Math.sin(a) * 12.2, 0.9, 0.8, 5.0, -a, 0.05);
    if (Math.abs(Math.sin(a + 0.31)) < 0.2) pictured.push({ x: fx + Math.cos(a + 0.31) * 13.4, z: fz + Math.sin(a + 0.31) * 13.4, w: 0.62, h: 4.08, d: 0.62 }); else gardenLamp(b, fx + Math.cos(a + 0.31) * 13.4, fz + Math.sin(a + 0.31) * 13.4, M, head);
  }
  const waterN = T.water();
  const water = new THREE.Mesh(new THREE.CircleGeometry(8.8, 64).rotateX(-Math.PI / 2), phys({ color: 0x24434d, roughness: 0.04, normalMap: waterN, normalScale: new THREE.Vector2(0.25, 0.25), clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3, snow: 0 }));
  water.position.set(fx, 0.45, fz); water.receiveShadow = true; water.name = 'water';
  root.add(water);
  /* ---------- yellow deer in the park, topiary balls, flower beds ---------- */
  const deerMat = std({ color: 0xd88c1e, roughness: 0.38, metalness: 0.1, snow: 0.5 }); deerMat.side = THREE.DoubleSide;
  for (const [sx, sy, r, sc] of [[164, 292, 0.6, 1], [170, 294, -0.4, 0.62], [156.3, 290.8, -0.94, 0.8]]) { deer(b, wx(sx), wz(sy), r, sc, deerMat, sc === 1 ? 'tall' : sc < 0.7 ? 'young' : 'grazing'); rebuiltAt(wx(sx), wz(sy), 2.6, 2.6, 2.5); }
  const balls: [number, number, number][] = [];
  { const n = 34, r = 5.35; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; hedge.box(wx(87) + Math.cos(a) * r, wz(325) + Math.sin(a) * r, 0.85, 0.62, 2 * r * Math.tan(Math.PI / n) + 0.1, -a, 0.16); } } // clipped ring round the bed inside the west gate (drone film 2025)
  for (let i = 0; i < 30; i++) balls.push([rr(97, 111), rr(292, 356), rr(0.4, 0.8)]);
  for (let i = 0; i < 26; i++) balls.push([rr(152, 196), rr(278, 294), rr(0.4, 0.8)]);
  for (let i = 0; i < 10; i++) balls.push([rr(176, 200), rr(320, 336), rr(0.4, 0.75)]);
  const onPath = (x: number, y: number) => ([[[92, 322.8], [112, 322.1], 3.4], [[206, 292], [203.5, 270], 3.6], [[207.5, 314], [208, 328], 3.4], [[194, 307], [180, 313.5], 3.6], [[180, 313.5], [159, 317.3], 3.6], [[194, 298], [178, 291], 2.1], [[178, 291], [160, 286], 2.1], [[160, 286], [146, 294], 2.1], [[176, 290.4], [172, 280], 2.1], [[172, 280], [171, 271], 2.1], [[166.5, 318], [172, 328], 2.2], [[172, 328], [184, 334], 2.2], [[184, 334], [203, 333], 2.2]] as [number[], number[], number][]).some(([a, c, w]) => {
    const dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < w;
  });
  for (const [sx, sy, s] of balls) if (!onPath(sx, sy)) { rand(); hedge.ball(wx(sx), 0.1 + s * 0.8, wz(sy), s); }
  for (const [sx, sy, s] of GATE_BED) hedge.ball(wx(sx), 0.2 + s * 0.75, wz(sy), s);
  // low clipped hedges along the west drive (as in the 2025 drone footage)
  for (const [x0, y0, x1, y1] of [
    [85.2, 292, 94.6, 277.2], [96, 298, 101, 288.5], [95.2, 330, 95.2, 316], [96.5, 356, 94.8, 334],          // west drive
    [200.4, 289, 199.6, 277], [208.6, 289, 207.6, 277], [204.6, 317, 204.8, 327], [211, 318, 211.4, 326],      // fountain axis
    [170, 342.8, 200, 342.8], [167, 364.6, 200, 364.6], [218, 279, 218, 298], [218, 304, 218, 325], [114, 277.4, 150, 275.8],
  ]) {
    const ax = wx(x0), az = wz(y0), cx = wx(x1), cz = wz(y1), len = Math.hypot(cx - ax, cz - az);
    hedge.box((ax + cx) / 2, (az + cz) / 2, 0.9, 0.8, len, Math.atan2(cx - ax, cz - az));
  }

  /* ---------- lamps ---------- */
  const clear = (p: { x: number; y: number }) => { const sx = p.x + 215, sy = p.y + 330; return !(sx > 142 && sy > 318) && sy < 355 && sy > 285 && Math.abs(sy - 321) > 5; };
  for (const p of shorePoints(16, 7).filter(clear)) gardenLamp(b, p.x, p.y, M, head);
  for (const [sx, sy] of [[58, 316], [58, 360], [88, 312], [96, 286.5], [118, 276.6], [140, 275.6], [160, 273.6], [190, 272.6], [199, 282], [209.4, 282], [212, 322], [216, 342], [250, 349], [300, 353], [269, 310], [269, 286], [120, 366.4], [150, 366.6], [190, 367]]) gardenLamp(b, wx(sx), wz(sy), M, head);
  const roadLamp = (x0: number, y0: number, x1: number, y1: number, step: number, side: number) => {
    const ax = wx(x0), az = wz(y0), cx = wx(x1), cz = wz(y1), len = Math.hypot(cx - ax, cz - az), n = Math.floor(len / step);
    const alongX = Math.abs(cx - ax) > Math.abs(cz - az);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (cx - ax) * t, z = az + (cz - az) * t;
      const ry = alongX ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0);
      streetLamp(b, x, z, ry, M, head);
    }
  };
  roadLamp(26, -300, 26, 700, 32, 1);
  roadLamp(2, -300, 2, 700, 32, -1);
  roadLamp(406.5, -300, 404, 70, 30, -1);
  roadLamp(403.6, 95, 399.4, 236, 30, -1);

  /* ---------- benches around the lake and park ---------- */
  const wood = std({ color: 0x8a5a36, roughness: 0.7, map: T.bark('light').map });
  for (const p of shorePoints(13, 6.5).filter((p, i) => i % 2 === 0 && clear(p))) {
    const ry = Math.atan2(wx(138) - p.x, wz(324) - p.y); b.piece('bench', p.x, 0.1, p.y, ry, q => { near.owner = q.near; bench(b.add.bind(b), p.x, p.y, ry, wood, M.darkRail); near.owner = null; }); // towards the water
  }
  for (const [sx, sy, r] of [[88.6, 313.4, 0.9], [119.2, 277.2, 0], [161.2, 274.2, 0], [210.6, 282.8, -Math.PI / 2], [213.2, 323, -Math.PI / 2], [217.2, 342.6, 0], [251.2, 349.6, 3.2], [270.2, 310.8, 1.57], [121.4, 367, 0], [59.2, 317, 1.57]]) b.piece('bins', wx(sx), 0.03, wz(sy), r, p => { near.owner = p.near; bins(b.add.bind(b), wx(sx), wz(sy), r, M.steel); near.owner = null; });
  // covers and gullies: x, y (survey), level of the paving, kind
  for (const [sx, sy, y, k] of [[84, 309, 0.09, 0], [92.4, 291.6, 0.09, 1], [106, 277.6, 0.09, 0], [131, 272, 0.09, 1], [92, 366.6, 0.09, 0], [122, 370.4, 0.09, 1], [158, 371.4, 0.09, 0], [192, 372.4, 0.09, 2], [70, 330, 0.045, 0], [73, 343, 0.045, 2], [187, 266.4, 0.05, 0], [206, 263.6, 0.05, 1], [236, 262.6, 0.05, 0], [262, 263.4, 0.05, 2], [288, 264.2, 0.05, 1], [318, 261.6, 0.05, 0], [346, 260.8, 0.05, 1], [372, 259.4, 0.05, 0], [221.4, 292, 0.05, 1], [221.2, 316, 0.05, 0], [212, 338, 0.045, 0], [246, 343, 0.045, 1], [284, 341, 0.045, 0], [318, 336, 0.045, 1], [214, 362, 0.04, 0], [213, 396, 0.04, 1], [268, 290, 0.045, 0], [306, 288, 0.045, 1]] as number[][])
    manhole(wx(sx), wz(sy), y, (['rain', 'foul', 'power'] as const)[k]);
  for (const [sx, sy, y, r] of [[90.5, 288.4, 0.09, 0.62], [104.6, 275.6, 0.09, 0.98], [140, 268.6, 0.09, 1.49], [110, 373.2, 0.09, 1.57], [146, 373.4, 0.09, 1.57], [180, 374, 0.09, 1.54], [250, 266.1, 0.05, 1.57], [296, 265.4, 0.05, 1.57], [342, 264.6, 0.05, 1.57]]) gully(wx(sx), wz(sy), y, r + Math.PI / 2);

  const washes = [[409, 256, 5], [26, 337, 6], [206, 303, 5], [131, 311, 5], [299, 266, 5], [300, 298, 7]].map(([x, z, y]) => ({ x: x - 215, y, z: z - 330, kind: 2 as const })); // the same places as the soft lights in main.ts
  setLamps([...glowSpots, ...doorLights, ...washes]); // at night every pixel is lit by the lamps that stand near it
  hedge.build(root);
  root.add(b.build('props'));
  return { hedge, water, fountain: [fx, fz] as [number, number] };
}

/** The yellow deer on the lawn (film stills): smooth painted figures standing on the grass. The tall one has a thick upright neck, a curl on its head and a cape over
    broad legs tied by a hoop at the ground; the young one is slender with small ears; the third bends down to graze. Look along +x. */
function deer(b: Batch, x: number, z: number, ry: number, s: number, mat: THREE.Material, kind: 'tall' | 'young' | 'grazing') {
  const F = mat4(x, 0, z, ry, s, s, s), put = (g: THREE.BufferGeometry) => b.add(g, mat, F);
  if (kind === 'tall') {
    put(limb([[-0.62, 1.02, 0, 0.1, 0.1], [-0.5, 1.1, 0, 0.3, 0.2], [-0.15, 1.14, 0, 0.36, 0.22], [0.2, 1.13, 0, 0.33, 0.23], [0.46, 1.08, 0, 0.2, 0.2], [0.56, 1.04, 0, 0.05, 0.06]], 18)); // back
    put(limb([[0.18, 1.1, 0, 0.22, 0.27], [0.34, 1.4, 0, 0.15, 0.19], [0.38, 1.72, 0, 0.115, 0.14], [0.42, 1.98, 0, 0.11, 0.12], [0.5, 2.12, 0, 0.09, 0.1]], 14)); // neck
    put(limb([[0.34, 2.08, 0, 0.05, 0.06], [0.42, 2.12, 0, 0.13, 0.14], [0.56, 2.1, 0, 0.125, 0.12], [0.7, 2.03, 0, 0.07, 0.07], [0.77, 2.0, 0, 0.02, 0.02]], 14)); // head
    put(limb([[0.4, 2.2, 0, 0.05], [0.37, 2.32, 0, 0.045], [0.4, 2.43, 0, 0.055], [0.46, 2.45, 0, 0.02]], 10)); // curl
    for (const e of [-1, 1]) for (const k of [-1, 1]) { const c = k > 0 ? 0.32 : -0.42; // cape over the thigh, then the leg
      put(limb([[c * 0.7, 1.16, e * 0.12, 0.16, 0.26], [c, 1.02, e * 0.27, 0.12, 0.25], [c * 1.1, 0.82, e * 0.35, 0.05, 0.2], [c * 1.14, 0.74, e * 0.37, 0.02, 0.17]], 14)); put(limb([[c, 0.95, e * 0.24, 0.085, 0.15], [c * 1.02, 0.55, e * 0.27, 0.07, 0.11], [c * 1.06, 0.2, e * 0.29, 0.065, 0.11], [c * 1.1, 0.0, e * 0.3, 0.08, 0.15]], 12)); }
    for (const e of [-1, 1]) put(limb([[0.36, 0.1, e * 0.3, 0.03, 0.05], [0.14, 0.04, e * 0.31, 0.03, 0.045], [-0.2, 0.04, e * 0.31, 0.03, 0.045], [-0.46, 0.1, e * 0.3, 0.03, 0.05]], 8)); // hoop
    return;
  }
  const low = kind === 'grazing';
  put(limb([[-0.64, 0.98, 0, 0.05, 0.07], [-0.56, 1.03, 0, 0.16, 0.2], [-0.3, 1.04, 0, 0.18, 0.21], [0.02, low ? 1.03 : 1.0, 0, 0.16, 0.18], [0.3, low ? 0.98 : 1.03, 0, 0.17, 0.21], [0.48, low ? 0.88 : 1.1, 0, 0.12, 0.17]], 16)); // trunk
  if (low) { put(limb([[0.36, 0.98, 0, 0.13, 0.17], [0.62, 0.78, 0, 0.09, 0.12], [0.8, 0.48, 0, 0.07, 0.09], [0.88, 0.28, 0, 0.065, 0.08]], 12)); put(limb([[0.82, 0.32, 0, 0.05, 0.05], [0.9, 0.24, 0, 0.075, 0.085], [0.99, 0.13, 0, 0.05, 0.055], [1.04, 0.06, 0, 0.03, 0.03]], 12)); }
  else { put(limb([[0.34, 1.06, 0, 0.12, 0.17], [0.52, 1.28, 0, 0.085, 0.11], [0.68, 1.5, 0, 0.065, 0.085], [0.76, 1.62, 0, 0.06, 0.075]], 12)); put(limb([[0.66, 1.68, 0, 0.03, 0.04], [0.74, 1.68, 0, 0.075, 0.08], [0.86, 1.62, 0, 0.065, 0.07], [1.0, 1.52, 0, 0.04, 0.042], [1.08, 1.47, 0, 0.015, 0.016]], 12)); }
  const hx = low ? 0.82 : 0.7, hy = low ? 0.36 : 1.72;
  for (const e of [-1, 1]) {
    put(limb([[hx, hy, e * 0.045, 0.02], [hx - 0.04, hy + 0.08, e * 0.09, 0.022, 0.045], [hx - 0.07, hy + 0.17, e * 0.13, 0.006]], 6, 3)); // ear
    put(limb([[0.36, 0.98, e * 0.1, 0.07, 0.11], [0.37, 0.7, e * 0.12, 0.055, 0.07], [0.38, 0.38, e * 0.12, 0.045, 0.052], [0.38 + e * 0.04, 0.08, e * 0.13, 0.045, 0.05], [0.4 + e * 0.04, 0, e * 0.13, 0.05, 0.06]], 10, 4));
    put(limb([[-0.44, 1.0, e * 0.1, 0.085, 0.16], [-0.5, 0.72, e * 0.13, 0.06, 0.09], [-0.6, 0.44, e * 0.13, 0.045, 0.055], [-0.62 - e * 0.04, 0.08, e * 0.14, 0.045, 0.05], [-0.6 - e * 0.04, 0, e * 0.14, 0.05, 0.06]], 10, 4));
  }
  put(limb([[-0.6, 1.08, 0, 0.045], [-0.69, 1.02, 0, 0.035, 0.045], [-0.72, 0.92, 0, 0.012]], 6, 3)); // tail
}

/**
 * 西大门 (opened Oct 2025): two white square towers with black vertical slats and an open
 * metal lantern frame on top, a white beam carrying "安徽省太和中学" in red, a retractable gate.
 */
export function buildWestGate(root: THREE.Group) {
  const b = new Batch();
  const M = bmats();
  const x = wx(48);
  const white = std({ map: T.facadeTile([240, 240, 236]).map, normalMap: T.facadeTile([240, 240, 236]).normal, roughness: 0.5, color: 0xffffff });
  const slat = std({ color: 0x1b1d20, roughness: 0.35, metalness: 0.5 });
  const frame = std({ color: 0x2a2c30, roughness: 0.4, metalness: 0.7 });
  const towers = [wz(323.5), wz(350.5)];
  const tw = 7, th = 12.5;
  for (const z of towers) {
    b.add(new THREE.BoxGeometry(tw, th, tw), white, mat4(x, th / 2, z), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(tw + 0.5, 0.4, tw + 0.5), white, mat4(x, th + 0.2, z));
    // black vertical slat windows on every face
    for (const [vx, vz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const k of [-1.9, -0.6, 0.6, 1.9]) {
        const F = mat4(x + vx * tw / 2 + (vx ? 0 : k), 1.3 + (th - 3.4) / 2, z + vz * tw / 2 + (vz ? 0 : k), Math.atan2(vx, vz)), hh = th - 3.4, part = (px: number, py: number, pz: number, pw: number, ph: number, pd: number, m: THREE.Material) => b.add(new THREE.BoxGeometry(pw, ph, pd), m, F.clone().multiply(mat4(px, py, pz)), { cast: false });
        part(0, 0, 0.01, 0.75, hh, 0.04, slat); for (const e of [-1, 1]) { part(e * 0.4, 0, 0.05, 0.05, hh + 0.1, 0.14, frame); part(0, e * (hh / 2 + 0.025), 0.05, 0.85, 0.05, 0.14, frame); }
        for (let q = -3; q <= 3; q++) part(q * 0.1, 0, 0.06, 0.026, hh, 0.07, slat); for (let q = 1; q < 6; q++) part(0, -hh / 2 + q * hh / 6, 0.035, 0.75, 0.04, 0.05, frame); // fins in a frame
      }
    }
    b.add(new THREE.BoxGeometry(tw + 0.16, 0.5, tw + 0.16), M.graniteDark, mat4(x, 0.25, z)); b.add(new THREE.BoxGeometry(tw + 0.1, 0.06, tw + 0.1), M.steel, mat4(x, 0.53, z), { cast: false }); b.add(new THREE.BoxGeometry(tw + 0.12, 0.08, tw + 0.12), M.steel, mat4(x, th - 0.6, z), { cast: false });
    for (const e of [-1, 1]) wallCamera(mat4(x + e * tw / 2, 4.6, z + (z < wz(337) ? 1 : -1) * (tw / 2 - 0.5), e * Math.PI / 2)); void near; void nm;
    // open lantern frame on top
    const fy = th + 0.4, fh = 3.0, fs = tw - 0.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new THREE.BoxGeometry(0.25, fh, 0.25), frame, mat4(x + sx * fs / 2, fy + fh / 2, z + sz * fs / 2));
    for (const sz of [-1, 1]) { b.add(new THREE.BoxGeometry(fs, 0.25, 0.25), frame, mat4(x, fy + fh, z + sz * fs / 2)); b.add(new THREE.BoxGeometry(0.25, 0.25, fs), frame, mat4(x + sz * fs / 2, fy + fh, z)); }
    for (let k = -fs / 2 + 0.5; k < fs / 2; k += 0.5) for (const sz of [-1, 1]) b.add(new THREE.BoxGeometry(0.06, fh, 0.06), frame, mat4(x + k, fy + fh / 2, z + sz * fs / 2), { cast: false });
  }
  // spanning beam with the school name on both faces
  const span = towers[1] - towers[0] - tw, zc = (towers[0] + towers[1]) / 2;
  const beamY = 6.8, beamH = 2.6, beamD = 5.2;
  b.add(new THREE.BoxGeometry(beamD, beamH, span + 0.4), white, mat4(x, beamY + beamH / 2, zc), { uv: 'box', uvScale: 1 });
  b.add(new THREE.BoxGeometry(beamD + 0.4, 0.3, span + 0.4), M.tileWhite, mat4(x, beamY + beamH + 0.15, zc));
  // 顾明远 wrote the name for the new gate; his hand is not published as a typeface, so an open brush script stands in for it.
  // Solid letters: enamelled red faces, standing on short pins clear of the wall so that they throw a shadow
  const nameMat = std({ color: 0x8c1712, roughness: 0.5, metalness: 0.1, emissive: 0xff2a1a, emissiveIntensity: 0, snow: 0 }); withNightEmissive(nameMat, 0.9);
  const step = (span - 3.4) / 7, name = letters('安徽省太和中学', 1.95, step, 0.09);
  for (const sd of [-1, 1]) for (const g of name) b.add(g, nameMat, mat4(x + sd * (beamD / 2 + 0.05), beamY + beamH / 2, zc, sd * Math.PI / 2));
  const dl = std({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 0, snow: 0 });
  withNightEmissive(dl, 4);
  for (let k = -span / 2 + 1.5; k <= span / 2 - 1.5; k += 2.5) b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12), dl, mat4(x, beamY - 0.03, zc + k), { cast: false });
  // retractable gate, guard booth, barrier posts
  pictured.push({ x: x + 0.6, z: zc - span / 2 + 4.4, w: 1.5, h: 2.1, d: 9.6 }, { x: wx(87), z: wz(325), w: 13, h: 3, d: 13 });
  foldGate(b.add.bind(b), mat4(x + 0.6, 0.03, zc - span / 2 + 0.9, -Math.PI / 2), 7.6, std({ color: 0x25282b, roughness: 0.45, metalness: 0.6 }), slat, true); // black with pointed posts (drone film 2025)
  // open white frames stepping outward from each tower, over the pedestrian openings
  for (const [z, sd] of [[towers[0], -1], [towers[1], 1]]) {
    const e = z + sd * tw / 2;
    b.add(new THREE.BoxGeometry(3.4, 7.4, 1.3), white, mat4(x, 3.7, e + sd * 4.35), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(3.4, 1.3, 5.0), white, mat4(x, 6.75, e + sd * 2.5), { uv: 'box', uvScale: 1 });
    b.add(new THREE.BoxGeometry(3.8, 0.25, 5.4), white, mat4(x, 7.5, e + sd * 2.5));
    for (let k = 0.5; k < 3.7; k += 0.32) b.add(new THREE.BoxGeometry(0.06, 1.7, 0.06), frame, mat4(x, 0.85, e + sd * k), { cast: false });
    for (const y of [0.25, 1.65]) b.add(new THREE.BoxGeometry(0.07, 0.07, 3.6), frame, mat4(x, y, e + sd * 1.9), { cast: false });
  }
  root.add(b.build('westgate'));
}

/** Additive ground glow pools under every lamp (visible at dusk/night). */
export function buildGlowPools(root: THREE.Group) {
  const spots = glowSpots;
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: T.glow(), color: 0xffcf8a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: true, polygonOffset: true, polygonOffsetFactor: -4 });
  const inst = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((s, i) => { m.makeScale(s.r * 2, 1, s.r * 2).setPosition(s.x, 0.25, s.z); inst.setMatrixAt(i, m); });
  inst.renderOrder = 2;
  inst.frustumCulled = false;
  root.add(inst);
  return (night: number) => { mat.opacity = Math.pow(night, 1.3) * 0.55; inst.visible = night > 0.02; };
}

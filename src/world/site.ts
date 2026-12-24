import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { pavers, patch, laidSlabs, weatherFloor } from './teachmats';
import { std, phys, withNightEmissive, globalUniforms } from '../core/materials';
import { T, canvas, toTex, textTexture, CALLI } from '../core/textures';
import { CAMPUS_POLY, TRACK, OX, OY, wx, wz } from './layout';
import { bmats } from './buildings';
import { lakeHole, shorePoints } from './lake';
import { leafSun } from './trees';
import { near, nm } from './closeup';

/* Ground: streets, campus paving, lawns, paths, walls and the new sports ground. */

type Pt = [number, number];
const toShape = (poly: Pt[]) => {
  const s = new THREE.Shape();
  poly.forEach(([x, y], i) => (i ? s.lineTo(wx(x), -wz(y)) : s.moveTo(wx(x), -wz(y))));
  s.closePath();
  return s;
};
const circleShape = (sx: number, sy: number, r: number) => { const s = new THREE.Shape(); s.absarc(wx(sx), -wz(sy), r, 0, Math.PI * 2, false); return s; };

/** Flat polygon at height y (survey coords). */
function flat(b: Batch, shape: THREE.Shape, mat: THREE.Material, y: number, uvScale = 2.4) {
  const g = new THREE.ShapeGeometry(shape, 12).rotateX(-Math.PI / 2);
  b.add(g, mat, mat4(0, y, 0), { uv: 'box', uvScale, cast: false });
}
/** Raised slab (lawn with kerb, planter) of thickness h. */
function slab(b: Batch, shape: THREE.Shape, mat: THREE.Material, h: number, uvScale = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 16 }).rotateX(-Math.PI / 2);
  b.add(g, mat, mat4(0, 0, 0), { uv: 'box', uvScale, cast: false });
}
/** Strip of width w along a survey-coord polyline. */
/** walked-on stretches: from, to, half width (world metres) */
const PAVED: [number, number, number, number, number][] = [];
const paved = (x: number, z: number) => PAVED.some(([ax, az, bx, bz, r]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) < r; });
function strip(b: Batch, pts: Pt[], w: number, mat: THREE.Material, y: number, h = 0.1, uvScale = 2.4, opt: { dash?: THREE.Material; edge?: THREE.Material; rim?: THREE.Material } = {}) {
  const last = pts.length - 2, R = 0.16;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const ax = wx(x0), az = wz(y0), bx = wx(x1), bz = wz(y1);
    const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
    PAVED.push([ax, az, bx, bz, w / 2 + 0.06]);
    b.add(new THREE.BoxGeometry(w, h, len + w * 0.5), mat, mat4((ax + bx) / 2, y - h / 2, (az + bz) / 2, ry), { uv: 'box', uvScale, cast: false });
    // round joint
    if (i > 0) b.add(new THREE.CylinderGeometry(w / 2, w / 2, h, 20), mat, mat4(ax, y - h / 2 + 0.001, az), { uv: 'box', uvScale, cast: false });
    if (opt.dash) for (let s = 2; s < len - 2; s += 7) {
      b.add(new THREE.BoxGeometry(0.15, 0.02, 3.5), opt.dash, mat4(ax + (bx - ax) * s / len, y + 0.005, az + (bz - az) * s / len, ry), { cast: false });
    }
    if (opt.rim) { // flush kerb stones along both sides and across the ends
      const F = mat4((ax + bx) / 2, 0, (az + bz) / 2, ry), up = y + 0.014; for (const e of [-1, 1]) b.add(new THREE.BoxGeometry(R, 0.2, len + 0.02), opt.rim, F.clone().multiply(mat4(e * (w / 2 + R / 2), up - 0.1, 0)), { uv: 'box', uvScale: 2, cast: false });
      const f = w * 0.25; for (const [on, e] of [[i === 0, -1], [i === last, 1]] as [boolean, number][]) if (on) { b.add(new THREE.BoxGeometry(w + 2 * R, 0.2, 0.3), opt.rim, F.clone().multiply(mat4(0, up - 0.1, e * (len / 2 + f + 0.15))), { uv: 'box', uvScale: 2, cast: false }); for (const q of [-1, 1]) b.add(new THREE.BoxGeometry(R, 0.2, f + 0.02), opt.rim, F.clone().multiply(mat4(q * (w / 2 + R / 2), up - 0.1, e * (len / 2 + f / 2))), { uv: 'box', uvScale: 2, cast: false }); }
      if (i > 0) b.add(new THREE.CylinderGeometry(w / 2 + R, w / 2 + R, 0.2, 28), opt.rim, mat4(ax, y - 0.103, az), { uv: 'box', uvScale: 2, cast: false });
      for (let k = -len / 2 + 0.5; k < len / 2; k += 1) for (const e of [-1, 1]) near.box(nm().joint, F.clone().multiply(mat4(e * (w / 2 + R / 2), up + 0.001, k)), R, 0.004, 0.012);
    }
    if (opt.edge) for (const sd of [-1, 1]) {
      const nx = Math.cos(ry) * sd * (w / 2 - 0.4), nz = -Math.sin(ry) * sd * (w / 2 - 0.4);
      b.add(new THREE.BoxGeometry(0.15, 0.02, len), opt.edge, mat4((ax + bx) / 2 + nx, y + 0.005, (az + bz) / 2 + nz, ry), { cast: false });
    }
  }
}

export function buildSite(root: THREE.Group, season: () => string) {
  const b = new Batch();
  const M = bmats();
  const asphalt = patch(std({ map: T.asphalt().map, normalMap: T.asphalt().normal, roughness: 0.9, normalScale: new THREE.Vector2(0.8, 0.8) }), 'floor', weatherFloor);
  const paveGrey = patch(std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, roughness: 0.78 }), 'slabs', laidSlabs);
  const paveWarm = patch(std({ map: T.paving('warm').map, normalMap: T.paving('warm').normal, roughness: 0.74 }), 'slabs', laidSlabs);
  const paveDark = patch(std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, color: 0x9a9a98, roughness: 0.7 }), 'slabs', laidSlabs);
  const sidewalk = patch(std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, color: 0xc7c2b8, roughness: 0.8 }), 'slabs', laidSlabs);
  const curb = std({ color: 0xb9b6ae, roughness: 0.7, map: T.concrete().map });
  const paint = std({ color: 0xe9e6da, roughness: 0.6 });
  const yellow = std({ color: 0xe0b42a, roughness: 0.6 });
  const g0 = T.grass(season());
  const lawnMat = std({ map: g0.map, normalMap: g0.normal, roughness: 0.95, envMapIntensity: 0.4 });
  const soil = std({ color: 0x5a4a38, roughness: 1 });

  // city ground
  const cg = std({ map: T.concrete().map, color: 0x8e8b84, roughness: 0.95 });
  (cg.map as THREE.Texture) = (cg.map as THREE.Texture).clone(); (cg.map as THREE.Texture).repeat.set(1, 1); (cg.map as THREE.Texture).needsUpdate = true;
  const gs = new THREE.Shape(); gs.moveTo(-3000, -3000); gs.lineTo(3000, -3000); gs.lineTo(3000, 3000); gs.lineTo(-3000, 3000); gs.closePath();
  gs.holes.push(lakeHole());
  const gg = new THREE.ShapeGeometry(gs, 4).rotateX(-Math.PI / 2);
  { const p = gg.attributes.position, u = gg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 4, p.getZ(i) / 4); }
  const cityGround = new THREE.Mesh(gg, cg);
  cityGround.position.y = -0.08; cityGround.receiveShadow = true; root.add(cityGround);

  /* ------------------------ streets ------------------------ */
  // 国泰路: wide N–S arterial with planted median
  b.add(new THREE.BoxGeometry(22, 0.1, 1400), asphalt, mat4(wx(14), -0.04, wz(230)), { uv: 'box', uvScale: 4, cast: false });
  b.add(new THREE.BoxGeometry(1.6, 0.25, 1400), curb, mat4(wx(14), 0.0, wz(230)), { uv: 'box', uvScale: 2, cast: false });
  b.add(new THREE.BoxGeometry(1.2, 0.24, 1400), std({ map: g0.map, normalMap: g0.normal, color: 0xb4ab94, roughness: 0.95, envMapIntensity: 0.4 }), mat4(wx(14), 0.01, wz(230)), { uv: 'box', uvScale: 6, cast: false }); // dusty turf between the median's trees, a hair above the kerb
  for (const lx of [8.5, 19.5]) for (let y = -460; y < 920; y += 9) b.add(new THREE.BoxGeometry(0.15, 0.02, 4.5), paint, mat4(wx(lx), 0.015, wz(y)), { cast: false });
  for (const lx of [3.6, 24.4]) b.add(new THREE.BoxGeometry(0.15, 0.02, 1400), paint, mat4(wx(lx), 0.015, wz(230)), { cast: false });
  for (const [x0, x1] of [[-6, 3], [25, 30]]) b.add(new THREE.BoxGeometry(x1 - x0, 0.2, 1400), sidewalk, mat4(wx((x0 + x1) / 2), 0.0, wz(230)), { uv: 'box', uvScale: 2.4, cast: false });
  for (const [y0, y1] of [[-470, 53], [67, 293], [307, 930]]) b.add(new THREE.BoxGeometry(4.6, 0.2, y1 - y0), sidewalk, mat4(wx(-8.2), -0.004, wz((y0 + y1) / 2)), { uv: 'box', uvScale: 2.4, cast: false }); // forecourt of the shops across the road
  flat(b, toShape([[416, -210], [417, 60], [413, 200], [408.9, 262], [407.8, 324], [423, 324], [423, -210]]), sidewalk, 0.012, 2.4); // and of those along 观音堂街
  // zebra crossings at the west gate and the north cross street
  for (const zy of [337]) for (let i = 0; i < 12; i++) b.add(new THREE.BoxGeometry(0.55, 0.03, 4.5), paint, mat4(wx(5.5 + i * 1.6), 0.02, wz(zy)), { cast: false });

  // 观音堂街 (east) bending south-west, lanes, cross streets
  const road = (pts: Pt[], w: number, yl = true) => {
    strip(b, pts, w, asphalt, 0.04, 0.1, 4, { dash: yl ? yellow : paint });
    strip(b, pts, w + 5, sidewalk, 0.02, 0.18, 2.4);
  };
  road([[413, -400], [410, 60], [406, 200], [402, 262], [401, 328], [368, 352], [363, 440], [356, 520], [350, 760]], 9);
  road([[24, 160], [156, 160]], 6, false);
  road([[156, -400], [156, 160]], 7, false);
  road([[24, 409], [180, 427], [356, 445], [700, 474]], 7, false);
  road([[406, 200], [800, 200]], 9, false);
  road([[411, 40], [800, 40]], 9, false);
  road([[-6, 300], [-500, 300]], 10, false);
  road([[-6, 60], [-500, 60]], 9, false);

  /* ------------------------ campus base ------------------------ */
  const base = toShape(CAMPUS_POLY);
  base.holes.push(lakeHole());
  flat(b, base, paveGrey, 0.03);

  // west gate forecourt with the yellow diamond grid
  flat(b, toShape([[25, 312], [46, 312], [46, 363], [25, 363]]), paveDark, 0.035);
  const diag = (x0: number, y0: number, x1: number, y1: number, step: number) => {
    const w = x1 - x0, h = y1 - y0;
    for (const s of [1, -1]) for (let k = -h; k < w + h; k += step) {
      // line x = x0 + k + s*t for t in y range, clipped
      const pts: Pt[] = [];
      for (let t = 0; t <= h; t += 0.25) { const x = s > 0 ? x0 + k + t : x0 + k - t + h; if (x >= x0 && x <= x1) pts.push([x, y0 + t]); }
      if (pts.length < 2) continue;
      const [a, c] = [pts[0], pts[pts.length - 1]];
      const ax = wx(a[0]), az = wz(a[1]), cx = wx(c[0]), cz = wz(c[1]);
      const len = Math.hypot(cx - ax, cz - az);
      b.add(new THREE.BoxGeometry(0.22, 0.02, len), yellow, mat4((ax + cx) / 2, 0.05, (az + cz) / 2, Math.atan2(cx - ax, cz - az)), { cast: false });
    }
    for (const [ax, ay, cx, cy] of [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]]) {
      const len = Math.hypot(cx - ax, cy - ay);
      b.add(new THREE.BoxGeometry(ax === cx ? 0.25 : len, 0.02, ax === cx ? len : 0.25), yellow, mat4(wx((ax + cx) / 2), 0.05, wz((ay + cy) / 2)), { cast: false });
    }
  };
  diag(27, 314, 45, 361, 2.6);
  // east gate forecourt (yellow grid as photographed)
  flat(b, toShape([[372, 255], [380, 255], [380, 247.6], [391.5, 247], [398.6, 242.4], [399.2, 242.4], [399.2, 268], [396, 268], [396, 267], [372, 267]]), paveDark, 0.05, 2.4);
  diag(392.5, 247, 398.5, 266, 2.4);

  // plazas and concrete lanes
  flat(b, toShape([[202, 326], [272, 326], [330, 326], [372, 327.5], [340, 332], [308, 347], [359, 354], [355, 366], [292, 360], [214, 352], [202, 352]]), pavers('plaza'), 0.045, 4.8); // 集会广场
  flat(b, toShape([[202, 340], [226, 340], [222, 424], [202, 421]]), paveDark, 0.04, 2.4);             // N–S road west of the new block
  flat(b, toShape([[152, 260], [222, 260], [222, 271], [152, 271.5]]), paveDark, 0.05, 2.4);           // 综合楼 forecourt
  flat(b, toShape([[221, 256.5], [372, 256.5], [372, 267], [221, 270]]), paveDark, 0.05, 2.4);         // north lane
  flat(b, toShape([[219, 270], [223.5, 270], [223.5, 327], [219, 327]]), paveGrey, 0.05, 2.4);         // walk west of 科技楼
  flat(b, toShape([[226, 353], [358, 362], [349, 434], [222.5, 423]]), paveGrey, 0.036, 2.4);            // around the new block
  flat(b, toShape([[131, 392], [212, 397], [212, 414], [128, 409]]), paveDark, 0.045, 2.4);            // south yard
  flat(b, toShape([[54, 312], [84, 312], [81, 326], [81, 336], [88, 362], [54, 363]]), paveWarm, 0.045, 2.4); // terrace inside the west gate

  // lawns (raised in granite kerbs)
  const lakeLawn = toShape([[95, 296], [100, 287], [108, 278.5], [150, 276.5], [200, 275], [201, 288], [193, 296], [191, 306], [197, 316], [203, 322], [203, 329], [201, 338], [169, 338], [167.5, 351], [160, 363], [140, 366.5], [112, 365.5], [96, 357], [94, 334], [94, 316]]);
  lakeLawn.holes.push(lakeHole());
  slab(b, lakeLawn, lawnMat, 0.14);
  const lawns: Pt[][] = [
    [[84.5, 275], [95, 276.5], [85, 293]],                                                     // triangle by the west drive
    [[170, 342], [201, 342], [201, 365.5], [165, 365.5]],                                      // field east of the lake
    [[210, 290], [217.5, 276], [217.5, 326], [212, 326], [212, 318]],                          // strip between fountain and 科技楼
    [[324, 249], [380, 249], [380, 255], [324, 255]],                                          // trees beside the lane, east of 花戏楼
  ];
  for (const l of lawns) slab(b, toShape(l), lawnMat, 0.14);
  // round flower bed by the west gate road
  // (drone film 2025): thin white kerb, clipped hedge, bare earth, one round-headed shrub in the middle
  b.add(new THREE.CylinderGeometry(6.3, 6.32, 0.2, 72), std({ color: 0xc9c8c2, roughness: 0.75 }), mat4(wx(87), 0.1, wz(325)), { uv: 'box', uvScale: 2, cast: false });
  slab(b, circleShape(87, 325, 6.1), std({ map: T.grass(season()).map, normalMap: T.grass(season()).normal, color: 0x8c7a66, roughness: 1 }), 0.215, 2);

  /* ------------------------ paths ------------------------ */
  // asphalt drives with a yellow centre line: north branch to 综合楼, south branch past the lake to the plaza
  strip(b, [[81, 318], [84.5, 306], [91, 293], [100, 281.5], [112, 273.5], [152, 270.5]], 6, asphalt, 0.09, 0.1, 4, { dash: yellow, rim: curb });
  strip(b, [[78, 352], [88, 364.5], [104, 370.5], [160, 370.8], [214, 372.5]], 6, asphalt, 0.09, 0.1, 4, { dash: yellow, rim: curb });
  // lakeside promenade (outside the willow ring)
  const sp = shorePoints(2.5, 5.2).map(p => [p.x + OX, p.y + OY] as Pt);
  const loop: Pt[] = sp.filter(([x, y]) => !(x > 142 && y > 320) && !(y > 355));
  for (let i = 0; i < loop.length - 1; i++) {
    const a = loop[i], c = loop[i + 1];
    if (Math.hypot(a[0] - c[0], a[1] - c[1]) < 6) strip(b, [a, c], 2.0, paveWarm, 0.2, 0.1);
  }
  // park & fountain paths
  slab(b, circleShape(206, 303, 14), paveWarm, 0.18, 2.4); PAVED.push([wx(206), wz(303), wx(206), wz(303), 14.3]);
  strip(b, [[206, 292], [204.5, 280], [203.5, 270]], 5, paveWarm, 0.19);
  strip(b, [[207.5, 314], [208, 328]], 4.5, paveWarm, 0.19);
  strip(b, [[194, 307], [180, 313.5], [159, 317.3]], 5, paveWarm, 0.19);
  strip(b, [[112, 322.1], [102, 322.5], [92.5, 324]], 4, paveWarm, 0.19);
  strip(b, [[194, 298], [178, 291], [160, 286], [146, 294]], 2.2, paveWarm, 0.2);
  strip(b, [[176, 290.4], [172, 280], [171, 271]], 2.2, paveWarm, 0.2);
  strip(b, [[166.5, 318], [172, 328], [184, 334], [203, 333]], 2.4, paveWarm, 0.2);

  // grass grows everywhere on the lawns but on the paths
  const grass = grassTufts([lakeLawn, ...lawns.map(toShape)], 0.14, (localStorage.getItem('taihe.quality') ?? 'high') === 'high' ? 7 : 3);
  root.add(grass);
  // fountain basin is in props; flag platform
  /* ------------------------ walls & fences ------------------------ */
  const wallMat = std({ map: T.greyBrick().map, normalMap: T.greyBrick().normal, color: 0xd8d4cc, roughness: 0.9 });
  const iron = std({ color: 0x1d1f22, roughness: 0.45, metalness: 0.7, snow: 0.3 });
  const wallRun = (a: Pt, c: Pt) => {
    const x0 = wx(a[0]), z0 = wz(a[1]), x1 = wx(c[0]), z1 = wz(c[1]);
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.5) return;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = Math.atan2(x1 - x0, z1 - z0);
    b.add(new THREE.BoxGeometry(0.4, 0.7, len), wallMat, mat4(cx, 0.35, cz, ry), { uv: 'box', uvScale: 1.2 });
    b.add(new THREE.BoxGeometry(0.07, 0.07, len), iron, mat4(cx, 2.2, cz, ry));
    b.add(new THREE.BoxGeometry(0.07, 0.07, len), iron, mat4(cx, 0.85, cz, ry));
    for (let s = 0; s <= len; s += 0.22) b.add(new THREE.BoxGeometry(0.03, 1.6, 0.03), iron, mat4(x0 + (x1 - x0) * s / len, 1.5, z0 + (z1 - z0) * s / len), { cast: false });
    for (let s = 0; s <= len; s += 4) b.add(new THREE.BoxGeometry(0.5, 2.5, 0.5), wallMat, mat4(x0 + (x1 - x0) * s / len, 1.25, z0 + (z1 - z0) * s / len), { uv: 'box', uvScale: 1.2 });
  };
  wallRun([36, 264], [36, 312]); wallRun([36, 363], [36, 398]);
  wallRun([39, 405], [165.8, 420.6]); wallRun([194.4, 424.1], [210, 426]); // 南院平房 stands on the line and closes it with its own back wall
  wallRun([210, 426], [341, 437]);
  wallRun([341, 437], [352, 436]); wallRun([352, 436], [359, 354]); wallRun([359, 354], [308, 347]);
  wallRun([308, 347], [340, 332]); wallRun([340, 332], [372, 327]); wallRun([372, 327], [392, 332]); wallRun([392, 332], [397.5, 324]); wallRun([397.5, 324], [397.5, 285]);
  wallRun([114, 253.5], [150, 253.5]); wallRun([222, 255.5], [266, 255.5]); wallRun([324, 248], [382, 248]);

  root.add(b.build('site'));
  /** trees that stand in the paving get a kerbed square of earth */
  const green = [lakeLawn, ...lawns.map(toShape)].map(s => s.getPoints(12)), inside = (p: THREE.Vector2[], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > y) !== (p[j].y > y) && x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c; return c; };
  const ground = toShape(CAMPUS_POLY).getPoints();
  const pits = (trees: { x: number; z: number; sp: string }[]) => {
    const q = new Batch(); for (const t of trees) { const street = t.sp === 'plane' && t.x < wx(33) && t.x > wx(22); if (!(street || inside(ground, t.x, -t.z)) || green.some(g => inside(g, t.x, -t.z)) || (t.x > wx(222) && t.z > wz(350)) || Math.hypot(t.x - wx(87), t.z - wz(325)) < 7) continue; const h = t.sp === 'osmanthus' ? 0.55 : 0.75, F = mat4(t.x, 0, t.z);
      q.add(new THREE.BoxGeometry(2 * h, 0.12, 2 * h), soil, F.clone().multiply(mat4(0, 0.03, 0)), { cast: false }); for (const e of [-1, 1]) { q.add(new THREE.BoxGeometry(2 * h + 0.24, 0.24, 0.12), curb, F.clone().multiply(mat4(0, 0.06, e * (h + 0.06))), { uv: 'box', uvScale: 2, cast: false }); q.add(new THREE.BoxGeometry(0.12, 0.24, 2 * h), curb, F.clone().multiply(mat4(e * (h + 0.06), 0.06, 0)), { uv: 'box', uvScale: 2, cast: false }); }
      for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / 26) * h * 0.95; near.ball(i % 3 ? nm().joint : curb, F.clone().multiply(mat4(Math.cos(a) * r, 0.09, Math.sin(a) * r, a)), 0.05 + 0.03 * (i % 4), 0.03, 0.05 + 0.02 * (i % 3)); } }
    root.add(q.build('pits')); };
  return { lawnMat, grass, pits };
}

/* ----------------------------- sports ground (north, 2025) ----------------------------- */

function trackLinesTexture() {
  const W = 256, H = 512;
  const { c, g } = canvas(W, H);
  const rub = T.rubber().map.image as HTMLCanvasElement;
  for (let y = 0; y < H; y += 256) for (let x = 0; x < W; x += 256) g.drawImage(rub, x, y);
  g.fillStyle = '#f4f2ea';
  const lanes = TRACK.lanes, total = lanes * TRACK.laneW + 0.6;
  for (let i = 0; i <= lanes; i++) { const v = (0.3 + i * TRACK.laneW) / total; g.fillRect(0, v * H - 2, W, 4); }
  return toTex(c);
}

export function buildSports(root: THREE.Group) {
  const b = new Batch();
  const { straight: L, r: R, lanes, laneW } = TRACK;
  const width = lanes * laneW + 0.6;
  const perim = 2 * L + 2 * Math.PI * R;
  const trackMat = std({ map: trackLinesTexture(), normalMap: T.rubber().normal, roughness: 0.85, normalScale: new THREE.Vector2(0.6, 0.6) });
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const N = 240;
  const pt = (s: number, off: number) => {
    const half = L / 2;
    let x: number, z: number;
    if (s < L) { x = -half + s; z = R + off; }
    else if (s < L + Math.PI * R) { const a = (s - L) / R; x = half + Math.sin(a) * (R + off); z = Math.cos(a) * (R + off); }
    else if (s < 2 * L + Math.PI * R) { const t = s - L - Math.PI * R; x = half - t; z = -(R + off); }
    else { const a = (s - 2 * L - Math.PI * R) / R; x = -half - Math.sin(a) * (R + off); z = -Math.cos(a) * (R + off); }
    return [x, z];
  };
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * perim;
    for (let j = 0; j <= 1; j++) { const [x, z] = pt(s, j * width); pos.push(x, 0, z); uv.push(s / 8, j); }
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  tg.setIndex(idx); tg.computeVertexNormals();
  if (tg.attributes.normal.getY(0) < 0) { (tg.index!.array as Uint16Array).reverse(); tg.computeVertexNormals(); }
  b.add(tg, trackMat, mat4(0, 0.1, 0), { receive: true, cast: false });
  const outerR = R + width;
  // rubber apron squared off + green verge
  const apron = std({ map: T.rubber().map, roughness: 0.9, color: 0xdddddd });
  // slab outline from the satellite tile: round at the north (+x local), square at the south
  const ao = outerR + 1.5, as = new THREE.Shape();
  as.moveTo(-L / 2 - ao, -ao); as.lineTo(L / 2, -ao); as.absarc(L / 2, 0, ao, -Math.PI / 2, Math.PI / 2, false); as.lineTo(-L / 2 - ao, ao); as.closePath();
  b.add(new THREE.ExtrudeGeometry(as, { depth: 0.1, bevelEnabled: false, curveSegments: 48 }).rotateX(-Math.PI / 2), apron, mat4(0, -0.05, 0), { uv: 'box', uvScale: 2, cast: false });
  const turfMat = std({ map: T.turf().map, normalMap: T.turf().normal, roughness: 0.95 });
  const shape = new THREE.Shape();
  shape.moveTo(-L / 2, -R); shape.lineTo(L / 2, -R);
  shape.absarc(L / 2, 0, R, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-L / 2, R);
  shape.absarc(-L / 2, 0, R, Math.PI / 2, Math.PI * 1.5, false);
  const sg = new THREE.ShapeGeometry(shape, 48); sg.rotateX(-Math.PI / 2);
  b.add(sg, turfMat, mat4(0, 0.11, 0), { uv: 'box', uvScale: [10, 10], cast: false });
  const white = std({ color: 0xf4f4ee, roughness: 0.7 });
  const PW = 84, PD = 48, lw = 0.12;
  const netMat = (() => { const { c, g } = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64); const t = toTex(c); return std({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.8, snow: 0 }); })();
  const line = (x: number, z: number, w: number, d: number) => b.add(new THREE.BoxGeometry(w, 0.02, d), white, mat4(x, 0.125, z), { cast: false });
  line(0, -PD / 2, PW, lw); line(0, PD / 2, PW, lw); line(-PW / 2, 0, lw, PD); line(PW / 2, 0, lw, PD); line(0, 0, lw, PD);
  for (const s of [-1, 1]) {
    line(s * (PW / 2 - 13), 0, lw, 30); line(s * (PW / 2 - 6.5), -15, 13, lw); line(s * (PW / 2 - 6.5), 15, 13, lw);
    const gx = s * (PW / 2 + 0.05), rod = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.06) => { const A = new THREE.Vector3(x0, y0, z0), B = new THREE.Vector3(x1, y1, z1), l = A.distanceTo(B); b.add(new THREE.CylinderGeometry(r, r, l, 12), white, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()), new THREE.Vector3(1, 1, 1))); };
    for (const gz of [-3.72, 3.72]) { rod(gx, 0.11, gz, gx, 2.61, gz); rod(gx, 2.55, gz, gx + s * 0.85, 2.5, gz, 0.028); rod(gx + s * 0.85, 2.5, gz, gx + s * 2.0, 0.14, gz, 0.028); rod(gx, 0.14, gz, gx + s * 2.0, 0.14, gz, 0.028); b.add(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 8), std({ color: 0xe8c22a, roughness: 0.5 }), mat4(s * PW / 2, 0.86, Math.sign(gz) * PD / 2), { cast: false }); b.add(new THREE.PlaneGeometry(0.42, 0.3), std({ color: 0xd8281e, roughness: 0.8, side: THREE.DoubleSide, snow: 0 }), mat4(s * PW / 2 + 0.21, 1.44, Math.sign(gz) * PD / 2), { cast: false }); }
    rod(gx, 2.55, -3.72, gx, 2.55, 3.72); rod(gx + s * 0.85, 2.5, -3.72, gx + s * 0.85, 2.5, 3.72, 0.022); rod(gx + s * 2.0, 0.14, -3.72, gx + s * 2.0, 0.14, 3.72, 0.028);
    { // knotted net: roof, sloping back, two sides
      const pos: number[] = [], uv: number[] = [], quad = (q: number[][], w: number, h: number) => { const U = [[0, 0], [w, 0], [w, h], [0, h]]; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i]); uv.push(U[i][0] / 0.12, U[i][1] / 0.12); } }, x1 = gx + s * 0.85, x2 = gx + s * 2.0, z = 3.7;
      quad([[gx, 2.54, -z], [gx, 2.54, z], [x1, 2.49, z], [x1, 2.49, -z]], 7.4, 0.85); quad([[x1, 2.49, -z], [x1, 2.49, z], [x2, 0.14, z], [x2, 0.14, -z]], 7.4, 2.62); for (const e of [-z, z]) { quad([[gx, 0.14, e], [x1, 0.14, e], [x1, 2.49, e], [gx, 2.54, e]], 0.85, 2.4); quad([[x1, 0.14, e], [x2, 0.14, e], [x2, 0.14, e], [x1, 2.49, e]], 1.15, 2.4); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); b.add(g, netMat, mat4(), { cast: false }); }
  }
  const ring = new THREE.RingGeometry(9.15 - lw / 2, 9.15 + lw / 2, 64); ring.rotateX(-Math.PI / 2);
  b.add(ring, white, mat4(0, 0.127, 0), { cast: false });

  // grandstand with canopy on the local north side (→ west after rotation)
  const M = bmats();
  // long stand down the whole west side: 108 m of terraces in front of a two-storey range
  const SL = 108, SX = -8, sz = -outerR - 5;
  const seatMat = std({ color: 0xb3241b, roughness: 0.55 });
  for (let i = 0; i < 11; i++) {
    const h = 0.9 + 0.42 * (i + 1);
    b.add(new THREE.BoxGeometry(SL, h, 0.85), M.concrete, mat4(SX, h / 2, sz + 1.6 - i * 0.85), { uv: 'box', uvScale: 2 });
    for (let k = -SL / 2 + 1; k <= SL / 2 - 1; k += 0.6) if (Math.abs(((k + 54) % 18) - 9) > 0.7) b.add(new THREE.BoxGeometry(0.45, 0.35, 0.4), seatMat, mat4(SX + k, h + 0.17, sz + 1.5 - i * 0.85), { cast: false });
  }
  const bz = sz - 13.5;
  b.add(new THREE.BoxGeometry(SL, 7.2, 10), M.tileWhite, mat4(SX, 3.6, bz), { uv: 'box', uvScale: 1 });
  b.add(new THREE.BoxGeometry(SL + 0.6, 0.5, 10.6), M.tileMid, mat4(SX, 7.4, bz), { uv: 'box', uvScale: 1 });
  for (let k = -SL / 2 + 3; k < SL / 2 - 1; k += 4.5) for (const y of [1.9, 5.2]) b.add(new THREE.BoxGeometry(2.6, 1.7, 0.12), M.darkGlass, mat4(SX + k, y, bz - 5.03), { cast: false });
  const canopy = std({ color: 0xf0f0ee, roughness: 0.4, metalness: 0.3 });
  b.add(new THREE.BoxGeometry(52, 0.3, 11), canopy, mat4(SX, 10.6, sz - 4.2, 0, 1, 1, 1, -0.08));
  for (const k of [-24, -12, 0, 12, 24]) b.add(new THREE.CylinderGeometry(0.22, 0.22, 10.4, 12), M.steel, mat4(SX + k, 5.2, sz - 8.2));
  const standSign = textTexture('求真 务实 奋进', { w: 1024, h: 128, color: '#c0261c', font: CALLI });
  b.add(new THREE.PlaneGeometry(18, 2.2), std({ map: standSign, transparent: true, alphaTest: 0.3, snow: 0 }), mat4(SX, 11.9, sz + 1.2, 0, 1, 1, 1, -0.08), { cast: false });
  // flag pole
  b.add(new THREE.CylinderGeometry(2.6, 3.0, 0.8, 32), M.granite, mat4(53, 0.4, sz), { uv: 'box', uvScale: 2.4 });
  b.add(new THREE.CylinderGeometry(0.09, 0.14, 16, 12), M.steel, mat4(53, 8.8, sz));
  // floodlights
  const lampMat = std({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0, roughness: 0.3 });
  withNightEmissive(lampMat, 6);
  for (const [lx, lz] of [[-L / 2 - 8, -outerR - 25.5], [L / 2 + 8, -outerR - 25.5], [-L / 2 - 8, outerR + 5], [L / 2 + 8, outerR + 5]]) {
    b.add(new THREE.CylinderGeometry(0.25, 0.4, 22, 10), M.steel, mat4(lx, 11, lz));
    b.add(new THREE.BoxGeometry(3.2, 1.6, 0.4), M.steel, mat4(lx, 22.4, lz));
    b.add(new THREE.BoxGeometry(3.0, 1.4, 0.1), lampMat, mat4(lx, 22.4, lz - Math.sign(lz) * 0.22), { cast: false });
  }
  // perimeter mesh fence
  const mesh = (() => { const { c, g } = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(40,70,60,1)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); return toTex(c); })();
  const fenceMat = std({ map: mesh, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, snow: 0 });
  const post = std({ color: 0x1d4f8a, roughness: 0.5, metalness: 0.4 });
  const fx = L / 2 + outerR + 3.5, fz = outerR + 25, fe = outerR + 4;
  for (const [x0, z0, x1, z1] of [[-fx, -fz, fx, -fz], [-fx, fe, fx, fe], [-fx, -fz, -fx, fe], [fx, -fz, fx, fe]] as number[][]) {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
    b.add(new THREE.PlaneGeometry(len, 3.5), fenceMat, mat4((x0 + x1) / 2, 1.75, (z0 + z1) / 2, ry), { uvScale: [len / 0.4, 3.5 / 0.4], cast: false });
    for (let s = 0; s <= len; s += 3) { const t = s / len; b.add(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 6), post, mat4(x0 + (x1 - x0) * t, 1.8, z0 + (z1 - z0) * t), { cast: false }); }
  }
  // site paving inside the fence
  b.add(new THREE.BoxGeometry(fx * 2, 0.1, fz + fe), std({ map: T.paving('grey').map, color: 0xb8b4ac, roughness: 0.8 }), mat4(0, -0.03, (fe - fz) / 2), { uv: 'box', uvScale: 2.4, cast: false });
  const g = b.build('sports');
  g.position.set(wx(TRACK.sx), 0, wz(TRACK.sy));
  g.rotation.y = TRACK.ry;
  g.traverse(o => { o.matrixAutoUpdate = true; });
  root.add(g);
  void phys; void OY;
}

/**
 * 3-D grass: around the visitor the lawns grow real blades (some 150 to the square metre), further out fewer and broader
 * ones, and from the air only the lawn's own colour is left. Blades count as leaves for the relighting.
 */
function grassTufts(shapes: THREE.Shape[], y: number, density: number) {
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tuft = (blades: number, spread: number, wide: number) => {
    const pos: number[] = [], col: number[] = [], nrm: number[] = [];
    for (let i = 0; i < blades; i++) {
      const a = rnd() * Math.PI * 2, h = 0.045 + rnd() * rnd() * 0.085, w = (0.0022 + rnd() * 0.0018) * wide, r = Math.sqrt(rnd()) * spread, t = rnd() * 6.283, ox = Math.cos(t) * r, oz = Math.sin(t) * r, lean = 0.25 + rnd() * 0.9, dx = Math.cos(a), dz = Math.sin(a), lx = -dz * lean * h, lz = dx * lean * h, g = 0.72 + rnd() * 0.5, dry = rnd() < 0.08 ? 1 : 0;
      const at = (k: number, side: number, ww: number) => [ox + dx * w * ww * side + lx * k * k, h * k * (1 - 0.18 * k * lean), oz + dz * w * ww * side + lz * k * k], C = (k: number) => [(0.115 + 0.16 * k + dry * 0.16) * g, (0.185 + 0.20 * k + dry * 0.04) * g, (0.045 + 0.05 * k) * g];
      for (const [p, k] of [[at(0, -1, 1), 0], [at(0, 1, 1), 0], [at(0.5, 1, 0.8), 0.5], [at(0, -1, 1), 0], [at(0.5, 1, 0.8), 0.5], [at(0.5, -1, 0.8), 0.5], [at(0.5, -1, 0.8), 0.5], [at(0.5, 1, 0.8), 0.5], [at(1, 0, 0), 1]] as [number[], number][]) { pos.push(...p); col.push(...C(k)); nrm.push(-lx * 3, 1, -lz * 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  };
  // scatter points over the triangulated lawns, kept by cells of 6 m
  const cells = new Map<string, { x: number; z: number; pts: number[] }>(), C = 6;
  for (const sh of shapes) {
    const g = new THREE.ShapeGeometry(sh, 16), p = g.attributes.position as THREE.BufferAttribute, idx = g.index!;
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2), ax = p.getX(a), ay = p.getY(a), bx = p.getX(b), by = p.getY(b), cx = p.getX(c), cy = p.getY(c);
      let n = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2 * density; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const X = ax + (bx - ax) * u + (cx - ax) * v, Z = -(ay + (by - ay) * u + (cy - ay) * v); if (paved(X, Z)) continue;
        const key = Math.floor(X / C) + ',' + Math.floor(Z / C); let q = cells.get(key); if (!q) cells.set(key, (q = { x: (Math.floor(X / C) + 0.5) * C, z: (Math.floor(Z / C) + 0.5) * C, pts: [] })); q.pts.push(X, Z, rnd() * 6.283, 0.8 + rnd() * 0.55);
      }
    }
    g.dispose();
  }
  const make = (geo: THREE.BufferGeometry, cap: number, from: number, to: number) => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.4 });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = globalUniforms.uTime; sh.uniforms.uLeafSun = leafSun;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp = instanceMatrix * vec4(position, 1.0); float gd = distance(wp.xyz, cameraPosition);
        transformed.y *= smoothstep(${(from - 3).toFixed(1)}, ${from.toFixed(1)}, gd + 0.001) * (1.0 - smoothstep(${(to * 0.8).toFixed(1)}, ${to.toFixed(1)}, gd)) + 0.0001;
        float sway = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.21) * 0.5 + sin(uTime * 3.1 + wp.x * 1.3) * 0.2;
        transformed.x += sway * transformed.y * 0.22; transformed.z += sway * transformed.y * 0.10;`);
      sh.fragmentShader = 'uniform vec3 uLeafSun;\n' + sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.55 + 0.15 * uLeafSun.y;');
    };
    const mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'grass'; return mesh;
  };
  const near = make(tuft(22, 0.27, 1), 15000, -5, 19), far = make(tuft(9, 0.27, 2.6), 30000, 19, 52); near.add(far);
  const last = new THREE.Vector3(1e9, 0, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
  const update = (cam: THREE.Vector3) => {
    if (cam.distanceToSquared(last) < 2.2) return; last.copy(cam); let a = 0, b = 0;
    if (cam.y < 50) for (const c of cells.values()) {
      const d = Math.hypot(c.x - cam.x, c.z - cam.z, cam.y - y); if (d > 57) continue;
      for (let i = 0; i < c.pts.length; i += 4) { const e = Math.hypot(c.pts[i] - cam.x, c.pts[i + 1] - cam.z, cam.y - y), k = c.pts[i + 3]; const put = (mesh: THREE.InstancedMesh, at: number) => mesh.setMatrixAt(at, m.compose(v.set(c.pts[i], y, c.pts[i + 1]), q.setFromAxisAngle(up, c.pts[i + 2]), sc.set(1, k, 1))); if (e < 21 && a < 15000) put(near, a++); if (e > 14 && e < 54 && b < 30000) put(far, b++); }
    }
    near.count = a; far.count = b; near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
  };
  return Object.assign(near, { update });
}

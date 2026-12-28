import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batch, mat4 } from '../core/batch';
import { pavers, patch, laidSlabs, weatherFloor } from './teachmats';
import { castYard, castFore, townYard, castLane, plainWear } from './aging';
import { farmland } from './farmland';
import { REAL } from './realmap';
import { PLAIN } from './plain';
import { std, globalUniforms } from '../core/materials';
import { T, canvas, noiseFill, rr, seed, toTex } from '../core/textures';
import { CAMPUS_POLY, OX, OY, wx, wz, WEST_LAWN, WEST_TRIANGLE } from './layout';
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
  const drive = patch(std({ map: T.asphalt().map, normalMap: T.asphalt().normal, color: 0x7c7e88, roughness: 0.9, normalScale: new THREE.Vector2(0.8, 0.8) }), 'floor', weatherFloor); // the young asphalt of the campus drives is darker and bluer than the street
  const paveGrey = patch(std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, roughness: 0.78 }), 'slabs', laidSlabs);
  const paveWarm = patch(std({ map: T.paving('warm').map, normalMap: T.paving('warm').normal, roughness: 0.74 }), 'slabs', laidSlabs);
  const paveDark = patch(std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, color: 0x9a9a98, roughness: 0.7 }), 'slabs', laidSlabs);
  const sidewalk = patch(std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, color: 0xc7c2b8, roughness: 0.8 }), 'slabs', laidSlabs);
  const cast = patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xbdb6a9, roughness: 0.9 }), 'cast', castYard); // old yards and lanes: beige concrete in every aerial photograph
  const curb = std({ color: 0xb9b6ae, roughness: 0.7, map: T.concrete().map });
  const paint = std({ color: 0xe9e6da, roughness: 0.6 });
  const yellow = std({ color: 0xe0b42a, roughness: 0.6 });
  const g0 = T.grass(season());
  const lawnMat = std({ map: g0.map, normalMap: g0.normal, roughness: 0.95, envMapIntensity: 0.4 });
  const soil = std({ color: 0x5a4a38, roughness: 1 });

  // the plain beyond: squares of a kilometre out to where one can fly, larger ones from there to the haze. In one piece it would be placed too roughly for the furrows drawn on it
  const country = () => { const out: THREE.BufferGeometry[] = [], sheet = (h: number, hole: number, step: number) => { const n = Math.round(2 * h / step), P: number[] = [], U: number[] = [], N: number[] = [], I: number[] = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { P.push(i * step - h, 0, j * step - h); U.push(0, 0); N.push(0, 1, 0); }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * step - h, z = (j + 0.5) * step - h; if (Math.max(Math.abs(x), Math.abs(z)) < hole) continue; const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); out.push(g); };
    sheet(30000, 3000, 1000); sheet(PLAIN, 30000, 10000); return out; };
  // city ground
  const cg = patch(patch(std({ map: T.concrete().map, color: 0x9c968a, roughness: 0.95 }), 'towncast', townYard), 'farmland', farmland); // lanes and yards between the houses: the same cast concrete, not a picture
  (cg.map as THREE.Texture) = (cg.map as THREE.Texture).clone(); (cg.map as THREE.Texture).repeat.set(1, 1); (cg.map as THREE.Texture).needsUpdate = true;
  // five frames, one inside the other: triangles 3 km long, all ending at the lake, are placed so roughly that the ground now and then came through the paving 11 cm above it
  const frame = (x: number, z: number, h: number) => [[x - h, -z - h], [x + h, -z - h], [x + h, -z + h], [x - h, -z + h]].map(([a, c]) => new THREE.Vector2(a, c));
  const frames = [frame(0, 0, 3000), frame(0, 0, 1500), frame(0, 0, 700), frame(0, 0, 220), frame(-76, -6, 64)];
  const gg = mergeGeometries(frames.map((f, i): THREE.BufferGeometry => { const q = new THREE.Shape(f); q.holes.push(i + 1 < frames.length ? new THREE.Path(frames[i + 1]) : lakeHole()); return new THREE.ShapeGeometry(q, 4).rotateX(-Math.PI / 2); }).concat(country()));
  { const p = gg.attributes.position, u = gg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 4, p.getZ(i) / 4); }
  const cityGround = new THREE.Mesh(gg, cg);
  cityGround.position.y = -0.08; cityGround.receiveShadow = true; root.add(cityGround);

  /* ------------------------ streets ------------------------ */
  // 国泰路: wide N–S arterial with planted median
  b.add(new THREE.BoxGeometry(22, 0.1, 1400), asphalt, mat4(wx(14), -0.04, wz(230)), { uv: 'box', uvScale: 4, cast: false });
  b.add(new THREE.BoxGeometry(1.6, 0.25, 1400), curb, mat4(wx(14), 0.0, wz(230)), { uv: 'box', uvScale: 2, cast: false });
  b.add(new THREE.BoxGeometry(1.2, 0.24, 1400), std({ map: g0.map, normalMap: g0.normal, color: 0xb4ab94, roughness: 0.95, envMapIntensity: 0.4 }), mat4(wx(14), 0.035, wz(230)), { uv: 'box', uvScale: 6, cast: false }); // dusty turf between the median's trees, 3 cm above the kerb: with less the kerb won in places, both being 1.4 km long
  for (const lx of [8.5, 19.5]) for (let y = -460; y < 920; y += 9) b.add(new THREE.BoxGeometry(0.15, 0.02, 4.5), paint, mat4(wx(lx), 0.015, wz(y)), { cast: false });
  for (const lx of [3.6, 24.4]) b.add(new THREE.BoxGeometry(0.15, 0.02, 1400, 1, 1, 70), paint, mat4(wx(lx), 0.015, wz(230)), { cast: false }); // in pieces of 20 m: triangles 1.4 km long and 2 cm wide drew a dotted line through the cars in front of them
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
  // beyond the surveyed tile the streets are those of the map (realtown.ts): these stop at its edge
  const R = REAL.ready;
  road([[24, 160], [156, 160]], 6, false);
  road([[156, R ? -15 : -400], [156, 160]], 7, false);
  road([[24, 409], [180, 427], [356, 445], R ? [527, 459.4] : [700, 474]], 7, false);
  road([[406, 200], [R ? 527 : 800, 200]], 9, false);
  road([[411, 40], [R ? 527 : 800, 40]], 9, false);
  road([[-6, 300], [R ? -30 : -500, 300]], 10, false);
  road([[-6, 60], [R ? -30 : -500, 60]], 9, false);

  /* ------------------------ campus base ------------------------ */
  const base = toShape(CAMPUS_POLY);
  base.holes.push(lakeHole());
  flat(b, base, paveGrey, 0.03);

  // west gate forecourt with the yellow diamond grid
  flat(b, toShape([[25, 312], [46, 312], [46, 366], [25, 366]]), paveDark, 0.035);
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
      b.add(new THREE.BoxGeometry(0.17, 0.02, len), yellow, mat4((ax + cx) / 2, 0.05, (az + cz) / 2, Math.atan2(cx - ax, cz - az)), { cast: false });
    }
    for (const [ax, ay, cx, cy] of [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]]) {
      const len = Math.hypot(cx - ax, cy - ay);
      b.add(new THREE.BoxGeometry(ax === cx ? 0.25 : len, 0.02, ax === cx ? len : 0.25), yellow, mat4(wx((ax + cx) / 2), 0.05, wz((ay + cy) / 2)), { cast: false });
    }
  };
  diag(27, 314, 45, 365, 2.6);
  // east gate forecourt (yellow grid as photographed)
  flat(b, toShape([[372, 255], [380, 255], [380, 247.6], [391.5, 247], [398.6, 242.4], [399.2, 242.4], [399.2, 268], [396, 268], [396, 267], [372, 267]]), paveDark, 0.05, 2.4);
  diag(392.5, 247, 398.5, 266, 2.4);

  // plazas and concrete lanes
  flat(b, toShape([[202, 326], [272, 326], [330, 326], [372, 327.5], [340, 332], [308, 347], [359, 354], [355, 366], [292, 360], [214, 352], [202, 352]]), cast, 0.045, 4); // 集会广场
  flat(b, toShape([[202, 340], [226, 340], [222, 424], [202, 421]]), cast, 0.04, 4);             // N–S road west of the new block
  flat(b, toShape([[152, 260], [222, 260], [222, 271], [152, 271.5]]), patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xbfb29e, roughness: 0.9 }), 'cast', castYard), 0.05, 4);           // 综合楼 forecourt
  flat(b, toShape([[221, 256.5], [261, 256.5], [261, 245], [323.6, 245], [323.6, 256.5], [372, 256.5], [372, 267], [221, 270]]), patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xcebca6, roughness: 0.9 }), 'lane', castLane), 0.05, 4);         // north lane
  flat(b, toShape([[219, 270], [223.5, 270], [223.5, 327], [219, 327]]), paveGrey, 0.05, 2.4);         // walk west of 科技楼
  flat(b, toShape([[226, 353], [358, 362], [349, 434], [222.5, 423]]), cast, 0.05, 4);            // around the new block
  flat(b, toShape([[330, 268], [395, 268], [394, 325], [364, 346], [330, 350]]), cast, 0, 4);              // open ground between the teaching block and the east street
  flat(b, toShape([[131, 392], [212, 397], [212, 414], [128, 409]]), cast, 0.045, 4);            // south yard
  // inside the west gate (satellite tile and drone film 2025): a pale strip under the gate, a field of reddish concrete, and old beige concrete round it that runs on as a slanting way to the south drive
  const red: Pt[] = [[52.6, 323], [74.3, 323], [74.3, 353.5], [52.6, 353.5]], fore = toShape([[52.6, 315.2], [84, 312], [81, 326], [80.2, 332.6], WEST_LAWN[1], WEST_LAWN[2], WEST_LAWN[3], [104.6, 366], [94, 363], WEST_TRIANGLE[2], WEST_TRIANGLE[0], WEST_TRIANGLE[1], [80, 361.4], [52.6, 360]]);
  fore.holes.push(new THREE.Path(toShape(red).getPoints())); const pale = (hex: number) => patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: hex, roughness: 0.9 }), 'forecourt', castFore);
  flat(b, fore, pale(0xab9c8c), 0.045, 4); flat(b, toShape(red), pale(0x967b6e), 0.045, 4); flat(b, toShape([[45.8, 316.6], [52.6, 316.6], [52.6, 366.2], [45.8, 366.2]]), pale(0xb9b5ac), 0.045, 4);

  // lawns (raised in granite kerbs)
  const lakeLawn = toShape([[95, 296], [100, 287], [108, 278.5], [150, 276.5], [200, 275], [201, 288], [193, 296], [191, 306], [197, 316], [203, 322], [203, 329], [201, 338], [169, 338], [167.5, 351], [160, 363], [140, 366.5], [112, 365.4], ...[...WEST_LAWN].reverse(), [84.6, 332], [89, 332], [93, 329], [94, 326.4], [94, 316]]);
  lakeLawn.holes.push(lakeHole());
  slab(b, lakeLawn, lawnMat, 0.14);
  const lawns: Pt[][] = [
    WEST_TRIANGLE,
    [[84.5, 275], [95, 276.5], [85, 293]],                                                     // triangle by the west drive
    [[170, 342], [201, 342], [201, 365.5], [165, 365.5]],                                      // field east of the lake
    [[211.6, 291.5], [211.6, 273.2], [217.5, 273.2], [217.5, 326], [212, 326], [212, 318]],                          // strip between fountain and 科技楼
    [[324, 249], [380, 249], [380, 255], [324, 255]],                                          // trees beside the lane, east of 花戏楼
  ];
  for (const l of lawns) slab(b, toShape(l), lawnMat, 0.14);
  // round flower bed by the west gate road
  // (drone film 2025): thin white kerb, clipped hedge, bare earth, one round-headed shrub in the middle
  b.add(new THREE.CylinderGeometry(6.3, 6.32, 0.2, 72), std({ color: 0xc9c8c2, roughness: 0.75 }), mat4(wx(87), 0.1, wz(325)), { uv: 'box', uvScale: 2, cast: false });
  slab(b, circleShape(87, 325, 6.1), std({ map: T.grass(season()).map, normalMap: T.grass(season()).normal, color: 0x8c7a66, roughness: 1 }), 0.215, 2);

  /* ------------------------ paths ------------------------ */
  // asphalt drives with a yellow centre line: north branch to 综合楼, south branch past the lake to the plaza
  strip(b, [[81, 318], [84.5, 306], [89.6, 295.7]], 6, pale(0xab9c8c), 0.09, 0.1, 4, { rim: curb }); // still the old concrete up to the bend
  strip(b, [[89.6, 295.7], [91, 293], [100, 281.5], [112, 273.5], [152, 270.5]], 6, drive, 0.09, 0.1, 4, { dash: yellow, rim: curb });
  strip(b, [[57, 361.2], [71, 361.8], [82, 363.9], [96, 366.2], [110, 369], [124, 370.7], [160, 370.8], [214, 372.5]], 6, drive, 0.09, 0.1, 4, { dash: yellow, rim: curb });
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
  wallRun([39, 405], [41.5, 398]); // the gate fills the gap between its two neighbours and both stand open to the street: there is no fence before them (drone film 2025)
  wallRun([39, 405], [165.8, 420.6]); wallRun([197.1, 424.6], [210, 426]); // 南院平房 stands on the line and closes it with its own back wall
  { // behind the new teaching block: a rendered wall, stained under its coping (photograph of 2026)
    const x0 = wx(210), z0 = wz(426), x1 = wx(341), z1 = wz(437), len = Math.hypot(x1 - x0, z1 - z0), F = mat4((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0));
    const render = patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xaea59e, roughness: 0.92 }), 'oldrender', plainWear), face = std({ map: oldRender(), roughness: 0.94 }), coping = std({ color: 0x5f5a54, roughness: 0.95 });
    b.add(new THREE.BoxGeometry(0.26, 2.4, len), render, F.clone().multiply(mat4(0, 1.2, 0)), { uv: 'box', uvScale: 3 });
    for (const e of [-1, 1]) b.add(new THREE.PlaneGeometry(len, 2.38), face, F.clone().multiply(mat4(e * 0.135, 1.2, 0, e * Math.PI / 2)), { uvScale: [Math.round(len / 9.6), 1], cast: false });
    b.add(new THREE.BoxGeometry(0.36, 0.09, len), coping, F.clone().multiply(mat4(0, 2.44, 0)), { uv: 'box', uvScale: 1 }); b.add(new THREE.BoxGeometry(0.42, 0.1, len), render, F.clone().multiply(mat4(0, 2.53, 0)), { uv: 'box', uvScale: 3 });
  }
  wallRun([341, 437], [352, 436]); wallRun([352, 436], [359, 354]); wallRun([359, 354], [308, 347]);
  wallRun([308, 347], [340, 332]); wallRun([340, 332], [372, 327]); wallRun([372, 327], [392, 332]); wallRun([392, 332], [397.5, 324]); wallRun([397.5, 324], [397.5, 285]);
  wallRun([114, 253.5], [150, 253.5]); wallRun([222, 255.5], [261.4, 255.5]); wallRun([324, 248], [382, 248]);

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

/** Old lime render, 9.6 x 2.4 m: rain runs black from under the coping, low down the skin has blistered off. */
function oldRender() {
  const W = 1024, H = 256, { c, g } = canvas(W, H); noiseFill(g, W, H, [150, 142, 136], [186, 178, 171], 9, 5, 61, 1.1); seed(2026);
  // the runs are soft-edged and stand in groups, each with a length of its own
  const knots = (n: number) => { const k = Array.from({ length: n }, () => rr(0, 1)); return (x: number) => { const p = x / W * n, i = Math.floor(p), f = p - i, e = f * f * (3 - 2 * f); return k[i % n] * (1 - e) + k[(i + 1) % n] * e; }; };
  const group = knots(17), fine = knots(150), finer = knots(420), long = knots(90), px = g.getImageData(0, 0, W, H);
  for (let x = 0; x < W; x++) { const run = Math.max(0, group(x) * 0.5 + fine(x) * 0.35 + finer(x) * 0.15 - 0.46) * 2.1, L = H * (0.12 + 0.8 * long(x) * group(x)); for (let y = 0; y < H; y++) { const k = 1 - Math.min(0.4, run * 0.42 * Math.pow(Math.max(0, 1 - y / L), 1.3) + 0.16 * Math.max(0, 1 - y / 14)), o = (y * W + x) * 4; for (let j = 0; j < 3; j++) px.data[o + j] *= k; } }
  g.putImageData(px, 0, 0);
  for (let i = 0; i < 46; i++) { const x = rr(0, W), y = H * rr(0.45, 0.97), r = rr(3, 13), n = 9, p = Array.from({ length: n }, (_, k) => [Math.cos(k / n * 6.283) * r * rr(0.6, 1.8), Math.sin(k / n * 6.283) * r * rr(0.35, 0.9)]); for (const [o, col] of [[-1.5, 'rgba(60,52,46,.7)'], [0, 'rgba(118,107,97,1)']] as [number, string][]) { g.fillStyle = col; g.beginPath(); for (const [a, b] of p) g.lineTo(x + a, y + b + o); g.closePath(); g.fill(); } }
  const q = g.createLinearGradient(0, H * 0.8, 0, H); q.addColorStop(0, 'rgba(70,62,54,0)'); q.addColorStop(1, 'rgba(70,62,54,.5)'); g.fillStyle = q; g.fillRect(0, 0, W, H); return toTex(c);
}

export { buildSports } from './sports'; // the sports ground north of the campus has a file of its own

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
  // scatter points over the triangulated lawns, kept by squares of 15 m
  const cells = new Map<string, { x: number; z: number; pts: number[] }>(), C = 15;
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
  const make = (from: number, to: number) => {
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
    return mat;
  };
  /* Every square keeps its tufts on the graphics card for good, once: the fine and the coarse ones stand in the same places, and the shader above lets
     each kind grow only at its own distance. Walking changes nothing but which squares are drawn; those out of the picture are left out. */
  const fine = { geo: tuft(22, 0.27, 1), mat: make(-5, 19), from: 0, to: 19 }, coarse = { geo: tuft(9, 0.27, 2.6), mat: make(19, 52), from: 16, to: 52 };
  const group = new THREE.Group(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), list: { mesh: THREE.InstancedMesh; x: number; z: number; from: number; to: number }[] = []; group.name = 'grass';
  for (const c of cells.values()) {
    const n = c.pts.length / 4; let places: THREE.InstancedBufferAttribute | null = null;
    for (const k of [fine, coarse]) {
      const mesh = new THREE.InstancedMesh(k.geo, k.mat, places ? 0 : n); if (places) { mesh.instanceMatrix = places; mesh.count = n; }
      else { for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m.compose(v.set(c.pts[i * 4], y, c.pts[i * 4 + 1]), q.setFromAxisAngle(up, c.pts[i * 4 + 2]), sc.set(1, c.pts[i * 4 + 3], 1))); places = mesh.instanceMatrix; }
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, y, c.z), C / 2 * Math.SQRT2 + 0.6); mesh.castShadow = false; mesh.receiveShadow = true; mesh.visible = false; mesh.name = 'grass'; mesh.matrixAutoUpdate = false; group.add(mesh); list.push({ mesh, x: c.x, z: c.z, from: k.from, to: k.to });
    }
    c.pts = [];
  }
  const update = (cam: THREE.Vector3) => { for (const c of list) {
    const dx = Math.abs(c.x - cam.x), dz = Math.abs(c.z - cam.z), h = cam.y - y, r = C / 2 + 0.4; // nearest and furthest corner of the square
    c.mesh.visible = Math.hypot(Math.max(0, dx - r), Math.max(0, dz - r), h) < c.to && Math.hypot(dx + r, dz + r, h) > c.from; } };
  return Object.assign(group, { update, /** the blades close by, for the colour of the season */ blades: fine.mat });
}

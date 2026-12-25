import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { patch } from './teachmats';
import { agedGlaze, oldTile, plainWear, sooty } from './aging';
import { T, canvas, toTex, textTexture, KAI } from '../core/textures';
import { bar, bracketRing, hipBeasts, limb, ridgeBar, ridgeBeast, ridgeEnd } from './timber';

/* Chinese timber-frame architecture: curved roofs, columns, painted beams, brackets. */

export type RoofKind = 'glazedGold' | 'glazedOrange' | 'glazedGreen' | 'grey';

let M: ReturnType<typeof makeMats> | null = null;
function makeMats() {
  const boards = (() => { // 望板 between the rafters
    const { c, g } = canvas(64, 64);
    g.fillStyle = '#7d2118'; g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 16) { g.fillStyle = y % 32 ? '#74190f' : '#86271c'; g.fillRect(0, y, 64, 14); g.fillStyle = '#4e120c'; g.fillRect(0, y + 14, 64, 2); }
    return toTex(c);
  })();
  const roof = (k: RoofKind) => { const t = T.roofTiles(k); return patch(std({ map: t.map, normalMap: t.normal, roughness: k === 'grey' ? 0.8 : 0.42, metalness: 0.0, normalScale: new THREE.Vector2(1.4, 1.4), envMapIntensity: k === 'grey' ? 0.6 : 1.0 }), 'glaze', agedGlaze); };
  const ridgeMat = (k: RoofKind) => std({ color: k === 'grey' ? 0x55595b : k === 'glazedGold' ? 0xc89a2c : k === 'glazedGreen' ? 0x456e5c : 0xb7652a, roughness: k === 'grey' ? 0.75 : 0.35 });
  return {
    roof: { glazedGold: roof('glazedGold'), glazedOrange: roof('glazedOrange'), glazedGreen: roof('glazedGreen'), grey: roof('grey') } as Record<RoofKind, THREE.Material>,
    ridge: { glazedGold: ridgeMat('glazedGold'), glazedOrange: ridgeMat('glazedOrange'), glazedGreen: ridgeMat('glazedGreen'), grey: ridgeMat('grey') } as Record<RoofKind, THREE.Material>,
    under: std({ map: boards, roughness: 0.85, snow: 0 }),
    column: std({ map: T.redLacquer().map, roughness: 0.38, snow: 0 }),
    redWall: std({ map: T.redWall().map, roughness: 0.92 }),
    beam: std({ map: T.paintedBeam().map, roughness: 0.6, snow: 0 }),
    bracket: std({ color: 0x2c6a5c, roughness: 0.65, snow: 0 }),
    bracketBlue: std({ color: 0x24497a, roughness: 0.65, snow: 0 }),
    gold: std({ color: 0xd2a640, roughness: 0.28, metalness: 0.85, snow: 0 }),
    stone: std({ map: T.paving('grey').map, normalMap: T.paving('grey').normal, color: 0xdedbd4, roughness: 0.75 }),
    whiteStone: patch(std({ color: 0xe0dccf, roughness: 0.7 }), 'wall3.6', plainWear),
    lattice: std({ map: T.latticeDoor().map, roughness: 0.55, snow: 0 }),
    greyBrick: patch(std({ map: T.greyBrick().map, normalMap: T.greyBrick().normal, roughness: 0.9 }), 'wall3.6', plainWear),
    whiteWall: std({ color: 0xece8de, roughness: 0.9 }),
  };
}
export function tmats() { return (M ??= makeMats()); }

/**
 * Curved Chinese roof as a heightfield over the eave rectangle.
 * kind: 'hip' (庑殿/歇山 look), 'gable' (悬山), 'pyramid' (攒尖)
 * Built so the grid runs exactly along hips and ridge, giving crisp creases.
 */
export function curvedRoof(b: Batch, o: { x: number; y: number; z: number; w: number; d: number; rise: number; lift?: number; kind?: 'hip' | 'gable' | 'pyramid'; tiles: RoofKind; ry?: number; thick?: number; ridgeH?: number; beasts?: boolean; tileRows?: boolean; rafters?: boolean; tips?: THREE.Material; rafterMats?: [THREE.Material, THREE.Material] }) {
  const mats = tmats();
  const kind = o.kind ?? 'hip';
  const lift = o.lift ?? 0.9;
  const thick = o.thick ?? 0.35;
  // grid sizing so hips pass through vertices
  let a = o.w / 2, bb = o.d / 2;
  if (kind === 'pyramid') { a = bb = Math.max(a, bb); }
  const nb = Math.max(8, Math.round(bb / 0.5) * 2);
  const cs = (2 * bb) / nb;
  const na = Math.max(nb, Math.round((2 * a) / cs));
  a = (na * cs) / 2;
  const H = o.rise;
  const prof = (t: number) => 0.28 * t + 0.72 * t * t;
  const sm = (e0: number, e1: number, x: number) => { const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const height = (x: number, z: number) => {
    const dx = a - Math.abs(x), dz = bb - Math.abs(z);
    const de = kind === 'gable' ? dz : Math.min(dx, dz);
    const t = THREE.MathUtils.clamp(de / bb, 0, 1);
    let y = H * prof(t);
    if (kind !== 'gable') {
      const c = sm(0.5, 1, Math.abs(x) / a) * sm(0.5, 1, Math.abs(z) / bb);
      y += lift * c * Math.pow(1 - t, 1.6);
      y += 0.12 * lift * Math.pow(1 - t, 3); // gentle eave curl along every edge
    } else {
      y += 0.1 * lift * Math.pow(1 - t, 3);
    }
    return y;
  };
  const top: number[] = [], topUv: number[] = [];
  const bot: number[] = [];
  const tri = (p: number[][]) => {
    // classify slope by centroid for uv orientation
    const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cz = (p[0][1] + p[1][1] + p[2][1]) / 3;
    const xFacing = kind !== 'gable' && (a - Math.abs(cx)) < (bb - Math.abs(cz));
    for (const [x, z] of p) {
      const y = height(x, z);
      top.push(x, y, z);
      const de = xFacing ? a - Math.abs(x) : bb - Math.abs(z);
      topUv.push(xFacing ? z : x, de * 1.06);
    }
    for (let i = 2; i >= 0; i--) { const [x, z] = p[i]; bot.push(x, height(x, z) - thick, z); }
  };
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    const x0 = -a + i * cs, x1 = x0 + cs, z0 = -bb + j * cs, z1 = z0 + cs;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    // diagonal parallel to the nearest hip direction
    const diagMain = (mx > 0) === (mz > 0); // quad split along (1,1) when true
    if (diagMain) { tri([[x0, z0], [x0, z1], [x1, z1]]); tri([[x0, z0], [x1, z1], [x1, z0]]); }
    else { tri([[x0, z0], [x0, z1], [x1, z0]]); tri([[x1, z0], [x0, z1], [x1, z1]]); }
  }
  const mk = (pos: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv ?? new Array((pos.length / 3) * 2).fill(0).map((_, i) => (i % 2 ? pos[Math.floor(i / 2) * 3 + 2] : pos[Math.floor(i / 2) * 3]) * 0.5), 2));
    g.computeVertexNormals();
    return g;
  };
  const m = mat4(o.x, o.y, o.z, o.ry ?? 0);
  b.add(mk(top, topUv), mats.roof[o.tiles], m);
  b.add(mk(bot), mats.under, m);
  // fascia band around the eave perimeter
  const fas: number[] = [];
  const edge = (x0: number, z0: number, x1: number, z1: number) => {
    const y0 = height(x0, z0), y1 = height(x1, z1);
    fas.push(x0, y0, z0, x0, y0 - thick - 0.12, z0, x1, y1 - thick - 0.12, z1, x0, y0, z0, x1, y1 - thick - 0.12, z1, x1, y1, z1);
  };
  for (let i = 0; i < na; i++) { const x0 = -a + i * cs, x1 = x0 + cs; edge(x1, bb, x0, bb); edge(x0, -bb, x1, -bb); }
  for (let j = 0; j < nb; j++) { const z0 = -bb + j * cs, z1 = z0 + cs; edge(a, z0, a, z1); edge(-a, z1, -a, z0); }
  b.add(mk(fas), mats.ridge[o.tiles], m);

  // ridges
  const rh = o.ridgeH ?? Math.max(0.35, H * 0.12);
  const ridgeMat = mats.ridge[o.tiles];
  const rl = kind === 'gable' ? a : a - bb;
  if (kind !== 'pyramid' && rl > 0.1) {
    ridgeBar(b, m.clone().multiply(mat4(0, H - rh * 0.15, 0)), rl * 2 + 0.4, rh, ridgeMat);
    // 鸱吻 end ornaments
    if (o.beasts !== false) for (const s of [-1, 1]) ridgeEnd(b, m.clone().multiply(mat4(s * (rl + 0.1), H - rh * 0.1, 0, s > 0 ? 0 : Math.PI)), rh * 2.9, ridgeMat);
    else for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(rh * 0.42, rh * 0.42, 0.06, 16).rotateZ(Math.PI / 2), ridgeMat, m.clone().multiply(mat4(s * (rl + 0.22), H + rh * 0.4, 0)), { cast: false }); // low walls and corridors end in a plain round tile
  }
  if (kind === 'pyramid') {
    b.add(new THREE.SphereGeometry(rh * 0.9, 12, 8), mats.gold, m.clone().multiply(mat4(0, H + rh * 0.6, 0)));
    b.add(new THREE.CylinderGeometry(rh * 0.25, rh * 0.5, rh * 2.2, 8), mats.gold, m.clone().multiply(mat4(0, H + rh * 1.7, 0)));
  }
  // hip ridges (垂脊/戗脊) following the surface
  if (kind !== 'gable') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const steps = 16;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const x = sx * (Math.max(rl, 0) + (a - Math.max(rl, 0)) * t), z = sz * (bb * t);
        pts.push(new THREE.Vector3(x, height(x * 0.999, z * 0.999) + rh * 0.3, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      b.add(new THREE.TubeGeometry(curve, 24, rh * 0.32, 6, false), ridgeMat, m);
      if (o.beasts !== false && H > 1.5) hipBeasts(b, t => curve.getPoint(t).setY(curve.getPoint(t).y + rh * 0.24), m, 0.34, ridgeMat);
    }
  } else {
    // gable verge ridges
    for (const sx of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let k = -8; k <= 8; k++) { const z = (k / 8) * bb; pts.push(new THREE.Vector3(sx * a, height(sx * a * 0.999, z * 0.999) + rh * 0.25, z)); }
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, rh * 0.28, 6, false), ridgeMat, m);
    }
  }
  // 筒瓦 tile rolls running down every slope, each ending in a round 瓦当 cap and a 滴水 lip
  if (o.tileRows !== false && Math.min(a, bb) > 1.2) {
    const tr = 0.075, sp = 0.32, seg = 10;
    const capGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12);
    const run = (fx: (t: number) => number, fz: (t: number) => number, dirX: number, dirZ: number) => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= seg; k++) { const t = k / seg, x = fx(t), z = fz(t); pts.push(new THREE.Vector3(x, height(x * 0.999, z * 0.999) + tr * 0.55, z)); }
      if (pts[0].distanceTo(pts[seg]) < 0.4) return;
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, tr, 5, false), ridgeMat, m);
      const e = pts[0], ry = Math.atan2(dirX, dirZ);
      b.add(capGeo, ridgeMat, m.clone().multiply(mat4(e.x, e.y - 0.02, e.z, ry, 1, 1, 1, Math.PI / 2)), { cast: false });
      b.add(new THREE.BoxGeometry(0.22, 0.12, 0.05), ridgeMat, m.clone().multiply(mat4(e.x - dirZ * 0.16, e.y - 0.08, e.z + dirX * 0.16, ry)), { cast: false });
    };
    const R0 = kind === 'gable' ? Infinity : Math.max(rl, 0);
    for (const sz of [-1, 1]) for (let x = -a + sp / 2; x < a; x += sp) {
      const zEnd = kind === 'gable' ? 0 : Math.max(0, Math.abs(x) - R0);
      if (zEnd > bb - 0.3) continue;
      run(() => x, t => sz * (bb - (bb - zEnd) * t), 0, sz);
    }
    if (kind !== 'gable') for (const sx of [-1, 1]) for (let z = -bb + sp / 2; z < bb; z += sp) {
      const xEnd = R0 + Math.abs(z);
      if (xEnd > a - 0.3) continue;
      run(t => sx * (a - (a - xEnd) * t), () => z, sx, 0);
    }
  }
  // rafters under the eaves: square flying rafters at the edge, a second row behind and below them
  if (o.rafters !== false) {
    const R = kind === 'gable' ? Infinity : rl, step = 0.26, eave = (len: number, at: (u: number, e: number) => [number, number], hip: (u: number) => number) => {
      const n = Math.round(len / step); for (let i = 0; i < n; i++) { const u = -len / 2 + (i + 0.5) * len / n, room = hip(u) - 0.12;
        for (const [e0, e1, t, dy] of [[0.07, 1.15, 0.085, 0.045], [0.62, 2.3, 0.1, 0.13]]) { const e = Math.min(e1, room, bb - 0.1); if (e < e0 + 0.12) continue; const P = (k: number) => { const [x, z] = at(u, k); return new THREE.Vector3(x, height(x, z) - thick - dy, z); }; bar(b, m, P(e0), P(e), t, dy < 0.1 ? o.rafterMats?.[0] ?? mats.bracket : o.rafterMats?.[1] ?? mats.column); if (o.tips) bar(b, m, P(e0 - 0.03), P(e0), t * 1.04, o.tips); } } };
    for (const s of [-1, 1]) { eave(2 * a, (u, e) => [u, s * (bb - e)], u => R === Infinity ? Infinity : a - Math.abs(u)); if (R !== Infinity) eave(2 * bb, (u, e) => [s * (a - e), u], u => bb - Math.abs(u)); }
  }
  return { height, a, b: bb };
}

/**
 * 歇山 roof of the old hall: two long slopes up to the ridge, a skirt of tiles round both ends and an upright gable above it.
 * Weathered orange round tiles over grey pan tiles, grey carved ridges with small beasts and a gourd in the middle (photographs).
 * `y` is the eave; `skirt` how far the gable stands in from the end of the eave.
 */
export function hipGable(b: Batch, o: { x: number; y: number; z: number; w: number; d: number; rise: number; skirt: number; lift: number }) {
  const mats = tmats(), a = o.w / 2, bb = o.d / 2, g = a - o.skirt, s = o.skirt, over = 0.35, thick = 0.24, m = mat4(o.x, o.y, o.z);
  const pan = std({ map: T.roofTiles('grey').map, normalMap: T.roofTiles('grey').normal, color: 0x7d706a, roughness: 0.95 }), old = (color: number, roughness: number) => patch(std({ color, roughness, envMapIntensity: 0.8 }), 'oldtile', oldTile), roll = old(0x7a5a4d, 0.7), rolls = [old(0x7c5a50, 0.8), old(0x6b4c44, 0.85), old(0x86624f, 0.7), old(0x745650, 0.85)], grey = patch(std({ color: 0x3f3e3c, roughness: 0.9, envMapIntensity: 0.7 }), 'sooty', sooty), plaster = std({ color: 0xe4dfd3, roughness: 0.9 }), red = std({ color: 0x55403c, roughness: 0.7 });
  const sm = (e0: number, x: number) => { const t = THREE.MathUtils.clamp((x - e0) / (1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const Y = (e: number, x: number, z: number) => { const t = Math.min(e / bb, 1); return o.rise * (0.42 * t + 0.58 * t * t) + o.lift * sm(0.62, Math.abs(x) / a) * sm(0.45, Math.abs(z) / bb) * Math.pow(1 - t, 3); };
  const main = (x: number, z: number) => new THREE.Vector3(x, Y(bb - Math.abs(z), x, z), z), side = (x: number, z: number) => new THREE.Vector3(x, Y(a - Math.abs(x), x, z), z);
  const top: number[] = [], uv: number[] = [], bot: number[] = [], rim: number[] = [];
  const quad = (p: THREE.Vector3[], alongX: boolean, flip: boolean) => { for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { top.push(p[i].x, p[i].y, p[i].z); uv.push(alongX ? p[i].x : p[i].z, (alongX ? bb - Math.abs(p[i].z) : a - Math.abs(p[i].x)) * 1.1); } for (const i of flip ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) bot.push(p[i].x, p[i].y - thick, p[i].z); };
  const N = 40, sheet = (e0: number, e1: number, n: number, sg: number, half: (e: number) => number, at: (u: number, e: number) => THREE.Vector3, alongX: boolean) => { for (let j = 0; j < n; j++) for (let i = 0; i < N; i++) { const ea = e0 + (e1 - e0) * j / n, eb = e0 + (e1 - e0) * (j + 1) / n, k0 = -1 + 2 * i / N, k1 = k0 + 2 / N; quad([at(k0 * half(ea), ea), at(k1 * half(ea), ea), at(k1 * half(eb), eb), at(k0 * half(eb), eb)], alongX, alongX ? sg < 0 : sg > 0); if (!j && !e0) { const p = at(k0 * half(0), 0), q = at(k1 * half(0), 0), d = thick + 0.08; rim.push(p.x, p.y, p.z, p.x, p.y - d, p.z, q.x, q.y - d, q.z, p.x, p.y, p.z, q.x, q.y - d, q.z, q.x, q.y, q.z); } } };
  for (const e of [-1, 1]) {
    sheet(0, s, 5, e, k => a - k, (u, k) => main(u, e * (bb - k)), true); sheet(s, bb, 9, e, () => g + over, (u, k) => main(u, e * (bb - k)), true); sheet(0, s + 0.05, 5, e, k => bb - k, (u, k) => side(e * (a - k), u), false);
  }
  const mk = (p: number[], u?: number[]) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (u) q.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); q.computeVertexNormals(); return q; };
  const both = std({ color: 0x4d3a33, roughness: 0.6 }); both.side = THREE.DoubleSide; b.add(mk(top, uv), pan, m); b.add(mk(bot), std({ map: (mats.under as THREE.MeshStandardMaterial).map, color: 0x6f7a74, roughness: 0.9, snow: 0 }), m); b.add(mk(rim), both, m);
  // round tiles with end caps and drips
  const cap = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12), run = (at: (e: number) => THREE.Vector3, e0: number, e1: number, ry: number, i: number) => { if (e1 - e0 < 0.3) return; const roll = rolls[(i * 7 + (i >> 2) * 5) % 4]; const n = e1 > s + 0.1 ? 10 : 4, P = Array.from({ length: n + 1 }, (_, i) => at(e0 + (e1 - e0) * i / n).add(new THREE.Vector3(0, 0.04, 0)));
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), n, 0.066, 6, false), roll, m); b.add(cap, roll, m.clone().multiply(mat4(P[0].x, P[0].y - 0.02, P[0].z, ry, 1, 1, 1, Math.PI / 2)), { cast: false }); b.add(new THREE.BoxGeometry(0.2, 0.11, 0.05), roll, m.clone().multiply(mat4(P[0].x + Math.cos(ry) * 0.16, P[0].y - 0.08, P[0].z - Math.sin(ry) * 0.16, ry)), { cast: false }); };
  const sp = 0.34, nx = Math.round(2 * a / sp), nz = Math.round(2 * bb / sp);
  for (const e of [-1, 1]) {
    for (let i = 0; i < nx; i++) { const x = -a + (i + 0.5) * 2 * a / nx; run(k => main(x, e * (bb - k)), 0, Math.abs(x) < g + over ? bb : a - Math.abs(x), e > 0 ? 0 : Math.PI, i); }
    for (let i = 0; i < nz; i++) { const z = -bb + (i + 0.5) * 2 * bb / nz; run(k => side(e * (a - k), z), 0, Math.min(s, bb - Math.abs(z)), e * Math.PI / 2, i); }
    // upright gable with red barge boards under the verge
    const sh = new THREE.Shape(), z1 = bb - s; sh.moveTo(-z1, Y(s, 0, 0) - 0.3); for (let i = -10; i <= 10; i++) sh.lineTo(i / 10 * z1, Y(bb - Math.abs(i / 10 * z1), 0, 0) - thick * 0.6); sh.lineTo(z1, Y(s, 0, 0) - 0.3); sh.closePath();
    const wall = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }); wall.translate(0, 0, -0.15); wall.rotateY(-Math.PI / 2); b.add(wall, plaster, m.clone().multiply(mat4(e * (g - 0.15), 0, 0)));
    for (const t of [-1, 1]) for (let i = 0; i < 8; i++) { const p = main(e * (g + over), t * z1 * i / 8), q = main(e * (g + over), t * z1 * (i + 1) / 8), l = p.distanceTo(q); b.add(new THREE.BoxGeometry(0.07, 0.34, l + 0.03), red, m.clone().multiply(mat4(e * (g + over - 0.05), (p.y + q.y) / 2 - 0.2, (p.z + q.z) / 2, 0, 1, 1, 1, Math.atan2(p.y - q.y, q.z - p.z))), { cast: false }); }
    // grey ridges down the verge and out to the corners, which turn up in a dark prow
    for (const t of [-1, 1]) {
      const down = Array.from({ length: 9 }, (_, i) => main(e * (g + over * 0.4), t * (0.1 + (z1 - 0.1) * i / 8))), hip = Array.from({ length: 7 }, (_, i) => { const k = s * (1 - i / 6); return main(e * (a - k), t * (bb - k)); });
      const wallAlong = (P: THREE.Vector3[], h: number, th: number) => { for (let i = 0; i + 1 < P.length; i++) { const p = P[i], q = P[i + 1], d = q.clone().sub(p), l = d.length(); b.add(new THREE.BoxGeometry(th, h, l + 0.05), grey, m.clone().multiply(mat4((p.x + q.x) / 2, (p.y + q.y) / 2 + h / 2 - 0.02, (p.z + q.z) / 2, Math.atan2(d.x, d.z), 1, 1, 1, -Math.asin(d.y / l)))); b.add(new THREE.CylinderGeometry(th * 0.62, th * 0.62, l + 0.05, 8).rotateX(Math.PI / 2), grey, m.clone().multiply(mat4((p.x + q.x) / 2, (p.y + q.y) / 2 + h, (p.z + q.z) / 2, Math.atan2(d.x, d.z), 1, 1, 1, -Math.asin(d.y / l)))); } };
      wallAlong(down, 0.52, 0.2); wallAlong(hip, 0.42, 0.18);
      const c = hip[6], n = new THREE.Vector3(e, 0, t).normalize(), prow = [0, 0.3, 0.55, 0.7].map((k, i) => new THREE.Vector3(c.x + n.x * k, c.y + 0.12 + [0, 0.1, 0.32, 0.62][i], c.z + n.z * k)); b.add(limb(prow.map((p, i) => [p.x, p.y, p.z, [0.09, 0.08, 0.06, 0.02][i], [0.2, 0.15, 0.09, 0.02][i]] as [number, number, number, number, number]), 8, 4), grey, m);
      const v = down[8]; b.add(new THREE.SphereGeometry(0.17, 12, 8), roll, m.clone().multiply(mat4(v.x, v.y + 0.5, v.z, 0, 0.9, 1.5, 0.9))); hipBeasts(b, k => hip[0].clone().lerp(hip[6], k).add(new THREE.Vector3(0, 0.27, 0)), m, 0.24, roll, 2); // beasts where the two ridges meet
    }
  }
  // main ridge: carved grey tiles, beasts along the top, three-ball gourd in the middle
  const L = 2 * (g + over), rh = 0.98, y0 = o.rise - 0.08; const carve = ridgeCarving(); b.add(new THREE.BoxGeometry(L, rh, 0.2), carve, m.clone().multiply(mat4(0, y0 + rh / 2, 0)), { uvScale: [Math.round(L / 0.98), 1] });
  for (const [yy, h, d] of [[0.06, 0.14, 0.44], [0.2, 0.06, 0.34], [rh - 0.03, 0.12, 0.42]]) b.add(new THREE.BoxGeometry(L + 0.06, h, d), grey, m.clone().multiply(mat4(0, y0 + yy, 0))); b.add(new THREE.BoxGeometry(L, 0.07, 0.24), grey, m.clone().multiply(mat4(0, y0 + rh + 0.05, 0)));
  for (const e of [-1, 1]) { ridgeEnd(b, m.clone().multiply(mat4(e * (L / 2 - 0.1), y0 + 0.1, 0, e > 0 ? 0 : Math.PI)), 1.7, grey); for (let i = 1; i <= 5; i++) { const x = e * (0.35 + i * (L / 2 - 0.9) / 5.4); b.add(ridgeBeast(), i % 2 ? grey : roll, m.clone().multiply(mat4(x, y0 + rh + 0.06, 0, e > 0 ? 0 : Math.PI, 0.34, 0.4, 0.34)), { cast: false }); } }
  for (const [yy, r] of [[0.16, 0.2], [0.46, 0.17], [0.72, 0.13]]) { b.add(new THREE.SphereGeometry(r, 16, 12), roll, m.clone().multiply(mat4(0, y0 + rh + yy, 0))); b.add(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.05, 14), roll, m.clone().multiply(mat4(0, y0 + rh + yy + r * 0.9, 0))); } b.add(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 5), grey, m.clone().multiply(mat4(0, y0 + rh + 1.25, 0)));
}
const ridgeCarving = (() => { let v: THREE.Material | null = null; return () => { if (v) return v; const { c, g } = canvas(256, 256); g.fillStyle = '#34322f'; g.fillRect(0, 0, 256, 256); // one flower between leaves
  const leaf = (x: number, y: number, r: number, a: number, f: string) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, r, r * 0.42, a, 0, 7); g.fill(); }; for (const [q, f] of [[7, '#121110'], [0, '#5c5953']] as [number, string][]) { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; leaf(128 + Math.cos(a) * 34 + q, 128 + Math.sin(a) * 34 + q, 32, a, f); } for (const [x, y, a] of [[24, 70, 0.8], [24, 186, -0.8], [232, 70, -0.8], [232, 186, 0.8], [0, 128, 0], [256, 128, 0]]) leaf(x + q, y + q, 38, a, f); } g.fillStyle = '#6e6a62'; g.beginPath(); g.arc(128, 128, 15, 0, 7); g.fill(); return (v = std({ map: toTex(c), roughness: 0.9 })); }; })();

/** Row of 斗拱 bracket sets along a rectangle's perimeter at height y. */
export function brackets(b: Batch, cx: number, cz: number, w: number, d: number, y: number, ry: number, spacing = 0.9, size = 0.42) {
  const mats = tmats();
  bracketRing(b, mat4(cx, 0, cz, ry), w, d, y - size * 0.275, spacing, size, mats.bracketBlue, mats.bracket);
}

/**
 * A timber hall: stone platform, red columns, lattice doors, painted beams, brackets, curved roof.
 * Local frame: front faces +z (rotate with ry).
 */
export function hall(b: Batch, o: { x: number; z: number; w: number; d: number; colH: number; bays: number; roof: RoofKind; kind?: 'hip' | 'gable'; ry?: number; platform?: number; rise?: number; openFront?: boolean; plaque?: string; walls?: 'red' | 'brick' }) {
  const mats = tmats();
  const ry = o.ry ?? 0;
  const P = o.platform ?? 0.9;
  const m0 = mat4(o.x, 0, o.z, ry);
  const L = (x: number, y: number, z: number, rot = 0) => m0.clone().multiply(mat4(x, y, z, rot));
  // platform 台基 with steps
  b.add(new THREE.BoxGeometry(o.w + 3.2, P, o.d + 3.2), mats.stone, L(0, P / 2, 0), { uv: 'box', uvScale: 2.4 });
  b.add(new THREE.BoxGeometry(o.w + 3.4, 0.14, o.d + 3.4), mats.whiteStone, L(0, P, 0));
  const steps = Math.max(2, Math.round(P / 0.16));
  for (let s = 0; s < steps; s++) {
    const h = P - s * (P / steps);
    b.add(new THREE.BoxGeometry(o.w * 0.45, h, 0.32), mats.whiteStone, L(0, h / 2, o.d / 2 + 1.6 + 0.16 + s * 0.32));
  }
  // columns
  const bayW = o.w / o.bays;
  const cols: [number, number][] = [];
  for (let i = 0; i <= o.bays; i++) { const x = -o.w / 2 + i * bayW; cols.push([x, o.d / 2], [x, -o.d / 2]); }
  const sideBays = Math.max(1, Math.round(o.d / bayW));
  for (let j = 1; j < sideBays; j++) { const z = -o.d / 2 + (j * o.d) / sideBays; cols.push([o.w / 2, z], [-o.w / 2, z]); }
  const colR = Math.max(0.22, o.colH * 0.055);
  for (const [x, z] of cols) {
    b.add(new THREE.CylinderGeometry(colR, colR * 1.08, o.colH, 14), mats.column, L(x, P + o.colH / 2, z));
    b.add(new THREE.CylinderGeometry(colR * 1.5, colR * 1.6, 0.22, 14), mats.whiteStone, L(x, P + 0.11, z));
  }
  // walls / doors set back 0.9 m behind the front colonnade
  const inset = 1.1;
  const wd = o.d - inset * 2, ww = o.w - 0.6;
  const wallMat = o.walls === 'brick' ? mats.greyBrick : mats.redWall;
  if (!o.openFront) {
    // front lattice doors
    const doorH = o.colH * 0.88;
    b.add(new THREE.PlaneGeometry(ww, doorH), mats.lattice, L(0, P + doorH / 2, o.d / 2 - inset), { uvScale: [o.bays * 4, 1] });
    b.add(new THREE.BoxGeometry(ww, o.colH - doorH, 0.3), wallMat, L(0, P + doorH + (o.colH - doorH) / 2, o.d / 2 - inset), { uv: 'box', uvScale: 2 });
    // side + back walls
    b.add(new THREE.BoxGeometry(0.5, o.colH, wd), wallMat, L(o.w / 2 - 0.3, P + o.colH / 2, 0), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(0.5, o.colH, wd), wallMat, L(-o.w / 2 + 0.3, P + o.colH / 2, 0), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(ww, o.colH, 0.5), wallMat, L(0, P + o.colH / 2, -o.d / 2 + inset - 0.6), { uv: 'box', uvScale: 2 });
    // dark interior volume so gaps never show sky
    b.add(new THREE.BoxGeometry(ww - 1, o.colH - 0.2, wd - 0.6), std({ color: 0x1a1210, roughness: 1 }), L(0, P + o.colH / 2, -0.2));
  }
  // beams 额枋 with painted band (wraps around)
  const bh = Math.max(0.45, o.colH * 0.12);
  const beamY = P + o.colH - bh / 2;
  b.add(new THREE.BoxGeometry(o.w + colR * 2, bh, 0.42), mats.beam, L(0, beamY, o.d / 2), { uvScale: [o.w / 3, 1] });
  b.add(new THREE.BoxGeometry(o.w + colR * 2, bh, 0.42), mats.beam, L(0, beamY, -o.d / 2), { uvScale: [o.w / 3, 1] });
  b.add(new THREE.BoxGeometry(0.42, bh, o.d), mats.beam, L(o.w / 2, beamY, 0), { uvScale: [o.d / 3, 1] });
  b.add(new THREE.BoxGeometry(0.42, bh, o.d), mats.beam, L(-o.w / 2, beamY, 0), { uvScale: [o.d / 3, 1] });
  // 雀替 corner braces under beams
  for (const [x, z] of cols) {
    if (Math.abs(z) < o.d / 2 - 0.01) continue;
    for (const s of [-1, 1]) {
      if (Math.abs(x + s * 0.6) > o.w / 2 + 0.01) continue;
      b.add(new THREE.BoxGeometry(1.0, 0.28, 0.16), mats.gold, L(x + s * 0.55, beamY - bh / 2 - 0.16, z));
    }
  }
  // plate + brackets
  const plateY = P + o.colH;
  b.add(new THREE.BoxGeometry(o.w + 0.8, 0.22, o.d + 0.8), mats.bracket, L(0, plateY + 0.11, 0));
  brackets(b, o.x, o.z, o.w + 0.4, o.d + 0.4, plateY + 0.35, ry, Math.max(0.8, bayW / 3));
  // roof
  const over = Math.max(1.6, o.colH * 0.42);
  curvedRoof(b, { x: o.x, y: plateY + 1.1, z: o.z, w: o.w + over * 2, d: o.d + over * 2, rise: o.rise ?? (o.d + over * 2) * 0.33, kind: o.kind ?? 'hip', tiles: o.roof, ry, lift: over * 0.45 });
  // plaque 匾额
  if (o.plaque) {
    const tex = textTexture(o.plaque, { w: 512, h: 160, bg: '#1d3a78', color: '#f2cf6a', border: '#d6a640', font: KAI, stroke: '#7a5410' });
    const pm = std({ map: tex, roughness: 0.4, snow: 0 });
    b.add(new THREE.PlaneGeometry(o.w * 0.3, o.w * 0.3 * 0.31), pm, L(0, beamY + 0.1, o.d / 2 + 0.24 + 0.02));
  }
  return { top: plateY };
}

/** Square pavilion 亭 with pyramid roof and seats. */
export function pavilion(b: Batch, o: { x: number; z: number; size: number; colH: number; roof: RoofKind; ry?: number }) {
  const mats = tmats();
  const m0 = mat4(o.x, 0, o.z, o.ry ?? 0);
  const L = (x: number, y: number, z: number) => m0.clone().multiply(mat4(x, y, z));
  const s = o.size, P = 0.6;
  b.add(new THREE.BoxGeometry(s + 2, P, s + 2), mats.stone, L(0, P / 2, 0), { uv: 'box', uvScale: 2.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(0.2, 0.22, o.colH, 12), mats.column, L(sx * s / 2, P + o.colH / 2, sz * s / 2));
  }
  // 美人靠 benches between columns (three sides)
  for (const [x, z, w, d] of [[0, -s / 2, s, 0.4], [s / 2, 0, 0.4, s], [-s / 2, 0, 0.4, s]] as number[][]) {
    b.add(new THREE.BoxGeometry(w, 0.1, d), mats.column, L(x, P + 0.45, z));
    b.add(new THREE.BoxGeometry(w || 0.1, 0.45, d || 0.1), mats.column, L(x, P + 0.22, z));
  }
  const bh = 0.36;
  for (const [x, z, w, d] of [[0, s / 2, s, 0.26], [0, -s / 2, s, 0.26], [s / 2, 0, 0.26, s], [-s / 2, 0, 0.26, s]] as number[][]) {
    b.add(new THREE.BoxGeometry(w + 0.3, bh, d + 0.3), mats.beam, L(x, P + o.colH - bh / 2, z), { uvScale: [2, 1] });
  }
  brackets(b, o.x, o.z, s + 0.2, s + 0.2, P + o.colH + 0.15, o.ry ?? 0, s / 4, 0.32);
  curvedRoof(b, { x: o.x, y: P + o.colH + 0.75, z: o.z, w: s + 3.2, d: s + 3.2, rise: (s + 3.2) * 0.42, kind: 'pyramid', tiles: o.roof, ry: o.ry ?? 0, lift: 1.1 });
}

/**
 * The traditional main gate (东大门) as seen in photos: a long multi-bay gate hall with
 * red columns, blue-green painted beams, an orange glazed hip roof, a blue
 * "太和中学" plaque, red lanterns and dragon medallions on the side bays.
 * Local frame: passage runs along x, the facade faces +x (outward, east).
 */
export function traditionalGate(b: Batch, scene: THREE.Group, o: { x: number; z: number }) {
  const mats = tmats();
  const W = 34, D = 8.5, colH = 6.2, P = 0.35;
  // build in local frame facing +z then rotate so +z → +x (east)
  const ry = Math.PI / 2;
  const m0 = mat4(o.x, 0, o.z, ry);
  const L = (x: number, y: number, z: number) => m0.clone().multiply(mat4(x, y, z));
  b.add(new THREE.BoxGeometry(W + 3, P, D + 3), mats.stone, L(0, P / 2, 0), { uv: 'box', uvScale: 2.4 });
  const xs = [-17, -12.5, -8, -4, 4, 8, 12.5, 17];
  for (const x of xs) for (const z of [D / 2, -D / 2]) {
    b.add(new THREE.CylinderGeometry(0.34, 0.36, colH, 16), mats.column, L(x, P + colH / 2, z));
    b.add(new THREE.CylinderGeometry(0.52, 0.56, 0.3, 16), mats.whiteStone, L(x, P + 0.15, z));
  }
  // side bays: walls with dragon medallions (between -17..-8 and 8..17), white skirting
  const medal = (() => {
    const { c, g } = canvas(256);
    g.fillStyle = '#8f1a12'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#244f8a'; g.fillRect(10, 10, 236, 236);
    g.fillStyle = '#b8231a'; g.fillRect(22, 22, 212, 212);
    g.beginPath(); g.arc(128, 128, 84, 0, Math.PI * 2); g.fillStyle = '#e2b64a'; g.fill();
    g.lineWidth = 8; g.strokeStyle = '#2b6a9a'; g.stroke();
    g.beginPath(); g.arc(128, 128, 64, 0, Math.PI * 2); g.fillStyle = '#d33a26'; g.fill();
    g.strokeStyle = '#f2d27a'; g.lineWidth = 6;
    g.beginPath(); for (let k = 0; k < 40; k++) { const a = k * 0.42, r = 12 + k * 1.2; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.stroke();
    return toTex(c, { wrap: false });
  })();
  const medalMat = std({ map: medal, roughness: 0.5, snow: 0 });
  for (const sx of [-1, 1]) {
    const cx = sx * 12.5;
    b.add(new THREE.BoxGeometry(8.2, colH - 1.2, 0.5), mats.redWall, L(cx, P + (colH - 1.2) / 2, 0), { uv: 'box', uvScale: 2 });
    b.add(new THREE.BoxGeometry(8.4, 1.0, 0.6), mats.whiteWall, L(cx, P + 0.5, 0));
    for (const zx of [-1, 1]) for (const k of [-2.1, 2.1]) {
      b.add(new THREE.PlaneGeometry(2.6, 2.6), medalMat, m0.clone().multiply(mat4(cx + k, P + 3.1, zx * 0.27, zx > 0 ? 0 : Math.PI)));
    }
  }
  // central passage: retractable gate on the inner line + guard booth sits behind
  // beams
  const beamY = P + colH - 0.35;
  for (const z of [D / 2, -D / 2]) {
    b.add(new THREE.BoxGeometry(W + 0.8, 0.7, 0.45), mats.beam, L(0, beamY, z), { uvScale: [W / 3, 1] });
    b.add(new THREE.BoxGeometry(W + 0.8, 0.4, 0.4), mats.beam, L(0, beamY - 1.0, z), { uvScale: [W / 3, 1] });
    // hanging fretwork 挂落 under the beam in the central bay
    b.add(new THREE.BoxGeometry(7.6, 0.5, 0.12), mats.gold, L(0, beamY - 1.45, z));
  }
  for (const x of [W / 2, -W / 2]) b.add(new THREE.BoxGeometry(0.45, 0.7, D), mats.beam, L(x, beamY, 0), { uvScale: [D / 3, 1] });
  b.add(new THREE.BoxGeometry(W + 1.2, 0.22, D + 1.2), mats.bracket, L(0, P + colH + 0.11, 0));
  brackets(b, o.x, o.z, W + 0.6, D + 0.6, P + colH + 0.36, ry, 0.95, 0.44);
  curvedRoof(b, { x: o.x, y: P + colH + 1.15, z: o.z, w: W + 4.6, d: D + 4.6, rise: 3.6, kind: 'hip', tiles: 'glazedOrange', ry, lift: 1.1 });
  // plaque: blue ground, gold characters, read right-to-left as on the real gate
  const plaque = textTexture('学中和太', { w: 1024, h: 256, bg: '#22428a', color: '#f4d36e', border: '#e0b44c', font: KAI, stroke: '#6b4a0e' });
  const pm = std({ map: plaque, roughness: 0.35, snow: 0, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: 0 });
  withNightEmissive(pm, 0.6);
  for (const z of [D / 2 + 0.26, -D / 2 - 0.26]) {
    b.add(new THREE.PlaneGeometry(7, 1.75), pm, m0.clone().multiply(mat4(0, beamY - 0.1, z, z > 0 ? 0 : Math.PI)));
  }
  // red lanterns with night glow
  const lanternMat = std({ color: 0xc81e14, roughness: 0.55, emissive: 0xff3a1a, emissiveIntensity: 0, snow: 0 });
  withNightEmissive(lanternMat, 2.2);
  for (const z of [D / 2 + 0.05, -D / 2 - 0.05]) for (const x of [-14.75, -10.25, -6, 6, 10.25, 14.75, -2, 2]) {
    b.add(new THREE.SphereGeometry(0.42, 14, 10), lanternMat, L(x, beamY - 1.65, z).multiply(mat4(0, 0, 0, 0, 1, 1.12, 1)));
    b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10), mats.gold, L(x, beamY - 1.18, z));
    b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), mats.gold, L(x, beamY - 0.95, z));
  }
  // retractable gate (伸缩门) across the central opening, half open
  const steel = std({ color: 0xb9bcbf, roughness: 0.3, metalness: 0.9 });
  for (let i = 0; i < 18; i++) {
    b.add(new THREE.BoxGeometry(0.06, 1.5, 0.06), steel, L(-3.6 + i * 0.22, P + 0.75, -D / 2 + 0.6));
  }
  b.add(new THREE.BoxGeometry(4.0, 0.12, 0.1), steel, L(-1.8, P + 1.45, -D / 2 + 0.6));
  b.add(new THREE.BoxGeometry(0.6, 1.7, 0.5), std({ color: 0x8a8d90, roughness: 0.4, metalness: 0.6 }), L(-3.8, P + 0.85, -D / 2 + 0.6));
  void scene;
}

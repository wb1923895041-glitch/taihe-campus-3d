import * as THREE from 'three';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';
import { seed, rand, rr } from '../core/random';
import type { Species } from './vegetation';

/* The shapes of the trees: numbers only, no pictures and no page, so that a worker can grow them (treeworker.ts) while the page builds the campus. */

export type Leafy = 'ash' | 'aspen' | 'oak' | 'pine' | 'willow' | 'palm';
type Part = { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] };
export type Grown = { wood: THREE.BufferGeometry[]; leaf: THREE.BufferGeometry[]; /** far shape of the many trees in the town's yards: trunk and a third of the sprigs */ yard?: [wood: THREE.BufferGeometry, leaf: THREE.BufferGeometry] }; // near, middle, far

/** preset, height in metres, spread relative to the preset, tweaks */
type Recipe = { preset: string; H: [number, number]; wide: number; leaf: Leafy; bark: string; set?: (o: any) => void };
export const RECIPES: Partial<Record<Species, Recipe>> = {
  camphor: { preset: 'Oak Medium', H: [9, 12], wide: 1.15, leaf: 'ash', bark: 'oak', set: o => { o.leaves.size = 2.3; o.leaves.sizeVariance = 0.4; o.leaves.count = 38; o.branch.start[1] = 0.42; o.branch.children[0] = 8; } },
  plane: { preset: 'Oak Medium', H: [10, 13], wide: 1.0, leaf: 'oak', bark: 'birch', set: o => { o.leaves.size = 2.3; o.leaves.sizeVariance = 0.4; o.leaves.count = 30; o.branch.children[0] = 7; } },
  ginkgo: { preset: 'Aspen Medium', H: [10, 13], wide: 1.0, leaf: 'aspen', bark: 'oak' },
  osmanthus: { preset: 'Ash Medium', H: [3.8, 5], wide: 1.25, leaf: 'ash', bark: 'oak', set: o => { o.branch.start[1] = 0.12; o.leaves.count = Math.max(o.leaves.count, 14); } },
  wintersweet: { preset: 'Bush 1', H: [2.6, 3.4], wide: 1.1, leaf: 'ash', bark: 'oak' },
  cedar: { preset: 'Pine Medium', H: [12, 16], wide: 1.15, leaf: 'pine', bark: 'pine', set: o => { o.branch.start[1] = 0.08; o.branch.children[0] = 95; o.leaves.count = 34; o.leaves.size = 1.9; } },
  metasequoia: { preset: 'Pine Medium', H: [17, 23], wide: 0.7, leaf: 'pine', bark: 'pine', set: o => { o.leaves.size = 2.2; } },
};
/** every nth sprig stays, enlarged so the crown keeps its fullness */
const THIN: [number, number][] = [[1, 1], [2, 1.32], [8, 2.3]];

/** length of the picture of willow twigs in metres */
export const TWIG = 8.5;

const up = new THREE.Vector3(0, 1, 0);
export function limb(out: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 6) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
  g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
  // bark uv scaled to metres
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, r0 * 8), uv.getY(i) * len / 1.5);
  out.push(g);
}

const empty = (): Part => ({ pos: [], nor: [], uv: [], col: [], idx: [] });
const geo = (p: Part) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
  if (p.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3)); g.setIndex(p.idx); return g;
};

/** Cards (each `n` vertices, first vertex set at its stem) thinned out for one distance; normals follow the crown, the inside of the crown is darker. */
function leaves(cards: { v: Float32Array; uv: Float32Array; idx: number[]; stem: THREE.Vector3; shade: [number, number] }[], c: THREE.Vector3, r: THREE.Vector3, [step, grow]: [number, number], inner = 0.36) {
  const p = empty(), n = new THREE.Vector3();
  for (let i = 0; i < cards.length; i += step) {
    const k = cards[i], base = p.pos.length / 3, m = k.v.length / 3;
    const out = Math.min(1.2, Math.hypot((k.stem.x - c.x) / r.x, (k.stem.y - c.y) / r.y, (k.stem.z - c.z) / r.z)), low = THREE.MathUtils.clamp((k.stem.y - c.y) / r.y * 0.5 + 0.5, 0, 1);
    const ao = THREE.MathUtils.lerp(inner, 1.08, THREE.MathUtils.smoothstep(out, 0.25, 1.0)) * THREE.MathUtils.lerp(0.72, 1.08, low) * k.shade[0];
    for (let q = 0; q < m; q++) {
      const x = k.stem.x + (k.v[q * 3] - k.stem.x) * grow, y = k.stem.y + (k.v[q * 3 + 1] - k.stem.y) * grow, z = k.stem.z + (k.v[q * 3 + 2] - k.stem.z) * grow;
      p.pos.push(x, y, z); n.set((x - c.x) / r.x, (y - c.y) / r.y + 0.25, (z - c.z) / r.z); n.x += k.shade[1]; n.z -= k.shade[1] * 0.7; n.normalize();
      p.nor.push(n.x, n.y, n.z); p.uv.push(k.uv[q * 2], k.uv[q * 2 + 1]); p.col.push(ao * (1 + k.shade[1] * 0.25), ao, ao * (1 - k.shade[1] * 0.3));
    }
    for (const j of k.idx) p.idx.push(base + j);
  }
  return geo(p);
}

/** Root flare: the foot of the trunk (axis from c0 to c1, radii r0 to r1) swells into lobes that run into the ground. Uses no random
    numbers, so the trees keep the shapes and places they had. */
function flare(p: Part, c0: THREE.Vector3, c1: THREE.Vector3, r0: number, r1: number, v: number, turns: number, rise: number) {
  const N = 40, M = 13, G = 0.2 /* the lawn hides this much */, top = Math.min(c1.y - c0.y, G + 0.5 + r0 * 2), base = p.pos.length / 3, lobes = 5 + v % 3, P: THREE.Vector3[] = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
    const t = j / M, y = top * (0.35 * t + 0.65 * t * t), k = y / (c1.y - c0.y), a = i / N * Math.PI * 2, out = Math.pow(1 - Math.max(0, y - G * 0.6) / (top - G * 0.6), 2.4), lobe = 0.5 + 0.5 * Math.sin(a * lobes + v * 1.7 + 0.8 * Math.sin(a * 2 + v)), rad = (r0 + (r1 - r0) * k) * (0.985 + 0.03 * (1 - t) + out * (0.3 + 0.55 * lobe));
    P.push(new THREE.Vector3(c0.x + (c1.x - c0.x) * k + Math.cos(a) * rad, c0.y + y, c0.z + (c1.z - c0.z) * k + Math.sin(a) * rad)); p.uv.push(i / N * turns, y / rise);
  }
  const at = (j: number, i: number) => P[j * (N + 1) + (i + N) % N], n = new THREE.Vector3(), u = new THREE.Vector3();
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { n.copy(at(Math.min(M, j + 1), i)).sub(at(Math.max(0, j - 1), i)); u.copy(at(j, i % N + 1)).sub(at(j, i % N - 1)); n.cross(u).normalize(); const q = P[j * (N + 1) + i]; p.pos.push(q.x, q.y, q.z); p.nor.push(n.x, n.y, n.z); }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; p.idx.push(a, c, b, b, c, d); }
}

/** Branches grow in tufts, which gave the crowns knobs with holes between them: sprigs that crowd each other move apart, some way along the
    crown, until the leaves lie evenly. `R` is the reach of a sprig in metres. No random numbers are drawn, so all else stays as it was. */
function spread(cards: { v: Float32Array; stem: THREE.Vector3 }[], R: number, clear: number) {
  const n = cards.length, from = cards.map(k => k.stem.clone()), d = new THREE.Vector3();
  const S = new Float64Array(n * 3), to = new Float64Array(n * 3), next = new Int32Array(n), at = new Int32Array(n * 3); cards.forEach((k, i) => k.stem.toArray(S, i * 3));
  for (let turn = 0; turn < 5; turn++) {
    // who stands in which cell: a chain per cell, in the order of the cards; one empty layer all round
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = 0, o = 0; i < n; i++, o += 3) { const x = at[o] = Math.floor(S[o] / R), y = at[o + 1] = Math.floor(S[o + 1] / R), z = at[o + 2] = Math.floor(S[o + 2] / R); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const ny = y1 - y0 + 3, nz = z1 - z0 + 3, cells = (x1 - x0 + 3) * ny * nz, first = new Int32Array(cells).fill(-1), last = new Int32Array(cells), key = (o: number) => ((at[o] - x0 + 1) * ny + at[o + 1] - y0 + 1) * nz + at[o + 2] - z0 + 1;
    for (let i = 0; i < n; i++) { const h = key(i * 3); next[i] = -1; if (first[h] < 0) first[h] = i; else next[last[h]] = i; last[h] = i; }
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const sx = S[o], sy = S[o + 1], sz = S[o + 2], home = key(o); let px = 0, py = 0, pz = 0, near = 0, tx = sx, ty = sy, tz = sz;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (let j = first[home + (a * ny + b) * nz + c]; j >= 0; j = next[j]) {
        if (j === i) continue; const x = sx - S[j * 3], y = sy - S[j * 3 + 1], z = sz - S[j * 3 + 2], l = Math.sqrt(x * x + y * y + z * z); if (l > R || l < 1e-5) continue; const k = (1 - l / R) / l; px += x * k; py += y * k; pz += z * k; near++; }
      if (near) { const k = R * 0.55 / Math.sqrt(near) / (1 + 0.5 * Math.sqrt(near)); tx += px * k; ty += py * k; tz += pz * k; }
      const f = from[i], x = tx - f.x, y = ty - f.y, z = tz - f.z, l = Math.sqrt(x * x + y * y + z * z); if (l > R * 0.95) { const k = R * 0.95 / l; tx = f.x + x * k; ty = f.y + y * k; tz = f.z + z * k; }
      to[o] = tx; to[o + 1] = ty; to[o + 2] = tz;
    }
    S.set(to);
  }
  cards.forEach((k, i) => k.stem.fromArray(S, i * 3));
  cards.forEach((k, i) => { d.copy(k.stem).sub(from[i]); let low = 1e9; for (let q = 1; q < k.v.length; q += 3) low = Math.min(low, k.v[q]); if (low + d.y < clear) { k.stem.y += clear - low - d.y; d.y = clear - low; } for (let q = 0; q < k.v.length; q += 3) { k.v[q] += d.x; k.v[q + 1] += d.y; k.v[q + 2] += d.z; } });
}

export function grow(sp: Species, v: number): Grown {
  const R = RECIPES[sp]!; seed(v * 911 + sp.length * 37);
  const t: any = new Tree(); const cut: number[] = [], orig = t.generateBranch.bind(t);
  t.generateBranch = (b: any) => { orig(b); cut[b.level] = t.branches.indices.length; };
  t.options.copy((TreePreset as any)[R.preset]); R.set?.(t.options); t.options.seed = v * 5179 + 311; t.options.leaves.billboard = 'double';
  const seg = t.options.branch.segments; seg[0] = 18; if (sp !== 'cedar' && sp !== 'metasequoia') seg[1] = Math.max(seg[1], 8); t.generate(); // rounder trunks; the count of sides draws no random numbers
  const bv: number[] = t.branches.verts, lv: number[] = t.leaves.verts;
  let top = 0, side = 0; for (let i = 0; i < lv.length; i += 3) { top = Math.max(top, lv[i + 1]); side = Math.max(side, Math.hypot(lv[i], lv[i + 2])); }
  const H = rr(...R.H), s = H / top, w = s * R.wide;
  const wood = [cut.length - 1, Math.min(2, cut.length - 1), Math.min(1, cut.length - 1), 0].map((lvl, k) => {
    const p = empty(), low = ({ camphor: 2.4, plane: 2.4, ginkgo: 2.4, cedar: 2.1, metasequoia: 2 } as any)[sp] ?? -1, end = k === 2 && cut.length === 2 ? cut[0] : cut[lvl]; let m = 0; for (let i = 0; i < end; i++) m = Math.max(m, t.branches.indices[i] + 1);
    for (let i = 0; i < m; i++) p.pos.push(bv[i * 3] * w, bv[i * 3 + 1] * s - 0.15, bv[i * 3 + 2] * w);
    p.nor = t.branches.normals.slice(0, m * 3); p.uv = t.branches.uvs.slice(0, m * 2); p.idx = t.branches.indices.slice(0, end);
    // hanging twigs below head height are cut like a gardener would; the trunk stays
    if (low > 0) { const keep: number[] = []; for (let i = 0; i < end; i += 3) if (i < cut[0] || Math.min(p.pos[p.idx[i] * 3 + 1], p.pos[p.idx[i + 1] * 3 + 1], p.pos[p.idx[i + 2] * 3 + 1]) > low) keep.push(p.idx[i], p.idx[i + 1], p.idx[i + 2]); p.idx = keep; }
    if (k < 2 && sp !== 'wintersweet') { const ring = (q: number) => { const c = new THREE.Vector3(), o = q * 19; for (let i = 0; i < 18; i++) c.add(new THREE.Vector3(p.pos[(o + i) * 3], p.pos[(o + i) * 3 + 1], p.pos[(o + i) * 3 + 2]).multiplyScalar(1 / 18)); return { c, r: Math.hypot(p.pos[o * 3] - c.x, p.pos[o * 3 + 2] - c.z) }; }, a = ring(0), b = ring(1); flare(p, a.c, b.c, a.r, b.r, v, 1, b.c.y - a.c.y); }
    return geo(p);
  });
  const cards: Parameters<typeof leaves>[0] = []; let lo = 1e9;
  const clear = { camphor: 2.9, plane: 3, ginkgo: 2.8, metasequoia: 2.6, cedar: 2.0 }[sp as 'camphor'] ?? 0; // walkers pass underneath
  for (let i = 0; i < lv.length; i += 24) {
    if (Math.min(lv[i + 1], lv[i + 4], lv[i + 7], lv[i + 10]) * s < clear) continue;
    const a = new Float32Array(24); for (let q = 0; q < 8; q++) { a[q * 3] = lv[i + q * 3] * w; a[q * 3 + 1] = lv[i + q * 3 + 1] * s; a[q * 3 + 2] = lv[i + q * 3 + 2] * w; lo = Math.min(lo, a[q * 3 + 1]); }
    cards.push({ v: a, uv: new Float32Array(t.leaves.uvs.slice(i / 3 * 2, i / 3 * 2 + 16)), idx: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], stem: new THREE.Vector3((a[3] + a[6]) / 2, (a[4] + a[7]) / 2, (a[5] + a[8]) / 2), shade: [rr(0.8, 1.2), rr(-0.35, 0.35)] });
  }
  if (sp === 'camphor' || sp === 'plane' || sp === 'osmanthus' || sp === 'ginkgo') spread(cards, sp === 'osmanthus' ? 0.5 : 0.95, clear);
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; } // thinning takes sprigs from all over
  const c = new THREE.Vector3(0, (lo + H) / 2, 0), r = new THREE.Vector3(side * w * 0.9, (H - lo) / 2, side * w * 0.9);
  return { wood: wood.slice(0, 3), leaf: THIN.map(k => leaves(cards, c, r, k)), yard: [wood[3], leaves(cards, c, r, [24, 3.7])] };
}

/** Old weeping willows as they stand round the lake in the photographs: some fourteen metres high, a broad dome from which long curtains
    of twigs hang in separate falls, bright where they catch the sun and nearly black between and behind them. */
export function willow(v: number): Grown {
  seed(v * 409 + 5); const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), wood: THREE.BufferGeometry[] = [];
  const H = rr(13.2, 15.2), R = rr(5.0, 6.0), lx = rr(-0.7, 0.7), lz = rr(-0.7, 0.7), top = V(lx, rr(3.0, 3.8), lz), mid = V(lx * 0.35 + rr(-0.15, 0.15), top.y * 0.55, lz * 0.35);
  limb(wood, V(0, -0.3, 0), mid, 0.36, 0.29, 20); limb(wood, mid, top, 0.29, 0.25, 20);
  { const f = empty(), g0 = V(0, -0.1, 0); flare(f, g0, mid, 0.352, 0.29, v, 2.88, 1.5); wood.push(geo(f)); }
  // big lobes make the outline uneven, like several crowns grown into one
  const lobes = [0, 1, 2, 3].map(i => ({ a: i * 1.571 + rr(-0.4, 0.4), k: rr(0.74, 1.08) })), dome = (a: number, r: number) => { let k = 0, w = 0; for (const l of lobes) { const q = Math.pow(Math.cos((a - l.a) / 2), 6); k += q * l.k; w += q; } return { reach: R * (0.55 + 0.45 * k / w) * r, y: H * (k / w * 0.35 + 0.65) * (1 - 0.40 * Math.pow(r, 2.4)) }; };
  const cards: Parameters<typeof leaves>[0] = [], falls: { p: THREE.Vector3; r: number }[] = [], F = 44, arms: THREE.Vector3[] = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + rr(-0.25, 0.25), d = dome(a, rr(0.42, 0.62)), p1 = top.clone().add(V(Math.cos(a) * d.reach * 0.35, (d.y - top.y) * 0.52, Math.sin(a) * d.reach * 0.35)), p2 = V(lx + Math.cos(a) * d.reach, d.y - 0.35, lz + Math.sin(a) * d.reach); limb(wood, top, p1, 0.19, 0.11, 10); limb(wood, p1, p2, 0.11, 0.04, 7); arms.push(p1, p2); }
  for (let i = 0; i < F; i++) {
    const r = Math.sqrt((i + 0.5) / F), a = i * 2.39996 + rr(-0.2, 0.2), d = dome(a, r), p = V(lx + Math.cos(a) * d.reach, d.y + rr(-0.5, 0.35), lz + Math.sin(a) * d.reach); falls.push({ p, r });
    let from = arms[0]; for (const q of arms) if (q.distanceToSquared(p) < from.distanceToSquared(p)) from = q; if (from.distanceTo(p) > 0.6) limb(wood, from, p, 0.045, 0.014, 4);
  }
  const hang = (x: number, y0: number, z: number, L: number, turn: number, shade: [number, number]) => {
    const g = new THREE.PlaneGeometry(rr(0.42, 0.66), L, 1, 5), pos = g.attributes.position, uv = g.attributes.uv, away = Math.atan2(x - lx, z - lz), span = Math.min(1, L / TWIG), off = rand() * (1 - span), out = rr(0.25, 0.65), flip = rand() < 0.5;
    for (let j = 0; j < pos.count; j++) { const t0 = 0.5 - pos.getY(j) / L; pos.setY(j, 0.22 * Math.sin(Math.min(1, t0 * 5) * Math.PI) - t0 * L); pos.setZ(j, out * Math.sin(Math.min(1, t0 * 2.6) * Math.PI / 2)); if (t0 < 0.01) pos.setX(j, pos.getX(j) * 0.2); /* twigs spring from one spot: a straight upper edge would show as a tile */ uv.setY(j, span * (1 - t0) + (t0 > 0.99 ? 0 : off * (1 - t0))); if (flip) uv.setX(j, 1 - uv.getX(j)); }
    g.rotateY(away + turn); g.translate(x, y0, z); cards.push({ v: pos.array as Float32Array, uv: uv.array as Float32Array, idx: Array.from(g.index!.array), stem: V(x, y0, z), shade });
  };
  for (const { p, r } of falls) {
    const tone = rr(0.62, 1.12), low = r > 0.6 ? rr(1.0, 4.2) : rr(2.8, 5.4), n = r > 0.5 ? 17 : 12;
    for (let i = 0; i < n; i++) { const a = rand() * Math.PI * 2, d = 0.72 * Math.sqrt(rand()), y0 = p.y + rr(-0.55, 0.3) - d * 0.35, L = Math.min(9, (y0 - low) * rr(0.62, 1)); if (L > 1) hang(p.x + Math.cos(a) * d, y0, p.z + Math.sin(a) * d, L, rr(-1.0, 1.0), [rr(0.90, 1.08) * tone, rr(-0.22, 0.22)]); }
    // tips reach on below the top of the fall, so that the dome is closed and no bare tops show
    for (let i = 0; i < 3; i++) hang(p.x + rr(-0.7, 0.7), p.y + rr(0.05, 0.4), p.z + rr(-0.7, 0.7), rr(1.4, 2.6), rr(-1.6, 1.6), [rr(0.98, 1.1) * tone, rr(-0.2, 0.2)]);
  }
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  const c = V(lx, H * 0.55, lz), r = V(R, H * 0.46, R), w = joined(wood);
  // twigs only get wider, never longer
  const wide = (k: number) => cards.map(q => { if (k === 1) return q; const a = q.v.slice(); for (let j = 0; j < a.length / 3; j += 2) { const mx = (a[j * 3] + a[j * 3 + 3]) / 2, mz = (a[j * 3 + 2] + a[j * 3 + 5]) / 2; for (const o of [0, 3]) { a[j * 3 + o] = mx + (a[j * 3 + o] - mx) * k; a[j * 3 + 2 + o] = mz + (a[j * 3 + 2 + o] - mz) * k; } } return { ...q, v: a }; });
  return { wood: [w, w, w], leaf: [leaves(cards, c, r, [1, 1], 0.16), leaves(wide(1.6), c, r, [2, 1], 0.16), leaves(wide(2.3), c, r, [4, 1], 0.16)] };
}
function joined(list: THREE.BufferGeometry[]) {
  const p = empty(); for (const g of list) { const b = p.pos.length / 3; p.pos.push(...g.attributes.position.array); p.nor.push(...g.attributes.normal.array); p.uv.push(...g.attributes.uv.array); for (const i of g.index!.array) p.idx.push(b + i); } return geo(p);
}

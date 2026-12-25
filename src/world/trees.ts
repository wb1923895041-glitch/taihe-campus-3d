import * as THREE from 'three';
import { SWEPT } from './ways';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';
import { std } from '../core/materials';
import { file } from '../core/files';
import { T, seed, rand, rr, canvas, toTex } from '../core/textures';
import { lakeWindow } from './lake';
import { PALETTES, limb, buildTree, windUniform, type Placement, type Season, type Species } from './vegetation';

/* Trees grown with EZ-Tree (MIT, github.com/dgreenheck/ez-tree): real branching, photographed bark and leaf sprigs.
   Willows, palms and cloud pines keep their own skeletons, which EZ-Tree has no counterpart for. */

type Leafy = 'ash' | 'aspen' | 'oak' | 'pine' | 'willow' | 'palm';
type Part = { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] };
type Grown = { wood: THREE.BufferGeometry[]; leaf: THREE.BufferGeometry[]; /** far shape of the many trees in the town's yards: trunk and a third of the sprigs */ yard?: [wood: THREE.BufferGeometry, leaf: THREE.BufferGeometry] }; // near, middle, far

/** preset, height in metres, spread relative to the preset, tweaks */
type Recipe = { preset: string; H: [number, number]; wide: number; leaf: Leafy; bark: string; set?: (o: any) => void };
const RECIPES: Partial<Record<Species, Recipe>> = {
  camphor: { preset: 'Oak Medium', H: [9, 12], wide: 1.15, leaf: 'ash', bark: 'oak', set: o => { o.leaves.size = 2.3; o.leaves.sizeVariance = 0.4; o.leaves.count = 38; o.branch.start[1] = 0.42; o.branch.children[0] = 8; } },
  plane: { preset: 'Oak Medium', H: [10, 13], wide: 1.0, leaf: 'oak', bark: 'birch', set: o => { o.leaves.size = 2.3; o.leaves.sizeVariance = 0.4; o.leaves.count = 30; o.branch.children[0] = 7; } },
  ginkgo: { preset: 'Aspen Medium', H: [10, 13], wide: 1.0, leaf: 'aspen', bark: 'oak' },
  osmanthus: { preset: 'Ash Medium', H: [3.8, 5], wide: 1.25, leaf: 'ash', bark: 'oak', set: o => { o.branch.start[1] = 0.12; o.leaves.count = Math.max(o.leaves.count, 14); } },
  wintersweet: { preset: 'Bush 1', H: [2.6, 3.4], wide: 1.1, leaf: 'ash', bark: 'oak' },
  cedar: { preset: 'Pine Medium', H: [12, 16], wide: 1.15, leaf: 'pine', bark: 'pine', set: o => { o.branch.start[1] = 0.08; o.branch.children[0] = 95; o.leaves.count = 34; o.leaves.size = 1.9; } },
  metasequoia: { preset: 'Pine Medium', H: [17, 23], wide: 0.7, leaf: 'pine', bark: 'pine', set: o => { o.leaves.size = 2.2; } },
};
const LEAF: Record<Species, Leafy> = { camphor: 'ash', plane: 'oak', ginkgo: 'aspen', osmanthus: 'ash', wintersweet: 'ash', cedar: 'pine', metasequoia: 'pine', pine: 'pine', willow: 'willow', palm: 'palm' };
/** every nth sprig stays, enlarged so the crown keeps its fullness */
const THIN: [number, number][] = [[1, 1], [2, 1.32], [8, 2.3]];

export const leafSun = { value: new THREE.Vector3(0, 1, 0) };
const maps: Record<string, { map: { value: THREE.Texture | null }; lum: { value: number } }> = {};
const barks: Record<string, any> = {};

/** The sprig pictures: colour is spread under the transparent parts (no pale rims) and the mean brightness is noted. */
function prepare(im: CanvasImageSource & { width: number; height: number }) {
  const S = 1024, { c, g } = canvas(S); g.clearRect(0, 0, S, S); g.drawImage(im, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S), p = d.data; let r = 0, gg = 0, b = 0, n = 0, lum = 0;
  const lin = (v: number) => Math.pow(v / 255, 2.2);
  for (let i = 0; i < p.length; i += 16) if (p[i + 3] > 200) { r += p[i]; gg += p[i + 1]; b += p[i + 2]; lum += 0.2126 * lin(p[i]) + 0.7152 * lin(p[i + 1]) + 0.0722 * lin(p[i + 2]); n++; }
  r /= n; gg /= n; b /= n;
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, a = p[i + 3] / 255; out[o] = r + (p[i] - r) * a; out[o + 1] = gg + (p[i + 1] - gg) * a; out[o + 2] = b + (p[i + 2] - b) * a; out[o + 3] = p[i + 3]; }
  const t = new THREE.DataTexture(out, S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return { t, lum: lum / n };
}

/** Hanging willow twigs with long narrow leaves, drawn in metres: 0.56 m across, `TWIG` metres long. */
const TWIG = 8.5;
function willowTexture() {
  const W = 1024, H = 2048, { c, g } = canvas(W, H); g.clearRect(0, 0, W, H); seed(77); g.scale(W / 0.56, H / TWIG);
  for (let s = 0; s < 11; s++) {
    let x = 0.03 + s / 10 * 0.50 + rr(-0.015, 0.015); const len = TWIG * rr(0.72, 0.99), tw = rr(-0.0012, 0.0012), old = rr(0.72, 1.1);
    const pts: [number, number][] = []; for (let y = 0; y < len; y += 0.045) { x += tw + rr(-0.0022, 0.0022); pts.push([Math.min(0.545, Math.max(0.015, x)), y]); }
    g.strokeStyle = '#5a5530'; g.lineWidth = 0.004; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke();
    for (const [a, b] of pts) for (const side of [-1, 1]) { if (rand() < 0.22) continue;
      const l = rr(0.075, 0.125) * (1 - 0.35 * b / TWIG), v = Math.floor(rr(62, 178) * old); g.save(); g.translate(a, b + rr(-0.012, 0.012)); g.rotate(-side * rr(0.15, 0.62));
      g.fillStyle = `rgb(${Math.floor(v * 0.84)},${v},${Math.floor(v * 0.44)})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0.0085, l * 0.4, 0, l); g.quadraticCurveTo(-0.0085, l * 0.4, 0, 0); g.fill();
      g.restore(); }
  }
  return c;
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

function grow(sp: Species, v: number): Grown {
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
  t.options.branch.levels = 0; t.options.leaves.count = 0; // from here on only its pictures are wanted, not another tree
  if (!barks[R.bark]) { t.options.bark.type = R.bark; t.options.bark.textureScale = { x: 1, y: R.bark === 'birch' ? 1 : 2 }; t.generate(); const m = t.branchesMesh.material; barks[R.bark] = { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap }; }
  if (!maps[R.leaf]) { t.options.leaves.type = R.leaf; t.generate(); maps[R.leaf] = { map: { value: t.leavesMesh.material.map }, lum: { value: 0.15 } }; }
  return { wood: wood.slice(0, 3), leaf: THIN.map(k => leaves(cards, c, r, k)), yard: [wood[3], leaves(cards, c, r, [24, 3.7])] };
}

/** Old weeping willows as they stand round the lake in the photographs: some fourteen metres high, a broad dome from which long curtains
    of twigs hang in separate falls, bright where they catch the sun and nearly black between and behind them. */
function willow(v: number): Grown {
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
/** palms and cloud pines: the earlier skeletons, with a crown shade */
function kept(sp: Species, v: number): Grown {
  const { wood, leaf } = buildTree(sp, v); leaf.computeBoundingBox(); const b = leaf.boundingBox!, n = leaf.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.fill(THREE.MathUtils.lerp(0.62, 1.1, (leaf.attributes.position.getY(i) - b.min.y) / (b.max.y - b.min.y)), i * 3, i * 3 + 3);
  leaf.setAttribute('color', new THREE.BufferAttribute(col, 3)); return { wood: [wood, wood, wood], leaf: [leaf, leaf, leaf] };
}

const up = new THREE.Vector3(0, 1, 0), _c = new THREE.Vector3(), _ball = new THREE.Sphere(), _fr = new THREE.Frustum(), _fl = new THREE.Frustum(), _mx = new THREE.Matrix4(), MIRROR_Y = -0.57;
/** snow on the needles and evergreen leaves (kept apart from the ground's, which the relighting lays itself) */
export const leafSnow = { value: 0 };
export class Trees {
  group = new THREE.Group();
  /** the shapes the pictures were drawn from: only for telling which part of a picture a tree covers */
  private sets: { sp: Species; at: THREE.Vector3[]; m: THREE.Matrix4[]; tint: THREE.Color[]; size: number[]; wood: THREE.InstancedMesh[]; leaf: THREE.InstancedMesh[]; lvl: Int8Array; /** middle and reach of the shape, and who stands where in the buffers */ mid: number; r: number; order: number[][]; /** who is mirrored in the lake, middle and far shape, and the meshes drawn there only */ twin: { wood: THREE.InstancedMesh; leaf: THREE.InstancedMesh; who: number[] }[] }[] = [];
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private last = new THREE.Vector3(1e9, 0, 0); private lastK = 0;
  /** how many of each mesh, counted from the front, the view (0) and the shadow map (1) need; `count` itself always says how many stand there */
  private need = new WeakMap<THREE.InstancedMesh, [number, number]>(); private wide = new THREE.PerspectiveCamera(); private eye: THREE.Camera | null = null; private at = new THREE.Vector3(); private turn = new THREE.Quaternion(); private lens = new THREE.Matrix4(); private sunAt = new THREE.Vector3(1e9, 0, 0); private sunTo = new THREE.Vector3(1e9, 0, 0); private sunR = 0;
  /** the camera the lake is mirrored with, see lake.ts */
  mirror: THREE.Camera | null = null;
  season: Season = 'summer'; ready: Promise<void>;

  constructor(placements: Placement[]) {
    this.group.name = 'trees'; const by = new Map<string, Placement[]>();
    for (const p of placements) { const k = p.sp + ':' + Math.floor(Math.abs(Math.sin(p.x * 12.9 + p.z * 78.2)) * 3) + (p.yard ? ':yard' : ''); (by.get(k) ?? by.set(k, []).get(k)!).push(p); }
    maps.willow = { map: { value: null }, lum: { value: 0.2 } }; maps.palm = { map: { value: T.frond().map }, lum: { value: 0.12 } };
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), woods = new Map<string, THREE.Material>(), grown = new Map<string, Grown>();
    for (const [key, list] of by) {
      const [sp, vs, yard] = key.split(':') as [Species, string, string?], v = +vs + 1; let g = grown.get(sp + v); if (!g) grown.set(sp + v, g = sp === 'willow' ? willow(v) : RECIPES[sp] ? grow(sp, v) : kept(sp, v));
      if (yard && g.yard) g = { wood: [g.wood[0], g.wood[1], g.yard[0]], leaf: [g.leaf[0], g.leaf[1], g.yard[1]] };
      const bk = sp === 'willow' ? 'willow' : sp === 'palm' ? 'palm' : RECIPES[sp]?.bark ?? 'pine';
      if (!woods.has(bk)) {
        let set = barks[bk];
        if (!set && bk !== 'palm') { const t: any = new Tree(); t.options.branch.levels = 0; t.options.bark.type = bk; t.options.leaves.count = 0; t.generate(); const m = t.branchesMesh.material; set = barks[bk] = { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap }; }
        if (!set) { const t = T.bark('light'); set = { map: t.map, normalMap: t.normal }; }
        const m = std({ ...set, roughness: 0.95, color: ({ birch: 0xb9b3a4, oak: 0x848c8b, willow: 0x939693, pine: 0x767f80 } as Record<string, number>)[bk] ?? 0xffffff }); m.name = 'bark_' + bk; woods.set(bk, m);
      }
      const make = (geos: THREE.BufferGeometry[], m: THREE.Material) => geos.map(x => { const i = new THREE.InstancedMesh(x, m, list.length); i.count = 0; i.castShadow = i.receiveShadow = true; i.frustumCulled = false; this.sparing(i); this.group.add(i); return i; });
      let y0 = 1e9, y1 = -1e9, reach = 0; for (const x of [...g.wood, ...g.leaf]) { x.computeBoundingBox(); const b = x.boundingBox!; y0 = Math.min(y0, b.min.y); y1 = Math.max(y1, b.max.y); reach = Math.max(reach, -b.min.x, b.max.x, -b.min.z, b.max.z); }
      const set = { mid: (y0 + y1) / 2, r: Math.hypot(reach * Math.SQRT2, (y1 - y0) / 2), order: [[], [], []] as number[][], sp, at: list.map(p => new THREE.Vector3(p.x, 5 * p.s, p.z)), size: list.map(p => p.s), lvl: new Int8Array(list.length).fill(-1),
        m: list.map(p => new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.r ?? Math.abs(Math.sin(p.x * 3.1 + p.z * 1.7)) * Math.PI * 2), sc.setScalar(p.s))),
        tint: list.map(p => { const a = Math.abs(Math.sin(p.x * 0.7 + p.z * 1.3)), h = Math.sin(p.x * 2.3 - p.z * 1.9); return new THREE.Color(0.84 + a * 0.3 + h * 0.07, 0.86 + a * 0.28, 0.84 + a * 0.26 - h * 0.05); }),
        wood: make(g.wood, woods.get(bk)!), leaf: make(g.leaf, this.mat(sp, 'summer')), twin: [] as { wood: THREE.InstancedMesh; leaf: THREE.InstancedMesh; who: number[] }[] };
      // ripples blur what the lake shows, so the nearest trees stand in it in their middle shape, those further off in the far one
      for (const l of [1, 2]) { const [wood, leaf] = [make([g.wood[l]], woods.get(bk)!)[0], make([g.leaf[l]], this.mat(sp, 'summer'))[0]], t = { wood, leaf, who: [] as number[] }; for (const x of [wood, leaf]) { x.castShadow = false; x.visible = false; this.only(x, t); } leaf.renderOrder = 1; set.twin.push(t); }
      for (const x of set.leaf) x.renderOrder = 1; // after the buildings: leaves hidden behind them are not coloured in
      this.sets.push(set);
    }
    this.ready = this.load();
  }

  private async load() {
    // in the built page EZ-Tree's pictures come from files of their own, see vite.config.ts
    const g = globalThis as any, waits = g.__treeWaits as [THREE.Texture, string][] | undefined;
    if (waits) { await file('trees', 'trees_2'); await Promise.all(waits.map(async ([t, key]) => { const src = g.__TREES[key.slice(5)]; if (!src) return; const im = new Image(); im.src = src; await im.decode().catch(() => new Promise(r => (im.onload = r))); t.image = im; t.needsUpdate = true; })); delete g.__treeWaits; delete g.__TREES; }
    const wait = async (t: THREE.Texture) => { for (let i = 0; i < 400 && !((t.image as any)?.width); i++) await new Promise(r => setTimeout(r, 15)); };
    for (const b of Object.values(barks)) for (const t of Object.values(b) as THREE.Texture[]) await wait(t);
    for (const [k, m] of Object.entries(maps)) {
      if (k === 'palm') continue; if (k !== 'willow') await wait(m.map.value!);
      const p = prepare(k === 'willow' ? willowTexture() : m.map.value!.image as any); m.map.value = p.t; m.lum.value = p.lum;
    }
    for (const [k, m] of this.mats) { m.map = maps[LEAF[k.split('|')[0] as Species]].map.value; m.needsUpdate = true; }
  }

  private mat(sp: Species, season: Season) {
    const key = sp + '|' + season; let m = this.mats.get(key); if (m) return m;
    const kind = LEAF[sp], src = maps[kind], pal = PALETTES[sp][season] ?? PALETTES[sp].summer!, tint = new THREE.Color(0, 0, 0);
    for (const c of pal) tint.add(new THREE.Color(c)); tint.multiplyScalar(({ camphor: 0.56, plane: 0.62, osmanthus: 0.85, cedar: 0.62, metasequoia: 0.75, ginkgo: 0.8, willow: 0.62, pine: 0.8 } as Partial<Record<Species, number>>)[sp]! / pal.length || 1 / pal.length);
    { const l = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722; tint.lerp(new THREE.Color(l * 1.04, l, l * 0.92), 0.32); }
    m = std({ map: src.map.value, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.7, snow: 0.75, vertexColors: true });
    const prev = (m as any).onBeforeCompile;
    (m as any).onBeforeCompile = (sh: any, r: any) => {
      prev(sh, r); Object.assign(sh.uniforms, { uWind: windUniform, uLum: src.lum, uTint: { value: tint }, uLeafSun: leafSun, uSnow: leafSnow });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float wph = position.x * 0.35 + position.z * 0.27; float flut = position.x * 5.1 + position.y * 3.7 + position.z * 4.3;
        #ifdef USE_INSTANCING
          wph += instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.07;
        #endif
        float reach = max(position.y, 0.0) * 0.1;
        transformed.x += (sin(uWind * 1.3 + wph) * ${sp === 'willow' ? '0.26' : '0.05'} + sin(uWind * 3.1 + flut) * 0.012) * reach;
        transformed.z += (cos(uWind * 1.1 + wph * 1.3) * 0.05 + cos(uWind * 2.7 + flut) * 0.012) * reach;`);
      // snow lies in clumps on the sprays, more towards the top, never as one white cap
      sh.fragmentShader = sh.fragmentShader.replace('float snowAmt = snowCover();', `float clump = snowNoise(vSnowP.xz * 2.1 + vSnowP.y * 1.7) * 0.6 + snowNoise(vSnowP.zy * 6.3 + vSnowP.x * 4.0) * 0.4; float snowAmt = uSnow * uSnowMask * ${sp === 'willow' ? '0.7 * smoothstep(0.62, 1.0, clump * 0.55 + 0.45 * snowNoise(vec2((vSnowP.x + vSnowP.z) * 9.0, vSnowP.y * 1.3)) + vSnowN.y * 0.30)' /* bare hanging twigs hold only threads of it */ : 'smoothstep(0.52, 0.86, clump + vSnowN.y * 0.26)'};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLum; uniform vec3 uTint, uLeafSun;\nvec2 sprig(vec2 t, float k){ return fract(vec2(dot(t, vec2(0.381, 0.619)) + k * 5.3, dot(t, vec2(0.729, 0.273)) + k * 8.9)); }')
        .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = 1.0; { vec2 tz = vec2(textureSize(map, 0)); vec2 dx = dFdx(vMapUv) * tz, dy = dFdy(vMapUv) * tz; float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); ${sp === 'willow' || kind === 'palm' ? '' : `
          // further off a sprig closes up into one big blot: change over to sprigs of half and a quarter of the size, so that crowns keep a fine grain
          float k2 = smoothstep(0.9, 2.1, lod), k3 = smoothstep(1.9, 2.9, lod); if (k2 > 0.0) { 
          // some of the small sprigs are left out and each has its own tone, or a card would still read as one soft puff
            vec2 h2 = sprig(floor(vMapUv * 2.0), vColor.g); float a2 = texture2D(map, vMapUv * 2.0).a * (1.0 + (lod + 1.0) * 0.10) * step(0.24, h2.x), tone = h2.y;
            if (k3 > 0.0) { vec2 h4 = sprig(floor(vMapUv * 4.0) + 7.0, vColor.g); a2 = mix(a2, texture2D(map, vMapUv * 4.0).a * (1.0 + (lod + 2.0) * 0.145) * step(0.32, h4.x), k3); tone = mix(tone, 0.5 * (h2.y + h4.y), k3); }
            diffuseColor.a = mix(diffuseColor.a * (1.0 + lod * 0.17), a2, k2); grain = mix(1.0, 0.62 + 0.80 * tone, k2); } else`} diffuseColor.a *= 1.0 + ${sp === 'willow' ? 'lod * 0.10 + max(0.0, lod - 1.6) * 0.75' : 'lod * 0.17'}; } // small mip levels lose leaves otherwise
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint * min(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / uLum, 2.6), ${kind === 'palm' ? '0.0' : '0.8'}); diffuseColor.rgb *= vec3(grain * grain, grain, grain);
        diffuseColor.a *= smoothstep(0.7, 2.4, length(vViewPosition)); // sprigs right before the lens would hide the player`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, 0.55) * directionalLights[0].color * (0.16 + 0.3 * pow(max(dot(geometryViewDir, -directionalLights[0].direction), 0.0), 3.0)) * RECIPROCAL_PI;
        #endif`)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.40 + 0.15 * (clamp(dot(normalize(vSnowN), uLeafSun) + (grain - 1.0) * 1.5, -1.0, 1.0) + 1.0); // marks leaves for the relighting, and how they face the sun');
    };
    (m as any).customProgramCacheKey = () => '|snow|tree' + (sp === 'willow' ? 'w' : '') + (kind === 'palm' ? 'p' : '');
    m.name = 'leaf_' + sp; this.mats.set(key, m); return m;
  }

  /** where the leaves come down in autumn, for the relighting: 400 × 260 m around the campus, 2 px per metre */
  fallen() {
    const c = document.createElement('canvas'); c.width = 800; c.height = 1040; const g = c.getContext('2d')!; g.globalCompositeOperation = 'lighter';
    const kind: Partial<Record<Species, [string, number, number]>> = { ginkgo: ['255,0,0', 6.5, 0.85], plane: ['0,255,0', 7.5, 0.42], metasequoia: ['0,255,0', 5, 0.42], camphor: ['0,255,0', 6, 0.05], willow: ['0,0,255', 6, 0.24], wintersweet: ['0,0,255', 3, 0.25] };
    for (const s of this.sets) { const k = kind[s.sp]; if (k) for (let i = 0; i < s.at.length; i++) { const x = (s.at[i].x + 200) * 2, y = (s.at[i].z + 130) * 2, r = k[1] * s.size[i] * 2, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${k[0]},${k[2]})`); q.addColorStop(0.55, `rgba(${k[0]},${k[2] * 0.6})`); q.addColorStop(1, `rgba(${k[0]},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }
    // lower half: the ways that are walked and swept (survey metres to pixels)
    g.clearRect(0, 520, 800, 520); g.save(); g.beginPath(); g.rect(0, 520, 800, 520); g.clip(); g.lineCap = g.lineJoin = 'round'; g.filter = 'blur(0.8px)'; g.strokeStyle = '#fff'; for (const { pts, w } of SWEPT) { g.lineWidth = w * 2; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x - 15) * 2, (y - 200) * 2 + 520)); g.stroke(); } g.restore();
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
  }

  /** Full trees near the camera, thinned ones further away. */
  update(cam: THREE.PerspectiveCamera, high: boolean, sun: THREE.DirectionalLight | null = null, force = false) {
    const moved = this.levels(cam, high, force); if (sun) this.cull(cam, sun, moved);
  }

  /** Draws only the trees that `cull` put in front; any other camera, or one that has moved since, gets all of them. */
  private sparing(i: THREE.InstancedMesh) {
    let all = 0; const back = () => { i.count = all; };
    i.onBeforeRender = (_r, _s, cam) => { all = i.count; const n = this.need.get(i); if (this.eye && cam === this.mirror) i.count = 0; else if (n && this.eye && cam === this.eye && this.held(this.eye as THREE.PerspectiveCamera)) i.count = Math.min(all, n[0]); }; i.onAfterRender = back;
    i.onBeforeShadow = (_r, _o, _c, cam) => { all = i.count; const n = this.need.get(i), c = cam as THREE.OrthographicCamera; if (n && c.right <= this.sunR && this.tmp.setFromMatrixPosition(c.matrixWorld).distanceToSquared(this.sunAt) < 1e-4) i.count = Math.min(all, n[1]); }; i.onAfterShadow = back;
  }
  /** a mesh for the lake's mirror picture alone */
  private only(i: THREE.InstancedMesh, t: { who: number[] }) { i.onBeforeRender = (_r, _s, cam) => { i.count = cam === this.mirror && this.eye ? t.who.length : 0; }; i.onAfterRender = () => { i.count = 0; }; i.onBeforeShadow = i.onAfterShadow = () => {}; }
  private tmp = new THREE.Vector3();
  /** is the view still inside the widened one the trees were picked for? (3 degrees and 2 metres) */
  private held(cam: THREE.PerspectiveCamera) { return this.at.distanceToSquared(this.tmp.setFromMatrixPosition(cam.matrixWorld)) < 4 && Math.abs(this.turn.dot(cam.quaternion)) > 0.99966 && this.lens.elements[0] <= cam.projectionMatrix.elements[0] * 1.0001 && this.lens.elements[5] <= cam.projectionMatrix.elements[5] * 1.0001; }

  /** Sorts the trees: first those in view (or mirrored in the lake), then those that throw a shadow into the shadow map, then the rest. */
  private cull(cam: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, moved: boolean) {
    const sc = sun.shadow.camera as THREE.OrthographicCamera, lit = moved || this.sunR !== sc.right || sun.position.distanceToSquared(this.sunAt) > 1e-6 || sun.target.position.distanceToSquared(this.sunTo) > 1e-6;
    if (!lit && this.eye === cam && this.held(cam)) return;
    this.eye = cam; this.at.setFromMatrixPosition(cam.matrixWorld); this.turn.copy(cam.quaternion); this.lens.copy(cam.projectionMatrix); this.sunAt.copy(sun.position); this.sunTo.copy(sun.target.position); this.sunR = sc.right;
    // five degrees more on every side than the picture shows
    const w = this.wide, up = Math.atan(1 / cam.projectionMatrix.elements[5]) + 0.09, side = Math.atan(1 / cam.projectionMatrix.elements[0]) + 0.09; w.position.copy(cam.position); w.quaternion.copy(cam.quaternion); w.fov = THREE.MathUtils.radToDeg(up) * 2; w.aspect = Math.tan(side) / Math.tan(up); w.near = 0.05; w.far = 1e5; w.updateMatrixWorld(); w.updateProjectionMatrix();
    const f = _fr.setFromProjectionMatrix(_mx.multiplyMatrices(w.projectionMatrix, w.matrixWorldInverse)), seenLake = f.intersectsSphere(_ball.set(_c.set(-76, -0.5, -6), 60)) ? lakeWindow(_mx, w.position) : null, lake = seenLake && _fl.setFromProjectionMatrix(seenLake), dir = this.tmp.copy(sun.position).sub(sun.target.position).normalize(), r2 = Math.SQRT2 * sc.right;
    for (const s of this.sets) { const twins: number[][] = [[], []]; for (let l = 0; l < 3; l++) {
      const wood = s.wood[l], leaf = s.leaf[l]; if (!wood.count) { s.order[l].length = 0; continue; }
      const seen: number[] = [], shade: number[] = [], rest: number[] = [];
      for (let i = 0; i < s.at.length; i++) { if (s.lvl[i] !== l) continue;
        const e = s.m[i].elements, k = s.size[i], r = s.r * k + 2.5; _c.set(e[12], e[13] + s.mid * k, e[14]); const see = f.intersectsSphere(_ball.set(_c, r)); if (lake) { _ball.center.y = 2 * MIRROR_Y - _c.y; if (lake.intersectsSphere(_ball)) twins[l ? 1 : 0].push(i); }
        if (see) { seen.push(i); continue; } _c.sub(sun.target.position); const along = _c.dot(dir); (_c.lengthSq() - along * along < (r2 + r) ** 2 ? shade : rest).push(i); }
      const n = this.need.get(leaf); if (!n) { const v: [number, number] = [0, 0]; this.need.set(wood, v); this.need.set(leaf, v); } const v = this.need.get(leaf)!; v[0] = seen.length; v[1] = seen.length + shade.length;
      const now = seen.concat(shade, rest), was = s.order[l]; if (now.length === was.length && now.every((x, i) => x === was[i])) continue; s.order[l] = now;
      now.forEach((i, c) => { wood.setMatrixAt(c, s.m[i]); leaf.setMatrixAt(c, s.m[i]); leaf.setColorAt(c, s.tint[i]); }); for (const x of [wood, leaf]) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
    }
      s.twin.forEach((t, k) => { const now = twins[k]; t.wood.visible = now.length > 0; t.leaf.visible = now.length > 0 && PALETTES[s.sp][this.season] !== null; if (now.length === t.who.length && now.every((x, i) => x === t.who[i])) return; t.who = now;
        now.forEach((i, c) => { t.wood.setMatrixAt(c, s.m[i]); t.leaf.setMatrixAt(c, s.m[i]); t.leaf.setColorAt(c, s.tint[i]); }); for (const x of [t.wood, t.leaf]) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; } });
    }
  }

  /** returns whether any tree has changed its fineness */
  private levels(cam: THREE.PerspectiveCamera, high: boolean, force: boolean) {
    const k = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / 0.384 * (high ? 1 : 1.8);
    if (!force && this.last.distanceToSquared(cam.position) < 9 && Math.abs(k - this.lastK) < 0.03) return false; this.last.copy(cam.position); this.lastK = k;
    let any = false;
    for (const s of this.sets) {
      let changed = false;
      for (let i = 0; i < s.at.length; i++) { const d = s.at[i].distanceTo(cam.position) * k / Math.min(1, s.size[i] * 1.2), a = s.lvl[i], n = d < (a === 0 ? 66 : 58) ? 0 : d < (a === 2 ? 225 : 250) ? 1 : 2; if (n !== a) { s.lvl[i] = n; changed = true; } }
      if (!changed) continue; any = true; for (const o of s.order) o.length = 0;
      for (let l = 0; l < 3; l++) {
        let c = 0; for (let i = 0; i < s.at.length; i++) if (s.lvl[i] === l) { s.wood[l].setMatrixAt(c, s.m[i]); s.leaf[l].setMatrixAt(c, s.m[i]); s.leaf[l].setColorAt(c, s.tint[i]); c++; }
        for (const x of [s.wood[l], s.leaf[l]]) { x.count = c; x.visible = c > 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
        s.leaf[l].visible &&= PALETTES[s.sp][this.season] !== null; this.need.delete(s.wood[l]); this.need.delete(s.leaf[l]);
      }
    }
    return any;
  }
  setSeason(season: Season) { this.season = season; for (const s of this.sets) { const on = PALETTES[s.sp][season] !== null; for (const l of s.leaf) { l.visible = on && l.count > 0; if (on) l.material = this.mat(s.sp, season); } for (const t of s.twin) { t.leaf.visible = on && t.who.length > 0; if (on) t.leaf.material = this.mat(s.sp, season); } } }
}

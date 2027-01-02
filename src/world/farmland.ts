/* The country round the town as one sees it: the ground takes its colours from the pattern in plain.ts, and within a few kilometres of the eye the
   trees and plastic tunnels of that pattern stand up in three dimensions, exactly where the ground shows them, and the houses of homes.ts. They are put up as one comes
   near and taken down behind one, so the plain has no edge within reach and nothing of it is loaded or kept. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/materials';
import { sharpArea } from '../core/photoproject';
import { leafSun } from './trees';
import { H, type Leaf, PLAIN_GLSL, bend, cropAt, farmed, leavesNear, unbend } from './plain';
import { landUniforms } from './landglsl';
import { nearUniforms } from './neartex';
import { Signs } from './signs';
import { Street, treesOf } from './street';
import { Wayside, nearTrees } from './wayside';
import type { Trees } from './trees';
import { Homes, type Tree, known } from './homes';
import { fieldTrees, roadTrees, tunnelsOf } from './solid';
import { CELL, around, arrivals, inTown, land } from './taihe';
import { WORLD_SPAN } from './roadplan';

type Patch = (sh: any) => void;
/** shared by the ground and what stands on it */
export const plainUniforms = { uFarSun: { value: leafSun.value }, uAutumn: { value: 0 }, uSnowed: { value: 0 }, /** middle and half width of the square in which real shadows fall: outside it the ground draws them itself */ uShadeBox: { value: new THREE.Vector4(0, 0, 0, 1) }, uSharp: sharpArea.at };

/** after the town's concrete has been laid and before the snow falls on it */
export const farmland: Patch = (sh) => {
  Object.assign(sh.uniforms, plainUniforms, landUniforms, nearUniforms);
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', PLAIN_GLSL + '\nvoid main() {\n  float farm = 0.0, farWet = 0.0, farBare = 0.0;')
    .replace('float snowAmt = snowCover();', /* glsl */ `{ vec2 q = vSnowP.xz, dx = dFdx(q), dy = dFdy(q); farm = smoothstep(0.0, 14.0, farmed(q) + (snowNoise(q * 0.03) - 0.5) * 22.0);
          if (farm > 0.0) { float still_; gNear = mod(cameraPosition.xz, 24.0) + (vec4(-vViewPosition, 0.0) * viewMatrix).xz; vec3 far_ = plainAt(q, dx, dy, farWet, still_); diffuseColor.rgb = mix(diffuseColor.rgb, pow(far_, vec3(2.2)), farm); farWet *= farm; farBare = farm * (0.10 + 0.62 * (1.0 - smoothstep(0.20, 0.44, dot(far_, vec3(0.3, 0.55, 0.15))))); } }
        float snowAmt = snowCover() * (1.0 - max(farWet * 0.85, farBare)); // green wheat, ditches and hedgerows show through where the wind has been`)
    .replace('#include <fog_fragment>', 'vec3 clear_ = gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, clear_, farm);') // the relighting lays the haze over it
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (farWet > 0.5) gl_FragColor.a = 0.25; // water: the relighting mirrors the sky in it, as in a pane');
};

/* ---- shapes, one metre each way unless said otherwise ---- */
const white = (g: THREE.BufferGeometry, v: number) => { g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(v), 3)); return g; };
/** A house of one unit each way, its walls white in the vertex colour (the instance gives the brick or the whitewash), with a door and windows to the
    south and small windows at the back, dark as glass and shade are from outside. `floors`: rows of windows */
function houseBody(floors: number) {
  const parts: THREE.BufferGeometry[] = [], box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed(); white(box, 1); parts.push(box);
  const hole = (x: number, y: number, w: number, h: number, back: boolean, v = 0.10) => { const g = new THREE.PlaneGeometry(w, h).toNonIndexed(); if (back) g.rotateY(Math.PI); g.translate(x, y, back ? -0.503 : 0.503); parts.push(white(g, v)); };
  for (let f = 0; f < floors; f++) { const y = (f + 0.54) / floors, k = 1 / floors; if (!f) hole(0, 0.36 * k, 0.10, 0.70 * k, false, 0.16); else hole(0, y, 0.10, 0.44 * k, false);
    for (const x of [-0.36, -0.18, 0.18, 0.36]) hole(x, y, 0.085, 0.44 * k, false); for (const x of [-0.27, 0.05, 0.3]) hole(x, y + 0.06 * k, 0.06, 0.3 * k, true); if (f) { const g = new THREE.BoxGeometry(1.004, 0.03 * k, 1.012).toNonIndexed(); g.translate(0, f / floors, 0); parts.push(white(g, 0.75)); } }
  for (const g of parts) g.deleteAttribute('uv'); return mergeGeometries(parts)!;
}
function gable(rise: number, over: number) { // a ridge along the long side, eaves a little over the walls, the gable ends closed
  const a = 0.5 + over * 0.35, b = 0.5 + over, P = [[-a, 0, -b], [a, 0, -b], [a, rise, 0], [-a, rise, 0], [-a, 0, b], [a, 0, b]], tri = [0, 2, 1, 0, 3, 2, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(i => P[i]), 3)); g.computeVertexNormals(); return g;
}
const slab = () => { const g = new THREE.BoxGeometry(1.03, 1, 1.05).toNonIndexed(); g.translate(0, 0.5, 0); g.deleteAttribute('uv'); return g; };
const tunnel = () => { const P: number[] = [], n = 7; for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n, p = [[-Math.cos(a) * 0.5, Math.sin(a), 0], [-Math.cos(b) * 0.5, Math.sin(b), 0]]; const [[x0, y0], [x1, y1]] = p; P.push(x0, y0, 0.5, x1, y1, 0.5, x1, y1, -0.5, x0, y0, 0.5, x1, y1, -0.5, x0, y0, -0.5, 0, 0, 0.5, x1, y1, 0.5, x0, y0, 0.5, 0, 0, -0.5, x0, y0, -0.5, x1, y1, -0.5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const N = g.attributes.normal, Q = g.attributes.position; for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); void Q; return g; };
/** a crown as lumps of leaves: `n` lumps round a middle, slim (poplar) or round; its normals follow the crown as a whole, so the lumps read as one tree */
function crown(n: number, slim: boolean, detail: number) {
  const parts: THREE.BufferGeometry[] = [], v = new THREE.Vector3(), c = new THREE.Vector3(0, 0.6, 0);
  for (let i = 0; i < n; i++) {
    const t = n < 2 ? 0.5 : i / (n - 1), a = i * 2.4, y = slim ? 0.30 + 0.60 * t : 0.46 + 0.30 * t, out = n < 2 ? 0 : slim ? 0.055 * (1 - 0.6 * t) : 0.20 * (1 - t * 0.7), r = slim ? (n < 2 ? 0.17 : 0.155 * (1 - 0.55 * Math.abs(t - 0.3))) : (n < 2 ? 0.34 : 0.235), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const lump = 1 + 0.42 * (H(Math.round(v.x * 40) + i * 77, Math.round(v.y * 40) + Math.round(v.z * 40) * 131, 80) - 0.5); v.multiplyScalar(r * lump); v.y *= slim ? (n < 2 ? 2.3 : 1.25) : 0.92; p.setXYZ(k, v.x + Math.cos(a) * out, v.y + y, v.z + Math.sin(a) * out); }
    g.deleteAttribute('uv'); parts.push(g);
  }
  const g = mergeGeometries(parts)!, p = g.attributes.position, nor = g.attributes.normal, col: number[] = [];
  for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).sub(c); const deep = Math.min(1, Math.hypot(v.x, v.z) / (slim ? 0.2 : 0.42)), s = (0.55 + 0.45 * Math.max(deep, (v.y + 0.35) / 0.8)) * 1.0; v.y *= slim ? 0.35 : 1; v.normalize(); nor.setXYZ(k, v.x, v.y * 0.8 + 0.25, v.z); col.push(s, s, s); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const stem = new THREE.CylinderGeometry(slim ? 0.010 : 0.014, slim ? 0.016 : 0.024, 0.5, 5, 1, true).translate(0, 0.25, 0).toNonIndexed(); stem.deleteAttribute('uv'); white(stem, -1); // below 0: bark
  return mergeGeometries([g, stem])!;
}

/** leaves in clumps with gaps between them, marked for the relighting as the trees of the campus are */
function foliage(): THREE.MeshStandardMaterial {
  const m = std({ roughness: 0.95, vertexColors: true, side: THREE.DoubleSide }); m.fog = false; const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uLeafSun = leafSun; sh.uniforms.uNearTrees = nearTrees; sh.uniforms.uAutumn = plainUniforms.uAutumn; sh.uniforms.uSnowed = plainUniforms.uSnowed;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn; varying float vBark; uniform vec3 uNearTrees;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position; vBark = color.r < 0.0 ? 1.0 : 0.0;\n#ifdef USE_INSTANCING\nif (distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz, uNearTrees.xy) < uNearTrees.z) transformed *= 0.0; // here the grown trees stand\n#endif');
    sh.fragmentShader = 'uniform vec3 uLeafSun; uniform float uAutumn, uSnowed; varying vec3 vOwn; varying float vBark; float leafGrain = 1.0;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vBark > 0.5) diffuseColor.rgb = vec3(0.17, 0.145, 0.115); else {
          float ca = dot(normalize(vViewPosition), normalize(vNormal)), dist_ = length(vViewPosition), near_ = 1.0 - smoothstep(160.0, 420.0, dist_); vec3 g3 = vSnowP * 2.3;
          float g1 = snowNoise(g3.xy + g3.z * 1.7), g2 = snowNoise(g3.zy * 2.6 + g3.x * 1.3), big_ = snowNoise(vSnowP.xz * 0.55 + vSnowP.y * 0.8); leafGrain = g1 * 0.6 + g2 * 0.4;
          if (uSnowed > 0.0) { if (leafGrain < mix(0.44, 0.52, near_)) discard; diffuseColor.rgb = vec3(0.235, 0.205, 0.175); } // bare twigs in winter
          if (near_ > 0.0 && leafGrain < 0.30 * near_ + 0.16 * near_ * (1.0 - abs(ca))) discard;
          diffuseColor.rgb *= mix(1.0, 0.45 + 1.10 * leafGrain, 0.4 + 0.6 * near_) * (0.82 + 0.36 * big_); if (uAutumn > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.19, 0.045) * (0.5 + leafGrain), 0.65); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (vBark < 0.5) gl_FragColor.a = 0.40 + 0.15 * (clamp(dot(normalize(vSnowN), uLeafSun) + (leafGrain - 0.5) * 1.3, -1.0, 1.0) + 1.0); // marks leaves for the relighting, and how they face the sun'); };
  const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + '|country'; m.name = 'leaf_country'; return m;
}
const plainStd = (p: THREE.MeshStandardMaterialParameters) => { const m = std(p); m.fog = false; return m; };

/** how far houses stand, and trees: near ones of many lumps, those further off of one, the furthest of a few faces */
const HOMES = 4200, TREES = [480, 1150, 2600], PER_FRAME = 3;
type Up = { homes: THREE.InstancedMesh[]; trees: (THREE.InstancedMesh[] | null)[] };
const srgb = (r: number, g: number, b: number, k = 1) => new THREE.Color().setRGB(Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k), THREE.SRGBColorSpace);

/** One plant of a row, a metre high: blades that rise and bend over (maize, sesame), or a low bush of leaves (soya, greens). */
function plant(kind: 'tall' | 'low', blades: number) {
  const P: number[] = [], N: number[] = [], C: number[] = [], tri = (a: number[], b: number[], c: number[], ka: number, kb: number, kc: number, n: number[]) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) N.push(...n); for (const k of [ka, kb, kc]) C.push(k, k, k); };
  for (let i = 0; i < blades; i++) { const t = blades < 2 ? 0.5 : i / (blades - 1), a = i * (kind === 'tall' ? 2.75 : 2.4) + 0.4, c = Math.cos(a), s = Math.sin(a), y0 = kind === 'tall' ? 0.12 + 0.62 * t : 0.05 + 0.45 * t, len = kind === 'tall' ? 0.42 * (1 - 0.35 * Math.abs(t - 0.4)) : 0.42, up = kind === 'tall' ? 0.30 : 0.34, w = kind === 'tall' ? 0.042 : 0.17;
    const at = (r: number, y: number, side: number) => [c * r - s * side, y, s * r + c * side], n = [c * 0.45, 0.85, s * 0.45], dark = 0.55 + 0.45 * t, a0 = at(0.0, y0, 0), m0 = at(len * 0.45, y0 + up, w), m1 = at(len * 0.45, y0 + up, -w), e = at(len, y0 + up * (kind === 'tall' ? 0.55 : 0.85), 0); tri(a0, m0, m1, dark * 0.7, dark, dark, n); tri(m1, m0, e, dark, dark, dark * 1.12, n); }
  if (kind === 'low') { P.length = N.length = C.length = 0; // a small bush: stalks from the foot, three pointed leaves, folded along the middle, at the end of each
    for (let i = 0; i < blades; i++) { const t = (i + 0.5) / blades, a = i * 2.4 + 0.3, out = 0.10 + 0.30 * Math.sqrt(1 - t * 0.8), y = 0.30 + 0.62 * t, sx = Math.cos(a) * out, sz = Math.sin(a) * out, dark = 0.50 + 0.50 * t;
      for (let k = -1; k < 2; k++) { const b = a + k * 1.15, c = Math.cos(b), s = Math.sin(b), len = k ? 0.17 : 0.21, w = 0.062, at = (r: number, h: number, side: number) => [sx + c * r - s * side, y + h, sz + s * r + c * side], foot = at(0, 0, 0), tip = at(len, -0.05, 0), l = at(len * 0.42, 0.035, w), r = at(len * 0.42, 0.035, -w);
        tri(foot, l, tip, dark * 0.75, dark, dark * 1.08, [c * 0.3 - s * 0.35, 0.88, s * 0.3 + c * 0.35]); tri(foot, tip, r, dark * 0.75, dark * 1.08, dark, [c * 0.3 + s * 0.35, 0.88, s * 0.3 - c * 0.35]); } } }
  if (kind === 'tall') for (const [x, z] of [[1, 0], [0, 1]]) { const k = 0.016; tri([-k * x, 0, -k * z], [k * x, 0, k * z], [0, 1, 0], 0.5, 0.5, 0.95, [0.3, 0.8, 0.3]); tri([-0.03 * x, 0.98, -0.03 * z], [0.03 * x, 0.98, 0.03 * z], [0, 1.13, 0], 1.2, 1.2, 1.3, [0, 1, 0]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
/** height, step along the row, between the rows, colour */
const CROPS: [number, number, number, [number, number, number]][] = [[1.45, 0.42, 0.65, [0.354, 0.428, 0.225]], [0.55, 0.40, 0.45, [0.412, 0.474, 0.267]], [0.70, 0.30, 0.45, [0.486, 0.517, 0.322]], [0.32, 0.45, 0.45, [0.331, 0.432, 0.269]]];
const TILE = 16, STANDS = 88;

/** The crops as plants, for whoever walks, drives or lands in the fields: tiles of rows round the eye, only when it is near the ground. */
class Rows {
  readonly group = new THREE.Group(); private tiles = new Map<string, THREE.InstancedMesh[]>(); private shapes = { tall: plant('tall', 6), low: plant('low', 7), /** further off, where a leaf is a point of the picture */ far: plant('low', 3) }; private mat = plainStd({ roughness: 0.9, vertexColors: true, side: THREE.DoubleSide }); private autumn = false;
  constructor() { const m = this.mat, prev = m.onBeforeCompile; this.group.name = 'crops'; m.name = 'leaf_crop'; m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float gone = smoothstep(${(STANDS - 22).toFixed(1)}, ${(STANDS - 4).toFixed(1)}, distance(root, cameraPosition)); transformed *= 1.0 - gone; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (length(vViewPosition) < 1.6) discard; // blades right before the lens would hide the player')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.50 + 0.12 * clamp(vColor.g * 1.6, 0.0, 1.0); // leaves, for the relighting'); };
    const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + '|crop'; }
  /** true when plants have come or gone */
  update(eye: THREE.Vector3, near: Leaf[], all: boolean): boolean {
    const autumn = plainUniforms.uAutumn.value > 0; let changed = false; const [px, pz] = bend(eye.x, eye.z), on = eye.y < 45 && !plainUniforms.uSnowed.value && farmed(eye.x, eye.z) > -STANDS;
    if (autumn !== this.autumn) { this.autumn = autumn; for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); changed = true; }
    const want: [string, number, number, number][] = []; if (on) for (let j = Math.floor((pz - STANDS) / TILE); j <= (pz + STANDS) / TILE; j++) for (let i = Math.floor((px - STANDS) / TILE); i <= (px + STANDS) / TILE; i++) { const d = Math.hypot((i + 0.5) * TILE - px, (j + 0.5) * TILE - pz); if (d < STANDS + 8) want.push([i + '/' + j, i, j, d]); }
    const keep = new Set(want.map(w => w[0])); for (const [k, t] of this.tiles) if (!keep.has(k)) { this.drop(t); this.tiles.delete(k); changed = true; }
    for (const [k, , , d] of want) for (const m of this.tiles.get(k) ?? []) if (m.geometry !== this.shapes.tall) { const g = d < 34 ? this.shapes.low : this.shapes.far; if (m.geometry !== g) { m.geometry = g; changed = true; } }
    let left = all ? 1e9 : 3; const end = performance.now() + 2; for (const [k, i, j] of want.sort((a, b) => a[3] - b[3])) { if (this.tiles.has(k)) continue; if (!left-- || !all && left < 2 && performance.now() > end) break; /* one at least, more while there is time in this picture */ this.tiles.set(k, this.sow(i, j, near)); changed = true; } return changed;
  }
  /** all of it is to be sown anew */ clear() { for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); }
  private drop(t: THREE.InstancedMesh[]) { for (const m of t) { this.group.remove(m); m.dispose(); } }
  private sow(i: number, j: number, near: Leaf[]) {
    const x0 = i * TILE, z0 = j * TILE, out: Record<'tall' | 'low', [THREE.Matrix4[], THREE.Color[]]> = { tall: [[], []], low: [[], []] }, [ox, oz] = unbend(x0, z0), [ax, az] = unbend(x0 + TILE, z0), [bx, bz] = unbend(x0, z0 + TILE), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), there = around((ax + bx) / 2, (az + bz) / 2, TILE * 0.75, 21);
    if (inTown((ax + bx) / 2, (az + bz) / 2)) return [];
    for (const l of near) { if (l.r[0] > x0 + TILE || l.r[2] < x0 || l.r[1] > z0 + TILE || l.r[3] < z0) continue;
      for (let c = 0; c < CROPS.length; c++) { const [high, step, gap, col] = CROPS[c], kind = c === 0 || c === 2 ? 'tall' : 'low', probe = cropAt(l, (l.r[0] + l.r[2]) / 2, (l.r[1] + l.r[3]) / 2, this.autumn), turned = probe ? probe[1] : (l.r[2] - l.r[0] > l.r[3] - l.r[1]) !== (H(l.a, l.b, 10) < 0.18);
        for (let u = Math.ceil((turned ? z0 : x0) / gap); u * gap < (turned ? z0 : x0) + TILE; u++) { const across = u * gap; // one look along each row tells whether this crop is there at all
          for (let v = Math.ceil((turned ? x0 : z0) / step); v * step < (turned ? x0 : z0) + TILE; v++) { const r = H(u, v, 90), along = (v + r * 0.6) * step, px = turned ? along : across + (r - 0.5) * 0.08, pz = turned ? across + (r - 0.5) * 0.08 : along; if (px < l.r[0] || px >= l.r[2] || pz < l.r[1] || pz >= l.r[3]) continue;
            const w = cropAt(l, px, pz, this.autumn); if (!w || w[0] !== c) { v += 3; continue; } if (r > 0.95) continue;
            const s = (px - x0) / TILE, t = (pz - z0) / TILE, x = ox + (ax - ox) * s + (bx - ox) * t, z = oz + (az - oz) * s + (bz - oz) * t, h = high * (0.82 + 0.36 * H(v, u, 91)), wide = kind === 'tall' ? 0.95 : h * 1.25; if (!there.empty && !there.free(x, z, 1.2) || farmed(x, z) < 14) continue;
            out[kind][0].push(new THREE.Matrix4().compose(new THREE.Vector3(x, -0.08, z), q.setFromAxisAngle(Y, r * 6.28), new THREE.Vector3(wide, h, wide))); out[kind][1].push(this.autumn && c === 0 ? srgb(0.56, 0.46, 0.27, 0.8 + 0.4 * r) : srgb(...col, 0.86 + 0.3 * r)); } } } }
    return (['tall', 'low'] as const).flatMap(k => { const [ms, cs] = out[k]; if (!ms.length) return []; const im = new THREE.InstancedMesh(this.shapes[k], this.mat, ms.length); ms.forEach((m, n) => { im.setMatrixAt(n, m); im.setColorAt(n, cs[n]); }); im.receiveShadow = false; im.castShadow = false; im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.group.add(im); return [im]; });
  }
}

export class Country {
  readonly group = new THREE.Group(); private rows = new Rows(); private up = new Map<string, Up>(); private near: Leaf[] = []; private reach = 0; private at = new THREE.Vector3(1e9, 0, 0);
  private arch = tunnel(); private signs = new Signs(); private street = new Street(); /** the grown trees of the campus, once they are there */ grown: Trees | null = null;
  private wayside = new Wayside((x, z, r) => { const out: Tree[] = []; if (land) for (let j = Math.floor((z - r + WORLD_SPAN / 2) / CELL); j <= (z + r + WORLD_SPAN / 2) / CELL; j++) for (let i = Math.floor((x - r + WORLD_SPAN / 2) / CELL); i <= (x + r + WORLD_SPAN / 2) / CELL; i++) if (known((i + 0.5) * CELL - WORLD_SPAN / 2, (j + 0.5) * CELL - WORLD_SPAN / 2)) out.push(...treesOf(i, j)); for (const l of leavesNear(x, z, r)) if (known(...unbend((l.r[0] + l.r[2]) / 2, (l.r[1] + l.r[3]) / 2))) out.push(...this.leafTrees(l)); return out; });
  private ofLeaf = new Map<string, Tree[]>(); private ofSeen = -1; private leafTrees(l: Leaf) { if (this.ofSeen !== arrivals) { this.ofSeen = arrivals; this.ofLeaf.clear(); } let t = this.ofLeaf.get(l.key); if (!t) { if (this.ofLeaf.size > 120) this.ofLeaf.clear(); this.ofLeaf.set(l.key, t = fieldTrees(l)); } return t; }
  private crowns = [[crown(5, true, 1), crown(6, false, 1)], [crown(1, true, 1), crown(1, false, 1)], [crown(1, true, 0), crown(1, false, 0)]];
  private wall = plainStd({ roughness: 0.92, vertexColors: true }); private tile = plainStd({ roughness: 0.82, side: THREE.DoubleSide }); private film = plainStd({ roughness: 0.4, side: THREE.DoubleSide }); private leaf = foliage(); private homes = new Homes({ body: [houseBody(1), houseBody(2)], roof: gable(0.30, 0.05), low: gable(0.12, 0.02), lid: slab(), wall: this.wall, tile: this.tile }); private cells: [string, number, number][] = []; private had = false; private seen = -1;
  /** something has gone up or come down since it was last looked at */ changed = false;
  constructor() { this.group.name = 'country'; this.group.add(this.rows.group, this.homes.group, this.signs.group, this.street.group, this.wayside.group); }

  /** the eye has been brought round the world: all that stands goes up anew at the new place, at once */
  shifted(eye: THREE.Vector3) { this.at.set(1e9, 0, 0); this.homes.reset(); this.street.reset(); this.update(eye, true); }
  /** the real land has come: what was planted without knowing it is taken up again */
  private anew() { for (const u of this.up.values()) this.drop([...u.homes, ...u.trees.flatMap(t => t ?? [])]); this.up.clear(); this.rows.clear(); this.at.set(1e9, 0, 0); this.changed = true; }

  /** what is due near the eye goes up a few pieces of land at a time. `all`: at once, for a picture */
  update(eye: THREE.Vector3, all = false) {
    if (land && !this.had) { this.had = true; this.anew(); } if (this.seen !== arrivals) { this.seen = arrivals; this.rows.clear(); }
    const high = Math.max(0, eye.y - 900); // from high up they are finer than a picture point: the ground shows them well enough
    if (all || Math.hypot(eye.x - this.at.x, eye.z - this.at.z) > 120 || Math.abs(eye.y - this.at.y) > 200) {
      this.at.copy(eye); const [px, pz] = bend(eye.x, eye.z), reach = high > 3000 ? 0 : Math.min(HOMES, 200 + 60 * Math.max(0, eye.y) + 10 * Math.max(0, farmed(eye.x, eye.z) + 330)); /* from between the houses of the town none of it is seen */ this.reach = reach; this.near = reach && farmed(eye.x, eye.z) > -reach ? leavesNear(eye.x, eye.z, Math.min(reach, TREES[2] + 300)) : [];
      this.cells = []; if (land && reach) { const R = Math.min(reach, TREES[2]), h = WORLD_SPAN / 2; for (let j = Math.floor((eye.z - R + h) / CELL); j <= (eye.z + R + h) / CELL; j++) for (let i = Math.floor((eye.x - R + h) / CELL); i <= (eye.x + R + h) / CELL; i++) this.cells.push(['c' + i + '/' + j, i, j]); const e = (c: [string, number, number]) => Math.hypot((c[1] + 0.5) * CELL - h - eye.x, (c[2] + 0.5) * CELL - h - eye.z); this.cells.sort((a, b) => e(a) - e(b)); }
      const gap = (l: Leaf) => Math.hypot(Math.max(l.r[0] - px, 0, px - l.r[2]), Math.max(l.r[1] - pz, 0, pz - l.r[3])), d = new Map(this.near.map(l => [l, gap(l)])); this.near.sort((a, b) => d.get(a)! - d.get(b)!);
      const keep = new Set([...this.near.map(l => l.key), ...this.cells.map(c => c[0])]); for (const [k, u] of this.up) if (!keep.has(k)) { this.drop([...u.homes, ...u.trees.flatMap(t => t ?? [])]); this.up.delete(k); this.changed = true; }
    }
    this.homes.update(eye, this.reach, high, all); if (this.homes.changed) { this.homes.changed = false; this.changed = true; }
    this.signs.update(eye, all); if (this.signs.changed) { this.signs.changed = false; this.changed = true; }
    this.wayside.update(eye, land ? this.grown : null, `${arrivals}/${plainUniforms.uAutumn.value}/${plainUniforms.uSnowed.value > 0}`, all); if (this.wayside.changed) { this.wayside.changed = false; this.changed = true; }
    this.street.update(eye, all); if (this.street.changed) { this.street.changed = false; this.changed = true; }
    if (this.rows.update(eye, this.near, all)) this.changed = true;
    let left = all ? 1e9 : PER_FRAME; const [px, pz] = bend(eye.x, eye.z);
    const up_ = high * 0.6 + Math.min(eye.y, 900) * 0.5, show = (key: string, d: number, homes: () => THREE.InstancedMesh[], trees: (k: number) => THREE.InstancedMesh[], sure: () => boolean) => { let u = this.up.get(key);
      if (!u) { if (!left || !sure()) return; left--; this.up.set(key, u = { homes: homes(), trees: [null, null, null] }); }
      const T = u.trees, k = TREES.findIndex((r, i) => d < r * (T[i]?.[0]?.visible ? 1.08 : 1)); if (k >= 0 && !T[k] && left > 0) { left--; T[k] = trees(k); }
      const shown = k < 0 ? -1 : T[k] ? k : T.findIndex(t => t); T.forEach((t, i) => { if (!t) return; for (const m of t) if (m.visible !== (i === shown)) { m.visible = i === shown; this.changed = true; } if (i < 2 && d > TREES[i] * 1.8 + 200) { this.drop(t); T[i] = null; } }); };
    for (const l of this.near) show(l.key, Math.hypot(Math.max(l.r[0] - px, 0, px - l.r[2]), Math.max(l.r[1] - pz, 0, pz - l.r[3]), up_), () => l.use === 'tunnels' ? this.tunnels(l) : [], k => this.plant(fieldTrees(l), k), () => known(...unbend((l.r[0] + l.r[2]) / 2, (l.r[1] + l.r[3]) / 2)));
    for (const [key, i, j] of this.cells) { const x = i * CELL - WORLD_SPAN / 2, z = j * CELL - WORLD_SPAN / 2; show(key, Math.hypot(Math.max(x - eye.x, 0, eye.x - x - CELL), Math.max(z - eye.z, 0, eye.z - z - CELL), up_), () => [], k => this.plant(roadTrees(i, j), k), () => known(x + CELL / 2, z + CELL / 2)); }
  }
  private drop(list: THREE.InstancedMesh[]) { for (const m of list) { this.group.remove(m); m.dispose(); } }
  private put(geo: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], cs: THREE.Color[]) {
    if (!ms.length) return []; const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cs[i]); }); im.castShadow = true; im.receiveShadow = false; /* the relighting puts the shadows in */ im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.group.add(im); this.changed = true; return [im]; }
  private tunnels(l: Leaf) {
    const ms: THREE.Matrix4[] = [], cs: THREE.Color[] = [], q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const t of tunnelsOf(l)) { ms.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, 0, t.z), q.setFromAxisAngle(Y, t.yaw), new THREE.Vector3(7.6, 2.7, 58))); cs.push(srgb(0.70, 0.73, 0.72, 0.9 + 0.14 * H(l.a * 131 + t.k, l.b, 17))); }
    return this.put(this.arch, this.film, ms, cs);
  }
  private plant(list: Tree[], how: number) {
    const ms: THREE.Matrix4[][] = [[], []], cs: THREE.Color[][] = [[], []], q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const [x, z, h, round] of list) { const n = round > 0 ? 1 : 0, ax = x - WORLD_SPAN * Math.round(x / WORLD_SPAN), az = z - WORLD_SPAN * Math.round(z / WORLD_SPAN), r = H(Math.round(ax * 3), Math.round(az * 3), 82), wide = n ? h * (0.9 + 0.5 * round) : h * (1.0 + 0.35 * r);
      ms[n].push(new THREE.Matrix4().compose(new THREE.Vector3(x, -0.1, z), q.setFromAxisAngle(Y, r * 6.28), new THREE.Vector3(wide, h, wide))); cs[n].push(srgb(0.255, 0.335, 0.140, 0.82 + 0.4 * H(Math.round(ax), Math.round(az), 83))); }
    return ms.flatMap((m, i) => this.put(this.crowns[how][i], this.leaf, m, cs[i]));
  }
}

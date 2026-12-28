/* The country round the town. Beyond the ring road the ground was the town's concrete for kilometres on end; from the air it read as one
   grey slab. Now it is the plain of northern Anhui: wheat in long strips inside square blocks of lanes and poplars, a village here and there
   among its trees. Worked out in the shader from where the ground lies, so nothing repeats and nothing is downloaded. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/materials';
import { pastTown } from './roadplan';
import { TOWN_BLOCKS } from './city';

type Patch = (sh: any) => void;

/* Where the villages lie: the same every time, never in the town, never one on top of another */
const VILLAGES: { x: number; z: number; r: number }[] = [];
{ let k = 20261228; const rnd = () => ((k = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0) >>> 0) / 4294967296;
  for (let tries = 0; VILLAGES.length < 72 && tries < 4000; tries++) {
    const x = (rnd() * 2 - 1) * 8000, z = (rnd() * 2 - 1) * 8000, r = 70 + 120 * rnd() ** 1.5;
    if (pastTown(x, z) < r + 150 || VILLAGES.some(v => Math.hypot(v.x - x, v.z - z) < v.r + r + 450)) continue;
    VILLAGES.push({ x, z, r });
  } }
const FARM = /* glsl */ `
      { vec2 q = vSnowP.xz; float px = max(fwidth(q.x), fwidth(q.y));
        /* how far outside the ring road: inside it the town's concrete stays */
        vec2 o = abs(q - vec2(-80.0, -50.0)) - vec2(1110.0, 1010.0);
        float beyond = length(max(o, 0.0)) + min(max(o.x, o.y), 0.0) - 300.0 + (snowNoise(q * 0.008) - 0.5) * 80.0, farm = smoothstep(0.0, 40.0, beyond);
        if (farm > 0.0) {
          /* the plain round 太和: square blocks between lanes, each sown in long strips, some one way and some the other */
          vec2 bi = floor(q / 640.0), bp = q - bi * 640.0; float hb = snowHash(bi + 5.3);
          vec2 p = hb > 0.5 ? bp.yx : bp; float sw = 34.0 + 30.0 * snowHash(bi + 8.1), si = floor(p.x / sw), cut = 640.0 / (1.0 + floor(3.0 * snowHash(vec2(si, 2.0) + bi)));
          vec2 id = vec2(si, floor(p.y / cut)) + bi * 37.0; float h = snowHash(id), h2 = snowHash(id + 23.0);
          vec2 e2 = vec2(min(fract(p.x / sw) * sw, sw - fract(p.x / sw) * sw), min(fract(p.y / cut) * cut, cut - fract(p.y / cut) * cut));
          vec3 crop = vec3(0.34, 0.45, 0.19) * (0.86 + 0.24 * h2);
          if (h > 0.70) crop = vec3(0.42, 0.52, 0.22) * (0.9 + 0.15 * h2); if (h > 0.86) crop = vec3(0.62, 0.56, 0.33); if (h > 0.94) crop = vec3(0.47, 0.40, 0.31);
          crop *= 0.92 + 0.16 * snowNoise(q * vec2(0.05, 0.02) + h * 40.0);
          float rows = 0.5 + 0.5 * sin(p.x * 9.0), near = clamp(1.6 - px * 6.0, 0.0, 1.0); crop *= 1.0 - 0.08 * rows * near;
          float ridge = 1.0 - smoothstep(0.5, 0.9 + 1.5 * px, min(e2.x, e2.y)); crop = mix(crop, vec3(0.48, 0.43, 0.34), 0.55 * ridge);
          /* a dirt lane on two sides of every block, poplars along it */
          vec2 eb = min(bp, 640.0 - bp); float eg = min(eb.x, eb.y);
          float lane = 1.0 - smoothstep(2.5, 3.0 + 1.5 * px, abs(eg - 6.0)); float trees = (1.0 - smoothstep(4.0, 5.0 + 1.5 * px, abs(eg - 13.0))) * smoothstep(0.30, 0.55, snowNoise(q * 0.18 + 3.0));
          crop = mix(crop, vec3(0.15, 0.22, 0.09) * (0.8 + 0.4 * snowNoise(q * 0.6)), trees * 0.9); crop = mix(crop, vec3(0.58, 0.54, 0.47), lane);
          /* villages (placed in villageList below, where their houses and trees stand): bare yards and lanes, tree shade */
          float vd = 9.0; for (int i = 0; i < VILLAGES; i++) { vec3 c = uVillages[i]; vd = min(vd, length(q - c.xy) / c.z); }
          float vil = 1.0 - smoothstep(0.80, 1.05, vd + (snowNoise(q * 0.03) - 0.5) * 0.25);
          if (vil > 0.0) { vec3 v = mix(vec3(0.46, 0.42, 0.35), vec3(0.20, 0.26, 0.13), smoothstep(0.35, 0.65, snowNoise(q * 0.06 + 5.0))) * (0.85 + 0.3 * snowNoise(q * 0.4)); crop = mix(crop, v, vil); }
          crop *= 0.88 + 0.24 * snowNoise(q * 0.0016 + 2.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, pow(crop, vec3(2.2)), farm);
        }
      }
`;
/** after the town's concrete has been laid and before the snow falls on it */
export const farmland: Patch = (sh) => {
  sh.uniforms.uVillages = { value: VILLAGES.map(v => new THREE.Vector3(v.x, v.z, v.r)) };
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', `#define VILLAGES ${VILLAGES.length}\nuniform vec3 uVillages[VILLAGES];\nvoid main() {`)
    .replace('float snowAmt = snowCover();', FARM + '\n        float snowAmt = snowCover();');
};

/** A house of one unit each way, its walls white in the vertex colour (the instance gives the brick or the whitewash), with a door and
    windows on the south front and windows at the back, dark as glass and shade are from outside. */
function houseBody() {
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed(), parts: THREE.BufferGeometry[] = [box];
  const hole = (x: number, y: number, w: number, h: number, back: boolean) => { const g = new THREE.PlaneGeometry(w, h).toNonIndexed(); if (back) g.rotateY(Math.PI); g.translate(x, y, back ? -0.503 : 0.503); return g; };
  const dark: THREE.BufferGeometry[] = [hole(0, 0.34, 0.09, 0.62, false)]; // the door, in the middle
  for (const x of [-0.30, -0.16, 0.16, 0.30]) dark.push(hole(x, 0.52, 0.09, 0.34, false));
  for (const x of [-0.25, 0.25]) dark.push(hole(x, 0.6, 0.08, 0.22, true));
  const tint = (g: THREE.BufferGeometry, v: number) => g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(v), 3));
  tint(box, 1); for (const g of dark) { g.deleteAttribute('uv'); tint(g, 0.12); parts.push(g); } box.deleteAttribute('uv');
  return mergeGeometries(parts)!;
}
/** The houses and the trees of the villages: low brick houses with ridged roofs facing south, as they are built on the plain,
    and the trees that stand thick among them. Three draw calls for all of them; they cast no shadow, being kilometres away. */
export function buildVillages() {
  let k = 777; const rnd = () => ((k = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0) >>> 0) / 4294967296;
  const homes: THREE.Matrix4[] = [], walls: THREE.Color[] = [], roofs: THREE.Color[] = [], trees: THREE.Matrix4[] = [], leaves: THREE.Color[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const v of VILLAGES) {
    const turn = (rnd() - 0.5) * 0.25, rows = Math.ceil(v.r * 2 / 26);
    for (let i = 0; i < rows; i++) for (let j = 0; j < rows; j++) {
      const lx = (i - (rows - 1) / 2) * 26 + (rnd() - 0.5) * 6, lz = (j - (rows - 1) / 2) * 22 + (rnd() - 0.5) * 5;
      const x = v.x + lx * Math.cos(turn) - lz * Math.sin(turn), z = v.z + lx * Math.sin(turn) + lz * Math.cos(turn);
      if (Math.hypot(lx, lz) > v.r * (0.75 + 0.3 * rnd()) || rnd() < 0.18) continue;
      const w = 11 + 7 * rnd(), d = 6.5 + 2 * rnd(), h = 3.2 + (rnd() < 0.25 ? 3 : 0); // a few have a second storey
      const yaw = turn + (rnd() < 0.08 ? Math.PI / 2 : 0); homes.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(w, h, d)));
      { const hx = Math.abs(Math.cos(yaw)) * w / 2 + Math.abs(Math.sin(yaw)) * d / 2, hz = Math.abs(Math.sin(yaw)) * w / 2 + Math.abs(Math.cos(yaw)) * d / 2;
        TOWN_BLOCKS.push([x - hx, z - hz, x + hx, z + hz, h * 1.62]); } // one walks, drives and crashes into it as into the houses of the town
      const g = rnd(); walls.push(new THREE.Color().setRGB(g < 0.5 ? 0.80 : g < 0.8 ? 0.62 : 0.55, g < 0.5 ? 0.78 : g < 0.8 ? 0.50 : 0.53, g < 0.5 ? 0.74 : g < 0.8 ? 0.42 : 0.50, THREE.SRGBColorSpace));
      const t = rnd(); roofs.push(new THREE.Color().setRGB(t < 0.6 ? 0.36 : 0.52, t < 0.6 ? 0.37 : 0.30, t < 0.6 ? 0.39 : 0.24, THREE.SRGBColorSpace));
    }
    const n = Math.round(v.r * v.r / 160);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = v.r * Math.sqrt(rnd()) * 1.08, s = 3 + 3 * rnd(), tall = 6 + 8 * rnd();
      trees.push(new THREE.Matrix4().compose(new THREE.Vector3(v.x + Math.cos(a) * r, tall * 0.55, v.z + Math.sin(a) * r), q.setFromAxisAngle(up, rnd() * 6), new THREE.Vector3(s, tall * 0.5, s)));
      const l = 0.8 + 0.4 * rnd(); leaves.push(new THREE.Color().setRGB(0.20 * l, 0.30 * l, 0.12 * l, THREE.SRGBColorSpace));
    }
  }
  const body = houseBody();
  const roof = new THREE.BufferGeometry(); { const r = 0.62, o = 0.04; // a ridge along the long side, eaves a little over the walls
    const P = [[-0.5 - o, 1, -0.5 - o], [0.5 + o, 1, -0.5 - o], [0.5 + o, 1 + r, 0], [-0.5 - o, 1 + r, 0], [-0.5 - o, 1, 0.5 + o], [0.5 + o, 1, 0.5 + o]];
    const tri = [0, 2, 1, 0, 3, 2, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5];
    roof.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(i => P[i]), 3)); roof.computeVertexNormals(); }
  const crown = new THREE.IcosahedronGeometry(1, 0);
  const g = new THREE.Group(); g.name = 'villages';
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], cs: THREE.Color[]) => {
    const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((x, i) => { im.setMatrixAt(i, x); im.setColorAt(i, cs[i]); });
    im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); g.add(im); };
  put(body, std({ roughness: 0.92, vertexColors: true }), homes, walls);
  put(roof, std({ roughness: 0.8, side: THREE.DoubleSide }), homes, roofs);
  put(crown, std({ roughness: 0.95, flatShading: true }), trees, leaves);
  void m;
  return { group: g, houses: homes.length, trees: trees.length };
}

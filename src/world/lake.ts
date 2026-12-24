import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { std, phys, globalUniforms } from '../core/materials';
import { T } from '../core/textures';
import { wx, wz } from './layout';
import { tmats } from './traditional';
import { stones, block, boulder, lathe } from './stone';
import { waterUniforms } from '../core/water';
import { hexPavilion, corridorRun, raisedPavilion } from './classical';

/*
 * 状元湖, a remnant of the old city moat: two ponds joined under a three-arch white stone bridge
 * (west → east), a hexagonal pavilion in the north pond reached by a zig-zag walkway from the
 * north-east bank, and a curved green-tiled corridor over the water's edge on the south-east bank.
 */

const RAW: [number, number][] = [
  [119, 290], [126, 285.5], [136, 286.5], [144, 291], [148, 299], [154, 305], [157, 312.5], [156.5, 319], [158, 326],
  [161, 333], [162, 341], [159.5, 348.5], [154.5, 355.5], [146, 360.5], [134, 362], [123, 360], [116.5, 353], [115.5, 342],
  [116, 330], [115, 321], [117, 311], [117.5, 300],
];
/** Centre line of the corridor (survey metres), north-east end to south-west end. */
export const CORRIDOR: [number, number][] = [[160.5, 325], [164, 332.5], [165, 341], [162.5, 349.5], [157, 357.5], [148.5, 362.8], [138.5, 364.2]];

/** the stone walkway to the pavilion in the water */
const ZIG: [number, number][] = [[145.5, 294], [138.5, 294], [138.5, 290.3], [131, 290.3], [130.5, 296.4]];

/** Smoothed lake outline in world coordinates (x, z). */
export const LAKE: THREE.Vector2[] = (() => {
  const c = new THREE.CatmullRomCurve3(RAW.map(([x, y]) => new THREE.Vector3(wx(x), 0, wz(y))), true, 'centripetal');
  return c.getSpacedPoints(120).slice(0, 120).map(p => new THREE.Vector2(p.x, p.z));
})();

export const WATER_Y = -0.55;

/** Pond water: murky green body, rippled planar reflection weighted by Fresnel, highlights rolled off so the sun haze never burns out. */
const WATER_SHADER = {
  name: 'PondWater',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tNormal: { value: null }, uTime: { value: 0 }, uNight: { value: 0 } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWp;
    void main(){ vUv = textureMatrix * vec4(position, 1.0); vWp = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse, tNormal; uniform float uTime, uNight; varying vec4 vUv; varying vec3 vWp;
    void main(){
      vec2 n = texture2D(tNormal, vWp.xz * 0.11 + uTime * vec2(0.006, 0.004)).xy + texture2D(tNormal, vWp.xz * 0.27 - uTime * vec2(0.009, 0.005)).xy - 1.0;
      vec3 V = normalize(cameraPosition - vWp);
      float F = 0.05 + 0.95 * pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
      vec4 uv = vUv; uv.xy += n * 0.028 * uv.w;
      vec3 r = texture2DProj(tDiffuse, uv).rgb;
      r = r / (1.0 + 0.55 * max(r.r, max(r.g, r.b)));
      r = mix(vec3(dot(r, vec3(0.3, 0.6, 0.1))) * vec3(0.92, 1.02, 0.98), r, 0.55);
      vec3 body = color * (1.0 + n.x * 0.5) * mix(1.0, 0.12, uNight);
      gl_FragColor = vec4(mix(body, r, clamp(F + 0.1, 0.0, 0.85)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function lakeShape() {
  const s = new THREE.Shape();
  LAKE.forEach((p, i) => (i ? s.lineTo(p.x, -p.y) : s.moveTo(p.x, -p.y)));
  s.closePath();
  return s;
}
export function lakeHole() {
  const h = new THREE.Path();
  LAKE.forEach((p, i) => (i ? h.lineTo(p.x, -p.y) : h.moveTo(p.x, -p.y)));
  h.closePath();
  return h;
}

/** Points along the shore, pushed outward by `off` metres (for willows, lamps). */
export function shorePoints(step: number, off: number) {
  const out: THREE.Vector2[] = [];
  const cx = LAKE.reduce((a, p) => a + p.x, 0) / LAKE.length, cz = LAKE.reduce((a, p) => a + p.y, 0) / LAKE.length;
  let acc = 0;
  for (let i = 0; i < LAKE.length; i++) {
    const a = LAKE[i], b = LAKE[(i + 1) % LAKE.length];
    acc += a.distanceTo(b);
    if (acc < step) continue;
    acc = 0;
    const t = new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
    let n = new THREE.Vector2(t.y, -t.x);
    if (n.dot(new THREE.Vector2(a.x - cx, a.y - cz)) < 0) n.negate();
    out.push(new THREE.Vector2(a.x + n.x * off, a.y + n.y * off));
  }
  return out;
}

/** how far every bit of water is from the bank (or the island), for the shader that looks into it */
function shoreMap() {
  const W = 208, H = 324, d = new Uint8Array(W * H), inside = (x: number, z: number) => { let k = false; for (let i = 0, j = LAKE.length - 1; i < LAKE.length; j = i++) { const a = LAKE[i], c = LAKE[j]; if (a.y > z !== c.y > z && x < (c.x - a.x) * (z - a.y) / (c.y - a.y) + a.x) k = !k; } return k; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = -102 + (i + 0.5) * 0.25, z = -47 + (j + 0.5) * 0.25; let m = 1e9; if (inside(x, z)) for (let k = 0; k < LAKE.length; k++) { const a = LAKE[k], c = LAKE[(k + 1) % LAKE.length], dx = c.x - a.x, dz = c.y - a.y, t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz), 0, 1); m = Math.min(m, Math.hypot(x - a.x - dx * t, z - a.y - dz * t)); } else m = 0;
    m = Math.min(m, Math.max(0, Math.hypot(x - wx(130.5), z - wz(299)) - 3.2)); d[j * W + i] = Math.min(255, m * 25.5);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; waterUniforms.tShore.value = t;
}

/** how often the reflection in the lake is drawn: every n-th picture */
export const reflection = { every: 1 };
export function buildLake(root: THREE.Group) {
  const b = new Batch();
  const mats = tmats();

  // planar mirror for real reflections of the bridge, corridor and willows
  const mirror = new Reflector(new THREE.ShapeGeometry(lakeShape(), 1), {
    clipBias: 0.003, color: 0x2f4a30, shader: WATER_SHADER,
    textureWidth: Math.min(1600, innerWidth * devicePixelRatio * 0.6), textureHeight: Math.min(900, innerHeight * devicePixelRatio * 0.6),
  });
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = WATER_Y - 0.02; mirror.name = 'mirror';
  root.add(mirror);
  const paintMirror = mirror.onBeforeRender, clear = new THREE.Color(), inv = new THREE.Matrix4();
  let last = -1, n = 0;
  let seen = [1e9, 0, 0, 0, 0, 0];
  mirror.onBeforeRender = function (this: any, r: THREE.WebGLRenderer, sc: THREE.Scene, ...rest: any[]) {
    // once per picture at most, in the game every third: the matrix kept with it puts the older reflection in the right place
    const now = globalUniforms.uTime.value; if (now === last) return; last = now; const cam = rest[0] as THREE.Camera, e = cam.matrixWorld.elements, jumped = Math.hypot(e[12] - seen[0], e[13] - seen[1], e[14] - seen[2]) > 3 || e[8] * seen[3] + e[9] * seen[4] + e[10] * seen[5] < 0.9; if (n++ % reflection.every && waterUniforms.tMirror.value && !jumped) return; seen = [e[12], e[13], e[14], e[8], e[9], e[10]]; // after a jump or a quick turn an old picture would smear the red pavilion over the water
    // the sky is left out: where nothing stands behind the lake the water shows the painted sky
    const hide: THREE.Object3D[] = sc.children.filter(o => o.visible && (o as any).isObject3D && (o.type === 'Points' || (o as THREE.Mesh).isMesh)); if (reflection.every > 1) for (const k of ['rooms', 'closeup', 'grass', 'hedge', 'props', 'city-near']) { const o = sc.getObjectByName(k); if (o?.visible) hide.push(o); } hide.forEach(o => (o.visible = false)); r.getClearColor(clear); const a = r.getClearAlpha(); r.setClearColor(0x8fa4b8, 0);
    (paintMirror as any).call(this, r, sc, ...rest); r.setClearColor(clear, a); hide.forEach(o => (o.visible = true));
    waterUniforms.mirrorM.value.copy((mirror.material as THREE.ShaderMaterial).uniforms.textureMatrix.value).multiply(inv.copy(mirror.matrixWorld).invert()); waterUniforms.tMirror.value = mirror.getRenderTarget().texture;
  } as any;
  (mirror.material as THREE.ShaderMaterial).uniforms.tNormal.value = T.water();
  (mirror.material as THREE.ShaderMaterial).uniforms.uTime = globalUniforms.uTime;
  (mirror.material as THREE.ShaderMaterial).uniforms.uNight = globalUniforms.uNight;
  // tinted, rippled film over the mirror (green 状元湖 water)
  const geo = new THREE.ShapeGeometry(lakeShape(), 1).rotateX(-Math.PI / 2);
  const waterN = T.water();
  const water = new THREE.Mesh(geo, phys({
    color: 0x36552c, roughness: 0.12, metalness: 0, normalMap: waterN, normalScale: new THREE.Vector2(0.22, 0.22),
    clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.6, snow: 0, transparent: true, opacity: 0.7, depthWrite: false,
  }));
  (water.material as THREE.MeshPhysicalMaterial).normalMap!.repeat.set(0.08, 0.08);
  water.position.y = WATER_Y; water.receiveShadow = true; water.name = 'lake'; water.renderOrder = 1; water.visible = false;
  root.add(water);
  // lake bed (dark green-brown) to give depth at the edges
  const bed = new THREE.Mesh(new THREE.ShapeGeometry(lakeShape(), 1).rotateX(-Math.PI / 2), std({ color: 0x1c2618, roughness: 1, snow: 0 }));
  bed.position.y = WATER_Y - 1.2; root.add(bed);

  // the banks: battered rubble wall, a course of dressed stone, then coping slabs with open joints and rounded edges
  const S = stones(), N = LAKE.length, area = LAKE.reduce((k, p, i) => { const q = LAKE[(i + 1) % N]; return k + p.x * q.y - q.x * p.y; }, 0);
  const seg = LAKE.map((p, i) => { const q = LAKE[(i + 1) % N], d = q.clone().sub(p).normalize(); return new THREE.Vector2(d.y, -d.x).multiplyScalar(area > 0 ? 1 : -1); });
  const joint = LAKE.map((_, i) => { const a = seg[(i + N - 1) % N], c = seg[i], m = a.clone().add(c).normalize(); return m.multiplyScalar(1 / Math.max(0.6, m.dot(c))); }); // points away from the water
  const jig = (i: number) => { const v = Math.sin(i * 91.7) * 4375.85; return v - Math.floor(v); };
  for (let i = 0; i < N; i++) {
    const p = LAKE[i], q = LAKE[(i + 1) % N], dy = (jig(i) - 0.5) * 0.012, o = (jig(i + 7) - 0.5) * 0.02;
    b.add(block(p.x, p.y, q.x, q.y, joint[i], joint[(i + 1) % N], [[0.35, 0.0], [-0.02, 0.0], [-0.26, -1.9], [0.35, -1.9]], 0), S.rubble, undefined, { uv: 'box', uvScale: 2 });
    b.add(block(p.x, p.y, q.x, q.y, joint[i], joint[(i + 1) % N], [[0.42, 0.20 + dy], [-0.10 + o, 0.20 + dy], [-0.125 + o, 0.192 + dy], [-0.14 + o, 0.172 + dy], [-0.14 + o, 0.035], [-0.12 + o, 0.02], [0.42, 0.02]], 0.016), S.granite, undefined, { uv: 'box', uvScale: 1.2 });
  }
  // stones that have slipped into the water along the foot of the wall
  const small = [0, 1, 2].map(k => boulder(40 + k, 0.7));
  for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) { if (jig(i * 3 + k) > 0.42) continue; const p = LAKE[i], n = joint[i], d = -(0.34 + jig(i + k * 31) * 0.55), z = 0.10 + jig(i * 5 + k) * 0.17; b.add(small[(i + k) % 3], S.rock, mat4(p.x + n.x * d, WATER_Y - 0.05 + z * 0.2, p.y + n.y * d, jig(i) * 6, z * 1.3, z, z), { uv: 'box', uvScale: 1.2, cast: false }); }
  shoreMap();

  // three-arch stone bridge, west → east across the middle of the lake
  bridge(b, BRIDGE.x0, BRIDGE.z0, BRIDGE.x1, BRIDGE.z1);

  // hexagonal pavilion in the north pond with a zig-zag stone walkway from the north-east bank
  const hx = wx(130.5), hz = wz(299);
  const stone = mats.stone;
  b.add(new THREE.CylinderGeometry(3.4, 3.4, 1.4, 6), stone, mat4(hx, -0.7, hz, Math.PI / 6), { uv: 'box', uvScale: 2.4 });
  hexPavilion(b, { x: hx, z: hz, r: 2.3, colH: 3.1, tiles: 'glazedGreen', ry: Math.PI });
  const zig = ZIG;
  for (let i = 0; i < zig.length - 1; i++) {
    const [ax, ay] = zig[i], [cx, cy] = zig[i + 1], len = Math.hypot(cx - ax, cy - ay), ry = Math.atan2(cx - ax, cy - ay);
    const m = mat4(wx((ax + cx) / 2), 0, wz((ay + cy) / 2), ry), A = (x: number, y: number, z: number) => m.clone().multiply(mat4(x, y, z));
    b.add(new THREE.BoxGeometry(1.7, 0.3, len + 1.7), stone, A(0, 0.15, 0), { uv: 'box', uvScale: 2.4 });
    for (let k = -len / 2 + 0.4; k <= len / 2; k += 2.4) b.add(new THREE.BoxGeometry(1.3, 1.6, 0.4), stone, A(0, -0.75, k), { uv: 'box', uvScale: 2.4 });
    for (const s of [-1, 1]) {
      const L2 = len - 1.5; if (L2 < 0.6) continue;
      b.add(new THREE.BoxGeometry(0.12, 0.12, L2), mats.whiteStone, A(s * 0.78, 0.82, 0), { cast: false });
      for (let k = -L2 / 2; k <= L2 / 2 + 0.01; k += L2 / Math.max(1, Math.round(L2 / 1.3))) b.add(new THREE.BoxGeometry(0.16, 0.62, 0.16), mats.whiteStone, A(s * 0.78, 0.6, k));
    }
  }

  // curved corridor: short straight bays following the bank, raised double-eave pavilion in the middle
  for (let i = 0; i < CORRIDOR.length - 1; i++) corridorRun(b, wx(CORRIDOR[i][0]), wz(CORRIDOR[i][1]), wx(CORRIDOR[i + 1][0]), wz(CORRIDOR[i + 1][1]), { width: 2.6 });
  raisedPavilion(b, mat4(wx(163.9), 0, wz(345), -0.28), 4.6, 4.5, 'glazedGreen');

  // lake stones in twos and threes on the lawn side of the coping
  const big = [0, 1, 2, 3, 4].map(k => boulder(k + 1, [1.25, 0.85, 1.05, 0.7, 1.4][k]));
  shorePoints(9, 1.25).forEach((p, i) => {
    if (jig(i) < 0.42) return; const n = 1 + Math.floor(jig(i + 50) * 3);
    for (let k = 0; k < n; k++) { const z = (k ? 0.26 : 0.52) + jig(i * 7 + k) * 0.26, a = jig(i + k * 13) * 6.28, d = k ? 0.75 + jig(k + i) * 0.35 : 0; b.add(big[(i + k * 2) % 5], S.rock, mat4(p.x + Math.cos(a) * d, 0.16, p.y + Math.sin(a) * d, jig(i + k) * 6, z * 1.15, z, z), { uv: 'box', uvScale: 1.2 }); }
  });

  root.add(b.build('lake'));
  return { water, mirror };
}

const BRIDGE = { x0: wx(111.5), z0: wz(322.2), x1: wx(160), z1: wz(317.2), width: 3.4, rise: 2.9 };
/** Height of the bridge deck at a point, null beside it: the hump and the slab at either end, between the balustrades. */
export function bridgeDeck(x: number, z: number): number | null {
  const { x0, z0, x1, z1, width, rise } = BRIDGE, len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len, px = x - (x0 + x1) / 2, pz = z - (z0 + z1) / 2, u = px * dx + pz * dz, v = pz * dx - px * dz;
  if (Math.abs(v) > width / 2 - 0.42 || Math.abs(u) > len / 2 + 3) return null;
  return Math.abs(u) > len / 2 ? 0.345 : 0.36 + rise * Math.pow(Math.sin(Math.PI * (u / len + 0.5)), 2.6);
}
/** raised floors by the water that can be walked on: [ax, ay, bx, by, half width, height, how far it reaches past its ends], survey metres */
const FLOORS: number[][] = [
  ...CORRIDOR.slice(1).map((p, i) => [...CORRIDOR[i], ...p, 1.02, 0.35, 0.65]),
  ...ZIG.slice(1).map((p, i) => [...ZIG[i], ...p, 0.6, 0.3, i ? 0.6 : 1.1]),
  [130.5, 296.3, 129.2, 296.6, 0.5, 0.45, 0.3], [129.2, 296.6, 130.5, 299, 0.55, 0.45, 0.2], [130.4, 299, 130.6, 299, 1.4, 0.45, 0], // round the corner post, in on the open side
];
/** Height of the bridge, corridor, stone walkway or pavilion floor at a point, null beside them. */
export function deck(x: number, z: number): number | null {
  const sx = x + 215, sy = z + 330;
  if (sx > 326 && sx < 342 && Math.abs(sy - 297.3) < 8.7) { // red steps and passage of the 教学楼 (teaching.ts): the steps end at the walls, the passage runs through
    const o = Math.max(328 - sx, sx - 340), mid = Math.abs(sy - 297.3) < 1.5; if (o > 1.46 || !(mid || o > 0.6)) return null; return o < 0.39 ? 0.65 : 0.65 * (1.46 - o) / 1.07; }
  if (sx < 105 || sx > 170 || sy < 285 || sy > 370) return null; let h = bridgeDeck(x, z);
  for (const [ax, ay, bx, by, half, y, past] of FLOORS) { const len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len, u = (sx - ax) * dx + (sy - ay) * dy; if (u > -past && u < len + past && Math.abs((sy - ay) * dx - (sx - ax) * dy) < half && (h === null || y > h)) h = y; }
  return h;
}
/** Humped multi-arch bridge: deck profile extruded with arch holes; balustrades follow the deck. */
function bridge(b: Batch, x0: number, z0: number, x1: number, z1: number) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const { width, rise } = BRIDGE, base = WATER_Y - 1.0;
  const deckY = (u: number) => 0.35 + rise * Math.pow(Math.sin(Math.PI * (u / len + 0.5)), 2.6); // u in [-len/2, len/2]
  const shape = new THREE.Shape();
  const N = 60;
  shape.moveTo(-len / 2, base);
  for (let i = 0; i <= N; i++) { const u = -len / 2 + (i / N) * len; shape.lineTo(u, deckY(u)); }
  shape.lineTo(len / 2, base);
  shape.closePath();
  // three arches: a big one in the centre, two smaller
  const arches = [[0, 3.5], [-7.4, 2.2], [7.4, 2.2]];
  for (const [ac, r] of arches) {
    if (Math.abs(ac) + r > len / 2 - 1) continue;
    const top = deckY(ac) - 0.7;
    const springY = top - r;
    const h = new THREE.Path();
    h.moveTo(ac - r, base + 0.05);
    h.lineTo(ac - r, springY);
    h.absarc(ac, springY, r, Math.PI, 0, true);
    h.lineTo(ac + r, base + 0.05);
    h.closePath();
    shape.holes.push(h);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 18 });
  geo.translate(0, 0, -width / 2);
  const S = stones(), marble = S.marble;
  const F = mat4(cx, 0, cz, ry);
  b.add(geo, S.granite, F, { uv: 'box', uvScale: 1.2, uvRot: ry });
  // rings of cut stones round the arches, standing a little proud, with a carved key stone
  for (const [ac, r] of arches) {
    const spring = deckY(ac) - 0.7 - r, n = Math.round(r * 4.4) | 1;
    for (let i = 0; i < n; i++) { const a0 = Math.PI * i / n + 0.006 / r, a1 = Math.PI * (i + 1) / n - 0.006 / r, key = i === n >> 1, ro = r + (key ? 0.56 : 0.42), sh = new THREE.Shape(); sh.absarc(ac, spring, r - 0.03, a0, a1, false); sh.absarc(ac, spring, ro, a1, a0, true); const g = new THREE.ExtrudeGeometry(sh, { depth: width + (key ? 0.26 : 0.14), bevelEnabled: false, curveSegments: 3 }); g.translate(0, 0, -(width + (key ? 0.26 : 0.14)) / 2); b.add(g, marble, F, { uv: 'box', uvScale: 1.2, uvRot: ry }); }
  }
  // string course under the balustrade
  for (let i = 0; i < 48; i++) { const u0 = -len / 2 + len * i / 48, u1 = u0 + len / 48, y0 = deckY(u0), y1 = deckY(u1), sl = Math.atan2(y1 - y0, u1 - u0); b.add(new THREE.BoxGeometry(Math.hypot(u1 - u0, y1 - y0) - 0.01, 0.16, width + 0.34), marble, F.clone().multiply(mat4((u0 + u1) / 2, (y0 + y1) / 2 - 0.07, 0, 0, 1, 1, 1, 0, sl)), { uv: 'box', uvScale: 1.2, uvRot: ry }); }
  // balustrade: posts with lotus caps + panels following the deck
  const red = std({ color: 0xc0261c, roughness: 0.5, snow: 0 });
  // posts with lotus-bud heads; between them a hand rail on small vases over a panel with a carved frame (寻杖栏板)
  const bud = lathe([[0.001, 0.40], [0.030, 0.385], [0.070, 0.33], [0.098, 0.25], [0.105, 0.18], [0.090, 0.115], [0.066, 0.085], [0.066, 0.07], [0.112, 0.055], [0.118, 0.035], [0.105, 0.015], [0.105, 0]], 16), vase = lathe([[0.05, 0.22], [0.062, 0.20], [0.034, 0.165], [0.030, 0.14], [0.066, 0.085], [0.066, 0.05], [0.04, 0.015], [0.055, 0]], 10);
  const flute: THREE.BufferGeometry[] = []; void flute; const top = new THREE.CapsuleGeometry(0.062, 1, 4, 10).rotateZ(Math.PI / 2);
  for (const s of [-1, 1]) {
    const z = s * (width / 2 - 0.02), step = 1.6;
    for (let u = -len / 2 + 0.3; u <= len / 2 - 0.3; u += step) {
      const y = deckY(u), Q = (x: number, yy: number, w: number, h: number, d: number, m: THREE.Material = marble) => b.add(new THREE.BoxGeometry(w, h, d), m, F.clone().multiply(mat4(x, yy, z)), { uv: 'box', uvScale: 1.2, uvRot: ry });
      Q(u, y + 0.50, 0.20, 1.06, 0.20); Q(u, y + 0.08, 0.25, 0.16, 0.25); for (const e of [-1, 1]) { b.add(new THREE.BoxGeometry(0.12, 0.62, 0.02), S.granite, F.clone().multiply(mat4(u, y + 0.56, z + e * 0.104)), { uv: 'box', uvScale: 1.2, uvRot: ry, cast: false }); }
      Q(u, y + 1.045, 0.235, 0.04, 0.235); b.add(bud, marble, F.clone().multiply(mat4(u, y + 1.06, z)), { uv: 'box', uvScale: 1.2 });
      if (u + step > len / 2 - 0.3) continue; const slope = Math.atan2(deckY(u + step) - y, step), ym = (y + deckY(u + step)) / 2, L = step / Math.cos(slope) - 0.21, P = F.clone().multiply(mat4(u + step / 2, ym, z, 0, 1, 1, 1, 0, slope)), A = (x: number, yy: number, w: number, h: number, d: number, m: THREE.Material = marble) => b.add(new THREE.BoxGeometry(w, h, d), m, P.clone().multiply(mat4(x, yy, 0)), { uv: 'box', uvScale: 1.2, uvRot: ry });
      A(0, 0.055, L, 0.11, 0.17); A(0, 0.32, L, 0.42, 0.085, S.granite); A(0, 0.505, L, 0.07, 0.125); A(0, 0.145, L, 0.07, 0.125); for (const e of [-1, 0, 1]) A(e * (L / 2 - 0.035), 0.325, e ? 0.07 : 0.06, 0.30, 0.125);
      for (const e of [-0.36, 0, 0.36]) b.add(vase, marble, P.clone().multiply(mat4(e * L, 0.54, 0, 0, 1, 1, 0.8)), { uv: 'box', uvScale: 1.2 });
      b.add(top, marble, P.clone().multiply(mat4(0, 0.81, 0, 0, L - 0.10, 1, 1)), { uv: 'box', uvScale: 1.2 });
      for (const e of [-1, 1]) for (const f of [-1, 1]) b.add(new THREE.TorusGeometry(0.085, 0.014, 6, 18), marble, P.clone().multiply(mat4(e * L / 4, 0.325, f * 0.045)), { uv: 'box', uvScale: 1.2, cast: false }); // a round flower on every panel
    }
  }
  // red name plaque on the crown (as in the photos)
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.9, 0.4, 0.04), red, F.clone().multiply(mat4(0, deckY(0) + 0.32, s * (width / 2 + 0.10))), { cast: false });
  // landing steps at both ends
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(3, 0.35, width + 0.6), marble, F.clone().multiply(mat4(s * (len / 2 + 1.2), 0.17, 0)), { uv: 'box', uvScale: 2.4, uvRot: ry });
}

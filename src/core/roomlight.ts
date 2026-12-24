import * as THREE from 'three';

/* Light inside the furnished rooms, traced beforehand (src/dev/bakeroom.ts) for one teaching storey, the "kit": one point every
   25 cm stores what daylight, ceiling lamps and sun patches on floor and desks send there after bouncing about. The parts stay
   apart, so every room weighs them by itself (aLit) and the hour only changes a few tints.
   The rooms stand turned and slightly stretched in the real buildings. Light and pictures are always looked up at the place a
   point has in the kit (vRoomP), directions are turned back into the kit (vTurn), so everything keeps fitting.

   Furniture (instanced):  aFit vec4 see roomFit() · aLit vec4 (day, sun, lamps, 1 = the bright side is the corridor side)
   Room shells (plain mesh in world coordinates): aKit vec3 kit position · aLit vec4 (day, sun, lamps, mode 0 grid / 1 grid flipped /
   2 simple light for corridors, halls and stairs, aKit then being local to the cell; 4 more for each number given by sunGate()) · aTurn vec2 (cos, sin) of the turn kit → world */
export const RGRID = { x0: -10.6, y0: 0.1, z0: -11.2, s: 0.25, nx: 208, ny: 14, nz: 46, hours: [6, 8, 10, 12, 14, 16, 18] };
export const ROOM_SCALE = { day: 0.6, lamp: 0.12, sun: 0.35 }; // brightest stored values (square root coded)
const ROOM_FILL = 0.8;
/** what the base pass writes into alpha for everything indoors; PhotoPass develops those pixels with the indoor film */
export const ROOM_MARK = 0.875;

/** how the eye has settled, shared by all passes: exposure of the rooms, whether the visitor stands in one, brightness of the room light at this hour */
export const roomView = { exposure: { value: 1 }, inside: { value: 0 }, e: { value: 1 } };

/** Where the sun can get into a room: for each wall of a cell (x 0..L, z 0..-D) the frame round all its openings. One texel of the sun's shadow map
    is 9 cm wide, so the map alone lets it shine along the tops of the walls and down the corners. The number returned goes into the fourth place of aLit. */
const GATES = 128, gate = new THREE.DataTexture(new Float32Array(GATES * 5 * 4), 5, GATES, THREE.RGBAFormat, THREE.FloatType), gated = new WeakMap<object, number>(); let gates = 0;
export function sunGate(room: { L: number; D: number; gaps: Record<'W' | 'C' | 'A' | 'B', { a: number; b: number; y0: number; y1: number }[]> }) {
  let i = gated.get(room); if (i !== undefined || gates + 1 >= GATES) return 2 + 4 * (i ?? 0); gated.set(room, i = ++gates); const d = gate.image.data as Float32Array; d.set([room.L, room.D], i * 20);
  (['W', 'C', 'A', 'B'] as const).forEach((w, k) => { const l = room.gaps[w], low = (f: 'a' | 'y0') => Math.min(...l.map(g => g[f])), high = (f: 'b' | 'y1') => Math.max(...l.map(g => g[f])); d.set(l.length ? [low('a'), high('b'), low('y0'), high('y1')] : [0, 0, -9, -9], (i! * 5 + k + 1) * 4); });
  gate.needsUpdate = true; return 2 + 4 * i;
}

/* ---- kit room → real room ---- x keeps its place up to `p`, the last `t` metres (lockers, cupboards) move with the back wall as they are,
   the bit between takes up the difference; rooms shorter than the furniture needs push it together. y above 2.3 m is squashed to the real ceiling. */
export type RoomSort = 'class' | 'lab' | 'office';
export type Fit = [stretch: number, height: number, depth: number, zOffset: number];
export const ROOM_SPEC: Record<RoomSort, { x0: number; L: number; p: number; t: number }> = { class: { x0: 0, L: 10, p: 9.13, t: 0.6 }, lab: { x0: 20.48, L: 12, p: 11.13, t: 0.85 }, office: { x0: 32.72, L: 8, p: 7.3, t: 0.5 } };
export const ROOM_D = 8, ROOM_H = 3.5, SQUASH = 2.3, PIVOT = 1.1; // the stretch counts from 1.1 m before the back wall (x = 8.9 in a classroom)
export const FIT_GLSL = /* glsl */ `
  vec3 roomFit(vec3 p, vec4 f){
    vec4 k = p.x < 15.0 ? vec4(0.0, 10.0, 9.13, 0.6) : p.x < 32.6 ? vec4(20.48, 12.0, 11.13, 0.85) : vec4(32.72, 8.0, 7.3, 0.5);
    float x = p.x - k.x, L = k.y + ${PIVOT} * (f.x - 1.0), q = min(1.0, (L - k.w) / k.z);
    x = x <= k.z ? x * q : x >= k.y - k.w ? x + L - k.y : mix(k.z * q, L - k.w, (x - k.z) / (k.y - k.w - k.z));
    return vec3(x, p.y <= ${SQUASH} ? p.y : ${SQUASH} + (p.y - ${SQUASH}) * (f.y - ${SQUASH}) / ${(ROOM_H - SQUASH).toFixed(2)}, p.z * f.z + f.w); }`;

const VERT_PARS = /* glsl */ `
  varying vec3 vRoomP; varying vec4 vLit; varying vec2 vTurn; attribute vec4 aLit;
  #ifdef USE_INSTANCING
    attribute vec4 aFit; ${FIT_GLSL}
  #else
    attribute vec3 aKit; attribute vec2 aTurn;
  #endif`;
const VERT_BEGIN = /* glsl */ `#include <begin_vertex>
  vLit = aLit;
  #ifdef USE_INSTANCING
    vRoomP = transformed; transformed = roomFit(transformed, aFit); vTurn = normalize(vec2(instanceMatrix[0].x, -instanceMatrix[0].z));
  #else
    vRoomP = aKit; vTurn = aTurn;
  #endif`;
// the sun's shadow map is set for a whole campus seen from outside; walls indoors are thin and need their own small offsets
const VERT_SHADOW = /* glsl */ `#include <shadowmap_vertex>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * (worldPosition + vec4(shadowWorldNormal * 0.035, 0.0));
  #endif`;

/** depth material of the instanced furniture: it casts its shadow where it really stands */
export function fitDepth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aFit; ${FIT_GLSL}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = roomFit(transformed, aFit);'); };
  m.customProgramCacheKey = () => 'roomfit'; return m;
}

const FRAG_PARS = /* glsl */ `
  precision highp sampler3D; varying vec3 vRoomP; varying vec4 vLit; varying vec2 vTurn;
  uniform highp sampler2D rGate; uniform sampler3D rCol, rDir, rSunCol, rSunDir; uniform vec3 rSky, rSunny, rLamp, rFloorD, rFloorS, rFloorL, rSun; uniform float rMean, rGloss, rE;
  vec3 toKit(vec3 v){ return vec3(vTurn.x * v.x - vTurn.y * v.z, v.y, vTurn.y * v.x + vTurn.x * v.z); }
  vec3 roomLight(vec3 p, vec3 n, vec4 w){ // n in kit space
    if (w.w > 1.5) { // corridors, halls, stairs: light from the window side dying away with depth, a row of lamps overhead
      float far = max(-p.z, 0.0);
      return rSky * w.x * 0.30 * (0.14 + 0.86 * exp(-far * 0.32)) * (0.80 + 0.34 * n.z + 0.10 * n.y) + rSunny * w.y * 0.085 * exp(-far * 0.30) * (0.80 - 0.40 * n.y)
        + rLamp * w.z * 0.040 * (0.88 + 0.18 * n.y) * (0.90 + 0.10 * cos(p.x * 1.571)) * (0.90 + 0.10 * smoothstep(0.0, 1.2, p.y)); }
    float side = p.z; if (w.w > 0.5) { p.z = -8.0 - p.z; n.z = -n.z; }
    vec3 size = vec3(${RGRID.nx}.0, ${RGRID.ny}.0, ${RGRID.nz}.0), g = clamp((p + n * 0.16 - vec3(${RGRID.x0}, ${RGRID.y0}, ${RGRID.z0})) / ${RGRID.s} + 0.5, vec3(0.5), size - 0.5) / size, d = vec3(g.xy, g.z * 0.5), l = d + vec3(0.0, 0.0, 0.5);
    vec3 e = texture(rCol, d).rgb * rSky * w.x * max(1.0 + 2.0 * dot(texture(rDir, d).xyz, n), 0.12) + texture(rCol, l).rgb * rLamp * w.z * max(1.0 + 2.0 * dot(texture(rDir, l).xyz, n), 0.12);
    if (w.y > 0.004) e += texture(rSunCol, g).rgb * rSunny * w.y * max(1.0 + 2.0 * dot(texture(rSunDir, g).xyz, n), 0.12);
    vec3 mean = rFloorD * w.x + rFloorS * w.y + rFloorL * w.z; // the grid is coarse and one bounce short: a share of the room's mean light softens it
    return max(e, mean * (p.z > -0.32 || abs(p.z + 8.1) < 0.3 ? 0.62 : 0.3)) + mean * ${ROOM_FILL}; }
  float sunThrough(vec3 p, vec3 s, float w){ // follows the ray to the sun to the wall where it leaves the room: is there an opening?
    int i = int(floor(w * 0.25)); if (i < 1) return 1.0; vec4 r = texelFetch(rGate, ivec2(0, i), 0);
    float tx = s.x > 1e-5 ? (r.x - p.x) / s.x : s.x < -1e-5 ? -p.x / s.x : 1e6, tz = s.z > 1e-5 ? -p.z / s.z : s.z < -1e-5 ? (-r.y - p.z) / s.z : 1e6; bool side = tx < tz;
    vec3 q = p + s * max(min(tx, tz), 0.0); vec4 b = texelFetch(rGate, ivec2(side ? (s.x > 0.0 ? 4 : 3) : (s.z > 0.0 ? 1 : 2), i), 0); vec2 o = vec2(side ? q.z : q.x, q.y), e = smoothstep(b.xz - 0.03, b.xz + 0.03, o) * (1.0 - smoothstep(b.yw - 0.03, b.yw + 0.03, o)); return e.x * e.y; }
  vec3 roomMirror(vec3 p, vec3 r, vec4 w){ // the reflection belongs to a room of 10 x 8 m: aim at the point on its walls
    if (w.w > 1.5) return r; if (w.w > 0.5) { p.z = -8.0 - p.z; r.z = -r.z; }
    float len = p.x < 15.0 ? 10.0 : p.x < 32.6 ? 12.0 : 8.0; vec3 q = vec3((p.x - (p.x < 15.0 ? 0.0 : p.x < 32.6 ? 20.48 : 32.72)) / len * 10.0, p.y, p.z + 8.0);
    vec3 c = clamp(q, vec3(0.02), vec3(9.98, 3.48, 7.98)), t = max((vec3(10.0, 3.5, 8.0) - c) / r, -c / r); return c + r * min(t.x, min(t.y, t.z)) - vec3(5.0, 1.7, 4.0); }`;

// which side of a face is lit follows from its normal, not from the order of its corners
const FACE = THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', 'dot(normalize(vNormal), normalize(vViewPosition)) < -0.04 ? -1.0 : 1.0');
// only the sun reaches in from outside: no hemisphere, no street lamps, no sky reflection
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replace('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0')
  .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color = rSun * (step(0.004, vLit.y) * sunThrough(vRoomP, toKit(inverseTransformDirection(directLight.direction, viewMatrix)), vLit.w));')
  .replace('directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord', '-0.00003, directionalLightShadow.shadowRadius, vDirectionalShadowCoord')
  + /* glsl */ `
  vec3 roomE = roomLight(vRoomP, toKit(inverseTransformDirection(geometryNormal, viewMatrix)), vLit); irradiance = PI * roomE;`;
const MIRROR = /* glsl */ `
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    { vec3 rr = toKit(inverseTransformDirection(normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, pow4(material.roughness))), viewMatrix));
      radiance = textureLod(envMap, normalize(roomMirror(vRoomP, rr, vLit)), roughnessToMip(material.roughness)).rgb * envMapIntensity * rGloss * clamp(dot(roomE, vec3(0.333)) / rMean * 0.8, 0.0, 1.25); }
  #endif`;

export class RoomLight {
  private v3 = () => ({ value: new THREE.Vector3() });
  uniforms = { rGate: { value: gate }, rCol: { value: null as THREE.Data3DTexture | null }, rDir: { value: null as THREE.Data3DTexture | null }, rSunCol: { value: null as THREE.Data3DTexture | null }, rSunDir: { value: null as THREE.Data3DTexture | null },
    rSky: this.v3(), rSunny: this.v3(), rLamp: this.v3(), rFloorD: this.v3(), rFloorS: this.v3(), rFloorL: this.v3(), rSun: this.v3(), rMean: { value: 1 }, rGloss: { value: 1.1 }, rE: roomView.e };
  /** brightness of a fully lit room at this hour */
  mean = 0.2;
  private d!: Uint8Array; private sky = new THREE.Color(); private sun = new THREE.Color(); private lamp = new THREE.Color(); private hour = 12; private mixed = -1; private avg: number[][] = [];
  private tex(depth: number) { const t = new THREE.Data3DTexture(new Uint16Array(RGRID.nx * RGRID.ny * depth * 4) as any, RGRID.nx, RGRID.ny, depth); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; return t; }
  private static sq = new Float32Array(256).map((_, i) => (i / 255) ** 2);
  /** the stored block k (colour) and k + 1 (direction) into a slab of a texture; two hours of the sun are blended */
  private fill(col: THREE.Data3DTexture, dir: THREE.Data3DTexture, slab: number, parts: [block: number, scale: number][]) {
    const n = RGRID.nx * RGRID.ny * RGRID.nz, m = n * 3, d = this.d, C = col.image.data as unknown as Uint16Array, D = dir.image.data as unknown as Uint16Array, H16 = THREE.DataUtils.toHalfFloat, sq = RoomLight.sq, o = slab * n * 4;
    for (let i = 0; i < n; i++) {
      let r = 0, g = 0, b = 0, x = 0, y = 0, z = 0;
      for (const [k, s] of parts) { if (!s) continue; const j = k * m + i * 3, q = j + m, R = sq[d[j]] * s, G = sq[d[j + 1]] * s, B = sq[d[j + 2]] * s, l = R * 0.2126 + G * 0.7152 + B * 0.0722; r += R; g += G; b += B; x += (d[q] / 127.5 - 1) * l; y += (d[q + 1] / 127.5 - 1) * l; z += (d[q + 2] / 127.5 - 1) * l; }
      const l = Math.max(r * 0.2126 + g * 0.7152 + b * 0.0722, 1e-5), j = o + i * 4; C[j] = H16(r); C[j + 1] = H16(g); C[j + 2] = H16(b); D[j] = H16(x / l); D[j + 1] = H16(y / l); D[j + 2] = H16(z / l);
    }
    col.needsUpdate = dir.needsUpdate = true;
  }
  async load(b64: string) {
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const p = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const n = RGRID.nx * RGRID.ny * RGRID.nz, blocks = 4 + 2 * RGRID.hours.length; let at = 0;
    if (p.length !== n * blocks * 3) throw new Error('room light does not fit the grid');
    const d = this.d = new Uint8Array(n * 3 * blocks), nx = RGRID.nx;
    for (let k = 0; k < blocks; k++) for (let c = 0; c < 3; c++) for (let i = 0, o = k * n * 3 + c; i < n; i += nx) for (let x = 0, v = 0; x < nx; x++, o += 3) { v = (v + p[at++]) & 255; d[o] = v; }
    const u = this.uniforms; u.rCol.value = this.tex(RGRID.nz * 2); u.rDir.value = this.tex(RGRID.nz * 2); u.rSunCol.value = this.tex(RGRID.nz); u.rSunDir.value = this.tex(RGRID.nz);
    this.fill(u.rCol.value, u.rDir.value, 0, [[0, ROOM_SCALE.day]]); this.fill(u.rCol.value, u.rDir.value, 1, [[2, ROOM_SCALE.lamp]]);
    for (let k = 0; k < blocks; k += 2) { const s = k === 0 ? ROOM_SCALE.day : k === 2 ? ROOM_SCALE.lamp : ROOM_SCALE.sun, t = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) t[c] += RoomLight.sq[this.d[(k * n + i) * 3 + c]]; this.avg[k] = t.map(v => v / n * s); }
  }
  get ready() { return !!this.d; }
  private hours(h: number) { const H = RGRID.hours, f = THREE.MathUtils.clamp((h - H[0]) / 2, 0, H.length - 1), i = Math.min(Math.floor(f), H.length - 2); return [i, f - i]; }
  /** tints of the parts for an hour of the day; `beam` is the direct sun */
  set(h: number, sky: THREE.Color, sun: THREE.Color, lamp: THREE.Color, beam = 1) {
    if (!this.d) return; this.hour = h; this.sky.copy(sky); this.sun.copy(sun); this.lamp.copy(lamp); const u = this.uniforms, [i, k] = this.hours(h), A = this.avg;
    if (Math.abs(this.mixed - h) > 0.01) { this.mixed = h; this.fill(u.rSunCol.value!, u.rSunDir.value!, 0, [[4 + i * 2, ROOM_SCALE.sun * (1 - k)], [6 + i * 2, ROOM_SCALE.sun * k]]); }
    const put = (t: { value: THREE.Vector3 }, c: THREE.Color, a = [1, 1, 1]) => t.value.set(c.r * a[0], c.g * a[1], c.b * a[2]);
    put(u.rSky, sky); put(u.rSunny, sun); put(u.rLamp, lamp); put(u.rFloorD, sky, A[0]); put(u.rFloorL, lamp, A[2]); put(u.rFloorS, sun, [0, 1, 2].map(c => A[4 + i * 2][c] * (1 - k) + A[6 + i * 2][c] * k)); u.rSun.value.set(sun.r, sun.g, sun.b).multiplyScalar(Math.PI * beam);
    const s = new THREE.Vector3().add(u.rFloorD.value).add(u.rFloorL.value).add(u.rFloorS.value); this.mean = u.rMean.value = s.x * 0.2126 + s.y * 0.7152 + s.z * 0.0722;
  }
  /** light at a point of the kit, for people: mean colour, and the way it comes from (light on a face n: col × max(1 + 2 dir·n, 0.12)) */
  sample(p: THREE.Vector3, lit: [number, number, number] = [1, 1, 1], flip = false) {
    const col = new THREE.Color(0, 0, 0), dir = new THREE.Vector3(); if (!this.d) return { col, dir };
    const G = RGRID, n = G.nx * G.ny * G.nz, q = (v: number, o: number, c: number) => THREE.MathUtils.clamp(Math.round((v - o) / G.s), 0, c - 1), i = (q(flip ? -ROOM_D - p.z : p.z, G.z0, G.nz) * G.ny + q(p.y, G.y0, G.ny)) * G.nx + q(p.x, G.x0, G.nx), [h, k] = this.hours(this.hour);
    for (const [b, s, c] of [[0, ROOM_SCALE.day * lit[0], this.sky], [2, ROOM_SCALE.lamp * lit[2], this.lamp], [4 + h * 2, ROOM_SCALE.sun * lit[1] * (1 - k), this.sun], [6 + h * 2, ROOM_SCALE.sun * lit[1] * k, this.sun]] as [number, number, THREE.Color][]) {
      if (!s) continue; const j = (b * n + i) * 3, w = j + n * 3, R = RoomLight.sq[this.d[j]] * s * c.r, g = RoomLight.sq[this.d[j + 1]] * s * c.g, B = RoomLight.sq[this.d[j + 2]] * s * c.b, l = R * 0.2126 + g * 0.7152 + B * 0.0722; col.r += R; col.g += g; col.b += B; dir.x += (this.d[w] / 127.5 - 1) * l; dir.y += (this.d[w + 1] / 127.5 - 1) * l; dir.z += (this.d[w + 2] / 127.5 - 1) * l; }
    const u = this.uniforms; for (const [f, w] of [[u.rFloorD, lit[0]], [u.rFloorS, lit[1]], [u.rFloorL, lit[2]]] as [{ value: THREE.Vector3 }, number][]) { col.r += f.value.x * w * ROOM_FILL; col.g += f.value.y * w * ROOM_FILL; col.b += f.value.z * w * ROOM_FILL; }
    dir.divideScalar(Math.max(col.r * 0.2126 + col.g * 0.7152 + col.b * 0.0722, 1e-5)); if (flip) dir.z = -dir.z; return { col, dir };
  }
  /** the simple light of corridors, halls and stairs (roomLight() above, mode 2) */
  hall(p: THREE.Vector3, lit: [number, number, number]) {
    const u = this.uniforms, far = Math.max(-p.z, 0), a = 0.24 * lit[0] * (0.14 + 0.86 * Math.exp(-far * 0.32)), b = 0.068 * lit[1] * Math.exp(-far * 0.3), c = 0.032 * lit[2], v = u.rSky.value.clone().multiplyScalar(a).addScaledVector(u.rSunny.value, b).addScaledVector(u.rLamp.value, c), s = u.rSky.value.y * a, l = u.rLamp.value.y * c, t = Math.max(s + l, 1e-5);
    return { col: new THREE.Color(v.x, v.y, v.z), dir: new THREE.Vector3(0, (s * 0.05 + l * 0.1) / t, s * 0.2 / t) };
  }
  /** teaches a standard material to use the traced light, to mirror the room it stands in, and to mark its pixels as indoors.
      Emissive colours are meant as they look at normal exposure and follow the room's lamps. */
  patch(mat: THREE.Material) {
    const m = mat as any; if (m.userData.room || !m.isMeshStandardMaterial) return mat; m.userData.room = true; m.fog = false;
    if (m.transparent) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.depthWrite = false; } // the mark behind it stays
    const prev = m.onBeforeCompile?.bind(m), key = m.customProgramCacheKey?.bind(m), clear = m.transparent;
    m.onBeforeCompile = (sh: any, r: any) => {
      prev?.(sh, r); Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <begin_vertex>', VERT_BEGIN).replace('#include <shadowmap_vertex>', VERT_SHADOW);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <normal_fragment_begin>', FACE).replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <lights_fragment_maps>', MIRROR)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vLit.z / rE;').replace('#include <opaque_fragment>', 'outgoingLight *= rE;\n#include <opaque_fragment>');
      if (!clear) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.a = ${ROOM_MARK};`);
    };
    m.customProgramCacheKey = () => (key ? key() : '') + '|room' + (clear ? 'c' : ''); m.needsUpdate = true; return mat;
  }
}

/** The indoor film: a camera's white balance, contrast and shoulder. c is room light × rE; v runs −0.5..0.5 over the picture. */
export const ROOM_FILM = /* glsl */ `
  vec3 roomFilm(vec3 c, float ex, vec2 v){
    c = pow(max(c * vec3(0.98, 1.0, 1.06), 0.0) / 0.18, vec3(1.06)) * 0.18; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.12);
    c *= mix(vec3(1.0), vec3(1.03, 1.0, 0.97), smoothstep(0.05, 1.2, l)) * (1.0 - dot(v, v) * 0.70) * ex / 0.6;
    c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * max(c, 0.0); c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    c = clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)); }`;

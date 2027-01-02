import * as THREE from 'three';

/* Lamp light at night, worked out for every pixel from the lamps that really stand near it. The lamps are sorted once into a
   coarse table over the campus and its street; a shader looks up the few that can reach a spot. */
export type Lamp = { x: number; y: number; z: number; kind: 0 | 1 | 2 }; // garden lantern, street lamp, soft wash over a court or square
const X0 = -244, Z0 = -380, S = 6, NX = 78, NZ = 112, K = 6, REACH = [17, 30, 38];
/* below the campus's table a second one, for the streets of the county: it goes along with the eye */
const FAR = 64, F = 8, farAt = new THREE.Vector2(1e6, 1e6);
const table = new THREE.DataTexture(new Float32Array(NX * K * (NZ + FAR) * 4), NX * K, NZ + FAR, THREE.RGBAFormat, THREE.FloatType);
export const lampUniforms: Record<string, THREE.IUniform> = { tLamps: { value: table }, uLampAt: { value: farAt } };
/** the street lamps round a place out in the county */
export function setFarLamps(x: number, z: number, list: Lamp[]) {
  const d = table.image.data as Float32Array, w = NX * K * 4, x0 = Math.round(x / F - FAR / 2) * F, z0 = Math.round(z / F - FAR / 2) * F, n = new Uint8Array(FAR * FAR); farAt.set(x0, z0); d.fill(0, NZ * w);
  for (const l of list) { const r = REACH[l.kind], i0 = Math.max(0, Math.floor((l.x - r - x0) / F)), i1 = Math.min(FAR - 1, Math.floor((l.x + r - x0) / F)), j0 = Math.max(0, Math.floor((l.z - r - z0) / F)), j1 = Math.min(FAR - 1, Math.floor((l.z + r - z0) / F));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { if (n[j * FAR + i] >= K || Math.hypot(x0 + (i + 0.5) * F - l.x, z0 + (j + 0.5) * F - l.z) > r + F * 0.71) continue; d.set([l.x, l.y, l.z, l.kind + 1], ((NZ + j) * NX * K + i * K + n[j * FAR + i]++) * 4); } }
  table.needsUpdate = true;
}
let all: Lamp[] = [];
/** the lamp on a post that was knocked over goes out; without a place: all burn again */
export function lampOut(x?: number, z?: number) {
  if (x === undefined || z === undefined) { setLamps(all); return; } const d = table.image.data as Float32Array;
  for (let c = 0; c < NX * NZ; c++) for (let k = 0; k < K; k++) { const o = (c * K + k) * 4; if (d[o + 3] < 0.5) break; if (d[o + 3] > 2.5 || Math.hypot(d[o] - x, d[o + 2] - z) > 1.6) continue; d.copyWithin(o, o + 4, (c * K + K) * 4); d.fill(0, (c * K + K - 1) * 4, (c * K + K) * 4); k--; }
  table.needsUpdate = true;
}
export function setLamps(list: Lamp[]) {
  all = list;
  const d = table.image.data as Float32Array; d.fill(0, 0, NX * K * NZ * 4);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + (i + 0.5) * S, z = Z0 + (j + 0.5) * S, near = list.map(l => ({ l, d: Math.hypot(l.x - x, l.z - z) - REACH[l.kind] })).filter(o => o.d < S * 0.71).sort((a, b) => a.d - b.d).slice(0, K);
    near.forEach(({ l }, k) => d.set([l.x, l.y, l.z, l.kind + 1], (j * NX * K + i * K + k) * 4));
  }
  table.needsUpdate = true;
}
export const LAMP_GLSL = /* glsl */ `
  uniform highp sampler2D tLamps; uniform highp vec2 uLampAt;
  ivec2 lampCell(vec3 w){ ivec2 c = ivec2(floor((w.xz - vec2(${X0}.0, ${Z0}.0)) / ${S}.0)); if (c.x >= 0 && c.y >= 0 && c.x < ${NX} && c.y < ${NZ}) return c; c = ivec2(floor((w.xz - uLampAt) / ${F}.0)); return c.x < 0 || c.y < 0 || c.x >= ${FAR} || c.y >= ${FAR} ? ivec2(-1) : c + ivec2(0, ${NZ}); }
  /** light from the lamps round about on a surface facing n; soft: 1 for leaves and other things light goes round */
  vec3 lampLight(vec3 w, vec3 n, float soft){
    ivec2 c = lampCell(w); if (c.x < 0) return vec3(0.0); vec3 sum = vec3(0.0);
    for (int k = 0; k < ${K}; k++) {
      vec4 l = texelFetch(tLamps, ivec2(c.x * ${K} + k, c.y), 0); if (l.w < 0.5) break; bool wash = l.w > 2.5, street = l.w > 1.5 && !wash; float reach = wash ? ${REACH[2]}.0 : street ? ${REACH[1]}.0 : ${REACH[0]}.0;
      vec3 t = l.xyz - w; float d2 = dot(t, t), win = max(1.0 - d2 * d2 / (reach * reach * reach * reach), 0.0); if (win <= 0.0) continue; vec3 v = t / sqrt(d2);
      float face = mix(max(dot(n, v), 0.0), 0.45 + 0.35 * dot(n, v), soft), beam = wash ? 1.0 : street ? smoothstep(-0.05, 0.75, v.y) : mix(0.35, 1.0, smoothstep(-0.55, 0.25, v.y)); // the hood of a lantern keeps the light down
      sum += (street ? vec3(1.0, 0.79, 0.54) * 95.0 : wash ? vec3(1.0, 0.84, 0.63) * 62.0 : vec3(1.0, 0.73, 0.43) * 20.0) * face * beam * win * win / (d2 + (wash ? 40.0 : 1.2));
    }
    return sum;
  }
  vec3 lampGlint(vec3 w, vec3 r, float gloss){ // the lamps seen in something shiny
    ivec2 c = lampCell(w); if (c.x < 0) return vec3(0.0); vec3 sum = vec3(0.0);
    for (int k = 0; k < ${K}; k++) { vec4 l = texelFetch(tLamps, ivec2(c.x * ${K} + k, c.y), 0); if (l.w < 0.5) break; if (l.w > 2.5) continue; vec3 t = l.xyz - w, v = normalize(t); float reach = l.w > 1.5 ? ${REACH[1]}.0 : ${REACH[0]}.0; /* fades out before the table drops the lamp, or its shine ends in a straight line */ sum += max(1.0 - dot(t, t) / (reach * reach), 0.0) * vec3(1.0, 0.84, 0.62) * pow(max(dot(r, v), 0.0), gloss) * (l.w > 1.5 ? 2.2 : 1.2); }
    return sum; }`;

/* How the ground's shader reads the pictures that landpaint.ts paints of the real roads, waters and houses: four of them, each four times as wide as the
   last, round the eye. They hold distances, not colours, so an edge stays sharp though a picture point is a metre wide. */
import * as THREE from 'three';
import { WORLD_SPAN } from './roadplan';

export const SIZE = 2048, HALF = [1024, 4096, 16384, WORLD_SPAN / 2], PX = HALF.map(h => 2 * h / SIZE);
/** how far beyond an edge the pictures know of it: roads, water */
export const ROAD = PX.map(p => Math.max(6, 2.5 * p)), BANK = PX.map(p => Math.max(32, 3 * p)), YARD = 26;
export const landUniforms = { tReal: { value: null as THREE.Texture | null }, uReal: { value: HALF.map(h => new THREE.Vector3(0, 0, -h)) }, /** 0…1: the land comes into sight when it has arrived */ uRealIn: { value: 0 } }; // z: half width, below 0 while there is nothing yet
const f = (n: number) => n.toFixed(4), list = (a: number[]) => a.map(f).join(', ');
/** `real(q, dx, dy, px)`: metres to the nearest edge of a road (+ inside), what the road is made of or where its middle is, water 0…1 (1 at the shore), houses 0…1 (0.9 at the wall), how closely the land is built on */
export const REAL_GLSL = /* glsl */ `
uniform highp sampler2DArray tReal; uniform vec3 uReal[4]; uniform float uRealIn;
struct Real { float road, made, water, house, dense; };
Real real(vec2 q, vec2 dx, vec2 dy){
  Real o = Real(-99.0, 0.0, 0.0, 0.0, 0.0); float left = 1.0; if (uReal[3].z < 0.0) return o; bool any = false;
  float R[4] = float[4](${list(ROAD)});
  for (int i = 0; i < 4; i++) { if (uReal[i].z < 0.0) continue; vec2 d = q - uReal[i].xy; d -= ${f(WORLD_SPAN)} * floor(d / ${f(WORLD_SPAN)} + 0.5); float w = i == 3 ? 1.0 : 1.0 - smoothstep(0.82, 0.95, max(abs(d.x), abs(d.y)) / uReal[i].z); if (w <= 0.0) continue;
    float k = 0.5 / uReal[i].z; vec4 t = textureGrad(tReal, vec3(d * k + 0.5, float(i)), dx * k, dy * k); float road = (t.r - 0.5) * 2.0 * R[i]; w *= left;
    o.road = any ? mix(o.road, road, w / max(1.0 - left + w, 1e-3)) : road; any = true; o.made += w * t.a; o.water += w * t.g; o.house += w * t.b; left -= w; if (left < 0.004) break; }
  { vec2 d = q - uReal[3].xy; d -= ${f(WORLD_SPAN)} * floor(d / ${f(WORLD_SPAN)} + 0.5); o.dense = textureLod(tReal, vec3(d * 0.5 / uReal[3].z + 0.5, 3.0), 1.5).b; }
  return o; }
`;

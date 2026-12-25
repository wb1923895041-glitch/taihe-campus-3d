import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/materials';
import { canvas, toTex } from '../core/textures';
import { paintInto } from '../core/pixels';
import { patch } from './teachmats';

/* Stone work for the lake, the bridge and the fountain. Joints, chips and dirt are in the colour map, because the relit
   picture takes its shape from the geometry and only its colour from the material. */
const hash = (x: number, y: number, k = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
const paint = (S: number, what: string, ...args: unknown[]) => { const { c } = canvas(S), n = canvas(S).c; paintInto([c, n], what, ...args); return { map: toTex(c), normal: toTex(n, { srgb: false }) }; };
const rubble = () => paint(512, 'rubble'), ashlar = () => paint(1024, 'ashlar'), dressed = (col: [number, number, number], grain: number, vein = 0) => paint(512, 'dressed', col, grain, vein); // core/pixels.ts
let made: { rubble: THREE.Material; granite: THREE.Material; marble: THREE.Material; warm: THREE.Material; rock: THREE.Material; brass: THREE.Material; dark: THREE.Material } | null = null;
export function stones() {
  if (made) return made; const r = rubble(), g = dressed([205, 200, 190], 0.20), m = dressed([236, 232, 222], 0.05, 1), w = dressed([200, 178, 150], 0.18), k = dressed([168, 164, 154], 0.16, 1.6);
  return (made = { rubble: std({ map: r.map, normalMap: r.normal, roughness: 0.95 }), granite: std({ map: g.map, normalMap: g.normal, roughness: 0.75 }), marble: std({ map: m.map, normalMap: m.normal, roughness: 0.5 }), warm: std({ map: w.map, normalMap: w.normal, roughness: 0.55 }), rock: std({ map: k.map, normalMap: k.normal, roughness: 0.95, vertexColors: false }), brass: std({ color: 0x9a7a3c, roughness: 0.35, metalness: 0.7 }), dark: std({ color: 0x23272a, roughness: 0.6 }) });
}

/** What the water and the rain do to the bridge. top: GLSL height of the deck at vSnowP. */
export function bridgeStones(top: string) {
  const a = ashlar(), d = dressed([180, 173, 164], 0.16), wear = (rail: boolean) => (sh: any) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { vec3 q = vSnowP; float al = q.x + q.z * 0.1, n1 = snowNoise(vec2(al, q.y) * 0.7 + q.z), n2 = snowNoise(vec2(al * 2.9, q.y * 2.3) + 9.0), n3 = snowNoise(vec2(al * 9.0, q.y * 7.0) + 4.0), run = snowNoise(vec2(al * 5.5, q.y * 0.5) + 31.0), top = ${top}, n = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
      diffuseColor.rgb *= 0.74 + 0.48 * n;
      ${rail ? `float low = 1.0 - smoothstep(0.02, 0.18, q.y - top + 0.20 * n2 - 0.16); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.070, 0.064), 0.86 * low * smoothstep(0.26, 0.46, n)); /* soot along the foot of the balustrade, eaten into scallops */
      diffuseColor.rgb *= 1.0 - 0.30 * smoothstep(0.52, 0.74, run) * smoothstep(0.0, 0.5, top + 0.95 - q.y);`
    : `float under = 1.0 - smoothstep(0.0, 0.75 + 0.9 * run, top - 0.2 - q.y); diffuseColor.rgb *= 1.0 - 0.46 * under; /* damp below the string course, running down */`}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.285, 0.25), 0.22 * smoothstep(0.62, 0.80, n)); /* pale lime */
      float tide = q.y + 0.55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.31, 0.175, 0.075), 0.55 * (1.0 - smoothstep(0.10, 0.62 + 0.5 * run, tide)) * smoothstep(0.32, 0.66, run * 0.6 + n2 * 0.4)); /* rust-brown marks above the water */
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.070, 0.072, 0.050), 0.80 * (1.0 - smoothstep(0.05, 0.13 + 0.10 * n2, tide))); }`);
  };
  return { ashlar: patch(std({ map: a.map, normalMap: a.normal, roughness: 0.92, envMapIntensity: 0.8 }), 'bridgeA', wear(false)), cut: patch(std({ map: d.map, normalMap: d.normal, roughness: 0.85, envMapIntensity: 0.8 }), 'bridgeC', wear(true)), ring: patch(std({ map: d.map, normalMap: d.normal, color: 0xf2e9e6, roughness: 0.85, envMapIntensity: 0.8 }), 'bridgeA', wear(false)) };
}

/** One block of a kerb: a profile [outwards, up] pulled from one mitred joint to the next, open joint `gap` wide. */
export function block(ax: number, az: number, bx: number, bz: number, na: THREE.Vector2, nb: THREE.Vector2, prof: [number, number][], gap = 0.012) {
  const L = Math.hypot(bx - ax, bz - az), t = gap / 2 / L, n = prof.length, P: number[] = [], I: number[] = [];
  const at = (k: number, o: number, y: number) => { const x = ax + (bx - ax) * k, z = az + (bz - az) * k, nx = na.x + (nb.x - na.x) * k, nz = na.y + (nb.y - na.y) * k; P.push(x + nx * o, y, z + nz * o); };
  for (let i = 0; i < n; i++) { const [o0, y0] = prof[i], [o1, y1] = prof[(i + 1) % n], b = P.length / 3; at(t, o0, y0); at(1 - t, o0, y0); at(1 - t, o1, y1); at(t, o1, y1); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const tri = THREE.ShapeUtils.triangulateShape(prof.map(([x, y]) => new THREE.Vector2(x, y)), []);
  for (const [k, f] of [[t, 0], [1 - t, 1]]) { const b = P.length / 3; for (const [o, y] of prof) at(k, o, y); for (const q of tri) f ? I.push(b + q[0], b + q[1], b + q[2]) : I.push(b + q[2], b + q[1], b + q[0]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return outward(g);
}
/** turns the faces outwards (seen from the middle of the body) and gives flat normals */
function outward(g: THREE.BufferGeometry) {
  g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new THREE.Vector3()), p = g.attributes.position, I = g.index!.array as Uint16Array | Uint32Array, a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(); let vol = 0;
  for (let i = 0; i < I.length; i += 3) { a.fromBufferAttribute(p, I[i]).sub(c); b.fromBufferAttribute(p, I[i + 1]).sub(c); d.fromBufferAttribute(p, I[i + 2]).sub(c); vol += a.dot(b.cross(d)); }
  if (vol < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 2]; I[i + 2] = t; } const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
/** a weathered lake stone: folded, hollowed, standing on a broad foot */
export function boulder(seed: number, tall = 1) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 14).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position, v = new THREE.Vector3();
  const n3 = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k), h = (q: number, r: number, w: number) => hash(q + w * 57, r + w * 131, seed); const l = (m: number) => (h(i, j, m) * (1 - a) + h(i + 1, j, m) * a) * (1 - b) + (h(i, j + 1, m) * (1 - a) + h(i + 1, j + 1, m) * a) * b; return l(k) * (1 - c) + l(k + 1) * c; };
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const q = v.clone(); const big = n3(q.x * 1.3 + 9, q.y * 1.1 + 5, q.z * 1.3 + 2), mid = n3(q.x * 2.9 + 4, q.y * 2.2, q.z * 2.9 + 8), ridge = 1 - Math.abs(2 * n3(q.x * 2.4 + 3, q.y * 5.2 + 1, q.z * 2.4) - 1), fine = n3(q.x * 8, q.y * 9, q.z * 8);
    v.multiplyScalar(0.62 + 0.62 * big + 0.24 * (mid - 0.5) - 0.17 * ridge * ridge * ridge + 0.06 * (fine - 0.5)); v.y *= tall; const cut = 0.10; for (const [x, y, z, d] of [[0.8, 0.3, 0.5, 0.70], [-0.6, 0.5, 0.6, 0.68], [0.1, 0.55, -0.83, 0.66]]) { const o = v.x * x + v.y * y / tall + v.z * z - d - cut * (mid - 0.5); if (o > 0) v.addScaledVector(new THREE.Vector3(x, y, z), -o * 0.8); }
    if (v.y < 0) { v.y *= 0.45; v.x *= 1.08; v.z *= 1.08; } p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
export const lathe = (pts: [number, number][], n = 48, from = 0, len = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n, from, len);
/** sharp turns stay sharp: every span of the profile gets its own ring of normals */
export function turned(pts: [number, number][], n = 64, crease = 0.6) {
  const out: [number, number][][] = [[pts[0]]]; for (let i = 1; i < pts.length; i++) { out[out.length - 1].push(pts[i]); if (i < pts.length - 1) { const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]); if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > crease) out.push([pts[i]]); } } return out.map(s => lathe(s, n));
}

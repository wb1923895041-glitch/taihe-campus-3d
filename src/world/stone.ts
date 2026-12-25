import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/materials';
import { canvas, toTex, heightToNormal } from '../core/textures';
import { patch } from './teachmats';

/* Stone work for the lake, the bridge and the fountain. Joints, chips and dirt are in the colour map, because the relit
   picture takes its shape from the geometry and only its colour from the material. */
const hash = (x: number, y: number, k = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
const wrap = (a: number, n: number) => ((a % n) + n) % n;
/** tileable value noise, n cells across */
const grids = new Map<number, Float64Array>(); // the random numbers at the corners of the cells, worked out once
const grid = (n: number, k: number) => { const id = n * 1024 + k; let g = grids.get(id); if (!g) { grids.set(id, (g = new Float64Array(n * n))); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) g[b * n + a] = hash(a, b, k); } return g; };
const vnoise = (u: number, v: number, n: number, k = 0) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), dx = x - i, dy = y - j, fx = dx * dx * (3 - 2 * dx), fy = dy * dy * (3 - 2 * dy), g = grid(n, k), a = wrap(i, n), b = wrap(i + 1, n), c = wrap(j, n) * n, d = wrap(j + 1, n) * n; return (g[c + a] * (1 - fx) + g[c + b] * fx) * (1 - fy) + (g[d + a] * (1 - fx) + g[d + b] * fx) * fy; };
const fractal = (u: number, v: number, n: number, o: number, k = 0) => { let a = 0.5, s = 0, w = 0; for (let i = 0; i < o; i++) { s += a * vnoise(u, v, n << i, k + i); w += a; a *= 0.55; } return s / w; };
function paint(S: number, f: (u: number, v: number) => [number, number, number, number]) {
  const { c, g } = canvas(S), hc = canvas(S), im = g.createImageData(S, S), hm = hc.g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const [r, gr, b, h] = f(x / S, y / S), o = (y * S + x) * 4; im.data[o] = r; im.data[o + 1] = gr; im.data[o + 2] = b; hm.data[o] = hm.data[o + 1] = hm.data[o + 2] = h * 255; im.data[o + 3] = hm.data[o + 3] = 255; }
  g.putImageData(im, 0, 0); hc.g.putImageData(hm, 0, 0); return { map: toTex(c), normal: toTex(heightToNormal(hc.c, 2.2), { srgb: false }) };
}
/** irregular rubble with recessed mortar; one tile = 2 m */
function rubble() {
  const N = 5; return paint(512, (u, v) => {
    let d1 = 9, d2 = 9, id = 0; const wu = u + (vnoise(u, v, 12, 3) - 0.5) * 0.02, wv = v + (vnoise(u, v, 12, 4) - 0.5) * 0.02, x = wu * N, y = wv * N * 1.5;
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) { const a = wrap(i, N), b = wrap(j, N * 1.5 | 0), px = i + 0.15 + 0.7 * hash(a, b, 1), py = j + 0.15 + 0.7 * hash(a, b, 2), d = Math.max(Math.abs(px - x), Math.abs(py - y)) * 0.6 + Math.hypot(px - x, py - y) * 0.4; if (d < d1) { d2 = d1; d1 = d; id = hash(a, b, 5); } else if (d < d2) d2 = d; }
    const e = THREE.MathUtils.smoothstep(d2 - d1, 0.03, 0.17), f = fractal(u, v, 10, 4, 9), l = (0.62 + 0.38 * id) * (0.72 + 0.5 * f), warm = hash(id * 91, 3), k = 0.28 + 0.72 * e; return [186 * l * k * (0.96 + 0.1 * warm), 178 * l * k, 163 * l * k * (1.05 - 0.14 * warm), e * 0.8 + f * 0.2];
  });
}
/** dressed granite, bush-hammered: salt and pepper with faint streaks; one tile = 1.2 m */
function dressed(col: [number, number, number], grain: number, vein = 0) {
  return paint(512, (u, v) => { const f = fractal(u, v, 6, 5, 21), p = hash(Math.floor(u * 512), Math.floor(v * 512), 7), q = vnoise(u, v, 128, 5), s = fractal(u, v * 0.999, 3, 5, 33), ve = vein * Math.pow(1 - Math.abs(2 * s - 1), 18), st = fractal(u, v, 4, 3, 51); const l = 0.86 + 0.20 * (f - 0.5) + grain * ((p - 0.5) * 0.7 + (q - 0.5)) - ve * 0.22 - Math.max(0, st - 0.62) * 0.45; return [col[0] * l, col[1] * l, col[2] * l * (1 - Math.max(0, st - 0.6) * 0.15), 0.5 + (q - 0.5) * 0.6]; });
}
let made: { rubble: THREE.Material; granite: THREE.Material; marble: THREE.Material; warm: THREE.Material; rock: THREE.Material; brass: THREE.Material; dark: THREE.Material } | null = null;
export function stones() {
  if (made) return made; const r = rubble(), g = dressed([205, 200, 190], 0.20), m = dressed([236, 232, 222], 0.05, 1), w = dressed([200, 178, 150], 0.18), k = dressed([168, 164, 154], 0.16, 1.6);
  return (made = { rubble: std({ map: r.map, normalMap: r.normal, roughness: 0.95 }), granite: std({ map: g.map, normalMap: g.normal, roughness: 0.75 }), marble: std({ map: m.map, normalMap: m.normal, roughness: 0.5 }), warm: std({ map: w.map, normalMap: w.normal, roughness: 0.55 }), rock: std({ map: k.map, normalMap: k.normal, roughness: 0.95, vertexColors: false }), brass: std({ color: 0x9a7a3c, roughness: 0.35, metalness: 0.7 }), dark: std({ color: 0x23272a, roughness: 0.6 }) });
}

/** Coursed ashlar: long blocks in 0.3 m courses, every one a different grey-brown, pale worn joints; one tile = 2.4 m */
function ashlar() {
  const rows = 8; return paint(1024, (u, v) => {
    const y = v * rows + (vnoise(u, v, 24, 61) - 0.5) * 0.05, r = Math.floor(y), n = 3 + (hash(wrap(r, rows), 5, 9) > 0.5 ? 1 : 0), x = u * n + hash(wrap(r, rows), 1, 9) + (vnoise(u, v, 24, 62) - 0.5) * 0.03, i = wrap(Math.floor(x), n), fx = x - Math.floor(x), fy = y - r;
    const ex = Math.min(fx, 1 - fx) * 2.4 / n, ey = Math.min(fy, 1 - fy) * 2.4 / rows, e = THREE.MathUtils.smoothstep(Math.min(ex, ey), 0.004, 0.022), id = hash(i, wrap(r, rows), 71), warm = hash(i, wrap(r, rows), 72), f = fractal(u, v, 10, 5, 73), p = hash(Math.floor(u * 1024), Math.floor(v * 1024), 74);
    const l = (0.80 + 0.20 * id) * (0.66 + 0.66 * f) * (0.93 + 0.14 * p), j = 0.62 + 0.5 * vnoise(u, v, 40, 75), m = (a: number, k: number) => a * l * e + k * j * (1 - e); return [m(117 + 5 * warm, 98), m(115, 95), m(112 - 3 * warm, 90), e * 0.85 + f * 0.15];
  });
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

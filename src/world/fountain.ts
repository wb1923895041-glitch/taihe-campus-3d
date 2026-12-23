import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { stones, turned, lathe } from './stone';
import { LIVE_LIGHT, LivePass } from '../core/live';
import { waterUniforms } from '../core/water';

/* The fountain on the axis of 综合楼. Place, size and the ring-shaped layout follow the pictures of the campus; the carving,
   nozzles and lamps are how such a granite fountain is usually made, not measured from the real one. */
export const POOL_Y = 0.45, NOZZLES = 20, R_NOZZLE = 6.85;

export function buildFountain(b: Batch, fx: number, fz: number) {
  const S = stones(), at = (x: number, y: number, z: number, ry = 0) => mat4(fx + x, y, fz + z, ry), box = { uv: 'box' as const, uvScale: 1.2 };
  const polar = (r: number, a: number, y: number, turn = 0) => at(Math.cos(a) * r, y, Math.sin(a) * r, -a + turn);
  // wall of the basin: plinth, sunk panels between pilasters, coping slabs with a rounded nose
  for (const g of turned([[9.62, 0], [9.62, 0.13], [9.585, 0.165], [9.50, 0.175], [9.50, 0.50], [9.54, 0.515]], 144)) b.add(g, S.warm, at(0, 0, 0), box);
  for (const g of turned([[8.86, 0.56], [8.86, 0.0]], 144)) b.add(g, S.dark, at(0, 0, 0), box);
  const n = 32, cop: [number, number][] = [[9.50, 0.505], [9.66, 0.515], [9.695, 0.54], [9.705, 0.58], [9.69, 0.62], [9.655, 0.645], [9.60, 0.652], [8.86, 0.652], [8.80, 0.64], [8.775, 0.61], [8.78, 0.565], [8.82, 0.545], [8.90, 0.54]];
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, w = Math.PI * 2 / n, gap = 0.0009; b.add(lathe(cop, 6, a0 + gap, w - 2 * gap), S.warm, at(0, 0, 0), box);
    const a = a0; b.add(new THREE.BoxGeometry(0.09, 0.335, 0.34), S.warm, at(Math.sin(a) * 9.525, 0.34, Math.cos(a) * 9.525, a + Math.PI / 2), box);
    const m = a0 + w / 2; for (const [y, h, l] of [[0.215, 0.05, 1.40], [0.455, 0.05, 1.40]]) b.add(new THREE.BoxGeometry(0.05, h, l), S.warm, at(Math.sin(m) * 9.505, y, Math.cos(m) * 9.505, m + Math.PI / 2), { ...box, cast: false });
  }
  // inner ring: worked kerb with a waterline groove
  for (const g of turned([[5.92, 0.0], [5.92, 0.50], [5.90, 0.535], [5.86, 0.565], [5.80, 0.58], [5.62, 0.58], [5.56, 0.565], [5.52, 0.535], [5.50, 0.50], [5.50, 0.0]], 120)) b.add(g, S.warm, at(0, 0, 0), box);
  // centre: stepped drum with a wreath of lotus petals, turned shaft, wide shell bowl
  for (const g of turned([[3.42, 0], [3.42, 0.56], [3.40, 0.60], [3.34, 0.625], [3.12, 0.63], [3.08, 0.65], [3.05, 0.70]], 96)) b.add(g, S.granite, at(0, 0, 0), box);
  for (const g of turned([[2.62, 0.62], [2.62, 0.90], [2.70, 0.93], [2.72, 0.97], [2.68, 1.005], [2.60, 1.015], [1.60, 1.03], [1.58, 1.06], [1.52, 1.10], [1.36, 1.14], [1.20, 1.22]], 96)) b.add(g, S.granite, at(0, 0, 0), box);
  const petal = (w: number, h: number, out: number) => { const g = new THREE.PlaneGeometry(1, 1, 10, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, v = p.getY(i) + 0.5, half = w * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.22 + v * 0.80))), 0.62) * (v > 0.97 ? 0.3 : 1); p.setXYZ(i, u * half, v * h, out * (Math.sin(v * 1.9) * 0.9 + v * v * 0.5) * (1 - 0.55 * u * u) + 0.02 - 0.02 * Math.abs(u)); } g.computeVertexNormals(); return g; };
  const big = petal(0.29, 0.30, 0.20), up = petal(0.17, 0.42, 0.19), ring = (g: THREE.BufferGeometry, k: number, r: number, y: number, off: number, flip = false) => { for (let i = 0; i < k; i++) { const a = (i + off) / k * Math.PI * 2; b.add(g, S.granite, mat4(fx + Math.sin(a) * r, y, fz + Math.cos(a) * r, a, 1, flip ? -1 : 1, 1), { ...box, cast: false }); } };
  ring(big, 30, 2.62, 0.635, 0); ring(big, 30, 2.60, 0.665, 0.5); ring(up, 16, 1.17, 1.05, 0, false);
  for (const g of turned([[1.02, 1.12], [0.86, 1.18], [0.70, 1.28], [0.62, 1.40], [0.60, 1.50], [0.66, 1.555], [0.74, 1.575], [0.74, 1.605], [0.66, 1.63], [0.72, 1.67]], 64)) b.add(g, S.granite, at(0, 0, 0), box);
  // bowl: gadrooned underside, thick rim with a lip, water standing inside
  const bowl = lathe([[0.55, 1.62], [0.95, 1.655], [1.40, 1.735], [1.80, 1.85], [2.08, 1.965], [2.20, 2.045]], 192), bp = bowl.attributes.position; for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x), k = 1 + 0.030 * Math.abs(Math.sin(a * 18)) * THREE.MathUtils.smoothstep(r, 0.6, 1.2) * (1 - THREE.MathUtils.smoothstep(r, 2.0, 2.2)); bp.setX(i, x * k); bp.setZ(i, z * k); bp.setY(i, bp.getY(i) - (k - 1) * 1.1); } bowl.computeVertexNormals();
  b.add(bowl, S.granite, at(0, 0, 0), box);
  for (const g of turned([[2.20, 2.045], [2.27, 2.06], [2.295, 2.09], [2.29, 2.125], [2.255, 2.145], [2.17, 2.145], [2.12, 2.12], [2.08, 2.06], [1.6, 1.98]], 96)) b.add(g, S.granite, at(0, 0, 0), box);
  // pine-cone finial that carries the high jets
  for (const g of turned([[0.42, 2.02], [0.42, 2.20], [0.38, 2.24], [0.24, 2.27], [0.17, 2.33], [0.17, 2.38], [0.25, 2.42], [0.27, 2.45], [0.24, 2.49], [0.15, 2.52], [0.09, 2.56], [0.075, 2.62], [0.0, 2.62]], 40)) b.add(g, S.granite, at(0, 0, 0), box);
  // brass nozzles on short risers, lamps under the arcs
  const riser = lathe([[0.05, 0.25], [0.05, 0.44], [0.036, 0.45], [0.036, 0.52], [0.05, 0.53], [0.05, 0.56], [0.028, 0.585], [0.019, 0.66], [0.0, 0.66]], 14), brass = (r: number, a: number, y: number, lean: number, s = 1) => b.add(riser, S.brass, mat4(fx + Math.cos(a) * r, y, fz + Math.sin(a) * r, -a, s, s, s, 0, 0).multiply(mat4(0, 0.45, 0, 0, 1, 1, 1, 0, lean)).multiply(mat4(0, -0.45, 0)), { cast: false });
  for (let i = 0; i < NOZZLES; i++) brass(R_NOZZLE, i / NOZZLES * Math.PI * 2, 0, 0.30);
  for (let i = 0; i < 14; i++) brass(0.52, i / 14 * Math.PI * 2, 1.58, -0.35, 1);
}

/* ---- falling water: every drop follows its own parabola in the vertex shader; close to the nozzle they pack into a clear
   rope, further on the rope frays, falls apart and throws spray where it hits ---- */
export function buildSpray(live: LivePass, fx: number, fz: number) {
  const group = new THREE.Group(); group.name = 'spray'; const u = { ...live.uniforms, C: { value: new THREE.Vector3(fx, 0, fz) } };
  const A: number[] = [], V: number[] = [], K: number[] = []; const g9 = 9.81; let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  /** from r0,y0 to r1,y1 (r measured from the middle, along angle a), rising h above the start */
  const jet = (a: number, r0: number, y0: number, r1: number, y1: number, h: number, drops: number, size: number, fray: number, id: number) => {
    const vy = Math.sqrt(2 * g9 * h), T = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * g9 * (y1 - y0)))) / g9, vr = (r1 - r0) / T, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < drops; i++) { A.push(c * r0, y0, s * r0, T); V.push(c * vr, vy, s * vr, size * (0.55 + rnd() * rnd() * 1.5)); K.push((i + rnd()) / drops, rnd(), rnd(), fray + id); }
    for (let i = 0; i < drops * 0.22; i++) { const b = rnd() * 6.283, q = rnd() * rnd(), sp = 0.35 + q * 0.9, up = 0.7 + rnd() * 1.6; A.push(c * r1 + Math.cos(b) * 0.05, y1 + 0.01, s * r1 + Math.sin(b) * 0.05, 2 * up / g9); V.push(Math.cos(b) * sp, up, Math.sin(b) * sp, size * (0.35 + 0.5 * rnd())); K.push(rnd(), rnd(), rnd(), 0.02 + id); } // the splash
  };
  for (let i = 0; i < NOZZLES; i++) jet(i / NOZZLES * Math.PI * 2, R_NOZZLE - 0.06, 0.66, 5.0, POOL_Y, 2.15, 330, 0.0125, 0.055, i);
  for (let i = 0; i < 14; i++) jet(i / 14 * Math.PI * 2, 0.60, 2.20, 3.75, POOL_Y, 1.35, 260, 0.0115, 0.075, i + 20);
  for (let i = 0; i < 5; i++) jet(i / 5 * Math.PI * 2 + 0.3, 0.05, 2.62, 0.75, 2.12, 3.1 - 0.0 * i, 420, 0.014, 0.10, i + 40);
  jet(0, 0, 2.62, 0.10, 2.12, 4.3, 700, 0.017, 0.10, 46);
  const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
  q.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); q.setAttribute('v', new THREE.InstancedBufferAttribute(new Float32Array(V), 4)); q.setAttribute('k', new THREE.InstancedBufferAttribute(new Float32Array(K), 4)); q.instanceCount = A.length / 4;
  const blend = { side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
  const LIT = /* glsl */ `${LIVE_LIGHT}
    vec3 watery(vec3 w, float open){ // drops scatter: bright against the light, soft white with it, lit from below at night
      vec3 ray = normalize(w - eye); float f = max(dot(ray, dir), 0.0), sh = sunny3(w, vec3(0.0, 1.0, 0.0)); vec3 c = skyC * 0.80 + sunC * sh * (0.26 + 1.1 * pow(f, 6.0)); return c * open + lamps * vec3(1.0, 0.90, 0.70) * 0.85 * exp(-max(w.y - 0.4, 0.0) * 0.42); }`;
  const drops = new THREE.Mesh(q, new THREE.ShaderMaterial({ ...blend, uniforms: u, vertexShader: /* glsl */ `precision highp float; uniform float time; uniform vec3 C, eye; uniform vec2 res; attribute vec4 a, v, k; varying vec2 q; varying vec3 vW; varying float vA;
      void main(){
        float id = floor(k.w + 0.5 * step(0.5, fract(k.w))), fray = k.w - floor(k.w), pump = 1.0 + 0.035 * sin(time * 1.3 + floor(k.w) * 2.1) + 0.02 * sin(time * 4.7 + floor(k.w)); float turn = time / a.w + k.x, n = floor(turn), t = fract(turn) * a.w, age = fract(turn);
        float r1 = fract(sin(n * 12.9 + k.y * 78.2) * 43758.5), r2 = fract(sin(n * 39.3 + k.z * 11.1) * 24634.6), r3 = fract(sin(n * 7.7 + k.x * 53.7) * 9157.3); vec3 wild = (vec3(r1, r2, r3) - 0.5) * 2.0; wild *= dot(wild, wild) * 0.55;
        vec3 vel = v.xyz * vec3(pump, sqrt(pump), pump) + wild * fray * vec3(4.2, 3.0, 4.2) * vec3(1.0, 1.0, 1.0); vec3 p = C + a.xyz + vel * t + vec3(0.0, -4.905 * t * t, 0.0); vec3 now = vel + vec3(0.0, -9.81 * t, 0.0);
        vec3 look = p - eye; float d = length(look); vec3 along = normalize(now - look * dot(now, look) / (d * d) + vec3(0.0, 1e-4, 0.0)), wide = normalize(cross(along, look)); float sz = v.w * (1.0 + 0.7 * age), px = d * 1.1 / res.y; float w = max(sz, px * 0.75); float l = w + length(now) * 0.012;
        vA = min(1.0, sz / w * 1.15) * smoothstep(0.0, 0.015, age) * smoothstep(1.0, 0.985, age); q = position.xy; vW = p + wide * position.x * w + along * position.y * l; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `${LIT} varying vec2 q; varying vec3 vW; varying float vA; void main(){ float r = dot(q, q); if (r > 1.0) discard; float k = vA * hidden(0.08); if (k <= 0.003) discard; float e = 1.0 - r, spark = smoothstep(0.35, 0.0, length(q - vec2(-0.25, 0.4))); vec3 c = watery(vW, 1.0) * (0.72 + 0.5 * r + 0.7 * spark); float o = (0.22 + 0.40 * r * e * 2.0 + 0.45 * spark) * k * smoothstep(0.0, 0.25, e); gl_FragColor = vec4(film(c) * o, o); }` }));
  drops.frustumCulled = false; drops.renderOrder = 5; group.add(drops);
  // sheets that run over the rim of the bowl and over the drum
  for (const [r0, y0, r1, y1, thick] of [[2.29, 2.10, 2.50, 1.00, 0.62], [2.72, 0.96, 2.86, 0.66, 0.5], [3.42, 0.60, 3.50, POOL_Y, 0.5]]) {
    const pts: [number, number][] = []; for (let i = 0; i <= 14; i++) { const t = i / 14, y = y0 + (y1 - y0) * t; pts.push([r0 + (r1 - r0) * Math.sqrt(t), y]); }
    const m = new THREE.Mesh(lathe(pts, 160), new THREE.ShaderMaterial({ ...blend, uniforms: { ...u, thick: { value: thick }, fall: { value: y0 - y1 } }, vertexShader: `varying vec2 q; varying vec3 vW; varying vec3 vN; void main(){ q = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(vec3(normal.x, 0.0, normal.z)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LIT} uniform float thick, fall; varying vec2 q; varying vec3 vW, vN; float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
        void main(){ float y = q.y * fall, v = sqrt(y + 0.004) * 2.2 - time * 1.9, a = q.x * 6.2832; float strands = ns(vec2(a * 26.0 + 0.8 * ns(vec2(a * 6.0, v * 0.6)), v * 0.9)) * 0.55 + ns(vec2(a * 90.0, v * 2.6)) * 0.45, gaps = ns(vec2(a * 9.0, v * 0.22)); float open = mix(0.18, 0.50, sqrt(q.y)); float k = smoothstep(open, open + 0.32, strands * 0.75 + gaps * 0.35) * thick;
          vec3 ray = normalize(vW - eye); float edge = 1.0 - abs(dot(ray, vN)); k = clamp(k * (0.75 + 0.8 * edge), 0.0, 0.92) * hidden(0.03); if (k < 0.004) discard; vec3 c = watery(vW, 0.95) * (0.62 + 0.75 * strands); gl_FragColor = vec4(film(c) * k, k); }` }));
    m.position.set(fx, 0, fz); m.frustumCulled = false; m.renderOrder = 4; group.add(m);
  }
  // mist hanging over the pool
  const M = 46, mg = new THREE.InstancedBufferGeometry(); mg.setAttribute('position', q.attributes.position); mg.setIndex(q.index); mg.setAttribute('k', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: M * 4 }, rnd)), 4)); mg.instanceCount = M;
  const mist = new THREE.Mesh(mg, new THREE.ShaderMaterial({ ...blend, uniforms: u, vertexShader: `precision highp float; uniform float time; uniform vec3 C, eye; attribute vec4 k; varying vec2 q; varying vec3 vW; varying float vA; void main(){ float t = fract(time * 0.13 + k.x), a = k.y * 6.2832, r = mix(1.5, 5.2, sqrt(k.z)); vec3 p = C + vec3(cos(a) * r + t * 1.3, 0.45 + t * (0.7 + k.w), sin(a) * r + t * 0.5); vec3 f = normalize(p - eye), x = normalize(cross(f, vec3(0.0, 1.0, 0.0))), y = cross(x, f); float s = 0.35 + 0.9 * t; q = position.xy; vW = p + (x * q.x + y * q.y) * s; vA = sin(3.1416 * t) * 0.075; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `${LIT} varying vec2 q; varying vec3 vW; varying float vA; void main(){ float e = max(0.0, 1.0 - dot(q, q)), k = vA * e * e * hidden(0.5); if (k < 0.001) discard; gl_FragColor = vec4(film(watery(vW, 1.0)) * k, k); }` }));
  mist.frustumCulled = false; mist.renderOrder = 6; group.add(mist);
  live.scene.add(group);
  return { group, set on(v: boolean) { group.visible = v; waterUniforms.jetsOn.value = v ? 1 : 0; } };
}

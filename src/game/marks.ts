import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';

/* What a blow leaves behind for a while: smoke, dust and flying bits, tyre marks, scars in plaster and holes in window panes. */
const VEIL = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const NOISE = /* glsl */ `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }`;
const LIT = /* glsl */ `vec3 daylit(vec3 w, vec3 n, float soft){ float nl = mix(max(dot(n, dir), 0.0), 0.5, soft), sh = sunny3(w, n); vec3 c = skyC * mix(0.55, 1.0, n.y * 0.5 + 0.5) + sunC * nl * sh; if (lamps > 0.0) c += lamps * lampLight(w, n, soft); return c; }`;

type Bit = { p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size: number; grow: number; kind: number; seed: number; hue: number };
const MOST = 360, SKIDS = 700, SCARS = 36;
/** smoke 0, dust 1, sparks 2, paper 3, crumbs 4, flame/nitro 5, colour burst (firework / paint) 6 */
export type Puff = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export class Marks {
  private group = new THREE.Group(); private bits: Bit[] = []; private cloud: THREE.Mesh; private at: THREE.InstancedBufferAttribute; private how: THREE.InstancedBufferAttribute;
  private skid: THREE.Mesh; private sp: THREE.BufferAttribute; private sa: THREE.BufferAttribute; private sn = 0; private ends = new Map<number, { x: number; z: number; r: number[] }>();
  private scars: THREE.InstancedMesh; private look: THREE.InstancedBufferAttribute; private kn = 0;
  constructor(live: LivePass) {
    const q = new THREE.InstancedBufferGeometry(), pane = new THREE.PlaneGeometry(2, 2); q.index = pane.index; q.setAttribute('position', pane.attributes.position); this.at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); this.how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); for (const [k, a] of [['at', this.at], ['how', this.how]] as const) { a.setUsage(THREE.DynamicDrawUsage); q.setAttribute(k, a); } q.instanceCount = 0;
    this.cloud = new THREE.Mesh(q, new THREE.ShaderMaterial({ uniforms: live.uniforms, ...VEIL, vertexShader: /* glsl */ `attribute vec4 at, how; varying vec2 q; varying vec3 vW; varying vec4 vH; void main(){ q = position.xy; vH = how; float a = how.z * 40.0 + how.y * (how.x > 1.5 && how.x < 4.5 ? 9.0 : 1.2), c = cos(a), s = sin(a); vec4 v = viewMatrix * vec4(at.xyz, 1.0); vec2 o = vec2(q.x * c - q.y * s, q.x * s + q.y * c); if (how.x > 2.5 && how.x < 4.5) o.y *= abs(cos(how.y * 11.0 + how.z * 9.0)) * 0.8 + 0.2; v.xy += o * at.w; vW = at.xyz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `${LIVE_LIGHT} ${NOISE} ${LIT} varying vec2 q; varying vec3 vW; varying vec4 vH;
        vec3 hueRgb(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
        void main(){ float k = vH.x, t = vH.y, a; vec3 c;
        if (k < 1.5) { float r = length(q), n = n2(q * 2.3 + vH.z * 50.0) * 0.6 + n2(q * 5.1 + vH.z * 90.0) * 0.4; a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.7) * pow(1.0 - t, 1.5) * smoothstep(0.0, 0.08, t) * (k < 0.5 ? 0.42 : 0.55) * hidden(0.5); c = (k < 0.5 ? vec3(0.62) : vec3(0.52, 0.47, 0.40)) * daylit(vW, vec3(0.0, 1.0, 0.0), 1.0) * 0.8; }
        else if (k < 2.5) { a = step(length(q), 1.0) * hidden(0.02); c = vec3(4.0, 1.9, 0.5) * (1.0 - t); }
        else if (k < 4.5) { if (k > 3.5 && abs(q.x) + abs(q.y) > 1.0) discard; a = hidden(0.02) * smoothstep(1.0, 0.9, t); c = (k < 3.5 ? mix(vec3(0.75), vec3(0.30, 0.45, 0.62), step(0.7, vH.z)) : vec3(0.36, 0.34, 0.31) * (0.6 + 0.6 * vH.z)) * daylit(vW, vec3(0.0, 1.0, 0.0), 0.4); }
        else if (k < 5.5) { float r = length(q); a = smoothstep(1.0, 0.05, r) * (1.0 - t) * hidden(0.15); c = vH.w > 0.0 ? mix(vec3(2.6), hueRgb(vH.w) * 4.2, smoothstep(0.0, 0.3, t)) : mix(vec3(0.6, 1.8, 4.5), vec3(4.5, 1.5, 0.3), smoothstep(0.0, 0.65, t)); }
        else { float r = length(q); a = smoothstep(1.0, 0.12, r) * (1.0 - t * t) * hidden(0.05); vec3 hc = mix(hueRgb(vH.w), vec3(1.0), 0.25); c = hc * (vH.w >= 0.0 ? 3.2 : 0.75) * (vH.w >= 0.0 ? (1.0 - 0.5 * t) : 1.0); if (vH.w < 0.0) c = mix(hueRgb(-vH.w), vec3(0.9), 0.15) * daylit(vW, vec3(0.0, 1.0, 0.0), 0.8); }
        if (a < 0.004) discard; gl_FragColor = vec4(film(c) * a, a); }` })); this.cloud.frustumCulled = false; this.cloud.renderOrder = 4;
    const g = new THREE.BufferGeometry(); this.sp = new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3); this.sa = new THREE.BufferAttribute(new Float32Array(SKIDS * 12), 2); this.sp.setUsage(THREE.DynamicDrawUsage); this.sa.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.sp); g.setAttribute('mark', this.sa);
    this.skid = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: live.uniforms, ...VEIL, side: THREE.DoubleSide, vertexShader: `attribute vec2 mark; varying vec2 m; varying vec3 vW; void main(){ m = mark; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, fragmentShader: `${LIVE_LIGHT} ${NOISE} varying vec2 m; varying vec3 vW; void main(){ float a = m.y * smoothstep(1.0, 0.7, abs(m.x)) * (0.55 + 0.45 * n2(vW.xz * 22.0)) * (0.8 + 0.2 * step(0.25, abs(fract(m.x * 2.0) - 0.5))) * hidden(0.05); if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.03) * a, a); }` })); this.skid.frustumCulled = false; this.skid.renderOrder = 0;
    const s = new THREE.PlaneGeometry(2, 2); this.look = new THREE.InstancedBufferAttribute(new Float32Array(SCARS * 2), 2); s.setAttribute('look', this.look);
    this.scars = new THREE.InstancedMesh(s, new THREE.ShaderMaterial({ uniforms: live.uniforms, ...VEIL, vertexShader: `attribute vec2 look; varying vec2 q, vK; varying vec3 vW, vN; void main(){ q = position.xy; vK = look; vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LIVE_LIGHT} ${NOISE} ${LIT} varying vec2 q, vK; varying vec3 vW, vN;
        vec3 hueRgb(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
        float cracks(vec2 p, float s, float n, float w){ float a = atan(p.y, p.x) / 6.2831853 * n + s * 17.0, r = length(p); a += (n2(p * 5.0 + s * 31.0) - 0.5) * 0.9 * r + 0.0; float k = floor(a), d = abs(fract(a) - 0.5 - (h2(vec2(mod(k, n), s)) - 0.5) * 0.5) * 6.2831853 / n * r, reach = 0.45 + 0.55 * h2(vec2(mod(k, n) + 9.0, s)); return smoothstep(w, w * 0.3, d) * step(r, reach); }
        void main(){ float g = hidden(0.05); if (g <= 0.0) discard; float r = length(q), a, at = atan(q.y, q.x), s = vK.y; vec3 c, L = daylit(vW, normalize(vN), 0.0);
          if (vK.x > 1.5) { // paint / water-balloon splat
            float e = 0.42 + 0.24 * n2(vec2(at * 3.0, s * 30.0)) + 0.18 * n2(q * 7.0 + s * 19.0);
            float blob = smoothstep(e + 0.02, e - 0.02, r), drops = smoothstep(0.18, 0.08, abs(r - 0.72)) * step(0.68, n2(q * 11.0 + s * 41.0));
            a = max(blob, drops) * 0.85; c = mix(hueRgb(fract(s)), vec3(0.95), 0.12) * L * 0.85;
          } else if (vK.x < 0.5) { // plaster broken off down to the bricks
            float e = 0.34 + 0.20 * n2(vec2(at * 1.6, s * 40.0)) + 0.16 * n2(q * 6.0 + s * 20.0), in1 = smoothstep(e + 0.012, e - 0.012, r), rim = smoothstep(e + 0.10, e, r) * (1.0 - in1); vec2 b = vec2(q.x * 3.4 + 0.5 * mod(floor(q.y * 9.0), 2.0), q.y * 9.0); float joint = max(step(0.93, fract(b.x)), step(0.84, fract(b.y))), deep = smoothstep(e - 0.16, e, r + 0.05 * n2(q * 20.0));
            vec3 brick = mix(vec3(0.24, 0.115, 0.075), vec3(0.32, 0.17, 0.11), h2(floor(b) + s)) * (0.7 + 0.5 * n2(q * 30.0)), mortar = vec3(0.30, 0.28, 0.26) * (0.75 + 0.4 * n2(q * 40.0)); c = mix(mix(brick, mortar, max(joint, deep)), vec3(0.05), 0.45 * smoothstep(e - 0.05, e, r) * step(0.0, q.y)) * L; float cr = cracks(q, s, 9.0, 0.022) * step(e, r); a = max(in1, max(cr * 0.8, rim * 0.28)); c = mix(mix(vec3(0.04), vec3(0.42) * L, step(cr, 0.1)), c, in1); }
          else { // a hole in the pane, the rest full of cracks
            float n = 13.0, k = at / 6.2831853 * n + s * 9.0, e = 0.20 + 0.34 * h2(vec2(floor(k), s)) * (1.0 - abs(fract(k) * 2.0 - 1.0)) + 0.12 * h2(vec2(floor(k) + 5.0, s)), in1 = smoothstep(e + 0.006, e - 0.006, r), lip = smoothstep(0.016, 0.004, abs(r - e)); float ring = smoothstep(0.012, 0.003, abs(r - 0.52 - 0.08 * h2(vec2(floor(k), s + 2.0)))) * step(0.4, h2(vec2(floor(k), s + 4.0))), cr = max(cracks(q, s, 15.0, 0.013), ring * 0.8) * (1.0 - in1); a = max(in1 * 0.93, max(cr * 0.65, lip)); c = mix(vec3(0.85) * L, vec3(0.035) * L, in1 * (1.0 - lip)); }
          a *= g * smoothstep(1.0, 0.93, r); if (a < 0.01) discard; gl_FragColor = vec4(film(c) * a, a); }` }), SCARS); this.scars.frustumCulled = false; this.scars.count = 0; this.scars.renderOrder = 0;
    this.group.add(this.skid, this.scars, this.cloud); live.scene.add(this.group);
  }
  show(on: boolean) { this.group.visible = on; }
  puff(kind: Puff, x: number, y: number, z: number, n: number, speed: number, size: number, life: number, vx = 0, vz = 0, hue = 0, vy0 = 0) {
    for (let i = 0; i < n; i++) { if (this.bits.length >= MOST) this.bits.shift(); const a = Math.random() * 6.283, r = Math.random() * speed; this.bits.push({ p: new THREE.Vector3(x + Math.cos(a) * size * 0.4, y, z + Math.sin(a) * size * 0.4), v: new THREE.Vector3(vx + Math.cos(a) * r, vy0 + (kind < 2 ? 0.3 : kind === 5 ? 0.1 : kind === 6 ? (Math.random() - 0.25) : 0.6) * speed * (0.3 + Math.random()), vz + Math.sin(a) * r), age: 0, life: life * (0.6 + 0.6 * Math.random()), size: size * (0.6 + 0.7 * Math.random()), grow: kind < 2 ? size * 1.5 : kind === 5 ? size * 0.9 : 0, kind, seed: Math.random(), hue }); }
  }
  /** a tyre that slides: `id` tells the wheels apart; k: how dark */
  rub(id: number, x: number, y: number, z: number, wide: number, k: number) {
    const e = this.ends.get(id); if (k <= 0) { this.ends.delete(id); return; } if (!e) { this.ends.set(id, { x, z, r: [] }); return; }
    const dx = x - e.x, dz = z - e.z, l = Math.hypot(dx, dz); if (l < 0.18) return; if (l > 3) { this.ends.delete(id); return; } const nx = -dz / l * wide, nz = dx / l * wide, yy = y + 0.012, a = e.r.length ? e.r : [e.x + nx, yy, e.z + nz, e.x - nx, yy, e.z - nz], b = [x + nx, yy, z + nz, x - nx, yy, z - nz], at = this.sn * 18, P = this.sp.array as Float32Array, A = this.sa.array as Float32Array;
    P.set([a[0], a[1], a[2], a[3], a[4], a[5], b[0], b[1], b[2], b[0], b[1], b[2], a[3], a[4], a[5], b[3], b[4], b[5]], at); A.set([1, k, -1, k, 1, k, 1, k, -1, k, -1, k], this.sn * 12); this.sp.addUpdateRange(at, 18); this.sa.addUpdateRange(this.sn * 12, 12); this.sp.needsUpdate = this.sa.needsUpdate = true; this.sn = (this.sn + 1) % SKIDS; e.x = x; e.z = z; e.r = b;
  }
  /** on a wall: broken plaster, or a hole in its window */
  scar(glass: boolean, p: THREE.Vector3, n: THREE.Vector3, size: number) {
    const i = this.kn++ % SCARS; this.scars.setMatrixAt(i, new THREE.Matrix4().lookAt(n, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).scale(new THREE.Vector3(size, size, size)).setPosition(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02)); this.look.setXY(i, glass ? 1 : 0, Math.random()); this.look.needsUpdate = this.scars.instanceMatrix.needsUpdate = true; this.scars.count = Math.min(SCARS, this.kn);
  }
  /** colorful paint / water splat on floor or wall */
  splat(p: THREE.Vector3, n: THREE.Vector3, size: number, hue: number) {
    const i = this.kn++ % SCARS, up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    this.scars.setMatrixAt(i, new THREE.Matrix4().lookAt(n, new THREE.Vector3(), up).scale(new THREE.Vector3(size, size, size)).setPosition(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02));
    this.look.setXY(i, 2, hue); this.look.needsUpdate = this.scars.instanceMatrix.needsUpdate = true; this.scars.count = Math.min(SCARS, this.kn);
  }
  clear() { this.bits = []; (this.sa.array as Float32Array).fill(0); this.sa.clearUpdateRanges(); this.sa.needsUpdate = true; this.ends.clear(); this.kn = this.scars.count = 0; }
  update(dt: number, floor: (x: number, z: number) => number) {
    let n = 0; this.bits = this.bits.filter(b => (b.age += dt) < b.life);
    for (const b of this.bits) {
      const soft = b.kind < 2 || b.kind === 5;
      if (b.kind === 5) { b.v.multiplyScalar(Math.exp(-dt * 4)); }
      else if (soft) { b.v.multiplyScalar(Math.exp(-dt * 1.8)); b.v.y += dt * 0.35; }
      else if (b.kind === 3) { b.v.multiplyScalar(Math.exp(-dt * 1.6)); b.v.y -= dt * 2.6; }
      else if (b.kind === 6 && b.hue >= 0) { b.v.multiplyScalar(Math.exp(-dt * 1.3)); b.v.y -= dt * 3.2; }
      else b.v.y -= dt * 9.8;
      b.p.addScaledVector(b.v, dt); if (!soft && !(b.kind === 6 && b.hue >= 0)) { const y = floor(b.p.x, b.p.z) + 0.02; if (b.p.y < y) { b.p.y = y; b.v.set(b.v.x * 0.3, -b.v.y * 0.25, b.v.z * 0.3); } }
      this.at.setXYZW(n, b.p.x, b.p.y, b.p.z, b.size + b.grow * Math.min(1, b.age * 1.4)); this.how.setXYZW(n++, b.kind, b.age / b.life, b.seed, b.hue);
    }
    (this.cloud.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.cloud.visible = n > 0; if (n) for (const a of [this.at, this.how]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}

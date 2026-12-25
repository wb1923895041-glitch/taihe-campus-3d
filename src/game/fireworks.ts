import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import type { Noises } from './fx';

/* Shells that climb over the roofs and burst there. Every spark is worked out on the graphics card from where it set out: a shell is one
   draw call and nothing is sent to the card while it burns. All shapes are laid out once, as directions the sparks fly in. */
const SPARKS = 420, POOL = 14, RISE = 1.35;
export type Shape = 'peony' | 'ring' | 'willow' | 'double' | 'heart' | 'text';
const ORDER: Shape[] = ['peony', 'ring', 'willow', 'double', 'heart', 'peony', 'text'];
const LOOK: Record<Shape, { wide: number; life: number; fall: number; tail: number }> = { peony: { wide: 21, life: 2.5, fall: 3.0, tail: 0.17 }, ring: { wide: 20, life: 2.3, fall: 2.2, tail: 0.08 }, willow: { wide: 23, life: 4.4, fall: 4.6, tail: 0.60 }, double: { wide: 22, life: 2.7, fall: 2.8, tail: 0.17 }, heart: { wide: 17, life: 2.9, fall: 1.5, tail: 0.03 }, text: { wide: 21, life: 3.6, fall: 0.9, tail: 0.015 } };
type Shell = { mesh: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; life: number; loud: boolean; dist: number };

/** where the sparks of a shape go: x, y, z of 1 at most, and w which of the two colours */
function layout(shape: Shape): Float32Array {
  const a = new Float32Array(SPARKS * 4), r = Math.random; let dots: [number, number][] = [];
  if (shape === 'text') {
    const c = document.createElement('canvas'), w = c.width = 220, h = c.height = 110, g = c.getContext('2d', { willReadFrequently: true })!; g.font = '700 104px "Noto Serif SC","SimSun","Songti SC","Microsoft YaHei",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('太和', w / 2, h / 2 + 4);
    const d = g.getImageData(0, 0, w, h).data; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 120) dots.push([(x / w - 0.5) * 2, (0.5 - y / h) * 1.0]);
    for (let i = dots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [dots[i], dots[j]] = [dots[j], dots[i]]; }
  }
  for (let i = 0; i < SPARKS; i++) {
    const y = 1 - 2 * (i + 0.5) / SPARKS, q = Math.sqrt(1 - y * y), f = i * 2.39996; let v = [Math.cos(f) * q, y, Math.sin(f) * q], s = 0.86 + 0.14 * r(), k = 0;
    if (shape === 'ring') { if (i % 4) { const e = i / SPARKS * 6.2832; v = [Math.cos(e), Math.sin(e) * 0.38, Math.sin(e) * 0.92]; s = 0.97 + 0.03 * r(); } else { s *= 0.42; k = 1; } }
    else if (shape === 'double') { k = i % 2; s *= k ? 0.52 : 1; } else if (shape === 'peony') k = r() < 0.12 ? 1 : 0; else if (shape === 'willow') s = 0.55 + 0.45 * r();
    else if (shape === 'heart') { const e = i / SPARKS * 6.2832, m = i % 3 ? 1 : 0.62; v = [16 * Math.sin(e) ** 3 / 17 * m, (13 * Math.cos(e) - 5 * Math.cos(2 * e) - 2 * Math.cos(3 * e) - Math.cos(4 * e) + 2.5) / 17 * m, (r() - 0.5) * 0.06]; s = 1; k = i % 3 ? 0 : 1; }
    else if (shape === 'text') { const p = dots.length ? dots[i % dots.length] : [v[0], v[1]]; v = [p[0], p[1], (r() - 0.5) * 0.04]; s = 1; }
    a.set([v[0] * s, v[1] * s, v[2] * s, k], i * 4);
  }
  return a;
}

export class Fireworks {
  private group = new THREE.Group(); private shells: Shell[] = []; private geos = new Map<Shape, THREE.InstancedBufferGeometry>(); private count = 0; private queue: { t: number; shape: Shape; x: number; y: number; z: number; yaw: number }[] = [];
  /** how brightly the campus is lit by what burns, and in which colour */ glow = 0; readonly tint = new THREE.Color();
  constructor(private live: LivePass, private roofs: Roofs, private noise: Noises) {
    const pane = new THREE.PlaneGeometry(1, 1), seeds = new Float32Array(SPARKS).map(() => Math.random()), sa = new THREE.InstancedBufferAttribute(seeds, 1);
    for (const s of Object.keys(LOOK) as Shape[]) { const g = new THREE.InstancedBufferGeometry(); g.index = pane.index; g.setAttribute('position', pane.attributes.position); g.setAttribute('way', new THREE.InstancedBufferAttribute(layout(s), 4)); g.setAttribute('seed', sa); g.instanceCount = SPARKS; this.geos.set(s, g); }
    for (let i = 0; i < POOL; i++) {
      const u: Record<string, THREE.IUniform> = { t: { value: 0 }, from: { value: new THREE.Vector3() }, at: { value: new THREE.Vector3() }, turn: { value: 0 }, look: { value: new THREE.Vector4() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() } };
      const mesh = new THREE.Mesh(this.geos.get('peony')!, new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, ...u }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: /* glsl */ `attribute vec4 way; attribute float seed; uniform float t, turn; uniform vec3 from, at, c1, c2; uniform vec4 look; varying vec2 q; varying vec3 col; varying float a;
          vec3 place(float s){ // where a spark is, s seconds after the burst: thrown out, held by the air, then sinking
            float k = 1.9, out1 = (1.0 - exp(-k * s)) / k; vec3 d = way.xyz; float c = cos(turn), n = sin(turn); d = vec3(d.x * c + d.z * n, d.y, d.z * c - d.x * n);
            return at + d * look.x * k * out1 - vec3(0.0, look.z * (s - out1) / k * 1.6, 0.0); }
          void main(){
            q = position.xy * 2.0; vec3 p0, p1; float wide;
            if (t < 0.0) { // still climbing: thirty sparks trail behind it, the others wait
              float r = clamp(1.0 + t / ${RISE.toFixed(2)}, 0.0, 1.0), lag = seed * 0.16, i = float(gl_InstanceID); float r1 = max(0.0, r - lag); if (i > 30.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
              p1 = mix(from, at, 1.0 - (1.0 - r1) * (1.0 - r1)); p1.xz += sin(r1 * 30.0) * 0.10; p0 = p1 - vec3(0.0, 0.9, 0.0) + vec3(sin(seed * 90.0), 0.0, cos(seed * 90.0)) * lag * 2.0; a = (1.0 - lag * 5.8); col = vec3(1.0, 0.72, 0.38); wide = 0.16;
            } else {
              float f = t / look.y, life = 0.72 + 0.28 * seed; p1 = place(t); p0 = place(max(0.0, t - look.w * (0.4 + t * 0.35))); float left = 1.0 - smoothstep(0.55, 1.0, f / life);
              a = left * (f > 0.45 ? 0.55 + 0.45 * sin(t * 34.0 + seed * 60.0) : 1.0); col = mix(mix(c1, c2, way.w), vec3(1.0, 0.97, 0.88), exp(-t * 6.0)); wide = 0.42;
            }
            float dist = length(p1 - cameraPosition); wide = max(wide, dist * 0.0034); vec4 e0 = viewMatrix * vec4(p0, 1.0), e1 = viewMatrix * vec4(p1, 1.0); vec2 d = e1.xy - e0.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
            vec4 e = mix(e0, e1, position.y + 0.5); e.xy += vec2(d.y, -d.x) * position.x * wide * 2.0 + d * position.y * wide * 2.0; gl_Position = projectionMatrix * e;
          }`,
        fragmentShader: `${LIVE_LIGHT} varying vec2 q; varying vec3 col; varying float a; void main(){ float r = length(vec2(q.x, max(0.0, abs(q.y) * 1.0 - 0.0) * (q.y > 0.0 ? 1.0 : 0.75))), core = smoothstep(0.55, 0.05, r), halo = smoothstep(1.0, 0.2, r), k = (core + halo * 0.35) * a * hidden(0.6); if (k < 0.01) discard; vec3 c = mix(col, vec3(1.0), core * core * 0.45); gl_FragColor = vec4(c * min(k * 1.6, 1.25), min(k, 1.0) * 0.55); }` }));
      mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; this.group.add(mesh); this.shells.push({ mesh, u, t: 99, life: 0, loud: false, dist: 0 });
    }
    live.scene.add(this.group);
  }
  show(on: boolean) { this.group.visible = on; }

  /** shoots one from (x, y, z), away along `yaw`: so high that it clears the roofs in between and is seen from there */
  launch(x: number, y: number, z: number, yaw: number, shape: Shape = ORDER[this.count++ % ORDER.length], far = 118) {
    const s = this.shells.reduce((a, b) => (b.t - b.life > a.t - a.life ? b : a)), dx = Math.sin(yaw), dz = Math.cos(yaw), L = LOOK[shape]; let up = 0.19;
    for (let d = 6; d < far; d += 3) up = Math.max(up, Math.min(0.95, (this.roofs.at(x + dx * d, z + dz * d) - y - 1.6) / d + 0.10)); const reach = far * (up > 0.75 ? 0.72 : 1), hue = Math.random(), h = Math.min(105, up * reach + L.wide * 0.75);
    s.t = -RISE; s.life = L.life; s.loud = false; s.dist = Math.hypot(reach, h); s.mesh.geometry = this.geos.get(shape)!; s.mesh.visible = true;
    s.u.t.value = s.t; s.u.from.value.set(x, y, z); s.u.at.value.set(x + dx * reach, y + h, z + dz * reach); s.u.turn.value = yaw + Math.PI + (shape === 'ring' ? Math.random() - 0.5 : 0); s.u.look.value.set(L.wide, L.life, L.fall, L.tail);
    s.u.c1.value.setHSL(shape === 'heart' ? 0.96 : shape === 'willow' || shape === 'text' ? 0.115 : hue, 1, shape === 'willow' ? 0.60 : 0.58).convertLinearToSRGB(); s.u.c2.value.setHSL(shape === 'heart' ? 0.92 : (hue + 0.38 + Math.random() * 0.2) % 1, 1, 0.66).convertLinearToSRGB(); this.noise.firework('launch');
    return shape;
  }
  /** a row of shells from one place, one after the other, the school's name last */
  battery(x: number, y: number, z: number, yaw: number) { const S: Shape[] = ['peony', 'double', 'ring', 'peony', 'willow', 'double', 'heart', 'peony', 'willow', 'peony', 'text']; S.forEach((shape, i) => this.queue.push({ t: 1 + i * 0.95 + (i === S.length - 1 ? 1.6 : 0) + (i > 6 && i < 10 ? -(i - 6) * 0.45 : 0), shape, x, y, z, yaw: yaw + (i === S.length - 1 || shape === 'heart' ? 0 : (i % 3 - 1) * 0.26) })); }
  get busy() { return this.queue.length > 0; }
  update(dt: number) {
    for (const q of this.queue) if ((q.t -= dt) <= 0) this.launch(q.x, q.y, q.z, q.yaw, q.shape); this.queue = this.queue.filter(q => q.t > 0);
    let glow = 0; for (const s of this.shells) {
      if (!s.mesh.visible) continue; s.t += dt; s.u.t.value = s.t; if (!s.loud && s.t > s.dist / 340) { s.loud = true; this.noise.firework('burst'); }
      if (s.t > 0) { const g = Math.min(1, s.t * 9) * Math.exp(-s.t * 1.9); if (g > glow) { glow = g; this.tint.copy(s.u.c1.value); } } if (s.t > s.life) s.mesh.visible = false;
    }
    this.glow = glow < 0.02 ? 0 : glow;
  }
  clear() { this.queue = []; this.glow = 0; for (const s of this.shells) { s.mesh.visible = false; s.t = 99; } }
}

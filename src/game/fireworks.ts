import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import type { Noises } from './fx';

/* Shells that climb over the roofs and burst there. Every spark is worked out on the graphics card from where it set out, and drawn as a ribbon along
   the way it really flew, with a hot head and a tail that cools and glitters: nothing is sent to the card while a shell burns. A second mesh holds what
   lies round the sparks: the flash, the coloured haze and the smoke that drifts off afterwards. The live pass has no bloom, so the glow is drawn. */
const SPARKS = 420, POOL = 20, RISE = 1.35, STEPS = 9, SMOKE = 11, LINGER = 5;
export type Shape = 'peony' | 'ring' | 'willow' | 'double' | 'heart' | 'text';
const ORDER: Shape[] = ['peony', 'ring', 'willow', 'double', 'heart', 'peony', 'text'];
/** wide: radius in metres; tail: seconds of its way that still glow behind a spark; glitter: how much of the tail sparkles */
const LOOK: Record<Shape, { wide: number; life: number; fall: number; tail: number; glitter: number }> = { peony: { wide: 30, life: 2.9, fall: 3.2, tail: 0.62, glitter: 0.25 }, ring: { wide: 27, life: 2.6, fall: 2.4, tail: 0.38, glitter: 0.1 }, willow: { wide: 31, life: 5.2, fall: 5.4, tail: 1.7, glitter: 1 }, double: { wide: 30, life: 3.0, fall: 3.0, tail: 0.55, glitter: 0.2 }, heart: { wide: 23, life: 3.2, fall: 1.5, tail: 0.14, glitter: 0 }, text: { wide: 26, life: 3.9, fall: 0.9, tail: 0.05, glitter: 0 } };
/** first and second colour (display values) that go well together at night */
const PAIRS: [string, string][] = [['#ff3b30', '#ffc23d'], ['#ffb52e', '#fff1c9'], ['#24e07a', '#ff4fd0'], ['#2f8bff', '#ff6fa8'], ['#b45cff', '#ffcf4a'], ['#ff4f9a', '#7fe8ff'], ['#19d3e6', '#ff8a2e']];
type Shell = { mesh: THREE.Mesh; haze: THREE.Mesh; u: Record<string, THREE.IUniform>; t: number; life: number; loud: boolean; dist: number; /** let off by the player */ mine: boolean };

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

/** where a spark is, s seconds after the burst: thrown out, held by the air, then sinking */
const PLACE = /* glsl */ `uniform float t, turn, power; uniform vec3 from, at, c1, c2; uniform vec4 look; uniform float glitter;
  vec3 place(vec3 d, float s){ float k = 1.9, o = (1.0 - exp(-k * s)) / k, c = cos(turn), n = sin(turn); d = vec3(d.x * c + d.z * n, d.y, d.z * c - d.x * n); return at + d * look.x * k * o - vec3(0.0, look.z * (s - o) / k * 1.6, 0.0); }`;
const GLOW = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export class Fireworks {
  private group = new THREE.Group(); private shells: Shell[] = []; private geos = new Map<Shape, THREE.InstancedBufferGeometry>(); private count = 0; private queue: { t: number; shape: Shape; x: number; y: number; z: number; yaw: number }[] = [];
  /** how brightly the campus is lit by what burns, and in which colour */ glow = 0; readonly tint = new THREE.Color();
  /** one of the player's own has burst */ onBurst: ((tint: THREE.Color) => void) | null = null;
  constructor(private live: LivePass, private roofs: Roofs, private noise: Noises) {
    // a ribbon: rows from the end of the tail (0) to the head (1), and one more in front of the head to round it off
    const strip: number[] = [], index: number[] = []; for (let r = 0; r <= STEPS; r++) for (const x of [-1, 1]) strip.push(x, Math.min(1, r / (STEPS - 1)), r === STEPS ? 1 : 0); for (let r = 0; r < STEPS; r++) index.push(r * 2, r * 2 + 1, r * 2 + 2, r * 2 + 2, r * 2 + 1, r * 2 + 3);
    const band = new THREE.BufferAttribute(new Float32Array(strip), 3), order = new THREE.BufferAttribute(new Uint16Array(index), 1), sa = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS).map(() => Math.random()), 1);
    for (const s of Object.keys(LOOK) as Shape[]) { const g = new THREE.InstancedBufferGeometry(); g.index = order; g.setAttribute('position', band); g.setAttribute('way', new THREE.InstancedBufferAttribute(layout(s), 4)); g.setAttribute('seed', sa); g.instanceCount = SPARKS; this.geos.set(s, g); }
    const pane = new THREE.PlaneGeometry(2, 2), cloud = new THREE.InstancedBufferGeometry(); cloud.index = pane.index; cloud.setAttribute('position', pane.attributes.position); cloud.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(SMOKE * 4).map(() => Math.random()), 4)); cloud.instanceCount = SMOKE;
    for (let i = 0; i < POOL; i++) {
      const u: Record<string, THREE.IUniform> = { t: { value: 0 }, from: { value: new THREE.Vector3() }, at: { value: new THREE.Vector3() }, turn: { value: 0 }, power: { value: 1 }, glitter: { value: 0 }, look: { value: new THREE.Vector4() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() } };
      const mesh = new THREE.Mesh(this.geos.get('peony')!, new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, ...u }, side: THREE.DoubleSide, ...GLOW,
        vertexShader: /* glsl */ `attribute vec4 way; attribute float seed; ${PLACE} varying vec2 q; varying vec3 col, tail; varying float a, s, sd;
          vec3 climb(float r){ vec3 p = mix(from, at, 1.0 - (1.0 - r) * (1.0 - r)); p.xz += vec2(sin(r * 26.0), cos(r * 26.0)) * 0.22 * r; return p; }
          void main(){
            s = position.y; q = vec2(position.x, position.z); sd = seed; vec3 p, n; float core; float i = float(gl_InstanceID);
            if (t < 0.0) { // still climbing: one comet and a dozen crumbs that fall out of its tail
              if (i > 12.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } float r = clamp(1.0 + t / ${RISE.toFixed(2)}, 0.0, 1.0), back = i < 0.5 ? 0.0 : seed * 0.22, len = i < 0.5 ? 0.42 : 0.07, r1 = max(0.0, r - back - (1.0 - s) * len); vec3 off = i < 0.5 ? vec3(0.0) : vec3(sin(seed * 90.0), -2.0, cos(seed * 90.0)) * back * 5.0;
              p = climb(r1) + off; n = climb(min(1.0, r1 + 0.01)) + off; a = (i < 0.5 ? 1.5 : 0.8 * (1.0 - back * 4.4)) * (1.0 - 0.7 * smoothstep(0.88, 1.0, r)); col = vec3(1.0, 0.80, 0.48); tail = vec3(1.0, 0.50, 0.16); core = i < 0.5 ? 0.42 : 0.15;
            } else {
              float f = t / (look.y * (0.74 + 0.26 * seed)), len = min(t, look.w * (0.75 + 0.5 * seed) * (1.0 + step(0.2, look.w) * 0.8 * t)), s1 = t - (1.0 - s) * len; p = place(way.xyz, s1); n = place(way.xyz, s1 + 0.02);
              float left = 1.0 - smoothstep(0.62, 1.0, f), late = smoothstep(0.42, 0.60, f); a = left * mix(1.0, 0.45 + 0.75 * step(0.35, fract(sin(floor(t * 17.0) + seed * 91.0) * 437.5)), smoothstep(0.6, 0.8, f) * (1.0 - step(look.w, 0.1)));
              vec3 own = mix(c1, c2, max(way.w, late * step(0.5, look.w) * (1.0 - glitter) * 0.85)); col = mix(own, vec3(1.0, 0.98, 0.92), exp(-t * 5.0) * 0.9); tail = mix(own, vec3(1.0, 0.56, 0.18), 0.25 + 0.5 * glitter); core = (look.w < 0.2 ? 0.34 : 0.20) * (0.8 + 0.4 * seed);
            }
            float dist = length(p - cameraPosition); core = max(core, dist * 0.0016); float half1 = core * 4.6 * (0.45 + 0.55 * s);
            vec4 e = viewMatrix * vec4(p, 1.0), e1 = viewMatrix * vec4(n, 1.0); vec2 d = e1.xy / -e1.z - e.xy / -e.z; float l = length(d); d = l > 1e-6 ? d / l : vec2(0.0, 1.0); e.xy += vec2(d.y, -d.x) * position.x * half1 + d * position.z * half1; gl_Position = projectionMatrix * e;
          }`,
        fragmentShader: `${LIVE_LIGHT} uniform float glitter, power; varying vec2 q; varying vec3 col, tail; varying float a, s, sd;
          void main(){
            float r2 = dot(q, q), core = exp(-r2 * 26.0), halo = max(0.0, exp(-r2 * 4.2) - 0.015); float along = pow(s, 1.7), spark = fract(sin(floor(s * 34.0 - time * 9.0) * 12.9 + sd * 78.2) * 43758.5);
            along *= mix(1.0, 0.35 + 1.5 * step(0.62, spark), glitter * (1.0 - s * s)); float g = a * power * hidden(0.6); if (g * (core + halo) < 0.004) discard;
            vec3 c = mix(tail, col, smoothstep(0.35, 0.95, s)); vec3 light = (mix(c, vec3(1.0), 0.42 * s * s) * core * 1.25 + c * halo * 0.40) * along * g; gl_FragColor = vec4(light, min(1.0, core * along * g) * 0.5); }` }));
      const haze = new THREE.Mesh(cloud, new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, ...u }, ...GLOW,
        vertexShader: /* glsl */ `attribute vec4 seed; ${PLACE} varying vec2 q; varying float kind, sd, age;
          void main(){ q = position.xy; kind = float(gl_InstanceID); sd = seed.w; age = max(0.0, t); if (t < 0.0 || (kind > 0.5 && look.w < 0.02)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
            vec3 p = at; float r = look.x * (kind < 0.5 ? 2.1 : 0.30 + 0.20 * seed.w + 0.085 * age); if (kind > 0.5) { vec3 d = normalize(seed.xyz - 0.5) * (0.35 + 0.55 * seed.w); p = place(d, age * 0.75) + vec3(1.5, -0.35, 0.6) * age; } else p.y -= look.z * 0.25 * age;
            vec4 e = viewMatrix * vec4(p, 1.0); e.xy += position.xy * r; gl_Position = projectionMatrix * e; }`,
        fragmentShader: `${LIVE_LIGHT} uniform vec3 c1, c2; uniform vec4 look; uniform float power; varying vec2 q; varying float kind, sd, age;
          float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
          void main(){ float r = length(q); if (r > 1.0) discard; float g = hidden(3.0) * power;
            if (kind < 0.5) { float soft = (1.0 - r) * (1.0 - r), flash = exp(-age * 7.0) * smoothstep(0.0, 0.03, age), hz = exp(-age * 1.1) * smoothstep(0.0, 0.25, age); vec3 c = vec3(1.0, 0.95, 0.85) * flash * (exp(-r * r * 60.0) + 0.35 * exp(-r * r * 9.0)) + mix(c1, vec3(1.0), 0.1) * soft * (hz * 0.24 + flash * 0.25); gl_FragColor = vec4(max(vec3(0.0), c * g * smoothstep(1.0, 0.7, r)), 0.0); return; }
            float n = n2(q * 1.7 + sd * 40.0) * 0.6 + n2(q * 4.1 + sd * 90.0 + age * 0.12) * 0.4, body = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9), a = body * smoothstep(0.15, 0.9, age) * (1.0 - smoothstep(look.y * 0.8, look.y + ${LINGER.toFixed(1)}, age)) * 0.17 * g; if (a < 0.003) discard;
            vec3 lit = film(skyC * 1.1 + sunC * 0.25 + lamps * vec3(0.045, 0.038, 0.030)) + c1 * exp(-age * 1.35) * 0.95; gl_FragColor = vec4(lit * a, a); }` }));
      mesh.frustumCulled = haze.frustumCulled = false; mesh.renderOrder = 4; haze.renderOrder = 3; mesh.visible = haze.visible = false; this.group.add(haze, mesh); this.shells.push({ mesh, haze, u, t: 99, life: 0, loud: false, dist: 0, mine: false });
    }
    live.scene.add(this.group);
  }
  show(on: boolean) { this.group.visible = on; }

  /** shoots one from (x, y, z), away along `yaw`: so high that it clears the roofs in between and is seen from there */
  launch(x: number, y: number, z: number, yaw: number, shape: Shape = ORDER[this.count++ % ORDER.length], far = 118) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), L = LOOK[shape]; let up = 0.19;
    for (let d = 6; d < far; d += 3) up = Math.max(up, Math.min(0.95, (this.roofs.at(x + dx * d, z + dz * d) - y - 1.6) / d + 0.10)); const reach = far * (up > 0.75 ? 0.72 : 1), h = Math.min(112, up * reach + L.wide * 0.72);
    this.fly(x, y, z, x + dx * reach, y + h, z + dz * reach, yaw + Math.PI + (shape === 'ring' ? Math.random() - 0.5 : 0), shape, 1, Math.hypot(reach, h), true); return shape;
  }
  /** one that goes straight up and bursts at a given place: the shows use it. n: which pair of colours */
  burst(x: number, y: number, z: number, low: number, shape: Shape, n: number, size = 1) { this.fly(x, low, z, x, y, z, Math.random() * 6.28, shape, size, 0, false, n); }
  private fly(x: number, y: number, z: number, X: number, Y: number, Z: number, turn: number, shape: Shape, size: number, dist: number, mine: boolean, n = Math.floor(Math.random() * PAIRS.length)) {
    const s = this.shells.reduce((a, b) => (b.t - b.life > a.t - a.life ? b : a)), L = LOOK[shape], pair = shape === 'heart' ? ['#ff2f62', '#ff9cc0'] : shape === 'willow' || shape === 'text' ? ['#ffb038', '#ffe3a0'] : PAIRS[n % PAIRS.length];
    s.t = -RISE; s.life = L.life; s.loud = false; s.dist = dist; s.mine = mine; s.mesh.geometry = this.geos.get(shape)!; s.mesh.visible = s.haze.visible = true; const u = s.u;
    u.t.value = s.t; u.from.value.set(x, y, z); u.at.value.set(X, Y, Z); u.turn.value = turn; u.look.value.set(L.wide * size, L.life, L.fall, L.tail); u.glitter.value = L.glitter; for (const [k, c] of [['c1', pair[0]], ['c2', pair[1]]]) (u[k].value as THREE.Color).set(c).convertLinearToSRGB(); if (mine) this.noise.firework('launch');
  }
  /** a row of shells from one place, one after the other, the school's name last */
  battery(x: number, y: number, z: number, yaw: number) { const S: Shape[] = ['peony', 'double', 'ring', 'peony', 'willow', 'double', 'heart', 'peony', 'willow', 'peony', 'text']; S.forEach((shape, i) => this.queue.push({ t: 1 + i * 0.95 + (i === S.length - 1 ? 1.6 : 0) + (i > 6 && i < 10 ? -(i - 6) * 0.45 : 0), shape, x, y, z, yaw: yaw + (i === S.length - 1 || shape === 'heart' ? 0 : (i % 3 - 1) * 0.26) })); }
  get busy() { return this.queue.length > 0; }
  update(dt: number) {
    for (const q of this.queue) if ((q.t -= dt) <= 0) this.launch(q.x, q.y, q.z, q.yaw, q.shape); this.queue = this.queue.filter(q => q.t > 0);
    let glow = 0; for (const s of this.shells) {
      if (!s.haze.visible) continue; s.t += dt; s.u.t.value = s.t; if (!s.loud && s.t > s.dist / 340) { s.loud = true; this.noise.firework('burst'); if (s.mine) this.onBurst?.(s.u.c1.value); }
      if (s.t > 0) { const g = Math.min(1, s.t * 9) * Math.exp(-s.t * 1.9); if (g > glow) { glow = g; this.tint.copy(s.u.c1.value); } } if (s.t > s.life) s.mesh.visible = false; if (s.t > s.life + LINGER) s.haze.visible = false;
    }
    this.glow = glow < 0.02 ? 0 : glow;
  }
  clear() { this.queue = []; this.glow = 0; for (const s of this.shells) { s.mesh.visible = s.haze.visible = false; s.t = 99; } }
}

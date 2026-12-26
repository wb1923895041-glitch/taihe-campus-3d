import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import { waterUniforms } from '../core/water';
import type { Noises } from './fx';

/* The weather of the game: a clear sky, light rain, a thunderstorm or fog; in winter the rain comes down as snow (drawn by FlakePass).
   Rain falls round the camera but stands still over the ground, stops under roofs, splashes on the paving and soaks it. The paving
   itself is darkened and mirrored in the relighting (photoproject.ts, `soaked`), fog lies in there and in `film` of live.ts. */
export type WeatherId = 'clear' | 'drizzle' | 'storm' | 'fog';
type Kind = { id: WeatherId; name: string; /** what it is called in winter */ cold: string; icon: string; desc: string; frost: string; rain: number; gloom: number; mist: number; snow: number };
const KINDS: Kind[] = [
  { id: 'clear', name: '晴朗', cold: '晴冷', icon: '☀️', desc: '云散了，太阳出来了', frost: '雪停了', rain: 0, gloom: 0, mist: 0, snow: 0 },
  { id: 'drizzle', name: '小雨', cold: '小雪', icon: '🌦️', desc: '细雨，路面慢慢变湿，开车会滑一点', frost: '零星的小雪', rain: 0.42, gloom: 0.6, mist: 0.0012, snow: 0.72 },
  { id: 'storm', name: '雷阵雨', cold: '大雪', icon: '⛈️', desc: '雨点砸出水花，会打闪打雷；路滑，好漂移', frost: '大雪，十几米外就看不清了', rain: 1, gloom: 1.36, mist: 0.0032, snow: 1.02 },
  { id: 'fog', name: '起雾', cold: '雪雾', icon: '🌫️', desc: '大雾，远处的楼都藏起来了', frost: '雪停了，雾起来了', rain: 0, gloom: 0.75, mist: 0.021, snow: 0 },
];
export const WEATHERS = (winter: boolean) => KINDS.map(k => ({ id: k.id, name: winter ? k.cold : k.name, icon: winter && k.id === 'drizzle' ? '🌨️' : winter && k.id === 'storm' ? '❄️' : k.icon, desc: winter ? k.frost : k.desc }));
/** what the weather does to the sky; main.ts passes it on */
export type Air = { gloom?: number; flash?: number; /** its colour, white if none is given */ tint?: THREE.Color; snow?: number };

const DROPS = 3400, SPAN = 38, HEIGHT = 22, SPLASHES = 130, ROOF = 32;
const VEIL = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const f1 = (v: number) => v.toFixed(1), near = (dt: number, s: number) => 1 - Math.exp(-dt / s);

export class Weather {
  kind: WeatherId = 'clear'; winter = false;
  /** how hard it rains right now, 0…1 */ falls = 0;
  private group = new THREE.Group(); private rain: THREE.Mesh; private splash: THREE.Mesh; private bolt: THREE.Mesh; private bow: THREE.Mesh;
  private center = { value: new THREE.Vector3() }; private strength = { value: 0 }; private clock = { value: 0 };
  /** heights of roofs around the camera */ private roof = new THREE.DataTexture(new Float32Array(ROOF * ROOF), ROOF, ROOF, THREE.RedFormat, THREE.FloatType); private roofAt = { value: new THREE.Vector2(1e9, 0) };
  private spots: THREE.InstancedBufferAttribute; private next = 0; private due = 0;
  private gloom = 0; private snow = 0.72; private flashAt = 6; private sinceFlash = 9; private peak = 0; private lit = 0; private boltK = { value: 0 }; private thunder: { t: number; k: number }[] = [];
  private bowK = { value: 0 }; private bowT = 0; private wake = 0; private told = false;
  /** the first stroke of a storm, or a rainbow, has just come up: worth a picture */ onSight: ((what: '闪电' | '彩虹') => void) | null = null;

  constructor(live: LivePass, private roofs: Roofs, private floor: (x: number, z: number) => number, private noise: Noises, private air: (a: Air) => void) {
    const u = { ...live.uniforms, center: this.center, rainOn: this.strength, clock: this.clock, tRoof: { value: this.roof }, roofAt: this.roofAt }, pane = new THREE.PlaneGeometry(1, 1);
    const many = (n: number) => { const g = new THREE.InstancedBufferGeometry(); g.index = pane.index; g.setAttribute('position', pane.attributes.position); g.instanceCount = n; return g; };
    const add = (g: THREE.BufferGeometry, m: THREE.ShaderMaterialParameters, order: number) => { const q = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...VEIL, uniforms: u, ...m })); q.frustumCulled = false; q.renderOrder = order; q.visible = false; this.group.add(q); return q; };

    const drops = many(DROPS), seed = new Float32Array(DROPS * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random(); drops.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    this.rain = add(drops, {
      vertexShader: /* glsl */ `attribute vec4 seed; uniform vec3 center; uniform vec2 roofAt; uniform sampler2D tRoof; uniform float clock, rainOn; varying float vA; varying vec2 vUv;
        void main(){
          vUv = position.xy + 0.5; const vec3 box = vec3(${f1(SPAN)}, ${f1(HEIGHT)}, ${f1(SPAN)});
          vec3 fall = vec3(clock * (0.6 + 0.5 * seed.w), -clock * (8.5 + 3.0 * seed.w), clock * 0.35); // metres since the beginning
          vec3 q = fract(seed.xyz + (fall - center) / box); vec3 p = center + (q - 0.5) * box; // the drop belongs to the ground, not to the camera
          vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])), slant = normalize(vec3(-0.08, 1.0, -0.035));
          float len = mix(0.34, 0.80, rainOn) * (0.7 + 0.6 * seed.w), dist = length(p - center), wide = max(0.008, dist * 0.0013) * (0.8 + 0.4 * rainOn);
          float top = texture2D(tRoof, (p.xz - roofAt) / ${f1(SPAN)} + 0.5).r;
          vA = step(seed.w * 0.98, 0.15 + 0.85 * rainOn) * smoothstep(${f1(SPAN / 2)}, 11.0, dist) * smoothstep(0.8, 2.4, dist) * smoothstep(0.0, 0.1, min(q.y, 1.0 - q.y)) * step(top, p.y) * min(1.0, rainOn * 6.0);
          vec3 w = p + right * position.x * wide * 2.0 + slant * position.y * len; gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `${LIVE_LIGHT} varying float vA; varying vec2 vUv;
        void main(){ float a = smoothstep(0.5, 0.0, abs(vUv.x - 0.5)) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.6, vUv.y) * vA * hidden(0.08) * 0.42; if (a < 0.004) discard;
          gl_FragColor = vec4(film(skyC * 1.25 + lamps * vec3(0.10, 0.09, 0.07)) * a, a); }`,
    }, 5);

    const rings = many(SPLASHES); this.spots = new THREE.InstancedBufferAttribute(new Float32Array(SPLASHES * 4).fill(-99), 4); this.spots.setUsage(THREE.DynamicDrawUsage); rings.setAttribute('spot', this.spots);
    this.splash = add(rings, {
      vertexShader: /* glsl */ `attribute vec4 spot; uniform float clock; varying vec2 q; varying float t;
        void main(){ q = position.xy * 2.0; t = (clock - spot.w) / 0.30; vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
          vec3 w = spot.xyz + right * position.x * 0.17 + vec3(0.0, (position.y + 0.5) * 0.13, 0.0); gl_Position = t < 0.0 || t > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      // a little crown: seven beads flung up and out, over a ring that spreads
      fragmentShader: `${LIVE_LIGHT} varying vec2 q; varying float t;
        void main(){ float a = 0.0; for (int i = 0; i < 7; i++) { float k = (float(i) - 3.0) / 3.0; vec2 p = vec2(k * (0.15 + 0.8 * t), -1.0 + (3.2 - abs(k)) * t * (1.35 - t) * (1.0 + 0.3 * sin(float(i) * 2.4))); a += smoothstep(0.13, 0.04, length((q - p) * vec2(1.0, 0.8))); }
          a = min(1.0, a + smoothstep(0.09, 0.0, abs(q.y + 0.94)) * smoothstep(t, t * 0.6, abs(q.x))) * (1.0 - t) * 0.5 * hidden(0.1); if (a < 0.01) discard; gl_FragColor = vec4(film(skyC * 1.3 + lamps * vec3(0.12, 0.11, 0.08)) * a, a); }`,
    }, 5);

    // lightning: a jagged line drawn anew for every stroke, far beyond the town
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 6 * 60), 3)); g.setAttribute('side', new THREE.BufferAttribute(new Float32Array(6 * 60), 1));
    this.bolt = add(g, { side: THREE.DoubleSide, uniforms: { ...u, k: this.boltK }, vertexShader: `attribute float side; varying float s; void main(){ s = side; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${LIVE_LIGHT} uniform float k; varying float s; void main(){ float a = (smoothstep(0.35, 0.1, abs(s)) + 0.35 * pow(1.0 - abs(s), 2.0)) * k * hidden(2.0); a = min(a, 1.0); if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.90, 0.93, 1.0) * a, a); }` }, 2);

    // the bow stands opposite the sun; by day it is lifted a little, or it would lie below the ground
    const D = 420, r = (deg: number) => Math.tan(deg * Math.PI / 180) * D; this.bow = add(new THREE.RingGeometry(r(39.2), r(43.4), 128, 1).translate(0, 0, -D), { side: THREE.DoubleSide, uniforms: { ...u, k: this.bowK },
      vertexShader: `varying float deg; void main(){ deg = degrees(atan(length(position.xy), ${f1(D)})); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${LIVE_LIGHT} uniform float k; varying float deg; void main(){ float h = (43.1 - deg) / 3.4; vec3 c = clamp(abs(mod(clamp((h - 0.16) / 0.78, 0.0, 1.0) * 4.6 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); float a = smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.78, h) * k * hidden(4.0); if (a < 0.004) discard; gl_FragColor = vec4(mix(c, vec3(1.0), 0.18) * a, a * 0.55); }` }, 1);
    live.scene.add(this.group);
  }

  /** it is wet underfoot: tyres hold less */
  get slick() { return !this.winter && waterUniforms.soaked.value > 0.35; }
  /** what of it stands in the sky right now */ get shows() { return { bow: this.bowK.value, bolt: this.boltK.value }; }
  private get now() { return KINDS.find(k => k.id === this.kind)!; }
  set(id: WeatherId) {
    if (id === this.kind) return; const was = this.now; this.kind = id;
    if (id === 'clear' && was.rain && !this.winter && this.falls > 0.2) this.bowT = 90; else if (id !== 'clear') this.bowT = 0;
    this.flashAt = 1.4 + Math.random(); this.told = false;
  }
  cycle() { this.set(KINDS[(KINDS.indexOf(this.now) + 1) % KINDS.length].id); return this.kind; }

  /** dt: seconds of the game. still: the drops hang in the air (photo mode). calm: the player likes it quiet, lightning is dimmed */
  update(dt: number, cam: THREE.Camera, winter: boolean, sun: THREE.Vector3, night: number, calm: boolean, still = false) {
    if (winter !== this.winter) { this.winter = winter; this.bowT = 0; if (winter && this.kind === 'clear') this.kind = 'drizzle'; /* winter begins with snow, as it always did */ }
    const k = this.now, wet = winter ? 0 : k.rain, U = waterUniforms, ease = (from: number, to: number, s: number) => { const v = from + (to - from) * near(dt, s); return Math.abs(v - to) < 0.002 ? to : v; };
    if (!still) this.clock.value += dt; this.falls = ease(this.falls, wet, 0.7); this.strength.value = U.rain.value = this.falls;
    U.soaked.value = ease(U.soaked.value, wet ? 0.55 + 0.45 * wet : 0, wet ? 5 : 26);
    U.mist.value += (k.mist * (winter && k.id === 'storm' ? 4 : 1) - U.mist.value) * near(dt, 1.6); if (U.mist.value < 5e-5) U.mist.value = 0;
    const gloom = ease(this.gloom, winter ? 0 : k.gloom, 0.8); if (gloom !== this.gloom) { this.gloom = gloom; this.air({ gloom }); }
    const snow = winter ? k.snow : 0.72; if (snow !== this.snow) this.air({ snow: this.snow = snow });
    this.rain.visible = this.splash.visible = this.falls > 0.01;
    if (this.rain.visible) { this.center.value.copy(cam.position); this.shelter(cam.position.x, cam.position.z); if (!still) this.splashes(dt, cam.position); }
    if (!still) this.storm(dt, cam, k.id === 'storm' && !winter, calm);
    this.bowT = Math.max(0, this.bowT - dt); const bow = Math.min(1, this.bowT / 25) * 0.36 * (1 - Math.min(1, night * 3)) * (sun.y > 0.05 ? 1 : 0); this.bowK.value += (bow - this.bowK.value) * near(dt, 4);
    this.bow.visible = this.bowK.value > 0.01; if (!this.told && !still && this.bowK.value > 0.13) { this.told = true; this.onSight?.('彩虹'); } if (this.bow.visible) { const l = Math.hypot(sun.x, sun.z) || 1, y = Math.max(-sun.y, -0.24), h = Math.sqrt(1 - y * y); this.bow.position.copy(cam.position); this.bow.lookAt(cam.position.x + sun.x / l * h, cam.position.y - y, cam.position.z + sun.z / l * h); }
  }

  /** the roofs within reach of the falling drops, looked up again after every few steps */
  private shelter(x: number, z: number) {
    const at = this.roofAt.value; if (Math.hypot(at.x - x, at.y - z) < 1.5) return; at.set(x, z); const d = this.roof.image.data as unknown as Float32Array, c = SPAN / ROOF;
    for (let j = 0; j < ROOF; j++) for (let i = 0; i < ROOF; i++) { const h = this.roofs.at(x + (i + 0.5) * c - SPAN / 2, z + (j + 0.5) * c - SPAN / 2); d[j * ROOF + i] = h > 1.8 ? h : -9; } this.roof.needsUpdate = true;
  }
  private splashes(dt: number, p: THREE.Vector3) {
    this.due += dt * this.falls * SPLASHES / 0.31; let n = Math.min(24, Math.floor(this.due)); this.due = Math.min(1, this.due - Math.floor(this.due)); if (p.y > 14) return;
    for (; n > 0; n--) { const a = Math.random() * 6.283, r = 1 + 10 * Math.sqrt(Math.random()), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (this.roofs.at(x, z) > 1.8) continue; this.spots.setXYZW(this.next, x, this.floor(x, z) + 0.01, z, this.clock.value); this.next = (this.next + 1) % SPLASHES; }
    this.spots.needsUpdate = true;
  }
  /** a stroke and its weaker echo, never more than two a second and never a hard white screen */
  private storm(dt: number, cam: THREE.Camera, on: boolean, calm: boolean) {
    if (on && (this.flashAt -= dt) < 0) {
      this.flashAt = 7 + Math.random() * 11; this.sinceFlash = 0; const far = 0.35 + Math.random() * 0.65; this.peak = (calm ? 0.22 : 0.5) * (1.25 - far * 0.6); this.thunder.push({ t: 0.5 + far * 2.8, k: 1.15 - far * 0.6 }); this.strike(cam, 320 + far * 330); if (!this.told) { this.told = true; this.onSight?.('闪电'); }
    }
    const s = this.sinceFlash += dt, pulse = (t0: number, up: number, down: number) => s < t0 ? 0 : s < t0 + up ? (s - t0) / up : Math.exp(-(s - t0 - up) / down), v = s > 2 ? 0 : this.peak * Math.min(1, pulse(0, 0.07, 0.16) + 0.45 * pulse(0.42, 0.08, 0.2));
    if (Math.abs(v - this.lit) > 0.003 || (!v && this.lit)) this.air({ flash: this.lit = v < 0.003 ? 0 : v }); this.boltK.value = s > 0.9 ? 0 : Math.min(1, pulse(0, 0.04, 0.17) + 0.4 * pulse(0.42, 0.05, 0.12)); this.bolt.visible = this.boltK.value > 0.02;
    for (const q of this.thunder) if ((q.t -= dt) <= 0) this.noise.thunder(q.k); this.thunder = this.thunder.filter(q => q.t > 0);
  }
  private strike(cam: THREE.Camera, far: number) {
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), a = Math.atan2(f.x, f.z) + (Math.random() - 0.5) * 1.3, x0 = cam.position.x + Math.sin(a) * far, z0 = cam.position.z + Math.cos(a) * far, rx = Math.cos(a), rz = -Math.sin(a), P = this.bolt.geometry.attributes.position as THREE.BufferAttribute, S = this.bolt.geometry.attributes.side as THREE.BufferAttribute; let n = 0;
    const run = (o: number, y: number, end: number, w: number, lean: number) => { while (y > end && n < 60) { const o2 = o + (Math.random() - 0.5) * 16 + lean, y2 = Math.max(end, y - 6 - Math.random() * 11), q = [[o - w, y, -1], [o + w, y, 1], [o2 - w, y2, -1], [o2 - w, y2, -1], [o + w, y, 1], [o2 + w, y2, 1]]; q.forEach(([s, h, e], i) => { P.setXYZ(n * 6 + i, x0 + rx * s, h, z0 + rz * s); S.setX(n * 6 + i, e); }); n++; if (w > 1 && Math.random() < 0.22) run(o2, y2, y2 - 25 - Math.random() * 45, w * 0.45, (Math.random() < 0.5 ? -1 : 1) * 6); o = o2; y = y2; } };
    run(0, 210 + far * 0.12, 0, far * 0.0034, (Math.random() - 0.5) * 4); this.bolt.geometry.setDrawRange(0, n * 6); P.needsUpdate = S.needsUpdate = true;
  }
  /** water thrown up behind wheels; says when to puff */
  spray(dt: number, v: number) { if (this.winter || waterUniforms.soaked.value < 0.4 || Math.abs(v) < 6) return false; this.wake += dt * Math.min(16, Math.abs(v)); if (this.wake < 1) return false; this.wake = 0; return true; }

  /** the game is left: the weather goes with it */
  stop() {
    this.kind = 'clear'; this.winter = false; this.falls = this.gloom = this.lit = this.bowT = 0; this.strength.value = this.bowK.value = this.boltK.value = 0; this.thunder = []; this.snow = 0.72; for (const m of this.group.children) m.visible = false;
    waterUniforms.rain.value = waterUniforms.soaked.value = waterUniforms.mist.value = 0; this.air({ gloom: 0, flash: 0, snow: 0.72 });
  }
}

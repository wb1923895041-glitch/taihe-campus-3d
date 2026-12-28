import * as THREE from 'three';
import { revive } from '../core/sound';
import { LIVE_LIGHT, type LivePass } from '../core/live';

/* Rings of light at places to go to, things to pick up, and the game's own sounds (made on the spot, no recordings). */
const BLEND = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = `varying vec2 q; varying vec3 vP; void main(){ q = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A four-cylinder engine's note: the firing harmonic and its double strong, the odd ones between weak (they come from cylinders
    that do not fire quite alike), the top rolled off; a sawtooth has every harmonic as loud as the last, and buzzes. */
function engineWave(c: BaseAudioContext) {
  const N = 24, re = new Float32Array(N), im = new Float32Array(N);
  for (let h = 1; h < N; h++) im[h] = (h % 2 === 0 ? 1 : 0.28) * (h === 2 || h === 4 ? 1.6 : 1) / Math.pow(h, 0.85);
  return c.createPeriodicWave(re, im);
}
export class Beacon {
  readonly group = new THREE.Group(); private tint = { value: new THREE.Color('#ffcf3f') };
  constructor(live: LivePass) {
    const u = { ...live.uniforms, tint: this.tint };
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: `${LIVE_LIGHT} uniform vec3 tint; varying vec2 q; varying vec3 vP; void main(){ float g = hidden(0.05), a = pow(1.0 - q.y, 2.2) * 0.62 * g * (0.86 + 0.14 * sin(time * 2.6)); gl_FragColor = vec4(tint * a, a * 0.55); }`, ...BLEND }));
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: `${LIVE_LIGHT} uniform vec3 tint; varying vec2 q; varying vec3 vP; void main(){ float r = length(vP.xz), a = (smoothstep(0.86, 0.95, r) * smoothstep(1.0, 0.98, r) * 0.9 + 0.12 * step(r, 0.95)) * hidden(0.12); if (a <= 0.0) discard; gl_FragColor = vec4(tint * a, a * 0.7); }`, ...BLEND }));
    wall.renderOrder = disc.renderOrder = 3; this.group.add(wall, disc); this.group.visible = false; live.scene.add(this.group);
  }
  at(x: number, y: number, z: number, r: number, tall = 2.2, color = '#ffcf3f') { this.group.visible = true; this.group.position.set(x, y, z); this.group.scale.set(r, tall, r); this.tint.value.set(color); }
  off() { this.group.visible = false; }
}

/** Detroit-style 3D expanding cyan holographic ground scan wave */
export class ScanWave {
  private mesh: THREE.Mesh; private uProg = { value: 2 }; private t = 9;
  constructor(live: LivePass) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms, prog: this.uProg }, vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform float prog; varying vec2 q; varying vec3 vP;
        void main(){
          float r = length(vP.xz); if (r > 1.0) discard;
          float lead = smoothstep(0.68, 0.97, r) * smoothstep(1.0, 0.982, r);
          float trail = smoothstep(0.32, 0.94, r) * (1.0 - smoothstep(0.95, 1.0, r)) * 0.28;
          vec2 g = abs(fract(vP.xz * 14.0) - 0.5); float grid = smoothstep(0.44, 0.49, max(g.x, g.y)) * trail * 1.4;
          float fade = (1.0 - prog) * (1.0 - prog * 0.35);
          float a = (lead * 0.95 + trail + grid) * fade * hidden(0.22);
          if (a <= 0.006) discard;
          vec3 col = mix(vec3(0.12, 0.78, 1.0), vec3(0.85, 0.98, 1.0), lead);
          gl_FragColor = vec4(col * a * 1.35, a * 0.72);
        }`, ...BLEND }));
    this.mesh.renderOrder = 4; this.mesh.visible = false; live.scene.add(this.mesh);
  }
  pulse(x: number, y: number, z: number) { this.t = 0; this.mesh.position.set(x, y + 0.09, z); this.mesh.scale.setScalar(1.5); this.uProg.value = 0; this.mesh.visible = true; }
  update(dt: number) { if (this.t > 1.9) { this.mesh.visible = false; return; } this.t += dt; const p = Math.min(1, this.t / 1.85), ease = 1 - (1 - p) ** 2.4; this.uProg.value = p; this.mesh.scale.setScalar(2 + ease * 78); }
  off() { this.t = 9; this.mesh.visible = false; }
}

/** a lost campus card or parcel, turning slowly above the ground */
export class Things {
  private list: THREE.Mesh[] = []; private maps: Record<string, THREE.Texture> = {};
  constructor(private live: LivePass) {}
  private face(kind: 'card' | 'mail' | 'paper' | 'tape') {
    if (this.maps[kind]) return this.maps[kind]; const c = document.createElement('canvas'); c.width = 256; c.height = 168; const g = c.getContext('2d')!;
    if (kind === 'card') { g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, 256, 168); g.fillStyle = '#1c3f95'; g.fillRect(0, 0, 256, 46); g.fillStyle = '#ffd86b'; g.font = '600 27px "Microsoft YaHei"'; g.textAlign = 'center'; g.fillText('校 园 卡', 128, 33); g.fillStyle = '#b9c2cf'; g.fillRect(18, 62, 68, 88); g.fillStyle = '#7f8b9b'; g.beginPath(); g.arc(52, 92, 17, 0, 7); g.fill(); g.fillRect(28, 116, 48, 34); g.fillStyle = '#8a93a3'; for (const [y, w] of [[72, 120], [98, 96], [124, 110]]) g.fillRect(106, y, w, 11); }
    else if (kind === 'paper') { g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, 256, 168); g.fillStyle = '#c0392b'; g.font = '700 34px sans-serif'; g.fillText('98', 200, 40); g.fillStyle = '#8a93a3'; for (let i = 0; i < 8; i++) g.fillRect(18, 26 + i * 17, i < 2 ? 150 : 220 - i % 3 * 34, 6); }
    else if (kind === 'tape') { g.fillStyle = '#252830'; g.fillRect(0, 0, 256, 168); g.fillStyle = '#f4ebd4'; g.fillRect(18, 16, 220, 96); g.fillStyle = '#c84b31'; g.fillRect(18, 16, 220, 26); g.fillStyle = '#fff8e7'; g.font = '700 18px "Microsoft YaHei"'; g.textAlign = 'center'; g.fillText('太和之声 · 98.7', 128, 35); g.fillStyle = '#2b2e35'; g.fillRect(58, 56, 140, 40); g.fillStyle = '#f5f5f0'; for (const x of [90, 166]) { g.beginPath(); g.arc(x, 76, 15, 0, 7); g.fill(); g.fillStyle = '#2b2e35'; g.beginPath(); g.arc(x, 76, 6, 0, 7); g.fill(); g.fillStyle = '#f5f5f0'; } g.fillStyle = '#3d424d'; g.fillRect(48, 126, 160, 28); }
    else { g.fillStyle = '#b98a55'; g.fillRect(0, 0, 256, 168); g.fillStyle = '#d9b27a'; g.fillRect(108, 0, 40, 168); g.fillStyle = '#fff'; g.fillRect(20, 96, 74, 52); g.fillStyle = '#333'; for (let i = 0; i < 9; i++) g.fillRect(27 + i * 7, 104, 2 + i % 3, 26); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return (this.maps[kind] = t);
  }
  put(x: number, y: number, z: number, kind: 'card' | 'mail' | 'paper' | 'tape' = 'card') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.41), new THREE.ShaderMaterial({ uniforms: { ...this.live.uniforms, face: { value: this.face(kind) } }, vertexShader: VERT, fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; varying vec3 vP; void main(){ float g = hidden(0.05); if (g <= 0.0) discard; vec2 e = min(q, 1.0 - q); vec3 c = texture2D(face, vec2(gl_FrontFacing ? q.x : 1.0 - q.x, q.y)).rgb; c = mix(vec3(1.0, 0.85, 0.35), c, step(0.022, min(e.x * 1.5, e.y))); gl_FragColor = vec4(c * g, g); }`, ...BLEND, depthWrite: true }));
    m.position.set(x, y + 1.05, z); m.userData.y = y + 1.05; m.renderOrder = 3; this.live.scene.add(m); this.list.push(m); return m;
  }
  /** the transmitter of the campus radio, as tall as a man: it stands with its back to a wall and glows */
  rack(x: number, y: number, z: number, yaw: number) {
    if (!this.maps.rack) { const c = document.createElement('canvas'); c.width = 256; c.height = 640; const g = c.getContext('2d')!; g.fillStyle = '#23272c'; g.fillRect(0, 0, 256, 640); g.strokeStyle = '#4b535c'; g.lineWidth = 5; g.strokeRect(8, 8, 240, 624);
      for (let k = 0; k < 2; k++) { const u = 72 + k * 112; g.fillStyle = '#ffdc9a'; g.beginPath(); g.arc(u, 96, 42, 0, 7); g.fill(); g.strokeStyle = '#3a2a12'; g.lineWidth = 4; g.beginPath(); g.arc(u, 104, 28, 3.6, 5.8); g.stroke(); g.beginPath(); g.moveTo(u, 112); g.lineTo(u + 20 - k * 32, 74); g.stroke(); }
      g.fillStyle = '#ffb347'; g.fillRect(28, 164, 200, 40); g.fillStyle = '#4a2d08'; for (let i = 0; i < 17; i++) g.fillRect(36 + i * 11.5, 168, 2, i % 4 ? 12 : 22); g.fillStyle = '#ff2d1c'; g.fillRect(142, 162, 5, 44); g.beginPath(); g.arc(56, 244, 15, 0, 7); g.fill(); g.fillStyle = '#8c949d'; for (const u of [112, 158, 204]) { g.beginPath(); g.arc(u, 244, 16, 0, 7); g.fill(); }
      for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#15181b' : '#30363c'; g.fillRect(28, 300 + i * 22, 200, 12); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; this.maps.rack = t; }
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.55, 0.42).translate(0, 0.775, 0), new THREE.ShaderMaterial({ uniforms: { ...this.live.uniforms, face: { value: this.maps.rack } }, vertexShader: `varying vec2 q; varying float front; void main(){ q = uv; front = normal.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; varying float front; void main(){ float g = hidden(0.05); if (g <= 0.0) discard; vec3 c = front > 0.5 ? texture2D(face, q).rgb : vec3(0.10, 0.115, 0.13); float lamp = step(0.62, c.r) * step(c.b, 0.65); c = c * mix(0.55, 1.0 + 0.12 * sin(time * 5.0), lamp); gl_FragColor = vec4(c * g, g); }`, ...BLEND, depthWrite: true }));
    m.position.set(x, y, z); m.rotation.y = yaw; m.userData.still = true; m.renderOrder = 3; this.live.scene.add(m); this.list.push(m); return m;
  }
  take(m: THREE.Mesh) { this.live.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.list.splice(this.list.indexOf(m), 1); }
  clear() { for (const m of [...this.list]) this.take(m); }
  update(t: number) { for (const m of this.list) { if (m.userData.still) continue; m.rotation.y = t * 1.7; m.position.y = m.userData.y + Math.sin(t * 2.1 + m.position.x) * 0.07; } }
}

export const RADIO_NAMES = ['电台关闭', 'Lo-Fi 校园', 'Synthwave 霓虹', '怀旧校园'] as const;

export class Noises {
  private c: AudioContext | null = null; private hum!: OscillatorNode; private hum2!: OscillatorNode; private humG!: GainNode; private humF!: BiquadFilterNode; private road!: GainNode; private out!: GainNode; on = true; private active = false;
  private jet: { g: GainNode; f: BiquadFilterNode } | null = null;
  radio = 0; private radioT = 0; private radioStep = 0; private radioOn = false;
  get radioName() { return RADIO_NAMES[this.radio] ?? RADIO_NAMES[0]; }
  setRadio(ch: number) { this.radio = ((ch % RADIO_NAMES.length) + RADIO_NAMES.length) % RADIO_NAMES.length; this.radioStep = 0; this.radioT = 0; return this.radio; }
  cycleRadio() { return this.setRadio(this.radio + 1); }
  /** after a click only */
  start() {
    this.active = true;
    if (this.c) { if (this.on) this.wake(); return; } const c = this.c = new AudioContext(); this.out = c.createGain(); this.out.gain.value = 0.5; this.out.connect(c.destination);
    this.humG = c.createGain(); this.humG.gain.value = 0; this.humF = c.createBiquadFilter(); this.humF.type = 'lowpass'; this.humF.frequency.value = 300; this.hum = c.createOscillator(); this.hum.setPeriodicWave(engineWave(c)); this.hum2 = c.createOscillator(); this.hum2.type = 'triangle'; this.hum.connect(this.humF); this.hum2.connect(this.humF); this.humF.connect(this.humG).connect(this.out); this.hum.start(); this.hum2.start();
    const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let v = 0; for (let i = 0; i < n; i++) d[i] = (v = v * 0.96 + (Math.random() * 2 - 1) * 0.1); const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.road = c.createGain(); this.road.gain.value = 0; s.connect(this.road).connect(this.out); s.start();
    revive(c, () => this.active && this.on); // telephones only let sound start, or start again, from a touch
  }
  private wake() { void this.c?.resume().catch(() => {}); }
  /** kind: null on foot; push 0–1 */
  slow = 1;
  drive(kind: 'car' | 'bike' | null, speed: number, push: number, sport = false, bus = false) {
    const c = this.c; if (!c) return; const t = c.currentTime, set = (p: AudioParam, v: number) => p.setTargetAtTime(this.on ? v : 0, t, 0.08), s = Math.abs(speed);
    const pitch = sport ? 1.32 : bus ? 0.68 : 1;
    let f = kind === 'car' ? (46 + (s % 7.5) * 9 + s * 2.2 + push * 10) * pitch : 150 + s * 62;
    f *= 0.5 + 0.5 * this.slow; /* slow motion lowers the pitch */ this.hum.frequency.setTargetAtTime(f, t, 0.07); this.hum2.frequency.setTargetAtTime(f * (kind === 'car' ? (sport ? 1.5 : 0.5) : 2.01), t, 0.07);
    this.humF.frequency.setTargetAtTime(kind === 'car' ? (210 + push * 420 + s * 14) * (sport ? 1.3 : 1) : 900, t, 0.1);
    set(this.humG.gain, kind === 'car' ? 0.16 + push * 0.12 : kind === 'bike' ? Math.min(0.035, s * 0.006) + push * 0.012 : 0); set(this.road.gain, kind ? Math.min(0.9, s * 0.05) : 0);
  }
  /** continuous nitro afterburner roar */
  nitro(on: boolean) {
    const c = this.c; if (!c) return;
    if (!this.jet) {
      if (!on) return;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.static(c); s.loop = true; f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 1.4; g.gain.value = 0;
      s.connect(f).connect(g).connect(this.out); s.start(); this.jet = { g, f };
    }
    this.jet.g.gain.setTargetAtTime(this.on && on ? 0.42 : 0, c.currentTime, 0.06);
    this.jet.f.frequency.setTargetAtTime(on ? 680 : 320, c.currentTime, 0.08);
  }
  private note(f: number, at: number, len: number, g = 0.16, type: OscillatorType = 'triangle') { const c = this.c; if (!c || !this.on) return; const o = c.createOscillator(), a = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0006, t + len); o.connect(a).connect(this.out); o.start(t); o.stop(t + len + 0.05); }
  ping() { this.note(988, 0, 0.18); this.note(1319, 0.07, 0.3); }
  pass() { [523, 659, 784, 1047].forEach((f, i) => { this.note(f, i * 0.13, i === 3 ? 1.1 : 0.34, 0.17); this.note(f / 2, i * 0.13, 0.4, 0.09); }); }
  fail() { [392, 330, 262].forEach((f, i) => this.note(f, i * 0.2, 0.5, 0.15)); }
  bell() { for (let i = 0; i < 3; i++) for (const f of [880, 1108.7, 1318.5]) this.note(f, i * 0.42, 0.9, 0.08, 'sine'); }
  /** a silly croaking laugh */
  giggle() { for (let i = 0; i < 9; i++) { const f = 300 - i * 9 + (i % 3) * 26; this.note(f, 0.5 + i * 0.17, 0.12, 0.05, 'sawtooth'); this.note(f * 2.02, 0.5 + i * 0.17, 0.09, 0.05, 'triangle'); } }
  horn(car: boolean, bus = false) {
    const freqs = bus ? [196, 247] : car ? [415, 523] : [1900, 2210];
    for (const f of freqs) this.note(f, 0, bus ? 0.55 : car ? 0.4 : 0.22, bus ? 0.16 : car ? 0.12 : 0.07, car || bus ? 'sawtooth' : 'sine');
  }
  bump(k: number) { const c = this.c; if (!c || !this.on) return; const o = c.createOscillator(), a = c.createGain(), t = c.currentTime; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18); a.gain.setValueAtTime(Math.min(0.6, 0.12 + k * 0.05), t); a.gain.exponentialRampToValueAtTime(0.001, t + 0.24); o.connect(a).connect(this.out); o.start(t); o.stop(t + 0.3); }
  /** pneumatic air cannon blast */
  cannon() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), a = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.26);
    a.gain.setValueAtTime(0.45, t); a.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(a).connect(this.out); o.start(t); o.stop(t + 0.32);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.static(c); f.type = 'bandpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(280, t + 0.32); f.Q.value = 1.1;
    g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 0.36);
  }
  /** bouncy spring pad launch */
  boing() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), a = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(640, t + 0.22); o.frequency.exponentialRampToValueAtTime(420, t + 0.36);
    a.gain.setValueAtTime(0.28, t); a.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(a).connect(this.out); o.start(t); o.stop(t + 0.42);
  }
  /** paint / water balloon splat */
  splat() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.static(c); f.type = 'bandpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(420, t + 0.14); f.Q.value = 1.5;
    g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 0.18);
    this.note(260, 0, 0.09, 0.14, 'sine');
  }
  /** firework rocket whistle & sky crackle */
  firework(stage: 'launch' | 'burst') {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    if (stage === 'launch') {
      const o = c.createOscillator(), a = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(620, t); o.frequency.exponentialRampToValueAtTime(2150, t + 0.65);
      a.gain.setValueAtTime(0.001, t); a.gain.linearRampToValueAtTime(0.11, t + 0.08); a.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(a).connect(this.out); o.start(t); o.stop(t + 0.74);
    } else {
      this.bump(11);
      for (let i = 0; i < 8; i++) {
        const at = 0.02 + Math.random() * 0.36;
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = this.static(c); f.type = 'highpass'; f.frequency.value = 2200 + Math.random() * 2400;
        g.gain.setValueAtTime(0.22, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.09);
        s.connect(f).connect(g).connect(this.out); s.start(t + at); s.stop(t + at + 0.11);
      }
      [1047, 1319, 1568].forEach((f, i) => this.note(f, 0.03 + i * 0.04, 0.28, 0.06, 'sine'));
    }
  }
  /** vehicle quick repair chime */
  repair() {
    this.note(440, 0, 0.08, 0.12, 'square'); this.note(587, 0.07, 0.08, 0.12, 'square');
    this.note(880, 0.16, 0.24, 0.13, 'triangle'); this.note(1175, 0.24, 0.32, 0.14, 'triangle');
  }
  /** somebody is close behind: a soft double thump, higher the closer he is */
  /** the pulse under a pursuit: n counts the beats, k is how close it is */
  pulse(n: number, k: number) { const b = n % 16; this.note([55, 55, 82.4, 55, 55, 65.4, 55, 49][b % 8] * (b > 11 ? 1.189 : 1), 0, 0.2, 0.1 + 0.09 * k, 'sawtooth'); if (b % 4 === 0) this.note(46, 0, 0.16, 0.24, 'sine'); if (k > 0.7 && b % 2) this.note(b % 4 === 1 ? 659 : 784, 0, 0.07, 0.03, 'square'); }
  heart(k: number) { this.note(58 + 14 * k, 0, 0.12, 0.2 + 0.2 * k, 'sine'); this.note(50 + 12 * k, 0.17, 0.14, 0.14 + 0.16 * k, 'sine'); }
  /** crumpled paper thrown a few metres */
  paper() { for (let i = 0; i < 5; i++) this.note(1700 + Math.random() * 2600, i * 0.03, 0.035, 0.03, 'square'); }
  /** patrol alert whistle (gentle two-tone) */
  whistle() { this.note(2150, 0, 0.14, 0.08, 'sine'); this.note(2480, 0.16, 0.18, 0.08, 'sine'); }
  /** escalating combo chime (mult 1..5) */
  combo(mult: number) {
    const base = 523 * Math.pow(1.12, Math.min(5, Math.max(1, mult)) - 1);
    this.note(base, 0, 0.14, 0.13, 'triangle');
    this.note(base * 1.25, 0.05, 0.22, 0.14, 'triangle');
    if (mult >= 3) this.note(base * 1.5, 0.1, 0.28, 0.12, 'sine');
  }
  /** one step higher with every thing that falls or every hit in a row: five tones to the octave, never a wrong one */
  climb(n: number) { const k = Math.max(0, Math.min(24, Math.round(n))); this.note(330 * 2 ** (Math.floor(k / 5) + [0, 2, 4, 7, 9][k % 5] / 12), 0, 0.22, 0.10); }
  /** the last seconds */
  tick() { this.note(1480, 0, 0.05, 0.10, 'square'); }
  /** crisp wind whoosh for high-speed near-miss past traffic */
  nearMiss() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.static(c); f.type = 'bandpass'; f.Q.value = 2.2;
    f.frequency.setValueAtTime(1650, t); f.frequency.exponentialRampToValueAtTime(340, t + 0.24);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 0.28);
    this.note(880, 0.02, 0.11, 0.07, 'sine');
  }
  /** focus slow-motion enter / exit bass sweep */
  slowMo(on: boolean) {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(on ? 240 : 72, t);
    o.frequency.exponentialRampToValueAtTime(on ? 58 : 220, t + 0.26);
    g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.3);
  }
  /** upgrade / achievement unlock arpeggio */
  unlock() { [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => this.note(f, i * 0.075, 0.38, 0.13, 'triangle')); }
  /** procedural 4-channel car radio sequencer (called each frame while driving) */
  updateRadio(dt: number, inCar: boolean) {
    this.radioOn = inCar && this.radio > 0 && this.on && !!this.c;
    if (!this.radioOn) return;
    const stepLen = this.radio === 1 ? 0.365 : this.radio === 2 ? 0.268 : 0.312;
    this.radioT += dt;
    if (this.radioT < stepLen) return;
    this.radioT -= stepLen;
    const s = this.radioStep++ % 16;
    const bar = Math.floor(s / 4);
    if (this.radio === 1) {
      // Lo-Fi Campus: warm Rhodes-like chords + mellow bass
      const chords = [[349.2, 440, 523.3, 659.3], [329.6, 392, 493.9, 587.3], [293.7, 349.2, 440, 523.3], [261.6, 329.6, 392, 493.9]];
      const bass = [174.6, 164.8, 146.8, 130.8];
      if (s % 4 === 0) { for (const f of chords[bar]) this.note(f, 0, 1.25, 0.024, 'sine'); this.note(bass[bar], 0, 0.9, 0.048, 'triangle'); }
      if (s % 2 === 1) this.note(chords[bar][(s + bar) % 4] * 2, 0, 0.24, 0.014, 'triangle');
    } else if (this.radio === 2) {
      // Synthwave Neon: pulsing bass + retro arpeggio
      const roots = [110, 87.3, 130.8, 98];
      const arps = [[440, 523.3, 659.3, 880], [349.2, 440, 523.3, 698.5], [523.3, 659.3, 784, 1046.5], [392, 493.9, 587.3, 784]];
      this.note(roots[bar] * (s % 2 ? 2 : 1), 0, 0.22, 0.036, 'sawtooth');
      this.note(arps[bar][s % 4], 0, 0.24, 0.022, 'triangle');
      if (s % 4 === 0) this.bump(1.4);
    } else if (this.radio === 3) {
      // Campus Nostalgia: pentatonic plucked arpeggio
      const prog = [[261.6, 329.6, 392, 523.3], [196, 246.9, 293.7, 392], [220, 261.6, 329.6, 440], [174.6, 220, 261.6, 349.2]];
      const n = prog[bar][s % 4];
      this.note(n, 0, 0.55, 0.036, 'triangle');
      if (s % 2 === 0) this.note(n * 2, 0.01, 0.35, 0.015, 'sine');
    }
  }
  private hiss: AudioBuffer | null = null; private rub: { g: GainNode; f: BiquadFilterNode } | null = null;
  private static(c: AudioContext) { if (!this.hiss) { const n = c.sampleRate, b = this.hiss = c.createBuffer(1, n, n), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; } return this.hiss; }
  /** something breaks; k: how hard, 0 to 1 */
  crash(what: 'metal' | 'glass' | 'wood' | 'stone', k: number) {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime, burst = (type: BiquadFilterType, f: number, q: number, g: number, at: number, len: number) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.static(c); s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; a.gain.setValueAtTime(0.0001, t + at); a.gain.exponentialRampToValueAtTime(Math.max(0.001, g * k), t + at + 0.004); a.gain.exponentialRampToValueAtTime(0.0005, t + at + len); s.connect(b).connect(a).connect(this.out); s.start(t + at, Math.random() * 0.8); s.stop(t + at + len + 0.03); };
    if (what === 'glass') { burst('highpass', 3800, 0.7, 0.4, 0, 0.2); for (let i = 0; i < 12; i++) { const at = 0.03 + Math.random() * 0.55; this.note(2600 + Math.random() * 4200, at, 0.09 + Math.random() * 0.12, 0.045 * k, 'sine'); burst('bandpass', 5200 + Math.random() * 3000, 5, 0.16, at, 0.05); } }
    if (what === 'metal') { this.bump(3 + k * 9); burst('lowpass', 900, 0.8, 0.8, 0, 0.3); burst('bandpass', 2300, 1.2, 0.35, 0, 0.2); for (const f of [311, 743, 1187]) this.note(f * (0.92 + Math.random() * 0.16), 0, 0.32 + k * 0.25, 0.05 * k, 'square'); }
    if (what === 'wood') { this.bump(3 + k * 5); for (let i = 0; i < 4; i++) burst('bandpass', 700 + Math.random() * 900, 2.5, 0.7, i * 0.035 + Math.random() * 0.02, 0.07); }
    if (what === 'stone') { this.bump(4 + k * 8); burst('lowpass', 420, 0.7, 1.1, 0, 0.55); for (let i = 0; i < 9; i++) burst('bandpass', 380 + Math.random() * 900, 1.6, 0.4, 0.08 + Math.random() * 0.8 * k, 0.09); }
  }
  /** a camera */
  shutter() { const c = this.c; if (!c || !this.on) return; for (const [at, f] of [[0, 3200], [0.07, 2100]]) { const t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.static(c); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.2; a.gain.setValueAtTime(0.5, t); a.gain.exponentialRampToValueAtTime(0.001, t + 0.045); s.connect(b).connect(a).connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + 0.06); } }
  /** a balloon */
  pop() { this.splat(); this.note(720, 0, 0.05, 0.2, 'square'); this.note(1180 + Math.random() * 300, 0.03, 0.12, 0.10); }
  /** a clap, then a long roll; k: how near */
  thunder(k: number) {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.static(c); s.loop = true; f.type = 'lowpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(260 + 900 * k, t); f.frequency.exponentialRampToValueAtTime(75, t + 1.6);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(1.3 * k, t + 0.05 + 0.25 * (1 - k)); let at = t + 0.3; for (let i = 0; i < 7; i++) { at += 0.22 + Math.random() * 0.3; a.gain.linearRampToValueAtTime(k * (0.25 + Math.random() * 0.6) * (1 - i / 8), at); } a.gain.exponentialRampToValueAtTime(0.0005, at + 1.4);
    s.connect(f).connect(a).connect(this.out); s.start(t, Math.random() * 0.8); s.stop(at + 1.5);
  }
  /** tyres sliding, 0 to 1 */
  skid(k: number) {
    const c = this.c; if (!c) return; if (!this.rub) { if (k <= 0) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.static(c); s.loop = true; f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 7; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(); this.rub = { g, f }; }
    this.rub.g.gain.setTargetAtTime(this.on ? k * 0.7 : 0, c.currentTime, 0.05); this.rub.f.frequency.setTargetAtTime(820 + k * 420, c.currentTime, 0.08);
  }
  /** for sounds that come from a place, see roar.ts */
  get audio() { return this.c ? { c: this.c, out: this.out, noise: this.static(this.c), on: this.on && this.active } : null; }
  /** somebody speaks: a few soft syllables at the height of his voice, not words */
  murmur(f: number, n: number, far = false) { for (let i = 0; i < n; i++) { const p = f * (0.9 + Math.random() * 0.26), at = i * 0.115 + Math.random() * 0.03; this.note(p, at, 0.1, far ? 0.03 : 0.045, 'triangle'); this.note(p * (2.4 + Math.random()), at, 0.07, far ? 0.016 : 0.012, 'sine'); } }
  /** a telephone */
  ringing() { for (const at of [0, 0.5]) for (let i = 0; i < 5; i++) this.note(i % 2 ? 1175 : 1480, at + i * 0.07, 0.08, 0.06, 'sine'); }
  /** brief retro FM static crackle & cassette click */
  staticPop() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.static(c); f.type = 'bandpass'; f.frequency.setValueAtTime(1650, t); f.frequency.exponentialRampToValueAtTime(920, t + 0.14); f.Q.value = 2.6;
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + 0.18);
    this.note(820, 0, 0.04, 0.025, 'sine');
  }
  private rotNode: { g: GainNode; lfo: OscillatorNode; osc: OscillatorNode } | null = null;
  private windNode: { g: GainNode; f: BiquadFilterNode } | null = null;
  /** continuous helicopter rotor thump (level 0..1, speed 0..1) */
  rotor(level: number, speed = 0.6) {
    const c = this.c; if (!c) return;
    if (!this.rotNode) {
      if (level <= 0.01) return;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), mod = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      const osc = c.createOscillator(), og = c.createGain();
      s.buffer = this.static(c); s.loop = true; f.type = 'lowpass'; f.frequency.value = 180;
      lfo.type = 'sine'; lfo.frequency.value = 11; lg.gain.value = 0.45; mod.gain.value = 0.55;
      lfo.connect(lg).connect(mod.gain);
      osc.type = 'sawtooth'; osc.frequency.value = 62; og.gain.value = 0.06;
      g.gain.value = 0;
      s.connect(f).connect(mod).connect(g).connect(this.out);
      osc.connect(og).connect(g);
      s.start(); lfo.start(); osc.start();
      this.rotNode = { g, lfo, osc };
    }
    const t = c.currentTime;
    this.rotNode.g.gain.setTargetAtTime(this.on ? level * 0.34 : 0, t, 0.08);
    this.rotNode.lfo.frequency.setTargetAtTime(6 + speed * 11, t, 0.08);
    this.rotNode.osc.frequency.setTargetAtTime(48 + speed * 42, t, 0.08);
  }
  /** rushing high-altitude air wind for skydiving / wingsuit / fast flight */
  wind(level: number) {
    const c = this.c; if (!c) return;
    if (!this.windNode) {
      if (level <= 0.01) return;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.static(c); s.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 1.4; g.gain.value = 0;
      s.connect(f).connect(g).connect(this.out); s.start();
      this.windNode = { g, f };
    }
    const t = c.currentTime;
    this.windNode.g.gain.setTargetAtTime(this.on ? level * 0.28 : 0, t, 0.08);
    this.windNode.f.frequency.setTargetAtTime(280 + level * 680, t, 0.08);
  }
  /** parachute / wingsuit deploy snap */
  chute() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.static(c); f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(240, t + 0.32);
    g.gain.setValueAtTime(0.01, t); g.gain.linearRampToValueAtTime(0.45, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 0.38);
    this.bump(5);
  }
  /** shimmering golden sky ring chime */
  ring() { [587.3, 880, 1174.7, 1760].forEach((f, i) => this.note(f, i * 0.05, 0.34, 0.13, 'triangle')); }
  /** a deep, soft thump between two pictures */
  thump() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; const f0 = 96;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.26);
    g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.3);
  }
  private jetNode: { all: GainNode; roarF: BiquadFilterNode; roar: GainNode; rumble: GainNode; crack: GainNode; whine: OscillatorNode[]; whineF: BiquadFilterNode; wg: GainNode; fan: OscillatorNode; fanF: BiquadFilterNode; fg: GainNode } | null = null;
  /** Twin turbofans heard from the cockpit. The roar is broad noise whose top opens with the spool, under it a rumble felt more than
      heard; the compressors whine as two tones a hair apart, so they beat as two engines do; the fan buzzes at its blade rate; with
      the afterburner lit the rumble deepens and the flame crackles. All of it through the canopy, which takes the top off.
      level 0..1, afterburner 0..1 */
  jetEngine(level: number, afterburner = 0) {
    const c = this.c; if (!c) return;
    if (!this.jetNode) {
      if (level <= 0.01) return;
      const sr = c.sampleRate, n = sr * 3, noise = c.createBuffer(2, n, sr); // three seconds, each ear its own: one second looped is heard to repeat
      for (let k = 0; k < 2; k++) { const d = noise.getChannelData(k); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
      const cr = c.createBuffer(1, sr * 2, sr), cd = cr.getChannelData(0); // the flame: short sharp bursts at random, some 40 a second
      for (let at = 0; at < cd.length;) { const len = Math.floor(sr * (0.002 + Math.random() * 0.005)), amp = 0.3 + Math.random() * 0.7; for (let i = 0; i < len && at + i < cd.length; i++) cd[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (len * 0.35)); at += 1 + Math.floor(sr * -Math.log(1 - Math.random()) / 40); }
      const loop = (buf: AudioBuffer) => { const x = c.createBufferSource(); x.buffer = buf; x.loop = true; x.start(0, Math.random() * buf.duration); return x; };
      const filt = (type: BiquadFilterType, f: number, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
      const gain = (v = 0) => { const x = c.createGain(); x.gain.value = v; return x; };
      const all = gain(), canopy = filt('lowpass', 5200, 0.5); all.connect(canopy).connect(this.out);
      const roarF = filt('lowpass', 800, 0.5), roar = gain(); loop(noise).connect(roarF).connect(roar).connect(all);
      const rumble = gain(); loop(noise).connect(filt('lowpass', 110, 0.6)).connect(rumble).connect(all);
      const crack = gain(); loop(cr).connect(filt('bandpass', 1300, 0.8)).connect(crack).connect(all);
      const whineF = filt('bandpass', 3000, 5), wg = gain(); whineF.connect(wg).connect(all);
      const whine = [0, 1].map(k => { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 3000 * (1 + k * 0.006); o.connect(whineF); o.start(); return o; });
      const fan = c.createOscillator(), fanF = filt('bandpass', 400, 3), fg = gain(); fan.type = 'sawtooth'; fan.frequency.value = 400; fan.connect(fanF).connect(fg).connect(all); fan.start();
      this.jetNode = { all, roarF, roar, rumble, crack, whine, whineF, wg, fan, fanF, fg };
    }
    const t = c.currentTime, j = this.jetNode, on = this.on && level > 0.01, to = (p: AudioParam, v: number, k = 0.12) => p.setTargetAtTime(v, t, k);
    const spool = THREE.MathUtils.clamp((level - 0.2) / 0.8, 0, 1), ab = THREE.MathUtils.clamp(afterburner, 0, 1);
    to(j.all.gain, on ? 1 : 0, 0.08);
    to(j.roar.gain, 0.10 + 0.22 * spool + 0.16 * ab); to(j.roarF.frequency, 520 + 2300 * spool * spool + 1400 * ab, 0.25); // a turbine spools up slowly: the sound follows over a quarter second
    to(j.rumble.gain, 0.20 + 0.45 * spool + 0.9 * ab, 0.2); to(j.crack.gain, 0.22 * ab * ab, 0.1);
    const n2 = 2400 + 3400 * spool; j.whine.forEach((o, k) => to(o.frequency, n2 * (1 + k * 0.006), 0.3)); to(j.whineF.frequency, n2, 0.3); to(j.wg.gain, 0.012 + 0.020 * spool * (1 - 0.5 * ab));
    const fanHz = 160 + 620 * spool; to(j.fan.frequency, fanHz, 0.35); to(j.fanF.frequency, fanHz * 2, 0.35); to(j.fg.gain, 0.016 + 0.018 * spool);
  }
  /** supersonic Mach 1.0 shockwave sonic boom */
  sonicBoom() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.45);
    g.gain.setValueAtTime(0.52, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.52);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), sg = c.createGain();
    s.buffer = this.static(c); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.55);
    sg.gain.setValueAtTime(0.65, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    s.connect(f).connect(sg).connect(this.out); s.start(t); s.stop(t + 0.62);
  }
  /** crisp countermeasure decoy flare burst */
  flarePop() {
    const c = this.c; if (!c || !this.on) return;
    for (let i = 0; i < 3; i++) {
      const t = c.currentTime + i * 0.075, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.static(c); f.type = 'bandpass'; f.frequency.value = 1400 + i * 280; f.Q.value = 2.0;
      g.gain.setValueAtTime(0.24, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 0.4); s.stop(t + 0.1);
    }
  }
  stop() { this.active = false; this.drive(null, 0, 0); this.nitro(false); this.skid(0); this.rotor(0); this.wind(0); this.jetEngine(0); void this.c?.suspend().catch(() => {}); }
  /** GTA-style police interceptor wail/yelp siren pulse */
  sirenPulse(stars: number, level: number) {
    const c = this.c; if (!c || !this.on || level <= 0.05) return; const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sawtooth';
    const lo = 640 + stars * 30, hi = 1120 + stars * 55, dur = Math.max(0.28, 0.56 - stars * 0.05);
    o.frequency.setValueAtTime(lo, t);
    o.frequency.linearRampToValueAtTime(hi, t + dur * 0.5);
    o.frequency.linearRampToValueAtTime(lo, t + dur);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1.6;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.095 * level, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  }
  /** crisp twin exhaust backfire pop on high-RPM upshift or lift-off */
  backfire() {
    const c = this.c; if (!c || !this.on) return;
    for (const at of [0, 0.075]) {
      const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.static(c); f.type = 'bandpass'; f.frequency.value = 420 + Math.random() * 240; f.Q.value = 1.4;
      g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 0.4); s.stop(t + 0.065);
    }
  }
  /** neon boost pad sonic surge */
  boostPad() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(980, t + 0.36);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.42);
    this.bump(5);
  }
  /** the hook and its line go out */
  chuteOpen() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.static(c); f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(240, t + 0.32);
    g.gain.setValueAtTime(0.01, t); g.gain.linearRampToValueAtTime(0.45, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 0.38);
    this.bump(5);
  }
  /** Detroit-style cybernetic mind-palace scan pulse */
  scan() {
    const c = this.c; if (!c || !this.on) return; const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(340, t); o.frequency.exponentialRampToValueAtTime(1180, t + 0.32);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.14, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.68);
    this.note(1318.5, 0.08, 0.42, 0.09, 'sine');
    this.note(1760, 0.16, 0.48, 0.07, 'sine');
  }
  /** crisp geometric chime when a choice shifts trust or unlocks a flowchart branch */
  impact(up = true) {
    if (up) { this.note(587.3, 0, 0.24, 0.12, 'triangle'); this.note(880, 0.07, 0.36, 0.13, 'sine'); this.note(1174.7, 0.14, 0.55, 0.10, 'sine'); }
    else { this.note(440, 0, 0.26, 0.11, 'triangle'); this.note(349.2, 0.09, 0.42, 0.11, 'sine'); }
  }
}

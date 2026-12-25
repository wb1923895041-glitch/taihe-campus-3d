import * as THREE from 'three';
import { revive } from '../core/sound';
import { LIVE_LIGHT, type LivePass } from '../core/live';

/* Rings of light at places to go to, things to pick up, and the game's own sounds (made on the spot, no recordings). */
const BLEND = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = `varying vec2 q; varying vec3 vP; void main(){ q = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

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

/** a lost campus card or parcel, turning slowly above the ground */
export class Things {
  private list: THREE.Mesh[] = []; private maps: Record<string, THREE.Texture> = {};
  constructor(private live: LivePass) {}
  private face(kind: 'card' | 'mail') {
    if (this.maps[kind]) return this.maps[kind]; const c = document.createElement('canvas'); c.width = 256; c.height = 168; const g = c.getContext('2d')!;
    if (kind === 'card') { g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, 256, 168); g.fillStyle = '#1c3f95'; g.fillRect(0, 0, 256, 46); g.fillStyle = '#ffd86b'; g.font = '600 27px "Microsoft YaHei"'; g.textAlign = 'center'; g.fillText('校 园 卡', 128, 33); g.fillStyle = '#b9c2cf'; g.fillRect(18, 62, 68, 88); g.fillStyle = '#7f8b9b'; g.beginPath(); g.arc(52, 92, 17, 0, 7); g.fill(); g.fillRect(28, 116, 48, 34); g.fillStyle = '#8a93a3'; for (const [y, w] of [[72, 120], [98, 96], [124, 110]]) g.fillRect(106, y, w, 11); }
    else { g.fillStyle = '#b98a55'; g.fillRect(0, 0, 256, 168); g.fillStyle = '#d9b27a'; g.fillRect(108, 0, 40, 168); g.fillStyle = '#fff'; g.fillRect(20, 96, 74, 52); g.fillStyle = '#333'; for (let i = 0; i < 9; i++) g.fillRect(27 + i * 7, 104, 2 + i % 3, 26); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return (this.maps[kind] = t);
  }
  put(x: number, y: number, z: number, kind: 'card' | 'mail' = 'card') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.41), new THREE.ShaderMaterial({ uniforms: { ...this.live.uniforms, face: { value: this.face(kind) } }, vertexShader: VERT, fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; varying vec3 vP; void main(){ float g = hidden(0.05); if (g <= 0.0) discard; vec2 e = min(q, 1.0 - q); vec3 c = texture2D(face, vec2(gl_FrontFacing ? q.x : 1.0 - q.x, q.y)).rgb; c = mix(vec3(1.0, 0.85, 0.35), c, step(0.022, min(e.x * 1.5, e.y))); gl_FragColor = vec4(c * g, g); }`, ...BLEND, depthWrite: true }));
    m.position.set(x, y + 1.05, z); m.userData.y = y + 1.05; m.renderOrder = 3; this.live.scene.add(m); this.list.push(m); return m;
  }
  take(m: THREE.Mesh) { this.live.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.list.splice(this.list.indexOf(m), 1); }
  clear() { for (const m of [...this.list]) this.take(m); }
  update(t: number) { for (const m of this.list) { m.rotation.y = t * 1.7; m.position.y = m.userData.y + Math.sin(t * 2.1 + m.position.x) * 0.07; } }
}

export class Noises {
  private c: AudioContext | null = null; private hum!: OscillatorNode; private hum2!: OscillatorNode; private humG!: GainNode; private humF!: BiquadFilterNode; private road!: GainNode; private out!: GainNode; on = true;
  /** after a click only */
  start() {
    if (this.c) { this.wake(); return; } const c = this.c = new AudioContext(); this.out = c.createGain(); this.out.gain.value = 0.5; this.out.connect(c.destination);
    this.humG = c.createGain(); this.humG.gain.value = 0; this.humF = c.createBiquadFilter(); this.humF.type = 'lowpass'; this.humF.frequency.value = 300; this.hum = c.createOscillator(); this.hum.type = 'sawtooth'; this.hum2 = c.createOscillator(); this.hum2.type = 'triangle'; this.hum.connect(this.humF); this.hum2.connect(this.humF); this.humF.connect(this.humG).connect(this.out); this.hum.start(); this.hum2.start();
    const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let v = 0; for (let i = 0; i < n; i++) d[i] = (v = v * 0.96 + (Math.random() * 2 - 1) * 0.1); const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.road = c.createGain(); this.road.gain.value = 0; s.connect(this.road).connect(this.out); s.start();
    revive(c, () => true); // telephones only let sound start, or start again, from a touch
  }
  private wake() { void this.c?.resume().catch(() => {}); }
  /** kind: null on foot; push 0–1 */
  drive(kind: 'car' | 'bike' | null, speed: number, push: number) {
    const c = this.c; if (!c) return; const t = c.currentTime, set = (p: AudioParam, v: number) => p.setTargetAtTime(this.on ? v : 0, t, 0.08), s = Math.abs(speed);
    const f = kind === 'car' ? 46 + (s % 7.5) * 9 + s * 2.2 + push * 10 : 150 + s * 62; this.hum.frequency.setTargetAtTime(f, t, 0.07); this.hum2.frequency.setTargetAtTime(f * (kind === 'car' ? 0.5 : 2.01), t, 0.07); this.humF.frequency.setTargetAtTime(kind === 'car' ? 210 + push * 420 + s * 14 : 900, t, 0.1);
    set(this.humG.gain, kind === 'car' ? 0.16 + push * 0.12 : kind === 'bike' ? Math.min(0.035, s * 0.006) + push * 0.012 : 0); set(this.road.gain, kind ? Math.min(0.9, s * 0.05) : 0);
  }
  private note(f: number, at: number, len: number, g = 0.16, type: OscillatorType = 'triangle') { const c = this.c; if (!c || !this.on) return; const o = c.createOscillator(), a = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0006, t + len); o.connect(a).connect(this.out); o.start(t); o.stop(t + len + 0.05); }
  ping() { this.note(988, 0, 0.18); this.note(1319, 0.07, 0.3); }
  pass() { [523, 659, 784, 1047].forEach((f, i) => { this.note(f, i * 0.13, i === 3 ? 1.1 : 0.34, 0.17); this.note(f / 2, i * 0.13, 0.4, 0.09); }); }
  fail() { [392, 330, 262].forEach((f, i) => this.note(f, i * 0.2, 0.5, 0.15)); }
  bell() { for (let i = 0; i < 3; i++) for (const f of [880, 1108.7, 1318.5]) this.note(f, i * 0.42, 0.9, 0.08, 'sine'); }
  /** a silly croaking laugh */
  giggle() { for (let i = 0; i < 9; i++) { const f = 300 - i * 9 + (i % 3) * 26; this.note(f, 0.5 + i * 0.17, 0.12, 0.05, 'sawtooth'); this.note(f * 2.02, 0.5 + i * 0.17, 0.09, 0.05, 'triangle'); } }
  horn(car: boolean) { for (const f of car ? [415, 523] : [1900, 2210]) this.note(f, 0, car ? 0.4 : 0.22, car ? 0.12 : 0.07, car ? 'sawtooth' : 'sine'); }
  bump(k: number) { const c = this.c; if (!c || !this.on) return; const o = c.createOscillator(), a = c.createGain(), t = c.currentTime; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18); a.gain.setValueAtTime(Math.min(0.6, 0.12 + k * 0.05), t); a.gain.exponentialRampToValueAtTime(0.001, t + 0.24); o.connect(a).connect(this.out); o.start(t); o.stop(t + 0.3); }
  stop() { this.drive(null, 0, 0); }
}

import * as THREE from 'three';

/* The sound of the campus, made on the spot (no recordings): water at the fountain, wind in the leaves, birds by day, crickets on
   summer nights, footsteps while walking; everything outside is muffled once the visitor is indoors. */
export type Ear = { fountain: THREE.Vector3; hour: number; season: string; inside: boolean; walked: number; floor: 'stone' | 'tile'; /** 0…1 */ rain?: number };
/** Silent while the page is hidden and back afterwards. A telephone may refuse at first, or cut the sound for a call of its own: it is asked again a
    few times, when the page gets the focus, and at every touch. */
export function revive(c: AudioContext, wanted: () => boolean) {
  const go = () => { if (c.state !== 'running' && !document.hidden && wanted()) void c.resume().catch(() => {}); };
  const back = () => { for (const ms of [0, 250, 1200]) setTimeout(go, ms); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend().catch(() => {}); else back(); });
  addEventListener('pageshow', back); addEventListener('focus', back); c.addEventListener('statechange', () => { if (c.state !== 'running') back(); });
  for (const e of ['pointerup', 'click', 'touchend', 'keydown']) addEventListener(e, go, { passive: true, capture: true });
}
export class Sound {
  on = false; private c: AudioContext | null = null; private out!: GainNode; private open!: BiquadFilterNode; private room!: GainNode;
  private water!: { g: GainNode; p: StereoPannerNode; f: BiquadFilterNode }; private wind!: GainNode; private windF!: BiquadFilterNode; private rainG!: GainNode; private night!: GainNode; private bird = 2; private step = 0; private noise!: AudioBuffer; private r = new THREE.Vector3();

  /** browsers only allow sound after a click */
  toggle() { return this.set(!this.on); }
  set(on: boolean) { if (on && !this.c) this.make(); this.on = on; if (this.c) { if (on) void this.c.resume().catch(() => {}); this.out.gain.setTargetAtTime(on ? 2.2 : 0, this.c.currentTime, 0.25); } return this.on; }
  private make() {
    const c = this.c = new AudioContext(); revive(c, () => this.on); // telephones only let sound start, or start again, from a touch
    this.out = c.createGain(); this.out.gain.value = 0; const lim = c.createDynamicsCompressor(); this.out.connect(lim).connect(c.destination);
    this.open = c.createBiquadFilter(); this.open.type = 'lowpass'; this.open.frequency.value = 16000; this.open.connect(this.out);
    const n = c.sampleRate * 4, b = this.noise = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; for (let i = 0; i < 2000; i++) { const w = i / 2000; d[i] = d[i] * w + d[n - 2000 + i] * (1 - w); } }
    const loop = (f: BiquadFilterNode, g: GainNode) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(f).connect(g); s.start(0, Math.random() * 3); };
    const filt = (t: BiquadFilterType, f: number, q = 0.5) => { const x = c.createBiquadFilter(); x.type = t; x.frequency.value = f; x.Q.value = q; return x; };
    // falling water: a bright hiss, broken up slowly, over a low rush
    const wg = c.createGain(), wp = c.createStereoPanner(), wf = filt('bandpass', 2400, 0.35), low = filt('lowpass', 420), lg = c.createGain(), hg = c.createGain(); wg.gain.value = 0; lg.gain.value = 0.5; hg.gain.value = 0.5; loop(wf, hg); loop(low, lg); hg.connect(wg); lg.connect(wg); wg.connect(wp).connect(this.open);
    const lfo = c.createOscillator(), la = c.createGain(); lfo.frequency.value = 0.37; la.gain.value = 0.09; lfo.connect(la).connect(hg.gain); lfo.start(); this.water = { g: wg, p: wp, f: wf };
    this.wind = c.createGain(); this.wind.gain.value = 0; this.windF = filt('bandpass', 520, 0.6); loop(this.windF, this.wind); this.wind.connect(this.open);
    // rain: soft steady patter + warm low-mid wash, automatically muffled indoors via this.open
    this.rainG = c.createGain(); this.rainG.gain.value = 0; loop(filt('bandpass', 1800, 0.45), this.rainG); loop(filt('lowpass', 520, 0.6), this.rainG); this.rainG.connect(this.open);
    // crickets: a high tone chopped into pulses
    this.night = c.createGain(); this.night.gain.value = 0; for (const [f, r, p] of [[4350, 27, -0.6], [4720, 31, 0.5]]) { const o = c.createOscillator(), a = c.createGain(), m = c.createOscillator(), mg = c.createGain(), s = c.createOscillator(), sg = c.createGain(), pan = c.createStereoPanner(); o.frequency.value = f; m.type = 'square'; m.frequency.value = r; mg.gain.value = 0.25; a.gain.value = 0.25; s.frequency.value = 0.6 + r / 100; sg.gain.value = 0.5; const e = c.createGain(); e.gain.value = 0.5; s.connect(sg).connect(e.gain); m.connect(mg).connect(a.gain); pan.pan.value = p; o.connect(a).connect(e).connect(pan).connect(this.night); o.start(); m.start(); s.start(); } this.night.connect(this.open);
    this.room = c.createGain(); this.room.gain.value = 0; const len = c.sampleRate * 0.9, ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 7); } const v = c.createConvolver(); v.buffer = ir; this.room.connect(v).connect(this.out);
  }
  private chirp() { // a few quick sliding whistles, each time another bird
    const c = this.c!, t0 = c.currentTime + 0.02, base = 2200 + Math.random() * 2600, n = 2 + Math.floor(Math.random() * 5), gap = 0.09 + Math.random() * 0.12, up = Math.random() < 0.5 ? 1.25 : 0.8, g = c.createGain(), p = c.createStereoPanner(), far = 0.012 + Math.random() * 0.03; p.pan.value = Math.random() * 1.8 - 0.9; g.gain.value = far; g.connect(p).connect(this.open);
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), a = c.createGain(), t = t0 + i * gap, d = gap * 0.7, f = base * (1 + (Math.random() - 0.5) * 0.12); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * up, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(1, t + d * 0.2); a.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(a).connect(g); o.start(t); o.stop(t + d + 0.02); }
  }
  private foot(e: Ear) { const c = this.c!, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), k = 0.85 + Math.random() * 0.3; s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = (e.floor === 'tile' ? 900 : 480) * k; f.Q.value = 0.9; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * k, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + (e.floor === 'tile' ? 0.09 : 0.12)); s.connect(f).connect(g); g.connect(this.out); if (e.inside) g.connect(this.room); s.start(t, Math.random() * 3, 0.2); }

  update(dt: number, cam: THREE.Camera, e: Ear) {
    if (!this.c || !this.on) return; const c = this.c, t = c.currentTime, set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.2), d = cam.position.distanceTo(e.fountain), day = e.hour > 5.6 && e.hour < 18.6, high = THREE.MathUtils.clamp(cam.position.y / 120, 0, 1);
    const rain = e.rain ?? 0, raining = rain > 0.05;
    this.r.copy(e.fountain).applyMatrix4(cam.matrixWorldInverse); set(this.water.p.pan, THREE.MathUtils.clamp(this.r.x / Math.max(d, 6), -0.8, 0.8)); set(this.water.g.gain, e.season === 'winter' ? 0 : 0.34 / (1 + (d / 11) ** 2)); set(this.water.f.frequency, 2600 / (1 + d / 60));
    set(this.wind.gain, 0.03 + high * 0.09 + 0.018 * Math.sin(t * 0.31) * Math.sin(t * 0.13) + (raining ? 0.025 : 0)); set(this.windF.frequency, 430 + 160 * Math.sin(t * 0.21) + (e.season === 'winter' ? -120 : 120));
    set(this.rainG.gain, 0.16 * Math.pow(rain, 0.7) * (1 - high * 0.6));
    set(this.night.gain, !day && !raining && e.season === 'summer' ? 0.010 * (1 - high) : 0);
    set(this.open.frequency, e.inside ? 900 : 16000); set(this.room.gain, e.inside ? 0.5 : 0);
    if (day && !raining && e.season !== 'winter' && high < 0.6 && (this.bird -= dt) < 0) { this.bird = 0.7 + Math.random() * 4.5; this.chirp(); }
    if (e.walked > this.step + 0.72 || e.walked < this.step) { if (e.walked > this.step) this.foot(e); this.step = e.walked; }
  }
}

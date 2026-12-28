import * as THREE from 'three';
import type { Traffic, Vehicle } from '../world/traffic';
import { isCar } from '../world/vehicles';

/* The traffic can be heard: the four nearest vehicles each have a voice, tyres and engine, that comes from where they are. */
type Voice = { v: Vehicle | null; out: GainNode; pan: StereoPannerNode; hum: OscillatorNode; humG: GainNode; tyre: BiquadFilterNode; tyreG: GainNode };
export class Roar {
  private list: Voice[] = []; private p = new THREE.Vector3(); private wait = 0;
  constructor(private traffic: Traffic) {}
  private voice(c: AudioContext, to: AudioNode, noise: AudioBuffer): Voice {
    const out = c.createGain(), pan = c.createStereoPanner(), hum = c.createOscillator(), low = c.createBiquadFilter(), humG = c.createGain(), src = c.createBufferSource(), tyre = c.createBiquadFilter(), tyreG = c.createGain(); out.gain.value = humG.gain.value = tyreG.gain.value = 0;
    hum.type = 'sawtooth'; hum.frequency.value = 60; low.type = 'lowpass'; low.frequency.value = 260; hum.connect(low).connect(humG).connect(out); src.buffer = noise; src.loop = true; tyre.type = 'bandpass'; tyre.frequency.value = 700; tyre.Q.value = 0.6; src.connect(tyre).connect(tyreG).connect(out); out.connect(pan).connect(to); hum.start(); src.start(0, Math.random()); return { v: null, out, pan, hum, humG, tyre, tyreG };
  }
  /** `audio`: null while there is no sound */
  update(dt: number, cam: THREE.PerspectiveCamera, audio: { c: AudioContext; out: GainNode; noise: AudioBuffer; on: boolean } | null, own: Vehicle | null, inside: boolean) {
    if (!audio) return; const { c, out, noise, on } = audio; if (!this.list.length) for (let i = 0; i < 4; i++) this.list.push(this.voice(c, out, noise)); const at = cam.position, t = c.currentTime;
    if ((this.wait -= dt) <= 0) { this.wait = 0.25; const near = this.traffic.all.filter(v => v !== own && v.lane && Math.abs(v.pos.x - at.x) < 55 && Math.abs(v.pos.z - at.z) < 55).sort((a, b) => a.pos.distanceToSquared(at) - b.pos.distanceToSquared(at)).slice(0, 4);
      for (const q of this.list) if (q.v && !near.includes(q.v)) { q.v = null; q.out.gain.setTargetAtTime(0, t, 0.08); } for (const v of near) if (!this.list.some(q => q.v === v)) { const q = this.list.find(q => !q.v); if (q) q.v = v; } }
    for (const q of this.list) {
      const v = q.v; if (!v) continue; const p = this.p.copy(v.pos), dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz, 1.5), car = isCar(v.kind), s = Math.abs(v.v), away = (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw)) / d * s, pitch = 1 - away / 90; if (!Number.isFinite(d + pitch)) continue;
      p.applyMatrix4(cam.matrixWorldInverse); q.pan.pan.setTargetAtTime(THREE.MathUtils.clamp(p.x / d, -0.85, 0.85), t, 0.06); q.out.gain.setTargetAtTime(on ? Math.min(1, 16 / (d * d * 0.5 + 12)) * (inside ? 0.25 : 1) : 0, t, 0.08);
      q.hum.frequency.setTargetAtTime((car ? 42 + s * 4.2 : 170 + s * 38) * pitch, t, 0.08); q.humG.gain.setTargetAtTime(car ? 0.17 : 0.025, t, 0.1); q.tyre.frequency.setTargetAtTime((420 + s * 55) * pitch, t, 0.08); q.tyreG.gain.setTargetAtTime(Math.min(0.5, s * (car ? 0.038 : 0.012)), t, 0.1);
    }
  }
  stop() { for (const q of this.list) { q.v = null; q.out.gain.value = 0; } }
}

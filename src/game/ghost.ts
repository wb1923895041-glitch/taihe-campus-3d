import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Traffic, Vehicle } from '../world/traffic';

/* One's own best run of a timed job, driven along as a pale shape of light. It touches nothing and nobody sees it but the player. */
const STEP = 0.1, KEY = 'taihe-ghost-', MOST = 2400; // four minutes
type Run = { kind: Vehicle['kind']; time: number; /** x, z, height in cm, heading and lean in thousandths, one after the other */ at: number[] };
const N = 6;

export class Ghost {
  private mesh: THREE.Mesh | null = null; private kind = -1; private best: Run | null = null; private now: number[] = []; private id = ''; private rode: Vehicle['kind'] = 4; private e = new THREE.Euler();
  constructor(private live: LivePass, private traffic: Traffic) {}
  /** how much the player is ahead of it, in seconds, once that is known */ lead: number | null = null; private k = 0;
  /** the same in words, for the screen */
  get told() { const l = this.lead; return l === null ? '' : Math.abs(l) < 0.15 ? '👻 和幽灵车并排' : `👻 ${l > 0 ? '领先' : '落后'}幽灵车 ${Math.abs(l).toFixed(1)} 秒`; }
  get running() { return this.id !== ''; }
  begin(id: string) {
    this.id = id; this.now = []; this.best = null; this.lead = null; this.k = 0;
    try { const r = JSON.parse(localStorage.getItem(KEY + id) ?? 'null') as Run | null; if (r && Array.isArray(r.at) && r.at.length >= N * 2 && r.at.every(Number.isFinite)) this.best = r; } catch { /* none kept */ }
  }
  stop() { this.id = ''; this.lead = null; if (this.mesh) this.mesh.visible = false; }
  /** through, in that time; true if it is the new one to beat */
  finish(time: number) {
    const mine = this.id && this.now.length >= N * 2 && this.now.length < MOST * N && (!this.best || time < this.best.time); if (mine) try { localStorage.setItem(KEY + this.id, JSON.stringify({ kind: this.rode, time, at: this.now } satisfies Run)); } catch { /* no room */ }
    this.stop(); return !!mine;
  }
  private shape(kind: Vehicle['kind']) {
    if (this.mesh && this.kind === kind) return this.mesh; if (this.mesh) { this.live.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    const src = this.traffic.shape(kind).geometry, g = new THREE.BufferGeometry(); for (const k of ['position', 'normal']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index);
    this.kind = kind; this.mesh = new THREE.Mesh(g, this.mesh?.material ?? new THREE.ShaderMaterial({ uniforms: this.live.uniforms, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec3 vN, vW; void main(){ vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW; void main(){ vec3 n = normalize(vN), ray = normalize(vW - eye); float d = distance(vW, eye), rim = pow(1.0 - abs(dot(n, ray)), 1.6), a = (0.10 + 0.62 * rim) * hidden(0.05) * smoothstep(2.5, 7.0, d) * (0.88 + 0.12 * sin(vW.y * 38.0 - time * 5.0)); if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.42, 0.86, 1.0) * a, a * 0.6); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; this.live.scene.add(this.mesh); return this.mesh;
  }
  /** t: seconds since the start */
  update(t: number, v: Vehicle | null) {
    if (!this.id) return;
    if (v) { this.rode = v.kind; for (let i = this.now.length / N; i <= t / STEP && i < MOST; i++) this.now.push(Math.round(v.pos.x * 100), Math.round(v.pos.z * 100), Math.round(v.pos.y * 100), Math.round(v.yaw * 1000), Math.round((v.lie?.x ?? 0) * 1000), Math.round((v.lie?.y ?? 0) * 1000)); }
    const b = this.best; if (!b) return; const m = this.shape(b.kind), n = b.at.length / N, f = t / STEP, i = Math.floor(f), k = f - i; m.visible = i < n - 1;
    if (m.visible) { const at = (j: number) => b.at[i * N + j] + (b.at[i * N + N + j] - b.at[i * N + j]) * k, turn = (j: number) => { const a = b.at[i * N + j] / 1000, c = b.at[i * N + N + j] / 1000; return a + Math.atan2(Math.sin(c - a), Math.cos(c - a)) * k; }; m.position.set(at(0) / 100, at(2) / 100, at(1) / 100); m.quaternion.setFromEuler(this.e.set(turn(4), turn(3), turn(5), 'YXZ')); }
    // where on its way the player is now, looked for near the last place
    if (!v) return; let bd = 18 * 18, at = -1; for (let j = Math.max(0, this.k - 20); j < Math.min(n, this.k + 60); j++) { const d = (b.at[j * N] / 100 - v.pos.x) ** 2 + (b.at[j * N + 1] / 100 - v.pos.z) ** 2; if (d < bd) { bd = d; at = j; } }
    if (at >= 0) { this.k = at; this.lead = at * STEP - t; }
  }
}

import * as THREE from 'three';
import type { Someone } from '../world/people';
import { WHO } from './cast';
import type { Noises } from './fx';

/* What people say: lines at the foot of the screen, calls on the telephone, and scenes with a camera of their own. The camera of a scene never
   moves: it stands still for every line and cuts to the next, so that nobody gets dizzy. */
export type Line = [who: string, text: string, /** 1: telephone, 2: radio / cassette */ tel?: 1 | 2];
const time = (s: string) => 1.45 + s.length * 0.14;
const el = (id: string, html = '') => { const e = document.createElement('div'); e.id = id; e.innerHTML = html; return e; };
type Shot = { at: THREE.Vector3; to: THREE.Vector3; fov: number; drift: THREE.Vector3; focus: number; open: number };

export class Talk {
  private queue: Line[] = []; private now: Line | null = null; private t = 0; private then: (() => void) | null = null; private phone = false; private total = 0; private idx = 0;
  private sub = el('c-sub', '<b></b><span></span>'); private card = el('c-call', '<i>📞</i><div><b></b><span>来电</span></div><p><kbd>Y</kbd> 接听</p>'); private bars = el('c-bars', '<i></i><i></i><p><em></em><kbd>空格</kbd> / 点击 下一句</p>');
  /** a scene is on: the player does nothing but listen */ film = false; private actors: Record<string, Someone> = {}; private shot: Shot | null = null; private cuts = 0; private shotT = 0; private focusNow = 2.2;
  /** somebody is ringing */ ring: { who: string; left: number; take: () => void; miss: () => void } | null = null; private beat = 0;
  constructor(private ui: HTMLElement, private noise: Noises, private clear: (p: THREE.Vector3) => boolean) { ui.append(this.sub, this.card, this.bars); this.card.onclick = () => this.answer(); this.bars.onclick = () => { if (this.film) this.skip(); }; this.sub.onclick = () => { if (this.film) this.skip(); }; this.sub.hidden = this.card.hidden = true;
    const low = ui.querySelector<HTMLElement>('#g-low'); if (low) new ResizeObserver(() => ui.style.setProperty('--low', `${low.offsetHeight + 46}px`)).observe(low); } // what is said stands above what can be done, never on it
  get busy() { return !!this.now || this.film; }

  /** while the game goes on */
  say(lines: Line[], then?: () => void, phone = false) { if (this.film) this.end(); const f = this.then; this.then = null; f?.(); this.then = then ?? null; this.phone = phone; this.queue = [...lines]; this.total = lines.length; this.idx = 0; this.next(); }
  /** the game stands back; `who`: those who stand there, the player under 'me' */
  scene(lines: Line[], who: Record<string, Someone>, then?: () => void) { this.say(lines, then); this.actors = who; this.film = true; this.cuts = 0; this.ui.classList.add('film'); this.cut(); this.progress(); }
  call(who: string, take: () => void, miss: () => void) { this.ring = { who, left: 16, take, miss }; this.beat = 0; this.card.querySelector('b')!.textContent = WHO[who].name; this.card.hidden = false; }
  answer() { const r = this.ring; if (!r) return false; this.ring = null; this.card.hidden = true; r.take(); return true; }
  hush() { this.queue = []; this.now = null; this.then = null; this.ring = null; this.sub.hidden = this.card.hidden = true; this.sub.classList.remove('air'); this.end(); }
  private end() { this.film = false; this.shot = null; this.actors = {}; this.ui.classList.remove('film'); }
  private progress() { const e = this.bars.querySelector('em'); if (e) e.textContent = this.total > 1 ? `${Math.min(this.idx, this.total)} / ${this.total}　` : ''; }
  private next() {
    this.now = this.queue.shift() ?? null; this.sub.hidden = !this.now; if (!this.now) { this.sub.classList.remove('air'); const f = this.then; this.then = null; if (this.film) this.end(); f?.(); return; }
    this.idx++;
    const [who, text, tel] = this.now, w = WHO[who] ?? WHO.voice, air = tel === 2 || who === 'tape' || who === 'radio', far = !air && (who === 'voice' || tel === 1 || this.phone && who !== 'me');
    this.t = time(text); const b = this.sub.querySelector('b')!; b.textContent = (air ? (who === 'tape' ? '📼 ' : '📻 ') : far ? '📞 ' : '') + w.name; b.style.color = w.ink; this.sub.querySelector('span')!.textContent = text;
    this.sub.classList.toggle('air', air);
    if (air) this.noise.staticPop();
    this.noise.murmur(w.voice, Math.min(9, Math.ceil(text.length / 3)), far || air);
    if (this.film) { this.cut(); this.progress(); }
  }
  /** the next line at once */
  skip() { if (!this.now) return; this.next(); }
  update(dt: number) {
    const r = this.ring; if (r) { if ((this.beat -= dt) <= 0) { this.beat = 2.4; this.noise.ringing(); } if ((r.left -= dt) <= 0) { this.ring = null; this.card.hidden = true; r.miss(); } }
    if (this.now && (this.t -= dt) <= 0) this.next();
  }

  private free(a: THREE.Vector3, b: THREE.Vector3) { const p = new THREE.Vector3(); for (let k = 0; k <= 0.85; k += 0.12) if (!this.clear(p.lerpVectors(a, b, k))) return false; return true; }
  /** Detroit-style cinematography: alternates establishing two-shot, tight 50mm portrait close-up, and over-the-shoulder with shallow bokeh focus */
  private cut() {
    const who = this.now?.[0], me = this.actors.me, others = Object.entries(this.actors).filter(([k]) => k !== 'me').map(([, s]) => s); if (!me || !others.length) return; const a = who && who !== 'me' && this.actors[who] ? this.actors[who] : who === 'me' ? me : null, b = a === me ? others[0] : me;
    for (const s of [me, ...others]) { const talks = s === a; s.pose = talks ? 'talk' : 'listen'; s.clip = s.pose; s.rate = 1; } const head = (s: Someone, y = 1.44) => new THREE.Vector3(s.pos.x, s.pos.y + y * s.size, s.pos.z);
    const wide = !a || this.cuts === 0, tight = !wide && this.cuts % 2 === 1; this.cuts++; this.shotT = 0;
    const A = head(wide ? others[0] : a), B = head(wide ? me : b), d = new THREE.Vector3().subVectors(A, B).setY(0), l = Math.max(0.4, d.length()); d.divideScalar(l); const n = new THREE.Vector3(-d.z, 0, d.x), tries: Shot[] = [];
    const make = (at: THREE.Vector3, to: THREE.Vector3, fov: number, drift: THREE.Vector3, focusPt: THREE.Vector3, open: number): Shot => ({ at, to, fov, drift, focus: Math.max(0.6, at.distanceTo(focusPt)), open });
    if (!wide) {
      // Alternate dramatic 50mm tight portrait close-up and classic over-the-shoulder framing
      const specs: [number, number, number, number, number][] = tight
        ? [[0.22, 0.56, 32, 0.72, 0.04], [0.55, 0.62, 34, 0.66, 0.035], [0.85, 0.72, 36, 0.58, 0.03]]
        : [[0.92, 0.60, 36, 0.62, 0.032], [0.65, 0.76, 36, 0.58, 0.03], [0.28, 0.92, 38, 0.52, 0.025]];
      for (const s of [1, -1]) for (const [back, side, fov, open, push] of specs) {
        const at = (tight ? A.clone().addScaledVector(d, -(0.95 + back)) : B.clone().addScaledVector(d, -back)).addScaledVector(n, side * s).setY(A.y + (tight ? -0.02 : 0.08));
        const to = A.clone().addScaledVector(n, 0.09 * s).setY(A.y - 0.06);
        const drift = d.clone().multiplyScalar(push).addScaledVector(n, -0.015 * s);
        tries.push(make(at, to, fov, drift, A, open));
      }
    }
    const mid = A.clone().add(B).multiplyScalar(0.5);
    for (const s of [1, -1]) for (const [far, skew] of [[3.2, 0.45], [2.5, 0.8], [1.95, 0]]) {
      const at = mid.clone().addScaledVector(n, far * s).addScaledVector(d, skew).setY(mid.y + 0.06);
      const to = mid.clone().setY(mid.y - 0.14);
      tries.push(make(at, to, 40, n.clone().multiplyScalar(-0.045 * s), mid, 0.42));
    }
    const picked = tries.find(t => this.free(t.at, t.to)) ?? tries[tries.length - 1];
    this.shot = picked;
    if (this.cuts === 1) this.focusNow = picked.focus;
  }
  frame(cam: THREE.PerspectiveCamera, dt = 0.016, calm = false): { focus: number; open: number } {
    const s = this.shot; if (!s) return { focus: 2.5, open: 0 };
    this.shotT += dt;
    const t = Math.min(this.shotT, 6);
    const pos = s.at.clone();
    if (!calm) {
      // Gentle cinematic dolly push-in + subtle 35mm handheld breathing
      pos.addScaledVector(s.drift, t);
      pos.y += Math.sin(this.shotT * 1.15) * 0.010;
      pos.x += Math.cos(this.shotT * 0.72) * 0.008;
    }
    cam.position.copy(pos); cam.lookAt(s.to);
    const f = cam.aspect < 1 ? s.fov * 1.45 : s.fov;
    if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    const targetF = Math.max(0.55, pos.distanceTo(s.to));
    this.focusNow += (targetF - this.focusNow) * (1 - Math.exp(-dt * 8));
    return { focus: this.focusNow, open: s.open };
  }
}

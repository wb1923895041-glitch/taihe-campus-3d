import * as THREE from 'three';
import type { Vehicle } from '../world/traffic';
import type { Bubbles, Cast, Extra } from './cast';
import { WHO } from './cast';
import type { Noises } from './fx';
import type { Spot, Step } from './missions';
import type { XZ } from './nav';
import type { Rivals } from './rivals';
import type { Talk } from './talk';

/* What makes the chapters of the story tense: a decision against the clock, somebody who drives away, somebody who runs away. life.ts asks it once in
   every picture while such a step is on. Nobody is ever touched: whoever is caught up with gives up by himself. */
export type Twist = Extract<Step, { do: 'choose' | 'close' | 'shake' | 'flee' | 'hear' }>;
const KINDS = ['choose', 'close', 'shake', 'flee', 'hear'];
export const twists = (s: Step): s is Twist => KINDS.includes(s.do);
export type Stage = {
  cast: Cast; talk: Talk; rivals: Rivals; bubbles: Bubbles; noise: Noises; ui: HTMLElement; pos: THREE.Vector3; ride: () => { v: number; body: Vehicle; car: boolean } | null; inside: () => boolean;
  place: (s: Spot) => XZ; way: (a: XZ, b: XZ) => XZ[]; goal: (x: number, z: number, r: number, tall?: number) => void; bar: (html: string) => void; toast: (t: string, s?: number) => void; failed: (a: string, b: string) => void;
  /** what was decided is kept for the later chapters */ keep: (key: string, value: string) => void; /** somebody of the story is there from now on */ stay: (who: string, e: Extra) => void; gone: (who: string) => void;
};
const pct = (k: number) => Math.round(THREE.MathUtils.clamp(k, 0, 1) * 100);

export class Plot {
  private t = 0; private lost = 0; private phase = 0; private fill = 0; private said = 0; private burst = 0; private run: Extra | null = null; private whole = 1; private beat = 0; private n = 0; private picked: string | null = null; private box = document.createElement('div'); private asks: Extract<Step, { do: 'choose' }> | null = null;
  /** the car that was followed, once it has stopped */ car: Vehicle | null = null;
  constructor(private h: Stage) { this.box.id = 'c-pick'; this.box.hidden = true; h.ui.append(this.box); this.box.onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) this.pick(+b.dataset.i!); }; }

  /** 1, 2 or 3: decided */
  key(code: string): boolean { const k = /^(?:Digit|Numpad)([123])$/.exec(code); if (!k || !this.asks) return false; this.pick(+k[1] - 1); return true; }
  private pick(i: number) { const s = this.asks, o = s?.options[i]; if (!s || !o) return; this.asks = null; this.box.hidden = true; this.h.keep(s.key, o.value); this.h.noise.ping(); this.picked = o.value; this.phase = 1; this.h.talk.say(o.lines, () => { this.phase = 2; }); }
  off() { this.asks = null; this.box.hidden = true; this.run = null; this.h.bar(''); this.phase = 0; }

  aim(s: Twist) {
    const h = this.h; this.t = this.lost = this.phase = this.fill = this.said = this.burst = 0; this.picked = null;
    if (s.do === 'hear') h.talk.say(s.lines, () => { this.phase = 1; });
    if (s.do === 'choose') { if (s.lines) h.talk.say(s.lines, () => this.ask(s)); else this.ask(s); }
    if (s.do === 'close') { const y = h.pos.z + 330; this.car = h.rivals.run(y + s.ahead, s.far, s.pace); h.talk.say(s.lines); }
    if (s.do === 'shake') { this.car = h.rivals.follow(h.pos.z + 330); h.talk.say(s.lines); h.goal(h.pos.x, h.pos.z, 0, 0.01); }
    if (s.do === 'flee') {
      const at = s.from ? h.place(s.from) : this.car ? [this.car.pos.x - 2, this.car.pos.z] as XZ : [h.pos.x, h.pos.z] as XZ, to = h.place(s.ways[0]); h.gone(s.who);
      const e = this.run = h.cast.take(s.who, at[0], at[1], Math.atan2(to[0] - at[0], to[1] - at[1])); if (e) h.stay(s.who, e); if (s.lines) h.talk.say(s.lines); h.goal(at[0], at[1], 0, 3);
    }
  }
  private ask(s: Extract<Step, { do: 'choose' }>) { this.asks = s; this.t = 0; this.box.innerHTML = `<b>${s.ask}</b>${s.note ? `<small class="note">${s.note}</small>` : ''}<div class="${s.options.length > 2 ? 'three' : ''}">${s.options.map((o, i) => `<button data-i="${i}"><kbd>${i + 1}</kbd>${o.text}</button>`).join('')}</div><i><u></u></i>`; this.box.hidden = false; this.h.noise.unlock(); }

  /** the pulse under a pursuit; k from 0 to 1 */
  private pulse(dt: number, k: number) { if ((this.beat -= dt) > 0) return; this.beat += 0.24; if (this.beat < 0) this.beat = 0.24; this.h.noise.pulse(this.n++, k); }

  /** true once it is done */
  step(s: Twist, dt: number): boolean {
    this.t += dt; const h = this.h;
    if (s.do === 'hear') return this.phase === 1;
    if (s.do === 'choose') { if (this.asks) { const left = 1 - this.t / s.sec; (this.box.querySelector('u') as HTMLElement).style.width = pct(left) + '%'; this.pulse(dt, 1 - left); if (left <= 0) this.pick(s.options.length - 1); } return this.phase === 2; }
    return s.do === 'close' ? this.close(s, dt) : s.do === 'shake' ? this.shake(s, dt) : this.flee(s, dt);
  }

  /** drive up behind the van and stay there until its driver gives in, before it is out of town */
  private close(s: Extract<Step, { do: 'close' }>, dt: number): boolean {
    const h = this.h, v = this.car!, d = v.pos.distanceTo(h.pos), left = h.rivals.left(); h.goal(v.pos.x, v.pos.z, 0, 3);
    if (this.phase) { if (v.v < 0.3) { h.bar(''); return true; } h.bar('<b>他靠边了，停到他后面</b>'); return false; }
    if (!v.lane) { this.phase = 1; h.rivals.pull(); return false; } // a scrape: he stops of his own accord
    const near = d < 27 && !!h.ride(); this.fill = THREE.MathUtils.clamp(this.fill + (near ? dt / s.hold : d > 60 ? -dt / 14 : 0), 0, 1); this.burst = Math.max(0, this.burst - dt);
    const beat = s.beats[this.said]; if (beat && this.fill >= beat.at) { this.said++; this.burst = beat.surge; h.talk.say(beat.lines); }
    h.rivals.pace = (this.burst ? s.pace * 1.4 : s.pace) * (d > 90 ? 0.72 : d > 55 ? 0.88 : 1); this.pulse(dt, near ? 1 : 0.45);
    h.bar(`<b>${near ? '贴住他，别松油门' : '追上去，贴到面包车后面'}</b><small class="${left < 130 ? 'hot' : ''}">离出城口 ${Math.max(0, Math.round(left / 10) * 10)} 米</small><i class="go"><u style="width:${pct(this.fill)}%"></u></i>`);
    if (this.fill >= 1) { this.phase = 1; h.noise.unlock(); h.rivals.pull(); h.talk.say(s.end); return false; }
    if (left < 6 || d > 230) { h.bar(''); h.noise.fail(); h.failed('面包车出城了', '按 R 从开上国泰路那里再追一次'); } return false;
  }

  /** a car keeps behind him: get out of its sight, and do not let it come alongside */
  private shake(s: Extract<Step, { do: 'shake' }>, dt: number): boolean {
    const h = this.h, v = this.car!, d = v.pos.distanceTo(h.pos), r = h.ride(), sp = Math.abs(r?.v ?? 0); const over = !v.lane || h.rivals.left() < 6; /* he has come to the end of the road, or to grief */ h.goal(v.pos.x, v.pos.z, 0, 0.01);
    h.rivals.pace = d > 60 ? 21 : d > 26 ? Math.min(26, sp + 4) : d > 15 ? Math.min(19, sp + 1) : sp < 5 ? 7 : Math.min(17, sp); if (sp > 5 && d < 12) h.rivals.pace = sp * 0.8;
    this.fill = THREE.MathUtils.clamp(this.fill + (d > 62 || over ? dt / s.hold : -dt / 6), 0, 1); this.lost = d < 11 && this.t > 5 ? this.lost + dt : Math.max(0, this.lost - dt * 0.5); this.pulse(dt, d < 25 ? 1 : 0.5);
    h.bar(`<b>${this.lost > 2 ? '他要看清你的车牌了，快加速！' : d > 62 ? '他看不见你了，保持住' : '按住 Shift 加速，甩开灰色轿车'}</b><small class="${d < 20 ? 'hot' : ''}">相距 ${Math.round(d)} 米</small><i class="go"><u style="width:${pct(this.fill)}%"></u></i>`);
    if (this.fill >= 1) { h.bar(''); h.noise.unlock(); h.rivals.stop(); h.talk.say(s.end); return true; }
    if (this.lost > 7) { h.bar(''); h.noise.fail(); h.failed('被他记下了车牌', '按 R 从刚才那里再来，起步就要快'); } return false;
  }

  /** on foot after somebody who runs; he looks round, puts on speed when one is close, and tires */
  private flee(s: Extract<Step, { do: 'flee' }>, dt: number): boolean {
    const h = this.h, e = this.run; if (!e?.on) return true; const p = e.s.pos, d = Math.hypot(p.x - h.pos.x, p.z - h.pos.z); h.goal(p.x, p.z, 0, 3);
    if (this.phase === 2) return true;
    if (!this.phase) { h.bar('<b>他就在外面，追出去</b>'); if (d > s.head || h.inside()) return false;
      const l: XZ[] = []; let a: XZ = [p.x, p.z]; for (const q of s.ways) { const b = h.place(q); l.push(...h.way(a, b)); a = b; } this.whole = this.length(l, [p.x, p.z]); h.cast.send(e, l, 4.6); this.phase = 1; this.t = 0; h.noise.bump(4); h.bubbles.say(e.s, s.shout[0], 1.8); return false; }
    this.burst = Math.max(0, this.burst - dt); const left = this.length(e.way, [p.x, p.z]) / this.whole;
    if (d < 5.5 && this.said < s.shout.length - 1 && !this.burst) { this.said++; this.burst = 2.4; h.bubbles.say(e.s, s.shout[this.said], 2.2); }
    e.pace = (this.burst ? 5.9 : d > 24 ? 3.2 : d > 14 ? 3.8 : 4.4) * Math.max(0.72, 1 - this.t * 0.0075); // he tires
    this.lost = d > 48 ? this.lost + dt : 0; this.pulse(dt, d < 8 ? 1 : 0.5);
    h.bar(`<b>${d < 6 ? '就差一步！' : d > 30 ? '快看不见他了' : `别让${WHO[s.who].name === '黑影' ? '他' : WHO[s.who].name}跑掉`}</b><small class="${left < 0.25 ? 'hot' : ''}">${s.goal} ${Math.max(0, Math.round(left * this.whole / 5) * 5)} 米</small><i class="go"><u style="width:${pct(1 - d / 40)}%"></u></i>`);
    if (d < 1.9 && !h.ride()?.car) { this.phase = 2; e.way = []; h.bar(''); h.noise.unlock(); return false; }
    if (!e.way.length || this.lost > 4) { h.bar(''); h.noise.fail(); h.failed('让他跑掉了', '按 R 从刚才那里再追一次。按住 Shift 跑，看准弯道抄近路'); } return false;
  }
  private length(l: XZ[], from: XZ) { let d = 0, a = from; for (const b of l) { d += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } return d; }
}

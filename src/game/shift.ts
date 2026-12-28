import type * as THREE from 'three';
import { WHO, type Cast, type Extra } from './cast';
import { anybody } from './events';
import type { Mission, Spot, Step } from './missions';
import type { XZ } from './nav';
import type { Ride } from './ride';
import type { Talk } from './talk';

/* What keeps the errands about the school lively: seconds are won at every place reached, what is carried does not like to be shaken, somebody walks to the
   same door, cards are blown on, and the time that is left makes gold, silver or bronze. It works for the jobs that ask for it (`legs`, `cargo`, `rival` in
   missions.ts) and leaves all others alone. */
/** what is on board: so many of them, how much of a push they bear (m/s²), from which step on; `ouch` is said by whom it belongs to */
export type Cargo = { name: string; n: number; unit: string; bears: number; from?: number; to?: number; who: string; ouch: string[]; gone: string };
Object.assign(WHO, {
  desk: { name: '报到处老师', body: 6, tint: 0.55, size: 0.98, ink: '#f7a8d0', voice: 240 }, teach: { name: '王老师', body: 5, tint: 0.7, size: 1, ink: '#ffb08a', voice: 128 }, pal: { name: '同桌', body: 1, tint: 0.3, size: 0.97, ink: '#8fe0a8', voice: 185 },
  cook: { name: '食堂师傅', body: 5, tint: 0.45, size: 1, ink: '#ffd36b', voice: 118 }, seat: { name: '乘客', body: 2, tint: 0.4, size: 0.95, ink: '#bfe3ff', voice: 270 }, boss: { name: '驿站老板', body: 6, tint: 0.15, size: 0.98, ink: '#ffe08a', voice: 225 },
});
/** gold with a quarter of the time left, silver with an eighth */
const GOLD = 0.75, SILVER = 0.875;
/** gold, silver, bronze in seconds */
export const marksOf = (m: Mission): [number, number, number] | undefined => m.medals ?? (m.legs ? [Math.floor(m.limit! * GOLD), Math.floor(m.limit! * SILVER), m.limit!] : undefined);
/** the same job with other places: so many are drawn from all there are, and the seconds follow from how far apart they lie. `far`: metres along the way through these places */
export function draw(m: Mission, far: (stops: Spot[]) => number): Mission {
  const s = m.steps[0]; if (s?.do !== 'collect' || !s.pick) return m; const l = s.at.map((_, i) => i); for (let i = l.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; }
  const on = l.slice(0, s.pick), off = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]), secs = (a: Spot, b: Spot) => far([a, b]) / 4.4 + 5, legs: number[] = [], rest = on.map(i => s.at[i]), end = m.steps[1]; let here = m.start;
  while (rest.length) { rest.sort((a, b) => off(here, a) - off(here, b)); const to = rest.shift()!; legs.push(Math.ceil(secs(here, to) + (s.gust ?? 0) / s.pick * 5)); here = to; } legs[0] += 10; if (end?.do === 'go') legs.push(Math.ceil(secs(here, end.to)));
  return { ...m, legs, limit: legs.reduce((a, b) => a + b, 0), steps: [{ ...s, at: on.map(i => s.at[i]), names: s.names && on.map(i => s.names![i]), rush: s.rush && Math.round(secs(m.start, s.at[on[0]]) + s.rush) }, ...m.steps.slice(1)] };
}

export type Kit = { cast: Cast; talk: Talk; place: (s: Spot) => XZ; route: (a: XZ, b: XZ, within?: number) => XZ[]; put: (x: number, z: number) => XZ; ground: (x: number, z: number) => number; ping: () => void; bump: () => void; tick: (k: number) => void; paper: () => void; toast: (t: string, s?: number) => void };
export class Shift {
  /** seconds there are by now */ limit = 0; /** what was won last, and for how long it is still shown */ private plus = 0; private plusT = 0;
  private job: Mission | null = null; private leg = 0; /** left of the cargo */ left = 0; private wear = 0; private v = 0; private yaw = 0; private push = 0; private sore = 0; private said = 0; private beep = 99;
  private folk: Extra[] = []; private rival: { e: Extra; way: XZ[]; len: number; off: boolean } | null = null; private hits: [number, number] = [0, -9];
  constructor(private k: Kit) {}

  begin(m: Mission) {
    this.end(); this.job = m; this.leg = 1; this.limit = m.legs?.[0] ?? m.limit ?? 0; this.left = m.cargo?.n ?? 0; this.beep = 99; this.v = this.push = this.wear = this.sore = 0; this.hits = [0, -9];
    const r = m.rival; if (r) { const a = this.k.place(r.from), b = this.k.place(r.to), way = this.k.route(a, b), e = way.length > 1 ? this.k.cast.take(r.who, a[0], a[1], Math.atan2(way[1][0] - a[0], way[1][1] - a[1])) : null; if (e) { let len = 0; for (let i = 1; i < way.length; i++) len += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); this.rival = { e, way, len, off: false }; } }
  }
  end() { for (const e of this.folk) this.k.cast.drop(e); this.folk = []; if (this.rival) this.k.cast.drop(this.rival.e); this.rival = null; this.job = null; this.limit = 0; this.plusT = 0; }
  /** a step begins: whoever waits there stands there */
  aim(s: Step) {
    for (const e of this.folk) this.k.cast.drop(e); this.folk = []; if (s.do !== 'go' || !s.wait) return; const [x, z] = this.k.place(s.wait);
    for (let i = 0; i < 3; i++) { const p = this.k.put(x + (i - 1) * 0.9, z + (i % 2) * 0.7), t = this.k.place(s.to), e = this.k.cast.take('seat' + i, p[0], p[1], Math.atan2(t[0] - p[0], t[1] - p[1]), anybody()); if (e) this.folk.push(e); }
  }
  /** a place is reached, or one more thing is found */
  next() { const l = this.job?.legs, n = l?.[this.leg]; this.leg++; if (!n) return; this.limit += n; this.plus = n; this.plusT = 1.8; this.beep = 99; }
  /** several things come down at one blow: seconds off */
  smash(n: number, t: number) { const h = this.hits; if (t - h[1] > 1.6) h[0] = 0; const was = Math.floor(h[0] / 3); h[0] += n; h[1] = t; const more = Math.floor(h[0] / 3) - was; if (more > 0) this.k.toast(`连环倒塌 ×${Math.round(h[0])}　时间 −${more * 2} 秒`, 2); return Math.max(0, more * 2); }
  get whole() { return !!this.job?.cargo && this.left === this.job.cargo.n; }
  private lose(n: number) { const c = this.job!.cargo!; this.left = Math.max(0, this.left - n); this.sore = 0.9; this.wear = 0; this.k.bump(); this.k.toast(`${c.name} −${n}${c.unit}`, 1.4); if (this.said <= 0 && this.left && !this.k.talk.busy) { this.said = 7; this.k.talk.say([[c.who, c.ouch[Math.floor(Math.random() * c.ouch.length)]]]); } }

  /** true: nothing is left of what was to be brought. `on`: the clock runs */
  update(dt: number, step: number, time: number, on: boolean, r: Ride | null): boolean {
    const m = this.job; if (!m) return false; this.plusT -= dt; this.said -= dt; this.sore -= dt;
    if (on && m.legs) { const t = Math.ceil(this.limit - time); if (t <= 10 && t < this.beep && t > 0) { this.beep = t; this.k.tick(1 - t / 10); } }
    const q = this.rival; if (q && on && !q.off) { q.off = true; this.k.cast.send(q.e, q.way.slice(1), q.len / m.limit!); }
    const c = m.cargo; if (!c || step < (c.from ?? 0) || step > (c.to ?? 99) || !r) { this.v = r?.v ?? 0; this.yaw = r?.body.yaw ?? 0; this.push = 0; return false; }
    const turn = Math.atan2(Math.sin(r.body.yaw - this.yaw), Math.cos(r.body.yaw - this.yaw)), a = Math.hypot((r.v - this.v) / dt, r.v * turn / dt); this.v = r.v; this.yaw = r.body.yaw; this.push += (Math.min(a, 25) - this.push) * (1 - Math.exp(-dt * 7));
    if (this.sore > 0) return false; if (r.bump > 2) this.lose(Math.max(1, Math.min(4, Math.round(r.bump / 2.5)))); else { this.wear = Math.max(0, this.wear + (this.push / c.bears - 1) * dt * (this.push > c.bears ? 3 : 1.2)); if (this.wear > 1) this.lose(1); } return this.left <= 0;
  }
  /** a card that somebody nearly has is blown on. Where to, or null when there is no room */
  gust(x: number, z: number, me: THREE.Vector3): XZ | null { const a = Math.atan2(x - me.x, z - me.z); for (let i = 0; i < 8; i++) { const t = a + (Math.random() - 0.5) * (0.8 + i * 0.4), d = 6 + Math.random() * 4, p = this.k.put(x + Math.sin(t) * d, z + Math.cos(t) * d); if (Math.hypot(p[0] - me.x, p[1] - me.z) < 5 || this.k.ground(...p) > 0.6) continue; const w = this.k.route([x, z], p, d * 1.5 + 2); let l = 0; for (let j = 1; j < w.length; j++) l += Math.hypot(w[j][0] - w[j - 1][0], w[j][1] - w[j - 1][1]); const e = w[w.length - 1]; if (w.length > 1 && Math.hypot(e[0] - p[0], e[1] - p[1]) < 0.7 && l < d * 1.5 + 2) { this.k.paper(); return p; } } return null; }

  /** where the other one is, for the map */
  get other(): XZ | null { return this.rival ? [this.rival.e.s.pos.x, this.rival.e.s.pos.z] : null; }
  clock(show: string) { return this.plusT > 0 ? `${show}<em>+${this.plus}</em>` : show; }
  /** the line below the clock */
  line(step: number, time: number): string {
    const m = this.job; if (!m) return ''; const out: string[] = [], c = m.cargo, q = this.rival;
    if (c && step >= (c.from ?? 0) && step <= (c.to ?? 99)) { const k = this.left / c.n, hot = this.push > c.bears * 0.75; out.push(`<s class="${hot ? 'hot' : k < 0.5 ? 'low' : ''}">${c.name} ${this.left} / ${c.n}${hot ? '　要倒了，慢点！' : ''}</s>`); }
    if (q) { const w = q.e.way.length, f = q.off ? w / q.way.length * q.len : q.len; out.push(`<s class="${f < 30 ? 'hot' : ''}">王老师离教室 ${Math.round(f / 5) * 5} 米</s>`); }
    const g = m.legs && !m.made ? marksOf(m) : undefined; if (g) { const i = g.findIndex(s => time <= s); if (i >= 0 && i < 2 && (!c || this.left / c.n >= (i ? 0.5 : 0.8))) out.push(`<s class="medal">${['金牌', '银牌'][i]}还剩 ${Math.ceil(g[i] - time)} 秒</s>`); }
    return out.join('');
  }
}

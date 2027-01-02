import * as THREE from 'three';
import { wx, wz } from '../world/layout';
import type { Someone } from '../world/people';
import type { Lane, Vehicle } from '../world/traffic';
import { carSpec } from '../world/vehicles';
import { Bubbles, Cast, WHO, type Extra } from './cast';
import { Events } from './events';
import { Beacon, Things, type Noises } from './fx';
import type { Blip } from './map';
import { MISSIONS, type Mission, type Spot, type Step } from './missions';
import type { XZ } from './nav';
import type { Physics } from './physics';
import { Plot, twists, type Twist } from './plot';
import type { World } from './play';
import type { Ride } from './ride';
import { Rivals } from './rivals';
import { Roar } from './roar';
import { Street, type Mood } from './street';
import { Talk, type Line } from './talk';

/* The town comes to life: people with a story (story.ts), scenes, calls and subtitles (talk.ts), passers-by (street.ts), things that happen on the way
   (events.ts), races against others (rivals.ts), the sound of the traffic (roar.ts) and cars lent by their drivers. play.ts asks it once in every
   picture and leaves the steps of the story to it. */
export type Town = { fares: number; helped: number; races: number };
export type Host = {
  w: World; noise: Noises; ui: HTMLElement; phys: Physics | null; clear: (p: THREE.Vector3) => boolean;
  pos: THREE.Vector3; hero: () => Someone; ride: () => Ride | null; job: () => Mission | null; done: () => Record<string, number>; open: (m: Mission) => boolean;
  /** on the campus; in a house; how fast; nothing else going on (guards, contests, sneaking) */ campus: () => boolean; inside: () => boolean; speed: () => number; idle: () => boolean; drift: () => boolean; mood: () => Mood;
  place: (s: Spot) => XZ; goal: (x: number, z: number, r: number, tall?: number) => void; guide: (to: XZ, name: string, m: Mission) => void; pin: (to: XZ | null) => void; route: (a: XZ, b: XZ, ride: boolean, within?: number) => number;
  pay: (n: number, what: string, kind: keyof Town) => void; toast: (t: string, s?: number) => void; tell: (t: string) => void; failed: (a: string, b: string) => void; /** the player stands there and looks that way */ stand: (x: number, z: number, yaw: number) => void; fireworks: (x: number, z: number) => void; begin: (m: Mission) => void; keep: (key: string, value: string) => void; way: (a: XZ, b: XZ) => XZ[];
};
export type Own = Extract<Step, { do: 'talk' | 'pick' | 'drop' | 'lead' | 'tail' | 'race' }> | Twist;
const OWN = ['talk', 'pick', 'drop', 'lead', 'tail', 'race'];
export const owns = (s: Step): s is Own => OWN.includes(s.do) || twists(s);
const dist = (a: XZ, p: THREE.Vector3) => Math.hypot(a[0] - p.x, a[1] - p.z), NUM = ['', '一', '二', '三', '四'];

export class Life {
  readonly cast: Cast; readonly talk: Talk; readonly rivals: Rivals; readonly events: Events; readonly plot: Plot; private bubbles: Bubbles; private street: Street | null = null; private roar: Roar; private things: Things; private light: Beacon;
  /** who stands about for the story, by name */ private on = new Map<string, Extra>(); /** sitting in the car */ private riders: string[] = []; /** the car must not move for a moment */ held = false;
  private van: Vehicle | null = null; private since = 0; private lost = 0; private wary = 0; private phase = 0; private t = 0; private look = 0; private free = 0; private called = new Map<string, number>(); private T = 0; private borrowed: { v: Vehicle; lane: Lane }[] = []; private drivers: Extra[] = []; private box: Record<string, HTMLElement> = {}; private text: Record<string, string> = {};
  constructor(private h: Host) {
    const w = h.w; this.cast = new Cast(w.people); this.bubbles = new Bubbles(h.ui); this.talk = new Talk(h.ui, h.noise, p => h.clear(p) && this.alone(p)); this.rivals = new Rivals(w.traffic, h.phys, w.people, w.live); this.roar = new Roar(w.traffic); this.things = new Things(w.live); this.light = new Beacon(w.live);
    for (const id of ['race', 'mid', 'bar']) { const e = document.createElement('div'); e.id = 'c-' + id; e.className = 'empty'; h.ui.append(e); this.box[id] = e; }
    this.plot = new Plot({ cast: this.cast, talk: this.talk, rivals: this.rivals, bubbles: this.bubbles, noise: h.noise, ui: h.ui, pos: h.pos, ride: h.ride, inside: h.inside, place: h.place, way: h.way, goal: h.goal, bar: t => this.put('bar', t), toast: h.toast, failed: h.failed, keep: h.keep, stay: (k, e) => this.on.set(k, e), gone: k => this.send(k) });
    this.events = new Events({ cast: this.cast, bubbles: this.bubbles, talk: this.talk, rivals: this.rivals, things: this.things, traffic: w.traffic, people: w.people, levels: w.levels, route: h.route, pin: h.pin, pay: h.pay, toast: h.toast, fail: () => h.noise.fail(), ping: () => h.noise.ping(), hold: on => { this.held = on; },
      put: (x, z) => w.levels.nearestFree(x, w.levels.ground(x, z, 3), z, 0.3), me: () => ({ x: h.pos.x, z: h.pos.z, y: h.pos.y, ride: h.ride(), campus: h.campus(), speed: h.speed() }) });
  }
  private put(id: string, html: string) { if (this.text[id] === html) return; this.text[id] = html; this.box[id].innerHTML = html; this.box[id].classList.toggle('empty', !html); }
  show(on: boolean) { if (on) this.street ??= new Street(this.h.w.people, this.h.w.grid, this.bubbles); else { this.quit(); this.events.clear(); this.rivals.clear(); this.cast.clear(); this.on.clear(); this.drivers = []; this.talk.hush(); this.bubbles.clear(); this.roar.stop(); this.light.off(); } this.street?.show(on); this.called.clear(); this.free = 5; this.T = 0; if (on) this.events.rest(45); }

  /* ---- the story ---- */
  /** those who give the job out stand beside its light; the one who has the word first is nearest */
  private givers(m: Mission): string[] { return [...new Set([m.tale!.who, ...(m.tale!.open ?? []).filter(l => !l[2]).map(l => l[0])])].filter(k => !['me', 'voice', 'tape', 'radio'].includes(k)); }
  private beside(x: number, z: number, k = 0, r = 1.45): XZ { const L = this.h.w.levels, y = L.ground(x, z, 3); for (let i = 0; i < 24; i++) { const a = 0.6 + k * 0.62 + i * 0.52, p: XZ = [x + Math.sin(a) * r, z + Math.cos(a) * r]; if (L.free(p[0], y, p[1], 0.32) && Math.abs(L.ground(p[0], p[1], y) - y) < 0.3 && [...this.on.values()].every(e => Math.hypot(e.s.pos.x - p[0], e.s.pos.z - p[1]) > 0.55)) return p; } return L.nearestFree(x + r, y, z, 0.3); }
  private bring(who: string, x: number, z: number, k = 0): Extra | null { this.send(who); const [a, b] = this.beside(x, z, k), e = this.cast.take(who, a, b, Math.atan2(x - a, z - b)); if (e) this.on.set(who, e); return e; }
  private send(who: string) { const e = this.on.get(who); if (e) { this.cast.drop(e); this.on.delete(who); } }
  /** the first job of each that is still to be done */
  private offers(): Mission[] { const out: Mission[] = [], had = new Set<string>(), done = this.h.done(); for (const m of MISSIONS) if (m.tale && !(m.id in done) && this.h.open(m) && !had.has(m.tale.who)) { had.add(m.tale.who); out.push(m); } return out; }
  private stands() {
    const p = this.h.pos, job = this.h.job(); if (job) { if (!job.tale) for (const [k, e] of [...this.on]) if (e.s.pos.distanceTo(p) > 60) this.send(k); return; }
    const want = new Map<string, Mission>(); for (const m of this.offers()) if (dist(this.h.place(m.start), p) < 130) for (const k of this.givers(m)) want.set(k, m);
    for (const [k, e] of [...this.on]) if (!want.has(k) && e.s.pos.distanceTo(p) > 45) this.send(k); for (const [k, m] of want) { const [x, z] = this.h.place(m.start), e = this.on.get(k); if (!e || (Math.hypot(e.s.pos.x - x, e.s.pos.z - z) > 6 && e.s.pos.distanceTo(p) > 45)) this.bring(k, x, z, this.givers(m).indexOf(k)); }
  }
  /** a scene at that place; the player stands on it, whoever is meant beside it */
  private scene(lines: Line[], x: number, z: number, who: string[], then: () => void) {
    who.forEach((k, i) => { const e = this.on.get(k); if (!e || Math.hypot(e.s.pos.x - x, e.s.pos.z - z) > 3.2) this.bring(k, x, z, i); }); const all = who.map(k => this.on.get(k)).filter((e): e is Extra => !!e); if (!all.length) { this.talk.say(lines, then); return; }
    for (const e of all) { e.way = []; e.after = 0; this.cast.face(e, x, z); } const f = all[0].s.pos; this.h.stand(x, z, Math.atan2(f.x - x, f.z - z)); this.talk.scene(lines, { me: this.h.hero(), ...Object.fromEntries(all.map(e => [e.who, e.s])) }, then);
  }
  /** nobody about: those who stand or walk on the campus are off until the chapter is over */ private off: Someone[] = [];
  empty(on: boolean) {
    const l = this.h.w.people.list; if (!on) { l.push(...this.off); this.off = []; return; } if (this.off.length) return;
    const ours = new Set<Someone>(this.cast.company); for (let i = l.length - 1; i >= 0; i--) { const s = l[i]; if (ours.has(s) || s.unseen || s.pose === 'sit' || s.pose === 'chair' || s.pos.y > 1.6) continue; l.splice(i, 1); this.off.push(s); } this.street?.show(false);
  }
  /** what is said when a job is given out */
  open(m: Mission, then: () => void) { this.events.clear(); this.talk.hush(); if (m.tale!.hour !== undefined) this.h.w.setTime(m.tale!.hour); if (m.tale!.alone) this.empty(true); const [x, z] = this.h.place(m.start); this.scene(m.tale!.open!, x, z, this.givers(m), then); }
  /** the job is over, one way or the other */
  quit(m: Mission | null = null) { this.held = false; this.plot.off(); if (this.off.length) { this.empty(false); this.street?.show(true); } this.phase = 0; for (const k of this.riders) this.send(k); this.riders = []; if (this.rivals.on || this.rivals.waiting || this.rivals.flee) { if (m) this.rivals.stop(); else this.rivals.clear(); } this.put('race', ''); this.put('mid', ''); this.put('bar', ''); if (this.van?.lane) this.van.want = 9; for (const e of this.on.values()) e.after = 0; if (m?.tale?.end) this.talk.say(m.tale.end); else if (!m) this.talk.hush(); this.free = m?.tale ? 6.5 : 0; if (m?.tale) this.events.rest(45); }

  private abreast = 0; private stood = 0; private lap = 0; private cry = 0;
  /** a step of the story begins */
  aim(s: Own) {
    const h = this.h, w = h.w; this.phase = 0; this.t = 0; this.lost = this.wary = 0; const spot = (q: Spot) => h.place(q);
    if (twists(s)) { this.plot.aim(s); return; }
    if (s.do === 'talk') { const v = this.plot.car ?? this.van, [x, z] = s.to === 'runner' ? [h.pos.x, h.pos.z] as XZ : s.to === 'van' ? (v ? w.levels.nearestFree(wx(-0.6), 0, v.pos.z + 1, 0.3) : spot([-0.6, 700])) : spot(s.to); if (s.to === 'runner') { const e = this.on.get('shade') ?? this.on.get(s.who); for (const [i, k] of (s.with ?? []).entries()) this.bring(k, x, z, i + 2); if (e) { this.on.delete('shade'); this.on.set(s.who, e); e.who = s.who; } else this.bring(s.who, x, z); } else [s.who, ...(s.with ?? [])].forEach((k, i) => this.bring(k, x, z, i)); this.at = [x, z]; h.goal(x, z, 1.7); }
    if (s.do === 'pick') { const [x, z] = spot(s.to), f = spot(s.foot); s.who.forEach((k, i) => { this.send(k); const e = this.cast.take(k, f[0], f[1] + i * 0.8, Math.atan2(x - f[0], z - f[1])); if (e) { this.cast.pose(e, 'talk'); this.on.set(k, e); } }); this.at = [x, z]; h.goal(x, z, 6.5); }
    if (s.do === 'drop') { this.at = spot(s.to); h.goal(...this.at, s.r ?? 7); }
    if (s.do === 'lead') { this.at = spot(s.to); h.goal(...this.at, 2.4); s.who.forEach((k, i) => { if (!this.on.has(k)) this.bring(k, ...spot(s.from), i); }); this.cast.follow(s.who.map(k => this.on.get(k)).filter((e): e is Extra => !!e)); }
    if (s.do === 'tail') { this.plot.car = null; /* the one of another chapter, standing who knows where */ if (this.van) h.phys?.moved(this.van); this.van = w.traffic.enter(2, 0, h.pos.z + 330 + 440 + 42, 9.2, '#e3a21a', this.van); this.since = this.van.at; this.talk.say(s.lines); }
    if (s.do === 'race') { this.stood = this.lap = this.cry = 0; const j = h.job(), k = j?.tale && this.beaten.id === j.id ? 1 - 0.06 * Math.min(4, this.beaten.n) : 1; this.rivals.start(s.course, s.n, s.pace.map(p => p * k)); const g = this.rivals.grid; this.at = [g.x, g.z]; h.goal(...this.at, 5.5, 5); }
  }
  private at: XZ = [0, 0]; private draft = false;
  /** true once it is done */
  step(s: Own, dt: number): boolean {
    if (twists(s)) return this.plot.step(s, dt); const h = this.h, p = h.pos, r = h.ride(), near = dist(this.at, p); this.t += dt;
    if (s.do === 'talk') { if (this.phase) return this.phase === 2; if (near > (s.to === 'van' ? 4.5 : 2.4)) return false; if (r) { if (this.t > 2) { this.t = 0; h.toast('先下车再说', 2); } return false; } this.phase = 1; if (s.show) h.fireworks(...this.at); this.scene(s.lines, ...this.at, [s.who, ...(s.with ?? [])], () => { this.phase = 2; }); return false; }
    if (s.do === 'pick' || s.do === 'drop') {
      if (!this.phase) { if (near > (s.do === 'drop' ? s.r ?? 7 : 6.5)) return false; if (!r?.car) { if (this.t > 2.5) { this.t = 0; h.toast('要开车来，才坐得下', 2); } return false; } if (Math.abs(r.v) > 1.4) { if (this.t > 2) { this.t = 0; h.toast('停稳，等他们上下车', 1.6); } return false; }
        this.phase = 1; this.t = 0; this.held = true; const c = Math.cos(r.body.yaw), q = Math.sin(r.body.yaw), door = (side: number, i: number): XZ => [r.body.pos.x + c * (r.wide + 0.45) * side - q * i * 0.9, r.body.pos.z - q * (r.wide + 0.45) * side - c * i * 0.9];
        if (s.do === 'pick') s.who.forEach((k, i) => { const e = this.on.get(k); if (!e) return; const d = e.s.pos, side = Math.sign((d.x - r.body.pos.x) * c - (d.z - r.body.pos.z) * q) || 1; this.cast.send(e, [door(side, i)], 2.1); });
        else { this.riders.forEach((k, i) => { const side = i % 2 ? -1 : 1, d = door(side, i >> 1), e = this.cast.take(k, d[0], d[1], r.body.yaw + side * Math.PI / 2); if (e) { this.on.set(k, e); this.cast.send(e, [this.beside(d[0] + c * side * 1.6, d[1] - q * side * 1.6, i, 0.6)], 1.3); } }); this.riders = []; if (s.show) h.fireworks(...this.at); } }
      if (s.do === 'pick') { const l = s.who.map(k => this.on.get(k)).filter((e): e is Extra => !!e); if (this.t < 7 && l.some(e => e.way.length)) return false; for (const k of s.who) { this.send(k); this.riders.push(k); } } else if (this.t < 1.6) return false;
      this.held = false; this.talk.say(s.lines); return true;
    }
    if (s.do === 'lead') { const l = s.who.map(k => this.on.get(k)).filter((e): e is Extra => !!e), far = l.reduce((m, e) => Math.max(m, e.s.pos.distanceTo(p)), 0); if (this.t > 4) { if (r) { this.t = 0; h.toast('他们是走路来的，下车一起走', 2.4); } else if (far > 22) { this.t = 0; h.toast('他们落在后面了，等一等', 2.4); } } if (near > 2.6 || far > 8) return false; this.talk.say(s.lines); return true; }
    if (s.do === 'tail') return this.tail(dt, s.far);
    if (s.do === 'race') { const R = this.rivals;
      if (R.waiting) { if (near > 5.5) return false; if (!r?.car) { if (this.t > 2) { this.t = 0; h.toast('要开车来比', 2); } return false; } this.held = true; if (Math.abs(r.v) > 1) return false; R.go(); h.goal(R.goal().x, R.goal().z, 0, 5); }
      this.held = R.hold > 0.6; if (R.hold > 0 || (this.cry -= dt) <= 0) this.put('mid', R.hold > 0.6 ? String(Math.ceil(R.hold - 0.6)) : R.hold > 0 ? '冲！' : ''); const n = Math.ceil(R.hold - 0.6); if (n !== this.phase && n >= 0) { this.phase = n; h.noise.ping(); }
      const b = R.board(); this.put('race', `<b>${R.place}<small> / ${R.of}</small></b>${b.map((q, i) => `<span>${i + 1}　${q.name === '你' ? '<u>你</u>' : q.name}</span>`).join('')}${R.on && R.time > 3 ? R.gaps().map(g => `<span class="gap">${g}</span>`).join('') : ''}<span>第 ${R.lap} / ${R.laps} 圈　光门 ${Math.min(R.gate + 1, R.total)} / ${R.total}</span>${this.draft ? '<span class="wake">跟在车尾，氮气回充中</span>' : ''}`);
      this.abreast = R.place === this.stood ? 0 : this.abreast + dt; if (R.on && R.time > 3 && this.abreast > (this.stood ? 0.5 : 0)) { /* side by side the places change hands all the time */ if (this.stood) { if (R.place < this.stood) { h.noise.combo(5 - R.place); this.cry = 1.1; this.put('mid', `<small>超过去了，第 ${R.place} 名</small>`); } else h.noise.bump(6); } this.stood = R.place; }
      if (R.on && R.lap !== this.lap) { this.lap = R.lap; if (R.lap > 1 && R.lap === R.laps) { this.cry = 1.4; this.put('mid', '<small>最后一圈！</small>'); h.noise.bell(); } }
      this.draft = false; if (r && R.on) { const k = R.wake(p, r.body.yaw, r.v); this.draft = k > 0.1; if (k > 0.1) r.nitro = Math.min(1, r.nitro + dt * 0.16 * k); }
      if (R.on) { const g = R.goal(); h.goal(g.x, g.z, 0, 5); if (R.home >= s.need) { const lost = R.place, id = h.job()?.id ?? ''; this.beaten = { id, n: this.beaten.id === id ? this.beaten.n + 1 : 1 }; this.put('race', ''); h.noise.fail(); h.failed('比赛输了', `前${NUM[s.need]}名已经冲线，你跑第 ${lost}。按 R 马上重来`); } return false; }
      this.beaten = { id: '', n: 0 }; this.put('mid', ''); this.put('race', ''); return true; }
    return false;
  }
  /** a race in a story lost so often: the others take it a little easier each time, so that the story goes on */ private beaten = { id: '', n: 0 };
  private tail(dt: number, far: number): boolean {
    const v = this.van!, h = this.h, d = v.pos.distanceTo(h.pos); if (this.phase === 2) return true; h.goal(v.pos.x, v.pos.z, 0, 3);
    if (!v.lane) { this.put('bar', ''); h.noise.fail(); h.failed('撞上面包车了', '跟车别贴太近，可以马上重来'); return false; }
    if (this.phase === 1 || v.at - this.since > far || v.at > 1150) { this.phase = 1; this.put('bar', '面包车靠边停下了'); v.want = Math.max(0.05, v.want - 2.4 * dt); v.off = Math.min(1.5, v.off + dt * 0.5); if (v.v < 0.25) { this.h.w.traffic.knock(v); this.phase = 2; this.put('bar', ''); } return false; }
    this.lost = d > 95 ? this.lost + dt : Math.max(0, this.lost - dt * 2); this.wary = d < 10 ? this.wary + dt : Math.max(0, this.wary - dt); this.put('bar', `${d > 78 ? '快跟丢了，加速！' : d < 13 ? '太近了，慢一点' : '保持距离，跟着它'}<i><u style="left:${Math.round(THREE.MathUtils.clamp(d / 100, 0, 1) * 100)}%"></u></i>`);
    if (this.lost > 5) { this.put('bar', ''); h.noise.fail(); h.failed('跟丢了', '面包车开远了，可以马上重来'); } else if (this.wary > 4) { this.put('bar', ''); h.noise.fail(); h.failed('贴得太近了', '师傅以为有人别他的车，一踩油门走了。可以马上重来'); } return false;
  }

  /* ---- a car lent by its driver ---- */
  /** the car whose driver could be asked */
  asked(): Vehicle | null { return this.h.job()?.sneak || this.h.pos.y > 0.6 ? null : this.h.w.traffic.waiting(this.h.pos.x, this.h.pos.z); }
  borrow(v: Vehicle) {
    const w = this.h.w, lane = v.lane!, s = Math.sin(v.yaw), c = Math.cos(v.yaw), wide = carSpec(v.kind).W / 2 + 0.45, man = Math.random() < 0.6, who = man ? 'driver' : 'lady', x = v.pos.x + c * wide, z = v.pos.z - s * wide; w.traffic.knock(v); v.from = undefined; v.astray = false; v.v = 0; this.h.phys?.moved(v); this.borrowed.push({ v, lane });
    const e = this.cast.take(who, x, z, v.yaw + Math.PI / 2); if (!e) return; this.drivers.push(e); this.bubbles.say(e.s, ['行，你先开，回头停路边就好！', '急用是吧？开慢点啊！', '借你开一会儿，别刮了啊！', '学校的吧？拿去用，注意安全！'][Math.floor(Math.random() * 4)], 4.5);
    const back = v.half + 0.9, west = v.pos.x < wx(14), road = v.pos.x < wx(40), out: XZ = road ? w.levels.nearestFree(wx(west ? -0.8 : 29.4), 0, v.pos.z - c * back, 0.3) : w.levels.nearestFree(x + c * 2, 0, z - s * 2, 0.3); this.cast.send(e, road ? [[x - s * back, z - c * back], out] : [out], 1.7);
  }
  private returns() {
    const p = this.h.pos, own = this.h.ride()?.body; for (const b of [...this.borrowed]) { const v = b.v; if (v.lane) { this.borrowed.splice(this.borrowed.indexOf(b), 1); continue; } if (v === own || v.pos.distanceTo(p) < 130) continue; v.from = b.lane; if (this.h.w.traffic.rejoin(v, p.x, p.z)) { this.h.phys?.moved(v); this.borrowed.splice(this.borrowed.indexOf(b), 1); } else v.from = undefined; }
    for (const e of [...this.drivers]) if (e.s.pos.distanceTo(p) > 60) { this.cast.drop(e); this.drivers.splice(this.drivers.indexOf(e), 1); }
  }

  /* ---- each picture ---- */
  /** the player neither walks nor drives while a scene is on */ get film() { return this.talk.film; }
  /** for the foot of the screen */ get task() { return this.events.now?.task ?? ''; }
  /** what there is to do in this step now, where that is not what its name says */ get now() { return this.rivals.on && !this.rivals.waiting && this.h.job() ? (this.rivals.last ? '最后一道光门，冲线！' : '按顺序穿过光门') : ''; }
  get ask() { const a = this.events.now?.ask; return a ? `<kbd>E</kbd> ${a}` : ''; }
  honk() { this.street?.honk(); }
  /** keys that mean something here; true: taken */
  key(code: string): boolean {
    if (this.talk.film) { if (code === 'Space' || code === 'Enter' || code === 'KeyE' || code === 'KeyF') this.talk.skip(); return true; }
    if (this.plot.key(code)) return true; if (code === 'KeyY' && this.talk.answer()) return true; const e = this.events.now; if (code === 'KeyE' && e?.ask && e.press && !this.h.job()) { e.press(); return true; } return false;
  }
  update(dt: number) {
    const h = this.h, p = h.pos, w = h.w; this.T += dt; this.talk.update(dt); if (this.film) { this.cast.update(dt, p); return; }
    const r = h.ride(), job = h.job(); this.cast.update(dt, p); if ((this.look += dt) > 0.6) { this.look = 0; this.stands(); this.returns(); this.rivals.sweep(p); }
    const run = this.rivals.on || this.rivals.cars.length > 0; if (run) this.rivals.update(dt, p, r ? r.wide : 0.3, r?.body ?? null);
    const idle = !job && h.idle(), quiet = idle && !this.talk.ring && !this.film; this.events.update(dt, idle); this.calls(dt, quiet && !this.events.now && !this.talk.busy);
    const e = this.events.now?.at(); if (e) this.light.at(e[0], w.people.ground(e[0], e[1]), e[1], this.events.now!.begun || r ? 3 : 1.4, 2.6, '#3fe0c5'); else this.light.off();
    const done = h.done(); let storyDone = 0; for (const m of MISSIONS) if (m.tale && !m.tale.side && m.id in done) storyDone++;
    this.things.update(this.T); this.street?.update(dt, p, h.speed(), !!r, h.drift(), w.camera, h.mood(), w.people.list, storyDone); this.bubbles.update(dt, w.camera, q => this.sees(q)); this.roar.update(dt, w.camera, h.noise.audio, r?.body ?? null, h.inside());
  }
  /** none but those who speak stand in the picture there, and no car */
  private alone(p: THREE.Vector3) { for (const v of this.h.w.traffic.all) { const dx = v.pos.x - p.x, dz = v.pos.z - p.z; if (Math.abs(dx) > 7 || Math.abs(dz) > 7 || p.y - v.pos.y > 2.1) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); if (Math.abs(dx * s + dz * c) < v.half + 0.35 && Math.abs(dx * c - dz * s) < 1.35) return false; } for (const s of this.h.w.people.list) if (Math.abs(s.pos.x - p.x) < 0.7 && Math.abs(s.pos.z - p.z) < 0.7 && ![...this.on.values()].some(e => e.s === s)) return false; return true; }
  private _p = new THREE.Vector3();
  private sees(q: THREE.Vector3) { const c = this.h.w.camera.position, n = Math.ceil(c.distanceTo(q) / 0.8); for (let i = 1; i < n; i++) { const p = this._p.lerpVectors(c, q, i / n); if (this.h.w.grid.tall(p.x, p.z) && this.h.w.roofs.at(p.x, p.z) > p.y) return false; } return true; }
  /** somebody of the story rings up once the player has nothing to do */
  private calls(dt: number, free: boolean) {
    if (!free) return; if ((this.free += dt) < 9) return; const m = this.offers().find(m => !m.tale!.side && (m.tale!.call || m.tale!.now) && (this.called.get(m.id) ?? -1e9) < this.T - 150); if (!m) return; this.called.set(m.id, this.T); this.events.rest(20); if (m.tale!.now) { this.talk.call(m.tale!.who, () => this.h.begin(m), () => { this.called.set(m.id, this.T - 120); this.h.tell(`${WHO[m.tale!.who].name}来过电话，没有接到`); }); return; } if (dist(this.h.place(m.start), this.h.pos) < 12) return;
    this.talk.call(m.tale!.who, () => this.talk.say(m.tale!.call!, () => { if (!this.h.job()) this.h.guide(this.h.place(m.start), m.name, m); }, true), () => this.h.tell(`${WHO[m.tale!.who].name}来过电话，没有接到。去${m.name}的光圈处找`));
  }
  blips(): Blip[] { const out: Blip[] = [], e = this.events.now?.at(); if (e) out.push({ x: e[0], z: e[1], kind: 'event' }); if (this.rivals.on || this.rivals.flee) for (const v of this.rivals.cars) out.push({ x: v.pos.x, z: v.pos.z, kind: 'rival' }); return out; }
  /** active story/side NPCs currently standing in the campus, for Detroit 3D investigation scan */
  castList(): { who: string; s: Someone }[] { return [...this.on.entries()].map(([who, e]) => ({ who, s: e.s })); }
}

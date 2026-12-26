import * as THREE from 'three';
import { Arches } from '../game/arches';
import { COURSES, type Course } from '../game/rivals';
import { wx, wz } from '../world/layout';
import { BOYS, GIRLS, type Someone } from '../world/people';
import type { Lane } from '../world/traffic';
import type { Blip } from '../game/map';
import { nameOf, type Peer, type Room, type Round } from './room';
import type { Friends } from './friends';
import type { Stage } from './index';

/* Games for a whole room. The host only says which game began when and who is in it; every player works out the rest from that and from what the others tell
   of themselves, so nothing waits for the host and a new host simply goes on. Times are on the host's clock. */
export const TRACKS: { name: string; course: Course; about: string }[] = [
  { name: '国泰路两圈', course: 'road', about: '两圈掉头弯，路上有车流' }, { name: '国泰路长途', course: 'long', about: '一去一回，直道最长' }, { name: '操场三圈', course: 'track', about: '在跑道上绕圈，没有车流' }];
/** middle in survey metres, radius in metres */
export const PLACES: { name: string; at: [number, number]; r: number }[] = [{ name: '公园和喷泉', at: [205, 303], r: 46 }, { name: '集会广场', at: [284, 345], r: 52 }, { name: '综合楼前', at: [196, 268], r: 50 }];
export const COLORS = ['#c81d25', '#1c5fd0', '#e6b800', '#168a53', '#7c3aed', '#f97316', '#e9edf2', '#0ea5b7'];
const LEAD = 7000, HIDE = 25000, SEEK = 180000, REST = 12000, LONGEST = 420000, LATE = 12000, REACH = 2.6;
const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class Party {
  round: Round | null = null; /** he takes part */ private inIt = false; private last = 0; private lane: Lane | null = null; private from = 0; private end = 0; private gates: number[] = []; private gate = 0; /** metres along the race */ way = 0;
  private arches: Arches; private p = new THREE.Vector3(); private q = new THREE.Vector3(); private beep = 0; private over = 0; private out = 0; private stun = 0; private misses = 0; private cough = 0; private marks: { x: number; z: number; until: number }[] = []; private closing = 0; private body = 0; private paid = false; private stance = 0; private foundBy = '';
  constructor(private s: Stage, private room: Room, private friends: Friends) { this.arches = new Arches(s.w.live); }

  get on() { return !!this.round && this.inIt; } get racing() { return this.on && this.round!.kind === 'race'; } get hiding() { return this.on && this.round!.kind === 'hide'; }
  /** ms since the game began, negative before */ private get t() { return this.round ? this.room.clock - this.round.t0 : 0; }
  private get place() { const q = PLACES[this.round!.pick % PLACES.length]; return { x: wx(q.at[0]), z: wz(q.at[1]), r: q.r + Math.max(0, this.round!.who.length - 3) * 5 }; }
  /** he looks for the others: from the start, or since he was found himself */ private get seeks() { return this.hiding && (this.round!.seek === this.room.id || this.room.info.c > 0); }
  /** neither walks nor drives now */ get held() { return this.on && !this.over && (this.racing ? this.t < 0 : (this.blind || this.room.now() < this.stun)); }
  /** the seeker counts with his eyes shut */ get blind() { return this.hiding && !this.over && this.round!.seek === this.room.id && this.t >= 0 && this.t < HIDE; }
  /** he hides, and being looked for he goes at the pace of the pupils unless he runs */ get stroll() { return this.secret && !this.seeks && this.t > HIDE; }
  /** names are hidden */ get secret() { return this.hiding && !this.over; }
  known(id: number) { if (!this.hiding) return true; const p = this.room.peers.get(id), me = this.seeks, he = this.round!.seek === id || (p?.info?.c ?? 0) > 0; return he && (me || this.t > HIDE); }
  private name(id: number) { return id === this.room.id ? '你' : nameOf(this.room.peers.get(id)?.info?.n ?? 0); }
  /** still in the room, and in this game: whoever missed the start (a hitch, a job just begun) no longer counts once it is well under way */
  private here(id: number) { if (id === this.room.id) return true; const p = this.room.peers.get(id); return !!p && (this.t < LATE + 3000 || p.info?.r === this.round!.id); }

  /* ---- host ---- */
  /** who can join in: here, and not in the middle of a job */
  ready() { return [...(this.s.busy() ? [] : [this.room.id]), ...[...this.room.peers.values()].filter(p => p.info && !p.info.b).map(p => p.id)]; }
  begin(kind: Round['kind'], pick: number): string {
    const who = this.ready(); if (!this.room.mine) return '只有房主能开局'; if (this.round) return '这一局还没结束'; if (this.s.busy()) return '先做完或放弃手上的任务'; if (who.length < 2) return this.room.peers.size ? '朋友还在做任务，等一等' : '至少要两个人，先把房间码发给朋友';
    who.sort(() => Math.random() - 0.5); this.room.info.g = { id: Math.floor(Math.random() * 1e9), kind, t0: this.room.clock + LEAD, pick, who, seek: kind === 'hide' ? who[0] : 0 }; this.take(this.room.info.g); this.room.tell(); return '';
  }
  stop() { if (this.room.mine) { this.room.info.g = null; this.room.tell(); this.clear(); } }

  /* ---- everybody ---- */
  /** news from the host */
  news(p: Peer) { if (p.id !== this.room.host || !p.info) return; const g = p.info.g; if (!g) { if (this.round && !this.over) { const t = this.room.now(); this.none ||= t; if (t - this.none > 2500) { this.clear(); this.s.toast('房主结束了这一局', 3); } } return; } this.none = 0; if (g.id === this.last) return; if (this.room.clock - g.t0 > LATE) { this.last = g.id; return; } this.take(g); }
  /** the host is gone: whoever is host now tells of the game that goes on, on his own clock */
  heir(before: number) { if (this.round) { const t0 = this.round.t0 - before + this.room.clock; this.round = { ...this.round, t0 }; } if (this.room.mine) { this.room.info.g = this.over ? null : this.round; this.room.tell(); } }
  /** since when the host has known of no game */ private none = 0;
  private take(g: Round) {
    this.wipe(); this.round = { ...g }; this.last = g.id; this.inIt = g.who.includes(this.room.id) && this.s.on() && !this.s.busy(); if (!this.inIt) { this.s.toast(g.kind === 'race' ? '朋友们开始飙车了，你可以在旁边看' : '朋友们开始捉迷藏了，下一局再加入', 4); return; }
    const I = this.room.info; I.r = g.id; I.f = 0; I.c = 0; this.gate = 0; this.way = 0; this.over = 0; this.beep = 99; this.paid = false; this.closing = 0; this.misses = 0; this.out = 0; this.cough = 0; this.foundBy = ''; this.s.free();
    if (g.kind === 'race') {
      const c = COURSES[TRACKS[g.pick % TRACKS.length].course] as { pts: readonly (readonly [number, number])[]; from: number; to: number; end?: number; south?: boolean }, l = this.lane = this.s.w.traffic.course(c.pts.map((q): [number, number] => [q[0], q[1]])); this.from = c.from; this.end = c.to || this.near(l, wx(c.south ? 8.55 : 19.45), wz(c.end!), l.total * 0.55);
      const m = Math.max(3, Math.round((this.end - this.from) / 85)); this.gates = Array.from({ length: m }, (_, i) => this.from + (this.end - this.from) * (i + 1) / m);
      const k = g.who.indexOf(this.room.id), yaw = this.s.w.traffic.along(l, Math.max(1, this.from - 4 - (k >> 1) * 5.4), this.p), side = k & 1 ? 1.75 : -1.75; this.s.board(5, this.p.x - Math.cos(yaw) * side, this.p.z + Math.sin(yaw) * side, yaw, COLORS[k % COLORS.length]);
      this.s.title('一起飙车', `${TRACKS[g.pick % TRACKS.length].name}，穿过 ${m} 道光门冲线。大家的车一样快，朋友的车互相碰不到`);
    } else {
      const c = this.place, k = g.who.indexOf(this.room.id), a = k / g.who.length * 6.283; this.s.stand(c.x + Math.sin(a) * 3, c.z + Math.cos(a) * 3, a); const all = [...BOYS, ...GIRLS]; this.body = all[Math.floor(Math.random() * all.length)]; this.s.dress(this.body);
      this.s.title('校园捉迷藏', g.seek === this.room.id ? '你来找！先闭眼数 25 秒，再把混在同学里的朋友认出来，认错要罚停' : `${this.name(g.seek)}来找你。25 秒内藏好：躲起来，或者站进同学堆里装成同学`);
    }
    this.room.tell();
  }
  private near(l: Lane, x: number, z: number, after: number) { let bd = 1e9, at = 0; for (let i = 0; i < l.pts.length; i++) { if (l.len[i] < after) continue; const d = (l.pts[i].x - x) ** 2 + (l.pts[i].z - z) ** 2; if (d < bd) { bd = d; at = l.len[i]; } } return at; }
  /** the game is over or left: everything as before */
  clear() { this.wipe(); if (this.room.info.g) { this.room.info.g = null; this.room.tell(); } }
  private wipe() { const was = this.on; this.arches.off(); this.lane = null; this.marks = []; this.stun = 0; this.over = 0; this.room.info.f = this.room.info.c = this.room.info.r = 0; this.way = 0; this.stance = 0; this.s.pose(null); this.s.panel('', ''); this.s.ask(''); this.s.shut(false); const race = was && this.round!.kind === 'race'; this.round = null; this.inIt = false; this.none = 0; if (!was) return; this.s.dress(null); if (race) this.s.unboard(); /* only now does the car get its owner's tuning back */ this.s.resume(); }

  /** seconds of somebody's finish, 0 before */ private done(id: number) { return id === this.room.id ? this.room.info.f : this.room.peers.get(id)?.info?.f ?? 0; }
  private far(id: number) { return id === this.room.id ? this.way : this.friends.all.get(id)?.now?.way ?? 0; }
  /** the order at this moment */
  board() { return this.round!.who.filter(i => this.here(i)).sort((a, b) => { const x = this.done(a), y = this.done(b); return x && y ? x - y : x ? -1 : y ? 1 : this.far(b) - this.far(a); }); }
  private free() { return this.round!.who.filter(i => i !== this.round!.seek && this.here(i) && !(i === this.room.id ? this.room.info.c : this.room.peers.get(i)?.info?.c)); }

  update() {
    const g = this.round; if (!g) return; if (!this.inIt) { if (this.t > LONGEST + REST) this.clear(); return; }
    if (this.over) { if (this.room.now() > this.over) this.clear(); else this.scores(); return; } const t = this.t, n = Math.ceil(-t / 1000);
    if (t < 0) { if (n <= 3 && n !== this.beep) { this.beep = n; this.s.noise.ping(); } }
    if (g.kind === 'race') this.race(t, n); else this.hide(t);
  }
  private race(t: number, n: number) {
    const s = this.s, l = this.lane!, I = this.room.info, me = s.pos; if (t >= 0 && this.beep !== 0) { this.beep = 0; s.noise.pass(); }
    if (!I.f && t >= 0) {
      s.w.traffic.along(l, this.gates[this.gate], this.p); let d = Math.hypot(this.p.x - me.x, this.p.z - me.z);
      if (d < 10) { s.noise.ping(); if (++this.gate >= this.gates.length) { I.f = Math.round(t) / 1000; this.way = this.end; this.room.tell(); s.noise.unlock(); s.title('冲线！', `用时 ${I.f.toFixed(1)} 秒，等朋友们跑完`); this.arches.off(); } else { s.w.traffic.along(l, this.gates[this.gate], this.p); d = Math.hypot(this.p.x - me.x, this.p.z - me.z); } }
      if (!I.f) this.way = Math.max(this.gate ? this.gates[this.gate - 1] : 0, this.gates[this.gate] - d);
    }
    if (!I.f) for (const i of [0, 1] as const) { const k = this.gate + i; if (k >= this.gates.length) this.arches.off(i); else { const yaw = s.w.traffic.along(l, this.gates[k], this.q); this.arches.at(i, this.q, yaw, k === this.gates.length - 1); } }
    const b = this.board(), all = b.every(i => this.done(i)), first = b.some(i => this.done(i)); if (first && !this.closing) this.closing = t + 60000;
    s.panel(t < 0 ? (n <= 3 ? String(n) : `<small>${n}</small>`) : t < 900 ? '冲！' : '', `<strong>${b.indexOf(this.room.id) + 1}<small> / ${b.length}</small></strong>${b.map((i, k) => `<span class="${i === this.room.id ? 'me' : ''}">${k + 1}　${this.name(i)}${this.done(i) ? `　${this.done(i).toFixed(1)} 秒` : ''}</span>`).join('')}<span>光门 ${Math.min(this.gate + 1, this.gates.length)} / ${this.gates.length}</span>${this.closing && !all ? `<span>还有 ${mmss(this.closing - t)} 收车</span>` : ''}${I.f ? '' : '<span><kbd>R</kbd> 卡住了回到路上</span>'}`);
    if (all || b.length < 2 || (this.closing && t > this.closing) || t > LONGEST) this.finish(b.length < 2 ? '朋友都离开了' : b[0] === this.room.id ? '你赢了！' : `${this.name(b[0])}第一`, b.map((i, k) => `${k + 1}. ${this.name(i)}${this.done(i) ? ` ${this.done(i).toFixed(1)} 秒` : ' 未完成'}`).join('　'), b.length < 2 ? 0 : [3, 2, 1][b.indexOf(this.room.id)] && I.f ? [3, 2, 1][b.indexOf(this.room.id)] : 0);
  }
  private hide(t: number) {
    const s = this.s, g = this.round!, I = this.room.info, c = this.place, me = s.pos, seek = this.seeks, now = this.room.now(), left = this.free(); s.shut(this.blind);
    if (t >= HIDE && this.beep !== -1) { this.beep = -1; s.noise.bell(); if (!seek) s.toast('他开始找了！慢慢走才像个同学，按住 Shift 才会跑', 4); else if (g.seek === this.room.id) s.toast('开始找！走近可疑的人，按 <b>E</b> 认人', 5); }
    // the ring: whoever stays outside is out
    const off = Math.hypot(me.x - c.x, me.z - c.z) - c.r; if (off > 0 && !I.c && t > 0) { if (!this.out) this.out = now; else if (now - this.out > 8000) { this.out = 0; if (seek) s.stand(c.x, c.z, 0); else this.caught('跑出圈子太久'); } } else this.out = 0;
    // now and then somebody who hides has to cough
    const k = Math.floor((t - HIDE) / 35000); if (t > HIDE && k > this.cough) { this.cough = k; this.marks = left.map((i, j) => { const p = i === this.room.id ? me : this.friends.all.get(i)?.at ?? me, h = Math.sin(g.id * 0.001 + k * 7.3 + j * 3.1) * 43758.5, a = h - Math.floor(h); return { x: p.x + Math.sin(a * 6.28) * 7 * a, z: p.z + Math.cos(a * 6.28) * 7 * a, until: now + 6000 }; }); s.noise.bump(1.2); s.toast(seek ? '有人咳嗽了，看小地图上的圈' : '你忍不住咳了一声，位置露出来一点，快换个地方', 4); } this.marks = this.marks.filter(m => m.until > now);
    const head = t < 0 ? `<strong>${Math.ceil(-t / 1000)}</strong><span>马上开始</span>` : t < HIDE ? `<strong>${mmss(HIDE - t)}</strong><span>${seek ? '闭眼数数' : '快藏好'}</span>` : `<strong>${mmss(HIDE + SEEK - t)}</strong><span>还有 ${left.length} 人没找到</span>`;
    s.panel(this.blind ? `<small>闭眼数数　${Math.ceil((HIDE - t) / 1000)}</small>` : now < this.stun ? '<small>认错人了，正在道歉</small>' : this.out ? `<small>出圈了，${Math.ceil((8000 - now + this.out) / 1000)} 秒内回去</small>` : '', `${head}${g.who.filter(i => this.here(i)).map(i => `<span class="${i === this.room.id ? 'me' : ''}">${i === g.seek ? '找' : left.includes(i) ? '藏' : '已找到'}　${this.name(i)}</span>`).join('')}${seek ? '' : `<span><kbd>G</kbd> 换个姿势装同学</span>`}`);
    s.ask(seek && t > HIDE && now > this.stun && this.suspect() ? '<kbd>E</kbd> 就是你！' : '');
    if (t < 0) return; const gone = !g.who.some(i => this.here(i) && !left.includes(i));
    if (gone || g.who.filter(i => this.here(i)).length < 2) this.finish('找的人离开了', '这一局不算', 0); else if (!left.length) this.finish(I.c || g.seek !== this.room.id ? '全都找到了' : '你把大家全找到了！', `用时 ${mmss(t - HIDE)}`, g.seek === this.room.id ? 3 : 0); else if (t > HIDE + SEEK) this.finish(left.includes(this.room.id) ? '你藏到了最后！' : '时间到', `没被找到的：${left.map(i => this.name(i)).join('、')}`, left.includes(this.room.id) ? 3 : 0);
  }
  private verdict = '';
  /** who has how many points; what the others won comes in a moment later */
  private scores() { this.s.panel('', `<strong>${this.verdict}</strong>${this.round!.who.filter(i => this.here(i)).map(i => `<span class="${i === this.room.id ? 'me' : ''}">${this.name(i)}　${(i === this.room.id ? this.room.info.s : this.room.peers.get(i)?.info?.s) ?? 0} 分</span>`).join('')}`); }
  private finish(a: string, b: string, points: number) { if (this.over) return; this.over = this.room.now() + REST; if (!this.paid && points) { this.paid = true; this.room.info.s += points; } this.s.title(a, b + (points ? `　积分 +${points}` : '')); this.s.ask(''); this.s.shut(false); this.arches.off(); if (points === 3) this.s.noise.unlock(); else this.s.noise.ping(); this.verdict = a; this.scores(); this.room.tell(); }

  /** whoever he stands before and looks at, friend or not */
  private suspect(): Someone | null {
    const s = this.s, p = s.pos, l = s.look(), fx = -Math.sin(l), fz = -Math.cos(l); let best: Someone | null = null, bd = REACH;
    for (const g of [s.w.people.list, s.w.people.guests]) for (const q of g) { if (q.unseen || q === s.hero()) continue; const dx = q.pos.x - p.x, dz = q.pos.z - p.z, d = Math.hypot(dx, dz); if (d > bd || Math.abs(q.pos.y - s.hero().pos.y) > 1.2 || (d > 0.7 && (dx * fx + dz * fz) / d < 0.6)) continue; bd = d; best = q; } return best;
  }
  /** true: the key was for the game */
  key(code: string): boolean {
    if (!this.on) return false; if (this.over) return false; const t = this.t;
    if (this.racing) { if (code === 'KeyR') { if (!this.room.info.f && t > 0 && this.lane) { const at = Math.max(this.from, this.way), yaw = this.s.w.traffic.along(this.lane, at, this.p); this.s.right(this.p.x, this.p.z, yaw); } return true; } return code === 'KeyF' || code === 'KeyE' || code === 'KeyX' || code === 'KeyT'; }
    if (code === 'KeyE' && this.seeks && t > HIDE && this.room.now() > this.stun) {
      const q = this.suspect(); if (!q) return true; const f = [...this.friends.all.values()].find(f => f.man === q), id = f?.peer.id;
      if (id !== undefined && this.free().includes(id)) { this.room.say({ found: id }); this.s.noise.unlock(); this.s.toast(`找到了 <b>${this.name(id)}</b>！`, 3); f!.peer.info!.c = 1; }
      else if (id === undefined) { this.misses++; this.stun = this.room.now() + 4000; this.s.noise.fail(); this.s.calm(); this.s.toast('认错人了，是位普通同学。停 4 秒道个歉', 3.5); } return true;
    }
    if (code === 'KeyG' && !this.seeks) { this.stance = (this.stance + 1) % 4; this.s.pose(['idle', 'talk', 'listen', 'idle2'][this.stance]); this.s.noise.ping(); return true; }
    return ['KeyF', 'KeyE', 'KeyR', 'KeyX', 'KeyT', 'KeyQ', 'KeyG'].includes(code) || /^Digit/.test(code);
  }
  /** somebody says he has found a player */
  found(by: Peer, id: number) {
    if (!this.hiding || this.over || this.t < HIDE || !this.round!.who.includes(by.id) || (by.id !== this.round!.seek && !by.info?.c)) return; const f = this.friends.all.get(by.id);
    if (id === this.room.id) { if (this.room.info.c || this.round!.seek === id || !f || f.at.distanceTo(this.s.pos) > 9) { this.room.tell(); return; } this.foundBy = this.name(by.id); this.caught(`${this.foundBy}认出了你`); } else if (this.round!.who.includes(id)) this.s.toast(`${this.name(id)}被找到了`, 2.5);
  }
  private caught(why: string) { this.room.info.c = 1; this.stance = 0; this.s.pose(null); this.room.tell(); this.s.noise.fail(); this.s.title('被找到了', `${why}。现在和他一起找剩下的人，走近按 E 认人`); }
  blips(): Blip[] {
    const out: Blip[] = []; if (this.hiding && !this.over) { const c = this.place; out.push({ x: c.x, z: c.z, kind: 'search', r: c.r }); for (const m of this.marks) out.push({ x: m.x, z: m.z, kind: 'search', r: 9 }); }
    if (this.racing && !this.room.info.f && this.lane) { this.s.w.traffic.along(this.lane, this.gates[this.gate], this.q); out.push({ x: this.q.x, z: this.q.z, kind: 'goal' }); }
    for (const [id, f] of this.friends.all) if (f.now && (!this.secret || this.known(id))) out.push({ x: f.at.x, z: f.at.z, kind: 'friend' }); return out;
  }
}

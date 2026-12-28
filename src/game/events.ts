import type { Levels } from '../core/levels';
import { wx, wz } from '../world/layout';
import type { People } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { WHO, type Bubbles, type Cast, type Extra, type Look } from './cast';
import type { Things } from './fx';
import type { Spot } from './missions';
import type { XZ } from './nav';
import type { Ride } from './ride';
import type { Rivals } from './rivals';
import { STOPS } from './story';
import type { Talk } from './talk';

/* What happens on the way when there is no job on: somebody wants a lift, exam papers are blown about, a newcomer asks the way, a courier has left
   without the food, a driver wants a race. One thing at a time, near the player, and it may simply be passed by. */
export type Kit = {
  cast: Cast; bubbles: Bubbles; talk: Talk; rivals: Rivals; things: Things; traffic: Traffic; people: People; levels: Levels;
  me: () => { x: number; z: number; y: number; ride: Ride | null; campus: boolean; speed: number };
  route: (a: XZ, b: XZ, ride: boolean, within?: number) => number; pin: (to: XZ | null) => void; pay: (n: number, what: string, kind: 'fares' | 'helped' | 'races') => void; toast: (t: string, s?: number) => void; fail: () => void; ping: () => void;
  put: (x: number, z: number) => XZ; hold: (on: boolean) => void;
};
type Event = { /** where it is, for the map and the light */ at: () => XZ | null; task: string; /** what E does now */ ask: string; press?: () => void; /** true: over */ run: (dt: number) => boolean; end: () => void; begun: boolean };
const pick = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)], dist = (a: XZ, x: number, z: number) => Math.hypot(a[0] - x, a[1] - z), at = (s: Spot): XZ => [wx(s[0]), wz(s[1])];
const NAMES = ['乘客', '路人', '街坊', '家长'], clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** somebody in the street, a different one each time */
export const anybody = (grown = Math.random() < 0.6): Look => { const man = Math.random() < 0.5; return { name: pick(NAMES), body: grown ? (man ? 5 : 6) : man ? pick([0, 1]) : pick([2, 3, 4, 7]), tint: Math.random(), size: 0.93 + Math.random() * 0.08, ink: '#ffffff', voice: man ? 135 : 250 }; };
const SIGHTS: [string, Spot][] = [['公园喷泉', [206, 317.5]], ['综合楼', [197, 266]], ['状元湖石拱桥', [135.75, 319.7]], ['花戏楼', [299, 263.5]], ['集会广场', [272, 344]], ['新教学楼', [291, 356.5]], ['科技楼东门', [277, 299]]];
const RIDES = ['麻烦快一点，我赶时间。', '这条路我天天走，今天怎么这么堵。', '你开车挺稳的呀。', '电台里放的什么歌？还挺好听。', '听说校园电台要重新开播，是真的吗？'];

export class Events {
  now: Event | null = null; private wait = 16; private before = ''; private age = 0;
  constructor(private k: Kit) {}
  clear() { this.now?.end(); this.now = null; this.k.hold(false); } /** not for so many seconds */ rest(s: number) { this.wait = Math.max(this.wait, s); }

  /** `free`: nothing else is going on */
  update(dt: number, free: boolean) {
    const e = this.now; if (e) { if (!free) { this.clear(); return; } this.age += dt; const me = this.k.me(), p = e.at(); if (e.run(dt)) { this.now = null; e.end(); this.wait = 22 + Math.random() * 22; } else if (!e.begun && (this.age > 80 || (p && dist(p, me.x, me.z) > 280))) { this.now = null; e.end(); this.wait = 12; } return; }
    if (!free || (this.wait -= dt) > 0) return; const me = this.k.me(), street = me.x > wx(-6) && me.x < wx(33), car = me.ride?.car, list: [string, () => Event | null][] = [];
    if (car) { list.push(['fare', () => this.fare()]); if (street) list.push(['dash', () => this.dash()], ['food', () => this.food()]); } else if (!me.ride && me.y < 1) { if (me.campus) list.push(['paper', () => this.paper()], ['way', () => this.ask()]); if (street) list.push(['food', () => this.food()]); }
    const l = list.filter(q => q[0] !== this.before || list.length === 1), [id, make] = l.length ? pick(l) : ['', null]; if (make) this.now = make(); this.age = 0; if (this.now) { this.before = id; this.k.ping(); } else this.wait = 8;
  }
  /** by name, for trying it out */
  try(id: 'fare' | 'dash' | 'food' | 'paper' | 'ask') { this.clear(); this.now = this[id](); this.age = 0; return !!this.now; }

  /** a place on foot not far off, reached without a long way round */
  private spot(a: number, b: number): XZ | null { const me = this.k.me(); for (let i = 0; i < 8; i++) { const t = Math.random() * 6.283, d = a + Math.random() * (b - a), p = this.k.put(me.x + Math.sin(t) * d, me.z + Math.cos(t) * d), q = dist(p, me.x, me.z); if (q > a * 0.7 && q < b * 1.3 && this.k.people.ground(...p) < 0.6 && this.k.route([me.x, me.z], p, false, q * 1.7 + 6) < q * 1.7 + 6) return p; } return null; }

  private fare(): Event | null {
    const k = this.k, me = k.me(), near = STOPS.filter(s => { const d = dist(at(s.car), me.x, me.z); return d > 30 && d < 260; }); if (!near.length) return null; const from = pick(near), to = pick(STOPS.filter(s => Math.hypot(s.car[0] - from.car[0], s.car[1] - from.car[1]) > 130)), car = at(from.car), goal = at(to.car), foot = k.put(...at(from.foot));
    const x: Extra | null = k.cast.take('fare', foot[0], foot[1], Math.atan2(car[0] - foot[0], car[1] - foot[1]), anybody()); if (!x) return null; k.cast.pose(x, 'talk'); k.toast('有人招手搭车，去绿色光圈那里停下来接他', 4);
    let stage = 0, left = 0, t = 0, chat = 0, knocks = 0, was = 0, hail = 2; const len = k.route(car, goal, true), all = Math.ceil(len / 8 + 25);
    const e: Event = { begun: false, ask: '', task: `有人想搭车：在${from.name}停下来接他`, at: () => stage < 2 ? car : goal, end: () => { k.cast.drop(x); k.pin(null); k.hold(false); },
      run: dt => {
        const m = k.me(), r = m.ride; if (stage < 2) {
          if (stage === 0) { if ((hail -= dt) < 0 && dist(car, m.x, m.z) < 40) { hail = 5; k.bubbles.say(x.s, '师傅，捎我一程吧！'); } if (r?.car && Math.abs(r.v) < 1.6 && dist(car, m.x, m.z) < 8.5) { stage = 1; e.begun = true; k.hold(true); const c = Math.cos(r.body.yaw), s = Math.sin(r.body.yaw), side = Math.sign((foot[0] - r.body.pos.x) * c - (foot[1] - r.body.pos.z) * s) || 1, w = r.wide + 0.4; k.cast.send(x, [[r.body.pos.x + c * w * side, r.body.pos.z - s * w * side]], 2); t = 0; } return false; }
          if ((t += dt) > 7 || !x.way.length) { stage = 2; k.cast.drop(x); k.hold(false); left = all; k.pin(goal); k.ping(); k.talk.say([['fare', `去${to.name}，麻烦你了。`]]); chat = 9; } return false; }
        if (stage === 3) return (t += dt) > 9; left -= dt; e.task = `送乘客到${to.name}　<b>${clock(Math.max(0, left))}</b>${knocks ? `　<small>磕碰 ${knocks} 次</small>` : ''}`; if (r && r.bump > 2 && was <= 0) { knocks++; was = 1.2; k.talk.say([['fare', pick(['哎哟！慢点慢点！', '小心点呀！', '我的包都掉地上了！'])]]); } was -= dt; if ((chat -= dt) < 0 && !k.talk.busy) { chat = 16; k.talk.say([['fare', pick(RIDES)]]); }
        if (!r) { if (dist(goal, m.x, m.z) > 60 && (t += dt) > 30) { k.toast('乘客等不及，自己走了', 3); return true; } return false; } t = 0; if (Math.abs(r.v) > 1.6 || dist(goal, m.x, m.z) > 9.5) return false;
        const tip = Math.max(0, Math.round((left > 0 ? 6 + left / all * 14 : 0) - knocks * 5)), fee = Math.round(8 + len / 16), out = k.put(...at(to.foot)); k.pay(fee + tip, `送乘客到${to.name}，车费 ${fee}${tip ? `，小费 ${tip}` : ''}`, 'fares'); const y = k.cast.take('fare', ...k.put(r.body.pos.x + Math.cos(r.body.yaw) * (r.wide + 0.9), r.body.pos.z - Math.sin(r.body.yaw) * (r.wide + 0.9)), r.body.yaw, { ...WHO.me, body: x.s.body, tint: x.s.tint, size: x.s.size }); if (y) { k.bubbles.say(y.s, tip > 8 ? '真快，谢谢！' : left > 0 ? '谢谢啦！' : '有点晚了，不过还是谢谢。'); k.cast.send(y, [out], 1.4); const end = e.end; e.end = () => { k.cast.drop(y); end(); }; }
        k.pin(null); stage = 3; t = 0; e.at = () => null; e.task = ''; return false; } };
    return e;
  }

  private dash(): Event | null {
    const k = this.k, me = k.me(), r = me.ride, y = me.z + 330, south = me.x < wx(14); if (!r || k.rivals.cars.length || (south ? y < -80 || y > 345 : y < 325 || y > 750)) return null;
    k.rivals.start('dash', 1, [r.body.kind === 5 ? 25.5 : 19.5], { y: y + (south ? 10 : -10), south }); k.toast('前面的紫色跑车想和你比一段', 4); const p = k.rivals.cars[0].pos; let t = 0, over = 0;
    const e: Event = { begun: false, ask: '', task: '前面有辆跑车想比一段：开到它后面', at: () => e.begun ? (over || !k.rivals.on ? null : [k.rivals.goal().x, k.rivals.goal().z]) : [p.x, p.z], end: () => { k.rivals.stop(); if (!e.begun) k.rivals.clear(); k.pin(null); },
      press: () => { if (e.begun || !e.ask) return; e.begun = true; e.ask = ''; k.rivals.go(); k.ping(); },
      run: dt => { const m = k.me(); if (!e.begun) { e.ask = m.ride?.car && Math.hypot(p.x - m.x, p.z - m.z) < 34 ? '应战，比一段直路' : ''; return false; }
        if (over) return (over += dt) > 1.5; if (!m.ride?.car) { k.toast('下了车，这场不算', 3); return true; } t += dt; e.task = `跟着光门往前冲　第 <b>${k.rivals.place}</b> 名`; if (!k.rivals.on) { over = 0.01; if (k.rivals.place === 1) k.pay(30, '街头直道赛赢了', 'races'); else { k.fail(); k.toast('差一点，下回再比', 3); } } else if (k.rivals.home && t > 5) { k.fail(); k.toast('对手先到了，下回再比', 3); return true; } return false; } };
    return e;
  }

  private food(): Event | null {
    const k = this.k, me = k.me(), bike = k.traffic.all.filter(v => v.kind === 3 && v.lane && Math.abs(v.pos.x - wx(14)) < 14 && Math.abs(v.pos.z) < 380 && (v.yaw > 1.5 || v.yaw < -1.5 ? me.z - v.pos.z : v.pos.z - me.z) > 25 && dist([me.x, me.z], v.pos.x, v.pos.z) < 130).sort((a, b) => dist([me.x, me.z], a.pos.x, a.pos.z) - dist([me.x, me.z], b.pos.x, b.pos.z))[0] as Vehicle | undefined; if (!bike) return null;
    const west = bike.pos.x < wx(14), foot = k.put(wx(west ? -1 : 29.5), me.z + (west ? 14 : -14)), x = k.cast.take('food', foot[0], foot[1], west ? Math.PI / 2 : -Math.PI / 2, { ...WHO.lin }); if (!x) return null; k.cast.pose(x, 'talk'); k.toast('路边有人在喊，去看看', 3.5); let left = 0, near = 0, hail = 0, over = 0;
    const e: Event = { begun: false, ask: '', task: '路边有人需要帮忙', at: () => over ? null : e.begun ? [bike.pos.x, bike.pos.z] : foot, end: () => { k.cast.drop(x); k.pin(null); },
      press: () => { if (e.begun || !e.ask) return; e.begun = true; e.ask = ''; left = 75; k.ping(); k.talk.say([['lin', '外卖小哥忘拿餐啦！骑电动车往前去了，帮我追上他！'], ['me', '交给我！']]); },
      run: dt => { const m = k.me(); if (!e.begun) { const d = dist(foot, m.x, m.z); if ((hail -= dt) < 0 && d < 30) { hail = 6; k.bubbles.say(x.s, '哎！餐还没拿呢！'); } e.ask = d < (m.ride ? 10 : 3.5) && m.speed < 5 ? '帮忙追上外卖小哥' : ''; return false; }
        if (over) { bike.v = Math.max(0, bike.v - 6 * dt); return (over += dt) > 4; } left -= dt; const d = dist([m.x, m.z], bike.pos.x, bike.pos.z); near = d < 6.5 ? near + dt : 0; e.task = d < 6.5 ? '靠近点，递给他' : `追上骑电动车的外卖小哥　<b>${clock(Math.max(0, left))}</b>　<small>${Math.round(d)} 米</small>`;
        if (near > 0.9) { over = 0.01; e.task = ''; k.pay(24, '把忘拿的餐追着送到了', 'helped'); k.talk.say([['rider', '哎呀，多亏你！不然这单要被投诉了。']]); } else if (left < 0 || !bike.lane || d > 260) { k.fail(); k.toast('外卖小哥已经走远了', 3); return true; } return false; } };
    return e;
  }

  private paper(): Event | null {
    const k = this.k, foot = this.spot(12, 26); if (!foot) return null; const who: Look = { ...anybody(false) }, x = k.cast.take('paper', foot[0], foot[1], Math.random() * 6, who); if (!x) return null; k.cast.pose(x, 'talk'); const me = k.me(), list: { x: number; z: number; mesh: ReturnType<Things['put']> }[] = [];
    for (let i = 0; i < 24 && list.length < 6; i++) { const t = i * 2.4 + Math.random(), d = 4 + Math.random() * 11, p = k.put(foot[0] + Math.sin(t) * d, foot[1] + Math.cos(t) * d); if (dist(p, foot[0], foot[1]) > 17 || k.people.ground(...p) > 0.6 || list.some(q => Math.hypot(q.x - p[0], q.z - p[1]) < 3) || k.route([me.x, me.z], p, false) > 75) continue; list.push({ x: p[0], z: p[1], mesh: k.things.put(p[0], k.people.ground(...p), p[1], 'paper') }); } if (list.length < 4) { for (const q of list) k.things.take(q.mesh); k.cast.drop(x); return null; }
    const all = list.length; let left = 50, over = 0, hail = 1; k.toast('附近有同学的卷子被风吹跑了', 3.5);
    const e: Event = { begun: false, ask: '', task: '同学的卷子被风吹跑了，去帮忙捡', at: () => over ? null : e.begun && list.length ? list.map(q => [q.x, q.z] as XZ).sort((a, b) => dist(a, k.me().x, k.me().z) - dist(b, k.me().x, k.me().z))[0] : foot, end: () => { for (const q of list) k.things.take(q.mesh); k.cast.drop(x); },
      run: dt => { const m = k.me(); if (over) return (over += dt) > 7; if ((hail -= dt) < 0) { hail = 7; if (dist(foot, m.x, m.z) < 20) k.bubbles.say(x.s, pick(['我的卷子！风太大了！', '那边还有一张！', '快帮我捡一下！'])); } for (const q of [...list]) if (Math.hypot(q.x - m.x, q.z - m.z) < 1.3) { k.things.take(q.mesh); list.splice(list.indexOf(q), 1); e.begun = true; k.ping(); }
        if (!e.begun) { if (dist(foot, m.x, m.z) < 5) { e.begun = true; k.bubbles.say(x.s, '快帮我捡一下，要飞走啦！'); } return false; } left -= dt; e.task = `捡起被吹跑的卷子　${all - list.length} / ${all}　<b>${clock(Math.max(0, left))}</b>`; if (!list.length) { over = 0.01; e.task = ''; k.pay(18, '帮同学捡回了卷子', 'helped'); k.bubbles.say(x.s, '一张不少，太谢谢你了！', 5); } else if (left < 0) { k.fail(); k.toast('剩下的卷子被风吹远了', 3); return true; } return false; } };
    return e;
  }

  private ask(): Event | null {
    const k = this.k, foot = this.spot(9, 20); if (!foot) return null; const list = SIGHTS.map(([n, s]) => ({ n, p: k.put(...at(s)) })).filter(q => { const d = dist(q.p, foot[0], foot[1]); return d > 55 && d < 170; }); if (!list.length) return null; const to = pick(list), x = k.cast.take('way', foot[0], foot[1], Math.random() * 6, anybody(true)); if (!x) return null; k.cast.pose(x, 'talk'); let hail = 1, over = 0; k.toast('有人在问路，过去看看', 3.5);
    const e: Event = { begun: false, ask: '', task: '有人在问路', at: () => over ? null : e.begun ? to.p : foot, end: () => { k.cast.drop(x); k.pin(null); },
      press: () => { if (e.begun || !e.ask) return; e.begun = true; e.ask = ''; k.cast.follow([x]); k.pin(to.p); k.ping(); k.bubbles.say(x.s, '太好了，我跟着你走。'); },
      run: dt => { const m = k.me(), d = dist([x.s.pos.x, x.s.pos.z], m.x, m.z); if (over) return (over += dt) > 7; if (!e.begun) { if ((hail -= dt) < 0 && d < 22) { hail = 7; k.bubbles.say(x.s, `同学，请问${to.n}怎么走？`); } if (d < 4) k.cast.face(x, m.x, m.z); e.ask = !m.ride && d < 3.2 ? `带他去${to.n}` : ''; return false; }
        e.task = d > 18 ? '走慢一点，他跟不上了' : `带路去${to.n}　<small>${Math.round(dist(to.p, m.x, m.z))} 米</small>`; if (d > 70) { k.fail(); k.toast('他跟丢了，又去问别人了', 3); return true; } if (dist(to.p, m.x, m.z) < 4.5 && d < 7) { over = 0.01; e.task = ''; x.after = 0; k.pin(null); k.pay(20, `带人找到了${to.n}`, 'helped'); k.bubbles.say(x.s, '原来就在这儿，谢谢你！', 5); } return false; } };
    return e;
  }
}

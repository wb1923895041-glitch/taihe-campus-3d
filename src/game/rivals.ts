import * as THREE from 'three';
import type { People } from '../world/people';
import { TRACK, wx, wz } from '../world/layout';
import type { LivePass } from '../core/live';
import type { Lane, Traffic, Vehicle } from '../world/traffic';
import { isCar } from '../world/vehicles';
import { Arches } from './arches';
import type { Physics } from './physics';

/* Races against others on 国泰路. The rivals drive between the two lanes, where there is just room for a car, slip into a gap in the traffic to get past
   somebody, and brake for the turns through the median. They never touch the player on purpose; whoever rams one throws it off its course. */
const half = (y: number, south: boolean): [number, number][] => Array.from({ length: 7 }, (_, i) => { const a = Math.PI * i / 6, e = south ? 1 : -1; return [14 - Math.cos(a) * 5.45 * e, y + Math.sin(a) * 6 * e]; });
const down = (a: number, b: number): [number, number][] => { const o: [number, number][] = [], n = Math.max(1, Math.round(Math.abs(b - a) / 40)); for (let i = 0; i <= n; i++) o.push([b > a ? 8.55 : 19.45, a + (b - a) * i / n]); return o; };
/** round and round between two places on the road, starting at y 300 going south */
const laps = (n: number, north: number, south: number): [number, number][] => { const o = down(300, south); for (let i = 0; i < n; i++) o.push(...half(south + 10, true), ...down(south, north), ...half(north - 10, false), ...down(north, i < n - 1 ? south : 430)); return o; };
/** the middle of the running track, metres along it, against the clock */
const LAP = 2 * TRACK.straight + 2 * Math.PI * (TRACK.r + 5), oval = (n: number): [number, number][] => { const R = TRACK.r + 5, L = TRACK.straight, c = Math.cos(TRACK.ry), s = Math.sin(TRACK.ry), o: [number, number][] = [];
  for (let d = 0; d <= n * LAP + 130; d += 5) { let q = d % LAP, u: number, v: number; if (q < L) { u = q - L / 2; v = R; } else if ((q -= L) < Math.PI * R) { u = L / 2 + Math.sin(q / R) * R; v = Math.cos(q / R) * R; } else if ((q -= Math.PI * R) < L) { u = L / 2 - q; v = -R; } else { q -= L; u = -L / 2 - Math.sin(q / R) * R; v = -Math.cos(q / R) * R; } o.push([TRACK.sx + u * c + v * s, TRACK.sy - u * s + v * c]); } return o; };
/** each starts at the gate and runs on for a while past the finish */
export const COURSES = {
  dash: { pts: down(300, 790), from: 45, to: 370 },
  short: { pts: [...down(300, 590), ...half(600, true), ...down(590, 250)], from: 45, to: 0, end: 345 },
  long: { pts: [...down(300, 690), ...half(700, true), ...down(690, 90), ...half(80, false), ...down(90, 420)], from: 45, to: 0, end: 330, south: true },
  road: { pts: laps(2, 250, 520), from: 45, to: 0, end: 330, south: true }, night: { pts: laps(2, 130, 640), from: 45, to: 0, end: 330, south: true }, track: { pts: oval(3), from: 20, to: 20 + 3 * LAP },
} as const;
export type Course = keyof typeof COURSES;
const LAPS: Record<Course, number> = { dash: 1, short: 1, long: 1, road: 2, night: 2, track: 3 };
type Rival = { v: Vehicle; name: string; s: number; pace: number; off: number; want: number; stuck: number; done: number };
const CARS: [Vehicle['kind'], string][] = [[5, '#7c3aed'], [5, '#16a34a'], [0, '#0ea5e9'], [5, '#f97316']];

export class Rivals {
  private spare: Vehicle[] = []; private list: Rival[] = []; private lane: Lane | null = null; private most: number[] = []; /** where the race ends, metres along the course */ private end = 0; private from = 0;
  /** the light gates the player has to pass, metres along the course */ private gates: number[] = []; gate = 0; private mine = 0; private p = new THREE.Vector3(); private order = 0;
  /** one car that wants to get away, not a race */ flee = false; pace = 0; private pulled = false;
  on = false; /** counting down */ hold = 0; time = 0; place = 1;
  private arches: Arches;
  constructor(private traffic: Traffic, private phys: Physics | null, private people: People, live: LivePass) { this.arches = new Arches(live); }
  /** where the player waits for the start */ get grid(): THREE.Vector3 { this.traffic.along(this.lane!, this.from - 8, this.p); return this.p; }
  get of() { return this.list.length + 1; }
  get cars() { return this.list.map(r => r.v); }

  /** `at`: a dash starts there (survey metres north to south) and goes that way */
  start(course: Course, n: number, pace: number[], at?: { y: number; south: boolean }) {
    this.clear(); this.laps = LAPS[course]; const c = COURSES[course], e = at?.south ? 1 : -1, l = this.lane = this.traffic.course(at ? down(at.y - 40 * e, at.y + 400 * e) : c.pts.map((q): [number, number] => [q[0], q[1]])); this.from = c.from; this.end = c.to || this.near(wx('south' in c ? 8.55 : 19.45), wz((c as { end: number }).end), l.total * 0.55);
    this.bends(l, course === 'track' ? 10 : 5.5);
    const m = Math.max(3, Math.round((this.end - this.from) / 85)); this.gates = Array.from({ length: m }, (_, i) => this.from + (this.end - this.from) * (i + 1) / m); this.gate = 0; this.mine = this.from; this.time = 0; this.order = 0; this.place = n + 1; this.hold = Infinity; this.on = true;
    for (let i = 0; i < n; i++) { const [kind, color] = CARS[i], v = this.spare[i] ??= this.traffic.park(kind, 4000 + i * 9, 4000, 0, color); v.flags |= 1; v.hurt = v.lie = v.sway = undefined; v.astray = false; v.from = undefined; v.v = 0; v.lane = l; l.list.push(v); this.list.push({ v, name: ['阿树', '大飞', '小北', '可乐'][i], s: this.from + 9 + i * 9, pace: pace[i % pace.length], off: 0, want: 0, stuck: 0, done: 0 }); this.lay(this.list[i]); this.phys?.moved(v); }
  }
  /** as fast as the bends allow, and braking in good time before them */
  private bends(l: Lane, side = 5.5) { this.most = l.pts.map((q, i) => { const a = l.pts[Math.max(0, i - 1)], b = l.pts[Math.min(l.pts.length - 1, i + 1)], h = Math.atan2(b.x - q.x, b.z - q.z) - Math.atan2(q.x - a.x, q.z - a.z), k = Math.abs(Math.atan2(Math.sin(h), Math.cos(h))) / 5; return Math.sqrt(side / Math.max(k, 0.003)); }); for (let i = this.most.length - 2; i >= 0; i--) this.most[i] = Math.min(this.most[i], Math.sqrt(this.most[i + 1] ** 2 + 2 * 5 * (l.len[i + 1] - l.len[i]))); }
  /** a van that drives south from there, `far` metres to where it is out of town */
  run(y: number, far: number, pace: number): Vehicle {
    this.clear(); const l = this.lane = this.traffic.course(down(y - 20, y + far)); this.bends(l); this.flee = true; this.pulled = false; this.pace = pace; this.hold = 0; const v = this.spare[4] ??= this.traffic.park(2, 4036, 4000, 0, '#e3a21a'); v.flags |= 1; v.hurt = v.lie = v.sway = undefined; v.astray = false; v.from = undefined; v.v = pace * 0.8; v.lane = l; l.list.push(v);
    this.list.push({ v, name: '', s: 20, pace, off: 0, want: 0, stuck: 0, done: 0 }); this.lay(this.list[0]); this.phys?.moved(v); return v;
  }
  /** a grey car that keeps behind the player, on his way north */
  follow(y: number): Vehicle {
    this.clear(); const l = this.lane = this.traffic.course(down(y + 60, Math.min(y - 60, 20))); this.bends(l); this.flee = true; this.pulled = false; this.pace = 12; this.hold = 0; const v = this.spare[5] ??= this.traffic.park(0, 4045, 4000, 0, '#6d737a'); v.flags |= 1; v.hurt = v.lie = v.sway = undefined; v.astray = false; v.from = undefined; v.v = 8; v.lane = l; l.list.push(v);
    this.list.push({ v, name: '', s: 30, pace: 12, off: 0, want: 0, stuck: 0, done: 0 }); this.lay(this.list[0]); this.phys?.moved(v); return v;
  }
  /** it gives in and draws up at the kerb */ pull() { this.pulled = true; }
  /** metres it still has to go */ left() { const r = this.list[0]; return r && this.lane ? this.lane.total - r.s : 0; }
  /** three, two, one */
  go() { this.hold = 3.6; }
  get waiting() { return this.hold === Infinity; }
  private near(x: number, z: number, after: number) { const l = this.lane!; let bd = 1e9, at = 0; for (let i = 0; i < l.pts.length; i++) { if (l.len[i] < after) continue; const d = (l.pts[i].x - x) ** 2 + (l.pts[i].z - z) ** 2; if (d < bd) { bd = d; at = l.len[i]; } } return at; }
  /** the next light gate */
  goal(): THREE.Vector3 { this.traffic.along(this.lane!, this.gates[Math.min(this.gate, this.gates.length - 1)], this.p); return this.p; }
  get last() { return this.gate >= this.gates.length - 1; } get total() { return this.gates.length; }
  /** which time round, and how often */ laps = 1; get lap() { return Math.min(this.laps, 1 + Math.floor((this.mine - this.from) / (this.end - this.from) * this.laps)); }
  /** the way the player looks on the grid */ get heading() { return this.traffic.along(this.lane!, this.from - 8, this.p); }
  /** seconds to the one before and the one behind */
  gaps(): string[] { const near = (k: 1 | -1) => this.list.filter(r => (r.s - this.mine) * k > 0 && !r.done).sort((a, b) => (a.s - b.s) * k)[0], a = near(1), b = near(-1), sec = (r: Rival) => (Math.abs(r.s - this.mine) / Math.max(9, r.v.v)).toFixed(1); return [...(a ? [`前面 ${a.name} ${sec(a)} 秒`] : []), ...(b ? [`后面 ${b.name} ${sec(b)} 秒`] : [])]; }
  private lay(r: Rival) { const v = r.v; v.at = r.s; v.yaw = this.traffic.along(this.lane!, r.s, v.pos); v.pos.x -= Math.cos(v.yaw) * r.off; v.pos.z += Math.sin(v.yaw) * r.off; v.pos.y = 0.012; }

  /** how well he sits in the wake of one of them, 0 to 1 */
  wake(p: THREE.Vector3, yaw: number, v: number) { let k = 0; if (v < 14) return 0; for (const r of this.list) { const dx = r.v.pos.x - p.x, dz = r.v.pos.z - p.z, on = dx * Math.sin(yaw) + dz * Math.cos(yaw); if (on > 5 && on < 24 && Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < 2) k = Math.max(k, 1 - (on - 5) / 19); } return k; }
  private frames() { if (!this.on || this.waiting) { this.arches.off(); return; } for (const i of [0, 1] as const) { const n = this.gate + i; if (n >= this.gates.length) this.arches.off(i); else { const yaw = this.traffic.along(this.lane!, this.gates[n], this.q); this.arches.at(i, this.q, yaw, n === this.gates.length - 1); } } } private q = new THREE.Vector3();

  /** `me`: the player's vehicle or feet. True once the player is through the last gate; `place` says how he did */
  update(dt: number, me: THREE.Vector3, wide: number, own: Vehicle | null): boolean {
    const l = this.lane; if (!l) return false; if (this.hold > 0) this.hold = Math.max(0, this.hold - dt); const wait = this.hold > 0.6;
    let through = false; if (this.on && !wait) {
      this.time += dt; const g = this.goal(); if (Math.hypot(g.x - me.x, g.z - me.z) < 10) { this.mine = this.gates[this.gate]; if (++this.gate >= this.gates.length) { this.on = false; through = true; } }
      if (!through) { const a = this.gate ? this.gates[this.gate - 1] : this.from, g2 = this.goal(); this.mine = Math.max(a, this.gates[this.gate] - Math.hypot(g2.x - me.x, g2.z - me.z)); } else this.mine = this.end;
      this.place = 1 + this.list.filter(r => r.done || r.s > this.mine).length;
    }
    this.frames();
    for (const r of this.list) {
      const v = r.v; if (!v.lane) { if (this.flee) continue; // off its course: after a moment it is righted and goes on, but not before the player's eyes at arm's length
        if ((r.stuck += dt) > 1.8 && v.pos.distanceTo(me) > 9 && v !== own) { let s = r.s; for (let k = 0; k < 12 && (this.list.some(q => q !== r && Math.abs(q.s - s) < 8) || this.traffic.along(l, s, this.q) === undefined || this.q.distanceTo(me) < 9); k++) s += 4; r.s = s; r.off = r.want = 0; r.stuck = 0; v.from = undefined; v.astray = false; v.hurt = v.lie = v.sway = undefined; v.flags |= 1; v.lane = l; if (!l.list.includes(v)) l.list.push(v); this.lay(r); v.v = 5; this.phys?.moved(v); } continue; }
      const i = Math.min(this.most.length - 1, Math.floor(r.s / l.total * (l.pts.length - 1))), f = THREE.MathUtils.clamp(1 + (this.mine - r.s) / 260, 0.8, 1.16), calm = r.done || !this.on ? 12 : 99; let want = wait || this.pulled ? 0 : this.flee ? Math.min(this.pace, this.most[i]) : Math.min(r.pace * f, this.most[i], calm);
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw); let block = 99, slow = 99; const room = { l: true, r: true };
      const look = (x: number, z: number, long: number, broad: number, speed: number, u: Vehicle | null) => { const dx = x - v.pos.x, dz = z - v.pos.z; if (Math.abs(dx) > 60 || Math.abs(dz) > 60) return; const ahead = dx * s + dz * c, side = dx * c - dz * s /* + is the left */, gap = Math.abs(ahead) - v.half - long;
        const cross = !!u && Math.abs(turn(u.yaw, v.yaw)) > 0.6; if (ahead > 0 && Math.abs(side) < 0.95 + broad && gap < block && (!cross || gap < 3)) { block = gap; slow = speed; } if (gap < (ahead > 0 ? 16 : 4)) { if (Math.abs(side - r.off - 2.05) < 1 + broad) room.l = false; if (Math.abs(side - r.off + 2.05) < 1 + broad) room.r = false; }
        if (u && ahead > -3 && ahead < 16 && Math.abs(side) < 3.2 && Math.abs(side) > 0.9 && Math.abs(turn(u.yaw, v.yaw)) < 0.6) u.dodge = THREE.MathUtils.clamp((u.dodge ?? 0) - Math.sign(side) * dt * 2.2, -0.75, 0.75); // they make way
        if (cross) { const ux = Math.sin(u!.yaw), uz = Math.cos(u!.yaw), before = -(dx * ux + dz * uz), off = Math.abs(dx * uz - dz * ux); if (before > 3 && before < 30 && off < 5.5) { u!.v = Math.max(0, u!.v - 8 * dt); u!.brake = 1; } } }; // and stop for whoever turns before them
      for (const u of this.traffic.all) if (u !== v && u !== own && (u.lane || u.astray)) look(u.pos.x, u.pos.z, u.half, isCar(u.kind) ? 0.9 : 0.35, Math.cos(turn(u.yaw, v.yaw)) * u.v, u.lane === l || !u.lane ? null : u);
      for (const q of this.people.list) { const dx = q.pos.x - v.pos.x, dz = q.pos.z - v.pos.z, ahead = dx * s + dz * c, side = dx * c - dz * s; if (ahead < 0 || ahead > 26 || Math.abs(side) > 2.4 || q.pos.y > 1) continue; block = Math.min(block, ahead - v.half - 1); slow = 0; if (ahead < 14) this.people.startle(q, Math.sign(side) || 1, v.yaw, () => true); } // whoever is on the road jumps aside, and they brake for him
      look(me.x, me.z, own ? own.half : 0.4, wide, own ? Math.cos(turn(own.yaw, v.yaw)) * own.v : 0, null);
      const bend = this.most[i] < 14; if (this.pulled) r.want = 3.1; else if (bend) r.want = 0; else if (block < 22 && slow < want - 1 && r.want === r.off) r.want = Math.abs(r.off) > 0.1 ? 0 : room.l ? -2.05 : room.r ? 2.05 : 0; else if (block > 30 && r.off && r.want === r.off && Math.random() < dt * 0.5) r.want = 0;
      if (block < 60) want = Math.min(want, Math.max(0, slow + (block - 2.2) * 0.9)); const a = THREE.MathUtils.clamp((want - v.v) * 2.4, -9.5, 6.4 * (1 - v.v / 60)); v.v = Math.max(0, v.v + a * dt); v.brake += ((a < -1.5 ? 1 : 0) - v.brake) * Math.min(1, dt * 8);
      if (wait) { v.v = 0; continue; } const o = r.want - r.off, most = Math.min(2.6, v.v * 0.2) * dt; r.off = Math.abs(o) <= most ? r.want : r.off + Math.sign(o) * most;
      if (r.s < l.total - 4) { r.s += v.v * dt; v.roll += v.v * dt; } else v.v = 0; this.lay(r); if (!r.done && r.s >= this.end) r.done = ++this.order;
    }
    return through;
  }
  /** how many of them are through already */ get home() { return this.order; }
  board() { return [...this.list.map(r => ({ name: r.name, s: r.done ? 1e6 - r.done : r.s })), { name: '你', s: this.mine }].sort((a, b) => b.s - a.s); }
  /** the race is over; they go when nobody looks, see `sweep` */
  stop() { this.on = this.flee = false; this.hold = 0; this.arches.off(); }
  /** after the race: gone once they are far enough off */
  sweep(me: THREE.Vector3) { if (this.on || this.flee || !this.list.length) return; if (this.list.every(r => r.v.pos.distanceTo(me) > 95)) this.clear(); }
  clear() { this.arches.off(); for (const r of this.list) { const v = r.v, l = v.lane; if (l) l.list.splice(l.list.indexOf(v), 1); v.lane = null; v.from = undefined; v.astray = false; v.flags |= 1; v.v = 0; this.phys?.moved(v); v.pos.set(4000 + this.spare.indexOf(v) * 9, 0, 4000); } this.list = []; this.on = this.flee = this.pulled = false; this.hold = 0; }
}
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

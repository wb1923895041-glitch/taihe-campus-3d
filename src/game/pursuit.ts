import * as THREE from 'three';
import type { Levels } from '../core/levels';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { stepOn, type Grid } from '../core/walk';
import { wx, wz } from '../world/layout';
import type { People, Someone } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec, isCar } from '../world/vehicles';
import { Field } from './field';
import type { XZ } from './nav';

/* The guards after somebody who sped or broke things: one to five stars. They come from round a corner, not out of thin air, all share one
   reckoning of the way (field.ts), and lose him when nobody sees him for a moment. Then they search where he was last seen, and for every
   while he stays out of sight a star goes. It is only ever running and hiding: they stop him by standing beside him, nobody is touched. */
type Guard = { body: Someone; pos: THREE.Vector3; floorY: number; side: number; vx: number; vz: number; bike: Vehicle | null; wind: number; mode: 'after' | 'search' | 'leave'; spot: XZ | null; rest: number; sees: boolean; gone: number; near: number; close: number };
export type Runner = { pos: THREE.Vector3; floorY: number; speed: number; indoors: boolean; crowd: boolean; onCampus: boolean; /** a patrol car has him in sight */ watched?: boolean; ride: { half: number; wide: number; v: number; body: Vehicle } | null };
export type News = { k: 'lost' | 'found' | 'dodged' | 'caught' | 'bikes' } | { k: 'fewer'; stars: number } | { k: 'escaped'; peak: number; time: number; earnest: boolean };
/** foot guards and riders for each number of stars */
const CREW: [number, number][] = [[0, 0], [2, 0], [3, 0], [3, 1], [4, 1], [5, 2]];
/** m/s of a guard who runs; the player runs at 5. They get out of breath, he does not */
const RUN = [0, 4.2, 4.5, 4.7, 4.85, 5.0], POINTS = [0, 8, 22, 40, 60, 80];
/** how far from the school they still go */
const near = (x: number, z: number) => x > wx(-42) && x < wx(410) && z > wz(60) && z < wz(430);
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Pursuit {
  stars = 0; peak = 0; time = 0; score = 0; list: Guard[] = [];
  /** somebody called them, they are on their way to where he was reported */ coming = 0; /** nobody has seen him for a moment: they look round where he was last */ searching = false;
  /** 0..1: how nearly they have stopped him; how much of the present star is gone */ hold = 0; cool = 0;
  /** where he was last seen, and how far round it they look */ last: XZ = [0, 0]; round = 0;
  /** what helps him just now */ help: string[] = [];
  /** it does not help to leave the school */ kept = false;
  private field: Field; private at: XZ = [1e9, 0]; private wait = 0; private unseen = 0; private seenBefore = false; private swapped = false; private rode: Vehicle | null = null; private quiet = 0; private out: XZ = [0, 0]; private bikes: Vehicle[] = []; private signs: Signs; private met = false; private _c = new THREE.Vector3();
  constructor(live: LivePass, private people: People, private levels: Levels, private grid: Grid, private traffic: Traffic) { this.field = new Field(grid, levels); this.signs = new Signs(live); }

  /** something was done that guards mind. most: this alone never brings more stars than that. true when there is another star */
  raise(points: number, most = 5): boolean {
    const top = most < 5 ? POINTS[most + 1] - 1 : 100; if (this.score < top) this.score = Math.min(top, this.score + points);
    let n = 0; while (n < 5 && this.score >= POINTS[n + 1]) n++; if (n <= this.stars) return false; this.set(n); return true;
  }
  set(n: number) { if (!this.stars) { this.time = this.peak = 0; this.met = false; this.swapped = false; this.rode = null; this.at = [1e9, 0]; this.coming = 14; } this.stars = n; this.score = Math.max(this.score, POINTS[n]); this.peak = Math.max(this.peak, n); this.cool = 0; this.unseen = 0; this.searching = false; }
  /** he is not wanted any more: they walk off */
  over() { this.stars = this.score = this.hold = this.cool = 0; this.coming = 0; this.searching = false; this.help = []; for (const g of this.list) { g.mode = 'leave'; g.sees = false; } }
  /** all of them away at once */
  drop() { this.over(); for (const g of [...this.list]) this.remove(g); this.signs.none(); }
  private remove(g: Guard) { this.list.splice(this.list.indexOf(g), 1); const i = this.people.list.indexOf(g.body); if (i >= 0) this.people.list.splice(i, 1); if (g.bike) { g.bike.pos.set(0, -80, 900); g.bike.v = 0; this.bikes.push(g.bike); } }
  /** something rustled there: whoever is looking for him goes to see */
  lure(x: number, z: number) { let n = 0; if (this.stars && !this.searching) return 0; for (const g of this.list) if (g.mode === 'search' && Math.hypot(g.pos.x - x, g.pos.z - z) < 18) { g.spot = [x, z]; g.rest = 0; n++; } return n; }

  private clear(a: THREE.Vector3, bx: number, bz: number) { const d = Math.hypot(bx - a.x, bz - a.z), n = Math.ceil(d / 0.25); for (let i = 1; i < n; i++) if (this.grid.tall(a.x + (bx - a.x) * i / n, a.z + (bz - a.z) * i / n)) return false; return true; }
  private spawn(me: Runner, cam: THREE.Camera, rider: boolean) {
    const look = cam.getWorldDirection(this._c), hid = (x: number, z: number) => near(x, z) && (!this.clear(me.pos, x, z) || (look.x * (x - me.pos.x) + look.z * (z - me.pos.z) < 0 && Math.hypot(x - me.pos.x, z - me.pos.z) > 24)), apart = (x: number, z: number) => this.list.every(g => Math.hypot(g.pos.x - x, g.pos.z - z) > 14), fast = !!me.ride;
    const from = rider || fast ? 45 : 26, p = this.field.spot(from, from + 34, (x, z) => hid(x, z) && apart(x, z)) ?? this.field.spot(from, 130, hid); if (!p) return false;
    const seed = 300 + Math.floor(Math.random() * 90), body = this.people.make(5, { pose: 'idle', clip: rider ? 'ride' : 'run', size: 0.99, glasses: false, rate: 0 }, seed), pos = new THREE.Vector3(p[0], 0, p[1]); body.pos.set(p[0], this.people.ground(p[0], p[1], 0.4), p[1]); body.yaw = Math.atan2(me.pos.x - p[0], me.pos.z - p[1]);
    let bike: Vehicle | null = null; if (rider) { bike = this.bikes.pop() ?? this.traffic.park(4, p[0], p[1], body.yaw, '#f1f2ee'); bike.flags |= 1; bike.pos.copy(body.pos); bike.yaw = body.yaw; }
    this.list.push({ body, pos, floorY: 0, side: 1, vx: 0, vz: 0, bike, wind: 4 + Math.random() * 4, mode: this.searching ? 'search' : 'after', spot: null, rest: 0, sees: false, gone: 0, near: 99, close: 0 }); this.people.list.push(body); return true;
  }

  update(dt: number, me: Runner, cam: THREE.Camera): News[] {
    const news: News[] = []; if (!this.stars && !this.list.length) return news; const n = this.stars; this.time += n ? dt : 0; if (!me.indoors) this.out = [me.pos.x, me.pos.z];
    // the way to him, or to where he was last seen; one reckoning for all, and never more than two a second
    if (n && this.coming === 14) this.last = [...this.out]; const goal: XZ = this.searching || !n || (this.coming && !this.kept) ? this.last : this.out; this.wait -= dt;
    if (this.wait <= 0 && Math.hypot(goal[0] - this.at[0], goal[1] - this.at[1]) > (n ? 1.5 : 60)) { this.field.to(goal[0], goal[1]); this.at = [...goal]; this.wait = 0.5; }
    // as many as belong to the stars: too many, and those farthest off go home; too few, and one more comes every moment
    if (n) for (const rider of [false, true]) { const on = this.list.filter(g => !!g.bike === rider && g.mode !== 'leave'), want = CREW[n][rider ? 1 : 0]; if (on.length > want) on.sort((a, b) => b.near - a.near)[0].mode = 'leave'; else if (on.length < want && (this.quiet -= dt) <= 0) { const back = this.list.find(g => !!g.bike === rider && g.mode === 'leave' && g.near < 40); if (back) back.mode = this.searching ? 'search' : 'after'; else { this.quiet = this.spawn(me, cam, rider) ? 0.35 : 0.8; if (rider && !this.bikesTold) { this.bikesTold = true; news.push({ k: 'bikes' }); } } } }
    this.stay = Math.hypot(me.pos.x - this.stood[0], me.pos.z - this.stood[1]) > 1.2 ? 0 : this.stay + dt; if (!this.stay) this.stood = [me.pos.x, me.pos.z];
    let seen = !!me.watched && !me.indoors, held = false, talk = false, dist = 99; const far = 20 + n * 4, view = 16 + n * 2;
    for (const g of [...this.list]) {
      const b = g.body; if (Math.hypot(b.pos.x - g.pos.x, b.pos.z - g.pos.z) > 0.02) { if (!g.bike && this.levels.free(b.pos.x, g.floorY, b.pos.z, 0.2)) { g.pos.x = b.pos.x; g.pos.z = b.pos.z; } } // he had to jump aside, or was asked to
      const dx = me.pos.x - g.pos.x, dz = me.pos.z - g.pos.z, d = Math.hypot(dx, dz), level = Math.abs(me.floorY - g.floorY) < 2, ahead = (dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / Math.max(d, 0.01); g.near = d;
      if (g.mode === 'leave') { g.gone += dt; g.sees = false; const p = this._c.copy(g.pos).setY(1).project(cam), shown = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.2; if ((!shown && g.gone > 2) || d > 60 || (g.gone > 9 && !this.clear(g.pos, me.pos.x, me.pos.z))) { this.remove(g); continue; } }
      else { g.gone = 0; g.mode = this.searching ? 'search' : 'after'; g.sees = level && !me.indoors && (this.searching || (this.coming && !this.kept) ? (d < view && ahead > (me.crowd ? 0.9 : 0.72)) || d < (me.speed > 4 ? 5 : me.crowd ? 1 : 2.2) : d < far) && this.clear(g.pos, me.pos.x, me.pos.z); if (g.sees) seen = true; if (d > 105) { this.remove(g); continue; } }
      dist = Math.min(dist, g.mode === 'leave' ? 99 : d);
      // beside him, or beside his vehicle while it stands
      if (n && g.mode === 'after' && level && !b.leap) { let reach = d < 1.15; const r = me.ride; if (!r && g.sees && (me.speed < 0.4 || this.stay > 2.5) && d < 11 && (d < 5 || Math.hypot(g.vx, g.vz) < 0.6)) talk = true; /* a hedge between them, but he stands still to be spoken to */ if (r) { const s = Math.sin(r.body.yaw), c = Math.cos(r.body.yaw), a = Math.max(0, Math.abs(dx * s + dz * c) - r.half), q = Math.max(0, Math.abs(dx * c - dz * s) - r.wide); reach = Math.hypot(a, q) < 1.3 && Math.abs(r.v) < 2; } if (reach && g.sees) held = true; }
      // he slipped past close by
      if (!me.ride && g.mode === 'after' && !g.bike) { if (d < 1.9 && me.speed > 3.5) g.close = 3; else if (g.close > 0) { g.close -= dt; if (d > 4.2 && this.hold < 0.3) { g.close = 0; news.push({ k: 'dodged' }); } } }
      this.move(dt, g, me, dx, dz, d);
    }
    // seen or not
    this.met ||= dist < 22 && seen;
    if (n) {
      if (this.coming) { this.coming = seen || (this.coming < 11 && !this.kept && this.list.some(g => g.mode === 'after' && Math.hypot(g.pos.x - this.last[0], g.pos.z - this.last[1]) < 7)) ? 0 : Math.max(0, this.coming - dt); if (!this.coming && !seen && !this.kept) this.unseen = 9; }
      if (seen) { this.unseen = 0; this.cool = Math.max(0, this.cool - dt * 0.6); this.last = [...this.out]; if (this.searching) { this.searching = false; this.at = [1e9, 0]; news.push({ k: 'found' }); } }
      else if (this.coming) this.unseen = 0;
      else { this.unseen += dt; if (this.unseen < 2) this.last = [...this.out]; else if (!this.searching) { this.searching = true; this.round = 14 + n * 4; for (const g of this.list) { g.spot = null; g.rest = 0; } news.push({ k: 'lost' }); } }
      const r = me.ride?.body ?? null; if (this.rode && r && r !== this.rode && !seen) this.swapped = true; if (r) this.rode = r;
      this.help = []; if (this.searching) {
        let k = 1; if (Math.hypot(me.pos.x - this.last[0], me.pos.z - this.last[1]) > this.round) { k += 0.7; this.help.push('已离开搜寻圈'); } if (me.crowd) { k += 0.6; this.help.push('混在同学中间'); } if (me.indoors) { k += 0.3; this.help.push('躲在楼里'); } if (!me.onCampus && !this.kept) { k += 0.8; this.help.push('已出校门'); } if (this.swapped) { k += 0.5; this.help.push('换了车'); } if (!me.onCampus && this.kept) { k = 0; this.help = ['演练不能出校门']; }
        this.cool += dt * Math.min(2, k) / (5.5 + n * 1.5);
        if (this.cool >= 1) { this.cool = 0; const left = n - 1; if (left) { this.stars = left; this.score = POINTS[left]; news.push({ k: 'fewer', stars: left }); } else { const e: News = { k: 'escaped', peak: this.peak, time: this.time, earnest: this.met }; this.over(); news.push(e); } }
      }
      this.hold = THREE.MathUtils.clamp(this.hold + (held ? dt / (me.ride ? 1.4 : 0.75) : talk ? dt / 3 : -dt * 1.4), 0, 1); if (this.hold >= 1) news.push({ k: 'caught' });
    }
    this.signs.show(this.list.filter(g => g.mode !== 'leave').map(g => [b3(g.body), g.mode === 'after' && g.sees ? 1 : 0]), cam); return news;
  }
  private bikesTold = false; /** seconds he has not got away from one spot, however hard he runs against a door or a wall there */ private stay = 0; private stood: XZ = [0, 0];

  private move(dt: number, g: Guard, me: Runner, dx: number, dz: number, d: number) {
    const b = g.body, n = this.stars; let to: XZ | null = null, go = 0, face: number | null = null;
    if (b.leap) { g.vx = g.vz = 0; this.pose(dt, g, 0, null); return; }
    if (g.mode === 'leave') { to = this.field.next(g.pos.x, g.pos.z, true); go = g.bike ? 5 : 1.5; }
    else if (g.mode === 'search') {
      go = g.bike ? 4.5 : 2.6; const off = Math.hypot(g.pos.x - this.last[0], g.pos.z - this.last[1]);
      if (g.rest > 0) { g.rest -= dt; face = b.yaw + Math.sin(g.rest * 2.2) * dt * 1.6 * 8; if (g.rest <= 0) g.spot = null; }
      else if (g.spot) { to = g.spot; if (Math.hypot(to[0] - g.pos.x, to[1] - g.pos.z) < 1) { g.rest = 1.2 + Math.random() * 1.4; to = null; } }
      else if (off > this.round * 0.75) { to = this.field.next(g.pos.x, g.pos.z); go = g.bike ? 7 : RUN[n]; }
      else { for (let i = 0; i < 12 && !g.spot; i++) { const a = b.yaw + (Math.random() - 0.5) * (i < 6 ? 2.6 : 6.3), r = 4 + Math.random() * 9, x = g.pos.x + Math.sin(a) * r, z = g.pos.z + Math.cos(a) * r; if (Math.hypot(x - this.last[0], z - this.last[1]) < this.round && this.field.far(x, z) < 80 && this.straight(g.pos, x, z)) g.spot = [x, z]; } if (!g.spot) g.rest = 1; }
    } else {
      const r = me.ride; go = RUN[n]; g.wind -= dt; if (g.wind < 0) { go *= 0.62; if (g.wind < -2.2) g.wind = 6 + Math.random() * 4; } // out of breath for a moment
      if (g.bike) go = r ? 8.5 + n * 0.9 : d < 9 ? Math.max(0, (d - 5.5) * 1.6) : 7.5; // after somebody on foot he only keeps him in sight
      if (g.sees) {
        const lead = Math.min(1.1, d / 9), x = me.pos.x + (r ? Math.sin(r.body.yaw) * r.v : (me.pos.x - this.was[0]) / Math.max(dt, 1e-3)) * lead * 0.7, z = me.pos.z + (r ? Math.cos(r.body.yaw) * r.v : (me.pos.z - this.was[1]) / Math.max(dt, 1e-3)) * lead * 0.7; to = d > 4 && this.straight(g.pos, x, z) ? [x, z] : this.straight(g.pos, me.pos.x, me.pos.z) ? [me.pos.x, me.pos.z] : null;
        if (r) { // to the side of it, never in front of it: a vehicle stops by itself before anybody
          const s = Math.sin(r.body.yaw), c = Math.cos(r.body.yaw), along = -(dx * s + dz * c), side = -(dx * c - dz * s), k = side < 0 ? -1 : 1, w = r.wide + (g.bike ? 1.1 : 0.7); if (d < 14) { const run = Math.abs(r.v) > 1 && along * Math.sign(r.v) > 0 && Math.abs(side) < w + 0.4; to = [me.pos.x + c * k * w + (run ? c * k * 1.5 + s * along : 0), me.pos.z - s * k * w + (run ? -s * k * 1.5 + c * along : 0)]; if (Math.hypot(to[0] - g.pos.x, to[1] - g.pos.z) < 0.35) { to = null; face = Math.atan2(dx, dz); } }
        } else if (d < 0.75) { to = null; face = Math.atan2(dx, dz); }
      }
      to ??= face === null && (d > 0.75 || !g.sees) ? this.field.next(g.pos.x, g.pos.z) : null;
      if (!near(g.pos.x + Math.sign(dx) * 2, g.pos.z + Math.sign(dz) * 2)) { to = null; face = Math.atan2(dx, dz); }
    }
    // weight: he cannot turn on the spot at full speed, so a sudden turn shakes him off. And they keep apart
    let wx1 = 0, wz1 = 0; if (to) { const x = to[0] - g.pos.x, z = to[1] - g.pos.z, l = Math.max(Math.hypot(x, z), 0.01); wx1 = x / l * go; wz1 = z / l * go; for (const o of this.list) if (o !== g) { const u = g.pos.x - o.pos.x, v = g.pos.z - o.pos.z, e = Math.hypot(u, v); if (e < 1.3 && e > 0.01) { wx1 += u / e * (1.3 - e) * 2.4; wz1 += v / e * (1.3 - e) * 2.4; } } }
    const ax = wx1 - g.vx, az = wz1 - g.vz, a = Math.hypot(ax, az), most = (g.bike ? 7 : to ? 7.5 : 14) * dt, k = a > most ? most / a : 1; g.vx += ax * k; g.vz += az * k;
    const v = Math.hypot(g.vx, g.vz), x0 = g.pos.x, z0 = g.pos.z; if (v > 0.05) { const m = Math.max(1, Math.ceil(v * dt / 0.09)); for (let i = 0; i < m; i++) if (!stepOn(this.levels, g, g.vx * dt / m, g.vz * dt / m, [0.24, 0.16])) break; }
    this.aside(g);
    const real = Math.hypot(g.pos.x - x0, g.pos.z - z0) / Math.max(dt, 1e-3); if (v > 0.5 && real < v * 0.3) { g.vx *= 0.5; g.vz *= 0.5; if (g.mode === 'search') g.spot = null; }
    this.pose(dt, g, real, v > 0.3 ? Math.atan2(g.vx, g.vz) : face);
  }
  /** round vehicles, not through them */
  private aside(g: Guard) {
    for (const v of this.traffic.all) { const dx = g.pos.x - v.pos.x, dz = g.pos.z - v.pos.z; if (v === g.bike || Math.abs(dx) > 7 || Math.abs(dz) > 7) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw), a = dx * s + dz * c, b = dx * c - dz * s, A = v.half + 0.3 - Math.abs(a), B = (isCar(v.kind) ? carSpec(v.kind).W / 2 : 0.3) + 0.3 - Math.abs(b); if (A <= 0 || B <= 0) continue;
      const m = A < B ? (a < 0 ? -A : A) : 0, k = A < B ? 0 : (b < 0 ? -B : B), x = g.pos.x + s * m + c * k, z = g.pos.z + c * m - s * k; if (this.levels.free(x, g.floorY, z, 0.16)) { g.pos.x = x; g.pos.z = z; } }
  }
  private straight(a: THREE.Vector3, x: number, z: number) { const d = Math.hypot(x - a.x, z - a.z), n = Math.ceil(d / 0.5); for (let i = 1; i <= n; i++) if (this.grid.blocked(a.x + (x - a.x) * i / n, a.z + (z - a.z) * i / n)) return false; return true; }
  private pose(dt: number, g: Guard, v: number, face: number | null) {
    const b = g.body, clip = g.bike ? 'ride' : v < 0.25 ? 'idle' : v > 2.4 ? 'run' : 'walk', c = (this.people as any).bodies[b.body].clips[clip]; if (b.clip !== clip) { b.clip = clip; b.phase = 0; }
    b.phase = g.bike ? 0 : (b.phase + (clip === 'idle' ? dt / c.len : v * dt / (c.speed * b.size * c.len))) % 1; if (face !== null) b.yaw += turnTo(b.yaw, face) * (1 - Math.exp(-dt * (g.bike ? 5 : 8)));
    const y = g.floorY < 0.05 ? this.people.ground(g.pos.x, g.pos.z, 0.4) : g.floorY; b.pos.set(g.pos.x, b.pos.y + (y - b.pos.y) * (1 - Math.exp(-dt * 14)), g.pos.z);
    if (g.bike) { g.bike.pos.copy(b.pos); g.bike.yaw = b.yaw; g.bike.roll += v * dt; g.bike.v = v; }
  }
  private was: XZ = [0, 0];
  /** gets to know the ground there beforehand, a little at a time */ learn(x: number, z: number) { this.field.learn(x, z); }
  /** remember where he is, for the next picture */ after(me: THREE.Vector3) { this.was = [me.x, me.z]; }
}
const b3 = (s: Someone) => s.pos;

/** a mark over the head of whoever is looking for the player: yellow question, red exclamation */
export class Signs {
  private pool: THREE.Mesh[] = [];
  constructor(live: LivePass) {
    const face = (t: string, ink: string) => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d')!; g.font = '900 84px "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.lineJoin = 'round'; g.strokeStyle = 'rgba(14,18,28,.92)'; g.strokeText(t, 48, 50); g.fillStyle = ink; g.fillText(t, 48, 50); const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.NoColorSpace; return m; }, faces = [face('?', '#ffcf3f'), face('!', '#ff5b4a')], geo = new THREE.PlaneGeometry(0.5, 0.5);
    for (let i = 0; i < 9; i++) { const u = { ...live.uniforms, face: { value: faces[0] } }, m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; void main(){ float g = hidden(0.05); if (g <= 0.0) discard; vec4 c = texture2D(face, q); gl_FragColor = vec4(c.rgb * c.a * g, c.a * g); }` })); m.userData.faces = faces; m.visible = false; m.renderOrder = 3; live.scene.add(m); this.pool.push(m); }
  }
  show(at: [THREE.Vector3, 0 | 1][], cam: THREE.Camera) { this.pool.forEach((m, i) => { const a = at[i]; m.visible = !!a; if (!a) return; m.position.set(a[0].x, a[0].y + 2.12, a[0].z); m.quaternion.copy(cam.quaternion); const s = THREE.MathUtils.clamp(m.position.distanceTo(cam.position) / 14, 1, 2.6); m.scale.setScalar(s); m.position.y += (s - 1) * 0.25; ((m.material as THREE.ShaderMaterial).uniforms.face.value = m.userData.faces[a[1]]); }); }
  none() { for (const m of this.pool) m.visible = false; }
}

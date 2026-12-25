import * as THREE from 'three';
import type { Levels } from '../core/levels';
import { stepOn, type Grid } from '../core/walk';
import { wx, wz } from '../world/layout';
import type { People, Someone } from '../world/people';
import type { Nav, XZ } from './nav';

/* Teachers and guards on their rounds, for the game of slipping out of school. They look ahead of them, not through walls, and hear somebody running
   close by. Who has seen enough runs after the player; out of sight for a while, he goes back to his round. Made up, all of it. */
type Watcher = { body: Someone; pos: THREE.Vector3; floorY: number; side: number; roundIdx: number; round: XZ[]; at: number; dirn: number; rest: number; sus: number; chase: boolean; lost: number; way: XZ[]; think: number };
/** kind: 5 a man, 6 a woman; the rounds are survey metres */
const ROUNDS: [number, [number, number], [number, number]][] = [
  [5, [246, 337], [300, 339]], [6, [208, 328], [203, 268]], [5, [202, 333], [176, 316]], [6, [198, 267], [106, 279]], [5, [84, 308], [80, 332]], [5, [66, 326], [66, 346]],
];
const FAR = 16, NARROW = Math.cos(0.6), EARS = 6, CHASE = 4.4, WALK = 1.25;
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Patrol {
  list: Watcher[] = [];
  wantedMode = false;
  constructor(private people: People, private levels: Levels, private grid: Grid, private nav: Nav) {}
  /** 0..1: how much the most watchful of them has noticed; 1 while somebody gives chase */
  get alert() { return this.list.reduce((m, w) => Math.max(m, w.chase ? 1 : w.sus), 0); }
  get chased() { return this.list.some(w => w.chase); }

  private spawn(idx: number) {
    const [kind, a, b] = ROUNDS[idx % ROUNDS.length];
    const p = this.levels.nearestFree(wx(a[0]), 0, wz(a[1]), 0.3), q = this.levels.nearestFree(wx(b[0]), 0, wz(b[1]), 0.3), round: XZ[] = [[p[0], p[1]], ...this.nav.route(p[0], p[1], q[0], q[1])];
    const pos = new THREE.Vector3(p[0], 0, p[1]), body = this.people.make(kind, { pose: 'idle', clip: 'walk', size: 0.99, glasses: false, rate: 0 }, 300 + idx); body.pos.copy(pos);
    const w: Watcher = { body, pos, floorY: 0, side: 1, roundIdx: idx, round, at: 1, dirn: 1, rest: 0, sus: 0, chase: false, lost: 0, way: [], think: 0 };
    this.list.push(w); this.people.list.push(body);
    return w;
  }

  begin() {
    this.end(); this.wantedMode = false;
    ROUNDS.forEach((_, i) => this.spawn(i));
  }
  end() { for (const w of this.list) { const i = this.people.list.indexOf(w.body); if (i >= 0) this.people.list.splice(i, 1); } this.list = []; this.wantedMode = false; }

  /** sync active open-world security guards to 1..5 wanted stars (0 removes them) */
  setWanted(stars: number, meX: number, meZ: number) {
    if (stars <= 0) { if (this.wantedMode) this.end(); return; }
    this.wantedMode = true;
    const need = Math.min(ROUNDS.length, 1 + stars);
    if (this.list.length < need) {
      // Pick closest unused patrol rounds so guards respond promptly
      const order = ROUNDS.map((r, i) => ({ i, d: Math.hypot(wx(r[1][0]) - meX, wz(r[1][1]) - meZ) })).sort((a, b) => a.d - b.d);
      const used = new Set(this.list.map(w => w.roundIdx));
      for (const { i } of order) {
        if (this.list.length >= need) break;
        if (used.has(i)) continue;
        const w = this.spawn(i);
        w.chase = true; w.sus = 1; w.lost = 0;
        used.add(i);
      }
    }
    for (const w of this.list) { w.chase = true; w.sus = 1; }
  }

  private clear(a: THREE.Vector3, b: THREE.Vector3) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.2); for (let i = 1; i < n; i++) if (this.grid.tall(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; }

  /** open-world 1-5 star pursuit: returns whether player is spotted, closest guard distance, and whether caught */
  updateWanted(dt: number, me: THREE.Vector3, floorY: number, stars: number, inCar: boolean, carSpeed: number): { seen: boolean; caught: boolean; minDist: number } {
    let seen = false, caught = false, minDist = 999;
    const sightFar = 20 + stars * 4.5, runSpeed = 4.2 + stars * 0.48;
    for (const w of this.list) {
      const dx = me.x - w.pos.x, dz = me.z - w.pos.z, d = Math.hypot(dx, dz), level = Math.abs(floorY - w.floorY) < 2.0;
      minDist = Math.min(minDist, d);
      const sees = level && d < sightFar && this.clear(w.pos, me);
      if (sees) { seen = true; w.lost = 0; } else w.lost += dt;
      if (sees && d < (inCar ? 2.4 : 1.15) && (!inCar || Math.abs(carSpeed) < 1.2)) caught = true;
      let to: XZ | null = null, face: number | null = null, go = runSpeed;
      w.think -= dt;
      if (sees) { to = [me.x, me.z]; w.way = []; }
      else if (w.lost < 6) {
        if (w.think <= 0) { w.think = 0.9; w.way = this.nav.route(w.pos.x, w.pos.z, me.x, me.z); }
        to = w.way[0] ?? null;
      } else {
        go = WALK * 1.4;
        to = w.way[0] ?? w.round[w.at];
      }
      if (to) {
        const x = to[0] - w.pos.x, z = to[1] - w.pos.z, l = Math.hypot(x, z), x0 = w.pos.x, z0 = w.pos.z; face = Math.atan2(x, z);
        const n = Math.max(1, Math.ceil(go * dt / 0.08)), s = Math.min(l, go * dt) / n;
        if (l > 0.01) for (let i = 0; i < n; i++) if (!stepOn(this.levels, w, x / l * s, z / l * s, [0.24, 0.16])) break;
        const stuck = Math.hypot(w.pos.x - x0, w.pos.z - z0) < go * dt * 0.2;
        if (l < 0.7 || stuck) { if (w.way.length) w.way.shift(); else { w.at = (w.at + 1) % w.round.length; } }
      }
      const b = w.body, clip = !to ? 'idle' : go > 2.5 ? 'run' : 'walk', c = (this.people as any).bodies[b.body].clips[clip];
      if (b.clip !== clip) { b.clip = clip; b.phase = 0; }
      b.phase = (b.phase + (clip === 'idle' ? dt / c.len : go * dt / (c.speed * b.size * c.len))) % 1;
      if (face !== null) b.yaw += turnTo(b.yaw, face) * (1 - Math.exp(-dt * 7));
      const y = w.floorY < 0.05 ? this.people.ground(w.pos.x, w.pos.z, 0.4) : w.floorY;
      b.pos.set(w.pos.x, b.pos.y + (y - b.pos.y) * (1 - Math.exp(-dt * 14)), w.pos.z);
    }
    return { seen, caught, minDist };
  }

  /** 'spotted' when somebody starts to run after the player, 'shaken' when the last one gives up, 'caught' when one reaches him */
  update(dt: number, me: THREE.Vector3, floorY: number, speed: number): 'spotted' | 'shaken' | 'caught' | null {
    let news: 'spotted' | 'shaken' | 'caught' | null = null;
    for (const w of this.list) {
      const dx = me.x - w.pos.x, dz = me.z - w.pos.z, d = Math.hypot(dx, dz), level = Math.abs(floorY - w.floorY) < 1.6, ahead = (dx * Math.sin(w.body.yaw) + dz * Math.cos(w.body.yaw)) / Math.max(d, 0.01);
      const near = level && d < (w.chase ? 26 : FAR), sees = near && (w.chase || ahead > NARROW) && this.clear(w.pos, me), hears = level && speed > 4 && d < EARS;
      let go = 0, to: XZ | null = null, face: number | null = null;
      if (w.chase) {
        if (sees && d < 1) return 'caught';
        w.lost = sees ? 0 : w.lost + dt; go = CHASE; w.think -= dt;
        if (w.lost > 4) { w.chase = false; w.sus = 0.3; w.way = this.nav.route(w.pos.x, w.pos.z, ...w.round[w.at]); if (!this.chased) news = 'shaken'; }
        else if (sees) { to = [me.x, me.z]; w.way = []; } else { if (w.think <= 0) { w.think = 1; w.way = this.nav.route(w.pos.x, w.pos.z, me.x, me.z); } to = w.way[0] ?? null; }
      } else {
        w.sus = THREE.MathUtils.clamp(w.sus + (sees ? dt * (0.45 + 2 * (1 - d / FAR)) : hears ? dt * 0.5 : -dt * 0.22), 0, 1);
        if (w.sus >= 1) { w.chase = true; w.lost = 0; if (news !== 'shaken') news = 'spotted'; }
        else if (w.sus > 0.35 && (sees || hears)) face = Math.atan2(dx, dz); // stops and looks round
        else if (w.rest > 0) w.rest -= dt;
        else { go = WALK; to = w.way[0] ?? w.round[w.at]; }
      }
      if (to) {
        const x = to[0] - w.pos.x, z = to[1] - w.pos.z, l = Math.hypot(x, z), x0 = w.pos.x, z0 = w.pos.z; face = Math.atan2(x, z);
        const n = Math.max(1, Math.ceil(go * dt / 0.08)), s = Math.min(l, go * dt) / n; if (l > 0.01) for (let i = 0; i < n; i++) if (!stepOn(this.levels, w, x / l * s, z / l * s, [0.24, 0.16])) break;
        const stuck = Math.hypot(w.pos.x - x0, w.pos.z - z0) < go * dt * 0.2;
        if (l < 0.7 || (stuck && !w.chase)) { if (w.way.length) w.way.shift(); else if (!w.chase) { w.at += w.dirn; if (w.at < 0 || w.at >= w.round.length) { w.dirn = -w.dirn; w.at += w.dirn * 2; w.at = THREE.MathUtils.clamp(w.at, 0, w.round.length - 1); w.rest = 2.5; } } }
      }
      const b = w.body, clip = !to ? 'idle' : go > 2.5 ? 'run' : 'walk', c = (this.people as any).bodies[b.body].clips[clip]; if (b.clip !== clip) { b.clip = clip; b.phase = 0; }
      b.phase = (b.phase + (clip === 'idle' ? dt / c.len : go * dt / (c.speed * b.size * c.len))) % 1; if (face !== null) b.yaw += turnTo(b.yaw, face) * (1 - Math.exp(-dt * 6));
      const y = w.floorY < 0.05 ? this.people.ground(w.pos.x, w.pos.z, 0.4) : w.floorY; b.pos.set(w.pos.x, b.pos.y + (y - b.pos.y) * (1 - Math.exp(-dt * 14)), w.pos.z);
    }
    return news;
  }
}
export const SIGHT = { far: FAR, half: Math.acos(NARROW) };

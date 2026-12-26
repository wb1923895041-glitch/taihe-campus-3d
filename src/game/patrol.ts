import * as THREE from 'three';
import type { Levels } from '../core/levels';
import { stepOn, type Grid } from '../core/walk';
import { wx, wz } from '../world/layout';
import type { People, Someone } from '../world/people';
import type { LivePass } from '../core/live';
import type { Nav, XZ } from './nav';
import { Signs } from './pursuit';

/* Teachers and guards on their rounds, for the game of slipping out of school. They look ahead of them, not through walls, and hear somebody running
   close by. Who has seen enough runs after the player; out of sight for a while, he goes back to his round. Made up, all of it. */
type Watcher = { body: Someone; pos: THREE.Vector3; floorY: number; side: number; roundIdx: number; round: XZ[]; at: number; dirn: number; rest: number; sus: number; chase: boolean; lost: number; way: XZ[]; think: number; /** something rustled there */ lure: XZ | null };
/** kind: 5 a man, 6 a woman; the rounds are survey metres */
const ROUNDS: [number, [number, number], [number, number]][] = [
  [5, [246, 337], [300, 339]], [6, [208, 328], [203, 268]], [5, [202, 333], [176, 316]], [6, [198, 267], [106, 279]], [5, [84, 308], [80, 332]], [5, [66, 326], [66, 346]],
  [5, [250, 268], [300, 264]], [6, [240, 300], [240, 338]], [5, [330, 262], [366, 262]], [6, [150, 338], [100, 336]], [5, [222, 372], [205, 340]],
];
const FAR = 16, NARROW = Math.cos(0.6), EARS = 6, CHASE = 4.4, WALK = 1.25;
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Patrol {
  list: Watcher[] = [];
  /** 0..1: how nearly somebody has stopped him */ hold = 0; /** how often they have found him out since the game began */ spots = 0;
  /** at night nobody else makes a sound: somebody running is heard from afar */ quiet = false;
  private signs: Signs | null = null;
  constructor(private people: People, private levels: Levels, private grid: Grid, private nav: Nav, private live: LivePass) {}
  /** 0..1: how much the most watchful of them has noticed; 1 while somebody gives chase */
  get alert() { return this.list.reduce((m, w) => Math.max(m, w.chase ? 1 : w.sus), 0); }
  get chased() { return this.list.some(w => w.chase); }

  private spawn(idx: number) {
    const [kind, a, b] = ROUNDS[idx % ROUNDS.length];
    const p = this.levels.nearestFree(wx(a[0]), 0, wz(a[1]), 0.3), q = this.levels.nearestFree(wx(b[0]), 0, wz(b[1]), 0.3), round: XZ[] = [[p[0], p[1]], ...this.nav.route(p[0], p[1], q[0], q[1])];
    const pos = new THREE.Vector3(p[0], 0, p[1]), body = this.people.make(kind, { pose: 'idle', clip: 'walk', size: 0.99, glasses: false, rate: 0 }, 300 + idx); body.pos.copy(pos);
    const w: Watcher = { body, pos, floorY: 0, side: 1, roundIdx: idx, round, at: 1, dirn: 1, rest: 0, sus: 0, chase: false, lost: 0, way: [], think: 0, lure: null };
    this.list.push(w); this.people.list.push(body);
    return w;
  }

  /** other rounds every time: `along` is the way he will go, `from` where he starts; most of them walk near the way, none stands about at its start */
  begin(from: XZ = [1e9, 0], along: XZ[] = [], most = 6, /** by chance: how freely the rounds are chosen */ wild = 90) {
    this.end(); this.spots = this.hold = 0;
    const off = ([x, z]: XZ) => along.reduce((m, p) => Math.min(m, Math.hypot(p[0] - x, p[1] - z)), 999), mid = (r: (typeof ROUNDS)[number]): XZ => [wx((r[1][0] + r[2][0]) / 2), wz((r[1][1] + r[2][1]) / 2)];
    const order = ROUNDS.map((r, i) => ({ i, k: (along.length ? off(mid(r)) : 0) + Math.random() * wild })).sort((a, b) => a.k - b.k).slice(0, most);
    for (const { i } of order) {
      const w = this.spawn(i); let best = 0, bd = -1; // somewhere on the round, turned either way, but well away from him
      for (let n = 0; n < 8; n++) { const at = Math.floor(Math.random() * w.round.length), d = Math.min(45, Math.hypot(w.round[at][0] - from[0], w.round[at][1] - from[1])); if (d > bd) { bd = d; best = at; } }
      if (bd < 24 && from[0] < 1e8) { this.drop(w); continue; }
      w.dirn = Math.random() < 0.5 ? 1 : -1; const [x, z] = w.round[best]; w.pos.set(x, 0, z); w.body.pos.copy(w.pos); w.at = THREE.MathUtils.clamp(best + w.dirn, 0, w.round.length - 1);
    }
  }
  private drop(w: Watcher) { const i = this.people.list.indexOf(w.body); if (i >= 0) this.people.list.splice(i, 1); this.list.splice(this.list.indexOf(w), 1); }
  end() { for (const w of [...this.list]) this.drop(w); this.signs?.none(); }
  /** something rustled there: whoever is near goes to see, unless he is after somebody */
  lure(x: number, z: number) { let n = 0; for (const w of this.list) if (!w.chase && Math.hypot(w.pos.x - x, w.pos.z - z) < 18) { w.lure = [x, z]; w.rest = 0; w.sus = Math.min(w.sus, 0.3); w.way = this.nav.route(w.pos.x, w.pos.z, x, z); n++; } return n; }
  /** the marks over their heads */
  show(cam: THREE.Camera) { this.signs ??= new Signs(this.live); this.signs.show(this.list.filter(w => w.chase || w.sus > 0.25 || w.lure).map(w => [w.body.pos, w.chase ? 1 : 0]), cam); }

  private clear(a: THREE.Vector3, b: THREE.Vector3) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.2); for (let i = 1; i < n; i++) if (this.grid.tall(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; }

  /** 'spotted' when somebody starts to run after the player, 'shaken' when the last one gives up, 'caught' when one reaches him */
  update(dt: number, me: THREE.Vector3, floorY: number, speed: number, crowd = false): 'spotted' | 'shaken' | 'caught' | null {
    let news: 'spotted' | 'shaken' | 'caught' | null = null, by = false;
    for (const w of this.list) {
      { const p = w.body.pos; if (Math.hypot(p.x - w.pos.x, p.z - w.pos.z) > 0.02 && this.levels.free(p.x, w.floorY, p.z, 0.2)) { w.pos.x = p.x; w.pos.z = p.z; } if (w.body.leap) continue; } // he had to jump aside
      const dx = me.x - w.pos.x, dz = me.z - w.pos.z, d = Math.hypot(dx, dz), level = Math.abs(floorY - w.floorY) < 1.6, ahead = (dx * Math.sin(w.body.yaw) + dz * Math.cos(w.body.yaw)) / Math.max(d, 0.01);
      const near = level && d < (w.chase ? 26 : crowd ? FAR * 0.45 : FAR), sees = near && (w.chase || ahead > NARROW) && this.clear(w.pos, me), hears = level && speed > 4 && d < (this.quiet ? 15 : EARS);
      let go = 0, to: XZ | null = null, face: number | null = null;
      if (w.chase) {
        if (sees && d < 1.1) by = true;
        w.lost = sees ? 0 : w.lost + dt; go = CHASE; w.think -= dt;
        if (w.lost > 4) { w.chase = false; w.sus = 0.3; w.way = this.nav.route(w.pos.x, w.pos.z, ...w.round[w.at]); if (!this.chased) news = 'shaken'; }
        else if (sees) { to = [me.x, me.z]; w.way = []; } else { if (w.think <= 0) { w.think = 1; w.way = this.nav.route(w.pos.x, w.pos.z, me.x, me.z); } to = w.way[0] ?? null; }
      } else {
        w.sus = THREE.MathUtils.clamp(w.sus + (sees ? dt * (0.45 + 2 * (1 - d / FAR)) : hears ? dt * (this.quiet ? 1.1 : 0.5) : -dt * 0.22), 0, 1);
        if (w.sus >= 1) { w.chase = true; w.lost = 0; w.lure = null; this.spots++; if (news !== 'shaken') news = 'spotted'; }
        else if (w.sus > 0.35 && (sees || hears)) face = Math.atan2(dx, dz); // stops and looks round
        else if (w.rest > 0) { w.rest -= dt; if (w.rest <= 0 && w.lure) { w.lure = null; w.way = this.nav.route(w.pos.x, w.pos.z, ...w.round[w.at]); } }
        else if (w.lure && (!w.way.length || Math.hypot(w.lure[0] - w.pos.x, w.lure[1] - w.pos.z) < 1.2)) { w.way = []; w.rest = 4; face = Math.atan2(w.lure[0] - w.pos.x, w.lure[1] - w.pos.z); }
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
    this.hold = THREE.MathUtils.clamp(this.hold + (by ? dt / 0.65 : -dt * 1.5), 0, 1); return this.hold >= 1 ? 'caught' : news;
  }
}
export const SIGHT = { far: FAR, half: Math.acos(NARROW) };

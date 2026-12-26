import * as THREE from 'three';
import type { Levels } from '../core/levels';
import type { Grid } from '../core/walk';
import { bridgeDeck } from '../world/lake';
import type { People } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec, isCar } from '../world/vehicles';

/* Driving: a simple model of a car or an e-bike on the walking grid. It cannot leave the ground, run through a wall or hit anybody:
   in front of people it brakes by itself. */
/** m/s, without nitro */
export const topSpeed = (kind: number) => kind === 5 ? 35 : kind === 6 ? 19 : isCar(kind) ? [23, 22, 20.5][kind] ?? 23 : 9.8;
export type Tuning = { turbo: number; tires: number; /** drift kit */ drift?: number; /** keeps its balance in the air */ air?: number };
export type AssistMode = 'sim' | 'comfort';
export type Pedals = { go: number; steer: number; stop: boolean; /** does not go faster than this by itself */ most?: number; /** nitro boost active */ boost?: boolean };
const discs = (v: Vehicle, x = v.pos.x, z = v.pos.z, yaw = v.yaw): [number, number, number][] => { const car = isCar(v.kind), r = car ? (v.kind === 6 ? 1.15 : 0.98) : 0.3, o = v.kind === 6 ? [-2.6, 0, 2.6] : car ? [-1.4, 0, 1.4] : [-0.45, 0.45]; return o.map(k => [x + Math.sin(yaw) * k, z + Math.cos(yaw) * k, r]); };
export class Ride {
  v = 0; private wheel = 0; protected aside = 1; readonly car: boolean; readonly half: number; readonly wide: number; protected rim: [number, number][] = []; private held = 0; private tried = 0; private fails = 0; private from = [0, 0]; protected out: [number, number, number, number][] = []; yielding = false; bump = 0;
  /** physical upgrades purchased via campus phone */ tuning: Tuning = { turbo: 0, tires: 0, drift: 0, air: 0 };
  /** driving dynamics assist mode: 'sim' (sharper weight-transfer/oversteer) or 'comfort' (stronger ABS/TCS) */ assistMode: AssistMode = 'sim';
  /** nitro tank 0..1 and whether actively boosting */ nitro = 1; boosting = false;
  /** airborne and drift telemetry for stunts */ airborne = false; airTime = 0; airPeak = 0; driftDist = 0;
  /** live vehicle dynamics telemetry for cockpit HUD */
  gLat = 0; gLong = 0; absActive = false; tcsActive = false; downforceN = 0;
  readonly suspLoad: [number, number, number, number] = [0.5, 0.5, 0.5, 0.5];
  protected realGear = 1; protected realRpm = 0.14; protected shiftT = 0;
  constructor(readonly body: Vehicle, protected grid: Grid, protected levels: Levels, protected people: People, protected traffic: Traffic) {
    this.car = isCar(body.kind); const c = carSpec(body.kind); this.half = this.car ? c.L / 2 : 0.88; this.wide = this.car ? c.W / 2 : 0.3;
    const w = this.wide + 0.02, h = this.half, n = this.car ? 6 : 3; for (let i = 0; i <= n; i++) for (const s of [-1, 1]) this.rim.push([s * w * (i === 0 || i === n ? 0.8 : 1), -h + 2 * h * i / n]); this.rim.push([0, h], [0, -h]);
  }
  get drivetrain(): 'RWD' | 'FWD' | 'AWD' | 'EV' {
    if (!this.car) return 'EV';
    if (this.body.kind === 5) return 'RWD';
    if (this.body.kind === 1) return 'AWD';
    if (this.body.kind === 6) return 'RWD';
    return 'FWD';
  }
  get top() { return topSpeed(this.body.kind); }
  get gear(): string { const s = this.v; if (s < -0.3) return 'R'; if (Math.abs(s) < 0.25) return 'N'; if (!this.car) return 'D'; return String(this.realGear); }
  get rpm(): number { return this.realRpm; }
  repair() { this.body.hurt = undefined; this.nitro = Math.min(1, this.nitro + 0.5); }
  launch(_vy: number, _vf = 0) {}
  private solid(x: number, z: number) { if (!this.grid.blocked(x, z)) return this.levels.open(x, 0, z) !== 'out'; return this.car || bridgeDeck(x, z) === null; }
  fits(x: number, z: number, yaw: number) { const s = Math.sin(yaw), c = Math.cos(yaw); for (const [a, b] of this.rim) if (this.solid(x + a * c + b * s, z - a * s + b * c)) return false; return true; }

  /** held fast for longer than that: it works its way out by going to and fro, as one would in a narrow yard */
  protected stuck(dt: number, p: Pedals) {
    const b = this.body; if (!p.go || p.stop || this.yielding || Math.hypot(b.pos.x - this.from[0], b.pos.z - this.from[1]) > 0.5) { this.held = 0; this.from = [b.pos.x, b.pos.z]; } else this.held += dt; if (!p.go || p.stop || this.yielding) { this.out = []; this.fails = this.tried = 0; } else if (this.held > 0.8 && !this.out.length && (this.tried -= dt) < 0) { this.out = this.shunt(p); if (!this.out.length) this.out = this.shunt(p, true); this.fails = this.out.length ? 0 : Math.min(6, this.fails + 1); this.tried = 0.5 + this.fails; }
  }
  /** the player gets out */
  end(_keepVel = false) {}
  halt() { this.v = 0; }

  update(dt: number, p: Pedals) {
    const tb = this.tuning.turbo;
    this.boosting = !!p.boost && this.nitro > 0.04 && p.go > 0 && !p.stop && !this.yielding;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - dt * (0.34 / (1 + tb * 0.35)));
    else this.nitro = Math.min(1, this.nitro + dt * (Math.abs(this.v) > 2 ? 0.10 : 0.05) * (1 + tb * 0.3));
    const b = this.body, top = Math.min(this.top * (1 + tb * 0.05) * (this.boosting ? 1.32 + tb * 0.06 : 1), p.most ?? 99), pull = (this.body.kind === 5 ? 8.2 : this.body.kind === 6 ? 4.2 : this.car ? 5.2 : 3.6) * (1 + tb * 0.12) * (this.boosting ? 1.55 + tb * 0.15 : 1); let v = this.v; this.bump = 0;
    if (p.stop) v -= Math.sign(v) * Math.min(Math.abs(v), 11 * dt);
    else if (p.go > 0) v += (v < 0 ? 9 : Math.max(-4, pull * (1 - (v / top) ** 2))) * p.go * dt;
    else if (p.go < 0) v += (v > 0.2 ? -9.5 : v > -(this.car ? 5 : 1.6) ? -3 : 0) * -p.go * dt;
    v -= Math.sign(v) * Math.min(Math.abs(v), (p.go ? 0 : 0.9 + Math.abs(v) * 0.12) * dt);
    // nobody gets hurt: brake early enough for whoever is ahead
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw); this.yielding = false;
    if (v > 0) for (const q of this.people.list) { const dx = q.pos.x - b.pos.x, dz = q.pos.z - b.pos.z; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue; const ahead = dx * s + dz * c - this.half - 0.6, off = dx * c - dz * s; if (ahead < -0.6 || ahead > 36 || Math.abs(off) > this.wide + 0.3) continue; // whoever stands beside it is no reason to stop
      const most = Math.sqrt(2 * 8.5 * Math.max(0, ahead)); if (v > most) { v = most; this.yielding = true; } if (ahead < 3 && v < 2.5) this.people.aside(q, Math.sign(off) || 1, b.yaw, dt); }
    // an e-bike turns by a steady 75° a second at most, however fast it goes; the bars come back quicker than they turn in
    const want = p.steer * (this.car ? 0.62 / (1 + (Math.abs(v) / 8.5) ** 1.6) : Math.min(0.6, Math.atan(1.25 * 1.3 / Math.max(0.5, Math.abs(v))))); this.wheel += (want - this.wheel) * Math.min(1, dt * (this.car ? 7 : Math.abs(want) < Math.abs(this.wheel) || want * this.wheel < 0 ? 11 : 5.5));
    this.stuck(dt, p);
    if (this.out.length) { this.wriggle(dt); return; }
    const base = this.car ? 2.72 : 1.25, n = Math.max(1, Math.ceil(Math.abs(v) * dt / 0.16)), h = dt / n;
    // slow with its nose to something: it first turns until there is room to go on, instead of nudging the same spot
    const side = Math.sign(p.steer * (p.go || 1)) || this.aside, jam = p.go !== 0 && !p.stop && v * p.go >= 0 && Math.abs(v) < 0.9 && !this.yielding && !this.room(b.yaw, Math.sign(p.go)); if (jam) this.free(dt, p);
    for (let i = 0; i < n && v; i++) {
      const yaw = b.yaw + v / base * Math.tan(this.wheel) * h, x = b.pos.x + Math.sin(yaw) * v * h, z = b.pos.z + Math.cos(yaw) * v * h;
      if (this.fits(x, z, yaw)) { b.pos.x = x; b.pos.z = z; b.yaw = yaw; continue; }
      // along a wall it scrapes and turns away, head-on it stops
      let ok = false; for (const q of [0.12, -0.12, 0.3, -0.3, 0.55, -0.55]) { const a = q * side; const y2 = b.yaw + a * 0.35, w = v * Math.cos(a) * h, x2 = b.pos.x + Math.sin(b.yaw + a) * w, z2 = b.pos.z + Math.cos(b.yaw + a) * w; if (!this.fits(x2, z2, y2)) continue; b.pos.x = x2; b.pos.z = z2; b.yaw = y2; v *= 1 - Math.min(0.5, Math.abs(a) * 0.35); ok = true; break; }
      if (!ok) { if (Math.abs(v) > 1.2) this.bump = Math.abs(v); else if (p.go && !jam) this.free(dt, p); v = Math.abs(v) > 1.5 ? -v * 0.18 : 0; break; }
    }
    this.v = v; this.others();
    const km = Math.abs(this.v) * 3.6;
    const cuts = this.car ? [0, 22, 44, 68, 94, 120, 170] : [0, 48];
    let gi = 0; while (gi < cuts.length - 2 && km > cuts[gi + 1]) gi++;
    this.realGear = gi + 1;
    this.realRpm = km < 1 ? 0.14 : THREE.MathUtils.clamp(0.2 + (km - cuts[gi]) / Math.max(10, cuts[gi + 1] - cuts[gi]) * 0.78 + (this.boosting ? 0.12 : 0), 0.15, 1);
    b.roll += this.v * dt; b.brake += ((p.stop || p.go * this.v < 0 || this.yielding ? 1 : 0) - b.brake) * Math.min(1, dt * 10); b.v = this.v; b.yaw = Math.atan2(Math.sin(b.yaw), Math.cos(b.yaw));
    const y = Math.max(0.012, this.people.ground(b.pos.x, b.pos.z, 0.4), this.car ? 0 : bridgeDeck(b.pos.x, b.pos.z) ?? 0); b.pos.y += (y - b.pos.y) * Math.min(1, dt * 12);
  }
  /** a metre free that way */
  private room(yaw: number, dir: number) { const b = this.body; for (const d of [0.25, 0.6, 1]) if (!this.fits(b.pos.x + Math.sin(yaw) * d * dir, b.pos.z + Math.cos(yaw) * d * dir, yaw)) return false; return true; }
  /** wedged in or up against something: it turns on the spot to the nearest heading with room ahead, on the side one steers to if any */
  private free(dt: number, p: Pedals) {
    const b = this.body, dir = Math.sign(p.go), side = Math.sign(p.steer * p.go) || this.aside, turn = dt * 1.8;
    for (const [to, sides] of [[1.7, p.steer ? [side] : [side, -side]], [3.1, [side, -side]]] as [number, number[]][]) for (let a = 0.1; a < to; a += 0.1) for (const s of sides) if (this.room(b.yaw + a * s, dir)) {
      this.aside = s; const yaw = b.yaw + s * Math.min(a, turn); if (this.fits(b.pos.x, b.pos.z, yaw)) { b.yaw = yaw; return; }
      // its ends touch while turning: shuffled aside or back a little
      const f = Math.sin(b.yaw), c = Math.cos(b.yaw), step = dt * 0.8;
      for (const m of [1, 3, 8, 20]) for (const [u, l] of [[-dir, 0], [0, s], [0, -s], [-dir, s], [-dir, -s]]) { const x = b.pos.x + (f * u + c * l) * step * m, z = b.pos.z + (c * u - f * l) * step * m; if (this.fits(x, z, yaw)) { b.pos.x = x; b.pos.z = z; b.yaw = yaw; return; } }
    }
  }
  /** the moves that lead to a place with room to go on: short bends forwards and backwards, or (pivot) a turn on the spot, which a car only makes when nothing else helps; each is x, z, heading, direction */
  private shunt(p: Pedals, pivot = !this.car): [number, number, number, number][] {
    const b = this.body, dir = Math.sign(p.go), first = Math.sign(p.steer * p.go) || this.aside, near = this.traffic.all.filter(v => v !== b && Math.hypot(v.pos.x - b.pos.x, v.pos.z - b.pos.z) < 9), was = this.gap(near, b.pos.x, b.pos.z, b.yaw);
    const free = (x: number, z: number, yaw: number) => this.fits(x, z, yaw) && (!near.length || this.gap(near, x, z, yaw) >= Math.min(0, was) - 0.01), step = 0.3, bend = step / (this.car ? 2.4 : 1), far = this.car ? 4 : 2.4;
    const ahead = (x: number, z: number, yaw: number) => { let d = 0; while (d < far && free(x + Math.sin(yaw) * (d + 0.25) * dir, z + Math.cos(yaw) * (d + 0.25) * dir, yaw)) d += 0.25; return d; };
    type At = { x: number; z: number; yaw: number; d: number; from: At | null }; const key = (x: number, z: number, yaw: number) => `${Math.round((x - b.pos.x) / 0.2)},${Math.round((z - b.pos.z) / 0.2)},${((Math.round(yaw / 0.17) % 37) + 37) % 37}`;
    const all: At[] = [{ x: b.pos.x, z: b.pos.z, yaw: b.yaw, d: dir, from: null }], seen = new Set([key(b.pos.x, b.pos.z, b.yaw)]); let best: At | null = null, most = 0.9;
    for (let i = 0; i < all.length && i < 1100; i++) {
      const a = all[i], t = most + 0.4, room = i && free(a.x + Math.sin(a.yaw) * t * dir, a.z + Math.cos(a.yaw) * t * dir, a.yaw) ? ahead(a.x, a.z, a.yaw) : 0; if (room > most + 0.3) { best = a; most = room; } if (most >= far) break;
      for (const [d, t] of [[dir, first], [dir, 0], [dir, -first], [-dir, -first], [-dir, 0], [-dir, first], ...(pivot ? [[0, first], [0, -first]] : [])]) {
        const yaw = a.yaw + t * (d ? bend : 0.12), m = a.yaw + t * (d ? bend / 2 : 0), x = a.x + Math.sin(m) * step * d, z = a.z + Math.cos(m) * step * d; if (Math.abs(x - b.pos.x) > 6 || Math.abs(z - b.pos.z) > 6) continue;
        const k = key(x, z, yaw); if (seen.has(k) || !free(x, z, yaw)) continue; seen.add(k); all.push({ x, z, yaw, d, from: a });
      }
    }
    const way: [number, number, number, number][] = []; for (let a = best; a?.from; a = a.from) way.unshift([a.x, a.z, a.yaw, a.d]); return way;
  }
  /** along those moves */
  protected wriggle(dt: number) {
    const b = this.body, x0 = b.pos.x, z0 = b.pos.z; let left = dt; while (left > 1e-4 && this.out.length) {
      const [x, z, yaw] = this.out[0], dx = x - b.pos.x, dz = z - b.pos.z, da = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw)), l = Math.hypot(dx, dz), need = Math.max(l / (this.car ? 1.9 : 1.5), Math.abs(da) / 1.6), k = Math.min(1, left / Math.max(need, 1e-6)); if (l > 0.8) { this.out = []; break; } // pushed off
      b.pos.x += dx * k; b.pos.z += dz * k; b.yaw += da * k; left -= need; if (k >= 1) this.out.shift(); }
    this.v = ((b.pos.x - x0) * Math.sin(b.yaw) + (b.pos.z - z0) * Math.cos(b.yaw)) / Math.max(dt, 1e-3); if (!this.out.length) { this.held = this.wheel = 0; this.from = [b.pos.x, b.pos.z]; } b.roll += this.v * dt; b.brake = 0; b.v = this.v; b.pos.y += (Math.max(0.012, this.people.ground(b.pos.x, b.pos.z, 0.4), this.car ? 0 : bridgeDeck(b.pos.x, b.pos.z) ?? 0) - b.pos.y) * Math.min(1, dt * 12);
  }
  /** how far from the other vehicles; below nought it is in one */
  private gap(near: Vehicle[], x: number, z: number, yaw: number) { let g = 9; for (const m of discs(this.body, x, z, yaw)) for (const v of near) for (const q of discs(v)) g = Math.min(g, Math.hypot(m[0] - q[0], m[1] - q[1]) - m[2] - q[2]); return g; }
  /** pushed away from other vehicles, each taken as a row of discs */
  private others() {
    const b = this.body, mine = discs(b); for (const v of this.traffic.all) { if (v === b || Math.abs(v.pos.x - b.pos.x) > 6 || Math.abs(v.pos.z - b.pos.z) > 6) continue;
      let px = 0, pz = 0, deep = 0; for (const [x, z, r] of mine) for (const [X, Z, q] of discs(v)) { const dx = x - X, dz = z - Z, d = Math.hypot(dx, dz) || 1e-3, k = r + q - d; if (k > deep) { deep = k; px = dx / d * k; pz = dz / d * k; } }
      if (!deep) continue; if (this.fits(b.pos.x + px, b.pos.z + pz, b.yaw)) { b.pos.x += px; b.pos.z += pz; } const into = (Math.sin(b.yaw) * px + Math.cos(b.yaw) * pz) / deep * Math.sign(this.v); if (into > -0.25) continue; // slides past or moves off
      if (Math.abs(this.v) > 1) this.bump = Math.max(this.bump, Math.abs(this.v) * -into); this.v *= into < -0.75 ? -0.12 : 1 + into; }
  }
}

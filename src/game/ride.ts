import * as THREE from 'three';
import type { Levels } from '../core/levels';
import type { Grid } from '../core/walk';
import { bridgeDeck } from '../world/lake';
import type { People } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { CARS } from '../world/vehicles';

/* Driving: a simple model of a car or an e-bike on the walking grid. It cannot leave the ground, run through a wall or hit anybody:
   in front of people it brakes by itself. */
export type Pedals = { go: number; steer: number; stop: boolean; /** does not go faster than this by itself */ most?: number };
export class Ride {
  v = 0; private wheel = 0; private aside = 1; readonly car: boolean; readonly half: number; readonly wide: number; private rim: [number, number][] = []; yielding = false; bump = 0;
  constructor(readonly body: Vehicle, private grid: Grid, private levels: Levels, private people: People, private traffic: Traffic) {
    this.car = body.kind < 3; const c = CARS[Math.min(body.kind, 2)]; this.half = this.car ? c.L / 2 : 0.88; this.wide = this.car ? c.W / 2 : 0.3;
    const w = this.wide + 0.02, h = this.half, n = this.car ? 6 : 3; for (let i = 0; i <= n; i++) for (const s of [-1, 1]) this.rim.push([s * w * (i === 0 || i === n ? 0.8 : 1), -h + 2 * h * i / n]); this.rim.push([0, h], [0, -h]);
  }
  get top() { return this.car ? 23 : 9.8; }
  private solid(x: number, z: number) { if (!this.grid.blocked(x, z)) return this.levels.open(x, 0, z) !== 'out'; return this.car || bridgeDeck(x, z) === null; }
  fits(x: number, z: number, yaw: number) { const s = Math.sin(yaw), c = Math.cos(yaw); for (const [a, b] of this.rim) if (this.solid(x + a * c + b * s, z - a * s + b * c)) return false; return true; }

  update(dt: number, p: Pedals) {
    const b = this.body, top = Math.min(this.top, p.most ?? 99), pull = this.car ? 5.2 : 3.6; let v = this.v; this.bump = 0;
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
    b.roll += this.v * dt; b.brake += ((p.stop || p.go * this.v < 0 || this.yielding ? 1 : 0) - b.brake) * Math.min(1, dt * 10); b.v = this.v; b.yaw = Math.atan2(Math.sin(b.yaw), Math.cos(b.yaw));
    const y = Math.max(0.012, this.people.ground(b.pos.x, b.pos.z, 0.4), this.car ? 0 : bridgeDeck(b.pos.x, b.pos.z) ?? 0); b.pos.y += (y - b.pos.y) * Math.min(1, dt * 12);
  }
  /** a metre free that way, of walls and of vehicles standing there */
  private room(yaw: number, dir: number) { const b = this.body; for (const d of [0.25, 0.6, 1]) { const x = b.pos.x + Math.sin(yaw) * d * dir, z = b.pos.z + Math.cos(yaw) * d * dir; if (!this.fits(x, z, yaw) || this.parked(x, z, yaw)) return false; } return true; }
  private parked(x: number, z: number, yaw: number) {
    const mine = discs(this.car, x, z, yaw); for (const v of this.traffic.all) { if (v === this.body || Math.abs(v.v) > 0.3 || Math.abs(v.pos.x - x) > 6 || Math.abs(v.pos.z - z) > 6) continue; for (const [X, Z, q] of discs(v.kind < 3, v.pos.x, v.pos.z, v.yaw)) for (const [a, c, r] of mine) if (Math.hypot(a - X, c - Z) < r + q - 0.04) return true; } return false;
  }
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
  /** pushed away from other vehicles, each taken as a row of discs */
  private others() {
    const b = this.body, row = (v: Vehicle) => discs(v.kind < 3, v.pos.x, v.pos.z, v.yaw), mine = row(b); for (const v of this.traffic.all) { if (v === b || Math.abs(v.pos.x - b.pos.x) > 6 || Math.abs(v.pos.z - b.pos.z) > 6) continue;
      let px = 0, pz = 0, deep = 0; for (const [x, z, r] of mine) for (const [X, Z, q] of row(v)) { const dx = x - X, dz = z - Z, d = Math.hypot(dx, dz) || 1e-3, k = r + q - d; if (k > deep) { deep = k; px = dx / d * k; pz = dz / d * k; } }
      if (!deep) continue; if (this.fits(b.pos.x + px, b.pos.z + pz, b.yaw)) { b.pos.x += px; b.pos.z += pz; } const into = (Math.sin(b.yaw) * px + Math.cos(b.yaw) * pz) / deep * Math.sign(this.v); if (into > -0.25) continue; // slides past or moves off
      if (Math.abs(this.v) > 1) this.bump = Math.max(this.bump, Math.abs(this.v) * -into); this.v *= into < -0.75 ? -0.12 : 1 + into; }
  }
}
/** a vehicle as a row of discs: x, z, radius */
function discs(car: boolean, x: number, z: number, yaw: number): [number, number, number][] { const r = car ? 0.98 : 0.3; return (car ? [-1.4, 0, 1.4] : [-0.45, 0.45]).map(k => [x + Math.sin(yaw) * k, z + Math.cos(yaw) * k, r]); }

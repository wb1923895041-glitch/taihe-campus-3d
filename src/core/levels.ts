import type { Grid } from './walk';
import { deck } from '../world/lake';
import { stairOf, type Cell, type Gap, type Kind, type Plan } from '../world/plan';
import type { Annex } from '../world/annex';

/* Where a visitor can stand. Outdoors that is the occupancy grid of the campus, indoors the floor plans: walls are the plan's
   lines, stairs are ramps, doorways are short passages through the thickness of the wall. Heights are floor heights (feet). */
const UP = 0.5, DOWN = 0.65, BIN = 1, REACH = 0.3; // highest step up and down (m), lookup cell, largest body radius
type Area = { x0: number; z0: number; x1: number; z1: number; cell: Cell };
type Storey = { areas: Area[]; segs: number[][]; low: number[][]; solids: number[][]; at: Area[][]; walls: number[][][]; goods: number[][][] };
type Foot = 'deck' | 'out' | 'porch' | 'in' | 'none'; // on the open ground, on a flight of steps, inside, in a wall
type House = { plan: Plan; c: number; s: number; x: number; z: number; ox: number; oz: number; reach: number; nx: number; nz: number; storeys: Storey[] };
/** Kit coordinates of the furnished rooms: x from, length, and the parts at the front (up to p) and back (last t) that keep their size when the
   room is longer; the same numbers as ROOM_SPEC in roomlight.ts. z runs 0..-8. Other rooms use their own metres. */
const KIT: Partial<Record<Kind, [number, number, number, number]>> = { class: [0, 10, 9.13, 0.6], lab: [20.48, 12, 11.13, 0.85], office: [32.72, 8, 7.3, 0.5] };
const fitX = ([x0, K, p, t]: number[], L: number, v: number) => { const x = v - x0, q = Math.min(1, (L - t) / p); return x <= p ? x * q : x >= K - t ? x + L - K : p * q + (L - t - p * q) * (x - p) / (K - t - p); };
/** Rough blocks until the real furniture is known. */
const ROUGH: Partial<Record<Kind, number[][]>> = {
  class: [[1.2, -4.7, 1.9, -3.3], [2.5, -1.6, 8.4, -0.4], [2.5, -3.6, 8.4, -2.4], [2.5, -5.6, 8.4, -4.4], [2.5, -7.4, 8.4, -6.4]],
  lab: [[22, -5.2, 22.8, -2.8], [24, -3.4, 31, -1.2], [24, -6.9, 31, -4.7]], office: [[34.4, -3.2, 39.4, -1.6], [34.4, -6.2, 39.4, -4.6]],
};

export class Levels {
  private houses: House[]; private rects: Partial<Record<Kind, number[][]>> = { ...ROUGH };
  // result of the last look: what is underfoot
  private h = 0; private on: Foot = 'out'; private house: House | null = null; private f = 0; private area: Area | null = null; private px = 0; private pz = 0;

  /** the rooms are not there yet: nobody gets in. `knocked` says that somebody has tried */
  shut = false; knocked = false;

  constructor(private outdoor: Grid | null, plans: Plan[]) { this.houses = plans.flatMap(p => p.annexes ?? []).concat(plans as Annex[]).map(p => this.build(p)); this.fill(); }

  private build(plan: Plan): House {
    const e = plan.frame.elements, far = Math.max(1, ...plan.porches.map(p => p.end)) + 0.5, nx = Math.ceil((2 * plan.hx + 2) / BIN), nz = Math.ceil((2 * plan.hz + 2) / BIN);
    const H: House = { plan, c: e[0], s: e[8], x: e[12], z: e[14], ox: plan.hx + 1, oz: plan.hz + 1, reach: Math.hypot(plan.hx, plan.hz) + far, nx, nz, storeys: [] };
    const rim = (plan as Annex).within ? 1e-6 : 0, bins = <T>() => Array.from({ length: nx * nz }, () => [] as T[]);
    for (const cells of plan.floors) {
      const S: Storey = { areas: [], segs: [], low: [], solids: [], at: bins(), walls: bins(), goods: bins() }; H.storeys.push(S);
      for (const c of cells) {
        S.areas.push({ x0: c.x0 - rim, z0: c.z0 - rim, x1: c.x1 + rim, z1: c.z1 + rim, cell: c }); S.segs.push(...c.segs); if (c.low) S.low.push(...c.low);
        const P = (x: number, z: number) => c.turn ? [c.x1 - x, c.z0 - z] : [c.x0 + x, c.z1 + z];
        // doorways: the passage through the wall and its two jambs
        const way = (g: Gap, end: (v: number, out: number) => number[]) => { if (g.k !== 'door' && g.k !== 'open') return; const t = g.outer ? plan.hull.t + 0.06 : 0.21, [a, b, p, q] = [end(g.a, -0.01), end(g.b, t), end(g.a, t), end(g.b, -0.01)];
          S.areas.push({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]), cell: c }); S.segs.push([...a, ...p], [...q, ...b]); };
        c.gaps.W.forEach(g => way(g, (v, o) => P(v, o))); c.gaps.C.forEach(g => way(g, (v, o) => P(v, -c.D - o))); c.gaps.A.forEach(g => way(g, (v, o) => P(-o, v))); c.gaps.B.forEach(g => way(g, (v, o) => P(c.L + o, v)));
        // the leaves standing open inside a room (as in shell.ts) are as solid as they look
        if (c.kind !== 'corr' && c.kind !== 'stair' && c.kind !== 'hall') for (const [w, at, lo, hi] of [['W', (v: number, o: number) => P(v, -o), 0, c.L], ['C', (v: number, o: number) => P(v, -c.D + o), 0, c.L], ['A', (v: number, o: number) => P(o, v), -c.D, 0], ['B', (v: number, o: number) => P(c.L - o, v), -c.D, 0]] as ['W' | 'C' | 'A' | 'B', (v: number, o: number) => number[], number, number][])
          for (const g of c.gaps[w]) if (g.k === 'door' || g.k === 'open' && (c.kind === 'class' || c.hull.id === 'mainN')) { const v = g.a - lo < hi - g.b ? g.a + 0.03 : g.b - 0.03; S.segs.push([...at(v, 0.03), ...at(v, g.b - g.a)]); }
        if (c.kind === 'stair') { const s = stairOf(plan, c), L = (x0: number, z0: number, x1: number, z1: number) => [...P(x0, z0), ...P(x1, z1)];
          if (!c.top || c.f) S.segs.push(L(s.mid, s.foot, s.mid, s.land)); // the handrail between the flights
          if (c.top && c.f) S.segs.push(L(0, s.foot, s.mid, s.foot));      // guard rail where no flight goes on up
          if (!c.top && !c.f) S.low.push(L(s.mid, s.foot, c.L, s.foot)); }  // the panel that closes the space under the upper flight
      }
      const put = <T>(to: T[][], v: T, x0: number, z0: number, x1: number, z1: number, m: number) => this.each(H, x0 - m, z0 - m, x1 + m, z1 + m, k => to[k].push(v));
      for (const a of S.areas) put(S.at, a, a.x0, a.z0, a.x1, a.z1, 0);
      for (const g of S.segs) put(S.walls, g, Math.min(g[0], g[2]), Math.min(g[1], g[3]), Math.max(g[0], g[2]), Math.max(g[1], g[3]), REACH);
    }
    return H;
  }
  private each(H: House, x0: number, z0: number, x1: number, z1: number, fn: (k: number) => void) {
    const q = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v / BIN))), i1 = q(x1 + H.ox, H.nx), j1 = q(z1 + H.oz, H.nz);
    for (let j = q(z0 + H.oz, H.nz); j <= j1; j++) for (let i = q(x0 + H.ox, H.nx); i <= i1; i++) fn(j * H.nx + i);
  }
  private bin(H: House, x: number, z: number) { const i = Math.floor((x + H.ox) / BIN), j = Math.floor((z + H.oz) / BIN); return i < 0 || j < 0 || i >= H.nx || j >= H.nz ? -1 : j * H.nx + i; }

  /** What stands in the rooms of one kind: rectangles in kit coordinates (class, lab, office) or in the room's own metres. */
  furniture(kind: Kind, rects: number[][]) { this.rects[kind] = rects; this.fill(); }
  /** Puts the furniture (kits and Cell.solid) into the lookup; call again when Cell.solid was filled in later. */
  fill() {
    for (const H of this.houses) H.plan.floors.forEach((cells, f) => { const S = H.storeys[f]; S.goods.forEach(b => (b.length = 0)); S.solids = [];
      for (const c of cells) {
        const kit = KIT[c.kind], list = (this.rects[c.kind] ?? []).map(([a, b, d, e]) => kit ? [fitX(kit, c.L, a), b / 8 * c.D, fitX(kit, c.L, d), e / 8 * c.D] : [a, b, d, e]);
        for (const [a, b, d, e, top = 0] of [...list, ...(c.solid ?? [])]) { const X = c.turn ? [c.x1 - a, c.x1 - d] : [c.x0 + a, c.x0 + d], Z = c.turn ? [c.z0 - b, c.z0 - e] : [c.z1 + b, c.z1 + e], r = [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z), top];
          S.solids.push(r); this.each(H, r[0] - REACH, r[1] - REACH, r[2] + REACH, r[3] + REACH, k => S.goods[k].push(r)); }
      } });
  }

  /** Highest floor of a storey at a point that can be reached from height y; -1e9 when there is none. */
  private tread(H: House, a: Area, f: number, y: number): number {
    const c = a.cell; if (c.tread) return c.tread(this.px, this.pz, y); const lv = H.plan.levels[f], x = c.turn ? c.x1 - this.px : this.px - c.x0, z = c.turn ? c.z0 - this.pz : this.pz - c.z1;
    if (c.kind !== 'stair') return lv; const s = stairOf(H.plan, c); if (z <= s.foot || (c.top && !f)) return lv;
    let best = !f && x <= s.mid ? lv : -1e9;
    if (!c.top) { const t = Math.max(0, Math.min(1, (z - s.foot) / (s.land - s.foot))) * c.rise / 2, h = lv + (x < s.mid || t >= c.rise / 2 ? t : c.rise - t); if (h <= y + UP) best = Math.max(best, h); }
    return best;
  }
  private find(H: House, f: number, k: number, x: number, z: number) { for (const a of H.storeys[f].at[k]) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return a; return null; }
  /** the open court in front of the north wing's gallery lies inside its outline */
  private court(H: House, x: number, z: number) { return H.plan.hull.use === 'wing' && z < -H.plan.hz + 4.02 && Math.abs(x) < 25; }

  /** Finds what is underfoot at a point for somebody at height y. */
  private look(x: number, z: number, y: number): Foot {
    this.on = 'out'; this.h = 0; this.house = null; this.area = null;
    for (const H of this.houses) {
      const dx = x - H.x, dz = z - H.z; if (Math.abs(dx) > H.reach || Math.abs(dz) > H.reach) continue;
      const P = H.plan, px = H.c * dx - H.s * dz, pz = H.s * dx + H.c * dz, annex = (P as Annex).within, rim = annex ? 1e-6 : 0, inside = Math.abs(px) < P.hx + rim && Math.abs(pz) < P.hz + rim && (!annex || annex(px, pz, y)); // no gap on the line between a part and its house
      this.px = px; this.pz = pz;
      if (inside) {
        let f = P.floors.length - 1; while (f > 0 && P.levels[f] > y + UP) f--; const k = this.bin(H, px, pz); let best = -1e9;
        for (let g = f; g >= Math.max(0, f - 1); g--) { const a = this.find(H, g, k, px, pz); if (!a) continue; const h = this.tread(H, a, g, y); if (h > best && h <= y + UP) { best = h; this.f = g; this.area = a; } }
        if (best > -1e8) { this.h = best; this.house = H; return (this.on = 'in'); }
      }
      for (const p of P.porches) if (px >= p.x0 && px <= p.x1 && pz >= p.z0 && pz <= p.z1) { const d = this.outward(p, px, pz); if (d < -0.02 && P.hull.use !== 'wing') continue; let h = p.g; const s = p.steps; for (let i = 0; i < s.length; i++) { if (d < s[i][0]) { if (i) h = s[i - 1][1] + (s[i][1] - s[i - 1][1]) * (d - s[i - 1][0]) / (s[i][0] - s[i - 1][0]); break; } h = s[i][1]; } this.h = h; this.house = H; this.f = 0; return (this.on = 'porch'); }
      if (inside && !this.court(H, px, pz)) { this.h = -1e9; this.house = H; return (this.on = 'none'); }
    }
    const d = deck(x, z); if (d !== null && this.outdoor && d <= y + UP) { this.h = d; return (this.on = 'deck'); }
    return this.on;
  }
  private outward(p: Plan['porches'][number], x: number, z: number) { return p.sign * (p.axis === 'z' ? z : x) - p.wall; }

  /** Floor height at a point for somebody at height y (0 on the open ground). */
  ground(x: number, z: number, y: number) { this.look(x, z, y); return this.h > -1e8 ? this.h : y; }

  /** Can somebody of radius r stand here, coming from floor height y? */
  free(x: number, y: number, z: number, r: number): boolean {
    const on = this.look(x, z, y); if (on === 'none' || this.h > y + UP || this.h < y - DOWN) return false;
    if (on === 'deck') return true; // the deck ends where the balustrades begin
    const H = this.house, h = this.h, f = this.f, px = this.px, pz = this.pz, G = this.outdoor;
    if (H) {
      const S = H.storeys[f], k = this.bin(H, px, pz);
      if (k >= 0) {
        for (const g of S.walls[k]) if (near(px, pz, g) < r * r) return false;
        for (const g of S.goods[k]) { const dx = Math.max(g[0] - px, 0, px - g[2]), dz = Math.max(g[1] - pz, 0, pz - g[3]); if (dx * dx + dz * dz < r * r) return false; }
        if (S.low.length && h < H.plan.levels[f] + 0.02) for (const g of S.low) if (near(px, pz, g) < r * r) return false;
      }
      if (on === 'in') return true;
    }
    if (!G) return true;
    // outdoors: the ring of the body on the grid. On a porch only what rises above the steps counts, and the wall beside the door is handled by the jambs above
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI / 4, qx = i < 8 ? x + Math.cos(a) * r : x, qz = i < 8 ? z + Math.sin(a) * r : z;
      if (!G.blocked(qx, qz)) continue; if (on === 'out' && i === 8) return false;
      const q = this.look(qx, qz, y); if (q === 'deck' || q === 'in' || (q === 'none' && on === 'porch')) continue; if (q !== 'porch') return false;
      const p = this.porch(); if (p && this.outward(p, this.px, this.pz) < 0.52 && this.house!.plan.hull.use !== 'wing') continue; if (G.tall(qx, qz)) return false;
    }
    return true;
  }
  private porch() { for (const p of this.house!.plan.porches) if (this.px >= p.x0 && this.px <= p.x1 && this.pz >= p.z0 && this.pz <= p.z1) return p; return null; }

  /** The room, corridor or stair somebody is in; y is a floor or an eye height. */
  where(x: number, y: number, z: number): { plan: Plan; cell: Cell } | null {
    for (const H of this.houses) { const dx = x - H.x, dz = z - H.z, px = H.c * dx - H.s * dz, pz = H.s * dx + H.c * dz; if (Math.abs(px) >= H.plan.hx || Math.abs(pz) >= H.plan.hz || (H.plan as Annex).within?.(px, pz, y) === false) continue;
      const P = H.plan; let f = P.floors.length - 1; while (f > 0 && P.levels[f] > y + 0.3) f--; const a = this.find(H, f, this.bin(H, px, pz), px, pz); if (a) return { plan: P, cell: a.cell }; }
    return null;
  }
  /** Is there air at this point (for a camera at the height of storey y)? Only walls count, not furniture. */
  open(x: number, y: number, z: number): 'in' | 'out' | null {
    const on = this.look(x, z, y); if (on === 'none') return null; const H = this.house; if (!H) return 'out';
    const k = this.bin(H, this.px, this.pz); if (k >= 0) for (const g of H.storeys[this.f].walls[k]) if (near(this.px, this.pz, g) < 0.0225) return null;
    return on === 'in' ? 'in' : 'out';
  }
  /** Indoors only: may the camera be here, `up` metres above the storey at height y? Not in a cupboard, not above the ceiling or in the flight of stairs overhead. */
  view(x: number, y: number, z: number, up: number): boolean {
    if (this.look(x, z, y) !== 'in' || !this.house || !this.area) return false; const c = this.area.cell, H = this.house, rel = y + up - this.h; if (rel < 0.2) return false;
    if (c.kind === 'stair') return rel < 2.05; if (rel > Math.min(2.75, c.H - 0.14)) return false;
    const k = this.bin(H, this.px, this.pz); if (k >= 0) for (const g of H.storeys[this.f].goods[k]) if (rel < g[4] + 0.08 && this.px > g[0] - 0.1 && this.px < g[2] + 0.1 && this.pz > g[1] - 0.1 && this.pz < g[3] + 0.1) return false;
    return true;
  }
  /** Nearest place to stand around a point, on the same floor. */
  nearestFree(x: number, y: number, z: number, r: number): [number, number] {
    for (let ring = 0; ring < 240; ring++) { const n = Math.max(1, ring * 8), d = ring * 0.2; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d; if (this.free(qx, y, qz, r) && Math.abs(this.ground(qx, qz, y) - y) < 0.7) return [qx, qz]; } }
    return [x, z];
  }
}
/** squared distance from a point to a wall line */
function near(x: number, z: number, g: number[]) { const dx = g[2] - g[0], dz = g[3] - g[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - g[0]) * dx + (z - g[1]) * dz) / l)) : 0, ex = x - g[0] - dx * t, ez = z - g[1] - dz * t; return ex * ex + ez * ez; }

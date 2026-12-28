import type { Grid } from '../core/walk';
import { deck } from '../world/lake';
import { wx, wz } from '../world/layout';
import { EAST } from '../world/traffic';
import { SWEPT } from '../world/ways';

/* Finds the way across campus and town for the line on the map: a grid of 1 m over the walking grid, looked at every half metre so that no trunk stands between two cells, roads and paths preferred. */
export type XZ = [number, number];
/** streets and paths as lines with a width, world metres */
export const ROADS: { pts: XZ[]; w: number; street: boolean }[] = [
  { pts: [[wx(14), wz(-440)], [wx(14), wz(900)]], w: 21, street: true }, { pts: EAST.map(([x, y]): XZ => [wx(x), wz(y)]), w: 8.4, street: true },
  ...SWEPT.filter(s => s.w > 1).map(s => ({ pts: s.pts.map(([x, y]): XZ => [wx(x), wz(y)]), w: s.w, street: false })),
];
const HALF = 468, C = 1, N = HALF * 2 / C, M = N * 2; // M: the lattice of half cells

export class Nav {
  /** half-metre lattice: 1 where a body does not fit; cell (i, j) of the way stands at lattice point (2i + 1, 2j + 1) */
  private shut = new Uint8Array(M * M); private foot = new Uint8Array(N * N); /** 0 open, 1 something within 1.3 m, 2 within 0.8 m */ private tight = new Uint8Array(N * N); private road = new Uint8Array(N * N);
  private cost = new Float32Array(N * N); private from = new Int32Array(N * N); private done = new Uint8Array(N * N);
  private keys = new Float64Array(65536); private ids = new Int32Array(65536); private turn = 0;
  /** what stands in the way without being in the walking grid (the stunt ramps) */
  constructor(private grid: Grid, private also: (x: number, z: number) => boolean = () => false, later = false) { if (!later) this.ready(); }
  private laid: Generator<void> | null = this.lay();
  /** works out where one can go, for so many milliseconds; true: done. Made with `later`, nothing may be asked of it before */
  ready(ms = Infinity) { const t0 = performance.now(); while (this.laid) { if (this.laid.next().done) this.laid = null; else if (performance.now() - t0 >= ms) return false; } return true; }
  private *lay(): Generator<void> {
    for (let q = 0; q < M; q++) { for (let p = 0; p < M; p++) if (!this.fits(p * C / 2 - HALF, q * C / 2 - HALF)) this.shut[q * M + p] = 1; if (q % 8 === 0) yield; }
    for (let k = 0; k < N * N; k++) { if (k % 8192 === 0) yield; const [x, z] = this.at(k), p = k % N * 2 + 1, q = Math.floor(k / N) * 2 + 1; let far = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (this.shut[Math.min(M - 1, q + b < 0 ? 0 : q + b) * M + Math.min(M - 1, p + a < 0 ? 0 : p + a)]) far = Math.max(far, Math.abs(a) < 2 && Math.abs(b) < 2 ? 2 : 1); this.tight[k] = far; this.foot[k] = deck(x, z) !== null || deck(x + 1.2, z) !== null || deck(x - 1.2, z) !== null ? 1 : 0; }
    for (const r of ROADS) for (let k = 1; k < r.pts.length; k++) {
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], n = Math.ceil(Math.hypot(bx - ax, bz - az)), h = Math.ceil(r.w / 2);
      for (let t = 0; t <= n; t++) for (let b = -h; b <= h; b++) for (let a = -h; a <= h; a++) { const i = this.cell(ax + (bx - ax) * t / n + a, az + (bz - az) * t / n + b); if (i >= 0) this.road[i] = 1; }
    }
  }
  /** room for a body (24 cm to every side). Every square of the walking grid it touches is looked at: a low wall is only one of them thick */
  private fits(x: number, z: number) {
    if (this.also(x, z)) return false; const q = 0.25, a = Math.floor((x - 0.24) / q), b = Math.floor((x + 0.24) / q), c = Math.floor((z - 0.24) / q), d = Math.floor((z + 0.24) / q);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const u = (i + 0.5) * q, v = (j + 0.5) * q; if (this.grid.blocked(u, v) && deck(u, v) === null) return false; } return true;
  }
  /** nothing stands on the straight line between two points */
  private straight(ax: number, az: number, bx: number, bz: number) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25); for (let i = 0; i <= n; i++) if (!this.fits(ax + (bx - ax) * i / (n || 1), az + (bz - az) * i / (n || 1))) return false; return true; }
  /** metres to the nearest thing in the way, for each cell; `work` gets it ready while one plays, and whoever drives before that waits for the rest of it */
  private gap: Float32Array | null = null; private gaps: Generator<void, Float32Array> | null = null;
  private *measure(): Generator<void, Float32Array> {
    const d = new Float32Array(M * M), o = 0.5, w = o * Math.SQRT2, some = 48; for (let k = 0; k < M * M; k++) d[k] = this.shut[k] ? 0 : 99; yield;
    for (let q = 1; q < M - 1; q++) { for (let p = 1; p < M - 1; p++) { const k = q * M + p; d[k] = Math.min(d[k], d[k - 1] + o, d[k - M] + o, d[k - M - 1] + w, d[k - M + 1] + w); } if (q % some === 0) yield; }
    for (let q = M - 2; q > 0; q--) { for (let p = M - 2; p > 0; p--) { const k = q * M + p; d[k] = Math.min(d[k], d[k + 1] + o, d[k + M] + o, d[k + M + 1] + w, d[k + M - 1] + w); } if (q % some === 0) yield; }
    const g = new Float32Array(N * N); for (let k = 0; k < N * N; k++) g[k] = d[(Math.floor(k / N) * 2 + 1) * M + k % N * 2 + 1]; return g;
  }
  private room() { this.gaps ??= this.measure(); while (!this.gap) { const r = this.gaps.next(); if (r.done) this.gap = r.value; } return this.gap; }

  private late: { ask: [number, number, number, number, boolean, number]; run: Generator<void, XZ[] | null>; then: (way: XZ[]) => void } | null = null;
  get busy() { return !!this.late; }
  /** like `route`, but worked out a little at a time by `work`: a long way takes 80 ms. Asking again drops what was asked before. */
  soon(ax: number, az: number, bx: number, bz: number, wheels: boolean, wide: number, then: (way: XZ[]) => void) { this.late = { ask: [ax, az, bx, bz, wheels, wide], run: this.find(ax, az, bx, bz, wheels, wide), then }; }
  drop() { this.late = null; }
  /** a few milliseconds a picture for what can wait */
  work(ms: number) {
    const t0 = performance.now(), more = () => performance.now() - t0 < ms;
    if (this.late && !(this.late.ask[5] && !this.gap)) do { const l = this.late!, r = l.run.next(); if (!r.done) continue; if (r.value) { this.late = null; l.then(r.value); return; } l.run = this.find(...l.ask); /* another way was looked for in between */ } while (more());
    else if (!this.gap) { this.gaps ??= this.measure(); do { const r = this.gaps.next(); if (r.done) this.gap = r.value; } while (!this.gap && more()); }
  }
  private cell(x: number, z: number) { const i = Math.floor((x + HALF) / C), j = Math.floor((z + HALF) / C); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; }
  private at(k: number): XZ { return [(k % N + 0.5) * C - HALF, (Math.floor(k / N) + 0.5) * C - HALF]; }
  private wall(i: number, j: number) { return this.shut[(2 * j + 1) * M + 2 * i + 1] === 1; }
  /** the same for whoever stands at (x, z) himself: shoulder to the wall there is no room to every side of him, but the wall is still not to be crossed */
  private seen(u: number, v: number, x: number, z: number) {
    const l = Math.hypot(u - x, v - z), n = Math.ceil(l / 0.2); for (let i = 0; i <= n; i++) { const t = i / (n || 1), a = u + (x - u) * t, b = v + (z - v) * t, d = l * (1 - t); if (d < 0.25) break; if (d < 0.8 ? this.grid.blocked(a, b) && deck(a, b) === null : !this.fits(a, b)) return false; } return true;
  }
  /** the nearest cell to stand on, one with a clear line to the point if there is any */
  private open(x: number, z: number) {
    let best = -1, bd = 1e9; const c = this.cell(x, z); if (c < 0) return -1; const ci = c % N, cj = Math.floor(c / N);
    for (let b = -12; b <= 12; b++) for (let a = -12; a <= 12; a++) { const i = ci + a, j = cj + b; if (i < 0 || j < 0 || i >= N || j >= N || this.wall(i, j)) continue; const k = j * N + i, [u, v] = this.at(k); let d = Math.hypot(u - x, v - z); if (d >= bd) continue; if (!this.seen(u, v, x, z)) d += 20; if (d < bd) { bd = d; best = k; } } return best;
  }

  /** The way from a to b; when b lies inside a house it ends as near as one can get. wheels: not over the bridge or through the corridor; wide: half the width of a car or bus, which keeps to where it has room to turn. */
  /** `within`: only ways shorter than so many metres are of use, so nothing is looked at that lies too far off for one. Without it a place that cannot be
      reached has the whole town looked through, 70 ms of standing still. */
  route(ax: number, az: number, bx: number, bz: number, wheels = false, wide = 0, within = 1e9): XZ[] { const run = this.find(ax, az, bx, bz, wheels, wide, within); for (;;) { const r = run.next(); if (r.done) return r.value!; } }
  /** null: somebody else has used the rows of numbers in the meantime */
  private *find(ax: number, az: number, bx: number, bz: number, wheels: boolean, wide: number, within = 1e9): Generator<void, XZ[] | null> {
    const mine = ++this.turn, gap = wide ? this.room() : null, need = wide * 1.6 + 0.2;
    const s = this.open(ax, az), g = this.cell(bx, bz); if (s < 0 || g < 0) return [[ax, az], [bx, bz]];
    const cost = this.cost.fill(1e9), from = this.from.fill(-1), done = this.done.fill(0), gi = g % N, gj = Math.floor(g / N), far = (i: number, j: number) => Math.sqrt((i - gi) * (i - gi) + (j - gj) * (j - gj));
    // the cells still to look at, the most promising on top; two plain rows of numbers, because a long way puts half a million of them in and out
    let F = this.keys, K = this.ids, size = 0;
    const push = (f: number, k: number) => {
      if (size === F.length) { F = new Float64Array(size * 2); F.set(this.keys); K = new Int32Array(size * 2); K.set(this.ids); this.keys = F; this.ids = K; }
      let i = size++; while (i) { const p = (i - 1) >> 1; if (F[p] <= f) break; F[i] = F[p]; K[i] = K[p]; i = p; } F[i] = f; K[i] = k;
    };
    const pop = () => {
      const top = K[0]; if (--size) { const f = F[size], k = K[size]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && F[c + 1] < F[c]) c++; if (f <= F[c]) break; F[i] = F[c]; K[i] = K[c]; i = c; } F[i] = f; K[i] = k; } return top;
    };
    const mid = (wx(14) + HALF) / C - 0.5; // 国泰路: keep to the right, north (-z) on its east side
    const road = this.road, tight = this.tight, shut = this.shut, foot = this.foot, si = s % N, sj = Math.floor(s / N);
    cost[s] = 0; push(far(si, sj), s); let end = s, near = far(si, sj), seen = 0;
    while (size && seen < 360000) {
      const k = pop(); if (done[k]) continue; const i = k % N, j = (k - i) / N; done[k] = 1; seen++; const d = far(i, j); if (d < near) { near = d; end = k; } if (d < 1.1) break; if (near < 16 && seen > 240000) break;
      if (seen % 1024 === 0) { yield; if (this.turn !== mine) return null; }
      const here = cost[k], hub = (2 * j + 1) * M + 2 * i + 1;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= N || y >= N) continue; const q = y * N + x; if (done[q] || shut[hub + 2 * (b * M + a)] === 1 || shut[hub + b * M + a] || (wheels && foot[q])) continue; if (within < 1e9 && (far(x, y) + Math.sqrt((x - si) * (x - si) + (y - sj) * (y - sj))) * C > within + 2) continue;
        const t = tight[q], c = here + (a && b ? 1.414 : 1) * (road[q] ? 1 : 1.7) * (t ? (wheels ? (t > 1 ? 14 : 5) : t > 1 ? 2.2 : 1.4) : 1) * (gap ? (gap[q] < need ? 9 : gap[q] < need + 1 ? 3 : gap[q] < need + 2 ? 1.4 : 1) : 1) * (wheels && b && Math.abs(x - mid) < 12 && (x - mid) * b > 0 ? 3 : 1);
        if (c < cost[q]) { cost[q] = c; from[q] = k; push(c + far(x, y), q); }
      }
    }
    const out: XZ[] = []; for (let k = end; k >= 0; k = from[k]) out.push(this.at(k)); out.reverse(); yield; // from here on nothing shared is written
    // rounded corners, but never closer to a wall than the way itself
    for (let r = 0; r < 5; r++) for (let i = 1; i < out.length - 1; i++) { const x = (out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, z = (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4, q = this.cell(x, z), k = this.cell(out[i][0], out[i][1]); if (this.tight[q] <= this.tight[k] && (!this.tight[q] || (this.straight(...out[i - 1], x, z) && this.straight(x, z, ...out[i + 1])))) out[i] = [x, z]; }
    // straight on at both ends, as far as nothing stands there
    const last = (n: number) => out[out.length - n]; while (out.length > 1 && Math.hypot(last(1)[0] - bx, last(1)[1] - bz) < 3 && this.straight(...last(2), bx, bz)) out.pop(); while (out.length > 1 && Math.hypot(out[0][0] - ax, out[0][1] - az) < 2.5 && this.straight(ax, az, ...out[1])) out.shift(); out.push([bx, bz]); return out;
  }
}

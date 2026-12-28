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
  /** what stands in the way without being in the walking grid (the stunt ramps) */
  constructor(private grid: Grid, private also: (x: number, z: number) => boolean = () => false) {
    for (let q = 0; q < M; q++) for (let p = 0; p < M; p++) if (!this.fits(p * C / 2 - HALF, q * C / 2 - HALF)) this.shut[q * M + p] = 1;
    for (let k = 0; k < N * N; k++) { const [x, z] = this.at(k), p = k % N * 2 + 1, q = Math.floor(k / N) * 2 + 1; let far = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (this.shut[Math.min(M - 1, q + b < 0 ? 0 : q + b) * M + Math.min(M - 1, p + a < 0 ? 0 : p + a)]) far = Math.max(far, Math.abs(a) < 2 && Math.abs(b) < 2 ? 2 : 1); this.tight[k] = far; this.foot[k] = deck(x, z) !== null || deck(x + 1.2, z) !== null || deck(x - 1.2, z) !== null ? 1 : 0; }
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
  /** metres to the nearest thing in the way, for each cell; worked out when somebody first drives */
  private gap: Float32Array | null = null;
  private room() {
    if (this.gap) return this.gap; const d = new Float32Array(M * M), o = 0.5, w = o * Math.SQRT2; for (let k = 0; k < M * M; k++) d[k] = this.shut[k] ? 0 : 99;
    for (let q = 1; q < M - 1; q++) for (let p = 1; p < M - 1; p++) { const k = q * M + p; d[k] = Math.min(d[k], d[k - 1] + o, d[k - M] + o, d[k - M - 1] + w, d[k - M + 1] + w); }
    for (let q = M - 2; q > 0; q--) for (let p = M - 2; p > 0; p--) { const k = q * M + p; d[k] = Math.min(d[k], d[k + 1] + o, d[k + M] + o, d[k + M + 1] + w, d[k + M - 1] + w); }
    const g = this.gap = new Float32Array(N * N); for (let k = 0; k < N * N; k++) g[k] = d[(Math.floor(k / N) * 2 + 1) * M + k % N * 2 + 1]; return g;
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
  route(ax: number, az: number, bx: number, bz: number, wheels = false, wide = 0): XZ[] {
    const gap = wide ? this.room() : null, need = wide * 1.6 + 0.2;
    const s = this.open(ax, az), g = this.cell(bx, bz); if (s < 0 || g < 0) return [[ax, az], [bx, bz]];
    const cost = this.cost.fill(1e9), from = this.from.fill(-1), done = this.done.fill(0), heap: [number, number][] = [], gi = g % N, gj = Math.floor(g / N), far = (k: number) => Math.hypot(k % N - gi, Math.floor(k / N) - gj);
    const push = (f: number, k: number) => { let i = heap.push([f, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top[1]; };
    const mid = (wx(14) + HALF) / C - 0.5; // 国泰路: keep to the right, north (-z) on its east side
    cost[s] = 0; push(far(s), s); let end = s, near = far(s), seen = 0;
    while (heap.length && seen < 360000) {
      const k = pop(); if (done[k]) continue; done[k] = 1; seen++; const d = far(k); if (d < near) { near = d; end = k; } if (d < 1.1) break; if (near < 16 && seen > 240000) break;
      const i = k % N, j = Math.floor(k / N);
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= N || y >= N) continue; const q = y * N + x; if (done[q] || this.wall(x, y) || this.shut[(2 * j + 1 + b) * M + 2 * i + 1 + a] || (wheels && this.foot[q])) continue; const t = this.tight[q], c = cost[k] + (a && b ? 1.414 : 1) * (this.road[q] ? 1 : 1.7) * (t ? (wheels ? (t > 1 ? 14 : 5) : t > 1 ? 2.2 : 1.4) : 1) * (gap ? (gap[q] < need ? 9 : gap[q] < need + 1 ? 3 : gap[q] < need + 2 ? 1.4 : 1) : 1) * (wheels && b && Math.abs(x - mid) < 12 && (x - mid) * b > 0 ? 3 : 1); if (c < cost[q]) { cost[q] = c; from[q] = k; push(c + far(q), q); } }
    }
    const out: XZ[] = []; for (let k = end; k >= 0; k = from[k]) out.push(this.at(k)); out.reverse();
    // rounded corners, but never closer to a wall than the way itself
    for (let r = 0; r < 5; r++) for (let i = 1; i < out.length - 1; i++) { const x = (out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, z = (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4, q = this.cell(x, z), k = this.cell(out[i][0], out[i][1]); if (this.tight[q] <= this.tight[k] && (!this.tight[q] || (this.straight(...out[i - 1], x, z) && this.straight(x, z, ...out[i + 1])))) out[i] = [x, z]; }
    // straight on at both ends, as far as nothing stands there
    const last = (n: number) => out[out.length - n]; while (out.length > 1 && Math.hypot(last(1)[0] - bx, last(1)[1] - bz) < 3 && this.straight(...last(2), bx, bz)) out.pop(); while (out.length > 1 && Math.hypot(out[0][0] - ax, out[0][1] - az) < 2.5 && this.straight(ax, az, ...out[1])) out.shift(); out.push([bx, bz]); return out;
  }
}

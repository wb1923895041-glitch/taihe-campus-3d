import type { Grid } from '../core/walk';
import { deck } from '../world/lake';
import { wx, wz } from '../world/layout';
import { EAST } from '../world/traffic';
import { SWEPT } from '../world/ways';

/* Finds the way across campus and town for the line on the map: a coarse grid (2 m) over the walking grid, roads and paths preferred. */
export type XZ = [number, number];
/** streets and paths as lines with a width, world metres */
export const ROADS: { pts: XZ[]; w: number; street: boolean }[] = [
  { pts: [[wx(14), wz(-440)], [wx(14), wz(900)]], w: 21, street: true }, { pts: EAST.map(([x, y]): XZ => [wx(x), wz(y)]), w: 8.4, street: true },
  ...SWEPT.filter(s => s.w > 1).map(s => ({ pts: s.pts.map(([x, y]): XZ => [wx(x), wz(y)]), w: s.w, street: false })),
];
const HALF = 468, C = 2, N = HALF * 2 / C;

export class Nav {
  private wall = new Uint8Array(N * N); private foot = new Uint8Array(N * N); private tight = new Uint8Array(N * N); private road = new Uint8Array(N * N);
  constructor(grid: Grid) {
    const shut = (x: number, z: number) => grid.blocked(x, z) && deck(x, z) === null;
    for (let k = 0; k < N * N; k++) { const [x, z] = this.at(k); let near = 0, far = 0; for (let b = -6; b <= 6; b++) for (let a = -6; a <= 6; a++) if (shut(x + a * 0.225, z + b * 0.225)) { if (Math.abs(a) < 3 && Math.abs(b) < 3) near++; far++; } this.wall[k] = near ? 1 : 0; this.tight[k] = far ? 1 : 0; this.foot[k] = deck(x, z) !== null || deck(x + 1.2, z) !== null || deck(x - 1.2, z) !== null ? 1 : 0; }
    for (const r of ROADS) for (let k = 1; k < r.pts.length; k++) {
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], n = Math.ceil(Math.hypot(bx - ax, bz - az)), h = Math.ceil(r.w / 2);
      for (let t = 0; t <= n; t++) for (let b = -h; b <= h; b++) for (let a = -h; a <= h; a++) { const i = this.cell(ax + (bx - ax) * t / n + a, az + (bz - az) * t / n + b); if (i >= 0) this.road[i] = 1; }
    }
  }
  private cell(x: number, z: number) { const i = Math.floor((x + HALF) / C), j = Math.floor((z + HALF) / C); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; }
  private at(k: number): XZ { return [(k % N + 0.5) * C - HALF, (Math.floor(k / N) + 0.5) * C - HALF]; }
  private open(x: number, z: number) { let best = -1, bd = 1e9; const c = this.cell(x, z); if (c < 0) return -1; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const k = c + j * N + i, d = i * i + j * j; if (k >= 0 && k < N * N && !this.wall[k] && d < bd) { bd = d; best = k; } } return best; }

  /** The way from a to b; when b lies inside a house it ends as near as one can get. wheels: not over the bridge or through the corridor. */
  route(ax: number, az: number, bx: number, bz: number, wheels = false): XZ[] {
    const s = this.open(ax, az), g = this.cell(bx, bz); if (s < 0 || g < 0) return [[ax, az], [bx, bz]];
    const cost = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N), heap: [number, number][] = [], gi = g % N, gj = Math.floor(g / N), far = (k: number) => Math.hypot(k % N - gi, Math.floor(k / N) - gj);
    const push = (f: number, k: number) => { let i = heap.push([f, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top[1]; };
    const mid = (wx(14) + HALF) / C - 0.5; // 国泰路: keep to the right, north (-z) on its east side
    cost[s] = 0; push(far(s), s); let end = s, near = far(s), seen = 0;
    while (heap.length && seen < 90000) {
      const k = pop(); if (done[k]) continue; done[k] = 1; seen++; const d = far(k); if (d < near) { near = d; end = k; } if (d < 1.1) break; if (near < 8 && seen > 60000) break;
      const i = k % N, j = Math.floor(k / N);
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= N || y >= N) continue; const q = y * N + x; if (this.wall[q] || (wheels && this.foot[q]) || (a && b && (this.wall[j * N + x] || this.wall[y * N + i]))) continue; const c = cost[k] + (a && b ? 1.414 : 1) * (this.road[q] ? 1 : 1.7) * (this.tight[q] ? (wheels ? 6 : 1.8) : 1) * (wheels && b && Math.abs(x - mid) < 6 && (x - mid) * b > 0 ? 3 : 1); if (c < cost[q]) { cost[q] = c; from[q] = k; push(c + d, q); } }
    }
    const out: XZ[] = []; for (let k = end; k >= 0; k = from[k]) out.push(this.at(k)); out.reverse();
    // rounded corners, but never closer to a wall than the way itself
    for (let r = 0; r < 2; r++) for (let i = 1; i < out.length - 1; i++) { const x = (out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, z = (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4, q = this.cell(x, z), k = this.cell(out[i][0], out[i][1]); if (!this.wall[q] && this.tight[q] <= this.tight[k]) out[i] = [x, z]; }
    while (out.length > 1 && Math.hypot(out[out.length - 1][0] - bx, out[out.length - 1][1] - bz) < 3) out.pop(); while (out.length > 1 && Math.hypot(out[0][0] - ax, out[0][1] - az) < 2.5) out.shift(); out.push([bx, bz]); return out;
  }
}

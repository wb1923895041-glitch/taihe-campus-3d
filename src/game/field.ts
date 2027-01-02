import type { Levels } from '../core/levels';
import type { Grid } from '../core/walk';
import { deck } from '../world/lake';
import type { XZ } from './nav';

/* How far every place near a point is from it on foot, over open ground. Reckoned once, it shows any number of people the way there;
   a way for each of them from nav.ts would cost a whole search of the town every time. */
const R = 95, N = R * 2 + 1, HALF = 480, W = HALF * 2, FAR = 60000, SPAN = 32;
export class Field {
  private d = new Uint16Array(N * N).fill(FAR); private ox = 0; private oz = 0;
  /** what is known of the ground, 1 m cells: 1 room for a body, 2 none */ private known = new Uint8Array(W * W);
  /** `room`: half of what has to fit through, m */
  constructor(private grid: Grid, private levels: Levels, private room = 0.3) {}
  private open(i: number, j: number) {
    if (i < 0 || j < 0 || i >= W || j >= W) return false; const k = j * W + i; if (this.known[k]) return this.known[k] === 1;
    const x = i + 0.5 - HALF, z = j + 0.5 - HALF; let ok = !this.levels.where(x, 0.1, z);
    for (let b = -1; b <= 1 && ok; b++) for (let a = -1; a <= 1 && ok; a++) { const u = x + a * this.room, v = z + b * this.room; if (this.grid.blocked(u, v) && deck(u, v) === null) ok = false; }
    this.known[k] = ok ? 1 : 2; return ok;
  }
  private row = 0;
  /** look at three more rows of the ground round this place, so that the first reckoning does not have to do it all at once */
  learn(x: number, z: number) { const ci = Math.floor(x + HALF), cj = Math.floor(z + HALF); for (let n = 0; n < 3; n++) { const j = cj - R + this.row; this.row = (this.row + 1) % N; for (let i = ci - R; i <= ci + R; i++) this.open(i, j); } }
  /** reckon it for this place; false when there is no open ground by it */
  to(x: number, z: number): boolean {
    const ci = Math.floor(x + HALF), cj = Math.floor(z + HALF), d = this.d.fill(FAR); this.ox = ci - R; this.oz = cj - R;
    for (let go = 0, got = 0; go < 5 && got < 1500; go++) { // a gap between two hedges is no use to anybody who comes from elsewhere: then on from the next open place as well
      let s = -1, r = 0; for (; r < 12 && s < 0; r++) for (let b = -r; b <= r && s < 0; b++) for (let a = -r; a <= r; a++) { const k = (R + b) * N + R + a; if (Math.max(Math.abs(a), Math.abs(b)) === r && d[k] === FAR && this.open(ci + a, cj + b)) { s = k; break; } }
      if (s < 0) return got > 0; got += this.flood(s, r * 10);
    }
    return true;
  }
  private flood(s: number, from: number) {
    const d = this.d, ring: number[][] = Array.from({ length: SPAN }, () => []); ring[from % SPAN].push(s); d[s] = from; let left = 1, got = 0; // costs: 10 straight on, 14 across; a ring of lists serves as the queue
    for (let c = from; left; c++) { const l = ring[c % SPAN]; for (const k of l) { left--; if (d[k] !== c) continue; got++; const i = k % N, j = (k - i) / N;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= N || q >= N) continue; const m = q * N + p, n = c + (a && b ? 14 : 10); if (n >= d[m] || !this.open(this.ox + p, this.oz + q)) continue; if (a && b && !(this.open(this.ox + i + a, this.oz + j) && this.open(this.ox + i, this.oz + j + b))) continue; d[m] = n; ring[n % SPAN].push(m); left++; }
    } l.length = 0; }
    return got;
  }
  private cell(x: number, z: number) { const i = Math.floor(x + HALF) - this.ox, j = Math.floor(z + HALF) - this.oz; return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : j * N + i; }
  /** metres to go from here; Infinity when there is no way, or it is too far off */
  far(x: number, z: number) { const k = this.cell(x, z); return k < 0 || this.d[k] === FAR ? Infinity : this.d[k] / 10; }
  /** the next place to make for; `off`: away from the point instead */
  next(x: number, z: number, off = false): XZ | null {
    let k = this.cell(x, z), to: XZ | null = null; if (k < 0) return null;
    for (let n = 0; n < 3; n++) { let best = k, bd = this.d[k] === FAR && off ? -1 : this.d[k]; for (const o of [1, -1, N, -N, N + 1, N - 1, 1 - N, -N - 1]) { const e = this.d[k + o]; if (e === undefined || e === FAR) continue; if (off ? e > bd : e < bd) { bd = e; best = k + o; } } if (best === k) break; k = best; const i = k % N, j = (k - i) / N, p: XZ = [this.ox + i + 0.5 - HALF, this.oz + j + 0.5 - HALF]; if (to && this.room < 1 && !this.clear(x, z, p)) break; to = p; if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) break; }
    return to;
  }
  /** for those on foot: straight there without a post or a corner in between: three cells on is no good if he runs against something on the way */
  private clear(x: number, z: number, p: XZ) {
    const dx = p[0] - x, dz = p[1] - z, l = Math.hypot(dx, dz), n = Math.ceil(l / 0.2), u = -dz / (l || 1) * 0.22, v = dx / (l || 1) * 0.22;
    for (let i = 1; i <= n; i++) for (const s of [-1, 0, 1]) { const a = x + dx * i / n + u * s, b = z + dz * i / n + v * s; if (this.grid.blocked(a, b) && deck(a, b) === null) return false; } return true;
  }
  /** a place somebody can come from: between `near` and `most` metres to walk */
  spot(near: number, most: number, ok: (x: number, z: number) => boolean): XZ | null {
    for (let n = 0; n < 260; n++) { const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N), d = this.d[j * N + i] / 10; if (d < near || d > most) continue; const x = this.ox + i + 0.5 - HALF, z = this.oz + j + 0.5 - HALF; if (ok(x, z)) return [x, z]; }
    return null;
  }
}

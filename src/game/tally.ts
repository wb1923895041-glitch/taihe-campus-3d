import type { Noises } from './fx';
import type { Pops } from './pops';
import type { Sandbox } from './sandbox';

/* How much comes down in one go outside the contests: the count climbs where the pieces fall and is settled once nothing more has fallen for a
   moment. The best one is remembered. */
const KEY = 'taihe.tally', QUIET = 1.5;
export class Tally {
  private was = 0; private n = 0; private t = 0; private best = 0;
  constructor(private box: Sandbox, private pops: Pops, private noise: Noises, /** a new record */ private record: (n: number) => void) { try { this.best = +(localStorage.getItem(KEY) ?? 0) || 0; } catch { /* private window */ } }
  /** off: a contest counts for itself */
  update(dt: number, off: boolean) {
    const d = this.box.broken - this.was; this.was = this.box.broken; if (off || d < 0) { this.n = 0; return; }
    if (d > 0) { this.n += d; this.t = QUIET; if (this.n >= 3) { const at = this.box.last.clone(); at.y = Math.max(0.6, at.y) + 0.9; this.pops.say(`×${this.n}`, at, 1 + Math.min(1.6, this.n / 25), this.n >= 20 ? '#ffd84a' : '#fff', 'tally'); this.noise.climb(Math.min(20, this.n / 2)); } }
    else if (this.n && (this.t -= dt) <= 0) { const n = this.n; this.n = 0; if (n < 8 || n <= this.best) return; this.best = n; try { localStorage.setItem(KEY, String(n)); } catch { /* private window */ } this.record(n); }
  }
}

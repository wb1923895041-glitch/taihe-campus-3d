import type { Levels } from '../core/levels';
import type { XZ } from './nav';

/* The way to a room, through doors, corridors and up the stairs. It is looked for once, outwards from the room, as far as the nearest
   door to the open; whoever stands elsewhere in the house makes the search go on until it reaches him. */
const BODY = 0.22, WIDE = 0.4;
type Node = { x: number; z: number; y: number; to: Node | null };
export class Indoors {
  private known = new Map<string, Node>(); private queue: Node[] = []; private n = 0;
  /** the open ground in front of the door the way leads through */
  door: XZ | null = null;
  /** s: metres from spot to spot; between desks it takes a finer net */
  constructor(private levels: Levels, private goal: { x: number; z: number; y: number }, private s = 0.3) { this.add(goal.x, goal.z, goal.y, null); while (!this.door && this.grow()); }
  private key(x: number, z: number, y: number) { const S = this.s; return `${Math.round((x - this.goal.x) / S)},${Math.round((z - this.goal.z) / S)},${Math.round(y / 1.2)}`; }
  private add(x: number, z: number, y: number, to: Node | null) { const k = this.key(x, z, y); if (this.known.has(k)) return; const n = { x, z, y, to }; this.known.set(k, n); this.queue.push(n); }
  /** one more spot; false when the whole house has been seen */
  private grow(): boolean {
    const a = this.queue[this.n++], L = this.levels, S = this.s; if (!a || this.n > 60000) return false;
    if (a.y < 0.1 && L.open(a.x, a.y, a.z) === 'out' && L.ground(a.x, a.z, a.y) < 0.02) { this.door ??= [a.x, a.z]; return true; } // outdoors it is the business of the other map
    for (const [dx, dz] of [[S, 0], [-S, 0], [0, S], [0, -S]]) { const x = a.x + dx, z = a.z + dz; if (L.free(x, a.y, z, BODY)) this.add(x, z, L.ground(x, z, a.y), a); }
    return true;
  }
  /** the nearest known spot, one that can be walked to straight on if there is any: not the flight of stairs behind the handrail */
  private at(x: number, z: number, y: number): Node | null {
    const S = this.s; let any: Node | null = null;
    for (let r = 0; r < 4; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const n = this.known.get(this.key(x + a * S, z + b * S, y)); if (!n || Math.abs(n.y - y) >= 0.7) continue; if (this.straight(x, z, y, n)) return n; any ??= n; } return any;
  }
  private straight(x: number, z: number, y: number, n: Node) { const L = this.levels, k = Math.ceil(Math.hypot(n.x - x, n.z - z) / 0.1); for (let i = 1; i <= k; i++) { const u = x + (n.x - x) * i / k, v = z + (n.z - z) * i / k; if (!L.free(u, y, v, BODY - 0.02)) return false; y = L.ground(u, v, y); } return true; }
  /** the way is known from here: also on the steps and under the porch before the door, which count as outdoors */
  knows(x: number, z: number, y: number) { return !!this.at(x, z, y); }
  /** from somewhere in the house to the room; null when there is no way */
  way(x: number, z: number, y: number): XZ[] | null {
    let n = this.at(x, z, y); while (!n && this.grow()) if (this.n % 400 === 0) n = this.at(x, z, y); n ??= this.at(x, z, y); if (!n) return null;
    const spots: Node[] = []; for (; n; n = n.to) spots.push({ ...n });
    // rounded, but not across the end of a wall or a handrail
    for (let r = 0; r < 4; r++) for (let i = 1; i < spots.length - 1; i++) { const p = spots[i], u = (spots[i - 1].x + p.x * 2 + spots[i + 1].x) / 4, v = (spots[i - 1].z + p.z * 2 + spots[i + 1].z) / 4; if (this.levels.free(u, p.y, v, BODY)) { p.x = u; p.z = v; } }
    // kept a little off the ends of handrails and walls where there is room, so that who cuts the corner does not run into them
    for (let i = 1; i < spots.length - 1; i++) { const p = spots[i], L = this.levels; if (L.free(p.x, p.y, p.z, WIDE)) continue;
      search: for (const d of [0.1, 0.2, 0.3]) for (let k = 0; k < 8; k++) { const u = p.x + Math.cos(k * Math.PI / 4) * d, v = p.z + Math.sin(k * Math.PI / 4) * d; if (L.free(u, p.y, v, WIDE) && Math.abs(L.ground(u, v, p.y) - p.y) < 0.3) { p.x = u; p.z = v; break search; } } }
    const out = [[x, z], ...spots.map(p => [p.x, p.z])] as XZ[];
    return out;
  }
}

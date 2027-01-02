/* What one runs into out on the real land of taihe.ts: houses, the walls of yards, plastic tunnels, trunks of trees, rivers. farmland.ts puts the same things up from the same lists. */
import { H, type Leaf, farmed, leavesNear, treesOf, unbend, used } from './plain';
import { GATE, type Tree, type Yard, cellTrees, housesOf, yardsOf } from './homes';
import { type Stand, standsOf, yardStands } from './homeparts';
import { CELL, LINES, SHORE, afloatBy, around, arrivals, gapTo, houseAt, inTown, land, linesNear, tile } from './taihe';
import { WORLD_SPAN } from './roadplan';

const HALF = WORLD_SPAN / 2, RIVER = 11, CANAL = 12;
/** the trees round the fields of a piece of land, where they stand in the world */
export function fieldTrees(l: Leaf): Tree[] {
  const [mx, mz] = unbend((l.r[0] + l.r[2]) / 2, (l.r[1] + l.r[3]) / 2), there = around(mx, mz, Math.hypot(l.r[2] - l.r[0], l.r[3] - l.r[1]) / 2 + 10, 0);
  return treesOf(l).flatMap(([px, pz, h, round]): Tree[] => { const [x, z] = unbend(px, pz); return farmed(x, z) < 12 || !there.empty && !there.free(x, z, 2.5) || houseAt(x, z, 4) || used(x, z, 5) ? [] : [[x, z, h, round]]; });
}
/** the trees along the roads and by the houses of a cell of 510 m */
export const roadTrees = (i: number, j: number) => cellTrees(i, j).filter(([x, z]) => farmed(x, z) > 12 && !used(x, z, 4));
/** the plastic tunnels of a piece of land, the same rows as in the shader: middle, the way they run, k to draw lots by */
export function tunnelsOf(l: Leaf): { x: number; z: number; yaw: number; k: number }[] {
  if (l.use !== 'tunnels') return []; const w = l.r[2] - l.r[0], d = l.r[3] - l.r[1], turned = (w > d) !== (H(l.a, l.b, 10) < 0.18), wide = turned ? d : w, long = turned ? w : d, [mx, mz] = [(l.r[0] + l.r[2]) / 2, (l.r[1] + l.r[3]) / 2], there = around(...unbend(mx, mz), Math.hypot(w, d) / 2, 32), [x0, z0] = unbend(mx, mz), [x1, z1] = unbend(mx + 10, mz), yaw = -Math.atan2(z1 - z0, x1 - x0) + (turned ? Math.PI / 2 : 0), out: { x: number; z: number; yaw: number; k: number }[] = [];
  for (let k = 1; (k + 1) * 10 < wide - 8; k++) for (let m = 0; (m + 1) * 62 < long - 12; m++) { if (H(l.a * 131 + k, m + l.b * 57, 18) <= 0.12) continue; const a = (k + 0.5) * 10, b = m * 62 + 32.5, [x, z] = unbend(l.r[0] + (turned ? b : a), l.r[1] + (turned ? a : b)); if (!there.free(x, z, 30, 32) || farmed(x, z) < 60 || inTown(x, z) || used(x, z, 30)) continue; out.push({ x, z, yaw, k }); }
  return out;
}

/* A wheel asks what stands at 16 000 places of every piece of ground it is given (physics.ts), so the answers are kept by blocks of 32 m, and most blocks have nothing. */
const BLOCK = 32, TRUNK = 0.34;
interface Block { trunks: [number, number][]; tunnels: [number, number, number, number][]; yards: Yard[]; /** goods before shops, jars and wood in yards, and the raised parts of a row */ stands: Stand[]; /** nothing, all of it, or to be looked at place by place */ water: 0 | 1 | 2; streams: number[][]; roads: number[][]; /** out in a lake or a broad river */ open: (x: number, z: number) => boolean }
const blocks = new Map<string, Block>(), byLeaf = new Map<string, { trees: Tree[]; tunnels: ReturnType<typeof tunnelsOf> }>(), byCell = new Map<string, Tree[]>(), byHouse = new Map<string, Stand[]>(); let seen = -1;
const kept = <T>(m: Map<string, T>, most: number, k: string, make: () => T) => { let o = m.get(k); if (!o) { if (m.size > most) m.clear(); m.set(k, o = make()); } return o; };
function blockAt(x: number, z: number): Block {
  if (seen !== arrivals) { seen = arrivals; blocks.clear(); byLeaf.clear(); byCell.clear(); byHouse.clear(); } const i = Math.floor(x / BLOCK), j = Math.floor(z / BLOCK);
  return kept(blocks, 3000, i + '/' + j, () => { const mx = (i + 0.5) * BLOCK, mz = (j + 0.5) * BLOCK, r = BLOCK * 0.71 + 1, near = (a: number, b: number, far = 0) => Math.hypot(a - mx, b - mz) < r + far, trunks: [number, number][] = [], tunnels: Block['tunnels'] = [], yards: Yard[] = [], stands: Stand[] = [];
    for (const l of leavesNear(mx, mz, r + 30)) { const o = kept(byLeaf, 300, l.key, () => ({ trees: fieldTrees(l), tunnels: tunnelsOf(l) })); for (const t of o.trees) if (near(t[0], t[1])) trunks.push([t[0], t[1]]); for (const t of o.tunnels) if (near(t.x, t.z, 30)) tunnels.push([t.x, t.z, Math.cos(t.yaw), Math.sin(t.yaw)]); }
    if (land) for (let b = Math.floor((mz - r + HALF) / CELL); b <= (mz + r + HALF) / CELL; b++) for (let a = Math.floor((mx - r + HALF) / CELL); a <= (mx + r + HALF) / CELL; a++) for (const t of kept(byCell, 60, a + '/' + b, () => roadTrees(a, b))) if (near(t[0], t[1])) trunks.push([t[0], t[1]]);
    if (land) for (let b = Math.floor((mz - r - 16 + HALF) / CELL); b <= (mz + r + 16 + HALF) / CELL; b++) for (let a = Math.floor((mx - r - 16 + HALF) / CELL); a <= (mx + r + 16 + HALF) / CELL; a++) { const ti = Math.floor(a / 10), tj = Math.floor(b / 10), t = tile(ti, tj, false); if (!t) continue; const cell = (b - tj * 10) * 10 + a - ti * 10;
      for (const s of kept(byHouse, 60, a + '/' + b, () => housesOf(t, ti, tj, cell).flatMap(standsOf))) if (near(s[0], s[1], s[4] + s[5])) stands.push(s);
      for (const y of yardsOf(t, ti, tj, cell)) if (near(y.x, y.z, y.w / 2 + y.deep)) { yards.push(y); stands.push(...yardStands(y)); } }
    const lines = linesNear(mx, mz, r).filter(l => gapTo(mx, mz, l) < r + 12), streams = lines.filter(l => (l[4] & 15) === RIVER || (l[4] & 15) === CANAL), shore = lines.some(l => l[4] === SHORE), open = afloatBy(mx, mz, lines), sunk = !shore && open(mx, mz);
    return { trunks, tunnels, yards, stands, streams, open, roads: lines.filter(l => (l[4] & 15) < RIVER && l[4] !== SHORE), water: sunk && !lines.length ? 1 : sunk || shore || streams.length ? 2 : 0 }; });
}
/** the water of a river, a lake or a canal; on any road or path across it there is none */
export function inRiver(x: number, z: number): boolean {
  if (!land || farmed(x, z) < 0) return false; const b = blockAt(x, z); if (b.water < 2) return b.water === 1;
  if (b.roads.some(l => gapTo(x, z, l) < LINES[l[4] & 15][0] + 0.5) || used(x, z, 1)) return false; return b.streams.some(l => gapTo(x, z, l) < LINES[l[4] & 15][0] - 0.5) || b.open(x, z);
}
const arch = (x: number, z: number, pad: number) => blockAt(x, z).tunnels.some(([a, b, c, s]) => { const dx = x - a, dz = z - b; return Math.abs(dx * c - dz * s) < 3.6 + pad && Math.abs(dx * s + dz * c) < 29 + pad; });
/** the wall of a yard; its gate stands open */
const yardWall = (x: number, z: number, pad: number) => { for (const y of blockAt(x, z).yards) { const dx = x - y.x, dz = z - y.z, c = Math.cos(y.turn), s = Math.sin(y.turn), u = dx * c + dz * s, v = dz * c - dx * s, o = 0.12 + pad, e = y.w / 2;
  if (v < 0 || v > y.deep + o || Math.abs(u) > e + o) continue; if (Math.abs(u) > e - o || v > y.deep - o && Math.abs(u - y.gate) > GATE / 2 - Math.min(pad, 0.2)) return y.tall; } return 0; };
/** is a place inside somebody's yard (its walls and the gate counted in), `pad` metres round it too? */
export const inYard = (x: number, z: number, pad = 0) => !!land && blockAt(x, z).yards.some(y => { const dx = x - y.x, dz = z - y.z, c = Math.cos(y.turn), s = Math.sin(y.turn), v = dz * c - dx * s; return v > -pad && v < y.deep + 0.6 + pad && Math.abs(dx * c + dz * s) < y.w / 2 + 0.2 + pad; });
const stand = (x: number, z: number, pad: number) => { let h = 0; for (const [a, b, c, s, w, d, k] of blockAt(x, z).stands) { const dx = x - a, dz = z - b; if (k > h && Math.abs(dx * c + dz * s) < w + pad && Math.abs(dz * c - dx * s) < d + pad) h = k; } return h; };
/** the height of what stands there, a house, the wall of a yard or a plastic tunnel; 0 where there is nothing */
export const countryHouse = (x: number, z: number, pad = 0) => farmed(x, z) < 0 ? 0 : Math.max(houseAt(x, z, pad), land ? stand(x, z, pad) : 0) || (arch(x, z, pad) ? 2.6 : 0) || yardWall(x, z, pad);
/** does a house, a plastic tunnel or the trunk of a tree stand in the way out there? */
export const countryBlocks = (x: number, z: number, pad = 0) => farmed(x, z) >= 0 && (countryHouse(x, z, pad) > 0 || blockAt(x, z).trunks.some(t => Math.hypot(t[0] - x, t[1] - z) < TRUNK));

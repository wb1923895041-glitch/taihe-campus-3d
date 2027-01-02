/* 太和县 as it is: the roads, railways, rivers, places and the outline of every building in the square of WORLD_SPAN round the school, out of Overture
   Maps (OpenStreetMap contributors, and the outlines of Shi et al.; see THIRD_PARTY.md), packed by scripts/taihe. map.bin comes once the campus is on
   the screen; the buildings come in tiles of 5.1 km as one gets near them. Before that, and when the page is opened from the disk, the land is bare fields.
   What is real: where things lie, and the plan of each house. Not known, and worked out: how high a house is, its roof, its walls. */
import { WORLD_SPAN, shortWay } from './roadplan';
import { farmed, used } from './plain';

declare const __TAIHE_MARK__: string;
const at = (f: string) => new URL(`./taihe/${f}?v=${typeof __TAIHE_MARK__ === 'undefined' ? '' : __TAIHE_MARK__}`, location.href).href;
const unzip = async (r: Response) => { if (!r.ok || !r.body) throw new Error(`${r.url}: ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
const H = WORLD_SPAN / 2, home = shortWay;

/** kinds of line: half width of what is paved (or of the water), and what it is made of: 0 tar, 1 concrete, 2 earth, 3 track of a railway, 4 water, 5 a viaduct */
export const LINES: [number, number][] = [[6.2, 0], [5.6, 0], [5, 0], [4.6, 0], [3.7, 0], [2.3, 1], [2, 1], [1.5, 2], [1, 2], [2.6, 3], [3, 5], [11, 4], [4.5, 4], [2, 4]];
export const MOTORWAY = 0, RAIL = 9, FAST = 10, RIVER = 11, SHORE = 14;
export type Place = [name: string, x: number, z: number, /** city, town, village, hamlet */ size: number];
export interface Land {
  names: Place[]; county: [number, number][]; towns: [string, [number, number][]][];
  /** every line: its kind (and 16 on a bridge), where its points begin in `pts` (x, z in turn) */ kind: Uint8Array; from: Uint32Array; pts: Float32Array;
  /** shores: the same, a negative count being an island */ ring: Uint32Array; isle: Uint8Array; shore: Float32Array;
}
export let land: Land | null = null;

function open(buf: ArrayBuffer): Land {
  const n = new Uint32Array(buf, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n + (-n & 3);
  const take = <T>(T: new (b: ArrayBuffer, o: number, n: number) => T, many: number, bytes: number) => { const a = new T(buf, o, many); o += many * bytes; o += -o & 3; return a; };
  const { lines, steps, rings, shore } = head, start = take(Int32Array, lines * 2, 4), start2 = take(Int32Array, rings * 2, 4), rn = take(Int32Array, rings, 4), ln = take(Uint16Array, lines, 2), d = take(Int16Array, steps * 2, 2), d2 = take(Int16Array, (shore - rings) * 2, 2), kind = take(Uint8Array, lines, 1);
  const walk = (start: Int32Array, count: ArrayLike<number>, d: Int16Array, all: number) => { const from = new Uint32Array(count.length + 1), pts = new Float32Array(all * 2); let p = 0, q = 0;
    for (let i = 0; i < count.length; i++) { from[i] = p; let x = start[i * 2], z = start[i * 2 + 1]; pts[p * 2] = x / 2; pts[p++ * 2 + 1] = z / 2; for (let k = Math.abs(count[i]); k > 1; k--) { x += d[q++]; z += d[q++]; pts[p * 2] = x / 2; pts[p++ * 2 + 1] = z / 2; } } from[count.length] = p; return { from, pts }; };
  const a = walk(start, ln, d, steps + lines), b = walk(start2, rn, d2, shore);
  return { names: head.names, county: head.county, towns: head.towns, kind, from: a.from, pts: a.pts, ring: b.from, isle: Uint8Array.from(rn, v => v < 0 ? 1 : 0), shore: b.pts };
}
let asked: Promise<Land | null> | null = null;
export const loadLand = () => asked ??= location.protocol === 'file:' ? Promise.resolve(null) : fetch(at('map.bin')).then(unzip).then(b => { land = open(b); index(land); came.push([0, 0, H]); return land; }).catch(e => { console.warn('the map of 太和 did not come', e); asked = null; return null; });
/** how densely the land is built on: light where houses stand close, 2048 by 2048 over the whole square */
export const builtPicture = () => at('built.webp');
/** soil, grass and stones from nearby (neartex.ts) */
export const groundPictures = () => at('ground.webp');
let grey: { n: number; v: Uint8Array } | null = null;
/** the same picture to be read here, as the shader of the ground reads it */
export function readBuilt(b: ImageBitmap) { const c = document.createElement('canvas'); c.width = c.height = b.width; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, b.width, b.width).data, v = new Uint8Array(b.width * b.width); for (let i = 0; i < v.length; i++) v[i] = d[i * 4]; grey = { n: b.width, v }; }
/** is it a town there, houses close on every side? Nothing is sown in it */
export function inTown(x: number, z: number) { if (!grey) return false; const { n, v } = grey, u = Math.floor((x / WORLD_SPAN + 0.5) * n), w = Math.floor((z / WORLD_SPAN + 0.5) * n); let s = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += v[((w + j) % n + n) % n * n + ((u + i) % n + n) % n]; return s / 9 / 255 * 0.86 > 0.42; }

/* ---- lines and shores near a place: pieces sorted into squares of 255 m ---- */
const SQ = 255, NQ = WORLD_SPAN / SQ;
let cellAt: Uint32Array, cellOf: Uint32Array; /** both ends, kind */ let segs: Float32Array, segKind: Uint8Array, /** metres from where its line begins */ segAt: Float32Array;
const sq = (v: number) => Math.min(NQ - 1, Math.max(0, Math.floor((v + H) / SQ)));
function index(l: Land) {
  let n = 0; for (let i = 0; i < l.kind.length; i++) n += l.from[i + 1] - l.from[i] - 1; n += l.shore.length / 2; segs = new Float32Array(n * 4); segKind = new Uint8Array(n); segAt = new Float32Array(n); let k = 0, far = 0;
  const put = (p: Float32Array, a: number, b: number, kind: number) => { segs[k * 4] = p[a * 2]; segs[k * 4 + 1] = p[a * 2 + 1]; segs[k * 4 + 2] = p[b * 2]; segs[k * 4 + 3] = p[b * 2 + 1]; segAt[k] = far; far += Math.hypot(segs[k * 4 + 2] - segs[k * 4], segs[k * 4 + 3] - segs[k * 4 + 1]); segKind[k++] = kind; };
  for (let i = 0; i < l.kind.length; i++) { far = 0; for (let p = l.from[i]; p < l.from[i + 1] - 1; p++) put(l.pts, p, p + 1, l.kind[i]); }
  for (let i = 0; i < l.isle.length; i++) for (let p = l.ring[i], e = l.ring[i + 1]; p < e; p++) put(l.shore, p, p + 1 < e ? p + 1 : l.ring[i], SHORE);
  const count = new Uint32Array(NQ * NQ + 1), each = (f: (c: number, s: number) => void) => { for (let s = 0; s < n; s++) { const ax = segs[s * 4], az = segs[s * 4 + 1], bx = segs[s * 4 + 2], bz = segs[s * 4 + 3], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (SQ / 2))); let was = -1, was2 = -1;
    for (let i = 0; i <= m; i++) { const c = sq(az + (bz - az) * i / m) * NQ + sq(ax + (bx - ax) * i / m); if (c !== was && c !== was2) f(c, s); was2 = was; was = c; } } };
  each(c => count[c + 1]++); for (let c = 0; c < NQ * NQ; c++) count[c + 1] += count[c]; cellAt = count.slice(); cellOf = new Uint32Array(count[NQ * NQ]); each((c, s) => { cellOf[count[c]++] = s; });
}
/** the pieces of line in the squares within r metres, as x0, z0, x1, z1, kind, moved to where the asker stands; then the number of the piece and how far along its line it begins */
export function linesNear(x: number, z: number, r: number): number[][] {
  if (!land) return []; const hx = home(x), hz = home(z), ox = x - hx, oz = z - hz, out: number[][] = [], seen = new Set<number>();
  for (let j = Math.floor((hz - r + H) / SQ); j <= (hz + r + H) / SQ; j++) for (let i = Math.floor((hx - r + H) / SQ); i <= (hx + r + H) / SQ; i++) { const wi = (i + NQ) % NQ, wj = (j + NQ) % NQ, sx = ox + (i - wi) * SQ, sz = oz + (j - wj) * SQ, c = wj * NQ + wi;
    for (let k = cellAt[c]; k < cellAt[c + 1]; k++) { const s = cellOf[k]; if (seen.has(s)) continue; seen.add(s); out.push([segs[s * 4] + sx, segs[s * 4 + 1] + sz, segs[s * 4 + 2] + sx, segs[s * 4 + 3] + sz, segKind[s], s, segAt[s]]); } }
  return out;
}
/** a place `far` metres along the line that piece belongs to, and the way it runs there; null past its ends. In the middle span */
export function alongLine(s: number, far: number): [x: number, z: number, dx: number, dz: number] | null {
  const len = (k: number) => Math.hypot(segs[k * 4 + 2] - segs[k * 4], segs[k * 4 + 3] - segs[k * 4 + 1]); while (s > 0 && segAt[s] > far && segAt[s] > 0) s--; if (far < segAt[s]) return null;
  while (far > segAt[s] + len(s)) { s++; if (s >= segAt.length || segAt[s] === 0 || segKind[s] === SHORE) return null; } const l = len(s) || 1, dx = (segs[s * 4 + 2] - segs[s * 4]) / l, dz = (segs[s * 4 + 3] - segs[s * 4 + 1]) / l, a = far - segAt[s]; return [segs[s * 4] + dx * a, segs[s * 4 + 1] + dz * a, dx, dz];
}
export const gapTo = (x: number, z: number, [ax, az, bx, bz]: number[]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); };
/** is that place inside a shore? */
export function afloat(x: number, z: number) {
  if (!land) return false; x = home(x); z = home(z); let c = false; const { ring, shore } = land;
  for (let i = 0; i < ring.length - 1; i++) { boxes ??= ringBoxes(land); if (x < boxes[i * 4] || x > boxes[i * 4 + 2] || z < boxes[i * 4 + 1] || z > boxes[i * 4 + 3]) continue;
    for (let p = ring[i], e = ring[i + 1], q = e - 1; p < e; q = p++) { const ax = shore[p * 2], az = shore[p * 2 + 1], bx = shore[q * 2], bz = shore[q * 2 + 1]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } }
  return c;
}
/** the same for many places near one another: is the middle afloat, and how many of the shores round it (`lines` with them) lie between it and the place */
export function afloatBy(x: number, z: number, lines: number[][]): (px: number, pz: number) => boolean {
  const shores = lines.filter(l => l[4] === SHORE), mid = afloat(x, z); if (!shores.length) return () => mid;
  return (px, pz) => { let c = mid; const ux = px - x, uz = pz - z; for (const [ax, az, bx, bz] of shores) { const vx = bx - ax, vz = bz - az; if ((vx * (z - az) - vz * (x - ax) > 0) !== (vx * (pz - az) - vz * (px - ax) > 0) && (ux * (az - z) - uz * (ax - x) > 0) !== (ux * (bz - z) - uz * (bx - x) > 0)) c = !c; } return c; };
}
let boxes: Float32Array | null = null;
export const ringBoxes = (l: Land) => { const b = new Float32Array(l.isle.length * 4); for (let i = 0; i < l.isle.length; i++) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let p = l.ring[i]; p < l.ring[i + 1]; p++) { const x = l.shore[p * 2], z = l.shore[p * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } b.set([x0, z0, x1, z1], i * 4); } return b; };

/* ---- buildings ---- */
export const TILE = 5100, TILES = WORLD_SPAN / TILE, CELL = 510;
/** the buildings of a tile, sorted by cells of 510 m (`from`: where each of its 100 cells begins); places from the tile's north-west corner */
export interface Tile { n: number; from: Uint32Array; x: Float32Array; z: Float32Array; /** half length, half depth */ a: Float32Array; b: Float32Array; /** the way its length runs, its front to the south of it */ turn: Float32Array; floors: Uint8Array; /** 0 grey tiles, 1 red, 2 flat, 3 blue sheet */ roof: Uint8Array; works: Uint8Array; /** height of the walls, 0: not there, a street, the campus or something of the game being in its place */ h: Float32Array }
const tiles = new Map<number, Tile | 'coming' | 'lost'>();
/** counts up whenever buildings have arrived */
export let arrivals = 0;
/** the tiles that have arrived since somebody last emptied this list: the middle of each and half its side. What was reckoned there without its houses is to be done again (play.ts) */
export const came: [number, number, number][] = [];
function unpack(buf: ArrayBuffer, k: number): Tile {
  const cnt = new Uint16Array(buf, 0, 100), from = new Uint32Array(101); for (let i = 0; i < 100; i++) from[i + 1] = from[i] + cnt[i]; const n = from[100], col = (i: number) => new Uint8Array(buf, 200 + n * i, n), [x0, hi, z0, a, b, t, w] = [0, 1, 2, 3, 4, 5, 6].map(col), F = () => new Float32Array(n);
  const o: Tile = { n, from, x: F(), z: F(), a: F(), b: F(), turn: F(), floors: new Uint8Array(n), roof: new Uint8Array(n), works: new Uint8Array(n), h: F() }, X = (k % TILES) * TILE - H, Z = Math.floor(k / TILES) * TILE - H;
  for (let c = 0; c < 100; c++) { const cx = c % 10 * CELL, cz = Math.floor(c / 10) * CELL; for (let i = from[c]; i < from[c + 1]; i++) {
    const x = o.x[i] = cx + (x0[i] | (hi[i] & 15) << 8) / 4, z = o.z[i] = cz + (z0[i] | hi[i] >> 4 << 8) / 4; o.a[i] = a[i] / 4; o.b[i] = b[i] / 4; const q = t[i] / 256 * Math.PI; o.turn[i] = q > Math.PI / 2 ? q - Math.PI : q; const f = o.floors[i] = w[i] & 31; o.roof[i] = w[i] >> 5 & 3; const s = o.works[i] = w[i] >> 7;
    const wx = X + x, wz = Z + z, room = Math.max(o.a[i], o.b[i]), town = Math.abs(wx) < 2200 && Math.abs(wz) < 2200; if (town && (farmed(wx, wz) < room + 3 || used(wx, wz, room + 5))) continue;
    o.h[i] = s ? f > 2 ? f * 4 : 8 : f === 1 ? 3.5 : f === 2 ? 6.4 : f * 3 + 0.5; } }
  if (Math.abs(X + TILE / 2) < TILE && Math.abs(Z + TILE / 2) < TILE) for (let i = 0; i < n; i++) { const wx = X + o.x[i], wz = Z + o.z[i]; if (o.h[i] && Math.abs(wx) < 1700 && Math.abs(wz) < 1700 && linesNear(wx, wz, 30).some(l => (l[4] & 15) < 5 && gapTo(wx, wz, l) < LINES[l[4] & 15][0] + 2)) o.h[i] = 0; } // where the links from the ring road run
  offRoads(o, X, Z); return o;
}
/** square metres from which a house is a market or a works hall. Lanes run through such halls on the map and it stays whole; on the side of a real road it is cut back, not moved */
const HALL = 700;
/** How wide a road is, is a guess from its class, and a house may come out standing on the tar: one drove into its wall in the middle of the village street. Such a house moves back to the
    edge; one that lies across the road, or between two of them, is left out. */
function offRoads(o: Tile, X: number, Z: number) {
  for (let c = 0; c < 100; c++) { const cx = X + (c % 10 + 0.5) * CELL, cz = Z + (Math.floor(c / 10) + 0.5) * CELL, roads = linesNear(cx, cz, CELL / 2 + 30).filter(l => (l[4] & 15) < 7); if (!roads.length) continue; const by: number[][] = [];
    for (let i = o.from[c]; i < o.from[c + 1]; i++) { if (!o.h[i]) continue; const C = Math.cos(o.turn[i]), S = Math.sin(o.turn[i]), x0 = X + o.x[i], z0 = Z + o.z[i], far = o.a[i] + o.b[i] + 8; let x = x0, z = z0, left = 0;
      const hall = o.a[i] * o.b[i] * 4 > HALL; by.length = 0; for (const l of roads) if (!(hall && (l[4] & 15) > 4) && (l[0] < l[2] ? l[0] : l[2]) < x0 + far && (l[0] > l[2] ? l[0] : l[2]) > x0 - far && (l[1] < l[3] ? l[1] : l[3]) < z0 + far && (l[1] > l[3] ? l[1] : l[3]) > z0 - far) by.push(l); if (!by.length) continue;
      for (let go = 0; go < 4; go++) { left = 0; let nx = 0, nz = 0; for (const [ax, az, bx, bz, k] of by) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), ux = x - ax - dx * t, uz = z - az - dz * t, d = Math.sqrt(ux * ux + uz * uz) || 1e-3, m = LINES[k & 15][0] + 0.7 + o.a[i] * Math.abs(ux * C + uz * S) / d + o.b[i] * Math.abs(uz * C - ux * S) / d - d; if (m > left) { left = m; nx = ux / d; nz = uz / d; } }
        if (left < 0.05 || go === 3) break;
        if (hall) { const p = nx * C + nz * S, q = nz * C - nx * S, side = Math.abs(p) > Math.abs(q), w = side ? p : q, cut = left / Math.abs(w), half = side ? o.a : o.b; if (half[i] * 2 - cut < 8) break; half[i] -= cut / 2; const m = Math.sign(w) * cut / 2; x += (side ? C : -S) * m; z += (side ? S : C) * m; }
        else { x += nx * left; z += nz * left; } }
      if (left > 0.6 || !hall && Math.hypot(x - x0, z - z0) > 7) o.h[i] = 0; else { o.x[i] = x - X; o.z[i] = z - Z; } } }
}
/** a tile by its number east and south (any: the world comes round), or null while it is on its way; asking sends for it */
export function tile(i: number, j: number, ask = true): Tile | null {
  const k = ((j % TILES) + TILES) % TILES * TILES + ((i % TILES) + TILES) % TILES, t = tiles.get(k); if (typeof t === 'object') return t; if (t || !ask || !land) return null;
  if (tiles.size > 220) for (const [q, v] of tiles) if (typeof v === 'object' && !fresh.has(q)) { tiles.delete(q); buckets.clear(); if (tiles.size < 160) break; }
  tiles.set(k, 'coming'); fetch(at(`t/${k}.bin`)).then(unzip).then(b => { tiles.set(k, unpack(b, k)); arrivals++; came.push([(k % TILES + 0.5) * TILE - H, (Math.floor(k / TILES) + 0.5) * TILE - H, TILE / 2]); }, () => { tiles.set(k, 'lost'); setTimeout(() => tiles.delete(k), 8000); }); return null;
}
/** tiles that stand round the eye: not to be let go */
export let fresh = new Set<number>();
export const keep = (ks: Iterable<[number, number]>) => { fresh = new Set([...ks].map(([i, j]) => ((j % TILES) + TILES) % TILES * TILES + ((i % TILES) + TILES) % TILES)); };
/** the cell a place lies in: tile east and south, number of the cell in it, where its tile begins */
export const cellAtPlace = (x: number, z: number) => { const i = Math.floor((x + H) / TILE), j = Math.floor((z + H) / TILE), X = i * TILE - H, Z = j * TILE - H; return { i, j, X, Z, cx: Math.min(9, Math.floor((x - X) / CELL)), cz: Math.min(9, Math.floor((z - Z) / CELL)) }; };

/* who asks what stands at a spot asks a hundred times a picture: each cell is sorted once more, into squares of 30 m */
const buckets = new Map<string, number[][]>(), FINE = 30, NF = CELL / FINE;
function bucket(i: number, j: number, c: number): { t: Tile; b: number[][] } | null {
  const t = tile(i, j, false); if (!t) return null; const k = i + '/' + j + '/' + c; let b = buckets.get(k); if (!b) { if (buckets.size > 60) buckets.clear(); buckets.set(k, b = Array.from({ length: NF * NF }, () => [])); const cx = c % 10 * CELL, cz = Math.floor(c / 10) * CELL;
    for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) { const q = c % 10 + dx, r = Math.floor(c / 10) + dz; if (q < 0 || q > 9 || r < 0 || r > 9) continue; for (let n = t.from[r * 10 + q]; n < t.from[r * 10 + q + 1]; n++) { if (!t.h[n]) continue; const C = Math.abs(Math.cos(t.turn[n])), S = Math.abs(Math.sin(t.turn[n])), w = t.a[n] * C + t.b[n] * S + 2, d = t.a[n] * S + t.b[n] * C + 2, x = t.x[n] - cx, z = t.z[n] - cz;
      for (let v = Math.max(0, Math.floor((z - d) / FINE)); v <= Math.min(NF - 1, Math.floor((z + d) / FINE)); v++) for (let u = Math.max(0, Math.floor((x - w) / FINE)); u <= Math.min(NF - 1, Math.floor((x + w) / FINE)); u++) b[v * NF + u].push(n); } } }
  return { t, b };
}
/** height of the building at a place in the world, 0 where there is none (or it has not come yet) */
export function houseAt(x: number, z: number, pad = 0): number {
  const { i, j, X, Z, cx, cz } = cellAtPlace(x, z), q = bucket(i, j, cz * 10 + cx); if (!q) return 0; const lx = x - X, lz = z - Z, { t, b } = q; let h = 0;
  for (const n of b[Math.min(NF - 1, Math.floor((lz - cz * CELL) / FINE)) * NF + Math.min(NF - 1, Math.floor((lx - cx * CELL) / FINE))]) { const dx = lx - t.x[n], dz = lz - t.z[n], c = Math.cos(t.turn[n]), s = Math.sin(t.turn[n]); if (Math.abs(dx * c + dz * s) < t.a[n] + pad && Math.abs(dz * c - dx * s) < t.b[n] + pad) h = Math.max(h, t.h[n] + (t.roof[n] === 2 ? 0.6 : 1.4)); }
  return h;
}
/** What stands and runs within r metres of a place, once for all the spots to be tried there: `free(x, z, room, yard)` is true where nothing is, `room` metres
    clear of roads and water, `yard` metres clear of walls */
export function around(x: number, z: number, r: number, yard = 20) {
  const lines = linesNear(x, z, r + 40).filter(l => gapTo(x, z, l) < r + 40), sides: number[][] = []; r += yard;
  for (let a = Math.floor((z - r + H) / CELL); a <= (z + r + H) / CELL; a++) for (let c = Math.floor((x - r + H) / CELL); c <= (x + r + H) / CELL; c++) { const i = Math.floor(c / 10), j = Math.floor(a / 10), t = tile(i, j, false); if (!t) continue; const k = (a - j * 10) * 10 + c - i * 10, X = i * TILE - H, Z = j * TILE - H;
    for (let n = t.from[k]; n < t.from[k + 1]; n++) if (t.h[n] && Math.hypot(X + t.x[n] - x, Z + t.z[n] - z) < r + t.a[n]) sides.push([X + t.x[n], Z + t.z[n], Math.cos(t.turn[n]), Math.sin(t.turn[n]), t.a[n], t.b[n]]); }
  const shores = lines.some(l => l[4] === SHORE), wet = afloatBy(x, z, lines), sunk = !shores && wet(x, z), wall = (px: number, pz: number, pad: number) => sides.some(([X, Z, c, s, a, b]) => { const dx = px - X, dz = pz - Z; return Math.abs(dx * c + dz * s) < a + pad && Math.abs(dz * c - dx * s) < b + pad; });
  return { lines, empty: !lines.length && !sides.length && !sunk, wall, free: (px: number, pz: number, room = 1, pad = yard) => !sunk && !lines.some(l => { const k = l[4] & 15; return gapTo(px, pz, l) < (k === SHORE ? 2 : LINES[k][0]) + (k > 10 ? 3 : 0) + room; }) && !(shores && wet(px, pz)) && !wall(px, pz, pad) };
}

const inRing = (p: [number, number][], x: number, z: number) => { let n = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) n = !n; return n; };
/** the township a place lies in ('' outside the county), and the village it is at, if any */
export const placeAt = (() => { let qx = 1e9, qz = 0, was = { town: '', village: '' }; return (x: number, z: number) => {
  x -= WORLD_SPAN * Math.round(x / WORLD_SPAN); z -= WORLD_SPAN * Math.round(z / WORLD_SPAN); if (!land || Math.hypot(x - qx, z - qz) < 40) return was; qx = x; qz = z;
  const town = land.towns.find(t => inRing(t[1], x, z))?.[0] ?? ''; let village = '', best = 1; for (const [name, a, b, size] of land.names) { if (size < 2) continue; const d = Math.hypot(a - x, b - z) / (size > 2 ? 450 : 750); if (d < best) { best = d; village = name; } }
  return was = { town, village }; }; })();
/** where the larger roads pass from one township into the next, or over the edge of the county: the name to be read there, the spot by the road and the way one is going */
export interface Border { name: string; x: number; z: number; /** direction of travel */ dx: number; dz: number }
let borders: Border[] | null = null;
export function bordersOf(): Border[] {
  if (borders || !land) return borders ?? []; const out: Border[] = []; for (const [name, ring] of [...land.towns, ['太和县', land.county] as [string, [number, number][]]]) for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue;
    for (const [x0, z0, x1, z1, kind] of linesNear((ax + bx) / 2, (az + bz) / 2, l / 2 + 1)) { if (kind < 1 || kind > 4) continue; const ex = x1 - x0, ez = z1 - z0, D = (bx - ax) * ez - (bz - az) * ex; if (Math.abs(D) < 1e-6) continue; const t = ((x0 - ax) * ez - (z0 - az) * ex) / D, u = ((x0 - ax) * (bz - az) - (z0 - az) * (bx - ax)) / D; if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const L = Math.hypot(ex, ez); let dx = ex / L, dz = ez / L; const x = x0 + ex * u, z = z0 + ez * u; if (!inRing(ring, x + dx * 6, z + dz * 6)) { dx = -dx; dz = -dz; } if (!inRing(ring, x + dx * 6, z + dz * 6)) continue; // it only brushes the edge
      const side = LINES[kind][0] + 2.6, on = name === '太和县' ? 6 : 26, sx = x + dx * on - dz * side, sz = z + dz * on + dx * side; if (out.some(o => o.name === name && Math.hypot(o.x - sx, o.z - sz) < 120) || houseAt(sx, sz, 1)) continue; out.push({ name, x: sx, z: sz, dx, dz }); } }
  return borders = out;
}

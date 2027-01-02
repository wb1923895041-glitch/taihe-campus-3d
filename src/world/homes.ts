/* What stands on the real land of taihe.ts, in three dimensions round the eye: every house on its own outline, the flats of the towns, the trees in the
   yards and along the roads, the parapets of bridges, the viaduct of the fast railway. Put up in squares of a kilometre as one comes near, taken down
   behind one. */
import * as THREE from 'three';
import { cityWall } from './city';
import { H } from './plain';
import { CELL, FAST, LINES, TILE, type Tile, arrivals, cellAtPlace, houseAt, keep, land, linesNear, tile } from './taihe';
import { WORLD_SPAN, shortWay } from './roadplan';

export const BLOCK = CELL * 2;
const HALF = WORLD_SPAN / 2, srgb = (r: number, g: number, b: number, k = 1) => new THREE.Color().setRGB(Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k), THREE.SRGBColorSpace);
/** boxes written straight into the arrays an InstancedMesh draws from */
class Heap { m: number[] = []; c: number[] = []; get n() { return this.c.length / 3; }
  add(x: number, y: number, z: number, turn: number, w: number, h: number, d: number, k: THREE.Color) { const c = Math.cos(turn), s = Math.sin(turn); this.m.push(c * w, 0, s * w, 0, 0, h, 0, 0, -s * d, 0, c * d, 0, x, y, z, 1); this.c.push(k.r, k.g, k.b); } }
export interface Kit { body: THREE.BufferGeometry[]; roof: THREE.BufferGeometry; low: THREE.BufferGeometry; lid: THREE.BufferGeometry; wall: THREE.Material; tile: THREE.Material }
export type Tree = [x: number, z: number, h: number, /** 0 poplar … 1 round */ round: number];
type Block = { x: number; z: number; near: boolean | null; meshes: THREE.InstancedMesh[]; /** simpler shape for far off */ plain: Map<THREE.InstancedMesh, THREE.BufferGeometry> };
const ROOFS = [[0.375, 0.375, 0.380], [0.520, 0.285, 0.215], [0.590, 0.575, 0.545], [0.290, 0.400, 0.520]] as const, FLATS = [0xc9bfaa, 0xbfa27c, 0xa3a8a8, 0xd2cbb9, 0xb7afa0, 0xcdb084, 0xc6c7c5, 0xd8d3c8, 0xa9826c].map(h => new THREE.Color(h).multiplyScalar(0.8));
/** from here on storeys carry a lift house and stand out over the land from afar: they are kept per tile and seen much further */
const TALL = 6;

export class Homes {
  readonly group = new THREE.Group(); changed = false; private up = new Map<string, Block>(); private high = new Map<string, THREE.InstancedMesh[]>(); private at = new THREE.Vector3(1e9, 0, 0); private seen = -1; private want: [number, number, number][] = [];
  private box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); private flats = cityWall(0xffffff, 'homes_flats');
  constructor(private kit: Kit) { this.group.name = 'homes'; this.flats.fog = false; const first = new THREE.InstancedMesh(this.box, this.flats, 1); first.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); first.setColorAt(0, new THREE.Color()); first.frustumCulled = false; this.group.add(first); /* so that its shader is made with the others, not when the first flats come into sight */ }
  reset() { for (const b of this.up.values()) this.drop(b.meshes); for (const m of this.high.values()) this.drop(m); this.up.clear(); this.high.clear(); this.at.set(1e9, 0, 0); this.changed = true; }

  /** `reach`: how far houses are wanted, metres; `high`: metres the eye is above 900, from where they are finer than a picture point */
  update(eye: THREE.Vector3, reach: number, high: number, all = false) {
    if (!land) return;
    if (all || this.seen !== arrivals || Math.hypot(eye.x - this.at.x, eye.z - this.at.z) > 120 || Math.abs(eye.y - this.at.y) > 200) {
      this.seen = arrivals; this.at.copy(eye); this.want = []; const far = reach ? Math.min(11000, reach * 2.6) : 0, tiles: [number, number][] = [], T = (v: number) => Math.floor((v + HALF) / TILE);
      if (reach) for (let j = Math.floor((eye.z - reach + HALF) / BLOCK); j <= (eye.z + reach + HALF) / BLOCK; j++) for (let i = Math.floor((eye.x - reach + HALF) / BLOCK); i <= (eye.x + reach + HALF) / BLOCK; i++) { const d = this.gap(eye, i * BLOCK - HALF, j * BLOCK - HALF, BLOCK); if (d < reach) this.want.push([i, j, d]); }
      this.want.sort((a, b) => a[2] - b[2]); const on = new Set(this.want.map(([i, j]) => i + '/' + j)); for (const [k, b] of this.up) if (!on.has(k)) { this.drop(b.meshes); this.up.delete(k); this.changed = true; }
      if (far) for (let j = T(eye.z - far); j <= T(eye.z + far); j++) for (let i = T(eye.x - far); i <= T(eye.x + far); i++) if (this.gap(eye, i * TILE - HALF, j * TILE - HALF, TILE) < far) tiles.push([i, j]);
      keep(tiles); tiles.sort((a, b) => this.gap(eye, a[0] * TILE - HALF, a[1] * TILE - HALF, TILE) - this.gap(eye, b[0] * TILE - HALF, b[1] * TILE - HALF, TILE)); const stay = new Set(tiles.map(([i, j]) => i + '/' + j)); for (const [k, m] of this.high) if (!stay.has(k)) { this.drop(m); this.high.delete(k); this.changed = true; }
      for (const [i, j] of tiles) { const k = i + '/' + j; if (this.high.has(k)) continue; const t = tile(i, j); if (t) { this.high.set(k, this.towers(t, i, j)); if (!all) break; } }
    }
    let left = all ? 1e9 : 1; for (const [i, j, d0] of this.want) { const k = i + '/' + j; let b = this.up.get(k); if (!b) { if (!left) continue; const t = tile(Math.floor(i / 5), Math.floor(j / 5)); if (!t) continue; left--; this.up.set(k, b = this.raise(t, i, j)); }
      const near = Math.hypot(d0 > 1500 ? d0 : this.gap(eye, b.x, b.z, BLOCK), high + Math.min(eye.y, 900) * 0.7) < (b.near ? 800 : 700); if (near !== b.near) { b.near = near; for (const [m, g] of b.plain) { const full = m.userData.full as THREE.BufferGeometry; m.geometry = near ? full : g; } this.changed = true; } }
  }
  private gap(e: THREE.Vector3, x: number, z: number, s: number) { return Math.hypot(Math.max(x - e.x, 0, e.x - x - s), Math.max(z - e.z, 0, e.z - z - s)); }
  private drop(list: THREE.InstancedMesh[]) { for (const m of list) { this.group.remove(m); m.dispose(); } }
  private put(geo: THREE.BufferGeometry, mat: THREE.Material, h: Heap, out: THREE.InstancedMesh[], cast = true) {
    if (!h.n) return null; const im = new THREE.InstancedMesh(geo, mat, h.n); (im.instanceMatrix.array as Float32Array).set(h.m); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(h.c), 3); im.castShadow = cast; im.receiveShadow = false; im.userData.full = geo; im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.group.add(im); out.push(im); this.changed = true; return im; }

  /** the houses, parapets and viaducts of a square kilometre */
  private raise(t: Tile, i: number, j: number): Block {
    const X = i * BLOCK - HALF, Z = j * BLOCK - HALF, ti = Math.floor(i / 5), tj = Math.floor(j / 5), tx = ti * TILE - HALF, tz = tj * TILE - HALF, c0 = (i - ti * 5) * 2, r0 = (j - tj * 5) * 2, [one, two, mid, steep, flat, lids, rails] = Array.from({ length: 7 }, () => new Heap());
    for (const c of [0, 1, 10, 11]) { const cell = r0 * 10 + c0 + c; for (let n = t.from[cell]; n < t.from[cell + 1]; n++) { const h = t.h[n], f = t.floors[n]; if (!h || f >= TALL) continue;
      const x = tx + t.x[n], z = tz + t.z[n], qx = Math.round(t.x[n] * 4), qz = Math.round(t.z[n] * 4), turn = t.turn[n], w = t.a[n] * 2, d = t.b[n] * 2, tone = H(qx, qz, 92), k = 0.8 + 0.36 * tone, u = H(qx, qz, 81), R = ROOFS[t.roof[n]], roof = srgb(R[0], R[1], R[2], k);
      if (t.works[n]) { one.add(x, 0, z, turn, w, h, d, srgb(0.72, 0.73, 0.72, k)); flat.add(x, h, z, turn, w, d * 0.5, d, roof); continue; }
      if (f > 2) { mid.add(x, 0, z, turn, w, h, d, FLATS[Math.floor(u * FLATS.length)]); this.top(lids, x, z, turn, w, h, d, f, u, k); continue; }
      (f === 1 ? one : two).add(x, 0, z, turn, w, h, d, u < 0.42 ? srgb(0.80, 0.785, 0.75, k) : u < 0.72 ? srgb(0.60, 0.44, 0.36, k) : u < 0.88 ? srgb(0.63, 0.61, 0.57, k) : srgb(0.74, 0.66, 0.52, k));
      if (t.roof[n] === 2) lids.add(x, h, z, turn, w, 0.55, d, roof); else if (t.roof[n] === 3) flat.add(x, h, z, turn, w, d, d, roof); else if (d > 13) flat.add(x, h, z, turn, w, d, d, roof); else steep.add(x, h, z, turn, w, Math.min(d, 9), d, roof); } }
    for (const [x0, z0, x1, z1, kind] of linesNear(X + CELL, Z + CELL, CELL)) { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; if (mx < X || mx >= X + BLOCK || mz < Z || mz >= Z + BLOCK) continue; const l = Math.hypot(x1 - x0, z1 - z0), turn = Math.atan2(z1 - z0, x1 - x0), grey = srgb(0.66, 0.655, 0.635);
      if (kind === FAST) { rails.add(mx, 8.6, mz, turn, l + 1.5, 1.5, 11.5, grey); for (const s of [-1, 1]) rails.add(mx - Math.sin(turn) * 5.7 * s, 10.1, mz + Math.cos(turn) * 5.7 * s, turn, l + 1.5, 1.1, 0.3, grey); for (let a = 16; a < l + 16; a += 32) { const q = Math.min(a, l) / l; rails.add(x0 + (x1 - x0) * q, 0, z0 + (z1 - z0) * q, turn, 2.6, 8.6, 5.4, grey); } }
      else if (kind >= 16 && l > 3) { const w = LINES[kind & 15][0] + 0.35; for (const s of [-1, 1]) rails.add(mx - Math.sin(turn) * w * s, -0.1, mz + Math.cos(turn) * w * s, turn, l + 0.3, 1.15, 0.3, grey); } }
    const meshes: THREE.InstancedMesh[] = [], plain: Block['plain'] = new Map(), K = this.kit; for (const [g, h] of [[K.body[0], one], [K.body[1], two]] as const) { const m = this.put(g, K.wall, h, meshes); if (m) plain.set(m, PLAIN); }
    this.put(this.box, this.flats, mid, meshes); this.put(K.roof, K.tile, steep, meshes); this.put(K.low, K.tile, flat, meshes); this.put(K.lid, K.tile, lids, meshes); this.put(this.box, K.tile, rails, meshes); return { x: X, z: Z, near: true, meshes, plain };
  }
  /** parapet, lift or stair houses, water tanks */
  private top(lids: Heap, x: number, z: number, turn: number, w: number, h: number, d: number, f: number, u: number, k: number) {
    const c = Math.cos(turn), s = Math.sin(turn), grey = srgb(0.56, 0.55, 0.53, k); lids.add(x, h, z, turn, w, 0.9, d, grey); const many = f > 9 ? Math.max(1, Math.round(w / 32)) : f > 4 ? Math.max(1, Math.round(w / 22)) : 0;
    for (let i = 0; i < many; i++) { const o = ((i + 0.5) / many - 0.5) * w, b = (u - 0.5) * d * 0.2; lids.add(x + c * o - s * b, h, z + s * o + c * b, turn, f > 9 ? 8 : 3.4, f > 9 ? 4.6 : 3.1, Math.min(d * 0.6, f > 9 ? 9 : 5), srgb(0.64, 0.63, 0.60, k)); }
  }
  private towers(t: Tile, i: number, j: number) {
    const X = i * TILE - HALF, Z = j * TILE - HALF, walls = new Heap(), lids = new Heap(), out: THREE.InstancedMesh[] = [];
    for (let n = 0; n < t.n; n++) { const f = t.floors[n]; if (f < TALL || !t.h[n]) continue; const u = H(Math.round(t.x[n] / 260), Math.round(t.z[n] / 260), 81), k = 0.86 + 0.24 * H(Math.round(t.x[n] * 4), Math.round(t.z[n] * 4), 92), x = X + t.x[n], z = Z + t.z[n], w = t.a[n] * 2, d = t.b[n] * 2; // one estate, one colour
      walls.add(x, 0, z, t.turn[n], w, t.h[n], d, FLATS[Math.floor(u * FLATS.length)].clone().multiplyScalar(k)); this.top(lids, x, z, t.turn[n], w, t.h[n], d, f, u, k); }
    this.put(this.box, this.flats, walls, out); this.put(this.kit.lid, this.kit.tile, lids, out); return out;
  }
}
/** a house far off: its box, white in the vertex colour as the full one is */
const PLAIN = (() => { const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed(); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(0.82), 3)); return g; })();

/** is it known what stands at that place? Before that no tree is planted there */
export const known = (x: number, z: number) => { if (!land) return true; const { i, j } = cellAtPlace(x, z); return !!tile(i, j); };
/** the trees of one cell of 510 m: in rows along its roads, and by the houses */
export function cellTrees(ci: number, cj: number): Tree[] {
  const X = ci * CELL - HALF, Z = cj * CELL - HALF, out: Tree[] = [], lines = linesNear(X + CELL / 2, Z + CELL / 2, CELL / 2 + 30), i = Math.floor(ci / 10), j = Math.floor(cj / 10), t = tile(i, j, false), inside = (x: number, z: number) => x >= X && x < X + CELL && z >= Z && z < Z + CELL;
  const open = (x: number, z: number, own: number[] | null, room: number) => !lines.some(l => { const k = l[4] & 15; if (l === own) return false; const dx = l[2] - l[0], dz = l[3] - l[1], q = Math.max(0, Math.min(1, ((x - l[0]) * dx + (z - l[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(l[0] + dx * q - x, l[1] + dz * q - z) < (k === 14 ? 3 : LINES[k][0]) + room; });
  for (const l of lines) { const k = l[4]; if (k > 5 || k < 1) continue; const dx = l[2] - l[0], dz = l[3] - l[1], len = Math.hypot(dx, dz); if (len < 4) continue; const ux = dx / len, uz = dz / len, step = k < 5 ? 6 : 7, off = LINES[k][0] + (k < 5 ? 2.8 : 1.7);
    for (let a = step / 2; a < len; a += step) for (const s of [-1, 1]) { const x = l[0] + ux * a - uz * off * s, z = l[1] + uz * a + ux * off * s; if (!inside(x, z)) continue; const hx = shortWay(x), hz = shortWay(z), run = H(Math.floor(hx / 60), Math.floor(hz / 60), 100 + k); if (run < (k < 5 ? 0.25 : 0.68) || !open(x, z, l, 0.6) || houseAt(x, z, 1.6)) continue; const r = H(Math.round(hx * 2), Math.round(hz * 2), 101), town = H(Math.floor(hx / 400), Math.floor(hz / 400), 102); out.push([x, z, town < 0.5 && k > 2 ? 11 + 6 * r : 7 + 3 * r, town < 0.5 && k > 2 ? 0 : 0.75]); } }
  if (t) { const c = (cj - j * 10) * 10 + ci - i * 10, tx = i * TILE - HALF, tz = j * TILE - HALF, crowd = t.from[c + 1] - t.from[c], some = Math.min(0.5, 260 / Math.max(1, crowd)); for (let n = t.from[c]; n < t.from[c + 1]; n++) { if (!t.h[n]) continue; const qx = Math.round(t.x[n] * 4), qz = Math.round(t.z[n] * 4); if (H(qx, qz, 103) > some) continue;
    const u = (H(qx, qz, 104) * 2 - 1) * (t.a[n] + 3), v = (H(qx, qz, 105) < 0.75 ? 1 : -1) * (t.b[n] + 3 + 4 * H(qx, qz, 106)), C = Math.cos(t.turn[n]), S = Math.sin(t.turn[n]), x = tx + t.x[n] + C * u - S * v, z = tz + t.z[n] + S * u + C * v; if (!open(x, z, null, 0.8) || houseAt(x, z, 1.8)) continue; out.push([x, z, 6 + 6 * H(qx, qz, 107), 0.4 + 0.6 * H(qx, qz, 108)]); } }
  return out;
}

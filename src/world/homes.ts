/* What stands on the real land of taihe.ts, in three dimensions round the eye: every house on its own outline, the flats of the towns, the trees in the
   yards and along the roads, the parapets of bridges, the viaduct of the fast railway. Put up in squares of a kilometre as one comes near, taken down
   behind one. */
import * as THREE from 'three';
import { H, farmed, used } from './plain';
import { KIND, type Looks, OUT, gableRoof, heater, houseFar, houseNear, houseRoofs, houseWalls, packed, towerUnit } from './facades';
import { CELL, FAST, LINES, TILE, type Tile, arrivals, cellAtPlace, gapTo, houseAt, inTown, keep, land, linesNear, tile } from './taihe';
import { WORLD_SPAN, shortWay } from './roadplan';
import { Closeup } from './homeparts';

export const BLOCK = CELL * 2;
const HALF = WORLD_SPAN / 2, srgb = (r: number, g: number, b: number, k = 1) => new THREE.Color().setRGB(Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k), THREE.SRGBColorSpace);
/** boxes written straight into the arrays an InstancedMesh draws from */
class Heap { m: number[] = []; c: number[] = []; get n() { return this.c.length / 3; }
  add(x: number, y: number, z: number, turn: number, w: number, h: number, d: number, k: THREE.Color, l?: Looks) { const c = Math.cos(turn), s = Math.sin(turn); this.m.push(c * w, 0, s * w, 0, 0, h, 0, 0, -s * d, 0, c * d, 0, x, y, z, 1); if (l) this.c.push(...packed(k, l)); else this.c.push(k.r, k.g, k.b); } }
export type Tree = [x: number, z: number, h: number, /** 0 poplar … 1 round */ round: number];
type Block = { x: number; z: number; near: boolean | null; meshes: THREE.InstancedMesh[]; /** simpler shape for far off */ plain: Map<THREE.InstancedMesh, THREE.BufferGeometry>; /** yards, stair houses, heaters: only close by */ bits: THREE.InstancedMesh[]; close: boolean };
const ROOFS = [[0.375, 0.375, 0.380], [0.520, 0.285, 0.215], [0.590, 0.575, 0.545], [0.290, 0.400, 0.520]] as const;
const tint = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k), pickOf = <T>(l: readonly T[], u: number) => l[Math.min(l.length - 1, Math.floor(u * l.length))];
/** what walls are painted or tiled with, as they look after some years of dust: fronts of tiles, render, the rows of new villages, old flats, new towers */
const TILED = [0xd9d6cc, 0xd2cec2, 0xcfc3a8, 0xd6cbb2, 0xc9c8c2, 0xc4ab88], RENDER = [0x9b978e, 0xa8a399, 0x8f8b84, 0xb5ada0], PAINT = [0xd8cfb8, 0xdcd6c8, 0xd2bd94, 0xd9d9d4], OLD = [0xbdb6a6, 0xc9c2b0, 0xb39f86, 0xaeb0ae, 0xc2b08e, 0xb9a79c, 0xcac8c0], NEW = [0xcbbfa6, 0xd2cabb, 0xbfa684, 0xc6c4bf, 0xd0c2a2, 0xb9aa98];
/** from here on storeys carry a lift house and stand out over the land from afar: they are kept per tile and seen much further */
const TALL = 6;

export class Homes {
  readonly group = new THREE.Group(); changed = false; private up = new Map<string, Block>(); private high = new Map<string, THREE.InstancedMesh[]>(); private at = new THREE.Vector3(1e9, 0, 0); private seen = -1; private want: [number, number, number][] = [];
  private box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); private walls = houseWalls(); private tiles = houseRoofs(); private shape = { near: houseNear(), far: houseFar(), tower: towerUnit(), roof: gableRoof(true), plainRoof: gableRoof(false), heater: heater() };
  private closeup = new Closeup();
  /** `bare`: for bridges and viaducts */
  constructor(private bare: THREE.Material) { this.group.name = 'homes'; this.group.add(this.closeup.group); for (const [g, m] of [[this.shape.near, this.walls], [this.shape.roof, this.tiles], [this.box, this.closeup.paint]] as const) { const first = new THREE.InstancedMesh(g, m, 1); first.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); first.setColorAt(0, new THREE.Color()); first.frustumCulled = false; this.group.add(first); /* so that its shader is made with the others, not when the first house comes into sight */ } }
  reset() { this.closeup.clear(); for (const b of this.up.values()) this.drop(b.meshes); for (const m of this.high.values()) this.drop(m); this.up.clear(); this.high.clear(); this.at.set(1e9, 0, 0); this.changed = true; }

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
    if (this.closeup.update(eye)) this.changed = true;
    let left = all ? 1e9 : 1; for (const [i, j, d0] of this.want) { const k = i + '/' + j; let b = this.up.get(k); if (!b) { if (!left) continue; const t = tile(Math.floor(i / 5), Math.floor(j / 5)); if (!t) continue; left--; this.up.set(k, b = this.raise(t, i, j)); }
      const off = Math.hypot(d0 > 1500 ? d0 : this.gap(eye, b.x, b.z, BLOCK), high + Math.min(eye.y, 900) * 0.7), near = off < (b.near ? 620 : 540), close = off < (b.close ? 520 : 440); if (close !== b.close) { b.close = close; for (const m of b.bits) m.visible = close; this.changed = true; } if (near !== b.near) { b.near = near; for (const [m, g] of b.plain) { const full = m.userData.full as THREE.BufferGeometry; m.geometry = near ? full : g; } this.changed = true; } }
  }
  private gap(e: THREE.Vector3, x: number, z: number, s: number) { return Math.hypot(Math.max(x - e.x, 0, e.x - x - s), Math.max(z - e.z, 0, e.z - z - s)); }
  private drop(list: THREE.InstancedMesh[]) { for (const m of list) { this.group.remove(m); m.dispose(); } }
  private put(geo: THREE.BufferGeometry, mat: THREE.Material, h: Heap, out: THREE.InstancedMesh[], cast = true) {
    if (!h.n) return null; const im = new THREE.InstancedMesh(geo, mat, h.n); (im.instanceMatrix.array as Float32Array).set(h.m); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(h.c), 3); im.castShadow = cast; im.receiveShadow = false; im.userData.full = geo; im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.group.add(im); out.push(im); this.changed = true; return im; }

  /** the houses, yards, parapets and viaducts of a square kilometre */
  private raise(t: Tile, i: number, j: number): Block {
    const X = i * BLOCK - HALF, Z = j * BLOCK - HALF, ti = Math.floor(i / 5), tj = Math.floor(j / 5), tx = ti * TILE - HALF, tz = tj * TILE - HALF, c0 = (i - ti * 5) * 2, r0 = (j - tj * 5) * 2, [walls, roofs, bits, caps, suns, rails] = Array.from({ length: 6 }, () => new Heap());
    for (const c of [0, 1, 10, 11]) { const cell = r0 * 10 + c0 + c;
      for (const o of housesOf(t, ti, tj, cell)) { const { x, z, turn, w, h, d, look, lot } = o, rim = look.rim ?? 0; walls.add(x, 0, z, turn, w, h + rim, d, o.colour, look);
        if (o.roof >= 0) { const out = EAVE, slope = look.rise! / (d / 2); roofs.add(x, h - out * slope, z, turn, w + o.verge * 2, look.rise! + out * slope, d + 2 * out, o.tone, { kind: o.roof, lot }); } else this.top(caps, suns, x, z, o.back ? turn + Math.PI : turn, w, h, d, look.floors ?? 1, lot, o.block);
        if (o.pave > 1) { const deep = Math.min(o.pave + 0.4, 6), q = d / 2 + deep / 2; bits.add(x - Math.sin(turn) * q, -0.04, z + Math.cos(turn) * q, turn, w, 0.08, deep, o.tone, { kind: KIND.FLOOR, lot: o.ground, floors: 2 }); } } // the pavement before the shops
      for (const y of yardsOf(t, ti, tj, cell)) this.yard(bits, roofs, y); }
    for (const [x0, z0, x1, z1, kind] of linesNear(X + CELL, Z + CELL, CELL)) { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; if (mx < X || mx >= X + BLOCK || mz < Z || mz >= Z + BLOCK) continue; const l = Math.hypot(x1 - x0, z1 - z0), turn = Math.atan2(z1 - z0, x1 - x0), grey = srgb(0.66, 0.655, 0.635);
      if (kind === FAST) { rails.add(mx, 8.6, mz, turn, l + 1.5, 1.5, 11.5, grey); for (const s of [-1, 1]) rails.add(mx - Math.sin(turn) * 5.7 * s, 10.1, mz + Math.cos(turn) * 5.7 * s, turn, l + 1.5, 1.1, 0.3, grey); for (let a = 16; a < l + 16; a += 32) { const q = Math.min(a, l) / l; rails.add(x0 + (x1 - x0) * q, 0, z0 + (z1 - z0) * q, turn, 2.6, 8.6, 5.4, grey); } }
      else if (kind >= 16 && l > 3) { const w = LINES[kind & 15][0] + 0.35; for (const s of [-1, 1]) rails.add(mx - Math.sin(turn) * w * s, -0.1, mz + Math.cos(turn) * w * s, turn, l + 0.3, 1.15, 0.3, grey); } }
    const meshes: THREE.InstancedMesh[] = [], plain: Block['plain'] = new Map(), S = this.shape; for (const [g, far, mat, h] of [[S.near, S.far, this.walls, walls], [S.roof, S.plainRoof, this.tiles, roofs]] as const) { const m = this.put(g, mat, h, meshes); if (m) plain.set(m, far); }
    this.put(S.far, this.walls, caps, meshes); this.put(this.box, this.bare, rails, meshes); const few = [this.put(S.far, this.walls, bits, meshes), this.put(S.heater, this.tiles, suns, meshes, false)].filter(m => !!m); return { x: X, z: Z, near: true, meshes, plain, bits: few, close: true };
  }
  /** what stands on a flat roof: houses over the stairs or the lifts, tanks, solar heaters */
  private top(caps: Heap, suns: Heap, x: number, z: number, turn: number, w: number, h: number, d: number, f: number, lot: number, block: boolean) {
    const c = Math.cos(turn), s = Math.sin(turn), at = (o: number, b: number) => [x + c * o - s * b, z + s * o + c * b] as const, grey = srgb(0.66, 0.645, 0.61, 0.85 + 0.25 * lot), white = new THREE.Color(1, 1, 1);
    if (!block) { if (w < 7 || d < 6) return; if (f > 1 && lot < 0.6) { const [a, b] = at((lot < 0.3 ? -1 : 1) * (w / 2 - 1.8), -d / 2 + 2); caps.add(a, h, b, turn, 3.2, 2.5, 3.4, grey, { kind: KIND.BOX, lot, rim: 0.1 }); } if (lot * 7 % 1 < 0.55) { const [a, b] = at((lot * 13 % 1 - 0.5) * (w - 7), d * 0.12); suns.add(a, h, b, turn, 1, 1, 1, white, { kind: 0, lot }); } return; }
    const many = f > 9 ? 1 : f > 4 ? Math.max(1, Math.round(w / 20)) : 1; for (let i = 0; i < many; i++) { const [a, b] = at(((i + 0.5) / many - 0.5) * w, -d * 0.18); caps.add(a, h, b, turn, 3.6, 2.9, Math.min(d * 0.5, 5), grey, { kind: KIND.BOX, lot, rim: 0.2 }); }
    if (f < 7) { const rows = d > 11 ? 2 : 1; for (let r = 0; r < rows; r++) for (let o = -w / 2 + 2.2; o < w / 2 - 1.6; o += 2.7) { if (H(Math.round((x + o) * 4), Math.round(z * 4) + r, 88) > 0.42 + 0.4 * lot) continue; const [a, b] = at(o, (r ? 0.30 : 0.02) * d); suns.add(a, h, b, turn, 1, 1, 1, white, { kind: 0, lot }); } }
  }
  /** a yard before a house: walls of a man's height and more, open iron gates under a roof of their own, concrete within */
  private yard(bits: Heap, roofs: Heap, y: Yard) {
    const c = Math.cos(y.turn), s = Math.sin(y.turn), at = (u: number, v: number): [number, number] => [y.x + c * u - s * v, y.z + s * u + c * v], k = srgb(0.7, 0.68, 0.64), W = (u: number, v: number, w: number, d: number) => bits.add(at(u, v)[0], 0, at(u, v)[1], y.turn, w, y.tall, d, k, { kind: KIND.WALL, lot: y.lot });
    const e = y.w / 2, g = y.gate, G = GATE / 2 + 0.35; W(-e, y.deep / 2, 0.24, y.deep); W(e, y.deep / 2, 0.24, y.deep); if (g - G + e > 0.3) W((g - G - e) / 2, y.deep, g - G + e, 0.24); if (e - g - G > 0.3) W((g + G + e) / 2, y.deep, e - g - G, 0.24); { const [a, b] = at(0, y.deep / 2 + 0.3); bits.add(a, -0.02, b, y.turn, y.w, 0.06, y.deep + 0.6, k, { kind: KIND.FLOOR, lot: y.lot }); }
    for (const q of [-1, 1]) { const [a, b] = at(g + q * (GATE / 2 + 0.17), y.deep); bits.add(a, 0, b, y.turn, 0.36, 2.75, 0.9, k, { kind: KIND.GATE, lot: y.lot }); const [l, m] = at(g + q * (GATE / 2 - 0.1), y.deep - 1.0); bits.add(l, 0.08, m, y.turn + Math.PI / 2 - q * 0.18, GATE / 2 - 0.08, 2.45, 0.05, k, { kind: KIND.LEAF, lot: y.lot }); }
    const [a, b] = at(g, y.deep); bits.add(a, 2.6, b, y.turn, GATE + 0.72, 1.0, 0.9, k, { kind: KIND.GATE, lot: y.lot }); roofs.add(a, 3.5, b, y.turn, GATE + 1.2, 0.55, 1.6, srgb(0.52, 0.27, 0.20), { kind: 0, lot: y.lot });
  }
  private towers(t: Tile, i: number, j: number) {
    const X = i * TILE - HALF, Z = j * TILE - HALF, walls = new Heap(), slabs = new Heap(), caps = new Heap(), out: THREE.InstancedMesh[] = [], none = new Heap();
    for (let n = 0; n < t.n; n++) for (const o of tallOf(t, X, Z, n)) { const { x, z, turn, w, h, d, look, lot } = o, c = Math.cos(turn), s = Math.sin(turn), f = look.floors!;
      if (look.kind !== KIND.TOWER) { slabs.add(x, 0, z, turn, w, h + look.rim!, d, o.colour, look); this.top(caps, none, x, z, turn, w, h, d, f, o.ground, true); continue; }
      walls.add(x, 0, z, turn, w, h + look.rim!, d, o.colour, look); const e = -d * 0.14; caps.add(x - s * e, h, z + c * e, turn, Math.min(9, w * 0.38), f > 15 ? 5.6 : 4, Math.min(d * 0.5, 7), o.tone, { kind: KIND.BOX, lot, rim: 0.6 }); }
    this.put(this.shape.tower, this.walls, walls, out); this.put(this.shape.far, this.walls, slabs, out); this.put(this.shape.far, this.walls, caps, out); return out;
  }
}

/* ---- houses ---- */
/** how far tiles stand out over the walls */
export const EAVE = 0.45;
/** a house as it is built on an outline, or one family's part of a long row on a street; its front is local +z */
export interface House { x: number; z: number; turn: number; w: number; h: number; d: number; colour: THREE.Color; look: Looks; lot: number; /** -1 flat, 0 tiles, 1 sheets */ roof: number; tone: THREE.Color; /** metres the roof stands over the gables */ verge: number; /** metres of pavement before its shops */ pave: number; ground: number; /** the front looks north */ back: boolean; block: boolean }
/** the houses on the outlines of one cell of 510 m, up to five storeys */
export function housesOf(t: Tile, ti: number, tj: number, cell: number): House[] {
  const out: House[] = [], tx = ti * TILE - HALF, tz = tj * TILE - HALF, streets = streetsOf(tx + (cell % 10) * CELL, tz + Math.floor(cell / 10) * CELL); for (let n = t.from[cell]; n < t.from[cell + 1]; n++) { const h = t.h[n], f = t.floors[n]; if (!h || f >= TALL) continue;
    const x = tx + t.x[n], z = tz + t.z[n], qx = Math.round(t.x[n] * 4), qz = Math.round(t.z[n] * 4), turn = t.turn[n], w = t.a[n] * 2, d = t.b[n] * 2, lot = H(qx, qz, 92), k = 0.82 + 0.3 * lot, u = H(qx, qz, 81), v = H(qx, qz, 82), R = ROOFS[t.roof[n]], tone = srgb(R[0], R[1], R[2], 0.84 + 0.3 * H(qx, qz, 83)), own = { x, z, turn, w, h, d, lot, roof: -1, tone, verge: 0.3, pave: 0, ground: lot, back: false, block: false };
    if (t.works[n]) { out.push({ ...own, roof: 1, colour: u < 0.5 ? srgb(0.72, 0.73, 0.72, k) : u < 0.75 ? srgb(0.56, 0.64, 0.71, k) : srgb(0.75, 0.72, 0.65, k), look: { kind: KIND.WORKS, floors: 1, lot, rise: Math.min(4, d * 0.06) } }); continue; }
    const street = f < 6 && Math.max(w, d) > 5 ? facing(streets, x, z, turn, w / 2, d / 2, v) : 0, pave = street ? apart : 0;
    if (street || f > 2) { // on the street, or flats: a flat roof behind a parapet, heaters in rows on it
      const [T, W, D] = street === 2 ? [turn + Math.PI, w, d] : street === 3 ? [turn - Math.PI / 2, d, w] : street === 4 ? [turn + Math.PI / 2, d, w] : [turn, w, d], parts = street && W > 13 && !(f > 2 && D > 15) ? Math.round(W / (7.5 + 4 * u)) : 1, c = Math.cos(T), s = Math.sin(T); let from = -W / 2; // a row of shops was built family by family
      for (let i = 0; i < parts; i++) { const q = (e: number) => parts < 2 ? H(qx, qz, e) : H(qx * 7 + i, qz - i * 3, e), to = i === parts - 1 ? W / 2 : -W / 2 + W * (i + 1 + (H(qx + i, qz, 89) - 0.5) * 0.3) / parts, wide = to - from, mid = (from + to) / 2, mine = q(92), a = q(81), b = q(82); from = to;
        const fl = parts < 2 ? f : Math.max(1, Math.min(5, f + (q(93) < 0.26 ? 1 : 0))), high = parts < 2 ? h : (fl === 1 ? 3.7 : fl * 3.1 + 0.4) + 0.5 * (q(94) - 0.3), set = parts < 2 ? 0 : q(95) * 0.45, deep = D - set, peak = fl < 3 && (parts > 1 ? q(96) < 0.4 && street < 3 : street < 3 && t.roof[n] !== 2), rim = 0.5 + 0.6 * q(97), red = ROOFS[q(98) < 0.7 ? 1 : 0];
        const kind = fl > 2 ? (D > 15 || b > 0.85 ? KIND.OFFICE : wide < 15 && fl < 5 ? (a < 0.62 ? KIND.TILED : a < 0.8 ? KIND.PAINT : KIND.FLATS) : KIND.FLATS) : a < 0.5 ? KIND.TILED : a < 0.66 ? KIND.BRICK : a < 0.8 ? KIND.RENDER : KIND.PAINT;
        out.push({ ...own, x: x + c * mid + s * set / 2, z: z + s * mid - c * set / 2, turn: T, w: wide, h: high, d: deep, lot: mine, roof: peak ? (t.roof[n] === 3 ? 1 : 0) : -1, tone: parts < 2 ? tone : srgb(red[0], red[1], red[2], 0.84 + 0.3 * q(83)), verge: parts < 2 ? 0.3 : 0.05, pave: pave > 1 ? pave + set : 0, back: street === 2, block: fl > 2 && parts < 2,
          colour: tint(pickOf(kind === KIND.TILED ? TILED : kind === KIND.PAINT ? PAINT : kind === KIND.RENDER ? RENDER : OLD, q(84)), 0.82 + 0.3 * mine), look: { kind, floors: fl, lot: mine, out: street ? OUT.SIGNS : OUT.NONE, rim: peak ? 0 : rim, rise: peak ? Math.min(deep, 11) * 0.28 : 0 } }); } continue; }
    const flat = t.roof[n] === 2, sheet = t.roof[n] === 3, kind = sheet && v < 0.5 ? KIND.RENDER : u < 0.34 ? KIND.TILED : u < 0.62 ? KIND.BRICK : u < 0.80 ? KIND.RENDER : KIND.PAINT, rise = flat ? 0 : sheet ? Math.min(d, 16) * 0.10 : Math.min(d, d > 13 ? 8 : 9.5) * 0.27;
    out.push({ ...own, roof: flat ? -1 : sheet ? 1 : 0, colour: tint(pickOf(kind === KIND.TILED ? TILED : kind === KIND.RENDER ? RENDER : PAINT, H(qx, qz, 84)), k), look: { kind, floors: f, lot, rise, rim: flat ? 0.5 : 0, out: w < 6 ? OUT.NONE : f === 2 && v < 0.42 ? OUT.GALLERY : flat ? OUT.EAVES : OUT.NONE } }); }
  return out;
}

/** an outline of six storeys and more: a slab from the nineties, or a new tower of one or more stairs, each a `House` of kind TOWER */
export function tallOf(t: Tile, X: number, Z: number, n: number): House[] {
  const f = t.floors[n]; if (f < TALL || !t.h[n]) return []; const u = H(Math.round(t.x[n] / 260), Math.round(t.z[n] / 260), 81), k = 0.9 + 0.14 * H(Math.round(t.x[n] * 4), Math.round(t.z[n] * 4), 92), x = X + t.x[n], z = Z + t.z[n], w = t.a[n] * 2, d = t.b[n] * 2, turn = t.turn[n], h = t.h[n]; // one estate, one colour
  const fresh = f > 6 && w / d < 7, lot = (Math.floor(u * 97) % 32 * 8 + 3) / 256, c = Math.cos(turn), s = Math.sin(turn), rim = f > 9 ? 1.4 : 0.9, own = { turn, h, d, lot, roof: -1, tone: tint(pickOf(NEW, u), k * 0.95), verge: 0, pave: 0, ground: u, back: false, block: true };
  if (!fresh) return [{ ...own, x, z, w, colour: tint(pickOf(OLD, u), k), look: { kind: d > 17 ? KIND.OFFICE : KIND.FLATS, floors: f, lot, rim } }];
  const units = Math.max(1, Math.round(w / 24)); return Array.from({ length: units }, (_, q) => { const o = ((q + 0.5) / units - 0.5) * w; return { ...own, x: x + c * o, z: z + s * o, w: w / units, colour: tint(pickOf(NEW, u), k), look: { kind: KIND.TOWER, floors: f, lot, rim } }; });
}

/* ---- streets and yards ---- */
const GRID = 30, ACROSS = CELL / GRID;
/** the roads with shops along them in and round a cell, by squares of 30 m */
function streetsOf(X: number, Z: number) {
  const g: number[][][] = Array.from({ length: ACROSS * ACROSS }, () => []), pad = 24; for (const l of linesNear(X + CELL / 2, Z + CELL / 2, CELL / 2 + pad)) { const k = l[4] & 15; if (k < 1 || k > 6) continue; const len = Math.hypot(l[2] - l[0], l[3] - l[1]) || 1, was = new Set<number>();
    for (let a = 0; a <= len; a += 15) { const x = l[0] + (l[2] - l[0]) * a / len - X, z = l[1] + (l[3] - l[1]) * a / len - Z; for (let v = Math.floor((z - pad) / GRID); v <= (z + pad) / GRID; v++) for (let u = Math.floor((x - pad) / GRID); u <= (x + pad) / GRID; u++) if (u >= 0 && v >= 0 && u < ACROSS && v < ACROSS) { const q = v * ACROSS + u; if (!was.has(q)) { was.add(q); g[q].push(l); } } } }
  return { X, Z, g, town: inTown(X + CELL / 2, Z + CELL / 2) };
}
/** does a house keep a shop, and on which side: 0 no, 1 south, 2 north, 3 east, 4 west (of a house that stands straight) */
function facing(st: ReturnType<typeof streetsOf>, x: number, z: number, turn: number, a: number, b: number, v: number) {
  const ls = st.g[Math.max(0, Math.min(ACROSS - 1, Math.floor((z - st.Z) / GRID))) * ACROSS + Math.max(0, Math.min(ACROSS - 1, Math.floor((x - st.X) / GRID)))]; if (!ls.length) return 0; const c = Math.cos(turn), s = Math.sin(turn); let best = 11, side = 0;
  for (const l of ls) { const k = l[4] & 15, len = Math.hypot(l[2] - l[0], l[3] - l[1]); if (len < 1) continue; if (v > (k < 5 ? (st.town ? 0.92 : 0.5) : st.town ? 0.4 : 0.06)) continue; const ux = (l[2] - l[0]) / len, uz = (l[3] - l[1]) / len, along = Math.abs(ux * c + uz * s) > 0.8 ? 1 : Math.abs(ux * -s + uz * c) > 0.8 ? 3 : 0; if (!along) continue;
    for (const q of [1, -1]) { const o = (along === 1 ? b : a) * q, mx = along === 1 ? x - s * o : x + c * o, mz = along === 1 ? z + c * o : z + s * o, g = gapTo(mx, mz, l) - LINES[k][0]; if (g > best || gapTo(x, z, l) < gapTo(mx, mz, l)) continue; best = g; side = along + (q < 0 ? 1 : 0); } }
  apart = best; return side;
}
/** how far that side is from the edge of the road */
let apart = 0;
/** A yard: middle of the house's front, the way it is turned (out of the front is local +z), width, depth, where the gate is along it */
export interface Yard { x: number; z: number; turn: number; w: number; deep: number; gate: number; tall: number; lot: number }
/** how wide a gate stands open */
export const GATE = 2.9;
const yards = new WeakMap<Tile, Map<number, Yard[]>>();
/** the yards of one cell of 510 m. Nothing but what is known of the houses and roads is asked, so that what one sees and what one runs into are the same */
export function yardsOf(t: Tile, ti: number, tj: number, cell: number): Yard[] {
  let m = yards.get(t); if (!m) yards.set(t, m = new Map()); const had = m.get(cell); if (had) return had; const out: Yard[] = [], tx = ti * TILE - HALF, tz = tj * TILE - HALF, X = tx + cell % 10 * CELL, Z = tz + Math.floor(cell / 10) * CELL, st = streetsOf(X, Z); m.set(cell, out);
  const g: number[][][] = Array.from({ length: ACROSS * ACROSS }, () => []); for (const l of linesNear(X + CELL / 2, Z + CELL / 2, CELL / 2 + 30)) { const len = Math.hypot(l[2] - l[0], l[3] - l[1]) || 1, was = new Set<number>(); for (let a = 0; a <= len + 15; a += 15) { const o = Math.min(a, len) / len, x = l[0] + (l[2] - l[0]) * o - X, z = l[1] + (l[3] - l[1]) * o - Z; for (let v = Math.floor((z - 30) / GRID); v <= (z + 30) / GRID; v++) for (let u = Math.floor((x - 30) / GRID); u <= (x + 30) / GRID; u++) if (u >= 0 && v >= 0 && u < ACROSS && v < ACROSS) { const q = v * ACROSS + u; if (!was.has(q)) { was.add(q); g[q].push(l); } } } }
  for (let n = t.from[cell]; n < t.from[cell + 1]; n++) { const a = t.a[n], b = t.b[n], f = t.floors[n]; if (!t.h[n] || f > 2 || t.works[n] || a < 3.6 || a > 12 || b > 7) continue; const qx = Math.round(t.x[n] * 4), qz = Math.round(t.z[n] * 4), lot = H(qx, qz, 92); if (H(qx, qz, 85) > (st.town ? 0.45 : 0.78)) continue;
    const x = tx + t.x[n], z = tz + t.z[n], turn = t.turn[n]; if (facing(st, x, z, turn, a, b, H(qx, qz, 82))) continue; const c = Math.cos(turn), s = Math.sin(turn), ls = g[Math.max(0, Math.min(ACROSS - 1, Math.floor((z - Z) / GRID))) * ACROSS + Math.max(0, Math.min(ACROSS - 1, Math.floor((x - X) / GRID)))], R = (k: number) => k === 14 ? 3 : LINES[k][0] + 1;
    const clear = (u: number, v: number) => { const px = x + c * u - s * v, pz = z + s * u + c * v; return !houseAt(px, pz, 0.5) && !ls.some(l => gapTo(px, pz, l) < R(l[4] & 15)); }; let deep = 0; for (const q of [2, 4, 5.5, 7, 8.5, 10]) { if (![-a, -a / 2, 0, a / 2, a].every(u => clear(u, b + q))) break; deep = q; }
    deep = Math.min(deep, 5.5 + 4.5 * H(qx, qz, 86)) - 0.7; if (deep < 4) continue; const ox = x - s * (b + deep), oz = z + c * (b + deep); if (farmed(ox, oz) < 14 || used(ox, oz, a + 6)) continue;
    out.push({ x: x - s * b, z: z + c * b, turn, w: a * 2 - 0.24, deep, gate: a > 5 ? (H(qx, qz, 87) < 0.5 ? 0 : (H(qx, qz, 87) < 0.75 ? -1 : 1) * (a - 2.6)) : 0, tall: 2 + 0.4 * lot, lot }); }
  return out;
}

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

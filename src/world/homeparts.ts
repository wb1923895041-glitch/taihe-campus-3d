/* What one sees of a house when one stands before it: sills, rain hoods, cages before the windows, coolers, rain pipes, shutter boxes, signs across the
   pavement, awnings and goods before the shops, tiles along the eaves, and what stands about in a yard. All of it is put up round the eye within a hundred
   metres or so and taken down behind one, so that from afar and from the air none of it is there.
   It hangs where the shader of facades.ts draws windows, doors and shops: the two reckon with the same numbers, and a change to the one goes for the other. */
import * as THREE from 'three';
import { globalUniforms, std } from '../core/materials';
import { KIND, OUT } from './facades';
import { EAVE, GATE, type House, type Yard, housesOf, tallOf, yardsOf } from './homes';
import { CELL, arrivals, cellAtPlace, land, tile } from './taihe';
import { BLADES, TRADES } from './shops';

const REACH = 105, AGAIN = 18, fract = (v: number) => v - Math.floor(v);
/** the same lots as `fh` of the shader */
function fh(x: number, y: number) { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c); }

/** how a part is painted: PLAIN, CAGE bars with air between, CLOTH striped awning, COOLER with its fan, SHEET corrugated, LIGHT a lit sign on edge, GLAZED balcony, GLOW red lantern, WOOD, LEAVES a bush with holes in it */
const P = { PLAIN: 0, CAGE: 1, CLOTH: 2, COOLER: 3, SHEET: 4, LIGHT: 5, GLAZED: 6, GLOW: 7, WOOD: 8, LEAVES: 9 } as const;
type Shape = 'box' | 'pipe' | 'tiles' | 'ball';
const C = (r: number, g: number, b: number) => [r, g, b] as const; type RGB = readonly [number, number, number];
const CEMENT = C(0.40, 0.385, 0.36), WHITE = C(0.58, 0.58, 0.56), STEEL = C(0.46, 0.47, 0.48), DARK = C(0.06, 0.06, 0.065), RUST = C(0.20, 0.10, 0.055), WOOD = C(0.20, 0.125, 0.07), RED = C(0.42, 0.035, 0.025), TILE = C(0.235, 0.085, 0.055), SLATE = C(0.135, 0.138, 0.145);

/** what one shop of a street house is and how it is fitted out, the same lots as in the shader */
function shopOf(lotN: number, j: number, L: number) { const k = Math.max(1, Math.floor(L / 3.9 + 0.5)), sw = L / k, trade = (lotN * 5 + j * 11) % 32, shut = fh(j, lotN + 31) < 0.22, a = fh(j + 2, lotN + 41); return { u: -L / 2 + (j + 0.5) * sw, sw, trade, shut, kind: shut ? 2 : TRADES[trade] ?? 0, a, b: fh(j + 7, lotN + 43), half: sw / 2 - 0.2, e: a < 0.5 ? -1 : 1 }; }
/** something low that stands in one's way: middle, cosine and sine of its turn, half width, half depth, height */
export type Stand = [x: number, z: number, c: number, s: number, hw: number, hd: number, h: number];
/** the goods before the shops of a house, and its wall where it is higher than the outline it stands on */
export function standsOf(o: House): Stand[] {
  if (o.look.out !== OUT.SIGNS) return []; const c = Math.cos(o.turn), s = Math.sin(o.turn), lotN = Math.floor(o.lot * 255.9), out: Stand[] = [[o.x, o.z, c, s, o.w / 2, o.d / 2, o.h + (o.roof < 0 ? 0.6 : 1.4)]], at = (u: number, v: number, hw: number, hd: number, h: number) => { v += o.d / 2; out.push([o.x + c * u - s * v, o.z + s * u + c * v, c, s, hw, hd, h]); };
  for (let j = 0, n = Math.max(1, Math.floor(o.w / 3.9 + 0.5)); j < n; j++) { const { u, kind, shut, half, e } = shopOf(lotN, j, o.w), edge = u + e * (half - 0.5); if (shut) continue;
    if (kind === 1) at(u, 0.58, 1.3, 0.42, 0.8); else if (kind === 0) { at(edge, 0.48, 0.58, 0.3, 0.95); at(u - e * (half - 0.28), 0.44, 0.24, 0.19, 1); } else if (kind === 3) at(u - e * (half - 0.42), 0.5, 0.35, 0.27, 1.2); else if (kind === 4) at(edge, 0.6, 0.64, 0.2, 1.6); else if (kind === 5) at(u - e * (half - 0.35), 0.5, 0.3, 0.23, 0.64); else at(edge, 0.66, 0.31, 0.1, 1.1); }
  return out;
}
/** where the things of a yard stand; `yard` below draws them by the same numbers */
export function yardStands(y: Yard): Stand[] {
  const c = Math.cos(y.turn), s = Math.sin(y.turn), n = Math.floor(y.lot * 255.9), e = y.w / 2, far = y.gate > 0 ? -1 : 1, out: Stand[] = [], at = (u: number, v: number, hw: number, hd: number, h: number) => out.push([y.x + c * u - s * v, y.z + s * u + c * v, c, s, hw, hd, h]);
  if (fh(2, n + 60) < 0.7) at(far * (e - 0.55), 0.8, 0.4, 0.4, 0.95); if (fh(3, n + 60) < 0.55) at(far * (e - 0.7), y.deep - 0.55, 0.5, 0.42, 0.9); if (fh(6, n + 60) < 0.4) at(-far * (e - 0.95), 2.0, 0.56, 1.2, 0.95); return out;
}

/** a growing list of placed parts of one shape */
class Pile { m: Float32Array; c: Float32Array; n = 0; constructor(readonly mesh: THREE.InstancedMesh, readonly most: number) { this.m = mesh.instanceMatrix.array as Float32Array; this.c = mesh.instanceColor!.array as Float32Array; } }
/** where a wall stands: the middle of its foot, the way along it and the way out of it */
class Wall { c: number; s: number; constructor(readonly x: number, readonly z: number, turn: number) { this.c = Math.cos(turn); this.s = Math.sin(turn); } }

export class Closeup {
  readonly group = new THREE.Group(); readonly paint = parts(); private piles: Record<Shape, Pile>; private at = new THREE.Vector3(1e9, 0, 0); private seen = -1; private cells = new Map<string, { houses: House[]; yards: Yard[] }>(); private w = new Wall(0, 0, 0); private lot = 0; private mark = -1;
  constructor() {
    this.group.name = 'closeup_homes'; const mat = this.paint, make = (g: THREE.BufferGeometry, most: number) => { const m = new THREE.InstancedMesh(g, mat, most); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false; this.group.add(m); return new Pile(m, most); };
    const strip = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
    this.piles = { box: make(strip(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), 14000), pipe: make(strip(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0)), 3000), tiles: make(eaves(), 2400), ball: make(strip(new THREE.SphereGeometry(0.5, 9, 6).translate(0, 0.5, 0)), 400) };
  }
  clear() { this.at.set(1e9, 0, 0); this.cells.clear(); }
  /** true when what stands there has changed */
  update(eye: THREE.Vector3): boolean {
    if (!land) return false; const high = eye.y > 70; if (high) { if (!this.group.visible) return false; this.group.visible = false; this.at.set(1e9, 0, 0); return true; }
    if (this.seen === arrivals && Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < AGAIN) return false; if (this.seen !== arrivals) { this.seen = arrivals; this.cells.clear(); }
    this.at.copy(eye); this.group.visible = true; const P_ = Object.values(this.piles), was = P_.reduce((n, p) => n + p.n, 0); for (const p of P_) p.n = 0;
    const near = new Set<string>(), R = REACH + 30; for (const [dx, dz] of [[-R, -R], [R, -R], [-R, R], [R, R]]) { const q = cellAtPlace(eye.x + dx, eye.z + dz), cell = q.cz * 10 + q.cx, key = q.i + '/' + q.j + '/' + cell; if (near.has(key)) continue; near.add(key); let o = this.cells.get(key); if (!o) { const t = tile(q.i, q.j, false); if (!t) continue; const tall: House[] = []; for (let n = t.from[cell]; n < t.from[cell + 1]; n++) tall.push(...tallOf(t, q.X, q.Z, n)); this.cells.set(key, o = { houses: [...housesOf(t, q.i, q.j, cell), ...tall], yards: yardsOf(t, q.i, q.j, cell) }); } }
    for (const k of this.cells.keys()) if (!near.has(k)) this.cells.delete(k);
    const list: [number, House | Yard, boolean][] = []; for (const o of this.cells.values()) { for (const h of o.houses) { const e = Math.hypot(h.x - eye.x, h.z - eye.z) - Math.max(h.w, h.d) / 2; if (e < REACH) list.push([e, h, true]); } for (const y of o.yards) { const e = Math.hypot(y.x - eye.x, y.z - eye.z); if (e < REACH * 0.7) list.push([e, y, false]); } }
    list.sort((a, b) => a[0] - b[0]); for (const [e, o, house] of list) if (house) this.house(o as House, e); else this.yard(o as Yard); // what is nearest comes first, should the room run out
    let now = 0; for (const p of P_) { now += p.n; p.mesh.count = p.n; p.mesh.visible = p.n > 0; for (const a of [p.mesh.instanceMatrix, p.mesh.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, p.n * a.itemSize); a.needsUpdate = true; } } return now > 0 || was > 0;
  }
  /** a part at `u` along the wall, its foot at height y, `o` metres out from the wall to its middle; `tilt` leans it about the line along the wall (its outer edge down), `roll` turns it in the plane of the wall */
  private put(g: Shape, u: number, y: number, o: number, w: number, h: number, d: number, k: RGB, kind: number = P.PLAIN, tilt = 0, roll = 0, yaw = 0) {
    const p = this.piles[g]; if (p.n >= p.most) return; const { c: C0, s: S0, x, z } = this.w, a = p.n * 16, m = p.m, X = x + C0 * u - S0 * o, Z = z + S0 * u + C0 * o; let c = C0, s = S0; if (yaw) { const q = Math.cos(yaw), e = Math.sin(yaw); c = C0 * q - S0 * e; s = S0 * q + C0 * e; }
    const ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll), put = (i: number, lx: number, ly: number, lz: number, k: number) => { m[a + i] = (c * lx - s * lz) * k; m[a + i + 1] = ly * k; m[a + i + 2] = (s * lx + c * lz) * k; m[a + i + 3] = 0; };
    put(0, cr, sr * ct, sr * st, w); put(4, -sr, cr * ct, cr * st, h); put(8, 0, -st, ct, d); m[a + 12] = X; m[a + 13] = y; m[a + 14] = Z; m[a + 15] = 1;
    const e = p.n * 3; p.c[e] = kind + Math.min(0.998, k[0]); p.c[e + 1] = (this.mark >= 0 ? this.mark : Math.floor(fract(this.lot * 0.618 + p.n * 0.37) * 255)) + Math.min(0.998, k[1]); p.c[e + 2] = Math.min(0.998, k[2]); p.n++;
  }
  private box(u: number, y: number, o: number, w: number, h: number, d: number, k: RGB, kind: number = P.PLAIN, tilt = 0) { this.put('box', u, y, o, w, h, d, k, kind, tilt); }
  private cooler(u: number, y: number) { this.box(u, y, 0.24, 0.82, 0.56, 0.32, WHITE, P.COOLER); for (const q of [-0.28, 0.28]) { this.box(u + q, y - 0.04, 0.22, 0.04, 0.04, 0.42, RUST); this.box(u + q, y - 0.3, 0.05, 0.04, 0.3, 0.04, RUST); } this.put('pipe', u + 0.46, y + 0.3, 0.05, 0.05, 0.9, 0.05, WHITE); }
  /** sill, hood, cage of a window whose middle is at (u, y), half sizes hx, hy */
  private window(u: number, y: number, hx: number, hy: number, hood: number, cage: boolean, k: RGB, trim: RGB) {
    this.box(u, y - hy - 0.09, 0.07, 2 * hx + 0.2, 0.09, 0.2, trim); if (hood === 1) this.box(u, y + hy + 0.1, 0.19, 2 * hx + 0.34, 0.07, 0.42, CEMENT); else if (hood === 2) { this.box(u, y + hy + 0.26, 0.33, 2 * hx + 0.3, 0.02, 0.68, k, P.SHEET, 0.42); for (const q of [-hx, hx]) this.box(u + q, y + hy + 0.08, 0.28, 0.025, 0.025, 0.55, RUST); } else if (hood === 3) this.box(u, y + hy, 0.03, 2 * hx + 0.24, 0.12, 0.1, trim);
    if (cage) { const t = hood === 2 ? 0.28 : 0.34; this.box(u, y - hy - 0.02, t / 2 + 0.01, 2 * hx + 0.1, 2 * hy + 0.06, t, STEEL, P.CAGE); this.box(u, y - hy - 0.03, t / 2 + 0.01, 2 * hx + 0.14, 0.03, t + 0.03, STEEL); this.box(u, y + hy + 0.02, t / 2 + 0.01, 2 * hx + 0.14, 0.03, t + 0.03, STEEL); }
  }
  private drain(u: number, top: number, k: RGB) { this.put('pipe', u, 0.15, 0.08, 0.11, top - 0.15, 0.11, k); for (let y = 0.9; y < top; y += 1.5) this.box(u, y, 0.06, 0.16, 0.05, 0.13, k); this.box(u, top - 0.12, 0.1, 0.24, 0.24, 0.2, k); this.put('pipe', u, 0.08, 0.14, 0.11, 0.2, 0.11, k, 0, 0.9); }

  private house(o: House, away: number) {
    if (o.look.kind === KIND.TOWER) return this.tower(o);
    const { w, d, h, look, lot } = o, lotN = Math.floor(lot * 255.9), l1 = fh(lotN, 1), l2 = fh(lotN, 2), l3 = fh(lotN, 5), f = look.floors ?? 1, storey = h / f, kind = look.kind, c = Math.cos(o.turn), s = Math.sin(o.turn), shop = look.out === OUT.SIGNS, rim = look.rim ?? 0; this.lot = lotN;
    const face = (q: number) => new Wall(o.x + (q === 0 ? -s * d / 2 : q === 1 ? s * d / 2 : q === 2 ? c * w / 2 : -c * w / 2), o.z + (q === 0 ? c * d / 2 : q === 1 ? -c * d / 2 : q === 2 ? s * w / 2 : -s * w / 2), o.turn + (q === 0 ? 0 : q === 1 ? Math.PI : q === 2 ? -Math.PI / 2 : Math.PI / 2));
    const own: RGB = [o.colour.r, o.colour.g, o.colour.b], accent: RGB = l2 < 0.5 ? C(0.34, 0.10, 0.065) : l2 < 0.8 ? C(0.50, 0.36, 0.17) : C(0.16, 0.22, 0.30), trim = kind === KIND.BRICK ? CEMENT : kind === KIND.TILED ? accent : WHITE, sheet: RGB = l3 < 0.3 ? C(0.10, 0.22, 0.42) : l3 < 0.55 ? C(0.10, 0.30, 0.20) : l3 < 0.8 ? C(0.42, 0.30, 0.20) : C(0.45, 0.46, 0.46), hood = l2 < 0.3 ? 1 : l2 < 0.55 ? 2 : l2 < 0.85 ? 3 : 0, pipeK = l1 < 0.6 ? WHITE : C(0.36, 0.38, 0.38), family = kind < KIND.WORKS, far = away > 60;
    for (let q = 0; q < 4; q++) { const L = q < 2 ? w : d, W = this.w = face(q); void W; const side = [0, 40, 80, 120][q], per = kind === KIND.OFFICE ? 3.9 : 3.5;
      if (kind === KIND.WORKS) { if (q < 2) for (const e of [-1, 1]) this.drain(e * (L / 2 - 0.4), h - 0.1, pipeK); const n = Math.max(1, Math.floor(L / 6 + 0.5)), cw = L / n; for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * L; if (q === 0 && (i + lotN) % 4 < 1) { this.box(u, 4.25, 0.6, 4.4, 0.06, 1.3, sheet, P.SHEET, 0.12); this.box(u, 4.0, 0.14, 4.1, 0.32, 0.28, STEEL); } else if (h > 5 || i) this.box(u, h - 2.36, 0.06, cw * 0.72 + 0.16, 0.07, 0.16, CEMENT); } continue; }
      const n = Math.max(1, Math.floor(L / per + 0.5)), cw = L / n, mid = Math.floor(n * 0.5);
      for (let i = 0; i < n; i++) for (let fl = 0; fl < f; fl++) { const u = ((i + 0.5) / n - 0.5) * L, y = fl * storey, id = i + side; if (shop && q === 0 && fl === 0) continue;
        if (family) {
          if (q === 0 && L > 5) { const door = Math.abs(i - mid) < 0.5; if (door && fl === 0) this.door(u, Math.min(cw * 0.36, 0.85 + 0.35 * l1), Math.min(2.55, storey - 0.55), look.out === OUT.GALLERY, trim, o); else if (!(door && look.out === OUT.GALLERY)) this.window(u, y + Math.min(1.75, storey * 0.54), Math.min(0.92, cw * 0.34), 0.76, look.out === OUT.GALLERY && fl === 0 || fl === f - 1 && hood === 2 && !rim ? 3 : hood, (fl === 0 ? l1 >= 0.2 : l1 >= 0.75) && l3 < 0.6, sheet, trim);
            if (!door && shop && fh(id * 1.9 + lotN, fl * 1.9 + lotN) < 0.55) this.cooler(u + cw * 0.5 - 0.1, y + 0.45); }
          else if (q && fh(id + lotN, fl + lotN) < (q === 1 ? 0.62 : 0.14)) this.window(u, y + Math.min(1.95, storey * 0.6), 0.5, 0.46, hood ? 3 : 0, l3 < 0.5, sheet, CEMENT); if (q && fh(id * 2.1 + lotN, fl * 2.1 + lotN) < 0.3) this.cooler(u + cw * 0.5 - 0.6, y + 1.93); }
        else if (kind === KIND.FLATS) { const bal = q === 0 && (i + Math.floor(l2 * 2)) % 2 === 0 && n > 1 && fl > 0;
          if (bal) { const a = fh(id + lotN, fl + lotN); this.box(u, y - 0.06, 0.48, cw * 0.92 + 0.1, 0.12, 0.96, CEMENT); this.box(u, y + 0.06, 0.46, cw * 0.92, a < 0.62 ? storey - 0.14 : 1.0, 0.92, own, a < 0.62 ? P.GLAZED : P.PLAIN); if (a < 0.35 && !far) this.box(u, y + 1.1, 0.62, cw * 0.92 + 0.06, 1.75, 0.66, STEEL, P.CAGE); if (a > 0.62) this.cloth(u, y + 2.35, 0.8, cw * 0.4, a); }
          else if (q === 0) { this.window(u, y + 1.72, Math.min(0.95, cw * 0.36), 0.8, hood, fl < 2 || fh(id + 3, fl + lotN) < 0.3, sheet, CEMENT); if (fh(id * 1.9 + lotN, fl * 1.9 + lotN) >= 0.5) this.cooler(u + cw * 0.5 - 0.45, y + 0.28); }
          else if (q === 1 && i % 4 !== 1) { this.window(u, y + 1.85, i % 4 === 0 ? 0.42 : 0.72, 0.66, hood === 2 ? 2 : 0, fl < 2, sheet, CEMENT); if (fl === 0) this.drain(u + cw * 0.5 - 0.12, h, pipeK); }
          else if (q === 1 && fl === 0) { this.box(u, 2.4, 0.55, 2.3, 0.14, 1.15, CEMENT); this.box(u, 0, 0.5, 1.9, 0.14, 1.0, CEMENT); } else if (q > 1 && i === mid && n > 1) this.window(u, y + 1.8, 0.45, 0.62, 0, false, sheet, CEMENT); }
        else if (kind === KIND.OFFICE) { const hx = cw * (l3 < 0.5 ? 0.49 : 0.40); if (!(fl === 0 && q === 0 && i === mid)) this.box(u, y + 0.9, 0.08, 2 * hx, 0.1, 0.22, WHITE); this.box(u, y + 2.72, 0.05, 2 * hx, 0.1, 0.16, WHITE); if (l3 >= 0.5) this.box(u + cw * 0.5, y, 0.05, 0.34, storey, 0.16, own); if (fh(id * 1.9 + lotN, fl * 1.9 + lotN) < 0.3) this.cooler(u, y + 0.28); } }
      if (q < 2 && !far) for (const e of l1 < 0.5 ? [-1] : [-1, 1]) this.drain(e * (L / 2 - 0.16), h - (o.roof >= 0 ? 0.2 : 0.05), pipeK);
      if (rim) { this.box(0, h + rim - 0.01, -0.1, L + 0.16, 0.08, 0.36, kind === KIND.TILED && q === 0 ? accent : CEMENT); if (kind === KIND.TILED && q === 0) this.box(0, h + rim * 0.35, 0.03, L, 0.1, 0.1, accent); }
      else if (q < 2) { for (const [y, e] of [[0.16, 0.06], [0.08, 0.13]]) this.box(0, h - y, e / 2, L, 0.08, e, kind === KIND.BRICK || kind === KIND.TILED && q === 1 ? C(0.29, 0.12, 0.08) : own); this.eaves(o, L); }
      else if (o.verge > 0.2) { const rise = look.rise ?? 0, half = d / 2 + EAVE, l = Math.hypot(rise + EAVE * rise / (d / 2), half), a = Math.atan2(rise, d / 2); for (const e of [-1, 1]) this.put('box', e * half / 2, h + rise / 2 - EAVE * rise / d - 0.24, o.verge - 0.05, l, 0.17, 0.05, kind === KIND.BRICK || kind === KIND.TILED ? C(0.36, 0.34, 0.31) : WHITE, 0, 0, -e * a); }
      if (shop && q === 0) this.shops(o, lotN, L, storey, far); }
    if (o.roof === 0) { this.w = new Wall(o.x, o.z, o.turn); const y = h + (look.rise ?? 0), k = o.tone.r > o.tone.b * 1.5 ? TILE : SLATE, l = w + o.verge * 2; this.box(0, y - 0.1, 0, l, 0.2, 0.24, k); this.box(0, y + 0.1, 0, l, 0.06, 0.16, k); if (o.verge > 0.2) for (const e of [-1, 1]) { this.put('box', e * (l / 2 - 0.16), y + 0.1, 0, 0.14, 0.34, 0.14, k, 0, 0, -e * 0.5); } }
  }
  /** the lower floors of a tower: balconies, sills, coolers, rain pipes, the porch of the stair; its plan is `towerUnit` */
  private tower(o: House) {
    const { w, d, h } = o, lotN = Math.floor(o.lot * 255.9), l3 = fh(lotN, 5), f = o.look.floors!, storey = h / f, n = Math.max(1, Math.floor(w / 3.5 + 0.5)), cw = w / n, c = Math.cos(o.turn), s = Math.sin(o.turn), top = Math.min(f, 11), own: RGB = [o.colour.r, o.colour.g, o.colour.b], sheet = C(0.45, 0.46, 0.46); this.lot = lotN;
    for (const back of [false, true]) { this.w = new Wall(o.x, o.z, o.turn + (back ? Math.PI : 0)); const plan = (u: number) => { const v = Math.abs(u) / w; return d * (back ? (v < 0.2 ? 0.5 : 0.38) : v < 0.16 ? 0.40 : v < 0.44 ? 0.5 : 0.42); };
      for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * w, at = plan(u), id = i + (back ? 40 : 0), strip = i % 3 === 1, e = Math.max(at, plan(u - cw * 0.46), plan(u + cw * 0.46)), flat = Math.abs(e - at) < 0.01 && plan(u - cw * 0.46) === plan(u + cw * 0.46); this.w = new Wall(o.x - s * (back ? -at : at), o.z + c * (back ? -at : at), o.turn + (back ? Math.PI : 0)); const mid = u; // the wall of this bay
        for (let fl = 0; fl < top; fl++) { const y = fl * storey;
          if (!back && !strip && fl > 0) { if (!flat) continue; const open = fh(id + lotN, fl + lotN) < 0.35, hx = cw * 0.46; this.box(mid, y - 0.1, 0.16, 2 * hx + 0.1, 0.14, 0.34, WHITE); this.box(mid, y + 0.04, 0.27, 2 * hx, 0.98, 0.05, open ? STEEL : own, open ? P.CAGE : P.PLAIN); this.box(mid, y + 1.02, 0.17, 2 * hx + 0.06, 0.06, 0.28, STEEL); }
          else if (!back) { this.window(mid, y + 1.72, Math.min(0.95, cw * 0.36), 0.8, 0, false, sheet, WHITE); if (fh(id * 1.9 + lotN, fl * 1.9 + lotN) < 0.5) this.cooler(mid + cw * 0.5 - 0.45, y + 0.28); }
          else if (i % 4 === 1) { if (fl === 0) { this.box(mid, 2.5, 0.75, 2.8, 0.2, 1.5, WHITE); this.box(mid, 0, 0.7, 2.4, 0.14, 1.4, CEMENT); for (const q of [-1.2, 1.2]) this.box(mid + q, 0.14, 1.3, 0.24, 2.36, 0.24, l3 < 0.5 ? CEMENT : WHITE); } }
          else { this.window(mid, y + 1.85, i % 4 === 0 ? 0.42 : 0.72, 0.66, 0, false, sheet, WHITE); if (fh(id * 2.3 + lotN, fl + lotN) < 0.35) this.cooler(mid + cw * 0.5 - 0.62, y + 0.3); } }
        if (back && i % 4 !== 1) this.put('pipe', mid + cw * 0.5 - 0.12, 0.15, 0.08, 0.11, storey * top, 0.11, WHITE); } }
  }
  /** the round ends of the tiles along the lower edge of a roof, and what the eaves are made of */
  private eaves(o: House, L: number) {
    const out = EAVE, slope = (o.look.rise ?? 0) / (o.d / 2), y = o.h - out * slope, l = L + o.verge * 2; this.box(0, y - 0.15, out - 0.03, l, 0.13, 0.05, o.roof ? STEEL : WOOD); if (o.roof) return; const k: RGB = [o.tone.r * 0.8, o.tone.g * 0.8, o.tone.b * 0.8], n = Math.max(1, Math.round(l)); for (let i = 0; i < n; i++) this.put('tiles', ((i + 0.5) / n - 0.5) * l, y + 0.005, out, l / n, 1, 1, k, 0, Math.atan(slope));
  }
  private cloth(u: number, y: number, o: number, half: number, a: number) { const K: RGB[] = [C(0.48, 0.10, 0.10), C(0.12, 0.20, 0.42), C(0.55, 0.52, 0.45), C(0.14, 0.34, 0.22), C(0.50, 0.40, 0.12), C(0.10, 0.10, 0.12), C(0.45, 0.28, 0.36)]; this.box(u, y, o, half * 2, 0.02, 0.02, STEEL); for (let i = 0, x = -half + 0.25; x < half - 0.2; i++, x += 0.52) { const t = fh(i + a * 50, a * 90), l = 0.5 + 0.5 * t; this.box(u + x, y - l, o, 0.36 + 0.1 * t, l, 0.035, K[Math.floor(t * 6.99)]); } }
  private door(u: number, hw: number, dh: number, gallery: boolean, trim: RGB, o: House) {
    const lot = o.lot; this.box(u, 0, 0.55, 2 * hw + 1.2, 0.09, 1.1, CEMENT); this.box(u, 0.09, 0.34, 2 * hw + 0.6, 0.09, 0.68, CEMENT); for (const e of [-1, 1]) this.box(u + e * (hw + 0.05), 0.18, 0.03, 0.1, dh - 0.18, 0.1, trim); this.box(u, dh, 0.03, 2 * hw + 0.2, 0.1, 0.1, trim);
    for (const e of [-0.07, 0.07]) this.box(u + e, 1.0, -0.15, 0.03, 0.3, 0.06, STEEL); if (!gallery && lot < 0.7) { if (lot < 0.35) { this.box(u, dh + 0.3, 0.5, 2 * hw + 0.9, 0.1, 1.0, CEMENT); this.box(u, dh + 0.4, 0.97, 2 * hw + 0.9, 0.14, 0.06, trim); } else { const k: RGB = lot < 0.55 ? C(0.10, 0.22, 0.42) : C(0.36, 0.09, 0.07); this.box(u, dh + 0.48, 0.55, 2 * hw + 0.8, 0.025, 1.15, k, P.SHEET, 0.26); for (const e of [-1, 1]) this.put('box', u + e * (hw + 0.2), dh + 0.05, 0.45, 0.03, 0.03, 0.9, STEEL, 0, 0.0); } }
    if (fract(lot * 7) < 0.45) for (const e of [-1, 1]) { this.put('ball', u + e * (hw + 0.5), dh - 0.3, 0.34, 0.34, 0.32, 0.34, RED, P.GLOW); this.box(u + e * (hw + 0.5), dh + 0.02, 0.34, 0.02, 0.2, 0.02, DARK); this.box(u + e * (hw + 0.5), dh - 0.46, 0.34, 0.05, 0.16, 0.05, C(0.5, 0.33, 0.06)); }
    this.box(u + hw + 0.62, 1.5, 0.07, 0.3, 0.4, 0.14, STEEL); this.box(u + hw + 0.62, 1.9, 0.02, 0.03, Math.max(0.2, o.h - 2.2), 0.03, DARK);
  }
  private shops(o: House, lotN: number, L: number, storey: number, far: boolean) {
    const k = Math.max(1, Math.floor(L / 3.9 + 0.5)), sw = L / k, tall = Math.min(storey, 3.4) - 0.52, sign = 0.74 + 0.5 * fract(lotN * 0.137), deep = 0.16 + 0.34 * fract(lotN * 0.371), post: RGB = o.lot < 0.4 ? CEMENT : o.lot < 0.7 ? C(0.30, 0.13, 0.09) : C(0.5, 0.48, 0.43);
    this.box(0, 0, 0.42, L, 0.14, 0.84, CEMENT); this.box(0, 0, 0.98, L, 0.07, 0.3, CEMENT); this.box(0, tall + sign, deep / 2 + 0.05, L, 0.06, deep + 0.12, STEEL); this.box(0, tall - 0.05, deep / 2 + 0.02, L, 0.06, deep + 0.05, STEEL);
    for (let j = 0; j <= k; j++) this.box(Math.max(-L / 2 + 0.12, Math.min(L / 2 - 0.12, -L / 2 + j * sw)), 0, 0.07, 0.25, tall, 0.18, post);
    for (let j = 0; j < k; j++) { const { u, trade, shut, kind, a, b, half, e } = shopOf(lotN, j, L);
      this.box(u, tall - 0.3, 0.13, 2 * half + 0.06, 0.28, 0.24, kind === 2 || kind === 7 ? STEEL : WHITE); for (const q of [-1, 1]) this.box(u + q * (half + 0.02), 0.14, 0.03, 0.06, tall - 0.4, 0.07, STEEL);
      if (a < 0.38 && !shut) { const out = 1.35 + 0.4 * b, K: RGB[] = [C(0.40, 0.05, 0.04), C(0.05, 0.16, 0.36), C(0.06, 0.26, 0.13), C(0.44, 0.25, 0.05)]; this.box(u, tall - 0.28, 0.1 + out / 2, sw - 0.16, 0.03, out, K[Math.floor(b * 3.99)], P.CLOTH, 0.24); this.box(u, tall - 0.64, out + 0.06, sw - 0.16, 0.2, 0.02, K[Math.floor(b * 3.99)], P.CLOTH); for (const q of [-1, 1]) this.box(u + q * half, tall - 0.62, 0.1 + out / 2, 0.03, 0.03, out, STEEL, 0, 0.1); }
      if (b < 0.4 && kind !== 7) { this.mark = trade; this.box(-L / 2 + j * sw + 0.1, tall + sign + 0.1, 0.52, 0.14, 1.35, 0.78, STEEL, P.LIGHT); this.mark = -1; } else if (b > 0.7 && !far) for (const q of [-0.3, 0.3]) { this.box(u + q * sw, tall + sign + 0.05, deep + 0.3, 0.025, 0.025, 0.6, DARK, 0, -0.15); this.box(u + q * sw, tall + sign + 0.02, deep + 0.58, 0.16, 0.09, 0.12, DARK); }
      if (far || shut) continue; const K: RGB[] = [C(0.45, 0.06, 0.04), C(0.05, 0.16, 0.38), C(0.10, 0.34, 0.16), C(0.52, 0.34, 0.08), C(0.42, 0.28, 0.15), C(0.55, 0.53, 0.48)], pick = (q: number) => K[Math.floor(fh(j * 5 + q, lotN + 3) * 5.99)], edge = u + e * (half - 0.5); // goods by the door
      if (kind === 1) for (let q = 0; q < 4; q++) for (let r = 0; r < 2; r++) { const x = u + (q - 1.5) * 0.66, y = 0.62 - r * 0.24, oo = 0.38 + r * 0.42; this.box(x, 0.14, oo, 0.6, y - 0.14, 0.4, WOOD, P.WOOD); this.box(x, y, oo, 0.62, 0.16, 0.42, WOOD, P.WOOD, 0.2); for (let t = 0; t < 6; t++) this.put('ball', x - 0.2 + (t % 3) * 0.2, y + 0.08, oo - 0.09 + Math.floor(t / 3) * 0.18, 0.17, 0.16, 0.17, [C(0.50, 0.04, 0.03), C(0.60, 0.30, 0.03), C(0.25, 0.42, 0.06), C(0.60, 0.50, 0.10)][(q + r) % 4]); }
      else if (kind === 0) { if (trade === 0 || trade === 22) { this.box(edge, 0.2, 0.46, 1.1, 0.72, 0.58, C(0.55, 0.57, 0.58)); this.box(edge, 0.14, 0.46, 1.0, 0.06, 0.5, DARK); this.box(edge, 0.44, 0.755, 1.08, 0.28, 0.01, pick(1)); this.box(edge, 0.92, 0.46, 1.12, 0.05, 0.6, STEEL); for (const q of [-0.27, 0.27]) { this.box(edge + q, 0.97, 0.46, 0.5, 0.02, 0.5, C(0.07, 0.10, 0.12)); this.box(edge + q, 0.985, 0.68, 0.2, 0.025, 0.03, WHITE); } }
        else { this.box(edge, 0.72, 0.5, 1.2, 0.04, 0.62, WOOD, P.WOOD); for (const q of [-0.55, 0.55]) for (const t of [0.24, 0.76]) this.box(edge + q, 0.14, t, 0.04, 0.58, 0.04, STEEL); for (let q = 0; q < 10; q++) { const t = fh(j * 11 + q, lotN + 51); this.box(edge - 0.48 + (q % 5) * 0.24, 0.76, 0.36 + Math.floor(q / 5) * 0.27, 0.2, 0.06 + 0.2 * t, 0.22, pick(q * 3 + 1)); } }
         for (let q = 0; q < 3; q++) this.box(u - e * (half - 0.3 - (q % 2) * 0.05), 0.14 + q * 0.3, 0.44, 0.46, 0.29, 0.36, fh(j * 3 + q, lotN + 9) < 0.5 ? C(0.40, 0.27, 0.15) : pick(q + 3)); }
      else if (kind === 3) { for (let q = 0; q < 2; q++) { this.put('pipe', edge - e * q * 0.45, 0.14, 0.5 + q * 0.2, 0.3, 0.44, 0.3, q ? C(0.05, 0.18, 0.44) : C(0.48, 0.04, 0.03)); } this.box(u - e * (half - 0.42), 0.14, 0.5, 0.7, 0.72, 0.5, STEEL); for (let q = 0; q < 3; q++) this.put('pipe', u - e * (half - 0.42), 0.86 + q * 0.14, 0.5, 0.56, 0.13, 0.56, C(0.45, 0.31, 0.17)); }
      else if (kind === 4) { const y = 1.5; this.box(edge, 0.14 + y, 0.6, 1.3, 0.03, 0.03, STEEL); for (const q of [-0.62, 0.62]) this.box(edge + q, 0.14, 0.6, 0.03, y, 0.03, STEEL); for (let q = 0; q < 8; q++) this.box(edge - 0.52 + q * 0.15, 0.78, 0.6, 0.05, 0.82 + 0.06 * (q % 3), 0.4, pick(q + 2)); }
      else if (kind === 5) { for (let q = 0; q < 3; q++) this.put('pipe', edge - e * q * 0.36, 0.14, 0.5, 0.32, 0.32 + 0.1 * q, 0.32, pick(q)); this.box(u - e * (half - 0.35), 0.14, 0.5, 0.6, 0.5, 0.45, C(0.50, 0.46, 0.38)); for (let q = 0; q < 4; q++) this.put('pipe', u - e * (half - 0.15 - q * 0.07), 0.14, 0.3, 0.03, 1.5 + 0.1 * q, 0.03, q % 2 ? WOOD : STEEL, 0, 0.1); }
      else { this.box(edge, 0.14, 0.62, 0.62, 1.0, 0.04, pick(3), P.PLAIN, 0.16); this.box(edge, 0.32, 0.66, 0.5, 0.64, 0.02, C(0.58, 0.57, 0.53), P.PLAIN, 0.16); this.put('pipe', u - e * half * 0.85, 0.14, 0.42, 0.36, 0.34, 0.36, C(0.30, 0.12, 0.07)); for (let q = 0; q < 6; q++) { const t = fh(j * 7 + q, lotN + 71), v = q * 1.05 + a * 6, m = q ? 0.15 : 0; this.put('ball', u - e * half * 0.85 + Math.cos(v) * m, 0.42 + (q ? 0.28 * t : 0.1), 0.42 + Math.sin(v) * m, 0.42, 0.44 + 0.16 * t, 0.42, C(0.045 + 0.03 * t, 0.12 + 0.07 * t, 0.03), P.LEAVES); } } }
  }
  /** in a yard: a water jar, washing, firewood, a three-wheeler, something green; over the gate tiles and lanterns */
  private yard(y: Yard) {
    this.w = new Wall(y.x, y.z, y.turn); const lot = y.lot, n = Math.floor(lot * 255.9), r = (k: number) => fh(k, n + 60), e = y.w / 2, top = y.tall; this.lot = n; this.box(-e, top, y.deep / 2, 0.4, 0.06, y.deep + 0.1, TILE); this.box(e, top, y.deep / 2, 0.4, 0.06, y.deep + 0.1, TILE);
    const g = y.gate, G = GATE / 2 + 0.35; for (const [a, b] of [[-e, g - G], [g + G, e]]) if (b - a > 0.3) this.box((a + b) / 2, top, y.deep, b - a, 0.06, 0.4, TILE); const k: RGB = C(0.27, 0.095, 0.06), l = GATE + 1.2; for (const q of [-1, 1]) for (let i = 0; i < 4; i++) { const u = g + ((i + 0.5) / 4 - 0.5) * l; if (q > 0) this.put('tiles', u, 3.505, y.deep + 0.8, l / 4, 1, 1, k, 0, 0.6); } this.box(g, 4.0, y.deep, l, 0.12, 0.2, TILE); this.box(g, 3.38, y.deep + 0.72, l - 0.1, 0.1, 0.06, WOOD);
    for (const q of [-1, 1]) { this.box(g + q * (GATE / 2 + 0.17), 0, y.deep + 0.52, 0.34, 0.42, 0.26, C(0.44, 0.43, 0.40)); if (r(1) < 0.55) this.put('ball', g + q * 0.95, 2.18, y.deep + 0.55, 0.36, 0.34, 0.36, RED, P.GLOW); } this.box(g, 0, y.deep + 0.6, GATE + 0.9, 0.07, 1.1, CEMENT);
    const far = g > 0 ? -1 : 1, x = far * (e - 0.55); // the corner away from the gate
    if (r(2) < 0.7) { this.put('ball', x, 0.02, 0.8, 0.86, 0.95, 0.86, C(0.17, 0.085, 0.05)); this.put('pipe', x, 0.78, 0.8, 0.62, 0.08, 0.62, C(0.12, 0.06, 0.04)); this.put('pipe', x, 0.85, 0.8, 0.7, 0.03, 0.7, WOOD); this.put('pipe', x - far * 0.62, 0, 0.35, 0.07, 1.1, 0.07, STEEL); this.put('pipe', x - far * 0.62, 0.02, 0.6, 0.46, 0.18, 0.46, C(0.48, 0.05, 0.05)); }
    if (r(3) < 0.55) { const z = y.deep - 0.55; for (let a = 0; a < 5; a++) for (let b = 0; b < 5 - (a > 2 ? 1 : 0); b++) this.put('pipe', far * (e - 0.35 - b * 0.17), 0.08 + a * 0.155, z + 0.35, 0.15, 0.75, 0.15, [WOOD, C(0.26, 0.17, 0.10), C(0.16, 0.10, 0.06)][(a + b) % 3], P.WOOD, -1.5708); this.box(far * (e - 0.7), 0.86, z, 1.0, 0.02, 0.9, C(0.08, 0.20, 0.38), P.SHEET, 0.06); }
    if (r(4) < 0.6) { const a = -far * (e - 0.5), b = far * (e - 1.6), z = y.deep * 0.5, m = (a + b) / 2, hl = Math.abs(a - b) / 2; if (hl > 1) { for (const u of [m - hl, m + hl]) this.put('pipe', u, 0, z, 0.06, 2.1, 0.06, STEEL); this.cloth(m, 2.0, z, hl, r(5)); } }
    if (r(6) < 0.4) { const u = -far * (e - 0.95), z = 1.9, body = [C(0.42, 0.04, 0.03), C(0.04, 0.16, 0.38), C(0.06, 0.28, 0.12)][Math.floor(r(7) * 2.99)]; this.box(u, 0.5, z - 0.3, 1.1, 0.06, 1.6, body); for (const q of [-0.54, 0.54]) this.box(u + q, 0.5, z - 0.3, 0.04, 0.42, 1.6, body); this.box(u, 0.5, z - 1.1, 1.1, 0.42, 0.04, body); this.box(u, 0.62, z + 0.72, 0.3, 0.14, 0.5, DARK); this.box(u, 0.3, z + 0.85, 0.22, 0.34, 0.9, body); this.box(u, 0.45, z + 1.3, 0.07, 0.65, 0.07, STEEL, 0, -0.25); this.box(u, 1.08, z + 1.14, 0.62, 0.04, 0.04, DARK); for (const [a, b] of [[-0.48, -0.6], [0.48, -0.6], [0, 1.45]]) this.put('pipe', u + a + 0.06, 0.28, z + b, 0.56, 0.12, 0.56, DARK, 0, 0, 1.5708); }
    if (r(8) < 0.5) { const u = -far * (e - 0.7), z = y.deep - 0.8; if (Math.abs(u - g) > 2.3) { this.box(u, 0, z, 1.1, 0.14, 1.2, C(0.13, 0.085, 0.05)); for (let i = 0; i < 9; i++) this.put('ball', u - 0.36 + (i % 3) * 0.36, 0.08, z - 0.38 + Math.floor(i / 3) * 0.38, 0.32, 0.24 + 0.12 * r(i + 9), 0.32, C(0.07, 0.21 + 0.1 * r(i + 20), 0.035), P.LEAVES); } }
    if (r(10) < 0.4) for (let i = 0; i < 7; i++) this.put('pipe', -far * 1.9 + (i - 3) * 0.09, 1.55 + 0.1 * (i % 2), 0.1, 0.07, 0.6, 0.07, r(11) < 0.6 ? C(0.60, 0.38, 0.05) : C(0.38, 0.03, 0.02)); // maize or peppers hung to dry
  }
}

/** a metre of the lower edge of a tiled roof: five round tiles with their ends closed, one unit is one metre */
function eaves() {
  const p: number[] = [], n = 5, r = 0.055, back = -0.42, seg = 4; for (let i = 0; i < n; i++) { const x = (i + 0.5) / n - 0.5, at = (k: number): [number, number] => { const a = Math.PI * (1 - k / seg); return [x + Math.cos(a) * r, Math.sin(a) * r]; }; for (let k = 0; k < seg; k++) { const [x0, y0] = at(k), [x1, y1] = at(k + 1); p.push(x0, y0, 0.03, x1, y1, back, x0, y0, back, x0, y0, 0.03, x1, y1, 0.03, x1, y1, back, x, -0.02, 0.03, x1, y1, 0.03, x0, y0, 0.03); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}

/** paint of the small parts; what a part is stands in the whole part of the red of its instance colour, its lot in that of the green */
function parts() {
  const m = std({ roughness: 0.75, side: THREE.DoubleSide }); m.fog = false; m.name = 'homes_closeup'; const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uNight = globalUniforms.uNight; sh.uniforms.tBlade = { value: blades() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vBig; varying vec3 vOwnN; varying vec2 vSort;').replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.rgb = fract(instanceColor.rgb); vSort = floor(instanceColor.rg);\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n vBig = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));\n#else\n vBig = vec3(1.0);\n#endif\n vAt = position; vOwnN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vAt; varying vec3 vBig; varying vec3 vOwnN; varying vec2 vSort; uniform float uNight; uniform sampler2D tBlade; vec3 glow_ = vec3(0.0); float glass_ = 0.0;
float bars(float x, float g, float w){ float a = max(fwidth(x), 1e-4), f = abs(fract(x / g + 0.5) - 0.5) * g; return mix(clamp((w * 0.5 - f) / a + 0.5, 0.0, 1.0), w / g, smoothstep(0.3, 0.8, a / g)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float kind = floor(vSort.x + 0.5), lot = floor(vSort.y + 0.5); vec3 n = abs(vOwnN), at = vAt * vBig; vec2 q = n.z > 0.5 ? at.xy : n.x > 0.5 ? at.zy : at.xz; vec3 c = diffuseColor.rgb;
  if (kind == 1.0) { float b = n.y > 0.5 ? max(bars(q.x, 0.12, 0.018), bars(q.y, 0.12, 0.018)) : max(bars(q.x, 0.115, 0.018), bars(q.y - vBig.y * 0.5, max(vBig.y * 0.33, 0.1), 0.026)); if (b < 0.34) discard; }
  else if (kind == 2.0) { c = mix(c, vec3(0.56, 0.54, 0.49), step(0.5, fract(at.x / 0.44))) * (0.75 + 0.35 * snowNoise(at.xz * 2.5 + lot)); }
  else if (kind == 3.0) { if (vOwnN.z > 0.5) { vec2 k = (at.xy - vec2(-0.13, vBig.y * 0.5)); float d = length(k), a = max(fwidth(d), 1e-4); c = mix(c, vec3(0.055) + 0.20 * bars(d, 0.035, 0.010), 1.0 - smoothstep(0.215, 0.215 + a, d)); c = mix(c, vec3(0.5), 1.0 - smoothstep(0.03, 0.03 + a, d)); if (at.x > 0.14) c *= 1.0 - 0.35 * bars(at.y, 0.035, 0.008); } else if (n.x > 0.5) c *= 1.0 - 0.4 * bars(at.y, 0.03, 0.012); c *= 0.8 + 0.25 * snowNoise(q * 6.0 + lot); c = mix(c, vec3(0.24, 0.13, 0.07), 0.5 * step(0.5, fract(lot * 0.37)) * (1.0 - smoothstep(0.0, 0.14, at.y)) * snowNoise(q * 14.0)); }
  else if (kind == 4.0) { float w = at.x / 0.13; c *= mix(0.80 + 0.35 * sin(w * 6.2832), 0.8, smoothstep(0.3, 0.8, fwidth(w))); c *= 0.75 + 0.4 * snowNoise(at.xz * 3.0 + lot); }
  else if (kind == 5.0) { if (n.x > 0.5) { float k = mod(lot, 16.0), row = floor(lot / 16.0); vec2 uv = vec2((vOwnN.x > 0.0 ? -at.z : at.z) / vBig.z + 0.5, at.y / vBig.y); c = texture2D(tBlade, (vec2(k, 1.0 - row) + clamp(uv, 0.02, 0.98)) / vec2(16.0, 2.0)).rgb * (0.8 + 0.2 * snowNoise(at.yz * 3.0 + lot)); glow_ = c * uNight * 0.9; } }
  else if (kind == 6.0) { float up = at.y; vec2 a = max(fwidth(q), vec2(1e-4)); if (up > 1.0 && n.y < 0.5) { float W = n.z > 0.5 ? vBig.x : vBig.z, fr = max(bars(q.x + W * 0.5, W / (n.z > 0.5 ? 4.0 : 2.0), 0.06), max(bars(up - 1.0, 9.0, 0.10), bars(up - vBig.y, 9.0, 0.14))); float drape = step(0.45, fract(lot * 0.173)) * step(0.5, fract(q.x / W * 2.0 + lot * 0.31)); vec3 g = mix(mix(vec3(0.03, 0.045, 0.055), vec3(0.13, 0.19, 0.23), (up - 1.0) / 1.8), vec3(0.32, 0.27, 0.21) * (0.8 + 0.2 * sin(q.x * 50.0)), drape * 0.8); glass_ = (1.0 - fr) * (1.0 - drape); c = mix(g, vec3(0.58), fr); glow_ = (1.0 - fr) * uNight * step(0.6, fract(lot * 0.291)) * vec3(1.0, 0.76, 0.46) * 0.6; } else c *= 0.85 + 0.25 * snowNoise(q * vec2(5.0, 0.7) + lot); }
  else if (kind == 7.0) { c *= 0.75 + 0.35 * cos(atan(vAt.x, vAt.z) * 12.0); glow_ = c * (0.15 + 1.6 * uNight); }
  else if (kind == 9.0) { vec2 v = vec2(atan(vAt.x, vAt.z) * 4.0 + lot, vAt.y * 15.0); float f = snowNoise(v * 1.9) * 0.6 + snowNoise(v * 4.3 + 9.0) * 0.4; if (f < 0.40) discard; c *= 0.35 + 1.5 * smoothstep(0.40, 0.75, f) * (0.5 + 0.6 * vAt.y); }
  else if (kind == 8.0) c *= 0.65 + 0.6 * snowNoise(vec2(at.x * 9.0 + at.z * 31.0, at.y * 22.0) + lot);
  else c *= 0.80 + 0.28 * snowNoise(q * 2.2 + lot) + 0.08 * (snowNoise(q * 17.0) - 0.5);
  diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, glass_);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow_;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (glass_ > 0.6) gl_FragColor.a = 0.25;'); };
  const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + '|homes_closeup'; return m;
}
/** the signs on edge, one for each trade: the colours of the sign over the shop, and never a name */
function blades() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle';
  BLADES.forEach(([t, ground, ink], i) => { const x = (i % 16) * 64, y = Math.floor(i / 16) * 128; g.fillStyle = ground; g.fillRect(x, y, 64, 128); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 2; g.strokeRect(x + 4, y + 4, 56, 120); g.font = 'bold 46px "Microsoft YaHei","PingFang SC","Noto Sans SC","SimHei",sans-serif'; g.fillText(t[0], x + 32, y + 36); g.fillText(t[1], x + 32, y + 92); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

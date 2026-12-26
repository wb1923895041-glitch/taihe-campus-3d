import * as THREE from 'three';
import { stairOf, type Cell, type Gap, type Plan } from './plan';
import { furnish, shapes, shelves, type Part } from './furn';
import { isSuite } from './suites';
import { sunGate } from '../core/roomlight';
import { COLOURED, suite, type Fabric } from './suitelook';
import { bendsOf, fitOf, unfitPoint, type Fit, type RoomSort } from './kit';

/* Floors, walls, ceilings, window reveals, doors and stairs of one storey, merged into one mesh per material (world coordinates).
   Every vertex also knows its place in the Blender room it stands for (aKit), so traced light and pictures fall where they belong. */
export type Surf = 'floor' | 'corridorFloor' | 'wall' | 'corridorWall' | 'ceiling' | 'door' | 'frame' | 'glass' | 'stair' | 'rail' | 'wc' | 'plain' | 'lamp' | 'mirror' | 'plate' | Fabric;
/** the vertices of one material, in arrays that double when full (plain lists cost most of the time a storey takes) */
class Buf {
  n = 0; cap = 0; pos = new Float32Array(0); nor = this.pos; uv = this.pos; kit = this.pos; lit = this.pos; turn = this.pos; col = this.pos;
  room(more: number) {
    if (this.n + more <= this.cap) return; this.cap = Math.max(512, this.cap * 2, this.n + more);
    const to = (a: Float32Array, w: number) => { const b = new Float32Array(this.cap * w); b.set(a.subarray(0, this.n * w)); return b as Float32Array<ArrayBuffer>; };
    this.pos = to(this.pos, 3); this.nor = to(this.nor, 3); this.uv = to(this.uv, 2); this.kit = to(this.kit, 3); this.lit = to(this.lit, 4); this.turn = to(this.turn, 2); this.col = to(this.col, 3);
  }
  /** light and turn of the room, colour */
  tail(i: number, lit: number[], cs: number, sn: number) { const l = i * 4, t = i * 2, c = i * 3; this.lit[l] = lit[0]; this.lit[l + 1] = lit[1]; this.lit[l + 2] = lit[2]; this.lit[l + 3] = lit[3]; this.turn[t] = cs; this.turn[t + 1] = sn; this.col[c] = _c.r; this.col[c + 1] = _c.g; this.col[c + 2] = _c.b; }
}
/** emptied ones, to be filled again: growing from nothing took a seventh of the time of a house */
const spare: Buf[] = [], of = new WeakMap<THREE.BufferGeometry, Buf>(); let kept = 0;
/** what `build` returned has been copied: its arrays may be written over (30 MB of them are kept at most) */
export function spent(list: THREE.BufferGeometry[]) { for (const g of list) { const b = of.get(g); if (b) { of.delete(g); again(b); } } }
const again = (b: Buf) => { if (kept + b.cap < 4e5) { kept += b.cap; spare.push(b); } };
/** colours worked out once: reading one from its hex number goes through the colour spaces every time */
const tones = new Map<number, THREE.Color>(), tone = (hex: number) => { let c = tones.get(hex); if (!c) { c = new THREE.Color().setHex(hex); if (tones.size < 5000) tones.set(hex, c); } _c.r = c.r; _c.g = c.g; _c.b = c.b; };
type P3 = [number, number, number];
type SideId = 'W' | 'C' | 'A' | 'B';
export const KIT = { class: { x: 0, L: 10 }, lab: { x: 20.48, L: 12 }, office: { x: 32.72, L: 8 } } as Record<string, { x: number; L: number }>;
const HALF = 0.1, _v = new THREE.Vector3(), _k = new THREE.Vector3(), _c = new THREE.Color();
export const isWay = (c: Cell) => c.kind === 'corr' || c.kind === 'hall' || c.kind === 'stair' || c.kind === 'gallery';
const outer = (c: Cell, g: Gap, s: SideId) => !!(g as any).outer || 'door' in g || g.k === 'win' || (c.hull.use === 'wing' && c.kind === 'class' && s === 'C');
/** how far an opening reaches from the inner lining to the window frame, or through the wall */
const deep = (c: Cell, g: Gap, s: SideId) => !outer(c, g, s) ? HALF : g.k === 'win' ? (c.hull.id === 'wing' || c.hull.use === 'main' || c.hull.id === 'south' || c.hull.id === 'kejiE' ? 0.12 : 0.1) : c.hull.t + 0.04;

export class Shell {
  private map = new Map<Surf, Buf>(); private c!: Cell; private cs = 1; private sn = 0; private lit: number[] = [1, 1, 1, 0];
  plates: { name: string; at: THREE.Matrix4; w: number; h: number }[] = [];
  /** printed things on the walls (boards.ts) */
  prints: { name: string; at: THREE.Matrix4; w: number; h: number }[] = [];
  /** the same from the sheet in suitelook.ts */
  cards: { name: string; at: THREE.Matrix4; w: number; h: number }[] = [];
  /** light worked out corner by corner (rooms of suites.ts): day, sun and lamps at a point for a face looking along n */
  shade: ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => number[]) | null = null;
  constructor(private plan: Plan) {}

  private fit: Fit | null = null; private bend: number[] = [];
  private kit(p: P3): P3 { if (!this.fit) return p; const v = unfitPoint(this.c.kind as RoomSort, this.fit, _k.set(...p)); return [v.x, v.y, v.z]; } // the same place in the Blender room
  private vert(b: Buf, p: P3, n: P3, u: number, v: number, col: number) {
    b.room(1); const i = b.n++, o = i * 3, k = this.kit(p); _v.set(p[0], p[1], p[2]).applyMatrix4(this.c.m); b.pos[o] = _v.x; b.pos[o + 1] = _v.y; b.pos[o + 2] = _v.z; _v.set(n[0], n[1], n[2]).transformDirection(this.c.m); b.nor[o] = _v.x; b.nor[o + 1] = _v.y; b.nor[o + 2] = _v.z;
    b.uv[i * 2] = u; b.uv[i * 2 + 1] = v; b.kit[o] = k[0]; b.kit[o + 1] = k[1]; b.kit[o + 2] = k[2]; tone(col); b.tail(i, this.shade?.(p[0], p[1], p[2], n[0], n[1], n[2]) ?? this.lit, this.cs, this.sn);
  }
  private buf(s: Surf) { let b = this.map.get(s); if (!b) { b = spare.pop(); if (b) kept -= b.cap; else b = new Buf(); b.n = 0; this.map.set(s, b); } return b; }
  /** a flat four-sided piece; the winding follows the wanted normal */
  quad(s: Surf, a: P3, b: P3, c: P3, d: P3, n: P3, col = 0xffffff) {
    const o = this.buf(s), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], f = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] > 0;
    const uv = (p: P3): [number, number] => Math.abs(n[1]) > 0.6 ? [p[0], -p[2]] : Math.abs(n[0]) > Math.abs(n[2]) ? [p[2], p[1]] : [p[0], p[1]];
    for (const p of f ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) this.vert(o, p, n, ...uv(p), col);
  }
  box(s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col = 0xffffff, skip = '') {
    const q = (n: P3, a: P3, b: P3, c: P3, d: P3) => this.quad(s, a, b, c, d, n, col);
    if (!skip.includes('x')) q([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); if (!skip.includes('X')) q([1, 0, 0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
    if (!skip.includes('y') && y0 > 0.02) q([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); if (!skip.includes('Y')) q([0, 1, 0], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('z')) q([0, 0, -1], [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]); if (!skip.includes('Z')) q([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  }
  /** many small unit shapes of plain furniture: the same as geo(), with the matrices worked out once for each */
  parts(list: Part[], s: Surf = 'plain', all: Record<string, THREE.BufferGeometry> = shapes()) {
    const o = this.buf(s), M = new THREE.Matrix4(), W = new THREE.Matrix4(), N = new THREE.Matrix3(), R = new THREE.Vector3(), I = new THREE.Matrix3();
    for (const [k, x, y, z, a, b, d, ry, col] of list) {
      const g = all[k], P = g.attributes.position.array, Q = g.attributes.normal.array, U = g.attributes.uv.array, c = P.length / 3; o.room(c); const real = !!this.shade && COLOURED.has(s) && s !== 'glow' && (k as string) !== 'rod'; M.makeRotationY(ry).scale(_v.set(a, b, d)).setPosition(x, y, z); const m = M.elements, w = W.multiplyMatrices(this.c.m, M).elements, n = N.getNormalMatrix(W).elements; I.getNormalMatrix(M); tone(col);
      for (let j = 0; j < c; j++) {
        const i = o.n++, t = i * 3, px = P[j * 3], py = P[j * 3 + 1], pz = P[j * 3 + 2], qx = Q[j * 3], qy = Q[j * 3 + 1], qz = Q[j * 3 + 2], nx = n[0] * qx + n[3] * qy + n[6] * qz, ny = n[1] * qx + n[4] * qy + n[7] * qz, nz = n[2] * qx + n[5] * qy + n[8] * qz, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        o.pos[t] = w[0] * px + w[4] * py + w[8] * pz + w[12]; o.pos[t + 1] = w[1] * px + w[5] * py + w[9] * pz + w[13]; o.pos[t + 2] = w[2] * px + w[6] * py + w[10] * pz + w[14]; o.nor[t] = nx * l; o.nor[t + 1] = ny * l; o.nor[t + 2] = nz * l; o.uv[i * 2] = U[j * 2]; o.uv[i * 2 + 1] = U[j * 2 + 1];
        if (real) { const f = (j - j % 3) * 3, sum = (e: number) => Math.abs(Q[f + e] + Q[f + e + 3] + Q[f + e + 6]), u = sum(0), v = sum(1), e = sum(2), X = px * a, Y = py * b, Z = pz * d; o.uv[i * 2] = v > u && v > e || e >= u ? X : Z; o.uv[i * 2 + 1] = v > u && v > e ? Z : Y; } // woven cloth and grain in their true size
        o.kit[t] = m[0] * px + m[4] * py + m[8] * pz + m[12]; o.kit[t + 1] = m[1] * px + m[5] * py + m[9] * pz + m[13]; o.kit[t + 2] = m[2] * px + m[6] * py + m[10] * pz + m[14]; if (this.shade) R.set(qx, qy, qz).applyMatrix3(I).normalize(); o.tail(i, this.shade?.(o.kit[t], o.kit[t + 1], o.kit[t + 2], R.x, R.y, R.z) ?? this.lit, this.cs, this.sn);
      }
    }
  }
  geo(s: Surf, g: THREE.BufferGeometry, m: THREE.Matrix4, col = 0xffffff) {
    const o = this.buf(s), q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal, u = q.attributes.uv, a = new THREE.Vector3(), b = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).applyMatrix4(m); b.fromBufferAttribute(n, i).applyNormalMatrix(nm); this.vert(o, [a.x, a.y, a.z], [b.x, b.y, b.z], u.getX(i), u.getY(i), col); }
  }

  /** a point on a wall: s along it, y up, out = away from the room */
  private pt(w: SideId, s: number, y: number, out = 0): P3 { const c = this.c; return w === 'W' ? [s, y, out] : w === 'C' ? [s, y, -c.D - out] : w === 'A' ? [-out, y, s] : [c.L + out, y, s]; }
  private nrm(w: SideId): P3 { return w === 'W' ? [0, 0, -1] : w === 'C' ? [0, 0, 1] : w === 'A' ? [1, 0, 0] : [-1, 0, 0]; }
  private bar(s: Surf, w: SideId, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, col = 0xffffff) { const a = this.pt(w, s0, y0, o0), b = this.pt(w, s1, y1, o1); this.box(s, Math.min(a[0], b[0]), y0, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y1, Math.max(a[2], b[2]), col); }

  wall(w: SideId, y0: number, y1: number, s: Surf) {
    const c = this.c, along = w === 'W' || w === 'C', lo = along ? 0 : -c.D, hi = along ? c.L : 0, n = this.nrm(w), gaps = c.gaps[w], uniq = (l: number[], a: number, b: number) => [...new Set(l.filter(v => v > a + 0.004 && v < b - 0.004).map(v => +v.toFixed(4)))].sort((p, q) => p - q);
    const cut: number[] = []; if (KIT[c.kind]) { if (along) cut.push(...this.bend); } if (this.shade) for (let v = lo + 1.2; v < hi - 0.4; v += 1.2) cut.push(v);
    const X = [lo, ...uniq([...gaps.flatMap(g => [g.a, g.b]), ...cut], lo, hi), hi], Y = [y0, ...uniq([...gaps.flatMap(g => [g.y0, g.y1]), ...(KIT[c.kind] ? [2.3] : []), ...(this.shade ? [0.5, 1.4, 2.5, 4, 5.5] : [])], y0, y1), y1];
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) { const mx = (X[i] + X[i + 1]) / 2, my = (Y[j] + Y[j + 1]) / 2; if (gaps.some(g => mx > g.a && mx < g.b && my > g.y0 && my < g.y1)) continue; this.quad(s, this.pt(w, X[i], Y[j]), this.pt(w, X[i + 1], Y[j]), this.pt(w, X[i + 1], Y[j + 1]), this.pt(w, X[i], Y[j + 1]), n); }
    // skirting
    if (y0 < 0.01 && s !== 'wc' && !(c.kind === 'stair' && c.f > 0 && w === 'W')) { const end = c.kind === 'stair' && !along ? stairOf(this.plan, c).foot : hi; let p = lo; for (const g of [...gaps.filter(g => g.y0 < 0.1).sort((a, b) => a.a - b.a), { a: end, b: end }]) { if (g.a - 0.07 > p) this.bar('stair', w, p, g.a - 0.07, 0, 0.1, 0, -0.012); p = Math.max(p, g.b + 0.07); } }
    for (const g of gaps) {
      const d = deep(c, g, w), up = Math.min(g.y1, y1), dn = Math.max(g.y0, y0), side = (at: number, dir: number) => this.quad(s, this.pt(w, at, dn), this.pt(w, at, dn, d), this.pt(w, at, up, d), this.pt(w, at, up), along ? [dir, 0, 0] : [0, 0, dir]);
      side(g.a, 1); side(g.b, -1); if (g.y1 < y1) this.quad(s, this.pt(w, g.a, up), this.pt(w, g.b, up), this.pt(w, g.b, up, d), this.pt(w, g.a, up, d), [0, -1, 0]);
      this.quad(g.y0 > 0.03 ? 'stair' : 'corridorFloor', this.pt(w, g.a, dn), this.pt(w, g.b, dn), this.pt(w, g.b, dn, d), this.pt(w, g.a, dn, d), [0, 1, 0]);
      if (g.k === 'win') { this.bar('stair', w, g.a - 0.05, g.b + 0.05, dn - 0.03, dn + 0.012, d - 0.03, -0.035); this.quad('glass', this.pt(w, g.a, dn, d + 0.03), this.pt(w, g.b, dn, d + 0.03), this.pt(w, g.b, up, d + 0.03), this.pt(w, g.a, up, d + 0.03), n); }
      const room = !isWay(c);
      if (g.k === 'pane' && room && c.kind !== 'galley') { // a sliding window toward the corridor
        const m = (g.a + g.b) / 2, f = (a: number, b: number, y: number, z: number) => this.bar('frame', w, a, b, y, z, HALF - 0.03, HALF + 0.03);
        f(g.a, g.b, g.y0, g.y0 + 0.05); f(g.a, g.b, g.y1 - 0.05, g.y1); f(g.a, g.a + 0.05, g.y0, g.y1); f(g.b - 0.05, g.b, g.y0, g.y1); f(m - 0.03, m + 0.03, g.y0, g.y1);
        this.quad('glass', this.pt(w, g.a, g.y0, HALF), this.pt(w, g.b, g.y0, HALF), this.pt(w, g.b, g.y1, HALF), this.pt(w, g.a, g.y1, HALF), n);
      }
      const leaf = g.k === 'door' ? room || (c.kind === 'hall' && false) : g.k === 'open' && (c.kind === 'class' || c.hull.id === 'mainN');
      if (g.k === 'door' || leaf) { const t = 0.06; for (const [a, b, y, z] of [[g.a - t, g.a, 0, g.y1 + t], [g.b, g.b + t, 0, g.y1 + t], [g.a, g.b, g.y1, g.y1 + t]]) this.bar('door', w, a, b, y, z, 0.0, -0.022); }
      if (leaf) { // the leaf stands open against the nearer side
        const near = g.a - lo < hi - g.b, h0 = near ? g.a + 0.01 : g.b - 0.05, h1 = h0 + 0.04, len = g.b - g.a - 0.03, top = g.y1 - 0.02;
        this.bar('door', w, h0, h1, 0.012, top, -0.03, -0.03 - len); for (const e of [h0 - 0.025, h1]) this.bar('rail', w, e, e + 0.025, 1.0, 1.05, -len + 0.07, -len - 0.02);
      }
      if (room && w !== 'A' && w !== 'B' && g.k === 'door' && c.board && g === gaps.find(q => q.k === 'door')) { const m = new THREE.Matrix4().makeRotationY(w === 'C' ? Math.PI : 0).setPosition(...this.pt(w, (g.a + g.b) / 2, 2.39, 2 * HALF + 0.022)); this.plates.push({ name: c.board, at: c.m.clone().multiply(m), w: 0.56, h: 0.2 }); }
    }
  }

  private flat(s: Surf, y: number, up: boolean, z0: number, z1: number) {
    const c = this.c, X = [0, ...this.bend, c.L]; for (let i = 0; i < X.length - 1; i++) this.quad(s, [X[i], y, z0], [X[i + 1], y, z0], [X[i + 1], y, z1], [X[i], y, z1], [0, up ? 1 : -1, 0]);
  }

  private stairs() {
    const c = this.c, s = stairOf(this.plan, c), { foot, land, mid, gap, rise } = s, L = c.L; if (rise > 0) {
      const n = Math.max(6, Math.round(rise / 2 / 0.158)), rh = rise / 2 / n, tr = (land - foot) / (n - 1), th = 0.16;
      for (const [x0, x1, y, z, dir] of [[0, mid - gap, 0, foot, 1], [mid + gap, L, rise / 2, land, -1]]) {
        for (let i = 0; i < n; i++) { const za = z + dir * i * tr, zb = za + dir * tr, yy = y + (i + 1) * rh; this.quad('stair', [x0, yy - rh, za], [x1, yy - rh, za], [x1, yy, za], [x0, yy, za], [0, 0, -dir]); if (i < n - 1) { this.quad('stair', [x0, yy, za], [x1, yy, za], [x1, yy, zb], [x0, yy, zb], [0, 1, 0]); this.box('rail', x0 + 0.05, yy, Math.min(za + dir * 0.03, za + dir * 0.06), x1 - 0.05, yy + 0.003, Math.max(za + dir * 0.03, za + dir * 0.06), 0xffffff, 'xXzZ'); }
          for (const [x, nx] of [[x0, -1], [x1, 1]]) if (Math.abs(x - mid) < 0.2 && i < n - 1) this.quad('stair', [x, yy - rh - th, za], [x, yy - rh - th + rh, zb], [x, yy, zb], [x, yy, za], [nx, 0, 0]); }
        const e = z + dir * (n - 1) * tr; this.quad('ceiling', [x0, y - th, z], [x1, y - th, z], [x1, y + (n - 1) * rh - th + 0.02, e], [x0, y + (n - 1) * rh - th + 0.02, e], [0, -1, 0]);
        // balustrade on the open side
        const x = dir > 0 ? x1 - 0.05 : x0 + 0.05; for (let i = 0; i < n - 1; i++) { const zz = z + dir * (i + 0.5) * tr, yy = y + (i + 1) * rh; this.box('rail', x - 0.01, yy, zz - 0.01, x + 0.01, yy + 0.92, zz + 0.01); }
        const a = new THREE.Vector3(x, y + rh + 0.92, z), b = new THREE.Vector3(x, y + n * rh + 0.92, z + dir * (n - 1) * tr), len = a.distanceTo(b); this.geo('door', new THREE.BoxGeometry(0.06, 0.05, len + 0.1), new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5)));
      }
      const y = rise / 2; this.quad('stair', [0, y, land], [L, y, land], [L, y, 0], [0, y, 0], [0, 1, 0]); this.quad('ceiling', [0, y - 0.16, land], [L, y - 0.16, land], [L, y - 0.16, 0], [0, y - 0.16, 0], [0, -1, 0]); this.quad('stair', [0, y - 0.16, land], [L, y - 0.16, land], [L, y, land], [0, y, land], [0, 0, -1]);
      if (c.f === 0) this.quad('corridorWall', [mid, 0, foot], [L, 0, foot], [L, c.H, foot], [mid, c.H, foot], [0, 0, -1]); // the space under the upper flight is closed off
    }
    if (c.f > 0) { const x1 = rise > 0 ? 0 : mid; if (x1) { for (let x = 0.08; x < x1; x += 0.13) this.box('rail', x - 0.01, 0, foot + 0.02, x + 0.01, 1.02, foot + 0.04); this.box('door', 0, 1.02, foot, x1 + 0.05, 1.07, foot + 0.06); } }
  }

  private print(name: string, w: SideId, s: number, y: number, pw: number, ph: number, out = 0.012, deepBox = 0) {
    if (deepBox) this.bar('plain', w, s - pw / 2 - 0.012, s + pw / 2 + 0.012, y - ph / 2 - 0.012, y + ph / 2 + 0.012, 0, -deepBox, 0x8f9596);
    const m = new THREE.Matrix4().makeRotationY({ C: 0, W: Math.PI, A: Math.PI / 2, B: -Math.PI / 2 }[w]).setPosition(...this.pt(w, s, y, -(deepBox || out) - 0.004)); this.prints.push({ name, at: this.c.m.clone().multiply(m), w: pw, h: ph });
  }
  /** what hangs on the walls and ceilings of the ways through the house */
  private dress() {
    const c = this.c, st = c.kind === 'stair', F = 'F' + Math.min(6, c.f + 1);
    if (st) { this.print(F, 'A', -c.D + 0.75, 1.75, 0.34, 0.34); if (c.L > 2.4) this.print('slow', 'A', -c.D + 1.9 + 0.75, 1.75, 1.3, 0.152); if (c.rise > 0 && c.gaps.W.every(g => g.y1 < c.rise / 2 + 0.9 || g.y0 > c.rise / 2 + 2.2 || g.a > 1.3)) this.print('q' + (c.f + 1) % 4, 'W', 0.7, c.rise / 2 + 1.6, 0.5, 0.69, 0, 0.022); this.bar('plain', 'A', -c.D + 1.35, -c.D + 1.65, 2.34, 2.42, 0, -0.07, 0xe8eae6); for (const e of [-1, 1]) this.bar('lamp', 'A', -c.D + 1.5 + e * 0.1 - 0.035, -c.D + 1.5 + e * 0.1 + 0.035, 2.42, 2.49, -0.02, -0.07); return; }
    if (c.kind === 'hall') this.hall(); if (c.hull.id === 'mainS' && c.kind === 'hall') { this.grand(); this.passage(); }
    if (c.L < 3 || c.D < 1.6 || c.L < c.D) return;
    // free stretches of wall at eye height
    const free = (w: 'W' | 'C') => { const g = c.gaps[w].filter(q => q.y1 > 0.7 && q.y0 < 2.2).sort((a, b) => a.a - b.a), r: [number, number][] = []; let p = 0.12; for (const q of [...g, { a: c.L - 0.12, b: c.L }]) { if (q.a - p > 0.6) r.push([p, q.a]); p = Math.max(p, q.b); } return r; };
    let i = 30 + Math.round(c.x0 / 7) + c.f, hyd = 0, big = 0; const every = Math.max(1, Math.round(c.L / 30));
    for (const w of ['C', 'W'] as const) for (const [a, b] of free(w)) { const len = b - a - 0.24, m = (a + b) / 2;
      if (len > 2.7 && big < 2) { big++; const k = i++ % 3; if (k === 0) this.print('notice', w, m, 1.55, 2.4, 1.2, 0, 0.045); else this.print(k === 1 ? 'motto' : 'study', w, m, 1.95, 2.1, 0.525, 0, 0.03); }
      else if (len > 2.7) { this.print('q' + (i++ % 4), w, m, 1.72, 0.55, 0.756, 0, 0.022); }
      else if (hyd < every && len > 0.8 && a > hyd * 30) { hyd++; this.print('hydrant', w, m, 0.95, 0.6, 0.75, 0, 0.06); }
      else if (len > 0.66) { const k = i++; if (k % 5 === 4) this.print('evac', w, m, 1.6, 0.6, 0.42, 0, 0.015); else this.print('q' + k % 4, w, m, 1.72, 0.48, 0.66, 0, 0.022); }
    }
    // cable trunking, emergency lights, a camera dome, smoke heads
    this.bar('plain', 'C', 0.05, c.L - 0.05, c.H - 0.2, c.H - 0.14, 0, -0.06, 0xe3e5e1); const clear = (x: number, w: 'C' | 'W') => c.gaps[w].every(g => g.y1 < 2.5 || x < g.a - 0.25 || x > g.b + 0.25);
    for (let x = 5; x < c.L - 1; x += 11) if (clear(x, 'C') && c.H > 2.9) { this.bar('plain', 'C', x - 0.15, x + 0.15, 2.56, 2.64, 0, -0.07, 0xe8eae6); for (const e of [-1, 1]) this.bar('lamp', 'C', x + e * 0.1 - 0.035, x + e * 0.1 + 0.035, 2.64, 2.71, -0.02, -0.07); }
    const z = -c.D / 2, disc = (x: number, r: number, h: number, col: number) => this.geo('plain', new THREE.CylinderGeometry(r, r * 0.8, h, 14), new THREE.Matrix4().makeTranslation(x, c.H - h / 2, z), col); for (let x = 2.4; x < c.L - 1; x += 7) disc(x + 0.9, 0.05, 0.045, 0xeeeeea); disc(c.L * 0.5 + 1.2, 0.07, 0.05, 0xe8eae6); this.geo('plain', new THREE.SphereGeometry(0.055, 14, 8), new THREE.Matrix4().makeTranslation(c.L * 0.5 + 1.2, c.H - 0.05, z), 0x16181a);
    // the sign over the way out, seen from both sides
    if (c.H > 2.9) for (const x of c.L > 14 ? [2.0, c.L - 2.0] : [c.L / 2]) { const y = 2.62; for (const e of [-0.2, 0.2]) this.box('rail', x - 0.006, y + 0.09, z + e - 0.006, x + 0.006, c.H, z + e + 0.006); this.box('plain', x - 0.018, y - 0.095, z - 0.27, x + 0.018, y + 0.095, z + 0.27, 0xdadedc); for (const e of [-1, 1]) this.prints.push({ name: 'exit', at: c.m.clone().multiply(new THREE.Matrix4().makeRotationY(e * Math.PI / 2).setPosition(x + e * 0.021, y, z)), w: 0.52, h: 0.18 }); }
  }

  /** stretches of a wall with nothing in them between knee and head height */
  private free(w: SideId) { const c = this.c, along = w === 'W' || w === 'C', lo = along ? 0 : -c.D, hi = along ? c.L : 0, r: [number, number][] = []; let p = lo + 0.12; for (const q of [...c.gaps[w].filter(q => q.y1 > 0.7 && q.y0 < 2.2).sort((a, b) => a.a - b.a), { a: hi - 0.12, b: hi }]) { if (q.a - p > 0.6) r.push([p, q.a]); p = Math.max(p, q.b); } return r; }
  /** entrance and link halls: boards on the free walls, the big ones first */
  private hall() {
    const c = this.c, big = ['honour', 'notice', 'times', 'rules'], size: Record<string, [number, number]> = { honour: [2.6, 1.3], notice: [2.4, 1.2], times: [1.15, 0.9], rules: [0.95, 0.95] }; if (c.L < 2.4 || c.D < 2.4) return; let left = c.L * c.D > 60 ? [...big] : big.slice(c.f % 2, c.f % 2 + 2), q = c.f;
    const walls = (c.L > c.D ? ['W', 'C'] as SideId[] : ['W', 'A', 'B', 'C'] as SideId[]); if (c.L > c.D) return; // along a long hall dress() hangs them
    for (const w of walls) for (const [a, b] of this.free(w)) { const len = b - a - 0.3, n = left.find(k => size[k][0] < len); if (n) { left = left.filter(k => k !== n); this.print(n, w, (a + b) / 2, 1.55, ...size[n], 0, 0.045); } else if (len > 0.8 && len < 3.2) this.print('q' + (q++ % 4), w, (a + b) / 2, 1.7, 0.55, 0.756, 0, 0.022); }
  }
  /** the entrance hall of the 教学楼: a dark border and a square of light stone in the floor, boards on stands, beams with shallow fields between them */
  private grand() {
    const { L, D, H } = this.c, y = 0.004, slab = (x0: number, z0: number, x1: number, z1: number, col: number, h = y) => this.quad('plain', [x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], [0, 1, 0], col), t = 0.3, a = 0.45;
    for (const [x0, z0, x1, z1] of [[a, -a - t, L - a, -a], [a, -D + a, L - a, -D + a + t], [a, -D + a + t, a + t, -a - t], [L - a - t, -D + a + t, L - a, -a - t]]) slab(x0, z0, x1, z1, 0x4b4744);
    const cx = L / 2, cz = -D * 0.47; for (const [r, k, col] of [[1.15, 0, 0x4b4744], [1.03, 1, 0xa9a196], [0.6, 2, 0x7c3d33], [0.52, 3, 0xb9b1a4]]) { const h = y + 0.001 * k, q = r * (k > 1 ? 1 : 1.0); if (k < 2) slab(cx - q, cz - q, cx + q, cz + q, col, h); else this.quad('plain', [cx - q * 1.6, h, cz], [cx, h, cz + q * 1.6], [cx + q * 1.6, h, cz], [cx, h, cz - q * 1.6], [0, 1, 0], col); }
    for (const x of [L / 3, L * 2 / 3]) this.box('ceiling', x - 0.15, H - 0.26, -D, x + 0.15, H, 0, 0xffffff, 'YzZ'); for (const z of [-D / 3, -D * 2 / 3]) this.box('ceiling', 0, H - 0.2, z - 0.12, L, H, z + 0.12, 0xffffff, 'YxX');
    for (const [q, n] of [[-D * 0.34, 'honour'], [-D * 0.6, 'notice']] as [number, string][]) for (const e of [-1, 1]) this.card(e > 0 ? n : 'study', L / 2, 1.3, q + e * 0.024, e > 0 ? 0 : Math.PI, 1.8, e > 0 ? 0.9 : 0.45);
  }
  /** The passage under the 教学楼, lined with the things rooms are made of: outside materials show no more light than paint by day. Its own frame: x east, z south, 12 by 3.8 m. */
  private passage() {
    const keep = [this.c, this.cs, this.sn, this.lit, this.fit] as const, L = 11.86, D = 3.8, H = 2.61, U = 0.665; this.c = { ...this.c, L, D, H, m: new THREE.Matrix4().makeTranslation(328.07 - 215, U, 299.2 - 330) }; this.cs = 1; this.sn = 0; this.lit = [3, 1.4, 5, 2]; this.fit = null;
    const q = (s: Surf, x0: number, x1: number, y: number, up: boolean, z0 = -D + 0.03, z1 = -0.03) => this.quad(s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, up ? 1 : -1, 0]); q('corridorFloor', 0, L, 0, true); q('ceiling', 0, L, H, false);
    let sd = 5; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647), mid = L / 2, rows = 4, rh = H / rows;
    for (const [z, n, doors] of [[-0.03, -1, [[mid - 1.2, mid + 1.2, 2.45]]], [-D + 0.03, 1, [[mid - 3.45, mid - 2.35, 2.2], [mid + 2.35, mid + 3.45, 2.2]]]] as [number, number, number[][]][]) {
      const put = (x0: number, y0: number, x1: number, y1: number, col: number, o = 0) => { if (x1 - x0 > 0.004 && y1 - y0 > 0.004) this.quad('plain', [x0, y0, z + n * o], [x1, y0, z + n * o], [x1, y1, z + n * o], [x0, y1, z + n * o], [0, 0, n], col); };
      for (let r = 0; r < rows; r++) for (let x = -(r % 2) * 0.6; x < L; x += 1.2) { const v = 0.93 + rnd() * 0.12, col = new THREE.Color(0xb3aa9b).multiplyScalar(v * v).getHex(), a = Math.max(0, x), b = Math.min(L, x + 1.2), y0 = r * rh, y1 = y0 + rh; // one stone, cut where a door stands
        const parts = (a: number, b: number, l: number[][]): void => { const d = l.find(d => d[0] < b && d[1] > a && d[2] > y0); if (!d) { put(a, y0, b, y1, 0x6d665c); put(a + (a === x ? 0.01 : 0), y0 + 0.01, b - (b === x + 1.2 ? 0.01 : 0), y1 - 0.01, col, 0.002); return; } if (a < d[0]) parts(a, d[0], l); if (b > d[1]) parts(d[1], b, l); if (y1 > d[2]) { put(Math.max(a, d[0]), d[2], Math.min(b, d[1]), y1, col, 0.002); } }; parts(a, b, doors); }
      for (const d of doors) for (const [a, b, y, t] of [[d[0] - 0.09, d[0], 0, d[2] + 0.09], [d[1], d[1] + 0.09, 0, d[2] + 0.09], [d[0], d[1], d[2], d[2] + 0.09]]) this.box('plain', a, y, Math.min(z, z + n * 0.03), b, t, Math.max(z, z + n * 0.03), 0x5d564e);
    }
    this.print('motto', 'C', mid, 1.75, 2.1, 0.525, 0, 0.05); this.print('slow', 'W', mid - 3.4, 1.75, 1.9, 0.223, 0, 0.04); this.print('evac', 'W', mid + 3.2, 1.55, 0.75, 0.53, 0, 0.04);
    for (let i = 0; i < 4; i++) { const x = (i + 0.5) * L / 4; this.box('frame', x - 0.6, H - 0.05, -D / 2 - 0.15, x + 0.6, H, -D / 2 + 0.15, 0xffffff, 'Y'); this.box('lamp', x - 0.57, H - 0.056, -D / 2 - 0.12, x + 0.57, H - 0.05, -D / 2 + 0.12, 0xffffff, 'Y'); }
    [this.c, this.cs, this.sn, this.lit, this.fit] = keep as any;
  }
  /** a printed card anywhere in the room, facing +z turned by ry */
  private card(name: string, x: number, y: number, z: number, ry: number, w: number, h: number) { this.prints.push({ name, at: this.c.m.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)), w, h }); }
  /** what hangs in the rooms without a Blender kit */
  private pinned() {
    const c = this.c, k = c.kind, put = (n: string, w: number, h: number, y: number, sides: SideId[]) => { for (const s of sides) for (const [a, b] of this.free(s)) if (b - a > w + 0.3) { this.print(n, s, (a + b) / 2, y, w, h, 0, 0.022); return s; } return null; };
    if (k === 'meeting') { if (!c.gaps.A.length) this.print('white', 'A', -c.D / 2, 1.55, 2.2, 1.1, 0, 0.044); put('q' + Math.abs(c.f + Math.round(c.x0)) % 4, 0.55, 0.756, 1.7, ['B', 'C']); }
    else if (k === 'strip') { const s = put('times', 1.0, 0.78, 1.6, ['A', 'B']); put('q' + Math.abs(c.f + Math.round(c.x0)) % 4, 0.5, 0.69, 1.7, s === 'A' ? ['B'] : ['A']); }
    else if (k === 'dorm') put('rules', 0.6, 0.6, 1.6, ['A', 'B', 'C']);
    else if (k === 'art') { for (const s of ['A', 'B'] as SideId[]) if (!c.gaps[s].length) for (let i = 0, z = -c.D + 1.2; z < -0.7; z += 1.05, i++) this.print('q' + (i + (s === 'A' ? 0 : 2)) % 4, s, z, 1.75, 0.62, 0.853, 0.01); }
    else if (k === 'read') { for (const [x, z, ry, w] of shelves(c)) for (let l = 0; l < 2; l++) this.card('books', x, 0.52 + l * 0.78, z, ry, w, 0.7); put('slow', 1.6, 0.188, 2.5, ['A', 'B']); }
  }

  *add(c: Cell): Generator<void> {
    this.c = c; this.fit = KIT[c.kind] ? fitOf(c.kind as RoomSort, c.L, c.D, c.H) : null; this.bend = this.fit ? bendsOf(c.kind as RoomSort, this.fit).x : []; const e = c.m.elements; this.cs = e[0]; this.sn = -e[2]; const way = isWay(c); this.lit = [...c.light, isSuite(c) ? sunGate(c) : way || !KIT[c.kind] ? 2 : c.flip ? 1 : 0]; if (c.kind === 'gallery') return; if (isSuite(c)) { yield* suite(this, c); return; }
    const st = c.kind === 'stair', s = st ? stairOf(this.plan, c) : null, wall: Surf = c.kind === 'wc' ? 'wc' : way ? 'corridorWall' : 'wall', z1 = s && c.f > 0 ? s.foot : 0, high = st && !c.top ? c.rise : c.H;
    this.flat(c.kind === 'wc' ? 'wc' : way ? 'corridorFloor' : 'floor', 0, true, -c.D, z1); if (c.hatch) { const [a, b, d, e] = c.hatch, X = c.turn ? [c.x1 - d, c.x1 - a] : [a - c.x0, d - c.x0], Z = c.turn ? [c.z0 - e, c.z0 - b] : [b - c.z1, e - c.z1]; for (const [x0, z0, x1, z1] of [[0, -c.D, c.L, Z[0]], [0, Z[1], c.L, 0], [0, Z[0], X[0], Z[1]], [X[1], Z[0], c.L, Z[1]]]) this.quad('ceiling', [x0, c.H, z0], [x1, c.H, z0], [x1, c.H, z1], [x0, c.H, z1], [0, -1, 0]); }
    else this.flat('ceiling', c.H, false, -c.D, s && !c.top ? s.foot : 0);
    if (s && c.f > 0) this.quad('stair', [0, -0.17, s.foot], [c.L, -0.17, s.foot], [c.L, 0, s.foot], [0, 0, s.foot], [0, 0, 1]);
    this.wall('W', 0, high, wall); this.wall('C', 0, c.H, wall); this.wall('A', 0, high, wall); this.wall('B', 0, high, wall);
    if (s) this.stairs();
    if (c.kind === 'corr' || c.kind === 'hall' || c.kind === 'stair') this.dress(); else if (!KIT[c.kind]) this.pinned();
    if (!KIT[c.kind]) { // lamps
      const n = Math.max(1, Math.round(c.L / (way && c.D < 5 ? 4.5 : 3.2))), zs = c.D > 4.2 && !st ? [-c.D * 0.28, -c.D * 0.72] : [st ? -c.D + 1.2 : -c.D / 2], along = way && c.L > c.D;
      for (let i = 0; i < n; i++) for (const z of zs) { const x = (i + 0.5) * c.L / n, a = along || !way ? 0.6 : 0.6; this.box('frame', x - a, c.H - 0.05, z - 0.07, x + a, c.H, z + 0.07, 0xffffff, 'Y'); this.box('lamp', x - a + 0.03, c.H - 0.075, z - 0.025, x + a - 0.03, c.H - 0.05, z + 0.025, 0xffffff, 'Y'); }
      const F = furnish(c); for (const b of F.boxes) this.box('plain', ...b); this.parts(F.parts);
      for (const [x, y0, z0, y1, z1] of F.mirror) this.quad('mirror', [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [-1, 0, 0]);
    }
  }

  build(): Map<Surf, THREE.BufferGeometry> {
    const out = new Map<Surf, THREE.BufferGeometry>();
    for (const [k, b] of this.map) { const g = new THREE.BufferGeometry(), at = (n: string, a: Float32Array<ArrayBuffer>, i: number) => g.setAttribute(n, new THREE.BufferAttribute(k === 'glass' ? a.slice(0, b.n * i) : a.subarray(0, b.n * i), i)) /* all but the panes are copied once more, storey to storey (ranges.ts joined) */; at('position', b.pos, 3); at('normal', b.nor, 3); at('uv', b.uv, 2); at('aKit', b.kit, 3); at('aLit', b.lit, 4); at('aTurn', b.turn, 2); if (k === 'plain' || COLOURED.has(k)) at('color', b.col, 3); if (k === 'glass') { g.computeBoundingSphere(); again(b); } else of.set(g, b); out.set(k, g); }
    this.map.clear(); return out;
  }
}

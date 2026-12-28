import * as THREE from 'three';
import type { Piece } from './batch';
import { Levels } from './levels';

/**
 * 2-D occupancy grid for walking: a cell is blocked when some surface crosses body height there.
 * Horizontal triangles between yMin and yMax are filled (desk tops, benches, water via `fill`);
 * other triangles are sliced at a few heights and the slice segments are rasterised (walls, legs, rails).
 * Bit 1: blocked; bit 2: by something higher than TALL, which also stands in the way of somebody on a flight of steps.
 */
const TALL = 1.02, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
/** How high each corner of a shape stands in the world, straight from the numbers: most triangles are far above or below what matters, and to know
    that one need not work out the rest of them. Null where the numbers cannot be read plainly. Reckoned like Vector3.applyMatrix4, to the last bit. */
export function heights(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, m: THREE.Matrix4): ((i: number) => number) | null {
  const e = m.elements, q = p.array; if ((p as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || p.normalized || p.itemSize !== 3 || e[3] || e[7] || e[11] || e[15] !== 1) return null;
  const [kx, ky, kz, k] = [e[1], e[5], e[9], e[13]]; return i => kx * q[i *= 3] + ky * q[i + 1] + kz * q[i + 2] + k;
}

export class Grid {
  data: Uint8Array; w: number; h: number; /** cells blocked by nothing but things that can be knocked over */ private loose = new Set<number>();
  /** what is in the way beyond its edges; without it nobody gets past them */ outer: ((x: number, z: number) => boolean) | null = null;
  constructor(public x0: number, public z0: number, x1: number, z1: number, public cell: number) {
    this.w = Math.ceil((x1 - x0) / cell); this.h = Math.ceil((z1 - z0) / cell);
    this.data = new Uint8Array(this.w * this.h);
  }
  private idx(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1;
    return j * this.w + i;
  }
  blocked(x: number, z: number) { const k = this.idx(x, z); return k < 0 ? !this.outer || this.outer(x, z) : this.data[k] !== 0; }
  /** only something that can be knocked over stands here */
  light(x: number, z: number) { return this.loose.size > 0 && this.loose.has(this.idx(x, z)); }
  tall(x: number, z: number) { const k = this.idx(x, z); return k < 0 ? !this.outer || this.outer(x, z) : (this.data[k] & 2) !== 0; }
  mark(x: number, z: number, v = 1) { const k = this.idx(x, z); if (k >= 0) this.data[k] |= v; }
  /** nobody walks inside this outline (the lake) */
  fill(p: { x: number; y: number }[]) {
    const last = Math.min(this.h - 1, Math.ceil((Math.max(...p.map(q => q.y)) - this.z0) / this.cell));
    for (let j = Math.max(0, Math.floor((Math.min(...p.map(q => q.y)) - this.z0) / this.cell)); j <= last; j++) {
      const z = this.z0 + (j + 0.5) * this.cell, cut: number[] = []; for (let i = 0, k = p.length - 1; i < p.length; k = i++) if ((p[i].y > z) !== (p[k].y > z)) cut.push(p[i].x + (z - p[i].y) / (p[k].y - p[i].y) * (p[k].x - p[i].x));
      cut.sort((a, b) => a - b); for (let i = 0; i + 1 < cut.length; i += 2) for (let x = cut[i]; x < cut[i + 1]; x += this.cell) this.mark(x, z);
    }
  }
  segment(ax: number, az: number, bx: number, bz: number, v = 1) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (this.cell * 0.5)) + 1;
    for (let s = 0; s <= n; s++) { const t = s / n; this.mark(ax + (bx - ax) * t, az + (bz - az) * t, v); }
  }
  triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, w = 1) {
    const minx = Math.min(a.x, b.x, c.x), maxx = Math.max(a.x, b.x, c.x), minz = Math.min(a.z, b.z, c.z), maxz = Math.max(a.z, b.z, c.z);
    const i0 = Math.max(0, Math.floor((minx - this.x0) / this.cell)), i1 = Math.min(this.w - 1, Math.floor((maxx - this.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((minz - this.z0) / this.cell)), j1 = Math.min(this.h - 1, Math.floor((maxz - this.z0) / this.cell));
    const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (Math.abs(d) < 1e-9) return;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.x0 + (i + 0.5) * this.cell, pz = this.z0 + (j + 0.5) * this.cell;
      const u = ((b.x - px) * (c.z - pz) - (c.x - px) * (b.z - pz)) / d;
      const v = ((c.x - px) * (a.z - pz) - (a.x - px) * (c.z - pz)) / d;
      if (u >= -0.05 && v >= -0.05 && u + v <= 1.05) this.data[j * this.w + i] |= w;
    }
    this.segment(a.x, a.z, b.x, b.z, w); this.segment(b.x, b.z, c.x, c.z, w); this.segment(c.x, c.z, a.x, a.z, w);
  }
  /** One thing of the ones left out by `add`: remembers which cells it blocks. */
  piece(p: Piece) {
    const box = new Grid(p.x - 2.5, p.z - 2.5, p.x + 2.5, p.z + 2.5, this.cell); box.x0 = this.x0 + Math.round((box.x0 - this.x0) / this.cell) * this.cell; box.z0 = this.z0 + Math.round((box.z0 - this.z0) / this.cell) * this.cell;
    for (const q of p.parts) { const a = q.mesh.geometry.attributes.position as THREE.BufferAttribute; for (let t = q.at; t < q.at + q.n; t += 3) box.solid(_a.fromBufferAttribute(a, t), _b.fromBufferAttribute(a, t + 1), _c.fromBufferAttribute(a, t + 2), 0.38, 1.9); }
    for (let j = 0; j < box.h; j++) for (let i = 0; i < box.w; i++) { const v = box.data[j * box.w + i], k = v ? this.idx(box.x0 + (i + 0.5) * this.cell, box.z0 + (j + 0.5) * this.cell) : -1; if (k < 0) continue; const more = v & ~this.data[k]; if (!more) continue; if (!this.data[k]) this.loose.add(k); this.data[k] |= more; p.cells.push([k, more]); }
  }
  /** blocks one more cell for a while; -1 when something stands there already */
  hold(x: number, z: number) { const k = this.idx(x, z); if (k < 0 || this.data[k]) return -1; this.data[k] = 1; this.loose.add(k); return k; }
  /** and lets such cells go */
  free4(cells: number[]) { for (const k of cells) if (this.loose.delete(k)) this.data[k] = 0; }
  /** it is gone from its place, or back again */
  lift(p: Piece) { for (const [k, v] of p.cells) { this.data[k] &= ~v; this.loose.delete(k); } }
  back(p: Piece) { for (const [k, v] of p.cells) { if (!this.data[k]) this.loose.add(k); this.data[k] |= v; } }
  /** one triangle: whatever of it lies between the two heights is in the way */
  solid(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, yMin: number, yMax: number) {
    const lo = Math.min(a.y, b.y, c.y), hi = Math.max(a.y, b.y, c.y);
    if (hi < yMin || lo > yMax) return;
    if (hi - lo < 0.04) { this.triangle(a, b, c, hi > TALL ? 3 : 1); return; }
    for (const y of [yMin + 0.05, (yMin + yMax) / 2, yMax - 0.05]) {
      if (y < lo || y > hi) continue;
      // intersection of the triangle with the plane at height y
      const pts: number[] = [];
      const cut = (p0: THREE.Vector3, p1: THREE.Vector3) => {
        if ((p0.y - y) * (p1.y - y) > 0 || p0.y === p1.y) return;
        const s = (y - p0.y) / (p1.y - p0.y); pts.push(p0.x + (p1.x - p0.x) * s, p0.z + (p1.z - p0.z) * s);
      };
      cut(a, b); cut(b, c); cut(c, a);
      if (pts.length >= 4) this.segment(pts[0], pts[1], pts[2], pts[3], y > TALL ? 3 : 1);
    }
  }
  /** Adds every mesh under `root`; things that can be knocked over are left to `piece`. `fill(mesh)` forces whole-footprint blocking (e.g. water). */
  add(root: THREE.Object3D, yMin: number, yMax: number, fill?: (m: THREE.Mesh) => boolean, skip?: (m: THREE.Mesh) => boolean) { const run = this.adding(root, yMin, yMax, fill, skip); while (!run.next().done); }
  /** the same with places to stop at, for doing it a little at a time */
  *adding(root: THREE.Object3D, yMin: number, yMax: number, fill?: (m: THREE.Mesh) => boolean, skip?: (m: THREE.Mesh) => boolean): Generator<void> {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mtx = new THREE.Matrix4();
    const bx0 = this.x0, bz0 = this.z0, bx1 = this.x0 + this.w * this.cell, bz1 = this.z0 + this.h * this.cell;
    root.updateMatrixWorld(true);
    const all: THREE.Mesh[] = []; root.traverseVisible(o => { const m = o as THREE.Mesh; if (m.isMesh && !(skip && skip(m))) all.push(m); });
    for (const m of all) {
      const g = m.geometry; const p = g.attributes.position as THREE.BufferAttribute; if (!p) continue; yield;
      const inst = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? (m as unknown as THREE.InstancedMesh) : null;
      if (!g.boundingBox) g.computeBoundingBox();
      const full = fill?.(m) ?? false;
      const index = g.index, loose = m.userData.loose as [number, number][] | undefined; let next = 0;
      const n = index ? index.count : p.count;
      const copies = inst ? inst.count : 1;
      for (let k = 0; k < copies; k++) {
        if (inst) { inst.getMatrixAt(k, mtx); mtx.premultiply(m.matrixWorld); } else mtx.copy(m.matrixWorld);
        const bb = g.boundingBox!.clone().applyMatrix4(mtx);
        if (bb.max.x < bx0 || bb.min.x > bx1 || bb.max.z < bz0 || bb.min.z > bz1) continue;
        if (!full && (bb.max.y < yMin || bb.min.y > yMax)) continue;
        const high = full ? null : heights(p, mtx);
        for (let t = 0; t < n; t += 3) {
          if (t % 30000 === 29997) yield;
          if (loose) { while (next < loose.length && loose[next][1] <= t) next++; if (next < loose.length && t >= loose[next][0]) { t = loose[next][1] - 3; continue; } }
          const ia = index ? index.getX(t) : t, ib = index ? index.getX(t + 1) : t + 1, ic = index ? index.getX(t + 2) : t + 2;
          if (high) { const ha = high(ia), hb = high(ib), hc = high(ic); if ((ha < yMin && hb < yMin && hc < yMin) || (ha > yMax && hb > yMax && hc > yMax)) continue; }
          a.fromBufferAttribute(p, ia).applyMatrix4(mtx); b.fromBufferAttribute(p, ib).applyMatrix4(mtx); c.fromBufferAttribute(p, ic).applyMatrix4(mtx);
          if (full) { this.triangle(a, b, c); continue; }
          this.solid(a, b, c, yMin, yMax);
        }
      }
    }
  }
  /** Nearest free cell centre to (x, z), searching outward. */
  nearestFree(x: number, z: number, r = 0.3): [number, number] {
    for (let ring = 0; ring < 200; ring++) {
      const d = ring * this.cell;
      for (let k = 0; k < Math.max(1, ring * 8); k++) {
        const a = (k / Math.max(1, ring * 8)) * Math.PI * 2;
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (this.free(px, pz, r)) return [px, pz];
      }
    }
    return [x, z];
  }
  free(x: number, z: number, r: number) {
    if (this.blocked(x, z)) return false;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (this.blocked(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; }
    return true;
  }
}

/** how fast the view turns with the mouse or a finger, as chosen in the menu of the game: 0.2 to 2, usually 1 */
export const mouseFeel = () => { try { const v = +(localStorage.getItem('taihe.mouse') ?? 1); return v >= 0.2 && v <= 2 ? v : 1; } catch { return 1; } };
/** steady: the camera only does what the player asks for, no swaying, kicking or zooming, which makes some people sick; as chosen in the menu of the game */
export const steadyView = () => { try { return localStorage.getItem('taihe.steady') !== '0'; } catch { return true; } };
/** First-person walking: pointer-lock (or drag) mouse look, WASD / arrows, Shift to hurry; on a touch screen the left half walks, the right half looks. */
export class Walker {
  active = false;
  yaw = 0; pitch = 0;
  pos = new THREE.Vector3();
  levels: Levels | null = null;
  eye = 1.62; radius = 0.24; tight = 0.2; floorY = 0; // tight: how far the body gives way in a doorway
  private keys = new Set<string>();
  private dragging = false;
  private vx = 0; private vz = 0; private bob = 0; private steady = steadyView(); side = 1; private y = 0; // the eye follows the floor a little late: `y` is the smoothed floor height
  private touch = new Map<number, { x: number; y: number; dx: number; dy: number; walk: boolean }>();
  onLockChange: (locked: boolean) => void = () => {};

  constructor(private camera: THREE.PerspectiveCamera, private dom: HTMLElement) {
    addEventListener('keydown', e => { if (this.active) { this.keys.add(e.code); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); } });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('click', e => { if (this.active && (e as PointerEvent).pointerType !== 'touch' && document.pointerLockElement !== dom) void (dom.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); });
    document.addEventListener('pointerlockchange', () => this.onLockChange(document.pointerLockElement === dom));
    dom.addEventListener('pointerdown', e => {
      if (!this.active) return; if (e.pointerType !== 'touch') { this.dragging = true; return; }
      const b = dom.getBoundingClientRect(); this.touch.set(e.pointerId, { x: e.clientX, y: e.clientY, dx: 0, dy: 0, walk: e.clientX - b.left < b.width / 2 });
    });
    const up = (e: PointerEvent) => { this.dragging = false; this.touch.delete(e.pointerId); }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('pointermove', e => {
      const t = this.touch.get(e.pointerId); if (!t || !this.active) return;
      if (t.walk) { t.dx = e.clientX - t.x; t.dy = e.clientY - t.y; } else { this.turn(e.clientX - t.x, e.clientY - t.y, 0.004 * mouseFeel()); t.x = e.clientX; t.y = e.clientY; }
    });
    addEventListener('mousemove', e => {
      if (!this.active) return;
      const locked = document.pointerLockElement === dom;
      if (locked || this.dragging) { const c = (v: number) => THREE.MathUtils.clamp(v, -160, 160); this.turn(c(e.movementX), c(e.movementY), (locked ? 0.0012 : 0.0026) * mouseFeel()); }
    });
  }
  private turn(dx: number, dy: number, k: number) { this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.35, 1.35); }

  /** Starts at a point on the floor at height floorY; a plain grid stands for one flat floor. */
  start(x: number, z: number, lookX: number, lookZ: number, where: Levels | Grid | null, floorY = 0) {
    this.levels = where instanceof Grid ? new Levels(where, []) : where; this.active = true; this.steady = steadyView(); this.keys.clear(); this.touch.clear(); this.vx = this.vz = 0;
    this.teleport(new THREE.Vector3(x, floorY, z), new THREE.Vector3(lookX, floorY + this.eye, lookZ)); this.pitch = -0.04; this.apply();
  }
  stop() {
    this.active = false; this.keys.clear(); this.touch.clear();
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }
  /** Puts the visitor on the floor at `pos` (y = floor height, roughly), facing `look`; moves aside when something stands there. */
  teleport(pos: THREE.Vector3, look: THREE.Vector3) {
    const L = this.levels; let { x, z } = pos, y = pos.y;
    if (L) { y = L.ground(x, z, y); if (!L.free(x, y, z, this.radius)) [x, z] = L.nearestFree(x, y, z, this.radius); y = L.ground(x, z, y); }
    this.floorY = this.y = y; this.pos.set(x, y + this.eye, z); this.bob = 0;
    this.yaw = Math.atan2(-(look.x - x), -(look.z - z)); this.pitch = THREE.MathUtils.clamp(Math.atan2(look.y - this.pos.y, Math.hypot(look.x - x, look.z - z)), -1.35, 1.35);
    this.apply();
  }
  private apply() {
    this.camera.position.copy(this.pos);
    this.camera.position.y += this.steady ? 0 : Math.sin(this.bob) * 0.025;
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }
  /** Where the camera looks, a few metres ahead (for orbit hand-off and shadows). */
  lookPoint(d = 6) { return new THREE.Vector3(0, 0, -d).applyQuaternion(this.camera.quaternion).add(this.camera.position); }

  /** One short move (at most 8 cm, so no wall is jumped). Along a wall it turns aside just far enough to slide, whatever way the wall runs. */
  private step(dx: number, dz: number): boolean {
    if (!this.levels) { this.pos.x += dx; this.pos.z += dz; return true; }
    return stepOn(this.levels, this, dx, dz, [this.radius, this.tight]);
  }

  update(dt: number) {
    if (!this.active) return;
    const k = this.keys;
    let f = 0, s = 0, hurry = k.has('ShiftLeft') || k.has('ShiftRight');
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyA')) s -= 1;
    if (k.has('KeyD')) s += 1;
    if (k.has('ArrowLeft')) this.yaw += dt * 1.6;
    if (k.has('ArrowRight')) this.yaw -= dt * 1.6;
    let gain = 1; for (const t of this.touch.values()) if (t.walk) { const l = Math.hypot(t.dx, t.dy); if (l > 8) { f -= t.dy / l; s += t.dx / l; gain = Math.min(1, l / 50); hurry ||= l > 110; } }
    const speed = (hurry ? 4.2 : 1.7) * gain, l = Math.hypot(f, s) || 1, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), go = f || s ? speed / l : 0;
    // gets going and stops within about a sixth of a second instead of from one picture to the next
    { const dx = (fx * f - fz * s) * go - this.vx, dz = (fz * f + fx * s) * go - this.vz, d = Math.hypot(dx, dz), most = (hurry ? 22 : 11) * dt, k = d > most ? most / d : 1; this.vx += dx * k; this.vz += dz * k; }
    const v = Math.hypot(this.vx, this.vz);
    if (v > 0.02) {
      const way = v * Math.min(dt, 0.25), n = Math.max(1, Math.ceil(way / 0.08)), dx = this.vx / v * way / n, dz = this.vz / v * way / n, x0 = this.pos.x, z0 = this.pos.z;
      for (let i = 0; i < n; i++) if (!this.step(dx, dz)) break;
      this.bob += dt * 4.2 * v * Math.min(1, Math.hypot(this.pos.x - x0, this.pos.z - z0) / (way || 1));
    } else { this.vx = this.vz = 0; this.bob *= 0.9; }
    this.y += (this.floorY - this.y) * (1 - Math.exp(-dt * 14)); if (Math.abs(this.y - this.floorY) > 0.6) this.y = this.floorY + Math.sign(this.y - this.floorY) * 0.6;
    this.pos.y = this.y + this.eye;
    this.apply();
  }
}
/** how far a blocked step may turn aside (radians) */
const SLIDE = [0, 0.15, 0.35, 0.6, 0.85, 1.1, 1.3, 1.45];
export type Stander = { pos: THREE.Vector3; floorY: number; side: number };
/** Moves somebody by (dx, dz) if there is room, sliding along what is in the way; `radii`: first the usual girth, then how far the body gives way. */
export function stepOn(L: Levels, who: Stander, dx: number, dz: number, radii: number[]): boolean {
  for (const r of radii) for (let i = 0; i < SLIDE.length; i++) for (const s of i ? [who.side, -who.side] : [1]) {
    const a = SLIDE[i] * s, c = Math.cos(a), n = Math.sin(a), k = i ? c : 1, x = who.pos.x + (dx * c - dz * n) * k, z = who.pos.z + (dx * n + dz * c) * k;
    if (!L.free(x, who.floorY, z, r)) continue; if (L.shut && L.where(x, who.floorY + 0.1, z) && !L.where(who.pos.x, who.floorY + 0.1, who.pos.z)) { L.knocked = true; continue; }
    who.pos.x = x; who.pos.z = z; who.floorY = L.ground(x, z, who.floorY); if (i) who.side = s; return true;
  }
  return false;
}

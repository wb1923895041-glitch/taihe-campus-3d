import * as THREE from 'three';
import { byPlace, byRange } from './ranges';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collects many small transformed geometries per material and merges them into one
 * mesh per material, so a campus of thousands of parts draws in a few hundred calls.
 *
 * uv mode:
 *  - 'keep'  : keep the geometry's own uvs (scaled by uvScale)
 *  - 'box'   : world-space box projection in metres / uvScale (tiles align across parts)
 */
export type UVMode = 'keep' | 'box';
/** Something that can be knocked over in the game (game/wreck.ts): which stretches of the merged meshes it is made of, what it blocks in the walking grid, its small parts from world/closeup.ts. */
export type Piece = { kind: 'bench' | 'bins' | 'lamp' | 'mast'; x: number; y: number; z: number; ry: number; parts: { mesh: THREE.Mesh; at: number; n: number }[]; cells: [number, number][]; near: ((on: boolean) => void)[] };
export const pieces: Piece[] = [];
type Entry = { geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean };

const _m = new THREE.Matrix4(), _m3 = new THREE.Matrix3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();

export function mat4(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

const ONE = new THREE.BoxGeometry(2, 2, 2), ones = ONE.attributes.position.array;
/** A box to hand straight to `Batch.add`: the same as a BoxGeometry, at a tenth of the work. Do not change it, all of them share their normals and uvs. */
export function crate(w: number, h: number, d: number) {
  const p = new Float32Array(72), x = w / 2, y = h / 2, z = d / 2; for (let i = 0; i < 72; i += 3) { p[i] = ones[i] * x; p[i + 1] = ones[i + 1] * y; p[i + 2] = ones[i + 2] * z; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', ONE.attributes.normal); g.setAttribute('uv', ONE.attributes.uv); g.setIndex(ONE.index); return g;
}

/** A shape written out corner by corner (no index) where it stands, with position, normal and uv only. The campus is made of tens of
    thousands of them, so the plain case goes straight from one array to the next. */
function placed(geo: THREE.BufferGeometry, matrix?: THREE.Matrix4) {
  const { position: P, normal: N, uv: U } = geo.attributes, plain = (a: any, k: number) => a && a.isBufferAttribute && a.array instanceof Float32Array && a.itemSize === k && !a.normalized;
  if (geo.index && plain(P, 3) && plain(N, 3) && plain(U, 2)) {
    const I = geo.index.array, n = I.length, p = P.array, q = N.array, u = U.array, p2 = new Float32Array(n * 3), q2 = new Float32Array(n * 3), u2 = new Float32Array(n * 2), m = matrix?.elements, k = matrix && _m3.getNormalMatrix(matrix).elements;
    for (let i = 0; i < n; i++) {
      const a = I[i] * 3, o = i * 3, x = p[a], y = p[a + 1], z = p[a + 2], nx = q[a], ny = q[a + 1], nz = q[a + 2]; u2[i * 2] = u[I[i] * 2]; u2[i * 2 + 1] = u[I[i] * 2 + 1];
      if (!m || !k) { p2[o] = x; p2[o + 1] = y; p2[o + 2] = z; q2[o] = nx; q2[o + 1] = ny; q2[o + 2] = nz; continue; }
      const w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]); p2[o] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w; p2[o + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w; p2[o + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
      const vx = k[0] * nx + k[3] * ny + k[6] * nz, vy = k[1] * nx + k[4] * ny + k[7] * nz, vz = k[2] * nx + k[5] * ny + k[8] * nz, l = 1 / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1); q2[o] = vx * l; q2[o + 1] = vy * l; q2[o + 2] = vz * l;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p2, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q2, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u2, 2)); return g;
  }
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

export class Batch {
  private map = new Map<THREE.Material, Entry>(); private now: Piece | null = null; private owned: { p: Piece; mat: THREE.Material; k: number }[] = [];
  /** everything added while `draw` runs belongs to one thing that can come loose */
  piece(kind: Piece['kind'], x: number, y: number, z: number, ry: number, draw: (p: Piece) => void) { const p: Piece = { kind, x, y, z, ry, parts: [], cells: [], near: [] }; this.now = p; draw(p); this.now = null; pieces.push(p); }

  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix?: THREE.Matrix4, opt: { uv?: UVMode; uvScale?: number | [number, number]; cast?: boolean; receive?: boolean; uvRot?: number } = {}) {
    const g = placed(geo, matrix);
    const mode = opt.uv ?? 'keep';
    const [su, sv] = Array.isArray(opt.uvScale) ? opt.uvScale : [opt.uvScale ?? 1, opt.uvScale ?? 1];
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    if (mode === 'box') {
      const cr = Math.cos(opt.uvRot ?? 0), sr = Math.sin(opt.uvRot ?? 0);
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i);
        if (opt.uvRot) {
          // project in the frame of a building rotated by uvRot about Y
          const vx = _v.x * cr - _v.z * sr, vz = _v.x * sr + _v.z * cr; _v.x = vx; _v.z = vz;
          const nx = _n.x * cr - _n.z * sr, nz = _n.x * sr + _n.z * cr; _n.x = nx; _n.z = nz;
        }
        const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
        let u: number, v: number;
        if (ay >= ax && ay >= az) { u = _v.x; v = _v.z; }
        else if (ax >= az) { u = _n.x > 0 ? -_v.z : _v.z; v = _v.y; }
        else { u = _n.z > 0 ? _v.x : -_v.x; v = _v.y; }
        uv.setXY(i, u / su, v / sv);
      }
    } else if (su !== 1 || sv !== 1) {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
    uv.needsUpdate = true;
    let e = this.map.get(mat);
    if (!e) { e = { geos: [], cast: opt.cast ?? true, receive: opt.receive ?? true }; this.map.set(mat, e); }
    if (opt.cast === false) e.cast = false;
    if (this.now) this.owned.push({ p: this.now, mat, k: e.geos.length });
    e.geos.push(g);
    return this;
  }

  /** Convenience: an axis-aligned box centred at (x, y+h/2, z) sitting on y. */
  box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, opt: { uv?: UVMode; uvScale?: number | [number, number]; cast?: boolean } = {}) {
    const geo = crate(w, h, d);
    const m = mat4(x, y + h / 2, z, ry);
    return this.add(geo, mat, m, { uv: opt.uv ?? 'box', uvScale: opt.uvScale ?? 1, cast: opt.cast });
  }

  build(name = 'batch') {
    const group = new THREE.Group(); group.name = name;
    for (const [mat, e] of this.map) {
      if (!e.geos.length) continue;
      const own = this.owned.filter(o => o.mat === mat).map(({ p, k }) => ({ p, g: e.geos[k] })); // by shape: sorting below changes the numbers
      const parts = (mat as THREE.Material).transparent ? [] : byPlace(e.geos, 40); // see-through parts keep their order: it decides how they cover one another
      const merged = mergeGeometries(e.geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = e.cast; mesh.receiveShadow = e.receive;
      mesh.matrixAutoUpdate = false; if (merged.attributes.position.count > 1500) byRange(mesh, parts);
      group.add(mesh);
      if (own.length) { const at = new Map<THREE.BufferGeometry, number>(); let n = 0; for (const g of e.geos) { at.set(g, n); n += g.attributes.position.count; } for (const { p, g } of own) p.parts.push({ mesh, at: at.get(g)!, n: g.attributes.position.count }); mesh.userData.loose = own.map(({ g }) => [at.get(g)!, at.get(g)! + g.attributes.position.count]).sort((a, b) => a[0] - b[0]); }
      e.geos.forEach(g => g.dispose());
    }
    this.map.clear(); this.owned = [];
    return group;
  }
}

export const _tmp = { m: _m };

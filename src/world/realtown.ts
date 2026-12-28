/* The county town and the county as the map has them (realmap.ts): its houses stood up on their outlines, its roads and canals laid on
   the ground. Built once, in squares of a kilometre so that what is out of sight is not drawn. */
import * as THREE from 'three';
import { std } from '../core/materials';
import { REAL, heightOf, type Line, type RealHouse } from './realmap';

const TILE = 2500, FAR = 10000; // squares of the town, and of the county beyond it
/** does a, b, c run round anticlockwise seen from the side `nor` points to? */
const facing = (a: number[], b: number[], c: number[], nor: number[]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return (u[1] * v[2] - u[2] * v[1]) * nor[0] + (u[2] * v[0] - u[0] * v[2]) * nor[1] + (u[0] * v[1] - u[1] * v[0]) * nor[2] >= 0; };
/** one mesh in the making: positions, normals, uvs, indices */
class Sheet {
  p: number[] = []; n: number[] = []; u: number[] = []; i: number[] = []; c: number[] = []; /** colour of what is added next, if the material takes it */ col: [number, number, number] | null = null;
  quad(a: number[], b: number[], c: number[], d: number[], nor: number[], ua: number[], ub: number[], uc: number[], ud: number[]) {
    const o = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { this.n.push(...nor); if (this.col) this.c.push(...this.col); } this.u.push(...ua, ...ub, ...uc, ...ud);
    if (facing(a, b, c, nor)) this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else this.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  tri(a: number[], b: number[], c: number[], nor: number[]) { const o = this.p.length / 3; this.p.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) { this.n.push(...nor); if (this.col) this.c.push(...this.col); } this.u.push(0, 0, 1, 0, 0.5, 1); if (facing(a, b, c, nor)) this.i.push(o, o + 1, o + 2); else this.i.push(o, o + 2, o + 1); }
  mesh(mat: THREE.Material, name: string, cast = true) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); return m;
  }
}
class Sheets { private m = new Map<string, { s: Sheet; mat: THREE.Material; cast: boolean }>(); at(key: string, mat: THREE.Material, cast = true) { let e = this.m.get(key); if (!e) this.m.set(key, e = { s: new Sheet(), mat, cast }); return e.s; } meshes(prefix: string) { return [...this.m].map(([k, e]) => e.s.mesh(e.mat, prefix + k, e.cast)); } }
const tileOf = (x: number, z: number) => REAL.town.inside(x, z) ? Math.floor(x / TILE) + ':' + Math.floor(z / TILE) : 'f' + Math.floor(x / FAR) + ':' + Math.floor(z / FAR);
const hash = (x: number, z: number, s: number) => { let h = (Math.imul(Math.round(x * 10), 0x9e3779b1) ^ Math.imul(Math.round(z * 10), 0x85ebca77) ^ Math.imul(s, 0xc2b2ae3d)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h ^= h >>> 13; return (h >>> 8) / 16777216; };

/** a box turned by yaw about its middle at the foot; the walls' uvs as city.ts's windows want them: (metres along the face / its length, its length) */
function box(s: Sheet, h: RealHouse, y0: number, y1: number, grow = 0, uvs = true) {
  const c = Math.cos(h.yaw), sn = Math.sin(h.yaw), ux = c, uz = -sn, vx = sn, vz = c, a = h.hw + grow, b = h.hd + grow;
  const P = (u: number, v: number, y: number) => [h.x + ux * u + vx * v, y, h.z + uz * u + vz * v];
  const faces: [number, number, number, number, number[], number][] = [[a, -b, a, b, [ux, 0, uz], 2 * b], [-a, b, -a, -b, [-ux, 0, -uz], 2 * b], [a, b, -a, b, [vx, 0, vz], 2 * a], [-a, -b, a, -b, [-vx, 0, -vz], 2 * a]];
  for (const [u0, v0, u1, v1, nor, len] of faces) { const L = uvs ? len : 1; s.quad(P(u0, v0, y0), P(u1, v1, y0), P(u1, v1, y1), P(u0, v0, y1), nor, [0, L], [L, L], [L, L], [0, L]); }
  s.quad(P(-a, -b, y1), P(-a, b, y1), P(a, b, y1), P(a, -b, y1), [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0]);
}
/** a gable roof, its ridge along the longer side */
function gable(s: Sheet, h: RealHouse, y: number, rise: number, over: number) {
  const along = h.hw >= h.hd, c = Math.cos(h.yaw), sn = Math.sin(h.yaw), ux = c, uz = -sn, vx = sn, vz = c, a = (along ? h.hw : h.hd) + over, b = (along ? h.hd : h.hw) + over;
  const P = (u: number, v: number, yy: number) => along ? [h.x + ux * u + vx * v, yy, h.z + uz * u + vz * v] : [h.x + vx * u + ux * v, yy, h.z + vz * u + uz * v];
  const n1 = along ? [vx * rise, b, vz * rise] : [ux * rise, b, uz * rise], l1 = Math.hypot(...n1), m1 = n1.map(v => v / l1), m2 = [-m1[0], m1[1], -m1[2]];
  s.quad(P(-a, 0, y + rise), P(a, 0, y + rise), P(a, b, y), P(-a, b, y), m1, [0, 0], [1, 0], [1, 1], [0, 1]);
  s.quad(P(a, 0, y + rise), P(-a, 0, y + rise), P(-a, -b, y), P(a, -b, y), m2, [0, 0], [1, 0], [1, 1], [0, 1]);
  const e = along ? [ux, 0, uz] : [vx, 0, vz]; s.tri(P(a - over, -b + over, y), P(a - over, b - over, y), P(a - over, 0, y + rise), e); s.tri(P(-a + over, b - over, y), P(-a + over, -b + over, y), P(-a + over, 0, y + rise), e.map(v => -v));
}

export type TownMats = { walls: THREE.Material[]; ledge: THREE.Material; top: THREE.Material; roofs: { grey: THREE.Material; red: THREE.Material; blue: THREE.Material }; road: THREE.Material };

/** the material of the roads of the map: the town's asphalt, a little paler */
export const realRoad = (T: { asphalt: () => { map: THREE.Texture; normal: THREE.Texture } }, patch: (m: THREE.MeshStandardMaterial, k: string, f: any) => THREE.MeshStandardMaterial, weather: any) => { const m = patch(std({ map: T.asphalt().map, normalMap: T.asphalt().normal, color: 0x8a8a8c, roughness: 0.92 }), 'floor', weather); m.name = 'real_road'; return m; };

export function buildRealTown(root: THREE.Group, M: TownMats) {
  if (!REAL.ready) return;
  const S = new Sheets(), group = new THREE.Group(); group.name = 'realtown';
  /** one material for the walls of every house, the town's own (its windows, its lights at night), its colour in the vertices */
  const tinted = (from: THREE.Material, name: string) => { const m = (from as THREE.MeshStandardMaterial).clone(); m.onBeforeCompile = from.onBeforeCompile; const key = from.customProgramCacheKey.bind(from); m.customProgramCacheKey = () => key() + '|tinted'; m.vertexColors = true; m.color.set(0xffffff); m.name = name; return m; };
  const wall = tinted(M.walls[0], 'real_walls'), roof = tinted(M.roofs.grey, 'real_roofs'), plain = std({ roughness: 0.82, vertexColors: true }); plain.name = 'real_works';
  const rgb = (m: THREE.Material): [number, number, number] => { const c = (m as THREE.MeshStandardMaterial).color; return [c.r, c.g, c.b]; };
  const WALLS = M.walls.map(rgb), ROOFS = [rgb(M.roofs.grey), rgb(M.roofs.red), rgb(M.roofs.blue)], WORKS: [number, number, number] = [0.50, 0.52, 0.53], HALL: [number, number, number] = [0.58, 0.55, 0.50], SHEET: [number, number, number] = [0.07, 0.16, 0.29];
  for (const h of REAL.houses) {
    const H = heightOf(h), t = tileOf(h.x, h.z), r = hash(h.x, h.z, 1);
    if (h.kind === 5 || h.kind === 6) { const s = S.at(t + ':w', plain); s.col = h.kind === 5 ? WORKS : HALL; box(s, h, 0, H, 0, false); s.col = h.kind === 5 || r < 0.5 ? SHEET : WORKS; box(s, h, H, H + 0.35, 0.25, false); continue; }
    const b = S.at(t + ':b', wall); b.col = WALLS[Math.floor(r * WALLS.length)]; box(b, h, 0, H);
    if (h.kind === 4 && h.floors <= 3 && hash(h.x, h.z, 2) < 0.62) { const u = hash(h.x, h.z, 3), s = S.at(t + ':r', roof); s.col = ROOFS[u < 0.5 ? 0 : u < 0.85 ? 1 : 2]; gable(s, h, H, Math.min(h.hw, h.hd) * 0.55, 0.35); }
    else { box(S.at(t + ':l', M.ledge, false), h, H, H + 0.8, 0.2, false); if (h.floors > 9) box(S.at(t + ':t', M.top, false), { ...h, hw: Math.min(h.hw * 0.35, 7), hd: Math.min(h.hd * 0.45, 5) }, H + 0.8, H + 4.2, 0, false); }
  }
  // the ground: roads (the wider over the narrower) and the canals too narrow for the ground's water
  const asphalt = M.road;
  const pale = std({ color: 0xe8e4d8, roughness: 0.6 }); pale.name = 'real_paint';
  const water = std({ color: 0x3a4a44, roughness: 0.08, metalness: 0 }); water.name = 'real_canal';
  { const prev = water.onBeforeCompile; water.onBeforeCompile = (sh, rr) => { prev.call(water, sh, rr); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.25; // water: the relighting mirrors the sky in it'); }; const key = water.customProgramCacheKey.bind(water); water.customProgramCacheKey = () => key() + '|realwater'; }
  const ribbon = (l: Line, mat: THREE.Material, y: number, key: string, half = l.hw, uvk = 4) => { const p = l.pts;
    for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue; const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz * half, nz = dx * half, ex = dx * half * 0.9, ez = dz * half * 0.9;
      const s = S.at(tileOf((ax + bx) / 2, (az + bz) / 2) + key, mat, false), A = [ax - ex + nx, y, az - ez + nz], B = [ax - ex - nx, y, az - ez - nz], C = [bx + ex - nx, y, bz + ez - nz], D = [bx + ex + nx, y, bz + ez + nz], uv = (q: number[]) => [q[0] / uvk, q[2] / uvk];
      s.quad(A, B, C, D, [0, 1, 0], uv(A), uv(B), uv(C), uv(D)); } };
  const rank = (hw: number) => hw >= 14 ? 4 : hw >= 11 ? 3 : hw >= 7 ? 2 : 1;
  for (const l of REAL.canals) ribbon(l, water, -0.07, ':c');
  for (const l of [...REAL.roads].sort((a, b) => a.hw - b.hw)) { const k = rank(l.hw); ribbon(l, asphalt, -0.062 + 0.006 * k, ':a');
    if (l.hw >= 7) { // the middle line of the wider roads, in dashes on the town's streets, whole out in the county
      const p = l.pts; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
        for (let t = 2; t + 4 < len; t += 10) ribbon({ hw: 0.08, pts: new Float32Array([ax + dx * t, az + dz * t, ax + dx * (t + 4), az + dz * (t + 4)]), kind: 'road' }, pale, -0.06 + 0.006 * k + 0.004, ':p', 0.08); } } }
  group.add(...S.meshes('real_'));
  root.add(group);
  return group;
}

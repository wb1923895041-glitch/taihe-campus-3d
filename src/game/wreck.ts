import { DestructibleMesh, FractureOptions } from '@dgreenheck/three-pinata';
import type { ColliderDesc, RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { pieces, type Piece } from '../core/batch';
import { lampOut } from '../core/lamplight';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Levels } from '../core/levels';
import type { Grid } from '../core/walk';
import { wx, wz } from '../world/layout';
import type { People } from '../world/people';
import type { Traffic } from '../world/traffic';
import { carSpec, isCar } from '../world/vehicles';
import { hueNow } from './feats';
import type { Drive } from './drive';
import type { Noises } from './fx';
import { Marks } from './marks';
import { GROUP, type Physics } from './physics';

/* Things that break. Lamps, benches and bins that stand on the campus snap off and fly when a vehicle runs into them; plaster and window
   panes keep a scar where they were hit. The school's buildings themselves stay up. What does come down altogether is a small brick hut on
   the open ground across the street from the west gate: hut and place are made up. Whatever was broken is whole again once the player is
   far away. How panes and lumps of masonry split is worked out by three-pinata (THIRD_PARTY.md). */
const HOLD: Record<Piece['kind'], { v: number; cost: number; mass: number }> = { bins: { v: 1.6, cost: 0.04, mass: 34 }, bench: { v: 2.6, cost: 0.08, mass: 62 }, lamp: { v: 4, cost: 0.14, mass: 70 }, mast: { v: 7.5, cost: 0.24, mass: 130 } };
const HUT = { x: wx(-22), z: wz(318), w: 4.2, d: 3, courses: 8, l: 0.6, h: 0.3, t: 0.2 }, MOST = 110;
type Chunk = { body: RigidBody; mesh: THREE.Object3D; r: number; mass: number; shard: boolean; age: number; owner: Piece | null; tall: number; bulbs: THREE.Mesh | null; own: THREE.BufferGeometry | null; block: number[] | null; under?: boolean };
type Down = { p: Piece; keep: { mesh: THREE.Mesh; at: number; old: Float32Array }[] };
const _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);

const VERT = /* glsl */ `attribute vec4 tint; varying vec4 vT; varying vec3 vN, vW, vL; void main(){ vT = tint; vL = position; mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M * instanceMatrix;
  #endif
  vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const LOOK = (body: string, alpha = '1.0') => /* glsl */ `${LIVE_LIGHT} varying vec4 vT; varying vec3 vN, vW, vL; float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main(){ float gone = hidden(0.03); if (gone <= 0.01) discard; vec3 alb = vT.rgb; float metal = vT.w, a = ${alpha}; ${body}
    vec3 n = normalize(vN), ray = normalize(vW - eye), gs, gb; if (dot(n, ray) > 0.0) n = -n; float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW, n) : 0.0; vec3 amb = skyC * mix(0.5, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y); float gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk); if (lamps > 0.0) amb += lamps * lampLight(vW, n, 0.1);
    vec3 lit = alb * (amb + sunC * nl * sh) + sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), mix(24.0, 90.0, metal)) * mix(0.03, 0.35, metal) + amb * metal * 0.10; a *= gone; gl_FragColor = vec4(film(lit) * a, a); }`;

/* Merged meshes are looked through in blocks of a few hundred triangles, each with the box it lies in: going through every corner of the campus made each knock stop the picture for a tenth of a second. */
const BLOCK = 256 * 3, SKIP = /^(grass|core|lake|water|flag)$/, _ball = new THREE.Sphere(), known = new WeakMap<THREE.BufferGeometry, Float32Array>();
function* measured(g: THREE.BufferGeometry): Generator<void, Float32Array> {
  const have = known.get(g); if (have) return have; const A = g.attributes.position.array, I = g.index?.array, n = I ? I.length : A.length / 3, out = new Float32Array(Math.ceil(n / BLOCK) * 6);
  for (let q = 0; q * BLOCK < n; q++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; for (let t = q * BLOCK, e = Math.min(n, t + BLOCK); t < e; t++) { const i = (I ? I[t] : t) * 3, x = A[i], y = A[i + 1], z = A[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    out.set([x0, y0, z0, x1, y1, z1], q * 6); if (q % 8 === 7) yield;
  }
  known.set(g, out); return out;
}
function blocks(g: THREE.BufferGeometry) { const run = measured(g); for (;;) { const r = run.next(); if (r.done) return r.value; } }

type Rolling = { b: { pos: THREE.Vector3; yaw: number }; v: number; half: number; wide: number };
/** every car that broken pieces can get under */
export function cars4(ph: Physics, ride: Drive | null): Rolling[] {
  const cars: Rolling[] = [...ph.loose.values()].filter(l => isCar(l.v.kind)).map(l => { const c = carSpec(l.v.kind); return { b: l.v, v: 0, half: c.L / 2, wide: c.W / 2 }; }); if (ride?.car) cars.push({ b: ride.body, v: Math.abs(ride.v), half: ride.half, wide: ride.wide }); return cars;
}
/** does a piece at p, r across, lie against a car or already under it? */
export function tuck(p: { x: number; y: number; z: number }, size: number, was: boolean, cars: Rolling[]) {
  let under = false, close = false; for (const { b, v, half, wide } of cars) { const dx = p.x - b.pos.x, dz = p.z - b.pos.z; if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue; const s = Math.sin(b.yaw), k = Math.cos(b.yaw), along = Math.abs(dx * s + dz * k) - half, side = Math.abs(dx * k - dz * s) - wide, r = Math.min(size, 0.6); if (along > r + 0.3 + v * 0.05 || side > r + 0.3) continue; close = true; if (p.y - b.pos.y < (was ? 0.75 : 0.42) && along < r + v * 0.04 && side < r) under = true; }
  return { under, close };
}

export class Wreck {
  /** hue of the nitro flame, see feats.ts */ flame = -1;
  private group = new THREE.Group(); private clear = new THREE.Group(); readonly marks: Marks; private stands = new Map<Piece, RigidBody>(); private down: Down[] = []; private chunks: Chunk[] = []; private due = 0; private solid: THREE.ShaderMaterial; private glass: THREE.ShaderMaterial; private panes: THREE.BufferGeometry[] = []; private lumps: THREE.BufferGeometry[] = [];
  private hut!: { mesh: THREE.InstancedMesh; at: THREE.Matrix4[]; bodies: RigidBody[]; cells: [number, number][]; fallen: boolean; roof: number }; private rolled = new Map<RigidBody, THREE.Vector3>(); private lastCrash = 0; private t = 0;
  /** notified when public property breaks (for wanted level / stats) */ onBreak: ((kind: string, weight: number) => void) | null = null;
  totalBroken = 0;
  /** for the checks */ allPieces() { return pieces; } get fallen() { return this.down.length; } get hutDown() { return this.hut.fallen; }
  constructor(live: LivePass, private ph: Physics, private grid: Grid, private levels: Levels, private people: People, private traffic: Traffic, private world: THREE.Object3D, private noise: Noises, /** the fixed picture and its shadows are out of date */ private changed: () => void) {
    const mat = (body: string, more: object, alpha?: string) => new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: VERT, fragmentShader: LOOK(body, alpha), toneMapped: false, side: THREE.DoubleSide, ...more });
    this.solid = mat('', {}); this.glass = mat('metal = 1.0;', { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, '0.5'); this.marks = new Marks(live);
    this.build(mat(`vec2 b = vec2(abs(vN.y) > 0.7 ? vL.x : vL.x + vL.z, vL.y); float row = floor(b.y / 0.075 + 20.0); vec2 j = vec2(fract(b.x / 0.25 + 0.5 * mod(row, 2.0)), fract(b.y / 0.075 + 20.0)); if (vT.w > 0.5) { metal = 0.6; alb *= 0.75 + 0.35 * smoothstep(-0.6, 0.6, sin(vL.x * 82.0)); } else alb = mix(alb * (0.78 + 0.44 * h3(vec3(floor(b.x / 0.25 + 0.5 * mod(row, 2.0)), row, floor(vL.z * 3.0)))), vec3(0.30, 0.285, 0.26), max(step(0.95, j.x), step(0.86, j.y)));`, {}));
    live.scene.add(this.group, this.clear); live.casters.push(this.group);
    // two specks without size, drawn from the start: or the first thing knocked over would wait for its shader
    const dot = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['tint', 4]] as const) dot.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n)); for (const [m, to] of [[this.solid, this.group], [this.glass, this.clear]] as const) { const q = new THREE.Mesh(dot, m); q.frustumCulled = false; to.add(q); }
    // broken once, while the screen is still dark: every crash uses the same pieces, and breaking them takes 50 ms
    this.panes = this.split(1, 1, 0.006, 20, 5, true, [0.42, 0.56, 0.54, 1]); this.lumps = this.split(0.7, 0.55, 0.16, 13, 9, false, [0.34, 0.27, 0.22, 0]);
  }
  show(on: boolean) { this.group.visible = this.clear.visible = on; this.marks.show(on); }

  /* ---- the hut ---- */
  private build(mat: THREE.ShaderMaterial) {
    const { x, z, w, d, l, h, t, courses } = HUT, y0 = this.ph.floor(x, z), at: THREE.Matrix4[] = [], put = (a: number, y: number, b: number, turn: boolean, long = 1) => at.push(new THREE.Matrix4().compose(new THREE.Vector3(x + a, y0 + y, z + b), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn ? Math.PI / 2 : 0), new THREE.Vector3(long, 1, 1)));
    for (let c = 0; c < courses; c++) { const y = h * (c + 0.5) + 0.001; // bonded like real walls: every other course is shifted by half a block; a doorway towards the street
      for (const [span, off, turn] of [[w, d / 2 - t / 2, false], [d - 2 * t, w / 2 - t / 2, true]] as const) for (const s of [-1, 1]) { let u = -span / 2; const half = c % 2 === 1; for (let k = 0; u < span / 2 - 0.01; k++) { const len = Math.min(half && !k ? l / 2 : l, span / 2 - u), m = u + len / 2; u += len; if (turn && s > 0 && c < 7 && Math.abs(m) < 0.55) continue; put(turn ? s * off : m, y, turn ? m : s * off, turn, len / l); } } }
    const roof = at.length; for (let i = 0; i < 3; i++) at.push(new THREE.Matrix4().compose(new THREE.Vector3(x - w / 2 + w * (i + 0.5) / 3, y0 + courses * h + 0.03, z), new THREE.Quaternion(), new THREE.Vector3((w / 3 + 0.08) / l, 0.05 / h, (d + 0.4) / t)));
    const g = new THREE.BoxGeometry(l - 0.004, h - 0.004, t - 0.004), n = g.attributes.position.count, tint = new THREE.InstancedBufferAttribute(new Float32Array(at.length * 4), 4); void n; at.forEach((_, i) => { const k = 0.9 + 0.2 * Math.abs(Math.sin(i * 12.9)); tint.setXYZW(i, ...(i >= roof ? [0.14, 0.20, 0.27, 1] : [0.33 * k, 0.155 * k, 0.10 * k, 0]) as [number, number, number, number]); }); g.setAttribute('tint', tint);
    const mesh = new THREE.InstancedMesh(g, mat, at.length); mesh.frustumCulled = false; at.forEach((m, i) => mesh.setMatrixAt(i, m)); this.group.add(mesh); const cells: [number, number][] = []; for (let a = -w / 2 + 0.05; a < w / 2; a += 0.1) for (let b = -d / 2 + 0.05; b < d / 2; b += 0.1) if ((Math.abs(a) > w / 2 - t || Math.abs(b) > d / 2 - t) && !(a > 0 && Math.abs(b) < 0.5)) cells.push([x + a, z + b]);
    this.hut = { mesh, at, bodies: [], cells, fallen: false, roof }; this.wall(true);
  }
  private held: number[] = [];
  private wall(on: boolean) { if (on) for (const [a, b] of this.hut.cells) { const k = this.grid.hold(a, b); if (k >= 0) this.held.push(k); } else { this.grid.free4(this.held); this.held = []; } }
  private blocks(on: boolean) {
    const H = this.hut, E = this.ph.E; if (on === !!H.bodies.length) return; if (!on) { for (const b of H.bodies) this.ph.world.removeRigidBody(b); H.bodies = []; H.at.forEach((m, i) => H.mesh.setMatrixAt(i, m)); H.mesh.instanceMatrix.needsUpdate = true; if (H.fallen) { H.fallen = false; this.wall(true); } return; }
    H.at.forEach((m, i) => { const s = new THREE.Vector3(), p = new THREE.Vector3(); m.decompose(p, _q, s); const b = this.ph.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }).setLinearDamping(0.1).setAngularDamping(0.5)); this.ph.world.createCollider(E.ColliderDesc.cuboid(HUT.l / 2 * s.x - 0.002, HUT.h / 2 * s.y, HUT.t / 2 * s.z - 0.002).setMass(i >= H.roof ? 16 : 22 * s.x).setFriction(0.75).setRestitution(0.02).setCollisionGroups(GROUP.junk), b); b.sleep(); H.bodies.push(b); });
  }

  /* ---- what stands about ---- */
  private stand(p: Piece) {
    const E = this.ph.E, b = this.ph.world.createRigidBody(E.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(_q.setFromAxisAngle(_v.set(0, 1, 0), p.ry))), c: ColliderDesc = p.kind === 'bench' ? E.ColliderDesc.cuboid(0.87, 0.43, 0.27).setTranslation(0, 0.43, -0.03) : p.kind === 'bins' ? E.ColliderDesc.cuboid(0.51, 0.5, 0.22).setTranslation(0, 0.5, 0) : E.ColliderDesc.cylinder(2, 0.13).setTranslation(0, 2, 0);
    this.ph.world.createCollider(c.setFriction(0.3).setRestitution(0.2).setCollisionGroups(GROUP.post), b); this.stands.set(p, b);
  }
  private near(x: number, z: number) {
    const gone = new Set(this.down.map(d => d.p)); for (const p of pieces) { const d = Math.hypot(p.x - x, p.z - z), s = this.stands.get(p); if (!s && d < 34 && !gone.has(p)) this.stand(p); else if (s && d > 42) { this.ph.world.removeRigidBody(s); this.stands.delete(p); } }
    const d = Math.hypot(HUT.x - x, HUT.z - z); if (d < 32 && this.ph.laid(HUT.x, HUT.z)) this.blocks(true); else if (d > 60) this.blocks(false);
    // out of sight long enough: put in order again
    for (const w of [...this.down]) if (Math.hypot(w.p.x - x, w.p.z - z) > 90) this.mend(w);
  }

  /** It lets go of the ground. (vx, vz): what hit it. */
  private snap(p: Piece, vx: number, vz: number) {
    const s = this.stands.get(p); if (s) { this.ph.world.removeRigidBody(s); this.stands.delete(p); } const speed = Math.hypot(vx, vz), inv = new THREE.Matrix4().compose(_v.set(p.x, p.y, p.z), _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.ry), _one).invert(), F = inv.clone().invert(), keep: Down['keep'] = [];
    // take its shape out of the merged meshes
    const bits = p.parts.map(q => { const g = q.mesh.geometry, P = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal as THREE.BufferAttribute, pos = new Float32Array(q.n * 3), nor = new Float32Array(q.n * 3), nm = new THREE.Matrix3().getNormalMatrix(inv), box = new THREE.Box3(), old = (P.array as Float32Array).slice(q.at * 3, (q.at + q.n) * 3);
      for (let i = 0; i < q.n; i++) { _v.fromBufferAttribute(P, q.at + i).applyMatrix4(inv); box.expandByPoint(_v); _v.toArray(pos, i * 3); _v.fromBufferAttribute(N, q.at + i).applyMatrix3(nm).normalize().toArray(nor, i * 3); }
      keep.push({ mesh: q.mesh, at: q.at, old }); return { pos, nor, box, mat: q.mesh.material as THREE.MeshStandardMaterial }; });
    this.hide(keep, false); for (const f of p.near) f(false); this.down.push({ p, keep }); this.grid.lift(p); if (p.kind === 'lamp' || p.kind === 'mast') lampOut(p.x, p.z); this.changed();
    const sets = new Map<string, typeof bits>(), glow: typeof bits = []; for (const b of bits) { const c = b.box.getCenter(new THREE.Vector3()), size = b.box.getSize(new THREE.Vector3()), e = b.mat.emissive; if (e && e.r + e.g + e.b > 0.5) { glow.push(b); continue; } let k = 'body'; if (p.kind === 'bench' && size.x > 1.5 && speed > 5) k = 'plank' + c.y.toFixed(3) + c.z.toFixed(3); if (p.kind === 'bins' && size.y > 0.6 && size.y < 0.8) k = c.x > 0 ? 'right' : 'left'; let l = sets.get(k); if (!l) sets.set(k, l = []); l.push(b); }
    const hold = HOLD[p.kind], big = sets.size; for (const [k, l] of sets) { const share = k === 'body' ? (big > 1 ? 0.55 : 1) : 0.45 / (big - 1); this.chunk(p, F, l, k === 'body' ? glow : [], hold.mass * share, vx, vz); }
    const y = this.ph.floor(p.x, p.z); this.marks.puff(1, p.x, y + 0.15, p.z, 7, 1.6, 0.35, 1.1, vx * 0.15, vz * 0.15); this.marks.puff(4, p.x, y + 0.2, p.z, 12, 2.5, 0.025, 2, vx * 0.35, vz * 0.35); if (p.kind === 'bins') this.marks.puff(3, p.x, y + 0.7, p.z, 16, 2.6, 0.07, 7, vx * 0.4, vz * 0.4); if (p.kind === 'mast' || p.kind === 'lamp') this.marks.puff(2, p.x, y + 0.4, p.z, 10, 4, 0.012, 0.5, vx * 0.4, vz * 0.4);
    this.noise.crash(p.kind === 'bench' ? 'wood' : 'metal', Math.min(1, 0.3 + speed / 16));
    this.totalBroken++; this.onBreak?.(p.kind, p.kind === 'lamp' || p.kind === 'mast' ? 2 : 1);
  }
  private hide(keep: Down['keep'], on: boolean) { for (const { mesh, at, old } of keep) { const P = mesh.geometry.attributes.position as THREE.BufferAttribute, a = P.array as Float32Array; if (on) a.set(old, at * 3); else for (let i = 0; i < old.length; i += 3) { a[at * 3 + i] = old[0]; a[at * 3 + i + 1] = old[1]; a[at * 3 + i + 2] = old[2]; } P.addUpdateRange(at * 3, old.length); P.needsUpdate = true; } }
  private static mean = new WeakMap<THREE.Texture, THREE.Color>();
  /** the colour of a material, its picture averaged */
  private shade(m: THREE.MeshStandardMaterial) {
    const c = m.color.clone(); if (!m.map?.image) return c; let k = Wreck.mean.get(m.map); if (!k) { k = new THREE.Color(1, 1, 1); try { const e = document.createElement('canvas'); e.width = e.height = 1; const g = e.getContext('2d')!; g.drawImage(m.map.image as CanvasImageSource, 0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; if (d[3]) k.setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace); } catch { /* a picture that was let go: plain colour */ } Wreck.mean.set(m.map, k); } return c.multiply(k);
  }
  private shape(l: { pos: Float32Array; nor: Float32Array; mat: THREE.MeshStandardMaterial }[], c: THREE.Vector3) {
    const n = l.reduce((s, b) => s + b.pos.length / 3, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tint = new Float32Array(n * 4); let o = 0;
    for (const b of l) { const k = this.shade(b.mat), me = Math.min(1, b.mat.metalness ?? 0); nor.set(b.nor, o * 3); for (let i = 0; i < b.pos.length / 3; i++, o++) { pos[o * 3] = b.pos[i * 3] - c.x; pos[o * 3 + 1] = b.pos[i * 3 + 1] - c.y; pos[o * 3 + 2] = b.pos[i * 3 + 2] - c.z; tint.set([k.r, k.g, k.b, me], o * 4); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 4)); g.computeBoundingSphere(); return g;
  }
  private chunk(p: Piece, F: THREE.Matrix4, l: { pos: Float32Array; nor: Float32Array; box: THREE.Box3; mat: THREE.MeshStandardMaterial }[], glow: typeof l, mass: number, vx: number, vz: number) {
    const E = this.ph.E, box = new THREE.Box3(); for (const b of l) box.union(b.box); const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()); if (p.kind === 'mast') { c.x *= 0.3; c.z *= 0.3; } const g = this.shape(l, c), mesh = new THREE.Mesh(g, this.solid), at = c.clone().applyMatrix4(F); let bulbs: THREE.Mesh | null = null; if (glow.length) { bulbs = new THREE.Mesh(this.shape(glow, c), this.solid); mesh.add(bulbs); }
    const body = this.ph.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(at.x, at.y + 0.02, at.z).setRotation(_q.setFromRotationMatrix(F)).setAngularDamping(0.5).setLinearDamping(0.1).setCcdEnabled(true));
    // the largest parts stand for the whole
    const main = [...l].sort((a, b) => b.box.getSize(_v).length() - a.box.getSize(new THREE.Vector3()).length()).filter(b => b.box.getSize(_v).length() > 0.3).slice(0, 7), use = main.length ? main : l.slice(0, 1); let made = 0;
    for (const b of use) { const step = Math.max(1, Math.floor(b.pos.length / 3 / 90)), pts: number[] = []; for (let i = 0; i < b.pos.length / 3; i += step) pts.push(b.pos[i * 3] - c.x, b.pos[i * 3 + 1] - c.y, b.pos[i * 3 + 2] - c.z); const d = E.ColliderDesc.convexHull(new Float32Array(pts)); if (!d) continue; this.ph.world.createCollider(d.setMass(mass / use.length).setFriction(0.6).setRestitution(0.12).setCollisionGroups(GROUP.junk), body); made++; }
    if (!made) this.ph.world.createCollider(E.ColliderDesc.cuboid(Math.max(0.02, size.x / 2), Math.max(0.02, size.y / 2), Math.max(0.02, size.z / 2)).setMass(mass).setCollisionGroups(GROUP.junk), body);
    if (size.y > 2) { const w = Math.hypot(vx, vz) || 1; body.setAngvel({ x: -vz / w * Math.min(1.1, w * 0.09), y: 0, z: vx / w * Math.min(1.1, w * 0.09) }, true); body.setLinvel({ x: vx * 0.25, y: 0.3, z: vz * 0.25 }, true); } else body.setLinvel({ x: vx * 1.12, y: 0.6 + Math.hypot(vx, vz) * 0.1, z: vz * 1.12 }, true); // the foot is knocked away, the head stays behind
    this.group.add(mesh); this.chunks.push({ body, mesh, r: size.length() / 2, mass, shard: false, age: 0, owner: p, tall: size.y, bulbs, own: g, block: null });
  }
  private mend(w: Down) { this.down.splice(this.down.indexOf(w), 1); for (const c of this.chunks.filter(c => c.owner === w.p)) this.drop(c); this.hide(w.keep, true); for (const f of w.p.near) f(true); this.grid.back(w.p); if (w.p.kind === 'lamp' || w.p.kind === 'mast') { lampOut(); for (const d of this.down) if (d.p.kind === 'lamp' || d.p.kind === 'mast') lampOut(d.p.x, d.p.z); } this.changed(); }
  private drop(c: Chunk) { this.ph.world.removeRigidBody(c.body); if (c.block) this.grid.free4(c.block); this.group.remove(c.mesh); this.clear.remove(c.mesh); c.own?.dispose(); c.bulbs?.geometry.dispose(); this.chunks.splice(this.chunks.indexOf(c), 1); }
  /** all as it was */
  tidy() { for (const w of [...this.down]) this.mend(w); for (const c of [...this.chunks]) this.drop(c); this.marks.clear(); this.blocks(false); for (const v of this.traffic.all) v.hurt = undefined; }

  /** radial physics shockwave (air cannon) on stands, hut masonry, chunks, loose vehicles & toys */
  blast(ox: number, oy: number, oz: number, radius: number, strength: number, extra?: RigidBody[]) {
    for (const p of [...this.stands.keys()]) {
      const dx = p.x - ox, dz = p.z - oz, d = Math.hypot(dx, dz);
      if (d > radius || d < 0.01) continue;
      const spd = Math.min(18, strength * (1 - d / radius) * 0.25);
      if (spd >= HOLD[p.kind].v * 0.65) this.snap(p, (dx / d) * spd, (dz / d) * spd);
    }
    const bodies: RigidBody[] = [...this.hut.bodies, ...this.chunks.map(c => c.body)];
    if (extra) bodies.push(...extra);
    this.ph.blast(ox, oy, oz, radius, strength, 0.55, bodies);
  }
  /** shatter a window pane along a ray (used by bouncy ball gadget); respects taken() student safety */
  shatterPaneAt(x: number, y: number, z: number, dx: number, dz: number, far: number, speed: number) {
    const hit = this.look(x, y, z, dx, dz, far);
    if (!hit?.glass) return false;
    this.pane(hit, speed, dx * speed, dz * speed);
    return true;
  }

  /* ---- shards ---- */
  private split(w: number, h: number, d: number, n: number, seed: number, flat: boolean, tint: [number, number, number, number]) {
    const m = new DestructibleMesh(new THREE.BoxGeometry(w, h, d), this.solid, this.solid), list = m.fracture(new FractureOptions({ fractureMethod: 'voronoi', fragmentCount: n, seed, voronoiOptions: flat ? { mode: '2.5D', projectionAxis: 'z', impactPoint: new THREE.Vector3(), impactRadius: w * 0.35 } : { mode: '3D' } }));
    return list.map(f => { const g = f.geometry.toNonIndexed(), c = g.attributes.position.count, t = new Float32Array(c * 4); for (let i = 0; i < c; i++) t.set(tint, i * 4); g.setAttribute('tint', new THREE.BufferAttribute(t, 4)); g.clearGroups(); g.computeBoundingSphere(); g.userData.at = f.position.clone(); return g; });
  }
  /** glass or masonry falling out of a wall; n: the way the wall faces */
  shatter(glass: boolean, at: THREE.Vector3, n: THREE.Vector3, size: number, vx: number, vz: number, most = 99) {
    const E = this.ph.E, F = new THREE.Matrix4().lookAt(n, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); _q.setFromRotationMatrix(F); const q = _q.clone();
    for (const g of (glass ? this.panes : this.lumps).slice(0, most)) {
      while (this.chunks.length >= MOST) { const old = this.chunks.find(c => c.shard); if (!old) return; this.drop(old); } const p = (g.userData.at as THREE.Vector3).clone().multiplyScalar(size).applyQuaternion(q).add(at).addScaledVector(n, glass ? 0.05 : 0.14), r = g.boundingSphere!.radius * size, P = g.attributes.position, step = Math.max(1, Math.floor(P.count / 40)), pts: number[] = []; if (p.y < 0.05) p.y = 0.05;
      for (let i = 0; i < P.count; i += step) pts.push(P.getX(i) * size, P.getY(i) * size, P.getZ(i) * (glass ? 2 : size)); const d = E.ColliderDesc.convexHull(new Float32Array(pts)) ?? E.ColliderDesc.ball(r * 0.4), out = glass ? 0.6 + Math.random() * 1.6 : 0.8 + Math.random() * 1.8;
      const body = this.ph.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(n.x * out + vx * 0.1 + (Math.random() - 0.5) * 1.4, Math.random() * 1.2, n.z * out + vz * 0.1 + (Math.random() - 0.5) * 1.4).setAngvel({ x: Math.random() * 6 - 3, y: Math.random() * 6 - 3, z: Math.random() * 6 - 3 }).setAngularDamping(0.8)), mass = glass ? 0.12 : 1 + r * r * r * 900; this.ph.world.createCollider(d.setMass(mass).setFriction(0.7).setRestitution(0.15).setCollisionGroups(GROUP.junk), body);
      const mesh = new THREE.Mesh(g, glass ? this.glass : this.solid); mesh.scale.set(size, size, glass ? 1 : size); if (glass) mesh.renderOrder = 2; (glass ? this.clear : this.group).add(mesh); this.chunks.push({ body, mesh, r, mass, shard: true, age: 0, owner: null, tall: 0, bulbs: null, own: null, block: null });
    }
  }

  /** the nearest wall that is really drawn, along a level line; null where there is none. `glass`: a window */
  look(x: number, y: number, z: number, dx: number, dz: number, far: number): { p: THREE.Vector3; n: THREE.Vector3; glass: boolean } | null {
    const o = new THREE.Vector3(x, y, z), dir = new THREE.Vector3(dx, 0, dz).normalize(), end = o.clone().addScaledVector(dir, far), x0 = Math.min(x, end.x), x1 = Math.max(x, end.x), z0 = Math.min(z, end.z), z1 = Math.max(z, end.z), ray = new THREE.Ray(o, dir), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3(); let best = far, out: { p: THREE.Vector3; n: THREE.Vector3; glass: boolean } | null = null;
    this.world.traverseVisible(q => {
      const m = q as THREE.Mesh; if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || SKIP.test(m.name)) return; const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute; if (!P?.array?.length || !(P.array instanceof Float32Array) || (P as any).isInterleavedBufferAttribute) return; const s = g.boundingSphere; if (s && m.matrixWorld.elements[12] === 0 && Math.hypot(s.center.x - x, s.center.z - z) > s.radius + far) return;
      const I = g.index?.array, A = P.array, E = m.matrixWorld.elements, plain = E[12] === 0 && E[13] === 0 && E[14] === 0 && E[0] === 1 && E[10] === 1; if (I && !I.length) return;
      if (s && !plain && _ball.copy(s).applyMatrix4(m.matrixWorld).center.distanceTo(o) > _ball.radius + far) return;
      const n = I ? I.length : A.length / 3, B = plain ? blocks(g) : null; for (let q = 0; q * BLOCK < n; q++) { if (B) { const k = q * 6; if (B[k + 3] < x0 || B[k] > x1 || B[k + 5] < z0 || B[k + 2] > z1 || B[k + 4] < y || B[k + 1] > y) continue; }
      for (let t = q * BLOCK, e = Math.min(n, t + BLOCK); t < e; t += 3) {
        const i = (I ? I[t] : t) * 3, j = (I ? I[t + 1] : t + 1) * 3, k = (I ? I[t + 2] : t + 2) * 3;
        if (plain) { const ax = A[i], bx = A[j], cx = A[k]; if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue; const az = A[i + 2], bz = A[j + 2], cz = A[k + 2]; if ((az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)) continue; const ay = A[i + 1], by = A[j + 1], cy = A[k + 1]; if ((ay < y && by < y && cy < y) || (ay > y && by > y && cy > y)) continue; }
        a.fromArray(A, i); b.fromArray(A, j); c.fromArray(A, k); if (!plain) { a.applyMatrix4(m.matrixWorld); b.applyMatrix4(m.matrixWorld); c.applyMatrix4(m.matrixWorld); }
        if (!ray.intersectTriangle(a, b, c, false, hit)) continue; const d = hit.distanceTo(o); if (d >= best) continue; const nn = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); if (Math.abs(nn.y) > 0.5) continue; if (nn.dot(dir) > 0) nn.negate(); nn.y = 0; nn.normalize(); best = d; const mt = m.material as THREE.MeshStandardMaterial; out = { p: hit.clone(), n: nn, glass: /^room_|glass/.test(mt.name ?? '') || /room|glass|balcony/i.test(mt.customProgramCacheKey?.() ?? '') || (!!mt.transparent && mt.opacity < 0.9) };
      } }
    });
    return out;
  }
  /** measures the merged shapes a little at a time, ahead of the first knock */
  private survey: Generator<void> | null = null; private surveyed = false;
  private *measure() { const all: THREE.Mesh[] = []; this.world.traverse(q => { if ((q as THREE.Mesh).isMesh && !(q as THREE.InstancedMesh).isInstancedMesh && !SKIP.test(q.name)) all.push(q as THREE.Mesh); }); for (const m of all) { const P = m.geometry.attributes.position; if (m.matrixWorld.elements[12] === 0 && P?.array instanceof Float32Array && P.array.length && !(P as any).isInterleavedBufferAttribute) yield* measured(m.geometry); } for (const p of pieces) for (const q of p.parts) { this.shade(q.mesh.material as THREE.MeshStandardMaterial); yield; } }
  /** a vehicle ran into something hard */
  private crash(r: Drive) {
    const b = r.blow, v = b.hard, body = r.body; if (v < 2.5 || this.t - this.lastCrash < 0.45) return; this.lastCrash = this.t; const dx = b.x / v, dz = b.z / v, s = Math.sin(body.yaw), c = Math.cos(body.yaw), reach = r.half * Math.abs(dx * s + dz * c) + r.wide * Math.abs(dx * c - dz * s), y = body.pos.y, ex = body.pos.x + dx * reach, ez = body.pos.z + dz * reach;
    this.noise.crash('metal', Math.min(1, v / 11)); if (v > 4) this.marks.puff(2, ex, y + 0.6, ez, Math.min(16, v * 1.5), 4, 0.012, 0.45); if (r.car && v > 5) { this.shatterBits(ex, y + 0.7, ez, dx, dz); }
    let broken = false; for (const [h, off] of [[0.6, 0], [1.5, 0.5], [1.5, -0.5]] as const) { const hit = this.look(body.pos.x - dz * off, y + h, body.pos.z + dx * off, dx, dz, reach + 1.1); if (!hit) continue; if (hit.glass) { if (!broken) { this.pane(hit, v, dx * v, dz * v); broken = true; } } else if (h < 1 && r.car) { const over = this.look(body.pos.x, y + 1.15, body.pos.z, dx, dz, reach + 1.1), size = Math.min(over?.glass ? 0.6 : 1.25, 0.4 + v * 0.065); /* stays below a window sill */ this.marks.scar(false, hit.p, hit.n, size); this.shatter(false, hit.p, hit.n, Math.min(1.2, 0.45 + v * 0.06), dx * v, dz * v, Math.round(4 + v)); this.marks.puff(1, hit.p.x + hit.n.x * 0.3, hit.p.y, hit.p.z + hit.n.z * 0.3, Math.min(16, 4 + v), 2.2, 0.55, 2); this.noise.crash('stone', Math.min(1, v / 10)); } }
  }
  /** bits of lamp glass from the vehicle itself */
  private shatterBits(x: number, y: number, z: number, dx: number, dz: number) { this.shatter(true, new THREE.Vector3(x, y, z), new THREE.Vector3(-dx, 0, -dz), 0.28, dx * 6, dz * 6, 9); this.noise.crash('glass', 0.4); }
  /** pupils sit right behind it: such a window holds */
  private taken(hit: { p: THREE.Vector3; n: THREE.Vector3 }) { return this.people.guests.some(q => { const dx = q.pos.x - hit.p.x, dz = q.pos.z - hit.p.z; return Math.abs(q.pos.y - hit.p.y) < 3 && dx * hit.n.x + dz * hit.n.z < 0.3 && Math.hypot(dx, dz) < 10; }); }
  private pane(hit: { p: THREE.Vector3; n: THREE.Vector3 }, v: number, vx: number, vz: number) { if (this.taken(hit)) { this.noise.crash('glass', 0.15); return; } this.marks.scar(true, hit.p, hit.n, Math.min(0.95, 0.45 + v * 0.03)); this.shatter(true, hit.p, hit.n, 0.8, -vx * 0.6, -vz * 0.6); this.noise.crash('glass', 0.9); this.totalBroken++; this.onBreak?.('glass', 1); }

  /* ---- each picture ---- */
  /** before the vehicle moves: what is about to be run down lets go, so that it flies instead of standing like a wall */
  ahead(dt: number, r: Drive) {
    const b = r.body, s = Math.sin(b.yaw), c = Math.cos(b.yaw), v = Math.abs(r.v), way = Math.sign(r.v), w = r.wide + 0.06;
    for (const p of this.stands.keys()) { const h = HOLD[p.kind], need = h.v * (r.car ? 1 : p.kind === 'bins' ? 1.6 : 9); if (v < need) continue; const dx = p.x - b.pos.x, dz = p.z - b.pos.z; if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue; const turn = p.ry - b.yaw, [L, D] = p.kind === 'bench' ? [0.87, 0.3] : p.kind === 'bins' ? [0.51, 0.24] : [0.16, 0.16], A = Math.abs(L * Math.sin(turn)) + Math.abs(D * Math.cos(turn)), B = Math.abs(L * Math.cos(turn)) + Math.abs(D * Math.sin(turn)), along = (dx * s + dz * c) * way, side = Math.abs(dx * c - dz * s); if (side > w + B || along < -r.half - A || along > r.half + A + v * dt * 2 + 0.12) continue; this.snap(p, s * r.v, c * r.v); r.slow(1 - h.cost * (r.car ? 1 : 2)); r.jolt = Math.max(r.jolt, h.cost * 1.6); }
  }
  private exhaust(r: Drive) {
    const b = r.body, s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    if (r.boosting) {
      const pipes = b.kind === 5 ? [-0.42, 0.42] : [0];
      for (const off of pipes) {
        const px = b.pos.x - s * (r.half + 0.1) + c * off, pz = b.pos.z - c * (r.half + 0.1) - s * off;
        this.marks.puff(5, px, b.pos.y + (r.car ? 0.34 : 0.42), pz, 2, 1.3, r.car ? 0.22 : 0.14, 0.2, -s * 5.5, -c * 5.5, this.flame < 0 ? 0 : Math.max(0.001, hueNow(this.flame, performance.now() / 1000)));
      }
    }
    if (r.car && b.hurt) {
      const dmg = Math.max(b.hurt.x, b.hurt.y, b.hurt.z, b.hurt.w);
      if (dmg > 0.55 && Math.random() < (dmg - 0.45) * 0.55) {
        const hx = b.pos.x + s * (r.half * 0.68), hz = b.pos.z + c * (r.half * 0.68);
        this.marks.puff(0, hx, b.pos.y + (b.kind === 6 ? 1.2 : 0.95), hz, 1, 0.7, 0.36, 1.4, -s * 0.6, -c * 0.6, 0, 1.1);
      }
    }
  }
  update(dt: number, x: number, z: number, ride: Drive | null) {
    if (!this.surveyed) { this.survey ??= this.measure(); const end = performance.now() + 0.7; while (performance.now() < end) if (this.survey.next().done) { this.surveyed = true; this.survey = null; break; } }
    this.t += dt; this.due -= dt; if (this.due <= 0) { this.due = 0.25; this.near(x, z); }
    if (ride) { this.crash(ride); this.tyres(ride); this.exhaust(ride); } else for (let i = 0; i < 4; i++) this.marks.rub(i, 0, 0, 0, 0, 0);
    // vehicles that were knocked away knock over what they reach
    for (const l of this.ph.loose.values()) { if (l.body.isSleeping()) continue; const u = l.body.linvel(), v = Math.hypot(u.x, u.z), q = l.body.translation(), car = isCar(l.v.kind); for (const p of this.stands.keys()) if (v > HOLD[p.kind].v * (car ? 1 : 4) && Math.hypot(p.x - q.x, p.z - q.z) < (car ? carSpec(l.v.kind).L / 2 : 0.9) + 0.3) { this.snap(p, u.x, u.z); break; } }
    for (const t of this.ph.toys) { // a ball through a window
      if (t.kind !== 'ball' || !t.body.isEnabled()) continue; const u = t.body.linvel(), w = this.rolled.get(t.body), p = t.body.translation(); if (w) { const was = Math.hypot(w.x, w.z), lost = Math.hypot(w.x - u.x, w.z - u.z); if (was > 6.5 && lost > 5 && !this.ph.net(p.x, p.z)) { const hit = this.look(p.x, p.y, p.z, w.x, w.z, 1.7); if (hit?.glass) this.pane(hit, was, w.x, w.z); } w.set(u.x, u.y, u.z); } else this.rolled.set(t.body, new THREE.Vector3(u.x, u.y, u.z)); }
    this.wedge(ride); for (const c of [...this.chunks]) this.move(c, dt, x, z);
    const H = this.hut; if (H.bodies.length) { if (H.fallen) { const cars = cars4(this.ph, ride); for (const b of H.bodies) { const was = b.collider(0).collisionGroups() === GROUP.under, k = tuck(b.translation(), 0.4, was, cars); if (k.close && ride?.car) ride.littered = true; if (k.under !== was) b.collider(0).setCollisionGroups(k.under ? GROUP.under : GROUP.junk); } } let moved = false, pose = false; H.bodies.forEach((b, i) => { if (b.isSleeping()) return; pose = true; const p = b.translation(), r = b.rotation(), s = _v.setFromMatrixScale(H.at[i]).clone(); H.mesh.setMatrixAt(i, _m.compose(new THREE.Vector3(p.x, p.y, p.z), _q.set(r.x, r.y, r.z, r.w), s)); if (!H.fallen && Math.hypot(p.x - H.at[i].elements[12], p.z - H.at[i].elements[14]) > 0.2) moved = true; }); if (pose) H.mesh.instanceMatrix.needsUpdate = true; if (moved) { H.fallen = true; this.wall(false); this.noise.crash('stone', 1); this.marks.puff(1, HUT.x, 0.8, HUT.z, 34, 3.2, 1.1, 3.4); this.totalBroken += 4; this.onBreak?.('hut', 3); } }
    this.marks.update(dt, (a, b) => this.ph.floor(a, b));
  }
  /** what gets under a car is run over; a real one would crush it, here it must not throw the car about */
  private wedge(ride: Drive | null) {
    const cars = cars4(this.ph, ride); if (ride?.car) ride.littered = false;
    for (const c of this.chunks) {
      const { under, close } = tuck(c.body.translation(), c.r, !!c.under, cars); if (close && ride?.car) ride.littered = true; if (c.tall > 2) continue; if (under !== !!c.under) { c.under = under; for (let i = 0; i < c.body.numColliders(); i++) c.body.collider(i).setCollisionGroups(under ? GROUP.under : GROUP.junk); }
    }
  }
  private move(c: Chunk, dt: number, x: number, z: number) {
    c.age += dt; const b = c.body, p = b.translation(); if (p.y < -4) { this.drop(c); return; } if (c.shard && (c.age > 40 || Math.hypot(p.x - x, p.z - z) > 60)) { this.drop(c); return; }
    const r = b.rotation(); c.mesh.position.set(p.x, p.y, p.z); c.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    if (b.isSleeping()) { if (!c.shard && !c.block) this.lie(c); if (c.mass > 2) for (const q of this.people.list) if (q.leap && Math.abs(q.pos.x - p.x) < 6 && Math.abs(q.pos.z - p.z) < 6) this.spare(c, q.pos.x, q.pos.z); return; } if (c.block && Math.hypot(b.linvel().x, b.linvel().z) > 0.3) { this.grid.free4(c.block); c.block = null; }
    if (c.bulbs?.visible) { const up = 1 - 2 * (r.x * r.x + r.z * r.z); if (up < 0.22) { c.bulbs.visible = false; const h = _v.set(0, c.tall / 2, 0).applyQuaternion(c.mesh.quaternion).clone(); this.shatter(true, new THREE.Vector3(p.x + h.x, Math.max(0.15, p.y + h.y), p.z + h.z), new THREE.Vector3(h.x, 0, h.z).normalize(), 0.4, 0, 0, 12); this.noise.crash('glass', 0.7); } }
    if (c.mass < 2) return; const u = b.linvel(), v = Math.hypot(u.x, u.z), top = c.tall > 2 ? _v.set(0, 1, 0).applyQuaternion(c.mesh.quaternion).clone() : null; // whoever is in the way of it jumps aside; it never strikes anybody
    for (const q of this.people.list) { const dx = q.pos.x - p.x, dz = q.pos.z - p.z; if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue; this.spare(c, q.pos.x, q.pos.z); const d = Math.hypot(dx, dz);
      if (top) { const l = Math.hypot(top.x, top.z), along = l > 0.02 ? (dx * top.x + dz * top.z) / l : 0; if (l > 0.02 && along > -c.tall / 2 && along < c.tall / 2 + 0.6) { const off = (dx * top.z - dz * top.x) / l; if (Math.abs(off) < 0.9) this.people.startle(q, Math.sign(off) || 1, Math.atan2(top.x, top.z), this.room); } }
      if (v > 0.8 && dx * u.x + dz * u.z > 0) { const off = (dx * u.z - dz * u.x) / v; if (d < 1 + v * 0.7 && Math.abs(off) < c.r + 0.4) this.people.startle(q, Math.sign(off) || 1, Math.atan2(u.x, u.z), this.room); if (d < c.r + 0.35 + v * dt * 2 && !top) b.setLinvel({ x: 0, y: Math.min(0, u.y), z: 0 }, true); } }
  }
  private room = (x: number, z: number) => this.levels.free(x, this.levels.ground(x, z, 0), z, 0.25) && !this.chunks.some(c => { if (c.mass < 2) return false; const g = this.gap(c, x, z); return !!g && g.d < 0.6; });
  /** how far a place is from the body of a piece, seen from above, and which way leads off; null when that part hangs over head height */
  private gap(c: Chunk, x: number, z: number) {
    const p = c.body.translation(); let px = p.x, py = p.y, pz = p.z, wide = Math.min(0.5, c.r); if (c.tall > 2) { wide = 0.12; const r = c.body.rotation(), t = _w.set(0, c.tall / 2, 0).applyQuaternion(_q.set(r.x, r.y, r.z, r.w)), l = t.x * t.x + t.z * t.z, u = l > 1e-4 ? THREE.MathUtils.clamp(((x - px) * t.x + (z - pz) * t.z) / l, -1, 1) : 0; px += t.x * u; py += t.y * u; pz += t.z * u; if (l < 0.02) py = 1; }
    if (py - wide > 2.9) return null; const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz) || 1e-3; return { d: d - wide, x: dx / d, z: dz / d };
  }
  /** a last resort: whatever comes too near to somebody slides off sideways instead of touching */
  private spare(c: Chunk, x: number, z: number) {
    const g = this.gap(c, x, z); if (!g || g.d > 0.46) return; const p = c.body.translation(), k = Math.min(0.46 - g.d, 0.16), u = c.body.linvel(), into = Math.min(0, u.x * g.x + u.z * g.z); c.body.setTranslation({ x: p.x + g.x * k, y: p.y, z: p.z + g.z * k }, true); c.body.setLinvel({ x: u.x - g.x * into, y: u.y, z: u.z - g.z * into }, true);
  }
  /** come to rest: anything higher than a step is in the way of walkers */
  private lie(c: Chunk) {
    c.block = []; const g = c.own; if (!g) return; const P = g.attributes.position, M = c.mesh.matrixWorld.compose(c.mesh.position, c.mesh.quaternion, _one), step = Math.max(1, Math.floor(P.count / 1500)); for (let i = 0; i < P.count; i += step) { _v.fromBufferAttribute(P, i).applyMatrix4(M); if (_v.y - this.ph.floor(_v.x, _v.z) < 0.4 || _v.y > 1.9) continue; if (this.people.list.some(q => Math.hypot(q.pos.x - _v.x, q.pos.z - _v.z) < 0.5) || Math.hypot(this.people.keep.x - _v.x, this.people.keep.z - _v.z) < 0.7) continue; const k = this.grid.hold(_v.x, _v.z); if (k >= 0) c.block.push(k); }
  }
  private tyres(r: Drive) {
    let loud = 0; const snow = this.ph.slippery; for (let i = 0; i < 4; i++) { const k = r.slide[i > 1 ? 1 : 0], on = Math.min(0.75, Math.max(0, k - 0.8) * 0.28); loud = Math.max(loud, k); r.tread(i, _v); const y = this.ph.floor(_v.x, _v.z); if (this.levels.open(_v.x, 0, _v.z) !== 'out') { this.marks.rub(i, 0, 0, 0, 0, 0); continue; } this.marks.rub(i, _v.x, y, _v.z, r.car ? 0.1 : 0.035, snow ? 0 : on); if (on > 0.3 && r.car && Math.random() < 0.35) this.marks.puff(0, _v.x, y + 0.12, _v.z, 1, 0.6, 0.42, 1.5, 0, 0); } this.noise.skid(snow ? 0 : Math.min(1, Math.max(0, loud - 0.9) / 4));
  }
}

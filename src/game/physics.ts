import type RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { file } from '../core/files';
import type { Levels } from '../core/levels';
import { Grid } from '../core/walk';
import { LAKE, WATER_Y, bridgeDeck } from '../world/lake';
import type { People, Someone } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec, isCar } from '../world/vehicles';

/* Weight, momentum and collisions (Rapier, a rigid-body engine in WebAssembly, see scripts/physics/pack.mjs).

   The ground is laid out in tiles around the player: a height field taken from the paving, and upright walls along the outline of
   everything the walking grid calls blocked. Vehicles standing about are loose bodies: hit, they slide or fall over. Those in the
   traffic keep to their lanes and are only felt. Nobody is ever pushed: vehicles stop short of people (drive.ts, `spare` here). */
export type Engine = typeof RAPIER;
export const G = 9.81;
const TILE = 32, STEP = 0.5, CELL = 0.25, NEAR = 44, FAR = 80, MAX_H = 1 / 60, DRIVE_H = 1 / 120;
/** what a body is, and what it meets */
export const IS = { floor: 1, wall: 2, shore: 4, span: 8, car: 16, bike: 32, toy: 64, person: 128, hero: 256, junk: 512 } as const;
const meets = (is: number, what: number) => ((is << 16) | what) >>> 0;
export const GROUP = {
  floor: meets(IS.floor, 0xffff), wall: meets(IS.wall, 0xffff), shore: meets(IS.shore, 0xffff), span: meets(IS.span, 0xffff),
  car: meets(IS.car, IS.floor | IS.wall | IS.shore | IS.span | IS.car | IS.bike | IS.toy | IS.junk), bike: meets(IS.bike, IS.floor | IS.wall | IS.shore | IS.car | IS.bike | IS.toy | IS.junk),
  /** a car somebody drives: its plain box, and the outline that only loose pieces meet */ shell: meets(IS.car, IS.floor | IS.wall | IS.shore | IS.span | IS.car | IS.bike | IS.toy), skin: meets(IS.car, IS.junk),
  toy: meets(IS.toy, 0xffff & ~(IS.shore | IS.span)), person: meets(IS.person, IS.toy), hero: meets(IS.hero, IS.toy), wheel: meets(IS.car, IS.floor),
  /** pieces of what was knocked down (wreck.ts): never touch anybody */ junk: meets(IS.junk, IS.floor | IS.wall | IS.car | IS.bike | IS.toy | IS.junk), /** the same, run over: rolls under the car without lifting it */ under: meets(IS.junk, IS.floor | IS.wall | IS.junk), /** and what still stands */ post: meets(IS.wall, IS.car | IS.bike | IS.toy | IS.junk),
};
export const MASS = [1400, 1650, 1500, 120, 60, 1280, 5800]; // sedan, suv, van, ridden bike, parked bike, sport, bus

let engine: Promise<Engine> | null = null;
/** the engine is a file of its own, fetched after everything one can already look at */
export const loadEngine = () => (engine ??= file('physics').then(async () => { const E = ((window as any).__PHYSICS?.default ?? (window as any).__PHYSICS) as Engine; await E.init(); return E; }).catch(e => { engine = null; throw e; }));

/** Sheet metal gives way where it was hit; (dx, dz): the speed it lost in the blow. */
export function dent(v: Vehicle, dx: number, dz: number) {
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw), a = dx * s + dz * c, b = dx * c - dz * s, k = Math.min(0.6, Math.max(0, Math.hypot(a, b) - 1.2) / 13), h = (v.hurt ??= new THREE.Vector4(0, 0, 0, 0)); if (k <= 0) return;
  if (Math.abs(a) > Math.abs(b) * 0.7) { if (a > 0) h.x = Math.min(1, h.x + k); else h.y = Math.min(1, h.y + k); } if (Math.abs(b) > Math.abs(a) * 0.7) { if (b > 0) h.z = Math.min(1, h.z + k); else h.w = Math.min(1, h.w + k); }
}

/** something light lying about: a ball or a traffic cone */
export type Toy = { kind: 'ball' | 'cone'; body: RigidBody; r: number; home: THREE.Vector3; rest: number; wet: boolean };
type Loose = { v: Vehicle; body: RigidBody; at: THREE.Vector3 };
type Rider = { v: Vehicle; body: RigidBody };
const BALL = 0.11, CONE = 0.7;
const _w = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class Physics {
  readonly world: World; readonly toys: Toy[] = []; /** nets of goals: no higher than they look */ net: (x: number, z: number) => boolean = () => false; /** snow on the ground */ slippery = false; /** rain on the ground */ wetRoad = false; /** the vehicle the player drives, moved by drive.ts */ own: Vehicle | null = null; /** and its body */ driven: RigidBody | null = null; /** runs before every small step */ before: ((h: number) => void) | null = null;
  private tiles = new Map<string, Collider[]>(); readonly loose = new Map<Vehicle, Loose>(); private flow = new Map<Vehicle, Rider>(); private rivals = new Map<Vehicle, Rider>(); private folk = new Map<Someone, RigidBody>(); private hero: RigidBody; private heroOn = false; private speeds = new WeakMap<Vehicle, { x: number; z: number }>(); private due = 0; private lake: Grid;

  constructor(readonly E: Engine, readonly grid: Grid, readonly levels: Levels, readonly people: People, private traffic: Traffic) {
    this.world = new E.World({ x: 0, y: -G, z: 0 });
    // Higher solver precision keeps multi-story stacks, dominoes, and 4-wheel suspensions rock-solid
    if (this.world.integrationParameters) {
      this.world.integrationParameters.numSolverIterations = 8;
      if ('numAdditionalFrictionIterations' in this.world.integrationParameters) {
        (this.world.integrationParameters as { numAdditionalFrictionIterations: number }).numAdditionalFrictionIterations = 4;
      }
    }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of LAKE) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
    this.lake = new Grid(x0 - 1, z0 - 1, x1 + 1, z1 + 1, CELL); this.lake.fill(LAKE);
    this.hero = this.world.createRigidBody(E.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -60, 0));
    this.world.createCollider(E.ColliderDesc.capsule(0.55, 0.22).setCollisionGroups(GROUP.hero).setFriction(0.3).setRestitution(0.1), this.hero);
  }

  /** Register active GT Race rival vehicles as real kinematic Rapier bodies so bumper-to-bumper contact feels physical */
  syncRivals(activeRivals: Vehicle[]) {
    const keep = new Set(activeRivals);
    for (const [v, r] of this.rivals) {
      if (!keep.has(v)) { this.world.removeRigidBody(r.body); this.rivals.delete(v); }
    }
    const E = this.E;
    for (const v of activeRivals) {
      if (this.rivals.has(v)) continue;
      this.put(v);
      const c = carSpec(v.kind);
      const body = this.world.createRigidBody(E.RigidBodyDesc.kinematicPositionBased().setTranslation(v.pos.x, v.pos.y, v.pos.z));
      this.world.createCollider(
        E.ColliderDesc.roundCuboid(c.W / 2 - 0.08, 0.54, c.L / 2 - 0.08, 0.08).setTranslation(0, 0.64, 0).setFriction(0.28).setRestitution(0.22).setCollisionGroups(GROUP.car),
        body,
      );
      this.rivals.set(v, { v, body });
    }
  }

  /** Live-update Rapier world gravity (e.g. 1.62 m/s² Moon Gravity from TITAN PRO Studio) */
  setGravity(g: number) {
    this.world.gravity = { x: 0, y: -Math.max(0.5, g), z: 0 };
  }

  /** True if (x, z) lies inside Zhuangyuan Lake water surface (excluding bridges) */
  isWater(x: number, z: number) { return this.wet(x, z) && bridgeDeck(x, z) === null; }

  /* ---- the ground ---- */
  private wet(x: number, z: number) { const L = this.lake; return x > L.x0 && z > L.z0 && x < L.x0 + L.w * CELL && z < L.z0 + L.h * CELL && L.blocked(x, z); }
  /** height of what wheels and balls roll on */
  floor(x: number, z: number) {
    let d = bridgeDeck(x, z); if (d === null && this.wet(x, z)) d = bridgeDeck(x, z + STEP) ?? bridgeDeck(x, z - STEP); // the deck goes on under its balustrades
    return d ?? (this.wet(x, z) ? WATER_Y - 1 : this.people.ground(x, z, 0.37)); // as in the walking grid: what is higher than 0.38 is in the way, not underfoot
  }
  private job: { i: number; j: number; run: Generator<void> } | null = null;
  private finish(i: number, j: number) { const q = this.job?.i === i && this.job.j === j ? this.job.run : this.tile(i, j); if (q === this.job?.run) this.job = null; while (!q.next().done); }
  /** tiles reach the player before he reaches their edge: laid a little in every picture (a whole one takes 30 ms), at once only where he already stands */
  private lay(x: number, z: number, all = false) {
    const c = (v: number) => Math.floor(v / TILE); let best: [number, number] | null = null, bd = NEAR;
    for (let i = c(x - NEAR); i <= c(x + NEAR); i++) for (let j = c(z - NEAR); j <= c(z + NEAR); j++) { if (this.tiles.has(i + ',' + j)) continue; const d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE)); if (d < (all ? 12 : 4)) this.finish(i, j); else if (d < bd) { bd = d; best = [i, j]; } }
    if (best && !this.job) this.job = { i: best[0], j: best[1], run: this.tile(...best) };
    if (this.job) for (const end = performance.now() + 1.5; ;) { if (this.job.run.next().done) { this.job = null; break; } if (performance.now() >= end) break; }
    if (!best && !this.job && this.tiles.size > 24) for (const [k, list] of this.tiles) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - z) > FAR + TILE) { for (const q of list) this.world.removeCollider(q, false); this.tiles.delete(k); } }
  }
  laid(x: number, z: number) { return this.tiles.has(Math.floor(x / TILE) + ',' + Math.floor(z / TILE)); }
  private *tile(i: number, j: number): Generator<void> {
    const E = this.E, x0 = i * TILE, z0 = j * TILE, n = TILE / STEP, h = new Float32Array((n + 1) * (n + 1)), list: Collider[] = [];
    for (let a = 0; a <= n; a++) { for (let b = 0; b <= n; b++) h[a * (n + 1) + b] = this.floor(x0 + a * STEP, z0 + b * STEP); yield; }
    list.push(this.world.createCollider(E.ColliderDesc.heightfield(n, n, h, { x: TILE, y: 1, z: TILE }, E.HeightFieldFlags.FIX_INTERNAL_EDGES).setTranslation(x0 + TILE / 2, 0, z0 + TILE / 2).setFriction(0.8).setCollisionGroups(GROUP.floor)));
    // what stands on it, cell by cell with one row beyond the edges
    const m = TILE / CELL + 1, low = new Uint8Array(m * m), shore = new Uint8Array(m * m), span = new Uint8Array(m * m), high = new Uint8Array(m * m), nets = new Uint8Array(m * m);
    for (let b = 0; b < m; b++) { yield; for (let a = 0; a < m; a++) {
      const x = x0 + (a + 0.5) * CELL, z = z0 + (b + 0.5) * CELL, k = b * m + a;
      if (this.grid.light(x, z)) continue; // lamps, benches and bins have bodies of their own, see wreck.ts
      if (!this.grid.blocked(x, z)) { if (this.levels.open(x, 0, z) !== 'out') low[k] = high[k] = 1; continue; }
      if (this.net(x, z)) nets[k] = 1; else if (bridgeDeck(x, z) !== null) span[k] = 1; else if (this.wet(x, z) && !this.grid.tall(x, z)) shore[k] = 1; else { low[k] = 1; if (this.grid.tall(x, z)) high[k] = 1; }
    } }
    for (const [cells, top, group] of [[low, 1.05, GROUP.wall], [high, 9, GROUP.wall], [shore, 1.05, GROUP.shore], [span, 1.05, GROUP.span], [nets, 2.45, GROUP.wall]] as [Uint8Array, number, number][]) {
      yield; const w = outline(cells, m); if (!w.length) continue; const pos: number[] = [], idx: number[] = [];
      for (const line of w) for (let k = 0; k < line.length; k++) { const [a, b] = line[k], v = pos.length / 3; pos.push(x0 + a * CELL, -1.7, z0 + b * CELL, x0 + a * CELL, top, z0 + b * CELL); if (k) idx.push(v - 2, v, v + 1, v - 2, v + 1, v - 1); }
      list.push(this.world.createCollider(E.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx), E.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0.25).setRestitution(0.1).setCollisionGroups(group)));
    }
    this.tiles.set(i + ',' + j, list);
  }

  /** static sloped stunt ramp that vehicle wheels can drive up smoothly */
  ramp(x: number, y: number, z: number, yaw: number, w: number, h: number, l: number) {
    const E = this.E, hw = w / 2, hl = l / 2;
    const pts = new Float32Array([
      -hw, 0, -hl, hw, 0, -hl,
      -hw, 0, hl, hw, 0, hl,
      -hw, h, hl, hw, h, hl,
    ]);
    const q = _q.setFromAxisAngle(Y, yaw);
    const desc = E.ColliderDesc.convexHull(pts);
    if (!desc) return null;
    return this.world.createCollider(desc.setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setFriction(0.95).setCollisionGroups(GROUP.floor));
  }

  /** static tilted deck plank for 360° stunt loops */
  deck(x: number, y: number, z: number, rx: number, ry: number, rz: number, w: number, t: number, l: number) {
    const q = _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
    return this.world.createCollider(
      this.E.ColliderDesc.cuboid(w / 2, t / 2, l / 2)
        .setTranslation(x, y, z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(1.05)
        .setCollisionGroups(GROUP.floor),
    );
  }

  /** radial impulse on loose vehicles and toys (for air cannon / gadgets); people are never struck */
  blast(ox: number, oy: number, oz: number, radius: number, strength: number, lift = 0.45, extra?: RigidBody[]) {
    const push = (body: RigidBody, cap: number, massScale = 1) => {
      if (!body.isEnabled()) return;
      const p = body.translation(), dx = p.x - ox, dy = p.y - oy, dz = p.z - oz, d = Math.hypot(dx, dy, dz);
      if (d > radius || d < 0.01) return;
      const fall = (1 - d / radius) ** 1.35, dv = Math.min(cap, strength * massScale * fall / Math.max(1, Math.sqrt(body.mass())));
      const ux = dx / d, uz = dz / d, u = body.linvel();
      body.wakeUp();
      const spin = dv * (body.mass() > 300 ? 0.14 : 0.65);
      body.setLinvel({ x: u.x + ux * dv, y: u.y + Math.max(0.32, dy / d + lift) * dv * 0.72, z: u.z + uz * dv }, true);
      body.setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin }, true);
    };
    const boost = Math.sqrt(Math.max(1, strength / 115));
    for (const l of this.loose.values()) push(l.body, 10.5 * boost, 3.2);
    for (const t of this.toys) push(t.body, 22 * boost, 1);
    if (extra) for (const b of extra) push(b, 16 * boost, 1.25);
  }

  /* ---- vehicles that nobody drives ---- */
  private stand(v: Vehicle) {
    const E = this.E, car = isCar(v.kind), m = MASS[car ? v.kind : 4], q = _q.setFromEuler(_e.set(v.lie?.x ?? 0, v.yaw, v.lie?.y ?? 0, 'YXZ'));
    const body = this.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(v.pos.x, v.pos.y + 0.01, v.pos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.05).setAngularDamping(car ? 0.6 : 0.4).setCcdEnabled(!car));
    if (car) { const c = carSpec(v.kind), tall = v.kind === 6 ? 2.65 : v.kind === 5 ? 1.15 : v.kind ? 1.6 : 1.35, r = 0.1; this.world.createCollider(E.ColliderDesc.roundCuboid(c.W / 2 - r, tall / 2 - r, c.L / 2 - r, r).setTranslation(0, tall / 2, 0).setMassProperties(m, { x: 0, y: 0.5 - tall / 2, z: 0 }, { x: m * (c.L ** 2 + tall ** 2) / 12, y: m * (c.L ** 2 + c.W ** 2) / 12, z: m * (c.W ** 2 + tall ** 2) / 12 }, { x: 0, y: 0, z: 0, w: 1 }).setFriction(0.62).setCollisionGroups(GROUP.car), body); }
    else { // on its stand: narrow at the ground, so a good knock tips it over
      const hull: number[] = []; for (const z of [-0.84, 0.84]) hull.push(-0.17, 0, z * 0.75, 0.17, 0, z * 0.75, -0.2, 0.62, z, 0.2, 0.62, z); hull.push(-0.31, 1.0, 0.32, 0.31, 1.0, 0.32, -0.13, 0.78, -0.6, 0.13, 0.78, -0.6);
      this.world.createCollider(E.ColliderDesc.convexHull(new Float32Array(hull))!.setMassProperties(m, { x: 0, y: 0.42, z: 0 }, { x: 17, y: 16, z: 6 }, { x: 0, y: 0, z: 0, w: 1 }).setFriction(0.5).setRestitution(0.05).setCollisionGroups(GROUP.bike), body);
    }
    body.sleep(); const l: Loose = { v, body, at: v.pos.clone() }; this.loose.set(v, l); return l;
  }
  private put(v: Vehicle) { const l = this.loose.get(v); if (l) { this.world.removeRigidBody(l.body); this.loose.delete(v); } }
  /** the player gets in: from now on drive.ts has a body of its own for it */
  take(v: Vehicle) { this.put(v); this.own = v; v.from = undefined; }
  /** he gets out: it stands there again, or rockets forward as a GTA ghost-car missile if bailed out at speed! */
  leave(v: Vehicle, vx = 0, vy = 0, vz = 0) {
    if (this.own === v) this.own = null;
    this.put(v);
    const l = this.stand(v);
    if (Math.hypot(vx, vz) > 1.5) {
      l.body.wakeUp();
      l.body.setLinvel({ x: vx, y: vy, z: vz }, true);
      this.speeds.set(v, { x: vx, z: vz });
    }
  }
  /** it was put somewhere else */
  moved(v: Vehicle) { this.put(v); }
  /** dynamic non-pedestrian bodies (parked vehicles & sports toys) eligible for Gravity Beam levitation */
  getLooseBodies(): RigidBody[] {
    const out: RigidBody[] = [];
    for (const l of this.loose.values()) if (l.body.isEnabled()) out.push(l.body);
    for (const t of this.toys) if (t.body.isEnabled()) out.push(t.body);
    return out;
  }

  private around(x: number, z: number) {
    for (const v of this.traffic.all) {
      const d = Math.hypot(v.pos.x - x, v.pos.z - z); if (v === this.own || this.rivals.has(v)) continue; if (v.from && d > 85 && this.traffic.rejoin(v)) continue;
      if (v.lane) { const f = this.flow.get(v); if (d < 34 && !f) { const E = this.E, car = isCar(v.kind), c = carSpec(v.kind), body = this.world.createRigidBody(E.RigidBodyDesc.kinematicPositionBased().setTranslation(v.pos.x, v.pos.y, v.pos.z)); this.world.createCollider((car ? E.ColliderDesc.roundCuboid(c.W / 2 - 0.1, 0.55, c.L / 2 - 0.1, 0.1) : E.ColliderDesc.cuboid(0.28, 0.6, 0.85)).setTranslation(0, 0.75, 0).setFriction(0.3).setCollisionGroups(car ? GROUP.car : GROUP.bike), body); this.flow.set(v, { v, body }); } else if (d > 40 && f) { this.world.removeRigidBody(f.body); this.flow.delete(v); } continue; }
      const l = this.loose.get(v); if (!l && d < 26 && !(v.flags & 1) && this.laid(v.pos.x, v.pos.z)) this.stand(v); else if (l && d > 34) this.put(v);
    }
    // people near the player or near a rolling ball
    const want = new Set<Someone>(); for (const s of this.people.list) { const near = (px: number, pz: number, r: number) => Math.abs(s.pos.x - px) < r && Math.abs(s.pos.z - pz) < r; if (near(x, z, 9) || this.toys.some(t => { if (!t.body.isEnabled() || t.body.isSleeping()) return false; const p = t.body.translation(); return near(p.x, p.z, 8); })) want.add(s); }
    for (const [s, b] of this.folk) if (!want.has(s)) { this.world.removeRigidBody(b); this.folk.delete(s); }
    for (const s of want) if (!this.folk.has(s) && this.folk.size < 40) { const b = this.world.createRigidBody(this.E.RigidBodyDesc.kinematicPositionBased().setTranslation(s.pos.x, s.pos.y + 0.8, s.pos.z)); this.world.createCollider(this.E.ColliderDesc.capsule(0.56, 0.22).setCollisionGroups(GROUP.person).setFriction(0.3), b); this.folk.set(s, b); }
    for (const t of this.toys) { const p = t.body.translation(), on = Math.hypot(p.x - x, p.z - z) < 60 && this.laid(p.x, p.z); if (on !== t.body.isEnabled()) t.body.setEnabled(on); }
  }

  /* ---- things to kick ---- */
  toy(kind: Toy['kind'], x: number, z: number) {
    const E = this.E, ball = kind === 'ball', home = new THREE.Vector3(x, this.floor(x, z) + (ball ? BALL : 0) + 0.005, z), body = this.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setCcdEnabled(true).setAngularDamping(ball ? 0.1 : 0.8)), max = E.CoefficientCombineRule.Max;
    if (ball) this.world.createCollider(E.ColliderDesc.ball(BALL).setMass(0.43).setRestitution(0.72).setRestitutionCombineRule(max).setFriction(0.6).setCollisionGroups(GROUP.toy), body);
    else { const s = 0.18, p: number[] = []; for (const y of [0, 0.03]) for (const a of [-s, s]) for (const b of [-s, s]) p.push(a, y, b); for (let k = 0; k < 8; k++) p.push(Math.cos(k * Math.PI / 4) * 0.03, CONE, Math.sin(k * Math.PI / 4) * 0.03); this.world.createCollider(E.ColliderDesc.convexHull(new Float32Array(p))!.setMassProperties(2.2, { x: 0, y: 0.17, z: 0 }, { x: 0.08, y: 0.03, z: 0.08 }, { x: 0, y: 0, z: 0, w: 1 }).setRestitution(0.15).setFriction(0.7).setCollisionGroups(GROUP.toy), body); }
    body.setEnabled(false); const t: Toy = { kind, body, r: ball ? BALL : 0.2, home, rest: 0, wet: false }; this.toys.push(t); return t;
  }
  /** back to where it belongs */
  home(t: Toy) { t.body.setTranslation(t.home, true); t.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); t.rest = 0; t.wet = false; }
  /** a fixed bar in the air, for goals */
  bar(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az), q = _q.setFromUnitVectors(Y, d.clone().normalize());
    this.world.createCollider(this.E.ColliderDesc.capsule(d.length() / 2, r).setTranslation((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setRestitution(0.5).setCollisionGroups(GROUP.wall));
  }
  /** Apply realistic Archimedes buoyancy + hydrodynamic drag to any dynamic body in Zhuangyuan Lake */
  applyBuoyancy(body: RigidBody, halfH: number, buoyRatio: number, h: number): boolean {
    if (!body.isEnabled() || body.isSleeping()) return false;
    const p = body.translation();
    if (p.y >= WATER_Y + halfH || !this.wet(p.x, p.z) || bridgeDeck(p.x, p.z) !== null) return false;
    const sub = Math.min(1, (WATER_Y + halfH - p.y) / Math.max(0.2, 2 * halfH));
    const v = body.linvel(), w = body.angvel();
    const drag = Math.exp(-(2.4 + Math.hypot(v.x, v.y, v.z) * 0.22) * sub * h);
    const adrag = Math.exp(-3.2 * sub * h);
    body.setLinvel({ x: v.x * drag, y: (v.y + G * buoyRatio * sub * h) * drag, z: v.z * drag }, true);
    body.setAngvel({ x: w.x * adrag, y: w.y * adrag, z: w.z * adrag }, true);
    return true;
  }

  private air(h: number) {
    for (const t of this.toys) {
      if (!t.body.isEnabled() || t.body.isSleeping()) continue; const p = t.body.translation(), v = t.body.linvel(), s = Math.hypot(v.x, v.y, v.z);
      const under = p.y < WATER_Y + t.r && this.wet(p.x, p.z) && bridgeDeck(p.x, p.z) === null ? Math.min(1, (WATER_Y + t.r - p.y) / (2 * t.r)) : 0; t.wet = under > 0;
      if (under) { const k = Math.exp(-3 * under * h); t.body.setLinvel({ x: v.x * k, y: (v.y + G * 3 * under * h) * k, z: v.z * k }, true); continue; } // floats, a third of it in the water
      if (t.kind !== 'ball' || s < 1e-3) continue;
      // drag of the air, and grass that slowly stops what rolls
      let k = 0.0133 * s * h; if (p.y - this.floor(p.x, p.z) < t.r + 0.03 && Math.abs(v.y) < 0.6) k += Math.min(1, 0.55 * h / s); k = 1 - Math.min(1, k); t.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
    }
    // Hydrodynamic water buoyancy & drag for loose parked cars/bikes knocked or thrown into Zhuangyuan Lake
    for (const l of this.loose.values()) {
      const car = isCar(l.v.kind);
      this.applyBuoyancy(l.body, car ? 0.68 : 0.42, car ? 1.38 : 1.55, h);
    }
  }

  /** the ground around a place, before anything is shown of it */
  settle(x: number, z: number) { this.lay(x, z, true); this.due = 0; }

  /* ---- each picture ---- */
  /** hero: where the player walks, null while he drives */
  step(dt: number, x: number, z: number, hero: THREE.Vector3 | null) {
    this.lay(x, z); this.due -= dt; if (this.due <= 0) { this.due = 0.2; this.around(x, z); }
    const stepCap = this.before ? DRIVE_H : MAX_H;
    const n = Math.max(1, Math.min(10, Math.ceil(dt / stepCap - 0.05))), h = dt / n, place = (b: RigidBody, px: number, py: number, pz: number, k: number) => { const p = b.translation(); if (Math.abs(p.x - px) + Math.abs(p.z - pz) > 3) b.setTranslation({ x: px, y: py, z: pz }, false); else b.setNextKinematicTranslation({ x: p.x + (px - p.x) * k, y: p.y + (py - p.y) * k, z: p.z + (pz - p.z) * k }); };
    if (!hero && this.heroOn) { this.hero.setTranslation({ x: 0, y: -60, z: 0 }, false); this.heroOn = false; }
    this.world.timestep = h;
    for (let i = 0; i < n; i++) {
      const k = 1 / (n - i);
      for (const f of this.flow.values()) { place(f.body, f.v.pos.x, f.v.pos.y, f.v.pos.z, k); f.body.setNextKinematicRotation(_q.setFromAxisAngle(Y, f.v.yaw)); }
      for (const r of this.rivals.values()) { place(r.body, r.v.pos.x, r.v.pos.y, r.v.pos.z, k); r.body.setNextKinematicRotation(_q.setFromAxisAngle(Y, r.v.yaw)); }
      for (const [s, b] of this.folk) place(b, s.pos.x, s.pos.y + 0.8, s.pos.z, k);
      if (hero) { if (!this.heroOn) { this.hero.setTranslation({ x: hero.x, y: hero.y + 0.79, z: hero.z }, false); this.heroOn = true; } else place(this.hero, hero.x, hero.y + 0.79, hero.z, k); }
      this.air(h); this.before?.(h); this.collide(h); const was = this.falls(); this.world.step(); this.crumple(was); this.spare();
    }
    for (const l of this.loose.values()) if (!l.body.isSleeping()) this.read(l);
    for (const t of this.toys) if (t.body.isEnabled()) { const p = t.body.translation(); if (p.y < -4) this.home(t); else if (t.wet || t.body.isSleeping()) { t.rest += dt; const far = Math.hypot(p.x - t.home.x, p.z - t.home.z); if (far > 1 && (t.wet ? t.rest > 8 : t.rest > 90 && Math.hypot(p.x - x, p.z - z) > 25)) this.home(t); } else t.rest = 0; }
  }
  /** a car in the traffic is no wall: run into, it is thrown out of its lane with the speed it had */
  private collide(h: number) {
    const cars = [...this.flow.values()].filter(f => isCar(f.v.kind)); if (!cars.length) return; const hit = (b: RigidBody, half: number, wide: number) => {
      const u = b.linvel(); if (Math.hypot(u.x, u.z) < 2.2) { if (b !== this.driven) return; } const p = b.translation(), r = b.rotation(), f = _w.set(0, 0, 1).applyQuaternion(_q.set(r.x, r.y, r.z, r.w)), l = Math.hypot(f.x, f.z) || 1, ax = f.x / l, az = f.z / l;
      for (const o of cars) {
        const v = o.v; if (!v.lane) continue; const dx = v.pos.x - p.x, dz = v.pos.z - p.z, c = carSpec(v.kind), H = c.L / 2, W = c.W / 2; if (dx * dx + dz * dz > (half + H + 2) ** 2 || p.y > v.pos.y + 2.4) continue; const bx = Math.sin(v.yaw), bz = Math.cos(v.yaw), rx = u.x - bx * v.v, rz = u.z - bz * v.v, d = Math.hypot(dx, dz) || 1, on = (rx * dx + rz * dz) / d; if (on < 1.8) continue;
        const reach = 0.06 + Math.hypot(rx, rz) * h * 1.5, co = Math.abs(ax * bx + az * bz), si = Math.abs(ax * bz - az * bx); // two boxes on the plane: apart along any of their four axes?
        if (Math.abs(dx * ax + dz * az) > half + H * co + W * si + reach || Math.abs(dx * az - dz * ax) > wide + H * si + W * co + reach || Math.abs(dx * bx + dz * bz) > H + half * co + wide * si + reach || Math.abs(dx * bz - dz * bx) > W + half * si + wide * co + reach) continue;
        this.world.removeRigidBody(o.body); this.flow.delete(v); this.traffic.knock(v); const s = this.stand(v); s.body.setLinvel({ x: bx * v.v, y: 0, z: bz * v.v }, true); this.speeds.set(v, { x: bx * v.v, z: bz * v.v }); v.v = 0; this.knocked = Math.max(this.knocked, on);
      }
    };
    if (this.driven && this.own) { const car = isCar(this.own.kind), c = carSpec(this.own.kind); if (car) hit(this.driven, c.L / 2, c.W / 2); } for (const l of [...this.loose.values()]) if (isCar(l.v.kind) && !l.body.isSleeping()) hit(l.body, l.v.half, carSpec(l.v.kind).W / 2);
  }
  /** struck beside its middle a car turns, and the one that struck it a little too: stiff boxes would only push each other along */
  private spin(v: Vehicle, body: RigidBody, dx: number, dz: number) {
    if (!this.driven || !this.own || this.own === v) return; const p = body.translation(), q = this.driven.translation(), rx = (q.x - p.x) / 2, rz = (q.z - p.z) / 2; if (Math.hypot(rx, rz) > (v.half + this.own.half) * 0.62) return;
    const k = THREE.MathUtils.clamp((rz * dx - rx * dz) * 0.3, -2.6, 2.6), share = MASS[v.kind] / MASS[this.own.kind]; for (const [b, a] of [[body, k], [this.driven, k * 0.35 * Math.min(1, share)]] as const) { const w = b.angvel(); b.setAngvel({ x: w.x, y: w.y + a, z: w.z }, true); }
  }
  private falls() { const l: [RigidBody, number][] = []; if (this.driven && this.own && isCar(this.own.kind)) l.push([this.driven, this.driven.linvel().y]); for (const o of this.loose.values()) if (isCar(o.v.kind) && !o.body.isSleeping()) l.push([o.body, o.body.linvel().y]); return l; }
  /** sheet metal swallows a blow instead of throwing the car back up: little of a fall returns, and the slap that sets it rocking is damped */
  private crumple(was: [RigidBody, number][]) {
    for (const [b, vy] of was) { const u = b.linvel(), most = vy < -1.2 ? -vy * 0.1 : Math.max(vy, 0) + 0.45; if (u.y - vy < 0.6) continue; if (u.y > most) b.setLinvel({ x: u.x, y: most, z: u.z }, true); const w = b.angvel(), k = 1 - Math.min(0.55, (u.y - vy) * 0.12); b.setAngvel({ x: w.x * k, y: w.y, z: w.z * k }, true); }
  }
  /** how hard a car of the traffic was last hit, for whoever wants to know */ knocked = 0;
  private read(l: Loose) {
    const p = l.body.translation(), r = l.body.rotation(), v = l.v; if (p.y < -3) { v.pos.copy(l.at); v.lie?.set(0, 0, 0, 0); this.put(v); return; }
    _e.setFromQuaternion(_q.set(r.x, r.y, r.z, r.w), 'YXZ'); v.pos.set(p.x, p.y, p.z); v.yaw = _e.y; (v.lie ??= new THREE.Vector4()).set(_e.x, _e.z, 0, 0); if (Math.hypot(p.x - l.at.x, p.z - l.at.z) > 0.4) v.astray = true;
  }
  /** a vehicle that was knocked away stops before it reaches anybody */
  private spare() {
    for (const { v, body } of this.loose.values()) if (isCar(v.kind)) { const w = this.speeds.get(v); if (body.isSleeping()) { if (w) w.x = w.z = 0; else this.speeds.set(v, { x: 0, z: 0 }); continue; } const s = body.linvel(), dx = w ? w.x - s.x : 0, dz = w ? w.z - s.z : 0; if (Math.hypot(dx, dz) > 1.2) { dent(v, dx, dz); this.spin(v, body, -dx, -dz); } if (w) { w.x = s.x; w.z = s.z; } else this.speeds.set(v, { x: s.x, z: s.z }); }
    for (const { v, body } of this.loose.values()) { if (body.isSleeping()) continue; const s = body.linvel(); if (Math.hypot(s.x, s.z) < 0.3) continue; const p = body.translation(), r = v.half + 0.9; if (this.people.list.some(q => { const dx = q.pos.x - p.x, dz = q.pos.z - p.z; return Math.abs(dx) < r && Math.abs(dz) < r && Math.hypot(dx, dz) < r && dx * s.x + dz * s.z > 0; })) { body.setLinvel({ x: 0, y: Math.min(0, s.y), z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true); } }
  }
  /** everything the player may have pushed about goes back */
  tidy() { for (const t of this.toys) this.home(t); }
}

/** The outline of the marked cells as lines of corner points, solid on the left; steps of a slanting wall are drawn straight. The last row and column only show what lies beyond the edge. */
export function outline(cells: Uint8Array, m: number): [number, number][][] {
  const next = new Map<number, number[]>(), w = m + 1, add = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); }, on = (a: number, b: number) => cells[b * m + a];
  for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) {
    const c = on(a, b), at = b * w + a; if (a < m - 1 && b < m - 1) { if (c && !on(a + 1, b)) add(at + w + 1, at + 1); else if (!c && on(a + 1, b)) add(at + 1, at + w + 1); if (c && !on(a, b + 1)) add(at + w, at + w + 1); else if (!c && on(a, b + 1)) add(at + w + 1, at + w); }
  }
  const into = new Map<number, number>(); for (const l of next.values()) for (const b of l) into.set(b, (into.get(b) ?? 0) + 1); const out: [number, number][][] = [];
  const walk = (a: number) => { const line: [number, number][] = [[a % w, Math.floor(a / w)]]; let p = a, d = 0; for (;;) { const l = next.get(p); if (!l?.length) break; let k = 0; if (l.length > 1 && d) k = Math.max(0, l.findIndex(q => q - p !== d)); const q = l.splice(k, 1)[0]; d = q - p; p = q; line.push([p % w, Math.floor(p / w)]); if (p === a) break; } if (line.length > 1) out.push(straighten(line)); };
  for (const [a, l] of [...next]) while (l.length > (into.get(a) ?? 0)) { const n = l.length; walk(a); if (l.length === n) break; } // lines that come in over the edge of the tile
  for (const [a, l] of next) while (l.length) walk(a); // closed ones
  return out;
}
function straighten(p: [number, number][], e = 0.72): [number, number][] {
  const closed = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]; if (p.length < 4) return p;
  const cut = (i: number, j: number): [number, number][] => { let far = 0, k = -1; const [ax, ay] = p[i], dx = p[j][0] - ax, dy = p[j][1] - ay, l = Math.hypot(dx, dy); for (let q = i + 1; q < j; q++) { const d = l ? Math.abs((p[q][0] - ax) * dy - (p[q][1] - ay) * dx) / l : Math.hypot(p[q][0] - ax, p[q][1] - ay); if (d > far) { far = d; k = q; } } return far > e ? [...cut(i, k), ...cut(k, j)] : [p[i]]; };
  if (!closed) return [...cut(0, p.length - 1), p[p.length - 1]];
  let k = 0, far = 0; p.forEach((q, i) => { const d = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]); if (d > far) { far = d; k = i; } }); const r = [...cut(0, k), ...cut(k, p.length - 1), p[p.length - 1]]; return r.length < 4 ? p : r;
}

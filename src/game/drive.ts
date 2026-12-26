import type { DynamicRayCastVehicleController, RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Levels } from '../core/levels';
import type { Grid } from '../core/walk';
import type { People } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec } from '../world/vehicles';
import { G, GROUP, MASS, dent, type Physics } from './physics';
import { sampleRoadRipple } from './noise_field';
import { Ride, type Pedals } from './ride';

/* Driving with weight: a rigid body on four sprung wheels. The tyres carry every force, so it takes room to stop, leans in a bend,
   dips when it brakes and shoves what it hits. An e-bike is built the same way on a narrow track and leans into its bends. */
const TIP = 0.55; // height of the body above the ground at rest, where its own frame lies
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _lx = new THREE.Vector3();
type Hub = { x: number; z: number; r: number };

const SPORT_GEARS = [0, 11.5, 19.0, 26.0, 33.0, 41.0, 54.0]; // m/s upshift ceilings (6-speed DCT)
const STD_GEARS = [0, 8.2, 13.8, 19.5, 25.5, 35.0];          // m/s upshift ceilings (5-speed)
const torqueCurve = (rpm: number) => 0.78 + 0.34 * Math.sin(THREE.MathUtils.clamp((rpm - 0.14) / 0.86, 0, 1) * Math.PI);

export class Drive extends Ride {
  /** Real-time TITAN PRO Studio physics tuning multipliers */
  gripScale = 1.0; downforceScale = 1.0;
  private rigid: RigidBody; private ctl: DynamicRayCastVehicleController; private hubs: Hub[]; private m: number; private top0: number; private restLen: number; private maxTravel: number; private angle = 0; private lean = 0; private over = 0; private pedals: Pedals = { go: 0, steer: 0, stop: false }; private calm = true; private hit = 0; private grip = 1; private safe = new THREE.Vector3(); private going = 0; private prevLat = 0; private prevVy = 0; private wasGrounded = 4; private near = false; private last = { x: 0, z: 0 }; /** speed lost in a blow since the last picture, world directions */ readonly blow = { x: 0, z: 0, hard: 0 }; /** how fast the tyres slide over the ground, m/s: front, back */ readonly slide = [0, 0];
  constructor(body: Vehicle, grid: Grid, levels: Levels, people: People, traffic: Traffic, private ph: Physics) {
    super(body, grid, levels, people, traffic); ph.take(body); const E = ph.E, w = ph.world, car = this.car, c = carSpec(body.kind), sport = body.kind === 5, bus = body.kind === 6, m = this.m = MASS[car ? body.kind : 3], yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), body.yaw);
    const y = Math.max(body.pos.y, ph.floor(body.pos.x, body.pos.z)); body.lie = new THREE.Vector4(); body.sway = new THREE.Vector4(); this.safe.copy(body.pos); this.top0 = this.top; for (const q of this.rim) for (const i of [0, 1]) q[i] -= Math.sign(q[i]) * 0.15; // the walls here run a little inside the steps of the walking grid
    this.rigid = w.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(body.pos.x, y + TIP + 0.02, body.pos.z).setRotation(yaw).setCanSleep(false).setCcdEnabled(true).setAngularDamping(car ? (sport ? 0.62 : 0.48) : 1.5));
    // Realistic low-slung CG & inertia tensor (sport low & tight, bus tall & heavy)
    const L = this.half * 2, W = this.wide * 2, com = { x: 0, y: car ? (sport ? -0.2 : bus ? 0.06 : -0.06) : -0.35, z: car ? c.mid : 0 }, I = car ? { x: m * (L * L + (bus ? 3.8 : 1.45)) / 12, y: m * (L * L + W * W) / 12, z: m * (W * W + (bus ? 3.8 : 1.45)) / 12 } : { x: 30, y: 26, z: 16 };
    const r = car ? 0.12 : 0.1, lo = car ? (sport ? 0.16 : 0.22) : 0.2, hi = car ? (bus ? 2.65 : sport ? 1.18 : body.kind ? 1.55 : 1.35) : 1.35, shape = car ? E.ColliderDesc.roundCuboid(W / 2 - r, (hi - lo) / 2 - r, L / 2 - r, r) : E.ColliderDesc.roundCuboid(0.26 - r, (hi - lo) / 2 - r, 0.86 - r, r), at = (hi + lo) / 2 - TIP;
    w.createCollider(shape.setTranslation(0, at, 0).setMassProperties(m, { x: com.x, y: com.y - at, z: com.z }, I, { x: 0, y: 0, z: 0, w: 1 }).setFriction(0.16).setFrictionCombineRule(E.CoefficientCombineRule.Min).setRestitution(0.08).setCollisionGroups(car ? GROUP.car : GROUP.bike), this.rigid);
    const base = car ? c.base : 1.25, track = car ? c.W - 0.24 : 0.52, R = car ? c.wheel : 0.24, mid = car ? c.mid : 0, k = car ? (sport ? 48 : bus ? 38 : 32) : 55, sag = G / (4 * k), rest = this.restLen = bus ? 0.34 : 0.28;
    this.maxTravel = bus ? 0.28 : 0.22;
    this.hubs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => ({ x: a * track / 2, z: mid + b * base / 2, r: R })); this.ctl = w.createVehicleController(this.rigid); this.ctl.indexUpAxis = 1; this.ctl.setIndexForwardAxis = 2;
    this.hubs.forEach((h, i) => { this.ctl.addWheel({ x: h.x, y: R + rest - sag - TIP, z: h.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, R); this.ctl.setWheelSuspensionStiffness(i, k); this.ctl.setWheelSuspensionCompression(i, Math.sqrt(k) * 0.45); this.ctl.setWheelSuspensionRelaxation(i, Math.sqrt(k) * 0.58); this.ctl.setWheelMaxSuspensionTravel(i, this.maxTravel); this.ctl.setWheelMaxSuspensionForce(i, m * G * 3.8); this.ctl.setWheelSideFrictionStiffness(i, sport ? 1.32 : 1.04); });
  }
  /** out of the car: it stands there like any other again */
  override end() { this.ph.before = null; this.ph.world.removeVehicleController(this.ctl); this.ph.world.removeRigidBody(this.rigid); const b = this.body; b.sway?.set(0, 0, 0, 0); b.lie?.setZ(0); if (!this.car && b.lie) b.lie.y = 0; this.ph.leave(b); }
  override halt() { this.v = 0; this.gLat = 0; this.gLong = 0; this.rigid.setLinvel({ x: 0, y: 0, z: 0 }, true); this.rigid.setAngvel({ x: 0, y: 0, z: 0 }, true); }
  /** launch upward from a spring pad */
  override launch(vy: number, vf = 0) {
    const u = this.rigid.linvel(), s = Math.sin(this.body.yaw), c = Math.cos(this.body.yaw);
    this.rigid.wakeUp();
    this.rigid.setLinvel({ x: u.x + s * vf, y: Math.max(u.y, vy), z: u.z + c * vf }, true);
  }

  override update(dt: number, p: Pedals) {
    const b = this.body, tb = this.tuning.turbo, tr = this.tuning.tires; this.pedals = p; this.bump = 0; this.hit = 0; this.blow.hard = 0; this.slide[0] = this.slide[1] = 0;
    const baseGrip = this.ph.slippery ? 0.56 + tr * 0.09 : this.ph.wetRoad ? 0.74 + tr * 0.10 : 1;
    this.grip = baseGrip * (1 + tr * 0.14) * this.gripScale;
    this.boosting = !!p.boost && this.nitro > 0.04 && p.go > 0 && !p.stop && !this.yielding;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - dt * (0.34 / (1 + tb * 0.35)));
    else this.nitro = Math.min(1, this.nitro + dt * (this.slide[1] > 1.4 ? 0.45 : Math.abs(this.v) > 2 ? 0.11 : 0.05) * (1 + tb * 0.3));
    this.stuck(dt, p); this.yielding = false; if (this.out.length && this.people.list.some(q => Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z) < this.half + 1.2)) this.out = []; if (this.out.length) { this.wriggle(dt); const s = Math.sin(b.yaw) * this.v, c = Math.cos(b.yaw) * this.v; this.rigid.setTranslation({ x: b.pos.x, y: this.ph.floor(b.pos.x, b.pos.z) + TIP, z: b.pos.z }, true); this.rigid.setRotation(_q.setFromEuler(_e.set(0, b.yaw, 0)), true); this.rigid.setLinvel({ x: s, y: 0, z: c }, true); this.rigid.setAngvel({ x: 0, y: 0, z: 0 }, true); this.ph.before = null; this.ph.step(dt, b.pos.x, b.pos.z, null); this.dress(dt); if (!this.out.length) this.halt(); return; }
    this.ph.before = h => this.push(h); this.ph.step(dt, b.pos.x, b.pos.z, null); this.read(dt); this.bump = Math.max(this.bump, this.hit); if (this.blow.hard > 2) this.jolt = Math.max(this.jolt, Math.min(1, this.blow.hard / 10));
    if (this.slide[1] > 1.3 && !this.airborne) { this.driftDist += Math.abs(this.v) * dt; this.nitro = Math.min(1, this.nitro + dt * 0.28 * (1 + tb * 0.3)); }
  }
  /** forces for one small step (runs at 120Hz via physics.ts DRIVE_H) */
  private push(h: number) {
    const p = this.pedals, R = this.rigid, u = R.linvel(), r = R.rotation(), sport = this.body.kind === 5, bus = this.body.kind === 6, suv = this.body.kind === 1, tb = this.tuning.turbo, tr = this.tuning.tires;
    _q.set(r.x, r.y, r.z, r.w);
    const f = _v.set(0, 0, 1).applyQuaternion(_q), fx = f.x, fz = f.z, l = Math.hypot(fx, fz) || 1;
    const lx = _lx.set(1, 0, 0).applyQuaternion(_q); // chassis local +X (left) axis for real pitch squat/dive
    let v = (u.x * fx + u.z * fz) / l;
    const latV = (u.x * fz - u.z * fx) / l;

    // Smooth real G-force computation from sub-step velocity deltas
    if (this.going) {
      const aLong = (v - this.going) / Math.max(h, 1e-4) / G;
      const aLat = (latV - this.prevLat) / Math.max(h, 1e-4) / G;
      const alpha = 1 - Math.exp(-h * 14);
      this.gLong += (THREE.MathUtils.clamp(aLong, -3, 3) - this.gLong) * alpha;
      this.gLat += (THREE.MathUtils.clamp(aLat, -3, 3) - this.gLat) * alpha;
    }

    if (this.littered) { const w = R.angvel(), up = _q.x * _q.x + _q.z * _q.z, k = Math.min(1, (up > 0.012 ? 0.4 : 0.9) / (Math.hypot(w.x, w.z) || 1)); R.setAngvel({ x: w.x * k, y: w.y, z: w.z * k }, true); if (u.y > 0.7) R.setLinvel({ x: u.x, y: 0.7, z: u.z }, true); }
    const lost = this.going - v; if (this.going && Math.abs(lost) > 1.2) this.hit = Math.max(this.hit, Math.abs(lost));
    if (this.going) { const dx = this.last.x - u.x, dz = this.last.z - u.z, d = Math.hypot(dx, dz); if (d > 1.2 && d > this.blow.hard) { this.blow.x = dx; this.blow.z = dz; this.blow.hard = d; if (this.car) dent(this.body, dx, dz); } }

    // 1. Multi-gear transmission & realistic engine RPM + torque curve
    if (this.shiftT > 0) this.shiftT = Math.max(0, this.shiftT - h);
    const gears = sport ? SPORT_GEARS : STD_GEARS, maxG = gears.length - 1;
    const spdAbs = Math.abs(v);
    if (this.car) {
      const loG = gears[this.realGear - 1], hiG = gears[this.realGear];
      const rawRpm = THREE.MathUtils.clamp(0.16 + (spdAbs - loG * 0.62) / Math.max(4, hiG - loG * 0.62) * 0.84, 0.14, 1);
      if (v > 0.5 && rawRpm > 0.93 && this.realGear < maxG && this.shiftT <= 0) { this.realGear++; this.shiftT = sport ? 0.075 : 0.11; }
      else if (this.realGear > 1 && spdAbs < gears[this.realGear - 1] * 0.82) { this.realGear--; }
      else if (spdAbs < 0.5) { this.realGear = 1; }
      const targetRpm = spdAbs < 0.4 ? (p.go > 0 ? 0.34 : 0.14) : THREE.MathUtils.clamp(rawRpm + (this.boosting ? 0.1 : 0) - (this.shiftT > 0 ? 0.14 : 0), 0.14, 1);
      this.realRpm += (targetRpm - this.realRpm) * (1 - Math.exp(-h * 18));
    } else {
      this.realGear = 1;
      this.realRpm += (THREE.MathUtils.clamp(0.14 + spdAbs / 12, 0.14, 1) - this.realRpm) * (1 - Math.exp(-h * 12));
    }

    // 2. Aerodynamic speed-squared downforce (glues sport GT to asphalt at high speeds)
    let grounded = 0;
    for (let i = 0; i < 4; i++) if (this.ctl.wheelIsInContact(i)) grounded++;
    const sp = Math.hypot(u.x, u.z);
    const clA = (sport ? 1.85 + tr * 0.28 : this.car ? 0.35 : 0) * this.downforceScale;
    this.downforceN = grounded > 0 ? 0.5 * 1.225 * clA * sp * sp : 0;
    const aeroGripBonus = Math.min(0.32, this.downforceN / (this.m * G));
    const ripple = grounded > 0 && sp > 10 ? 1 + sampleRoadRipple(this.body.pos.x, this.body.pos.z) * 0.035 : 1;

    const top = Math.min(this.top0 * (this.boosting ? 1.32 + tb * 0.06 : 1), p.most ?? 99);
    const basePull = (sport ? 8.6 : bus ? 4.3 : this.car ? 5.4 : 3.7) * (this.boosting ? 1.55 + tb * 0.15 : 1);
    const shiftMult = this.shiftT > 0 ? 0.38 : torqueCurve(this.realRpm);
    const pull = basePull * shiftMult;
    const mu = (sport ? 1.30 : bus ? 0.96 : suv ? 1.12 : this.car ? 1.06 : 0.95) * (this.grip + aeroGripBonus) * ripple;
    let drive = 0, brake = 0; this.near = false;
    const hard = (sport ? 14.2 : bus ? 8.2 : this.car ? 9.8 : 6.8) * (1 + tr * 0.08);
    if (p.stop) brake = hard;
    else if (p.go > 0) {
      if (v < -0.15) brake = hard * p.go;
      else {
        const a = pull * (1 - (v / top) ** 2) * p.go;
        if (a >= 0) drive = a; else brake = Math.min(4.2, -a);
      }
    } else if (p.go < 0) {
      if (v > 0.25) brake = hard * 0.88 * -p.go;
      else if (v > -(this.car ? 5.2 : 1.6)) drive = 3.2 * p.go;
    } else {
      // Realistic engine braking increases in lower gears
      brake = 0.85 + Math.abs(v) * (0.11 + (this.car ? (7 - this.realGear) * 0.015 : 0));
    }
    this.calm = !drive && Math.abs(v) < 0.25; if (this.calm) brake = 6.2;

    // 3. Pedestrian Safety Invariant (NEVER violated under any drivetrain or tuning setting!)
    this.guard(u.x, u.z, sp, Math.min(hard, 8 * mu));
    const now = R.linvel();
    if (this.near) drive = 0;
    if (this.yielding) { drive = 0; brake = Math.max(brake, hard); v = (now.x * fx + now.z * fz) / l; }

    // 4. Speed-sensitive steering & handbrake drift geometry
    const base = this.car ? carSpec(this.body.kind).base : 1.25, s = Math.max(0.5, Math.abs(v));
    const simSharp = this.assistMode === 'sim' ? 1.08 : 0.96;
    const hold = Math.atan(base * (sport ? 9.8 : this.car ? 7.8 : 6.2) * this.grip * simSharp / (s * s));
    const want = p.steer * (this.car ? Math.min(hold, 0.64 / (1 + (Math.abs(v) / (sport ? 11.5 : 8.8)) ** 1.55)) : Math.min(0.6, hold, Math.atan(base * 1.3 / s)));
    this.angle += (want - this.angle) * Math.min(1, h * (this.car ? (sport ? 10.2 : 7.5) : Math.abs(want) < Math.abs(this.angle) || want * this.angle < 0 ? 11 : 5.5));

    // 5. Real Drivetrain Power Split + Dynamic Longitudinal Weight Transfer + ABS/TCS
    const swing = this.car && p.stop && v > 4.5 && Math.abs(p.steer) > 0.22 && !this.near && !this.yielding;
    const turnRate = R.angvel().y;
    const rearSlip = Math.max(0, Math.abs(latV - turnRate * base / 2) - 0.85);
    // ABS prevents full front lockup during emergency braking; TCS tames excessive wheelspin in comfort mode or rain/snow
    this.absActive = this.car && brake > hard * 0.72 && v > 4.2 && !swing && !this.yielding;
    const tcsTrigger = this.car && drive > 2.2 && !swing && (rearSlip > (this.assistMode === 'comfort' ? 0.55 : 2.1) || ((this.ph.slippery || this.ph.wetRoad) && this.assistMode === 'comfort' && Math.abs(p.steer) > 0.35));
    this.tcsActive = tcsTrigger;
    if (tcsTrigger) drive *= this.assistMode === 'comfort' ? 0.68 : 0.88;

    // Weight transfer shifts front/rear normal load & tire grip dynamically!
    const wt = THREE.MathUtils.clamp(this.gLong * 0.16, -0.22, 0.22); // +accel shifts weight rearward, -brake shifts forward
    const frontSplit = !this.car ? 0.5 : sport ? 0.16 : suv ? 0.45 : bus ? 0.0 : 0.86;
    const rearSplit = 1 - frontSplit;
    const brakeFrontBias = 0.62, brakeRearBias = 0.38;
    const absPulse = this.absActive ? (0.97 + 0.06 * Math.sin(performance.now() * 0.06)) : 1;

    const c = this.ctl;
    for (let i = 0; i < 4; i++) {
      const back = i > 1;
      const split = back ? rearSplit : frontSplit;
      c.setWheelEngineForce(i, drive * this.m * split * 0.5);
      const bShare = swing ? (back ? brake * 0.82 : 0) : brake * (back ? brakeRearBias : brakeFrontBias) * 2 * absPulse;
      c.setWheelBrake(i, bShare * this.m * h / 4);
      // Slight Ackermann inner/outer steering angle difference on front wheels
      const ack = back ? 0 : (swing ? p.steer * 0.52 : this.angle * (i === (this.angle > 0 ? 0 : 1) ? 1.07 : 0.94));
      c.setWheelSteering(i, ack);
      const loadGrip = mu * (back ? (1 + wt) : (1 - wt));
      const powerOversteer = sport && back && !tcsTrigger && this.assistMode === 'sim' && drive > 5.5 && Math.abs(p.steer) > 0.35 && v > 8 ? 0.82 : 1;
      c.setWheelFrictionSlip(i, (swing && back ? loadGrip * 0.38 : loadGrip * powerOversteer));
    }

    {
      const lock = brake > hard * 0.8 && v > 4 && !swing && !this.absActive ? v * 0.5 : 0;
      const absChirp = this.absActive ? Math.min(1.6, v * 0.16) : 0;
      if (this.car || lock) {
        this.slide[0] = Math.max(this.slide[0], lock, absChirp);
        this.slide[1] = Math.max(this.slide[1], rearSlip, lock, swing ? v * 0.65 : 0);
      }
    }

    c.updateVehicle(h, undefined, GROUP.wheel);

    // 6. Aerodynamic Downforce + Nitro Exhaust Thrust + Real Weight-Transfer Pitch & Anti-Roll Bars!
    if (this.downforceN > 10) {
      R.applyImpulse({ x: 0, y: -this.downforceN * h, z: 0 }, true);
    }
    if (this.boosting && !this.near && !this.yielding) {
      R.applyImpulse({ x: fx * this.m * (3.4 + tb * 0.95) * h, y: 0, z: fz * this.m * (3.4 + tb * 0.95) * h }, true);
    }
    if (this.car) {
      if (grounded > 0) {
        // Lateral roll from cornering centrifugal force
        const rollT = this.m * v * R.angvel().y * (sport ? 0.28 : bus ? 0.56 : 0.46) * h;
        // Real Anti-Roll Bar (ARB): counteracts excessive body roll using left vs right suspension compression
        const L0 = c.wheelSuspensionLength(0) ?? this.restLen;
        const L1 = c.wheelSuspensionLength(1) ?? this.restLen;
        const L2 = c.wheelSuspensionLength(2) ?? this.restLen;
        const L3 = c.wheelSuspensionLength(3) ?? this.restLen;
        const arbK = (sport ? 6800 : bus ? 16000 : 5200) * h;
        const arbT = ((L1 - L0) + (L3 - L2)) * arbK;
        // Real Longitudinal Squat (nose UP on acceleration/nitro) & Dive (nose DOWN on braking)
        const pitchInput = THREE.MathUtils.clamp((drive - brake * (v > 0.4 ? 1 : 0)) + (this.boosting ? 4.2 : 0), -13, 13);
        const pitchT = -pitchInput * this.m * (sport ? 0.16 : bus ? 0.34 : 0.24) * h;
        R.applyTorqueImpulse({
          x: fx * (rollT + arbT) + lx.x * pitchT,
          y: lx.y * pitchT,
          z: fz * (rollT + arbT) + lx.z * pitchT,
        }, true);
      } else if (!this.near && !this.yielding) {
        // GTA V signature Mid-Air Pitch/Roll Gyro Control off stunt ramps!
        const airPitch = p.go * this.m * (sport ? 1.35 : 0.95) * h;
        const airRoll = -p.steer * this.m * (sport ? 1.15 : 0.78) * h;
        R.applyTorqueImpulse({
          x: lx.x * airPitch + fx * airRoll,
          y: 0,
          z: lx.z * airPitch + fz * airRoll,
        }, true);
      }
    }

    // 7. True Quadratic Aerodynamic Air Drag + Hydrodynamic Water Drag if entering lake
    const w = R.linvel();
    const cdA = sport ? 0.62 : bus ? 4.8 : this.car ? 0.82 : 0.58;
    const qDrag = (0.5 * 1.225 * cdA / this.m) * sp * h;
    const k = 1 - Math.min(0.45, qDrag);
    R.setLinvel({ x: w.x * k, y: w.y, z: w.z * k }, true);
    this.ph.applyBuoyancy(R, this.car ? 0.65 : 0.4, this.car ? 1.18 : 1.35, h);

    this.going = 0;
    {
      const nw = R.linvel();
      this.going = (nw.x * fx + nw.z * fz) / l || 1e-6;
      this.prevLat = (nw.x * fz - nw.z * fx) / l;
      this.last.x = nw.x; this.last.z = nw.z;
    }
  }
  /** broken things lie against the car: they must not throw it up */ littered = false;
  /** a shake for the camera */ jolt = 0;
  /** it gave way, but took some of the speed with it */
  slow(k: number) { const u = this.rigid.linvel(); this.rigid.setLinvel({ x: u.x * k, y: u.y, z: u.z * k }, true); this.going *= k; this.last.x *= k; this.last.z *= k; }
  /** people who jumped aside, counted for the sound */ scared = 0;
  private room4 = (x: number, z: number) => this.levels.free(x, this.levels.ground(x, z, 0), z, 0.25);
  /** the places where the four tyres touch */
  tread(i: number, out: THREE.Vector3) { const h = this.hubs[i], b = this.body, s = Math.sin(b.yaw), c = Math.cos(b.yaw); return out.set(b.pos.x + c * h.x + s * h.z, b.pos.y, b.pos.z - s * h.x + c * h.z); }
  private guard(ux: number, uz: number, sp: number, dec: number) {
    const b = this.body, s = Math.sin(b.yaw), c = Math.cos(b.yaw), way = Math.sign(this.pedals.go); if (sp < 0.3 && !way) return; const dx0 = sp < 0.3 ? s * way : ux / sp, dz0 = sp < 0.3 ? c * way : uz / sp, // from a standstill: the way one is about to go
      along = Math.abs(dx0 * s + dz0 * c), across = Math.abs(dx0 * c - dz0 * s), long = this.half * along + this.wide * across, broad = this.half * across + this.wide * along; let most = Math.max(sp, 0.05);
    for (const q of this.people.list) {
      const dx = q.pos.x - b.pos.x, dz = q.pos.z - b.pos.z; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue; const ahead = dx * dx0 + dz * dz0 - long - 0.6, off = dx * dz0 - dz * dx0; if (ahead < -0.6 - long || ahead > 36 || Math.abs(off) > broad + 0.3) continue;
      const m = Math.sqrt(2 * dec * Math.max(0, ahead)); if (m < sp * 1.15) this.near = true; if (sp > 3.2 && ahead < sp * 0.95 && this.people.startle?.(q, Math.sign(off) || 1, Math.atan2(dx0, dz0), this.room4)) this.scared++; if (m < most * 1.03) { most = Math.min(most, m); this.yielding = true; } if (ahead < 3 && sp < 2.5) this.people.aside(q, Math.sign(off) || 1, Math.atan2(dx0, dz0), 1 / 60);
    }
    if (most < Math.max(sp, 0.05)) { const y = this.rigid.linvel().y; this.rigid.setLinvel({ x: dx0 * most, y, z: dz0 * most }, true); if (most < 0.05) { const w = this.rigid.angvel(); this.rigid.setAngvel({ x: w.x, y: 0, z: w.z }, true); } }
  }
  /** what the engine worked out, handed to the drawing */
  private read(dt: number) {
    const b = this.body, t = this.rigid.translation(), r = this.rigid.rotation(), u = this.rigid.linvel(), was = b.yaw; _q.set(r.x, r.y, r.z, r.w);
    const up = _v.set(0, 1, 0).applyQuaternion(_q).y; this.over = up < 0.5 ? this.over + dt : 0;
    if (this.over > 1.2 || t.y < -3 || !Number.isFinite(t.x)) { const at = Number.isFinite(t.x) && t.y > -3 ? t : this.safe, y = this.ph.floor(at.x, at.z); this.rigid.setTranslation({ x: at.x, y: y + TIP + 0.1, z: at.z }, true); this.rigid.setRotation(_q.setFromEuler(_e.set(0, was, 0)), true); this.halt(); this.over = 0; return; } // set back on its wheels
    _e.setFromQuaternion(_q, 'YXZ'); b.yaw = _e.y; const pitch = _e.x, roll = _e.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw); this.v = u.x * s + u.z * c; if (this.calm && Math.abs(this.v) < 0.05) this.v = 0;
    // Read actual per-wheel Rapier suspension compression for live 4-wheel telemetry & ground plane
    let grounded = 0;
    const y = this.hubs.map((h, i) => {
      const contact = this.ctl.wheelIsInContact(i);
      if (contact) grounded++;
      const len = this.ctl.wheelSuspensionLength(i) ?? this.restLen;
      this.suspLoad[i] = contact ? THREE.MathUtils.clamp(1 - len / Math.max(0.05, this.restLen + this.maxTravel * 0.5), 0.08, 1) : 0;
      const a = this.ctl.wheelChassisConnectionPointCs(i)!;
      return _v.set(a.x, a.y - len - h.r, a.z).applyQuaternion(_q).y + t.y;
    }), base = this.hubs[0].z - this.hubs[2].z, track = this.hubs[0].x * 2;
    // Detect stunt landing suspension bottom-out impact!
    if (this.wasGrounded === 0 && grounded >= 2 && this.prevVy < -2.6) {
      const slam = Math.min(1, (-this.prevVy - 2.0) / 8.5);
      this.jolt = Math.max(this.jolt, slam * 0.85);
      this.bump = Math.max(this.bump, -this.prevVy * 0.55);
    }
    this.wasGrounded = grounded;
    this.prevVy = u.y;
    const front = (y[0] + y[1]) / 2, back = (y[2] + y[3]) / 2, gp = Math.atan2(back - front, base), gr = Math.atan2((y[0] + y[2] - y[1] - y[3]) / 2, track), mid = (front + back) / 2;
    const hAbove = mid - this.ph.floor(t.x, t.z);
    this.airborne = grounded === 0 && hAbove > 0.45;
    if (this.airborne) { this.airTime += dt; this.airPeak = Math.max(this.airPeak, hAbove); }
    b.pos.set(t.x, mid, t.z); if (up > 0.9 && t.y > -0.5 && grounded > 2) this.safe.copy(b.pos);
    const turn = Math.atan2(Math.sin(b.yaw - was), Math.cos(b.yaw - was)) / Math.max(dt, 1e-3), lean = this.car ? 0 : THREE.MathUtils.clamp(-Math.atan(this.v * turn / G), -0.75, 0.75); this.lean += (lean - this.lean) * (1 - Math.exp(-dt * 9));
    if (this.car) { b.lie!.set(gp, gr, this.angle, 0); b.sway!.set(pitch - gp, roll - gr, t.y - TIP - mid, 0); } else { b.lie!.set(gp, this.lean, 0, 0); b.sway!.set(0, 0, 0, 0); }
    this.dress(dt);
  }
  private dress(dt: number) { const b = this.body, p = this.pedals; b.roll += this.v * dt; b.brake += ((p.stop || p.go * this.v < -0.1 || this.yielding ? 1 : 0) - b.brake) * Math.min(1, dt * 10); b.v = this.v; }
}

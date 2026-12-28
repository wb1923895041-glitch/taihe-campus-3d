import * as THREE from 'three';

/* ============================================================================
 * 6-DOF Delta-Canard Fighter Flight Dynamics Model (FDM), Fly-By-Wire (FBW),
 * Spring-Damper Tricycle Gear Contact & War-Thunder-Style Mouse-Aim Instructor.
 *
 * Adapted & TypeScript-ported from jeanjerome/OpenSkyFlight (MIT License)
 * https://github.com/jeanjerome/OpenSkyFlight
 * Copyright (c) 2026 jeanjerome — MIT License
 *
 * MIT License: Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction, including without
 * limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
 * Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
 * LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
 * THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 *
 * Calibrated for the twin-engine stealth canard-delta TH-20 ("太和苍穹号")
 * with WS-15 class thrust-to-weight performance, 240 Hz fixed-step integration,
 * zero-gimbal-lock quaternion kinematics, real ISA (1976) atmosphere,
 * transonic wave drag, +9G / -3.2G & 29° AoA FBW envelope protection,
 * ground effect, oleo strut compression, nose-wheel steering & 3° ILS guidance.
 *
 * Body Frame Convention (matching Three.js camera & OpenSkyFlight):
 *   +X = Right Wing,  +Y = Up,  -Z = Forward Nose
 * ============================================================================ */

export const G0 = 9.80665;
export const SEA_LEVEL_DENSITY = 1.225;
const R_AIR = 287.05287;
const GAMMA = 1.4;
const EARTH_RADIUS = 6356766;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ── International Standard Atmosphere (ICAO Doc 7488) ─────────────────────────

export type AirState = {
  temperature: number; // K
  pressure: number;    // Pa
  density: number;     // kg/m³
  speedOfSound: number;// m/s
};

const ISA_LAYERS = [
  { base: 0, temperature: 288.15, pressure: 101325, lapse: -0.0065 },
  { base: 11000, temperature: 216.65, pressure: 22632.06, lapse: 0 },
  { base: 20000, temperature: 216.65, pressure: 5474.889, lapse: 0.001 },
  { base: 32000, temperature: 228.65, pressure: 868.0187, lapse: 0.0028 },
];

export function isa(altitude: number, out: AirState = { temperature: 288.15, pressure: 101325, density: 1.225, speedOfSound: 340.3 }): AirState {
  const alt = Math.max(0, altitude);
  const h = Math.min((EARTH_RADIUS * alt) / (EARTH_RADIUS + alt), 47000);
  let layer = ISA_LAYERS[0];
  for (let i = ISA_LAYERS.length - 1; i > 0; i--) {
    if (h >= ISA_LAYERS[i].base) { layer = ISA_LAYERS[i]; break; }
  }
  const dh = h - layer.base;
  const temperature = layer.temperature + layer.lapse * dh;
  const pressure = layer.lapse === 0
    ? layer.pressure * Math.exp((-G0 * dh) / (R_AIR * layer.temperature))
    : layer.pressure * Math.pow(temperature / layer.temperature, -G0 / (layer.lapse * R_AIR));
  out.temperature = temperature;
  out.pressure = pressure;
  out.density = pressure / (R_AIR * temperature);
  out.speedOfSound = Math.sqrt(GAMMA * R_AIR * temperature);
  return out;
}

// ── TH-20 Delta-Canard Airframe & Propulsion Constants ────────────────────────

export const TH20 = {
  /** centre of the airframe above the ground on its wheels, and on its belly with the wheels up */
  restHeight: 1.5, gearFloor: 1.15, bellyFloor: 0.95, contactHeight: 3.8,
  wingArea: 56.0,          // m² (close-coupled canard-delta stealth wing)
  wingSpan: 12.8,          // m
  meanChord: 5.8,          // m
  basicMass: 12400,        // kg empty + pilot
  internalFuel: 4200,      // kg internal fuel
  clMax: 1.78,             // vortex-enhanced delta-canard CL_max
  alphaClMax: (32 * Math.PI) / 180,
  cd0Subsonic: 0.020,      // clean internal-bay stealth airframe
  cd0Transonic: 0.041,     // transonic wave drag peak near Mach 1.08
  cd0Supersonic: 0.034,    // supercruise-optimized supersonic drag
  kSubsonic: 0.24,         // induced drag factor: a short delta wing pulling hard pays more than 1/(pi*e*AR), so a 9 G turn bleeds speed
  kSupersonic: 0.45,
  sideForceSlope: -0.92,
  airbrakeDrag: 0.085,     // split-rudder + dorsal airbrake
  gearDrag: 0.024,

  // Twin WS-15 class afterburning turbofans (high T/W for supercruise & brisk runway acceleration)
  engineCount: 2,
  dryThrust: 72000,        // N per engine dry (144 kN total: just supersonic at sea level, supercruise higher up)
  reheatThrust: 128000,    // N per engine full AB (256 kN total -> T/W ~ 1.55)
  idleThrustShare: 0.04,
  thrustCurve: 1.8,        // thrust against engine power below the dry detent: 1 straight, above 1 less thrust at part throttle
  ramRecovery: 1.8,        // how much the intake's ram pressure adds thrust at speed (3.5 ideal; lower is more like a real fighter)
  minReheatShare: 0.25,
  throttleRatio: 1.09,     // Mach ~1.8+ sea-level / high-alt envelope
  tsfcDry: 21.5e-6,
  tsfcReheat: 46.5e-6,
  spoolTime: 0.65,         // crisp responsive turbine spool (s)
  reheatTime: 0.25,

  // Fly-By-Wire envelope protection
  loadFactorMax: 9.0,      // +9.0 G fighter limit
  loadFactorMin: -3.2,     // -3.2 G negative limit
  alphaMax: (29 * Math.PI) / 180,  // 29° max FBW AoA
  alphaMin: (-10 * Math.PI) / 180,
  rollRateMax: (270 * Math.PI) / 180, // 270°/s agile roll rate
  rollRateFullPressure: 10000,        // Pa
  sideslipMax: (7 * Math.PI) / 180,
  pitchFreq: 4.4,
  pitchDamp: 0.78,
  rollRespTime: 0.11,
  angAccelMax: [15.5, 4.6, 2.4] as [number, number, number], // [roll, pitch, yaw] rad/s²

  // Moments of inertia & ground aerodynamic derivatives
  inertia: { pitch: 118000, yaw: 132000, roll: 22000 },
  groundPitchCtrl: 0.22,
  groundRollCtrl: 0.06,
  groundYawCtrl: 0.055,
  pitchDamping: -6.0,
  rollDamping: -0.45,
  yawDamping: -0.35,
  weathercock: 0.12,
  groundPitchRate: (9 * Math.PI) / 180,
  groundRollRate: (30 * Math.PI) / 180,

  // Tyre & nose-wheel steering
  rollingResistance: 0.022,
  brakeFriction: 0.72,
  tyreFriction: 0.88,
  steeringMax: (42 * Math.PI) / 180,
  steeringSideAccel: 5.5,

  // Tricycle gear contact points in body frame (+x right, +y up, -z forward)
  // Main wheels sit 0.58m aft of CG (matching real fighter CG geometry for smooth Vr=240km/h rotation)
  gearLegs: [
    { name: 'nose',  position: [0,     -1.62, -4.45] as [number, number, number], stiffness: 240000, damping: 28000, travel: 0.34, radius: 0.24, steers: true,  brakes: false },
    { name: 'left',  position: [-1.82, -1.62,  0.58] as [number, number, number], stiffness: 460000, damping: 58000, travel: 0.34, radius: 0.26, steers: false, brakes: true  },
    { name: 'right', position: [ 1.82, -1.62,  0.58] as [number, number, number], stiffness: 460000, damping: 58000, travel: 0.34, radius: 0.26, steers: false, brakes: true  },
  ],
};

/* Other aircraft, from published figures (manufacturers' and reference data; no flight model files were copied). Each changes only what
   differs from the TH-20; useAircraft() sets the one flown. Checked in simulation against the figures noted beside them. */
type Spec = typeof TH20;
const BASE: Spec = JSON.parse(JSON.stringify(TH20));
export const AIRCRAFT: Record<string, { name: string; note: string; spec: Partial<Spec> }> = {
  th20: { name: 'TH-20 隐身战机', note: '双发，带加力，可超音速巡航', spec: {} },
  j10: {
    name: '歼-10C 级单发战机', note: '单发三角翼加鸭翼：轻，转得快，海平面约 1.2 马赫',
    spec: {
      wingArea: 33.1, wingSpan: 9.75, meanChord: 4.0, basicMass: 9800, internalFuel: 4500,
      clMax: 1.62, alphaClMax: (30 * Math.PI) / 180, cd0Subsonic: 0.021, cd0Transonic: 0.040, cd0Supersonic: 0.033, kSubsonic: 0.22, kSupersonic: 0.46,
      engineCount: 1, dryThrust: 84000, reheatThrust: 146000, tsfcDry: 22.5e-6, tsfcReheat: 52e-6, spoolTime: 0.75,
      loadFactorMax: 9.0, alphaMax: (27 * Math.PI) / 180, rollRateMax: (285 * Math.PI) / 180,
      inertia: { pitch: 72000, yaw: 82000, roll: 11000 }, angAccelMax: [17, 5.2, 2.8],
      gearLegs: [
        { name: 'nose', position: [0, -1.55, -4.6], stiffness: 200000, damping: 24000, travel: 0.32, radius: 0.22, steers: true, brakes: false },
        { name: 'left', position: [-1.32, -1.55, 0.45], stiffness: 380000, damping: 48000, travel: 0.32, radius: 0.25, steers: false, brakes: true },
        { name: 'right', position: [1.32, -1.55, 0.45], stiffness: 380000, damping: 48000, travel: 0.32, radius: 0.25, steers: false, brakes: true },
      ],
    },
  },
  y20: {
    name: '运-20 级大型运输机', note: '四发，无加力：起飞要跑很远，最快约 900 km/h，只能平缓转弯',
    spec: {
      restHeight: 3.35, gearFloor: 3.0, bellyFloor: 2.2, contactHeight: 7.0,
      wingArea: 330, wingSpan: 50, meanChord: 7.2, basicMass: 125000, internalFuel: 45000,
      clMax: 2.3, alphaClMax: (15 * Math.PI) / 180, cd0Subsonic: 0.028, cd0Transonic: 0.075, cd0Supersonic: 0.11, kSubsonic: 0.052, kSupersonic: 0.2,
      sideForceSlope: -0.7, airbrakeDrag: 0.04, gearDrag: 0.018,
      engineCount: 4, dryThrust: 135000, reheatThrust: 135000, idleThrustShare: 0.05, thrustCurve: 1.4, ramRecovery: 0, throttleRatio: 1.0,
      tsfcDry: 15e-6, tsfcReheat: 15e-6, spoolTime: 2.6,
      loadFactorMax: 2.5, loadFactorMin: -1.0, alphaMax: (13 * Math.PI) / 180, alphaMin: (-6 * Math.PI) / 180,
      rollRateMax: (25 * Math.PI) / 180, sideslipMax: (5 * Math.PI) / 180, pitchFreq: 1.3, pitchDamp: 0.85, rollRespTime: 0.9,
      angAccelMax: [0.9, 0.45, 0.25], inertia: { pitch: 9.5e6, yaw: 1.4e7, roll: 6.5e6 },
      groundPitchRate: (3.5 * Math.PI) / 180, groundRollRate: (6 * Math.PI) / 180, steeringMax: (60 * Math.PI) / 180, steeringSideAccel: 2.5,
      gearLegs: [
        { name: 'nose', position: [0, -3.05, -15.5], stiffness: 2.4e6, damping: 3.2e5, travel: 0.45, radius: 0.55, steers: true, brakes: false },
        { name: 'left', position: [-2.9, -3.05, 1.2], stiffness: 7.0e6, damping: 9.5e5, travel: 0.45, radius: 0.65, steers: false, brakes: true },
        { name: 'right', position: [2.9, -3.05, 1.2], stiffness: 7.0e6, damping: 9.5e5, travel: 0.45, radius: 0.65, steers: false, brakes: true },
      ],
    },
  },
};
export let aircraftId = 'th20';
/** Sets the aircraft flown. A FlightModel made before keeps its old wheels: make a new one after this. */
export function useAircraft(id: string) {
  const a = AIRCRAFT[id] ?? AIRCRAFT.th20; aircraftId = AIRCRAFT[id] ? id : 'th20';
  Object.assign(TH20, JSON.parse(JSON.stringify(BASE)), JSON.parse(JSON.stringify(a.spec)));
  tables = dragTables();
}

// ── Aerodynamic Polar (DATCOM / OpenSkyFlight Delta-Canard) ───────────────────

function piecewise(points: [number, number][]) {
  return (mach: number): number => {
    if (mach <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [m1, v1] = points[i];
      if (mach <= m1) {
        const [m0, v0] = points[i - 1];
        return v0 + ((v1 - v0) * (mach - m0)) / (m1 - m0);
      }
    }
    return points[points.length - 1][1];
  };
}

export const liftMachFactor = piecewise([
  [0, 1.0],
  [0.8, 1.12],
  [0.95, 1.18],
  [1.1, 1.1],
  [1.4, 0.85],
  [2.0, 0.62],
]);

const dragTables = () => ({
  zero: piecewise([
    [0.8, TH20.cd0Subsonic],
    [0.95, TH20.cd0Subsonic + (TH20.cd0Transonic - TH20.cd0Subsonic) * 0.35],
    [1.05, TH20.cd0Transonic],
    [1.2, TH20.cd0Transonic],
    [2.0, TH20.cd0Supersonic],
  ]),
  induced: piecewise([
    [0.9, TH20.kSubsonic],
    [2.0, TH20.kSupersonic],
  ]),
  reheatMarginal: TH20.reheatThrust > TH20.dryThrust ? (TH20.tsfcReheat * TH20.reheatThrust - TH20.tsfcDry * TH20.dryThrust) / (TH20.reheatThrust - TH20.dryThrust) : 0,
});
let tables = dragTables();
export const zeroLiftDrag = (mach: number) => tables.zero(mach);
export const inducedDragFactor = (mach: number) => tables.induced(mach);

const POST_STALL_SLOPE = 1.4;

export function liftCoefficient(alpha: number, mach: number): number {
  const a = Math.abs(alpha);
  const shape = a <= TH20.alphaClMax
    ? Math.sin((Math.PI / 2) * (a / TH20.alphaClMax))
    : Math.cos(Math.min(Math.PI / 2, (a - TH20.alphaClMax) * POST_STALL_SLOPE));
  return Math.sign(alpha) * TH20.clMax * shape * liftMachFactor(mach);
}

export function alphaForLift(cl: number, mach: number): number {
  const ratio = Math.min(1, Math.abs(cl) / (TH20.clMax * liftMachFactor(mach)));
  return Math.sign(cl) * ((2 * TH20.alphaClMax) / Math.PI) * Math.asin(ratio);
}

export function dragCoefficient(alpha: number, cl: number, mach: number, extra = 0): number {
  const beyond = Math.max(0, Math.abs(alpha) - TH20.alphaClMax);
  return zeroLiftDrag(mach) + extra + inducedDragFactor(mach) * cl * cl + 1.2 * Math.sin(beyond) ** 2;
}

// ── Twin Afterburning Turbofan Engine Model (Mattingly Thrust Lapse) ──────────

export const DRY_DETENT = 0.8;
const T_SL = 288.15;
const P_SL = 101325;

function engineDemand(lever: number) {
  if (lever <= DRY_DETENT) return { core: Math.max(0, lever) / DRY_DETENT, reheat: 0 };
  const stage = Math.min(1, (lever - DRY_DETENT) / (1 - DRY_DETENT));
  return { core: 1, reheat: TH20.minReheatShare + (1 - TH20.minReheatShare) * stage };
}

export class TwinEngines {
  core = 0;
  reheat = 0;
  thrust = 0;
  fuelFlow = 0;

  setLever(lever: number) {
    const d = engineDemand(lever);
    this.core = d.core;
    this.reheat = d.reheat;
  }

  update(dt: number, lever: number, air: AirState, mach: number, hasFuel = true): number {
    const target = hasFuel ? engineDemand(lever) : { core: 0, reheat: 0 };
    const spool = TH20.spoolTime * (1 + 1.4 * (1 - this.core));
    this.core += (target.core - this.core) * Math.min(1, dt / spool);
    const reheatTarget = this.core > 0.92 && TH20.reheatThrust > TH20.dryThrust ? target.reheat : 0; // an airliner's engines have no burner
    this.reheat += (reheatTarget - this.reheat) * Math.min(1, dt / TH20.reheatTime);

    if (!hasFuel) { this.thrust = 0; this.fuelFlow = 0; return 0; }

    const ram = 1 + 0.2 * mach * mach;
    const theta0 = (air.temperature / T_SL) * ram;
    const delta0 = (air.pressure / P_SL) * Math.pow(ram, TH20.ramRecovery);
    const over = Math.max(0, theta0 - TH20.throttleRatio) / theta0;
    const dryLapse = Math.max(0, delta0 * (1 - 3.6 * over));
    const reheatLapse = Math.max(0, delta0 * (1 - 3.2 * over));
    const thinAir = Math.min(1, air.pressure / P_SL / 0.12);

    const coreShare = TH20.idleThrustShare + (1 - TH20.idleThrustShare) * Math.pow(this.core, TH20.thrustCurve);
    const dry = TH20.dryThrust * dryLapse * coreShare * thinAir;
    const boost = Math.max(0, TH20.reheatThrust * reheatLapse - TH20.dryThrust * dryLapse) * this.reheat * thinAir;
    this.thrust = TH20.engineCount * (dry + boost);
    this.fuelFlow = TH20.engineCount * (TH20.tsfcDry * dry + tables.reheatMarginal * boost);
    return this.thrust;
  }
}

// ── Hydraulic Landing Gear Sequence ───────────────────────────────────────────

const GEAR_TRANSIT_TIME = 3.2; // crisp hydraulic cycle (s)
const DOORS_OPEN = 0.25;
const LEGS_DOWN = 0.78;

export class GearSequence {
  position: number;
  down: boolean;
  constructor(down = true) {
    this.position = down ? 1 : 0;
    this.down = down;
  }
  command(down: boolean) { this.down = down; }
  update(dt: number) {
    const target = this.down ? 1 : 0;
    const step = dt / GEAR_TRANSIT_TIME;
    this.position += clamp(target - this.position, -step, step);
  }
  get downLocked() { return this.position >= 0.99; }
  get upLocked() { return this.position <= 0.01; }
  get legs() { return smoothstep(DOORS_OPEN, LEGS_DOWN, this.position); }
  get doors() { return smoothstep(0, DOORS_OPEN, this.position); }
}

// ── Spring-Damper Tricycle Landing Gear Ground Contact ────────────────────────

const STEERING_RATE = (95 * Math.PI) / 180;
const ROLLING_SLIP = 0.22;
const SIDE_SLIP = 0.32;
const BOTTOMED_STIFFNESS = 10;
const SPIN_DOWN_TIME = 4;

export type GearLegState = {
  spec: (typeof TH20.gearLegs)[number];
  position: THREE.Vector3;
  compression: number;
  wheelSpeed: number;
  load: number;
  contact: boolean;
};

export class GearContact {
  readonly legs: GearLegState[];
  readonly wheelbase: number;
  steering = 0;
  onGround = false;
  height = Infinity;
  touchdownSink = 0;
  readonly force = new THREE.Vector3();
  readonly moment = new THREE.Vector3();

  private _normal = new THREE.Vector3();
  private _up = new THREE.Vector3();
  private _arm = new THREE.Vector3();
  private _wheel = new THREE.Vector3();
  private _pointVel = new THREE.Vector3();
  private _omega = new THREE.Vector3();
  private _heading = new THREE.Vector3();
  private _side = new THREE.Vector3();
  private _legForce = new THREE.Vector3();
  private _torque = new THREE.Vector3();
  private _qInv = new THREE.Quaternion();

  constructor() {
    this.legs = TH20.gearLegs.map((spec) => ({
      spec,
      position: new THREE.Vector3(...spec.position),
      compression: 0,
      wheelSpeed: 0,
      load: 0,
      contact: false,
    }));
    this.wheelbase = Math.max(...TH20.gearLegs.map((l) => l.position[2])) - Math.min(...TH20.gearLegs.map((l) => l.position[2]));
  }

  update(
    model: FlightModel,
    groundHeight: (x: number, z: number) => number,
    extended: boolean,
    controls: { yaw: number; brake: number },
    dt: number,
  ) {
    const force = this.force.set(0, 0, 0);
    const moment = this.moment.set(0, 0, 0);
    const { position, velocity, quaternion } = model;

    // Speed-sensitive nose-wheel steering (wide turn radius at taxi speed, tight stability at high speed)
    const groundSpeed = Math.hypot(velocity.x, velocity.z);
    const range = Math.min(TH20.steeringMax, Math.atan((this.wheelbase * TH20.steeringSideAccel) / Math.max(0.25, groundSpeed * groundSpeed)));
    const step = STEERING_RATE * dt;
    this.steering += clamp(controls.yaw * range - this.steering, -step, step);

    const below = groundHeight(position.x, position.z);
    this.height = position.y - below;
    this.onGround = false;
    this.touchdownSink = 0;

    if (!extended || this.height > TH20.contactHeight) {
      for (const leg of this.legs) this._airborne(leg, dt);
      return;
    }

    const normal = this._normal.set(0, 1, 0);
    const up = this._up.set(0, 1, 0).applyQuaternion(quaternion);
    const upright = up.dot(normal);
    const omega = this._omega.copy(model.angularVelocity).applyQuaternion(quaternion);

    for (const leg of this.legs) {
      const spec = leg.spec;
      const arm = this._arm.copy(leg.position).applyQuaternion(quaternion);
      const wheel = this._wheel.copy(position).add(arm);
      const ground = groundHeight(wheel.x, wheel.z);
      const depth = ground - wheel.y;
      if (depth <= 0 || upright < 0.35) {
        this._airborne(leg, dt);
        continue;
      }

      const compression = depth / upright;
      const pointVelocity = this._pointVel.crossVectors(omega, arm).add(velocity);
      const rate = -pointVelocity.dot(normal) / upright;
      let strut = spec.stiffness * Math.min(compression, spec.travel) + spec.damping * rate;
      if (compression > spec.travel) strut += BOTTOMED_STIFFNESS * spec.stiffness * (compression - spec.travel);
      const load = Math.max(0, strut);

      const heading = this._heading.set(
        spec.steers ? Math.sin(this.steering) : 0,
        0,
        -(spec.steers ? Math.cos(this.steering) : 1),
      );
      heading.applyQuaternion(quaternion).addScaledVector(normal, -heading.dot(normal)).normalize();
      const side = this._side.crossVectors(heading, normal);
      const along = pointVelocity.dot(heading);
      const across = pointVelocity.dot(side);
      const braking = spec.brakes ? controls.brake * TH20.brakeFriction : 0;
      let longitudinal = -(TH20.rollingResistance + braking) * load * Math.tanh(along / ROLLING_SLIP);
      let lateral = -TH20.tyreFriction * load * clamp(across / SIDE_SLIP, -1, 1);
      const limit = TH20.tyreFriction * load;
      const total = Math.hypot(longitudinal, lateral);
      if (total > limit && total > 1e-6) {
        longitudinal *= limit / total;
        lateral *= limit / total;
      }

      const legForce = this._legForce
        .copy(normal)
        .multiplyScalar(load)
        .addScaledVector(heading, longitudinal)
        .addScaledVector(side, lateral);
      force.add(legForce);
      moment.add(this._torque.crossVectors(arm, legForce));

      if (!leg.contact) this.touchdownSink = Math.max(this.touchdownSink, -pointVelocity.dot(normal));
      leg.compression = Math.min(compression, spec.travel);
      leg.wheelSpeed = along;
      leg.load = load;
      leg.contact = true;
      this.onGround = true;
    }
    moment.applyQuaternion(this._qInv.copy(quaternion).invert());
  }

  private _airborne(leg: GearLegState, dt: number) {
    leg.compression = 0;
    leg.load = 0;
    leg.contact = false;
    leg.wheelSpeed *= Math.exp(-dt / SPIN_DOWN_TIME);
  }
}

// ── 6-DOF Rigid-Body + Fly-By-Wire Flight Model ───────────────────────────────

export type FlightControls = {
  pitch: number;    // -1 push .. +1 pull
  roll: number;     // -1 left .. +1 right
  yaw: number;      // -1 left .. +1 right
  lever: number;    // 0 idle .. 0.8 dry max .. 1.0 full AB
  airbrake: number; // 0..1
  brake: number;    // 0..1 wheel brakes
  gear: boolean;
};

export type ControlSurfaces = {
  pitch: number;
  roll: number;
  yaw: number;
  canard: number;
  slat: number;
  airbrake: number;
};

const ALPHA_GAIN = 6.2;
const SIDESLIP_GAIN = 3.2;
const CONTROL_PRESSURE = 1400;
const PATH_RATE_MAX = 2.2;
const PATH_HOLD_GAIN = 0.65;
const STICK_NEUTRAL = 0.02;
const PATH_HOLD_MAX = (62 * Math.PI) / 180;
const LEVEL_TURN_BANK = Math.PI / 3;
const DAMPING_SPEED = 10;
const GROUND_RATE_GAIN = 24;

function neutralLoadFactor(pathAngle: number, bank: number): number {
  const cosPath = Math.cos(pathAngle);
  const b = Math.abs(bank);
  if (b <= LEVEL_TURN_BANK) return cosPath / Math.cos(b);
  if (b <= Math.PI / 2) return (cosPath / Math.cos(LEVEL_TURN_BANK)) * ((Math.PI / 2 - b) / (Math.PI / 2 - LEVEL_TURN_BANK));
  return cosPath * Math.cos(b);
}

export class FlightModel {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  /** Body-frame angular velocity (rad/s): x = pitch up, y = yaw left, z = roll left */
  readonly angularVelocity = new THREE.Vector3();
  fuel = TH20.internalFuel;
  readonly engines = new TwinEngines();
  readonly air: AirState = isa(0);

  readonly controls: FlightControls = { pitch: 0, roll: 0, yaw: 0, lever: 0, airbrake: 0, brake: 0, gear: true };
  gear = new GearSequence(true);
  readonly wheels = new GearContact();

  // Telemetry updated every step
  alpha = 0;
  beta = 0;
  mach = 0;
  airspeed = 0;
  indicatedAirspeed = 0;
  dynamicPressure = 0;
  loadFactor = 1;
  peakLoadFactor = 1;
  commandedLoadFactor = 1;
  pathAngle = 0;
  bank = 0;
  readonly surfaces: ControlSurfaces = { pitch: 0, roll: 0, yaw: 0, canard: 0, slat: 0, airbrake: 0 };

  private _alphaRef = 0;
  private _alphaRefRate = 0;
  private _rollRate = 0;
  private _pathHold: number | null = null;
  private _wasOnGround = true;

  private _qInv = new THREE.Quaternion();
  private _dq = new THREE.Quaternion();
  private _vb = new THREE.Vector3();
  private _vHat = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _up = new THREE.Vector3();
  private _nose = new THREE.Vector3();
  private _liftDir = new THREE.Vector3();
  private _sideDir = new THREE.Vector3();
  private _force = new THREE.Vector3();
  private _accel = new THREE.Vector3();
  private _pathRate = new THREE.Vector3();
  private _desired = new THREE.Vector3();
  private _axis = new THREE.Vector3();
  private _omegaWorld = new THREE.Vector3();

  get onGround() { return this.wheels.onGround; }
  get mass() { return TH20.basicMass + this.fuel; }

  /** Reset onto runway or trimmed flight along quaternion (-Z forward) */
  reset(position: THREE.Vector3, quaternion: THREE.Quaternion, speed: number, lever: number, gearDown = true) {
    this.position.copy(position);
    this.angularVelocity.set(0, 0, 0);
    const air = isa(position.y, this.air);
    const qS = 0.5 * air.density * speed * speed * TH20.wingArea;
    const mach = speed / air.speedOfSound;
    const alpha = speed > 25 && qS > 1 ? clamp(alphaForLift((this.mass * G0) / qS, mach), TH20.alphaMin, TH20.alphaMax) : 0;
    this.velocity.set(0, 0, -speed).applyQuaternion(quaternion);
    this.quaternion.copy(quaternion).multiply(this._dq.setFromAxisAngle(this._axis.set(1, 0, 0), alpha)).normalize();
    this._alphaRef = alpha;
    this._alphaRefRate = 0;
    this._rollRate = 0;
    this._pathHold = null;
    this.controls.lever = lever;
    this.controls.pitch = 0;
    this.controls.roll = 0;
    this.controls.yaw = 0;
    this.controls.airbrake = 0;
    this.controls.brake = 0;
    this.controls.gear = gearDown;
    this.engines.setLever(lever);
    this.gear = new GearSequence(gearDown);
    this.fuel = TH20.internalFuel;
    this.alpha = alpha;
    this.beta = 0;
    this.mach = mach;
    this.airspeed = speed;
    this.indicatedAirspeed = speed * Math.sqrt(air.density / SEA_LEVEL_DENSITY);
    this.loadFactor = 1;
    this.peakLoadFactor = 1;
    this._wasOnGround = speed < 5 && gearDown;
    this.wheels.onGround = this._wasOnGround;
  }

  /** Advance one fixed-rate physics substep (recommended dt = 1/240 s) */
  step(dt: number, groundHeight: (x: number, z: number) => number, windVec?: { x: number; y: number; z: number }) {
    const c = this.controls;
    const q = this.quaternion;
    const air = isa(this.position.y, this.air);

    // Air-relative velocity (accounting for 3D atmospheric wind/gusts)
    const vx = this.velocity.x - (windVec ? windVec.x : 0);
    const vy = this.velocity.y - (windVec ? windVec.y : 0);
    const vz = this.velocity.z - (windVec ? windVec.z : 0);
    const speed = Math.hypot(vx, vy, vz);

    this._qInv.copy(q).invert();
    const vb = this._vb.set(vx, vy, vz).applyQuaternion(this._qInv);
    const alpha = speed > 1.5 ? Math.atan2(-vb.y, -vb.z) : 0;
    const beta = speed > 1.5 ? Math.asin(clamp(vb.x / speed, -1, 1)) : 0;
    const mach = speed / air.speedOfSound;
    const qbar = 0.5 * air.density * speed * speed;
    const qS = qbar * TH20.wingArea;

    // Engines (keep playful sandbox infinite fuel reserve floor so player never flames out mid-airshow)
    const thrust = this.engines.update(dt, c.lever, air, mach, true);
    this.fuel = Math.max(TH20.internalFuel * 0.25, this.fuel - this.engines.fuelFlow * dt * 0.12);
    const mass = this.mass;
    const weight = mass * G0;

    // Hydraulic gear & spring-damper wheel ground contact
    this.gear.command(c.gear);
    this.gear.update(dt);
    const gearDrag = TH20.gearDrag * this.gear.legs;
    const wheels = this.wheels;
    wheels.update(this, groundHeight, this.gear.downLocked, c, dt);

    // Aerodynamic + propulsion + wheel forces
    const right = this._right.set(1, 0, 0).applyQuaternion(q);
    const up = this._up.set(0, 1, 0).applyQuaternion(q);
    const nose = this._nose.set(0, 0, -1).applyQuaternion(q);
    const force = this._force.copy(nose).multiplyScalar(thrust);
    const vHat = this._vHat;
    const cl = liftCoefficient(alpha, mach);

    if (speed > 1.5) {
      vHat.set(vx / speed, vy / speed, vz / speed);
      const liftDir = this._liftDir.crossVectors(right, vHat);
      if (liftDir.lengthSq() > 1e-8) liftDir.normalize();
      else liftDir.copy(up);
      const sideDir = this._sideDir.crossVectors(vHat, liftDir).normalize();
      // Aerodynamic ground effect reduces induced drag within one wingspan of the runway
      const hRatio = (16 * Math.max(0.15, wheels.height)) / TH20.wingSpan;
      const groundEffect = 1 / (1 + hRatio * hRatio);
      const cd = dragCoefficient(alpha, cl, mach, c.airbrake * TH20.airbrakeDrag + gearDrag)
        - groundEffect * inducedDragFactor(mach) * cl * cl;
      force.addScaledVector(liftDir, qS * cl);
      force.addScaledVector(vHat, -qS * cd);
      force.addScaledVector(sideDir, qS * TH20.sideForceSlope * beta);
    } else {
      vHat.copy(nose);
    }

    force.add(wheels.force);
    const loadFactor = force.dot(up) / weight;
    force.y -= weight;
    const accel = this._accel.copy(force).divideScalar(mass);

    if (wheels.onGround) {
      this._groundRotation(dt, qS, speed, beta);
      this._wasOnGround = true;
    } else {
      if (this._wasOnGround) this._liftOff(alpha, vHat);
      this._flyByWire(dt, { alpha, beta, mach, speed, qbar, qS, weight, right, up, vHat, accel, loadFactor });
    }

    // Semi-implicit Euler quaternion + position integration
    const omega = this.angularVelocity;
    const angle = omega.length() * dt;
    if (angle > 1e-12) {
      this._dq.setFromAxisAngle(this._axis.copy(omega).normalize(), angle);
      q.multiply(this._dq).normalize();
    }
    this.velocity.addScaledVector(accel, dt);
    this.position.addScaledVector(this.velocity, dt);

    // Belly-skid safety floor if gear is retracted or hard impact (zero crash soft-lock in sandbox)
    const minY = groundHeight(this.position.x, this.position.z) + (this.gear.downLocked ? TH20.gearFloor : TH20.bellyFloor);
    if (this.position.y < minY) {
      this.position.y = minY;
      if (this.velocity.y < 0) this.velocity.y *= -0.15;
    }

    // Telemetry
    this.alpha = alpha;
    this.beta = beta;
    this.mach = mach;
    this.airspeed = speed;
    this.indicatedAirspeed = speed * Math.sqrt(air.density / SEA_LEVEL_DENSITY);
    this.dynamicPressure = qbar;
    this.loadFactor = loadFactor;
    this.peakLoadFactor = Math.max(this.peakLoadFactor, loadFactor);
    this.pathAngle = Math.asin(clamp(vHat.y, -1, 1));
    this.bank = Math.atan2(-right.y, up.y);
  }

  private _groundRotation(dt: number, qS: number, speed: number, beta: number) {
    const c = this.controls;
    const omega = this.angularVelocity;
    const v = 2 * Math.max(speed, DAMPING_SPEED);
    const wheels = this.wheels.moment;

    const pitchAuth = qS * TH20.meanChord * TH20.groundPitchCtrl;
    const rollAuth = qS * TH20.wingSpan * TH20.groundRollCtrl;
    const pitchCtrl = clamp(
      GROUND_RATE_GAIN * TH20.inertia.pitch * (c.pitch * TH20.groundPitchRate - omega.x),
      -pitchAuth,
      pitchAuth,
    );
    const rollCtrl = clamp(
      GROUND_RATE_GAIN * TH20.inertia.roll * (-c.roll * TH20.groundRollRate - omega.z),
      -rollAuth,
      rollAuth,
    );
    const pitchM = wheels.x + pitchCtrl + (qS * TH20.meanChord * TH20.meanChord * TH20.pitchDamping * omega.x) / v;
    const rollM = wheels.z + rollCtrl + (qS * TH20.wingSpan * TH20.wingSpan * TH20.rollDamping * omega.z) / v;
    const yawM = wheels.y
      + qS * TH20.wingSpan * (-TH20.groundYawCtrl * c.yaw - TH20.weathercock * beta)
      + (qS * TH20.wingSpan * TH20.wingSpan * TH20.yawDamping * omega.y) / v;

    omega.x += (pitchM / TH20.inertia.pitch) * dt;
    omega.y += (yawM / TH20.inertia.yaw) * dt;
    omega.z += (rollM / TH20.inertia.roll) * dt;

    this.commandedLoadFactor = 1;
    const s = this.surfaces;
    s.pitch = pitchAuth > 1 ? pitchCtrl / pitchAuth : c.pitch;
    s.roll = rollAuth > 1 ? -rollCtrl / rollAuth : c.roll;
    s.yaw = c.yaw;
    s.canard = clamp(0.5 * s.pitch, -1, 1);
    s.slat = 0;
    s.airbrake = c.airbrake;
  }

  private _liftOff(alpha: number, vHat: THREE.Vector3) {
    this._wasOnGround = false;
    this._alphaRef = alpha;
    this._alphaRefRate = 0;
    this._rollRate = this._omegaWorld.copy(this.angularVelocity).applyQuaternion(this.quaternion).dot(vHat);
    this._pathHold = null;
  }

  private _flyByWire(
    dt: number,
    d: {
      alpha: number; beta: number; mach: number; speed: number; qbar: number; qS: number;
      weight: number; right: THREE.Vector3; up: THREE.Vector3; vHat: THREE.Vector3; accel: THREE.Vector3; loadFactor: number;
    },
  ) {
    const c = this.controls;
    const pathAngle = Math.asin(clamp(d.vHat.y, -1, 1));
    const bank = Math.atan2(-d.right.y, d.up.y);
    const stick = c.pitch;

    // Neutral stick holds the current flight-path angle (1G wings-level or coordinated level turn up to 60° bank)
    let neutral = neutralLoadFactor(pathAngle, bank);
    if (Math.abs(stick) < STICK_NEUTRAL && Math.abs(pathAngle) < PATH_HOLD_MAX) {
      this._pathHold ??= pathAngle;
      const correction = (PATH_HOLD_GAIN * (this._pathHold - pathAngle) * d.speed) / G0;
      neutral += clamp(correction, -1, 1) * Math.cos(bank);
    } else {
      this._pathHold = null;
    }

    const commanded = clamp(
      stick >= 0 ? neutral + stick * (TH20.loadFactorMax - neutral) : neutral + stick * (neutral - TH20.loadFactorMin),
      TH20.loadFactorMin,
      TH20.loadFactorMax,
    );
    const alphaCommand = d.qS > 1
      ? clamp(alphaForLift((commanded * d.weight) / d.qS, d.mach), TH20.alphaMin, TH20.alphaMax)
      : this._alphaRef;

    const w = TH20.pitchFreq;
    this._alphaRefRate += (w * w * (alphaCommand - this._alphaRef) - 2 * TH20.pitchDamp * w * this._alphaRefRate) * dt;
    this._alphaRef += this._alphaRefRate * dt;
    const alphaRate = this._alphaRefRate + ALPHA_GAIN * (this._alphaRef - d.alpha);

    const authority = clamp(d.qbar / CONTROL_PRESSURE, 0.15, 1);
    const rollRateMax = TH20.rollRateMax * clamp(Math.sqrt(d.qbar / TH20.rollRateFullPressure), 0.25, 1);
    const rollCommand = c.roll * rollRateMax;
    this._rollRate += (rollCommand - this._rollRate) * Math.min(1, dt / TH20.rollRespTime);

    const betaCommand = -c.yaw * TH20.sideslipMax * clamp(1 - d.qbar / 30000, 0.2, 1);
    const betaRate = SIDESLIP_GAIN * (betaCommand - d.beta);

    // Flight-path turn rate from normal acceleration
    const pathRate = this._pathRate.set(0, 0, 0);
    if (d.speed > 1.5) {
      const along = d.accel.dot(d.vHat);
      pathRate.copy(d.accel).addScaledVector(d.vHat, -along).cross(d.vHat).negate().divideScalar(d.speed);
      const rate = pathRate.length();
      if (rate > PATH_RATE_MAX) pathRate.multiplyScalar(PATH_RATE_MAX / rate);
    }

    const desired = this._desired
      .copy(pathRate)
      .addScaledVector(d.vHat, this._rollRate)
      .addScaledVector(d.right, alphaRate)
      .addScaledVector(d.up, betaRate)
      .multiplyScalar(authority)
      .applyQuaternion(this._qInv);

    const omega = this.angularVelocity;
    const reach = Math.max(0.12, authority) * dt;
    omega.x += clamp(desired.x - omega.x, -TH20.angAccelMax[1] * reach, TH20.angAccelMax[1] * reach);
    omega.y += clamp(desired.y - omega.y, -TH20.angAccelMax[2] * reach, TH20.angAccelMax[2] * reach);
    omega.z += clamp(desired.z - omega.z, -TH20.angAccelMax[0] * reach, TH20.angAccelMax[0] * reach);

    this.commandedLoadFactor = commanded;

    const s = this.surfaces;
    s.pitch = clamp(0.6 * ((commanded - 1) / (TH20.loadFactorMax - 1)) + 0.3 * (commanded - d.loadFactor), -1, 1);
    s.roll = clamp(this._rollRate / TH20.rollRateMax + (2 * (rollCommand - this._rollRate)) / Math.max(0.1, rollRateMax), -1, 1);
    s.yaw = clamp(-betaCommand / TH20.sideslipMax + 3 * d.beta, -1, 1);
    s.canard = clamp(-d.alpha / TH20.alphaMax + 0.45 * s.pitch, -1, 1);
    s.slat = clamp((d.alpha - 0.09) / 0.26, 0, 1);
    s.airbrake = c.airbrake;
  }
}

// ── War Thunder / OpenSkyFlight Mouse-Aim Instructor ──────────────────────────

const AIM_PITCH_MAX = (86 * Math.PI) / 180;
const BANK_FROM = (8 * Math.PI) / 180;
const BANK_FULL = (20 * Math.PI) / 180;
const SIDE_BANK_GAIN = 10;
const SIDE_BANK_MAX = (62 * Math.PI) / 180;
const PUSH_ROLL = (40 * Math.PI) / 180;
const PUSH_MAX = (40 * Math.PI) / 180;
const SWITCH_MARGIN = (15 * Math.PI) / 180;
const ROLL_BACK_WITHIN = (3 * Math.PI) / 180;
const ROLL_COMMIT = (150 * Math.PI) / 180;
const ROLL_GAIN = 1.65;
const ROLL_DAMPING = 0.16;
const PITCH_GAIN = 6.2;
const PITCH_DAMPING = 1.55;
const GROUND_STEER_GAP = (15 * Math.PI) / 180;

export class MouseAimInstructor {
  /** World aim direction yaw (0 = North -Z, positive = West -X) & pitch (rad) */
  yaw = 0;
  pitch = 0;
  readonly direction = new THREE.Vector3(0, 0, -1);

  private _body = new THREE.Vector3();
  private _nose = new THREE.Vector3();
  private _qInv = new THREE.Quaternion();
  private _rollDirection = 0;
  private _pushing = false;
  private _near = false;
  private _rollingBack = false;
  private _turnDirection = 0;

  syncTo(quaternion: THREE.Quaternion) {
    const nose = this._body.set(0, 0, -1).applyQuaternion(quaternion);
    this.yaw = Math.atan2(-nose.x, -nose.z);
    this.pitch = clamp(Math.asin(clamp(nose.y, -1, 1)), -AIM_PITCH_MAX, AIM_PITCH_MAX);
    this._update();
  }

  set(yaw: number, pitch: number) {
    this.yaw = yaw;
    this.pitch = clamp(pitch, -AIM_PITCH_MAX, AIM_PITCH_MAX);
    this._update();
  }

  move(dYaw: number, dPitch: number) {
    this.yaw = wrapAngle(this.yaw + dYaw);
    this.pitch = clamp(this.pitch + dPitch, -AIM_PITCH_MAX, AIM_PITCH_MAX);
    this._update();
  }

  steer(model: FlightModel, out: { pitch: number; roll: number; yaw?: number }) {
    const local = this._body.copy(this.direction).applyQuaternion(this._qInv.copy(model.quaternion).invert());
    const right = local.x;
    const up = local.y;
    const ahead = -local.z;
    const offset = Math.acos(clamp(ahead, -1, 1));

    const pull = Math.atan2(right, up);
    const pushRoll = Math.atan2(-right, -up);
    const elevation = Math.asin(clamp(up, -1, 1));
    const canPush = up < 0 && ahead > 0 && elevation > -PUSH_MAX;
    this._pushing = canPush && Math.abs(pushRoll) < PUSH_ROLL + (this._pushing ? SWITCH_MARGIN : 0);
    let over = this._pushing ? pushRoll : pull;

    if (Math.abs(over) > ROLL_COMMIT) {
      this._turnDirection ||= Math.sign(over) || 1;
      over = this._turnDirection * Math.abs(over);
    } else if (Math.abs(over) < Math.PI / 2) {
      this._turnDirection = 0;
    }

    const nose = this._nose.set(0, 0, -1).applyQuaternion(model.quaternion);
    const side = wrapAngle(Math.atan2(-nose.x, -nose.z) - this.yaw) * Math.cos(this.pitch);

    let upright: number;
    if (Math.abs(model.bank) > Math.PI / 2) {
      this._rollDirection ||= -Math.sign(model.bank) || 1;
      upright = this._rollDirection * Math.abs(model.bank);
    } else {
      this._rollDirection = 0;
      upright = clamp(SIDE_BANK_GAIN * side, -SIDE_BANK_MAX, SIDE_BANK_MAX) - model.bank;
    }

    if (offset < BANK_FROM) this._near = true;
    else if (offset > BANK_FULL) this._near = false;
    const inverted = Math.abs(model.bank) > Math.PI / 2;
    if (!inverted) this._rollingBack = false;
    else if (offset < ROLL_BACK_WITHIN) this._rollingBack = true;

    let bankError: number;
    if (inverted) {
      bankError = this._rollingBack ? upright : over;
    } else if (this._pushing) {
      bankError = this._near ? upright : over;
    } else {
      const toward = smoothstep(BANK_FROM, BANK_FULL, offset);
      bankError = toward * over + (1 - toward) * upright;
    }

    const rollRate = -model.angularVelocity.z;
    out.roll = clamp(ROLL_GAIN * bankError - ROLL_DAMPING * rollRate, -1, 1);

    const pitchError = Math.atan2(up, Math.max(ahead, 0.05));
    const lowest = this._pushing || this._near ? -1 : 0;
    out.pitch = clamp(PITCH_GAIN * pitchError - PITCH_DAMPING * model.angularVelocity.x, lowest, 1);
  }

  steerOnGround(model: FlightModel, out: { pitch: number; roll: number; yaw: number }) {
    this.steer(model, out);
    const nose = this._nose.set(0, 0, -1).applyQuaternion(model.quaternion);
    const gap = wrapAngle(this.yaw - Math.atan2(-nose.x, -nose.z));
    out.roll = 0;
    out.yaw = clamp(-gap / GROUND_STEER_GAP, -1, 1);
    // Keep nose wheel planted during taxi until lifting aim significantly above horizon
    if (this.pitch < 0.05) out.pitch = Math.min(0, out.pitch);
  }

  private _update() {
    const cp = Math.cos(this.pitch);
    this.direction.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
}

// ── Virtual 3° ILS Runway Approach Guidance (Runway 36 & Runway 18) ───────────

export type ApproachGuidance = {
  active: boolean;
  runway: '36' | '18';
  distM: number;
  locDev: number;   // -1 (left) .. +1 (right) of centerline
  glideDev: number; // -1 (below) .. +1 (above) 3° glideslope
  papiRed: number;  // 0..4 red lights (2 red + 2 white = on glideslope!)
};

export function computeApproachGuidance(
  pos: THREE.Vector3,
  nose: THREE.Vector3,
  runwayX: number,
  runwayZMin: number,
  runwayZMax: number,
): ApproachGuidance {
  const headingNorth = nose.z < -0.45;
  const headingSouth = nose.z > 0.45;
  if (!headingNorth && !headingSouth) {
    return { active: false, runway: '36', distM: 0, locDev: 0, glideDev: 0, papiRed: 2 };
  }
  const runway = headingNorth ? '36' : '18';
  const threshZ = headingNorth ? runwayZMax : runwayZMin;
  const distM = headingNorth ? (pos.z - threshZ) : (threshZ - pos.z);
  const lateralM = headingNorth ? (pos.x - runwayX) : (runwayX - pos.x);
  if (distM < -300 || distM > 2600 || Math.abs(lateralM) > 420 || pos.y > 420) {
    return { active: false, runway, distM, locDev: 0, glideDev: 0, papiRed: 2 };
  }
  const refDist = Math.max(120, distM + 150);
  const idealAlt = refDist * Math.tan((3.2 * Math.PI) / 180);
  const slopeAngleDeg = (Math.atan2(Math.max(0, pos.y), refDist) * 180) / Math.PI;
  const locDev = clamp(lateralM / Math.max(25, refDist * 0.14), -1, 1);
  const glideDev = clamp((pos.y - idealAlt) / Math.max(12, idealAlt * 0.45), -1, 1);
  // 4-light PAPI thresholds around 3.2° nominal glideslope
  let papiRed = 0;
  if (slopeAngleDeg < 3.6) papiRed++;
  if (slopeAngleDeg < 3.3) papiRed++;
  if (slopeAngleDeg < 2.95) papiRed++;
  if (slopeAngleDeg < 2.65) papiRed++;
  return { active: true, runway, distM: Math.max(0, distM), locDev, glideDev, papiRed };
}

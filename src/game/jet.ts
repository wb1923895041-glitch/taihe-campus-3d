import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import { toTex } from '../core/textures';
import {
  computeApproachGuidance,
  DRY_DETENT,
  FlightModel,
  MouseAimInstructor,
  AIRCRAFT,
  TH20,
  aircraftId,
  useAircraft,
  type ApproachGuidance,
} from './flight_fdm';
export { DRY_DETENT };
import type { Noises } from './fx';
import type { Marks } from './marks';
import { sampleWind3D } from './flight';
import { AIRBASE, FLY_CEILING, FLY_LIMIT, airbaseAt } from '../world/roadplan';
import { buildJ10, buildY20, type Built } from './planes';

/* Supersonic Stealth Fighter Jet ("太和苍穹号 · TH-20"):
   - Powered by a true 240 Hz 6-DOF Quaternion Flight Dynamics Model & Fly-By-Wire
     adapted from jeanjerome/OpenSkyFlight (MIT License):
     ISA 1976 atmosphere, delta-canard CL(α, M) & transonic wave-drag polar,
     twin WS-15 class afterburning turbofans with spool lag & dry detent,
     +9.0G / -3.2G & 29° AoA FBW envelope protection, ground effect,
     spring-damper tricycle oleo landing gear + nose-wheel steering + wheel brakes,
     War-Thunder-style Mouse-Aim Instructor + Direct 6-DOF Stick dual control,
     and Runway 36/18 3° ILS glideslope & virtual PAPI guidance. */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const _gust = { x: 0, y: 0, z: 0 };
const _nose = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _aimSteer = { pitch: 0, roll: 0, yaw: 0 };

/** Real sea-level speed of sound (ISA 1976) = 340.3 m/s */
export const MACH_1_MS = 340.3;
export const JET_VR_MS = 64;
/** centre of the aircraft above the ground on its wheels: 1.5 m for the TH-20, more for the transport */
const restHeight = () => TH20.restHeight;
const FIXED_SUBSTEP = 1 / 240;
/** Turning back at the edge of the world. A jet closing on the wall starts to turn once the wall is nearer than the room a `gPlan` G turn
    would need (but at least `bandMin` and at most `bandMax` metres); it turns toward the middle only as hard as it needs to (times `margin`),
    between `gMin` and `gMax` G, with the aim led by `lead` because the jet lags behind it, but never more than `ahead` (radians) off where the jet goes; it keeps turning until it heads within `release` (radians) of the middle, then the pilot has it back. */
export const EDGE_TURN = { gPlan: 3.2, bandMin: 500, bandMax: 6500, margin: 1.3, gMin: 2.5, gMax: 8.5, lead: 1.3, release: 1.1, ahead: 0.3 };

export type JetInput = {
  throttle: number;     // -1 throttle down / brake .. +1 throttle up (W/S)
  pitch: number;        // -1 push nose down .. +1 pull nose up (Space/↑ / Ctrl/↓)
  roll: number;         // -1 roll left (A) .. +1 roll right (D)
  yaw: number;          // -1 rudder left (Q) .. +1 rudder right (E)
  afterburner: boolean; // Shift / N instant full afterburner
  airbrake?: boolean;   // Z airbrake / wheel brakes
  wheelDelta?: number;  // Mouse wheel throttle micro-adjust
};

export type JetState = {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Legacy yaw (atan2(nose.x, nose.z)) for minimap & play.ts compatibility */
  yaw: number;
  pitch: number;
  roll: number;
  headingDeg: number;
  throttle: number;
  afterburner: boolean;
  reheat: number;
  coreRpm: number;
  airbrake: number;
  speed: number;
  iasKmh: number;
  tasKmh: number;
  mach: number;
  alphaDeg: number;
  betaDeg: number;
  vsiMs: number;
  agl: number;
  gLoad: number;
  peakG: number;
  grounded: boolean;
  gearDown: boolean;
  gearPos: number;
  justBrokeMach: boolean;
  wallHit: number;
  /** height of the ground under the jet when last it stood on something it could stand on: a wall it runs into is not ground */
  lastFloor: number;
  touchdown: boolean;
  /** has been well below the speed of sound since it last broke it */
  slowed: boolean;
  /** metres to the edge of the world, and whether it is turning back there by itself */
  edge: number;
  turning: boolean;
  pitchCmd: number;
  rollCmd: number;
  controlMode: 'mouse' | 'stick';
  aimDir: THREE.Vector3;
  approach: ApproachGuidance;
  /** Underlying 6-DOF flight dynamics engine & mouse-aim instructor */
  fdm: FlightModel;
  instructor: MouseAimInstructor;
};

/** 8 High-Altitude Supersonic Airshow Sky Rings spanning the 4.4km open world */
export const JET_RINGS: { x: number; z: number; alt: number; yaw: number; name: string }[] = [
  { x: AIRBASE.runwayX, z: -280, alt: 48, yaw: 0, name: '跑道离地爬升环' },
  { x: AIRBASE.runwayX, z: -980, alt: 110, yaw: 0, name: '北空域超音速环' },
  { x: -420, z: -1250, alt: 155, yaw: Math.PI / 2, name: '北环高速天际环' },
  { x: 640, z: -1250, alt: 185, yaw: Math.PI / 2, name: '东北云端突破环' },
  { x: 1220, z: -220, alt: 140, yaw: 0, name: '东环高速俯冲环' },
  { x: 100, z: 0, alt: 95, yaw: Math.PI / 2, name: '太和中学低空通场环' },
  { x: 240, z: 1150, alt: 165, yaw: Math.PI / 2, name: '南环极速回旋环' },
  { x: -1050, z: 980, alt: 78, yaw: 0, name: '36号跑道五边进近环' },
];

/** Create a freshly initialized 6-DOF JetState parked on Runway 36 facing North (-Z) */
export function createJetState(x = AIRBASE.jetSpawn.x, y = restHeight() + 0.06, z = AIRBASE.jetSpawn.z, yaw = AIRBASE.jetSpawn.yaw): JetState {
  const fdm = new FlightModel();
  const instructor = new MouseAimInstructor();
  // Legacy yaw=Math.PI means nose facing North (-Z), which is identity quaternion in -Z forward body frame
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw - Math.PI);
  fdm.reset(new THREE.Vector3(x, y, z), q, 0, 0, true);
  instructor.syncTo(q);
  return {
    pos: fdm.position,
    vel: fdm.velocity,
    quaternion: fdm.quaternion,
    yaw,
    pitch: 0,
    roll: 0,
    headingDeg: 0,
    throttle: 0,
    afterburner: false,
    reheat: 0,
    coreRpm: 0,
    airbrake: 0,
    speed: 0,
    iasKmh: 0,
    tasKmh: 0,
    mach: 0,
    alphaDeg: 0,
    betaDeg: 0,
    vsiMs: 0,
    agl: 0,
    gLoad: 1,
    peakG: 1,
    grounded: true,
    gearDown: true,
    gearPos: 1,
    justBrokeMach: false,
    wallHit: 0,
    lastFloor: 0.05,
    touchdown: false, slowed: true, edge: FLY_LIMIT, turning: false,
    pitchCmd: 0,
    rollCmd: 0,
    controlMode: 'mouse',
    aimDir: instructor.direction.clone(),
    approach: { active: false, runway: '36', distM: 0, locDev: 0, glideDev: 0, papiRed: 2 },
    fdm,
    instructor,
  };
}

/** Pure deterministic 240Hz 6-DOF supersonic aerodynamics & FBW integrator (headless-testable) */
/* Points on the airframe that touch what the jet runs into (body frame, forward -z): nose, tail, wingtips, fin tops, canopy, belly,
   intake lips. Before, one point under the middle was asked how high the ground was, so a wing went through a wall untouched. */
const PROBES_TH20 = [[0, 0, -9.4], [0, 0.3, 6.3], [6.4, 0, 3.4], [-6.4, 0, 3.4], [2.5, 2.9, 4.9], [-2.5, 2.9, 4.9], [0, 1.3, -3.6], [0, -0.7, 0], [1.9, -0.3, -2.6], [-1.9, -0.3, -2.6], [3.6, 0, 0.4], [-3.6, 0, 0.4]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
const v3 = (l: number[][]) => l.map(([x, y, z]) => new THREE.Vector3(x, y, z));
const PROBES: Record<string, THREE.Vector3[]> = {
  th20: PROBES_TH20,
  j10: v3([[0, 0, -9.5], [0, 0.2, 7.4], [4.9, -0.08, 5.6], [-4.9, -0.08, 5.6], [0, 4.3, 6.6], [0, 1.1, -4.5], [0, -1.45, -2.5], [2.5, 0.35, -2.3], [-2.5, 0.35, -2.3]]),
  y20: v3([[0, -0.5, -23.2], [0, 2.4, 24], [25, 1.75, 8], [-25, 1.75, 8], [0, 11.2, 22.5], [9, 11.2, 24], [-9, 11.2, 24], [0, -3.0, 0], [0, -2.8, -14], [7.6, -0.4, -1.5], [-7.6, -0.4, -1.5], [13.6, 0, 1.5], [-13.6, 0, 1.5], [0, 1.6, -20]]),
};
const _p = new THREE.Vector3(), _was = new THREE.Vector3(), _n = new THREE.Vector3(), _vt = new THREE.Vector3();
export const IMPACT = { bounce: 0.2, slide: 0.85, scrape: 0.55, hard: 40 };
/** Is this point inside something solid? Returns the outward normal in _n, or false. */
function inside(p: THREE.Vector3, was: THREE.Vector3, floorAt: (x: number, z: number) => number, ground: number): boolean {
  const a = airbaseAt(p.x, p.z);
  if (a?.roofFrom !== undefined && p.y > a.roofFrom && p.y < a.top + 2) { _n.set(0, was.y < a.roofFrom ? -1 : 1, 0); return true; } // the hangar's roof, from below or above
  const h = floorAt(p.x, p.z); if (h <= p.y || h < ground + 0.6) return false;
  if (was.y >= h - 0.3) { _n.set(0, 1, 0); return true; } // came down on a roof
  // the wall it went through: going back along x alone, or along z alone, gets it out (a wall can be thinner than the jet is long,
  // so the lower ground beside it is no guide: that is often the far side)
  const free = (x: number, z: number) => floorAt(x, z) <= p.y || floorAt(x, z) < ground + 0.6;
  const dx = was.x - p.x, dz = was.z - p.z, outX = free(was.x, p.z), outZ = free(p.x, was.z);
  if (outX && (!outZ || Math.abs(dx) >= Math.abs(dz))) _n.set(Math.sign(dx) || 1, 0, 0);
  else if (outZ) _n.set(0, 0, Math.sign(dz) || 1);
  else { _n.set(dx, 0, dz); if (_n.lengthSq() < 1e-8) _n.set(0, 1, 0); _n.normalize(); }
  return true;
}
/** Keeps the airframe out of buildings: pushed back out the way it went in, its speed into the wall taken away (a little bounces back),
    its speed along it rubbed down. A hard hit is a crash: it stops there. Never thrown upward. */
function collide(st: JetState, floorAt: (x: number, z: number) => number) {
  const fdm = st.fdm, back = fdm.velocity.clone().multiplyScalar(-1 / 60);
  for (let pass = 0; pass < 3; pass++) {
    let hit = false;
    for (const q of PROBES[aircraftId] ?? PROBES_TH20) {
      if (st.gearDown && q.y < -0.5 * TH20.restHeight / 1.5 && fdm.onGround) continue; // on the wheels the belly is the ground's business
      _p.copy(q).applyQuaternion(fdm.quaternion).add(fdm.position); _was.copy(_p).add(back);
      if (!inside(_p, _was, floorAt, st.lastFloor)) continue;
      const n = _n.clone(); let k = 0; // out, a quarter metre at a time
      do { fdm.position.addScaledVector(n, 0.25); _p.addScaledVector(n, 0.25); } while (++k < 48 && inside(_p, _was, floorAt, st.lastFloor));
      const vn = fdm.velocity.dot(n);
      if (vn < 0) {
        const impact = -vn; st.wallHit = Math.max(st.wallHit, impact);
        _vt.copy(fdm.velocity).addScaledVector(n, -vn).multiplyScalar(impact > IMPACT.hard ? 0.08 : impact > 8 ? IMPACT.scrape : IMPACT.slide);
        fdm.velocity.copy(_vt).addScaledVector(n, impact > IMPACT.hard ? 0 : impact * IMPACT.bounce);
        if (impact > 8) fdm.angularVelocity.multiplyScalar(0.3);
      }
      hit = true; break;
    }
    if (!hit) break;
  }
}

export function stepJet(
  st: JetState,
  dt: number,
  inp: JetInput,
  piloted: boolean,
  floorAt: (x: number, z: number) => number,
  wind = 0,
  simTime = 0,
) {
  const fdm = st.fdm;
  const inst = st.instructor;
  const frameDt = Math.min(dt, 0.05);
  const prevMach = st.mach;
  const wasGrounded = st.grounded;
  st.justBrokeMach = false;
  st.wallHit = 0;
  st.touchdown = false;

  // ── 1. Throttle Lever (0 .. 0.80 Military Dry Detent .. 1.00 Full Afterburner) + Airbrake / Wheel Brakes ──
  let lever = fdm.controls.lever;
  let airbrake = 0;
  let wheelBrake = 0;

  if (!piloted) {
    lever = Math.max(0, lever - frameDt * 0.65);
    wheelBrake = fdm.onGround ? 0.85 : 0;
    airbrake = !fdm.onGround ? 0.45 : 0;
  } else {
    if (inp.afterburner) {
      lever = Math.min(1, lever + frameDt * 1.45);
    } else {
      if (inp.throttle > 0.05) {
        // W increases smoothly up to full afterburner (pauses gently near 0.80 dry detent)
        lever = Math.min(1, lever + inp.throttle * frameDt * 0.72);
      } else if (inp.throttle < -0.05) {
        lever = Math.max(0, lever + inp.throttle * frameDt * 0.88);
        // Holding S near idle automatically deploys Airbrake & Wheel Brakes for effortless landing rollout!
        if (lever < 0.06) {
          airbrake = 1;
          wheelBrake = 1;
        }
      }
      if (inp.wheelDelta) {
        lever = THREE.MathUtils.clamp(lever + inp.wheelDelta * 0.08, 0, 1);
      }
    }
    if (inp.airbrake) {
      airbrake = 1;
      wheelBrake = 1;
    }
  }

  fdm.controls.lever = lever;
  fdm.controls.airbrake = airbrake;
  fdm.controls.brake = wheelBrake;
  fdm.controls.gear = st.gearDown;

  // ── 2. Dual Control Mixing: War Thunder Mouse-Aim Instructor + Seamless Keyboard Stick Override ──
  const manualStick = piloted && (Math.abs(inp.pitch) > 0.04 || Math.abs(inp.roll) > 0.04);
  const manualYaw = piloted && Math.abs(inp.yaw) > 0.04;

  // Near the edge of the world, a circle round the campus, the jet banks round by itself; as soon as it heads inwards the pilot has it again
  const out = Math.hypot(fdm.position.x, fdm.position.z), closing = Math.max(0, (fdm.velocity.x * fdm.position.x + fdm.velocity.z * fdm.position.z) / (out || 1));
  st.edge = FLY_LIMIT - out;
  const most = TH20.loadFactorMax / 9; // a transport cannot pull what a fighter can: planned for more room and a flatter turn
  const band = THREE.MathUtils.clamp((closing * closing) / (9.81 * EDGE_TURN.gPlan * most), EDGE_TURN.bandMin, EDGE_TURN.bandMax);
  const toCenterYaw = Math.atan2(fdm.position.x, fdm.position.z);
  const velYaw = Math.atan2(-fdm.velocity.x, -fdm.velocity.z), offCenter = Math.abs(Math.atan2(Math.sin(toCenterYaw - velYaw), Math.cos(toCenterYaw - velYaw)));
  st.turning = !fdm.onGround && piloted && (st.turning ? offCenter > EDGE_TURN.release && st.edge < EDGE_TURN.bandMax * 1.2 : closing > 5 && st.edge < band);
  const nearEdge = st.turning;

  let cmdPitch = 0;
  let cmdRoll = 0;
  let cmdYaw = 0;

  if (!piloted) {
    if (!fdm.onGround) {
      // Gentle wings-level glide when pilot ejects
      inst.syncTo(fdm.quaternion);
      inst.pitch = -0.08;
      inst.steer(fdm, _aimSteer);
      cmdPitch = _aimSteer.pitch;
      cmdRoll = _aimSteer.roll;
    }
  } else if (nearEdge) {
    // Arc back toward the middle in a banked turn just tight enough to turn away before the wall, instead of a sudden 9 G loop
    const gWant = ((closing * closing) / (9.81 * Math.max(st.edge, 40))) * EDGE_TURN.margin / Math.sqrt(most), gNeed = THREE.MathUtils.clamp(gWant, 1 + (EDGE_TURN.gMin - 1) * most, EDGE_TURN.gMax * most);
    if (gWant > EDGE_TURN.gMax * most) fdm.controls.airbrake = 1; // too fast to turn in the room left: the airbrake comes out until it can
    const rate = ((gNeed * 9.81) / Math.max(fdm.airspeed, 60)) * EDGE_TURN.lead * frameDt;
    const dYaw = Math.atan2(Math.sin(toCenterYaw - inst.yaw), Math.cos(toCenterYaw - inst.yaw));
    const next = inst.yaw + THREE.MathUtils.clamp(dYaw, -rate, rate), lead = Math.atan2(Math.sin(next - velYaw), Math.cos(next - velYaw)); // never far ahead of where the jet goes, or the aim pulls 9 G
    inst.set(velYaw + THREE.MathUtils.clamp(lead, -EDGE_TURN.ahead * Math.sqrt(most), EDGE_TURN.ahead * Math.sqrt(most)), THREE.MathUtils.clamp(inst.pitch, -0.05, 0.25));
    inst.steer(fdm, _aimSteer);
    cmdPitch = _aimSteer.pitch;
    cmdRoll = _aimSteer.roll;
  } else if (st.controlMode === 'mouse' && !manualStick) {
    if (fdm.onGround) {
      inst.steerOnGround(fdm, _aimSteer);
      cmdPitch = _aimSteer.pitch;
      cmdRoll = 0;
      cmdYaw = manualYaw ? inp.yaw : _aimSteer.yaw;
    } else {
      inst.steer(fdm, _aimSteer);
      cmdPitch = _aimSteer.pitch;
      cmdRoll = _aimSteer.roll;
      cmdYaw = manualYaw ? inp.yaw : 0;
    }
  } else {
    // Direct 6-DOF Fly-By-Wire Stick control (or instant keyboard override!)
    cmdPitch = inp.pitch;
    cmdRoll = inp.roll;
    // On ground, A/D also assists nose-wheel steering if Q/E rudder isn't held
    cmdYaw = fdm.onGround ? THREE.MathUtils.clamp(inp.yaw + inp.roll * 0.85, -1, 1) : inp.yaw;
    // Sync mouse-aim circle smoothly to nose while overriding with keyboard so returning to mouse is seamless
    if (st.controlMode === 'mouse') inst.syncTo(fdm.quaternion);
  }

  fdm.controls.pitch = THREE.MathUtils.clamp(cmdPitch, -1, 1);
  fdm.controls.roll = THREE.MathUtils.clamp(cmdRoll, -1, 1);
  fdm.controls.yaw = THREE.MathUtils.clamp(cmdYaw, -1, 1);

  // Sample 3D atmospheric wind vector once per frame
  if (wind > 0.02) {
    sampleWind3D(fdm.position.x, fdm.position.y, fdm.position.z, simTime, wind * 6.5, _gust);
  } else {
    _gust.x = _gust.y = _gust.z = 0;
  }

  // ── 3. Fixed 240 Hz Sub-Stepped 6-DOF Physics Integration ──
  const steps = Math.max(1, Math.min(16, Math.ceil(frameDt / FIXED_SUBSTEP)));
  const subDt = frameDt / steps;
  let maxTouchdownSink = 0;
  /* What the wheels and the belly may stand on. A building higher than the jet is a wall, not ground: given as ground, the belly
     floor lifted the jet onto its roof in one frame, which is how running into a house threw it into the air. */
  const ground = (x: number, z: number) => { const h = floorAt(x, z); return h > fdm.position.y - 0.9 && h > st.lastFloor + 0.6 ? st.lastFloor : h; };
  for (let i = 0; i < steps; i++) {
    fdm.step(subDt, ground, wind > 0.02 ? _gust : undefined);
    if (fdm.wheels.touchdownSink > maxTouchdownSink) maxTouchdownSink = fdm.wheels.touchdownSink;
  }

  // Towards the ceiling the climb eases off; the aim is let down with it, so the jet levels out there instead of hanging on its nose
  const room = FLY_CEILING - fdm.position.y;
  if (room < 1200) {
    fdm.velocity.y = Math.min(fdm.velocity.y, Math.max(0, room) * 0.25);
    if (piloted && inst.pitch > 0.02 + Math.max(0, room) / 1200) inst.set(inst.yaw, inst.pitch + (0.02 + Math.max(0, room) / 1200 - inst.pitch) * Math.min(1, frameDt * 3));
    fdm.position.y = Math.min(fdm.position.y, FLY_CEILING);
  }
  collide(st, floorAt);
  st.lastFloor = ground(fdm.position.x, fdm.position.z);
  const past = Math.hypot(fdm.position.x, fdm.position.z) / FLY_LIMIT; if (past > 1) { fdm.position.x /= past; fdm.position.z /= past; }

  // ── 4. Sync Telemetry & Legacy Angles from True Quaternion ──
  _nose.set(0, 0, -1).applyQuaternion(fdm.quaternion);
  _right.set(1, 0, 0).applyQuaternion(fdm.quaternion);
  _up.set(0, 1, 0).applyQuaternion(fdm.quaternion);

  st.yaw = Math.atan2(_nose.x, _nose.z);
  st.pitch = Math.asin(THREE.MathUtils.clamp(_nose.y, -1, 1));
  st.roll = fdm.bank;
  st.headingDeg = ((Math.atan2(_nose.x, -_nose.z) * 180) / Math.PI + 360) % 360;
  st.throttle = lever;
  st.reheat = fdm.engines.reheat;
  st.coreRpm = fdm.engines.core;
  st.afterburner = fdm.engines.reheat > 0.08;
  st.airbrake = airbrake;
  st.speed = fdm.airspeed;
  st.tasKmh = fdm.airspeed * 3.6;
  st.iasKmh = fdm.indicatedAirspeed * 3.6;
  st.mach = fdm.mach;
  st.alphaDeg = (fdm.alpha * 180) / Math.PI;
  st.betaDeg = (fdm.beta * 180) / Math.PI;
  st.vsiMs = fdm.velocity.y;
  st.agl = Math.max(0, fdm.position.y - floorAt(fdm.position.x, fdm.position.z) - restHeight());
  st.gLoad = fdm.loadFactor;
  st.peakG = fdm.peakLoadFactor;
  st.grounded = fdm.onGround;
  st.gearPos = fdm.gear.legs;
  st.pitchCmd = fdm.surfaces.pitch;
  st.rollCmd = fdm.surfaces.roll;
  st.aimDir.copy(inst.direction);
  st.approach = computeApproachGuidance(fdm.position, _nose, AIRBASE.runwayX, AIRBASE.runwayZMin, AIRBASE.runwayZMax);

  if (!wasGrounded && fdm.onGround && maxTouchdownSink > 0.6) {
    st.touchdown = true;
  }
  if (st.mach < 0.85) st.slowed = true; // hovering about Mach 1 is one crossing, not ten
  if (prevMach < 1.0 && st.mach >= 1.0 && !st.grounded && st.slowed) {
    st.justBrokeMach = true; st.slowed = false;
  }
}

/* ---- Aerospace Procedural Lofting & Airfoil Builders ---- */

export type Station = { z: number; hw: number; topH: number; botH: number; chineY: number; spineFlat?: number };

/** Multi-station chined stealth fuselage loft (diamond/hex chined profile with sharp radar-deflecting edges) */
export function buildStealthFuselage(stations: Station[], segs = 24): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const zMin = stations[stations.length - 1].z, zMax = stations[0].z;

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const vCoord = (st.z - zMin) / Math.max(0.01, zMax - zMin);
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2; // 0 = right chine, PI/2 = top spine, PI = left chine, 3PI/2 = ventral belly
      const ca = Math.cos(a), sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.78) * st.hw;
      let sy: number;
      if (sa >= 0) {
        // Upper stealth deck: sharp chine edge rising to sculpted spine
        const arch = Math.pow(sa, 0.82);
        const flat = st.spineFlat ?? 0;
        sy = st.chineY + arch * (st.topH - st.chineY) * (1 - flat * Math.pow(sa, 4) * 0.25);
      } else {
        // Flat stealth ventral weapons-bay belly
        sy = st.chineY - Math.pow(-sa, 0.62) * (st.chineY - st.botH);
      }
      pos.push(sx, sy, st.z);
      uvs.push(u * 2, vCoord * 2);
    }
  }
  const stride = segs + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let i = 0; i < segs; i++) {
      const a = s * stride + i, b = a + 1, c = (s + 1) * stride + i, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** True symmetrical NACA-0008 supersonic airfoil lofted wing/fin/canard (left or right side) */
export function buildAirfoilSurface(
  rootX: number, tipX: number,
  rootLeadZ: number, rootTrailZ: number,
  tipLeadZ: number, tipTrailZ: number,
  rootThick: number, tipThick: number,
  yRoot = 0, yTip = 0,
): THREE.BufferGeometry {
  const naca = (t: number) => 5 * (0.2969 * Math.sqrt(Math.max(0, t)) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t);
  const profN = 12;
  const ringPts: [number, number][] = []; // [chordFrac 0..1, thicknessSign*naca]
  for (let i = 0; i <= profN; i++) {
    const t = i / profN;
    ringPts.push([t, naca(t)]);
  }
  for (let i = profN - 1; i >= 0; i--) {
    const t = i / profN;
    ringPts.push([t, -naca(t)]);
  }
  const spanSegs = 6;
  const stride = ringPts.length;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let s = 0; s <= spanSegs; s++) {
    const k = s / spanSegs;
    const x = THREE.MathUtils.lerp(rootX, tipX, k);
    const y0 = THREE.MathUtils.lerp(yRoot, yTip, k);
    const zLead = THREE.MathUtils.lerp(rootLeadZ, tipLeadZ, k);
    const zTrail = THREE.MathUtils.lerp(rootTrailZ, tipTrailZ, k);
    const chord = zLead - zTrail;
    const thick = THREE.MathUtils.lerp(rootThick, tipThick, k);
    for (let i = 0; i < stride; i++) {
      const [cf, th] = ringPts[i];
      pos.push(x, y0 + th * thick, zLead - cf * chord);
      uvs.push(k, cf);
    }
  }
  const flip = tipX < rootX;
  for (let s = 0; s < spanSegs; s++) {
    for (let i = 0; i < stride - 1; i++) {
      const a = s * stride + i, b = a + 1, c = (s + 1) * stride + i, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  // Cap wingtip cleanly
  const tipStart = spanSegs * stride;
  const tipCenterIdx = pos.length / 3;
  pos.push(tipX, yTip, (tipLeadZ + tipTrailZ) * 0.5);
  uvs.push(1, 0.5);
  for (let i = 0; i < stride - 1; i++) {
    if (flip) idx.push(tipCenterIdx, tipStart + i + 1, tipStart + i);
    else idx.push(tipCenterIdx, tipStart + i, tipStart + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Smooth lofted teardrop bubble canopy glass */
export function buildBubbleCanopy(): THREE.BufferGeometry {
  const stations: [number, number, number, number][] = [
    // [z, halfWidth, baseY, peakY]
    [5.65, 0.02, 0.52, 0.54],
    [5.15, 0.44, 0.54, 0.92],
    [4.45, 0.64, 0.56, 1.24],
    [3.65, 0.68, 0.56, 1.32],
    [2.75, 0.62, 0.55, 1.22],
    [1.85, 0.46, 0.54, 0.98],
    [1.15, 0.16, 0.52, 0.66],
  ];
  const segs = 16;
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let s = 0; s < stations.length; s++) {
    const [z, hw, by, py] = stations[s];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = t * Math.PI; // 0 right -> PI left over top arch
      pos.push(Math.cos(a) * hw, by + Math.sin(a) * (py - by), z);
      uvs.push(t, s / (stations.length - 1));
    }
  }
  const stride = segs + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let i = 0; i < segs; i++) {
      const a = s * stride + i, b = a + 1, c = (s + 1) * stride + i, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The nozzle's metal after many hours of burner: straw and blue heat tint towards the exit, dark soot at the very edge, and the lines
    between the sixteen flaps and their seals. u goes round, v along the profile (front to back). */
function makeNozzleHeatTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const W = 256, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  const v = g.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, '#9aa0a8'); v.addColorStop(0.35, '#a39a86'); v.addColorStop(0.55, '#b59a6a'); v.addColorStop(0.72, '#6f6aa0'); v.addColorStop(0.86, '#4d5a86'); v.addColorStop(1, '#2a2a2e');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) { const x = (i / 16) * W; g.fillStyle = 'rgba(10,10,14,0.55)'; g.fillRect(x, H * 0.3, 2, H * 0.7); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x + 3, H * 0.3, W / 16 - 6, H * 0.7); }
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(20,18,16,${Math.random() * 0.12})`; g.fillRect(Math.random() * W, H * 0.5 + Math.random() * H * 0.5, 1 + Math.random() * 3, 1); }
  return toTex(c, { srgb: true, wrap: true, aniso: 4 });
}

/** 1024px high-res procedural 5th-gen stealth RAM panel-line, rivet & livery skin texture */
export function makeStealthSkinTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const W = 1024, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;

  // Base neutral stealth mid-tone (multiplied by paintUniform in shader)
  g.fillStyle = '#c8cfd8';
  g.fillRect(0, 0, W, H);

  // Subtle splinter stealth RAM panel tone shifts
  const panels: [number, number, number, number, string][] = [
    [0, 0, 512, 220, 'rgba(255,255,255,0.08)'],
    [512, 80, 512, 260, 'rgba(15,23,42,0.09)'],
    [120, 260, 380, 240, 'rgba(15,23,42,0.07)'],
    [520, 360, 420, 220, 'rgba(255,255,255,0.06)'],
    [60, 560, 440, 260, 'rgba(15,23,42,0.08)'],
    [560, 620, 380, 240, 'rgba(255,255,255,0.07)'],
  ];
  for (const [x, y, w, h, col] of panels) {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  }

  /* Panel lines: panels of many sizes, as the airframe is cut, each edge a fine dark line with a lighter lip beside it; the access
     doors of stealth aircraft have sawtooth edges, some here do. Rivets only along a few seams. Seeded, so the jet is the same each time. */
  let k = 9; const rnd = () => ((k = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0) >>> 0) / 4294967296;
  const seam = (x0: number, y0: number, x1: number, y1: number, saw = false) => {
    g.beginPath(); g.moveTo(x0, y0); const n = saw ? Math.max(2, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 18)) : 1;
    for (let i = 1; i <= n; i++) { const t = i / n, off = saw && i < n ? (i % 2 ? 6 : -6) : 0; g.lineTo(x0 + (x1 - x0) * t + (y1 !== y0 ? off : 0), y0 + (y1 - y0) * t + (x1 !== x0 ? off : 0)); }
    g.strokeStyle = 'rgba(12,18,28,0.30)'; g.lineWidth = 1.5; g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1; g.translate(1.5, 1.5); g.stroke(); g.translate(-1.5, -1.5);
  };
  for (let i = 0; i < 70; i++) {
    const w = 40 + rnd() * 220, h = 30 + rnd() * 160, x = rnd() * (W - w), y = rnd() * (H - h), saw = rnd() < 0.3;
    g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.02 + rnd() * 0.04})` : `rgba(15,23,42,${0.02 + rnd() * 0.05})`; g.fillRect(x, y, w, h);
    seam(x, y, x + w, y, saw); seam(x + w, y, x + w, y + h, saw); seam(x + w, y + h, x, y + h, saw); seam(x, y + h, x, y, saw);
    if (rnd() < 0.25) { g.fillStyle = 'rgba(15,23,42,0.22)'; for (let r = x + 6; r < x + w - 4; r += 11) { g.fillRect(r, y + 4, 1.5, 1.5); g.fillRect(r, y + h - 6, 1.5, 1.5); } }
  }
  // long frames and stringers that run the length of the fuselage
  for (let x = 60; x < W; x += 150 + rnd() * 120) seam(x, 0, x, H);

  // soot and wear: faint streaks running aft, darker toward the engines
  for (let i = 0; i < 140; i++) {
    const x = rnd() * W, y = rnd() * H, len = 40 + rnd() * 140;
    const grd = g.createLinearGradient(x, y, x, y + len);
    grd.addColorStop(0, `rgba(15,23,42,${0.05 + rnd() * 0.08})`);
    grd.addColorStop(1, 'rgba(15,23,42,0)');
    g.fillStyle = grd;
    g.fillRect(x, y, 1 + rnd() * 3, len);
  }

  return toTex(c, { srgb: true, wrap: true, aniso: 8 });
}

export class FighterJet {
  readonly group = new THREE.Group();
  readonly jet = new THREE.Group();
  /** Rotated 180° around Y so sculpted +Z-nose geometry aligns with -Z-forward 6-DOF body frame */
  private airframe = new THREE.Group();
  state: JetState;
  /** which aircraft: th20, j10 or y20 (see AIRCRAFT in flight_fdm.ts) */
  type = 'th20';
  private nozzle!: (x: number, parent?: THREE.Object3D, y?: number, z?: number, size?: number) => THREE.Group;
  private hullMat!: THREE.Material;
  private others: Record<string, Built> = {};

  private paintUniform = { value: new THREE.Color('#3b4758') };
  private flameU = { uReheat: { value: 0 }, uCore: { value: 0 }, uLen: { value: 1 } };
  private flameL!: THREE.Group;
  private flameR!: THREE.Group;
  private canardL = new THREE.Group();
  private canardR = new THREE.Group();
  private elevonL = new THREE.Group();
  private elevonR = new THREE.Group();
  private airbrakePivot = new THREE.Group();
  private gearGroup = new THREE.Group();
  private gearLegs: THREE.Group[] = [];
  private shockCone!: THREE.Mesh;
  private shockMat!: THREE.ShaderMaterial;
  private shockT = 0;

  private rings: { mesh: THREE.Mesh; pos: THREE.Vector3; cd: number; mat: THREE.ShaderMaterial; name: string }[] = [];
  private animT = 0;
  ringsHit = new Set<number>();

  constructor(
    private live: LivePass,
    private roofs: Roofs,
    private marks: Marks | null,
    private noise: Noises,
    private extraHeight: (x: number, z: number) => number = () => 0,
  ) {
    this.state = createJetState(
      AIRBASE.jetSpawn.x,
      this.floorAt(AIRBASE.jetSpawn.x, AIRBASE.jetSpawn.z) + restHeight(),
      AIRBASE.jetSpawn.z,
      AIRBASE.jetSpawn.yaw,
    );
    this.airframe.rotation.y = Math.PI;
    this.jet.add(this.airframe);
    this.buildJetMesh();
    this.buildAirshowRings();
    this.group.add(this.jet);
    this.group.visible = false;
    live.scene.add(this.group);
    this.syncVisual(0.016, false);
  }

  show(on: boolean) {
    this.group.visible = on;
  }

  setPaint(hex: string) {
    const c = new THREE.Color(hex);
    c.lerp(new THREE.Color('#2c3646'), 0.35);
    this.paintUniform.value.copy(c);
  }

  /** Change the aircraft. Only on the ground and standing: it is set back on the runway as the new type, with its own wheels. */
  setType(id: string): boolean {
    if (!AIRCRAFT[id] || (!this.state.grounded && this.type !== id)) return false;
    useAircraft(id); this.type = id;
    if (id !== 'th20' && !this.others[id]) {
      const mat = (c: string, o = {}) => this.pbrMat(c, o), built = id === 'j10' ? buildJ10(this.hullMat, mat, (x, p, y, z, k) => this.nozzle(x, p, y, z, k)) : buildY20(mat);
      built.group.rotation.y = Math.PI; this.jet.add(built.group); this.others[id] = built;
    }
    this.airframe.visible = id === 'th20'; for (const [k, b] of Object.entries(this.others)) b.group.visible = k === id;
    const mode = this.state.controlMode; this.state = createJetState(AIRBASE.jetSpawn.x, this.floorAt(AIRBASE.jetSpawn.x, AIRBASE.jetSpawn.z) + restHeight(), AIRBASE.jetSpawn.z, AIRBASE.jetSpawn.yaw); this.state.controlMode = mode;
    this.resetRunway(); return true;
  }
  /** where the pilot's eye is (body frame) and how far behind the chase camera sits */
  get view() { return this.type === 'y20' ? { eye: [0, 1.55, -19.8], tall: 9, reach: 62 } : this.type === 'j10' ? { eye: [0, 1.0, -4.6], tall: 3.0, reach: 19 } : { eye: [0, 1.12, -3.55], tall: 3.2, reach: 20 }; }

  /** Switch between War Thunder Mouse-Aim Instructor and Direct 6-DOF Stick mode */
  toggleControlMode(): 'mouse' | 'stick' {
    this.state.controlMode = this.state.controlMode === 'mouse' ? 'stick' : 'mouse';
    this.state.instructor.syncTo(this.state.fdm.quaternion);
    this.state.aimDir.copy(this.state.instructor.direction);
    this.noise.ping();
    return this.state.controlMode;
  }

  /** Move the Mouse-Aim Instructor target circle by mouse radians (dYaw: left +, dPitch: up +) */
  moveMouseAim(dYaw: number, dPitch: number) {
    this.state.instructor.move(dYaw, dPitch);
    this.state.aimDir.copy(this.state.instructor.direction);
  }

  /** Align Mouse-Aim Instructor target circle with current nose attitude */
  syncMouseAim() {
    this.state.instructor.syncTo(this.state.fdm.quaternion);
    this.state.aimDir.copy(this.state.instructor.direction);
  }

  resetRunway() {
    const y = this.floorAt(AIRBASE.jetSpawn.x, AIRBASE.jetSpawn.z) + restHeight();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), AIRBASE.jetSpawn.yaw - Math.PI);
    this.state.fdm.reset(new THREE.Vector3(AIRBASE.jetSpawn.x, y, AIRBASE.jetSpawn.z), q, 0, 0, true);
    this.state.instructor.syncTo(q);
    this.state.yaw = AIRBASE.jetSpawn.yaw;
    this.state.pitch = 0; this.state.roll = 0; this.state.headingDeg = 0;
    this.state.throttle = 0; this.state.afterburner = false; this.state.reheat = 0; this.state.coreRpm = 0;
    this.state.speed = 0; this.state.iasKmh = 0; this.state.tasKmh = 0; this.state.mach = 0;
    this.state.alphaDeg = 0; this.state.betaDeg = 0; this.state.vsiMs = 0;
    this.state.agl = 0; this.state.gLoad = 1; this.state.peakG = 1;
    this.state.grounded = true; this.state.gearDown = true; this.state.gearPos = 1;
    this.state.aimDir.copy(this.state.instructor.direction);
    this.syncVisual(0.016, false);
  }

  summon(x: number, z: number, yaw: number) {
    const y = this.floorAt(x, z) + restHeight();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw - Math.PI);
    this.state.fdm.reset(new THREE.Vector3(x, y, z), q, 0, 0, true);
    this.state.instructor.syncTo(q);
    this.state.yaw = yaw; this.state.pitch = 0; this.state.roll = 0;
    this.state.throttle = 0; this.state.afterburner = false; this.state.reheat = 0; this.state.coreRpm = 0;
    this.state.speed = 0; this.state.iasKmh = 0; this.state.tasKmh = 0; this.state.mach = 0;
    this.state.agl = 0; this.state.gLoad = 1; this.state.peakG = 1;
    this.state.grounded = true; this.state.gearDown = true; this.state.gearPos = 1;
    this.state.aimDir.copy(this.state.instructor.direction);
    this.syncVisual(0.016, false);
  }

  floorAt(x: number, z: number): number {
    return Math.max(0.05, this.roofs.at(x, z), this.extraHeight(x, z));
  }

  nearJet(x: number, y: number, z: number): boolean {
    return Math.hypot(x - this.state.pos.x, z - this.state.pos.z) < 9.5 && Math.abs(y - this.state.pos.y) < 4.8;
  }

  /** another one of these, for a friend: it stands with its nose to +z */
  twin(): THREE.Object3D { this.inside(false); const g = new THREE.Group(), a = this.airframe.clone(true); a.rotation.y = 0; g.add(a); return g; }

  private fromInside: THREE.Object3D[] = [];
  /** from the pilot's seat: the gilded glass would tint the whole view, and the signs are drawn on the screen */
  inside(on: boolean) { for (const o of this.fromInside) o.visible = !on; }

  toggleGear(): boolean {
    if (this.state.grounded) return true;
    this.state.gearDown = !this.state.gearDown;
    this.state.fdm.controls.gear = this.state.gearDown;
    this.noise.ping();
    return this.state.gearDown;
  }

  /** Full LIVE_LIGHT PBR shader with sunny3 real shadows, bounce GI, streetlamps & metallic Fresnel */
  private pbrMat(color: string | { value: THREE.Color }, opts: { metal?: number; rough?: number; emissive?: number; alpha?: number; map?: THREE.Texture | null; doubleSide?: boolean } = {}) {
    const uCol = typeof color === 'string' ? { value: new THREE.Color(color) } : color;
    const hasMap = !!opts.map;
    return new THREE.ShaderMaterial({
      uniforms: {
        ...this.live.uniforms,
        uCol,
        uMet: { value: opts.metal ?? 0.45 },
        uRough: { value: opts.rough ?? 0.35 },
        uEm: { value: opts.emissive ?? 0 },
        uAlpha: { value: opts.alpha ?? 1 },
        uMap: { value: opts.map ?? null },
        uHasMap: { value: hasMap ? 1 : 0 },
      },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW; varying vec2 vUv;
        uniform vec3 uCol; uniform float uMet, uRough, uEm, uAlpha, uHasMap; uniform sampler2D uMap;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          vec3 v = normalize(eye - vW);
          vec3 base = uCol * (uHasMap > 0.5 ? texture2D(uMap, vUv).rgb * 1.22 : vec3(1.0));
          float sunVis = sunny3(vW, n);
          float nl = max(dot(n, dir), 0.0) * sunVis;
          vec3 hVec = normalize(dir + v);
          float shin = mix(96.0, 14.0, clamp(uRough, 0.05, 1.0));
          float spec = pow(max(dot(n, hVec), 0.0), shin) * sunVis * (0.28 + uMet * 1.15);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.6);
          vec3 rVec = reflect(-v, n);
          vec3 envSky = mix(vec3(0.18, 0.22, 0.28), skyC * 1.15, clamp(rVec.y * 0.5 + 0.5, 0.0, 1.0));
          vec3 bSky, bSun;
          float bk = bounce(vW, n, 0.0, bSky, bSun);
          vec3 amb = mix(skyC * (0.48 + 0.14 * clamp(n.y, 0.0, 1.0)), skyC * skyShare(bSky) + bSun * BACK, bk);
          vec3 lampL = lampLight(vW, n, 0.0) * lamps;
          vec3 lampSpec = lampGlint(vW, rVec, max(shin * 0.45, 8.0)) * lamps * (0.22 + uMet * 0.85);
          vec3 diff = base * (1.0 - uMet * 0.42) * (amb + lampL + sunC * nl * 1.05);
          vec3 refl = mix(vec3(0.04), base, uMet) * envSky * (0.35 + fres * 1.45) + sunC * spec + lampSpec;
          vec3 lit = diff + refl + base * uEm;
          float a = clamp(uAlpha + fres * (1.0 - uAlpha) * 0.55, 0.0, 1.0) * g;
          gl_FragColor = vec4(film(lit) * a, a);
        }`,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: (opts.alpha ?? 1) >= 0.99,
      ...BLEND,
    });
  }

  private buildJetMesh() {
    const skinTex = makeStealthSkinTexture();
    const hull = this.pbrMat(this.paintUniform, { metal: 0.62, rough: 0.34, map: skinTex });
    const radomeMat = this.pbrMat('#222832', { metal: 0.28, rough: 0.48 });
    const darkTi = this.pbrMat('#181f29', { metal: 0.85, rough: 0.26 });
    const chrome = this.pbrMat('#cbd5e1', { metal: 0.94, rough: 0.14 });
    const accentRed = this.pbrMat('#4b535d', { metal: 0.45, rough: 0.5 }); // low-visibility: the darker grey of the edge coatings, not the red of a toy
    const accentGold = this.pbrMat('#2e343c', { metal: 0.5, rough: 0.55 });
    const tireMat = this.pbrMat('#111419', { metal: 0.05, rough: 0.88 });
    const glassGold = this.pbrMat('#9c8456', { metal: 0.9, rough: 0.06, alpha: 0.42, doubleSide: true }); // the faint gold of the coated canopy
    const hudGreen = this.pbrMat('#4ade80', { metal: 0.1, rough: 0.1, alpha: 0.62, emissive: 2.2, doubleSide: true });

    // 1. 14-Station Lofted Chined 5th-Gen Stealth Fuselage (Length 15.0m: z = +9.4 .. -5.6)
    const fuselageGeo = buildStealthFuselage([
      { z: 9.40, hw: 0.015, topH: 0.015, botH: -0.015, chineY: 0.00 }, // needle nose pitot tip
      { z: 8.65, hw: 0.28,  topH: 0.22,  botH: -0.16,  chineY: 0.00 }, // stealth radome front
      { z: 7.45, hw: 0.64,  topH: 0.46,  botH: -0.34,  chineY: 0.02 }, // radome join
      { z: 6.10, hw: 0.96,  topH: 0.64,  botH: -0.48,  chineY: 0.04 }, // forward windscreen deck
      { z: 4.85, hw: 1.24,  topH: 0.72,  botH: -0.58,  chineY: 0.04 }, // cockpit shoulder
      { z: 3.40, hw: 1.68,  topH: 0.78,  botH: -0.66,  chineY: 0.05 }, // DSI intake diverter flare
      { z: 1.85, hw: 2.02,  topH: 0.92,  botH: -0.68,  chineY: 0.06, spineFlat: 0.4 }, // blended dorsal spine
      { z: 0.20, hw: 2.18,  topH: 0.94,  botH: -0.66,  chineY: 0.06, spineFlat: 0.5 }, // wing-body blend & weapon bay
      { z: -1.65, hw: 2.12, topH: 0.88,  botH: -0.62,  chineY: 0.06, spineFlat: 0.5 }, // twin engine tunnel
      { z: -3.45, hw: 1.94, topH: 0.78,  botH: -0.56,  chineY: 0.05, spineFlat: 0.4 }, // rear nacelle fairing
      { z: -4.75, hw: 1.66, topH: 0.66,  botH: -0.46,  chineY: 0.04 }, // nozzle collar base
      { z: -5.55, hw: 1.48, topH: 0.54,  botH: -0.40,  chineY: 0.02 }, // twin exhaust plane
    ]);
    const fuselage = new THREE.Mesh(fuselageGeo, hull);
    this.airframe.add(fuselage);

    // Distinct radar-transparent matte dielectric radome cone + pitot probe
    const radome = new THREE.Mesh(
      buildStealthFuselage([
        { z: 9.42, hw: 0.015, topH: 0.015, botH: -0.015, chineY: 0 },
        { z: 8.65, hw: 0.29, topH: 0.23, botH: -0.17, chineY: 0 },
        { z: 7.45, hw: 0.65, topH: 0.47, botH: -0.35, chineY: 0.02 },
      ], 20),
      radomeMat,
    );
    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 0.75, 8).rotateX(Math.PI / 2), chrome);
    pitot.position.set(0, 0, 9.76);
    this.airframe.add(radome, pitot);

    // Sculpted DSI (Diverterless Supersonic Inlet) cheek intakes with dark recessed splitter cavities
    for (const side of [-1, 1]) {
      const cowl = new THREE.Mesh(
        buildAirfoilSurface(side * 1.15, side * 1.88, 3.65, -2.2, 2.75, -2.5, 0.72, 0.55, 0.05, 0.02),
        hull,
      );
      const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.4), darkTi);
      cavity.position.set(side * 1.45, 0.04, 3.15);
      cavity.rotation.y = side * -0.32;
      this.airframe.add(cowl, cavity);
    }

    // 2. Visible Detailed Interior Cockpit + Semi-Transparent Golden Bubble Canopy
    const tub = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.35, 3.0), darkTi);
    tub.position.set(0, 0.58, 3.65);
    // Ejection seat backrest + headrest + yellow/black pull loop
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.18), darkTi);
    seatBack.position.set(0, 0.92, 2.95);
    seatBack.rotation.x = -0.22;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.24), accentGold);
    headrest.position.set(0, 1.24, 2.86);
    // Pilot helmet & dark visor
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), chrome);
    helmet.position.set(0, 1.06, 3.12);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), darkTi);
    visor.position.set(0, 1.07, 3.20);
    // Glowing MFD dashboard + green angled HUD combiner glass
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.34), darkTi);
    dash.position.set(0, 0.76, 4.35);
    const mfd = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.16), hudGreen);
    mfd.position.set(0, 0.79, 4.17);
    mfd.rotation.y = Math.PI;
    const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.28), hudGreen);
    hudGlass.position.set(0, 1.01, 4.46);
    hudGlass.rotation.x = -0.52;
    this.airframe.add(tub, seatBack, headrest, helmet, visor, dash, mfd, hudGlass);

    // Iridescent golden stealth bubble canopy + titanium bow frame
    const canopy = new THREE.Mesh(buildBubbleCanopy(), glassGold);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.04, 8, 18, Math.PI), darkTi);
    bow.position.set(0, 0.56, 4.45);
    const bow2 = new THREE.Mesh(new THREE.TorusGeometry(0.60, 0.035, 8, 18, Math.PI), darkTi);
    bow2.position.set(0, 0.56, 2.55);
    this.airframe.add(canopy, bow, bow2);
    this.fromInside = [canopy, hudGlass, mfd, helmet, visor, seatBack, headrest];

    // 3. NACA Airfoil Swept Delta Main Wings (12.8m wingspan) + Articulated Elevons
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        buildAirfoilSurface(side * 1.72, side * 6.42, 1.45, -3.55, -2.55, -4.35, 0.44, 0.11, 0.06, -0.06),
        hull,
      );
      this.airframe.add(wing);

      // Crimson & gold tactical wing stripe
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.42), accentRed);
      stripe.position.set(side * 4.45, 0.04, -2.55);
      stripe.rotation.y = side * 0.65;
      const gStripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.062, 0.16), accentGold);
      gStripe.position.set(side * 4.45, 0.042, -2.85);
      gStripe.rotation.y = side * 0.65;
      this.airframe.add(stripe, gStripe);

      // Wingtip formation LED lights (Red port / Green starboard; +x in 180°-rotated airframe is Port)
      const navLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.05, 0.22), // a small lamp in the tip, as on the real thing
        this.pbrMat(side > 0 ? '#ef4444' : '#22c55e', { metal: 0.1, rough: 0.2, emissive: 2.6 }),
      );
      navLight.position.set(side * 6.46, -0.05, -3.45);
      this.airframe.add(navLight);

      // Articulated trailing-edge elevon control surface
      const elevPivot = side < 0 ? this.elevonL : this.elevonR;
      elevPivot.position.set(side * 3.85, 0.0, -3.82);
      const elevMesh = new THREE.Mesh(
        buildAirfoilSurface(side * -1.55, side * 1.65, 0.12, -0.78, 0.08, -0.64, 0.14, 0.08),
        darkTi,
      );
      elevPivot.add(elevMesh);
      this.airframe.add(elevPivot);
    }

    // 4. Forward Articulated Trapezoidal Stealth Canards (airfoil profile, dynamic pitch!)
    for (const side of [-1, 1]) {
      const piv = side < 0 ? this.canardL : this.canardR;
      piv.position.set(side * 1.38, 0.18, 3.65);
      const canMesh = new THREE.Mesh(
        buildAirfoilSurface(0, side * 2.15, 0.72, -0.68, -0.45, -1.12, 0.16, 0.06, 0, 0.16),
        hull,
      );
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.055, 0.18), accentRed);
      trim.position.set(side * 1.15, 0.08, -0.45);
      trim.rotation.y = side * 0.45;
      piv.add(canMesh, trim);
      this.airframe.add(piv);
    }

    // 5. Twin Canted All-Moving V-Tail Vertical Stabilizers + Twin Ventral Stability Strakes
    for (const side of [-1, 1]) {
      // Build vertical fin as airfoil then rotate upright + 26° outward stealth cant
      const fin = new THREE.Mesh(
        buildAirfoilSurface(0, 2.75, 0.95, -1.65, -0.65, -2.15, 0.22, 0.07),
        hull,
      );
      fin.rotation.z = Math.PI / 2 - side * 0.44;
      fin.position.set(side * 1.48, 0.48, -3.65);
      const finCap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 1.35), accentGold);
      finCap.position.set(side * 2.52, 2.86, -4.92);
      finCap.rotation.z = -side * 0.44;
      this.airframe.add(fin, finCap);

      // Ventral stability strakes under twin engine nacelles
      const ventral = new THREE.Mesh(
        buildAirfoilSurface(0, 0.92, 0.85, -1.45, -0.15, -1.65, 0.12, 0.04),
        darkTi,
      );
      ventral.rotation.z = -Math.PI / 2 + side * 0.28;
      ventral.position.set(side * 1.32, -0.42, -3.75);
      this.airframe.add(ventral);
    }

    // 6. Twin convergent-divergent nozzles and their afterburner flames
    /* The flame is light, not a thing: every layer is added over what lies behind it and fades where one looks at it edge-on, so it
       reads as a glowing gas with depth rather than as a shell. Inside, the core: white-hot at the nozzle, with the bright knots of the
       standing shocks (Mach diamonds) spaced along it by the nozzle's width. Round it, the plume: blue-violet at the root where the
       fuel burns clean, orange further out, flickering. With dry thrust only the liner of the nozzle glows dull red. */
    const F = this.flameU;
    const glow = (body: string) => new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, ...F },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW, vL; varying vec2 vUv; uniform float uReheat, uCore, uLen;
        float fh(float x){ return fract(sin(x * 91.7) * 43758.5); } float fn(float x){ float i = floor(x), f = fract(x); return mix(fh(i), fh(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 v = normalize(eye - vW), n = normalize(vN); float face = pow(abs(dot(n, v)), 1.4); // edge-on: thin gas, little light
          float t = vUv.y; vec3 col; float a;
          ${body}
          a *= g * face; gl_FragColor = vec4(film(col) * a, 0.0);
        }`,
      side: THREE.DoubleSide, depthWrite: false, ...BLEND, // alpha 0: purely added
    });
    const plumeMat = glow(/* glsl */ `
          float fl = 0.75 + 0.5 * fn(t * 9.0 - time * 31.0) * fn(t * 4.0 - time * 17.0 + 3.0); // turbulence travelling aft
          vec3 root = vec3(0.45, 0.55, 1.6), mid = vec3(1.5, 0.62, 0.32), tail = vec3(1.1, 0.30, 0.08);
          col = mix(mix(root, mid, smoothstep(0.05, 0.35, t)), tail, smoothstep(0.35, 0.9, t)) * fl;
          a = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.7) * (0.25 + 0.75 * uReheat) * 0.55;`);
    const coreMat = glow(/* glsl */ `
          float k = t * 5.5, d = fract(k), knot = exp(-pow((d - 0.5) * 5.0, 2.0)) * pow(1.0 - t, 1.2); // a shock knot about every nozzle width
          col = mix(vec3(1.6, 1.5, 1.9), vec3(1.9, 1.2, 0.55), smoothstep(0.0, 0.6, t)) * (0.35 + 1.6 * knot);
          a = smoothstep(0.0, 0.04, t) * pow(1.0 - t, 0.8) * uReheat * (0.85 + 0.15 * sin(time * 97.0 + t * 30.0));`);
    const linerMat = glow(/* glsl */ `
          float deep = smoothstep(0.0, 1.0, t); // t: 0 at the exit, 1 at the turbine
          col = mix(vec3(1.4, 0.32, 0.06), vec3(1.9, 1.25, 0.6), uReheat) * (0.6 + 0.4 * deep);
          a = (0.10 * uCore + 1.1 * uReheat) * (0.4 + 0.6 * deep);`);
    const heatTex = makeNozzleHeatTexture();
    const nozzleMat = this.pbrMat('#3a3f46', { metal: 0.82, rough: 0.42, map: heatTex });
    /** a profile turned round the axis, nose of the jet towards +z; pts: [radius, z] from front to back. Lathe faces outward for a profile
        whose z rises, so the outer one is given reversed (it faces out) and the inner one as it is turned faces in */
    const turned = (pts: [number, number][], segs = 32) => new THREE.LatheGeometry([...pts].reverse().map(([r, z]) => new THREE.Vector2(r, z)), segs).rotateX(Math.PI / 2);
    /** an open tube along -z from z0, length len, radius r0 → r1; vUv.y runs 0..1 down its length */
    const tube = (r0: number, r1: number, len: number, segs = 28, rows = 24) => new THREE.CylinderGeometry(r1, r0, len, segs, rows, true).rotateX(-Math.PI / 2).translate(0, 0, -len / 2);

    const makeVectorNozzle = (x: number, parent: THREE.Object3D = this.airframe, y = 0.02, z = -5.55, size = 1) => {
      const nGrp = new THREE.Group();
      nGrp.position.set(x, y, z); nGrp.scale.setScalar(size);
      // outer flaps: the nacelle runs into a narrowing ring, then the diverging petals open slightly to the exit
      nGrp.add(new THREE.Mesh(turned([[0.72, 0.62], [0.71, 0.2], [0.66, -0.15], [0.60, -0.55], [0.58, -0.78], [0.545, -0.80]]), nozzleMat));
      // inside: the throat, then the liner back to the turbine, glowing with the heat
      nGrp.add(new THREE.Mesh(turned([[0.545, -0.80], [0.50, -0.45], [0.44, -0.05], [0.46, 0.45]]), this.pbrMat('#1b1d21', { metal: 0.6, rough: 0.6 })));
      const liner = new THREE.Mesh(tube(0.43, 0.52, 1.2, 28, 2).translate(0, 0, 0.45), linerMat); liner.geometry.attributes.uv.array.forEach((_, i, arr: any) => { if (i % 2) arr[i] = 1 - arr[i]; });
      nGrp.add(liner);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24), this.pbrMat('#0c0d10', { metal: 0.5, rough: 0.7, emissive: 0 })); face.position.z = 0.42; face.rotation.y = Math.PI; nGrp.add(face); // the turbine, dark behind the glow

      const fGrp = new THREE.Group(); fGrp.position.z = -0.78;
      fGrp.add(new THREE.Mesh(tube(0.50, 0.20, 7.0, 28, 40), plumeMat));
      fGrp.add(new THREE.Mesh(tube(0.34, 0.10, 6.6, 20, 48), plumeMat));
      const core = new THREE.Group(); core.add(new THREE.Mesh(tube(0.30, 0.04, 4.2, 20, 64), coreMat)); fGrp.add(core); // its length follows the nozzle, not the throttle
      core.userData.core = true;
      nGrp.add(fGrp);
      parent.add(nGrp);
      return fGrp;
    };
    this.flameL = makeVectorNozzle(-0.76);
    this.flameR = makeVectorNozzle(0.76);
    this.nozzle = makeVectorNozzle; this.hullMat = hull;

    // 7. Dorsal Articulated Stealth Airbrake Panel + Retractable Tricycle Landing Gear (oleo chrome pistons, drag braces & steering)
    this.airbrakePivot.position.set(0, 0.92, -0.65);
    const brakePlate = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 1.85), darkTi);
    brakePlate.position.set(0, 0.04, -0.92);
    const brakeActuator = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), chrome);
    brakeActuator.position.set(0, -0.22, -0.55);
    brakeActuator.rotation.x = 0.55;
    this.airbrakePivot.add(brakePlate, brakeActuator);
    this.airframe.add(this.airbrakePivot);

    const addDetailedGear = (x: number, z: number, dual: boolean) => {
      const gSub = new THREE.Group();
      gSub.position.set(x, -0.45, z);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.65, 10), darkTi);
      upper.position.y = -0.25;
      const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 10), chrome);
      oleo.position.y = -0.68;
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 8), darkTi);
      brace.position.set(0, -0.35, -0.32);
      brace.rotation.x = 0.62;
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.95), hull);
      door.position.set(x >= 0 ? 0.34 : -0.34, -0.26, 0);
      gSub.add(upper, oleo, brace, door);

      const offsets = dual ? [-0.14, 0.14] : [0];
      for (const ox of offsets) {
        const tire = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.10, 10, 18).rotateY(Math.PI / 2), tireMat);
        tire.position.set(ox, -0.94, 0);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 12).rotateZ(Math.PI / 2), chrome);
        rim.position.set(ox, -0.94, 0);
        gSub.add(tire, rim);
      }
      this.gearGroup.add(gSub);
      this.gearLegs.push(gSub);
    };
    // Order matches TH20.gearLegs: [nose, left (-X in body => +X in 180°-rotated airframe), right (+X in body => -X in airframe)]
    addDetailedGear(0, 4.45, true);
    addDetailedGear(1.82, -1.15, false);
    addDetailedGear(-1.82, -1.15, false);

    // 8. Prandtl-Glauert Supersonic Vapor Shock Cone
    this.shockMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uAlpha: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv; uniform float uAlpha;
        void main(){
          float g = hidden(0.04); if (g <= 0.01 || uAlpha <= 0.01) discard;
          float band = sin(vUv.y * 3.14159);
          vec3 col = vec3(1.8, 2.2, 2.6);
          gl_FragColor = vec4(film(col) * g, band * uAlpha * 0.72 * g);
        }`,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...BLEND,
    });
    this.shockCone = new THREE.Mesh(new THREE.ConeGeometry(6.4, 5.2, 28, 1, true), this.shockMat);
    this.shockCone.rotation.x = Math.PI / 2;
    this.shockCone.position.set(0, 0.1, -0.8);
    this.shockCone.visible = false;

    this.airframe.add(this.gearGroup, this.shockCone);
  }

  private buildAirshowRings() {
    for (const spec of JET_RINGS) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...this.live.uniforms, uHit: { value: 0 } },
        vertexShader: VERT,
        fragmentShader: `${LIVE_LIGHT} varying vec2 vUv; uniform float uHit;
          void main(){
            float g = hidden(0.04); if (g <= 0.01) discard;
            float pulse = 0.78 + 0.22 * sin(time * 5.0 + vUv.x * 12.0);
            vec3 col = mix(vec3(0.35, 1.7, 3.2), vec3(0.3, 2.8, 1.1), uHit) * pulse;
            gl_FragColor = vec4(film(col) * g, 0.9 * g);
          }`,
        ...BLEND,
      });
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.68, 12, 36), mat);
      const pos = new THREE.Vector3(spec.x, spec.alt, spec.z);
      mesh.position.copy(pos);
      mesh.rotation.y = spec.yaw;
      this.group.add(mesh);
      this.rings.push({ mesh, pos, cd: 0, mat, name: spec.name });
    }
  }

  private syncVisual(dt: number, piloted: boolean) {
    const s = this.state;
    const fdm = s.fdm;
    const surf = fdm.surfaces;

    // True zero-gimbal-lock 6-DOF quaternion pose!
    this.jet.position.copy(s.pos);
    this.jet.quaternion.copy(s.quaternion);

    // Hydraulic landing gear sequence + real oleo spring-damper compression + nose-wheel steering
    const deploy = fdm.gear.legs;
    this.gearGroup.visible = deploy > 0.02;
    this.gearGroup.scale.y = Math.max(0.05, deploy);
    this.gearGroup.position.y = (1 - deploy) * 0.55;
    for (let i = 0; i < this.gearLegs.length && i < fdm.wheels.legs.length; i++) {
      const comp = fdm.wheels.legs[i].compression;
      this.gearLegs[i].position.y = -0.45 + comp * 0.85;
    }
    if (this.gearLegs[0]) {
      this.gearLegs[0].rotation.y = -fdm.wheels.steering;
    }

    // Articulated canards, differential elevons & dorsal airbrake driven directly by FBW surfaces!
    const targetCanard = THREE.MathUtils.clamp(-surf.canard * 0.42, -0.42, 0.42);
    this.canardL.rotation.x += (targetCanard - this.canardL.rotation.x) * (1 - Math.exp(-dt * 14));
    this.canardR.rotation.x = this.canardL.rotation.x;

    // In 180°-rotated airframe: elevonL sits on body right (+X), elevonR on body left (-X)
    const targetElevBodyRight = THREE.MathUtils.clamp(-surf.pitch * 0.36 - surf.roll * 0.38, -0.48, 0.48);
    const targetElevBodyLeft = THREE.MathUtils.clamp(-surf.pitch * 0.36 + surf.roll * 0.38, -0.48, 0.48);
    this.elevonL.rotation.x += (targetElevBodyRight - this.elevonL.rotation.x) * (1 - Math.exp(-dt * 16));
    this.elevonR.rotation.x += (targetElevBodyLeft - this.elevonR.rotation.x) * (1 - Math.exp(-dt * 16));

    const targetBrake = surf.airbrake * 0.82;
    this.airbrakePivot.rotation.x += (targetBrake - this.airbrakePivot.rotation.x) * (1 - Math.exp(-dt * 10));

    // Volumetric afterburner twin flame scaling from real turbine core spool & reheat stage!
    const core = fdm.engines.core;
    const reheat = fdm.engines.reheat;
    const showFlame = (piloted || core > 0.25) && (core > 0.18 || reheat > 0.02);
    // the plume grows with the reheat and stretches at full burner; it breathes a little, never by the frame
    const breathe = 1 + 0.035 * Math.sin(this.animT * 13.0) + 0.02 * Math.sin(this.animT * 29.0);
    const fLen = (0.25 + 0.85 * reheat + 0.15 * reheat * reheat) * breathe, fRad = 0.85 + 0.25 * reheat;
    this.flameU.uReheat.value = reheat; this.flameU.uCore.value = core;
    const flames = this.type === 'th20' ? [this.flameL, this.flameR] : this.others[this.type]?.flames ?? [];
    for (const f of flames) f.visible = showFlame && reheat > 0.02;
    if (this.type !== 'th20') for (const w of this.others[this.type]?.wheels ?? []) w.visible = fdm.gear.legs > 0.5;
    for (const f of flames) { f.scale.set(fRad, fRad, fLen); for (const c of f.children) if (c.userData.core) c.scale.set(1, 1, 1 / Math.max(fLen, 0.05) * (0.75 + 0.35 * reheat)); }

    // Supersonic Prandtl-Glauert vapor shock cone animation
    if (this.shockT > 0) {
      this.shockT = Math.max(0, this.shockT - dt * 1.4);
      this.shockCone.visible = this.shockT > 0.02;
      this.shockMat.uniforms.uAlpha.value = Math.sin(this.shockT * Math.PI);
      const sc = 0.8 + (1 - this.shockT) * 0.75;
      this.shockCone.scale.set(sc, 1, sc);
    } else {
      this.shockCone.visible = false;
    }
  }

  update(
    dt: number,
    piloted: boolean,
    inp: JetInput,
    wind: number,
  ): { hitRing: string | null; allCleared: boolean; brokeMach: boolean; wallHit: number; touchdown: boolean } {
    this.animT += dt;

    stepJet(this.state, dt, inp, piloted, (x, z) => this.floorAt(x, z), wind, this.animT);
    const s = this.state;

    if (s.justBrokeMach) {
      this.shockT = 1.0;
      this.noise.sonicBoom();
    }
    if (s.touchdown && this.marks) {
      this.marks.puff(0, s.pos.x, s.pos.y - restHeight() + 0.15, s.pos.z, 18, 4.8, 0.5, 1.3);
      this.noise.bump(5);
    }

    this.syncVisual(dt, piloted);

    // Wingtip condensation vapor trails (high-G / transonic) + high-AoA LEX strake vortices
    if (piloted && !s.grounded && this.marks) {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(s.quaternion);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(s.quaternion);
      if ((s.gLoad > 3.2 || s.mach > 0.88 || Math.abs(s.alphaDeg) > 13) && Math.random() < dt * 44) {
        for (const side of [-1, 1]) {
          const tip = s.pos.clone().addScaledVector(right, side * 6.4).addScaledVector(fwd, -3.5);
          this.marks.puff(0, tip.x, tip.y, tip.z, 1, 0.75, 0.5, 0.9);
          // High-AoA LEX strake vortex sheets over delta wings!
          if (Math.abs(s.alphaDeg) > 14) {
            const lex = s.pos.clone().addScaledVector(right, side * 1.9).addScaledVector(fwd, 0.6);
            this.marks.puff(0, lex.x, lex.y + 0.35, lex.z, 1, 0.95, 0.45, 0.85);
          }
        }
      }
    }

    // Supersonic Airshow Ring check
    let hitRing: string | null = null;
    let allCleared = false;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.cd > 0) r.cd -= dt;
      r.mesh.position.y = JET_RINGS[i].alt + Math.sin(this.animT * 1.8 + i) * 0.9;
      if (piloted && r.cd <= 0 && s.pos.distanceTo(r.mesh.position) < 16.5) {
        r.cd = 4.5;
        const fresh = !this.ringsHit.has(i);
        this.ringsHit.add(i);
        r.mat.uniforms.uHit.value = 1;
        hitRing = `${r.name} (${this.ringsHit.size}/${this.rings.length})`;
        this.noise.ring();
        this.marks?.puff(6, r.pos.x, r.pos.y, r.pos.z, 26, 10.5, 0.38, 1.5, 0, 0, 0.55, 4.5);
        if (fresh && this.ringsHit.size === this.rings.length) allCleared = true;
      }
    }

    return {
      hitRing,
      allCleared,
      brokeMach: s.justBrokeMach,
      wallHit: s.wallHit,
      touchdown: s.touchdown,
    };
  }
}

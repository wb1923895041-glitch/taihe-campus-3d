import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { sampleWind3D } from './noise_field';
import { AIRBASE, WORLD_LIMIT } from './world_ext';

/* Supersonic Stealth Fighter Jet ("太和苍穹号 · TH-20"):
   - Sculpted 5th-gen canard-delta stealth fighter (J-20 inspired) with articulated canards,
     twin canted V-tails, retractable tricycle gear, twin vectoring afterburner cones,
     Prandtl-Glauert Mach 1.0 vapor shock cone, aerobatic smoke trails, festive airshow
     firework salvo pods, and dazzling decoy countermeasure flares.
   - Pure deterministic 6-DOF fixed-wing aerodynamics (`stepJet`) with runway taxi/takeoff roll,
     Vr liftoff, 360° barrel rolls, high-G vertical climbs, Mach 1.6 afterburner & smooth landings. */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const _gust = { x: 0, y: 0, z: 0 };

/** Game-scaled Mach 1.0 in m/s (~414 km/h -> Mach 1.6 at 185 m/s = 666 km/h) */
export const MACH_1_MS = 115;
export const JET_VR_MS = 36; // Takeoff rotation speed (~130 km/h)
export const JET_MAX_ALT = 560;
const GEAR_CLEARANCE = 1.55;

export type JetInput = {
  throttle: number;     // -1 brake/reverse .. +1 throttle up (W/S)
  pitch: number;        // -1 nose down (Ctrl/Down) .. +1 nose up (Space/Up)
  roll: number;         // -1 roll left (A) .. +1 roll right (D)
  yaw: number;          // -1 rudder left (Q) .. +1 rudder right (E)
  afterburner: boolean; // Shift / N full afterburner
};

export type JetState = {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  throttle: number;       // 0..1
  afterburner: boolean;
  speed: number;          // m/s
  mach: number;           // scaled Mach number
  agl: number;            // height above ground/roof
  gLoad: number;          // vertical G-load
  grounded: boolean;
  gearDown: boolean;
  smokeOn: boolean;
  smokeColorIdx: number;
  justBrokeMach: boolean;
  wallHit: number;
  touchdown: boolean;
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

const SMOKE_COLORS = ['#ef4444', '#38bdf8', '#facc15', '#22c55e', '#f472b6', '#ffffff'];
const SMOKE_HUES = [0.0, 0.56, 0.14, 0.36, 0.9, 0.0];

/** Pure deterministic 6-DOF supersonic fixed-wing aerodynamics integrator (headless-testable) */
export function stepJet(
  st: JetState,
  dt: number,
  inp: JetInput,
  piloted: boolean,
  floorAt: (x: number, z: number) => number,
  wind = 0,
  simTime = 0,
) {
  const h = Math.min(dt, 0.05);
  st.justBrokeMach = false;
  st.wallHit = 0;
  st.touchdown = false;

  const prevMach = st.mach;
  const maxBound = WORLD_LIMIT - 40;

  if (!piloted) {
    // Unmanned jet slows to a halt on ground or gently glides down
    st.afterburner = false;
    st.throttle = Math.max(0, st.throttle - h * 0.7);
    if (st.grounded) {
      st.speed *= Math.exp(-h * 2.5);
      st.pitch *= Math.exp(-h * 5);
      st.roll *= Math.exp(-h * 5);
    } else {
      st.speed = Math.max(24, st.speed * Math.exp(-h * 0.4));
      st.pitch += (-0.12 - st.pitch) * (1 - Math.exp(-h * 2.5));
      st.roll *= Math.exp(-h * 3);
    }
  } else {
    // Throttle spooling + full afterburner
    if (inp.afterburner) {
      st.throttle = Math.min(1, st.throttle + h * 1.4);
      st.afterburner = st.throttle > 0.75;
    } else {
      st.afterburner = false;
      if (inp.throttle > 0.05) st.throttle = Math.min(1, st.throttle + inp.throttle * h * 0.85);
      else if (inp.throttle < -0.05) st.throttle = Math.max(0, st.throttle + inp.throttle * h * 1.05);
      else if (!st.grounded && st.throttle < 0.48) st.throttle += (0.48 - st.throttle) * (1 - Math.exp(-h * 2));
    }
  }

  const curGround = floorAt(st.pos.x, st.pos.z) + (st.gearDown ? GEAR_CLEARANCE : 0.95);
  st.agl = Math.max(0, st.pos.y - curGround);

  if (st.grounded) {
    // ---- RUNWAY TAXI & TAKEOFF ROLL ----
    const thrust = st.afterburner ? 56 : st.throttle * 34;
    const brake = piloted && inp.throttle < -0.1 ? 30 : (!piloted ? 14 : 0);
    const drag = 0.0022 * st.speed * st.speed + 0.45;
    st.speed = THREE.MathUtils.clamp(st.speed + (thrust - brake - drag) * h, piloted && inp.throttle < -0.1 && st.speed <= 1 ? -8 : 0, st.afterburner ? 165 : 108);

    // Nosewheel steering on runway
    if (piloted) {
      const steerAuth = Math.min(1, Math.abs(st.speed) / 8);
      const steerSign = st.speed >= 0 ? 1 : -1;
      st.yaw += (-inp.roll * 1.15 + inp.yaw * 0.85) * steerAuth * steerSign * h;
    }
    st.roll *= Math.exp(-h * 8);

    // Vr rotation & takeoff liftoff!
    if (piloted && st.speed >= JET_VR_MS && inp.pitch > 0.1) {
      st.pitch = Math.min(0.45, st.pitch + inp.pitch * 1.35 * h);
      if (st.pitch > 0.08) {
        st.grounded = false;
        st.pos.y = curGround + 0.28;
      }
    } else if (st.speed >= 88 && piloted && st.afterburner) {
      // Natural high-speed lift automatically rotates nose cleanly off the runway!
      st.pitch = Math.min(0.24, st.pitch + 0.45 * h);
      st.grounded = false;
      st.pos.y = curGround + 0.25;
    } else {
      st.pitch *= Math.exp(-h * 8);
    }

    const sx = Math.sin(st.yaw), cz = Math.cos(st.yaw);
    st.vel.set(sx * st.speed, 0, cz * st.speed);
    st.gLoad += (1 - st.gLoad) * (1 - Math.exp(-h * 8));
  } else {
    // ---- FULL 3D SUPERSONIC AEROBATIC FLIGHT ----
    const pitchInput = piloted ? inp.pitch : 0;
    const rollInput = piloted ? inp.roll : 0;
    const yawInput = piloted ? inp.yaw : 0;

    // Control authority scales smoothly with airspeed
    const auth = THREE.MathUtils.clamp(st.speed / 48, 0.35, 1.35);
    const pitchRate = pitchInput * 1.65 * auth;
    const rollRate = rollInput * 2.95 * auth;

    st.pitch = THREE.MathUtils.clamp(st.pitch + pitchRate * h, -1.38, 1.38);
    if (Math.abs(rollInput) > 0.05) {
      st.roll += rollRate * h;
      // Keep roll wrapped to [-PI, PI] for smooth auto-level after full 360° barrel rolls
      if (st.roll > Math.PI) st.roll -= Math.PI * 2;
      if (st.roll < -Math.PI) st.roll += Math.PI * 2;
    } else if (Math.abs(st.roll) < 1.1) {
      // Gentle self-level assist when hands off roll stick (doesn't fight inverted flight)
      st.roll *= Math.exp(-h * 1.8);
    }

    // Coordinated banked turn + crisp rudder yaw
    const bankTurn = -Math.sin(st.roll) * Math.cos(st.pitch) * 1.18 * Math.min(1.25, auth);
    const yawRate = bankTurn + yawInput * 0.72;
    st.yaw += yawRate * h;

    // Soft airspace boundary turn-back nudge near ±2160m
    if (Math.abs(st.pos.x) > maxBound - 110 || Math.abs(st.pos.z) > maxBound - 110) {
      const toCenter = Math.atan2(-st.pos.x, -st.pos.z);
      const diff = Math.atan2(Math.sin(toCenter - st.yaw), Math.cos(toCenter - st.yaw));
      st.yaw += diff * h * 1.6;
    }

    // Twin turbofan + afterburner thrust vs aerodynamic drag & climb gravity
    const targetCruise = st.afterburner ? 186 : 42 + st.throttle * 76;
    const accelRate = st.afterburner ? 42 : 22;
    const gravityEffect = -Math.sin(st.pitch) * 15.5;
    const airbrake = piloted && inp.throttle < -0.15 ? -38 : 0;
    const gearDrag = st.gearDown ? -8 : 0;
    const speedDelta = THREE.MathUtils.clamp(targetCruise - st.speed, -28, accelRate) + gravityEffect + airbrake + gearDrag;
    st.speed = THREE.MathUtils.clamp(st.speed + speedDelta * h, 26, 192);

    // Velocity vector follows aircraft nose (+ slight wind turbulence)
    const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
    const fx = Math.sin(st.yaw) * cp, fy = sp, fz = Math.cos(st.yaw) * cp;
    st.vel.set(fx * st.speed, fy * st.speed, fz * st.speed);

    // Low-speed sink / gentle stall cue
    if (st.speed < 34) st.vel.y -= (34 - st.speed) * 0.45;

    if (wind > 0.02) {
      sampleWind3D(st.pos.x, st.pos.y, st.pos.z, simTime, wind * 0.55, _gust);
      st.vel.x += _gust.x * 0.45;
      st.vel.y += _gust.y * 0.25;
      st.vel.z += _gust.z * 0.45;
    }

    // Real aerodynamic G-load
    const turnG = Math.abs(yawRate) * st.speed / 9.81;
    const pullG = pitchRate * st.speed / 9.81;
    const targetG = THREE.MathUtils.clamp(Math.cos(st.pitch) * Math.cos(st.roll) + pullG + turnG * 0.7, -3.2, 9.2);
    st.gLoad += (targetG - st.gLoad) * (1 - Math.exp(-h * 7));

    // Auto-deploy landing gear on slow low approach for forgiving landings
    if (st.agl < 18 && st.speed < 66 && st.vel.y < 1.5 && !st.gearDown) {
      st.gearDown = true;
    }
  }

  // Integrate 3D position with expanded airspace bounds & building collision
  const nx = THREE.MathUtils.clamp(st.pos.x + st.vel.x * h, -maxBound, maxBound);
  const nz = THREE.MathUtils.clamp(st.pos.z + st.vel.z * h, -maxBound, maxBound);
  const ny = Math.min(JET_MAX_ALT, st.pos.y + st.vel.y * h);

  // Check tall building collision (roofs + ATC/hangars)
  const roofAt = Math.max(floorAt(nx, nz), floorAt(nx + 4, nz), floorAt(nx - 4, nz), floorAt(nx, nz + 4), floorAt(nx, nz - 4));
  if (!st.grounded && roofAt > ny + 1.5) {
    // Glancing aerodynamic deflection upward so player bounces dramatically instead of getting stuck
    st.wallHit = st.speed * 0.4;
    st.pos.y = Math.max(ny, roofAt + 2.5);
    st.pitch = Math.max(0.28, st.pitch);
    st.speed = Math.max(38, st.speed * 0.72);
  } else {
    st.pos.x = nx;
    st.pos.z = nz;
    st.pos.y = ny;
  }

  if (st.pos.y >= JET_MAX_ALT && st.pitch > 0) st.pitch *= 0.85;

  // Ground touchdown & landing physics
  const newGround = floorAt(st.pos.x, st.pos.z) + (st.gearDown ? GEAR_CLEARANCE : 0.95);
  st.agl = Math.max(0, st.pos.y - newGround);
  if (st.pos.y <= newGround + 0.08) {
    if (!st.grounded && st.vel.y < -0.8) {
      st.touchdown = true;
      st.gearDown = true;
    }
    st.pos.y = newGround;
    st.agl = 0;
    st.grounded = true;
    if (st.pitch < 0) st.pitch = 0;
    st.roll *= 0.3;
  }

  st.mach = st.speed / MACH_1_MS;
  if (prevMach < 1.0 && st.mach >= 1.0 && !st.grounded) {
    st.justBrokeMach = true;
  }
}

type AirPod = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; age: number; kind: 'firework' | 'flare'; hue: number };

export class FighterJet {
  readonly group = new THREE.Group();
  readonly jet = new THREE.Group();
  readonly state: JetState;

  private paintUniform = { value: new THREE.Color('#273142') };
  private flameL!: THREE.Mesh;
  private flameR!: THREE.Mesh;
  private coreL!: THREE.Mesh;
  private coreR!: THREE.Mesh;
  private canardL!: THREE.Mesh;
  private canardR!: THREE.Mesh;
  private gearGroup = new THREE.Group();
  private shockCone!: THREE.Mesh;
  private shockMat!: THREE.ShaderMaterial;
  private shockT = 0;

  private rings: { mesh: THREE.Mesh; pos: THREE.Vector3; cd: number; mat: THREE.ShaderMaterial; name: string }[] = [];
  private pods: AirPod[] = [];
  private podMat!: THREE.ShaderMaterial;
  private flareMat!: THREE.ShaderMaterial;
  private fireCd = 0;
  private flareCd = 0;
  private animT = 0;
  private gearDeploy = 1;
  ringsHit = new Set<number>();

  constructor(
    private live: LivePass,
    private roofs: Roofs,
    private marks: Marks | null,
    private noise: Noises,
    private extraHeight: (x: number, z: number) => number = () => 0,
  ) {
    this.state = {
      pos: new THREE.Vector3(AIRBASE.jetSpawn.x, GEAR_CLEARANCE + 0.06, AIRBASE.jetSpawn.z),
      vel: new THREE.Vector3(),
      yaw: AIRBASE.jetSpawn.yaw,
      pitch: 0,
      roll: 0,
      throttle: 0,
      afterburner: false,
      speed: 0,
      mach: 0,
      agl: 0,
      gLoad: 1,
      grounded: true,
      gearDown: true,
      smokeOn: false,
      smokeColorIdx: 0,
      justBrokeMach: false,
      wallHit: 0,
      touchdown: false,
    };
    this.buildJetMesh();
    this.buildAirshowRings();
    this.group.add(this.jet);
    this.group.visible = false;
    live.scene.add(this.group);
    this.syncVisual(0.016, false);
  }

  show(on: boolean) {
    this.group.visible = on;
    if (!on) this.clearPods();
  }

  setPaint(hex: string) {
    this.paintUniform.value.set(hex);
  }

  resetRunway() {
    const s = this.state;
    s.pos.set(AIRBASE.jetSpawn.x, this.floorAt(AIRBASE.jetSpawn.x, AIRBASE.jetSpawn.z) + GEAR_CLEARANCE, AIRBASE.jetSpawn.z);
    s.vel.set(0, 0, 0);
    s.yaw = AIRBASE.jetSpawn.yaw;
    s.pitch = 0; s.roll = 0;
    s.throttle = 0; s.afterburner = false; s.speed = 0; s.mach = 0;
    s.agl = 0; s.gLoad = 1; s.grounded = true; s.gearDown = true;
    this.syncVisual(0.016, false);
  }

  summon(x: number, z: number, yaw: number) {
    const s = this.state;
    const y = this.floorAt(x, z) + GEAR_CLEARANCE;
    s.pos.set(x, y, z);
    s.vel.set(0, 0, 0);
    s.yaw = yaw; s.pitch = 0; s.roll = 0;
    s.throttle = 0; s.afterburner = false; s.speed = 0; s.mach = 0;
    s.agl = 0; s.gLoad = 1; s.grounded = true; s.gearDown = true;
    this.syncVisual(0.016, false);
  }

  floorAt(x: number, z: number): number {
    return Math.max(0.05, this.roofs.at(x, z), this.extraHeight(x, z));
  }

  nearJet(x: number, y: number, z: number): boolean {
    return Math.hypot(x - this.state.pos.x, z - this.state.pos.z) < 8.5 && Math.abs(y - this.state.pos.y) < 4.5;
  }

  toggleGear(): boolean {
    if (this.state.grounded) return true;
    this.state.gearDown = !this.state.gearDown;
    this.noise.ping();
    return this.state.gearDown;
  }

  toggleSmoke(): { on: boolean; color: string } {
    if (!this.state.smokeOn) {
      this.state.smokeOn = true;
    } else {
      this.state.smokeColorIdx = (this.state.smokeColorIdx + 1) % SMOKE_COLORS.length;
      if (this.state.smokeColorIdx === 0) this.state.smokeOn = false;
    }
    this.noise.ping();
    return { on: this.state.smokeOn, color: SMOKE_COLORS[this.state.smokeColorIdx] };
  }

  /** Fire twin non-violent festive airshow firework pods forward! */
  fireSalvo(): boolean {
    if (this.fireCd > 0) return false;
    this.fireCd = 0.55;
    const s = this.state;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-s.pitch, s.yaw, -s.roll, 'YXZ'));
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    for (const side of [-1, 1]) {
      const pos = s.pos.clone().addScaledVector(fwd, 2.5).addScaledVector(right, side * 3.1);
      const vel = fwd.clone().multiplyScalar(Math.max(120, s.speed + 95));
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), this.podMat);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.pods.push({ mesh, pos, vel, age: 0, kind: 'firework', hue: Math.random() });
    }
    this.noise.firework('launch');
    return true;
  }

  /** Deploy 8 dazzling thermal decoy flares in a rear V-fan! */
  fireFlares(): boolean {
    if (this.flareCd > 0) return false;
    this.flareCd = 1.4;
    const s = this.state;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-s.pitch, s.yaw, -s.roll, 'YXZ'));
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 12 + (i >> 1) * 5.5;
      const pos = s.pos.clone().addScaledVector(fwd, -4.2).addScaledVector(right, side * 1.4);
      const vel = s.vel.clone().multiplyScalar(0.55).addScaledVector(right, side * spread).addScaledVector(up, -5 - Math.random() * 4);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), this.flareMat);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.pods.push({ mesh, pos, vel, age: 0, kind: 'flare', hue: 0.12 });
    }
    this.noise.flarePop();
    return true;
  }

  private clearPods() {
    for (const p of this.pods) this.group.remove(p.mesh);
    this.pods.length = 0;
  }

  private solidMat(color: string | { value: THREE.Color }, metal = 0.3, emissive = 0) {
    const uCol = typeof color === 'string' ? { value: new THREE.Color(color) } : color;
    return new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol, uMet: { value: metal }, uEm: { value: emissive } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW; uniform vec3 uCol; uniform float uMet, uEm;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
          float nl = max(dot(n, dir), 0.0);
          float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * (0.28 + uMet * 0.55);
          float spec = pow(max(dot(reflect(-dir, n), v), 0.0), 36.0) * (0.3 + uMet * 0.9);
          vec3 lit = uCol * (skyC * 0.62 + sunC * nl * 0.95) + skyC * rim + sunC * spec + uCol * uEm;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private buildJetMesh() {
    const hull = this.solidMat(this.paintUniform, 0.65);
    const dark = this.solidMat('#121822', 0.55);
    const accent = this.solidMat('#dc2626', 0.35, 0.08);
    const gold = this.solidMat('#f59e0b', 0.75, 0.12);
    const canopyMat = this.solidMat('#fbbf24', 0.92, 0.25);

    // 1. Sleek chined stealth fuselage & sharp radar nosecone (length ~16m, wingspan ~11m)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.2, 6), hull);
    nose.rotation.x = Math.PI / 2;
    nose.scale.set(1.25, 1, 0.68);
    nose.position.set(0, 0.05, 5.8);

    const midBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 7.6), hull);
    midBody.position.set(0, 0.08, 0.0);

    // Chined DSI air intakes on both sides
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.85, 5.6), dark);
      intake.position.set(side * 1.45, -0.04, 0.6);
      this.jet.add(intake);
    }

    // Golden stealth bubble cockpit canopy + glowing HUD prism
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 10), canopyMat);
    canopy.scale.set(0.85, 0.72, 2.55);
    canopy.position.set(0, 0.76, 3.1);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.52, 5.4), accent);
    spine.position.set(0, 0.72, -1.2);

    // 2. Swept Delta Main Wings (faceted 5th-gen planform)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 2.2);
    wingShape.lineTo(5.6, -2.5);
    wingShape.lineTo(5.2, -3.9);
    wingShape.lineTo(0, -3.1);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.18, bevelEnabled: false });
    wingGeo.rotateX(Math.PI / 2);

    const wingR = new THREE.Mesh(wingGeo, hull);
    wingR.position.set(0.95, 0.02, -0.2);
    const wingL = new THREE.Mesh(wingGeo, hull);
    wingL.scale.x = -1;
    wingL.position.set(-0.95, 0.02, -0.2);

    // Wingtip gold accent stripes & nav strobes
    const tipR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.22, 1.5), this.solidMat('#22c55e', 0.2, 2.2));
    tipR.position.set(6.35, 0.0, -3.2);
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.22, 1.5), this.solidMat('#ef4444', 0.2, 2.2));
    tipL.position.set(-6.35, 0.0, -3.2);

    // 3. Forward Articulated Stealth Canards
    const canGeo = new THREE.BoxGeometry(2.1, 0.1, 1.15);
    this.canardR = new THREE.Mesh(canGeo, accent);
    this.canardR.position.set(1.9, 0.16, 3.15);
    this.canardR.rotation.y = -0.32;
    this.canardL = new THREE.Mesh(canGeo, accent);
    this.canardL.position.set(-1.9, 0.16, 3.15);
    this.canardL.rotation.y = 0.32;

    // 4. Twin Canted V-Tail Vertical Stabilizers (J-20 signature silhouette)
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(0, 2.35);
    tailShape.lineTo(-1.35, 2.15);
    tailShape.lineTo(-2.55, 0);
    tailShape.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.14, bevelEnabled: false });
    tailGeo.rotateY(Math.PI / 2);

    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(tailGeo, hull);
      fin.position.set(side * 1.45, 0.42, -3.4);
      fin.rotation.z = -side * 0.36;
      const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 1.15), gold);
      finTip.position.set(side * 2.22, 2.42, -4.45);
      finTip.rotation.z = -side * 0.36;
      this.jet.add(fin, finTip);
    }

    // 5. Twin Vectoring Exhaust Nozzles & Glowing Mach Shock-Diamond Afterburners
    const flameMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float t = clamp((vL.y + 2.2) / 4.4, 0.0, 1.0);
          float shock = 0.65 + 0.35 * sin(vL.y * 9.0 - time * 55.0);
          vec3 col = mix(vec3(3.4, 1.35, 0.22), vec3(1.1, 2.4, 4.2), pow(t, 1.6)) * shock;
          gl_FragColor = vec4(film(col) * g, (0.35 + 0.6 * t) * g);
        }`,
      side: THREE.DoubleSide,
      ...BLEND,
    });
    const coreMat = this.solidMat('#e0f2fe', 0.1, 3.2);

    const makeNozzle = (x: number) => {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 1.3, 14), dark);
      noz.rotation.x = Math.PI / 2;
      noz.position.set(x, 0.0, -4.25);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.52, 4.4, 12, 1, true), flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(x, 0.0, -6.9);
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.4, 10), coreMat);
      core.rotation.x = -Math.PI / 2;
      core.position.set(x, 0.0, -5.9);
      this.jet.add(noz, flame, core);
      return { flame, core };
    };
    const nL = makeNozzle(-0.78);
    const nR = makeNozzle(0.78);
    this.flameL = nL.flame; this.coreL = nL.core;
    this.flameR = nR.flame; this.coreR = nR.core;

    // 6. Retractable Tricycle Landing Gear
    const strutMat = this.solidMat('#94a3b8', 0.6);
    const tireMat = this.solidMat('#0f172a', 0.1);
    const addGear = (x: number, z: number) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.25, 8), strutMat);
      st.position.set(x, -0.78, z);
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), tireMat);
      wh.rotation.z = Math.PI / 2;
      wh.position.set(x, -1.36, z);
      this.gearGroup.add(st, wh);
    };
    addGear(0, 3.6);
    addGear(-1.65, -1.2);
    addGear(1.65, -1.2);

    // 7. Prandtl-Glauert Supersonic Vapor Shock Cone (appears when breaking Mach 1.0!)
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
    this.shockCone = new THREE.Mesh(new THREE.ConeGeometry(5.8, 4.8, 24, 1, true), this.shockMat);
    this.shockCone.rotation.x = Math.PI / 2;
    this.shockCone.position.set(0, 0.1, -0.6);
    this.shockCone.visible = false;

    this.podMat = this.solidMat('#f97316', 0.2, 2.8);
    this.flareMat = this.solidMat('#fef08a', 0.1, 3.8);

    this.jet.add(nose, midBody, canopy, spine, wingR, wingL, tipR, tipL, this.canardR, this.canardL, this.gearGroup, this.shockCone);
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
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.75, 10, 32), mat);
      const pos = new THREE.Vector3(spec.x, spec.alt, spec.z);
      mesh.position.copy(pos);
      mesh.rotation.y = spec.yaw;
      this.group.add(mesh);
      this.rings.push({ mesh, pos, cd: 0, mat, name: spec.name });
    }
  }

  private syncVisual(dt: number, piloted: boolean) {
    const s = this.state;
    this.jet.position.copy(s.pos);
    this.jet.rotation.order = 'YXZ';
    this.jet.rotation.set(-s.pitch, s.yaw, -s.roll);

    // Retractable landing gear animation
    const wantGear = s.gearDown ? 1 : 0;
    this.gearDeploy += (wantGear - this.gearDeploy) * (1 - Math.exp(-dt * 6));
    this.gearGroup.visible = this.gearDeploy > 0.04;
    this.gearGroup.scale.y = Math.max(0.05, this.gearDeploy);
    this.gearGroup.position.y = (1 - this.gearDeploy) * 0.55;

    // Articulated canards respond to pitch
    const canPitch = THREE.MathUtils.clamp(s.pitch * 0.35, -0.25, 0.25);
    this.canardL.rotation.x = canPitch;
    this.canardR.rotation.x = canPitch;

    // Afterburner twin flame scaling
    const showFlame = piloted && (s.throttle > 0.2 || s.afterburner);
    const fLen = s.afterburner ? 1.35 + Math.sin(this.animT * 52) * 0.22 : 0.35 + s.throttle * 0.45;
    this.flameL.visible = this.flameR.visible = showFlame;
    this.coreL.visible = this.coreR.visible = showFlame && s.afterburner;
    if (showFlame) {
      this.flameL.scale.set(s.afterburner ? 1.15 : 0.72, fLen, s.afterburner ? 1.15 : 0.72);
      this.flameR.scale.copy(this.flameL.scale);
      this.coreL.scale.set(1, fLen * 0.9, 1);
      this.coreR.scale.copy(this.coreL.scale);
    }

    // Supersonic vapor shock cone animation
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
    onBlast?: (x: number, y: number, z: number, r: number) => void,
  ): { hitRing: string | null; allCleared: boolean; brokeMach: boolean; wallHit: number; touchdown: boolean } {
    this.animT += dt;
    if (this.fireCd > 0) this.fireCd = Math.max(0, this.fireCd - dt);
    if (this.flareCd > 0) this.flareCd = Math.max(0, this.flareCd - dt);

    stepJet(this.state, dt, inp, piloted, (x, z) => this.floorAt(x, z), wind, this.animT);
    const s = this.state;

    if (s.justBrokeMach) {
      this.shockT = 1.0;
      this.noise.sonicBoom();
    }
    if (s.touchdown && this.marks) {
      this.marks.puff(0, s.pos.x, s.pos.y - GEAR_CLEARANCE + 0.2, s.pos.z, 16, 4.5, 0.5, 1.2);
      this.noise.bump(5);
    }

    this.syncVisual(dt, piloted);

    // Wingtip condensation vapor trails (high-G / supersonic) + aerobatic rainbow smoke!
    if (piloted && !s.grounded && this.marks) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-s.pitch, s.yaw, -s.roll, 'YXZ'));
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      if (s.smokeOn && Math.random() < dt * 48) {
        const tail = s.pos.clone().addScaledVector(fwd, -5.8);
        this.marks.puff(6, tail.x, tail.y, tail.z, 2, 1.6, 0.9, 1.35, 0, 0, SMOKE_HUES[s.smokeColorIdx], 0.4);
      }
      if ((s.gLoad > 2.6 || s.mach > 0.92) && Math.random() < dt * 36) {
        for (const side of [-1, 1]) {
          const tip = s.pos.clone().addScaledVector(right, side * 6.2).addScaledVector(fwd, -3.2);
          this.marks.puff(0, tip.x, tip.y, tip.z, 1, 0.8, 0.55, 0.95);
        }
      }
    }

    // Update airborne firework pods & thermal decoy flares
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i];
      p.age += dt;
      if (p.kind === 'flare') {
        p.vel.y -= 9.5 * dt;
        p.vel.multiplyScalar(Math.exp(-dt * 0.7));
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.position.copy(p.pos);
        if (this.marks && Math.random() < dt * 28) {
          this.marks.puff(0, p.pos.x, p.pos.y, p.pos.z, 1, 0.9, 0.55, 0.9);
          this.marks.puff(5, p.pos.x, p.pos.y, p.pos.z, 1, 1.1, 0.16, 0.45);
        }
        if (p.age > 3.2 || p.pos.y <= this.floorAt(p.pos.x, p.pos.z)) {
          this.group.remove(p.mesh);
          this.pods.splice(i, 1);
        }
      } else {
        p.vel.y -= 4.5 * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.position.copy(p.pos);
        if (this.marks && Math.random() < dt * 40) {
          this.marks.puff(5, p.pos.x, p.pos.y, p.pos.z, 1, 0.8, 0.12, 0.35);
        }
        const hitFloor = p.pos.y <= this.floorAt(p.pos.x, p.pos.z) + 0.5;
        if (hitFloor || p.age > 2.4) {
          this.marks?.puff(6, p.pos.x, p.pos.y + 0.8, p.pos.z, 34, 14.0, 0.45, 1.8, 0, 0, p.hue, 6.0);
          this.marks?.puff(5, p.pos.x, p.pos.y + 0.5, p.pos.z, 16, 8.5, 0.35, 1.2);
          this.noise.firework('burst');
          onBlast?.(p.pos.x, p.pos.y, p.pos.z, 12.0);
          this.group.remove(p.mesh);
          this.pods.splice(i, 1);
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

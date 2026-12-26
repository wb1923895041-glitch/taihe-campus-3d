import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import { toTex } from '../core/textures';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { sampleWind3D } from './noise_field';
import { AIRBASE, WORLD_LIMIT } from './world_ext';

/* Supersonic Stealth Fighter Jet ("太和苍穹号 · TH-20"):
   - Museum-grade 5th-gen canard-delta stealth fighter (J-20 inspired):
     14-station chined stealth lofted fuselage, NACA airfoil-profile swept delta wings,
     articulated trapezoidal canards & trailing-edge elevons, canted twin V-tails & ventral strakes,
     12-petal serrated titanium sawtooth exhaust nozzles with volumetric Mach shock-diamond plumes,
     iridescent gold-tinted bubble canopy with visible interior cockpit (ejection seat, pilot, HUD glass),
     detailed retractable tricycle landing gear, and 1024px procedural RAM stealth panel-line skin
     lit with full LIVE_LIGHT (sunny3 real shadows + bounce GI + streetlamps + Fresnel metallic sheen). */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const _gust = { x: 0, y: 0, z: 0 };

/** Game-scaled Mach 1.0 in m/s (~414 km/h -> Mach 1.6 at 185 m/s = 666 km/h) */
export const MACH_1_MS = 115;
export const JET_VR_MS = 36;
export const JET_MAX_ALT = 560;
const GEAR_CLEARANCE = 1.62;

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
  throttle: number;
  afterburner: boolean;
  speed: number;
  mach: number;
  agl: number;
  gLoad: number;
  grounded: boolean;
  gearDown: boolean;
  smokeOn: boolean;
  smokeColorIdx: number;
  justBrokeMach: boolean;
  wallHit: number;
  touchdown: boolean;
  pitchCmd: number;
  rollCmd: number;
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
  st.pitchCmd = piloted ? inp.pitch : 0;
  st.rollCmd = piloted ? inp.roll : 0;

  const prevMach = st.mach;
  const maxBound = WORLD_LIMIT - 40;

  if (!piloted) {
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
    const thrust = st.afterburner ? 56 : st.throttle * 34;
    const brake = piloted && inp.throttle < -0.1 ? 30 : (!piloted ? 14 : 0);
    const drag = 0.0022 * st.speed * st.speed + 0.45;
    st.speed = THREE.MathUtils.clamp(st.speed + (thrust - brake - drag) * h, piloted && inp.throttle < -0.1 && st.speed <= 1 ? -8 : 0, st.afterburner ? 165 : 108);

    if (piloted) {
      const steerAuth = Math.min(1, Math.abs(st.speed) / 8);
      const steerSign = st.speed >= 0 ? 1 : -1;
      st.yaw += (-inp.roll * 1.15 + inp.yaw * 0.85) * steerAuth * steerSign * h;
    }
    st.roll *= Math.exp(-h * 8);

    if (piloted && st.speed >= JET_VR_MS && inp.pitch > 0.1) {
      st.pitch = Math.min(0.45, st.pitch + inp.pitch * 1.35 * h);
      if (st.pitch > 0.08) {
        st.grounded = false;
        st.pos.y = curGround + 0.28;
      }
    } else if (st.speed >= 88 && piloted && st.afterburner) {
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
    const pitchInput = piloted ? inp.pitch : 0;
    const rollInput = piloted ? inp.roll : 0;
    const yawInput = piloted ? inp.yaw : 0;

    const auth = THREE.MathUtils.clamp(st.speed / 48, 0.35, 1.35);
    const pitchRate = pitchInput * 1.65 * auth;
    const rollRate = rollInput * 2.95 * auth;

    st.pitch = THREE.MathUtils.clamp(st.pitch + pitchRate * h, -1.38, 1.38);
    if (Math.abs(rollInput) > 0.05) {
      st.roll += rollRate * h;
      if (st.roll > Math.PI) st.roll -= Math.PI * 2;
      if (st.roll < -Math.PI) st.roll += Math.PI * 2;
    } else if (Math.abs(st.roll) < 1.1) {
      st.roll *= Math.exp(-h * 1.8);
    }

    const bankTurn = -Math.sin(st.roll) * Math.cos(st.pitch) * 1.18 * Math.min(1.25, auth);
    const yawRate = bankTurn + yawInput * 0.72;
    st.yaw += yawRate * h;

    if (Math.abs(st.pos.x) > maxBound - 110 || Math.abs(st.pos.z) > maxBound - 110) {
      const toCenter = Math.atan2(-st.pos.x, -st.pos.z);
      const diff = Math.atan2(Math.sin(toCenter - st.yaw), Math.cos(toCenter - st.yaw));
      st.yaw += diff * h * 1.6;
    }

    const targetCruise = st.afterburner ? 186 : 42 + st.throttle * 76;
    const accelRate = st.afterburner ? 42 : 22;
    const gravityEffect = -Math.sin(st.pitch) * 15.5;
    const airbrake = piloted && inp.throttle < -0.15 ? -38 : 0;
    const gearDrag = st.gearDown ? -8 : 0;
    const speedDelta = THREE.MathUtils.clamp(targetCruise - st.speed, -28, accelRate) + gravityEffect + airbrake + gearDrag;
    st.speed = THREE.MathUtils.clamp(st.speed + speedDelta * h, 26, 192);

    const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
    const fx = Math.sin(st.yaw) * cp, fy = sp, fz = Math.cos(st.yaw) * cp;
    st.vel.set(fx * st.speed, fy * st.speed, fz * st.speed);

    if (st.speed < 34) st.vel.y -= (34 - st.speed) * 0.45;

    if (wind > 0.02) {
      sampleWind3D(st.pos.x, st.pos.y, st.pos.z, simTime, wind * 0.55, _gust);
      st.vel.x += _gust.x * 0.45;
      st.vel.y += _gust.y * 0.25;
      st.vel.z += _gust.z * 0.45;
    }

    const turnG = Math.abs(yawRate) * st.speed / 9.81;
    const pullG = pitchRate * st.speed / 9.81;
    const targetG = THREE.MathUtils.clamp(Math.cos(st.pitch) * Math.cos(st.roll) + pullG + turnG * 0.7, -3.2, 9.2);
    st.gLoad += (targetG - st.gLoad) * (1 - Math.exp(-h * 7));

    if (st.agl < 18 && st.speed < 66 && st.vel.y < 1.5 && !st.gearDown) {
      st.gearDown = true;
    }
  }

  const nx = THREE.MathUtils.clamp(st.pos.x + st.vel.x * h, -maxBound, maxBound);
  const nz = THREE.MathUtils.clamp(st.pos.z + st.vel.z * h, -maxBound, maxBound);
  const ny = Math.min(JET_MAX_ALT, st.pos.y + st.vel.y * h);

  const roofAt = Math.max(floorAt(nx, nz), floorAt(nx + 4, nz), floorAt(nx - 4, nz), floorAt(nx, nz + 4), floorAt(nx, nz - 4));
  if (!st.grounded && roofAt > ny + 1.5) {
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

/* ---- Aerospace Procedural Lofting & Airfoil Builders ---- */

type Station = { z: number; hw: number; topH: number; botH: number; chineY: number; spineFlat?: number };

/** Multi-station chined stealth fuselage loft (diamond/hex chined profile with sharp radar-deflecting edges) */
function buildStealthFuselage(stations: Station[], segs = 24): THREE.BufferGeometry {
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
function buildAirfoilSurface(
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
function buildBubbleCanopy(): THREE.BufferGeometry {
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

/** 1024px high-res procedural 5th-gen stealth RAM panel-line, rivet & livery skin texture */
function makeStealthSkinTexture(): THREE.CanvasTexture | null {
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

  // Crisp sawtooth radar-absorbent access hatches & recessed panel lines
  g.strokeStyle = 'rgba(15,23,42,0.34)';
  g.lineWidth = 2;
  for (let y = 64; y < H; y += 128) {
    g.beginPath();
    for (let x = 0; x <= W; x += 32) {
      const jy = (x % 64 === 0 ? -8 : 8);
      if (x === 0) g.moveTo(x, y + jy); else g.lineTo(x, y + jy);
    }
    g.stroke();
  }
  for (let x = 96; x < W; x += 128) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  }

  // Fine rivets along panel edges
  g.fillStyle = 'rgba(15,23,42,0.28)';
  for (let y = 72; y < H; y += 128) {
    for (let x = 16; x < W; x += 28) {
      g.fillRect(x, y, 2, 2);
      g.fillRect(x, y + 14, 2, 2);
    }
  }

  // Subtle airflow oil & weathering streaks
  for (let i = 0; i < 90; i++) {
    const x = (i * 113) % W, y = (i * 197) % H;
    const grd = g.createLinearGradient(x, y, x, y + 90);
    grd.addColorStop(0, 'rgba(15,23,42,0.14)');
    grd.addColorStop(1, 'rgba(15,23,42,0)');
    g.fillStyle = grd;
    g.fillRect(x, y, 3, 90);
  }

  // Subtle Taihe crimson/gold tactical stencil stripes & serial
  g.fillStyle = 'rgba(220,38,38,0.65)';
  g.fillRect(48, 420, 140, 12);
  g.fillStyle = 'rgba(250,204,21,0.75)';
  g.fillRect(48, 436, 140, 6);
  g.fillStyle = 'rgba(248,250,252,0.72)';
  g.font = 'bold 26px monospace';
  g.fillText('TH-20', 54, 412);
  g.font = 'bold 14px monospace';
  g.fillText('NO STEP  //  DANGER JET INTAKE', 580, 412);

  return toTex(c, { srgb: true, wrap: true, aniso: 8 });
}

type AirPod = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; age: number; kind: 'firework' | 'flare'; hue: number };

export class FighterJet {
  readonly group = new THREE.Group();
  readonly jet = new THREE.Group();
  readonly state: JetState;

  private paintUniform = { value: new THREE.Color('#3b4758') };
  private flameL!: THREE.Group;
  private flameR!: THREE.Group;
  private canardL = new THREE.Group();
  private canardR = new THREE.Group();
  private elevonL = new THREE.Group();
  private elevonR = new THREE.Group();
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
      pitchCmd: 0,
      rollCmd: 0,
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
    // Keep stealth aircraft livery refined and slightly desaturated/metallic
    const c = new THREE.Color(hex);
    c.lerp(new THREE.Color('#2c3646'), 0.35);
    this.paintUniform.value.copy(c);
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
    return Math.hypot(x - this.state.pos.x, z - this.state.pos.z) < 9.5 && Math.abs(y - this.state.pos.y) < 4.8;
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
      const pos = s.pos.clone().addScaledVector(fwd, 2.8).addScaledVector(right, side * 3.4);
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
      const pos = s.pos.clone().addScaledVector(fwd, -5.2).addScaledVector(right, side * 1.4);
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
    const accentRed = this.pbrMat('#c81e24', { metal: 0.38, rough: 0.32, emissive: 0.05 });
    const accentGold = this.pbrMat('#eab308', { metal: 0.78, rough: 0.24, emissive: 0.08 });
    const tireMat = this.pbrMat('#111419', { metal: 0.05, rough: 0.88 });
    const glassGold = this.pbrMat('#d9a441', { metal: 0.92, rough: 0.08, alpha: 0.46, emissive: 0.08, doubleSide: true });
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
    this.jet.add(fuselage);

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
    this.jet.add(radome, pitot);

    // Sculpted DSI (Diverterless Supersonic Inlet) cheek intakes with dark recessed splitter cavities
    for (const side of [-1, 1]) {
      const cowl = new THREE.Mesh(
        buildAirfoilSurface(side * 1.15, side * 1.88, 3.65, -2.2, 2.75, -2.5, 0.72, 0.55, 0.05, 0.02),
        hull,
      );
      const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.4), darkTi);
      cavity.position.set(side * 1.45, 0.04, 3.15);
      cavity.rotation.y = side * -0.32;
      this.jet.add(cowl, cavity);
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
    this.jet.add(tub, seatBack, headrest, helmet, visor, dash, mfd, hudGlass);

    // Iridescent golden stealth bubble canopy + titanium bow frame
    const canopy = new THREE.Mesh(buildBubbleCanopy(), glassGold);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.04, 8, 18, Math.PI), darkTi);
    bow.position.set(0, 0.56, 4.45);
    const bow2 = new THREE.Mesh(new THREE.TorusGeometry(0.60, 0.035, 8, 18, Math.PI), darkTi);
    bow2.position.set(0, 0.56, 2.55);
    this.jet.add(canopy, bow, bow2);

    // 3. NACA Airfoil Swept Delta Main Wings (12.8m wingspan) + Articulated Elevons
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        buildAirfoilSurface(side * 1.72, side * 6.42, 1.45, -3.55, -2.55, -4.35, 0.44, 0.11, 0.06, -0.06),
        hull,
      );
      this.jet.add(wing);

      // Crimson & gold tactical wing stripe
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.42), accentRed);
      stripe.position.set(side * 4.45, 0.04, -2.55);
      stripe.rotation.y = side * 0.65;
      const gStripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.062, 0.16), accentGold);
      gStripe.position.set(side * 4.45, 0.042, -2.85);
      gStripe.rotation.y = side * 0.65;
      this.jet.add(stripe, gStripe);

      // Wingtip formation LED lights (Red port / Green starboard)
      const navLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.12, 0.95),
        this.pbrMat(side < 0 ? '#ef4444' : '#22c55e', { metal: 0.1, rough: 0.2, emissive: 2.6 }),
      );
      navLight.position.set(side * 6.46, -0.05, -3.45);
      this.jet.add(navLight);

      // Articulated trailing-edge elevon control surface
      const elevPivot = side < 0 ? this.elevonL : this.elevonR;
      elevPivot.position.set(side * 3.85, 0.0, -3.82);
      const elevMesh = new THREE.Mesh(
        buildAirfoilSurface(side * -1.55, side * 1.65, 0.12, -0.78, 0.08, -0.64, 0.14, 0.08),
        darkTi,
      );
      elevPivot.add(elevMesh);
      this.jet.add(elevPivot);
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
      this.jet.add(piv);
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
      this.jet.add(fin, finCap);

      // Ventral stability strakes under twin engine nacelles
      const ventral = new THREE.Mesh(
        buildAirfoilSurface(0, 0.92, 0.85, -1.45, -0.15, -1.65, 0.12, 0.04),
        darkTi,
      );
      ventral.rotation.z = -Math.PI / 2 + side * 0.28;
      ventral.position.set(side * 1.32, -0.42, -3.75);
      this.jet.add(ventral);
    }

    // 6. Twin 12-Petal Serrated Titanium Sawtooth Exhaust Nozzles + Volumetric Mach Shock-Diamond Plumes
    const flameMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL; varying vec2 vUv;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float t = clamp((vL.y + 2.8) / 5.6, 0.0, 1.0);
          float diamonds = pow(0.5 + 0.5 * sin(vL.y * 7.5 - time * 64.0), 2.2);
          vec3 outerC = vec3(3.6, 1.25, 0.18);
          vec3 innerC = vec3(0.9, 2.3, 4.4);
          vec3 col = mix(outerC, innerC, pow(t, 1.4)) * (0.72 + 0.65 * diamonds);
          float edge = smoothstep(0.0, 0.32, t) * (1.0 - smoothstep(0.88, 1.0, t));
          gl_FragColor = vec4(film(col) * g, edge * 0.88 * g);
        }`,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...BLEND,
    });
    const coreMat = this.pbrMat('#e0f2fe', { metal: 0.1, rough: 0.1, alpha: 0.9, emissive: 3.8 });
    const burnRingMat = this.pbrMat('#fb923c', { metal: 0.2, rough: 0.2, emissive: 2.8 });

    const makeVectorNozzle = (x: number) => {
      const nGrp = new THREE.Group();
      nGrp.position.set(x, 0.02, -5.55);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.72, 0.75, 16).rotateX(Math.PI / 2), darkTi);
      collar.position.z = 0.25;
      nGrp.add(collar);

      // 12 overlapping sawtooth titanium exhaust petals
      const petalGeo = new THREE.BoxGeometry(0.24, 0.05, 0.92);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const p = new THREE.Mesh(petalGeo, i % 2 === 0 ? darkTi : chrome);
        p.position.set(Math.cos(ang) * 0.56, Math.sin(ang) * 0.56, -0.35);
        p.rotation.z = ang + Math.PI / 2;
        p.rotation.x = 0.14; // tapered converging nozzle iris
        nGrp.add(p);
      }

      // Glowing internal turbine flameholder ring
      const holder = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.06, 8, 18), burnRingMat);
      holder.position.z = -0.25;
      nGrp.add(holder);

      // Volumetric afterburner plume group (outer plasma cone + inner shock-diamond core)
      const fGrp = new THREE.Group();
      fGrp.position.z = -0.65;
      const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.54, 5.6, 16, 1, true), flameMat);
      outerCone.rotation.x = -Math.PI / 2;
      outerCone.position.z = -2.8;
      const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 2.8, 12), coreMat);
      innerCone.rotation.x = -Math.PI / 2;
      innerCone.position.z = -1.4;
      fGrp.add(outerCone, innerCone);
      nGrp.add(fGrp);

      this.jet.add(nGrp);
      return fGrp;
    };
    this.flameL = makeVectorNozzle(-0.76);
    this.flameR = makeVectorNozzle(0.76);

    // 7. Detailed Retractable Tricycle Landing Gear (oleo chrome pistons, drag braces, alloy hubs & doors)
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
    };
    addDetailedGear(0, 4.45, true);
    addDetailedGear(-1.82, -1.15, false);
    addDetailedGear(1.82, -1.15, false);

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

    this.podMat = this.pbrMat('#f97316', { metal: 0.2, rough: 0.2, emissive: 2.8 });
    this.flareMat = this.pbrMat('#fef08a', { metal: 0.1, rough: 0.1, emissive: 3.8 });

    this.jet.add(this.gearGroup, this.shockCone);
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
    this.jet.position.copy(s.pos);
    this.jet.rotation.order = 'YXZ';
    this.jet.rotation.set(-s.pitch, s.yaw, -s.roll);

    // Retractable landing gear smooth fold animation
    const wantGear = s.gearDown ? 1 : 0;
    this.gearDeploy += (wantGear - this.gearDeploy) * (1 - Math.exp(-dt * 5.5));
    this.gearGroup.visible = this.gearDeploy > 0.04;
    this.gearGroup.scale.y = Math.max(0.05, this.gearDeploy);
    this.gearGroup.position.y = (1 - this.gearDeploy) * 0.55;

    // Articulated canards & differential trailing-edge elevons respond live to flight controls!
    const targetCanard = THREE.MathUtils.clamp(s.pitchCmd * 0.34 + s.pitch * 0.16, -0.35, 0.35);
    this.canardL.rotation.x += (targetCanard - this.canardL.rotation.x) * (1 - Math.exp(-dt * 12));
    this.canardR.rotation.x = this.canardL.rotation.x;

    const targetElevL = THREE.MathUtils.clamp(-s.pitchCmd * 0.32 + s.rollCmd * 0.34, -0.45, 0.45);
    const targetElevR = THREE.MathUtils.clamp(-s.pitchCmd * 0.32 - s.rollCmd * 0.34, -0.45, 0.45);
    this.elevonL.rotation.x += (targetElevL - this.elevonL.rotation.x) * (1 - Math.exp(-dt * 14));
    this.elevonR.rotation.x += (targetElevR - this.elevonR.rotation.x) * (1 - Math.exp(-dt * 14));

    // Volumetric afterburner twin flame scaling
    const showFlame = piloted && (s.throttle > 0.15 || s.afterburner);
    const pulse = Math.sin(this.animT * 58) * 0.16;
    const fLen = s.afterburner ? 1.38 + pulse : 0.25 + s.throttle * 0.45;
    const fRad = s.afterburner ? 1.08 : 0.68;
    this.flameL.visible = this.flameR.visible = showFlame;
    if (showFlame) {
      this.flameL.scale.set(fRad, fRad, fLen);
      this.flameR.scale.set(fRad, fRad, fLen);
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

    // Wingtip condensation vapor trails (high-G / supersonic) + aerobatic rainbow smoke
    if (piloted && !s.grounded && this.marks) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-s.pitch, s.yaw, -s.roll, 'YXZ'));
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      if (s.smokeOn && Math.random() < dt * 48) {
        const tail = s.pos.clone().addScaledVector(fwd, -6.2);
        this.marks.puff(6, tail.x, tail.y, tail.z, 2, 1.6, 0.9, 1.35, 0, 0, SMOKE_HUES[s.smokeColorIdx], 0.4);
      }
      if ((s.gLoad > 2.4 || s.mach > 0.9) && Math.random() < dt * 40) {
        for (const side of [-1, 1]) {
          const tip = s.pos.clone().addScaledVector(right, side * 6.4).addScaledVector(fwd, -3.5);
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

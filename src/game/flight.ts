import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import { wx, wz } from '../world/layout';
import { WORLD_LIMIT, airbaseAt } from '../world/roadplan';
import type { Noises } from './fx';
import type { Marks } from './marks';

/* The helicopter, the parachute and wingsuit, and twelve rings in the sky. Brought over from PR 53 (feat/project-titan-120hz); the flying is pure
   arithmetic without three's scene, so that it can be tried without a browser. Who sits in it and what the camera does is in sky.ts. */

const _gust = { x: 0, y: 0, z: 0 };

/** gusts: a few slow waves laid over one another, never the same twice in a flight */
export function sampleWind3D(x: number, y: number, z: number, t: number, k: number, out: { x: number; y: number; z: number }) {
  out.x = (Math.sin(x * 0.021 + t * 0.7) + Math.sin(z * 0.034 - t * 1.1 + 2) * 0.6) * 3.2 * k; out.y = Math.sin(x * 0.027 + z * 0.019 + t * 1.3) * 1.4 * k; out.z = (Math.sin(z * 0.023 + t * 0.8 + 4) + Math.sin(y * 0.05 + t * 0.9) * 0.6) * 3.2 * k;
}

export type SkyMode = null | 'freefall' | 'wingsuit' | 'chute';

export type ChopperInput = {
  lift: number;    // -1 descend (C/Ctrl) .. +1 climb (Space)
  pitch: number;   // -1 back (S) .. +1 forward (W)
  strafe: number;  // -1 left (A) .. +1 right (D)
  yaw: number;     // -1 left (Q) .. +1 right (E)
  boost: boolean;  // Shift/N turbine boost
};

export type ChopperState = {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  rpm: number;       // 0..1 rotor speed
  landed: boolean;
  boosting: boolean;
  speed: number;
  agl: number;       // height above ground/rooftop directly beneath
  wallHit: number;   // horizontal building collision impact impulse (>0 on contact)
};

export const HELIPAD: [number, number] = [318, 106]; // open ground west of the running track, clear of the stacks of boxes
export const SKY_RINGS: { sx: number; sy: number; alt: number; yaw: number; name: string }[] = [
  { sx: 349, sy: 108, alt: 22, yaw: 0, name: '运动场南起飞环' },
  { sx: 349, sy: 44, alt: 36, yaw: 0, name: '运动场北高空环' },
  { sx: 388, sy: 256, alt: 34, yaw: Math.PI / 2, name: '东大门牌楼环' },
  { sx: 299, sy: 253, alt: 28, yaw: Math.PI / 2, name: '花戏楼飞檐环' },
  { sx: 196, sy: 256, alt: 44, yaw: Math.PI / 2, name: '综合楼蓝玻顶环' },
  { sx: 266, sy: 301, alt: 48, yaw: 0.4, name: '科技楼天文台环' },
  { sx: 318, sy: 298, alt: 40, yaw: 0, name: '教学楼中空环' },
  { sx: 284, sy: 338, alt: 30, yaw: Math.PI / 2, name: '集会广场天际环' },
  { sx: 292, sy: 392, alt: 54, yaw: 0.1, name: '新教学楼云端环' },
  { sx: 205, sy: 300, alt: 26, yaw: 0.6, name: '公园喷泉绿洲环' },
  { sx: 138, sy: 325, alt: 34, yaw: Math.PI / 2, name: '状元湖拱桥环' },
  { sx: 46, sy: 337, alt: 28, yaw: Math.PI / 2, name: '西大门凯旋环' },
];

/** Pure deterministic 6-DOF helicopter flight integrator with 3D building collision,
    rotor ground-effect lift cushion (IGC), and 3D Simplex storm turbulence (headless-testable). */
export function stepChopper(
  st: ChopperState,
  dt: number,
  inp: ChopperInput,
  piloted: boolean,
  floorAt: (x: number, z: number) => number,
  wind = 0,
  simTime = 0,
) {
  const h = Math.min(dt, 0.05);
  st.wallHit = 0;
  const targetRpm = piloted ? 1 : (st.landed ? 0 : 0.72);
  st.rpm += (targetRpm - st.rpm) * (1 - Math.exp(-h * (piloted ? 2.4 : 1.1)));
  st.boosting = piloted && inp.boost && !st.landed && st.rpm > 0.75;

  const canFly = st.rpm > 0.55;
  const maxHoriz = st.boosting ? 52 : 37;
  const accel = st.boosting ? 36 : 24;
  const moving = Math.abs(inp.pitch) > 0.05 || Math.abs(inp.strafe) > 0.05;
  const curGround = floorAt(st.pos.x, st.pos.z);
  const agl = Math.max(0, st.pos.y - curGround);
  st.agl = agl;

  if (piloted && canFly) {
    // Intuitive GTA-style flight: A/D banks & carve-turns smoothly, Q/E adds crisp rudder spin
    st.yaw += (inp.yaw * 1.3 - inp.strafe * 0.8) * h;
    const s = Math.sin(st.yaw), c = Math.cos(st.yaw);
    // to the right of whoever looks along +z lies -x
    const fx = s * inp.pitch - c * inp.strafe * 0.35;
    const fz = c * inp.pitch + s * inp.strafe * 0.35;
    st.vel.x += fx * accel * h;
    st.vel.z += fz * accel * h;
    // Vertical thrust with automatic hover stability + real Ground-Effect Lift Cushion (< 7m AGL)
    const ige = agl < 7 && !st.landed ? 2.2 * (1 - agl / 7) ** 2 : 0;
    const targetVy = (inp.lift > 0 ? 15.5 * (st.boosting ? 1.25 : 1) : inp.lift < 0 ? -13.5 : 0) + (inp.lift >= 0 ? ige * 0.55 : ige * 0.32);
    st.vel.y += (targetVy - st.vel.y) * (1 - Math.exp(-h * 3.8));
    // Continuous 3D Simplex Noise storm wind turbulence field
    if (wind > 0.02 && !st.landed) {
      sampleWind3D(st.pos.x, st.pos.y, st.pos.z, simTime, wind, _gust);
      st.vel.x += _gust.x * h;
      st.vel.y += _gust.y * h;
      st.vel.z += _gust.z * h;
    } else {
      _gust.x = _gust.y = _gust.z = 0;
    }
    // Visual fuselage pitch/roll banking
    const tPitch = THREE.MathUtils.clamp(inp.pitch * 0.28 + (st.boosting ? 0.08 : 0), -0.35, 0.36);
    const tRoll = THREE.MathUtils.clamp(inp.strafe * 0.38 - inp.yaw * 0.16 + _gust.x * 0.012, -0.46, 0.46);
    st.pitch += (tPitch - st.pitch) * (1 - Math.exp(-h * 6));
    st.roll += (tRoll - st.roll) * (1 - Math.exp(-h * 6));
  } else {
    // Auto-stabilize and gently auto-descend when unmanned
    st.vel.x *= Math.exp(-h * 2.2);
    st.vel.z *= Math.exp(-h * 2.2);
    st.vel.y += ((st.landed ? 0 : -4.2) - st.vel.y) * (1 - Math.exp(-h * 2.5));
    st.pitch *= Math.exp(-h * 5);
    st.roll *= Math.exp(-h * 5);
  }

  // Low air drag while cruising, crisp hover braking when stick released
  const drag = Math.exp(-h * (piloted ? (moving ? 0.52 : 1.9) : 2.2));
  st.vel.x *= drag;
  st.vel.z *= drag;
  const hs = Math.hypot(st.vel.x, st.vel.z);
  if (hs > maxHoriz) {
    const k = maxHoriz / hs;
    st.vel.x *= k;
    st.vel.z *= k;
  }

  // 3D Horizontal Building Wall Collision & Elastic Deflection (prevents clipping through tall buildings!)
  const nx = THREE.MathUtils.clamp(st.pos.x + st.vel.x * h, -EDGE, EDGE); // the edge of the world, which was 2.2 km and is 4.2 now
  const nz = THREE.MathUtils.clamp(st.pos.z + st.vel.z * h, -EDGE, EDGE);
  const ny = Math.min(CEILING, st.pos.y + st.vel.y * h);
  // the rotor reaches 4.6 m from the mast: points round its disc as well as round the cabin, so a blade tip does not pass through a wall
  const blockedAt = (x: number, z: number, y: number) => {
    let wallY = floorAt(x, z);
    for (const [r, n] of RIM) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; wallY = Math.max(wallY, floorAt(x + Math.cos(a) * r, z + Math.sin(a) * r)); }
    return wallY > y + 0.85;
  };

  if (blockedAt(nx, nz, ny)) {
    const hitX = blockedAt(nx, st.pos.z, ny);
    const hitZ = blockedAt(st.pos.x, nz, ny);
    const impact = Math.hypot(hitX ? st.vel.x : 0, hitZ ? st.vel.z : 0);
    st.wallHit = Math.max(st.wallHit, impact);
    if (hitX) st.vel.x = -st.vel.x * 0.35; else st.pos.x = nx;
    if (hitZ) st.vel.z = -st.vel.z * 0.35; else st.pos.z = nz;
    if (!hitX && !hitZ) { st.vel.x *= -0.35; st.vel.z *= -0.35; }
  } else {
    st.pos.x = nx;
    st.pos.z = nz;
  }
  st.pos.y = ny;
  if (st.pos.y >= CEILING && st.vel.y > 0) st.vel.y = 0;
  { const a = airbaseAt(st.pos.x, st.pos.z), top = st.pos.y + 3.1; // inside a hangar its roof is over the rotor, outside it the roof is under the skids
    if (a?.roofFrom !== undefined) { if (top > a.roofFrom && st.pos.y < a.roofFrom) { st.pos.y = a.roofFrom - 3.1; if (st.vel.y > 0) { st.wallHit = Math.max(st.wallHit, st.vel.y); st.vel.y = 0; } }
      else if (st.pos.y >= a.roofFrom && st.pos.y < a.top + 2.5 && st.vel.y <= 0) { st.pos.y = a.top + 2.5; st.vel.y = 0; st.landed = true; } } }

  const groundY = floorAt(st.pos.x, st.pos.z);
  st.agl = Math.max(0, st.pos.y - groundY);
  if (st.pos.y <= groundY + 0.06 && st.vel.y <= 0.5) {
    st.pos.y = groundY;
    st.agl = 0;
    st.vel.y = Math.max(0, st.vel.y);
    st.vel.x *= Math.exp(-h * 7);
    st.vel.z *= Math.exp(-h * 7);
    st.pitch *= Math.exp(-h * 8);
    st.roll *= Math.exp(-h * 8);
    st.landed = true;
  } else {
    st.landed = false;
  }
  st.speed = st.vel.length();
}

/** Pure aerodynamic skydiving / wingsuit / parachute integrator (also headless-testable). */
export function stepSkydive(
  mode: Exclude<SkyMode, null>,
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  yaw: number,
  fwd: number,
  side: number,
  dt: number,
  wind = 0,
  simTime = 0,
) {
  const h = Math.min(dt, 0.05);
  const s = Math.sin(yaw), c = Math.cos(yaw);
  if (mode === 'freefall') {
    vel.y = Math.max(-34, vel.y - 16 * h);
    vel.x += (s * fwd - c * side) * 14 * h;
    vel.z += (c * fwd + s * side) * 14 * h;
    vel.x *= Math.exp(-h * 0.9);
    vel.z *= Math.exp(-h * 0.9);
  } else if (mode === 'wingsuit') {
    // height is turned into speed in a dive, and speed back into height by pulling up, for as long as it lasts
    const v = Math.hypot(vel.x, vel.z);
    const cruise = v + THREE.MathUtils.clamp((fwd > 0 ? 40 : fwd < 0 ? 15 : 23) - v, (fwd < 0 ? -8 : -3) * h, 10 * h);
    const sink = fwd > 0 ? -14 : fwd < 0 ? (v > 17 ? (v - 17) * 0.55 - 1 : -3.4) : -4.8;
    const tx = s * cruise - c * side * 12;
    const tz = c * cruise + s * side * 12;
    vel.x += (tx - vel.x) * (1 - Math.exp(-h * 3.5));
    vel.z += (tz - vel.z) * (1 - Math.exp(-h * 3.5));
    const l = Math.hypot(vel.x, vel.z);
    if (l > 1) { vel.x *= cruise / l; vel.z *= cruise / l; } // turning costs no speed
    vel.y += (sink - vel.y) * (1 - Math.exp(-h * 2.6));
  } else {
    const spd = fwd > 0 ? 12.5 : fwd < 0 ? 2.5 : 6.5;
    const tx = s * spd - c * side * 6;
    const tz = c * spd + s * side * 6;
    vel.x += (tx - vel.x) * (1 - Math.exp(-h * 4.5));
    vel.z += (tz - vel.z) * (1 - Math.exp(-h * 4.5));
    vel.y += (-3.8 - vel.y) * (1 - Math.exp(-h * 6.5));
  }
  if (wind > 0.02) {
    sampleWind3D(pos.x, pos.y, pos.z, simTime, wind * 0.72, _gust);
    vel.x += _gust.x * h;
    vel.z += _gust.z * h;
  }
  pos.addScaledVector(vel, h);
  pos.x = THREE.MathUtils.clamp(pos.x, -EDGE, EDGE);
  pos.z = THREE.MathUtils.clamp(pos.z, -EDGE, EDGE);
}

/** as high as the helicopter climbs, metres */
const CEILING = 600;
const EDGE = WORLD_LIMIT - 40, RIM: [number, number][] = [[2.3, 4], [4.6, 8]];
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export class Flight {
  readonly group = new THREE.Group();
  readonly chopper = new THREE.Group();
  readonly state: ChopperState;
  private mainRotor = new THREE.Group();
  private tailRotor = new THREE.Group();
  private strobeMat!: THREE.ShaderMaterial;
  private blurMat!: THREE.ShaderMaterial;
  private paintUniform = { value: new THREE.Color('#c81d25') };
  private heliPad!: THREE.Mesh;
  private chuteGroup = new THREE.Group();
  private wingsuitGroup = new THREE.Group();
  private rings: { mesh: THREE.Mesh; pos: THREE.Vector3; cd: number; mat: THREE.ShaderMaterial; name: string }[] = [];
  private rotorAngle = 0;
  private animT = 0;
  private padX = wx(HELIPAD[0]);
  private padZ = wz(HELIPAD[1]);
  ringsHit = new Set<number>();
  /** on a course: these rings in that order, only the next one counts; null: any of them, in any order */
  private course: number[] | null = null;
  private at = 0;

  constructor(private live: LivePass, private roofs: Roofs, private marks: Marks | null, private noise: Noises) {
    this.state = {
      pos: new THREE.Vector3(this.padX, 0.06, this.padZ),
      vel: new THREE.Vector3(),
      yaw: Math.PI,
      pitch: 0,
      roll: 0,
      rpm: 0,
      landed: true,
      boosting: false,
      speed: 0,
      agl: 0,
      wallHit: 0,
    };
    this.buildHelipad();
    this.buildChopper();
    this.buildParachute();
    this.buildWingsuit();
    this.buildRings();
    this.group.visible = false;
    live.scene.add(this.group);
  }

  private solidMat(hex: string, metal = 0.25, alpha = 1, emissive = 0) {
    const col = new THREE.Color(hex);
    return new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol: { value: col }, uMetal: { value: metal }, uAlpha: { value: alpha }, uEm: { value: emissive } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform vec3 uCol; uniform float uMetal, uAlpha, uEm; varying vec3 vN, vW, vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN), ray = normalize(vW - eye); if (dot(n, ray) > 0.0) n = -n;
          float nl = max(dot(n, dir), 0.0);
          vec3 amb = skyC * mix(0.55, 1.0, n.y * 0.5 + 0.5) + sunC * 0.12;
          if (lamps > 0.0) amb += lamps * 0.14;
          vec3 spec = sunC * pow(max(dot(n, normalize(dir - ray)), 0.0), mix(18.0, 84.0, uMetal)) * mix(0.08, 0.52, uMetal);
          vec3 lit = uCol * (amb + sunC * nl * 0.92) + spec + uCol * uEm;
          float a = uAlpha * g;
          gl_FragColor = vec4(film(lit) * a, a);
        }`,
      ...BLEND,
    });
  }

  private paintMat() {
    return new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol: this.paintUniform },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform vec3 uCol; varying vec3 vN, vW, vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN), ray = normalize(vW - eye); if (dot(n, ray) > 0.0) n = -n;
          float nl = max(dot(n, dir), 0.0);
          vec3 amb = skyC * mix(0.55, 1.0, n.y * 0.5 + 0.5) + sunC * 0.12;
          float stripe = smoothstep(0.14, 0.18, abs(vL.y - 0.06));
          float goldPin = smoothstep(0.045, 0.015, abs(abs(vL.y - 0.06) - 0.17));
          vec3 base = mix(vec3(0.96, 0.96, 0.98), uCol, stripe);
          base = mix(base, vec3(0.98, 0.78, 0.18), goldPin * 0.85);
          float fres = pow(1.0 - max(dot(n, -ray), 0.0), 3.0);
          vec3 spec = sunC * pow(max(dot(n, normalize(dir - ray)), 0.0), 76.0) * 0.56;
          vec3 lit = base * (amb + sunC * nl * 0.92) + spec + amb * (0.14 + fres * 0.28);
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private buildHelipad() {
    const padMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.05); if (g <= 0.01) discard;
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          if (r > 1.0) discard;
          float ring = smoothstep(0.96, 0.91, r) * smoothstep(0.79, 0.84, r);
          float inner = smoothstep(0.74, 0.71, r) * smoothstep(0.68, 0.70, r);
          float hBar = (step(abs(p.x), 0.34) * step(0.18, abs(p.x)) * step(abs(p.y), 0.42)) + (step(abs(p.x), 0.32) * step(abs(p.y), 0.08));
          float pulse = 0.72 + 0.28 * sin(time * 3.5);
          vec3 col = vec3(0.11, 0.14, 0.19);
          col = mix(col, vec3(1.05, 0.78, 0.14) * pulse, clamp(ring + hBar, 0.0, 1.0));
          col = mix(col, vec3(0.28, 0.85, 1.1) * pulse, inner * 0.85);
          float a = (0.76 + 0.22 * clamp(ring + hBar + inner, 0.0, 1.0)) * g;
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      depthWrite: false,
      ...BLEND,
    });
    this.heliPad = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 12.2).rotateX(-Math.PI / 2), padMat);
    this.heliPad.position.set(this.padX, 0.09, this.padZ);
    this.heliPad.renderOrder = 2;
    this.group.add(this.heliPad);
  }

  private buildChopper() {
    const bodyM = this.paintMat();
    const darkM = this.solidMat('#181e28', 0.75);
    const chromeM = this.solidMat('#aeb9c9', 0.92);
    const glassM = this.solidMat('#15344f', 0.95, 0.68, 0.16);
    const goldM = this.solidMat('#f5b82e', 0.8, 1, 0.22);
    const heatM = this.solidMat('#ff7a24', 0.4, 1, 0.75);
    const bladeM = this.solidMat('#222832', 0.45, 0.95);
    const navRed = this.solidMat('#ff2d20', 0.2, 1, 1.3);
    const navGreen = this.solidMat('#18e86b', 0.2, 1, 1.3);

    // 1. Sculpted aerodynamic teardrop fuselage pod
    const podGeo = new THREE.SphereGeometry(1.06, 20, 14);
    podGeo.scale(0.95, 0.76, 2.35);
    const pod = new THREE.Mesh(podGeo, bodyM);
    pod.position.set(0, 1.36, 0.35);

    // Lower belly fairing & chin radome
    const bellyGeo = new THREE.CylinderGeometry(0.76, 0.92, 3.1, 14);
    bellyGeo.rotateX(Math.PI / 2);
    bellyGeo.scale(1.05, 0.44, 1);
    const belly = new THREE.Mesh(bellyGeo, darkM);
    belly.position.set(0, 0.88, 0.25);

    // Panoramic curved cockpit glass bubble + interior dash silhouette
    const canopyGeo = new THREE.SphereGeometry(0.96, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    canopyGeo.scale(0.92, 0.72, 1.62);
    const canopy = new THREE.Mesh(canopyGeo, glassM);
    canopy.position.set(0, 1.38, 1.36);
    canopy.rotation.x = 0.22;

    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.32, 0.65), darkM);
    dash.position.set(0, 1.24, 1.72);
    const hudGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), this.solidMat('#38bdf8', 0.1, 0.9, 0.9));
    hudGlow.position.set(0, 1.38, 1.76);
    hudGlow.rotation.x = -0.35;

    // Contoured side sponsons (fuel/avionics pods) with red/green wingtip nav lights
    for (const side of [-1, 1]) {
      const sponson = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 2.15, 10).rotateX(Math.PI / 2), bodyM);
      sponson.scale.set(1.25, 0.72, 1);
      sponson.position.set(side * 1.04, 1.04, 0.15);
      this.chopper.add(sponson);

      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), side < 0 ? navRed : navGreen);
      nav.position.set(side * 1.3, 1.08, 0.78);
      this.chopper.add(nav);
    }

    // 2. Twin dorsal turbine nacelles with glowing titanium exhaust rings
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 2.55, 12).rotateX(Math.PI / 2), darkM);
    cowl.scale.set(1.25, 0.65, 1);
    cowl.position.set(0, 2.14, -0.05);
    for (const side of [-0.36, 0.36]) {
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.5, 10).rotateX(Math.PI / 2), chromeM);
      intake.position.set(side, 2.16, 1.15);
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.45, 10).rotateX(Math.PI / 2), chromeM);
      exhaust.position.set(side, 2.16, -1.35);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.12, 10), heatM);
      glow.position.set(side, 2.16, -1.58);
      glow.rotation.y = Math.PI;
      this.chopper.add(intake, exhaust, glow);
    }

    // 3. Tapered aerodynamic tail boom + horizontal winglets + Fenestron ducted tail rotor
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 4.65, 12).rotateX(Math.PI / 2), bodyM);
    boom.scale.set(0.88, 1.15, 1);
    boom.position.set(0, 1.56, -3.55);

    const hfin = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 0.48), bodyM);
    hfin.position.set(0, 1.56, -4.45);
    for (const side of [-1.02, 1.02]) {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.55, 0.46), goldM);
      endplate.position.set(side, 1.66, -4.45);
      this.chopper.add(endplate);
    }

    // Swept vertical tail fin + Fenestron shrouded duct ring
    const vfin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 0.92), bodyM);
    vfin.position.set(0, 2.12, -5.65);
    vfin.rotation.x = -0.26;
    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.11, 10, 20).rotateY(Math.PI / 2), goldM);
    shroud.position.set(0, 1.88, -5.62);

    this.tailRotor.position.set(0, 1.88, -5.62);
    for (let i = 0; i < 6; i++) {
      const tb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.11), darkM);
      const pv = new THREE.Group();
      pv.rotation.x = (i * Math.PI) / 3;
      tb.position.y = 0.24;
      pv.add(tb);
      this.tailRotor.add(pv);
    }

    // 4. Curved tubular landing skids with upturned front tips & arched cross-tubes
    for (const sx of [-1.14, 1.14]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 4.1, 8).rotateX(Math.PI / 2), chromeM);
      skid.position.set(sx, 0.12, 0.32);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.65, 8).rotateX(Math.PI / 2 - 0.52), chromeM);
      tip.position.set(sx, 0.28, 2.58);
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 1.4), darkM);
      step.position.set(sx * 1.02, 0.24, 0.65);
      this.chopper.add(skid, tip, step);
    }
    for (const sx of [-1, 1]) for (const sz of [-0.62, 1.28]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.92, 8), darkM);
      strut.position.set(sx * 0.94, 0.54, sz);
      strut.rotation.z = sx * 0.38;
      this.chopper.add(strut);
    }

    // 5. Detailed swashplate rotor hub & 4 tapered main blades with yellow warning tips
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.58, 12), chromeM);
    mast.position.set(0, 2.66, 0.1);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.18, 12), darkM);
    hub.position.set(0, 2.94, 0.1);
    this.mainRotor.position.set(0, 2.96, 0.1);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 4.1), bladeM);
      b.position.z = 2.15;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.038, 0.45), goldM);
      tip.position.z = 4.38;
      const pivot = new THREE.Group();
      pivot.rotation.y = (i * Math.PI) / 2;
      pivot.add(b, tip);
      this.mainRotor.add(pivot);
    }

    // Navigation strobe beacon on top of vertical fin
    this.strobeMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} void main(){ float g = hidden(0.05); if (g <= 0.01) discard; float p = step(0.55, fract(time * 2.6)); vec3 c = mix(vec3(0.45, 0.06, 0.04), vec3(2.4, 0.38, 0.25), p); gl_FragColor = vec4(film(c) * g, g); }`,
      ...BLEND,
    });
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), this.strobeMat);
    strobe.position.set(0, 3.04, -5.88);

    // High-RPM spinning rotor motion-blur disc
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uRpm: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform float uRpm; varying vec2 vUv;
        void main(){
          float g = hidden(0.05); if (g <= 0.01) discard;
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          if (r > 1.0 || r < 0.08) discard;
          float ang = atan(p.y, p.x);
          float sweep = 0.55 + 0.45 * sin(ang * 4.0 + time * 42.0);
          float rim = smoothstep(1.0, 0.78, r) * smoothstep(0.08, 0.25, r);
          float tipBand = smoothstep(0.86, 0.94, r) * smoothstep(1.0, 0.95, r);
          float a = rim * sweep * uRpm * 0.34 * g;
          if (a < 0.005) discard;
          vec3 col = mix(vec3(0.18, 0.22, 0.28), vec3(0.95, 0.78, 0.2), tipBand);
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...BLEND,
    });
    const blurDisc = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 9.4).rotateX(-Math.PI / 2), this.blurMat);
    blurDisc.position.set(0, 2.98, 0.1);
    blurDisc.renderOrder = 4;

    // Automatic night-time belly landing spotlight cone
    const beamGeo = new THREE.ConeGeometry(4.2, 18, 16, 1, true);
    beamGeo.translate(0, -9, 0);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv; varying vec3 vN, vW;
        void main(){
          float nOn = smoothstep(0.12, 0.45, lamps); if (nOn <= 0.01) discard;
          float g = hidden(0.08); if (g <= 0.01) discard;
          float fres = pow(abs(dot(normalize(vN), normalize(eye - vW))), 1.3);
          float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          float a = fres * fade * nOn * 0.34 * g;
          if (a < 0.004) discard;
          gl_FragColor = vec4(film(vec3(1.15, 1.25, 1.4)) * a, a);
        }`,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...BLEND,
    });
    const bellyBeam = new THREE.Mesh(beamGeo, beamMat);
    bellyBeam.position.set(0, 0.65, 1.6);
    bellyBeam.rotation.x = -0.35;
    bellyBeam.renderOrder = 5;

    this.chopper.add(pod, belly, canopy, dash, hudGlow, cowl, boom, hfin, vfin, shroud, mast, hub, this.mainRotor, this.tailRotor, strobe, blurDisc, bellyBeam);
    this.chopper.position.copy(this.state.pos);
    this.chopper.rotation.y = this.state.yaw;
    this.group.add(this.chopper);
  }

  private buildParachute() {
    // Sculpted 7-cell ram-air parafoil canopy with curved airfoil cells & harness risers
    const cellColors = ['#ef4444', '#f97316', '#facc15', '#38bdf8', '#facc15', '#f97316', '#ef4444'];
    const cellGeo = new THREE.CylinderGeometry(0.32, 0.28, 1.75, 10, 1, false);
    cellGeo.rotateX(Math.PI / 2);
    cellGeo.scale(1.08, 0.52, 1);

    for (let i = 0; i < 7; i++) {
      const u = (i - 3) / 3; // -1..1 across span
      const ang = u * 0.46;
      const cell = new THREE.Mesh(cellGeo, this.solidMat(cellColors[i], 0.12, 0.96, 0.08));
      cell.position.set(Math.sin(ang) * 3.85, 3.65 + (Math.cos(ang) - 1) * 2.4, 0);
      cell.rotation.z = -ang;
      this.chuteGroup.add(cell);
    }

    const lineMat = this.solidMat('#e2e8f0', 0.1, 0.72);
    for (const sx of [-1.85, -1.1, -0.45, 0.45, 1.1, 1.85]) for (const sz of [-0.55, 0.55]) {
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.75, 4), lineMat);
      line.position.set(sx * 0.54, 2.2, sz * 0.45);
      line.rotation.z = sx * 0.24;
      line.rotation.x = -sz * 0.13;
      this.chuteGroup.add(line);
    }
    // Dual risers + pilot harness pack
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.22), this.solidMat('#1e293b', 0.3));
    pack.position.set(0, 1.18, -0.2);
    this.chuteGroup.add(pack);
    this.chuteGroup.visible = false;
    this.group.add(this.chuteGroup);
  }

  private buildWingsuit() {
    // Swept 3D airfoil wingsuit membrane visible around the hero during wingsuit flight
    const wingMat = this.solidMat('#0ea5e9', 0.35, 0.94, 0.24);
    const trimMat = this.solidMat('#facc15', 0.4, 1, 0.45);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.55);
    wingShape.lineTo(1.25, 0.08);
    wingShape.lineTo(0.88, -0.68);
    wingShape.lineTo(0, -0.58);
    wingShape.lineTo(-0.88, -0.68);
    wingShape.lineTo(-1.25, 0.08);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.05, bevelEnabled: false });
    wingGeo.rotateX(Math.PI / 2);
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wing.position.set(0, 1.15, 0.1);
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.08), trimMat);
    trimL.position.set(0.65, 1.17, 0.28);
    trimL.rotation.y = -0.36;
    const trimR = trimL.clone();
    trimR.position.x = -0.65;
    trimR.rotation.y = 0.36;
    this.wingsuitGroup.add(wing, trimL, trimR);
    this.wingsuitGroup.visible = false;
    this.group.add(this.wingsuitGroup);
  }

  private buildRings() {
    const torusGeo = new THREE.TorusGeometry(5.6, 0.28, 10, 28);
    for (const spec of SKY_RINGS) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...this.live.uniforms, uCool: { value: 0 } },
        vertexShader: VERT,
        fragmentShader: `${LIVE_LIGHT} uniform float uCool; varying vec3 vL;
          void main(){
            float g = hidden(0.06); if (g <= 0.01) discard;
            float pulse = 0.72 + 0.28 * sin(time * 4.5 + vL.x * 0.4);
            vec3 gold = vec3(1.35, 0.95, 0.16) * pulse;
            vec3 cool = vec3(0.28, 0.88, 1.0) * 0.55;
            vec3 c = mix(gold, cool, uCool);
            float a = mix(0.88, 0.35, uCool) * g;
            gl_FragColor = vec4(film(c) * a, a);
          }`,
        depthWrite: false,
        ...BLEND,
      });
      const mesh = new THREE.Mesh(torusGeo, mat);
      const pos = new THREE.Vector3(wx(spec.sx), spec.alt, wz(spec.sy));
      mesh.position.copy(pos);
      mesh.rotation.y = spec.yaw;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.rings.push({ mesh, pos, cd: 0, mat, name: spec.name });
    }
  }

  /** the rings of a course, each of them turned the way one comes from; `from`: where it starts */
  setCourse(order: number[] | null, from?: THREE.Vector3) {
    this.course = order; this.at = 0;
    this.rings.forEach((r, i) => { r.cd = 0; r.mesh.scale.setScalar(1); r.mesh.rotation.y = SKY_RINGS[i].yaw; });
    let p = from; if (order && p) for (const i of order) { const q = this.rings[i].pos; this.rings[i].mesh.rotation.y = Math.atan2(q.x - p.x, q.z - p.z); p = q; }
  }
  ringAt(i: number): THREE.Vector3 { return this.rings[i].pos; }
  /** the next ring of the course */
  get nextRing(): THREE.Vector3 | null { return this.course && this.at < this.course.length ? this.rings[this.course[this.at]].pos : null; }

  setPaint(hex: string) { this.paintUniform.value.set(hex); }
  show(on: boolean) { this.group.visible = on; }
  /** another one like it, for a friend who flies (src/net) */
  twin(): THREE.Object3D { const g = this.chopper.clone(true), i = this.chopper.children.indexOf(this.mainRotor); g.visible = true; g.userData = { rotors: i < 0 ? [] : [g.children[i]] }; return g; }

  /** Place helicopter safely on open ground or helipad */
  summon(x: number, z: number, yaw: number) {
    const y = Math.max(0.06, this.roofs.at(x, z));
    this.state.pos.set(x, y, z);
    this.state.vel.set(0, 0, 0);
    this.state.yaw = yaw;
    this.state.pitch = this.state.roll = 0;
    this.state.rpm = 0.25;
    this.state.landed = true;
    this.state.agl = 0;
    this.state.wallHit = 0;
    this.syncChopperMesh();
  }

  resetPad() { this.summon(this.padX, this.padZ, Math.PI); }

  floorAt(x: number, z: number) {
    return Math.max(0.06, this.roofs.at(x, z));
  }

  nearChopper(px: number, py: number, pz: number) {
    return Math.hypot(px - this.state.pos.x, pz - this.state.pos.z) < 4.4 && Math.abs(py - this.state.pos.y) < 3.4;
  }

  private syncChopperMesh() {
    this.chopper.position.copy(this.state.pos);
    this.chopper.rotation.order = 'YXZ';
    this.chopper.rotation.set(this.state.pitch, this.state.yaw, this.state.roll);
  }

  update(
    dt: number,
    piloted: boolean,
    inp: ChopperInput,
    playerPos: THREE.Vector3,
    playerYaw: number,
    skyMode: SkyMode,
    wind = 0,
    side = 0,
  ): { hitRing: string | null; allCleared: boolean; wallHit: number; /** flown past beside the next ring of the course */ missed: boolean } {
    this.animT += dt;
    stepChopper(this.state, dt, inp, piloted, (x, z) => this.floorAt(x, z), wind, this.animT);
    this.rotorAngle += dt * (2.5 + this.state.rpm * 26);
    this.mainRotor.rotation.y = this.rotorAngle;
    this.tailRotor.rotation.x = this.rotorAngle * 2.8;
    this.blurMat.uniforms.uRpm.value = THREE.MathUtils.smoothstep(this.state.rpm, 0.45, 0.95);
    this.syncChopperMesh();

    // Metallic skid sparks & thud when scraping a tall building wall
    if (this.state.wallHit > 1.8) {
      this.marks?.puff(2, this.state.pos.x, this.state.pos.y + 1.4, this.state.pos.z, 12, 4.5, 0.02, 0.5);
      this.noise.crash('metal', Math.min(0.85, this.state.wallHit / 14));
    }

    // Rotor downwash dust near ground (visual feedback for ground-effect cushion)
    if (this.state.rpm > 0.5 && this.state.agl < 5.5 && Math.random() < dt * 11) {
      const a = Math.random() * Math.PI * 2;
      this.marks?.puff(1, this.state.pos.x + Math.cos(a) * 2.4, this.state.pos.y - this.state.agl + 0.25, this.state.pos.z + Math.sin(a) * 2.4, 1, 3.0, 0.2, 0.55, Math.cos(a) * 4.5, Math.sin(a) * 4.5);
    }

    // 7-cell Parachute & 3D Wingsuit airfoil alignment
    this.chuteGroup.visible = skyMode === 'chute';
    if (skyMode === 'chute') {
      this.chuteGroup.position.copy(playerPos);
      this.chuteGroup.rotation.order = 'YXZ';
      this.chuteGroup.rotation.set(0.08, playerYaw, side * 0.22);
    }
    this.wingsuitGroup.visible = skyMode === 'wingsuit';
    if (skyMode === 'wingsuit') {
      this.wingsuitGroup.position.copy(playerPos);
      this.wingsuitGroup.rotation.order = 'YXZ';
      this.wingsuitGroup.rotation.set(0.12 + inp.pitch * 0.1, playerYaw, side * 0.35);
    }

    // Sky rings rotation & fly-through detection (synced to simDt for slow-mo & pause)
    let hitRing: string | null = null;
    let allCleared = false;
    let missed = false;
    const up = piloted || skyMode !== null;
    const checkPos = piloted ? this.state.pos : playerPos;
    const hitR = piloted ? 6.5 : 5.8;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.cd > 0) r.cd = Math.max(0, r.cd - dt);
      r.mat.uniforms.uCool.value = r.cd > 0 ? 1 : 0;
      const turn = this.course ? this.course.indexOf(i) - this.at : 0;
      r.mesh.visible = up && (!this.course || turn === 0 || turn === 1);
      if (this.course) { r.mat.uniforms.uCool.value = turn ? 1 : 0; r.mesh.scale.setScalar(turn ? 1.2 : 1.6); }
      r.mesh.position.y = SKY_RINGS[i].alt + Math.sin(this.animT * 2.0 + i) * 0.45;
      if (this.course && turn) continue;
      const near = checkPos.distanceTo(r.pos), yaw = r.mesh.rotation.y;
      const past = !!this.course && near < 32 && (checkPos.x - r.pos.x) * Math.sin(yaw) + (checkPos.z - r.pos.z) * Math.cos(yaw) > 5;
      if (r.cd <= 0 && up && (near < hitR * (this.course ? 1.55 : 1) || past)) {
        missed = near >= hitR * 1.55;
        r.cd = this.course ? 0 : 22;
        if (this.course) this.at++;
        hitRing = r.name;
        if (!this.course) this.ringsHit.add(i);
        if (this.ringsHit.size === this.rings.length) {
          allCleared = true;
          this.ringsHit.clear();
        }
        if (!missed) { this.marks?.puff(2, r.pos.x, r.pos.y, r.pos.z, 20, 6.5, 0.05, 0.8); this.noise.ring(); }
        if (this.course) break;
      }
    }
    return { hitRing, allCleared, wallHit: this.state.wallHit, missed };
  }
}

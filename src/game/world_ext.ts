import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { Physics } from './physics';

/* Project GTA Expansion:
   - 9.6 km Taihe Grand Ring Super-Highway (4-lane loop + 4 radial connectors into campus)
   - 1.6 km Taihe Airbase Runway (Runway 36/18), Apron, Dual Steel Hangars & Rotating Radar ATC Tower
   - 8 Highway Hyper-Boost Strips (up to 230 km/h) & 4 Highway Mega Stunt Ramps
   - Instanced glowing runway edge lights, approach strobes & highway arches for 60fps performance */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const IVERT = /* glsl */ `varying vec3 vN, vW, vL; void main(){ vL = position; mat4 M = modelMatrix * instanceMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const WORLD_LIMIT = 2200;

export const AIRBASE = {
  runwayX: -1050,
  runwayZMin: -950,
  runwayZMax: 650,
  runwayW: 46,
  /** South threshold facing North (yaw = Math.PI -> -Z direction down 1,600m runway) */
  jetSpawn: { x: -1050, z: 540, yaw: Math.PI },
  /** Apron beside hangars for quick teleport */
  apron: { x: -1004, z: 300 },
  /** Solid structures (world x0, z0, x1, z1, height) */
  buildings: [
    { x0: -985, z0: 195, x1: -935, z1: 245, h: 15, name: '1号战机机库' },
    { x0: -985, z0: 355, x1: -935, z1: 405, h: 15, name: '2号战机机库' },
    { x0: -974, z0: 46, x1: -946, z1: 74, h: 36, name: '太和空管塔台' },
  ],
};

export const RING_BOUNDS = { west: -1380, east: 1220, north: -1250, south: 1150, width: 28 };

/** Road polylines (world x, z) rendered on both 3D world and radar/full map */
export const HIGHWAY_SEGMENTS: { pts: [number, number][]; w: number }[] = [
  // Grand Ring Loop (closed)
  {
    pts: [
      [RING_BOUNDS.west, RING_BOUNDS.north],
      [RING_BOUNDS.east, RING_BOUNDS.north],
      [RING_BOUNDS.east, RING_BOUNDS.south],
      [RING_BOUNDS.west, RING_BOUNDS.south],
      [RING_BOUNDS.west, RING_BOUNDS.north],
    ],
    w: RING_BOUNDS.width,
  },
  // West Connector (extends sy=300 road past Airbase to West Ring)
  { pts: [[wx(-460), wz(300)], [RING_BOUNDS.west, wz(300)]], w: 18 },
  // North Connector (extends 国泰路 x=wx(14)=-201 north to North Ring)
  { pts: [[wx(14), wz(-440)], [wx(14), RING_BOUNDS.north]], w: 22 },
  // South Connector (extends 国泰路 south to South Ring)
  { pts: [[wx(14), wz(900)], [wx(14), RING_BOUNDS.south]], w: 22 },
  // East Connector (extends sy=200 east road to East Ring)
  { pts: [[wx(760), wz(200)], [RING_BOUNDS.east, wz(200)]], w: 18 },
  // Airbase Taxiway Connector (links West Connector directly onto Runway apron)
  { pts: [[AIRBASE.runwayX + 22, wz(300)], [AIRBASE.runwayX + 55, wz(300)], [AIRBASE.runwayX + 55, 540], [AIRBASE.runwayX + 20, 540]], w: 16 },
];

export type HighwayBoost = { x: number; z: number; yaw: number; w: number; l: number; boost: number; name: string };
export const HIGHWAY_BOOSTS: HighwayBoost[] = [
  { x: RING_BOUNDS.west, z: 320, yaw: Math.PI, w: 10, l: 16, boost: 56, name: '西环高速极速带' },
  { x: RING_BOUNDS.west, z: -560, yaw: Math.PI, w: 10, l: 16, boost: 60, name: '西环超跑冲刺带' },
  { x: -120, z: RING_BOUNDS.north, yaw: Math.PI / 2, w: 10, l: 16, boost: 62, name: '北环天际极速带' },
  { x: 640, z: RING_BOUNDS.north, yaw: Math.PI / 2, w: 10, l: 16, boost: 64, name: '北环超音速加速带' },
  { x: RING_BOUNDS.east, z: -380, yaw: 0, w: 10, l: 16, boost: 62, name: '东环高速超跑带' },
  { x: RING_BOUNDS.east, z: 540, yaw: 0, w: 10, l: 16, boost: 60, name: '东环南行极速带' },
  { x: 320, z: RING_BOUNDS.south, yaw: -Math.PI / 2, w: 10, l: 16, boost: 62, name: '南环直线极速带' },
  { x: -740, z: RING_BOUNDS.south, yaw: -Math.PI / 2, w: 10, l: 16, boost: 64, name: '南环冲线加速带' },
];

export const HIGHWAY_RAMPS: { x: number; z: number; yaw: number; w: number; h: number; l: number; name: string }[] = [
  { x: RING_BOUNDS.west - 4, z: -180, yaw: Math.PI, w: 7.5, h: 4.8, l: 18, name: '西环高速大飞坡' },
  { x: 260, z: RING_BOUNDS.north - 4, yaw: Math.PI / 2, w: 7.5, h: 5.2, l: 20, name: '北环超跑飞天坡' },
  { x: RING_BOUNDS.east + 4, z: 120, yaw: 0, w: 7.5, h: 4.8, l: 18, name: '东环天际大跳台' },
  { x: -260, z: RING_BOUNDS.south + 4, yaw: -Math.PI / 2, w: 7.5, h: 5.2, l: 20, name: '南环极速飞跃坡' },
];

export const WORLD_EXPANSION_SPOTS = {
  airbase: { x: AIRBASE.runwayX + 18, z: AIRBASE.jetSpawn.z - 8, name: '🛫 太和航空基地 · 1.6km 战机跑道' },
  ringWest: { x: RING_BOUNDS.west, z: 560, name: '🛣️ 太和环城超跑高速（西环直线）' },
  ringNorth: { x: -200, z: RING_BOUNDS.north, name: '🏎️ 太和环城超跑高速（北环极速段）' },
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export class WorldExpansion {
  readonly group = new THREE.Group();
  private radarDish = new THREE.Group();
  private animT = 0;

  constructor(private live: LivePass, private ph: Physics) {
    this.buildHighways();
    this.buildAirbase();
    this.buildHighwayFeatures();
    this.group.visible = false;
    live.scene.add(this.group);
  }

  show(on: boolean) {
    this.group.visible = on;
  }

  /** Obstacle check for walking/driving Grid outside ±470m */
  isBlocked(x: number, z: number): boolean {
    for (const b of AIRBASE.buildings) {
      if (x >= b.x0 - 0.5 && x <= b.x1 + 0.5 && z >= b.z0 - 0.5 && z <= b.z1 + 0.5) return true;
    }
    return false;
  }

  /** Roof/structure height check for aircraft outside ±512m */
  heightAt(x: number, z: number): number {
    for (const b of AIRBASE.buildings) {
      if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.h;
    }
    return 0;
  }

  private mat(color: string, emissive = 0) {
    const col = new THREE.Color(color);
    return new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol: { value: col }, uEm: { value: emissive } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW; uniform vec3 uCol; uniform float uEm;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          float nl = max(dot(n, dir), 0.0);
          vec3 lit = uCol * (skyC * 0.62 + sunC * nl * 0.85) + uCol * uEm;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private instMat(color: string, pulseFreq = 0, emissive = 0.25) {
    const col = new THREE.Color(color);
    return new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol: { value: col }, uPulse: { value: pulseFreq }, uEm: { value: emissive } },
      vertexShader: IVERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW; uniform vec3 uCol; uniform float uPulse, uEm;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float p = uPulse > 0.0 ? (0.45 + 0.55 * sin(time * uPulse + vW.z * 0.04 + vW.x * 0.04)) : 1.0;
          vec3 n = normalize(vN);
          float nl = max(dot(n, dir), 0.0);
          vec3 lit = uCol * (skyC * 0.55 + sunC * nl * 0.65 + uEm * p);
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private buildHighways() {
    const asphalt = this.mat('#262c36');
    const shoulder = this.mat('#475569');
    const yellow = this.mat('#facc15', 0.14);
    const white = this.mat('#e2e8f0', 0.1);

    // Lay each highway segment & crisp lane dividers
    const dashMats: THREE.Matrix4[] = [];
    const postMats: THREE.Matrix4[] = [];
    const archMats: THREE.Matrix4[] = [];

    for (const seg of HIGHWAY_SEGMENTS) {
      for (let i = 0; i < seg.pts.length - 1; i++) {
        const [x0, z0] = seg.pts[i], [x1, z1] = seg.pts[i + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        const yaw = Math.atan2(x1 - x0, z1 - z0);
        const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;

        // Roadbed asphalt
        const road = new THREE.Mesh(new THREE.BoxGeometry(seg.w, 0.08, len + seg.w * 0.8), asphalt);
        road.position.set(mx, 0.005, mz);
        road.rotation.y = yaw;
        this.group.add(road);

        // Curbed shoulders
        const sx = Math.cos(yaw), sz = -Math.sin(yaw);
        for (const side of [-1, 1]) {
          const sh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, len + seg.w * 0.4), shoulder);
          sh.position.set(mx + sx * side * (seg.w * 0.5 + 0.7), 0.03, mz + sz * side * (seg.w * 0.5 + 0.7));
          sh.rotation.y = yaw;
          this.group.add(sh);
        }

        // Double yellow median line
        for (const off of [-0.35, 0.35]) {
          const med = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, len), yellow);
          med.position.set(mx + sx * off, 0.055, mz + sz * off);
          med.rotation.y = yaw;
          this.group.add(med);
        }

        // Dashed lane dividers + roadside reflective guide posts (instanced)
        const dirX = (x1 - x0) / len, dirZ = (z1 - z0) / len;
        for (let d = 14; d < len - 14; d += 24) {
          const px = x0 + dirX * d, pz = z0 + dirZ * d;
          for (const laneOff of [-seg.w * 0.25, seg.w * 0.25]) {
            _q.setFromEuler(_e.set(0, yaw, 0));
            _m.compose(_p.set(px + sx * laneOff, 0.055, pz + sz * laneOff), _q, _s.set(1, 1, 1));
            dashMats.push(_m.clone());
          }
          if (d % 72 < 24) {
            for (const side of [-1, 1]) {
              _q.setFromEuler(_e.set(0, yaw, 0));
              _m.compose(_p.set(px + sx * side * (seg.w * 0.5 + 1.2), 0.7, pz + sz * side * (seg.w * 0.5 + 1.2)), _q, _s.set(1, 1, 1));
              postMats.push(_m.clone());
            }
          }
        }

        // Neon highway arches every 420m on the Grand Ring
        if (seg.w >= 26) {
          for (let d = 220; d < len - 180; d += 460) {
            const px = x0 + dirX * d, pz = z0 + dirZ * d;
            _q.setFromEuler(_e.set(0, yaw, 0));
            _m.compose(_p.set(px, 0, pz), _q, _s.set(1, 1, 1));
            archMats.push(_m.clone());
          }
        }
      }
    }

    if (dashMats.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.02, 7.5), this.instMat('#f1f5f9', 0, 0.12), dashMats.length);
      dashMats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    }
    if (postMats.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 1.35, 0.32), this.instMat('#38bdf8', 2.4, 0.9), postMats.length);
      postMats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    }
    if (archMats.length) {
      const pillarMat = this.instMat('#1e293b', 0, 0.08);
      const beamMat = this.instMat('#38bdf8', 3.0, 1.35);
      const pL = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 11.5, 1.1), pillarMat, archMats.length * 2);
      const top = new THREE.InstancedMesh(new THREE.BoxGeometry(RING_BOUNDS.width + 3.2, 0.95, 1.1), beamMat, archMats.length);
      const loc = new THREE.Matrix4();
      archMats.forEach((m, i) => {
        pL.setMatrixAt(i * 2, m.clone().multiply(loc.makeTranslation(-(RING_BOUNDS.width * 0.5 + 1.1), 5.75, 0)));
        pL.setMatrixAt(i * 2 + 1, m.clone().multiply(loc.makeTranslation(RING_BOUNDS.width * 0.5 + 1.1, 5.75, 0)));
        top.setMatrixAt(i, m.clone().multiply(loc.makeTranslation(0, 11.4, 0)));
      });
      pL.instanceMatrix.needsUpdate = true;
      top.instanceMatrix.needsUpdate = true;
      this.group.add(pL, top);
    }
    void white;
  }

  private buildAirbase() {
    const rx = AIRBASE.runwayX, z0 = AIRBASE.runwayZMin, z1 = AIRBASE.runwayZMax;
    const rLen = z1 - z0, rMid = (z0 + z1) * 0.5, rw = AIRBASE.runwayW;

    const tarmac = this.mat('#1f242c');
    const concrete = this.mat('#7b838e');
    const white = this.mat('#f8fafc', 0.16);
    const yellow = this.mat('#facc15', 0.22);
    const steel = this.mat('#475569');
    const roofBlue = this.mat('#1d4ed8', 0.08);
    const glassCyan = this.mat('#38bdf8', 0.75);

    // Main 1,600m × 46m runway surface
    const rwy = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.09, rLen), tarmac);
    rwy.position.set(rx, 0.01, rMid);
    this.group.add(rwy);

    // Large military concrete apron east of runway
    const apron = new THREE.Mesh(new THREE.BoxGeometry(105, 0.08, 480), concrete);
    apron.position.set(rx + rw * 0.5 + 52, 0.006, 260);
    this.group.add(apron);

    // Side solid white edge lines
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, rLen - 8), white);
      edge.position.set(rx + side * (rw * 0.5 - 1.8), 0.06, rMid);
      this.group.add(edge);
    }

    // Threshold piano keys (both ends) + dashed centerline + edge lights (instanced)
    const keys: THREE.Matrix4[] = [];
    for (const tz of [z0 + 24, z1 - 24]) {
      for (let k = -5; k <= 5; k++) {
        if (k === 0) continue;
        _m.makeTranslation(rx + k * 3.4, 0.065, tz);
        keys.push(_m.clone());
      }
    }
    const keyIm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.02, 28), this.instMat('#f8fafc', 0, 0.2), keys.length);
    keys.forEach((m, i) => keyIm.setMatrixAt(i, m));
    keyIm.instanceMatrix.needsUpdate = true;
    this.group.add(keyIm);

    // Centerline dashes
    const cl: THREE.Matrix4[] = [];
    for (let z = z0 + 68; z <= z1 - 68; z += 44) {
      _m.makeTranslation(rx, 0.065, z);
      cl.push(_m.clone());
    }
    const clIm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.02, 22), this.instMat('#f8fafc', 0, 0.18), cl.length);
    cl.forEach((m, i) => clIm.setMatrixAt(i, m));
    clIm.instanceMatrix.needsUpdate = true;
    this.group.add(clIm);

    // Glowing runway edge lights (cyan/amber) + flashing approach rabbit lights
    const edgeLights: THREE.Matrix4[] = [];
    for (let z = z0; z <= z1; z += 40) {
      for (const side of [-1, 1]) {
        _m.makeTranslation(rx + side * (rw * 0.5 + 1.2), 0.55, z);
        edgeLights.push(_m.clone());
      }
    }
    const elIm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6), this.instMat('#38bdf8', 3.5, 2.2), edgeLights.length);
    edgeLights.forEach((m, i) => elIm.setMatrixAt(i, m));
    elIm.instanceMatrix.needsUpdate = true;
    this.group.add(elIm);

    // Sequenced flashing approach strobes beyond both thresholds
    const strobes: THREE.Matrix4[] = [];
    for (let i = 1; i <= 7; i++) {
      _m.makeTranslation(rx, 0.8, z1 + i * 28);
      strobes.push(_m.clone());
      _m.makeTranslation(rx, 0.8, z0 - i * 28);
      strobes.push(_m.clone());
    }
    const stIm = new THREE.InstancedMesh(new THREE.BoxGeometry(4.5, 0.5, 0.8), this.instMat('#fef08a', 9.0, 2.6), strobes.length);
    strobes.forEach((m, i) => stIm.setMatrixAt(i, m));
    stIm.instanceMatrix.needsUpdate = true;
    this.group.add(stIm);

    // Dual Arched Steel Fighter Hangars
    for (const hz of [220, 380]) {
      const hGrp = new THREE.Group();
      hGrp.position.set(-960, 0, hz);
      const body = new THREE.Mesh(new THREE.BoxGeometry(50, 11, 48), steel);
      body.position.y = 5.5;
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 50, 16, 1, false, 0, Math.PI), roofBlue);
      arch.rotation.z = Math.PI / 2;
      arch.scale.set(0.24, 1, 1);
      arch.position.y = 11;
      const gate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9.2, 34), tarmac);
      gate.position.set(-25.1, 4.6, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(50.4, 0.7, 48.4), yellow);
      stripe.position.y = 10.6;
      hGrp.add(body, arch, gate, stripe);
      this.group.add(hGrp);
    }

    // Air Traffic Control Tower with glowing observation deck & spinning radar dish
    const atc = new THREE.Group();
    atc.position.set(-960, 0, 60);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(10, 26, 10), concrete);
    shaft.position.y = 13;
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 7.2, 5.2, 8), glassCyan);
    deck.position.y = 28.6;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 9.8, 1.4, 8), steel);
    cap.position.y = 31.8;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 5, 8), steel);
    mast.position.y = 34.5;
    atc.add(shaft, deck, cap, mast);

    this.radarDish.position.set(-960, 37.2, 60);
    const dish = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.5, 0.45), yellow);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), this.mat('#ef4444', 2.4));
    beacon.position.y = 1.4;
    this.radarDish.add(dish, beacon);
    this.group.add(atc, this.radarDish);
  }

  private buildHighwayFeatures() {
    // Glowing Neon Hyper-Boost Strips on the Grand Ring Expressway
    const padMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float chev = abs(vUv.x - 0.5) * 2.2;
          float wave = fract(vUv.y * 4.0 - time * 5.2 - chev * 0.75);
          float band = smoothstep(0.18, 0.34, wave) * (1.0 - smoothstep(0.55, 0.72, wave));
          vec3 col = mix(vec3(0.05, 0.55, 1.35), vec3(2.8, 1.9, 0.25), band);
          float edge = smoothstep(0.42, 0.5, abs(vUv.x - 0.5));
          col += vec3(0.2, 1.9, 2.8) * edge * 0.9;
          gl_FragColor = vec4(film(col) * g, g * 0.92);
        }`,
      side: THREE.DoubleSide,
      ...BLEND,
    });
    for (const bp of HIGHWAY_BOOSTS) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bp.w, bp.l).rotateX(-Math.PI / 2), padMat);
      m.position.set(bp.x, 0.09, bp.z);
      m.rotation.y = bp.yaw;
      this.group.add(m);
    }

    // 4 Real Physical Highway Mega Ramps
    const rampMat = this.mat('#ea580c', 0.12);
    const stripeMat = this.mat('#facc15', 0.35);
    for (const r of HIGHWAY_RAMPS) {
      this.ph.ramp(r.x, 0.03, r.z, r.yaw, r.w, r.h, r.l);
      const shape = new THREE.Shape();
      shape.moveTo(-r.l / 2, 0);
      shape.lineTo(r.l / 2, 0);
      shape.lineTo(r.l / 2, r.h);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: r.w, bevelEnabled: false });
      geo.translate(0, 0, -r.w / 2);
      geo.rotateY(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, rampMat);
      mesh.position.set(r.x, 0.03, r.z);
      mesh.rotation.y = r.yaw;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(r.w + 0.3, 0.35, 0.55), stripeMat);
      lip.position.set(r.x + Math.sin(r.yaw) * (r.l * 0.48), r.h + 0.1, r.z + Math.cos(r.yaw) * (r.l * 0.48));
      lip.rotation.y = r.yaw;
      this.group.add(mesh, lip);
    }
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.animT += dt;
    this.radarDish.rotation.y += dt * 1.4;
  }
}

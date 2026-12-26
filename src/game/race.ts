import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { TRACK, wx, wz } from '../world/layout';
import type { People } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import type { Noises } from './fx';
import type { Marks } from './marks';

/* Phase B: Campus GT Racing League — 3 official circuits, 3 AI rival supercars with lane-offset
   racing lines & rubber-banding, glowing holographic LivePass checkpoint arches, slipstream drafting,
   3-2-1 countdown, live ranking (1st..4th), and finish-line firework cannons. */

export type RaceId = 'guotai' | 'track' | 'storm';
export type RaceSpec = {
  id: RaceId;
  name: string;
  desc: string;
  laps: number;
  credit: number;
  storm?: boolean;
  night?: boolean;
  /** survey-metre [sx, sy] closed circuit checkpoints */
  gates: [number, number][];
};

/** Generate 8 clean stadium oval gates aligned with the 2025 North Sports Ground track */
function trackOvalGates(): [number, number][] {
  const out: [number, number][] = [];
  const cx = TRACK.sx, cy = TRACK.sy, rx = 38.5, ry = 56, ang = -0.129;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2;
    const lx = Math.cos(t) * rx, ly = Math.sin(t) * ry;
    out.push([cx + lx * ca - ly * sa, cy + lx * sa + ly * ca]);
  }
  return out;
}

export const RACES: RaceSpec[] = [
  {
    id: 'guotai',
    name: '国泰极速环道杯',
    desc: '2 圈 · 国泰路 600m 超级直道极速对决',
    laps: 2,
    credit: 110,
    gates: [[9, 340], [9, 445], [9, 540], [19, 540], [19, 435], [19, 325], [19, 215], [9, 215]],
  },
  {
    id: 'track',
    name: '运动场超级漂移杯',
    desc: '3 圈 · 2025 北运动场 8 跑道椭圆飙车',
    laps: 3,
    credit: 120,
    gates: trackOvalGates(),
  },
  {
    id: 'storm',
    name: '暴雨午夜闪电杯',
    desc: '2 圈 · 深夜雷暴 + 湿滑路面极限夜赛',
    laps: 2,
    credit: 150,
    storm: true,
    night: true,
    gates: [[9, 336], [9, 465], [19, 485], [19, 360], [19, 240], [9, 215]],
  },
];

type Rival = {
  v: Vehicle;
  name: string;
  lap: number;
  gate: number;
  lane: number;
  baseSpeed: number;
  dist: number;
  finished: boolean;
};

export type RaceStatus = {
  active: boolean;
  spec: RaceSpec | null;
  phase: 'idle' | 'count' | 'go' | 'done';
  countNum: number;
  lap: number;
  laps: number;
  gate: number;
  gates: number;
  rank: number;
  total: number;
  time: number;
  slipstream: number;
  nextGate: [number, number] | null;
  rivals: { x: number; z: number }[];
};

const RIVAL_META: { name: string; color: string; lane: number; speed: number }[] = [
  { name: '冰川 GT', color: '#0ea5e9', lane: -2.4, speed: 30.5 },
  { name: '极光脉冲', color: '#9333ea', lane: 2.4, speed: 29.0 },
  { name: '翡翠魅影', color: '#16a34a', lane: 0.0, speed: 27.6 },
];

const VERT = /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BLEND = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export class RaceLeague {
  readonly group = new THREE.Group();
  active = false;
  spec: RaceSpec | null = null;
  phase: 'idle' | 'count' | 'go' | 'done' = 'idle';
  private countT = 0;
  private lastBeep = 4;
  private worldGates: [number, number][] = [];
  private rivals: Rival[] = [];
  private gateMeshes: { grp: THREE.Group; mat: THREE.ShaderMaterial }[] = [];
  private playerLap = 1;
  private playerGate = 0;
  private raceTime = 0;
  private slipstream = 0;
  private rivalVehicles: Vehicle[] = [];
  private finishRank = 1;
  private pillarGeo = new THREE.CylinderGeometry(0.24, 0.34, 7.8, 10);
  private strutGeo = new THREE.BoxGeometry(0.26, 2.4, 0.26);
  private beamGeo = new THREE.BoxGeometry(12.6, 0.96, 0.52);
  private trimGeo = new THREE.BoxGeometry(12.0, 0.16, 0.58);
  private curtainGeo = new THREE.PlaneGeometry(11.4, 6.8);
  private chevronGeo = new THREE.ConeGeometry(0.72, 1.45, 3);
  private carbonMat: THREE.ShaderMaterial;

  constructor(
    private live: LivePass,
    private traffic: Traffic,
    private people: People,
    private marks: Marks | null,
    private noise: Noises,
  ) {
    this.chevronGeo.rotateX(Math.PI / 2);
    this.carbonMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.05); if (g <= 0.01) discard;
          float weave = step(0.5, fract(vUv.x * 16.0 + vUv.y * 16.0));
          vec3 col = mix(vec3(0.08, 0.11, 0.17), vec3(0.14, 0.18, 0.26), weave) * (skyC * 0.7 + sunC * 0.45);
          gl_FragColor = vec4(film(col) * g, g);
        }`,
      ...BLEND,
    });
    this.group.visible = false;
    live.scene.add(this.group);
  }

  /** Active AI rival supercars for Rapier physical bumper-to-bumper collision registration */
  getActiveRivals(): Vehicle[] {
    return this.active ? this.rivals.map(r => r.v) : [];
  }

  private buildArch(colorHex: string, isFinish = false) {
    const grp = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol: { value: new THREE.Color(colorHex) }, uActive: { value: 0 }, uFin: { value: isFinish ? 1 : 0 } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform vec3 uCol; uniform float uActive, uFin; varying vec2 vUv;
        void main(){
          float g = hidden(0.06); if (g <= 0.01) discard;
          float chev = smoothstep(0.28, 0.06, abs(fract(vUv.y * 5.0 - time * 1.6) - 0.5));
          float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          float checker = mod(floor(vUv.x * 14.0) + floor(vUv.y * 4.0), 2.0);
          float topBand = step(0.82, vUv.y) * uFin;
          float glow = (0.32 + chev * 0.68) * mix(0.24, 1.0, uActive);
          vec3 col = mix(vec3(1.1, 0.76, 0.15), uCol * 1.45, uActive) * (0.72 + chev * 0.55);
          col = mix(col, mix(vec3(0.1, 0.12, 0.16), vec3(1.35, 1.38, 1.42), checker), topBand * 0.9);
          float a = max(glow * (0.42 + 0.58 * edge), topBand * 0.88) * g;
          if (a < 0.01) discard;
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      side: THREE.DoubleSide,
      ...BLEND,
    });
    // Carbon-fiber metallic side gantry pillars + angled corner bracing struts + overhead LED header
    const pillarL = new THREE.Mesh(this.pillarGeo, this.carbonMat);
    pillarL.position.set(-6.0, 3.9, 0);
    const pillarR = new THREE.Mesh(this.pillarGeo, this.carbonMat);
    pillarR.position.set(6.0, 3.9, 0);
    const strutL = new THREE.Mesh(this.strutGeo, this.carbonMat);
    strutL.position.set(-5.15, 6.7, 0); strutL.rotation.z = -0.68;
    const strutR = new THREE.Mesh(this.strutGeo, this.carbonMat);
    strutR.position.set(5.15, 6.7, 0); strutR.rotation.z = 0.68;
    const beam = new THREE.Mesh(this.beamGeo, this.carbonMat);
    beam.position.set(0, 7.65, 0);
    const trim = new THREE.Mesh(this.trimGeo, mat);
    trim.position.set(0, 7.12, 0);
    const curtain = new THREE.Mesh(this.curtainGeo, mat);
    curtain.position.set(0, 3.55, 0);
    // 3 floating holographic directional chevrons guiding driver into the next corner
    for (const cx of [-2.6, 0, 2.6]) {
      const ch = new THREE.Mesh(this.chevronGeo, mat);
      ch.position.set(cx, 8.65, 0.4);
      grp.add(ch);
    }
    grp.add(pillarL, pillarR, strutL, strutR, beam, trim, curtain);
    grp.renderOrder = 4;
    return { grp, mat };
  }

  /** Return clean track recovery point (previous gate facing next gate) if player flips or leaves track */
  recoverySpot(): { x: number; z: number; yaw: number } | null {
    if (!this.active || !this.worldGates.length) return null;
    const n = this.worldGates.length;
    const prev = this.worldGates[(this.playerGate - 1 + n) % n];
    const next = this.worldGates[this.playerGate % n];
    return { x: prev[0], z: prev[1], yaw: Math.atan2(next[0] - prev[0], next[1] - prev[1]) };
  }

  private clearGates() {
    for (const g of this.gateMeshes) {
      this.group.remove(g.grp);
      g.mat.dispose();
    }
    this.gateMeshes = [];
  }

  /** Start a GT race; returns player start [x, z, yaw] so Play places player's supercar cleanly on the grid */
  start(id: RaceId): { x: number; z: number; yaw: number; spec: RaceSpec } {
    this.stop();
    const spec = RACES.find(r => r.id === id) ?? RACES[0];
    this.spec = spec;
    this.active = true;
    this.phase = 'count';
    this.countT = 3.2;
    this.lastBeep = 4;
    this.playerLap = 1;
    this.playerGate = 1; // start line is gate 0; first target is gate 1
    this.raceTime = 0;
    this.slipstream = 0;

    this.worldGates = spec.gates.map(([sx, sy]) => [wx(sx), wz(sy)]);
    const n = this.worldGates.length;
    const [x0, z0] = this.worldGates[0];
    const [x1, z1] = this.worldGates[1 % n];
    const startYaw = Math.atan2(x1 - x0, z1 - z0);
    const sx = Math.sin(startYaw), cz = Math.cos(startYaw);

    // Build holographic checkpoint arches (gate 0 features checkered Start/Finish header)
    this.clearGates();
    for (let i = 0; i < n; i++) {
      const [gx, gz] = this.worldGates[i];
      const [nx, nz] = this.worldGates[(i + 1) % n];
      const yaw = Math.atan2(nx - gx, nz - gz);
      const arch = this.buildArch('#22d3ee', i === 0);
      arch.grp.position.set(gx, 0.05, gz);
      arch.grp.rotation.y = yaw;
      this.group.add(arch.grp);
      this.gateMeshes.push(arch);
    }

    // Spawn or recycle 3 AI rival supercars on the starting grid ahead of/beside the player
    this.rivals = [];
    for (let i = 0; i < RIVAL_META.length; i++) {
      const m = RIVAL_META[i];
      let v = this.rivalVehicles[i];
      if (!v) {
        v = this.traffic.park(5, x0, z0, startYaw, m.color);
        this.rivalVehicles[i] = v;
      } else {
        const c = new THREE.Color(m.color).convertLinearToSRGB();
        v.paint.set(c.r, c.g, c.b, 0.78);
      }
      const back = -5 - i * 4.2;
      const px = x0 + sx * back + cz * m.lane;
      const pz = z0 + cz * back - sx * m.lane;
      v.pos.set(px, Math.max(0.02, this.people.ground(px, pz, 0.4)), pz);
      v.yaw = startYaw;
      v.v = 0;
      v.brake = 0;
      v.flags = 1 | (spec.night ? 4 : 0); // mark as driven (player can't hijack mid-race) + headlights at night
      v.lie?.set(0, 0, 0, 0);
      v.hurt = undefined;
      this.rivals.push({ v, name: m.name, lap: 1, gate: 1, lane: m.lane, baseSpeed: m.speed, dist: 0, finished: false });
    }

    this.group.visible = true;
    // Place player on clean grid slot
    const px = x0 - sx * 10 + cz * 1.4;
    const pz = z0 - cz * 10 - sx * 1.4;
    return { x: px, z: pz, yaw: startYaw, spec };
  }

  stop() {
    this.active = false;
    this.phase = 'idle';
    this.spec = null;
    this.slipstream = 0;
    this.group.visible = false;
    this.clearGates();
    // Move rival cars safely off-stage
    for (const v of this.rivalVehicles) {
      v.pos.set(wx(-280), 0.03, wz(-280));
      v.v = 0;
      v.flags = 0;
    }
    this.rivals = [];
  }

  private progressScore(lap: number, gate: number, px: number, pz: number) {
    const n = this.worldGates.length;
    const [gx, gz] = this.worldGates[gate % n];
    const [prevX, prevZ] = this.worldGates[(gate - 1 + n) % n];
    const seg = Math.max(1, Math.hypot(gx - prevX, gz - prevZ));
    const rem = Math.hypot(gx - px, gz - pz);
    return (lap - 1) * n + ((gate === 0 ? n : gate) - 1) + THREE.MathUtils.clamp(1 - rem / seg, 0, 0.99);
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerSpeed: number,
  ): {
    status: RaceStatus;
    event: null | { type: 'gate' | 'lap' | 'finish'; rank: number; time: number; lap?: number };
    countdownHold: boolean;
  } {
    if (!this.active || !this.spec) {
      return {
        status: { active: false, spec: null, phase: 'idle', countNum: 0, lap: 0, laps: 0, gate: 0, gates: 0, rank: 1, total: 4, time: 0, slipstream: 0, nextGate: null, rivals: [] },
        event: null,
        countdownHold: false,
      };
    }

    const n = this.worldGates.length;
    let event: null | { type: 'gate' | 'lap' | 'finish'; rank: number; time: number; lap?: number } = null;

    // 1. Countdown phase (3-2-1-GO!)
    if (this.phase === 'count') {
      this.countT -= dt;
      const num = Math.ceil(this.countT);
      if (num < this.lastBeep && num >= 1) {
        this.lastBeep = num;
        this.noise.raceBeep(false);
      }
      if (this.countT <= 0) {
        this.phase = 'go';
        this.noise.raceBeep(true);
      }
    }

    const pProg = this.progressScore(this.playerLap, this.playerGate, playerPos.x, playerPos.z);

    // 2. Racing phase: update player gates, AI rivals, slipstream, and ranking
    if (this.phase === 'go') {
      this.raceTime += dt;

      // Player gate check
      const [gx, gz] = this.worldGates[this.playerGate % n];
      if (Math.hypot(playerPos.x - gx, playerPos.z - gz) < 11.5) {
        this.marks?.puff(2, gx, 2.2, gz, 14, 5.5, 0.05, 0.6);
        this.playerGate = (this.playerGate + 1) % n;
        if (this.playerGate === 1) {
          this.playerLap++;
          if (this.playerLap > this.spec.laps) {
            this.phase = 'done';
            const rank = 1 + this.rivals.filter(r => r.finished).length;
            this.finishRank = rank;
            event = { type: 'finish', rank, time: this.raceTime };
            // Finish-line twin firework cannon burst!
            for (const side of [-6, 6]) {
              this.marks?.puff(6, gx + side, 5.5, gz, 24, 9.5, 0.3, 1.4, 0, 0, Math.random(), 1.6);
            }
            this.noise.firework('burst');
          } else {
            this.noise.combo(3);
            event = { type: 'lap', rank: 1, time: this.raceTime, lap: this.playerLap };
          }
        } else {
          this.noise.ping();
          event = { type: 'gate', rank: 1, time: this.raceTime };
        }
      }

      // Update AI rivals with rubber-banding + corner slow-down + pedestrian safety yield
      let slip = 0;
      const ps = Math.sin(playerYaw), pc = Math.cos(playerYaw);
      for (const r of this.rivals) {
        const [tx0, tz0] = this.worldGates[r.gate % n];
        const [nx0, nz0] = this.worldGates[(r.gate + 1) % n];
        const segYaw = Math.atan2(nx0 - tx0, nz0 - tz0);
        const tx = tx0 + Math.cos(segYaw) * r.lane;
        const tz = tz0 - Math.sin(segYaw) * r.lane;
        const dx = tx - r.v.pos.x, dz = tz - r.v.pos.z, dist = Math.hypot(dx, dz);
        const wantYaw = Math.atan2(dx, dz);
        const turnErr = Math.atan2(Math.sin(wantYaw - r.v.yaw), Math.cos(wantYaw - r.v.yaw));
        r.v.yaw += THREE.MathUtils.clamp(turnErr, -2.8 * dt, 2.8 * dt);

        // Dynamic rubber-banding around player progress
        const rProg = this.progressScore(r.lap, r.gate, r.v.pos.x, r.v.pos.z);
        const gap = rProg - pProg;
        const rubber = THREE.MathUtils.clamp(1 - gap * 0.16, 0.78, 1.24);
        const cornerFactor = 1 - Math.min(0.45, Math.abs(turnErr) * 0.55);
        let targetV = r.finished ? 8 : r.baseSpeed * rubber * cornerFactor;

        // Pedestrian safety yield even for AI racers
        const rs = Math.sin(r.v.yaw), rc = Math.cos(r.v.yaw);
        for (const folk of this.people.list) {
          const fx = folk.pos.x - r.v.pos.x, fz = folk.pos.z - r.v.pos.z;
          const ahead = fx * rs + fz * rc, lat = Math.abs(fx * rc - fz * rs);
          if (ahead > 0 && ahead < 10 && lat < 2.2) { targetV = 0; break; }
        }

        const accel = targetV > r.v.v ? 14 : 24;
        r.v.v += THREE.MathUtils.clamp(targetV - r.v.v, -accel * dt, accel * dt);
        r.v.brake = targetV < r.v.v - 3 ? 1 : 0;
        r.v.pos.x += Math.sin(r.v.yaw) * r.v.v * dt;
        r.v.pos.z += Math.cos(r.v.yaw) * r.v.v * dt;
        r.v.pos.y = Math.max(0.02, this.people.ground(r.v.pos.x, r.v.pos.z, 0.4));
        r.v.roll = (r.v.roll + r.v.v * dt / 0.34) % (Math.PI * 2);

        if (dist < 10.5) {
          r.gate = (r.gate + 1) % n;
          if (r.gate === 1) {
            r.lap++;
            if (r.lap > this.spec.laps) r.finished = true;
          }
        }

        // Slipstream detection when player drafts close behind this rival
        const rx = r.v.pos.x - playerPos.x, rz = r.v.pos.z - playerPos.z;
        const fwd = rx * ps + rz * pc, lat = Math.abs(rx * pc - rz * ps);
        if (playerSpeed > 14 && fwd > 5.5 && fwd < 24 && lat < 3.4) {
          slip = Math.max(slip, 1 - (fwd - 5.5) / 18.5);
        }
      }
      this.slipstream += (slip - this.slipstream) * (1 - Math.exp(-dt * 6));
    }

    // Highlight current gate (bright cyan) and next preview gate (warm gold)
    const nextIdx = (this.playerGate + 1) % n;
    for (let i = 0; i < this.gateMeshes.length; i++) {
      const g = this.gateMeshes[i];
      const isCur = i === this.playerGate % n;
      const isNext = i === nextIdx;
      g.grp.visible = isCur || isNext;
      g.mat.uniforms.uActive.value = isCur ? 1 : 0;
    }

    // Live ranking (1st..4th)
    let rank = this.phase === 'done' ? this.finishRank : 1;
    if (this.phase !== 'done') {
      for (const r of this.rivals) {
        if (r.finished || this.progressScore(r.lap, r.gate, r.v.pos.x, r.v.pos.z) > pProg) rank++;
      }
    }

    const curGate = this.worldGates[this.playerGate % n];
    return {
      status: {
        active: this.active,
        spec: this.spec,
        phase: this.phase,
        countNum: Math.max(0, Math.ceil(this.countT)),
        lap: Math.min(this.playerLap, this.spec.laps),
        laps: this.spec.laps,
        gate: this.playerGate,
        gates: n,
        rank,
        total: this.rivals.length + 1,
        time: this.raceTime,
        slipstream: this.slipstream,
        nextGate: curGate ? [curGate[0], curGate[1]] : null,
        rivals: this.rivals.map(r => ({ x: r.v.pos.x, z: r.v.pos.z })),
      },
      event,
      countdownHold: this.phase === 'count',
    };
  }
}

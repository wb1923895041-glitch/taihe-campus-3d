import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { Drive } from './drive';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { GROUP, type Physics } from './physics';

/* Project GTA Pillar 3:
   - 44 Chain-Reaction Festive Fireworks Barrels (red/gold pressurized drums that detonate in 0.16s staggered chain reactions,
     launching cars, crates & fireworks sparks while never harming pedestrians!)
   - Vehicle-Mounted Countermeasures while driving (Q / LMB to fire, RMB to cycle):
     1. Foam Oil Slick (spins out pursuing patrol interceptors 360 deg)
     2. Bouncy Bumper Mine (launches trailing interceptors / loose props sky-high)
     3. Roof 3-Burst Fireworks Salvo (forward impact rockets that detonate barrels & scatter roadblocks) */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; void main(){ vL = position; mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M * instanceMatrix;
  #endif
  vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export type CarToolId = 'oil' | 'mine' | 'salvo';
export const CAR_TOOLS: { id: CarToolId; name: string; icon: string; desc: string; cd: number }[] = [
  { id: 'oil', name: '泡沫油膜', icon: '🫧', desc: '车尾喷洒滑溜油膜，让追击拦截车原地 360° 甩尾失控', cd: 2.2 },
  { id: 'mine', name: '弹力防撞雷', icon: '🏀', desc: '车尾投放巨型弹力雷，将追兵拦截车或路障弹飞 8 米高空', cd: 2.6 },
  { id: 'salvo', name: '车顶烟花弹', icon: '🎆', desc: '向前连射 3 枚冲击礼花弹，远程引爆油桶与轰飞路障', cd: 1.8 },
];

type Barrel = {
  home: THREE.Vector3;
  body: RigidBody | null;
  state: 'ready' | 'fuse' | 'blown';
  fuseT: number;
  respawnT: number;
  hue: number;
};

type Slick = { mesh: THREE.Mesh; x: number; y: number; z: number; age: number; life: number };
type Mine = { mesh: THREE.Mesh; x: number; y: number; z: number; age: number; life: number; armed: boolean };
type Rocket = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; age: number; hue: number };

const BARREL_CLUSTERS: [sx: number, sy: number, rows: number, cols: number, gap: number][] = [
  // Right outside the west gate plaza — visible within 3 seconds of spawning!
  [44, 331, 2, 3, 1.1],
  // West gate demolition lot & beside Mega Tower / Mega Domino
  [-14, 336, 2, 4, 1.15],
  [-30, 326, 2, 3, 1.2],
  [-24, 355, 2, 3, 1.15],
  // Guotai Rd stunt bays
  [26, 305, 1, 4, 1.25],
  [26, 405, 1, 4, 1.25],
  // North Sports Field stunt park & bowling lane approaches
  [342, 108, 2, 4, 1.2],
  [355, 72, 2, 3, 1.2],
  [335, 58, 2, 3, 1.2],
];

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const BARREL_R = 0.34, BARREL_H = 0.96;

export type ChaosStepResult = {
  blasts: number;
  blastPos: THREE.Vector3 | null;
  spunCars: number;
  mineHits: number;
  shake: number;
};

export class ChaosSystem {
  readonly group = new THREE.Group();
  carTool: CarToolId = 'oil';
  private barrels: Barrel[] = [];
  private barrelMesh!: THREE.InstancedMesh;
  private slicks: Slick[] = [];
  private mines: Mine[] = [];
  private rockets: Rocket[] = [];
  private toolCd = 0;
  private active = false;
  private slickMat!: THREE.ShaderMaterial;
  private mineMat!: THREE.ShaderMaterial;
  private rocketMat!: THREE.ShaderMaterial;
  /** extra physics bodies (e.g., interceptors, sandbox pieces, roadblocks) affected by blasts */
  extraBodies: () => RigidBody[] = () => [];

  constructor(
    private live: LivePass,
    private ph: Physics,
    private marks: Marks,
    private noise: Noises,
  ) {
    this.buildBarrels();
    this.buildToolMaterials();
    this.group.visible = false;
    live.scene.add(this.group);
    live.casters.push(this.barrelMesh);
  }

  show(on: boolean) {
    this.active = on;
    this.group.visible = on;
    if (!on) this.clearDynamic();
  }

  private buildBarrels() {
    let idx = 0;
    for (const [sx, sy, rows, cols, gap] of BARREL_CLUSTERS) {
      const cx = wx(sx), cz = wz(sy);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = cx + (c - (cols - 1) / 2) * gap;
          const z = cz + (r - (rows - 1) / 2) * gap;
          const y = this.ph.floor(x, z);
          this.barrels.push({
            home: new THREE.Vector3(x, y, z),
            body: null,
            state: 'ready',
            fuseT: 0,
            respawnT: 0,
            hue: (idx++ * 0.17) % 1,
          });
        }
      }
    }

    const geo = new THREE.CylinderGeometry(BARREL_R, BARREL_R, BARREL_H, 16);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW, vL;
        void main(){
          float g = hidden(0.03); if (g <= 0.01) discard;
          // Bold red-and-gold pressurized fireworks drum with glowing hazard ring
          float band = step(0.14, abs(vL.y)) * step(abs(vL.y), 0.30);
          float rim = step(0.41, abs(vL.y));
          float pulse = 0.7 + 0.3 * sin(time * 5.2 + vW.x * 0.5);
          vec3 red = vec3(0.82, 0.11, 0.09);
          vec3 gold = vec3(1.15, 0.82, 0.14) * pulse;
          vec3 dark = vec3(0.14, 0.15, 0.18);
          vec3 alb = rim > 0.5 ? dark : band > 0.5 ? gold : red;
          vec3 n = normalize(vN);
          float nl = max(dot(n, dir), 0.0);
          vec3 lit = alb * (skyC * 0.65 + sunC * nl * 0.9) + gold * band * 0.28;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });

    this.barrelMesh = new THREE.InstancedMesh(geo, mat, this.barrels.length);
    this.barrelMesh.frustumCulled = false;
    this.syncStaticMatrices();
    this.group.add(this.barrelMesh);
  }

  private syncStaticMatrices() {
    this.barrels.forEach((b, i) => {
      if (b.state === 'blown') {
        this.barrelMesh.setMatrixAt(i, HIDE);
      } else if (!b.body) {
        this.barrelMesh.setMatrixAt(i, _m.makeTranslation(b.home.x, b.home.y + BARREL_H / 2, b.home.z));
      }
    });
    this.barrelMesh.instanceMatrix.needsUpdate = true;
  }

  private buildToolMaterials() {
    this.slickMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: 'varying vec2 q; void main(){ q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIVE_LIGHT} varying vec2 q;
        vec3 hueRgb(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float r = length(q);
          float edge = smoothstep(1.0, 0.58, r + 0.12 * sin(atan(q.y, q.x) * 6.0 + time * 2.0));
          if (edge < 0.02) discard;
          vec3 sheen = mix(vec3(0.12, 0.14, 0.22), hueRgb(fract(r * 1.3 + time * 0.25)) * 1.4, 0.45);
          float a = edge * 0.82 * g;
          gl_FragColor = vec4(film(sheen) * a, a);
        }`,
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mineMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float blink = 0.55 + 0.45 * sin(time * 12.0);
          vec3 c = vL.y > 0.08 ? vec3(0.25, 1.8, 2.8) * blink : vec3(0.18, 0.22, 0.28);
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      ...BLEND,
    });
    this.rocketMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} void main(){ float g = hidden(0.04); if (g <= 0.01) discard; gl_FragColor = vec4(film(vec3(2.8, 1.4, 0.35)) * g, g); }`,
      ...BLEND,
    });
  }

  /** Spawn extra temporary barrels around (cx, cz) for Frenzy events */
  spawnTemporaryCluster(cx: number, cz: number) {
    // Re-arm any blown barrels nearby immediately
    for (const b of this.barrels) {
      if (b.state === 'blown' && Math.hypot(b.home.x - cx, b.home.z - cz) < 85) {
        b.state = 'ready';
        b.respawnT = 0;
        b.fuseT = 0;
      }
    }
    this.syncStaticMatrices();
  }

  cycleCarTool(): { id: CarToolId; name: string; icon: string; desc: string } {
    const idx = CAR_TOOLS.findIndex(t => t.id === this.carTool);
    const next = CAR_TOOLS[(idx + 1) % CAR_TOOLS.length];
    this.carTool = next.id;
    return next;
  }

  /** Trigger active vehicle countermeasure while driving */
  fireCarTool(ride: Drive): { fired: boolean; note: string; shake: number } {
    if (this.toolCd > 0) return { fired: false, note: '', shake: 0 };
    const spec = CAR_TOOLS.find(t => t.id === this.carTool)!;
    this.toolCd = spec.cd;
    const b = ride.body;
    const sx = Math.sin(b.yaw), sz = Math.cos(b.yaw);
    const rearX = b.pos.x - sx * (ride.half + 1.5);
    const rearZ = b.pos.z - sz * (ride.half + 1.5);
    const rearY = this.ph.floor(rearX, rearZ);

    if (this.carTool === 'oil') {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6).rotateX(-Math.PI / 2), this.slickMat);
      mesh.position.set(rearX, rearY + 0.05, rearZ);
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.slicks.push({ mesh, x: rearX, y: rearY, z: rearZ, age: 0, life: 14 });
      this.marks.puff(0, rearX, rearY + 0.25, rearZ, 12, 2.4, 0.35, 0.7);
      this.noise.splat();
      return { fired: true, note: '🫧 已喷洒泡沫滑溜油膜！', shake: 0.12 };
    }

    if (this.carTool === 'mine') {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.24, 18), this.mineMat);
      mesh.position.set(rearX, rearY + 0.13, rearZ);
      this.group.add(mesh);
      this.mines.push({ mesh, x: rearX, y: rearY, z: rearZ, age: 0, life: 18, armed: false });
      this.noise.ping();
      return { fired: true, note: '🏀 已投放巨型弹力防撞雷！', shake: 0.16 };
    }

    // Salvo: 3 forward festive impact rockets from roof!
    for (let i = -1; i <= 1; i++) {
      const sideX = sz * i * 0.45, sideZ = -sx * i * 0.45;
      const spread = i * 0.07;
      const dx = Math.sin(b.yaw + spread), dz = Math.cos(b.yaw + spread);
      const pos = new THREE.Vector3(b.pos.x + sx * (ride.half + 0.8) + sideX, b.pos.y + 1.55, b.pos.z + sz * (ride.half + 0.8) + sideZ);
      const vel = new THREE.Vector3(dx * (44 + Math.max(0, ride.v)), 3.2, dz * (44 + Math.max(0, ride.v)));
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), this.rocketMat);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.rockets.push({ mesh, pos, vel, age: 0, hue: Math.random() });
    }
    this.noise.firework('launch');
    return { fired: true, note: '🎆 车顶三连冲击烟花弹齐射！', shake: 0.32 };
  }

  /** Trigger barrel ignition near an impact or gadget blast (returns count ignited) */
  igniteNear(x: number, y: number, z: number, radius: number, immediate = false): number {
    let count = 0;
    for (const b of this.barrels) {
      if (b.state !== 'ready') continue;
      const p = b.body ? b.body.translation() : b.home;
      if (Math.hypot(p.x - x, p.z - z) > radius || Math.abs(p.y - y) > radius + 2) continue;
      b.state = 'fuse';
      b.fuseT = immediate ? 0.01 : 0.1 + Math.random() * 0.12;
      count++;
    }
    return count;
  }

  /** Detonate a barrel immediately: radial impulse, festive fireworks burst, stagger-ignite neighbors! */
  private detonate(b: Barrel, idx: number, result: ChaosStepResult) {
    const p = b.body ? b.body.translation() : b.home;
    const bx = p.x, by = p.y + 0.5, bz = p.z;
    if (b.body) {
      this.ph.world.removeRigidBody(b.body);
      b.body = null;
    }
    b.state = 'blown';
    b.respawnT = 28;
    this.barrelMesh.setMatrixAt(idx, HIDE);
    this.barrelMesh.instanceMatrix.needsUpdate = true;

    // Physical radial shockwave (pedestrians are NEVER touched by Physics.blast!)
    this.ph.blast(bx, by, bz, 12.5, 420, 0.72, this.extraBodies());
    // Festive fireworks + flame + smoke spectacle
    this.marks.puff(5, bx, by, bz, 18, 7.5, 0.65, 0.65, 0, 0, 0, 3.2);
    this.marks.puff(6, bx, by + 0.8, bz, 28, 11.5, 0.36, 1.35, 0, 0, b.hue, 5.5);
    this.marks.puff(0, bx, by + 0.4, bz, 14, 4.2, 0.85, 1.8, 0, 0, 0, 2.2);
    this.noise.firework('burst');
    this.noise.crash('metal', 0.85);

    // Chain-reaction: ignite neighboring barrels within 6.2m with 0.14-0.22s staggered fuse!
    for (const other of this.barrels) {
      if (other.state !== 'ready') continue;
      const op = other.body ? other.body.translation() : other.home;
      const d = Math.hypot(op.x - bx, op.z - bz);
      if (d < 6.4) {
        other.state = 'fuse';
        other.fuseT = 0.12 + (d / 6.4) * 0.14;
      }
    }

    result.blasts++;
    result.blastPos = new THREE.Vector3(bx, by, bz);
    result.shake = Math.max(result.shake, 0.62);
  }

  getBodies(): RigidBody[] {
    const out: RigidBody[] = [];
    for (const b of this.barrels) if (b.body) out.push(b.body);
    return out;
  }

  tidy() {
    this.clearDynamic();
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (b.body) { this.ph.world.removeRigidBody(b.body); b.body = null; }
      b.state = 'ready';
      b.fuseT = 0;
      b.respawnT = 0;
    }
    this.syncStaticMatrices();
  }

  private clearDynamic() {
    for (const s of this.slicks) this.group.remove(s.mesh);
    for (const m of this.mines) this.group.remove(m.mesh);
    for (const r of this.rockets) this.group.remove(r.mesh);
    this.slicks.length = 0;
    this.mines.length = 0;
    this.rockets.length = 0;
  }

  update(
    dt: number,
    px: number,
    pz: number,
    drive: Drive | null,
    spinInterceptors: (x: number, z: number, r: number) => number,
    interceptorBodies: RigidBody[],
  ): ChaosStepResult {
    const res: ChaosStepResult = { blasts: 0, blastPos: null, spunCars: 0, mineHits: 0, shake: 0 };
    if (!this.active) return res;
    if (this.toolCd > 0) this.toolCd = Math.max(0, this.toolCd - dt);

    // 1. Stream Rapier rigid bodies for nearby barrels + check impacts & chain fuses
    let matDirty = false;
    const carSpd = drive ? Math.abs(drive.v) : 0;
    const E = this.ph.E;
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (b.state === 'blown') {
        b.respawnT -= dt;
        if (b.respawnT <= 0 && Math.hypot(b.home.x - px, b.home.z - pz) > 22) {
          b.state = 'ready';
          this.barrelMesh.setMatrixAt(i, _m.makeTranslation(b.home.x, b.home.y + BARREL_H / 2, b.home.z));
          matDirty = true;
        }
        continue;
      }

      const d = Math.hypot(b.home.x - px, b.home.z - pz);
      if (!b.body && d < 58 && this.ph.laid(b.home.x, b.home.z)) {
        const rb = this.ph.world.createRigidBody(
          E.RigidBodyDesc.dynamic()
            .setTranslation(b.home.x, b.home.y + BARREL_H / 2 + 0.01, b.home.z)
            .setLinearDamping(0.25)
            .setAngularDamping(0.6),
        );
        this.ph.world.createCollider(
          E.ColliderDesc.cylinder(BARREL_H / 2, BARREL_R)
            .setMass(28)
            .setFriction(0.6)
            .setRestitution(0.25)
            .setCollisionGroups(GROUP.junk),
          rb,
        );
        rb.sleep();
        b.body = rb;
      } else if (b.body && d > 82 && b.state === 'ready') {
        this.ph.world.removeRigidBody(b.body);
        b.body = null;
      }

      if (b.body) {
        const p = b.body.translation(), r = b.body.rotation(), lv = b.body.linvel();
        if (!b.body.isSleeping()) {
          this.barrelMesh.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q.set(r.x, r.y, r.z, r.w), _s));
          matDirty = true;
        }
        const spd = Math.hypot(lv.x, lv.y, lv.z);
        // Hit hard by a car, loose rocket-car, bouncy ball, or air cannon!
        if (b.state === 'ready' && (spd > 4.2 || (drive && carSpd > 8 && Math.hypot(p.x - drive.body.pos.x, p.z - drive.body.pos.z) < drive.half + 1.05))) {
          b.state = 'fuse';
          b.fuseT = 0.04;
        }
      }

      if (b.state === 'fuse') {
        b.fuseT -= dt;
        const p = b.body ? b.body.translation() : b.home;
        if (Math.random() < dt * 24) this.marks.puff(2, p.x, p.y + 0.5, p.z, 2, 3.2, 0.14, 0.22);
        if (b.fuseT <= 0) this.detonate(b, i, res);
      }
    }
    if (matDirty) this.barrelMesh.instanceMatrix.needsUpdate = true;

    // 2. Step Foam Oil Slicks
    for (let i = this.slicks.length - 1; i >= 0; i--) {
      const s = this.slicks[i];
      s.age += dt;
      if (s.age > 0.35) {
        const spun = spinInterceptors(s.x, s.z, 3.6);
        if (spun > 0) {
          res.spunCars += spun;
          s.age = s.life; // consumed in glorious foam splash
          this.marks.puff(6, s.x, s.y + 0.4, s.z, 18, 5.5, 0.3, 0.9, 0, 0, 0.52, 2.5);
          this.noise.pop();
        }
      }
      if (s.age >= s.life) {
        this.group.remove(s.mesh);
        this.slicks.splice(i, 1);
      }
    }

    // 3. Step Bouncy Bumper Mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.age += dt;
      if (m.age > 0.55) m.armed = true;
      let triggered = false;
      if (m.armed) {
        for (const body of interceptorBodies) {
          const p = body.translation();
          if (Math.hypot(p.x - m.x, p.z - m.z) < 3.4 && Math.abs(p.y - m.y) < 2.2) {
            body.wakeUp();
            const lv = body.linvel();
            body.setLinvel({ x: lv.x * 0.4, y: 12.5, z: lv.z * 0.4 }, true);
            body.setAngvel({ x: (Math.random() - 0.5) * 4.5, y: 5.5, z: (Math.random() - 0.5) * 4.5 }, true);
            this.marks.puff(6, m.x, m.y + 0.5, m.z, 22, 8.5, 0.35, 1.0, 0, 0, 0.58, 4.5);
            this.noise.boing();
            this.noise.crash('metal', 0.7);
            res.mineHits++;
            res.shake = Math.max(res.shake, 0.42);
            triggered = true;
            break;
          }
        }
      }
      if (triggered || m.age >= m.life) {
        this.group.remove(m.mesh);
        this.mines.splice(i, 1);
      }
    }

    // 4. Step Roof Fireworks Salvo Rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;
      r.vel.y -= 7.2 * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      if (Math.random() < dt * 45) this.marks.puff(5, r.pos.x, r.pos.y, r.pos.z, 1, 1.0, 0.22, 0.22);

      const floorY = this.ph.floor(r.pos.x, r.pos.z);
      let hit = r.pos.y <= floorY + 0.25 || r.age > 2.4;
      if (!hit) {
        for (const body of interceptorBodies) {
          const bp = body.translation();
          if (Math.hypot(bp.x - r.pos.x, bp.z - r.pos.z) < 2.5 && Math.abs(bp.y + 0.8 - r.pos.y) < 1.8) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        for (const b of this.barrels) {
          if (b.state !== 'ready') continue;
          const bp = b.body ? b.body.translation() : b.home;
          if (Math.hypot(bp.x - r.pos.x, bp.z - r.pos.z) < 1.6 && Math.abs(bp.y + 0.5 - r.pos.y) < 1.4) {
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        this.ph.blast(r.pos.x, r.pos.y, r.pos.z, 8.5, 310, 0.65, this.extraBodies());
        this.igniteNear(r.pos.x, r.pos.y, r.pos.z, 5.2, true);
        this.marks.puff(6, r.pos.x, r.pos.y + 0.4, r.pos.z, 24, 9.5, 0.34, 1.15, 0, 0, r.hue, 4.2);
        this.noise.firework('burst');
        res.shake = Math.max(res.shake, 0.32);
        this.group.remove(r.mesh);
        this.rockets.splice(i, 1);
      }
    }

    return res;
  }
}

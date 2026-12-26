import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Levels } from '../core/levels';
import type { People } from '../world/people';
import type { Drive } from './drive';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { GROUP, type Physics } from './physics';
import type { Sandbox } from './sandbox';
import type { Wreck } from './wreck';

/* GTA-style non-violent physics gadget wheel (6 slots).
   All gadgets interact physically with vehicles, props, and sandbox structures while strictly respecting campus pedestrian safety. */

export type GadgetId = 'none' | 'cannon' | 'bouncy' | 'paint' | 'pad' | 'firework' | 'gravity';
export type GadgetSpec = { id: GadgetId; key: string; name: string; icon: string; desc: string; cd: number };
export const GADGETS: GadgetSpec[] = [
  { id: 'none', key: '1', name: '徒手', icon: '✋', desc: '自由漫步与驾驶', cd: 0 },
  { id: 'cannon', key: '2', name: '空气炮', icon: '💨', desc: '强劲气浪掀翻杂物与车辆', cd: 0.75 },
  { id: 'bouncy', key: '3', name: '弹力球', icon: '🔮', desc: '高弹性物理能量球撞击场景', cd: 0.32 },
  { id: 'paint', key: '4', name: '彩绘球', icon: '🎨', desc: '抛掷颜料水球/雪球留痕', cd: 0.28 },
  { id: 'pad', key: '5', name: '弹射板', icon: '⚡', desc: '地面放置强力弹簧跳板（人车皆可）', cd: 0.6 },
  { id: 'firework', key: '6', name: '烟花筒', icon: '🎆', desc: '发射绚丽高空礼花弹', cd: 0.55 },
  { id: 'gravity', key: '7', name: '引力枪', icon: '🧲', desc: '隔空吸起停放车辆或巨块并电磁抛射', cd: 0.25 },
];

const BLEND = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

type Ring = { mesh: THREE.Mesh; dir: THREE.Vector3; age: number; life: number };
type Ball = { body: RigidBody; mesh: THREE.Mesh; prevV: THREE.Vector3; age: number; hue: number };
type Paint = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; hue: number; snow: boolean; age: number };
type Pad = { mesh: THREE.Mesh; pos: THREE.Vector3; cd: number };
type Rocket = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; age: number; fuse: number; hue: number; trail: number };

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _upY = new THREE.Vector3(0, 1, 0);
const ARC_DOTS = 14;

export class Gadgets {
  active: GadgetId = 'none';
  /** upgrade levels from Campus Phone */
  cannonLv = 0;
  padLv = 0;
  /** optional extra dynamic bodies (e.g. 4-5 star roadblocks) */
  extraBodies: () => RigidBody[] = () => [];
  private group = new THREE.Group();
  private rings: Ring[] = [];
  private balls: Ball[] = [];
  private paints: Paint[] = [];
  private pads: Pad[] = [];
  private rockets: Rocket[] = [];
  private held: RigidBody | null = null;
  private holdDist = 7.2;
  private beamMesh!: THREE.Mesh;
  private cd = 0;
  private hueSeq = 0;
  private ballGeo = new THREE.SphereGeometry(0.24, 16, 12);
  private paintGeo = new THREE.SphereGeometry(0.14, 12, 10);
  private rocketGeo = new THREE.ConeGeometry(0.08, 0.42, 8);
  private ringGeo = new THREE.TorusGeometry(0.65, 0.09, 10, 28);
  private padGeo = new THREE.CylinderGeometry(1.15, 1.28, 0.14, 24);
  private aimDots: THREE.InstancedMesh;
  private aimRing: THREE.Mesh;
  private glowMat: (color: string, alpha?: number) => THREE.ShaderMaterial;

  constructor(
    private live: LivePass,
    private ph: Physics,
    private wreck: Wreck,
    private sandbox: Sandbox,
    private people: People,
    private levels: Levels,
    private marks: Marks,
    private noise: Noises,
  ) {
    this.glowMat = (color: string, alpha = 0.92) => new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms, tint: { value: new THREE.Color(color) }, op: { value: alpha } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform vec3 tint; uniform float op; varying vec3 vN, vW, vL; varying vec2 vUv;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN), ray = normalize(vW - eye);
          float rim = pow(1.0 - abs(dot(n, ray)), 1.6);
          vec3 c = tint * (1.2 + rim * 1.8);
          float a = op * g;
          gl_FragColor = vec4(film(c) * a, a);
        }`,
      ...BLEND,
    });
    // 3D dotted trajectory preview for bouncy ball & paint balloon
    const dotVert = /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
    const dotMat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms },
      vertexShader: dotVert,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vW; void main(){ float g = hidden(0.06); if (g <= 0.01) discard; float a = 0.72 * g; gl_FragColor = vec4(vec3(0.45, 0.92, 1.0) * a, a); }`,
      ...BLEND,
    });
    this.aimDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), dotMat, ARC_DOTS);
    this.aimDots.frustumCulled = false; this.aimDots.renderOrder = 4; this.aimDots.visible = false;
    // Ground placement ring preview for jump pad & landing marker
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW, vL; varying vec2 vUv;
        void main(){
          float g = hidden(0.08); if (g <= 0.01) discard;
          float r = length(vL.xz);
          float ring = smoothstep(0.68, 0.85, r) * smoothstep(1.0, 0.94, r);
          float pulse = 0.55 + 0.45 * sin(time * 6.0);
          float a = (ring * 0.85 + 0.14 * step(r, 0.85)) * pulse * g;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.32, 0.95, 1.0) * a, a);
        }`,
      ...BLEND,
    });
    this.aimRing = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ringMat);
    this.aimRing.renderOrder = 4; this.aimRing.visible = false;
    // 3D glowing cyan-violet tractor beam for Slot 7 Gravity Gun
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.06); if (g <= 0.01) discard;
          float wave = 0.55 + 0.45 * sin(vUv.y * 28.0 - time * 14.0);
          float core = smoothstep(0.5, 0.0, abs(vUv.x - 0.5));
          vec3 col = mix(vec3(0.55, 0.25, 1.35), vec3(0.22, 0.96, 1.45), wave) * (0.8 + core * 1.1);
          float a = (0.35 + core * 0.55) * g;
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      ...BLEND,
    });
    const beamGeo = new THREE.CylinderGeometry(0.11, 0.22, 1, 10, 1, true);
    beamGeo.translate(0, 0.5, 0);
    this.beamMesh = new THREE.Mesh(beamGeo, beamMat);
    this.beamMesh.renderOrder = 5; this.beamMesh.visible = false;
    this.group.add(this.aimDots, this.aimRing, this.beamMesh);
    live.scene.add(this.group);
  }

  get isHolding() { return !!(this.held && this.held.isValid() && this.held.isEnabled()); }
  adjustHoldDist(delta: number) { this.holdDist = THREE.MathUtils.clamp(this.holdDist + delta, 4.2, 16.5); }

  private pickGravityTarget(origin: THREE.Vector3, dir: THREE.Vector3): RigidBody | null {
    let best: RigidBody | null = null, bestScore = 1e9;
    const scan = (list: RigidBody[]) => {
      for (const b of list) {
        if (!b.isEnabled()) continue;
        const p = b.translation();
        const dx = p.x - origin.x, dy = p.y - origin.y, dz = p.z - origin.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.2 || dist > 26) continue;
        const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
        if (dot < 0.72) continue;
        const score = dist * (1.35 - dot);
        if (score < bestScore) { bestScore = score; best = b; }
      }
    };
    scan(this.sandbox.getBodies());
    scan(this.extraBodies());
    scan(this.ph.getLooseBodies());
    for (const ball of this.balls) scan([ball.body]);
    return best;
  }

  /** live 3D aiming arc (paint/bouncy), placement ring (pad), or Gravity Beam target lock & levitation */
  aimPreview(origin: THREE.Vector3, dir: THREE.Vector3, show: boolean) {
    if (this.held) {
      if (!show || this.active !== 'gravity' || !this.held.isValid() || !this.held.isEnabled()) {
        this.releaseGravity();
      } else {
        const p = this.held.translation();
        const tx = origin.x + dir.x * this.holdDist;
        const tz = origin.z + dir.z * this.holdDist;
        const ty = Math.max(this.ph.floor(tx, tz) + 1.2, origin.y + dir.y * this.holdDist + 0.6);
        this.held.wakeUp();
        const vx = THREE.MathUtils.clamp((tx - p.x) * 8.5, -24, 24);
        const vy = THREE.MathUtils.clamp((ty - p.y) * 8.5, -24, 24);
        const vz = THREE.MathUtils.clamp((tz - p.z) * 8.5, -24, 24);
        this.held.setLinvel({ x: vx, y: vy, z: vz }, true);
        const av = this.held.angvel();
        this.held.setAngvel({ x: av.x * 0.85, y: av.y * 0.85 + 0.08, z: av.z * 0.85 }, true);
        // Stretch glowing beam from player hand to held rigid body
        const start = _v.copy(origin).addScaledVector(dir, 0.75);
        const diff = _n.set(p.x - start.x, p.y - start.y, p.z - start.z);
        const len = Math.max(0.4, diff.length());
        this.beamMesh.position.copy(start);
        this.beamMesh.quaternion.setFromUnitVectors(_upY, diff.normalize());
        this.beamMesh.scale.set(1, len, 1);
        this.beamMesh.visible = true;
      }
    } else {
      this.beamMesh.visible = false;
    }

    if (show && this.active === 'gravity' && !this.held) {
      this.aimDots.visible = false;
      const cand = this.pickGravityTarget(origin, dir);
      if (cand) {
        const p = cand.translation();
        this.aimRing.position.set(p.x, Math.max(this.ph.floor(p.x, p.z) + 0.08, p.y - 0.5), p.z);
        this.aimRing.scale.set(1.45, 1, 1.45);
        this.aimRing.visible = true;
      } else {
        this.aimRing.visible = false;
      }
      return;
    }

    if (!show || (this.active !== 'paint' && this.active !== 'bouncy' && this.active !== 'pad')) {
      this.aimDots.visible = this.aimRing.visible = false;
      return;
    }
    if (this.active === 'pad') {
      this.aimDots.visible = false;
      const px = origin.x + dir.x * 2.5, pz = origin.z + dir.z * 2.5, py = this.ph.floor(px, pz) + 0.06;
      this.aimRing.position.set(px, py, pz);
      this.aimRing.scale.set(1.25, 1, 1.25);
      this.aimRing.visible = true;
      return;
    }
    const paint = this.active === 'paint';
    const spd = paint ? 22 : 26, lift = paint ? 4.2 : 2.5, grav = paint ? 14.5 : 9.81;
    const x = origin.x + dir.x * 0.7, y = origin.y + dir.y * 0.7, z = origin.z + dir.z * 0.7;
    const vx = dir.x * spd, vy0 = dir.y * spd + lift, vz = dir.z * spd;
    let count = 0, landX = x, landY = y, landZ = z, landed = false;
    for (let i = 1; i <= ARC_DOTS; i++) {
      const t = i * 0.095;
      const px = x + vx * t, py = y + vy0 * t - 0.5 * grav * t * t, pz = z + vz * t;
      const fy = this.ph.floor(px, pz);
      if (py <= fy + 0.08) { landX = px; landY = fy + 0.06; landZ = pz; landed = true; break; }
      const sc = 1.15 - i * 0.04;
      _m.compose(_v.set(px, py, pz), _q, _s.set(sc, sc, sc));
      this.aimDots.setMatrixAt(count++, _m);
    }
    this.aimDots.count = count;
    this.aimDots.visible = count > 0;
    if (count > 0) this.aimDots.instanceMatrix.needsUpdate = true;
    this.aimRing.visible = landed;
    if (landed) { this.aimRing.position.set(landX, landY, landZ); this.aimRing.scale.set(0.65, 1, 0.65); }
  }

  releaseGravity() {
    this.held = null;
    this.beamMesh.visible = false;
  }

  show(on: boolean) { this.group.visible = on; if (!on) this.releaseGravity(); }

  select(id: GadgetId) { if (id !== 'gravity') this.releaseGravity(); this.active = id; }
  cycle(dir: number) {
    const i = GADGETS.findIndex(g => g.id === this.active);
    this.active = GADGETS[(i + dir + GADGETS.length) % GADGETS.length].id;
    if (this.active !== 'gravity') this.releaseGravity();
    return this.active;
  }

  /** trigger currently equipped gadget from origin along unit dir; returns camera kick (0..1) and whether it fired */
  fire(origin: THREE.Vector3, dir: THREE.Vector3, winter: boolean): { fired: boolean; kick: number; note?: string } {
    if (this.active === 'none' || this.cd > 0) return { fired: false, kick: 0 };
    const spec = GADGETS.find(g => g.id === this.active)!;
    this.cd = spec.cd;

    if (this.active === 'cannon') {
      const blastAt = origin.clone().addScaledVector(dir, 4.4);
      const rad = 13.5 + this.cannonLv * 5, str = 115 * (1 + this.cannonLv * 0.4);
      this.wreck.blast(blastAt.x, blastAt.y, blastAt.z, rad, str, [...this.sandbox.getBodies(), ...this.extraBodies()]);
      // Gently startle nearby pedestrians aside without touching them
      const yaw = Math.atan2(dir.x, dir.z);
      const room = (x: number, z: number) => this.levels.free(x, this.levels.ground(x, z, 0), z, 0.25);
      for (const q of this.people.list) {
        const dx = q.pos.x - blastAt.x, dz = q.pos.z - blastAt.z, d = Math.hypot(dx, dz);
        if (d < 8.5) {
          const side = Math.sign(dx * Math.cos(yaw) - dz * Math.sin(yaw)) || 1;
          this.people.startle(q, side, yaw, room);
        }
      }
      // Expanding shockwave ring mesh
      const mat = this.glowMat('#66e8ff', 0.78);
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.position.copy(origin).addScaledVector(dir, 0.9);
      mesh.lookAt(mesh.position.clone().add(dir));
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.rings.push({ mesh, dir: dir.clone(), age: 0, life: 0.42 });
      this.marks.puff(1, blastAt.x, Math.max(0.2, this.ph.floor(blastAt.x, blastAt.z) + 0.3), blastAt.z, 14, 4.2, 0.6, 1.3, dir.x * 5, dir.z * 5);
      this.noise.cannon();
      return { fired: true, kick: 0.9 };
    }

    if (this.active === 'bouncy') {
      while (this.balls.length >= 12) this.dropBall(this.balls[0]);
      const hue = (this.hueSeq++ * 0.27) % 1;
      const col = new THREE.Color().setHSL(hue, 0.92, 0.58);
      const mesh = new THREE.Mesh(this.ballGeo, this.glowMat('#' + col.getHexString(), 0.95));
      const p = origin.clone().addScaledVector(dir, 0.9);
      mesh.position.copy(p);
      this.group.add(mesh);
      const E = this.ph.E;
      const body = this.ph.world.createRigidBody(
        E.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setLinvel(dir.x * 26, dir.y * 26 + 2.5, dir.z * 26)
          .setCcdEnabled(true)
          .setLinearDamping(0.03)
      );
      this.ph.world.createCollider(
        E.ColliderDesc.ball(0.24)
          .setMass(4.5)
          .setRestitution(0.94)
          .setRestitutionCombineRule(E.CoefficientCombineRule.Max)
          .setFriction(0.25)
          .setCollisionGroups(GROUP.toy),
        body
      );
      this.balls.push({ body, mesh, prevV: new THREE.Vector3(dir.x * 26, dir.y * 26 + 2.5, dir.z * 26), age: 0, hue });
      this.noise.boing();
      return { fired: true, kick: 0.35 };
    }

    if (this.active === 'paint') {
      const hue = (this.hueSeq++ * 0.19 + 0.07) % 1;
      const col = winter ? new THREE.Color('#eef6ff') : new THREE.Color().setHSL(hue, 0.95, 0.55);
      const mesh = new THREE.Mesh(this.paintGeo, this.glowMat('#' + col.getHexString(), 0.96));
      const pos = origin.clone().addScaledVector(dir, 0.7);
      const vel = dir.clone().multiplyScalar(22).add(new THREE.Vector3(0, 4.2, 0));
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.paints.push({ mesh, pos, vel, hue: winter ? 0.56 : hue, snow: winter, age: 0 });
      this.noise.ping();
      return { fired: true, kick: 0.2 };
    }

    if (this.active === 'pad') {
      while (this.pads.length >= 3) {
        const old = this.pads.shift()!;
        this.group.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
      const px = origin.x + dir.x * 2.5, pz = origin.z + dir.z * 2.5;
      const py = this.ph.floor(px, pz) + 0.07;
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...this.live.uniforms },
        vertexShader: VERT,
        fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW, vL; varying vec2 vUv;
          void main(){
            float g = hidden(0.05); if (g <= 0.01) discard;
            float r = length(vL.xz) / 1.25;
            float pulse = 0.5 + 0.5 * sin(time * 5.0 - r * 10.0);
            vec3 c = mix(vec3(0.08, 0.65, 0.95), vec3(1.15, 0.85, 0.12), smoothstep(0.6, 0.95, r) + pulse * 0.35);
            if (r < 0.35) c = vec3(1.2, 1.0, 0.45);
            float a = 0.92 * g;
            gl_FragColor = vec4(film(c) * a, a);
          }`,
        ...BLEND,
      });
      const mesh = new THREE.Mesh(this.padGeo, mat);
      mesh.position.set(px, py, pz);
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.pads.push({ mesh, pos: new THREE.Vector3(px, py, pz), cd: 0.35 });
      this.marks.puff(2, px, py + 0.15, pz, 10, 2.5, 0.02, 0.45);
      this.noise.repair();
      return { fired: true, kick: 0.15, note: '已放置弹射跳板（人或车经过即弹飞）' };
    }

    if (this.active === 'firework') {
      const hue = (this.hueSeq++ * 0.31 + 0.12) % 1;
      const col = new THREE.Color().setHSL(hue, 1.0, 0.6);
      const mesh = new THREE.Mesh(this.rocketGeo, this.glowMat('#' + col.getHexString(), 0.95));
      const pos = origin.clone().addScaledVector(dir, 0.8);
      const vel = new THREE.Vector3(dir.x * 9, Math.max(15, dir.y * 16 + 18), dir.z * 9);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.rockets.push({ mesh, pos, vel, age: 0, fuse: 1.05 + Math.random() * 0.35, hue, trail: 0 });
      this.noise.firework('launch');
      return { fired: true, kick: 0.3 };
    }

    if (this.active === 'gravity') {
      if (this.held && this.held.isValid() && this.held.isEnabled()) {
        // Electromagnetic rail-throw! Launch held vehicle/block forward at high speed
        const b = this.held;
        const speed = 28 + this.cannonLv * 6;
        b.wakeUp();
        b.setLinvel({ x: dir.x * speed, y: Math.max(3.5, dir.y * speed + 4.5), z: dir.z * speed }, true);
        b.setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 }, true);
        const p = b.translation();
        this.marks.puff(2, p.x, p.y, p.z, 16, 5.2, 0.05, 0.65);
        this.releaseGravity();
        this.noise.cannon();
        return { fired: true, kick: 0.75, note: '⚡ 电磁抛射发射！' };
      }
      const best = this.pickGravityTarget(origin, dir);
      if (best) {
        this.held = best;
        this.holdDist = THREE.MathUtils.clamp(Math.hypot(best.translation().x - origin.x, best.translation().z - origin.z), 5.5, 10.5);
        best.wakeUp();
        this.noise.slowMo(true);
        return { fired: true, kick: 0.25, note: '🧲 已引力锁定！滚轮调远近 · 左键电磁抛射 · 右键轻放' };
      }
      return { fired: false, kick: 0, note: '准星对准高亮光环内的车辆、路障或沙盒巨块再按左键抓取' };
    }

    return { fired: false, kick: 0 };
  }

  private dropBall(b: Ball) {
    this.ph.world.removeRigidBody(b.body);
    this.group.remove(b.mesh);
    (b.mesh.material as THREE.Material).dispose();
    const i = this.balls.indexOf(b);
    if (i >= 0) this.balls.splice(i, 1);
  }

  clear() {
    this.releaseGravity();
    for (const r of this.rings) { this.group.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); }
    this.rings = [];
    for (const b of [...this.balls]) this.dropBall(b);
    for (const p of this.paints) { this.group.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); }
    this.paints = [];
    for (const p of this.pads) { this.group.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); }
    this.pads = [];
    for (const r of this.rockets) { this.group.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); }
    this.rockets = [];
  }

  /** step active projectiles & jump pads; returns jumpVy if player on foot stepped on a pad */
  update(dt: number, playerPos: THREE.Vector3, ride: Drive | null): { jumpVy: number } {
    this.cd = Math.max(0, this.cd - dt);
    let jumpVy = 0;

    // 1. Air-cannon shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.life) {
        this.group.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.life;
      r.mesh.position.addScaledVector(r.dir, dt * 24);
      const s = 1 + t * 5.2;
      r.mesh.scale.set(s, s, 1);
      ((r.mesh.material as THREE.ShaderMaterial).uniforms.op as THREE.IUniform).value = (1 - t) * 0.8;
    }

    // 2. Super bouncy balls
    for (const b of [...this.balls]) {
      b.age += dt;
      const p = b.body.translation();
      if (b.age > 16 || p.y < -4) { this.dropBall(b); continue; }
      b.mesh.position.set(p.x, p.y, p.z);
      const u = b.body.linvel();
      const dv = Math.hypot(u.x - b.prevV.x, u.y - b.prevV.y, u.z - b.prevV.z);
      if (dv > 7.5) {
        this.marks.puff(6, p.x, p.y, p.z, 6, 3.2, 0.14, 0.45, 0, 0, b.hue);
        if (Math.hypot(b.prevV.x, b.prevV.z) > 6) {
          this.wreck.shatterPaneAt(p.x, p.y, p.z, b.prevV.x, b.prevV.z, 1.5, Math.hypot(b.prevV.x, b.prevV.z));
        }
        this.noise.bump(Math.min(6, dv * 0.35));
      }
      b.prevV.set(u.x, u.y, u.z);
    }

    // 3. Paint balloons / snowballs
    for (let i = this.paints.length - 1; i >= 0; i--) {
      const p = this.paints[i];
      p.age += dt;
      p.vel.y -= 14.5 * dt;
      const stepLen = p.vel.length() * dt;
      const hitWall = stepLen > 0.02 ? this.wreck.look(p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.z, stepLen + 0.25) : null;
      p.pos.addScaledVector(p.vel, dt);
      const floorY = this.ph.floor(p.pos.x, p.pos.z);
      const hitFloor = p.pos.y <= floorY + 0.12;
      if (hitWall || hitFloor || p.age > 5) {
        if (hitWall) {
          this.marks.splat(hitWall.p, hitWall.n, 0.9 + Math.random() * 0.45, p.hue);
          this.marks.puff(6, hitWall.p.x, hitWall.p.y, hitWall.p.z, 12, 3.2, 0.14, 0.75, hitWall.n.x * 2, hitWall.n.z * 2, -p.hue);
          this.noise.splat();
        } else if (hitFloor) {
          _v.set(p.pos.x, floorY + 0.02, p.pos.z);
          _n.set(0, 1, 0);
          this.marks.splat(_v, _n, 1.0 + Math.random() * 0.45, p.hue);
          this.marks.puff(6, _v.x, _v.y + 0.1, _v.z, 12, 3.2, 0.15, 0.75, 0, 0, -p.hue);
          this.noise.splat();
        }
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.paints.splice(i, 1);
      } else {
        p.mesh.position.copy(p.pos);
      }
    }

    // 4. Spring Jump Pads (work for player on foot AND any driven vehicle!)
    const padBoost = 1 + this.padLv * 0.28;
    for (const pad of this.pads) {
      pad.cd = Math.max(0, pad.cd - dt);
      if (pad.cd > 0) continue;
      if (ride) {
        const bp = ride.body.pos;
        if (Math.hypot(bp.x - pad.pos.x, bp.z - pad.pos.z) < 2.25 && Math.abs(bp.y - pad.pos.y) < 1.2) {
          ride.launch((ride.car ? 13.5 : 11.5) * padBoost, 4.5 * padBoost);
          pad.cd = 0.85;
          this.marks.puff(2, pad.pos.x, pad.pos.y + 0.3, pad.pos.z, 18, 4.5, 0.025, 0.6);
          this.marks.puff(5, pad.pos.x, pad.pos.y + 0.3, pad.pos.z, 10, 2.5, 0.35, 0.45);
          this.noise.boing();
        }
      } else if (Math.hypot(playerPos.x - pad.pos.x, playerPos.z - pad.pos.z) < 1.45 && Math.abs(playerPos.y - pad.pos.y) < 0.9) {
        jumpVy = 12.2 * padBoost;
        pad.cd = 0.75;
        this.marks.puff(2, pad.pos.x, pad.pos.y + 0.25, pad.pos.z, 14, 3.8, 0.02, 0.5);
        this.noise.boing();
      }
    }

    // 5. Fireworks rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;
      r.vel.y -= 4.2 * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.trail -= dt;
      if (r.trail <= 0) {
        r.trail = 0.04;
        this.marks.puff(2, r.pos.x, r.pos.y, r.pos.z, 2, 1.1, 0.03, 0.35);
      }
      if (r.age >= r.fuse) {
        // Big multi-hue spherical burst!
        for (let k = 0; k < 3; k++) {
          const h = (r.hue + k * 0.28) % 1;
          this.marks.puff(6, r.pos.x, r.pos.y, r.pos.z, 16, 8.5 + k * 2.5, 0.26, 1.45, 0, 0, h, 1.5);
        }
        this.marks.puff(2, r.pos.x, r.pos.y, r.pos.z, 14, 7, 0.04, 0.9);
        this.noise.firework('burst');
        this.group.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rockets.splice(i, 1);
      }
    }

    return { jumpVy };
  }
}

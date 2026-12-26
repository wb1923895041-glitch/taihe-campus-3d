import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Levels } from '../core/levels';
import type { Roofs } from '../core/roofs';
import type { People } from '../world/people';
import type { Vehicle } from '../world/traffic';
import type { Drive } from './drive';
import { Fireworks } from './fireworks';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { Splats } from './paint';
import { GROUP, IS, type Physics } from './physics';
import type { Sandbox } from './sandbox';
import type { Wreck } from './wreck';

/* What the player carries: an air cannon that can be charged, bouncing balls, paint, spring pads, fireworks, and a Slot-7 Gravity Beam.
   Each has a second use on the right mouse button. They move vehicles, loose things and sandbox structures; people are never struck, only startled aside.
   Upstairs there is no ground of the physics engine: there balls, paint and pads keep to the floors and walls of Levels. */
export type GadgetId = 'none' | 'cannon' | 'bouncy' | 'paint' | 'pad' | 'firework' | 'gravity' | 'hook';
export type GadgetSpec = { id: GadgetId; key: string; name: string; icon: string; desc: string; /** what the right button does */ alt: string; cd: number };
export const GADGETS: GadgetSpec[] = [
  { id: 'none', key: '1', name: '徒手', icon: '✋', desc: '自由漫步与驾驶', alt: '', cd: 0 },
  { id: 'cannon', key: '2', name: '空气炮', icon: '💨', desc: '点一下就发，按住蓄力更猛；朝脚下打能把自己弹起来', alt: '吸过来', cd: 0.75 },
  { id: 'bouncy', key: '3', name: '弹力球', icon: '🔮', desc: '弹个不停的小球，按住连发', alt: '一次五颗', cd: 0.32 },
  { id: 'paint', key: '4', name: '彩绘球', icon: '🎨', desc: '往墙上、车上、箱子上泼颜料，按住连发', alt: '换颜色', cd: 0.24 },
  { id: 'pad', key: '5', name: '弹射板', icon: '⚡', desc: '人、车、球和箱子碰到都会弹起来，最多放四块', alt: '全部收回', cd: 0.6 },
  { id: 'firework', key: '6', name: '烟花筒', icon: '🎆', desc: '飞过楼顶再炸开，有七种花样，夜里最好看', alt: '摆一场烟花', cd: 0.7 },
  { id: 'gravity', key: '7', name: '引力枪', icon: '🧲', desc: '隔空吸起停放车辆、路障或巨块并电磁抛射（滚轮调远近）', alt: '轻放物体', cd: 0.25 },
  { id: 'hook', key: '8', name: '钩索枪', icon: '🪝', desc: '左键(或按C)飞檐走壁抓屋顶/直升机，半空按空格切翼装！', alt: '双车牵引捆绑', cd: 0.35 },
];
/** paint: name and display colour; the last is a new colour every time */
const PALETTE: [string, string][] = [['随机', ''], ['大红', '#e8283c'], ['橙', '#ff8a1c'], ['明黄', '#ffd21f'], ['草绿', '#35b84b'], ['天蓝', '#2196f3'], ['紫', '#8e44d8'], ['粉', '#ff6fae'], ['白', '#f4f4f0']];

const BLEND = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

type Ring = { mesh: THREE.Mesh; dir: THREE.Vector3; age: number; life: number };
type Ball = { body: RigidBody | null; pos: THREE.Vector3; vel: THREE.Vector3; /** floor it bounces on inside a building, null outside */ lvl: number | null; mesh: THREE.Mesh; prevV: THREE.Vector3; age: number; hue: number };
type Paint = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; color: THREE.Color; snow: boolean; age: number; lvl: number | null };
type Pad = { mesh: THREE.Mesh; pos: THREE.Vector3; cd: number; pop: number; roof: boolean };
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _upY = new THREE.Vector3(0, 1, 0);
const ARC_DOTS = 14, FLY = { bouncy: { v: 26, lift: 2.5, g: 9.81 }, paint: { v: 24, lift: 3.6, g: 14.5 } } as const;
/** what a flying ball of paint can hit besides walls: vehicles and whatever has been stacked up */
const TARGETS = ((IS.toy << 16) | IS.car | IS.bike | IS.junk) >>> 0;
type Note = { fired: boolean; kick: number; note?: string; /** thrown upward by one's own shot, m/s */ hop?: number };

export class Gadgets {
  active: GadgetId = 'none';
  /** upgrade levels from Campus Phone */
  cannonLv = 0;
  padLv = 0;
  /** optional extra dynamic bodies (e.g. 4-5 star roadblocks, interceptors, chaos barrels) */
  extraBodies: () => RigidBody[] = () => [];
  /** hook callback wired to GrappleSystem in play.ts */
  onHook: ((mode: 'zip' | 'tether', origin: THREE.Vector3, dir: THREE.Vector3) => { ok: boolean; note: string }) | null = null;
  /** shockwave blast notification (ignites Chaos barrels!) */
  onBlast: ((x: number, y: number, z: number, r: number) => void) | null = null;
  private group = new THREE.Group();
  private rings: Ring[] = [];
  private balls: Ball[] = [];
  private paints: Paint[] = [];
  private pads: Pad[] = [];
  readonly sky: Fireworks; private splats: Splats; private painted = new Map<Vehicle, THREE.Vector4>(); private colour = 0;
  /** the cannon fills while the button is held, 0…1; -1 when it is not held */ charge = -1; private held = false;
  /** Slot 7 Gravity Beam held rigid body (never a pedestrian) */
  private gravHeld: RigidBody | null = null;
  private holdDist = 7.2;
  private beamMesh!: THREE.Mesh;
  private cd = 0;
  private hueSeq = 0;
  private ballGeo = new THREE.SphereGeometry(0.24, 16, 12);
  private paintGeo = new THREE.SphereGeometry(0.14, 12, 10);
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
    roofs: Roofs,
    /** something was hit by a ball or by paint */ private struck: (what: 'ball' | 'paint', at: THREE.Vector3) => void = () => {},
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
    // one of each stands by unseen, so that the first shot has nothing to prepare
    const spare = [this.glowMat('#ffffff'), this.padMat()].map(m => { const q = new THREE.Mesh(this.ballGeo, m); q.visible = false; return q; }); this.group.add(...spare);
    this.splats = new Splats(this.group, live); this.sky = new Fireworks(live, roofs, noise);
    live.scene.add(this.group);
  }
  private padMat() {
    return new THREE.ShaderMaterial({ uniforms: { ...this.live.uniforms, pop: { value: 0 } }, vertexShader: VERT, fragmentShader: `${LIVE_LIGHT} uniform float pop; varying vec3 vN, vW, vL; varying vec2 vUv;
      void main(){
        float g = hidden(0.05); if (g <= 0.01) discard;
        float r = length(vL.xz) / 1.25, pulse = 0.5 + 0.5 * sin(time * 5.0 - r * 10.0);
        vec3 c = mix(vec3(0.08, 0.65, 0.95), vec3(1.15, 0.85, 0.12), smoothstep(0.6, 0.95, r) + pulse * 0.35);
        if (r < 0.35) c = vec3(1.2, 1.0, 0.45); c *= 1.0 + pop * 2.0;
        float a = 0.92 * g; gl_FragColor = vec4(film(c) * a, a);
      }`, ...BLEND });
  }

  /* ---- inside buildings ---- */
  /** the floor a thing at height y flies over when it is in a building, else null */
  private storey(x: number, y: number, z: number): number | null { const w = this.levels.where(x, y, z); return w ? this.levels.ground(x, z, Math.max(0, y - 0.9)) : null; }
  private under(x: number, y: number, z: number, lvl: number | null) { return lvl === null ? this.ph.floor(x, z) : this.levels.ground(x, z, lvl); }
  /** moves a small ball through the rooms; says what it met and turns `vel` round there */
  private fly(p: THREE.Vector3, v: THREE.Vector3, lvl: number, dt: number, keep: number): { lvl: number | null; n: THREE.Vector3 | null } {
    const L = this.levels, x = p.x + v.x * dt, z = p.z + v.z * dt, air = (a: number, b: number) => L.open(a, lvl, b); let n: THREE.Vector3 | null = null;
    const next = air(x, z); if (next === 'out') { p.set(x, p.y + v.y * dt, z); return { lvl: null, n }; }
    if (next === null) { const wx = air(x, p.z) === null, wz = air(p.x, z) === null; n = new THREE.Vector3(wx || !wz ? -Math.sign(v.x) : 0, 0, wz && !wx ? -Math.sign(v.z) : 0); if (wx || !wz) v.x *= -keep; if (wz || !wx) v.z *= -keep; } else { p.x = x; p.z = z; }
    const y = p.y + v.y * dt, f = L.ground(p.x, p.z, Math.max(lvl, p.y - 0.4)); if (y < f + 0.24 && v.y < 0) { n ??= new THREE.Vector3(0, 1, 0); p.y = f + 0.24; v.y = Math.abs(v.y) < 1 ? 0 : -v.y * keep; v.x *= 0.985; v.z *= 0.985; }
    else if (v.y > 0 && !L.view(p.x, f, p.z, y - f + 0.2)) { n ??= new THREE.Vector3(0, -1, 0); v.y *= -keep; } else p.y = y;
    return { lvl: f, n };
  }

  get isHolding() { return !!(this.gravHeld && this.gravHeld.isValid() && this.gravHeld.isEnabled()); }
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
    for (const ball of this.balls) if (ball.body) scan([ball.body]);
    return best;
  }

  /** live 3D aiming arc (paint/bouncy), placement ring (pad), or Gravity Beam target lock & levitation */
  aimPreview(origin: THREE.Vector3, dir: THREE.Vector3, show: boolean) {
    if (this.gravHeld) {
      if (!show || this.active !== 'gravity' || !this.gravHeld.isValid() || !this.gravHeld.isEnabled()) {
        this.releaseGravity();
      } else {
        const p = this.gravHeld.translation();
        const tx = origin.x + dir.x * this.holdDist;
        const tz = origin.z + dir.z * this.holdDist;
        const ty = Math.max(this.ph.floor(tx, tz) + 1.2, origin.y + dir.y * this.holdDist + 0.6);
        this.gravHeld.wakeUp();
        const vx = THREE.MathUtils.clamp((tx - p.x) * 8.5, -24, 24);
        const vy = THREE.MathUtils.clamp((ty - p.y) * 8.5, -24, 24);
        const vz = THREE.MathUtils.clamp((tz - p.z) * 8.5, -24, 24);
        this.gravHeld.setLinvel({ x: vx, y: vy, z: vz }, true);
        const av = this.gravHeld.angvel();
        this.gravHeld.setAngvel({ x: av.x * 0.85, y: av.y * 0.85 + 0.08, z: av.z * 0.85 }, true);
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

    if (show && this.active === 'gravity' && !this.gravHeld) {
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
    const lvl = this.storey(origin.x, origin.y, origin.z);
    if (this.active === 'pad') {
      this.aimDots.visible = false; const p = this.spot(origin, dir, lvl); this.aimRing.visible = !!p;
      if (p) { this.aimRing.position.copy(p); this.aimRing.scale.set(1.25, 1, 1.25); }
      return;
    }
    const { v: spd, lift, g: grav } = FLY[this.active];
    let x = origin.x + dir.x * 0.7, y = origin.y + dir.y * 0.7, z = origin.z + dir.z * 0.7;
    const vx = dir.x * spd, vy0 = dir.y * spd + lift, vz = dir.z * spd;
    let count = 0, landX = x, landY = y, landZ = z, landed = false;
    for (let i = 1; i <= ARC_DOTS; i++) {
      const t = i * 0.095;
      const px = x + vx * t, py = y + vy0 * t - 0.5 * grav * t * t, pz = z + vz * t;
      if (lvl !== null && this.levels.open(px, lvl, pz) === null) break; const fy = this.under(px, py, pz, lvl);
      if (py <= fy + 0.08) { landX = px; landY = fy + 0.06; landZ = pz; landed = true; break; }
      const sc = Math.min(1.1, 0.16 + 0.05 * Math.hypot(px - origin.x, pz - origin.z)); // small near by, or they would hide what is aimed at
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
    this.gravHeld = null;
    this.beamMesh.visible = false;
  }

  show(on: boolean) { this.group.visible = on; this.sky.show(on); if (!on) this.releaseGravity(); }

  select(id: GadgetId) { if (id !== 'gravity') this.releaseGravity(); this.active = id; this.letGo(); }
  cycle(dir: number) {
    const i = GADGETS.findIndex(g => g.id === this.active);
    this.active = GADGETS[(i + dir + GADGETS.length) % GADGETS.length].id;
    if (this.active !== 'gravity') this.releaseGravity();
    this.letGo();
    return this.active;
  }

  /** where a pad would lie: a few steps ahead, on the floor one stands on, nearer when a wall is in the way */
  private spot(o: THREE.Vector3, dir: THREE.Vector3, lvl: number | null) {
    const l = Math.hypot(dir.x, dir.z) || 1; for (let d = 2.5; d > 0.9; d -= 0.4) { const x = o.x + dir.x / l * d, z = o.z + dir.z / l * d; if (lvl !== null && !this.levels.free(x, lvl, z, 0.3)) continue; return new THREE.Vector3(x, this.under(x, o.y, z, lvl) + 0.07, z); } return null;
  }

  /* ---- buttons ---- */
  /** the button goes down: the cannon begins to fill, everything else fires at once and goes on firing while it is held */
  press(origin: THREE.Vector3, dir: THREE.Vector3, winter: boolean): Note { this.held = true; if (this.active === 'cannon') { this.charge = 0; return { fired: false, kick: 0 }; } return this.fire(origin, dir, winter); }
  hold(origin: THREE.Vector3, dir: THREE.Vector3, winter: boolean): Note | null { return this.held && this.cd <= 0 && (this.active === 'bouncy' || this.active === 'paint') ? this.fire(origin, dir, winter) : null; }
  release(origin: THREE.Vector3, dir: THREE.Vector3, winter: boolean): Note { const k = this.charge; this.held = false; this.charge = -1; return this.active === 'cannon' && k >= 0 ? this.fire(origin, dir, winter, k < 0.18 ? 0 : k) : { fired: false, kick: 0 }; }
  /** nothing is held any more, and nothing goes off */
  letGo() { this.held = false; this.charge = -1; }
  /** goes on by itself while the button is held */ get repeats() { return this.held && (this.active === 'bouncy' || this.active === 'paint'); }
  /** where the balls and the paint in the air are */
  flying() { return [...this.balls.map(b => b.pos), ...this.paints.map(p => p.pos)]; }
  /** takes away what still flies or rolls about, not what is on the walls */
  wipe() { for (const b of [...this.balls]) this.dropBall(b); for (const p of this.paints) { this.group.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); } this.paints = []; this.cd = 0; this.letGo(); }
  /** 0…1: ready again */
  get ready() { const c = GADGETS.find(g => g.id === this.active)!.cd; return c ? 1 - Math.min(1, this.cd / c) : 1; }

  /** fires what is in the hand from origin along unit dir. k: how full the cannon is, 0 for a tap */
  fire(origin: THREE.Vector3, dir: THREE.Vector3, winter: boolean, k = 0): Note {
    if (this.active === 'none' || this.cd > 0) return { fired: false, kick: 0 };
    this.cd = GADGETS.find(g => g.id === this.active)!.cd;
    if (this.active === 'cannon') return this.cannon(origin, dir, k);
    if (this.active === 'bouncy') { this.ball(origin, dir); this.noise.boing(); return { fired: true, kick: 0.3 }; }
    if (this.active === 'paint') { this.throwPaint(origin, dir, winter); return { fired: true, kick: 0.15 }; }
    if (this.active === 'pad') return this.lay(origin, dir);
    if (this.active === 'gravity') return this.gravityFire(origin, dir);
    if (this.active === 'hook') {
      const r = this.onHook?.('zip', origin, dir) ?? { ok: false, note: '' };
      return { fired: r.ok, kick: r.ok ? 0.28 : 0, note: r.note };
    }
    if (this.storey(origin.x, origin.y, origin.z) !== null) { this.cd = 0; return { fired: false, kick: 0, note: '屋里不能放烟花，到外面空一点的地方去' }; }
    this.sky.launch(origin.x + dir.x * 0.8, origin.y, origin.z + dir.z * 0.8, Math.atan2(dir.x, dir.z)); return { fired: true, kick: 0.3 };
  }
  /** the right button */
  alt(origin: THREE.Vector3, dir: THREE.Vector3): Note {
    const no = { fired: false, kick: 0 }; if (this.active === 'none') return no;
    if (this.active === 'hook') {
      const r = this.onHook?.('tether', origin, dir) ?? { ok: false, note: '' };
      return { fired: r.ok, kick: r.ok ? 0.22 : 0, note: r.note };
    }
    if (this.active === 'gravity') { if (this.gravHeld) { this.releaseGravity(); return { ...no, note: '🧲 已轻放目标物体' }; } return no; }
    if (this.active === 'paint') { this.colour = (this.colour + 1) % PALETTE.length; return { ...no, note: this.colour ? `颜料：<b style="color:${PALETTE[this.colour][1]}">${PALETTE[this.colour][0]}</b>` : '颜料：每次换一种颜色' }; }
    if (this.active === 'pad') { const n = this.pads.length; for (const p of this.pads) this.lift(p); this.pads = []; return { ...no, note: n ? `收回了 ${n} 块弹射板` : '还没有放弹射板' }; }
    if (this.cd > 0) return no;
    if (this.active === 'bouncy') { this.cd = 1.1; const s = new THREE.Vector3(-dir.z, 0, dir.x).normalize(); for (let i = -2; i <= 2; i++) this.ball(origin, dir.clone().addScaledVector(s, i * 0.09).normalize()); this.noise.boing(); return { fired: true, kick: 0.5 }; }
    if (this.active === 'cannon') { this.cd = 0.9; this.gust(origin, dir, 13, 60, -1); this.ring(origin.clone().addScaledVector(dir, 9), dir.clone().negate(), '#b9a4ff', 0.5); this.noise.cannon(); return { fired: true, kick: 0.25 }; }
    if (this.storey(origin.x, origin.y, origin.z) !== null) return { ...no, note: '屋里不能放烟花，到外面空一点的地方去' }; if (this.sky.busy) return { ...no, note: '这一场还没放完' };
    this.cd = 1; const l = Math.hypot(dir.x, dir.z) || 1; this.sky.battery(origin.x + dir.x / l * 4, origin.y - 1.1, origin.z + dir.z / l * 4, Math.atan2(dir.x, dir.z)); return { fired: true, kick: 0.1, note: '一场烟花开始了，抬头看，最后有惊喜' };
  }

  private gravityFire(origin: THREE.Vector3, dir: THREE.Vector3): Note {
    if (this.gravHeld && this.gravHeld.isValid() && this.gravHeld.isEnabled()) {
      // Electromagnetic rail-throw! Launch held vehicle/block forward at high speed
      const b = this.gravHeld;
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
      this.gravHeld = best;
      this.holdDist = THREE.MathUtils.clamp(Math.hypot(best.translation().x - origin.x, best.translation().z - origin.z), 5.5, 10.5);
      best.wakeUp();
      this.noise.slowMo(true);
      return { fired: true, kick: 0.25, note: '🧲 已引力锁定！滚轮调远近 · 左键电磁抛射 · 右键轻放' };
    }
    return { fired: false, kick: 0, note: '准星对准高亮光环内的车辆、路障或沙盒巨块再按左键抓取' };
  }

  /** pushes (way 1) or draws (way -1) what lies in front, and only that */
  private gust(o: THREE.Vector3, dir: THREE.Vector3, far: number, strength: number, way: 1 | -1) {
    const push = (b: RigidBody, cap: number, light: number) => {
      if (!b.isEnabled()) return; const p = b.translation(), dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, d = Math.hypot(dx, dy, dz); if (d > far || d < 0.05) return; const ahead = (dx * dir.x + dy * dir.y + dz * dir.z) / d; if (ahead < (d < 3 ? 0.55 : 0.80)) return;
      if (way < 0 && d < 2.6) return; const dv = Math.min(cap, strength * light * (1 - d / far) ** 0.9 * (0.45 + 0.55 * ahead) / Math.max(1, Math.sqrt(b.mass()))), u = b.linvel(), a = way > 0 ? 0.65 : 0, x = dir.x * a + dx / d * (1 - a), z = dir.z * a + dz / d * (1 - a);
      b.wakeUp(); b.setLinvel({ x: u.x * 0.4 + x * dv * way, y: Math.max(u.y, 0) + dv * (way > 0 ? 0.30 : 0.34), z: u.z * 0.4 + z * dv * way }, true); const s = dv * 0.5; b.setAngvel({ x: (Math.random() - 0.5) * s, y: (Math.random() - 0.5) * s, z: (Math.random() - 0.5) * s }, true);
    };
    if (way > 0) for (const l of this.ph.loose.values()) push(l.body, 11.5, 3.2); for (const t of this.ph.toys) push(t.body, 22, 1); for (const b of this.sandbox.getBodies()) push(b, 16, 1.25); for (const b of this.extraBodies()) push(b, 16, 1.25); for (const b of this.balls) if (b.body) push(b.body, 22, 1);
  }
  private cannon(origin: THREE.Vector3, dir: THREE.Vector3, k: number): Note {
    const blastAt = origin.clone().addScaledVector(dir, 4.4), up = 1 + this.cannonLv * 0.4, full = k > 0.97;
    // lamps, benches, bricks and shards round the spot it is aimed at, then everything in its way
    const rad = 6.2 + this.cannonLv * 2 + k * 4;
    this.wreck.blast(origin.x + dir.x * 6, origin.y + dir.y * 6, origin.z + dir.z * 6, rad, 100 * up * (1 + k * 0.7)); this.gust(origin, dir, 15 + this.cannonLv * 4 + k * 9, 62 * up * (1 + k * 1.1), 1);
    this.onBlast?.(blastAt.x, blastAt.y, blastAt.z, rad + 2.0);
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
    this.ring(origin, dir, full ? '#ffd76a' : '#66e8ff', 1); if (k > 0.5) this.ring(origin.clone().addScaledVector(dir, 1.6), dir, full ? '#ffb13a' : '#9af0ff', 0.7);
    this.marks.puff(1, blastAt.x, Math.max(0.2, this.under(blastAt.x, blastAt.y, blastAt.z, this.storey(blastAt.x, blastAt.y, blastAt.z)) + 0.3), blastAt.z, 14 + Math.round(k * 12), 4.2, 0.6, 1.3, dir.x * 5, dir.z * 5);
    this.noise.cannon(); if (k > 0.5) this.noise.bump(8);
    return { fired: true, kick: 0.8 + k * 0.7, hop: dir.y < -0.72 ? 5.2 + 5 * k : 0 };
  }
  private ring(at: THREE.Vector3, dir: THREE.Vector3, color: string, k: number) {
    const mesh = new THREE.Mesh(this.ringGeo, this.glowMat(color, 0.78)); mesh.position.copy(at).addScaledVector(dir, 0.9); mesh.lookAt(mesh.position.clone().add(dir)); mesh.renderOrder = 4; this.group.add(mesh); this.rings.push({ mesh, dir: dir.clone(), age: 0, life: 0.42 * (0.6 + 0.4 * k) });
  }
  private solid(b: Ball) {
    const E = this.ph.E; b.body = this.ph.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(b.pos.x, b.pos.y, b.pos.z).setLinvel(b.vel.x, b.vel.y, b.vel.z).setCcdEnabled(true).setLinearDamping(0.03));
    this.ph.world.createCollider(E.ColliderDesc.ball(0.24).setMass(4.5).setRestitution(0.94).setRestitutionCombineRule(E.CoefficientCombineRule.Max).setFriction(0.25).setCollisionGroups(GROUP.toy), b.body); b.prevV.copy(b.vel);
  }
  private ball(origin: THREE.Vector3, dir: THREE.Vector3) {
    while (this.balls.length >= 15) this.dropBall(this.balls[0]);
    const hue = (this.hueSeq++ * 0.27) % 1, mesh = new THREE.Mesh(this.ballGeo, this.glowMat('#' + new THREE.Color().setHSL(hue, 0.92, 0.58).getHexString(), 0.95)), F = FLY.bouncy, vel = dir.clone().multiplyScalar(F.v); vel.y += F.lift;
    const b: Ball = { body: null, pos: origin.clone().addScaledVector(dir, 0.6), vel, lvl: this.storey(origin.x, origin.y, origin.z), mesh, prevV: vel.clone(), age: 0, hue }; if (b.lvl === null) this.solid(b); else if (this.levels.open(b.pos.x, b.lvl, b.pos.z) === null) b.pos.copy(origin);
    mesh.position.copy(b.pos); this.group.add(mesh); this.balls.push(b);
  }
  private throwPaint(origin: THREE.Vector3, dir: THREE.Vector3, winter: boolean) {
    const pick = PALETTE[this.colour][1], color = winter && !pick ? new THREE.Color('#eef6ff') : pick ? new THREE.Color(pick) : new THREE.Color().setHSL((this.hueSeq++ * 0.19 + 0.07) % 1, 0.86, 0.55); color.convertLinearToSRGB();
    const mesh = new THREE.Mesh(this.paintGeo, this.glowMat('#ffffff', 0.96)); ((mesh.material as THREE.ShaderMaterial).uniforms.tint.value as THREE.Color).setRGB(color.r * color.r * 0.7, color.g * color.g * 0.7, color.b * color.b * 0.7); const F = FLY.paint, vel = dir.clone().multiplyScalar(F.v); vel.y += F.lift; const pos = origin.clone().addScaledVector(dir, 0.5);
    mesh.position.copy(pos); this.group.add(mesh); this.paints.push({ mesh, pos, vel, color, snow: winter && !pick, age: 0, lvl: this.storey(origin.x, origin.y, origin.z) }); this.noise.ping();
  }
  private lift(p: Pad) { this.group.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); }
  private lay(origin: THREE.Vector3, dir: THREE.Vector3): Note {
    const lvl = this.storey(origin.x, origin.y, origin.z), at = this.spot(origin, dir, lvl); if (!at) { this.cd = 0; return { fired: false, kick: 0, note: '这里放不下弹射板' }; }
    while (this.pads.length >= 4) this.lift(this.pads.shift()!);
    const mesh = new THREE.Mesh(this.padGeo, this.padMat()); mesh.position.copy(at); mesh.renderOrder = 3; this.group.add(mesh); this.pads.push({ mesh, pos: at, cd: 0.35, pop: 0, roof: lvl !== null });
    this.marks.puff(2, at.x, at.y + 0.15, at.z, 10, 2.5, 0.02, 0.45); this.noise.repair(); return { fired: true, kick: 0.15, note: lvl !== null ? '弹射板放好了，屋里只弹到天花板下面' : '' };
  }

  private dropBall(b: Ball) {
    if (b.body) this.ph.world.removeRigidBody(b.body);
    this.group.remove(b.mesh);
    (b.mesh.material as THREE.Material).dispose();
    const i = this.balls.indexOf(b);
    if (i >= 0) this.balls.splice(i, 1);
  }

  clear() {
    this.releaseGravity();
    for (const r of this.rings) { this.group.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); }
    this.rings = [];
    this.wipe();
    for (const p of this.pads) { this.group.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); }
    this.pads = [];
    this.sky.clear(); this.splats.clear(); for (const [v, c] of this.painted) v.paint.copy(c); this.painted.clear();
  }

  /** step active projectiles & jump pads; feet: where the player's feet are. Returns jumpVy if he stepped on a pad */
  update(dt: number, feet: THREE.Vector3, ride: Drive | null): { jumpVy: number } {
    this.cd = Math.max(0, this.cd - dt); if (this.charge >= 0) this.charge = Math.min(1, this.charge + dt / 0.85); this.sky.update(dt);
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
      if (b.lvl !== null) { // in a building
        const n = this.within(b, dt); if (n) this.struck('ball', b.pos); b.vel.y -= 9.81 * dt; if (b.age > 16) { this.dropBall(b); continue; } if (b.lvl === null) this.solid(b); b.mesh.position.copy(b.pos); continue;
      }
      const body = b.body!, p = body.translation();
      if (b.age > 16 || p.y < -4) { this.dropBall(b); continue; }
      b.pos.set(p.x, p.y, p.z); b.mesh.position.copy(b.pos);
      const u = body.linvel();
      const dv = Math.hypot(u.x - b.prevV.x, u.y - b.prevV.y, u.z - b.prevV.z);
      if (dv > 7.5) {
        this.marks.puff(6, p.x, p.y, p.z, 6, 3.2, 0.14, 0.45, 0, 0, b.hue); this.struck('ball', b.pos);
        if (Math.hypot(b.prevV.x, b.prevV.z) > 6) {
          this.wreck.shatterPaneAt(p.x, p.y, p.z, b.prevV.x, b.prevV.z, 1.5, Math.hypot(b.prevV.x, b.prevV.z));
        }
        this.noise.bump(Math.min(6, dv * 0.35));
      }
      b.prevV.set(u.x, u.y, u.z);
    }

    // 3. Paint balloons / snowballs
    for (let i = this.paints.length - 1; i >= 0; i--) {
      const p = this.paints[i]; p.age += dt; p.vel.y -= FLY.paint.g * dt; let hit: THREE.Vector3 | null = null, n = new THREE.Vector3(0, 1, 0), stuck = false;
      const step = p.vel.length() * dt, way = _v.copy(p.vel).normalize().clone();
      if (step > 1e-4) { // vehicles and stacked things first: they take the colour
        const c = this.ph.world.castRayAndGetNormal(new this.ph.E.Ray(p.pos, way), step + 0.14, true, undefined, TARGETS), b = c?.collider.parent();
        if (c && b) { hit = p.pos.clone().addScaledVector(way, c.timeOfImpact); n.set(c.normal.x, c.normal.y, c.normal.z); stuck = true; this.colourIn(b, p.color); }
      }
      if (!hit && p.lvl !== null) { const old = p.pos.clone(), f = this.fly(p.pos, p.vel, p.lvl, dt, 1); if (f.n) { hit = f.n.y > 0.5 ? p.pos.clone().setY(p.pos.y - 0.24) : f.n.y < -0.5 ? p.pos.clone().setY(p.pos.y + 0.2) : this.wallAt(old, way, p.lvl, f.n); n = f.n; } p.lvl = f.lvl; }
      else if (!hit) {
        const wall = step > 0.02 ? this.wreck.look(p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.z, step + 0.25) : null; p.pos.addScaledVector(p.vel, dt); const y = this.ph.floor(p.pos.x, p.pos.z);
        if (wall) { hit = wall.p; n = wall.n; } else if (p.pos.y <= y + 0.12) hit = p.pos.clone().setY(y);
      }
      if (hit || p.age > 5) {
        if (hit) { if (!stuck) this.splats.add(hit, n, 0.85 + Math.random() * 0.45, p.color); this.marks.puff(6, hit.x + n.x * 0.1, hit.y + n.y * 0.1, hit.z + n.z * 0.1, 12, 3.2, 0.13, 0.7, n.x * 2, n.z * 2, -(p.snow ? 0.56 : p.color.getHSL({ h: 0, s: 0, l: 0 }).h || 0.001)); this.noise.splat(); this.struck('paint', hit); }
        this.group.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); this.paints.splice(i, 1);
      } else p.mesh.position.copy(p.pos);
    }

    // 4. Spring Jump Pads (work for player on foot AND any driven vehicle!)
    const padBoost = 1 + this.padLv * 0.28;
    for (const pad of this.pads) {
      pad.cd = Math.max(0, pad.cd - dt); if (pad.pop > 0) { pad.pop = Math.max(0, pad.pop - dt * 3); (pad.mesh.material as THREE.ShaderMaterial).uniforms.pop.value = pad.pop; pad.mesh.scale.setScalar(1 + pad.pop * 0.12); }
      this.toss(pad, padBoost);
      if (pad.cd > 0) continue;
      if (ride) {
        const bp = ride.body.pos;
        if (Math.hypot(bp.x - pad.pos.x, bp.z - pad.pos.z) < 2.25 && Math.abs(bp.y - pad.pos.y) < 1.2) {
          ride.launch((ride.car ? 13.5 : 11.5) * padBoost, 4.5 * padBoost);
          pad.cd = 0.85; pad.pop = 1;
          this.marks.puff(2, pad.pos.x, pad.pos.y + 0.3, pad.pos.z, 18, 4.5, 0.025, 0.6);
          this.marks.puff(5, pad.pos.x, pad.pos.y + 0.3, pad.pos.z, 10, 2.5, 0.35, 0.45);
          this.noise.boing();
        }
      } else if (Math.hypot(feet.x - pad.pos.x, feet.z - pad.pos.z) < 1.45 && Math.abs(feet.y - pad.pos.y) < 0.35) {
        jumpVy = pad.roof ? 4.6 : 12.2 * padBoost; pad.pop = 1;
        pad.cd = 0.75;
        this.marks.puff(2, pad.pos.x, pad.pos.y + 0.25, pad.pos.z, 14, 3.8, 0.02, 0.5);
        this.noise.boing();
      }
    }

    return { jumpVy };
  }

  /** a ball in a room: it also turns away from people there */
  private within(b: Ball, dt: number) {
    const f = this.fly(b.pos, b.vel, b.lvl!, dt, 0.86); b.lvl = f.lvl; if (f.n && b.vel.length() > 3) this.noise.bump(2);
    for (const q of this.people.list) { const dx = b.pos.x - q.pos.x, dz = b.pos.z - q.pos.z; if (Math.abs(dx) > 0.5 || Math.abs(dz) > 0.5 || b.pos.y < q.pos.y || b.pos.y > q.pos.y + 1.7) continue; const d = Math.hypot(dx, dz) || 1, into = (b.vel.x * dx + b.vel.z * dz) / d; if (d < 0.46 && into < 0) { b.vel.x -= 1.8 * into * dx / d; b.vel.z -= 1.8 * into * dz / d; } }
    return !!f.n;
  }
  /** the face of the wall in front, by halves */
  private wallAt(from: THREE.Vector3, way: THREE.Vector3, lvl: number, n: THREE.Vector3) { let a = 0, b = 0.6; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (this.levels.open(from.x + way.x * m, lvl, from.z + way.z * m) === null) b = m; else a = m; } return from.clone().addScaledVector(way, a).addScaledVector(n, -0.10); }
  /** paint sticks to vehicles and to the pieces of what was stacked up */
  private colourIn(b: RigidBody, c: THREE.Color) {
    if (this.sandbox.paint(b, c)) return;
    let v: Vehicle | null = null; for (const l of this.ph.loose.values()) if (l.body.handle === b.handle) v = l.v; if (!v) { const p = b.translation(); if (this.ph.own && Math.hypot(this.ph.own.pos.x - p.x, this.ph.own.pos.z - p.z) < 1) v = this.ph.own; } if (!v) return;
    if (!this.painted.has(v)) this.painted.set(v, v.paint.clone()); const P = v.paint; P.set(P.x + (c.r - P.x) * 0.6, P.y + (c.g - P.y) * 0.6, P.z + (c.b - P.z) * 0.6, P.w);
  }
  /** balls, boxes and standing vehicles that come onto a pad go up as well */
  private toss(pad: Pad, boost: number) {
    const on = (p: { x: number; y: number; z: number }, r: number, up: number) => Math.hypot(p.x - pad.pos.x, p.z - pad.pos.z) < r && p.y - pad.pos.y < up && p.y > pad.pos.y - 0.4; let hit = false;
    for (const b of this.balls) if (on(b.pos, 1.3, 0.45)) { const u = b.body?.linvel(); if (b.body && u && u.y < 6) { b.body.setLinvel({ x: u.x, y: 13 * boost, z: u.z }, true); hit = true; } else if (!b.body && b.vel.y < 3) { b.vel.y = 7; hit = true; } }
    const up = (b: RigidBody, r: number, h: number, vy: number) => { if (!b.isEnabled() || b.isSleeping() || !on(b.translation(), r, h)) return; const u = b.linvel(); if (u.y > 3) return; b.setLinvel({ x: u.x, y: vy * boost, z: u.z }, true); hit = true; };
    if (!pad.roof) { for (const t of this.ph.toys) up(t.body, 1.3, 0.5, 12); for (const b of this.sandbox.getBodies()) up(b, 1.4, 1.2, 9); for (const l of this.ph.loose.values()) up(l.body, 2, 0.8, 9); }
    if (hit) { pad.pop = 1; this.marks.puff(2, pad.pos.x, pad.pos.y + 0.2, pad.pos.z, 6, 3, 0.02, 0.4); this.noise.boing(); }
  }
}

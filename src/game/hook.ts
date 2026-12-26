import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Roofs } from '../core/roofs';
import type { Grid } from '../core/walk';
import type { Noises } from './fx';
import type { Marks } from './marks';
import type { Physics } from './physics';

/* Project GTA Pillar 3:
   - Slot 8 Tactical Grappling Hook (Just Cause × GTA style):
     * Left-Click / C: Grapple Zip onto rooftops, towers, ground, or the helicopter; press Space mid-zip to slingshot straight into Wingsuit!
     * Right-Click: Dual-Tether Cable — attach two cars/objects (or car-to-wall) and retract them together with live Rapier spring tension!
   - Personal Jetpack: Hold Space while airborne to ignite twin plasma thrusters with auto-recharging fuel gauge!
   Pedestrians are never targeted by hooks or tethers. */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

type Anchor = { body: RigidBody | null; world: THREE.Vector3; local: THREE.Vector3 };
type Tether = { a: Anchor; b: Anchor; restLen: number; age: number; mesh: THREE.Mesh };

const _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

function anchorPos(a: Anchor, out: THREE.Vector3): THREE.Vector3 {
  if (a.body && a.body.isEnabled()) {
    const p = a.body.translation();
    return out.set(p.x + a.local.x, p.y + a.local.y, p.z + a.local.z);
  }
  return out.copy(a.world);
}

export class GrappleSystem {
  readonly group = new THREE.Group();
  /** Active Grapple Zip target (pulling player through the air) */
  zipTarget: THREE.Vector3 | null = null;
  zipAge = 0;
  /** Personal Jetpack state */
  jetFuel = 1.0;
  jetActive = false;

  private zipCable!: THREE.Mesh;
  private zipDot!: THREE.Mesh;
  private pendingAnchor: Anchor | null = null;
  private pendingDot!: THREE.Mesh;
  private tethers: Tether[] = [];
  private cableMat!: THREE.ShaderMaterial;
  private tetherMat!: THREE.ShaderMaterial;
  private cableGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 8);
  private active = false;

  constructor(
    private live: LivePass,
    private ph: Physics,
    private grid: Grid,
    private roofs: Roofs,
    private marks: Marks,
    private noise: Noises,
  ) {
    this.cableMat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float pulse = 0.75 + 0.25 * sin(vL.y * 24.0 - time * 18.0);
          gl_FragColor = vec4(film(vec3(0.25, 1.85, 2.8) * pulse) * g, g);
        }`,
      ...BLEND,
    });
    this.tetherMat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float stripe = step(0.5, fract(vL.y * 12.0 - time * 8.0));
          vec3 c = mix(vec3(2.4, 0.9, 0.15), vec3(0.35, 1.9, 2.4), stripe);
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      ...BLEND,
    });

    this.zipCable = new THREE.Mesh(this.cableGeo, this.cableMat);
    this.zipCable.visible = false;
    this.zipDot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.cableMat);
    this.zipDot.visible = false;
    this.pendingDot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), this.tetherMat);
    this.pendingDot.visible = false;

    this.group.add(this.zipCable, this.zipDot, this.pendingDot);
    this.group.visible = false;
    live.scene.add(this.group);
  }

  show(on: boolean) {
    this.active = on;
    this.group.visible = on;
    if (!on) this.clear();
  }

  clear() {
    this.cancelZip();
    this.pendingAnchor = null;
    this.pendingDot.visible = false;
    for (const t of this.tethers) this.group.remove(t.mesh);
    this.tethers.length = 0;
    this.jetActive = false;
  }

  cancelZip() {
    this.zipTarget = null;
    this.zipAge = 0;
    this.zipCable.visible = false;
    this.zipDot.visible = false;
  }

  /** Raycast along aim direction for walls, roofs, helicopter, or ground (max 68m) */
  private raycastWorld(origin: THREE.Vector3, dir: THREE.Vector3, heliPos?: THREE.Vector3): THREE.Vector3 | null {
    // Check helicopter first for exhilarating mid-air grapple!
    if (heliPos) {
      const toH = _d.copy(heliPos).sub(origin);
      const proj = toH.dot(dir);
      if (proj > 3 && proj < 72) {
        const perp = Math.hypot(toH.x - dir.x * proj, toH.y - dir.y * proj, toH.z - dir.z * proj);
        if (perp < 3.6) return heliPos.clone();
      }
    }
    const p = new THREE.Vector3();
    for (let dist = 3.5; dist <= 68; dist += 0.85) {
      p.copy(origin).addScaledVector(dir, dist);
      const roof = this.roofs.at(p.x, p.z);
      if (roof > 1.2 && p.y <= roof + 0.5 && p.y >= 0.4) {
        // Snap cleanly to roof ledge if near top, else building wall face
        if (p.y > roof - 2.6) p.y = roof + 0.35;
        return p;
      }
      if (this.grid.tall(p.x, p.z) && p.y < 14) return p;
      const g = this.ph.floor(p.x, p.z);
      if (p.y <= g + 0.25) {
        p.y = g + 0.25;
        return p;
      }
    }
    return null;
  }

  /** Find closest dynamic non-pedestrian rigid body along aim ray */
  private raycastBody(origin: THREE.Vector3, dir: THREE.Vector3, pool: RigidBody[]): Anchor | null {
    let best: RigidBody | null = null;
    let bestScore = Infinity;
    for (const b of pool) {
      if (!b.isEnabled()) continue;
      const t = b.translation();
      const dx = t.x - origin.x, dy = t.y + 0.5 - origin.y, dz = t.z - origin.z;
      const proj = dx * dir.x + dy * dir.y + dz * dir.z;
      if (proj < 1.5 || proj > 46) continue;
      const perp = Math.hypot(dx - dir.x * proj, dy - dir.y * proj, dz - dir.z * proj);
      if (perp > 2.8) continue;
      const sc = perp * 4 + proj * 0.25;
      if (sc < bestScore) { bestScore = sc; best = b; }
    }
    if (!best) return null;
    const t = best.translation();
    return { body: best, world: new THREE.Vector3(t.x, t.y + 0.5, t.z), local: new THREE.Vector3(0, 0.5, 0) };
  }

  /** Fire Grapple Zip toward aimed surface / rooftop / helicopter */
  fireZip(origin: THREE.Vector3, dir: THREE.Vector3, heliPos?: THREE.Vector3): { ok: boolean; note: string } {
    const hit = this.raycastWorld(origin, dir, heliPos);
    if (!hit) return { ok: false, note: '🪝 准星范围内无挂点（瞄准屋顶、墙面或直升机）' };
    this.zipTarget = hit;
    this.zipAge = 0;
    this.zipDot.position.copy(hit);
    this.zipDot.visible = true;
    this.zipCable.visible = true;
    this.marks.puff(2, hit.x, hit.y, hit.z, 10, 4.2, 0.16, 0.35);
    this.noise.chuteOpen();
    return { ok: true, note: '🪝 钩索锁定！高速拉拽中（按 空格 弹射开翼装！）' };
  }

  /** Right-Click Dual-Tether: link two dynamic vehicles/crates/structures together! */
  fireTether(origin: THREE.Vector3, dir: THREE.Vector3, pool: RigidBody[]): { ok: boolean; note: string } {
    let anchor = this.raycastBody(origin, dir, pool);
    if (!anchor) {
      const hit = this.raycastWorld(origin, dir);
      if (!hit) return { ok: false, note: '🔗 未命中可牵引目标（瞄准车辆、箱子或建筑）' };
      anchor = { body: null, world: hit, local: new THREE.Vector3() };
    }

    if (!this.pendingAnchor) {
      this.pendingAnchor = anchor;
      const p = anchorPos(anchor, _a);
      this.pendingDot.position.copy(p);
      this.pendingDot.visible = true;
      this.noise.ping();
      return { ok: true, note: anchor.body ? '🔗 已钉住目标 A！右键瞄准另一辆车或建筑完成牵引！' : '🔗 已钉住锚点 A！右键瞄准车辆将其拉过来！' };
    }

    const a = this.pendingAnchor;
    this.pendingAnchor = null;
    this.pendingDot.visible = false;
    if (a.body && a.body === anchor.body) return { ok: false, note: '🔗 请选择另一个不同的目标！' };
    if (!a.body && !anchor.body) return { ok: false, note: '🔗 至少需要连接一个可移动车辆或物体！' };

    const pa = anchorPos(a, _a), pb = anchorPos(anchor, _b);
    const dist = pa.distanceTo(pb);
    if (dist > 52) return { ok: false, note: '🔗 两点距离过远（超过 52 米），拉索断裂！' };

    // Limit to 3 live tethers at once
    if (this.tethers.length >= 3) {
      const old = this.tethers.shift()!;
      this.group.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(this.cableGeo, this.tetherMat);
    this.group.add(mesh);
    this.tethers.push({ a, b: anchor, restLen: Math.max(1.2, dist * 0.12), age: 0, mesh });
    this.marks.puff(2, pb.x, pb.y, pb.z, 12, 4.5, 0.18, 0.35);
    this.noise.chuteOpen();
    return { ok: true, note: '⚡ 物理牵引拉索收紧中！两物体正在高速对撞！' };
  }

  private orientCable(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3) {
    _d.subVectors(to, from);
    const len = _d.length();
    if (len < 0.05) { mesh.visible = false; return; }
    mesh.visible = true;
    mesh.position.copy(from).addScaledVector(_d, 0.5);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
  }

  /** Step active grapple zip visuals, dual-tether physics forces, and jetpack fuel */
  update(dt: number, heroPos: THREE.Vector3, grounded: boolean, jetHolding: boolean): { zipPull: THREE.Vector3 | null; arrived: boolean } {
    let zipPull: THREE.Vector3 | null = null;
    let arrived = false;

    if (this.pendingAnchor) {
      this.pendingDot.position.copy(anchorPos(this.pendingAnchor, _a));
    }

    // 1. Grapple Zip pull vector
    if (this.zipTarget) {
      this.zipAge += dt;
      const hand = _a.set(heroPos.x, heroPos.y + 1.25, heroPos.z);
      this.orientCable(this.zipCable, hand, this.zipTarget);
      const to = _d.subVectors(this.zipTarget, heroPos);
      const dist = to.length();
      if (dist < 2.2 || this.zipAge > 2.8) {
        arrived = true;
        this.cancelZip();
      } else {
        zipPull = to.multiplyScalar(28 / dist);
        // Slight upward lift so player clears roof lips smoothly
        zipPull.y += 3.2;
      }
    }

    // 2. Dual-Tether retracting physics spring simulation
    for (let i = this.tethers.length - 1; i >= 0; i--) {
      const t = this.tethers[i];
      t.age += dt;
      const pa = anchorPos(t.a, _a), pb = anchorPos(t.b, _b);
      this.orientCable(t.mesh, pa, pb);
      const dist = pa.distanceTo(pb);
      if (t.age > 9 || dist > 62) {
        this.group.remove(t.mesh);
        this.tethers.splice(i, 1);
        continue;
      }
      // Retract continuously and apply spring impulse to dynamic bodies
      t.restLen = Math.max(0.8, t.restLen - dt * 11.5);
      if (dist > t.restLen) {
        const dir = _d.subVectors(pb, pa).multiplyScalar(1 / Math.max(dist, 0.01));
        const pull = Math.min(28, (dist - t.restLen) * 3.8 + 7.5);
        if (t.a.body && t.a.body.isEnabled()) {
          t.a.body.wakeUp();
          const lv = t.a.body.linvel();
          const k = Math.min(1, 900 / Math.max(120, t.a.body.mass()));
          t.a.body.setLinvel({
            x: lv.x + dir.x * pull * dt * 5.2 * k,
            y: lv.y + (dir.y * pull + 3.2) * dt * 4.5 * k,
            z: lv.z + dir.z * pull * dt * 5.2 * k,
          }, true);
        }
        if (t.b.body && t.b.body.isEnabled()) {
          t.b.body.wakeUp();
          const lv = t.b.body.linvel();
          const k = Math.min(1, 900 / Math.max(120, t.b.body.mass()));
          t.b.body.setLinvel({
            x: lv.x - dir.x * pull * dt * 5.2 * k,
            y: lv.y + (-dir.y * pull + 3.2) * dt * 4.5 * k,
            z: lv.z - dir.z * pull * dt * 5.2 * k,
          }, true);
        }
        if (dist < 3.4 && t.age > 0.6) {
          // Explosive snap once pulled together!
          this.marks.puff(2, (pa.x + pb.x) * 0.5, (pa.y + pb.y) * 0.5, (pa.z + pb.z) * 0.5, 14, 5.2, 0.2, 0.45);
          this.noise.crash('metal', 0.55);
          this.group.remove(t.mesh);
          this.tethers.splice(i, 1);
        }
      }
    }

    // 3. Personal Jetpack fuel & exhaust VFX
    if (jetHolding && !this.zipTarget && this.jetFuel > 0.04) {
      this.jetActive = true;
      this.jetFuel = Math.max(0, this.jetFuel - dt * 0.26);
      if (Math.random() < dt * 42) {
        this.marks.puff(5, heroPos.x, heroPos.y + 0.75, heroPos.z, 2, 1.8, 0.28, 0.28, 0, 0, 0, -2.8);
      }
    } else {
      this.jetActive = false;
      this.jetFuel = Math.min(1, this.jetFuel + dt * (grounded ? 0.55 : 0.08));
    }

    return { zipPull, arrived };
  }
}

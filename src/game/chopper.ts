import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import { GROUP, type Physics } from './physics';

/* Phase C: 3-5 Star Aerial Security Patrol Helicopter with Volumetric Searchlight Cone +
   4-5 Star Dynamic Rapier Physical Roadblocks (smashable traffic barriers & striped cones). */

const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const INST_VERT = /* glsl */ `attribute vec4 tint; varying vec4 vT; varying vec3 vN, vW, vL; void main(){ vT = tint; vL = position; mat4 M = modelMatrix * instanceMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

type BlockPiece = { body: RigidBody; w: number; h: number; d: number; r: number; g: number; b: number };
const ROADBLOCK_SITES: { sx: number; sy: number; yaw: number }[] = [
  { sx: 14, sy: 255, yaw: 0 },
  { sx: 14, sy: 418, yaw: 0 },
  { sx: 46, sy: 337, yaw: Math.PI / 2 },
  { sx: 330, sy: 263, yaw: Math.PI / 2 },
];

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _down = new THREE.Vector3(0, -1, 0), _dir = new THREE.Vector3();

export class PatrolChopper {
  readonly group = new THREE.Group();
  private heli = new THREE.Group();
  private rotor = new THREE.Group();
  private cone!: THREE.Mesh;
  private spot!: THREE.Mesh;
  readonly pos = new THREE.Vector3(wx(349), 65, wz(75));
  readonly spotPos = new THREE.Vector3();
  active = false;
  illuminated = false;
  private orbit = 0;
  private rotAng = 0;

  // Dynamic Rapier roadblocks (spawned at 4-5 stars)
  private blocksActive = false;
  private blocks: BlockPiece[] = [];
  private blockMesh: THREE.InstancedMesh | null = null;
  private blockTint: THREE.InstancedBufferAttribute | null = null;

  constructor(private live: LivePass, private ph: Physics | null) {
    this.buildHeli();
    this.buildSearchlight();
    this.group.visible = false;
    live.scene.add(this.group);
  }

  private solidMat(hex: string, em = 0) {
    const c = new THREE.Color(hex);
    return new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms, uCol: { value: c }, uEm: { value: em } },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} uniform vec3 uCol; uniform float uEm; varying vec3 vN, vW;
        void main(){
          float g = hidden(0.05); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          float nl = max(dot(n, dir), 0.0);
          vec3 lit = uCol * (skyC * 0.65 + sunC * nl * 0.9) + uCol * uEm;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private buildHeli() {
    const navy = this.solidMat('#12223d');
    const white = this.solidMat('#eef2f6');
    const dark = this.solidMat('#1b222e');
    const glass = this.solidMat('#0f2c47', 0.14);
    const chrome = this.solidMat('#b6c2d1');
    const siren = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL;
        void main(){
          float g = hidden(0.05); if (g <= 0.01) discard;
          float flip = step(0.5, fract(time * 4.8));
          vec3 red = vec3(2.6, 0.22, 0.18), blue = vec3(0.22, 0.72, 2.6);
          vec3 c = mix(red, blue, vL.x > 0.0 ? flip : 1.0 - flip);
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      ...BLEND,
    });

    // Sculpted teardrop tactical fuselage & white security livery belt
    const podGeo = new THREE.SphereGeometry(1.08, 18, 12);
    podGeo.scale(0.98, 0.78, 2.38);
    const hull = new THREE.Mesh(podGeo, navy);
    hull.position.set(0, 1.32, 0.25);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.03, 0.34, 16), white);
    belt.scale.set(0.98, 1, 2.15);
    belt.position.set(0, 1.32, 0.2);

    const canopyGeo = new THREE.SphereGeometry(0.96, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    canopyGeo.scale(0.92, 0.72, 1.55);
    const canopy = new THREE.Mesh(canopyGeo, glass);
    canopy.position.set(0, 1.38, 1.28);
    canopy.rotation.x = 0.24;

    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 2.4, 10).rotateX(Math.PI / 2), dark);
    cowl.scale.set(1.2, 0.65, 1);
    cowl.position.set(0, 2.12, -0.1);

    // Tapered tail boom + swept vertical fin + Fenestron ducted tail ring
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 4.7, 10).rotateX(Math.PI / 2), navy);
    boom.position.set(0, 1.55, -3.7);
    const hfin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.09, 0.48), white);
    hfin.position.set(0, 1.55, -4.55);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 0.88), white);
    fin.position.set(0, 2.08, -5.85);
    fin.rotation.x = -0.25;
    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.1, 8, 18).rotateY(Math.PI / 2), white);
    shroud.position.set(0, 1.85, -5.8);

    // Curved landing skids & gimballed searchlight turret pod under nose
    for (const sx of [-1.12, 1.12]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.0, 8).rotateX(Math.PI / 2), chrome);
      skid.position.set(sx, 0.14, 0.3);
      this.heli.add(skid);
      for (const sz of [-0.6, 1.2]) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), dark);
        st.position.set(sx * 0.92, 0.55, sz);
        st.rotation.z = sx > 0 ? 0.35 : -0.35;
        this.heli.add(st);
      }
    }
    const turret = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), dark);
    turret.position.set(0, 0.52, 1.55);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.34), siren);
    bar.position.set(0, 0.62, 1.15);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.52, 10), chrome);
    mast.position.set(0, 2.58, 0.05);
    this.rotor.position.set(0, 2.86, 0.05);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 4.8), dark);
      b.position.z = 2.4;
      const pv = new THREE.Group();
      pv.rotation.y = (i * Math.PI) / 2;
      pv.add(b);
      this.rotor.add(pv);
    }
    const blurMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.05); if (g <= 0.01) discard;
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          if (r > 1.0 || r < 0.1) discard;
          float sweep = 0.55 + 0.45 * sin(atan(p.y, p.x) * 4.0 + time * 44.0);
          float a = smoothstep(1.0, 0.78, r) * smoothstep(0.1, 0.26, r) * sweep * 0.32 * g;
          if (a < 0.005) discard;
          gl_FragColor = vec4(film(vec3(0.22, 0.34, 0.52)) * a, a);
        }`,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...BLEND,
    });
    const blur = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6).rotateX(-Math.PI / 2), blurMat);
    blur.position.set(0, 2.88, 0.05);
    blur.renderOrder = 4;

    this.heli.add(hull, belt, canopy, cowl, boom, hfin, fin, shroud, turret, bar, mast, this.rotor, blur);
    this.group.add(this.heli);
  }

  private buildSearchlight() {
    // Translucent volumetric cone stretching from heli belly to ground spot
    const coneGeo = new THREE.ConeGeometry(1, 1, 20, 1, true);
    coneGeo.translate(0, -0.5, 0);
    const coneMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv; varying vec3 vN, vW;
        void main(){
          float g = hidden(0.08); if (g <= 0.01) discard;
          vec3 n = normalize(vN), ray = normalize(eye - vW);
          float fres = pow(abs(dot(n, ray)), 1.35);
          float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.1, vUv.y);
          float nightBoost = mix(0.24, 0.52, clamp(lamps, 0.0, 1.0));
          float a = fres * fade * nightBoost * g;
          if (a < 0.005) discard;
          vec3 col = vec3(1.15, 1.28, 1.45);
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...BLEND,
    });
    this.cone = new THREE.Mesh(coneGeo, coneMat);
    this.cone.renderOrder = 5;

    const spotMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.06); if (g <= 0.01) discard;
          float r = length(vUv * 2.0 - 1.0);
          if (r > 1.0) discard;
          float glow = smoothstep(1.0, 0.15, r);
          float rim = smoothstep(0.95, 0.85, r) * smoothstep(0.75, 0.85, r);
          float a = (glow * mix(0.32, 0.62, clamp(lamps, 0.0, 1.0)) + rim * 0.45) * g;
          vec3 col = mix(vec3(1.1, 1.25, 1.45), vec3(1.4, 0.45, 0.35), rim * step(0.5, fract(time * 4.0)));
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      depthWrite: false,
      ...BLEND,
    });
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), spotMat);
    this.spot.renderOrder = 4;
    this.group.add(this.cone, this.spot);
  }

  private spawnRoadblocks() {
    if (this.blocksActive || !this.ph) return;
    this.blocksActive = true;
    const E = this.ph.E;
    const list: BlockPiece[] = [];
    for (const site of ROADBLOCK_SITES) {
      const cx = wx(site.sx), cz = wz(site.sy), s = Math.sin(site.yaw), c = Math.cos(site.yaw);
      // 3 smashable striped barriers + 4 cones across the road width
      for (const off of [-4.2, 0, 4.2]) {
        const bx = cx + c * off, bz = cz - s * off;
        const by = this.ph.floor(bx, bz) + 0.55;
        const q = new THREE.Quaternion().setFromAxisAngle(_up, site.yaw);
        const body = this.ph.world.createRigidBody(
          E.RigidBodyDesc.dynamic().setTranslation(bx, by, bz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.4).setAngularDamping(0.6)
        );
        this.ph.world.createCollider(
          E.ColliderDesc.cuboid(1.1, 0.52, 0.22).setMass(26).setFriction(0.6).setRestitution(0.15).setCollisionGroups(GROUP.junk),
          body
        );
        list.push({ body, w: 2.2, h: 1.04, d: 0.44, r: 0.96, g: 0.34, b: 0.12 });
      }
      for (const off of [-6.2, -2.1, 2.1, 6.2]) {
        const bx = cx + c * off + s * 1.4, bz = cz - s * off + c * 1.4;
        const by = this.ph.floor(bx, bz) + 0.38;
        const body = this.ph.world.createRigidBody(
          E.RigidBodyDesc.dynamic().setTranslation(bx, by, bz).setLinearDamping(0.35).setAngularDamping(0.5)
        );
        this.ph.world.createCollider(
          E.ColliderDesc.cuboid(0.22, 0.36, 0.22).setMass(8).setFriction(0.55).setRestitution(0.25).setCollisionGroups(GROUP.junk),
          body
        );
        list.push({ body, w: 0.44, h: 0.72, d: 0.44, r: 1.0, g: 0.65, b: 0.08 });
      }
    }
    this.blocks = list;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const tints = new Float32Array(list.length * 4);
    list.forEach((b, i) => { tints[i * 4] = b.r; tints[i * 4 + 1] = b.g; tints[i * 4 + 2] = b.b; tints[i * 4 + 3] = 0.25; });
    this.blockTint = new THREE.InstancedBufferAttribute(tints, 4);
    geo.setAttribute('tint', this.blockTint);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: INST_VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec4 vT; varying vec3 vN, vW, vL;
        void main(){
          float g = hidden(0.03); if (g <= 0.01) discard;
          float stripe = step(0.5, fract((vL.x + vL.y) * 4.5));
          vec3 alb = mix(vT.rgb, vec3(0.95, 0.96, 0.98), stripe * 0.55);
          vec3 n = normalize(vN);
          float nl = max(dot(n, dir), 0.0);
          vec3 lit = alb * (skyC * 0.65 + sunC * nl * 0.9);
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
    this.blockMesh = new THREE.InstancedMesh(geo, mat, list.length);
    this.blockMesh.frustumCulled = false;
    this.blockMesh.renderOrder = 3;
    this.live.scene.add(this.blockMesh);
  }

  clearRoadblocks() {
    if (!this.blocksActive) return;
    this.blocksActive = false;
    if (this.ph) {
      for (const b of this.blocks) this.ph.world.removeRigidBody(b.body);
    }
    this.blocks = [];
    if (this.blockMesh) {
      this.live.scene.remove(this.blockMesh);
      this.blockMesh.geometry.dispose();
      (this.blockMesh.material as THREE.Material).dispose();
      this.blockMesh = null;
      this.blockTint = null;
    }
  }

  /** Expose dynamic roadblock bodies so Air Cannon / Gravity Gun can also hurl them! */
  getRoadblockBodies(): RigidBody[] {
    return this.blocks.map(b => b.body);
  }

  update(dt: number, stars: number, playerPos: THREE.Vector3, indoor: boolean): { active: boolean; illuminated: boolean; dist: number } {
    this.active = stars >= 3;
    this.group.visible = this.active;

    if (stars >= 4) this.spawnRoadblocks();
    else if (this.blocksActive) this.clearRoadblocks();

    // Sync instanced roadblock meshes from Rapier rigid bodies
    if (this.blockMesh && this.blocks.length) {
      for (let i = 0; i < this.blocks.length; i++) {
        const b = this.blocks[i], t = b.body.translation(), r = b.body.rotation();
        _m.compose(_p.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(b.w, b.h, b.d));
        this.blockMesh.setMatrixAt(i, _m);
      }
      this.blockMesh.instanceMatrix.needsUpdate = true;
    }

    if (!this.active) {
      this.illuminated = false;
      return { active: false, illuminated: false, dist: 999 };
    }

    // Orbit smoothly above and ahead of the player
    this.orbit += dt * (0.42 + (stars - 3) * 0.14);
    const alt = Math.max(38, playerPos.y + 30);
    const rad = stars >= 5 ? 24 : 32;
    const tx = playerPos.x + Math.cos(this.orbit) * rad;
    const tz = playerPos.z + Math.sin(this.orbit) * rad;
    const follow = 1 - Math.exp(-dt * (stars >= 5 ? 2.4 : 1.7));
    this.pos.x += (tx - this.pos.x) * follow;
    this.pos.y += (alt - this.pos.y) * follow;
    this.pos.z += (tz - this.pos.z) * follow;

    this.heli.position.copy(this.pos);
    const faceYaw = Math.atan2(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    this.heli.rotation.set(0.14, faceYaw, -0.18);
    this.rotAng += dt * 30;
    this.rotor.rotation.y = this.rotAng;

    // Searchlight beam sweeps smoothly toward player
    const sweep = 1 - Math.exp(-dt * (stars >= 5 ? 3.2 : 2.1));
    this.spotPos.x += (playerPos.x - this.spotPos.x) * sweep;
    this.spotPos.z += (playerPos.z - this.spotPos.z) * sweep;
    this.spotPos.y = Math.max(0.12, this.ph ? this.ph.floor(this.spotPos.x, this.spotPos.z) + 0.12 : 0.12);

    // Orient volumetric cone from chopper belly to ground spot (zero per-frame allocations)
    const belly = _p.set(this.pos.x, this.pos.y + 0.4, this.pos.z);
    _dir.subVectors(this.spotPos, belly);
    const len = Math.max(4, _dir.length());
    this.cone.position.copy(belly);
    this.cone.quaternion.setFromUnitVectors(_down, _dir.divideScalar(len));
    this.cone.scale.set(7.2, len, 7.2);
    this.spot.position.copy(this.spotPos);

    const beamDist = Math.hypot(playerPos.x - this.spotPos.x, playerPos.z - this.spotPos.z);
    this.illuminated = !indoor && beamDist < 7.8;
    return { active: true, illuminated: this.illuminated, dist: Math.hypot(this.pos.x - playerPos.x, this.pos.z - playerPos.z) };
  }
}

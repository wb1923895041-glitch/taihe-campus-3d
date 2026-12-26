import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Grid } from '../core/walk';
import { wx, wz } from '../world/layout';
import type { People } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec } from '../world/vehicles';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { GROUP, type Physics } from './physics';

/* Project GTA Pillar 2:
   - 2★-5★ Red/Blue Flashing Lightbar AI Patrol Interceptor SUVs (real Rapier rigid bodies, ram-able, oil-slidable, pedestrian-safe)
   - GTA-iconic "Pay 'n' Spray" neon drive-through respray garages (instant random metallic repaint, full repair, nitro refill & wanted clear) */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export type SprayBay = { id: string; name: string; sx: number; sy: number; x: number; z: number; yaw: number };
export const SPRAY_BAYS: SprayBay[] = [
  { id: 'guotai', name: '国泰路喷漆消星坊', sx: 27.5, sy: 384, x: wx(27.5), z: wz(384), yaw: 0 },
  { id: 'track', name: '北操场快修喷漆坊', sx: 319, sy: 142, x: wx(319), z: wz(142), yaw: Math.PI / 2 },
];

export const RESPRAY_COLORS = [
  '#e51d2e', '#ff6b00', '#ffd000', '#00d26a', '#00a8ff',
  '#7c3aed', '#ff2e93', '#f8fafc', '#14b8a6', '#f43f5e',
];

type Interceptor = {
  v: Vehicle;
  body: RigidBody;
  bar: THREE.Group;
  spinT: number;
  stuckT: number;
  flank: number;
  sirenT: number;
};

const SPAWN_PTS: [number, number][] = [
  [10.5, 220], [17.5, 260], [10.5, 445], [17.5, 480],
  [210, 338], [292, 336], [336, 264], [324, 158],
];

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);
const normAng = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type ChaseEvent = {
  resprayed?: { bay: SprayBay; color: string };
  rammed?: number;
  sirenLevel: number;
  pinned: boolean;
};

export class ChaseFleet {
  readonly group = new THREE.Group();
  readonly interceptors: Interceptor[] = [];
  private bayMeshes: THREE.Group[] = [];
  private sprayCd = 0;
  private spawnCd = 0;
  private sirenBeat = 0;
  private barMat!: THREE.ShaderMaterial;
  private frameMat!: THREE.ShaderMaterial;
  private active = false;

  constructor(
    private live: LivePass,
    private ph: Physics,
    private grid: Grid,
    private people: People,
    private traffic: Traffic,
    private marks: Marks,
    private noise: Noises,
  ) {
    this.buildMaterials();
    this.buildSprayBays();
    this.group.visible = false;
    live.scene.add(this.group);
  }

  show(on: boolean) {
    this.active = on;
    this.group.visible = on;
    if (!on) this.clearInterceptors();
  }

  private buildMaterials() {
    this.barMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float strobe = step(0.5, fract(time * 6.5));
          float sub = step(0.35, fract(time * 19.5));
          vec3 red = vec3(3.4, 0.18, 0.16);
          vec3 blue = vec3(0.18, 0.82, 3.6);
          vec3 mid = vec3(1.8, 1.9, 2.2) * sub;
          vec3 c = abs(vL.x) < 0.14 ? mid : mix(red, blue, vL.x > 0.0 ? strobe : 1.0 - strobe);
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      ...BLEND,
    });
    this.frameMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          vec3 v = normalize(eye - vW);
          float sunVis = sunny3(vW, n);
          float nl = max(dot(n, dir), 0.0) * sunVis;
          vec3 hVec = normalize(dir + v);
          float spec = pow(max(dot(n, hVec), 0.0), 42.0) * sunVis * 0.72;
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.4);
          vec3 bSky, bSun;
          float bk = bounce(vW, n, 0.0, bSky, bSun);
          vec3 amb = mix(skyC * 0.56, skyC * skyShare(bSky) + bSun * BACK, bk);
          vec3 lampL = lampLight(vW, n, 0.0) * lamps;
          vec3 base = vec3(0.16, 0.2, 0.26);
          vec3 lit = base * (amb + lampL + sunC * nl * 0.98) + skyC * (0.08 + fres * 0.35) + sunC * spec;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private buildSprayBays() {
    const neonMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vL;
        vec3 hueRgb(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float h = fract(time * 0.28 + vL.x * 0.12 + vL.y * 0.15);
          vec3 c = hueRgb(h) * (2.2 + 0.6 * sin(time * 5.0));
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      ...BLEND,
    });
    const chromeMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          vec3 v = normalize(eye - vW);
          float sunVis = sunny3(vW, n);
          float nl = max(dot(n, dir), 0.0) * sunVis;
          vec3 hVec = normalize(dir + v);
          float spec = pow(max(dot(n, hVec), 0.0), 64.0) * sunVis * 1.25;
          vec3 r = reflect(-v, n);
          vec3 env = mix(vec3(0.24, 0.28, 0.34), skyC * 1.25, clamp(r.y * 0.5 + 0.5, 0.0, 1.0));
          vec3 lit = vec3(0.68, 0.74, 0.82) * (skyC * 0.45 + sunC * nl * 0.65) + env * 0.55 + sunC * spec;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
    const warmLedMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT}
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 lit = vec3(2.4, 2.35, 2.05);
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
    const floorMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv; varying vec3 vN, vW;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          float sunVis = sunny3(vW, n);
          float nl = max(dot(n, dir), 0.0) * sunVis;
          // Crisp garage concrete slab with safety hazard border stripes
          float edge = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5));
          float border = smoothstep(0.42, 0.44, edge);
          float chev = step(0.5, fract((vUv.x + vUv.y) * 14.0));
          vec3 slab = mix(vec3(0.46, 0.49, 0.54), mix(vec3(0.12), vec3(0.95, 0.78, 0.1), chev), border);
          float grid = smoothstep(0.96, 1.0, max(abs(fract(vUv.x * 4.0) - 0.5) * 2.0, abs(fract(vUv.y * 4.0) - 0.5) * 2.0));
          slab *= (1.0 - grid * 0.18);
          vec3 bSky, bSun;
          float bk = bounce(vW, n, 0.0, bSky, bSun);
          vec3 amb = mix(skyC * 0.58, skyC * skyShare(bSky) + bSun * BACK, bk);
          vec3 lit = slab * (amb + lampLight(vW, n, 0.0) * lamps + sunC * nl * 0.95);
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float ring = smoothstep(0.98, 0.88, r) * smoothstep(0.68, 0.78, r);
          float pulse = 0.55 + 0.45 * sin(time * 4.5 - r * 8.0);
          float a = ring * pulse * 0.85 * g;
          if (a < 0.01) discard;
          vec3 c = mix(vec3(0.18, 0.95, 1.2), vec3(1.1, 0.35, 1.25), 0.5 + 0.5 * sin(time * 2.2));
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });

    let signMat: THREE.ShaderMaterial | null = null;
    if (typeof document !== 'undefined') {
      const signCanvas = document.createElement('canvas');
      signCanvas.width = 512; signCanvas.height = 128;
      const ctx = signCanvas.getContext('2d')!;
      ctx.fillStyle = 'rgba(10, 15, 28, 0.94)';
      ctx.beginPath(); ctx.roundRect(4, 4, 504, 120, 16); ctx.fill();
      ctx.lineWidth = 6; ctx.strokeStyle = '#38bdf8'; ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#38bdf8'; ctx.font = '900 34px "Microsoft YaHei", sans-serif';
      ctx.fillText("PAY 'N' SPRAY · 喷漆消星", 256, 46);
      ctx.fillStyle = '#facc15'; ctx.font = '700 24px "Microsoft YaHei", sans-serif';
      ctx.fillText('驾车冲入：瞬间换漆 · 全修 · 满氮气 · 消星', 256, 92);
      const signTex = new THREE.CanvasTexture(signCanvas);
      signTex.colorSpace = THREE.NoColorSpace;
      signMat = new THREE.ShaderMaterial({
        uniforms: { ...this.live.uniforms, face: { value: signTex } },
        vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; void main(){ vec4 c = texture2D(face, q); float g = hidden(0.05) * c.a; if (g < 0.01) discard; gl_FragColor = vec4(c.rgb * g, g); }`,
        ...BLEND, side: THREE.DoubleSide, depthWrite: false,
      });
    }

    for (const bay of SPRAY_BAYS) {
      const g = new THREE.Group();
      const y = this.ph.floor(bay.x, bay.z);
      g.position.set(bay.x, y, bay.z);
      g.rotation.y = bay.yaw;

      // Textured hazard-striped concrete service bay floor
      const slab = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.06, 7.2), floorMat);
      slab.position.set(0, 0.015, 0);
      g.add(slab);

      // 4 heavy steel H-beam corner columns + concrete bollards + neon edge tubes (wide 6.4m clearance, 4.5m tall)
      for (const sx of [-3.35, 3.35]) {
        for (const sz of [-2.85, 2.85]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.5, 0.42), this.frameMat);
          post.position.set(sx, 2.25, sz);
          const foot = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.35, 0.66), chromeMat);
          foot.position.set(sx, 0.18, sz);
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.1, 0.12), neonMat);
          strip.position.set(sx * 0.93, 2.25, sz);
          g.add(post, foot, strip);
        }
        // Horizontal side eaves girder connecting front & rear columns
        const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.45, 6.4), this.frameMat);
        sideBeam.position.set(sx, 4.55, 0);
        g.add(sideBeam);
      }

      // Overhanging architectural corrugated metal garage canopy roof + fascia trim + warm recessed bay lights
      const roof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.32, 7.4), this.frameMat);
      roof.position.set(0, 4.86, 0);
      for (let rx = -3.4; rx <= 3.4; rx += 0.85) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 7.45), chromeMat);
        rib.position.set(rx, 5.06, 0);
        g.add(rib);
      }
      for (const lz of [-1.6, 0, 1.6]) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.08, 0.24), warmLedMat);
        led.position.set(0, 4.66, lz);
        g.add(led);
      }

      // Front & rear neon fascia beams + double-sided illuminated signboards
      for (const sz of [-3.15, 3.15]) {
        const topNeon = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.14, 0.16), neonMat);
        topNeon.position.set(0, 4.52, sz);
        g.add(topNeon);
      }
      if (signMat) {
        const signFront = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.45), signMat);
        signFront.position.set(0, 5.75, 3.25);
        const signBack = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.45), signMat);
        signBack.position.set(0, 5.75, -3.25);
        signBack.rotation.y = Math.PI;
        g.add(signFront, signBack);
      }

      // Twin interior chrome robotic spray-paint nozzle arches
      for (const az of [-1.25, 1.25]) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.09, 8, 22, Math.PI), chromeMat);
        arch.position.set(0, 1.45, az);
        g.add(arch);
        for (let k = 1; k <= 5; k++) {
          const a = (k / 6) * Math.PI;
          const noz = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 8), this.frameMat);
          noz.position.set(Math.cos(a) * 2.82, 1.45 + Math.sin(a) * 2.82, az);
          noz.rotation.z = a + Math.PI / 2;
          g.add(noz);
        }
      }

      const pad = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8).rotateX(-Math.PI / 2), ringMat);
      pad.position.set(0, 0.06, 0);

      g.add(roof, pad);
      this.group.add(g);
      this.bayMeshes.push(g);
    }
  }

  private makeLightbar(): THREE.Group {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.24), this.frameMat);
    base.position.set(0, 1.82, 0.12);
    const lights = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.2), this.barMat);
    lights.position.set(0, 1.9, 0.12);
    // Heavy front ramming bullbar
    const bull = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.36, 0.14), this.frameMat);
    bull.position.set(0, 0.62, 2.38);
    g.add(base, lights, bull);
    return g;
  }

  getBodies(): RigidBody[] {
    return this.interceptors.map(ic => ic.body);
  }

  /** Spin out interceptors caught in a Foam Oil Slick */
  spinOut(x: number, z: number, radius: number): number {
    let hit = 0;
    for (const ic of this.interceptors) {
      const p = ic.body.translation();
      if (Math.hypot(p.x - x, p.z - z) > radius) continue;
      ic.spinT = 2.6;
      ic.body.wakeUp();
      const dir = Math.random() < 0.5 ? 1 : -1;
      ic.body.setAngvel({ x: 0, y: dir * 6.8, z: 0 }, true);
      this.marks.puff(0, p.x, p.y + 0.35, p.z, 10, 3.2, 0.45, 0.85);
      hit++;
    }
    return hit;
  }

  clearInterceptors() {
    for (const ic of this.interceptors) {
      this.ph.world.removeRigidBody(ic.body);
      this.group.remove(ic.bar);
      ic.v.pos.set(0, -100, 950);
      ic.v.v = 0;
      ic.v.flags &= ~1;
      const idx = this.traffic.all.indexOf(ic.v);
      if (idx >= 0) this.traffic.all.splice(idx, 1);
    }
    this.interceptors.length = 0;
  }

  private spawnOne(px: number, pz: number, cam: THREE.Camera | null) {
    let best: [number, number] | null = null;
    let bestScore = Infinity;
    const look = cam ? cam.getWorldDirection(new THREE.Vector3()) : null;
    for (const [sx, sy] of SPAWN_PTS) {
      const x = wx(sx), z = wz(sy);
      const d = Math.hypot(x - px, z - pz);
      if (d < 34 || d > 170) continue;
      if (this.interceptors.some(ic => Math.hypot(ic.v.pos.x - x, ic.v.pos.z - z) < 16)) continue;
      // Prefer spawning slightly behind or around a corner
      const behind = look && (look.x * (x - px) + look.z * (z - pz)) < 0 ? 0.65 : 1.0;
      const sc = d * behind;
      if (sc < bestScore) { bestScore = sc; best = [x, z]; }
    }
    if (!best) return;
    const [x, z] = best;
    const yaw = Math.atan2(px - x, pz - z);
    const y = Math.max(0.04, this.ph.floor(x, z));
    // Tactical dark navy/white patrol SUV (kind 1)
    const v = this.traffic.park(1, x, z, yaw, '#12243f');
    v.flags |= 1 | 4; // engine on + high beams
    const c = carSpec(1);
    const E = this.ph.E;
    const body = this.ph.world.createRigidBody(
      E.RigidBodyDesc.dynamic()
        .setTranslation(x, y + 0.05, z)
        .setRotation(_q.setFromAxisAngle(_up, yaw))
        .setLinearDamping(0.42)
        .setAngularDamping(2.1)
        .setCcdEnabled(true),
    );
    this.ph.world.createCollider(
      E.ColliderDesc.roundCuboid(c.W / 2 - 0.06, 0.56, c.L / 2 - 0.06, 0.08)
        .setTranslation(0, 0.66, 0)
        .setMass(1750)
        .setFriction(0.55)
        .setRestitution(0.24)
        .setCollisionGroups(GROUP.car),
      body,
    );
    const bar = this.makeLightbar();
    bar.position.set(x, y, z);
    bar.rotation.y = yaw;
    this.group.add(bar);
    const flank = (this.interceptors.length % 2 === 0 ? 1 : -1) * (2.6 + Math.random() * 1.4);
    this.interceptors.push({ v, body, bar, spinT: 0, stuckT: 0, flank, sirenT: Math.random() * 2 });
  }

  private pedestrianAhead(x: number, z: number, sx: number, sz: number): boolean {
    for (const q of this.people.list) {
      const dx = q.pos.x - x, dz = q.pos.z - z;
      if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
      const along = dx * sx + dz * sz;
      if (along < 0 || along > 8.5) continue;
      const side = Math.abs(dx * sz - dz * sx);
      if (side < 2.2) return true;
    }
    return false;
  }

  update(
    dt: number,
    stars: number,
    px: number,
    py: number,
    pz: number,
    pvx: number,
    pvz: number,
    playerCar: Vehicle | null,
    playerSpeed: number,
    cam: THREE.Camera | null,
  ): ChaseEvent {
    const out: ChaseEvent = { sirenLevel: 0, pinned: false };
    if (!this.active) return out;
    if (this.sprayCd > 0) this.sprayCd -= dt;

    // 1. Check Pay 'n' Spray drive-through garages
    if (playerCar && this.sprayCd <= 0) {
      for (const bay of SPRAY_BAYS) {
        if (Math.hypot(px - bay.x, pz - bay.z) < 4.6 && Math.abs(py - this.ph.floor(bay.x, bay.z)) < 3.0) {
          this.sprayCd = 6.0;
          const color = RESPRAY_COLORS[Math.floor(Math.random() * RESPRAY_COLORS.length)];
          const col = new THREE.Color(color).convertLinearToSRGB();
          playerCar.paint.set(col.r, col.g, col.b, playerCar.kind === 5 ? 0.78 : 0.36);
          playerCar.hurt = undefined;
          // Dramatic paint mist cloud
          this.marks.puff(0, bay.x, py + 1.0, bay.z, 26, 5.2, 0.75, 1.35);
          this.marks.puff(6, bay.x, py + 1.4, bay.z, 22, 4.8, 0.32, 1.1, 0, 0, Math.random(), 2.2);
          this.noise.repair();
          out.resprayed = { bay, color };
          break;
        }
      }
    }

    // 2. Maintain target interceptor count for 2★..5★
    const want = stars >= 5 ? 4 : stars === 4 ? 3 : stars === 3 ? 2 : stars === 2 ? 1 : 0;
    if (want === 0) {
      if (this.interceptors.length > 0) this.clearInterceptors();
      return out;
    }
    this.spawnCd -= dt;
    if (this.interceptors.length < want && this.spawnCd <= 0) {
      this.spawnOne(px, pz, cam);
      this.spawnCd = 1.6;
    } else if (this.interceptors.length > want) {
      const far = this.interceptors.pop()!;
      this.ph.world.removeRigidBody(far.body);
      this.group.remove(far.bar);
      const idx = this.traffic.all.indexOf(far.v);
      if (idx >= 0) this.traffic.all.splice(idx, 1);
    }

    // 3. Step interceptor AI & sync visuals
    let closest = 999;
    const maxSpd = 19 + stars * 3.4; // 25.8 m/s at 2★ up to 36 m/s (130 km/h) at 5★
    for (const ic of this.interceptors) {
      const p = ic.body.translation();
      const rot = ic.body.rotation();
      const lv = ic.body.linvel();
      _q.set(rot.x, rot.y, rot.z, rot.w);
      _e.setFromQuaternion(_q, 'YXZ');
      const yaw = _e.y;
      const sx = Math.sin(yaw), sz = Math.cos(yaw);
      const fwdSpd = lv.x * sx + lv.z * sz;
      const dx = px - p.x, dz = pz - p.z;
      const dist = Math.hypot(dx, dz);
      closest = Math.min(closest, dist);

      // Respawn closer if way too far behind
      if (dist > 195) {
        const sp = SPAWN_PTS.find(([ax, ay]) => {
          const d = Math.hypot(wx(ax) - px, wz(ay) - pz);
          return d > 42 && d < 120;
        });
        if (sp) {
          const nx = wx(sp[0]), nz = wz(sp[1]), ny = Math.max(0.05, this.ph.floor(nx, nz));
          ic.body.setTranslation({ x: nx, y: ny + 0.05, z: nz }, true);
          ic.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          ic.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          ic.body.setRotation(_q.setFromAxisAngle(_up, Math.atan2(px - nx, pz - nz)), true);
        }
        continue;
      }

      // Upright stabilizing torque so cars recover after big crashes
      const upright = 1 - 2 * (rot.x * rot.x + rot.z * rot.z);
      if (upright < 0.45 && Math.hypot(lv.x, lv.y, lv.z) < 2.2) {
        ic.stuckT += dt;
        if (ic.stuckT > 2.2) {
          ic.stuckT = 0;
          ic.body.setTranslation({ x: p.x, y: Math.max(p.y, this.ph.floor(p.x, p.z)) + 0.25, z: p.z }, true);
          ic.body.setRotation(_q.setFromAxisAngle(_up, yaw), true);
          ic.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      } else {
        ic.stuckT = Math.max(0, ic.stuckT - dt);
      }

      // If spinning out on Foam Oil Slick: lose traction & smoke tires
      if (ic.spinT > 0) {
        ic.spinT -= dt;
        if (Math.random() < dt * 16) this.marks.puff(0, p.x, p.y + 0.2, p.z, 2, 1.4, 0.38, 0.6);
      } else if (upright > 0.72 && p.y < this.ph.floor(p.x, p.z) + 0.9) {
        // Lead target with flanking offset so multiple patrol SUVs box the player in
        const leadT = Math.min(1.1, dist / 24);
        const tx = px + pvx * leadT + (dist < 22 ? Math.cos(yaw) * ic.flank : 0);
        const tz = pz + pvz * leadT - (dist < 22 ? Math.sin(yaw) * ic.flank : 0);
        let wantYaw = Math.atan2(tx - p.x, tz - p.z);

        // Simple 2-ray obstacle avoidance against blocked campus walls
        const probe = 6.5;
        if (this.grid.blocked(p.x + sx * probe, p.z + sz * probe)) {
          const leftClear = !this.grid.blocked(p.x + Math.sin(yaw + 0.65) * probe, p.z + Math.cos(yaw + 0.65) * probe);
          const rightClear = !this.grid.blocked(p.x + Math.sin(yaw - 0.65) * probe, p.z + Math.cos(yaw - 0.65) * probe);
          if (leftClear && !rightClear) wantYaw = yaw + 0.9;
          else if (rightClear && !leftClear) wantYaw = yaw - 0.9;
          else wantYaw = yaw + (ic.flank > 0 ? 1.1 : -1.1);
        }

        const err = normAng(wantYaw - yaw);
        const ped = this.pedestrianAhead(p.x, p.z, sx, sz);
        const targetSpd = ped ? 0 : dist < 7 ? Math.max(4, Math.abs(playerSpeed) * 0.95) : maxSpd * Math.max(0.35, Math.cos(err));
        const accel = ped ? -22 : targetSpd > fwdSpd ? 13.5 : -10;
        const nextFwd = Math.max(-4, fwdSpd + accel * dt);

        // Damp lateral velocity for crisp cornering grip
        const lat = lv.x * sz - lv.z * sx;
        const nextLat = lat * Math.exp(-dt * 5.5);
        ic.body.wakeUp();
        ic.body.setLinvel({
          x: sx * nextFwd + sz * nextLat,
          y: lv.y,
          z: sz * nextFwd - sx * nextLat,
        }, true);
        ic.body.setAngvel({
          x: 0,
          y: THREE.MathUtils.clamp(err * 3.8, -2.8, 2.8) * (Math.abs(nextFwd) > 0.6 ? 1 : 0.25),
          z: 0,
        }, true);
        ic.v.brake = ped || accel < -2 ? 1 : 0;
      }

      // Check pinning/ramming against slow player
      if (dist < 4.9 && Math.abs(playerSpeed) < 2.6 && py < p.y + 2.2) out.pinned = true;

      // Sync Traffic instanced vehicle & roof lightbar
      ic.v.pos.set(p.x, p.y, p.z);
      ic.v.yaw = yaw;
      ic.v.v = fwdSpd;
      ic.v.roll += fwdSpd * dt;
      (ic.v.lie ??= new THREE.Vector4()).set(_e.x, _e.z, THREE.MathUtils.clamp(normAng(Math.atan2(dx, dz) - yaw) * 0.5, -0.45, 0.45), 0);
      ic.bar.position.set(p.x, p.y, p.z);
      ic.bar.quaternion.copy(_q);
    }

    // Siren & dynamic chase rhythm feedback
    out.sirenLevel = closest < 75 ? THREE.MathUtils.clamp(1 - closest / 75, 0.15, 1) : 0;
    this.sirenBeat -= dt;
    if (out.sirenLevel > 0.12 && this.sirenBeat <= 0) {
      this.sirenBeat = Math.max(0.42, 0.95 - stars * 0.1);
      this.noise.sirenPulse?.(stars, out.sirenLevel);
    }
    return out;
  }
}

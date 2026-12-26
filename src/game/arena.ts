import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { Vehicle } from '../world/traffic';
import { LANE, PLACED, hueNow, starRow, starsFor, type Feat } from './feats';
import type { Drive } from './drive';
import { Beacon, type Noises } from './fx';
import type { Marks } from './marks';
import { GROUP, type Physics } from './physics';

/* What stands about for the challenges: a sign over each of them with the best result so far, rings on the road, ten giant pins on the sports ground,
   and the coloured light under the player's own car. The place of the pins is made up, like the ramps. */
const FAR = 150, TALL = 2.1, WIDE = 0.42, PINS: [number, number][] = [];
for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) PINS.push([(i - row / 2) * 2.3, -row * 2]);
const COLOR = { jump: '#ff8a2a', speed: '#4aa8ff', drift: '#ff5fa8', bowl: '#ffcf3f', land: '#ff5a4d', glide: '#4aa8ff' } as const;
const GLOW = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const HUE = `vec3 hueRgb(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }`;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();

type Sign = { feat: Feat; mesh: THREE.Mesh; g: CanvasRenderingContext2D; tex: THREE.CanvasTexture; said: string; ring: Beacon | null };
export class Arena {
  private group = new THREE.Group(); private signs: Sign[] = []; private pins: THREE.InstancedMesh; private stand: THREE.Vector3[] = []; private bodies: RigidBody[] = []; private hit = 0; private wait = 0; private due = 0; private down = 0; private fair = false; private on = false;
  private under: THREE.Mesh; private hue = { value: 0 }; private t = 0;
  /** the pins have come to rest after a throw: how many fell */ onBowl: ((n: number) => void) | null = null;

  constructor(private live: LivePass, private ph: Physics, private marks: Marks, private noise: Noises) {
    // a pin, turned on a lathe; its foot at y = 0
    const line: [number, number][] = [[0, 0], [0.20, 0], [0.25, 0.10], [0.37, 0.50], [0.42, 0.78], [0.36, 1.14], [0.21, 1.46], [0.165, 1.62], [0.20, 1.80], [0.215, 1.92], [0.17, 2.04], [0.08, 2.095], [0, TALL]], g = new THREE.LatheGeometry(line.map(p => new THREE.Vector2(...p)), 20);
    this.pins = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: live.uniforms, toneMapped: false,
      vertexShader: `varying vec3 vN, vW, vL; void main(){ vL = position; mat4 M = modelMatrix * instanceMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW, vL; void main(){ float gone = hidden(0.03); if (gone <= 0.01) discard; float y = vL.y, f = fwidth(y) + 1e-4, band = clamp(0.5 - (abs(abs(y - 1.52) - 0.09) - 0.034) / f, 0.0, 1.0); vec3 alb = mix(vec3(0.80, 0.79, 0.75), vec3(0.62, 0.03, 0.035), band), n = normalize(vN), ray = normalize(vW - eye), gs, gb;
        float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW, n) : 0.0; vec3 amb = skyC * mix(0.5, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y); float gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk); if (lamps > 0.0) amb += lamps * lampLight(vW, n, 0.1);
        vec3 lit = alb * (amb + sunC * nl * sh) + sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), 120.0) * 0.5 + skyC * 0.10 * pow(1.0 - max(dot(n, -ray), 0.0), 4.0); gl_FragColor = vec4(film(lit) * gone, gone); }` }), PINS.length);
    this.pins.frustumCulled = false; for (const [a, b] of PINS) { const x = wx(LANE.sx) + a, z = wz(LANE.pins) + b; this.stand.push(new THREE.Vector3(x, ph.floor(x, z), z)); } this.upright(); this.group.add(this.pins);
    for (const feat of PLACED) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 176; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6 * 176 / 512), new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, face: { value: tex } }, ...GLOW, vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; void main(){ vec4 c = texture2D(face, q); float g = hidden(0.05) * c.a; if (g < 0.01) discard; gl_FragColor = vec4(c.rgb * g, g); }` }));
      mesh.position.set(feat.x, ph.floor(feat.x, feat.z) + (feat.kind === 'speed' || feat.kind === 'drift' ? 4.6 : 5.2), feat.z); mesh.renderOrder = 3; mesh.visible = false; live.scene.add(mesh);
      this.signs.push({ feat, mesh, g: c.getContext('2d')!, tex, said: '', ring: feat.kind === 'speed' || feat.kind === 'drift' ? new Beacon(live) : null });
    }
    this.under = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, hue: this.hue }, ...GLOW, vertexShader: 'varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIVE_LIGHT} ${HUE} uniform float hue; varying vec2 q; void main(){ vec2 e = max(abs(q) - vec2(0.50, 0.68), 0.0) / vec2(0.50, 0.32); float a = pow(max(0.0, 1.0 - length(e)), 1.8) * hidden(0.04); if (a < 0.004) discard; vec3 c = mix(hueRgb(hue), vec3(1.0), 0.12); gl_FragColor = vec4(c * a * mix(0.42, 1.0, clamp(lamps * 2.0, 0.0, 1.0)), 0.0); }` }));
    this.under.renderOrder = 1; this.under.visible = false; this.group.visible = false; live.scene.add(this.group, this.under); live.casters.push(this.group);
  }
  show(on: boolean) { this.on = on; if (on) return; this.group.visible = this.under.visible = false; for (const s of this.signs) { s.mesh.visible = false; s.ring?.off(); } this.clear(); }

  /* ---- the pins ---- */
  private upright() { this.stand.forEach((p, i) => this.pins.setMatrixAt(i, _m.makeTranslation(p.x, p.y, p.z))); this.pins.instanceMatrix.needsUpdate = true; }
  private clear() { for (const b of this.bodies) this.ph.world.removeRigidBody(b); this.bodies = []; this.hit = this.wait = this.down = 0; }
  /** all ten stand again */
  tidy() { this.clear(); this.upright(); this.due = 0; }
  private place() {
    const E = this.ph.E, hull: number[] = []; for (const [r, y] of [[0.22, 0], [WIDE, 0.6], [WIDE, 0.95], [0.2, 1.5], [0.2, 2.0]]) for (let k = 0; k < 10; k++) hull.push(Math.cos(k * 0.6283) * r, y, Math.sin(k * 0.6283) * r);
    for (const p of this.stand) { const b = this.ph.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + 0.005, p.z).setLinearDamping(0.12).setAngularDamping(0.5).setCcdEnabled(true)); this.ph.world.createCollider(E.ColliderDesc.convexHull(new Float32Array(hull))!.setMassProperties(22, { x: 0, y: 0.72, z: 0 }, { x: 6, y: 1.6, z: 6 }, { x: 0, y: 0, z: 0, w: 1 }).setFriction(0.5).setRestitution(0.35).setCollisionGroups(GROUP.junk), b); b.sleep(); this.bodies.push(b); }
  }
  private roll(dt: number, x: number, z: number, d4: Drive | null) {
    const c = this.stand[4], d = Math.hypot(x - c.x, z - c.z); this.due -= dt;
    if (this.due <= 0) { this.due = 0.3; if (!this.bodies.length && d < 42 && this.ph.laid(c.x, c.z)) this.place(); else if (this.bodies.length && d > 90) this.tidy(); }
    if (!this.bodies.length) return; let moved = false, n = 0;
    this.bodies.forEach((b, i) => {
      const p = b.translation(), r = b.rotation(), s = this.stand[i]; if (!b.isSleeping()) { moved = true; this.pins.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q.set(r.x, r.y, r.z, r.w), _one)); }
      if (1 - 2 * (r.x * r.x + r.z * r.z) < 0.75 || Math.hypot(p.x - s.x, p.z - s.z) > 1.2) { n++; if (d4 && Math.hypot(p.x - x, p.z - z) < d4.half + 1.4) d4.littered = true; } // run over it must not throw the car up
    });
    if (moved) this.pins.instanceMatrix.needsUpdate = true;
    if (n && !this.down) this.fair = d < (d4 ? 16 : 60); // rubble rolling into them is nobody's throw
    if (n > this.down) { this.noise.crash('wood', Math.min(1, 0.35 + (n - this.down) * 0.15)); this.down = n; }
    if (n && !this.wait) { this.hit += dt; if (this.hit > 3) { this.wait = 1e-3; if (!this.fair) return; if (n === 10) for (let k = 0; k < 6; k++) this.marks.puff(6, c.x + (k - 2.5) * 0.9, c.y + 3, c.z, 14, 5, 0.09, 1.7, 0, 0, k / 6, 5); this.onBowl?.(n); } }
    else if (this.wait) { this.wait += dt; if (this.wait > 3 && d > 11) this.tidy(); }
  }

  /* ---- signs ---- */
  private write(s: Sign, best: number | undefined) {
    const f = s.feat, n = starsFor(f, best), text = `${f.name}|${best ?? ''}|${n}`; if (text === s.said) return; s.said = text; const g = s.g; g.clearRect(0, 0, 512, 176);
    g.fillStyle = 'rgba(14, 22, 40, .84)'; g.beginPath(); g.roundRect(4, 4, 504, 168, 18); g.fill(); g.lineWidth = 6; g.strokeStyle = COLOR[f.kind]; g.stroke(); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.font = '700 42px "Microsoft YaHei", sans-serif'; g.fillText(f.name, 256, 44, 470); g.fillStyle = '#ffcf3f'; g.font = '46px sans-serif'; g.fillText(starRow(n), 256, 94);
    const next = f.goals[n]; g.fillStyle = '#dbe6f5'; g.font = '600 27px "Microsoft YaHei", sans-serif'; g.fillText(`${best === undefined ? '还没有成绩' : `最好 ${best} ${f.unit}`}${next ? `，${n + 1} 星要 ${next} ${f.unit}` : ''}`, 256, 142, 480); s.tex.needsUpdate = true;
  }

  /** best: results so far; car: the vehicle he sits in and the hue of its light (-1: none); busy: on a job, the rings on the road would be taken for its gates */
  update(dt: number, x: number, z: number, best: Record<string, number>, car: Vehicle | null, hue: number, drive: Drive | null = null, busy = false) {
    if (!this.on) return; this.t += dt; this.roll(dt, x, z, drive); this.group.visible = Math.hypot(x - this.stand[0].x, z - this.stand[0].z) < 260; const eye = this.live.uniforms.eye.value as THREE.Vector3;
    for (const s of this.signs) {
      const d = Math.hypot(x - s.feat.x, z - s.feat.z), near = d < FAR && !(busy && s.ring); s.mesh.visible = near && d > 5; if (!near) { s.ring?.off(); continue; }
      this.write(s, best[s.feat.id]); s.mesh.rotation.y = Math.atan2(eye.x - s.feat.x, eye.z - s.feat.z); const k = THREE.MathUtils.clamp(d / 45, 0.8, 1.7); s.mesh.scale.set(k, k, k);
      if (s.ring && !s.ring.group.visible) s.ring.at(s.feat.x, this.ph.floor(s.feat.x, s.feat.z), s.feat.z, s.feat.r, 0.9, COLOR[s.feat.kind]);
    }
    const u = this.under; u.visible = !!car && hue >= 0; if (!u.visible || !car) return; this.hue.value = hueNow(hue, this.t);
    const y = this.ph.floor(car.pos.x, car.pos.z), high = Math.max(0, car.pos.y - y), k = 1 + high * 0.35; u.position.set(car.pos.x, y + 0.035, car.pos.z); u.quaternion.setFromEuler(_e.set(high > 0.3 ? 0 : car.lie?.x ?? 0, car.yaw, high > 0.3 ? 0 : Math.abs(car.lie?.y ?? 0) > 0.2 ? 0 : car.lie?.y ?? 0, 'YXZ')); u.scale.set((car.kind === 4 ? 0.75 : car.kind === 6 ? 1.75 : 1.5) * k, 1, (car.half + 0.55) * k);
  }
}

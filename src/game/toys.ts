import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { Levels } from '../core/levels';
import type { People } from '../world/people';
import { TRACK, wx, wz } from '../world/layout';
import type { Physics, Toy } from './physics';

/* Footballs on the pitch and a few traffic cones by the west gate: light things that roll and tumble when somebody runs or drives into
   them. That they lie there is made up. The goals catch the ball. */
const PITCH = { half: 42.06, mouth: 3.66, bar: 2.5, deep: 2 }; // as in world/sports.ts, metres from the middle of the pitch
const CO = Math.cos(TRACK.ry), SI = Math.sin(TRACK.ry), CX = wx(TRACK.sx), CZ = wz(TRACK.sy);
const out = (x: number, z: number): [number, number] => [CX + CO * x + SI * z, CZ - SI * x + CO * z], into = (x: number, z: number): [number, number] => [CO * (x - CX) - SI * (z - CZ), SI * (x - CX) + CO * (z - CZ)];
/** the frames and nets of the goals: a ball may fly over them */
export const inGoal = (x: number, z: number) => { const [a, b] = into(x, z), d = Math.abs(a) - PITCH.half; return d > -0.4 && d < PITCH.deep + 0.5 && Math.abs(b) < PITCH.mouth + 0.5; };
const CONES: [number, number][] = [[66, 345], [68.5, 345], [71, 345], [73.5, 345], [76, 345]];
const shape = (kind: Toy['kind']) => {
  if (kind === 'ball') return new THREE.SphereGeometry(0.11, 28, 18);
  const pts = [[0.128, 0.03], [0.124, 0.05], [0.03, 0.685], [0.022, 0.7], [0, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)); return mergeGeometries([new THREE.LatheGeometry(pts, 24).toNonIndexed(), new THREE.BoxGeometry(0.36, 0.03, 0.36).translate(0, 0.015, 0).toNonIndexed()])!;
};
const VERT = /* glsl */ `varying vec3 vL, vN, vW; void main(){ vL = position; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** twelve black patches on white, one round each corner of an icosahedron */
const BALL = /* glsl */ `vec3 p = abs(normalize(vL)); float g = 1.6180340, k = 1.0 / sqrt(1.0 + g * g); float d = max(dot(p, vec3(0.0, 1.0, g) * k), max(dot(p, vec3(1.0, g, 0.0) * k), dot(p, vec3(g, 0.0, 1.0) * k))); vec3 alb = mix(vec3(0.72), vec3(0.018), smoothstep(0.925, 0.932, d)); float gloss = 0.05;`;
const CONE = /* glsl */ `vec3 alb = vL.y < 0.031 ? vec3(0.02) : vec3(0.80, 0.115, 0.018); if ((vL.y > 0.24 && vL.y < 0.35) || (vL.y > 0.44 && vL.y < 0.53)) alb = vec3(0.74); float gloss = 0.03;`;

export class Toys {
  private meshes: THREE.Mesh[] = []; private group = new THREE.Group(); private under = new THREE.Group(); /** a goal was just scored: from how far, how fast, in the corner, how many in a row */ scored: { far: number; fast: number; corner: boolean; row: number; at: THREE.Vector3 } | null = null; private from = new THREE.Vector3(); private row = 0; private out = 99; private open = false; /** balls in a net and when they come back */ private caught = new Map<Toy, number>(); private last: Toy | null = null;
  constructor(live: LivePass, private ph: Physics, levels: Levels, private people: People) {
    ph.net = inGoal; const geo = { ball: shape('ball'), cone: shape('cone') }, mat = (body: string) => new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: VERT, toneMapped: false, fragmentShader: `${LIVE_LIGHT} varying vec3 vL, vN, vW; void main(){ float gone = hidden(0.03); if (gone <= 0.01) discard; ${body}
      vec3 n = normalize(vN), ray = normalize(vW - eye), gs, gb; float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW, n) : 0.0; vec3 amb = skyC * mix(0.5, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y); float gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk); if (lamps > 0.0) amb += lamps * lampLight(vW, n, 0.1);
      vec3 lit = alb * (amb + sunC * nl * sh) + sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), 40.0) * gloss; gl_FragColor = vec4(film(lit) * gone, gone); }` });
    const mats = { ball: mat(BALL), cone: mat(CONE) }, dark = new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: `varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `${LIVE_LIGHT} varying vec2 q; void main(){ float k = max(0.0, 1.0 - dot(q, q)); if (hidden(0.02) <= 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * 0.6); }`, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const put = (kind: Toy['kind'], x: number, z: number) => { [x, z] = levels.nearestFree(x, 0, z, 0.3); ph.toy(kind, x, z); const m = new THREE.Mesh(geo[kind], mats[kind]), s = new THREE.Mesh(disc, dark); m.renderOrder = 1; this.group.add(m); this.under.add(s); this.meshes.push(m); };
    put('ball', wx(64), wz(331.5)); for (const x of [0, -33, 33]) put('ball', ...out(x, 0)); for (const [x, y] of CONES) put('cone', wx(x), wz(y));
    for (const s of [-1, 1]) { const x = s * PITCH.half, a = out(x, -PITCH.mouth), b = out(x, PITCH.mouth); ph.bar(a[0], PITCH.bar, a[1], b[0], PITCH.bar, b[1], 0.06); for (const p of [a, b]) ph.bar(p[0], 0, p[1], p[0], PITCH.bar, p[1], 0.06); }
    live.scene.add(this.under, this.group); live.casters.push(this.group);
  }
  show(on: boolean) { this.group.visible = this.under.visible = on; }
  /** the ball one could kick from here */
  near(p: THREE.Vector3, reach = 1.15): Toy | null { let best: Toy | null = null, bd = reach; for (const t of this.ph.toys) if (t.kind === 'ball' && t.body.isEnabled() && !t.wet) { const q = t.body.translation(), d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd && Math.abs(q.y - p.y) < 0.9) { bd = d; best = t; } } return best; }
  /** (dx, dz): where to; speed: how fast he runs; k: how far the leg was drawn back, 0 for a tap; rise: how far up he looks. With somebody in
      the way it is only a gentle pass. */
  kick(t: Toy, dx: number, dz: number, speed: number, k = 0, rise = 0): { v: number; gentle: boolean } {
    const p = t.body.translation(); let v = 7.5 + speed * 1.7, up = 1.4 + speed * 0.75, gentle = false; if (k > 0) { v = Math.max(v, 10 + speed * 0.9 + 14 * k); up = 1.6 + 2.6 * k + v * THREE.MathUtils.clamp(rise, 0, 0.7); }
    if (this.people.list.some(q => { const x = q.pos.x - p.x, z = q.pos.z - p.z, a = x * dx + z * dz; return a > 0 && a < 16 + 12 * k && Math.abs(x * dz - z * dx) < 1 + a * 0.12; })) { v = 4; up = 0.4; gentle = true; }
    if (this.open) this.row = 0; this.open = !gentle; this.from.set(p.x, p.y, p.z); this.out = 0; t.body.setLinvel({ x: dx * v, y: up, z: dz * v }, true); t.body.setAngvel({ x: dz * v * 4, y: 0, z: -dx * v * 4 }, true); this.last = t; this.caught.delete(t); return { v, gentle };
  }
  /** the ball he kicked last has rolled off and he may have it back */
  away(p: THREE.Vector3) { const t = this.last; if (!t || this.caught.has(t) || this.out < 1.2 || this.out > 25) return false; const q = t.body.translation(); return Math.hypot(q.x - p.x, q.z - p.z) > 5 && Math.hypot(this.from.x - p.x, this.from.z - p.z) < 60; }
  /** it lies where he kicked it from, or before his feet when he has gone on */
  recall(p: THREE.Vector3, look: number, free: (x: number, z: number) => boolean) {
    const t = this.last; if (!t) return; let x = this.from.x, z = this.from.z; if (Math.hypot(x - p.x, z - p.z) > 9) { const a = p.x - Math.sin(look) * 0.9, b = p.z - Math.cos(look) * 0.9; if (!free(a, b)) return; x = a; z = b; } this.ph.home(t); t.body.setTranslation({ x, y: this.ph.floor(x, z) + 0.12, z }, true); this.out = 99; this.open = false;
  }
  update(dt: number, x: number, z: number) {
    this.ph.toys.forEach((t, i) => {
      const m = this.meshes[i], s = this.under.children[i], p = t.body.translation(), r = t.body.rotation(); m.position.set(p.x, p.y, p.z); m.quaternion.set(r.x, r.y, r.z, r.w); const near = Math.hypot(p.x - x, p.z - z) < 90; m.visible = near; const y = this.ph.floor(p.x, p.z), h = Math.max(0, p.y - y - (t.kind === 'ball' ? 0.11 : 0)), k = (t.kind === 'ball' ? 0.13 : 0.26) * (1 + h); s.visible = near && !t.wet && h < 1.5; s.position.set(p.x, y + 0.015, p.z); s.scale.set(k, 1, k);
      if (t.kind !== 'ball' || !t.body.isEnabled() || this.caught.has(t)) return; const [a, b] = into(p.x, p.z), d = Math.abs(a) - PITCH.half; if (d > 0.2 && d < PITCH.deep && Math.abs(b) < PITCH.mouth && p.y < PITCH.bar) { const v = t.body.linvel(), mine = this.last === t && this.out < 8, far = mine ? Math.hypot(p.x - this.from.x, p.z - this.from.z) : 0; if (mine) { this.row++; this.open = false; } this.scored = { far, fast: Math.hypot(v.x, v.y, v.z), corner: Math.abs(b) > PITCH.mouth - 0.95 || p.y > PITCH.bar - 0.7, row: mine ? this.row : 1, at: new THREE.Vector3(p.x, p.y, p.z) }; this.caught.set(t, 1.3); t.body.setLinvel({ x: v.x * 0.15, y: v.y * 0.3, z: v.z * 0.15 }, true); } // caught by the net
    });
    this.out += dt; for (const [t, s] of this.caught) {
      if (s > dt) { this.caught.set(t, s - dt); continue; } this.caught.delete(t); this.ph.home(t); const f = this.from; if (t !== this.last) continue;
      if (this.out < 12 && Math.hypot(f.x - x, f.z - z) < 12) t.body.setTranslation({ x: f.x, y: this.ph.floor(f.x, f.z) + 0.12, z: f.z }, true); this.out = 99; // back to the spot it was shot from, for the next one
    }
  }
}

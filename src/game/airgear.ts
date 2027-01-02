import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { People, Someone } from '../world/people';
import { type Air, type SkyMode } from './skydive';

/* What somebody in the air wears: a container on his back, a nine-cell ram-air canopy with its lines, slider, risers and toggles, and a wingsuit.
   All of it is worked out here each picture for the one who is in the air (some 1500 points), from the state in skydive.ts and from where his
   shoulders and hands are (People.joint). Lengths in metres; in the frame of the canopy +x is left, +y up along the lines, +z ahead. */
const { clamp, lerp, smoothstep } = THREE.MathUtils, V = THREE.Vector3, TAU = Math.PI * 2;
/** lines from the risers to the cloth, half the opening angle of the arch, chord, thickness, top of the risers above the shoulders */
const REACH = 3.75, HALF = 0.92, CHORD = 2.75, THICK = 0.37, RISER = 0.5;
const CELLS = 9, PER = 6, COLS = CELLS * (PER + 1), TOP = 12, LOW = 10, ROWS = TOP + LOW + 2;
const RED = '#c9352b', WHITE = '#eeeae0', BLUE = '#1c4b8c', DARK = '#16181d', PAINT = [BLUE, BLUE, RED, WHITE, WHITE, WHITE, RED, BLUE, BLUE];
/** lines: at which ribs, and how far back along the chord */
const RIBS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => i / 4.5 - 1), AT = [0.08, 0.3, 0.56, 0.8], BRAKES = [0.3, 0.5, 0.7, 0.9], SEGS = RIBS.length * 6 + BRAKES.length * 4 + 2 + 4 + 4;
const noise = (a: number, b: number) => Math.sin(a * 2.7 + b * 1.3) * 0.5 + Math.sin(a * 5.1 - b * 2.2 + 1.7) * 0.3 + Math.sin(a * 9.3 + b * 4.1 + 0.6) * 0.2;
const hex = (h: string) => new THREE.Color(h);

const CLOTH_V = /* glsl */ `attribute vec3 tint; attribute vec2 seam; attribute vec4 fold; uniform float spread, time; varying vec3 vN, vW, vC; varying vec2 vS;
  void main(){ vC = tint; vS = seam; vec3 p = position; if (fold.w > 0.0) { p = mix(fold.xyz, p, spread); p += normal * sin(time * 31.0 + p.y * 17.0 + p.x * 23.0) * 0.006 * fold.w * spread; } vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CLOTH_F = /* glsl */ `${LIVE_LIGHT} uniform float thin, fade, gloss; varying vec3 vN, vW, vC; varying vec2 vS;
  void main(){
    float g = hidden(0.04) * fade; if (g <= 0.01) discard; vec3 n = normalize(vN), ray = normalize(vW - eye); if (dot(n, ray) > 0.0) n = -n;
    float seam = 1.0 - smoothstep(0.0, 0.035 + fwidth(vS.x), min(vS.x, 1.0 - vS.x)), half_ = 1.0 - smoothstep(0.0, 0.02 + fwidth(vS.x), abs(vS.x - 0.5)); vec3 alb = vS.y < 0.0 ? vC + 0.3 * seam : vC * (1.0 - (0.34 * seam + 0.1 * half_) * vS.y); // in the open nose the ribs show
    float raw = dot(n, dir), sh = sunny3(vW, n); // nylon: some of the light that falls on the far side comes through, in its own colour
    vec3 amb = skyC * mix(0.5, 1.0, n.y * 0.5 + 0.5) + sunC * 0.1 * (0.6 - 0.4 * n.y); if (lamps > 0.0) amb += lamps * 0.14; amb *= 1.0 - 0.25 * thin * (1.0 - smoothstep(-0.9, 0.2, n.y));
    vec3 lit = alb * (amb + sunC * sh * max(raw, 0.0) * 0.92) + alb * sqrt(alb) * thin * sunC * sh * max(-raw, 0.0) * 0.5;
    lit += sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), 26.0) * gloss * step(0.0, raw); gl_FragColor = vec4(film(lit) * g, g); }`;
const LINE_V = /* glsl */ `attribute vec3 other; attribute vec3 way; attribute vec3 tint; uniform vec2 res; varying vec3 vC, vW; varying float vA; // way: which end, which side, half the width
  void main(){ vec4 w = modelMatrix * vec4(position, 1.0), a = projectionMatrix * viewMatrix * w, b = projectionMatrix * viewMatrix * modelMatrix * vec4(other, 1.0); vW = w.xyz; vC = tint; vec2 d = (b.xy / max(b.w, 0.05) - a.xy / max(a.w, 0.05)) * res * way.x; d = dot(d, d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);
    float px = way.z * projectionMatrix[1][1] * res.y * 0.5 / max(a.w, 0.05), use = max(px, 0.55); vA = clamp(px / use, 0.28, 1.0); a.xy += vec2(-d.y, d.x) * way.y * use * 2.0 / res * a.w; gl_Position = a; }`;
const LINE_F = /* glsl */ `${LIVE_LIGHT} uniform float fade; varying vec3 vC, vW; varying float vA; void main(){ float g = hidden(0.04) * fade * vA; if (g <= 0.01) discard; vec3 lit = vC * (skyC * 0.8 + sunC * (0.12 + 0.5 * sunny3(vW, dir)) + lamps * 0.12); gl_FragColor = vec4(film(lit) * g, g); }`;
const OVER = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/** a surface made of a few hundred points with a colour each */
class Sheet {
  p: number[] = []; c: number[] = []; s: number[] = []; f: number[] = []; i: number[] = [];
  point(p: THREE.Vector3, c: THREE.Color, s = 0.25, seam = 0, fold?: THREE.Vector3) { this.p.push(p.x, p.y, p.z); this.c.push(c.r, c.g, c.b); this.s.push(s, seam); this.f.push(fold?.x ?? 0, fold?.y ?? 0, fold?.z ?? 0, fold ? 1 : 0); return this.p.length / 3 - 1; }
  /** a net of rows × cols points, the last ones added */
  net(rows: number, cols: number, from = this.p.length / 3 - rows * cols) { for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = from + r * cols + c, b = a + cols; this.i.push(a, b, a + 1, a + 1, b, b + 1); } }
  /** round a row of points, each with two half axes */
  tube(path: { p: THREE.Vector3; x: THREE.Vector3; z: THREE.Vector3; c: THREE.Color }[], n = 14) { for (const q of path) for (let k = 0; k <= n; k++) { const a = k / n * TAU; this.point(q.p.clone().addScaledVector(q.x, Math.cos(a)).addScaledVector(q.z, Math.sin(a)), q.c); } this.net(path.length, n + 1); }
  make() {
    const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.p, 3)); g.setAttribute('tint', new F(this.c, 3)); g.setAttribute('seam', new F(this.s, 2)); g.setAttribute('fold', new F(this.f, 4)); g.setIndex(this.i); g.computeVertexNormals(); return g;
  }
}
type Bones = Record<'ls' | 'rs' | 'le' | 're' | 'lh' | 'rh' | 'lt' | 'rt' | 'lc' | 'rc' | 'lf' | 'rf' | 'neck', THREE.Vector3>;
const BONE: Record<keyof Bones, string> = { ls: 'L_UpperArm', rs: 'R_UpperArm', le: 'L_Forearm', re: 'R_Forearm', lh: 'L_Hand', rh: 'R_Hand', lt: 'L_Thigh', rt: 'R_Thigh', lc: 'L_Calf', rc: 'R_Calf', lf: 'L_Foot', rf: 'R_Foot', neck: 'Neck' };

export class AirGear {
  readonly group = new THREE.Group(); private wing = new THREE.Group(); private body = new THREE.Group(); private pack = new THREE.Group(); private suit: THREE.Mesh | null = null; private suitOf = -1; private loops: THREE.Mesh[] = [];
  private cloth: THREE.Mesh; private lines: THREE.Mesh; private pilot: THREE.Mesh; private clothMat: THREE.ShaderMaterial; private lineMat: THREE.ShaderMaterial; private gearMat: THREE.ShaderMaterial; private suitMat: THREE.ShaderMaterial;
  private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute; private la: THREE.BufferAttribute; private lb: THREE.BufferAttribute; private used = 0; private b = Object.fromEntries(Object.keys(BONE).map(k => [k, new V()])) as Bones;
  private t = 0; private sp = 0; /** the slider: 1 at the cloth, 0 down at the risers */ private slid = 1; private fill = 0; private bagged = 1; private brL = 0; private brR = 0; private crease = 0;
  /** let go of: seconds since, on the ground or in the air, which way it flies on */ private gone: { t: number; ground: boolean; v: THREE.Vector3; y: number; yaw: number } | null = null;
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private M = new THREE.Matrix4(); private a = new V(); private c = new V(); private d = new V(); private at = new V();

  constructor(live: LivePass) {
    const mat = (vertexShader: string, fragmentShader: string, own: Record<string, number>) => new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, ...Object.fromEntries(Object.entries({ fade: 1, ...own }).map(([k, v]) => [k, { value: v }])) }, vertexShader, fragmentShader, side: THREE.DoubleSide, ...OVER });
    this.clothMat = mat(CLOTH_V, CLOTH_F, { thin: 1, gloss: 0.05, spread: 1 }); this.gearMat = mat(CLOTH_V, CLOTH_F, { thin: 0, gloss: 0.05, spread: 1 }); this.suitMat = mat(CLOTH_V, CLOTH_F, { thin: 0.25, gloss: 0.06, spread: 1 }); this.lineMat = mat(LINE_V, LINE_F, {});
    // the canopy: a net from the trailing edge over the top to the nose, round the lip and back along the bottom
    const s = new Sheet(), dark = hex(DARK), zero = new V(), paint = PAINT.map(hex);
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) { const cell = Math.floor(k / (PER + 1)), lip = r === TOP || r === TOP + 1; s.point(zero, lip ? dark : paint[cell], (k % (PER + 1)) / PER, lip ? -1 : 1); } s.net(ROWS, COLS);
    for (let e = 0; e < 2; e++) { const from = s.p.length / 3; for (let r = 0; r < 2; r++) for (let k = 0; k < LOW; k++) s.point(zero, paint[0], 0.25, 0); s.net(2, LOW, from); } for (let k = 0; k < 4; k++) s.point(zero, paint[0], 0.25, 0); s.net(2, 2); // the flaps at the tips, the slider
    const g = s.make(); this.pos = g.getAttribute('position') as THREE.BufferAttribute; this.nor = g.getAttribute('normal') as THREE.BufferAttribute; this.pos.setUsage(THREE.DynamicDrawUsage); this.nor.setUsage(THREE.DynamicDrawUsage); this.cloth = new THREE.Mesh(g, this.clothMat);
    const l = new THREE.BufferGeometry(), n = SEGS * 4, way = new Float32Array(n * 3), tint = new Float32Array(n * 3), idx: number[] = []; for (let i = 0; i < SEGS; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); for (let k = 0; k < 4; k++) { way[(o + k) * 3] = k < 2 ? 1 : -1; way[(o + k) * 3 + 1] = (k % 2 ? 1 : -1) * (k < 2 ? 1 : 1); } }
    this.la = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.lb = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); l.setAttribute('position', this.la); l.setAttribute('other', this.lb); l.setAttribute('way', new THREE.BufferAttribute(way, 3)); l.setAttribute('tint', new THREE.BufferAttribute(tint, 3)); l.setIndex(idx); this.lines = new THREE.Mesh(l, this.lineMat);
    const dome = new Sheet(), orange = hex('#d8772a'); for (let r = 0; r < 6; r++) for (let k = 0; k <= 16; k++) { const a = r / 5 * 1.5, b = k / 16 * TAU; dome.point(new V(Math.sin(a) * Math.cos(b) * 0.38, Math.cos(a) * 0.3, Math.sin(a) * Math.sin(b) * 0.38), r > 3 ? dark : orange); } dome.net(6, 17); this.pilot = new THREE.Mesh(dome.make(), this.clothMat);
    this.wing.add(this.cloth, this.lines, this.pilot); this.harness(); this.body.add(this.pack, ...this.loops); this.group.add(this.wing, this.body);
    this.group.traverse(o => { o.frustumCulled = false; }); this.cloth.renderOrder = 1; this.lines.renderOrder = 3; this.group.visible = false;
  }

  /** the container with its two flaps, and the webbing. Frame: origin between the shoulders, +y up the spine, +z out of the chest */
  private harness() {
    const s = new Sheet(), black = hex('#1a1d24'), blue = hex(BLUE), web = hex('#2b2f38'), slab = (x: number, y: number, z: number, w: number, h: number, d: number, c: THREE.Color) => { const n = 20; for (const [k, out] of [[1, 0], [1, 0.72], [0.8, 1], [0, 1.06]] as const) for (let i = 0; i <= n; i++) { const a = i / n * TAU, cx = Math.cos(a), cy = Math.sin(a), r = Math.pow(Math.pow(Math.abs(cx), 5) + Math.pow(Math.abs(cy), 5), -0.2) * k; s.point(new V(x + cx * r * w, y + cy * r * h, z - out * d), c); } s.net(4, n + 1); };
    slab(0, -0.1, -0.11, 0.135, 0.12, 0.12, blue); slab(0, -0.33, -0.1, 0.145, 0.125, 0.15, black); slab(0, -0.345, -0.235, 0.05, 0.08, 0.035, blue);
    for (const e of [-1, 1]) { // over the shoulder, down the chest, round the hip
      const path: [number, number, number, number, number][] = [[0.1, -0.02, -0.12, 0, -1], [0.105, 0.07, -0.05, 0.8, -0.6], [0.11, 0.085, 0.03, 1, 0.2], [0.112, 0.03, 0.125, 0.3, 1], [0.112, -0.1, 0.158, 0, 1], [0.115, -0.25, 0.15, 0, 1], [0.128, -0.4, 0.125, 0, 1], [0.15, -0.5, 0.05, 0, 0.3]];
      for (const [x, y, z, , ] of path) for (const w of [-0.024, 0.024]) s.point(new V(e * (x + w), y, z), web); s.net(path.length, 2);
    }
    for (const y of [-0.13, -0.155]) for (const k of [0, 1, 2, 3, 4]) { const x = (k / 2 - 1) * 0.12; s.point(new V(x, y, 0.16 + 0.012 * (1 - Math.abs(k / 2 - 1))), web); } s.net(2, 5);
    this.pack.add(new THREE.Mesh(s.make(), this.gearMat));
    for (let i = 0; i < 2; i++) { const t = new Sheet(), ring = (y: number) => { for (let k = 0; k <= 16; k++) { const a = k / 16 * TAU; t.point(new V(Math.cos(a) * 0.092, y - Math.cos(a) * 0.03 * (i ? -1 : 1), Math.sin(a) * 0.1), web); } }; ring(-0.022); ring(0.022); t.net(2, 17); this.loops.push(new THREE.Mesh(t.make(), this.gearMat)); }
  }
  /** the suit, cut to measure from the posture `suit`: cloth round arms, trunk and legs, and three wings full of air */
  private tailor(b: Bones) {
    const s = new Sheet(), main = hex('#1b3157'), wing = hex(RED), edge = hex(WHITE), chain = (pts: [THREE.Vector3, number, number][], c: THREE.Color, more = 3) => {
      const path: { p: THREE.Vector3; x: THREE.Vector3; z: THREE.Vector3; c: THREE.Color }[] = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < (i === pts.length - 2 ? more + 1 : more); k++) { const t = k / more, [p, w, d] = pts[i], [q, w2, d2] = pts[i + 1], dir = (pts[i + 1][0].clone().sub(pts[Math.max(0, i - (t < 0.3 ? 1 : 0))][0])).normalize(), z = new V(0, 0, 1).addScaledVector(dir, -dir.z).normalize(), x = new V().crossVectors(z, dir); path.push({ p: p.clone().lerp(q, t), x: x.multiplyScalar(lerp(w, w2, t)), z: z.multiplyScalar(lerp(d, d2, t)), c }); } s.tube(path); };
    const mid = (a: THREE.Vector3, c: THREE.Vector3) => a.clone().lerp(c, 0.5), hips = mid(b.lt, b.rt), chest = mid(b.ls, b.rs), wide = b.ls.distanceTo(b.rs) / 2;
    chain([[hips.clone().add(new V(0, -0.09, 0.005)), 0.15, 0.115], [hips.clone().add(new V(0, 0.07, 0.005)), 0.175, 0.135], [hips.clone().lerp(chest, 0.45), 0.16, 0.14], [hips.clone().lerp(chest, 0.85).add(new V(0, 0, 0.018)), wide + 0.02, 0.158], [chest.clone().add(new V(0, 0.045, 0.01)), wide * 0.85, 0.115], [b.neck.clone().add(new V(0, 0.015, 0.005)), 0.07, 0.07]], main);
    for (const [sh, el, ha, hi, kn, an] of [[b.ls, b.le, b.lh, b.lt, b.lc, b.lf], [b.rs, b.re, b.rh, b.rt, b.rc, b.rf]]) {
      chain([[sh, 0.085, 0.088], [el, 0.062, 0.062], [ha, 0.046, 0.046]], main); chain([[hi.clone().add(new V(0, 0.03, 0)), 0.115, 0.118], [kn, 0.082, 0.085], [an, 0.06, 0.066]], main);
      // between arm and trunk, from the armpit out to a line from the wrist to the thigh
      const pit = sh.clone().add(new V(-Math.sign(sh.x) * 0.02, -0.07, 0)), low = hi.clone().lerp(kn, 0.95).add(new V(Math.sign(hi.x) * 0.05, 0, 0)), tip = ha.clone(); this.vane(s, pit, tip, low, el, 5, 0.075, wing, edge, 0.05);
    }
    const crotch = hips.clone().add(new V(0, -0.1, 0)); this.vane(s, crotch, b.lf.clone().add(new V(0, -0.05, 0)), b.rf.clone().add(new V(0, -0.05, 0)), null, 6, 0.085, wing, edge, -0.09);
    const g = s.make(); if (this.suit) { this.suit.geometry.dispose(); this.suit.geometry = g; } else { this.suit = new THREE.Mesh(g, this.suitMat); this.suit.frustumCulled = false; this.body.add(this.suit); }
  }
  /** one wing, from a corner out to the line between two others; `bow`: how much that line is cut in */
  private vane(s: Sheet, from: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, bend: THREE.Vector3 | null, cells: number, fat: number, main: THREE.Color, edge: THREE.Color, bow: number) {
    const n = 9, per = 6, m = cells * per + 1, mid = a.clone().lerp(b, 0.5), into = from.clone().sub(mid).multiplyScalar(bow); for (const side of [1, -1]) { for (let r = 0; r < n; r++) for (let k = 0; k < m; k++) {
      const q = r / (n - 1), w = k / (m - 1), out = a.clone().lerp(b, w).addScaledVector(into, 4 * w * (1 - w)), p = from.clone().lerp(out, q); if (bend) { const t = q * from.distanceTo(a), l = from.distanceTo(bend), e = t < l ? from.clone().lerp(bend, t / l) : bend.clone().lerp(a, (t - l) / Math.max(0.01, from.distanceTo(a) - l)); p.addScaledVector(e.sub(from.clone().lerp(a, q)), Math.pow(1 - w, 2)); }
      const f = (w * cells) % 1, puff = Math.pow(Math.sin(Math.PI * f), 0.7), body = Math.sin(Math.PI * Math.pow(w, 0.8)) * Math.sin(Math.PI * Math.min(1, 0.12 + q * 0.85)); p.z += side * fat * (0.2 + 0.8 * body) * (0.72 + 0.28 * puff) * Math.sqrt(Math.max(0, 1 - Math.pow(q, 10))); const fold = from.clone().lerp(w < 0.5 ? a : b, q);
      s.point(p, q > 0.9 ? edge : main, f, 1, fold); } s.net(n, m); } }

  dispose() { this.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); for (const m of [this.clothMat, this.gearMat, this.suitMat, this.lineMat]) m.dispose(); }
  /** nothing of it any more */ off() { this.group.visible = false; this.gone = null; }
  /** the canopy stays behind: it lands behind him, or flies on by itself when he cuts it away */
  letGo(ground: number | null, a: Air) { if (!this.wing.visible || a.open < 0.3) { this.gone = null; this.wing.visible = false; return; } this.gone = { t: 0, ground: ground !== null, v: a.vel.clone(), y: ground ?? 0, yaw: a.yaw }; }
  /** is there anything to draw at the moment */ get busy() { return !!this.gone; }

  /** each picture. `hero` has been put where he is; `mode` null: back on his feet */
  update(dt: number, mode: SkyMode, air: Air, hero: Someone, people: People) {
    this.t += dt; const chute = mode === 'chute', worn = !mode && !!this.gone?.ground && people.hero === hero && hero.pos.y > -10; this.body.visible = !!mode || worn; if (!mode && !this.gone) { this.group.visible = false; return; } this.group.visible = true; if (chute && this.gone) this.gone = null;
    if (mode || worn) this.wear(mode, air, hero, people); this.wing.visible = (chute && air.open > 0.02) || !!this.gone; if (!this.wing.visible) return;
    const g = this.gone; if (!g) this.rigged(air); else {
      g.t += dt; const end = g.ground ? 9 : 7; if (g.t > end) { this.gone = null; this.wing.visible = false; return; } this.clothMat.uniforms.fade.value = this.lineMat.uniforms.fade.value = clamp((end - g.t) / 1.4, 0, 1);
      if (g.ground) { this.q.setFromEuler(this.e.set(0, g.yaw, 0)); this.wing.quaternion.slerp(this.q, 1 - Math.exp(-dt * 5)); } else { const r = 1 - Math.exp(-dt * 1.1); g.v.x -= g.v.x * r; g.v.z -= g.v.z * r; g.v.y += (-5.5 - g.v.y) * r; this.wing.position.addScaledVector(g.v, dt); this.wing.rotateX(dt * 0.35 * Math.sin(g.t * 1.7)); this.wing.rotateZ(dt * 0.5 * Math.sin(g.t * 1.1 + 1)); this.sp += (0.42 - this.sp) * r; this.fill += (0.25 - this.fill) * r; this.crease += (0.8 - this.crease) * r; }
      this.brL = this.brR = g.ground ? 1 : 0.3; }
    this.sew(); this.string(!g);
  }
  private wear(mode: SkyMode, air: Air, hero: Someone, people: People) {
    const b = this.b; let ok = true; for (const k in BONE) ok &&= people.joint(hero, BONE[k as keyof Bones], b[k as keyof Bones]); if (!ok) { this.body.visible = false; return; }
    this.q.setFromEuler(this.e.set(hero.tip?.x ?? 0, hero.yaw, hero.tip?.y ?? 0)); this.body.position.copy(hero.pos); this.body.quaternion.copy(this.q); this.body.scale.setScalar(hero.size);
    // the frame of his trunk
    const up = this.a.copy(b.ls).add(b.rs).multiplyScalar(0.5), o = this.at.copy(up), x = this.c.copy(b.ls).sub(b.rs).normalize(); up.sub(this.d.copy(b.lt).add(b.rt).multiplyScalar(0.5)).normalize(); const z = this.d.crossVectors(x, up).normalize(); x.crossVectors(up, z); this.pack.position.copy(o); this.pack.quaternion.setFromRotationMatrix(this.M.makeBasis(x, up, z)); const flat = mode && mode !== 'chute' ? 1 : mode ? 1 - 0.55 * smoothstep(air.open, 0, 0.3) : 0.45; this.gearMat.uniforms.fade.value = mode ? 1 : this.clothMat.uniforms.fade.value; this.pack.scale.set(1, 1, 0.45 + 0.55 * flat);
    for (let i = 0; i < 2; i++) { const t = i ? b.rt : b.lt, c = i ? b.rc : b.lc; this.c.copy(t).sub(c).normalize(); this.loops[i].position.copy(t).addScaledVector(this.c, -0.085); this.loops[i].quaternion.setFromUnitVectors(this.a.set(0, 1, 0), this.c); }
    const suited = !!mode && air.spread > 0.02; if (suited && (this.suitOf !== hero.body || !this.suit)) { const keep = { clip: hero.clip, rows: hero.rows }; hero.clip = 'suit'; hero.rows = undefined; const m = Object.fromEntries(Object.keys(BONE).map(k => [k, new V()])) as Bones; for (const k in BONE) people.joint(hero, BONE[k as keyof Bones], m[k as keyof Bones]); hero.clip = keep.clip; hero.rows = keep.rows; this.tailor(m); this.suitOf = hero.body; }
    if (this.suit) { this.suit.visible = suited && hero.clip === 'suit'; this.suitMat.uniforms.spread.value = smoothstep(air.spread, 0, 1); this.suitMat.uniforms.fade.value = smoothstep(air.spread, 0, 0.35); } for (const l of this.loops) l.visible = !this.suit?.visible;
  }
  /** hangs him under it: how far it is open, and which way it points */
  private rigged(air: Air) {
    const o = air.open, out = smoothstep(o, 0, 0.22); this.bagged = 1 - out; this.slid = 1 - smoothstep(o, 0.34, 1); this.sp = lerp(0.1, 1, smoothstep(o, 0.3, 0.98)); this.fill = lerp(0.12, 1, smoothstep(o, 0.25, 0.85)); this.crease = 1 - smoothstep(o, 0.4, 0.97); this.brL = lerp(0.35, air.left, smoothstep(o, 0.7, 1)); this.brR = lerp(0.35, air.right, smoothstep(o, 0.7, 1));
    this.clothMat.uniforms.fade.value = this.lineMat.uniforms.fade.value = 1; this.wing.scale.setScalar(1);
    this.at.copy(this.b.ls).add(this.b.rs).multiplyScalar(0.5); this.body.updateMatrix(); this.wing.position.copy(this.at.applyMatrix4(this.body.matrix));
    // at first it streams away from where he falls to, then it flies and he hangs below it
    this.q.setFromEuler(this.e.set(air.nose + 0.07, air.yaw, air.bank)); const k = smoothstep(o, 0.35, 0.95); if (k < 1) { this.a.copy(air.vel).negate().normalize(); this.c.set(0, 1, 0).applyEuler(this.e.set(0, air.yaw, 0)); this.q2.setFromUnitVectors(this.c, this.a).multiply(this.heading(air.yaw)); this.q.slerp(this.q2, 1 - k); } this.wing.quaternion.copy(this.q);
  } private yq = new THREE.Quaternion(); private heading(y: number) { return this.yq.setFromEuler(this.e.set(0, y, 0)); }

  /** a place on the canopy in its frame: u -1..1 across (the left tip is 1), c 0..1 from nose to tail, h 0 bottom, 1 top, `puff`: how round the cell is there */
  private spot(u: number, c: number, h: number, puff: number, to: THREE.Vector3) {
    const t = this.t, sp = this.sp, open = 1 - this.bagged, c1 = (c + 0.06) / 1.06, arch = Math.sin(Math.PI * Math.pow(c1, 0.55)), loose = this.crease, a = u * HALF * sp, chord = CHORD * (1 - 0.09 * u * u) * (0.3 + 0.7 * open);
    const gust = noise(u * 3 + t * 1.3, c * 4 - t * 2.1), fold = loose * Math.cos(u * Math.PI * CELLS) * 0.16, thick = THICK * this.fill * (1 - 0.35 * u * u), br = Math.max(0, c - 0.5) / 0.5, pull = smoothstep(u, -0.3, 0.75) * this.brL + smoothstep(-u, -0.3, 0.75) * this.brR;
    let r = (REACH + RISER) * (0.12 + 0.88 * open) + h * thick * arch * (1 + 0.24 * (puff - 0.5)) + (1 - h) * -0.035 * puff * this.fill; r -= br * br * (0.62 * Math.min(1, pull) + 0.03) + h * 0; r += fold * (0.6 + c) + gust * (0.012 + 0.22 * loose) * (0.3 + c); // the tail comes down with the toggles
    const z = (0.33 - c) * chord + br * br * 0.16 * Math.min(1, pull) + loose * noise(u * 3.4, t * 3) * 0.12; to.set(Math.sin(a) * r + loose * noise(c * 2.6 + u * 3.7, t * 2.6) * 0.14, Math.cos(a) * r, z);
    const g = this.gone; if (g?.ground) { // it goes over backwards and lies down in folds
      const fall = smoothstep(g.t, 0, 1.5), lie = smoothstep(g.t, 0.7, 2.0), q = fall * fall * 1.5, y = to.y * Math.cos(q) + (to.z) * Math.sin(q), zz = to.z * Math.cos(q) - to.y * Math.sin(q), n1 = noise(u * 1.9 + 1, c * 1.5), n2 = noise(u * 1.2 - c * 1.7, 3.3), floor = g.y - this.wing.position.y; to.y = y; to.z = zz;
      const x2 = u * 2.5 + n2 * 0.45, z2 = -REACH * 0.92 - (c - 0.5) * 1.5 + n1 * 0.4, y2 = floor + 0.04 + (0.05 + 0.24 * Math.abs(n1) + 0.16 * Math.abs(noise(u * 3.1, c * 2.3))) * (0.35 + 0.65 * h) * (1 - 0.5 * u * u); to.x = lerp(to.x, x2, lie); to.y = Math.max(lerp(to.y, y2, lie), floor + 0.03 + h * 0.02); to.z = lerp(to.z, z2, lie); }
    return to;
  }
  private sew() {
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, p = this.a; let i = 0;
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) { const f = (k % (PER + 1)) / PER, u = (Math.floor(k / (PER + 1)) + f) / CELLS * 2 - 1, puff = Math.pow(Math.abs(Math.sin(Math.PI * f)), 0.75), lip = r === TOP ? 1 : r === TOP + 1 ? 0 : -1, top = r < TOP, c = lip >= 0 ? (1 - lip) * 0.045 : top ? 1 - Math.pow(r / (TOP - 1), 0.8) : 0.045 + (r - TOP - 2) / (LOW - 1) * 0.955; this.spot(u, c, top || lip === 1 ? (c > 0.985 ? 0 : 1) : 0, puff, p); P[i++] = p.x; P[i++] = p.y; P[i++] = p.z; }
    for (const e of [-1, 1]) for (let r = 0; r < 2; r++) for (let k = 0; k < LOW; k++) { const c = 0.05 + k / (LOW - 1) * 0.9; this.spot(e, c, 0, 0, p); if (r) { const d = (this.gone?.ground ? 0.1 : 0.42) * this.fill * Math.sin(Math.PI * Math.min(1, 0.1 + c * 0.8)), l = Math.hypot(p.x, p.y) || 1; p.x -= p.x / l * d; p.y -= p.y / l * d; } P[i++] = p.x; P[i++] = p.y; P[i++] = p.z; }
    // normals from the neighbours in the net; the nose is a part of its own
    const net = (from: number, rows: number, cols: number, sign: number, per = cols) => { for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) { const at = (R: number, K: number) => (from + R * cols + K) * 3, a = at(r, k % per ? k - 1 : k), b = at(r, k % per < per - 1 ? k + 1 : k), c = at(Math.max(0, r - 1), k), d = at(Math.min(rows - 1, r + 1), k), x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], X = P[d] - P[c], Y = P[d + 1] - P[c + 1], Z = P[d + 2] - P[c + 2]; let nx = y * Z - z * Y, ny = z * X - x * Z, nz = x * Y - y * X; const l = sign / (Math.hypot(nx, ny, nz) || 1), o = at(r, k); N[o] = nx * l; N[o + 1] = ny * l; N[o + 2] = nz * l; } };
    net(0, TOP, COLS, -1, PER + 1); net(TOP * COLS, 2, COLS, -1, PER + 1); net((TOP + 2) * COLS, LOW, COLS, -1, PER + 1); net(ROWS * COLS, 2, LOW, 1); net(ROWS * COLS + 2 * LOW, 2, LOW, 1); this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
  private seg(a: THREE.Vector3, b: THREE.Vector3, half: number, c: THREE.Color) {
    const A = this.la.array as Float32Array, B = this.lb.array as Float32Array, W = this.lines.geometry.getAttribute('way').array as Float32Array, T = this.lines.geometry.getAttribute('tint').array as Float32Array; if (this.used >= SEGS) return; const o = this.used++ * 4;
    for (let k = 0; k < 4; k++) { const p = k < 2 ? a : b, q = k < 2 ? b : a, j = (o + k) * 3; A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; B[j] = q.x; B[j + 1] = q.y; B[j + 2] = q.z; W[j + 2] = half; T[j] = c.r; T[j + 1] = c.g; T[j + 2] = c.b; }
  }
  private L = Array.from({ length: 12 }, () => new V()); private white = hex('#d9dad6'); private cord = hex('#c9a94a'); private web = hex('#23262e'); private grip = hex('#d8a52a');
  /** lines, slider, risers and what he holds in his hands. Tied: he still hangs in them */
  private string(tied: boolean) {
    this.used = 0; const [p, q, m, lo, top, hand, f, x1, x2, x3, x4, sh] = this.L, inv = this.M.compose(this.wing.position, this.wing.quaternion, this.a.set(1, 1, 1)).invert(), g = this.gone, floor = g ? g.y - this.wing.position.y + 0.04 : 0, slide = this.slid, out = 1 - this.bagged;
    const foot = (e: number, back: number, to: THREE.Vector3) => g?.ground ? to.set(e * 0.25, lerp(RISER, floor, smoothstep(g.t, 0.1, 0.7)), -0.35 * smoothstep(g.t, 0, 1) - back * 0.1) : to.set(e * lerp(0.1, 0.19, 1 - slide), RISER * out, 0.05 - back * 0.13);
    const ring = (e: number, back: number, to: THREE.Vector3) => { const at = lerp(0.03, 0.97, slide); foot(e, back, to); return to.lerp(this.spot(e * 0.55, back ? 0.68 : 0.19, 0, 0, this.d), at); };
    for (const u of RIBS) { const e = u < 0 ? -1 : 1, thru = slide > 0.02 && !g;
      for (const back of [0, 1]) { foot(e, back, lo); this.spot(u, AT[back * 2], 0, 0, p); this.spot(u, AT[back * 2 + 1], 0, 0, q); m.copy(p).add(q).multiplyScalar(0.5).sub(lo).multiplyScalar(0.62).add(lo); if (thru) { ring(e, back, f); this.seg(lo, f, 0.0016, this.white); this.seg(f, p, 0.0013, this.white); this.seg(f, q, 0.0013, this.white); continue; } if (g?.ground) m.y = Math.max(m.y, floor); this.seg(lo, m, 0.0016, this.white); this.seg(m, p, 0.0012, this.white); this.seg(m, q, 0.0012, this.white); } }
    for (const e of [-1, 1]) { // the steering lines: from the tail down to the toggle
      const h = e > 0 ? this.b.lh : this.b.rh, s = e > 0 ? this.b.ls : this.b.rs; foot(e, 1, lo); if (g) hand.copy(lo); else { hand.copy(h).applyMatrix4(this.body.matrix).applyMatrix4(inv); } top.copy(this.spot(e * 0.6, 1, 0, 0, this.d)).lerp(lo, 0.45); if (g?.ground) top.y = Math.max(top.y, floor);
      for (const u of BRAKES) { this.spot(e * u, 1, 0, 0, p); this.seg(top, p, 0.0012, this.cord); } this.seg(lo, top, 0.0016, this.cord); if (tied) { const grab = smoothstep(out * (1 - slide), 0.5, 0.9); if (grab > 0.5) { this.seg(lo, hand, 0.0022, this.cord); this.seg(hand, m.copy(hand).add(this.a.set(0, -0.09, 0)), 0.014, this.grip); } sh.copy(s).add(this.a.set(-e * 0.05, 0.07, 0.02)).applyMatrix4(this.body.matrix).applyMatrix4(inv); for (const back of [0, 1]) this.seg(sh, foot(e, back, lo), 0.02, this.web); } }
    { for (const [e, back, to] of [[1, 0, x1], [1, 1, x2], [-1, 0, x3], [-1, 1, x4]] as const) ring(e, back, to); const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array; let i = P.length - 12; for (const v of [x1, x2, x3, x4]) { P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; N[i] = N[i + 2] = 0; N[i + 1] = 1; i += 3; } }
    // the little pilot chute on its bridle: first it pulls, later it trails behind
    this.spot(0, 0.6, 1, 0.5, p); const early = this.bagged, side = noise(this.t * 1.2, 1) * 0.12; q.copy(p); if (g?.ground) { q.x += 0.5; q.z -= 1.2 * smoothstep(g.t, 0.3, 1.6); q.y = Math.max(floor + 0.1, p.y - 0.2); } else q.add(this.a.set(side, 0.16 + early * 1.5, -1.05 * (1 - early) - 0.05)); this.seg(p, q, 0.008, this.web); this.pilot.position.copy(q); this.pilot.quaternion.setFromUnitVectors(this.a.set(0, 1, 0), this.c.copy(q).sub(p).normalize()); this.pilot.scale.set(0.35 + 0.65 * early, g?.ground ? 0.25 : 0.7 + 0.3 * early, 0.35 + 0.65 * early);
    this.lines.geometry.setDrawRange(0, this.used * 6); for (const k of ['position', 'other', 'way', 'tint']) this.lines.geometry.getAttribute(k).needsUpdate = true;
  }
}

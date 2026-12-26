import type { Collider, RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import { BUILDS } from './builds';
import type { Noises } from './fx';
import type { Drive } from './drive';
import type { Marks } from './marks';
import { GROUP, type Physics } from './physics';
import { cars4, tuck } from './wreck';

/* Fictional sandbox structures & stunt ramps for open-world physics play.
   All large destructible structures sit on fictional/open lots (across Guotai Rd from the west gate and on the sports track)
   so real school buildings stay intact while players can trigger real gravity-driven collapses and chain reactions. */

type MatKind = 'brick' | 'wood' | 'metal' | 'domino';
export type PieceSpec = {
  x: number; y: number; z: number; ry: number;
  w: number; h: number; d: number;
  mass: number; kind: MatKind; color: [number, number, number]; metal: number;
};
export type Cluster = {
  id: string; name: string; cx: number; cz: number;
  start: number; count: number;
  specs: PieceSpec[];
  mats: THREE.Matrix4[];
  bodies: RigidBody[];
  displaced: Uint8Array;
  collapsed: boolean;
  /** what each piece did a moment ago, which cells it blocks for walkers, whether it lies under a car, and whether it is in pieces */
  was: Float32Array; cells: (number[] | null)[]; under: Uint8Array; gone: Uint8Array;
};
/** a board of a splintered crate, a lump of a broken column */
type Bit = { body: RigidBody; w: number; h: number; d: number; under: boolean; fresh: boolean };
const BITS = 160;
/** the change of speed (m/s) in one blow that breaks a piece; steel bends no further than its place and painted slabs only fall */
const SNAP: Record<MatKind, number> = { wood: 5.2, brick: 4.6, metal: 1e9, domino: 1e9 };

export type RampSpec = { sx: number; sy: number; yaw: number; w: number; h: number; l: number; name: string };
export const RAMPS: RampSpec[] = [
  { sx: -34, sy: 300, yaw: -Math.PI / 2, w: 4.8, h: 1.85, l: 7.5, name: '西门空地飞坡' },
  // side by side, not face to face: who flies off one passes beside the other
  { sx: 352.4, sy: 96, yaw: Math.PI, w: 5.4, h: 2.05, l: 8.2, name: '北操场南飞坡' },
  { sx: 345.6, sy: 56, yaw: 0, w: 5.4, h: 2.05, l: 8.2, name: '北操场北飞坡' },
  { sx: 291, sy: 341, yaw: -Math.PI / 2, w: 4.6, h: 1.55, l: 6.8, name: '集会广场飞坡' },
];

/** the middle of the open lot across the road from the west gate, south of the side street: hut (wreck.ts), carport and scaffolding stand round it */
export const YARD: [sx: number, sy: number] = [-20, 311];
/** how high a ramp is at a place, null beside it; `pad` widens it */
/** a big ramp, a loop and strips that push a car on. They stand there only while no job, contest or game with friends is on (see thrills.ts): the ramp is by the running track */
export type BoostPad = { x: number; z: number; yaw: number; w: number; l: number; boost: number; name: string };
const pad = (sx: number, sy: number, yaw: number, w: number, l: number, boost: number, name: string): BoostPad => ({ x: wx(sx), z: wz(sy), yaw, w, l, boost, name });
export const MEGA: RampSpec = { sx: 373, sy: 42, yaw: 0, w: 6.4, h: 4.6, l: 16, name: '太和天际超级飞坡' };
/** where the loop stands; a car goes in heading west */ export const LOOP = { sx: -62, sy: 309, r: 8.4, w: 5.4, aside: 5.8, planks: 28 };
export const BOOST_PADS: BoostPad[] = [
  pad(48, 336, -Math.PI / 2, 4.4, 8.5, 26, '西门出击加速带'), pad(10.5, 372, 0, 4.2, 9.5, 34, '国泰南行超速带'), pad(17.5, 288, Math.PI, 4.2, 9.5, 34, '国泰北行超速带'),
  pad(373, 27.5, 0, 6, 8, 27, '超级飞坡助推带'), pad(-46, 306.1, -Math.PI / 2, 5, 9, 30, '大回环助推带'), pad(304, 341, -Math.PI / 2, 4.4, 8.5, 28, '集会广场冲刺带'),
];
let mega = false;
/** height of a ramp there, or null */
export function rampAt(x: number, z: number, pad = 0): number | null {
  for (const r of mega ? [...RAMPS, MEGA] : RAMPS) { const dx = x - wx(r.sx), dz = z - wz(r.sy); if (Math.abs(dx) > r.l || Math.abs(dz) > r.l) continue; const s = Math.sin(r.yaw), c = Math.cos(r.yaw), a = dx * s + dz * c, b = dx * c - dz * s; if (Math.abs(a) < r.l / 2 + pad && Math.abs(b) < r.w / 2 + pad) return r.h * THREE.MathUtils.clamp(a / r.l + 0.5, 0, 1); }
  return null;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _y = new THREE.Vector3(0, 1, 0), _i = new THREE.Quaternion(), NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);

const RAMP_VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const RAMP_FRAG = /* glsl */ `${LIVE_LIGHT} varying vec3 vN, vW, vL; varying vec2 vUv;
  void main(){
    float gone = hidden(0.03); if (gone <= 0.01) discard;
    vec3 n = normalize(vN), ray = normalize(vW - eye), gs, gb; if (dot(n, ray) > 0.0) n = -n;
    vec3 alb = vec3(0.24, 0.26, 0.29); float metal = 0.25;
    if (abs(n.y) > 0.35) {
      /* deck surface: bright safety stripes on edges + glowing amber chevrons along center */
      float edge = abs(vUv.x - 0.5) * 2.0;
      if (edge > 0.80) {
        float stripe = step(0.5, fract(vUv.y * 7.0 + vUv.x * 2.0));
        alb = mix(vec3(0.11, 0.11, 0.12), vec3(0.95, 0.72, 0.08), stripe);
      } else {
        float chev = abs(fract(vUv.y * 4.5 - abs(vUv.x - 0.5) * 2.2 - time * 0.45) - 0.5);
        float glow = smoothstep(0.18, 0.06, chev) * smoothstep(0.75, 0.55, edge);
        alb = mix(vec3(0.20, 0.22, 0.25), vec3(1.05, 0.65, 0.10), glow);
      }
    } else {
      float diag = step(0.5, fract((vL.z + vL.y) * 1.4));
      alb = mix(vec3(0.16, 0.17, 0.19), vec3(0.88, 0.64, 0.08), diag * 0.85);
    }
    float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW, n) : 0.0;
    vec3 amb = skyC * mix(0.5, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y);
    float gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb);
    if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk);
    if (lamps > 0.0) amb += lamps * lampLight(vW, n, 0.1);
    vec3 lit = alb * (amb + sunC * nl * sh) + sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), 36.0) * 0.12;
    gl_FragColor = vec4(film(lit) * gone, gone);
  }`;

const BOX_VERT = /* glsl */ `attribute vec4 tint; varying vec4 vT; varying vec3 vN, vW, vL; void main(){ vT = tint; vL = position; mat4 M = modelMatrix * instanceMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BOX_FRAG = /* glsl */ `${LIVE_LIGHT} varying vec4 vT; varying vec3 vN, vW, vL;
  float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main(){
    float gone = hidden(0.03); if (gone <= 0.01) discard;
    vec3 alb = vT.rgb; float metal = vT.w;
    if (metal > 0.45) {
      alb *= 0.82 + 0.24 * smoothstep(-0.5, 0.5, sin(vL.x * 52.0));
    } else if (metal > 0.15) {
      /* wood grain & crate frame */
      vec2 edge = abs(vL.xy);
      float frame = step(0.41, max(edge.x, edge.y));
      float grain = 0.88 + 0.16 * sin(vL.x * 38.0 + sin(vL.y * 12.0));
      alb = mix(alb * grain, alb * 0.72, frame * 0.65);
    } else {
      /* masonry / painted domino */
      float row = floor((vL.y + 0.5) * 6.0);
      vec2 j = vec2(fract((vL.x + 0.5) * 3.0 + 0.5 * mod(row, 2.0)), fract((vL.y + 0.5) * 6.0));
      float seam = max(step(0.94, j.x), step(0.88, j.y));
      alb = mix(alb * (0.9 + 0.18 * h3(vec3(floor((vL.x + 0.5) * 3.0), row, 1.0))), vec3(0.32, 0.30, 0.28), seam * 0.35);
    }
    vec3 n = normalize(vN), ray = normalize(vW - eye), gs, gb; if (dot(n, ray) > 0.0) n = -n;
    float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW, n) : 0.0;
    vec3 amb = skyC * mix(0.5, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y);
    float gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb);
    if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk);
    if (lamps > 0.0) amb += lamps * lampLight(vW, n, 0.1);
    vec3 lit = alb * (amb + sunC * nl * sh) + sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), mix(22.0, 84.0, metal)) * mix(0.04, 0.32, metal) + amb * metal * 0.10;
    gl_FragColor = vec4(film(lit) * gone, gone);
  }`;

/** wedge BufferGeometry matching Physics.ramp(w, h, l) */
function rampGeometry(w: number, h: number, l: number) {
  const hw = w / 2, hl = l / 2;
  const pos: number[] = [], uv: number[] = [];
  const tri = (a: number[], b: number[], c: number[], ua: number[], ub: number[], uc: number[]) => {
    pos.push(...a, ...b, ...c);
    uv.push(...ua, ...ub, ...uc);
  };
  const A = [-hw, 0, -hl], B = [hw, 0, -hl], C = [-hw, 0, hl], D = [hw, 0, hl], E = [-hw, h, hl], F = [hw, h, hl];
  // sloped top face (front -hl to back +hl)
  tri(A, E, F, [0, 0], [0, 1], [1, 1]);
  tri(A, F, B, [0, 0], [1, 1], [1, 0]);
  // back vertical wall
  tri(C, D, F, [0, 0], [1, 0], [1, 1]);
  tri(C, F, E, [0, 0], [1, 1], [0, 1]);
  // left side triangle
  tri(A, C, E, [0, 0], [1, 0], [1, 1]);
  // right side triangle
  tri(B, F, D, [0, 0], [1, 1], [1, 0]);
  // bottom
  tri(A, B, D, [0, 0], [1, 0], [1, 1]);
  tri(A, D, C, [0, 0], [1, 1], [0, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const BOOST_FRAG = /* glsl */ `${LIVE_LIGHT} varying vec2 vUv;
  void main(){
    float g = hidden(0.04); if (g <= 0.01) discard;
    float edge = abs(vUv.x - 0.5) * 2.0;
    float chev = abs(fract(vUv.y * 4.0 - abs(vUv.x - 0.5) * 1.9 - time * 2.6) - 0.5);
    float arrow = smoothstep(0.22, 0.05, chev) * smoothstep(0.92, 0.68, edge);
    float rail = smoothstep(0.82, 0.94, edge);
    vec3 col = mix(vec3(0.06, 0.16, 0.28), vec3(0.15, 1.95, 2.6), arrow) + vec3(1.8, 0.45, 2.2) * rail;
    float a = (0.45 + arrow * 0.52 + rail * 0.45) * g;
    gl_FragColor = vec4(film(col) * a, a);
  }`;

export class Sandbox {
  private group = new THREE.Group();
  private mesh!: THREE.InstancedMesh;
  private clusters: Cluster[] = [];
  private bitMesh!: THREE.InstancedMesh; private bitTint!: THREE.InstancedBufferAttribute; private bits: (Bit | undefined)[] = []; private next = 0; private near: Physics['people']['list'] = [];
  private due = 0;
  private lastSound = 0;
  private t = 0;
  broken = 0; /** where the last piece came down */ readonly last = new THREE.Vector3();
  onBreak: ((name: string, weight: number) => void) | null = null;
  /** pieces that fell without being told of by onBreak, which speaks up at most every 0.14 s and never of more than 3 */
  onMore: ((pieces: number) => void) | null = null;

  constructor(live: LivePass, private ph: Physics, private marks: Marks, private noise: Noises, /** ramps and strips on the roads, no loop and nothing to knock down */ private plain = false) {
    this.buildRamps(live);
    this.buildPark(live);
    this.buildStructures(live);
    live.scene.add(this.group);
    live.casters.push(this.group);
  }

  show(on: boolean) { this.group.visible = on; }
  private park = new THREE.Group(); private planks: Collider[] = [];
  /** the big ramp, the loop and the strips are there or not */
  pads(on: boolean) { mega = on && !this.plain; this.park.visible = on; for (const c of this.planks) c.setEnabled(on); }

  /** in the loop a car is led along the planks, which draw aside, and is not let get too slow to hold on to them */
  private round(d: Drive) {
    d.looping = false; const { r: R, w, aside } = LOOP, p = d.rigid.translation(), x = wx(LOOP.sx) - p.x, y = p.y - this.ph.floor(wx(LOOP.sx), wz(LOOP.sy)); if (Math.abs(x) > R + 1 || y < 0.9 && x < 0 || y > R * 2 + 1) return;
    const a = (Math.atan2(x, R - y) + Math.PI * 2) % (Math.PI * 2), z = wz(LOOP.sy) + (a / (Math.PI * 2) - 0.5) * aside; if (y < 0.9 && a > 0.4 || Math.abs(p.z - z) > w || Math.hypot(x, R - y) < R * 0.6) return;
    const u = d.rigid.linvel(), c = Math.cos(a), s = Math.sin(a), v = -u.x * c + u.y * s; if (v < 5) return; d.looping = true; const k = Math.max(v, 19) - v;
    d.rigid.setLinvel({ x: u.x - c * k, y: u.y + s * k, z: v / R * aside / (Math.PI * 2) + THREE.MathUtils.clamp((z - p.z) * 4, -4, 4) }, true);
  }

  /** the strips that are there: without loop and big ramp, not the ones before them */ get strips() { return this.plain ? BOOST_PADS.filter(q => !/回环|飞坡/.test(q.name)) : BOOST_PADS; }
  private buildPark(live: LivePass) {
    const glow = { uniforms: live.uniforms, vertexShader: RAMP_VERT, transparent: true, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const, plain = new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: RAMP_VERT, fragmentShader: RAMP_FRAG, toneMapped: false, side: THREE.DoubleSide });
    const strip = new THREE.ShaderMaterial({ ...glow, depthWrite: false, fragmentShader: BOOST_FRAG }); for (const q of this.strips) { const m = new THREE.Mesh(new THREE.PlaneGeometry(q.w, q.l).rotateX(-Math.PI / 2), strip); m.position.set(q.x, this.ph.floor(q.x, q.z) + 0.055, q.z); m.rotation.y = q.yaw; m.renderOrder = 1; this.park.add(m); }
    if (this.plain) { this.group.add(this.park); this.pads(false); return; }
    { const r = MEGA, x = wx(r.sx), z = wz(r.sy), y = this.ph.floor(x, z), m = new THREE.Mesh(rampGeometry(r.w, r.h, r.l), plain); m.position.set(x, y, z); m.rotation.y = r.yaw; this.park.add(m); const c = this.ph.ramp(x, y, z, r.yaw, r.w, r.h, r.l); if (c) this.planks.push(c);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.3, 12, 40), new THREE.ShaderMaterial({ ...glow, fragmentShader: `${LIVE_LIGHT} varying vec3 vL; void main(){ float g = hidden(0.04); if (g <= 0.01) discard; float k = 0.65 + 0.35 * sin(vL.x * 3.0 + vL.y * 3.0 - time * 9.0); gl_FragColor = vec4(film(mix(vec3(2.8, 0.55, 0.1), vec3(3.4, 2.2, 0.25), k)) * g, g); }` })); ring.position.set(x, y + 7.4, z + r.l / 2 + 20); this.park.add(ring); }
    // the loop: planks round a circle, a little further aside each, so that the way in and the way out lie side by side
    const { r: R, w, aside, planks: n } = LOOP, x0 = wx(LOOP.sx), z0 = wz(LOOP.sy), y0 = this.ph.floor(x0, z0), l = 2 * Math.PI * R / n + 0.16, deck = new THREE.BoxGeometry(w, 0.28, l), edge = new THREE.BoxGeometry(0.16, 0.5, l);
    const rail = new THREE.ShaderMaterial({ ...glow, fragmentShader: `${LIVE_LIGHT} void main(){ float g = hidden(0.04); if (g <= 0.01) discard; gl_FragColor = vec4(film(vec3(0.2, 1.8, 2.8) * (0.75 + 0.25 * sin(time * 5.0))) * g, g); }` });
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = x0 - R * Math.sin(a), y = y0 + R * (1 - Math.cos(a)) - 0.13, z = z0 + ((i / n) - 0.5) * aside, m = new THREE.Mesh(deck, plain); m.position.set(x, y, z); m.rotation.set(-a, -Math.PI / 2, 0, 'YXZ'); this.park.add(m);
      for (const s of [-1, 1]) { const e = new THREE.Mesh(edge, rail); e.position.set(s * (w / 2 - 0.08), 0.3, 0); m.add(e); } this.planks.push(this.ph.deck(x, y, z, -a, -Math.PI / 2, w, 0.28, l));
    }
    this.group.add(this.park); this.pads(false);
  }

  private buildRamps(live: LivePass) {
    const mat = new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: RAMP_VERT, fragmentShader: RAMP_FRAG, toneMapped: false, side: THREE.DoubleSide });
    for (const r of RAMPS) {
      const x = wx(r.sx), z = wz(r.sy), y = this.ph.floor(x, z);
      const m = new THREE.Mesh(rampGeometry(r.w, r.h, r.l), mat);
      m.position.set(x, y, z);
      m.rotation.y = r.yaw;
      this.group.add(m);
      this.ph.ramp(x, y, z, r.yaw, r.w, r.h, r.l);
    }
  }

  private buildStructures(live: LivePass) {
    const all: PieceSpec[] = [];
    const addCluster = (id: string, name: string, sx: number, sy: number, build: (cx: number, cy: number, cz: number, push: (p: PieceSpec) => void) => void) => {
      if (this.plain) return; const cx = wx(sx), cz = wz(sy), cy = this.ph.floor(cx, cz), start = all.length, specs: PieceSpec[] = [];
      build(cx, cy, cz, p => { specs.push(p); all.push(p); });
      const mats = specs.map(p => new THREE.Matrix4().compose(
        new THREE.Vector3(p.x, p.y, p.z),
        new THREE.Quaternion().setFromAxisAngle(_y, p.ry),
        new THREE.Vector3(p.w, p.h, p.d),
      ));
      this.clusters.push({ id, name, cx, cz, start, count: specs.length, specs, mats, bodies: [], displaced: new Uint8Array(specs.length), collapsed: false, was: new Float32Array(specs.length * 3), cells: specs.map(() => null), under: new Uint8Array(specs.length), gone: new Uint8Array(specs.length) });
    };

    // 1. Two-story fictional construction tower / scaffolding with load-bearing pillars & plank decks (west lot)
    addCluster('scaffold', '双层工地脚手架', -31, 312, (cx, cy, cz, push) => {
      const col: [number, number, number] = [0.68, 0.36, 0.22], wood: [number, number, number] = [0.62, 0.44, 0.24], steel: [number, number, number] = [0.24, 0.30, 0.38];
      const W = 4.6, D = 3.2, pH = 1.95;
      // Ground floor: 4 brick/steel columns (stacked in 2 segments so impact shears them cleanly)
      for (const sx of [-W / 2 + 0.3, W / 2 - 0.3]) for (const sz of [-D / 2 + 0.3, D / 2 - 0.3]) {
        push({ x: cx + sx, y: cy + pH * 0.25, z: cz + sz, ry: 0, w: 0.48, h: pH * 0.5, d: 0.48, mass: 300, kind: 'brick', color: col, metal: 0.05 });
        push({ x: cx + sx, y: cy + pH * 0.75 + 0.004, z: cz + sz, ry: 0, w: 0.48, h: pH * 0.5, d: 0.48, mass: 300, kind: 'brick', color: col, metal: 0.05 });
      }
      // Mid crossbeams & wooden deck planks (rest directly on the 4 columns)
      const y1 = cy + pH + 0.01;
      for (const sz of [-D / 2 + 0.3, D / 2 - 0.3]) push({ x: cx, y: y1 + 0.12, z: cz + sz, ry: 0, w: W + 0.2, h: 0.24, d: 0.34, mass: 110, kind: 'metal', color: steel, metal: 0.65 });
      for (let i = 0; i < 4; i++) {
        const px = cx - W / 2 + 0.65 + i * ((W - 1.3) / 3);
        push({ x: px, y: y1 + 0.31, z: cz, ry: 0, w: 1.05, h: 0.14, d: D + 0.15, mass: 95, kind: 'wood', color: wood, metal: 0.25 });
      }
      // Second floor: 4 lighter timber posts + crates on deck + roof sheets
      const y2 = y1 + 0.39;
      for (const sx of [-W / 2 + 0.4, W / 2 - 0.4]) for (const sz of [-D / 2 + 0.4, D / 2 - 0.4]) {
        push({ x: cx + sx, y: y2 + 0.85, z: cz + sz, ry: 0, w: 0.32, h: 1.7, d: 0.32, mass: 48, kind: 'metal', color: [0.76, 0.56, 0.12], metal: 0.6 });
      }
      // Decorative cargo crates resting on the second-floor deck
      for (const [ox, oz] of [[-0.6, 0], [0.6, 0], [0, 0.75]]) {
        push({ x: cx + ox, y: y2 + 0.355, z: cz + oz, ry: 0.1, w: 0.72, h: 0.72, d: 0.72, mass: 26, kind: 'wood', color: [0.72, 0.52, 0.28], metal: 0.25 });
      }
      // Corrugated metal roof panels
      for (const sz of [-D / 2 + 0.4, D / 2 - 0.4]) push({ x: cx, y: y2 + 1.78, z: cz + sz, ry: 0, w: W, h: 0.14, d: 0.2, mass: 52, kind: 'metal', color: steel, metal: 0.65 });
      const y3 = y2 + 1.92;
      for (let i = 0; i < 3; i++) {
        push({ x: cx - W / 2 + W * (i + 0.5) / 3, y: y3, z: cz, ry: 0, w: W / 3 + 0.05, h: 0.12, d: D + 0.4, mass: 42, kind: 'metal', color: [0.16, 0.28, 0.42], metal: 0.75 });
      }
    });

    // 2. Corrugated-tin carport / roadside kiosk (west lot, near Guotai Rd)
    addCluster('carport', '简易铁皮车棚', -14, 312, (cx, cy, cz, push) => {
      const post: [number, number, number] = [0.22, 0.25, 0.30], tin: [number, number, number] = [0.18, 0.36, 0.52], wall: [number, number, number] = [0.78, 0.76, 0.72];
      const W = 5.4, D = 3.2, H = 2.35;
      for (const sx of [-W / 2 + 0.25, 0, W / 2 - 0.25]) for (const sz of [-D / 2 + 0.25, D / 2 - 0.25]) {
        push({ x: cx + sx, y: cy + H / 2, z: cz + sz, ry: 0, w: 0.22, h: H, d: 0.22, mass: 40, kind: 'metal', color: post, metal: 0.7 });
      }
      // Back wall panels
      for (let i = 0; i < 4; i++) {
        push({ x: cx - W / 2 + W * (i + 0.5) / 4, y: cy + 0.95, z: cz - D / 2 + 0.12, ry: 0, w: W / 4 - 0.06, h: 1.85, d: 0.12, mass: 130, kind: 'brick', color: wall, metal: 0.08 });
      }
      // Rails along the posts, and the roof sheets on them
      for (const sz of [-D / 2 + 0.25, D / 2 - 0.25]) push({ x: cx, y: cy + H + 0.07, z: cz + sz, ry: 0, w: W, h: 0.13, d: 0.16, mass: 48, kind: 'metal', color: post, metal: 0.7 });
      for (let i = 0; i < 3; i++) {
        push({ x: cx - W / 2 + W * (i + 0.5) / 3, y: cy + H + 0.215, z: cz, ry: 0, w: W / 3 + 0.06, h: 0.14, d: D + 0.45, mass: 44, kind: 'metal', color: tin, metal: 0.78 });
      }
    });

    // 3. Giant Wooden Crate Pyramid on the sports track infield
    addCluster('crates', '木箱金字塔', 338, 75, (cx, cy, cz, push) => {
      const S = 0.88, gap = 0.02;
      const palette: [number, number, number][] = [[0.70, 0.49, 0.25], [0.64, 0.43, 0.21], [0.75, 0.55, 0.30]];
      for (let row = 0; row < 4; row++) {
        const n = 4 - row;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < 2; j++) {
            const ox = (j - 0.5) * (S + gap), oz = (i - (n - 1) / 2) * (S + gap);
            push({ x: cx + ox, y: cy + S * (row + 0.5) + row * 0.005, z: cz + oz, ry: 0, w: S, h: S, d: S, mass: 36, kind: 'wood', color: palette[(row + i + j) % palette.length], metal: 0.25 });
          }
        }
      }
    });

    // 4. Giant Domino Barrier Row on the sports track (chain reaction!)
    addCluster('domino', '多米诺骨牌阵', 360, 75, (cx, cy, cz, push) => {
      const n = 12, spacing = 1.25;
      const colors: [number, number, number][] = [[0.86, 0.22, 0.20], [0.92, 0.62, 0.12], [0.18, 0.58, 0.86], [0.22, 0.72, 0.42]];
      for (let i = 0; i < n; i++) {
        const oz = (i - (n - 1) / 2) * spacing;
        push({ x: cx, y: cy + 1.05, z: cz + oz, ry: 0, w: 1.15, h: 2.1, d: 0.22, mass: 120, kind: 'domino', color: colors[i % colors.length], metal: 0.06 });
      }
    });

    for (const b of BUILDS) addCluster(b.id, b.name, b.sx, b.sy, b.build);

    const g = new THREE.BoxGeometry(1, 1, 1);
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, all.length) * 4), 4);
    all.forEach((p, i) => tint.setXYZW(i, p.color[0], p.color[1], p.color[2], p.metal));
    g.setAttribute('tint', tint);
    const mat = new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: BOX_VERT, fragmentShader: BOX_FRAG, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, mat, Math.max(1, all.length)); this.mesh.visible = all.length > 0;
    this.mesh.frustumCulled = false;
    for (const cl of this.clusters) cl.mats.forEach((m, i) => this.mesh.setMatrixAt(cl.start + i, m));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mesh);
    const small = new THREE.BoxGeometry(1, 1, 1); small.setAttribute('tint', this.bitTint = new THREE.InstancedBufferAttribute(new Float32Array(BITS * 4), 4));
    this.bitMesh = new THREE.InstancedMesh(small, mat, BITS); this.bitMesh.frustumCulled = false; for (let i = 0; i < BITS; i++) this.bitMesh.setMatrixAt(i, NOTHING); this.bitMesh.visible = false; this.group.add(this.bitMesh);
  }

  private activate(cl: Cluster, on: boolean) {
    if (on === (cl.bodies.length > 0)) return;
    const E = this.ph.E;
    if (!on) {
      for (const b of cl.bodies) this.ph.world.removeRigidBody(b);
      cl.cells.forEach((c, i) => { if (c) this.ph.grid.free4(c); cl.cells[i] = null; }); cl.was.fill(0); cl.under.fill(0); cl.gone.fill(0);
      cl.bodies = [];
      cl.displaced.fill(0);
      cl.collapsed = false;
      cl.mats.forEach((m, i) => this.mesh.setMatrixAt(cl.start + i, m));
      this.mesh.instanceMatrix.needsUpdate = true;
      return;
    }
    for (const p of cl.specs) {
      _q.setFromAxisAngle(_y, p.ry);
      const b = this.ph.world.createRigidBody(
        E.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
          .setLinearDamping(0.08)
          .setAngularDamping(0.35)
      );
      this.ph.world.createCollider(
        E.ColliderDesc.cuboid(p.w / 2 - 0.002, p.h / 2 - 0.002, p.d / 2 - 0.002)
          .setMass(p.mass)
          .setFriction(p.kind === 'domino' ? 0.65 : 0.78)
          .setRestitution(p.kind === 'wood' ? 0.12 : 0.05)
          .setCollisionGroups(GROUP.junk),
        b
      );
      b.sleep();
      cl.bodies.push(b);
    }
  }

  /** all currently simulated sandbox bodies (for blast / gadgets) */
  getBodies(): RigidBody[] {
    const out: RigidBody[] = [];
    for (const cl of this.clusters) for (const b of cl.bodies) if (b.isEnabled()) out.push(b);
    for (const b of this.bits) if (b) out.push(b.body);
    return out;
  }

  /** reset all sandbox structures upright */
  tidy() {
    for (const cl of this.clusters) { this.clean(cl); this.activate(cl, false); }
    this.sweep();
    this.broken = 0;
  }

  /** the splinters go */
  private sweep(far?: (b: Bit) => boolean) { this.bits.forEach((b, i) => { if (!b || (far && !far(b))) return; this.ph.world.removeRigidBody(b.body); this.bits[i] = undefined; this.bitMesh.setMatrixAt(i, NOTHING); this.bitMesh.instanceMatrix.needsUpdate = true; }); this.bitMesh.visible = this.bits.some(b => b); }

  /** a hard blow: a crate flies apart into its boards, a column or a deck board breaks across */
  private splinter(cl: Cluster, i: number) {
    const s = cl.specs[i], b = cl.bodies[i], p = b.translation(), r = b.rotation(), u = b.linvel(), a = b.angvel(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w), list: [number, number, number, number, number, number][] = [];
    if (s.kind === 'wood' && Math.max(s.w, s.h, s.d) < 1) { const t = 0.045, e = s.w / 2 - t / 2, k = s.w / 4, l = s.w - 0.02, n = s.w / 2 - 0.012; for (const o of [-1, 1]) { for (const c of [-k, k]) { list.push([c, 0, o * e, n, l, t], [o * e, 0, c, t, l, n]); } } }
    else { const n = s.kind === 'brick' && s.h > 0.6 && s.d > 0.3 ? 3 : 2, w = s.w >= s.h && s.w >= s.d, h = !w && s.h >= s.d, size = [w ? s.w / n : s.w, h ? s.h / n : s.h, !w && !h ? s.d / n : s.d]; for (let k = 0; k < n; k++) { const o = (k + 0.5) / n - 0.5; list.push([w ? o * s.w : 0, h ? o * s.h : 0, !w && !h ? o * s.d : 0, size[0] - 0.01, size[1] - 0.01, size[2] - 0.01]); } }
    b.setEnabled(false); cl.gone[i] = 1; if (cl.cells[i]) { this.ph.grid.free4(cl.cells[i]!); cl.cells[i] = null; } this.mesh.setMatrixAt(cl.start + i, NOTHING); const E = this.ph.E, out = s.kind === 'wood' ? 1.7 : 0.5, wild = s.kind === 'wood' ? 5 : 1.6;
    for (const [ox, oy, oz, w, h, d] of list) {
      const n = this.next++ % BITS, old = this.bits[n]; if (old) this.ph.world.removeRigidBody(old.body); const o = _p.set(ox, oy, oz).applyQuaternion(q), l = o.length() || 1, k = () => (Math.random() - 0.5) * wild;
      const body = this.ph.world.createRigidBody(E.RigidBodyDesc.dynamic().setTranslation(p.x + o.x, p.y + o.y, p.z + o.z).setRotation(r).setLinvel(u.x + o.x / l * out, u.y + o.y / l * out + Math.random() * 0.6, u.z + o.z / l * out).setAngvel({ x: a.x + k(), y: a.y + k(), z: a.z + k() }).setLinearDamping(0.1).setAngularDamping(0.6));
      this.ph.world.createCollider(E.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setMass(s.mass / list.length).setFriction(0.7).setRestitution(s.kind === 'wood' ? 0.2 : 0.04).setCollisionGroups(GROUP.junk), body);
      this.bits[n] = { body, w, h, d, under: false, fresh: true }; const v = 0.86 + Math.random() * 0.24; this.bitTint.setXYZW(n, s.color[0] * v, s.color[1] * v, s.color[2] * v, s.metal); this.bitTint.needsUpdate = true;
    }
    this.bitMesh.visible = true;
  }

  /** a piece at rest: whoever walks goes round it, unless one steps over it */
  private settle(b: RigidBody, s: { w: number; h: number; d: number }, x: number, z: number) {
    const cells: number[] = [], p = b.translation(), r = b.rotation(), G = this.ph.grid, y0 = this.ph.floor(p.x, p.z), n = [s.w, s.h, s.d].map(l => Math.max(1, Math.ceil(l / 0.2))); if (p.y - y0 > 4) return cells; _q.set(r.x, r.y, r.z, r.w);
    for (let a = 0; a <= n[0]; a++) for (let c = 0; c <= n[1]; c++) for (let e = 0; e <= n[2]; e++) {
      _p.set((a / n[0] - 0.5) * s.w, (c / n[1] - 0.5) * s.h, (e / n[2] - 0.5) * s.d).applyQuaternion(_q); const X = p.x + _p.x, Y = p.y + _p.y - y0, Z = p.z + _p.z; if (Y < 0.4 || Y > 1.9 || Math.hypot(X - x, Z - z) < 0.6 || this.near.some(q => Math.hypot(q.pos.x - X, q.pos.z - Z) < 0.5)) continue; const k = G.hold(X, Z); if (k >= 0) cells.push(k);
    }
    return cells;
  }

  private room = (x: number, z: number) => this.ph.levels.free(x, this.ph.levels.ground(x, z, 0), z, 0.25);
  /** whatever moves near somebody slides past instead of touching, and people jump out of its way */
  private spare(b: RigidBody, s: { w: number; h: number; d: number }, x: number, z: number, y: number) {
    const p = b.translation(), R = Math.hypot(s.w, s.h, s.d) / 2; if (Math.hypot(p.x - x, p.z - z) > R + 0.4) return; const r = b.rotation(); _q.set(r.x, r.y, r.z, r.w); let best = 0.38, nx = 0, nz = 0;
    for (const h of [0.2, 0.8, 1.4, 1.75]) { _p.set(x - p.x, y + h - p.y, z - p.z).applyQuaternion(_i.copy(_q).invert()); _s.set(THREE.MathUtils.clamp(_p.x, -s.w / 2, s.w / 2), THREE.MathUtils.clamp(_p.y, -s.h / 2, s.h / 2), THREE.MathUtils.clamp(_p.z, -s.d / 2, s.d / 2)).applyQuaternion(_q); const dx = p.x + _s.x - x, dy = p.y + _s.y - y - h, dz = p.z + _s.z - z, d = Math.hypot(dx, dz); if (Math.abs(dy) > 0.3 || d >= best) continue; best = d; const l = d > 0.02 ? d : Math.hypot(p.x - x, p.z - z) || 1; nx = (d > 0.02 ? dx : p.x - x) / l; nz = (d > 0.02 ? dz : p.z - z) / l; }
    if (best >= 0.38) return; const k = Math.min(0.38 - best, 0.16), u = b.linvel(), into = Math.min(0, u.x * nx + u.z * nz); b.setTranslation({ x: p.x + nx * k, y: p.y, z: p.z + nz * k }, true); b.setLinvel({ x: u.x - nx * into, y: u.y, z: u.z - nz * into }, true);
  }
  private heed(b: RigidBody, s: { w: number; h: number; d: number }, x: number, z: number, walker: boolean) {
    if (walker) this.spare(b, s, x, z, this.ph.floor(x, z)); if (!this.near.length) return; const p = b.translation(), u = b.linvel(), v = Math.hypot(u.x, u.z), R = Math.max(s.w, s.h, s.d) / 2;
    for (const q of this.near) { this.spare(b, s, q.pos.x, q.pos.z, q.pos.y); if (v < 0.6) continue; const dx = q.pos.x - p.x, dz = q.pos.z - p.z, d = Math.hypot(dx, dz); if (d < R + 0.8 + v * 0.6 && dx * u.x + dz * u.z > 0) this.ph.people.startle(q, Math.sign(dx * u.z - dz * u.x) || 1, Math.atan2(u.x, u.z), this.room); }
  }

  update(dt: number, x: number, z: number, ride: Drive | null = null, walker = false) {
    if (mega && ride) this.round(ride);
    this.t += dt;
    this.due -= dt;
    if (this.due <= 0) {
      this.due = 0.3;
      for (const cl of this.clusters) {
        const d = Math.hypot(cl.cx - x, cl.cz - z);
        if (d < 46 && this.ph.laid(cl.cx, cl.cz)) this.activate(cl, true);
        else if (d > 95) this.activate(cl, false);
      }
      this.sweep(b => { const p = b.body.translation(); return p.y < -4 || Math.hypot(p.x - x, p.z - z) > 95; });
    }
    let dirty = false; const live = this.clusters.some(c => c.bodies.length), cars = live ? cars4(this.ph, ride) : []; this.near = live ? this.ph.people.list.filter(q => !q.unseen && this.clusters.some(c => c.bodies.length && Math.abs(q.pos.x - c.cx) < 16 && Math.abs(q.pos.z - c.cz) < 16)) : [];
    const beneath = (b: RigidBody, s: { w: number; h: number; d: number }, was: boolean) => { const k = tuck(b.translation(), Math.hypot(s.w, s.h, s.d) / 2, was, cars); if (k.close && ride?.car) ride.littered = true; if (k.under !== was) b.collider(0).setCollisionGroups(k.under ? GROUP.under : GROUP.junk); return k.under; };
    for (const cl of this.clusters) {
      if (!cl.bodies.length) continue;
      let newlyMoved = 0, lastX = cl.cx, lastY = 1, lastZ = cl.cz, lastKind: MatKind = 'wood';
      for (let i = 0; i < cl.bodies.length; i++) {
        const b = cl.bodies[i], sp = cl.specs[i], W = cl.was;
        if (cl.gone[i]) continue;
        if (b.isSleeping()) { if (!cl.cells[i]) cl.cells[i] = this.settle(b, sp, x, z); W[i * 3] = W[i * 3 + 1] = W[i * 3 + 2] = 0; continue; }
        dirty = true;
        const p = b.translation(), r = b.rotation(), u = b.linvel(), blow = Math.hypot(u.x - W[i * 3], u.y - W[i * 3 + 1], u.z - W[i * 3 + 2]); W[i * 3] = u.x; W[i * 3 + 1] = u.y; W[i * 3 + 2] = u.z;
        if (cl.cells[i] && Math.hypot(u.x, u.z) > 0.3) { this.ph.grid.free4(cl.cells[i]!); cl.cells[i] = null; }
        if (blow > SNAP[sp.kind]) { this.splinter(cl, i); if (!cl.displaced[i]) { cl.displaced[i] = 1; this.broken++; } newlyMoved++; lastX = p.x; lastY = p.y; lastZ = p.z; lastKind = sp.kind; this.last.set(p.x, p.y, p.z); continue; }
        cl.under[i] = beneath(b, sp, !!cl.under[i]) ? 1 : 0; this.heed(b, sp, x, z, walker);
        _m.compose(_p.set(p.x, p.y, p.z), _q.set(r.x, r.y, r.z, r.w), _s.set(sp.w, sp.h, sp.d));
        this.mesh.setMatrixAt(cl.start + i, _m);
        if (!cl.displaced[i]) {
          const dist = Math.hypot(p.x - sp.x, p.y - sp.y, p.z - sp.z);
          if (dist > 0.32) {
            cl.displaced[i] = 1;
            this.broken++;
            newlyMoved++;
            lastX = p.x; lastY = p.y; lastZ = p.z; lastKind = sp.kind; this.last.set(p.x, p.y, p.z);
          }
        }
      }
      if (newlyMoved > 0 && this.t - this.lastSound > 0.14) {
        this.lastSound = this.t;
        const snd = lastKind === 'wood' ? 'wood' : lastKind === 'metal' ? 'metal' : 'stone';
        this.noise.crash(snd, Math.min(1, 0.35 + newlyMoved * 0.18));
        this.marks.puff(1, lastX, Math.max(0.2, lastY), lastZ, Math.min(18, 4 + newlyMoved * 3), 2.4, 0.55, 1.8);
        if (lastKind === 'metal') this.marks.puff(2, lastX, Math.max(0.3, lastY), lastZ, 8, 3.5, 0.015, 0.45);
        this.onBreak?.(cl.name, Math.min(3, newlyMoved)); if (newlyMoved > 3) this.onMore?.(newlyMoved - 3);
      } else if (newlyMoved > 0) this.onMore?.(newlyMoved);
      if (!cl.collapsed) {
        let count = 0;
        for (let i = 0; i < cl.displaced.length; i++) count += cl.displaced[i];
        if (count >= Math.max(3, Math.floor(cl.count * 0.45))) {
          cl.collapsed = true;
          const heavy = cl.specs.reduce((n, s) => n + s.mass, 0) / cl.count > 50; /* light posts and boxes raise no cloud that hides them */ this.marks.puff(1, cl.cx, this.ph.floor(cl.cx, cl.cz) + (heavy ? 1.0 : 0.3), cl.cz, heavy ? 28 : 8, 3.4, heavy ? 1.1 : 0.4, heavy ? 2.8 : 1.2);
          this.noise.crash(heavy ? 'stone' : 'wood', 0.95);
          this.onBreak?.(cl.name, 4);
        }
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    let bits = false; this.bits.forEach((c, i) => { if (!c) return; const b = c.body; if (!c.fresh && b.isSleeping()) return; c.fresh = false; bits = true; c.under = beneath(b, c, c.under); this.heed(b, c, x, z, walker); const p = b.translation(), r = b.rotation(); this.bitMesh.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q.set(r.x, r.y, r.z, r.w), _s.set(c.w, c.h, c.d))); });
    if (bits) this.bitMesh.instanceMatrix.needsUpdate = true;
  }

  /** a piece takes on a colour; false when the body is none of these */
  paint(b: RigidBody, c: THREE.Color) {
    for (const cl of this.clusters) { const i = cl.bodies.findIndex(q => q.handle === b.handle); if (i < 0) continue; const t = this.tint; t.setXYZW(cl.start + i, c.r * c.r * 0.9, c.g * c.g * 0.9, c.b * c.b * 0.9, cl.specs[i].metal); t.needsUpdate = true; this.stained.add(cl); return true; } return false;
  }
  private get tint() { return this.mesh.geometry.attributes.tint as THREE.InstancedBufferAttribute; } private stained = new Set<Cluster>();
  private clean(cl: Cluster) { if (!this.stained.delete(cl)) return; cl.specs.forEach((p, i) => this.tint.setXYZW(cl.start + i, p.color[0], p.color[1], p.color[2], p.metal)); this.tint.needsUpdate = true; }
  /** one structure stands again, ready to be knocked down */
  rebuild(id: string) { const cl = this.clusters.find(c => c.id === id); if (!cl) return; const on = cl.bodies.length > 0; this.clean(cl); this.activate(cl, false); if (on) this.activate(cl, true); }
  /** how many pieces of it have fallen, out of how many */
  fallen(id: string): [number, number] { const cl = this.clusters.find(c => c.id === id); return cl ? [cl.displaced.reduce((a, b) => a + b, 0), cl.count] : [0, 0]; }
  /** nothing of it moves any more */
  still(id: string) { const cl = this.clusters.find(c => c.id === id); return !cl || cl.bodies.every((b, i) => cl.gone[i] || b.isSleeping()); }
  /** what lies in ruins nearby and could stand again: nobody and no vehicle is where its pieces go */
  ruin(x: number, z: number, taken: (x: number, z: number, r: number) => boolean): { id: string; name: string } | null {
    let best: Cluster | null = null, bd = 16; for (const cl of this.clusters) { if (!cl.collapsed || !cl.bodies.length) continue; const d = Math.min(...cl.specs.map(s => Math.hypot(s.x - x, s.z - z))); if (d < bd) { bd = d; best = cl; } }
    return best && this.still(best.id) && !best.specs.some(s => taken(s.x, s.z, Math.hypot(s.w, s.d) / 2 + 0.4)) ? best : null;
  }
  /** it stands again, and its splinters are gone */
  raise(id: string) { const cl = this.clusters.find(c => c.id === id); if (!cl) return; const xs = cl.specs.map(s => [s.x, s.z]); this.sweep(b => { const p = b.body.translation(); return xs.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 7); }); this.rebuild(id); this.marks.puff(1, cl.cx, this.ph.floor(cl.cx, cl.cz) + 0.6, cl.cz, 20, 3, 0.8, 1.2); }
}

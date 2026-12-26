import type { RigidBody } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { Noises } from './fx';
import type { Marks } from './marks';
import { GROUP, type Physics } from './physics';

/* Fictional sandbox structures & stunt ramps for open-world physics play.
   All large destructible structures sit on fictional/open lots (across Guotai Rd from the west gate and on the sports track)
   so real school buildings stay intact while players can trigger real gravity-driven collapses and chain reactions. */

type MatKind = 'brick' | 'wood' | 'metal' | 'domino';
type PieceSpec = {
  x: number; y: number; z: number; ry: number;
  w: number; h: number; d: number;
  mass: number; kind: MatKind; color: [number, number, number]; metal: number;
};
type Cluster = {
  id: string; name: string; cx: number; cz: number;
  start: number; count: number;
  specs: PieceSpec[];
  mats: THREE.Matrix4[];
  bodies: RigidBody[];
  displaced: Uint8Array;
  collapsed: boolean;
};

export type RampSpec = { sx: number; sy: number; yaw: number; w: number; h: number; l: number; name: string };
export const RAMPS: RampSpec[] = [
  { sx: -12, sy: 344, yaw: Math.PI, w: 4.8, h: 1.85, l: 7.5, name: '西门空地飞坡' },
  { sx: 349, sy: 96, yaw: Math.PI, w: 5.4, h: 2.05, l: 8.2, name: '北操场南飞坡' },
  { sx: 349, sy: 56, yaw: 0, w: 5.4, h: 2.05, l: 8.2, name: '北操场北飞坡' },
  { sx: 304, sy: 337, yaw: -Math.PI / 2, w: 4.6, h: 1.55, l: 6.8, name: '集会广场飞坡' },
];

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _y = new THREE.Vector3(0, 1, 0);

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

export class Sandbox {
  private group = new THREE.Group();
  private mesh!: THREE.InstancedMesh;
  private clusters: Cluster[] = [];
  private due = 0;
  private lastSound = 0;
  private t = 0;
  broken = 0;
  onBreak: ((name: string, weight: number) => void) | null = null;

  constructor(live: LivePass, private ph: Physics, private marks: Marks, private noise: Noises) {
    this.buildRamps(live);
    this.buildStructures(live);
    live.scene.add(this.group);
    live.casters.push(this.group);
  }

  show(on: boolean) { this.group.visible = on; }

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
      const cx = wx(sx), cz = wz(sy), cy = this.ph.floor(cx, cz), start = all.length, specs: PieceSpec[] = [];
      build(cx, cy, cz, p => { specs.push(p); all.push(p); });
      const mats = specs.map(p => new THREE.Matrix4().compose(
        new THREE.Vector3(p.x, p.y, p.z),
        new THREE.Quaternion().setFromAxisAngle(_y, p.ry),
        new THREE.Vector3(p.w, p.h, p.d),
      ));
      this.clusters.push({ id, name, cx, cz, start, count: specs.length, specs, mats, bodies: [], displaced: new Uint8Array(specs.length), collapsed: false });
    };

    // 1. Two-story fictional construction tower / scaffolding with load-bearing pillars & plank decks (west lot)
    addCluster('scaffold', '双层工地脚手架', -22, 330, (cx, cy, cz, push) => {
      const col: [number, number, number] = [0.68, 0.36, 0.22], wood: [number, number, number] = [0.62, 0.44, 0.24], steel: [number, number, number] = [0.24, 0.30, 0.38];
      const W = 4.6, D = 3.2, pH = 1.95;
      // Ground floor: 4 brick/steel columns (stacked in 2 segments so impact shears them cleanly)
      for (const sx of [-W / 2 + 0.3, W / 2 - 0.3]) for (const sz of [-D / 2 + 0.3, D / 2 - 0.3]) {
        push({ x: cx + sx, y: cy + pH * 0.25, z: cz + sz, ry: 0, w: 0.48, h: pH * 0.5, d: 0.48, mass: 55, kind: 'brick', color: col, metal: 0.05 });
        push({ x: cx + sx, y: cy + pH * 0.75 + 0.004, z: cz + sz, ry: 0, w: 0.48, h: pH * 0.5, d: 0.48, mass: 55, kind: 'brick', color: col, metal: 0.05 });
      }
      // Mid crossbeams & wooden deck planks (rest directly on the 4 columns)
      const y1 = cy + pH + 0.01;
      for (const sz of [-D / 2 + 0.3, D / 2 - 0.3]) push({ x: cx, y: y1 + 0.12, z: cz + sz, ry: 0, w: W + 0.2, h: 0.24, d: 0.34, mass: 48, kind: 'metal', color: steel, metal: 0.65 });
      for (let i = 0; i < 4; i++) {
        const px = cx - W / 2 + 0.65 + i * ((W - 1.3) / 3);
        push({ x: px, y: y1 + 0.31, z: cz, ry: 0, w: 1.05, h: 0.14, d: D + 0.15, mass: 30, kind: 'wood', color: wood, metal: 0.25 });
      }
      // Second floor: 4 lighter timber posts + crates on deck + roof sheets
      const y2 = y1 + 0.39;
      for (const sx of [-W / 2 + 0.4, W / 2 - 0.4]) for (const sz of [-D / 2 + 0.4, D / 2 - 0.4]) {
        push({ x: cx + sx, y: y2 + 0.85, z: cz + sz, ry: 0, w: 0.32, h: 1.7, d: 0.32, mass: 36, kind: 'metal', color: [0.76, 0.56, 0.12], metal: 0.6 });
      }
      // Decorative cargo crates resting on the second-floor deck
      for (const [ox, oz] of [[-0.6, 0], [0.6, 0], [0, 0.75]]) {
        push({ x: cx + ox, y: y2 + 0.38, z: cz + oz, ry: 0.1, w: 0.72, h: 0.72, d: 0.72, mass: 20, kind: 'wood', color: [0.72, 0.52, 0.28], metal: 0.25 });
      }
      // Corrugated metal roof panels
      const y3 = y2 + 1.78;
      for (let i = 0; i < 3; i++) {
        push({ x: cx - W / 2 + W * (i + 0.5) / 3, y: y3, z: cz, ry: 0, w: W / 3 + 0.05, h: 0.12, d: D + 0.4, mass: 24, kind: 'metal', color: [0.16, 0.28, 0.42], metal: 0.75 });
      }
    });

    // 2. Corrugated-tin carport / roadside kiosk (west lot, near Guotai Rd)
    addCluster('carport', '简易铁皮车棚', -11, 312, (cx, cy, cz, push) => {
      const post: [number, number, number] = [0.22, 0.25, 0.30], tin: [number, number, number] = [0.18, 0.36, 0.52], wall: [number, number, number] = [0.78, 0.76, 0.72];
      const W = 5.4, D = 3.2, H = 2.35;
      for (const sx of [-W / 2 + 0.25, 0, W / 2 - 0.25]) for (const sz of [-D / 2 + 0.25, D / 2 - 0.25]) {
        push({ x: cx + sx, y: cy + H / 2, z: cz + sz, ry: 0, w: 0.22, h: H, d: 0.22, mass: 28, kind: 'metal', color: post, metal: 0.7 });
      }
      // Back wall panels
      for (let i = 0; i < 4; i++) {
        push({ x: cx - W / 2 + W * (i + 0.5) / 4, y: cy + 0.95, z: cz - D / 2 + 0.12, ry: 0, w: W / 4 - 0.06, h: 1.85, d: 0.12, mass: 22, kind: 'brick', color: wall, metal: 0.08 });
      }
      // Roof sheets
      for (let i = 0; i < 3; i++) {
        push({ x: cx - W / 2 + W * (i + 0.5) / 3, y: cy + H + 0.09, z: cz, ry: 0, w: W / 3 + 0.06, h: 0.14, d: D + 0.45, mass: 26, kind: 'metal', color: tin, metal: 0.78 });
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
            push({ x: cx + ox, y: cy + S * (row + 0.5) + row * 0.005, z: cz + oz, ry: 0, w: S, h: S, d: S, mass: 18, kind: 'wood', color: palette[(row + i + j) % palette.length], metal: 0.25 });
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
        push({ x: cx, y: cy + 1.05, z: cz + oz, ry: 0, w: 1.15, h: 2.1, d: 0.22, mass: 26, kind: 'domino', color: colors[i % colors.length], metal: 0.06 });
      }
    });

    // 5. Phase D Megastructure: 36-piece S-curve Giant Domino Wave (west demolition arena)
    addCluster('mega-domino', '36 块巨型弧形多米诺奇观', -28, 360, (cx, cy, cz, push) => {
      const n = 36;
      const colors: [number, number, number][] = [[0.94, 0.24, 0.24], [0.96, 0.62, 0.12], [0.95, 0.84, 0.16], [0.18, 0.76, 0.44], [0.16, 0.64, 0.94], [0.64, 0.34, 0.92]];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const z = cz - 26 + i * 1.48;
        const x = cx + Math.sin(t * Math.PI * 2.2) * 5.2;
        const slope = Math.cos(t * Math.PI * 2.2) * 5.2 * (Math.PI * 2.2 / (n * 1.48));
        const ry = Math.atan2(slope, 1);
        push({ x, y: cy + 1.55, z, ry, w: 1.45, h: 3.1, d: 0.28, mass: 38, kind: 'domino', color: colors[i % colors.length], metal: 0.08 });
      }
    });

    // 6. Phase D Megastructure: 7-story 18m Collapsible Mega Steel & Masonry Tower (west lot)
    addCluster('mega-tower', '18 米七层钢构巨塔奇观', -34, 304, (cx, cy, cz, push) => {
      const floors = 7, fH = 2.45, baseW = 5.4;
      const steel: [number, number, number] = [0.22, 0.28, 0.38], gold: [number, number, number] = [0.92, 0.66, 0.14], brick: [number, number, number] = [0.74, 0.34, 0.22];
      for (let f = 0; f < floors; f++) {
        const w = Math.max(2.6, baseW - f * 0.36);
        const y0 = cy + f * fH;
        const postH = fH - 0.24;
        for (const sx of [-w / 2 + 0.26, w / 2 - 0.26]) for (const sz of [-w / 2 + 0.26, w / 2 - 0.26]) {
          push({ x: cx + sx, y: y0 + postH / 2 + 0.01, z: cz + sz, ry: 0, w: 0.44, h: postH, d: 0.44, mass: 46 - f * 4, kind: f % 2 ? 'metal' : 'brick', color: f % 2 ? steel : brick, metal: f % 2 ? 0.68 : 0.06 });
        }
        // Floor slab resting cleanly atop the 4 columns
        push({ x: cx, y: y0 + postH + 0.13, z: cz, ry: 0, w: w + 0.25, h: 0.22, d: w + 0.25, mass: 52 - f * 4, kind: 'metal', color: f === floors - 1 ? gold : steel, metal: 0.72 });
      }
      // Golden beacon spire crown on top of floor 7
      push({ x: cx, y: cy + floors * fH + 1.1, z: cz, ry: 0, w: 0.65, h: 2.1, d: 0.65, mass: 22, kind: 'metal', color: gold, metal: 0.85 });
    });

    const g = new THREE.BoxGeometry(1, 1, 1);
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 4), 4);
    all.forEach((p, i) => tint.setXYZW(i, p.color[0], p.color[1], p.color[2], p.metal));
    g.setAttribute('tint', tint);
    const mat = new THREE.ShaderMaterial({ uniforms: live.uniforms, vertexShader: BOX_VERT, fragmentShader: BOX_FRAG, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, mat, all.length);
    this.mesh.frustumCulled = false;
    for (const cl of this.clusters) cl.mats.forEach((m, i) => this.mesh.setMatrixAt(cl.start + i, m));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mesh);
  }

  private activate(cl: Cluster, on: boolean) {
    if (on === (cl.bodies.length > 0)) return;
    const E = this.ph.E;
    if (!on) {
      for (const b of cl.bodies) this.ph.world.removeRigidBody(b);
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
    for (const cl of this.clusters) out.push(...cl.bodies);
    return out;
  }

  /** reset all sandbox structures upright */
  tidy() {
    for (const cl of this.clusters) this.activate(cl, false);
    this.broken = 0;
  }

  update(dt: number, x: number, z: number) {
    this.t += dt;
    this.due -= dt;
    if (this.due <= 0) {
      this.due = 0.3;
      for (const cl of this.clusters) {
        const d = Math.hypot(cl.cx - x, cl.cz - z);
        if (d < 64 && this.ph.laid(cl.cx, cl.cz)) this.activate(cl, true);
        else if (d > 115) this.activate(cl, false);
      }
    }
    let dirty = false;
    for (const cl of this.clusters) {
      if (!cl.bodies.length) continue;
      let newlyMoved = 0, lastX = cl.cx, lastY = 1, lastZ = cl.cz, lastKind: MatKind = 'wood';
      for (let i = 0; i < cl.bodies.length; i++) {
        const b = cl.bodies[i];
        if (b.isSleeping()) continue;
        dirty = true;
        const p = b.translation(), r = b.rotation(), sp = cl.specs[i];
        _m.compose(_p.set(p.x, p.y, p.z), _q.set(r.x, r.y, r.z, r.w), _s.set(sp.w, sp.h, sp.d));
        this.mesh.setMatrixAt(cl.start + i, _m);
        if (!cl.displaced[i]) {
          const dist = Math.hypot(p.x - sp.x, p.y - sp.y, p.z - sp.z);
          if (dist > 0.32) {
            cl.displaced[i] = 1;
            this.broken++;
            newlyMoved++;
            lastX = p.x; lastY = p.y; lastZ = p.z; lastKind = sp.kind;
          }
        }
      }
      if (newlyMoved > 0 && this.t - this.lastSound > 0.14) {
        this.lastSound = this.t;
        const snd = lastKind === 'wood' ? 'wood' : lastKind === 'metal' ? 'metal' : 'stone';
        this.noise.crash(snd, Math.min(1, 0.35 + newlyMoved * 0.18));
        this.marks.puff(1, lastX, Math.max(0.2, lastY), lastZ, Math.min(18, 4 + newlyMoved * 3), 2.4, 0.55, 1.8);
        if (lastKind === 'metal') this.marks.puff(2, lastX, Math.max(0.3, lastY), lastZ, 8, 3.5, 0.015, 0.45);
        this.onBreak?.(cl.name, Math.min(3, newlyMoved));
      }
      if (!cl.collapsed) {
        let count = 0;
        for (let i = 0; i < cl.displaced.length; i++) count += cl.displaced[i];
        if (count >= Math.max(3, Math.floor(cl.count * 0.45))) {
          cl.collapsed = true;
          this.marks.puff(1, cl.cx, this.ph.floor(cl.cx, cl.cz) + 1.0, cl.cz, 28, 3.4, 1.1, 2.8);
          this.noise.crash('stone', 0.95);
          this.onBreak?.(cl.name, 4);
        }
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

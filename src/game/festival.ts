import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { Noises } from './fx';

/* 300 lit drones above the lake at night. The show has a beginning and an end: they rise, count down, draw one figure after another with a salvo at
   every change, burst into a flower and come down again, three quarters of a minute in all. A firework of the player's own makes them all flare up
   in its colour. Brought over from PR 53. One draw call. */

const COUNT = 300;
const VERT = /* glsl */ `attribute vec4 tint; varying vec4 vT; varying vec3 vW; void main(){ vT = tint; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BLEND = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

type Pt = [number, number, number, number, number, number]; // x, y, z, r, g, b

/** Sample a crisp 5x7 ASCII/pixel glyph bitmap into 3D sky coordinates */
const GLYPHS: Record<string, string[]> = {
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  // Stylized 9x9 "太" and "和" sky calligraphy
  '太': [
    '....#....',
    '....#....',
    '#########',
    '....#....',
    '...#.#...',
    '..#...#..',
    '.#..#..#.',
    '#...#...#',
    '.........',
  ],
  '和': [
    '..##.####',
    '.#...#..#',
    '####.#..#',
    '..#..#..#',
    '.###.#..#',
    '#.#..#..#',
    '..#..####',
    '..#......',
    '..#......',
  ],
};

function makeTextFormation(chars: string[], scale: number, gap: number, colA: [number, number, number], colB: [number, number, number]): Pt[] {
  const raw: Pt[] = [];
  const totalW = chars.reduce((s, ch) => s + (GLYPHS[ch]?.[0].length ?? 5), 0) + (chars.length - 1) * gap;
  let cursor = -totalW / 2;
  for (let ci = 0; ci < chars.length; ci++) {
    const g = GLYPHS[chars[ci]];
    if (!g) continue;
    const h = g.length, w = g[0].length;
    const c = ci % 2 ? colB : colA;
    for (let r = 0; r < h; r++) {
      for (let col = 0; col < w; col++) {
        if (g[r][col] === '#') {
          const dot = (x: number, y: number) => raw.push([(cursor + x) * scale, (h / 2 - y) * scale, 0, c[0], c[1], c[2]]), lit = (x: number, y: number) => g[y]?.[x] === '#'; dot(col, r);
          // one more between neighbours, so that a stroke reads as a line
          if (lit(col + 1, r)) dot(col + 0.5, r); if (lit(col, r + 1)) dot(col, r + 0.5); for (const e of [-1, 1]) if (lit(col + e, r + 1) && !lit(col + e, r) && !lit(col, r + 1)) dot(col + e / 2, r + 0.5);
        }
      }
    }
    cursor += w + gap;
  }
  // Fill remaining drones into an ornate glowing halo frame around the text
  const out: Pt[] = [];
  for (let i = 0; i < COUNT; i++) {
    if (i < raw.length) {
      out.push(raw[i]);
    } else {
      const k = (i - raw.length) / Math.max(1, COUNT - raw.length);
      const a = k * Math.PI * 2;
      const rx = (totalW * scale) * 0.62, ry = 16;
      const hue = (k + 0.1) % 1;
      const cc = new THREE.Color().setHSL(hue, 0.95, 0.62);
      out.push([Math.cos(a) * rx, Math.sin(a) * ry, Math.sin(a * 3) * 3.5, cc.r * 1.4, cc.g * 1.4, cc.b * 1.4]);
    }
  }
  return out;
}

function makeOrbitRings(): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < COUNT; i++) {
    const ring = i % 3;
    const k = Math.floor(i / 3) / (COUNT / 3);
    const a = k * Math.PI * 2;
    if (ring === 0) {
      out.push([Math.cos(a) * 28, Math.sin(a) * 9, Math.sin(a) * 24, 0.25, 0.92, 1.5]);
    } else if (ring === 1) {
      out.push([Math.cos(a) * 20, Math.cos(a) * 14, Math.sin(a) * 20, 1.5, 0.85, 0.18]);
    } else {
      const phi = Math.acos(1 - 2 * k), th = Math.PI * (1 + Math.sqrt(5)) * i;
      const R = 9.5;
      out.push([Math.sin(phi) * Math.cos(th) * R, Math.cos(phi) * R, Math.sin(phi) * Math.sin(th) * R, 1.35, 0.35, 1.45]);
    }
  }
  return out;
}

function makePhoenixWings(): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < COUNT; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const k = Math.floor(i / 2) / (COUNT / 2);
    const span = 4 + k * 34;
    const feather = (i % 7) / 6;
    const x = side * span;
    const y = Math.sin(k * Math.PI * 0.85) * 18 - feather * 6.5;
    const z = Math.cos(k * Math.PI) * 7 - feather * 3;
    const col = new THREE.Color().setHSL(0.08 + k * 0.48, 0.95, 0.6);
    out.push([x, y, z, col.r * 1.5, col.g * 1.5, col.b * 1.5]);
  }
  return out;
}

/** the last figure: a ball of rays that opens */
function makeFlower(): Pt[] {
  const out: Pt[] = [], c = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const ray = Math.floor(i / 5), k = (i % 5 + 1) / 5, phi = Math.acos(1 - 2 * (ray + 0.5) / (COUNT / 5)), th = Math.PI * (1 + Math.sqrt(5)) * ray, r = 7 + 21 * k;
    c.setHSL(0.11 - 0.13 * k + 1, 0.95, 0.62 - 0.08 * k); out.push([Math.sin(phi) * Math.cos(th) * r, Math.cos(phi) * r, Math.sin(phi) * Math.sin(th) * r, c.r * 1.6, c.g * 1.6, c.b * 1.6]);
  }
  return out;
}
/** low over the water, where they come from and go back to */
function makeRest(): Pt[] { const out: Pt[] = []; for (let i = 0; i < COUNT; i++) { const a = i * 2.39996, r = 6 + Math.sqrt(i) * 2.1; out.push([Math.cos(a) * r, -54 + (i % 5) * 1.4, Math.sin(a) * r, 0.35, 0.92, 1.45]); } return out; }

type Act = { name: string; s: number; /** how quickly they get there */ k: number; form: () => Pt[]; turn?: number; flap?: boolean; /** fireworks when it begins, and then one every so many seconds */ salvo?: number; every?: number };
const GO: [number, number, number] = [0.3, 1.1, 1.5], digit = (d: string): Act => ({ name: d, s: 1.5, k: 5, form: () => makeTextFormation([d], 3.4, 2, GO, GO) });
const ACTS: Act[] = [
  { ...digit('3'), s: 3.6, k: 1.9 }, digit('2'), digit('1'),
  { name: '1938', s: 6.6, k: 3, form: () => makeTextFormation(['1', '9', '3', '8'], 2.4, 2, [1.5, 0.96, 0.22], [0.28, 0.92, 1.5]), salvo: 5, every: 1.8 },
  { name: '太和', s: 6.6, k: 2.4, form: () => makeTextFormation(['太', '和'], 2.7, 3, [1.5, 0.35, 0.3], [1.5, 0.95, 0.25]), salvo: 4, every: 1.8 },
  { name: '星环', s: 6.6, k: 2.4, form: makeOrbitRings, turn: 0.35, salvo: 4, every: 1.6 },
  { name: '飞翼', s: 7, k: 2.4, form: makePhoenixWings, turn: 0.12, flap: true, salvo: 4, every: 1.4 },
  { name: '花开', s: 6, k: 3.2, form: makeFlower, turn: 0.5, salvo: 7, every: 0.55 },
  { name: '谢幕', s: 5, k: 1.3, form: makeRest },
];

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);

export class Festival {
  active = false;
  private mesh: THREE.InstancedMesh;
  private tintAttr: THREE.InstancedBufferAttribute;
  private cur = new Float32Array(COUNT * 6); // x,y,z,r,g,b
  private forms: Pt[][];
  private phase = 0; private left = 0; private rot = 0; private face = 0;
  private t = 0;
  private fwT = 0; private salvo = 0;
  /** a flare that runs outward through them */ private wave = 9; private hue = new THREE.Color();
  /** sends up a shell that bursts there, see fireworks.ts */ fire: ((x: number, y: number, z: number, n: number, last: boolean) => void) | null = null;
  /** it is over by itself, not because somebody broke it off */ onEnd: (() => void) | null = null;
  readonly center = new THREE.Vector3(wx(185), 68, wz(315));

  constructor(live: LivePass, private noise: Noises) {
    this.forms = ACTS.map(a => a.form());
    // Initialize positions at first formation
    for (let i = 0; i < COUNT; i++) {
      const p = this.forms[0][i];
      for (let k = 0; k < 6; k++) this.cur[i * 6 + k] = p[k];
    }

    const geo = new THREE.SphereGeometry(0.52, 6, 6);
    const tints = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) { tints[i * 4] = 1; tints[i * 4 + 1] = 0.85; tints[i * 4 + 2] = 0.2; tints[i * 4 + 3] = 1; }
    this.tintAttr = new THREE.InstancedBufferAttribute(tints, 4);
    geo.setAttribute('tint', this.tintAttr);

    const mat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec4 vT; varying vec3 vW;
        void main(){
          float g = hidden(0.1); if (g <= 0.01) discard;
          float tw = 0.82 + 0.18 * sin(time * 6.0 + vW.x * 0.5 + vW.y * 0.3);
          vec3 col = vT.rgb * tw;
          float a = 0.95 * g;
          gl_FragColor = vec4(film(col) * a, a);
        }`,
      ...BLEND,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    live.scene.add(this.mesh);
  }

  /** (x, z): who watches; the writing turns its face that way */
  setActive(on: boolean, x = this.center.x, z = this.center.z + 1) {
    this.active = on;
    this.mesh.visible = on;
    if (on) {
      this.t = 0; this.rot = this.face = Math.atan2(this.center.x - x, z - this.center.z); this.begin(0); this.wave = 9;
      const rest = makeRest(); for (let i = 0; i < COUNT; i++) for (let j = 0; j < 6; j++) this.cur[i * 6 + j] = rest[i][j];
    }
  }
  private begin(i: number) { const a = ACTS[this.phase = i]; this.left = a.s; this.salvo = a.salvo ?? 0; this.fwT = 0.5; if (i) this.noise.climb(6 + i); }

  /** what they draw just now */
  get currentLabel() { return ACTS[this.phase].name; }
  /** somebody sent up a firework of his own: they answer in its colour */
  cheer(tint: THREE.Color) { if (!this.active || this.wave < 1.2) return; this.wave = 0; this.hue.copy(tint); }

  update(dt: number) {
    if (!this.active) return;
    this.t += dt; this.wave += dt;
    if ((this.left -= dt) <= 0) { if (this.phase + 1 >= ACTS.length) { this.setActive(false); this.onEnd?.(); return; } this.begin(this.phase + 1); }
    const act = ACTS[this.phase], target = this.forms[this.phase], k = 1 - Math.exp(-dt * act.k);
    if (act.turn) this.rot += dt * act.turn; else { const off = this.face + Math.sin(this.t * 0.4) * 0.16 - this.rot; this.rot += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 3)); } // writing turns its face to them again
    const cs = Math.cos(this.rot), sn = Math.sin(this.rot), flap = act.flap ? Math.sin(this.t * 3.2) * 0.25 : 0, arr = this.tintAttr.array as Float32Array;

    for (let i = 0; i < COUNT; i++) {
      const dst = target[i], o = i * 6;
      for (let j = 0; j < 6; j++) this.cur[o + j] += (dst[j] - this.cur[o + j]) * k;
      const lx = this.cur[o], ly = this.cur[o + 1] + (flap ? Math.abs(lx) * flap : 0), lz = this.cur[o + 2], late = this.wave - Math.hypot(lx, ly) / 34, f = late > 0 && late < 2 ? Math.min(1, late * 8) * (1 - late / 2) : 0;
      const rx = lx * cs - lz * sn, rz = lx * sn + lz * cs;
      _m.compose(_p.set(this.center.x + rx, this.center.y + ly, this.center.z + rz), _q, _s.setScalar(1 + f * 0.7));
      this.mesh.setMatrixAt(i, _m);
      arr[i * 4] = this.cur[o + 3] + (this.hue.r * 2.4 - this.cur[o + 3]) * f;
      arr[i * 4 + 1] = this.cur[o + 4] + (this.hue.g * 2.4 - this.cur[o + 4]) * f;
      arr[i * 4 + 2] = this.cur[o + 5] + (this.hue.b * 2.4 - this.cur[o + 5]) * f;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tintAttr.needsUpdate = true;

    // a row of bursts from left to right when a figure appears, then single ones beside it, never in front of it
    if ((this.fwT -= dt) > 0 || !act.every) return; const n = act.salvo ?? 0, in1 = this.salvo > 0, x = in1 ? ((n - this.salvo) / Math.max(1, n - 1) - 0.5) * 110 : (Math.random() < 0.5 ? -1 : 1) * (48 + Math.random() * 30); if (in1) this.salvo--; this.fwT = in1 && this.salvo ? 0.17 : act.every * (0.8 + Math.random() * 0.4);
    const fy = in1 ? 52 + 10 * Math.sin((n - this.salvo) / n * Math.PI) : 50 + Math.random() * 34, z = -26 - Math.random() * 20, c = Math.cos(this.face), q = Math.sin(this.face);
    this.fire?.(this.center.x + x * c - z * q, fy, this.center.z + x * q + z * c, this.phase, act.name === '花开');
  }
}

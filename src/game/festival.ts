import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { Noises } from './fx';
import type { Marks } from './marks';

/* Phase E: 300-Drone Coordinated Night Sky Light Show + Automated Lakeside Fireworks Matrix.
   Floats 56-86 m over Zhuangyuan Lake & Main Plaza, smoothly morphing across 4 iconic formations:
   "1938" -> "太和" -> "双星环" -> "璀璨飞翼" in a single InstancedMesh draw call! */

const COUNT = 300;
const VERT = /* glsl */ `attribute vec4 tint; varying vec4 vT; varying vec3 vW; void main(){ vT = tint; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BLEND = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

type Pt = [number, number, number, number, number, number]; // x, y, z, r, g, b

/** Sample a crisp 5x7 ASCII/pixel glyph bitmap into 3D sky coordinates */
const GLYPHS: Record<string, string[]> = {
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
          raw.push([(cursor + col) * scale, (h / 2 - r) * scale, 0, c[0], c[1], c[2]]);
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

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);

export class Festival {
  active = false;
  private mesh: THREE.InstancedMesh;
  private tintAttr: THREE.InstancedBufferAttribute;
  private cur = new Float32Array(COUNT * 6); // x,y,z,r,g,b
  private forms: Pt[][];
  private phase = 0;
  private t = 0;
  private fwT = 0;
  private center = new THREE.Vector3(wx(185), 68, wz(315));
  readonly formNames = ['1938 · 建校荣光', '太和中学 · 星空书画', '双星轨道 · 科技星环', '璀璨飞翼 · 太和腾飞'];

  constructor(private live: LivePass, private marks: Marks | null, private noise: Noises) {
    this.forms = [
      makeTextFormation(['1', '9', '3', '8'], 2.4, 2, [1.5, 0.96, 0.22], [0.28, 0.92, 1.5]),
      makeTextFormation(['太', '和'], 2.7, 3, [1.5, 0.35, 0.3], [1.5, 0.95, 0.25]),
      makeOrbitRings(),
      makePhoenixWings(),
    ];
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

  setActive(on: boolean) {
    this.active = on;
    this.mesh.visible = on;
    if (on) {
      this.t = 0; this.phase = 0; this.fwT = 0.6;
      // Start drones hovering low over Zhuangyuan Lake so they rise majestically into formation
      for (let i = 0; i < COUNT; i++) {
        const o = i * 6, a = i * 2.39996, r = 6 + Math.sqrt(i) * 2.1;
        this.cur[o] = Math.cos(a) * r;
        this.cur[o + 1] = -54 + (i % 5) * 1.4;
        this.cur[o + 2] = Math.sin(a) * r;
        this.cur[o + 3] = 0.35; this.cur[o + 4] = 0.92; this.cur[o + 5] = 1.45;
      }
    }
  }

  get currentLabel() { return this.formNames[this.phase % this.formNames.length]; }

  update(dt: number) {
    if (!this.active) return;
    this.t += dt;
    this.phase = Math.floor(this.t / 7.5) % this.forms.length;
    const target = this.forms[this.phase];
    const k = 1 - Math.exp(-dt * 2.4);
    const rot = this.phase >= 2 ? this.t * 0.35 : Math.sin(this.t * 0.4) * 0.18;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const flap = this.phase === 3 ? Math.sin(this.t * 3.2) * 0.25 : 0;
    const arr = this.tintAttr.array as Float32Array;

    for (let i = 0; i < COUNT; i++) {
      const dst = target[i], o = i * 6;
      for (let j = 0; j < 6; j++) this.cur[o + j] += (dst[j] - this.cur[o + j]) * k;
      const lx = this.cur[o], ly = this.cur[o + 1] + (flap ? Math.abs(lx) * flap : 0), lz = this.cur[o + 2];
      const rx = lx * cs - lz * sn, rz = lx * sn + lz * cs;
      _m.compose(_p.set(this.center.x + rx, this.center.y + ly, this.center.z + rz), _q, _s);
      this.mesh.setMatrixAt(i, _m);
      arr[i * 4] = this.cur[o + 3];
      arr[i * 4 + 1] = this.cur[o + 4];
      arr[i * 4 + 2] = this.cur[o + 5];
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tintAttr.needsUpdate = true;

    // Automated multi-point lakeside fireworks matrix
    this.fwT -= dt;
    if (this.fwT <= 0) {
      this.fwT = 1.35 + Math.random() * 0.9;
      const fx = this.center.x + (Math.random() - 0.5) * 95;
      const fy = 42 + Math.random() * 34;
      const fz = this.center.z + (Math.random() - 0.5) * 65;
      const hue = Math.random();
      this.marks?.puff(6, fx, fy, fz, 22, 10.5, 0.32, 1.5, 0, 0, hue, 1.7);
      this.marks?.puff(6, fx, fy, fz, 14, 6.5, 0.24, 1.2, 0, 0, (hue + 0.35) % 1, 1.4);
      this.noise.firework('burst');
    }
  }
}

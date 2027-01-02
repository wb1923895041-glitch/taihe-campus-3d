/* The real roads, waters and houses of taihe.ts painted as pictures seen from straight above, for the ground's shader (landglsl.ts). Each is painted
   anew only when the eye has gone some way. */
import * as THREE from 'three';
import { WORLD_SPAN, shortWay } from './roadplan';
import { H } from './plain';
import { BANK, HALF, PX, ROAD, SIZE, YARD, landUniforms } from './landglsl';
import { LINES, TILE, TILES, type Land, builtPicture, loadLand, readBuilt, ringBoxes, tile } from './taihe';

const f = (n: number) => n.toFixed(4);
const VERT_LINE = /* glsl */ `
  attribute vec4 ends; attribute float kind; uniform vec2 uAt; uniform float uHalf, uRamp, uBank; uniform vec2 uKinds[15]; varying vec2 vQ, vA, vB; varying float vHalf; varying float vMade; varying float vWide;
  void main(){ int k = int(mod(kind, 16.0) + 0.5); vec2 a = ends.xy + uAt, b = ends.zw + uAt, u = b - a; float l = max(length(u), 1e-3); u /= l; vHalf = uKinds[k].x; vMade = uKinds[k].y; vWide = vMade == 4.0 ? uBank : uRamp; float w = vHalf + vWide;
    vec2 p = mix(a - u * w, b + u * w, uv.x) + vec2(-u.y, u.x) * (uv.y * 2.0 - 1.0) * w; vQ = p; vA = a; vB = b; gl_Position = vec4(p.x / uHalf, p.y / uHalf, 0.0, 1.0); }`;
const FRAG_LINE = /* glsl */ `
  varying vec2 vQ, vA, vB; varying float vHalf, vMade, vWide; uniform float uRamp, uPx;
  void main(){ vec2 u = vB - vA; float t = clamp(dot(vQ - vA, u) / max(dot(u, u), 1e-4), 0.0, 1.0), d = length(vQ - vA - u * t); if (d > vHalf + vWide) discard;
    if (vMade == 4.0) { gl_FragColor = vec4(0.0, 1.0 - max(0.0, d - vHalf) / vWide, 0.0, 0.0); return; }
    float in_ = step(d, vHalf + 1.5 + uPx), made = vMade == 0.0 ? 0.5 + 0.5 * max(0.0, 1.0 - d / 8.0) : vMade == 2.0 ? 0.16 : vMade == 3.0 ? 0.06 : 0.3;
    gl_FragColor = vec4(clamp(0.5 + (vHalf - d) / (2.0 * uRamp), 0.0, 1.0), 0.0, 0.0, made * in_); }`;
const VERT_HOUSE = /* glsl */ `
  attribute vec4 box; attribute vec2 more; uniform vec2 uAt; uniform float uHalf; varying vec2 vO, vS; varying float vTone;
  void main(){ float pad = ${f(YARD)}, c = cos(more.x), s = sin(more.x); vec2 o = (uv * 2.0 - 1.0) * (box.zw + pad), p = box.xy + uAt + vec2(c * o.x - s * o.y, s * o.x + c * o.y); vO = o; vS = box.zw; vTone = more.y; gl_Position = vec4(p / uHalf, 0.0, 1.0); }`;
const FRAG_HOUSE = /* glsl */ `varying vec2 vO, vS; varying float vTone;
  void main(){ vec2 d = abs(vO) - vS; float out_ = length(max(d, 0.0)), in_ = min(max(d.x, d.y), 0.0); gl_FragColor = vec4(0.0, 0.0, out_ > 0.0 ? 0.9 * max(0.0, 1.0 - out_ / ${f(YARD)}) : 0.9 + 0.1 * min(-in_ / 1.5, 1.0), in_ < 0.0 ? vTone : 0.0); }`;
const most = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, toneMapped: false } as const;

/** kinds of line as the shader takes them; a shore (14) has no width of its own */
const KINDS = [...LINES.map(([w, m]) => new THREE.Vector2(w, m === 5 ? 1 : m)), new THREE.Vector2(0, 4)];
const FLAT = new THREE.BufferGeometry().setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)).setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3)).setIndex([0, 1, 2, 0, 2, 3]);
const many = (n: number) => { const g = new THREE.InstancedBufferGeometry(); g.index = FLAT.index; g.attributes.uv = FLAT.attributes.uv; g.attributes.position = FLAT.attributes.position; g.instanceCount = n; return g; };

export class LandPaint {
  private rt = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, 4, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace, anisotropy: 8, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private scene = new THREE.Scene();
  private u = { uAt: { value: new THREE.Vector2() }, uHalf: { value: 1 }, uRamp: { value: 1 }, uBank: { value: 1 }, uPx: { value: 1 }, uKinds: { value: KINDS } };
  private mat = (v: string, g: string, more = {}) => new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: g, uniforms: { ...this.u, ...more }, ...most });
  private lineMat = this.mat(VERT_LINE, FRAG_LINE); private houseMat = this.mat(VERT_HOUSE, FRAG_HOUSE);
  private waterMat = this.mat('uniform vec2 uAt; uniform float uHalf; void main(){ gl_Position = vec4((position.xz + uAt) / uHalf, 0.0, 1.0); }', 'void main(){ gl_FragColor = vec4(0.0, 1.0, 0.0, 0.0); }');
  private built = { value: null as THREE.Texture | null }; private denseMat = this.mat(`uniform vec2 uAt; uniform float uHalf; varying vec2 vUv; void main(){ vec2 p = uv * 2.0 - 1.0; vUv = (p * uHalf - uAt) / ${f(WORLD_SPAN)} + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`, 'uniform sampler2D tBuilt; varying vec2 vUv; void main(){ gl_FragColor = vec4(0.0, 0.0, texture2D(tBuilt, vUv).r * 0.86, 0.0); }', { tBuilt: this.built });
  /** lines by the tile they begin in, as far as they have been asked for; water bodies with the box round each */
  private sorted: number[][] | null = null; private lines = new Map<number, THREE.Mesh>(); private houses = new Map<number, THREE.Mesh>(); private waters: { m: THREE.Mesh; x0: number; z0: number; x1: number; z1: number }[] = [];
  private at = HALF.map(() => new THREE.Vector2(1e9, 0)); private had = HALF.map(() => ''); private ready = false; /** the ground has a new picture */ changed = false;
  constructor() { landUniforms.tReal.value = this.rt.texture; }

  /** sends for the map; resolves when the first pictures can be painted */
  async load() {
    const l = await loadLand(); if (!l) return; const t = new THREE.Texture(); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    try { const b = await createImageBitmap(await (await fetch(builtPicture())).blob(), { colorSpaceConversion: 'none' }); t.image = b; t.needsUpdate = true; readBuilt(b); } catch (e) { console.warn('how the land is built on is not known', e); t.image = new ImageData(1, 1); t.needsUpdate = true; }
    this.built.value = t; this.sort(l); this.ready = true;
  }
  private sort(l: Land) {
    const by: number[][] = Array.from({ length: TILES * TILES }, () => []), to = (x: number, z: number) => Math.min(TILES - 1, Math.max(0, Math.floor((z + WORLD_SPAN / 2) / TILE))) * TILES + Math.min(TILES - 1, Math.max(0, Math.floor((x + WORLD_SPAN / 2) / TILE)));
    const go = (p: Float32Array, a: number, b: number, k: number) => by[to(p[a * 2], p[a * 2 + 1])].push(p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1], k);
    for (let i = 0; i < l.kind.length; i++) for (let p = l.from[i]; p < l.from[i + 1] - 1; p++) go(l.pts, p, p + 1, l.kind[i]);
    for (let i = 0; i < l.isle.length; i++) for (let p = l.ring[i], e = l.ring[i + 1]; p < e; p++) go(l.shore, p, p + 1 < e ? p + 1 : l.ring[i], 14);
    this.sorted = by; const box = ringBoxes(l), P = (i: number) => { const o: THREE.Vector2[] = []; for (let p = l.ring[i]; p < l.ring[i + 1]; p++) o.push(new THREE.Vector2(l.shore[p * 2], l.shore[p * 2 + 1])); return o; };
    for (let i = 0; i < l.isle.length; i++) { if (l.isle[i]) continue; const body = P(i), holes: THREE.Vector2[][] = []; let e = i + 1; while (e < l.isle.length && l.isle[e]) holes.push(P(e++)); const faces = THREE.ShapeUtils.triangulateShape(body, holes), all = [body, ...holes].flat(), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap(v => [v.x, 0, v.y]), 3)); g.setIndex(faces.flat()); const m = this.own(g, this.waterMat); this.waters.push({ m, x0: box[i * 4], z0: box[i * 4 + 1], x1: box[i * 4 + 2], z1: box[i * 4 + 3] }); }
  }
  private own(g: THREE.BufferGeometry, m: THREE.Material) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; return o; }
  private lineTile(k: number) { let m = this.lines.get(k); if (!m) { const s = this.sorted![k], n = s.length / 5, g = many(n), e = new Float32Array(n * 4), q = new Float32Array(n), X = (k % TILES + 0.5) * TILE - WORLD_SPAN / 2, Z = (Math.floor(k / TILES) + 0.5) * TILE - WORLD_SPAN / 2; for (let i = 0; i < n; i++) { e[i * 4] = s[i * 5] - X; e[i * 4 + 1] = s[i * 5 + 1] - Z; e[i * 4 + 2] = s[i * 5 + 2] - X; e[i * 4 + 3] = s[i * 5 + 3] - Z; q[i] = s[i * 5 + 4]; }
    g.setAttribute('ends', new THREE.InstancedBufferAttribute(e, 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(q, 1)); this.lines.set(k, m = this.own(g, this.lineMat)); } return m; }
  private houseTile(i: number, j: number) { const k = ((j % TILES) + TILES) % TILES * TILES + ((i % TILES) + TILES) % TILES; let m = this.houses.get(k); if (m) return m; const t = tile(i, j); if (!t) return null; const n = t.n, g = many(n), b = new Float32Array(n * 4), o = new Float32Array(n * 2); let c = 0;
    for (let q = 0; q < n; q++) { if (!t.h[q]) continue; b.set([t.x[q] - TILE / 2, t.z[q] - TILE / 2, t.a[q], t.b[q]], c * 4); o[c * 2] = t.turn[q]; o[c * 2 + 1] = 0.06 + 0.22 * t.roof[q] + 0.16 * H(Math.round(t.x[q] * 4), Math.round(t.z[q] * 4), 92); c++; } g.instanceCount = c;
    g.setAttribute('box', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('more', new THREE.InstancedBufferAttribute(o, 2)); if (this.houses.size > 40) { const [q, old] = this.houses.entries().next().value!; old.geometry.dispose(); this.houses.delete(q); } this.houses.set(k, m = this.own(g, this.houseMat)); return m; }

  /** one picture that is due, at most. `all`: every one */
  update(gl: THREE.WebGLRenderer, eye: THREE.Vector3, all = false) {
    if (!this.ready) return; const come = landUniforms.uRealIn; if (come.value < 1) { come.value = all ? 1 : Math.min(1, come.value + 0.03); this.changed = true; } for (let l = 3; l >= 0; l--) { const far = l === 3, step = HALF[l] * 0.3, x = shortWay(eye.x), z = shortWay(eye.z), c = this.at[l], due = far ? landUniforms.uReal.value[3].z < 0 : Math.max(Math.abs(shortWay(x - c.x)), Math.abs(shortWay(z - c.y))) > step || this.had[l].includes('-') && this.tilesCome(l); if (!due || l === 0 && eye.y > 4500) continue;
      this.paint(gl, l, far ? 0 : Math.round(x / PX[l] / 64) * PX[l] * 64, far ? 0 : Math.round(z / PX[l] / 64) * PX[l] * 64); this.changed = true; if (!all) return; }
  }
  private range(l: number, cx: number, cz: number, pad: number) { const h = HALF[l] + pad, o: [number, number][] = [], lo = (v: number) => Math.floor((v - h + WORLD_SPAN / 2) / TILE), hi = (v: number) => Math.ceil((v + h + WORLD_SPAN / 2) / TILE) - 1; if (l === 3) { for (let j = 0; j < TILES; j++) for (let i = 0; i < TILES; i++) o.push([i, j]); return o; } for (let j = lo(cz); j <= hi(cz); j++) for (let i = lo(cx); i <= hi(cx); i++) o.push([i, j]); return o; }
  private tilesCome(l: number) { const now = this.range(l, this.at[l].x, this.at[l].y, 0).map(([i, j]) => tile(i, j) ? '+' : '-').join(''); return now !== this.had[l]; }
  private paint(gl: THREE.WebGLRenderer, l: number, cx: number, cz: number) {
    const u = this.u, s = this.scene, was = gl.getRenderTarget(), auto = gl.autoClear, shadows = gl.shadowMap.autoUpdate, clear = new THREE.Color(), alpha = gl.getClearAlpha(); gl.getClearColor(clear); u.uHalf.value = HALF[l]; u.uRamp.value = ROAD[l]; u.uBank.value = BANK[l]; u.uPx.value = PX[l]; gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(this.rt, l); gl.setClearColor(0, 0); gl.clear(true, false, false); gl.autoClear = false; const mips = this.rt.texture; mips.mipmapsAutoUpdate = false;
    const draw = (m: THREE.Mesh, x: number, z: number) => { u.uAt.value.set(x, z); (m.material as THREE.ShaderMaterial).uniformsNeedUpdate = true; s.add(m); gl.render(s, this.cam); s.remove(m); };
    for (const [i, j] of this.range(l, cx, cz, 420)) { const wi = ((i % TILES) + TILES) % TILES, wj = ((j % TILES) + TILES) % TILES, x = (i + 0.5) * TILE - WORLD_SPAN / 2 - cx, z = (j + 0.5) * TILE - WORLD_SPAN / 2 - cz; if (this.sorted![wj * TILES + wi].length) draw(this.lineTile(wj * TILES + wi), x, z); }
    for (const w of this.waters) for (const ox of [-WORLD_SPAN, 0, WORLD_SPAN]) for (const oz of [-WORLD_SPAN, 0, WORLD_SPAN]) if (w.x1 + ox > cx - HALF[l] && w.x0 + ox < cx + HALF[l] && w.z1 + oz > cz - HALF[l] && w.z0 + oz < cz + HALF[l]) draw(w.m, ox - cx, oz - cz);
    if (l > 1) draw(this.whole ??= this.own(new THREE.PlaneGeometry(2, 2), this.denseMat), -cx, -cz);
    else this.had[l] = this.range(l, cx, cz, 0).map(([i, j]) => { const m = this.houseTile(i, j); if (!m) return '-'; draw(m, (i + 0.5) * TILE - WORLD_SPAN / 2 - cx, (j + 0.5) * TILE - WORLD_SPAN / 2 - cz); return '+'; }).join('');
    mips.mipmapsAutoUpdate = true; gl.render(this.nothing, this.cam); // makes the smaller copies, once
    gl.setRenderTarget(was); gl.autoClear = auto; gl.shadowMap.autoUpdate = shadows; gl.setClearColor(clear, alpha); this.at[l].set(cx, cz); landUniforms.uReal.value[l].set(cx, cz, HALF[l]);
  }
  private whole: THREE.Mesh | null = null; private nothing = new THREE.Scene();
}

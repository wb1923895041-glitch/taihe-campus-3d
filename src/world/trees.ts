import * as THREE from 'three';
import { SWEPT } from './ways';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';
import { std } from '../core/materials';
import { file } from '../core/files';
import { fill } from '../core/picture';
import { goOn } from '../core/random';
import { T, seed, rand, rr, canvas, toTex } from '../core/textures';
import { lakeWindow } from './lake';
import { RECIPES, TWIG, grow, willow, type Grown, type Leafy } from './treeshapes';
import TreeWorker from './treeworker?worker&inline';
import type { Bare } from './treeworker';
import { PALETTES, buildTree, windUniform, type Placement, type Season, type Species } from './vegetation';

/* Trees grown with EZ-Tree (MIT, github.com/dgreenheck/ez-tree): real branching, photographed bark and leaf sprigs.
   Willows, palms and cloud pines keep their own skeletons, which EZ-Tree has no counterpart for. */

const LEAF: Record<Species, Leafy> = { camphor: 'ash', plane: 'oak', ginkgo: 'aspen', osmanthus: 'ash', wintersweet: 'ash', cedar: 'pine', metasequoia: 'pine', pine: 'pine', willow: 'willow', palm: 'palm' };
export const leafSun = { value: new THREE.Vector3(0, 1, 0) };
const maps: Record<string, { map: { value: THREE.Texture | null }; lum: { value: number } }> = {};
const barks: Record<string, any> = {};

/** The sprig pictures: colour is spread under the transparent parts (no pale rims) and the mean brightness is noted. */
function prepare(im: CanvasImageSource & { width: number; height: number }) {
  const S = 1024, { c, g } = canvas(S); g.clearRect(0, 0, S, S); g.drawImage(im, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S), p = d.data; let r = 0, gg = 0, b = 0, n = 0, lum = 0;
  const lin = (v: number) => Math.pow(v / 255, 2.2);
  for (let i = 0; i < p.length; i += 16) if (p[i + 3] > 200) { r += p[i]; gg += p[i + 1]; b += p[i + 2]; lum += 0.2126 * lin(p[i]) + 0.7152 * lin(p[i + 1]) + 0.0722 * lin(p[i + 2]); n++; }
  r /= n; gg /= n; b /= n;
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, a = p[i + 3] / 255; out[o] = r + (p[i] - r) * a; out[o + 1] = gg + (p[i + 1] - gg) * a; out[o + 2] = b + (p[i + 2] - b) * a; out[o + 3] = p[i + 3]; }
  const t = new THREE.DataTexture(out, S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return { t, lum: lum / n };
}

/** Hanging willow twigs with long narrow leaves, drawn in metres: 0.56 m across, `TWIG` metres long. */
function willowTexture() {
  const W = 1024, H = 2048, { c, g } = canvas(W, H); g.clearRect(0, 0, W, H); seed(77); g.scale(W / 0.56, H / TWIG);
  for (let s = 0; s < 11; s++) {
    let x = 0.03 + s / 10 * 0.50 + rr(-0.015, 0.015); const len = TWIG * rr(0.72, 0.99), tw = rr(-0.0012, 0.0012), old = rr(0.72, 1.1);
    const pts: [number, number][] = []; for (let y = 0; y < len; y += 0.045) { x += tw + rr(-0.0022, 0.0022); pts.push([Math.min(0.545, Math.max(0.015, x)), y]); }
    g.strokeStyle = '#5a5530'; g.lineWidth = 0.004; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke();
    for (const [a, b] of pts) for (const side of [-1, 1]) { if (rand() < 0.22) continue;
      const l = rr(0.075, 0.125) * (1 - 0.35 * b / TWIG), v = Math.floor(rr(62, 178) * old); g.save(); g.translate(a, b + rr(-0.012, 0.012)); g.rotate(-side * rr(0.15, 0.62));
      g.fillStyle = `rgb(${Math.floor(v * 0.84)},${v},${Math.floor(v * 0.44)})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0.0085, l * 0.4, 0, l); g.quadraticCurveTo(-0.0085, l * 0.4, 0, 0); g.fill();
      g.restore(); }
  }
  return c;
}

/** Bark and sprig pictures come with a tree of EZ-Tree's: one without branches or leaves will do. All trees share them, and every new tree sets
    anew how often the bark repeats, so this has to happen for each, in their order. */
function pictures(sp: Species) {
  const R = RECIPES[sp]!, t: any = new Tree(); t.options.copy((TreePreset as any)[R.preset]); R.set?.(t.options); t.options.branch.levels = 0; t.options.leaves.count = 0; t.options.leaves.billboard = 'double'; t.generate();
  if (!barks[R.bark]) { t.options.bark.type = R.bark; t.options.bark.textureScale = { x: 1, y: R.bark === 'birch' ? 1 : 2 }; t.generate(); const m = t.branchesMesh.material; barks[R.bark] = { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap }; }
  if (!maps[R.leaf]) { t.options.leaves.type = R.leaf; t.generate(); maps[R.leaf] = { map: { value: t.leavesMesh.material.map }, lum: { value: 0.15 } }; }
}

/** Trees grown beside the page while it builds the campus. One that is not there in time, or was not asked for, is grown on the spot. */
const early = new Map<string, Bare>(); let worker: Worker | null = null;
export function growBeside() {
  try {
    worker = new TreeWorker(); worker.onerror = e => { e.preventDefault(); worker?.terminate(); worker = null; }; worker.onmessage = (e: MessageEvent<Bare>) => { early.set(e.data.key, e.data); };
    worker.postMessage([...Object.keys(RECIPES), 'willow'].flatMap(sp => [1, 2, 3].map(v => [sp, v])));
  } catch { worker = null; }
}
function taken(key: string): Grown | null {
  const b = early.get(key); if (!b) return null; early.delete(key); goOn(b.row);
  const geos = b.geos.map(x => { const g = new THREE.BufferGeometry(); for (const [k, [a, n]] of Object.entries(x.at)) g.setAttribute(k, new THREE.BufferAttribute(a as Float32Array, n)); g.setIndex(new THREE.BufferAttribute(x.index[0] as Uint16Array, 1)); return g; }), get = (i: number) => geos[i];
  return { wood: b.wood.map(get), leaf: b.leaf.map(get), yard: b.yard && [get(b.yard[0]), get(b.yard[1])] };
}

/** palms and cloud pines: the earlier skeletons, with a crown shade */
function kept(sp: Species, v: number): Grown {
  const { wood, leaf } = buildTree(sp, v); leaf.computeBoundingBox(); const b = leaf.boundingBox!, n = leaf.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.fill(THREE.MathUtils.lerp(0.62, 1.1, (leaf.attributes.position.getY(i) - b.min.y) / (b.max.y - b.min.y)), i * 3, i * 3 + 3);
  leaf.setAttribute('color', new THREE.BufferAttribute(col, 3)); return { wood: [wood, wood, wood], leaf: [leaf, leaf, leaf] };
}

const up = new THREE.Vector3(0, 1, 0), _c = new THREE.Vector3(), _ball = new THREE.Sphere(), _fr = new THREE.Frustum(), _fl = new THREE.Frustum(), _mx = new THREE.Matrix4(), MIRROR_Y = -0.57;
/** snow on the needles and evergreen leaves (kept apart from the ground's, which the relighting lays itself) */
export const leafSnow = { value: 0 };
export class Trees {
  group = new THREE.Group();
  /** the shapes the pictures were drawn from: only for telling which part of a picture a tree covers */
  private sets: { sp: Species; at: THREE.Vector3[]; m: THREE.Matrix4[]; tint: THREE.Color[]; size: number[]; wood: THREE.InstancedMesh[]; leaf: THREE.InstancedMesh[]; lvl: Int8Array; /** middle and reach of the shape, and who stands where in the buffers */ mid: number; r: number; order: number[][]; /** who is mirrored in the lake, middle and far shape, and the meshes drawn there only */ twin: { wood: THREE.InstancedMesh; leaf: THREE.InstancedMesh; who: number[] }[] }[] = [];
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private last = new THREE.Vector3(1e9, 0, 0); private lastK = 0;
  /** how many of each mesh, counted from the front, the view (0) and the shadow map (1) need; `count` itself always says how many stand there */
  private need = new WeakMap<THREE.InstancedMesh, [number, number]>(); private wide = new THREE.PerspectiveCamera(); private eye: THREE.Camera | null = null; private at = new THREE.Vector3(); private turn = new THREE.Quaternion(); private lens = new THREE.Matrix4(); private sunAt = new THREE.Vector3(1e9, 0, 0); private sunTo = new THREE.Vector3(1e9, 0, 0); private sunR = 0;
  /** the camera the lake is mirrored with, see lake.ts */
  mirror: THREE.Camera | null = null;
  season: Season = 'summer'; ready: Promise<void>;

  constructor(placements: Placement[]) {
    this.group.name = 'trees'; const by = new Map<string, Placement[]>();
    for (const p of placements) { const k = p.sp + ':' + Math.floor(Math.abs(Math.sin(p.x * 12.9 + p.z * 78.2)) * 3) + (p.yard ? ':yard' : ''); (by.get(k) ?? by.set(k, []).get(k)!).push(p); }
    maps.willow = { map: { value: null }, lum: { value: 0.2 } }; maps.palm = { map: { value: T.frond().map }, lum: { value: 0.12 } };
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), woods = new Map<string, THREE.Material>(), grown = new Map<string, Grown>();
    for (const [key, list] of by) {
      const [sp, vs, yard] = key.split(':') as [Species, string, string?], v = +vs + 1; let g = grown.get(sp + v); if (!g) { grown.set(sp + v, g = taken(sp + v) ?? (sp === 'willow' ? willow(v) : RECIPES[sp] ? grow(sp, v) : kept(sp, v))); if (RECIPES[sp]) pictures(sp); }
      if (yard && g.yard) g = { wood: [g.wood[0], g.wood[1], g.yard[0]], leaf: [g.leaf[0], g.leaf[1], g.yard[1]] };
      const bk = sp === 'willow' ? 'willow' : sp === 'palm' ? 'palm' : RECIPES[sp]?.bark ?? 'pine';
      if (!woods.has(bk)) {
        let set = barks[bk];
        if (!set && bk !== 'palm') { const t: any = new Tree(); t.options.branch.levels = 0; t.options.bark.type = bk; t.options.leaves.count = 0; t.generate(); const m = t.branchesMesh.material; set = barks[bk] = { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap }; }
        if (!set) { const t = T.bark('light'); set = { map: t.map, normalMap: t.normal }; }
        const m = std({ ...set, roughness: 0.95, color: ({ birch: 0xb9b3a4, oak: 0x848c8b, willow: 0x939693, pine: 0x767f80 } as Record<string, number>)[bk] ?? 0xffffff }); m.name = 'bark_' + bk; woods.set(bk, m);
      }
      const make = (geos: THREE.BufferGeometry[], m: THREE.Material) => geos.map(x => { const i = new THREE.InstancedMesh(x, m, list.length); i.count = 0; i.castShadow = i.receiveShadow = true; i.frustumCulled = false; this.sparing(i); this.group.add(i); return i; });
      let y0 = 1e9, y1 = -1e9, reach = 0; for (const x of [...g.wood, ...g.leaf]) { x.computeBoundingBox(); const b = x.boundingBox!; y0 = Math.min(y0, b.min.y); y1 = Math.max(y1, b.max.y); reach = Math.max(reach, -b.min.x, b.max.x, -b.min.z, b.max.z); }
      const set = { mid: (y0 + y1) / 2, r: Math.hypot(reach * Math.SQRT2, (y1 - y0) / 2), order: [[], [], []] as number[][], sp, at: list.map(p => new THREE.Vector3(p.x, 5 * p.s, p.z)), size: list.map(p => p.s), lvl: new Int8Array(list.length).fill(-1),
        m: list.map(p => new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.r ?? Math.abs(Math.sin(p.x * 3.1 + p.z * 1.7)) * Math.PI * 2), sc.setScalar(p.s))),
        tint: list.map(p => { const a = Math.abs(Math.sin(p.x * 0.7 + p.z * 1.3)), h = Math.sin(p.x * 2.3 - p.z * 1.9); const f = p.fresh ?? 0; return new THREE.Color((0.84 + a * 0.3 + h * 0.07) * (1 + 1.8 * f), (0.86 + a * 0.28) * (1 + 1.15 * f), 0.84 + a * 0.26 - h * 0.05); }),
        wood: make(g.wood, woods.get(bk)!), leaf: make(g.leaf, this.mat(sp, 'summer')), twin: [] as { wood: THREE.InstancedMesh; leaf: THREE.InstancedMesh; who: number[] }[] };
      // ripples blur what the lake shows, so the nearest trees stand in it in their middle shape, those further off in the far one
      for (const l of [1, 2]) { const [wood, leaf] = [make([g.wood[l]], woods.get(bk)!)[0], make([g.leaf[l]], this.mat(sp, 'summer'))[0]], t = { wood, leaf, who: [] as number[] }; for (const x of [wood, leaf]) { x.castShadow = false; x.visible = false; this.only(x, t); } leaf.renderOrder = 1; set.twin.push(t); }
      for (const x of set.leaf) x.renderOrder = 1; // after the buildings: leaves hidden behind them are not coloured in
      this.sets.push(set);
    }
    worker?.terminate(); worker = null; early.clear();
    this.ready = this.load();
  }

  private async load() {
    // in the built page EZ-Tree's pictures come from files of their own, see vite.config.ts
    const g = globalThis as any, waits = g.__treeWaits as [THREE.Texture, string][] | undefined, bark = new Set(Object.values(barks).flatMap(b => Object.values(b) as THREE.Texture[]));
    if (waits) { await file('trees', 'trees_2'); await Promise.all(waits.map(async ([t, key]) => { const src = g.__TREES[key.slice(5)]; if (!src) return; if (bark.has(t)) { await fill(t, src); return; } const im = new Image(); im.src = src; await im.decode().catch(() => new Promise(r => (im.onload = r))); t.image = im; t.needsUpdate = true; })); delete g.__treeWaits; delete g.__TREES; }
    const wait = async (t: THREE.Texture) => { for (let i = 0; i < 400 && !((t.image as any)?.width); i++) await new Promise(r => setTimeout(r, 15)); };
    for (const b of Object.values(barks)) for (const t of Object.values(b) as THREE.Texture[]) await wait(t);
    for (const [k, m] of Object.entries(maps)) {
      if (k === 'palm') continue; if (k !== 'willow') await wait(m.map.value!);
      const p = prepare(k === 'willow' ? willowTexture() : m.map.value!.image as any); m.map.value = p.t; m.lum.value = p.lum;
    }
    for (const [k, m] of this.mats) { m.map = maps[LEAF[k.split('|')[0] as Species]].map.value; m.needsUpdate = true; }
  }

  private mat(sp: Species, season: Season) {
    const key = sp + '|' + season; let m = this.mats.get(key); if (m) return m;
    const kind = LEAF[sp], src = maps[kind], pal = PALETTES[sp][season] ?? PALETTES[sp].summer!, tint = new THREE.Color(0, 0, 0);
    for (const c of pal) tint.add(new THREE.Color(c)); tint.multiplyScalar(({ camphor: 0.56, plane: 0.62, osmanthus: 0.85, cedar: 0.62, metasequoia: 0.75, ginkgo: 0.8, willow: 0.86, pine: 0.8 } as Partial<Record<Species, number>>)[sp]! / pal.length || 1 / pal.length);
    { const l = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722; tint.lerp(new THREE.Color(l * 1.04, l, l * 0.92), 0.32); }
    m = std({ map: src.map.value, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.7, snow: 0.75, vertexColors: true });
    const prev = (m as any).onBeforeCompile;
    (m as any).onBeforeCompile = (sh: any, r: any) => {
      prev(sh, r); Object.assign(sh.uniforms, { uWind: windUniform, uLum: src.lum, uTint: { value: tint }, uLeafSun: leafSun, uSnow: leafSnow });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float wph = position.x * 0.35 + position.z * 0.27; float flut = position.x * 5.1 + position.y * 3.7 + position.z * 4.3;
        #ifdef USE_INSTANCING
          wph += instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.07;
        #endif
        float reach = max(position.y, 0.0) * 0.1;
        transformed.x += (sin(uWind * 1.3 + wph) * ${sp === 'willow' ? '0.26' : '0.05'} + sin(uWind * 3.1 + flut) * 0.012) * reach;
        transformed.z += (cos(uWind * 1.1 + wph * 1.3) * 0.05 + cos(uWind * 2.7 + flut) * 0.012) * reach;`);
      // snow lies in clumps on the sprays, more towards the top, never as one white cap
      sh.fragmentShader = sh.fragmentShader.replace('float snowAmt = snowCover();', `float clump = snowNoise(vSnowP.xz * 2.1 + vSnowP.y * 1.7) * 0.6 + snowNoise(vSnowP.zy * 6.3 + vSnowP.x * 4.0) * 0.4; float snowAmt = uSnow * uSnowMask * ${sp === 'willow' ? '0.7 * smoothstep(0.62, 1.0, clump * 0.55 + 0.45 * snowNoise(vec2((vSnowP.x + vSnowP.z) * 9.0, vSnowP.y * 1.3)) + vSnowN.y * 0.30)' /* bare hanging twigs hold only threads of it */ : 'smoothstep(0.52, 0.86, clump + vSnowN.y * 0.26)'};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLum; uniform vec3 uTint, uLeafSun;\nvec2 sprig(vec2 t, float k){ return fract(vec2(dot(t, vec2(0.381, 0.619)) + k * 5.3, dot(t, vec2(0.729, 0.273)) + k * 8.9)); }')
        .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = 1.0; { vec2 tz = vec2(textureSize(map, 0)); vec2 dx = dFdx(vMapUv) * tz, dy = dFdy(vMapUv) * tz; float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); ${sp === 'willow' || kind === 'palm' ? '' : `
          // further off a sprig closes up into one big blot: change over to sprigs of half and a quarter of the size, so that crowns keep a fine grain
          float k2 = smoothstep(0.9, 2.1, lod), k3 = smoothstep(1.9, 2.9, lod); if (k2 > 0.0) { 
          // some of the small sprigs are left out and each has its own tone, or a card would still read as one soft puff
            vec2 h2 = sprig(floor(vMapUv * 2.0), vColor.g); float a2 = texture2D(map, vMapUv * 2.0).a * (1.0 + (lod + 1.0) * 0.10) * step(0.24, h2.x), tone = h2.y;
            if (k3 > 0.0) { vec2 h4 = sprig(floor(vMapUv * 4.0) + 7.0, vColor.g); a2 = mix(a2, texture2D(map, vMapUv * 4.0).a * (1.0 + (lod + 2.0) * 0.145) * step(0.32, h4.x), k3); tone = mix(tone, 0.5 * (h2.y + h4.y), k3); }
            diffuseColor.a = mix(diffuseColor.a * (1.0 + lod * 0.17), a2, k2); grain = mix(1.0, 0.62 + 0.80 * tone, k2); } else`} diffuseColor.a *= 1.0 + ${sp === 'willow' ? 'lod * 0.10 + max(0.0, lod - 1.6) * 0.75' : 'lod * 0.17'}; } // small mip levels lose leaves otherwise
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint * min(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / uLum, 2.6), ${kind === 'palm' ? '0.0' : '0.8'}); diffuseColor.rgb *= vec3(grain * grain, grain, grain);
        diffuseColor.a *= smoothstep(0.7, 2.4, length(vViewPosition)); // sprigs right before the lens would hide the player`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, 0.55) * directionalLights[0].color * (0.16 + 0.3 * pow(max(dot(geometryViewDir, -directionalLights[0].direction), 0.0), 3.0)) * RECIPROCAL_PI;
        #endif`)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.40 + 0.15 * (clamp(dot(normalize(vSnowN), uLeafSun) + (grain - 1.0) * 1.5, -1.0, 1.0) + 1.0); // marks leaves for the relighting, and how they face the sun');
    };
    (m as any).customProgramCacheKey = () => '|snow|tree' + (sp === 'willow' ? 'w' : '') + (kind === 'palm' ? 'p' : '');
    m.name = 'leaf_' + sp; this.mats.set(key, m); return m;
  }

  /** the shapes of one kind, near, middle and far, and what they are made of, for trees that stand elsewhere (wayside.ts) */
  shapes(sp: Species) { const s = this.sets.find(s => s.sp === sp); return s ? { wood: s.wood.map(m => m.geometry), leaf: s.leaf.map(m => m.geometry), bark: s.wood[0].material as THREE.Material, green: this.mat(sp, PALETTES[sp][this.season] ? this.season : 'summer') as THREE.Material, bare: PALETTES[sp][this.season] === null } : null; }

  /** where the leaves come down in autumn, for the relighting: 400 × 260 m around the campus, 2 px per metre */
  fallen() {
    const c = document.createElement('canvas'); c.width = 800; c.height = 1040; const g = c.getContext('2d')!; g.globalCompositeOperation = 'lighter';
    const kind: Partial<Record<Species, [string, number, number]>> = { ginkgo: ['255,0,0', 6.5, 0.85], plane: ['0,255,0', 7.5, 0.42], metasequoia: ['0,255,0', 5, 0.42], camphor: ['0,255,0', 6, 0.05], willow: ['0,0,255', 6, 0.24], wintersweet: ['0,0,255', 3, 0.25] };
    for (const s of this.sets) { const k = kind[s.sp]; if (k) for (let i = 0; i < s.at.length; i++) { const x = (s.at[i].x + 200) * 2, y = (s.at[i].z + 130) * 2, r = k[1] * s.size[i] * 2, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${k[0]},${k[2]})`); q.addColorStop(0.55, `rgba(${k[0]},${k[2] * 0.6})`); q.addColorStop(1, `rgba(${k[0]},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }
    // lower half: the ways that are walked and swept (survey metres to pixels)
    g.clearRect(0, 520, 800, 520); g.save(); g.beginPath(); g.rect(0, 520, 800, 520); g.clip(); g.lineCap = g.lineJoin = 'round'; g.filter = 'blur(0.8px)'; g.strokeStyle = '#fff'; for (const { pts, w } of SWEPT) { g.lineWidth = w * 2; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x - 15) * 2, (y - 200) * 2 + 520)); g.stroke(); } g.restore();
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
  }

  /** Full trees near the camera, thinned ones further away. */
  update(cam: THREE.PerspectiveCamera, high: boolean, sun: THREE.DirectionalLight | null = null, force = false) {
    const moved = this.levels(cam, high, force); if (sun) this.cull(cam, sun, moved);
  }

  /** Draws only the trees that `cull` put in front; any other camera, or one that has moved since, gets all of them. */
  private sparing(i: THREE.InstancedMesh) {
    let all = 0; const back = () => { i.count = all; };
    i.onBeforeRender = (_r, _s, cam) => { all = i.count; const n = this.need.get(i); if (this.eye && cam === this.mirror) i.count = 0; else if (n && this.eye && cam === this.eye && this.held(this.eye as THREE.PerspectiveCamera)) i.count = Math.min(all, n[0]); }; i.onAfterRender = back;
    i.onBeforeShadow = (_r, _o, _c, cam) => { all = i.count; const n = this.need.get(i), c = cam as THREE.OrthographicCamera; if (n && c.right <= this.sunR && this.tmp.setFromMatrixPosition(c.matrixWorld).distanceToSquared(this.sunAt) < 1e-4) i.count = Math.min(all, n[1]); }; i.onAfterShadow = back;
  }
  /** a mesh for the lake's mirror picture alone */
  private only(i: THREE.InstancedMesh, t: { who: number[] }) { i.onBeforeRender = (_r, _s, cam) => { i.count = cam === this.mirror && this.eye ? t.who.length : 0; }; i.onAfterRender = () => { i.count = 0; }; i.onBeforeShadow = i.onAfterShadow = () => {}; }
  private tmp = new THREE.Vector3();
  /** is the view still inside the widened one the trees were picked for? (3 degrees and 2 metres) */
  private held(cam: THREE.PerspectiveCamera) { return this.at.distanceToSquared(this.tmp.setFromMatrixPosition(cam.matrixWorld)) < 4 && Math.abs(this.turn.dot(cam.quaternion)) > 0.99966 && this.lens.elements[0] <= cam.projectionMatrix.elements[0] * 1.0001 && this.lens.elements[5] <= cam.projectionMatrix.elements[5] * 1.0001; }

  /** Sorts the trees: first those in view (or mirrored in the lake), then those that throw a shadow into the shadow map, then the rest. */
  private cull(cam: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, moved: boolean) {
    const sc = sun.shadow.camera as THREE.OrthographicCamera, lit = moved || this.sunR !== sc.right || sun.position.distanceToSquared(this.sunAt) > 1e-6 || sun.target.position.distanceToSquared(this.sunTo) > 1e-6;
    if (!lit && this.eye === cam && this.held(cam)) return;
    this.eye = cam; this.at.setFromMatrixPosition(cam.matrixWorld); this.turn.copy(cam.quaternion); this.lens.copy(cam.projectionMatrix); this.sunAt.copy(sun.position); this.sunTo.copy(sun.target.position); this.sunR = sc.right;
    // five degrees more on every side than the picture shows
    const w = this.wide, up = Math.atan(1 / cam.projectionMatrix.elements[5]) + 0.09, side = Math.atan(1 / cam.projectionMatrix.elements[0]) + 0.09; w.position.copy(cam.position); w.quaternion.copy(cam.quaternion); w.fov = THREE.MathUtils.radToDeg(up) * 2; w.aspect = Math.tan(side) / Math.tan(up); w.near = 0.05; w.far = 1e5; w.updateMatrixWorld(); w.updateProjectionMatrix();
    const f = _fr.setFromProjectionMatrix(_mx.multiplyMatrices(w.projectionMatrix, w.matrixWorldInverse)), seenLake = f.intersectsSphere(_ball.set(_c.set(-76, -0.5, -6), 60)) ? lakeWindow(_mx, w.position) : null, lake = seenLake && _fl.setFromProjectionMatrix(seenLake), dir = this.tmp.copy(sun.position).sub(sun.target.position).normalize(), r2 = Math.SQRT2 * sc.right;
    for (const s of this.sets) { const twins: number[][] = [[], []]; for (let l = 0; l < 3; l++) {
      const wood = s.wood[l], leaf = s.leaf[l]; if (!wood.count) { s.order[l].length = 0; continue; }
      const seen: number[] = [], shade: number[] = [], rest: number[] = [];
      for (let i = 0; i < s.at.length; i++) { if (s.lvl[i] !== l) continue;
        const e = s.m[i].elements, k = s.size[i], r = s.r * k + 2.5; _c.set(e[12], e[13] + s.mid * k, e[14]); const see = f.intersectsSphere(_ball.set(_c, r)); if (lake) { _ball.center.y = 2 * MIRROR_Y - _c.y; if (lake.intersectsSphere(_ball)) twins[l ? 1 : 0].push(i); }
        if (see) { seen.push(i); continue; } _c.sub(sun.target.position); const along = _c.dot(dir); (_c.lengthSq() - along * along < (r2 + r) ** 2 ? shade : rest).push(i); }
      const n = this.need.get(leaf); if (!n) { const v: [number, number] = [0, 0]; this.need.set(wood, v); this.need.set(leaf, v); } const v = this.need.get(leaf)!; v[0] = seen.length; v[1] = seen.length + shade.length;
      const now = seen.concat(shade, rest), was = s.order[l]; if (now.length === was.length && now.every((x, i) => x === was[i])) continue; s.order[l] = now;
      now.forEach((i, c) => { wood.setMatrixAt(c, s.m[i]); leaf.setMatrixAt(c, s.m[i]); leaf.setColorAt(c, s.tint[i]); }); for (const x of [wood, leaf]) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
    }
      s.twin.forEach((t, k) => { const now = twins[k]; t.wood.visible = now.length > 0; t.leaf.visible = now.length > 0 && PALETTES[s.sp][this.season] !== null; if (now.length === t.who.length && now.every((x, i) => x === t.who[i])) return; t.who = now;
        now.forEach((i, c) => { t.wood.setMatrixAt(c, s.m[i]); t.leaf.setMatrixAt(c, s.m[i]); t.leaf.setColorAt(c, s.tint[i]); }); for (const x of [t.wood, t.leaf]) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; } });
    }
  }

  /** returns whether any tree has changed its fineness */
  private levels(cam: THREE.PerspectiveCamera, high: boolean, force: boolean) {
    const k = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / 0.384 * (high ? 1 : 1.8);
    if (!force && this.last.distanceToSquared(cam.position) < 9 && Math.abs(k - this.lastK) < 0.03) return false; this.last.copy(cam.position); this.lastK = k;
    let any = false;
    for (const s of this.sets) {
      let changed = false;
      for (let i = 0; i < s.at.length; i++) { const d = s.at[i].distanceTo(cam.position) * k / Math.min(1, s.size[i] * 1.2), a = s.lvl[i], n = d < (a === 0 ? 66 : 58) ? 0 : d < (a === 2 ? 225 : 250) ? 1 : 2; if (n !== a) { s.lvl[i] = n; changed = true; } }
      if (!changed) continue; any = true; for (const o of s.order) o.length = 0;
      for (let l = 0; l < 3; l++) {
        let c = 0; for (let i = 0; i < s.at.length; i++) if (s.lvl[i] === l) { s.wood[l].setMatrixAt(c, s.m[i]); s.leaf[l].setMatrixAt(c, s.m[i]); s.leaf[l].setColorAt(c, s.tint[i]); c++; }
        for (const x of [s.wood[l], s.leaf[l]]) { x.count = c; x.visible = c > 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
        s.leaf[l].visible &&= PALETTES[s.sp][this.season] !== null; this.need.delete(s.wood[l]); this.need.delete(s.leaf[l]);
      }
    }
    return any;
  }
  setSeason(season: Season) { this.season = season; for (const s of this.sets) { const on = PALETTES[s.sp][season] !== null; for (const l of s.leaf) { l.visible = on && l.count > 0; if (on) l.material = this.mat(s.sp, season); } for (const t of s.twin) { t.leaf.visible = on && t.who.length > 0; if (on) t.leaf.material = this.mat(s.sp, season); } } }
}

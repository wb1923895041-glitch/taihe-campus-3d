import * as THREE from 'three';
import { std } from '../core/materials';
import { roomPatch } from './rooms';
import { wallWear } from './aging';
import { T, canvas, toTex, heightToNormal, noiseFill, speckle, seed, rand, rr } from '../core/textures';

/* Close-range materials for the 教学楼 court and the assembly plaza. Weathering is computed in world
 * space, so no wall or floor ever repeats; windows show a ray-traced classroom box behind the glass. */

type Patch = (sh: any) => void;
export function patch<M extends THREE.Material>(m: M, key: string, fn: Patch): M {
  const a = m as any, prev = a.onBeforeCompile, pk = a.customProgramCacheKey?.bind(a);
  a.onBeforeCompile = (sh: any, r: any) => { prev?.call(a, sh, r); fn(sh); };
  a.customProgramCacheKey = () => (pk ? pk() : '') + '|' + key;
  return m;
}

/** Large-scale tone drift, rain runs below each string course and splash-back at the foot of the wall. */
export const weatherWall: Patch = wallWear(3.6);
/** Tyre and foot traffic, damp patches and dust on paving. */
export const weatherFloor: Patch = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float fbig = snowNoise(vSnowP.xz * 0.09) * 0.55 + snowNoise(vSnowP.xz * 0.33 + 7.0) * 0.3 + snowNoise(vSnowP.xz * 1.4) * 0.15;
    diffuseColor.rgb *= 0.8 + 0.36 * fbig;
    diffuseColor.rgb *= 1.0 - 0.22 * smoothstep(0.62, 0.8, snowNoise(vSnowP.xz * 0.55 + 31.0));
    float gum = snowHash(floor(vSnowP.xz * 5.0)); vec2 gp = fract(vSnowP.xz * 5.0) - 0.5;
    diffuseColor.rgb *= 1.0 - 0.3 * step(0.985, gum) * (1.0 - smoothstep(0.1, 0.16, length(gp)));`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= 0.82 + 0.3 * fbig;');
};

/** 60 cm slabs, laid from several batches: no two neighbours quite alike, a few replaced ones, joints that dirt has filled unevenly. */
export const laidSlabs: Patch = (sh) => {
  weatherFloor(sh);
  sh.fragmentShader = sh.fragmentShader.replace('float fbig =', `if (vSnowN.y > 0.5) {
      vec2 sc = vSnowP.xz / 0.6, si = floor(sc); float far = clamp(max(fwidth(sc.x), fwidth(sc.y)) * 1.4 - 0.3, 0.0, 1.0), sh1 = snowHash(si), sh2 = snowHash(si + 17.0);
      vec3 slabTone = vec3(0.90 + 0.17 * sh1) * mix(vec3(1.03, 1.0, 0.95), vec3(0.97, 1.0, 1.03), sh2); slabTone *= sh2 > 0.965 ? 0.84 : 1.0;
      diffuseColor.rgb *= mix(slabTone, vec3(0.98), far);
    }
    float fbig =`);
};

const cache = new Map<string, THREE.MeshStandardMaterial>();
const memo = (k: string, f: () => THREE.MeshStandardMaterial) => { let m = cache.get(k); if (!m) { m = f(); m.name = k; cache.set(k, m); } return m; };

let _pl: { map: THREE.Texture; normal: THREE.Texture } | null = null;
/** Fine roller-textured masonry paint, tile = 2 m, neutral so the colour is set per material. */
function paintTex() {
  if (_pl) return _pl;
  const S = 512, { c, g } = canvas(S), h = canvas(S);
  noiseFill(g, S, S, [226, 226, 226], [250, 250, 250], 16, 5, 211, 1);
  noiseFill(h.g, S, S, [70, 70, 70], [190, 190, 190], 64, 3, 57, 1.3);
  return (_pl = { map: toTex(c), normal: toTex(heightToNormal(h.c, 0.7), { srgb: false }) });
}
export const plaster = (hex: number, storey = 3.6) => memo('plaster_' + hex.toString(16), () => {
  const t = paintTex();
  return patch(std({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(0.35, 0.35), color: hex, roughness: 0.88, envMapIntensity: 0.8, snow: 0.5 }), 'wall' + storey, wallWear(storey));
});

/** Honed granite cladding, 1.2 × 0.6 m panels with open joints; tile = 2.4 m. */
export const cladding = (hex = 0x77756f) => memo('cladding_' + hex.toString(16), () => {
  const S = 1024, { c, g } = canvas(S), h = canvas(S), W = S / 2, H = S / 4;
  noiseFill(g, S, S, [196, 194, 188], [232, 230, 226], 20, 5, 77, 1.1);
  seed(33);
  const slabs: [number, number][] = []; for (let y = 0; y < 4; y++) for (let x = -1; x < 2; x++) slabs.push([x * W + (y % 2) * W / 2, y * H]);
  for (const [x, y] of slabs) { const v = rr(-0.1, 0.1); g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(x, y, W, H); }
  speckle(g, S, S, 30000, ['#55524c', '#f4f2ec', '#8b8780', '#6b665f'], 0.4, 1.3, 0.5); // grains of 1 to 3 mm
  h.g.fillStyle = '#e6e6e6'; h.g.fillRect(0, 0, S, S); speckle(h.g, S, S, 16000, ['#ffffff', '#cccccc'], 0.5, 1.4, 0.35);
  // joints of 8 mm between slabs with a fine chamfer: dust in the joint, a lit upper edge, a darker lower one
  for (const [x, y] of slabs) {
    h.g.lineWidth = 7; h.g.strokeStyle = '#9a9a9a'; h.g.strokeRect(x, y, W, H); h.g.lineWidth = 3.5; h.g.strokeStyle = '#000'; h.g.strokeRect(x, y, W, H);
    g.lineWidth = 3.5; g.strokeStyle = 'rgba(58,55,50,.62)'; g.strokeRect(x, y, W, H);
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 2, y + 2, W - 4, 2); g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x + 2, y + H - 5, W - 4, 3);
  }
  return patch(std({ map: toTex(c), normalMap: toTex(heightToNormal(h.c, 2), { srgb: false }), color: hex, roughness: 0.55, envMapIntensity: 0.9, snow: 0.4 }), 'wall', weatherWall);
});

/** Pale concrete pavers 0.6 m, tile = 4.8 m (8 × 8). tone: beige court slabs or the blue-grey bands. */
export const pavers = (tone: 'beige' | 'band' | 'plaza') => memo('pavers_' + tone, () => {
  const S = 1024, n = 8, q = S / n, { c, g } = canvas(S), h = canvas(S);
  const col = { beige: [[152, 142, 126], [176, 165, 149]], band: [[102, 110, 120], [130, 138, 148]], plaza: [[158, 154, 145], [188, 184, 174]] }[tone];
  noiseFill(g, S, S, col[0], col[1], 12, 5, 133, 1.1); seed(tone.length * 17);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = rr(-0.1, 0.1) * (tone === 'beige' ? 0.55 : 1); g.fillStyle = v > 0 ? `rgba(255,250,240,${v})` : `rgba(20,16,10,${-v})`; g.fillRect(x * q, y * q, q, q); }
  speckle(g, S, S, 26000, ['#6e685c', '#efe9dc', '#8f8a80', '#4c4840'], 0.35, 1.0, 0.45);
  h.g.fillStyle = '#d8d8d8'; h.g.fillRect(0, 0, S, S); speckle(h.g, S, S, 16000, ['#fff', '#999'], 0.4, 1.1, 0.4);
  for (const [k, w, cs] of [[g, 2.2, tone === 'beige' ? 'rgba(78,70,60,.42)' : 'rgba(58,52,44,.75)'], [h.g, 3, '#000']] as [CanvasRenderingContext2D, number, string][]) {
    k.strokeStyle = cs; k.lineWidth = w; k.beginPath();
    for (let i = 0; i <= n; i++) { k.moveTo(i * q, 0); k.lineTo(i * q, S); k.moveTo(0, i * q); k.lineTo(S, i * q); }
    k.stroke();
  }
  // chipped corners
  for (let i = 0; i < 22; i++) { const x = Math.floor(rand() * n) * q, y = Math.floor(rand() * n) * q; g.fillStyle = 'rgba(70,64,54,.55)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(5, 16), y); g.lineTo(x, y + rr(5, 16)); g.fill(); }
  return patch(std({ map: toTex(c), normalMap: toTex(heightToNormal(h.c, 1.6), { srgb: false }), roughness: 0.82, envMapIntensity: 0.9 }), 'floor', weatherFloor);
});

/* ---------------------------------- windows with rooms behind them ---------------------------------- */

/** Materials that mirror their real surroundings; `zone` picks which reflection probe feeds them. */
export type Zone = 'court' | 'plaza';
export const reflective: { m: THREE.MeshStandardMaterial; zone: Zone }[] = [];
const refl = <M extends THREE.MeshStandardMaterial>(m: M, zone: Zone) => { reflective.push({ m, zone }); return m; };

/** Sliding-window glass for an opening w × h metres: parallax classroom, curtains, per-pane wobble. */
export const roomGlass = (w: number, h: number, zone: Zone) => memo(`room_${w}_${h}_${zone}`, () => refl(patch(
  std({ color: 0xffffff, roughness: 0.05, metalness: 0, envMapIntensity: 2.0, snow: 0 }), 'room', (sh) => roomPatch(sh, { kind: 'class', from: 'world', width: 9.6, storey: 3.6, win: [w, h] })), zone));

/** Tinted curtain-wall glass: dark teal body, strong mirror of the surroundings, slightly uneven panes. */
export const curtainGlass = (zone: Zone, hex = 0x5c6f70) => memo(`curtain_${zone}_${hex}`, () => refl(patch(
  std({ color: hex, roughness: 0.06, metalness: 1, envMapIntensity: 0.85, snow: 0 }), 'cwall', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 pid = floor(vSnowP / vec3(1.0, 1.75, 1.0) + 0.01); vec2 wb = vec2(snowHash(pid.xz + pid.y), snowHash(pid.zx + pid.y * 3.0 + 7.0)) - 0.5;
        wb += (vec2(snowNoise(vSnowP.xy * 0.9 + vSnowP.z), snowNoise(vSnowP.zy * 0.9 + 5.0)) - 0.5) * 0.6;
        normal = normalize(normal + (viewMatrix * vec4(wb.x, wb.y, wb.x, 0.0)).xyz * 0.045); }`);
  }), zone));

export const darkPane = (zone: Zone) => memo('pane_' + zone, () => refl(std({ color: 0x0c1012, roughness: 0.07, metalness: 0, envMapIntensity: 2.4, snow: 0 }), zone));
/** dark film on a pane, seen from outside only */
let SHADE: THREE.Material | null = null;
export const shade = () => (SHADE ??= new THREE.MeshBasicMaterial({ name: 'dark film', color: new THREE.Color(0.3, 0.34, 0.37), transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, depthWrite: false, fog: false, toneMapped: false }));
export const alu = () => memo('alu_white', () => std({ color: 0xe9ebea, roughness: 0.42, metalness: 0.15, envMapIntensity: 0.9, snow: 0.1 }));
/** Brushed steel after years in the open: grey, streaked, water marks, hardly any mirror. */
export const dullSteel = () => memo('dullsteel', () => refl(patch(std({ color: 0x74716c, roughness: 0.56, metalness: 0.7, envMapIntensity: 0.7, snow: 0.3 }), 'dullsteel', (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { vec3 q = vSnowP; float br = snowNoise(vec2(q.x * 3.0 + q.z * 5.0, q.y * 46.0)), cl = snowNoise(q.zy * 1.7 + q.x) * 0.6 + snowNoise(q.zy * 5.3 - q.x) * 0.4, dr = snowNoise(vec2(q.z * 11.0 + q.x * 9.0, q.y * 0.9));
      diffuseColor.rgb *= (0.90 + 0.14 * br) * (0.74 + 0.40 * cl); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.17, 0.145), 0.42 * smoothstep(0.58, 0.90, dr * 0.6 + cl * 0.4)); if (vSnowN.y < -0.1) diffuseColor.rgb *= 0.6; }`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n    roughnessFactor = clamp(roughnessFactor + 0.24 * (snowNoise(vSnowP.zy * 3.1 + vSnowP.x) - 0.4), 0.3, 0.9);`);
}), 'court'));
export const goldBall = () => memo('goldball', () => refl(std({ color: 0xa8843c, roughness: 0.42, metalness: 0.85, envMapIntensity: 0.9, snow: 0 }), 'court'));
export const redGranite = () => memo('redgranite', () => {
  const S = 256, { c, g } = canvas(S); noiseFill(g, S, S, [44, 33, 32], [62, 47, 45], 16, 4, 3, 1.2); seed(8); speckle(g, S, S, 5000, ['#221816', '#8f7f78', '#4f3a36'], 0.4, 1.2, 0.6);
  return std({ map: toTex(c), roughness: 0.55, envMapIntensity: 0.9, snow: 0.8 });
});
export const groove = () => memo('groove', () => std({ color: 0x3c3b3a, roughness: 0.95, envMapIntensity: 0.5, snow: 0 }));
export const slabWhite = () => memo('slabwhite', () => patch(std({ map: paintTex().map, color: 0xcfcdc6, roughness: 0.8, envMapIntensity: 0.8, snow: 0.5 }), 'wall', weatherWall));
void T;

/** Real reflections: renders the surroundings from each zone once per lighting change. */
export class Probes {
  private pm: THREE.PMREMGenerator; private cams = new Map<Zone, THREE.CubeCamera>(); private out = new Map<Zone, THREE.WebGLRenderTarget>();
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, at: Record<Zone, [number, number, number]>) {
    this.pm = new THREE.PMREMGenerator(r);
    for (const z of Object.keys(at) as Zone[]) { const c = new THREE.CubeCamera(0.3, 4000, new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })); c.position.set(...at[z]); this.cams.set(z, c); }
  }
  update(hide: THREE.Object3D[] = []) {
    const vis = hide.map(o => o.visible); hide.forEach(o => (o.visible = false));
    const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping;
    // the lake draws its mirror picture in the middle of ours and then hands back the target without saying which face of the cube it was: everything drawn after it (the sky, leaves, water) would land on the first face
    const r = this.r, set = r.setRenderTarget; let face = 0, level = 0;
    r.setRenderTarget = (t: any, f?: number, l?: number) => { if (t?.isWebGLCubeRenderTarget) { if (f === undefined) { f = face; l = level; } else { face = f; level = l ?? 0; } } set.call(r, t, f, l); };
    for (const [z, c] of this.cams) {
      for (const e of reflective) if (e.zone === z) e.m.envMap = null;
      c.update(this.r, this.scene);
      const rt = this.pm.fromCubemap(c.renderTarget.texture); this.out.get(z)?.dispose(); this.out.set(z, rt);
      for (const e of reflective) if (e.zone === z) { e.m.envMap = rt.texture; e.m.needsUpdate = true; }
    }
    r.setRenderTarget = set; r.toneMapping = tm; hide.forEach((o, i) => (o.visible = vis[i]));
  }
}

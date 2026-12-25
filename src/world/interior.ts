import { file } from '../core/files';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomLight } from '../core/roomlight';
import { RoomPhotos } from '../core/roomphotos';

/**
 * One storey of a teaching block (three classrooms, chemistry lab, teachers' office, open corridor),
 * modelled in Blender (blender/scripts/interiors.py) and packed into public/interior.js.
 * Blender (x, y, z) → three (x, z, −y): rooms run along +x, windows face south (+z), corridor north (−z).
 */

export type Room = { id: string; name: string; pos: [number, number]; look: [number, number] };
const PITCH = 10.24, LAB_X0 = 2 * PITCH, OFF_X0 = LAB_X0 + 12.24;
export const ROOMS: Room[] = [
  { id: 'c8', name: '高三(8)班', pos: [9.2, -7.3], look: [0.0, -3.6] },
  { id: 'c8f', name: '讲台视角', pos: [0.9, -1.0], look: [8.0, -5.2] },
  { id: 'c7', name: '高三(7)班', pos: [9.2 - PITCH, -7.3], look: [-PITCH, -3.6] },
  { id: 'lab', name: '化学实验室', pos: [LAB_X0 + 11.3, -7.3], look: [LAB_X0 + 1, -2.5] },
  { id: 'office', name: '年级组办公室', pos: [OFF_X0 + 7.3, -7.4], look: [OFF_X0 + 1.5, -1.5] },
  { id: 'corr', name: '走廊', pos: [-PITCH + 0.7, -9.0], look: [OFF_X0 + 8, -9.6] },
];
const BOOK_COLS: [number, number, number][] = [[0.75, 0.1, 0.08], [0.1, 0.3, 0.6], [0.9, 0.88, 0.82], [0.95, 0.7, 0.1], [0.15, 0.5, 0.3],
  [0.85, 0.4, 0.1], [0.4, 0.2, 0.5], [0.9, 0.9, 0.9], [0.2, 0.6, 0.8], [0.65, 0.6, 0.5]];
export const INTERIOR_BOUNDS = { x0: -16, x1: 46, z0: -13, z1: 2 };

const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
const css = (c: THREE.Color, k = 1) => { const t = c.clone().multiplyScalar(k); return `#${t.getHexString()}`; };

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, dark = true) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = dark ? `rgba(0,0,0,${Math.random() * a})` : `rgba(255,255,255,${Math.random() * a})`;
    const s = 1 + Math.random() * 3; g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}
function blotches(g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * w * 0.25;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(60,50,40,${a * Math.random()})`); gr.addColorStop(1, 'rgba(60,50,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
}

/** Ceramic floor tiles; one tile per texture repeat. */
const tileTex = (c1: THREE.Color, c2: THREE.Color) => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = css(c1); g.fillRect(0, 0, w, h);
  blotches(g, w, h, 6, 0.06);
  speckle(g, w, h, 900, 0.08); speckle(g, w, h, 400, 0.12, false);
  g.fillStyle = css(c2, 0.9); g.globalAlpha = 0.25; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2); g.globalAlpha = 1;
  g.fillStyle = '#6d6a62'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
});

const clampV = (t: THREE.CanvasTexture) => { t.wrapT = THREE.ClampToEdgeWrapping; return t; }; // the dado must not start again under the ceiling
/** Wall paint with a coloured dado below `split` m; texture covers one storey (3.15 m) vertically. */
const wallTex = (low: THREE.Color, high: THREE.Color, split: number) => clampV(canvasTex(256, 1024, (g, w, h) => {
  const yS = h - (split / 3.15) * h;
  g.fillStyle = css(high); g.fillRect(0, 0, w, yS);
  g.fillStyle = css(low); g.fillRect(0, yS, w, h - yS);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, yS - 2, w, 3);
  blotches(g, w, h, 10, 0.05); speckle(g, w, h, 600, 0.05);
  // scuffs on the dado
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,30,30,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, yS + Math.random() * (h - yS), 6 + Math.random() * 30, 1 + Math.random() * 2); }
}));

const woodTex = (c0: THREE.Color, c1: THREE.Color) => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = css(c0.clone().lerp(c1, 0.5)); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    const y = Math.random() * h, amp = 2 + Math.random() * 6, ph = Math.random() * 6;
    g.strokeStyle = css(Math.random() < 0.5 ? c0 : c1, 0.85 + Math.random() * 0.25); g.globalAlpha = 0.25 + Math.random() * 0.35;
    g.lineWidth = 1 + Math.random() * 3; g.beginPath();
    for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.012 + ph) * amp);
    g.stroke();
  }
  g.globalAlpha = 1; speckle(g, w, h, 500, 0.08);
});

const boardTex = (base: THREE.Color) => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = css(base); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { // wiped chalk haze
    const x = Math.random() * w, y = Math.random() * h, r = 40 + Math.random() * 140;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(220,230,225,${0.05 + Math.random() * 0.06})`); gr.addColorStop(1, 'rgba(220,230,225,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 25; i++) { g.strokeStyle = `rgba(230,235,230,${Math.random() * 0.06})`; g.lineWidth = 10 + Math.random() * 30; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.lineTo(w, y + (Math.random() - 0.5) * 60); g.stroke(); }
});

/** Facade of neighbouring blocks: 3.4 m bays × 3.6 m storeys. */
const facadeTex = () => canvasTex(340, 360, (g, w, h) => {
  g.fillStyle = '#e4e1d9'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 300, 0.06);
  g.fillStyle = '#1d2428'; g.fillRect(70, h - 280, 220, 180);
  g.fillStyle = 'rgba(150,180,200,0.35)'; g.fillRect(70, h - 280, 220, 70);
  g.fillStyle = '#c9cbcb'; g.fillRect(70, h - 280, 220, 5); g.fillRect(70, h - 105, 220, 5); g.fillRect(178, h - 280, 4, 180);
});

function bookTex(base: THREE.Color) {
  const lum = (base.r + base.g + base.b) / 3;
  const light = new THREE.Color(Math.min(1, base.r * 0.35 + 0.65), Math.min(1, base.g * 0.35 + 0.65), Math.min(1, base.b * 0.35 + 0.65));
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = css(base); g.fillRect(0, 0, w, h);
    g.fillStyle = css(light); g.fillRect(0, h * (1 - 0.8), w, h * 0.18);
    g.fillStyle = lum > 0.5 ? css(base, 0.35) : '#f1ede2';
    for (let x = w * 0.2; x < w * 0.8; x += 7 + Math.random() * 6) g.fillRect(x, h * (1 - 0.74), 4 + Math.random() * 3, h * 0.08);
    g.fillStyle = '#d8ad4c'; g.fillRect(0, h * (1 - 0.27), w, h * 0.02);
    g.strokeStyle = css(light); g.lineWidth = 8; g.strokeRect(0, 0, w, h);
    speckle(g, w, h, 200, 0.12, false);
  }, false);
}

/** Box-projected UVs in metres from vertex positions (for surfaces that were world-mapped in Blender). */
function boxUV(geo: THREE.BufferGeometry, su: number, sv: number, vertical = false) {
  const p = geo.attributes.position as THREE.BufferAttribute, n = geo.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = vertical ? z : -z; }
    else if (ax >= az) { u = z; v = y; }
    else { u = x; v = y; }
    uv[i * 2] = u / su; uv[i * 2 + 1] = v / sv;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export type Interior = { group: THREE.Group; light: RoomLight; photos: RoomPhotos; meshes: THREE.Mesh[] };

/** Loads public/interior.js (if needed) and builds the storey as modelled. It is not shown itself: src/world/kit.ts takes it apart and
    puts the furniture into the real rooms, with the traced light and the pictures. */
/** Undoes pack() of scripts/pack-interior.mjs, bit for bit: numbers are stored as steps from the one before, lowest bytes first, then the next bytes. */
function unpackGlb(buf: ArrayBuffer): ArrayBuffer {
  const d = new Uint8Array(buf); if (d[0] === 0x67) return buf; // a plain glb ('g')
  const v = new DataView(buf), tl = v.getUint32(4, true), list = JSON.parse(new TextDecoder().decode(d.subarray(8, 8 + tl))) as [at: number, count: number, items: number, width: number][];
  const out = new Uint8Array(v.getUint32(0, true)); let from = 8 + tl;
  for (const [at, n, items, width] of list) {
    if (!width) { out.set(d.subarray(from, from + n), at); from += n; continue; }
    const A = width === 2 ? new Uint16Array(out.buffer, at, n * items) : new Uint32Array(out.buffer, at, n * items);
    for (let c = 0; c < items; c++) {
      const p = from + c * width * n; let last = 0;
      for (let i = 0, o = c; i < n; i++, o += items) { const z = width === 2 ? d[p + i] | d[p + n + i] << 8 : (d[p + i] | d[p + n + i] << 8 | d[p + 2 * n + i] << 16 | d[p + 3 * n + i] << 24) >>> 0; last = last + ((z >>> 1) ^ -(z & 1)) | 0; A[o] = last; }
    }
    from += n * items * width;
  }
  return out.buffer;
}

export async function loadInterior(renderer: THREE.WebGLRenderer, onStep: (s: string) => void): Promise<Interior> {
  const w = window as any;
  if (!w.__TAIHE_INTERIOR) {
    onStep('正在载入教学楼室内模型…');
    await file('interior');
  }
  onStep('正在解压课桌、黑板与实验台…');
  const bin = atob(w.__TAIHE_INTERIOR as string);
  const gz = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) gz[i] = bin.charCodeAt(i);
  const buf = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  onStep('正在布置教室…');
  const gltf = await new GLTFLoader().parseAsync(unpackGlb(buf), './');
  const group = gltf.scene; group.name = 'interior';

  const T: Record<string, THREE.Texture> = {};
  const get = (k: string, f: () => THREE.Texture) => (T[k] ??= f());
  const swaps = new Map<THREE.Material, THREE.Material>();
  const meshes: THREE.Mesh[] = [];
  const uvDone = new Set<THREE.BufferGeometry>();

  group.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    meshes.push(m);
    m.castShadow = true; m.receiveShadow = true;
    const src = m.material as THREE.MeshStandardMaterial;
    const name = src.name.replace(/\.\d+$/, '');
    if (/^(facade|ground|paving|trunk|canopy)$/.test(name)) { m.visible = false; meshes.pop(); return; } // outside the windows stands the real campus, see main.ts
    const once = (su: number, sv = su, vertical = false) => { if (!uvDone.has(m.geometry)) { boxUV(m.geometry, su, sv, vertical); uvDone.add(m.geometry); } };
    let out = swaps.get(src);
    const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ envMapIntensity: 0.5, ...p });
    if (!out) {
      if (name === 'floor_tile') out = std({ map: get('floor', () => tileTex(lin(0.78, 0.76, 0.71), lin(0.74, 0.72, 0.67))), roughness: 0.2, envMapIntensity: 0.9 });
      else if (name === 'corridor_tile') out = std({ map: get('cfloor', () => tileTex(lin(0.62, 0.6, 0.56), lin(0.58, 0.56, 0.52))), roughness: 0.42, envMapIntensity: 0.6 });
      else if (name === 'paving') out = std({ map: get('paving', () => tileTex(lin(0.55, 0.54, 0.5), lin(0.5, 0.49, 0.46))), roughness: 0.7 });
      else if (name === 'wall') out = std({ map: get('wall', () => wallTex(lin(0.42, 0.6, 0.52), lin(0.88, 0.88, 0.85), 1.2)), roughness: 0.85 });
      else if (name === 'corr_wall') out = std({ map: get('cwall', () => wallTex(lin(0.62, 0.62, 0.6), lin(0.86, 0.86, 0.83), 1.15)), roughness: 0.85 });
      else if (name === 'desk_top') out = std({ map: get('desk', () => woodTex(lin(0.72, 0.58, 0.4), lin(0.82, 0.68, 0.5))), roughness: 0.38 });
      else if (name === 'chair_seat') out = std({ map: get('chair', () => woodTex(lin(0.66, 0.5, 0.33), lin(0.78, 0.6, 0.42))), roughness: 0.38 });
      else if (name === 'podium') out = std({ map: get('podium', () => woodTex(lin(0.35, 0.22, 0.13), lin(0.45, 0.3, 0.18))), roughness: 0.3 });
      else if (name === 'door') out = std({ map: get('door', () => woodTex(lin(0.45, 0.28, 0.16), lin(0.55, 0.36, 0.22))), roughness: 0.35 });
      else if (name === 'chalkboard') out = std({ map: get('board', () => boardTex(lin(0.04, 0.12, 0.09))), roughness: 0.9, envMapIntensity: 0.2 });
      else if (name === 'backboard') out = std({ map: get('bboard', () => boardTex(lin(0.05, 0.07, 0.06))), roughness: 0.9, envMapIntensity: 0.2 });
      else if (name === 'facade') out = std({ map: get('facade', facadeTex), roughness: 0.7 });
      else if (/^book\d$/.test(name)) out = std({ map: get(name, () => bookTex(lin(...BOOK_COLS[+name.slice(4)]).lerp(lin(0.62, 0.58, 0.5), 0.35).multiplyScalar(0.72))), roughness: 0.55 });
      else if (name === 'window_glass') out = new THREE.MeshPhysicalMaterial({ color: 0xeaf4f2, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 1.2, side: THREE.DoubleSide });
      else if (/^(beaker|brown_glass|liquid_|water|bottle)/.test(name)) {
        // no refraction pass: clear face on, denser and shinier towards the rim
        const wet = /^liquid/.test(name), clear = !wet && name !== 'brown_glass';
        out = new THREE.MeshPhysicalMaterial({ color: src.color.clone().lerp(new THREE.Color(0.5, 0.5, 0.5).multiplyScalar(src.color.g), wet ? 0.45 : 0).multiplyScalar(clear ? 0.32 : wet ? 0.7 : 0.3), roughness: 0.06, transparent: true, opacity: wet ? 0.55 : clear ? 0.1 : 0.78, depthWrite: false, envMapIntensity: 1 });
        if (!wet) { out.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{ float rim = 1.0 - abs(dot(normalize(vViewPosition), normal)); diffuseColor.a = clamp(diffuseColor.a + 0.55 * pow(rim, 2.5) + dot(totalSpecular, vec3(0.6)) / max(1.0, dot(outgoingLight, vec3(0.6))), 0.0, 0.95); }
          #include <opaque_fragment>`); }; out.customProgramCacheKey = () => 'clearglass'; }
      } else {
        src.envMapIntensity = 0.5;
        // glossy dark tops mirror the big ceiling area lights; keep them satin
        if (name === 'epoxy_black' || name === 'screen_frame') { src.roughness = 0.2; (src as THREE.MeshPhysicalMaterial).clearcoat = 0; }
        if ((src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) (src as THREE.MeshPhysicalMaterial).transmission = 0;
        out = src;
      }
      out.name = src.name;
      swaps.set(src, out);
    }
    if (name === 'floor_tile' || name === 'corridor_tile') once(0.6);
    else if (name === 'paving') once(1.0);
    else if (name === 'wall' || name === 'corr_wall') once(3.0, 3.15);
    else if (/desk_top|chair_seat|podium|door/.test(name)) once(0.9);
    else if (name === 'chalkboard' || name === 'backboard') once(2.4);
    else if (name === 'facade') once(3.4, 3.6);
    m.material = out;
    if (name === 'window_glass' || name === 'curtain' || name === 'curtain_beige') m.castShadow = false;
    if (name === 'window_glass') m.renderOrder = 2;
  });

  // light: traced beforehand, see src/core/roomlight.ts
  const light = new RoomLight();
  try {
    if (!w.__ROOM) await file('room', 'room_2');
    await light.load(w.__ROOM);
  } catch (e) { console.warn('traced room light not available', e); }
  delete w.__ROOM;
  // surfaces: Google Flow pictures laid back onto the rooms, see src/core/roomphotos.ts
  const photos = new RoomPhotos();
  try {
    onStep('正在铺上实景材质…');
    if (!w.__ROOMPICS) await file('roompics');
    group.updateMatrixWorld(true); await photos.load(renderer, meshes, w.__ROOMPICS);
  } catch (e) { console.warn('room pictures not available', e); }
  delete w.__ROOMPICS;
  return { group, light, photos, meshes };
}

import * as THREE from 'three';

/* Telephones and small tablets: a browser tab there is closed by the system when it takes much more than a gigabyte, so pictures and
   shadow maps are kept at half their size. Nothing here touches a computer, nor a tablet with a mouse. */
const is = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches;
export const PHONE = is('(pointer: coarse)') && !is('(any-pointer: fine)') && Math.min(screen.width, screen.height) < 900;
/** a size in picture points, as it is used here */
export const cut = (n: number) => PHONE ? n / 2 : n;

/** Patterns that repeat (paving, plaster, tiles) and any larger drawing are halved before they reach the graphics card. */
/** Once a drawing or a shape is on the graphics card, the page's own copy of it is let go; nothing asks for them again after the campus is built. */
const let_go = (t: THREE.Texture, c: HTMLCanvasElement, left: Set<THREE.Texture>) => { left.add(t); t.onUpdate = () => { left.delete(t); t.onUpdate = null as any; if (!left.size) setTimeout(() => { if (!left.size) c.width = c.height = 0; }, 1500); }; };
/** The fixed shapes under `root`, called when everything that reads them (walking grid, height map, seats) is done. */
export function lighten(root: THREE.Object3D) {
  if (!PHONE) return; const none: Record<string, unknown> = {};
  root.traverse(o => {
    const m = o as THREE.Mesh, g = m.geometry as THREE.BufferGeometry | undefined; if (!m.isMesh || !g || g.userData.light || o.name === 'flag' || o.userData.loose) return; g.userData.light = true; g.boundingBox ?? g.computeBoundingBox(); g.boundingSphere ?? g.computeBoundingSphere();
    for (const a of [...Object.values(g.attributes), ...(g.index ? [g.index] : [])] as any[]) { if (!a.isBufferAttribute || a.isInstancedBufferAttribute || a.usage !== THREE.StaticDrawUsage) continue;
      const drop = () => { a.array = none[a.array.constructor.name] ??= new a.array.constructor(0); }; if (a.up) drop(); else a.onUpload(drop); }
  });
}
/** Directions in half the room, and a mark on every shape that has reached the graphics card */
function pack(root: THREE.Object3D) {
  const seen = new Set<unknown>(); root.traverse(o => { const m = o as THREE.Mesh, g = m.geometry as THREE.BufferGeometry | undefined; if (!m.isMesh || !g || seen.has(g) || o.name === 'flag') return; seen.add(g);
    const n = g.attributes.normal as THREE.BufferAttribute | undefined; if (n && n.array instanceof Float32Array && n.itemSize === 3 && !(n as any).isInstancedBufferAttribute && !(n as any).isInterleavedBufferAttribute) { const f = n.array, q = new Int16Array(n.count * 4); for (let i = 0, j = 0; i < f.length; i += 3, j += 4) for (let k = 0; k < 3; k++) q[j + k] = Math.round(Math.max(-1, Math.min(1, f[i + k])) * 32767); g.setAttribute('normal', new THREE.BufferAttribute(q, 4, true)); }
    for (const a of [...Object.values(g.attributes), ...(g.index ? [g.index] : [])] as any[]) if (a.isBufferAttribute) a.onUpload(() => { a.up = true; }); });
}

export function slim(root: THREE.Object3D, most = 1024, shapes = false) {
  if (!PHONE) return; const seen = new Set<THREE.Texture>(), done = new Map<unknown, { c: HTMLCanvasElement; s: THREE.Source<unknown>; left: Set<THREE.Texture> }>();
  const small = (t: any) => {
    if (!t?.isTexture || t.isRenderTargetTexture || t.isDataTexture || t.isDepthTexture || t.isCubeTexture || seen.has(t)) return; seen.add(t);
    const im = t.image as any; if (!(im instanceof HTMLCanvasElement) && !(im instanceof HTMLImageElement) && !(typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap)) return;
    const { width: w, height: h } = im, tiles = t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping, k = Math.min(1, (tiles ? 512 : most) / Math.max(w, h)); if (k >= 1 || Math.min(w, h) * k < 48) return;
    let e = done.get(im); if (!e) { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); done.set(im, e = { c, s: new THREE.Source(c), left: new Set() }); }
    t.source = e.s; t.needsUpdate = true; let_go(t, e.c, e.left);
  };
  if (shapes) pack(root); root.traverse(o => { for (const m of [(o as THREE.Mesh).material].flat() as any[]) if (m) { for (const k in m) small(m[k]); if (m.uniforms) for (const u of Object.values(m.uniforms) as any[]) small(u?.value); } });
}

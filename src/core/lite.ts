import * as THREE from 'three';

/* Telephones and small tablets: a browser tab there is closed by the system when it takes much more than a gigabyte, so pictures and
   shadow maps are kept at half their size. Nothing here touches a computer, nor a tablet with a mouse. */
const is = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches;
export const PHONE = is('(pointer: coarse)') && !is('(any-pointer: fine)') && Math.min(screen.width, screen.height) < 900;
/** a size in picture points, as it is used here */
export const cut = (n: number) => PHONE ? n / 2 : n;

/** Patterns that repeat (paving, plaster, tiles) and any larger drawing are halved before they reach the graphics card. */
export function slim(root: THREE.Object3D, most = 1024) {
  if (!PHONE) return; const seen = new Set<THREE.Texture>(), done = new Map<unknown, HTMLCanvasElement>();
  const small = (t: any) => {
    if (!t?.isTexture || t.isRenderTargetTexture || t.isDataTexture || t.isDepthTexture || t.isCubeTexture || seen.has(t)) return; seen.add(t);
    const im = t.image as any; if (!(im instanceof HTMLCanvasElement) && !(im instanceof HTMLImageElement) && !(typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap)) return;
    const { width: w, height: h } = im, tiles = t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping, k = Math.min(1, (tiles ? 512 : most) / Math.max(w, h)); if (k >= 1 || Math.min(w, h) * k < 48) return;
    let c = done.get(im); if (!c) { c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); done.set(im, c); }
    t.source = new THREE.Source(c); t.needsUpdate = true;
  };
  root.traverse(o => { for (const m of [(o as THREE.Mesh).material].flat() as any[]) if (m) { for (const k in m) small(m[k]); if (m.uniforms) for (const u of Object.values(m.uniforms) as any[]) small(u?.value); } });
}

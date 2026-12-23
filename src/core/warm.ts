import * as THREE from 'three';
import type { Renderer } from './renderer';

/** Prepares every shader before the first picture. The browser translates them side by side on its own threads this way; left to
    the first frame they are translated one after the other while the page stands still (about 20 s on a first visit). */
export async function warm(R: Renderer, scene: THREE.Object3D = R.scene, passes = true) {
  const r = R.renderer, jobs: Promise<unknown>[] = [], under = (t: THREE.WebGLRenderTarget | null, f: () => void) => { const was = r.getRenderTarget(); r.setRenderTarget(t); f(); r.setRenderTarget(was); };
  // a shader's text depends on the picture it draws into, so each is prepared for the one it will really be used with
  under(R.renderPass.rt, () => jobs.push(r.compileAsync(scene, R.camera, R.scene)));
  if (passes) {
    const found = new Set<THREE.Material>(), seen = new Set<unknown>(), walk = (o: any, d: number) => {
      if (!o || typeof o !== 'object' || seen.has(o) || o.isTexture || o.isWebGLRenderTarget || o.isObject3D || o.isBufferGeometry || ArrayBuffer.isView(o)) return; seen.add(o);
      if (o.isMaterial) { if (o.isShaderMaterial) found.add(o); return; } if (d) for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, d - 1);
    };
    for (const p of R.composer.passes) walk(p, 3);
    const g = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'), all = new THREE.Scene(), cam = new THREE.OrthographicCamera(); for (const m of found) all.add(new THREE.Mesh(g, m));
    under(R.composer.renderTarget1, () => jobs.push(r.compileAsync(all, cam)));
  }
  await Promise.all(jobs);
}

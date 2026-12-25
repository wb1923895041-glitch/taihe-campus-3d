import * as THREE from 'three';
import type { Renderer } from './renderer';

const under = (r: THREE.WebGLRenderer, t: THREE.WebGLRenderTarget | null, f: () => void) => { const was = r.getRenderTarget(); r.setRenderTarget(t); f(); r.setRenderTarget(was); };
/** what the passes over the finished picture are drawn with, each into the picture it will be drawn into: the last one goes to the page itself */
function passStages(R: Renderer) {
  const seen = new Set<unknown>(), g = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'), cam = new THREE.OrthographicCamera(), all = R.composer.passes;
  return [{ passes: all.slice(0, -1), into: R.composer.renderTarget1 }, { passes: all.slice(-1), into: null }].map(({ passes, into }) => {
    const stage = new THREE.Scene(), walk = (o: any, d: number) => {
      if (!o || typeof o !== 'object' || seen.has(o) || o.isTexture || o.isWebGLRenderTarget || o.isObject3D || o.isBufferGeometry || ArrayBuffer.isView(o)) return; seen.add(o);
      if (o.isMaterial) { if (o.isShaderMaterial) stage.add(new THREE.Mesh(g, o)); return; } if (d) for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, d - 1);
    };
    for (const p of passes) walk(p, 3); return { stage, cam, into };
  });
}

/** Hands the browser the shaders of the passes before anything is built: it translates them on its own threads meanwhile. */
export function beginPasses(R: Renderer) { for (const { stage, cam, into } of passStages(R)) under(R.renderer, into, () => R.renderer.compile(stage, cam)); }

const asked = new Set<string>();
/** The same for the materials that have come into the scene since the last call. The light must be the one of the first picture, or
    the texts would differ and be translated twice. Nothing is waited for here: `warm` does that at the end. */
export function begin(R: Renderer) { start(R, R.scene, R.renderPass.rt); start(R, R.live.scene, R.live.rt); }
function start(R: Renderer, root: THREE.Scene, into: THREE.WebGLRenderTarget) {
  const bag = new THREE.Group();
  root.traverse(o => {
    const m = o as THREE.InstancedMesh; if (!(m.isMesh || (o as any).isPoints || (o as any).isLine || (o as any).isSprite) || !m.material || !m.geometry) return;
    const key = [m.material].flat().map(x => x.id).join() + '|' + o.type + (m.isInstancedMesh ? 'i' : '') + (m.instanceColor ? 'c' : '') + '|' + Object.keys(m.geometry.attributes).sort().join() + Object.keys(m.geometry.morphAttributes).join(); if (asked.has(key)) return; asked.add(key);
    bag.children.push(Object.create(o, { children: { value: [] } })); // a stand-in without what hangs below it: lamps would be counted twice
  });
  if (bag.children.length) under(R.renderer, into, () => R.renderer.compile(bag, R.camera, root));
}

/** Prepares every shader before the first picture. The browser translates them side by side on its own threads this way; left to
    the first frame they are translated one after the other while the page stands still (about 20 s on a first visit). */
export async function warm(R: Renderer, scene: THREE.Object3D = R.scene, passes = true) {
  const r = R.renderer, jobs: Promise<unknown>[] = [];
  // a shader's text depends on the picture it draws into, so each is prepared for the one it will really be used with
  under(r, R.renderPass.rt, () => jobs.push(r.compileAsync(scene, R.camera, R.scene)));
  if (passes) {
    under(r, R.live.rt, () => jobs.push(r.compileAsync(R.live.scene, R.camera)));
    for (const { stage, cam, into } of passStages(R)) under(r, into, () => jobs.push(r.compileAsync(stage, cam)));
  }
  await Promise.all(jobs);
}

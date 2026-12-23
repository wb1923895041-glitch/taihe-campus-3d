import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { bmats } from '../world/buildings';
import { tmats } from '../world/traditional';

/** Names every cached material after its key so Blender can swap in scanned PBR sets. */
function nameMaterials() {
  const walk = (o: any, path: string) => {
    for (const [k, v] of Object.entries(o)) {
      if (v instanceof THREE.Material) { if (!v.name) v.name = `${path}${k}`; }
      else if (v && typeof v === 'object' && !(v instanceof THREE.Texture)) walk(v, `${path}${k}_`);
    }
  };
  walk(bmats(), 'b_');
  walk(tmats(), 't_');
}

/** Exports the static world (no sky, lights, mirror or particles) as GLB and POSTs it to /__save. */
export async function exportGLB(scene: THREE.Scene, name = 'campus.glb') {
  nameMaterials();
  const keep: THREE.Object3D[] = [];
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (!(m.isMesh) || (o as any).isReflector || !o.visible) return;
    let p: THREE.Object3D | null = o; let vis = true;
    while (p) { if (!p.visible) vis = false; p = p.parent; }
    if (!vis || o.name === 'sky' || (m.material as any)?.type === 'ShaderMaterial') return;
    keep.push(o);
  });
  const root = new THREE.Group();
  let n = 0;
  for (const o of keep) {
    o.updateWorldMatrix(true, false);
    const c = (o as any).isInstancedMesh ? (o as THREE.InstancedMesh).clone() : (o as THREE.Mesh).clone(false);
    c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld);
    const mats = Array.isArray((c as any).material) ? (c as any).material : [(c as any).material];
    const grp = (() => { let p: THREE.Object3D | null = o; const g = ['site', 'lake', 'sports', 'campus', 'westgate', 'props', 'trees', 'city-near', 'city-far', 'jets', 'water', 'flag']; while (p) { if (g.includes(p.name)) return p.name; p = p.parent; } return 'misc'; })();
    for (const mt of mats) if (mt && !mt.name) mt.name = `${grp}_${(o as any).isInstancedMesh ? 'inst_' : ''}${mt.type.replace('Mesh', '').replace('Material', '')}_${(mt as any).color?.getHexString?.() ?? 'x'}${(mt as any).map ? '_tex' : ''}`;
    if (!c.name) c.name = `${o.parent?.name || 'obj'}_${n}`;
    n++;
    root.add(c);
  }
  const buf = await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: 2048 }) as ArrayBuffer;
  await fetch(`/__save?name=${name}`, { method: 'POST', body: buf });
  return { meshes: n, mb: +(buf.byteLength / 1e6).toFixed(1) };
}

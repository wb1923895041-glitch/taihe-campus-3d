import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { byPlace, byRange, still } from './ranges';

const _n = new THREE.Vector3(), _m = new THREE.Matrix3(), CELL = 160; // metres: a gate, a hangar

/** Things built out of hundreds of small meshes that never move: those that share a material become one mesh, drawn by the parts in view
    (ranges.ts). `moving`: groups that turn or slide by themselves; they stay as they are, as do instanced meshes and materials that read the
    place of a point within its own part (`vL`), and what one sees through, which is sorted by distance. Call it once everything is in place: afterwards a part can no longer be moved or hidden. */
export function pack(root: THREE.Object3D, moving: THREE.Object3D[] = []) {
  root.updateMatrixWorld(true); const back = root.matrixWorld.clone().invert(), by = new Map<string, { mat: THREE.ShaderMaterial; order: number; list: THREE.Mesh[] }>();
  const visit = (o: THREE.Object3D) => {
    if (moving.includes(o) || !o.visible) return; const m = o as THREE.Mesh, mat = m.material as THREE.ShaderMaterial;
    if (m.isMesh && !(m as any).isInstancedMesh && !Array.isArray(mat) && !(mat.fragmentShader ?? 'vL').includes('vL') && mat.depthWrite && (mat.uniforms.uAlpha?.value ?? 1) >= 1 && !m.children.length && m.geometry.attributes.position && m.matrixWorld.determinant() > 0) {
      const k = mat.uuid + '|' + m.renderOrder; let e = by.get(k); if (!e) by.set(k, e = { mat, order: m.renderOrder, list: [] }); e.list.push(m); return;
    }
    for (const c of o.children) visit(c);
  };
  visit(root); let at = 0;
  for (const { mat, order, list } of by.values()) {
    if (list.length < 2) continue;
    const geos = list.map(m => {
      const src = m.geometry, g = src.index ? src.toNonIndexed() : src.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); g.morphAttributes = {};
      // the shaders of the live scene (live.ts) take a normal through mat3(modelMatrix), also where the part is stretched: applyMatrix4 would light a stretched roof differently
      const M = back.clone().multiply(m.matrixWorld), n = new Float32Array(g.attributes.normal.array); for (let i = 0; i < n.length; i += 3) { _n.set(n[i], n[i + 1], n[i + 2]).applyMatrix3(_m.setFromMatrix4(M)).toArray(n, i); }
      g.applyMatrix4(M); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return g;
    });
    const parts = byPlace(geos, CELL), one = mergeGeometries(geos); if (!one) continue; one.clearGroups();
    const mesh = new THREE.Mesh(one, mat); mesh.name = 'packed'; mesh.renderOrder = order - 0.5 + at++ * 1e-4; /* before what stays single, and in the order they were made: signs and lines come after what they lie on, and must win where the depth cannot tell them apart */ root.add(mesh); mesh.updateMatrixWorld(true); byRange(mesh, parts);
    for (const m of list) m.removeFromParent(); for (const g of new Set(list.map(m => m.geometry))) g.dispose(); for (const g of geos) g.dispose();
  }
  const bare = (o: THREE.Object3D) => { for (const c of [...o.children]) bare(c); if (o !== root && !moving.includes(o) && o.type === 'Group' && !o.children.length) o.removeFromParent(); }; bare(root);
  for (const c of root.children) if (!moving.includes(c)) still(c);
}

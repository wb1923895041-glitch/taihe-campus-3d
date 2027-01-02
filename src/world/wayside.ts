/* The trees of the county from nearby. Further off they are lumps of leaves (farmland.ts), thousands of them; round the eye the trees grown for the campus
   take their places: poplars along the fields, camphors along the streets and in the yards. */
import * as THREE from 'three';
import type { Trees } from './trees';
import type { Tree } from './homes';
import { H } from './plain';
import { shortWay } from './roadplan';

const REACH = 190, LEVEL = [34, 88, 1e9];
/** middle and reach of the circle in which the lumps of leaves are left out, for their shader */
export const nearTrees = { value: new THREE.Vector3(0, 0, -1) };
type Kind = { shape: NonNullable<ReturnType<Trees['shapes']>>; tall: number; wide: number; meshes: THREE.InstancedMesh[] };

export class Wayside {
  readonly group = new THREE.Group(); changed = false; private kinds: Kind[] | null = null; private at = new THREE.Vector3(1e9, 0, 0); private key = '';
  constructor(private near: (x: number, z: number, r: number) => Tree[]) { this.group.name = 'wayside'; }
  /** in front of the eye, to its side, behind it: four quarters, so that what is out of sight is not drawn */
  update(eye: THREE.Vector3, trees: Trees | null, state: string, all = false) {
    const on = !!trees && eye.y < 120, key = state + on; if (!all && key === this.key && Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < (on ? 7 : 1e9)) return; if (!on && nearTrees.value.z < 0) { this.key = key; return; }
    if (key !== this.key) { this.kinds?.forEach(k => k.meshes.forEach(m => { this.group.remove(m); m.dispose(); })); this.kinds = null; } this.key = key; this.at.copy(eye); this.changed = true; if (!on) { nearTrees.value.z = -1; return; }
    this.kinds ??= (['ginkgo', 'camphor'] as const).flatMap((sp): Kind[] => { const s = trees!.shapes(sp) ?? trees!.shapes('camphor'); if (!s) return []; const b = s.leaf[0].boundingBox ?? (s.leaf[0].computeBoundingBox(), s.leaf[0].boundingBox!); return [{ shape: s, tall: b.max.y, wide: sp === 'ginkgo' ? 0.72 : 1, meshes: [] }]; }); if (this.kinds.length < 2) return;
    nearTrees.value.set(eye.x, eye.z, REACH); const by = new Map<string, { k: number; l: number; m: number[]; c: number[] }>(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const [x, z, h, round] of this.near(eye.x, eye.z, REACH)) { const d = Math.hypot(x - eye.x, z - eye.z); if (d >= REACH) continue; const k = round > 0 ? 1 : 0, K = this.kinds[k], l = LEVEL.findIndex(r => Math.hypot(d, eye.y) < r), r = H(Math.round(shortWay(x) * 3), Math.round(shortWay(z) * 3), 82), r2 = H(Math.round(shortWay(x)), Math.round(shortWay(z)), 83), f = h / K.tall, key = `${k}/${l}/${x > eye.x ? 1 : 0}${z > eye.z ? 1 : 0}`;
      let o = by.get(key); if (!o) by.set(key, o = { k, l, m: [], c: [] }); m.compose(p.set(x, -0.1, z), q.setFromAxisAngle(Y, r * 6.28), s.set(f * K.wide * (0.9 + 0.25 * r2), f, f * K.wide * (0.9 + 0.25 * r2))); o.m.push(...m.elements); const t = 0.84 + 0.30 * r2; o.c.push(t * (0.94 + 0.14 * r), t, t * 0.95); }
    const was = new Map<THREE.BufferGeometry, THREE.InstancedMesh[]>(); for (const K of this.kinds) { for (const o of K.meshes) { o.visible = false; (was.get(o.geometry) ?? was.set(o.geometry, []).get(o.geometry)!).push(o); } }
    for (const o of by.values()) { const K = this.kinds[o.k], n = o.m.length / 16; for (const [geo, mat, leafy] of [[K.shape.wood[o.l], K.shape.bark, false], [K.shape.leaf[o.l], K.shape.green, true]] as const) { if (leafy && K.shape.bare) continue;
      const free = was.get(geo) ?? [], i = free.findIndex(f => f.instanceMatrix.count >= n); let im = i < 0 ? null : free.splice(i, 1)[0]; if (!im) { im = new THREE.InstancedMesh(geo, mat, Math.ceil(n * 1.4) + 4); im.instanceColor = leafy ? new THREE.InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count * 3), 3) : null; im.castShadow = true; im.receiveShadow = true; im.matrixAutoUpdate = false; im.renderOrder = leafy ? 1 : 0; this.group.add(im); K.meshes.push(im); }
      (im.instanceMatrix.array as Float32Array).set(o.m); im.instanceMatrix.needsUpdate = true; if (leafy) { (im.instanceColor!.array as Float32Array).set(o.c); im.instanceColor!.needsUpdate = true; } im.count = n; im.visible = true; im.computeBoundingSphere(); } }
    for (const list of was.values()) for (const o of list) { this.group.remove(o); o.dispose(); for (const K of this.kinds) { const i = K.meshes.indexOf(o); if (i >= 0) K.meshes.splice(i, 1); } }
  }
}

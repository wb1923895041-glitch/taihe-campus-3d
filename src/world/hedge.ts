import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { T } from '../core/textures';
import { std } from '../core/materials';
import { leafSun, leafSnow } from './trees';
import { hedgeMaterial } from './vegetation';

/* Clipped box hedges and balls: a dark dense core, and on it, where the visitor is near, thousands of small leafy sprigs. */
type Clip = { m: THREE.Matrix4; w: number; h: number; d: number; ball: boolean };
export class Hedges {
  private list: Clip[] = []; private chunks: { mesh: THREE.InstancedMesh; at: THREE.Vector3 }[] = []; private core = hedgeMaterial();
  constructor(private b: Batch) { (this.core as THREE.MeshStandardMaterial).color.set(0xb4bca4); }
  box(x: number, z: number, w: number, h: number, d: number, ry: number, y = 0) {
    const g = new THREE.BoxGeometry(w - 0.06, h - 0.03, d - 0.06, 2, 2, Math.max(2, Math.round(d / 0.5))), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const e = (p.getY(i) > h * 0.3 ? 0.93 : 1); p.setX(i, p.getX(i) * e); } g.computeVertexNormals();
    this.b.add(g, this.core, mat4(x, y + h / 2, z, ry), { uv: 'box', uvScale: 1.1 }); this.list.push({ m: mat4(x, y + h / 2, z, ry), w, h, d, ball: false });
  }
  ball(x: number, y: number, z: number, r: number) { this.b.add(new THREE.SphereGeometry(1, 24, 16), this.core, mat4(x, y, z, x * 7, r * 0.96, r * 0.82, r * 0.96), { uv: 'box', uvScale: 1.1 }); this.list.push({ m: mat4(x, y, z), w: r, h: r * 0.86, d: r, ball: true }); }
  build(root: THREE.Group) {
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), cells = new Map<string, number[]>(), n = new THREE.Vector3(), p = new THREE.Vector3(), C = 16;
    for (const c of this.list) {
      const q = new THREE.Matrix3().setFromMatrix4(c.m), area = c.ball ? 4 * Math.PI * c.w * c.w * 0.8 : c.w * c.d + 2 * c.h * (c.w + c.d), k = Math.round(area * 135);
      for (let i = 0; i < k; i++) {
        if (c.ball) { const u = rnd() * 1.75 - 0.75, a = rnd() * 6.283, r = Math.sqrt(1 - u * u); n.set(Math.cos(a) * r, u, Math.sin(a) * r); p.set(n.x * c.w, n.y * c.h, n.z * c.d); }
        else { const t = rnd() * area, top = c.w * c.d, side = 2 * c.h * c.d; if (t < top) { n.set(0, 1, 0); p.set((rnd() - 0.5) * c.w * 0.95, c.h / 2, (rnd() - 0.5) * c.d); } else if (t < top + side) { const e = rnd() < 0.5 ? -1 : 1; n.set(e, 0, 0); p.set(e * c.w / 2, (rnd() - 0.5) * c.h, (rnd() - 0.5) * c.d); p.x *= p.y > c.h * 0.3 ? 0.96 : 1; } else { const e = rnd() < 0.5 ? -1 : 1; n.set(0, 0, e); p.set((rnd() - 0.5) * c.w, (rnd() - 0.5) * c.h, e * c.d / 2); } if (p.y > c.h * 0.40 && n.y === 0) n.y = 0.7; }
        n.normalize(); p.applyMatrix4(c.m); n.applyMatrix3(q); const key = Math.floor(p.x / C) + ',' + Math.floor(p.z / C); let l = cells.get(key); if (!l) cells.set(key, (l = [])); l.push(p.x, p.y, p.z, n.x, n.y, n.z);
      }
    }
    const tex = T.leaves('hedge', ['#2e5a24', '#3b6c2c', '#24481c', '#4a7a34', '#1d3a16'], 'small', 1.4).map, mat = std({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8, color: 0xffffff, snow: 0.9 }), prev = (mat as any).onBeforeCompile;
    (mat as any).onBeforeCompile = (sh: any, r: any) => { prev(sh, r); Object.assign(sh.uniforms, { uLeafSun: leafSun, uSnow: leafSnow }); sh.vertexShader = 'attribute vec3 face; varying vec3 vFace; varying float vTone;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vFace = face; vTone = 1.15 + 0.75 * fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 43758.5); transformed *= 1.0 - smoothstep(34.0, 46.0, distance(instanceMatrix[3].xyz, cameraPosition));`);
      sh.fragmentShader = 'uniform vec3 uLeafSun; varying vec3 vFace; varying float vTone;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTone;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.40 + 0.15 * (dot(normalize(vFace), uLeafSun) + 1.0);'); };
    (mat as any).customProgramCacheKey = () => '|snow|hedge';
    const card = new THREE.PlaneGeometry(0.2, 0.2, 2, 1), cp = card.attributes.position; for (let i = 0; i < cp.count; i++) cp.setZ(i, -Math.abs(cp.getX(i)) * 0.4);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), sc = new THREE.Vector3(), R = new THREE.Quaternion(), t = new THREE.Vector3();
    for (const [key, l] of cells) {
      const c = l.length / 6, g = card.clone(), mesh = new THREE.InstancedMesh(g, mat, c), face = new Float32Array(c * 3);
      for (let i = 0; i < c; i++) { n.set(l[i * 6 + 3], l[i * 6 + 4], l[i * 6 + 5]); t.copy(n).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5).multiplyScalar(1.15)).normalize(); Q.setFromUnitVectors(Z, t).multiply(R.setFromAxisAngle(Z, rnd() * 6.283)); p.set(l[i * 6], l[i * 6 + 1], l[i * 6 + 2]).addScaledVector(n, rnd() * 0.035 - 0.01); mesh.setMatrixAt(i, M.compose(p, Q, sc.setScalar(0.65 + rnd() * 0.5))); face.set([n.x, n.y, n.z], i * 3); }
      g.setAttribute('face', new THREE.InstancedBufferAttribute(face, 3)); mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'grass'; mesh.computeBoundingSphere(); const [i, j] = key.split(',').map(Number); this.chunks.push({ mesh, at: new THREE.Vector3((i + 0.5) * C, 0, (j + 0.5) * C) }); mesh.visible = false; root.add(mesh);
    }
  }
  update(cam: THREE.Vector3) { for (const c of this.chunks) c.mesh.visible = c.at.distanceTo(cam) < 60; }
}

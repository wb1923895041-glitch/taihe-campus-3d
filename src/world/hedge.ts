import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { T } from '../core/textures';
import { std } from '../core/materials';
import { leafSun, leafSnow } from './trees';
import { hedgeMaterial } from './vegetation';

/* Clipped box hedges and balls: a dark dense core, and on it, where the visitor is near, thousands of small leafy sprigs. */
type Clip = { m: THREE.Matrix4; w: number; h: number; d: number; ball: boolean };
/** no hedge is clipped quite true: how far the leaves stand out at a spot */
const uneven = (x: number, y: number, z: number) => 0.55 * Math.sin(x * 2.3 + z * 1.1) * Math.sin(z * 2.7 - y * 1.9) + 0.45 * Math.sin(x * 5.9 - y * 4.3) * Math.sin(z * 6.7 + x * 1.3 + y * 3.1);
export class Hedges {
  private list: Clip[] = []; private chunks: { mesh: THREE.InstancedMesh; at: THREE.Vector3 }[] = []; private core = hedgeMaterial();
  constructor(private b: Batch) {
    const m = this.core as THREE.MeshStandardMaterial, prev = (m as any).onBeforeCompile; m.color.set(0xf2dfa6);
    // where the sprigs thin out with distance the core takes over their brightness, so a hedge does not turn into a dark lump
    (m as any).onBeforeCompile = (sh: any, r: any) => { prev(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ float off = smoothstep(9.0, 36.0, length(vViewPosition)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.06, 1.0, 0.72) * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), 0.45 * off) * (1.0 + 0.85 * off); }'); };
    (m as any).customProgramCacheKey = () => '|snow|hedgecore';
  }
  box(x: number, z: number, w: number, h: number, d: number, ry: number, y = 0) {
    const g = new THREE.BoxGeometry(w - 0.06, h - 0.03, d - 0.06, 2, 2, Math.max(2, Math.round(d / 0.5))), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const e = (p.getY(i) > h * 0.3 ? 0.93 : 1); p.setX(i, p.getX(i) * e); } g.computeVertexNormals();
    this.b.add(g, this.core, mat4(x, y + h / 2, z, ry), { uv: 'box', uvScale: 1.1 }); this.list.push({ m: mat4(x, y + h / 2, z, ry), w, h, d, ball: false });
  }
  ball(x: number, y: number, z: number, r: number) { const s = new THREE.SphereGeometry(1, 24, 16), a = s.attributes.position; for (let i = 0; i < a.count; i++) { const k = 1 + 0.07 * uneven(a.getX(i) * 1.1 + x, a.getY(i), a.getZ(i) * 1.1 + z); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k, a.getZ(i) * k); } s.computeVertexNormals();
    this.b.add(s, this.core, mat4(x, y, z, x * 7, r * 0.96, r * 0.82, r * 0.96), { uv: 'box', uvScale: 1.1 }); this.list.push({ m: mat4(x, y, z), w: r, h: r * 0.86, d: r, ball: true }); }
  build(root: THREE.Group) {
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), cells = new Map<string, number[]>(), n = new THREE.Vector3(), p = new THREE.Vector3(), C = 16;
    for (const c of this.list) {
      const q = new THREE.Matrix3().setFromMatrix4(c.m), area = c.ball ? 4 * Math.PI * c.w * c.w * 0.8 : c.w * c.d + 2 * c.h * (c.w + c.d), k = Math.round(area * 330);
      for (let i = 0; i < k; i++) {
        if (c.ball) { const u = rnd() * 1.75 - 0.75, a = rnd() * 6.283, r = Math.sqrt(1 - u * u); n.set(Math.cos(a) * r, u, Math.sin(a) * r); p.set(n.x * c.w, n.y * c.h, n.z * c.d); }
        else { const t = rnd() * area, top = c.w * c.d, side = 2 * c.h * c.d; if (t < top) { n.set(0, 1, 0); p.set((rnd() - 0.5) * c.w * 0.95, c.h / 2, (rnd() - 0.5) * c.d); } else if (t < top + side) { const e = rnd() < 0.5 ? -1 : 1; n.set(e, 0, 0); p.set(e * c.w / 2, (rnd() - 0.5) * c.h, (rnd() - 0.5) * c.d); p.x *= p.y > c.h * 0.3 ? 0.96 : 1; } else { const e = rnd() < 0.5 ? -1 : 1; n.set(0, 0, e); p.set((rnd() - 0.5) * c.w, (rnd() - 0.5) * c.h, e * c.d / 2); } if (p.y > c.h * 0.40 && n.y === 0) n.y = 0.7; }
        n.normalize(); p.applyMatrix4(c.m); n.applyMatrix3(q); const key = Math.floor(p.x / C) + ',' + Math.floor(p.z / C); let l = cells.get(key); if (!l) cells.set(key, (l = [])); l.push(p.x, p.y, p.z, n.x, n.y, n.z);
      }
    }
    const tex = T.leaves('hedge', ['#2e5a24', '#3b6c2c', '#24481c', '#4a7a34', '#1d3a16'], 'small', 1.4).map, mat = std({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8, color: 0xffffff, snow: 0.9 }), prev = (mat as any).onBeforeCompile;
    (mat as any).onBeforeCompile = (sh: any, r: any) => { prev(sh, r); Object.assign(sh.uniforms, { uLeafSun: leafSun, uSnow: leafSnow }); sh.vertexShader = 'attribute vec3 face; varying vec3 vFace; varying float vTone;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vFace = face; float hh = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 43758.5); vTone = (1.45 + 0.85 * hh * hh + 0.16 * sin(instanceMatrix[3].x * 1.7) * sin(instanceMatrix[3].z * 1.9)) * mix(0.80, 1.16, smoothstep(0.2, 0.9, face.y)); /* the fresh growth on top is lighter than the sides */ transformed *= 1.0 - smoothstep(34.0, 46.0, distance(instanceMatrix[3].xyz, cameraPosition));`);
      // snow lies on the clipped top in one blanket with gaps, a little of it caught lower down; never sprig by sprig
      sh.fragmentShader = sh.fragmentShader.replace('float snowAmt = snowCover();', 'float lie = snowNoise(vSnowP.xz * 1.3) * 0.45 + snowNoise(vSnowP.xz * 5.2) * 0.35 + snowNoise(vSnowP.xz * 17.0 + vSnowP.y * 9.0) * 0.20; float snowAmt = uSnow * uSnowMask * smoothstep(0.30, 0.50, lie + (vFace.y - 0.80) * 0.62);');
      sh.fragmentShader = 'uniform vec3 uLeafSun; varying vec3 vFace; varying float vTone;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTone * vec3(0.90 + 0.10 * vTone, 1.0, 0.80); { vec2 tz = vec2(textureSize(map, 0)), dx = dFdx(vMapUv) * tz, dy = dFdy(vMapUv) * tz; diffuseColor.a *= 1.0 + 0.22 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); }').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.40 + 0.15 * (clamp(dot(normalize(vFace), uLeafSun) + (vTone - 2.0) * 0.45, -1.0, 1.0) + 1.0);'); };
    (mat as any).customProgramCacheKey = () => '|snow|hedge';
    const card = new THREE.PlaneGeometry(0.11, 0.11); // small, many and shallow: from a few steps away a clipped hedge is one even, close skin
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), sc = new THREE.Vector3(), R = new THREE.Quaternion(), t = new THREE.Vector3();
    for (const [key, l] of cells) {
      const c = l.length / 6, g = card.clone(), mesh = new THREE.InstancedMesh(g, mat, c), face = new Float32Array(c * 3);
      for (let i = 0; i < c; i++) { n.set(l[i * 6 + 3], l[i * 6 + 4], l[i * 6 + 5]); t.copy(n).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5).multiplyScalar(0.62)).normalize(); Q.setFromUnitVectors(Z, t).multiply(R.setFromAxisAngle(Z, rnd() * 6.283)); p.set(l[i * 6], l[i * 6 + 1], l[i * 6 + 2]).addScaledVector(n, rnd() * rnd() * 0.03 - 0.008 + 0.008 * uneven(l[i * 6], l[i * 6 + 1], l[i * 6 + 2])); mesh.setMatrixAt(i, M.compose(p, Q, sc.setScalar(0.65 + rnd() * 0.5))); face.set([n.x, n.y, n.z], i * 3); }
      g.setAttribute('face', new THREE.InstancedBufferAttribute(face, 3)); mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'grass'; mesh.computeBoundingSphere(); const [i, j] = key.split(',').map(Number); this.chunks.push({ mesh, at: new THREE.Vector3((i + 0.5) * C, 0, (j + 0.5) * C) }); mesh.visible = false; root.add(mesh);
    }
  }
  update(cam: THREE.Vector3) { for (const c of this.chunks) c.mesh.visible = c.at.distanceTo(cam) < 60; }
}

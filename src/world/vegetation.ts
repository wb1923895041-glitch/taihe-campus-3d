import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/materials';
import { T, seed, rand, rr, canvas, toTex } from '../core/textures';
import { limb } from './treeshapes';
import { NEIGHBOUR_TREES, YARD_TREES, WEST_TREES, PARK_ROW, LANE_TREES, NORTH_WILLOWS } from './layout';

/* Procedural trees (branching skeleton + leaf-cluster cards with crown normals). */

export type Season = 'summer' | 'autumn' | 'winter';
export type Species = 'camphor' | 'cedar' | 'metasequoia' | 'ginkgo' | 'osmanthus' | 'plane' | 'wintersweet' | 'willow' | 'palm' | 'pine';

export const PALETTES: Record<Species, Record<Season, string[] | null>> = {
  camphor: { summer: ['#2f5a24', '#3d6b2a', '#4f7d33', '#24461c', '#5c8a3a'], autumn: ['#3a5f26', '#4a6c2c', '#6b7a34', '#2c4b1f', '#8a6a2e'], winter: ['#34502a', '#40592e', '#2a4322', '#4d6634'] },
  cedar: { summer: ['#456548', '#567a54', '#365440', '#6a8f66'], autumn: ['#456548', '#567a54', '#365440', '#6a8f66'], winter: ['#3a5446', '#46624f', '#2c4538'] },
  metasequoia: { summer: ['#4f7a2e', '#5f8c36', '#3f6a26', '#6f9a3e'], autumn: ['#a0521e', '#b8662a', '#8a4416', '#c47a3a'], winter: null },
  ginkgo: { summer: ['#5a8a2a', '#6f9a34', '#4a7a22', '#82aa44'], autumn: ['#e2b324', '#f0c43a', '#d4a01a', '#f6d65a', '#c88f14'], winter: null },
  osmanthus: { summer: ['#24461e', '#2f5426', '#1d3a18', '#3a6230'], autumn: ['#24461e', '#2f5426', '#e8c66a', '#3a6230'], winter: ['#22401c', '#2c4f24', '#1b3616'] },
  plane: { summer: ['#4a7a2c', '#5d8c36', '#3c6a24', '#6c9a40'], autumn: ['#b08a3a', '#c49a44', '#8a6a2a', '#d4aa54', '#9a5a24'], winter: null },
  wintersweet: { summer: ['#4a7030', '#5a8038', '#3a6026'], autumn: ['#8a8a3a', '#a08a3a', '#6a7030'], winter: ['#f2c84a', '#e8b832', '#f6d870', '#d8a82a'] },
  willow: { summer: ['#526b2c'], autumn: ['#8e9040'], winter: ['#7c7c54'] },
  palm: { summer: ['#3e6a26'], autumn: ['#3e6a26'], winter: ['#3e6a26'] },
  pine: { summer: ['#2c4a2a', '#36583a', '#24402a', '#406a44'], autumn: ['#2c4a2a', '#36583a', '#24402a', '#406a44'], winter: ['#2a4428', '#34523a', '#22382a'] },
};
export { limb };
const SHAPE: Record<Species, 'broad' | 'needle' | 'fan' | 'small'> = { camphor: 'small', cedar: 'needle', metasequoia: 'needle', ginkgo: 'fan', osmanthus: 'small', plane: 'broad', wintersweet: 'small', willow: 'small', palm: 'broad', pine: 'needle' };
const BARK: Record<Species, 'dark' | 'light' | 'red'> = { camphor: 'dark', cedar: 'dark', metasequoia: 'red', ginkgo: 'light', osmanthus: 'dark', plane: 'light', wintersweet: 'dark', willow: 'dark', palm: 'light', pine: 'red' };

const up = new THREE.Vector3(0, 1, 0);

/** A cluster of 3 crossed cards around p, normals bent outward from crown centre. */
function cluster(out: THREE.BufferGeometry[], p: THREE.Vector3, size: number, crown: THREE.Vector3, flat = 0) {
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(size, size);
    const e = new THREE.Euler(
      flat > 0 ? -Math.PI / 2 + rr(-0.5, 0.5) * (1 - flat) : rand() * Math.PI,
      rand() * Math.PI * 2,
      flat > 0 ? rr(-0.3, 0.3) : rand() * Math.PI,
    );
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
    g.translate(p.x, p.y, p.z);
    const pos = g.attributes.position, nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const n = new THREE.Vector3(pos.getX(i) - crown.x, (pos.getY(i) - crown.y) * 1.3 + 0.6, pos.getZ(i) - crown.z).normalize();
      if (flat > 0) n.lerp(up, flat * 0.6).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    out.push(g);
  }
}

export function buildTree(sp: Species, s: number) {
  seed(s * 7919 + sp.length * 131);
  const wood: THREE.BufferGeometry[] = [], leaf: THREE.BufferGeometry[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  if (sp === 'willow') {
    // short stout trunk, arching scaffold limbs, curtains of hanging strands
    const H = rr(6.5, 8.5);
    const lean = V(rr(-0.6, 0.6), 0, rr(-0.6, 0.6));
    const top = V(lean.x, rr(2.4, 3.0), lean.z);
    limb(wood, V(0, -0.3, 0), top, 0.34, 0.26, 8);
    const crown = V(lean.x, H * 0.6, lean.z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rr(-0.3, 0.3);
      const reach = rr(1.6, 2.4); // limbs stay inside the strand dome
      const mid = top.clone().add(V(Math.cos(a) * reach * 0.45, rr(1.4, 2.0), Math.sin(a) * reach * 0.45));
      const end = top.clone().add(V(Math.cos(a) * reach, H - top.y - rr(1.4, 2.2), Math.sin(a) * reach));
      limb(wood, top, mid, 0.18, 0.11, 6); limb(wood, mid, end, 0.11, 0.03, 5);
    }
    // dome of drooping strand cards facing outward, bending out then falling
    const R0 = rr(3.6, 4.6);
    for (let i = 0; i < 78; i++) {
      const th = rand() * Math.PI * 2, ph = Math.acos(rr(0.05, 1)) ;
      const rr0 = R0 * Math.sin(ph) * rr(0.75, 1.05);
      const p = V(lean.x + Math.cos(th) * rr0, top.y + 1.2 + (H - top.y - 1.2) * Math.cos(ph) * rr(0.85, 1.05), lean.z + Math.sin(th) * rr0);
      const bottom = rr(0.9, 2.6) + (1 - Math.sin(ph)) * 1.5;
      const L = Math.max(1.6, p.y - bottom);
      const g = new THREE.PlaneGeometry(rr(0.8, 1.15), L, 1, 5);
      const pos = g.attributes.position;
      for (let q = 0; q < pos.count; q++) {
        const t = (L / 2 - pos.getY(q)) / L; // 0 top → 1 bottom
        pos.setY(q, -t * L);
        pos.setZ(q, 0.55 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) * (0.6 + Math.sin(ph) * 0.6));
      }
      g.rotateY(Math.PI / 2 - th + rr(-0.35, 0.35));
      g.translate(p.x, p.y, p.z);
      const nor = new Float32Array(pos.count * 3);
      for (let q = 0; q < pos.count; q++) {
        const n = V(pos.getX(q) - crown.x, (pos.getY(q) - crown.y) * 0.6 + 0.8, pos.getZ(q) - crown.z).normalize();
        nor[q * 3] = n.x; nor[q * 3 + 1] = n.y; nor[q * 3 + 2] = n.z;
      }
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      leaf.push(g);
    }
  } else if (sp === 'palm') {
    const H = rr(3.2, 4.6);
    const pts: THREE.Vector3[] = [];
    const bend = rr(-0.5, 0.5);
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(V(bend * t * t, H * t, bend * 0.4 * t * t)); }
    for (let i = 0; i < 6; i++) limb(wood, pts[i], pts[i + 1], 0.26 - i * 0.015, 0.25 - (i + 1) * 0.015, 10);
    const tip = pts[6];
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + rr(-0.2, 0.2), L = rr(2.4, 3.2), up = rr(-0.1, 0.6);
      const g = new THREE.PlaneGeometry(L, 1.0, 8, 1);
      const pos = g.attributes.position;
      for (let q = 0; q < pos.count; q++) {
        const x = pos.getX(q) + L / 2;  // 0..L
        pos.setXYZ(q, x, up * x - 0.32 * x * x / L * 1.6, pos.getY(q) * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, x / L + 0.05))));
      }
      g.computeVertexNormals();
      g.rotateY(-a); g.translate(tip.x, tip.y, tip.z);
      const nor = g.attributes.normal;
      for (let q = 0; q < nor.count; q++) { const n = V(nor.getX(q), Math.abs(nor.getY(q)) + 0.5, nor.getZ(q)).normalize(); nor.setXYZ(q, n.x, n.y, n.z); }
      leaf.push(g);
    }
  } else if (sp === 'pine') {
    // 罗汉松/黑松 style: leaning trunk with flat cloud-pads
    const H = rr(4, 6);
    const top = V(rr(-0.8, 0.8), H, rr(-0.8, 0.8));
    limb(wood, V(0, -0.3, 0), top, 0.22, 0.08, 7);
    const crown = V(top.x, H * 0.7, top.z);
    for (let i = 0; i < 7; i++) {
      const y = H * (0.35 + i * 0.1), a = i * 2.3;
      const r = (1 - i / 8) * rr(1.4, 2.0);
      const c = V(top.x * y / H + Math.cos(a) * r, y, top.z * y / H + Math.sin(a) * r);
      limb(wood, V(top.x * y / H, y, top.z * y / H), c, 0.06, 0.02, 4);
      for (let k = 0; k < 5; k++) cluster(leaf, c.clone().add(V(rr(-0.7, 0.7), rr(-0.1, 0.2), rr(-0.7, 0.7))), rr(1.0, 1.5), crown, 0.9);
    }
  } else if (sp === 'cedar' || sp === 'metasequoia') {
    const H = sp === 'cedar' ? rr(13, 17) : rr(18, 24);
    const R0 = sp === 'cedar' ? 0.32 : 0.3;
    limb(wood, V(0, -0.3, 0), V(rr(-0.2, 0.2), H, rr(-0.2, 0.2)), R0, 0.03, 8);
    const crown = V(0, H * 0.45, 0);
    const tiers = sp === 'cedar' ? 26 : 34;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const y = H * (sp === 'cedar' ? 0.12 + t * 0.86 : 0.22 + t * 0.76);
      const reach = (sp === 'cedar' ? 5.6 : 3.2) * Math.pow(1 - t, sp === 'cedar' ? 1.05 : 0.9) + 0.4;
      const nb = sp === 'cedar' ? 5 : 4;
      for (let k = 0; k < nb; k++) {
        const a = (k / nb) * Math.PI * 2 + i * 2.1 + rr(-0.3, 0.3);
        const droop = sp === 'cedar' ? -reach * 0.28 : reach * 0.15;
        const end = V(Math.cos(a) * reach, y + droop, Math.sin(a) * reach);
        limb(wood, V(0, y, 0), end, 0.06 * (1 - t) + 0.02, 0.012, 4);
        const nC = sp === 'cedar' ? 4 : 2;
        for (let c = 1; c <= nC; c++) {
          const f = c / nC;
          const p = V(end.x * f, y + droop * f * f + rr(-0.15, 0.15), end.z * f);
          cluster(leaf, p, sp === 'cedar' ? rr(1.05, 1.5) * (0.6 + 0.4 * (1 - t)) : rr(1.4, 2.0), crown, sp === 'cedar' ? 0.85 : 0.3);
        }
      }
    }
    cluster(leaf, V(0, H, 0), 1.2, crown, 0);
  } else {
    // broadleaf: trunk → scaffold limbs → twigs, clusters at twig ends
    const cfg = {
      camphor: { H: rr(9, 12), split: rr(2.2, 3.2), spread: 5.2, n: 5, r0: 0.38, cl: 2.8, nc: 26 },
      ginkgo: { H: rr(11, 15), split: rr(3, 4), spread: 3.6, n: 6, r0: 0.3, cl: 2.4, nc: 22 },
      plane: { H: rr(11, 14), split: rr(3, 3.8), spread: 5.0, n: 5, r0: 0.34, cl: 2.8, nc: 24 },
      osmanthus: { H: rr(3.8, 5), split: rr(0.8, 1.2), spread: 2.0, n: 5, r0: 0.14, cl: 1.6, nc: 16 },
      wintersweet: { H: rr(2.8, 3.6), split: rr(0.3, 0.6), spread: 1.8, n: 6, r0: 0.08, cl: 1.2, nc: 14 },
    }[sp as 'camphor']!;
    const base = V(0, cfg.split, 0);
    limb(wood, V(0, -0.3, 0), base, cfg.r0, cfg.r0 * 0.8, 8);
    const crown = V(0, cfg.split + (cfg.H - cfg.split) * 0.55, 0);
    const tips: THREE.Vector3[] = [];
    for (let i = 0; i < cfg.n; i++) {
      const a = (i / cfg.n) * Math.PI * 2 + rr(-0.4, 0.4);
      const tilt = sp === 'ginkgo' ? rr(0.25, 0.45) : rr(0.45, 0.8);
      const len = (cfg.H - cfg.split) * rr(0.55, 0.75);
      const mid = base.clone().add(V(Math.cos(a) * Math.sin(tilt) * len * 0.55, Math.cos(tilt) * len * 0.55, Math.sin(a) * Math.sin(tilt) * len * 0.55));
      limb(wood, base, mid, cfg.r0 * 0.6, cfg.r0 * 0.35, 6);
      for (let j = 0; j < 3; j++) {
        const a2 = a + rr(-0.9, 0.9), t2 = tilt + rr(-0.3, 0.4);
        const l2 = len * rr(0.45, 0.7);
        const end = mid.clone().add(V(Math.cos(a2) * Math.sin(t2) * l2, Math.cos(t2) * l2 * 0.8, Math.sin(a2) * Math.sin(t2) * l2));
        limb(wood, mid, end, cfg.r0 * 0.3, cfg.r0 * 0.08, 5);
        tips.push(end, mid.clone().lerp(end, 0.55));
      }
    }
    // fill crown volume with clusters (ellipsoid shell biased to outside)
    const rx = cfg.spread, ry2 = (cfg.H - cfg.split) * 0.5;
    for (let i = 0; i < cfg.nc; i++) {
      const p = tips[i % tips.length].clone();
      p.x += rr(-0.8, 0.8); p.y += rr(-0.5, 0.8); p.z += rr(-0.8, 0.8);
      cluster(leaf, p, cfg.cl * rr(0.85, 1.25), crown, 0);
    }
    for (let i = 0; i < cfg.nc; i++) {
      const th = rand() * Math.PI * 2, ph = Math.acos(rr(-0.4, 1));
      const r = Math.cbrt(rr(0.55, 1));
      const p = V(Math.sin(ph) * Math.cos(th) * rx * r, crown.y + Math.cos(ph) * ry2 * r, Math.sin(ph) * Math.sin(th) * rx * r);
      cluster(leaf, p, cfg.cl * rr(0.8, 1.2), crown, 0);
    }
  }
  const w = mergeGeometries(wood.map(g => g.index ? g.toNonIndexed() : g));
  const l = mergeGeometries(leaf);
  return { wood: w, leaf: l };
}


/** The trees the pictures were drawn from. They are never shown: they only tell which part of a picture a tree covers. */
export class GhostTrees {
  group = new THREE.Group();
  private leafMeshes: { sp: Species; mesh: THREE.InstancedMesh }[] = [];
  private leafMats = new Map<string, THREE.MeshStandardMaterial>();
  season: Season = 'autumn';

  constructor(placements: Placement[]) {
    this.group.name = 'trees';
    const bySp = new Map<string, Placement[]>();
    for (const p of placements) {
      const v = Math.floor(Math.abs(Math.sin(p.x * 12.9 + p.z * 78.2)) * 3);
      const key = p.sp + ':' + v;
      if (!bySp.has(key)) bySp.set(key, []);
      bySp.get(key)!.push(p);
    }
    const barkMats = new Map<string, THREE.Material>();
    for (const [key, list] of bySp) {
      const [sp, v] = key.split(':') as [Species, string];
      const geo = buildTree(sp, +v + 1);
      const bk = BARK[sp];
      if (!barkMats.has(bk)) { const t = T.bark(bk); barkMats.set(bk, std({ map: t.map, normalMap: t.normal, roughness: 0.95 })); barkMats.get(bk)!.name = 'bark_' + bk; }
      const wood = new THREE.InstancedMesh(geo.wood, barkMats.get(bk)!, list.length);
      const leaf = new THREE.InstancedMesh(geo.leaf, this.leafMat(sp, this.season), list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
      const col = new THREE.Color();
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.r ?? Math.abs(Math.sin(p.x * 3.1 + p.z * 1.7)) * Math.PI * 2);
        sc.setScalar(p.s);
        m.compose(ps.set(p.x, 0, p.z), q, sc);
        wood.setMatrixAt(i, m); leaf.setMatrixAt(i, m);
        const tint = 0.86 + Math.abs(Math.sin(p.x * 0.7 + p.z * 1.3)) * 0.26;
        leaf.setColorAt(i, col.setRGB(tint, tint * (0.96 + Math.sin(p.z) * 0.04), tint * 0.95));
      });
      for (const mesh of [wood, leaf]) { mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); this.group.add(mesh); }
      this.leafMeshes.push({ sp, mesh: leaf });
    }
  }

  private leafMat(sp: Species, season: Season) {
    const key = sp + season;
    let m = this.leafMats.get(key);
    if (!m) {
      const pal = PALETTES[sp][season] ?? PALETTES[sp].summer!;
      const tex = sp === 'willow' ? T.willow(season).map : sp === 'palm' ? T.frond().map : T.leaves(key, pal, SHAPE[sp], sp === 'wintersweet' && season === 'winter' ? 0.55 : 1).map;
      m = std({ map: tex, alphaTest: sp === 'willow' ? 0.35 : 0.42, side: THREE.DoubleSide, roughness: 0.92, metalness: 0, envMapIntensity: 0.8, snow: 0.75 });
      m.color.setScalar(sp === 'willow' ? 1.0 : 1.18);
      // gentle wind sway in the vertex shader
      const prev = (m as any).onBeforeCompile;
      (m as any).onBeforeCompile = (sh: any, r: any) => {
        prev(sh, r);
        sh.uniforms.uWind = windUniform;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;').replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wph = position.x * 0.35 + position.z * 0.27;
          #ifdef USE_INSTANCING
            wph += instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.07;
          #endif
          float sway = ${sp === 'willow' ? '0.32' : '0.06'};
          transformed.x += sin(uWind * 1.3 + wph) * sway * max(position.y, 0.0) * 0.1;
          transformed.z += cos(uWind * 1.1 + wph * 1.3) * 0.05 * max(position.y, 0.0) * 0.1;`,
        );
        // sunlight filtering through thin leaves
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, 0.55) * directionalLights[0].color * (0.16 + 0.3 * pow(max(dot(geometryViewDir, -directionalLights[0].direction), 0.0), 3.0)) * RECIPROCAL_PI;
        #endif`).replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.5; // marks leaves for the relighting');
      };
      (m as any).customProgramCacheKey = () => '|snow|wind' + (sp === 'willow' ? 'w' : '');
      m.name = 'leaf_' + sp;
      this.leafMats.set(key, m);
    }
    return m;
  }

  setSeason(season: Season) {
    this.season = season;
    for (const { sp, mesh } of this.leafMeshes) {
      const pal = PALETTES[sp][season];
      mesh.visible = pal !== null;
      if (pal) mesh.material = this.leafMat(sp, season);
    }
  }
}
export const windUniform = { value: 0 };

/** Hedge material: leaf texture flattened onto dark green, tiled per metre. */
export function hedgeMaterial() {
  const leaves = T.leaves('hedge', ['#2e5a24', '#3b6c2c', '#24481c', '#4a7a34', '#1d3a16'], 'small', 1.4).map.image as HTMLCanvasElement;
  const { c, g } = canvas(256);
  g.fillStyle = '#1c3214'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9; i++) g.drawImage(leaves, (i % 3) * 85 - 40, Math.floor(i / 3) * 85 - 40, 170, 170);
  const t = toTex(c);
  return std({ map: t, roughness: 0.9, color: 0xdddddd, snow: 0.95 });
}

/* ---------------------------- placement ---------------------------- */

export type Placement = { sp: Species; x: number; z: number; s: number; r?: number; /** stands in a yard of the town: from afar a plainer shape will do */ yard?: boolean; /** 0…1, young yellow-green leaves */ fresh?: number };
type Rect = [number, number, number, number];

/**
 * Planting from the satellite canopy and drone footage. Coordinates are survey metres
 * (sx east, sy south), converted to world here. `avoid` are world-space rects.
 */
export function campusTreePlacements(avoid: Rect[], shore: { x: number; y: number }[], O: { ox: number; oy: number }): Placement[] {
  const P: Placement[] = [];
  seed(4242);
  const blocked = (x: number, z: number, pad: number) => avoid.some(([x0, z0, x1, z1]) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad);
  const add = (sp: Species, sx: number, sy: number, s = rr(0.85, 1.15)) => {
    const x = sx - O.ox, z = sy - O.oy;
    const pad = sp === 'osmanthus' || sp === 'wintersweet' || sp === 'pine' || sp === 'palm' ? 0.8 : sp === 'willow' ? 1.2 : 2.2;
    if (!blocked(x, z, pad)) P.push({ sp, x, z, s });
  };
  const addW = (sp: Species, x: number, z: number, s = rr(0.85, 1.15)) => { if (!blocked(x, z, 1)) P.push({ sp, x, z, s }); };
  const row = (sp: Species, x0: number, y0: number, x1: number, y1: number, step: number, jit = 0.5) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.floor(len / step));
    for (let i = 0; i <= n; i++) { const t = i / n; add(sp, x0 + (x1 - x0) * t + rr(-jit, jit), y0 + (y1 - y0) * t + rr(-jit, jit)); }
  };
  const scatter = (sps: Species[], x0: number, y0: number, x1: number, y1: number, n: number) => {
    for (let i = 0; i < n; i++) add(sps[i % sps.length], rr(x0, x1), rr(y0, y1));
  };
  // willows ring the lake
  // (drone film 2025: along the west and south banks they are young and hang only some 7 m high, those by the park stand closer and reach 10 m)
  shore.forEach((p, i) => { const x = p.x + O.ox, y = p.y + O.oy, north = x >= 112 && y < 305; if (i % 5 !== 2) { const s = rr(0.9, 1.2); addW('willow', p.x, p.y, s * (north ? 0.92 : x > 146 ? 0.65 : 0.52)); } else if (north || x < 112) addW('willow', p.x, p.y, north ? 0.9 : 0.5); });
  // park between 综合楼 and the fountain: dense camphor canopy with cedars, palms and osmanthus
  { const n = P.length; scatter(['camphor', 'camphor', 'cedar', 'osmanthus'], 150, 274, 199, 290, 34); for (const p of P.slice(n)) if (p.x + O.ox > 181) p.s *= p.sp === 'osmanthus' ? 0.75 : 0.5; } // near the way they stay low: the photograph looks over them at the third storey
  scatter(['camphor', 'cedar', 'osmanthus', 'palm'], 160, 288, 194, 308, 18);
  scatter(['camphor', 'osmanthus', 'ginkgo'], 108, 278, 148, 284, 9);
  // garden between the west drive and the lake: cedars, cloud pines, osmanthus; palms round the flower bed
  for (let k = 0; k < 5; k++) add('palm', 97 + k * 3.4, 318 - Math.abs(k - 2) * 1.5, rr(0.85, 1.05));
  scatter(['pine', 'osmanthus', 'cedar', 'camphor', 'pine'], 96, 288, 112, 316, 14);
  { const n = P.length; scatter(['cedar', 'osmanthus', 'pine', 'camphor'], 96, 328, 112, 362, 16); P.length = n; } // drawn and thrown away, so that everything planted after it stays where it was
  for (const [sp, x, y, s] of WEST_TREES) P.push({ sp, x: x - O.ox, z: y - O.oy, s });
  for (const [sp, x, y, s] of PARK_ROW) P.push({ sp, x: x - O.ox, z: y - O.oy, s });
  // knoll between the bridge, the fountain and the plaza
  scatter(['camphor', 'cedar', 'osmanthus', 'ginkgo'], 168, 318, 202, 337, 18);
  // field east of the lake, strip beside 科技楼
  row('camphor', 199, 346, 199, 363, 8, 0.3);
  row('osmanthus', 215, 282, 215, 324, 6, 0.3);
  // north lane, east of 花戏楼
  row('camphor', 326, 251, 372, 251, 8, 0.5);
  for (const [x, y, s, fresh] of LANE_TREES) P.push({ sp: 'camphor', x: x - O.ox, z: y - O.oy, s, fresh });
  for (const [x, y, s] of NORTH_WILLOWS) P.push({ sp: 'willow', x: x - O.ox, z: y - O.oy, s });
  // courtyards of the new block (footprint is conservative, so planted directly)
  for (const [x, y] of [[262, 384], [272, 392], [262, 398], [316, 388], [326, 396], [314, 402]] as [number, number][]) P.push({ sp: x % 4 < 2 ? 'osmanthus' : 'ginkgo', x: x - O.ox, z: y - O.oy, s: rr(0.8, 1) });
  // west wall line along 国泰路, south road
  row('camphor', 42, 268, 42, 308, 8, 0.3);
  row('camphor', 42, 367, 42, 396, 8, 0.3);
  for (const [x, y] of YARD_TREES) P.push({ sp: 'camphor', x: x - O.ox, z: y - O.oy, s: rr(0.5, 0.62) }); // along the south yard's wall (the yard is kept clear, so planted directly)
  for (const [x, y] of NEIGHBOUR_TREES) P.push({ sp: 'camphor', x: x - O.ox, z: y - O.oy, s: rr(0.55, 0.8) });
  // green strip south of the sports ground
  scatter(['camphor', 'plane', 'camphor'], 268, 158, 392, 165, 22);
  return P;
}

export function cityTreePlacements(O: { ox: number; oy: number }): Placement[] {
  const P: Placement[] = [];
  seed(99);
  const t = (sx: number, sy: number) => P.push({ sp: 'plane', x: sx - O.ox + rr(-0.3, 0.3), z: sy - O.oy + rr(-0.3, 0.3), s: rr(0.85, 1.15) });
  // 国泰路: both kerbs + median
  for (let y = -300; y <= 760; y += 8) { const gate = y > 296 && y < 378; if (!gate) { t(27, y); t(1, y); if ((y / 8) % 2 === 0) t(14, y); } else if (y === 356 || y === 300) t(1, y); } // opposite the gate they stand wide apart, so that the shops can be seen
  // 观音堂街 (east street) and its southward bend
  for (let y = -300; y <= 326; y += 8) { const ex = y < 60 ? 410 + (60 - y) * 0.0065 : y < 200 ? 410 - (y - 60) * 0.0286 : 406 - (y - 200) * 0.045; if (y < 230) t(ex - 6, y); if ((y < 240 || y > 276) && (y < 150 || ((y + 300) / 8) % 2 === 0)) t(ex + 6, y); }
  // north lane, cross street at sy≈152, lane west of the sports ground
  for (let x = 34; x <= 148; x += 9) t(x, 164.5);
  for (let y = -300; y <= 150; y += 9) { t(151, y); t(161, y); }
  return P;
}

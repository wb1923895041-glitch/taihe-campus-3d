import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { MeshBVH, MeshBVHUniformStruct, FloatVertexAttributeTexture, SAH, BVHShaderGLSL as B } from 'three-mesh-bvh'; // MIT, github.com/gkjohnson/three-mesh-bvh
import { GRID, SUN_SCALE } from '../core/bounce';

/** Development only: sends rays from every grid point through the whole model and stores what light comes back. */
export async function bakeLight(R: THREE.WebGLRenderer, scene: THREE.Scene, sunAt: (h: number) => THREE.Vector3, samples = 1024) {
  const t0 = performance.now(), { x0, y0, z0, s, nx, ny, nz, hours } = GRID, n = nx * ny * nz;
  // 1. the model as one list of triangles with a plain colour each
  const pos: number[] = [], col: number[] = [], avg = new Map<THREE.Texture, THREE.Color>(), names: Record<string, number> = {};
  const mean = (t: THREE.Texture) => { let c = avg.get(t); if (c) return c; c = new THREE.Color(0.5, 0.5, 0.5);
    try { const k = document.createElement('canvas'); k.width = k.height = 16; const g = k.getContext('2d')!; g.drawImage(t.image as any, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let r = 0, q = 0, b = 0, m = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; q += d[i + 1]; b += d[i + 2]; m++; } if (m) c.setRGB(r / m / 255, q / m / 255, b / m / 255, THREE.SRGBColorSpace); } catch { /* keep grey */ }
    avg.set(t, c); return c; };
  const M = new THREE.Matrix4(), I = new THREE.Matrix4(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], X1 = x0 + nx * s, Z1 = z0 + nz * s;
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; let top = ''; for (let p: THREE.Object3D | null = m; p; p = p.parent) { if (!p.visible) return; top += '|' + p.name; }
    if (/grass|trees|jets|water|glow|sky|snow|moon|flag|city-far/i.test(top)) return;
    const g = m.geometry, P = g.attributes.position, ix = g.index, mats = Array.isArray(m.material) ? m.material : [m.material], groups = g.groups.length && Array.isArray(m.material) ? g.groups : [{ start: 0, count: ix ? ix.count : P.count, materialIndex: 0 }];
    for (let k = 0; k < ((m as any).isInstancedMesh ? (m as any).count : 1); k++) {
      M.copy(m.matrixWorld); if ((m as any).isInstancedMesh) { (m as any).getMatrixAt(k, I); M.multiply(I); }
      for (const gr of groups) {
        const mt = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial; if (!mt || (mt.transparent && mt.opacity < 0.6) || mt.blending === THREE.AdditiveBlending) continue;
        const c = (mt.color ?? new THREE.Color(0.3, 0.3, 0.3)).clone(); if (mt.map) c.multiply(mean(mt.map)); const f = (x: number) => THREE.MathUtils.clamp(x, 0.03, 0.72);
        for (let i = gr.start; i < Math.min(gr.start + gr.count, ix ? ix.count : P.count); i += 3) {
          for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, ix ? ix.getX(i + j) : i + j).applyMatrix4(M);
          if (Math.max(v[0].x, v[1].x, v[2].x) < x0 - 90 || Math.min(v[0].x, v[1].x, v[2].x) > X1 + 90 || Math.max(v[0].z, v[1].z, v[2].z) < z0 - 90 || Math.min(v[0].z, v[1].z, v[2].z) > Z1 + 90) continue;
          if (Math.min(v[0].y, v[1].y, v[2].y) > 400) continue; // the sky box is no ceiling
          for (let j = 0; j < 3; j++) { pos.push(v[j].x, v[j].y, v[j].z); col.push(f(c.r), f(c.g), f(c.b)); }
          names[top.split('|').slice(-3)[0]] = (names[top.split('|').slice(-3)[0]] ?? 0) + 1;
        }
      }
    }
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); const color = new THREE.BufferAttribute(new Float32Array(col), 3);
  const bvh = new MeshBVH(geo, { strategy: SAH, maxLeafSize: 3 } as any), U = new MeshBVHUniformStruct(); U.updateFrom(bvh);
  const cTex = new FloatVertexAttributeTexture(); cTex.updateFrom(color); const built = performance.now() - t0;
  // 2. grid points laid out in a flat picture, 4 x 4 storeys
  const W = nx * 4, H = nz * 4, gl = R.getContext(); gl.getExtension('EXT_float_blend');
  const make = () => new THREE.WebGLRenderTarget(W, H, { count: 4, type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { bvh: { value: U }, cols: { value: cTex }, sun: { value: new THREE.Vector3() }, frame: { value: 0 } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; precision highp int; precision highp isampler2D; precision highp usampler2D;
      ${B.common_functions}\n${B.bvh_struct_definitions}\n${B.bvh_ray_functions}
      layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3; uniform BVH bvh; uniform sampler2D cols; uniform vec3 sun; uniform uint frame; uvec3 st;
      vec3 rnd(){ st = st * 1664525u + 1013904223u; st.x += st.y * st.z; st.y += st.z * st.x; st.z += st.x * st.y; st ^= st >> 16u; st.x += st.y * st.z; st.y += st.z * st.x; st.z += st.x * st.y; return vec3(st) / 4294967296.0; }
      vec3 ball(vec2 r){ float z = r.x * 2.0 - 1.0, a = r.y * 6.2831853, q = sqrt(max(0.0, 1.0 - z * z)); return vec3(q * cos(a), z, q * sin(a)); }
      bool trace(vec3 o, vec3 d, out vec3 p, out vec3 nn, out vec3 al, out float side){ uvec4 f = uvec4(0u); vec3 fn = vec3(0.0), bc = vec3(0.0); float dist = 0.0; side = 1.0; bool h = bvhIntersectFirstHit(bvh, o, d, f, fn, bc, side, dist); p = o + d * dist; nn = dot(fn, d) > 0.0 ? -fn : fn; al = h ? textureSampleBarycoord(cols, bc, f.xyz).rgb : vec3(0.0); return h; }
      void main(){
        ivec2 q = ivec2(gl_FragCoord.xy); ivec3 c = ivec3(q.x % ${nx}, (q.y / ${nz}) * 4 + q.x / ${nx}, q.y % ${nz}); st = uvec3(q, frame * 7919u + 13u); rnd(); rnd();
        vec3 o = vec3(${x0}.0, ${y0}, ${z0}.0) + (vec3(c) + vec3(0.0)) * ${s}.0, d = ball(rnd().xy), p, n, a, p2, n2, a2; float sd, s2; o0 = o1 = o2 = o3 = vec4(0.0);
        if (!trace(o, d, p, n, a, sd)) { if (d.y > 0.0) o0 = vec4(1.0, d); else { o1.rgb = vec3(0.2); o2.rgb = vec3(0.2) * max(sun.y, 0.0); o3.xyz = d * 0.2 * max(sun.y, 0.0); } return; }
        p += n * 0.03; vec3 e = normalize(n + ball(rnd().xy) * 0.999), back; vec3 sunny = vec3(0.0); float nl = dot(n, sun);
        if (nl > 0.0 && sun.y > 0.0 && !trace(p, sun, p2, n2, a2, s2)) sunny += a * nl;
        if (trace(p, e, p2, n2, a2, s2)) { back = a * a2 * 0.3; float m = dot(n2, sun); vec3 p3, n3, a3; float s3; if (m > 0.0 && sun.y > 0.0 && !trace(p2 + n2 * 0.03, sun, p3, n3, a3, s3)) sunny += a * a2 * m; } else back = a * (e.y > 0.0 ? 1.0 : 0.2);
        o1.rgb = back; o2.rgb = sunny; o3.xyz = d * dot(sunny, vec3(0.2126, 0.7152, 0.0722));
      }` });
  const quad = new FullScreenQuad(mat), was = R.getRenderTarget(), ac = R.autoClear, out = new Uint8Array(n * (8 + 8 * hours.length)), read = (rt: THREE.WebGLRenderTarget, i: number) => { const b = new Float32Array(W * H * 4); (R as any).readRenderTargetPixels(rt, 0, 0, W, H, b, undefined, i); return b; };
  const cell = (x: number, y: number, z: number) => ((Math.floor(y / 4) * nz + z) * W + (y % 4) * nx + x) * 4;
  let bad: Uint8Array | null = null, inside = 0;
  const fill = (a: Float32Array) => { // points inside walls borrow from their neighbours, so no darkness leaks out
    const ok = Uint8Array.from(bad!, x => 1 - x);
    for (let it = 0; it < 5; it++) { const add: number[] = []; for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (z * ny + y) * nx + x; if (ok[i]) continue; let c = 0; const t = [0, 0, 0, 0];
      for (let dz = -1; dz < 2; dz++) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, Z = z + dz; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const j = (Z * ny + Y) * nx + X; if (!ok[j]) continue; const w = 1 / (Math.abs(dx) + Math.abs(dy) * 1.5 + Math.abs(dz)); c += w; for (let q = 0; q < 4; q++) t[q] += a[j * 4 + q] * w; }
      if (c) { for (let q = 0; q < 4; q++) a[i * 4 + q] = t[q] / c; add.push(i); } } for (const i of add) ok[i] = 1; }
  };
  const grid = (b: Float32Array) => { const a = new Float32Array(n * 4); for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = ((z * ny + y) * nx + x) * 4, c = cell(x, y, z); for (let q = 0; q < 4; q++) a[i + q] = b[c + q] / samples; } return a; };
  const put = (at: number, a: Float32Array, f: (v: number, q: number, i: number) => number) => { for (let i = 0; i < n * 4; i++) out[at + i] = Math.round(THREE.MathUtils.clamp(f(a[i], i % 4, i), 0, 1) * 255); };
  const root = (x: number) => Math.sqrt(Math.max(x, 0) / SUN_SCALE);
  for (let h = 0; h < hours.length; h++) {
    const rt = make(); mat.uniforms.sun.value.copy(sunAt(hours[h])); R.autoClear = false; const cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(); R.setClearColor(0, 0); R.setRenderTarget(rt); R.clear(); R.setClearColor(cc, ca);
    for (let i = 0; i < samples; i++) { mat.uniforms.frame.value = i + h * samples; R.setRenderTarget(rt); quad.render(R); if (i % 16 === 15) { gl.finish(); R.setRenderTarget(was); await new Promise(r => setTimeout(r, 0)); } }
    if (!h) { const back = grid(read(rt, 1)); bad = new Uint8Array(n); const sky = grid(read(rt, 0)); for (let i = 0; i < n; i++) if (sky[i * 4] < 0.004) { bad[i] = 1; inside++; } /* no way out to the sky: inside a wall or a closed room */ fill(sky); fill(back); put(0, sky, (v, q) => q ? v + 0.5 : v); put(n * 4, back, (v, q) => q === 3 ? 1 : root(v)); }
    const sun = grid(read(rt, 2)), dir = grid(read(rt, 3)); fill(sun); fill(dir); const L = (i: number) => { const j = i - i % 4; return Math.max(1e-4, sun[j] * 0.2126 + sun[j + 1] * 0.7152 + sun[j + 2] * 0.0722); };
    put(n * 8 + h * n * 8, sun, (v, q) => q === 3 ? 1 : root(v)); put(n * 12 + h * n * 8, dir, (v, q, i) => q === 3 ? 1 : v / L(i) * 0.5 + 0.5); rt.dispose();
  }
  R.setRenderTarget(was); R.autoClear = ac; U.dispose(); cTex.dispose(); geo.dispose();
  await fetch('/__save?name=light.bin', { method: 'POST', body: out });
  return { triangles: pos.length / 9, built: Math.round(built), total: Math.round(performance.now() - t0), points: n, inside, bytes: out.length, names };
}

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { MeshBVH, MeshBVHUniformStruct, FloatVertexAttributeTexture, SAH, BVHShaderGLSL as B } from 'three-mesh-bvh';
import { RGRID, ROOM_SCALE } from '../core/roomlight';

/** Development only: path-traces the teaching storey (five bounces) into the grid that src/core/roomlight.ts reads. */
export async function bakeRoom(R: THREE.WebGLRenderer, group: THREE.Object3D, sunAt: (h: number) => THREE.Vector3, samples = 3072) {
  const t0 = performance.now(), { x0, y0, z0, s, nx, ny, nz, hours } = RGRID, n = nx * ny * nz, pos: number[] = [], col: number[] = [];
  const avg = new Map<THREE.Texture, THREE.Color>(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const mean = (t: THREE.Texture) => { let c = avg.get(t); if (c) return c; const k = document.createElement('canvas'); k.width = k.height = 16; const g = k.getContext('2d')!; g.drawImage(t.image as any, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let r = 0, q = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; q += d[i + 1]; b += d[i + 2]; } c = new THREE.Color().setRGB(r / 65280, q / 65280, b / 65280, THREE.SRGBColorSpace); avg.set(t, c); return c; };
  group.updateMatrixWorld(true);
  group.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; const mt = m.material as THREE.MeshStandardMaterial, name = mt.name.replace(/\.\d+$/, '');
    if (/^(chalk(_.)?|slogan_red|screen_hi|screen_acc|star_yellow|window_glass)$/.test(name) || (mt.transparent && mt.opacity < 0.6)) return;
    const c = (mt.color ?? new THREE.Color(0.5, 0.5, 0.5)).clone(); if (mt.map) c.multiply(mean(mt.map)); const f = (x: number) => THREE.MathUtils.clamp(x, 0.02, 0.82), lamp = name === 'lamp' ? 10 : 0;
    const P = m.geometry.attributes.position, ix = m.geometry.index;
    for (let i = 0; i < (ix ? ix.count : P.count); i += 3) { for (let j = 0; j < 3; j++) { v[j].fromBufferAttribute(P, ix ? ix.getX(i + j) : i + j).applyMatrix4(m.matrixWorld); pos.push(v[j].x, v[j].y, v[j].z); col.push(f(c.r) + lamp, f(c.g) + lamp, f(c.b) + lamp); } }
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  const bvh = new MeshBVH(geo, { strategy: SAH, maxLeafSize: 3 } as any), U = new MeshBVHUniformStruct(); U.updateFrom(bvh); const cTex = new FloatVertexAttributeTexture(); cTex.updateFrom(new THREE.BufferAttribute(new Float32Array(col), 3));
  const across = 4, W = nx * across, H = nz * Math.ceil(ny / across), gl = R.getContext(); gl.getExtension('EXT_float_blend');
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { bvh: { value: U }, cols: { value: cTex }, sun: { value: new THREE.Vector3() }, frame: { value: 0 }, sunOnly: { value: false } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; precision highp int; precision highp isampler2D; precision highp usampler2D;
      ${B.common_functions}\n${B.bvh_struct_definitions}\n${B.bvh_ray_functions}
      layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3; uniform BVH bvh; uniform sampler2D cols; uniform vec3 sun; uniform uint frame; uniform bool sunOnly; uvec3 st;
      vec3 rnd(){ st = st * 1664525u + 1013904223u; st.x += st.y * st.z; st.y += st.z * st.x; st.z += st.x * st.y; st ^= st >> 16u; st.x += st.y * st.z; st.y += st.z * st.x; st.z += st.x * st.y; return vec3(st) / 4294967296.0; }
      vec3 ball(vec2 r){ float z = r.x * 2.0 - 1.0, a = r.y * 6.2831853, q = sqrt(max(0.0, 1.0 - z * z)); return vec3(q * cos(a), z, q * sin(a)); }
      bool trace(vec3 o, vec3 d, out vec3 p, out vec3 nn, out vec3 al){ uvec4 f = uvec4(0u); vec3 fn = vec3(0.0), bc = vec3(0.0); float dist = 0.0, side = 1.0; bool h = bvhIntersectFirstHit(bvh, o, d, f, fn, bc, side, dist); p = o + d * dist; nn = dot(fn, d) > 0.0 ? -fn : fn; al = h ? textureSampleBarycoord(cols, bc, f.xyz).rgb : vec3(0.0); return h; }
      float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
      void main(){
        ivec2 q = ivec2(gl_FragCoord.xy); ivec3 c = ivec3(q.x % ${nx}, (q.y / ${nz}) * ${across} + q.x / ${nx}, q.y % ${nz}); st = uvec3(q, frame * 7919u + 13u); rnd(); rnd(); o0 = o1 = o2 = o3 = vec4(0.0);
        vec3 o = vec3(${x0}, ${y0}, ${z0}) + (vec3(c) + (rnd() - 0.5) * 0.6) * ${s}, first = ball(rnd().xy), d = first, thr = vec3(1.0), day = vec3(0.0), lamp = vec3(0.0), sunny = vec3(0.0), p, nn, a, p2, n2, a2;
        for (int i = 0; i < 6; i++) {
          if (!trace(o, d, p, nn, a)) { day += thr * (d.y > 0.3 ? vec3(1.0) : d.y > 0.0 ? vec3(0.42, 0.41, 0.40) : vec3(0.22, 0.21, 0.19)); break; }
          if (a.r > 5.0) { lamp += thr; break; }
          thr *= a; o = p + nn * 0.004; if (sunOnly && dot(nn, sun) > 0.0 && !trace(o, sun, p2, n2, a2)) sunny += thr * dot(nn, sun);
          d = normalize(nn + ball(rnd().xy) * 0.999);
        }
        if (sunOnly) { o0 = vec4(sunny, 1.0); o1 = vec4(first * lum(sunny), 1.0); } else { o0 = vec4(day, 1.0); o1 = vec4(first * lum(day), 1.0); o2 = vec4(lamp, 1.0); o3 = vec4(first * lum(lamp), 1.0); }
      }` });
  const quad = new FullScreenQuad(mat), was = R.getRenderTarget(), ac = R.autoClear, out = new Uint8Array(n * 3 * (4 + 2 * hours.length)), stats: Record<string, number> = {};
  let bad: Uint8Array | null = null;
  const run = async (sun: THREE.Vector3 | null, seed: number, count: number, at: number[], scales: number[]) => {
    const rt = new THREE.WebGLRenderTarget(W, H, { count: 4, type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    mat.uniforms.sunOnly.value = !!sun; if (sun) mat.uniforms.sun.value.copy(sun); R.autoClear = false; const cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(); R.setClearColor(0, 0); R.setRenderTarget(rt); R.clear(); R.setClearColor(cc, ca);
    if (!sun || sun.y > 0) for (let i = 0; i < count; i++) { mat.uniforms.frame.value = i + seed * 100000; R.setRenderTarget(rt); quad.render(R); if (i % 8 === 7) { gl.finish(); R.setRenderTarget(was); await new Promise(r => setTimeout(r, 0)); } }
    const get = (k: number) => { const b = new Float32Array(W * H * 4), a = new Float32Array(n * 3); (R as any).readRenderTargetPixels(rt, 0, 0, W, H, b, undefined, k); for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const c = ((Math.floor(y / across) * nz + z) * W + (y % across) * nx + x) * 4, i = ((z * ny + y) * nx + x) * 3; for (let q = 0; q < 3; q++) a[i + q] = b[c + q] / count; } return a; };
    for (let k = 0; k < at.length; k++) {
      const c = get(k * 2), d = get(k * 2 + 1); if (!bad) { bad = new Uint8Array(n); const l = get(2); for (let i = 0; i < n; i++) if (c[i * 3 + 1] + l[i * 3 + 1] * 0.2 < 0.0012) bad[i] = 1; }
      const ok = Uint8Array.from(bad, x => 1 - x);
      for (let it = 0; it < 4; it++) { const add: number[] = []; for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (z * ny + y) * nx + x; if (ok[i]) continue; let w = 0; const t = [0, 0, 0, 0, 0, 0]; for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = x + dx, Y = y + dy, Z = z + dz; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const j = (Z * ny + Y) * nx + X; if (!ok[j]) continue; w++; for (let q = 0; q < 3; q++) { t[q] += c[j * 3 + q]; t[q + 3] += d[j * 3 + q]; } } if (w) { for (let q = 0; q < 3; q++) { c[i * 3 + q] = t[q] / w; d[i * 3 + q] = t[q + 3] / w; } add.push(i); } } for (const i of add) ok[i] = 1; }
      let mx = 0, sum = 0;
      for (let i = 0; i < n; i++) { const l = Math.max(1e-6, c[i * 3] * 0.2126 + c[i * 3 + 1] * 0.7152 + c[i * 3 + 2] * 0.0722); mx = Math.max(mx, l); sum += l; for (let q = 0; q < 3; q++) { out[(at[k] + i) * 3 + q] = Math.round(255 * Math.sqrt(Math.min(1, c[i * 3 + q] / scales[k]))); out[(at[k] + n + i) * 3 + q] = Math.round(THREE.MathUtils.clamp(d[i * 3 + q] / l, -1, 1) * 127.5 + 127.5); } }
      stats[seed + ':' + k] = +mx.toFixed(3); stats[seed + ':' + k + ' mean'] = +(sum / n).toFixed(4);
    }
    rt.dispose();
  };
  await run(null, 0, samples, [0, n * 2], [ROOM_SCALE.day, ROOM_SCALE.lamp]);
  for (let h = 0; h < hours.length; h++) await run(sunAt(hours[h]), h + 1, samples >> 1, [n * 4 + h * n * 2], [ROOM_SCALE.sun]);
  R.setRenderTarget(was); R.autoClear = ac; U.dispose(); cTex.dispose(); geo.dispose();
  await fetch('/__save?name=room.bin', { method: 'POST', body: out });
  return { triangles: pos.length / 9, seconds: Math.round((performance.now() - t0) / 1000), points: n, bad: bad!.reduce((a: number, b) => a + b, 0), stats };
}

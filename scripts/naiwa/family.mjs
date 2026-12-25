// The rest of the 奶家 family (奶蛋, 奶鼠 …): the light versions of “奶蛙 3D 模型库” by sheepbooy (CC BY-NC 4.0, https://github.com/sheepbooy/naiwa-models) → public/naifamily.js
//   node scripts/naiwa/family.mjs path/to/naiwa-models/models/preview
// Changes to the original: two simpler versions for looking from further away, numbers stored more coarsely, the map of gloss is left out.
// The colour pictures are taken over byte for byte. The figures do not move by themselves; src/world/naifamily.ts bends them.
import fs from 'node:fs'; import path from 'node:path'; import { MeshoptEncoder as E, MeshoptSimplifier as S } from 'meshoptimizer';
const WHO = { little: '03', egg: '04', mouse: '05', bean: '06', dog: '07', pink: '08', hen: '09', cat: '10', rabbit: '13', fish: '14', tea: '15', bottle: '16' }, MID = 7000, FAR = 1500;
/** triangles in the order that packs best, points keep their numbers */
const tidy = l => { const o = Uint32Array.from(l), [to] = E.reorderMesh(o, true, true), back = []; to.forEach((n, i) => { if (n !== 0xffffffff) back[n] = i; }); return o.map(n => back[n]); };
await E.ready; await S.ready; const dir = process.argv[2], names = fs.readdirSync(dir), out = {}, b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
for (const [key, no] of Object.entries(WHO)) {
  const f = fs.readFileSync(path.join(dir, names.find(n => n.startsWith(no) && n.endsWith('.glb')))), jn = f.readUInt32LE(12), J = JSON.parse(f.subarray(20, 20 + jn).toString()), bin = f.subarray(28 + jn), P = J.meshes[0].primitives[0];
  const view = i => { const v = J.bufferViews[i], at = v.byteOffset ?? 0; return bin.subarray(at, at + v.byteLength); };
  const read = (i, T) => { const a = J.accessors[i], b = view(a.bufferView), at = a.byteOffset ?? 0, k = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]; if (a.componentType !== (T === Float32Array ? 5126 : 5123) || J.bufferViews[a.bufferView].byteStride) throw new Error('stored in another way'); return new T(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + a.count * k * T.BYTES_PER_ELEMENT)); };
  const pos = read(P.attributes.POSITION, Float32Array), nor = read(P.attributes.NORMAL, Float32Array), uv = read(P.attributes.TEXCOORD_0, Float32Array), full = Uint32Array.from(read(P.indices, Uint16Array)), nv = pos.length / 3;
  if (uv.some(v => v < 0 || v > 1)) throw new Error('picture repeats');
  const at = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { at.set(nor.subarray(i * 3, i * 3 + 3), i * 5); at.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  const cut = (ix, n) => S.simplifyWithAttributes(ix, pos, 3, at, 5, [0.4, 0.4, 0.4, 1, 1], null, n * 3, 0.05)[0], mid = cut(full, MID), far = cut(mid, FAR), ix = Uint32Array.from([full, mid, far].flatMap(l => [...tidy(l)]));
  const [to, used] = E.reorderMesh(ix, false, true), top = pos.reduce((m, v) => Math.max(m, Math.abs(v)), 0), buf = new ArrayBuffer(used * 16), p = new Int16Array(buf), n8 = new Int8Array(buf), t = new Uint16Array(buf);
  for (let i = 0; i < nv; i++) { const o = to[i]; if (o === 0xffffffff) continue; for (let c = 0; c < 3; c++) { p[o * 8 + c] = Math.round(pos[i * 3 + c] / top * 32767); n8[o * 16 + 8 + c] = Math.round(nor[i * 3 + c] * 127); } t[o * 8 + 6] = Math.round(uv[i * 2] * 65535); t[o * 8 + 7] = Math.round(uv[i * 2 + 1] * 65535); }
  const pic = J.images[J.textures[J.materials[P.material].pbrMetallicRoughness.baseColorTexture.index].source]; if (pic.mimeType !== 'image/jpeg') throw new Error('not a jpeg');
  out[key] = { top, nv: used, v: b64(E.encodeVertexBuffer(new Uint8Array(buf), used, 16)), levels: [full.length, mid.length, far.length], i: b64(E.encodeIndexBuffer(new Uint8Array(Uint16Array.from(ix).buffer), ix.length, 2)), pic: b64(view(pic.bufferView)) };
  console.log(key, used, 'points', out[key].levels.map(l => l / 3).join(' / '), 'triangles', (JSON.stringify(out[key]).length / 1e3).toFixed(0), 'KB');
}
fs.writeFileSync('public/naifamily.js', 'window.__NAIFAMILY=' + JSON.stringify(out));

// Packs an interiors.glb (default blender/export/interiors.glb) into public/interior.js (gzip + base64 in a classic script),
// so the viewer can load it from file:// with a plain <script> tag. Geometry is rearranged first, without losing a bit
// (unpackGlb() in src/world/interior.ts undoes it): neighbouring numbers are alike, so their differences pack to a third.
import fs from 'node:fs';
import zlib from 'node:zlib';
const glb = fs.readFileSync(process.argv[2] ?? 'blender/export/interiors.glb');
function pack(b) {
  const jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl).toString()), base = 28 + jl, SIZE = { 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, ITEMS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const views = J.bufferViews.map((v, i) => ({ at: base + (v.byteOffset ?? 0), len: v.byteLength, a: J.accessors.filter(a => a.bufferView === i), stride: v.byteStride })).sort((a, b) => a.at - b.at);
  const list = [], parts = []; let at = 0; const plain = to => { if (to > at) { list.push([at, to - at, 0, 0]); parts.push(b.subarray(at, to)); at = to; } };
  for (const v of views) {
    const a = v.a[0], w = a && SIZE[a.componentType], q = a && ITEMS[a.type]; if (v.a.length !== 1 || !w || !q || (v.stride && v.stride !== w * q) || v.at % w || v.at < at) continue;
    plain(v.at); const n = Math.floor(v.len / (w * q)), o = Buffer.alloc(n * q * w);
    for (let c = 0; c < q; c++) for (let i = 0, last = 0; i < n; i++) {
      const p = v.at + (i * q + c) * w, x = w === 2 ? b.readUInt16LE(p) : b.readInt32LE(p), s = w === 2 ? (x - last) << 16 >> 16 : (x - last) | 0, z = ((s << 1) ^ (s >> 31)) >>> 0; last = x;
      for (let k = 0; k < w; k++) o[(c * w + k) * n + i] = z >>> (8 * k);
    }
    list.push([v.at, n, q, w]); parts.push(o); at = v.at + o.length;
  }
  plain(b.length); let t = JSON.stringify(list); const head = Buffer.alloc(8), text = Buffer.from(t); head.writeUInt32LE(b.length, 0); head.writeUInt32LE(text.length, 4); return Buffer.concat([head, text, ...parts]);
}
const gz = zlib.gzipSync(pack(glb), { level: 9 });
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/interior.js', `window.__TAIHE_INTERIOR=${JSON.stringify(gz.toString('base64'))};\n`);
console.log('glb', glb.length, 'gz', gz.length, '->', fs.statSync('public/interior.js').size);

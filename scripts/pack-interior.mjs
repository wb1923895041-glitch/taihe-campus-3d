// Packs blender/export/interiors.glb into public/interior.js (gzip + base64 in a classic script),
// so the viewer can load it from file:// with a plain <script> tag.
import fs from 'node:fs';
import zlib from 'node:zlib';
const glb = fs.readFileSync('blender/export/interiors.glb');
const gz = zlib.gzipSync(glb, { level: 9 });
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/interior.js', `window.__TAIHE_INTERIOR=${JSON.stringify(gz.toString('base64'))};\n`);
console.log('glb', glb.length, 'gz', gz.length, '->', fs.statSync('public/interior.js').size);

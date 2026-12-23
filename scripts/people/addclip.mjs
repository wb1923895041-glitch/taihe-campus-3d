// Brings single motions into the finished public/people.js without building everybody anew: node scripts/people/addclip.mjs run
import fs from 'node:fs'; import { readFbx, THREE } from './fbx.mjs';
const SRC = 'assets_src/rocketbox/', FILE = 'public/people.js', text = fs.readFileSync(FILE, 'utf8'), result = JSON.parse(text.slice(text.indexOf('=') + 1).trim().replace(/;$/, ''));
const all = result.bones, parents = result.parents, want = process.argv.slice(2), clean = n => n.replace(/[^A-Za-z0-9_]/g, '_'), b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const CLIPS = Object.fromEntries(Object.entries(eval('({' + fs.readFileSync('scripts/people/build.mjs', 'utf8').match(/const CLIPS = \{([\s\S]*?)\};/)[1] + '})')).filter(([k]) => want.includes(k)));
// motions: rotations of all bones and the path of the root, at even steps, made to run round without a jump
for (const sex of ['m', 'f']) for (const [id, [file, most, fps]] of Object.entries(CLIPS)) {
  const path = `${SRC}an/${sex}_${file}.fbx`; if (!fs.existsSync(path)) { console.log('missing', path); continue; }
  const g = readFbx(path), clip = g.animations[0], mix = new THREE.AnimationMixer(g); mix.clipAction(clip).play(); const nodes = all.map(b => { let r; g.traverse(o => { if (!r && clean(o.name) === b) r = o; }); return r; }); if (nodes.some(x => !x)) { console.log('bones missing in', file, all.filter((_, i) => !nodes[i])); continue; }
  const walk = /walk|run/.test(id), T = clip.duration, blend = walk ? 0 : 1.2, len = walk ? T : Math.min(most, T - blend), N = Math.round(len * fps), Q = [], P = [];
  const at = t => { mix.setTime(Math.min(t, T - 1e-4)); g.updateMatrixWorld(true); const m = new THREE.Matrix4(), a = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), r = nodes.map((b, i) => { (parents[i] < 0 ? m.copy(b.matrixWorld) : m.copy(nodes[parents[i]].matrixWorld).invert().multiply(b.matrixWorld)).decompose(a, q, s); if (i === 0) r0 = a.clone(); return q.clone(); }); return [r, r0]; }; let r0;
  const start = at(0)[1], end = at(T - 1e-4)[1], drift = walk ? end.clone().sub(start).setY(0) : new THREE.Vector3(); let mean = new THREE.Vector3();
  for (let k = 0; k < N; k++) { const t = k / N * len; let [q, p] = at(t); p.addScaledVector(drift, -t / T); if (blend && t > len - blend) { const [q2, p2] = at(0), w = THREE.MathUtils.smoothstep(t, len - blend, len); q = q.map((x, i) => x.slerp(q2[i], w)); p.lerp(p2, w); } mean.add(p); Q.push(q); P.push(p); }
  mean.multiplyScalar(1 / N); if (walk) P.forEach(p => { p.x -= mean.x; p.z -= mean.z; });
  const q16 = new Int16Array(N * all.length * 4), p32 = new Float32Array(N * 3); Q.forEach((r, k) => r.forEach((q, i) => { q16.set([q.x, q.y, q.z, q.w].map(v => Math.round(v * 32767)), (k * all.length + i) * 4); })); P.forEach((p, k) => p32.set(p.toArray(), k * 3));
  (result.clips[sex] ??= {})[id] = { n: N, len, speed: drift.length() / T / 100, dir: Math.atan2(drift.x, drift.z), q: b64(q16), p: b64(p32) }; console.log(sex, id, 'frames', N, 'T', T.toFixed(2), 'speed', (drift.length() / T / 100).toFixed(2), 'dir', Math.atan2(drift.x, drift.z).toFixed(2), 'root', P[0].toArray().map(x => x.toFixed(1)).join(' '));
}
fs.writeFileSync(FILE, 'window.__PEOPLE=' + JSON.stringify(result) + ';'); console.log((fs.statSync(FILE).size / 1e6).toFixed(1), 'MB');

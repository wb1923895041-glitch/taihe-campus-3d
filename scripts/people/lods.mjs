// Second step after anime.py: three grades of detail for every figure, packed into public/people.js
import fs from 'node:fs'; import { MeshoptSimplifier as S } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
const dir = process.argv[2], D = JSON.parse(fs.readFileSync(dir + '/figures.json', 'utf8')); await S.ready;
const raw = (s, T) => { const b = Buffer.from(s, 'base64'); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }, b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const BACK = 3.5, HAIR = 3, GLASS = 4, EYE = 5, DECAL = 6, MORPH = 55;
// triangles for clothes, hands, skin, hair, glasses, eyes, decals: close by, across a room, further off (share, or a number for hair)
const GRADES = [{ 1: 0.7, 3: 3900 }, { 0: 0.42, 1: 0.12, 2: 0.32, 3: 1700, 3.5: 0.5, 4: 0, 5: 0.3, 6: 0.4 }, { 0: 0.16, 1: 0.03, 2: 0.14, 3: 560, 3.5: 0.2, 4: 0, 5: 0.16, 6: 0.14 }]; // BACK: the cap of hair at the nape, the only hair with soft edges
for (const b of D.bodies) {
  const R = Object.fromEntries(Object.entries(b.raw).map(([k, v]) => [k, raw(v, Float32Array)])), f = raw(b.f, Uint32Array), nv = R.k.length, by = {};
  for (let i = 0; i < f.length; i += 3) (by[R.k[f[i]] === HAIR && R.t[f[i]] ? BACK : R.k[f[i]]] ??= []).push(f[i], f[i + 1], f[i + 2]);
  const attr = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { attr.set(R.n.subarray(i * 3, i * 3 + 3), i * 5); attr.set(R.u.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  const lods = GRADES.map((g, L) => { const solid = [], soft = []; for (const [k, tri] of Object.entries(by)) {
    const want = g[k] === undefined ? tri.length : g[k] > 1 ? g[k] * 3 : Math.floor(tri.length / 3 * g[k]) * 3, src = Uint32Array.from(tri); let r = src;
    if (!want) continue; if (want < tri.length) { r = S.simplifyWithAttributes(src, R.p, 3, attr, 5, +k === HAIR ? [0.05, 0.05, 0.05, 1.2, 0.5] : [0.15, 0.15, 0.15, 0.4, 0.4], null, want, L === 2 ? 0.4 : 0.12, +k === HAIR ? [] : ['LockBorder'])[0]; if (r.length > want * 1.35 && +k !== EYE && +k !== DECAL) { const q = S.simplify(src, R.p, 3, want, L === 2 ? 0.5 : 0.15)[0]; if (q.length < r.length) r = q; } }
    (+k === BACK || +k === DECAL ? soft : solid).push(...r); } return { solid, soft }; });
  // glasses sit at the end, behind what can be seen through
  const id = new Map(), take = i => { if (!id.has(i)) id.set(i, id.size); return id.get(i); }, F = lods.map(l => ({ f: Uint16Array.from([...l.solid, ...l.soft].map(take)), at: l.solid.length, n: l.soft.length }));
  const order = [...id.keys()], n = order.length, p = new Int16Array(n * 3), nk = new Int8Array(n * 4), u = new Uint16Array(n * 2), bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4), m = [0, 1, 2].map(() => new Int8Array(n * 4));
  order.forEach((i, o) => { for (let k = 0; k < 3; k++) { p[o * 3 + k] = Math.round(R.p[i * 3 + k] * 160); nk[o * 4 + k] = Math.round(R.n[i * 3 + k] * 127); for (let s = 0; s < 3; s++) m[s][o * 4 + k] = Math.max(-127, Math.min(127, Math.round(R.d[i * 9 + s * 3 + k] * MORPH))); }
    nk[o * 4 + 3] = R.k[i] * 20; m[0][o * 4 + 3] = Math.round(R.g[i] * 127); m[1][o * 4 + 3] = Math.round(R.s[i] * 127); for (let k = 0; k < 2; k++) u[o * 2 + k] = Math.round(Math.min(1, Math.max(0, R.u[i * 2 + k])) * 65535);
    let left = 255; const w = [0, 1, 2, 3].map(k => [R.bi[i * 4 + k], R.bw[i * 4 + k]]).sort((a, b) => b[1] - a[1]); w.forEach(([j, x], k) => { const q = k === 3 ? 0 : Math.min(left, Math.round(x * 255)); bi[o * 4 + k] = j; bw[o * 4 + k] = q; left -= q; }); bw[o * 4] += left; });
  delete b.raw; delete b.f; Object.assign(b, { nv: n, p: b64(p), n: b64(nk), u: b64(u), bi: b64(bi), bw: b64(bw), m: m.map(b64), lods: F.map(l => ({ f: b64(l.f), at: l.at, n: l.n })) }); console.log(b.name, n, F.map(l => l.f.length / 3 + ' (hair ' + l.n / 3 + ')').join(' | '));
}
const s = 'window.__PEOPLE=' + JSON.stringify(D) + ';'; fs.writeFileSync('public/people.js', s); console.log((s.length / 1e6).toFixed(2), 'MB');

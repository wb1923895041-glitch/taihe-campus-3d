// Microsoft Rocketbox avatars (MIT) → compact people for the site. Every person = the skeleton and head of one avatar, dressed in
// the clothes of another, which are fitted to that skeleton bone by bone. node scripts/people/build.mjs, then textures.py
import fs from 'node:fs'; import { readFbx, THREE } from './fbx.mjs';
const SRC = 'assets_src/rocketbox/', OUT = 'assets_src/rocketbox/out/'; fs.mkdirSync(OUT, { recursive: true });
// name, hair and skull, clothes, girth of the clothes, gender, faces laid into that head: [avatar, share]. All avatars lay their heads out alike in uv space
// and the grown-ups share the places of the eyes, so that a face can be carried from one to another (its picture: textures.py; 'own': only the shape changes)
const PEOPLE = [
  ['boy_a', 'Male_Child_01', 'Male_Adult_10', 0.93, 'm', [['Business_Male_02', 0.62]]], ['boy_b', 'Male_Adult_01', 'Male_Adult_10', 0.93, 'm', [['Male_Adult_09', 0.7], ['Male_Child_01', 0.3]]],
  ['girl_a', 'Sports_Female_02', 'Male_Adult_10', 0.88, 'f', [['Male_Child_01', 0.45]], 'own'], ['girl_b', 'Female_Adult_03', 'Male_Adult_10', 0.88, 'f', [['Medical_Female_01', 0.35], ['Male_Child_01', 0.35]], 'own'], ['girl_c', 'Female_Adult_12', 'Male_Adult_10', 0.88, 'f', [['Medical_Female_01', 1]]],
  ['teacher_m', 'Business_Male_02', 'Business_Male_02', 1, 'm'], ['teacher_f', 'Business_Female_03', 'Business_Female_03', 1, 'f']];
const CLIPS = { walk: ['walk_neutral', 0, 40], walk2: ['walk_neutral_01', 0, 40], run: ['run_neutral', 0, 40], idle: ['idle_neutral_01', 11, 15], idle2: ['idle_breathe_01', 9, 15], talk: ['gestic_talk_neutral_01', 12, 15], talk2: ['gestic_talk_relaxed_01', 12, 15], listen: ['gestic_listen_neutral_01', 11, 15], listen2: ['gestic_listen_relaxed_01', 11, 15],
  sit: ['sit_table_idle_neutral_01', 13, 15], sit2: ['sit_table_idle_neutral_02', 12, 15], think: ['sit_table_gestic_thoughtful', 8, 15], sit3: ['sit_table_breathe_01', 9, 15], look: ['sit_table_idle_look_around', 7, 15], chair: ['sit_chair_idle_neutral_01', 10, 15], teach: ['gestic_presentation_left_01', 10, 15] };
const cache = new Map(), load = n => { if (!cache.has(n)) { const g = readFbx(`${SRC}av/${n}__${n}.fbx`); g.traverse(o => { o.name = o.name.replace(/^Bip02/, 'Bip01'); }); g.updateMatrixWorld(true); let mesh; g.traverse(o => { if (o.isSkinnedMesh && (!mesh || o.geometry.attributes.position.count > mesh.geometry.attributes.position.count)) mesh = o; }); mesh.skeleton.pose(); g.updateMatrixWorld(true); cache.set(n, { g, mesh }); } return cache.get(n); };
const FACE = /Eye|Jaw|Mouth|Tongue|Lip|Masseter|Caninus|lip|Cheek|Eyebrow|Nose/; const clean = n => n.replace(/[^A-Za-z0-9_]/g, '_');
const all = []; load('Male_Adult_10').g.traverse(o => { if (o.isBone && !FACE.test(o.name) && !/Footsteps|Nub/.test(o.name)) all.push(clean(o.name)); }); const BI = new Map(all.map((n, i) => [n, i])); console.log(all.length, 'bones');
const parents = []; load('Male_Adult_10').g.traverse(o => { if (BI.has(clean(o.name)) && o.isBone) parents.push(BI.get(clean(o.parent.name)) ?? -1); });
const home = b => { while (b && !BI.has(clean(b.name))) b = b.parent; return b; };
const boneOf = (a, n) => { let r; a.g.traverse(o => { if (o.isBone && clean(o.name) === n) r ??= o; }); if (!r) throw new Error('no bone ' + n); return r; };
/** triangles of an avatar with given materials, in centimetres, carried over onto another skeleton */
function part(src, to, girth, want, grow = 1) {
  const m = src.mesh, g = m.geometry, mats = [m.material].flat(), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, out = [];
  const move = m.skeleton.bones.map((b, i) => { const h = home(b); const n = clean(h.name), T = boneOf(to, n), k = grow !== 1 ? grow : /Head|Neck/.test(n) ? 1 : /Finger|Hand/.test(n) ? 0.94 * (girth < 1 ? 1 : 1.064) : girth, S = new THREE.Matrix4().makeScale(grow !== 1 ? grow : girth < 1 && /Hand|Finger/.test(n) ? 0.94 : 1, k, k); return src === to && girth === 1 ? new THREE.Matrix4() : T.matrixWorld.clone().multiply(S).multiply(h.matrixWorld.clone().invert()); });
  const bone = m.skeleton.bones.map(b => BI.get(clean(home(b).name))), name = m.skeleton.bones.map(b => clean(home(b).name)), v = new THREE.Vector3(), q = new THREE.Vector3(), nn = new THREE.Vector3(), nq = new THREE.Vector3(), base = m.matrixWorld.clone();
  const groups = g.groups.length ? g.groups : [{ start: 0, count: P.count, materialIndex: 0 }], ix = g.index;
  for (const gr of groups) { const kind = want(mats[gr.materialIndex].name); if (kind < 0) continue; for (let c = gr.start; c < gr.start + gr.count; c++) { const i = ix ? ix.getX(c) : c; v.fromBufferAttribute(P, i).applyMatrix4(base); nn.fromBufferAttribute(N, i).transformDirection(base); q.set(0, 0, 0); nq.set(0, 0, 0); const W = new Map(); let hand = 0, tot = 0;
    for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k), b = SI.getComponent(i, k); if (w <= 0) continue; tot += w; W.set(bone[b], (W.get(bone[b]) ?? 0) + w); if (/Hand|Finger/.test(name[b])) hand += w; q.addScaledVector(v.clone().applyMatrix4(move[b]), w); nq.addScaledVector(nn.clone().transformDirection(move[b]), w); }
    q.multiplyScalar(1 / tot); nq.normalize(); const e = [...W].map(([b, w]) => [b, w / tot]).sort((a, b) => b[1] - a[1]).slice(0, 4), s = e.reduce((t, x) => t + x[1], 0); out.push({ p: q.toArray(), n: nq.toArray(), u: [U.getX(i), U.getY(i)], b: e.map(x => [x[0], x[1] / s]), k: kind, src: v.toArray(), hand: hand / tot }); } }
  return out;
}
/** how much of a point of the head's picture belongs to the face: 1 inside, fading to 0 towards hair, ears and neck (u, v from the top) */
const OVAL = { boy_a: [0.5, 0.36, 0.165, 0.125, 0.165], boy_b: [0.5, 0.36, 0.165, 0.125, 0.165], girl_a: [0.5, 0.36, 0.165, 0.10, 0.165], girl_b: [0.5, 0.37, 0.15, 0.09, 0.16], girl_c: [0.5, 0.37, 0.15, 0.10, 0.15] };
const TEEN = { boy_a: 0.7, boy_b: 1.15, girl_a: 1.1, girl_b: 1.1, girl_c: 0.6 };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, oval = ([cu, cv, ru, up, down], u, v) => 1 - smooth(0.72, 1.12, Math.hypot((u - cu) / ru, (v - cv) / (v < cv ? up : down)));
const isChild = n => /Child/.test(n), GROW = 9.915 / 7.8, adult = n => isChild(n) ? 'Male_Adult_10' : n;
/** places of a head's skin on a grid over its picture */
function skinMap(tris, N = 1024) {
  const M = new Float32Array(N * N * 3).fill(NaN); for (let i = 0; i < tris.length; i += 3) { const t = tris.slice(i, i + 3); if (t[0].k !== 2) continue; const uv = t.map(v => [(v.u[0] - Math.floor(v.u[0])) * N, (1 - (v.u[1] - Math.floor(v.u[1]))) * N]), [a, b, c] = uv, d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(d) < 1e-9 || Math.max(...uv.map(q => q[1])) > 0.62 * N || uv.some(q => q[0] < 0.25 * N || q[0] > 0.75 * N)) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...uv.map(q => q[1]))) - 1); y <= Math.max(...uv.map(q => q[1])) + 1; y++) for (let x = Math.max(0, Math.floor(Math.min(...uv.map(q => q[0]))) - 1); x <= Math.max(...uv.map(q => q[0])) + 1; x++) { const w1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d, w2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d, w0 = 1 - w1 - w2, e = -1e-3; const o = (y * N + x) * 3; if (w0 < e || w1 < e || w2 < e) continue; for (let k = 0; k < 3; k++) M[o + k] = w0 * t[0].p[k] + w1 * t[1].p[k] + w2 * t[2].p[k]; } }
  return (u, v) => { const x0 = Math.round(u * N), y0 = Math.round(v * N); for (let r = 0; r < 14; r++) { let best = null, bd = 1e9; for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) { if (Math.max(Math.abs(x - x0), Math.abs(y - y0)) !== r) continue; const o = (y * N + x) * 3, d = Math.hypot(x - x0, y - y0); if (!Number.isNaN(M[o]) && d < bd) { bd = d; best = [M[o], M[o + 1], M[o + 2]]; } } if (best) return best; } return null; };
}
/** lays the faces of others into a head; hair in front of the face goes along with the skin under it */
function reface(head, K, faces, O) {
  const at = v => [v.u[0] - Math.floor(v.u[0]), 1 - (v.u[1] - Math.floor(v.u[1]))], maps = faces.map(([n, w]) => [skinMap(part(load(n), K, 1, m => /head/.test(m) ? 2 : -1, isChild(n) ? GROW : 1)), w]), moved = [];
  // how far each point of the skin has to go; neighbours go together, so that lips and lids stay closed the way they were
  const far = new Map(), want = [], id = v => v.p.map(x => x.toFixed(2)).join();
  for (const v of head) { if (v.k !== 2 || far.has(id(v))) continue; const [u, w] = at(v); if (u < 0.25 || u > 0.75 || w > 0.62) continue; const m = oval(O, u, w); let sum = [0, 0, 0], tot = 0; for (const [f, share] of maps) { const q = f(u, w); if (!q) continue; tot += share; q.forEach((x, k) => { sum[k] += (x - v.p[k]) * share; }); } const d = sum.map(x => Math.abs(x) < 4 ? x * m : 0); far.set(id(v), d); want.push([v.p, d]); }
  const even = p => { let W = 0; const d = [0, 0, 0]; for (const [q, e] of want) { const r = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (r > 6) continue; const w = Math.exp(-r / 0.9); W += w; e.forEach((x, k) => { d[k] += x * w; }); } return d.map(x => x / Math.max(W, 1e-9)); };
  for (const [key] of far) { const p = key.split(',').map(Number); far.set(key, even(p)); }
  for (const v of head) { if (v.k !== 2 || !far.has(id(v))) continue; const p0 = [...v.p], d = far.get(id(v)); v.p = p0.map((x, k) => x + d[k]); moved.push([p0, d]); }
  for (const v of head) { if (v.k !== 3) continue; let W = 0, d = [0, 0, 0]; for (const [p, q] of moved) { const r = (p[0] - v.p[0]) ** 2 + (p[1] - v.p[1]) ** 2 + (p[2] - v.p[2]) ** 2; if (r > 9) continue; const w = Math.exp(-r / 1.6); W += w; q.forEach((x, k) => { d[k] += x * w; }); } if (W > 0) { d = d.map(x => x / Math.max(W, 0.4)); if (d[2] < 0) d[2] *= 0.5; v.p = v.p.map((x, k) => x + d[k]); } }
  // the light on the new face: normals anew, joined where corners meet
  const N = new Map(), key = v => v.p.map(x => x.toFixed(3)).join(); for (let i = 0; i < head.length; i += 3) { const t = head.slice(i, i + 3); if (t[0].k !== 2) continue; const [a, b, c] = t.map(v => new THREE.Vector3(...v.p)), n = b.sub(a).cross(c.sub(a)); t.forEach(v => { const k = key(v); N.set(k, (N.get(k) ?? new THREE.Vector3()).add(n)); }); }
  for (const v of head) { if (v.k !== 2) continue; const [u, w] = at(v); if (u < 0.25 || u > 0.75 || w > 0.62) continue; const m = oval(O, u, w); if (m > 0) { const n = new THREE.Vector3(...v.n).lerp(N.get(key(v)).clone().normalize(), m).normalize(); v.n = n.toArray(); } }
}
/** the collar of the track suit stood out like two boards: it is laid closer round the neck and a little lower */
function tidyCollar(T, H) {
  const n = new THREE.Vector3().setFromMatrixPosition(boneOf(H, 'Bip01_Neck').matrixWorld), base = n.y - 1.5, C = [n.x, n.z + 1.5];
  for (const v of T) { const [x, y, z] = v.p, r = Math.hypot(x - C[0], z - C[1]); if (y < base || r > 16) continue; const t = smooth(base, base + 7, y), want = 7.4 + 0.10 * (r - 7.4); if (r > want) { const k = 1 + t * 0.8 * (want / r - 1); v.p = [C[0] + (x - C[0]) * k, y - t * Math.max(0, y - base - 3) * 0.25, C[1] + (z - C[1]) * k]; } }
}
/** a little more head for the length of the body, and the foot of the neck kept inside the collar */
function young(head, H) {
  const n = new THREE.Vector3().setFromMatrixPosition(boneOf(H, 'Bip01_Neck').matrixWorld);
  for (const v of head) { const t = smooth(n.y - 1, n.y + 8, v.p[1]), k = 1 + 0.045 * t; v.p = [v.p[0] * k, n.y + (v.p[1] - n.y) * k, n.z + (v.p[2] - n.z) * k]; if (v.k !== 2) continue; const in_ = smooth(n.y + 4.5, n.y - 1, v.p[1]) * 0.2, r = Math.hypot(v.p[0], v.p[2] - n.z - 1); if (r > 5) { const q = 1 - in_ * Math.min(1, (r - 5) / 2); v.p[0] *= q; v.p[2] = n.z + 1 + (v.p[2] - n.z - 1) * q; }
    const back = v.p[2] < n.z - 1 ? smooth(n.y + 9, n.y + 5.5, v.p[1]) : 0, r2 = Math.hypot(v.p[0], v.p[2] - n.z); if (back && r2 > 4.6) { const q = 1 + back * (4.6 / r2 - 1); v.p[0] *= q; v.p[2] = n.z + (v.p[2] - n.z) * q; } } // nor may the nape show outside the collar
}
/** the face of somebody of sixteen: shorter below the eyes, a slighter jaw and nose, larger eyes */
function teen(head, H, s) {
  const E = ['REye', 'LEye'].map(n => new THREE.Vector3().setFromMatrixPosition(boneOf(H, 'Bip01_' + n).matrixWorld)), ey = E[0].y, ez = E[0].z, cx = (E[0].x + E[1].x) / 2;
  for (const v of head) { let [x, y, z] = v.p; const front = smooth(ez - 9, ez - 3, z), down = ey - y; x -= cx;
    if (v.k === 2 || v.k === 4) { for (const e of E) { const dx = x + cx - e.x, dy = y - e.y, dz = z - e.z, d = Math.hypot(dx, dy), k = 0.11 * s * smooth(3.1, 1.5, d) * smooth(ez - 5, ez - 2.5, z); x += dx * k; y += dy * k * 1.15; z += dz * k * 0.35; } }
    if (v.k === 2) { const jaw = smooth(4, 9.5, down) * smooth(17, 11.5, down) * smooth(ez - 11, ez - 4, z); x *= 1 - 0.075 * s * jaw; const nose = smooth(3.0, 1.2, Math.abs(x)) * smooth(0.5, 2.5, down) * smooth(5.6, 4.2, down) * smooth(ez + 0.5, ez + 2.5, z); x *= 1 - 0.12 * s * nose; z -= nose * 0.28 * s;
      const lift = down > 0 ? (down < 11 ? down : 11 * smooth(17, 11, down)) : 0; y += lift * 0.065 * s * front; }
    v.p = [x + cx, y, z]; }
}
/** single locks take the light like the skull under them; their own flat sides showed as edges and dark bars */
function softLocks(head, H) { const E = new THREE.Vector3().setFromMatrixPosition(boneOf(H, 'Bip01_REye').matrixWorld), c = new THREE.Vector3(0, E.y + 1, E.z - 8), n = new THREE.Vector3(); for (const v of head) if (v.k === 3) { n.set(...v.p).sub(c).normalize(); v.n = n.toArray(); } }
/** no skin of the neck outside the collar: it is drawn in to just within the cloth, all the way round */
function tuck(head, T, H) {
  const n = new THREE.Vector3().setFromMatrixPosition(boneOf(H, 'Bip01_Neck').matrixWorld), cx = n.x, cz = n.z + 1.5, A = 24, M = new Map(), at = (x, z) => { const a = (Math.atan2(x - cx, z - cz) / Math.PI + 1) / 2 * A; return Math.floor(a) % A; };
  for (let i = 0; i < T.length; i += 3) for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [.33, .33, .34]]) { const p = [0, 1, 2].map(k => T[i].p[k] * a + T[i + 1].p[k] * b + T[i + 2].p[k] * c), r = Math.hypot(p[0] - cx, p[2] - cz); if (p[1] < n.y - 6 || r > 13 || p[2] > cz + 2) continue; const k = at(p[0], p[2]), o = M.get(k) ?? { r: 99, top: -99 }; o.r = Math.min(o.r, p[1] > n.y - 1 ? r : 99); o.top = Math.max(o.top, p[1]); M.set(k, o); }
  for (const v of head) { const row = 1 - (v.u[1] - Math.floor(v.u[1])); if (v.k !== 2 || v.p[2] > cz + 1 || row < 0.42 || row > 0.67) continue; const k = at(v.p[0], v.p[2]), near = [M.get(k), M.get((k + 1) % A), M.get((k + A - 1) % A)].filter(o => o && o.r < 90); if (!near.length) continue; const top = Math.max(...near.map(o => o.top)), lim = Math.min(...near.map(o => o.r)) - 0.9, t = smooth(top + 2.5, top - 0.3, v.p[1]), r = Math.hypot(v.p[0] - cx, v.p[2] - cz); if (r > lim && r < lim + 6 && t) { const q = 1 + t * (lim / r - 1); v.p[0] = cx + (v.p[0] - cx) * q; v.p[2] = cz + (v.p[2] - cz) * q; } }
}
/** spectacles, worn by some: a thin frame bent round the face, fastened to the head */
function glasses(to) {
  const e = ['REye', 'LEye'].map(n => new THREE.Vector3().setFromMatrixPosition(boneOf(to, 'Bip01_' + n).matrixWorld)), head = BI.get('Bip01_Head'), out = [], tube = (pts, closed, r) => { const c = new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', 0.1), g = new THREE.TubeGeometry(c, closed ? 28 : 6, r, 5, closed).toNonIndexed(); for (let i = 0; i < g.attributes.position.count; i++) out.push({ p: [0, 1, 2].map(k => g.attributes.position.getComponent(i, k)), n: [0, 1, 2].map(k => g.attributes.normal.getComponent(i, k)), u: [0, 0], b: [[head, 1]], k: 4, src: [0, 0, 0], hand: 0 }); };
  for (const [i, c] of e.entries()) { const s = i ? 1 : -1, pts = []; for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2, x = Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.62) * 2.55, y = Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), 0.62) * 1.85; pts.push(new THREE.Vector3(c.x + x + s * 0.15, c.y + y - 0.35, c.z + 1.75 - Math.pow(Math.max(0, x * s) / 2.6, 2) * 0.75)); } tube(pts, true, 0.085);
    tube([new THREE.Vector3(c.x + s * 2.65, c.y + 0.35, c.z + 1.05), new THREE.Vector3(c.x + s * 4.1, c.y + 0.35, c.z - 1.5), new THREE.Vector3(c.x + s * 4.55, c.y + 0.1, c.z - 8.6)], false, 0.09); }
  tube([new THREE.Vector3(e[0].x + 2.35, e[0].y - 0.1, e[0].z + 1.75), new THREE.Vector3((e[0].x + e[1].x) / 2, e[0].y + 0.2, e[0].z + 2.3), new THREE.Vector3(e[1].x - 2.35, e[1].y - 0.1, e[1].z + 1.75)], false, 0.08); return out;
}
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), result = { bones: all, parents, bodies: [], clips: {} };
for (const [name, headN, bodyN, girth, sex, faces, own] of PEOPLE) {
  const H = load(adult(headN)), C = load(bodyN), same = headN === bodyN, neck = new THREE.Vector3().setFromMatrixPosition(boneOf(H, 'Bip01_Neck').matrixWorld).y;
  let T = part(C, H, girth, n => /body/.test(n) ? 0 : -1); const cloth = T.length / 3;
  let head = part(load(headN), H, 1, n => /head/.test(n) ? 2 : /opacity/.test(n) ? 3 : -1, isChild(headN) ? GROW : 1); if (faces) reface(head, H, faces, OVAL[name]); if (!same) { const keep = []; for (let i = 0; i < head.length; i += 3) { const t = head.slice(i, i + 3), y = Math.max(...t.map(v => v.p[1])), b = t[0].b[0][0]; if (t[0].k === 2 ? y > neck - 3.5 + (Math.min(...t.map(v => v.p[2])) < -6 ? 6.5 : 0) : /Head|Neck|Spine2|Clav/.test(all[b]) && y > neck - 18) keep.push(...t); } head = keep; }
  if (sex === 'f' && !/teacher/.test(name)) { // thin locks that hang far down over the jacket are left out, each as a whole
    const low = neck - (name === 'girl_a' ? 0.5 : 8), up = new Map(), key = v => v.p.map(x => x.toFixed(2)).join(), root = k => { while (up.get(k) !== k) k = up.get(k); return k; }, tris = []; for (let i = 0; i < head.length; i += 3) tris.push(head.slice(i, i + 3));
    for (const t of tris) if (t[0].k === 3) { for (const v of t) if (!up.has(key(v))) up.set(key(v), key(v)); const a = root(key(t[0])); up.set(root(key(t[1])), a); up.set(root(key(t[2])), root(a)); }
    const deep = new Set(); for (const t of tris) if (t[0].k === 3) for (const v of t) if (v.p[1] < low && v.p[2] < -8) deep.add(root(key(v)));
    head = tris.filter(t => t[0].k !== 3 || (name === 'girl_a' ? !t.some(v => v.p[1] < neck + 7 && v.p[2] < -5) : !deep.has(root(key(t[0]))))).flat(); }
  if (/boy|girl/.test(name)) teen(head, H, TEEN[name]); if (!/teacher_m/.test(name)) softLocks(head, H);
  if (/boy|girl/.test(name)) { tidyCollar(T, H); young(head, H); if (name !== 'girl_b') tuck(head, T, H); }
  if (name === 'girl_c') { const k = []; for (let i = 0; i < head.length; i += 3) { const t = head.slice(i, i + 3); if (t[0].k === 2 && t.every(v => Math.hypot(v.u[0] - Math.floor(v.u[0]) - 0.365, 1 - (v.u[1] - Math.floor(v.u[1])) - 0.85) < 0.075)) continue; k.push(...t); } head = k; } // no studs in class
  for (const v of T) if (v.hand > 0.5) v.k = 1; T = T.concat(head); T.sort(() => 0);
  const tri = []; for (let i = 0; i < T.length; i += 3) tri.push(T.slice(i, i + 3)); const solid = tri.filter(t => t[0].k !== 3), hair = tri.filter(t => t[0].k === 3), order = [...solid, ...hair, ...(/teacher_f/.test(name) ? [] : glassesTri(H))];
  function glassesTri(h) { const g = glasses(h), r = []; if (/boy|girl/.test(name)) { teen(g, h, 0); young(g, h); } for (let i = 0; i < g.length; i += 3) r.push(g.slice(i, i + 3)); return r; }
  const map = new Map(), V = [], F = []; for (const t of order) for (const v of t) { const key = [...v.p.map(x => x.toFixed(2)), ...v.n.map(x => x.toFixed(1)), ...v.u.map(x => x.toFixed(4)), v.k].join(); let i = map.get(key); if (i === undefined) { map.set(key, (i = V.length)); V.push(v); } F.push(i); }
  const n = V.length, p = new Int16Array(n * 3), nr = new Int8Array(n * 4), uv = new Uint16Array(n * 2), bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4); let lo = 1e9, hi = -1e9;
  V.forEach((v, i) => { for (let k = 0; k < 3; k++) { p[i * 3 + k] = Math.round(v.p[k] * 160); nr[i * 4 + k] = Math.round(v.n[k] * 127); } nr[i * 4 + 3] = v.k * 20; lo = Math.min(lo, v.p[1]); hi = Math.max(hi, v.p[1]); for (let k = 0; k < 2; k++) uv[i * 2 + k] = Math.round((v.u[k] - Math.floor(v.u[k] - 1e-6)) * 65535); let left = 255; v.b.forEach(([b, w], k) => { bi[i * 4 + k] = b; const q = k === v.b.length - 1 ? left : Math.min(left, Math.round(w * 255)); bw[i * 4 + k] = q; left -= q; }); });
  const bind = all.map(b => boneOf(H, b)), rest = new Float32Array(all.length * 7), inv = new Float32Array(all.length * 16); bind.forEach((b, i) => { const m = i && parents[i] >= 0 ? bind[parents[i]].matrixWorld.clone().invert().multiply(b.matrixWorld) : b.matrixWorld.clone(), a = new THREE.Vector3(), q = new THREE.Quaternion(); m.decompose(a, q, new THREE.Vector3()); rest.set([...a.toArray(), ...q.toArray()], i * 7); b.matrixWorld.clone().invert().toArray(inv, i * 16); });
  result.bodies.push({ name, own, faces, oval: OVAL[name], head: headN, cloth: bodyN, sex, nv: n, H: hi - lo, hip: rest[1], hairAt: solid.length * 3, hairN: hair.length * 3, p: b64(p), n: b64(nr), u: b64(uv), bi: b64(bi), bw: b64(bw), f: b64(n > 65535 ? new Uint32Array(F) : new Uint16Array(F)), rest: b64(rest), inv: b64(inv) });
  console.log(name, 'verts', n, 'tris', F.length / 3, 'cloth', cloth, 'hair', hair.length, 'y', lo.toFixed(1), hi.toFixed(1), 'hip', rest[1].toFixed(1));
  if (/boy_a|teacher/.test(name)) fs.writeFileSync(`${OUT}${bodyN}.json`, JSON.stringify(part(C, C, 1, n => /body/.test(n) ? 0 : -1).map(v => [...v.src, ...v.u, v.hand > 0.5 ? 1 : 0, BI.get('Bip01_Spine2') && v.b[0][0]].map(x => +x.toFixed(4)))));
}
// without the motion files the finished motions are taken over from public/people.js
if (!fs.existsSync(SRC + 'an')) { const t = fs.readFileSync('public/people.js', 'utf8'), old = JSON.parse(t.slice(t.indexOf('=') + 1).trim().replace(/;$/, '')); if (old.bones.join() !== all.join()) throw new Error('other bones'); result.clips = old.clips; }
else // motions: rotations of all bones and the path of the root, at even steps, made to run round without a jump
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
fs.writeFileSync(OUT + 'people.json', JSON.stringify(result)); console.log((fs.statSync(OUT + 'people.json').size / 1e6).toFixed(1), 'MB');

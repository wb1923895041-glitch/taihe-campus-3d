// Checks every floor plan of the campus: doors, reachability, overlaps, stairs, windows. Draws shots/plans-<floor>-<n>.svg and .png.
//   npx vite build && node scripts/check-plans.mjs            reads the buildings and the ground outside from the built page
//   node scripts/check-plans.mjs --cached                     uses the last read (after a change in plan.ts / levels.ts only)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = root + '/shots/.check', port = 9402, W = t => new Promise(r => setTimeout(r, t));
const browser = process.env.BROWSER_PATH ?? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/opt/pw-browsers/chromium'].find(f => fs.existsSync(f)), sandbox = process.platform === 'linux' ? ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
fs.mkdirSync(tmp, { recursive: true });
await build({ root, configFile: false, logLevel: 'error', publicDir: false, build: { ssr: root + '/scripts/check-plans.entry.ts', outDir: tmp, emptyOutDir: false, minify: false, rollupOptions: { output: { format: 'es', entryFileNames: 'code.mjs' } } } });

async function readPage() {
  const prof = tmp + '/prof', p = spawn(browser, [...sandbox, '--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--window-size=640,360', '--no-first-run', '--guest', '--disable-sync', '--allow-file-access-from-files', 'about:blank']);
  try {
    let list; for (let i = 0; i < 40 && !list; i++) { await W(500); list = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).catch(() => null); }
    const ws = new WebSocket(list.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r)); let id = 0; const wait = new Map(); ws.onmessage = e => { const d = JSON.parse(e.data); wait.get(d.id)?.(d.result ?? d.error); };
    const call = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async e => { const r = await call('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, replMode: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
    await call('Page.navigate', { url: pathToFileURL(root + '/dist/index.html').href });
    for (let i = 0; i < 1200 && !(await ev("!!document.querySelector('#loader')?.classList.contains('done')").catch(() => 0)); i++) await W(500);
    const s = await ev(`await (async()=>{const g=__taihe.campusGrid,z=new Response(new Blob([g.data]).stream().pipeThrough(new CompressionStream('gzip'))),u=new Uint8Array(await z.arrayBuffer());let b='';for(let i=0;i<u.length;i+=32768)b+=String.fromCharCode(...u.subarray(i,i+32768));return JSON.stringify({hulls:__taihe.HULLS,grid:{x0:g.x0,z0:g.z0,w:g.w,h:g.h,cell:g.cell,data:btoa(b)}})})()`);
    fs.writeFileSync(tmp + '/world.json', s); await call('Browser.close').catch(() => {});
  } finally { p.kill(); await W(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} }
}
if (!process.argv.includes('--cached') || !fs.existsSync(tmp + '/world.json')) await readPage();

/* ---- the world, rebuilt here ---- */
globalThis.addEventListener ??= () => {}; globalThis.document ??= { addEventListener() {}, pointerLockElement: null };
const { THREE, HULLS, annexes, makePlan, furnish, stairOf, Levels, Grid, Walker, Nav, Indoors, MISSIONS, wx, wz, stepOn } = await import(pathToFileURL(tmp + '/code.mjs').href + '?' + Date.now());
const world = JSON.parse(fs.readFileSync(tmp + '/world.json', 'utf8')); HULLS.push(...world.hulls);
const g0 = world.grid, grid = new Grid(g0.x0, g0.z0, g0.x0 + g0.w * g0.cell, g0.z0 + g0.h * g0.cell, g0.cell); grid.data = new Uint8Array(zlib.gunzipSync(Buffer.from(g0.data, 'base64'))); grid.w = g0.w; grid.h = g0.h;
const plans = HULLS.map(h => makePlan(h)); annexes(plans); for (const p of plans) for (const c of p.floors.flat()) if (!['class', 'lab', 'office'].includes(c.kind)) furnish(c); // cupboards, tables, beds
const levels = new Levels(grid, plans), R = 0.24, ROOM = ['class', 'lab', 'office', 'strip', 'meeting', 'dorm', 'shed'], q = v => v.toFixed(2);
if (fs.existsSync(root + '/scripts/furniture.json')) for (const [k, r] of Object.entries(JSON.parse(fs.readFileSync(root + '/scripts/furniture.json', 'utf8')))) levels.furniture(k, r); // real furniture, when it was saved
const out = (p, x, z, v = new THREE.Vector3()) => v.set(x, 0, z).applyMatrix4(p.frame), nm = c => `${c.f + 1}F ${c.kind} ${c.name || ''} x${q(c.x0)}..${q(c.x1)}`;

// the open ground, from the assembly plaza
const S = 0.25, bx = -200, bz = -110, nx = 1640, nz = 940, land = new Uint8Array(nx * nz);
{ const st = [[75, 6]].map(([x, z]) => Math.round((x - bx) / S) + Math.round((z - bz) / S) * nx); st.forEach(k => (land[k] = 1)); while (st.length) { const k = st.pop(), i = k % nx, j = (k - i) / nx; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, n = v * nx + u; if (u < 0 || v < 0 || u >= nx || v >= nz || land[n]) continue; if (levels.free(bx + u * S, 0, bz + v * S, R)) { land[n] = 1; st.push(n); } } } }
const onLand = (x, z) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (land[(Math.round((z - bz) / S) + b) * nx + Math.round((x - bx) / S) + a]) return true; return false; };

const rows = [], notes = [];
for (const p of plans) {
  const h = p.hull, bad = [], warn = [], v = new THREE.Vector3(), X = p.hx - h.t, Z = p.hz - h.t, cells = p.floors.flat(), counts = {}; cells.forEach(c => (counts[c.kind] = (counts[c.kind] ?? 0) + 1));
  // (a) the way to each door
  let ways = 0; const wing = h.use === 'wing', main = h.use === 'main', mouth = [111, -32.7]; // the two halves of the 教学楼 open into its passage, 3 m wide and 0.65 m up: one gets there over the red steps at its west end
  for (const o of p.porches) for (const t of wing ? [-17.5, -7.5, 2.5, 12.5, 22.5] : [o.mid]) {
    let stop = null; for (let d = 0.02; d <= (main ? 1.2 : o.end + 3) && stop === null; d += 0.05) { const w = o.sign * (o.wall + d); o.axis === 'z' ? out(p, t, w, v) : out(p, w, t, v); const y = levels.ground(v.x, v.z, Math.max(0, h.g * Math.min(1, 1 - (d - o.flat) / (o.end - o.flat + 1e-6)))); if (!levels.free(v.x, y, v.z, R)) stop = d; }
    const w = o.sign * (o.wall + o.end + 0.4); o.axis === 'z' ? out(p, t, w, v) : out(p, w, t, v); const l = main ? onLand(...mouth) : onLand(v.x, v.z); if (l && (stop === null || stop > o.end)) ways++; if (!l) bad.push(`door at ${q(t)} (${o.axis}${o.sign}) is not on ground that can be reached`); if (stop !== null) (stop < Math.max(3, o.end) ? bad : warn).push(`door at ${q(t)} (${o.axis}${o.sign}): something stands ${q(stop)} m in front of it`);
  }
  if (!p.porches.length) bad.push('no outer door');
  // the openings are really there in the walls that are drawn (ground floor, in the grid made from the meshes)
  const open = (x, z, what) => { out(p, x, z, v); if (grid.tall(v.x, v.z)) bad.push(`the wall is closed at ${what} (${q(x)}, ${q(z)})`); };
  if (!wing) { for (const o of p.porches) for (let d = -h.t - 0.02; d < 0.6; d += 0.1) { const w = o.sign * (o.wall + d); o.axis === 'z' ? open(o.mid, w, 'the door') : open(w, o.mid, 'the door'); } }
  else { for (const c of p.floors[0]) { if (c.kind === 'class') for (const g of c.gaps.C) if (g.k === 'open') for (const d of [0.1, 0.2, 0.3]) open(c.x0 + (g.a + g.b) / 2, c.z0 - d, 'a classroom door'); } for (const e of [-1, 1]) for (const d of [25.05, 25.15, 25.25]) { open(e * d, -4.7, 'the way from the gallery to a tower'); open(e * d, 5.885, 'the inner passage into a tower'); } }
  // (c) cells
  for (const cs of p.floors) for (const c of cs) {
    if (Math.min(c.x0 + X, X - c.x1, c.z0 + Z, Z - c.z1) < -0.001) bad.push('outside the walls: ' + nm(c));
    for (const d of cs) if (d !== c && cs.indexOf(d) > cs.indexOf(c) && Math.min(c.x1, d.x1) - Math.max(c.x0, d.x0) > 0.01 && Math.min(c.z1, d.z1) - Math.max(c.z0, d.z0) > 0.01) bad.push(`overlap: ${nm(c)} / ${nm(d)}`);
    const gaps = [...c.gaps.W, ...c.gaps.C, ...c.gaps.A, ...c.gaps.B]; if (!gaps.some(g => g.k === 'door' || g.k === 'open')) bad.push('no door: ' + nm(c));
    if (['corr', 'gallery'].includes(c.kind) ? c.D < 1.6 : Math.min(c.L, c.D) < 2) warn.push(`narrow: ${nm(c)} ${q(c.L)}x${q(c.D)}`);
    if (ROOM.includes(c.kind) && !gaps.some(g => g.k === 'win' && g.b - g.a > 0.6)) (c.kind === 'class' ? bad : warn).push('no window: ' + nm(c));
    for (const g of gaps) if (g.outer && g.k === 'win' && g.y1 > c.H) warn.push(`window above the ceiling by ${q(g.y1 - c.H)}: ${nm(c)}`);
  }
  for (const c of cells) if (c.f === 0) for (const o of plans) if (o !== p) for (const x of [c.x0 + 0.1, (c.x0 + c.x1) / 2, c.x1 - 0.1]) for (const z of [c.z0 + 0.1, (c.z0 + c.z1) / 2, c.z1 - 0.1]) { out(p, x, z, v).applyMatrix4(o.inv); if (Math.abs(v.x) < o.hx && Math.abs(v.z) < o.hz && !(o.hull.use === 'wing' && Math.abs(v.x) < 25 && v.z < -o.hz + 4)) bad.push(`stands in ${o.hull.id}: ${nm(c)}`); }
  // (e) windows of the building against windows of the rooms (plan coordinates)
  const seen = p.covered?.length ?? 0; let cut = 0, lost = 0, extra = 0, wins = 0; const r = p.sides;
  for (let i = 0; i < 4; i++) for (const o of h.holes[r[i]]) {
    if (p.covered?.includes(o)) continue; wins++; const c = i === 0 || i === 3 ? o.k : -o.k, a = c - o.w / 2, b = c + o.w / 2, wall = [Z, X, -Z, -X][i], f = Math.max(0, Math.min(h.floors - 1, Math.floor((o.y + o.h / 2) / h.fh))); let got = 0, parts = 0;
    if (wing && i === 2) { for (const c of p.floors[f]) if (c.kind === 'class') for (const g of c.gaps.C) { const s = Math.min(b, g.b + c.x0) - Math.max(a, g.a + c.x0); if (s > 0.05) { got += s; parts++; } } }
    else for (const c of p.floors[f]) { const list = [['W', c.turn ? 2 : 0], ['C', c.turn ? 0 : 2], ['A', c.turn ? 1 : 3], ['B', c.turn ? 3 : 1]].find(q => q[1] === i)[0], edge = [c.z1, c.x1, c.z0, c.x0][i]; if (Math.abs(edge - wall) > 0.1) continue;
      for (const g of c.gaps[list]) { if (!g.outer) continue; const m = c.turn ? (i % 2 ? t => c.z0 - t : t => c.x1 - t) : (i % 2 ? t => c.z1 + t : t => c.x0 + t), A = Math.min(m(g.a), m(g.b)), B = Math.max(m(g.a), m(g.b)), s = Math.min(b, B) - Math.max(a, A); if (s > 0.05) { got += s; parts++; } } }
    const miss = o.w - 0.04 - got; if (got < 0.05) { lost++; if (lost < 4) warn.push(`window without a room: side ${r[i]} k ${q(o.k)} y ${q(o.y)}`); } else if (miss > 0.15) { cut++; if (cut < 6) warn.push(`window cut by ${q(miss)} m (${parts} parts): side ${r[i]} ${f + 1}F k ${q(o.k)}`); }
  }
  // (d) headroom over every walking surface of the stairs
  let head = 9; for (const c of cells) if (c.kind === 'stair') { const s = stairOf(p, c), lv = f => p.levels[f];
    for (let x = 0.2; x < c.L; x += (c.L - 0.4) / 5) for (let z = s.foot; z < 0; z += 0.1) { const hs = []; for (const d of cells) if (d.kind === 'stair' && Math.abs(d.x0 - c.x0) < 0.01 && Math.abs(d.z0 - c.z0) < 0.01) { if (d.top) continue; const t = Math.min(1, (z - s.foot) / (s.land - s.foot)) * d.rise / 2; hs.push(lv(d.f) + (x < s.mid || t >= d.rise / 2 ? t : d.rise - t)); } if (!c.f && x < s.mid) void 0; hs.push(p.levels[h.floors]); hs.sort((a, b) => a - b); for (let i = 1; i < hs.length; i++) head = Math.min(head, hs[i] - hs[i - 1] - 0.17); } }
  if (head < 2) bad.push('headroom on the stairs only ' + q(head));
  // (b) flood fill, with the body drawn in as in a doorway, from outside the first door over all storeys
  const s = 0.1, m = 8, slim = 0.2, W2 = Math.ceil((2 * p.hx + 2 * m) / s), H2 = Math.ceil((2 * p.hz + 2 * m) / s), key = (i, j, y) => (Math.round(y / 0.6) * H2 + j) * W2 + i, from = new Map(), queue = [], at = (i, j) => out(p, -p.hx - m + i * s, -p.hz - m + j * s, v);
  { const o = p.porches[0], w = o.sign * (o.wall + o.end + 0.4), t = wing ? 2.5 : o.mid, [a, b] = o.axis === 'z' ? [t, w] : [w, t], at0 = main ? v.set(mouth[0], 0, mouth[1]).applyMatrix4(p.inv) : null, i = Math.round(((at0 ? at0.x : a) + p.hx + m) / s), j = Math.round(((at0 ? at0.z : b) + p.hz + m) / s); queue.push([i, j, 0]); from.set(key(i, j, 0), null); }
  for (let n = 0; n < queue.length; n++) { const [i, j, y] = queue[n]; if (y === 0 && n > 0) { at(i, j); if (levels.ground(v.x, v.z, 0) === 0 && n > 9000 && !p.porches.some(o => o.x0 - 1 < -p.hx - m + i * s && o.x1 + 1 > -p.hx - m + i * s && o.z0 - 1 < -p.hz - m + j * s && o.z1 + 1 > -p.hz - m + j * s)) continue; }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, w = j + b; if (u < 0 || w < 0 || u >= W2 || w >= H2) continue; at(u, w); if (!levels.free(v.x, y, v.z, slim)) continue; const y2 = levels.ground(v.x, v.z, y), k = key(u, w, y2); if (from.has(k)) continue; from.set(k, [i, j, y]); queue.push([u, w, y2]); } }
  const inCell = new Map(); for (const [i, j, y] of queue) { at(i, j); const c = y > 0.05 && levels.where(v.x, y, v.z)?.cell; if (c && c.hull === h) (inCell.get(c) ?? inCell.set(c, []).get(c)).push([i, j, y]); }
  let miss = 0; for (const c of cells) { const got = inCell.get(c) ?? []; let can = 0, y = p.levels[c.f]; for (let x = c.x0 + 0.15; x < c.x1; x += 0.3) for (let z = c.z0 + 0.15; z < c.z1; z += 0.3) { out(p, x, z, v); if (levels.free(v.x, y, v.z, slim)) can++; } const share = got.length * s * s / (can * 0.09 || 1); if (!got.length) { miss++; if (miss < 6) bad.push('not reachable: ' + nm(c)); } else if (share < 0.75 && c.kind !== 'stair') warn.push(`only ${Math.round(share * 100)} % of the free floor is reachable: ${nm(c)}`); c.reached = got; }
  // a visitor who walks with the keys to the far rooms of every storey and out again
  let walked = 0, stuck = 0; if (!process.argv.includes('--quick')) for (const cs of p.floors) { const goals = cs.filter(c => c.reached.length && !['corr', 'stair', 'gallery', 'hall'].includes(c.kind)); for (const c of [goals[0], goals[goals.length - 1], goals[goals.length >> 1]]) if (c) {
    let e = c.reached[c.reached.length >> 1]; const path = []; for (let n = e; n; n = from.get(key(n[0], n[1], n[2]))) path.push([...at(n[0], n[1]).toArray(), n[2]]); path.reverse();
    for (const way of [path, path.slice().reverse()]) { const cam = new THREE.PerspectiveCamera(), w = new Walker(cam, { addEventListener() {} }); w.start(way[0][0], way[0][2], way[1][0], way[1][2], levels, way[0][3]); const ks = w.keys; ks.add('KeyW'); let i = 1, t = 0, last = 0; while (i < way.length && t < 900) { const g = way[Math.min(way.length - 1, i + 1)]; w.yaw = Math.atan2(-(g[0] - w.pos.x), -(g[2] - w.pos.z)); w.update(1 / 30); t += 1 / 30; while (i < way.length && Math.hypot(way[i][0] - w.pos.x, way[i][2] - w.pos.z) < 0.35) { i++; last = t; } if (t - last > 4) break; }
      walked++; if (i < way.length || Math.abs(w.floorY - way[way.length - 1][3]) > 0.3) { stuck++; if (stuck < 4) bad.push(`walker stuck on the way ${way === path ? 'to' : 'from'} ${nm(c)} at ${q(w.pos.x)},${q(w.floorY)},${q(w.pos.z)}`); } } } }
  // somebody who runs about at random, also with long frames: never through a wall, never a fall
  { const w = new Walker(new THREE.PerspectiveCamera(), { addEventListener() {} }), rnd = (n => () => (n = (n * 16807) % 2147483647) / 2147483647)(h.id.length * 977 + Math.round(h.w * 31)), segs = p.floors.map(cs => cs.flatMap(c => c.segs)), side = (a, b, c, d, e, f) => (c - a) * (f - b) - (d - b) * (e - a); let falls = 0, holes = 0;
    for (const c of cells.filter((_, i) => i % 5 === 0)) { const n = c.reached[Math.floor(rnd() * c.reached.length)]; if (!n) continue; at(n[0], n[1]); w.start(v.x, v.z, v.x + rnd() - 0.5, v.z + rnd() - 0.5, levels, n[2]); w.keys.add('KeyW'); w.keys.add('ShiftLeft'); let a = w.pos.clone(), fa = w.floorY;
      for (let i = 0; i < 400; i++) { if (i % 14 === 0) w.yaw += (rnd() - 0.5) * 2.6; w.update(0.02 + rnd() * rnd() * 0.2); const b = w.pos, A = v.copy(a).applyMatrix4(p.inv).clone(), B = v.copy(b).applyMatrix4(p.inv).clone(), d = Math.hypot(b.x - a.x, b.z - a.z); if (Math.abs(w.floorY - fa) > 0.66 + d) falls++; if (fa > 0.4 && w.floorY > 0.4 && d < 0.3) { const f = Math.max(0, p.levels.findIndex(l => l > w.floorY + 0.3) - 1); for (const g of segs[f]) if (side(g[0], g[1], g[2], g[3], A.x, A.z) * side(g[0], g[1], g[2], g[3], B.x, B.z) < 0 && side(A.x, A.z, B.x, B.z, g[0], g[1]) * side(A.x, A.z, B.x, B.z, g[2], g[3]) < 0) { holes++; break; } } a.copy(b); fa = w.floorY; }
    } if (falls) bad.push(falls + ' falls in the random run'); if (holes) bad.push(holes + ' walls crossed in the random run'); }
  rows.push({ id: h.id, use: h.use, ways, cells: cells.length, rooms: Object.entries(counts).map(([k, n]) => k + n).join(' '), unreached: miss, wins, covered: seen, cut, lost, head: head < 9 ? +q(head) : '-', walks: `${walked - stuck}/${walked}`, bad: bad.length, warn: warn.length }); notes.push([h.id, bad, warn]);
}
console.table(rows); for (const [id, bad, warn] of notes) { for (const b of bad) console.log(id, 'FAIL', b); const k = new Map(); for (const w of warn) k.set(w, 1); for (const w of k.keys()) console.log(id, 'note', w); }

/* ---- round and bridging parts (annex.ts): every storey is reached on foot from the house and from the street ---- */
for (const p of plans) for (const a of p.annexes ?? []) {
  if (!a.within(0, 0, a.levels[0]) && !a.within(0, 0, a.levels[a.levels.length - 1])) continue; // the half of a link that the other house draws
  const bad = [], v = new THREE.Vector3(), s = 0.1, m = 13, W2 = Math.ceil((2 * a.hx + 2 * m) / s), H2 = Math.ceil((2 * a.hz + 2 * m) / s), at = (i, j) => out(a, -a.hx - m + i * s, -a.hz - m + j * s, v), key = (i, j, y) => (Math.round(y / 0.3) * H2 + j) * W2 + i;
  const run = (i, j, y) => { const seen = new Map([[key(i, j, y), [i, j, y]]]), queue = [[i, j, y]]; for (let n = 0; n < queue.length; n++) { const [i, j, y] = queue[n]; for (const [b, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + b, w = j + c; if (u < 0 || w < 0 || u >= W2 || w >= H2) continue; at(u, w); if (!levels.free(v.x, y, v.z, 0.2)) continue; const y2 = levels.ground(v.x, v.z, y), k = key(u, w, y2); if (seen.has(k)) continue; seen.set(k, [u, w, y2]); queue.push([u, w, y2]); } } return queue; };
  const spots = []; for (let i = 0; i < W2; i += 2) for (let j = 0; j < H2; j += 2) for (const [f, y] of a.levels.slice(0, a.floors.length).entries()) { at(i, j); if (levels.free(v.x, y, v.z, 0.2) && Math.abs(levels.ground(v.x, v.z, y) - y) < 0.02) { const w = levels.where(v.x, y, v.z); spots.push([i, j, y, f, w?.plan === a, w?.cell, Math.hypot(v.x - a.frame.elements[12], v.z - a.frame.elements[14]), w?.plan === p]); } }
  // the stairs are climbed from the lowest storey, from the street where there is a door; the storeys of rotunda and links are each entered from the corridor of the house
  const flat = a.id === 'rotunda' || a.id.startsWith('link'), o = a.porches[0], corr = f => spots.filter(q => q[7] && q[5]?.kind === 'corr' && q[3] === f).sort((a, b) => a[6] - b[6])[0], street = o && (() => { const d = o.sign * (o.wall + o.end + 0.4), [x, z] = o.axis === 'z' ? [o.mid, d] : [d, o.mid]; return [Math.round((x + a.hx + m) / s), Math.round((z + a.hz + m) / s), 0]; })();
  if (street) { at(street[0], street[1]); if (!onLand(v.x, v.z)) bad.push('the door is not on ground that can be reached'); }
  const climb = flat ? null : run(...(street ?? corr(0)).slice(0, 3)), list = a.floors.map((_, f) => {
    const st = f === 0 && street || corr(f); if (flat && !st) { bad.push(`storey ${f + 1}: nowhere to start`); return [0, 0]; } const got = climb ?? run(...st.slice(0, 3)), k = new Set(got.map(q => key(...q))), on = l => l.filter(q => k.has(key(q[0], q[1], q[2]))).length, own = spots.filter(q => q[3] === f && q[4]), house = spots.filter(q => q[3] === f && !q[4] && q[5]);
    if (a.id.startsWith('link')) for (const e of [-1, 1]) if (!got.some(q => { at(q[0], q[1]); v.applyMatrix4(a.inv); return v.x * e > a.hx + 0.6; })) bad.push(`storey ${f + 1}: no way through`);
    if (!(a.id === 'dome' && f) && !on(house)) bad.push(`storey ${f + 1}: no way into the house`); if (!own.length || on(own) / own.length < 0.75) bad.push(`storey ${f + 1}: ${on(own)} of ${own.length} places reached`); return [on(own), own.length]; });
  console.log(a.id, `(${p.hull.id})`, 'places reached per storey:', list.map(q => q.join('/')).join('  '));
  for (const b of bad) console.log(a.id, 'FAIL', b); rows.push({ bad: bad.length });
}

/* ---- the jobs of the game: somebody who only follows the yellow line gets to every place ---- */
{ const nav = new Nav(grid), lost = [], place = s => levels.nearestFree(wx(s[0]), levels.ground(wx(s[0]), wz(s[1]), 3), wz(s[1]), 0.3);
  const follow = (line, who, what) => { let i = 0; for (let t = 0, last = 0; t < 60000 && i < line.length; t++) { while (i < line.length && Math.hypot(line[i][0] - who.pos.x, line[i][1] - who.pos.z) < 0.5) { i++; last = t; } if (i === line.length) return true; const dx = line[i][0] - who.pos.x, dz = line[i][1] - who.pos.z, l = Math.hypot(dx, dz); stepOn(levels, who, dx / l * 0.05, dz / l * 0.05, [0.24, 0.2]); if (t - last > 400) break; } lost.push(`${what}: stuck at survey ${q(who.pos.x + 215)}, ${q(who.pos.z + 330)}, ${q(who.floorY)}`); return false; };
  for (const m of MISSIONS) { const [x, z] = place(m.start), who = { pos: new THREE.Vector3(x, 0, z), floorY: 0, side: 1 }; let flew = false; m.steps.forEach((s, n) => { const what = `${m.name} step ${n + 1}`, go = ([a, b]) => { if (!follow(nav.route(who.pos.x, who.pos.z, a, b), who, what)) { who.pos.x = a; who.pos.z = b; who.floorY = levels.ground(a, b, 3); } };
    if (s.do === 'heli' || s.do === 'rings' || s.do === 'hoops') flew = true;
    if (s.do === 'go' && flew) { const [a, b] = place(s.to); who.pos.set(a, 0, b); who.floorY = levels.ground(a, b, 3); flew = false; return; }
    if (s.do === 'go' || ['talk', 'pick', 'drop', 'lead'].includes(s.do) && !['van', 'runner'].includes(s.to)) go(place(s.to)); if (s.do === 'flee') { if (s.from) { const [x, z] = place(s.from); who.pos.set(x, 0, z); who.floorY = 0; who.side = 1; } for (const w of s.ways) go(place(w)); } if (s.do === 'collect') for (const at of s.at) go(place(at));
    if (s.do === 'room') { const c = plans.find(p => p.hull.id === s.id)?.floors[s.f]?.find(c => c.kind === s.kind); if (!c) return lost.push(what + ': no such room'); const v = new THREE.Vector3(c.L - 1, 0, -c.D + 1).applyMatrix4(c.m), [a, b] = levels.nearestFree(v.x, c.y, v.z, 0.26), inner = new Indoors(levels, { x: a, z: b, y: c.y }); if (!inner.door) return lost.push(what + ': no door found'); go(inner.door); const w = inner.way(who.pos.x, who.pos.z, who.floorY); if (!w) return lost.push(what + ': no way from the door'); if (follow(w, who, what) && m.steps.slice(n + 1).some(q => q.do === 'go' || q.do === 'talk' && !['van', 'runner'].includes(q.to) || q.do === 'pick' || q.do === 'drop' || q.do === 'lead' || q.do === 'collect' || q.do === 'room')) follow([...w].reverse(), who, what + ' (exit)'); } }); }
  for (const l of lost) console.log('jobs FAIL', l); rows.push({ id: 'jobs', bad: lost.length }); }

/* ---- drawings ---- */
const COL = { class: '#cfe3f7', lab: '#d8f0d3', office: '#fbe3c0', strip: '#fbe3c0', meeting: '#f3d3e6', store: '#ddd', wc: '#c9ecec', dorm: '#e6dcf5', shed: '#eee', corr: '#fff8d6', hall: '#ffeaa0', stair: '#f5b8a8', gallery: '#fff8d6', mess: '#fde0b8', galley: '#e3e8ea', wash: '#c9ecec', audi: '#f0c9c9', forum: '#f3d3e6', bureau: '#fbe3c0', chief: '#f7d9a8', lounge: '#e6efd0', print: '#e4e4ee', archive: '#ddd' };
for (const f of [0, 1]) for (let page = 0; page < 3; page++) {
  const list = plans.slice(page * 9, page * 9 + 9), K = 11; let y = 30, body = '';
  for (const p of list) { const cs = p.floors[f]; const w = 2 * p.hx, d = 2 * p.hz; body += `<text x="10" y="${y}" font-size="15" font-weight="bold">${p.hull.id} ${p.hull.name}  ${q(w)}x${q(d)}  floor ${f + 1}/${p.hull.floors}  window side ${p.sides[0]} at the bottom</text>`; if (!cs) { y += 26; continue; }
    const T = (x, z) => [10 + (x + p.hx) * K, y + 12 + (z + p.hz) * K], rect = (x0, z0, x1, z1, a) => { const [X, Y] = T(x0, z0); return `<rect x="${q(X)}" y="${q(Y)}" width="${q((x1 - x0) * K)}" height="${q((z1 - z0) * K)}" ${a}/>`; };
    body += rect(-p.hx, -p.hz, p.hx, p.hz, 'fill="#999"'); if (p.hull.use === 'wing') body += rect(-25, -p.hz, 25, -p.hz + 4, 'fill="#e8e8e0"');
    for (const c of cs) { body += rect(c.x0, c.z0, c.x1, c.z1, `fill="${COL[c.kind]}"`); const P = (x, z) => c.turn ? T(c.x1 - x, c.z0 - z) : T(c.x0 + x, c.z1 + z), ln = (a, b, col, wd) => (body += `<line x1="${q(a[0])}" y1="${q(a[1])}" x2="${q(b[0])}" y2="${q(b[1])}" stroke="${col}" stroke-width="${wd}"/>`), col = { win: '#1e7fe0', pane: '#7fc4ff', door: '#d02020', open: '#30a030' };
      for (const [k, at, o] of [['W', v => [v, 0], 1], ['C', v => [v, -c.D], -1], ['A', v => [0, v], -1], ['B', v => [c.L, v], 1]]) for (const g of c.gaps[k]) { const a = at(g.a), b = at(g.b), e = (k === 'W' || k === 'C' ? [0, 0.12 * o] : [0.12 * o, 0]); ln(P(a[0] + e[0], a[1] + e[1]), P(b[0] + e[0], b[1] + e[1]), col[g.k], 3); }
      if (c.kind === 'stair') { const s = stairOf(p, c); for (let z = s.foot; z <= s.land + 0.01; z += 0.3) ln(P(0, z), P(c.L, z), '#a55', 0.6); ln(P(s.mid, s.foot), P(s.mid, s.land), '#a33', 2); }
      if (c.kind !== 'corr' && c.kind !== 'gallery') { const [X, Y] = T((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2); body += `<text x="${q(X)}" y="${q(Y)}" font-size="9" text-anchor="middle">${c.name || c.kind}</text><text x="${q(X)}" y="${q(Y + 10)}" font-size="8" text-anchor="middle">${q(c.L)}x${q(c.D)}</text>`; } }
    if (!f) for (const o of p.porches) body += rect(o.x0, o.z0, o.x1, o.z1, 'fill="none" stroke="#d02020" stroke-dasharray="3 2"'); y += d * K + (p.hull.use === 'wing' ? 34 : 60); }
  fs.writeFileSync(`${root}/shots/plans-${f + 1}-${page + 1}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="860" height="${Math.ceil(y)}" font-family="Microsoft YaHei,sans-serif"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`);
}
for (const f of fs.readdirSync(root + '/shots').filter(f => /^plans-.*\.svg$/.test(f))) { const h = /height="(\d+)"/.exec(fs.readFileSync(root + '/shots/' + f, 'utf8'))[1]; spawnSync(browser, [...sandbox, '--headless=new', '--user-data-dir=' + tmp + '/prof2', '--no-first-run', '--hide-scrollbars', '--window-size=860,' + h, '--screenshot=' + root + '/shots/' + f.replace('.svg', '.png'), pathToFileURL(root + '/shots/' + f).href], { stdio: 'ignore' }); }
const failed = rows.reduce((n, r) => n + r.bad, 0); console.log(failed ? failed + ' problems' : 'all checks passed'); process.exit(failed ? 1 : 0);

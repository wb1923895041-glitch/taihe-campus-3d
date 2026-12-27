// Drives cars and e-bikes about on the real walking grid without a browser and measures what they do.
//   node scripts/check-plans.mjs && node scripts/physics/check.mjs      (the first one reads the grid from the built page)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { build } from 'vite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), tmp = root + '/shots/.check';
await build({ root, configFile: false, logLevel: 'error', publicDir: false, define: { __FILE_SIZES__: '{}', __FILE_MARKS__: '{}' }, ssr: { noExternal: true }, build: { ssr: root + '/scripts/physics/check.entry.ts', outDir: tmp, emptyOutDir: false, minify: false, rollupOptions: { output: { format: 'es', entryFileNames: 'physics.mjs' } } } });
globalThis.addEventListener ??= () => {}; globalThis.document ??= { addEventListener() {}, pointerLockElement: null };
const { THREE, Grid, Levels, HULLS, makePlan, annexes, RAPIER, Physics, Sandbox, BOOST_PADS, LOOP, MEGA, Drive, Ride, READY, wx, wz } = await import(pathToFileURL(tmp + '/physics.mjs').href); await RAPIER.init();
const world = JSON.parse(fs.readFileSync(tmp + '/world.json', 'utf8')), g = world.grid; HULLS.push(...world.hulls); const grid = new Grid(g.x0, g.z0, g.x0 + g.w * g.cell, g.z0 + g.h * g.cell, g.cell); grid.data = new Uint8Array(zlib.gunzipSync(Buffer.from(g.data, 'base64'))); grid.w = g.w; grid.h = g.h;
const plans = HULLS.map(h => makePlan(h)); annexes(plans); const levels = new Levels(grid, plans), ground = () => 0.03, H = 1 / 60, q = v => v.toFixed(2); let bad = 0;
const make = (kind, x, z, yaw) => ({ kind, half: [2.36, 2.31, 2.21, 0.9, 0.9, 2.25, 3.9][kind], v: 0, brake: 0, roll: 0, flags: 0, pos: new THREE.Vector3(x, 0.03, z), yaw, lane: null }), say = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what); };
const scene = (v, others = [], folk = []) => { const people = { list: folk, ground, aside() {} }, traffic = { all: [v, ...others], knock(c) { c.lane = null; c.astray = true; }, rejoin() {} }, ph = new Physics(RAPIER, grid, levels, people, traffic), r = new Drive(v, grid, levels, people, traffic, ph), go = (n, p, each) => { for (let i = 0; i < n; i++) { r.update(H, { go: 0, steer: 0, stop: false, ...p }); each?.(i); } }; go(20, {}); return { r, ph, go }; };
const X = wx(9), Z = wz(300); // 国泰路, open and straight
for (const kind of [0, 1, 2, 4]) {
  const v = make(kind, X, Z, 0), { r, go } = scene(v), name = ['sedan', 'suv', 'van', '', 'e-bike'][kind]; let n = 0; go(600, { go: 1 }, i => { if (!n && r.v > 7.5) n = i; }); const v0 = r.v, z0 = v.pos.z; let m = 0; go(400, { stop: true }, i => { if (!m && r.v < 0.1) m = i; }); const way = v.pos.z - z0, dec = v0 * v0 / 2 / way;
  say(n * H > 1 && n * H < 4 && dec > 5 && dec < 10, `${name}: 27 km/h after ${q(n * H)} s, stops from ${q(v0 * 3.6)} km/h within ${q(way)} m (${q(dec)} m/s²)`); const p = v.pos.clone(); go(120, {}); say(p.distanceTo(v.pos) < 0.02, `${name}: stands still when left alone`);
}
for (const [kind, dir] of [[0, 1], [0, -1], [4, 1]]) { const v = make(kind, X, Z, 0), man = { pos: new THREE.Vector3(X + 0.3, 0, Z + 25 * dir), yaw: 0, pose: 'idle' }, { r, go } = scene(v, [], [man]); let near = 99; go(900, { go: dir }, () => (near = Math.min(near, Math.abs(man.pos.z - v.pos.z) - r.half))); say(near > 0.4, `${kind ? 'e-bike' : 'car'} going ${dir > 0 ? 'forwards' : 'backwards'} stops ${q(near)} m before somebody`); }
{ const o = make(0, X, Z + 20, 0), v = make(1, X + 0.4, Z, 0), { go } = scene(v, [o]); go(320, { go: 1, most: 6 }); say(o.pos.z - Z > 20.4 && o.pos.z - v.pos.z > 4, `a parked car is shoved ${q(o.pos.z - Z - 20)} m, not driven through`); }
{ const row = [0, 1, 2, 3, 4].map(i => make(4, X, Z + 20 + i * 0.74, Math.PI / 2 + 0.22)), v = make(0, X, Z, 0), { go } = scene(v, row); go(400, { go: 1, most: 5 }); say(row.some(b => Math.abs(b.lie?.y ?? 0) > 0.3), 'parked e-bikes fall over: ' + row.map(b => Math.round((b.lie?.y ?? 0) * 57.3) + '°').join(' ')); }
{ // the traffic is no wall: struck, a car is thrown out of its lane and keeps the momentum it was given
  const o = make(0, X, Z + 45, 0), v = make(0, X, Z, 0); o.lane = {}; const { go, ph } = scene(v, [o]); let up = 0; go(500, { go: 1 }, () => { const b = ph.loose.get(o)?.body; if (b) up = Math.max(up, b.translation().y); }); say(!o.lane && o.pos.z - Z > 46 && up < 0.35, `a car of the traffic is knocked ${q(o.pos.z - Z - 45)} m along and stays on the ground (${q(up)} m)`);
}
for (const kind of [0, 5, 6]) { // over a ramp: sheet metal and springs swallow the landing
  const v = make(kind, X, Z, 0), { go, r, ph } = scene(v); ph.ramp(X, 0.03, Z + 50, 0, 5, 2, 8); let flew = 0, land = 0, again = 0, tilt = 0; go(620, { go: 1 }, i => { const p = r.rigid.translation(), t = r.rigid.rotation(); if (r.airborne) { flew++; } else if (flew > 8 && !land) land = i; if (land && i > land + 20) { again = Math.max(again, p.y); tilt = Math.max(tilt, Math.abs(t.x)); } }); say(flew > 8 && again < 1.25 && tilt < 0.2, `${['sedan', '', '', '', '', 'sports car', 'bus'][kind]} flies ${q(flew * H)} s off a ramp and does not bounce (${q(again)} m)`);
}
{ // crates fly to pieces, a brick column checks a car, nothing throws it about, walkers cannot pass through what stands
  const live = { uniforms: {}, scene: new THREE.Scene(), casters: [] }, marks = { puff() {} }, noise = { crash() {} };
  for (const [id, sx, sy, off] of [['crates', 338, 75, 0], ['scaffold', -31, 312, 1.8], ['domino', 360, 75, 0]]) {
    const cx = wx(sx), cz = wz(sy), v = make(0, cx + off, cz - 26, 0), G = new Grid(cx - 80, cz - 80, cx + 80, cz + 80, 0.25), L = new Levels(G, []), people = { list: [], ground, aside() {}, startle() {} }, ph = new Physics(RAPIER, G, L, people, { all: [v], knock() {}, rejoin() {} }), r = new Drive(v, G, L, people, { all: [v] }, ph), sb = new Sandbox(live, ph, marks, noise); let tilt = 0, fast = 0, slow = 99, held = 0;
    for (let i = 0; i < 420; i++) { r.update(H, { go: i < 40 ? 0 : 1, steer: 0, stop: false, most: 14 }); sb.update(H, v.pos.x, v.pos.z, r, false); if (i === 39) held = G.data.reduce((a, b) => a + (b ? 1 : 0), 0); const t = r.rigid.rotation(); tilt = Math.max(tilt, Math.hypot(t.x, t.z) * 114.6); if (sb.broken) slow = Math.min(slow, r.v); else fast = r.v; }
    const c = sb.clusters.find(k => k.id === id), n = c.gone.reduce((a, b) => a + b, 0); say(held > 20 && tilt < 14 && slow < fast && (id === 'domino' ? !n : n > 0), `${id}: ${q(fast)} -> ${q(slow)} m/s, ${n} of ${c.count} pieces broke, the car tilts ${q(tilt)}°, ${held} cells closed to walkers`);
  }
}
{ // what was put up stands on open ground, and stands by itself once it is touched
  const live = { uniforms: {}, scene: new THREE.Scene(), casters: [] }, people = { list: [], ground, aside() {}, startle() {} }, ph = new Physics(RAPIER, grid, levels, people, { all: [], knock() {}, rejoin() {} }), sb = new Sandbox(live, ph, { puff() {} }, { crash() {} });
  for (const c of sb.clusters) {
    const hit = c.specs.filter(p => [-1, 0, 1].some(a => [-1, 0, 1].some(b => grid.blocked(p.x + a * p.w / 2, p.z + b * p.d / 2)))).length; ph.settle(c.cx + 12, c.cz); for (let i = 0; i < 60; i++) { ph.step(H, c.cx + 12, c.cz, null); sb.update(H, c.cx + 12, c.cz); }
    for (const b of c.bodies) b.wakeUp(); for (let i = 0; i < 180; i++) { ph.step(H, c.cx + 12, c.cz, null); sb.update(H, c.cx + 12, c.cz); } const down = c.displaced.reduce((a, b) => a + b, 0); say(!hit && c.bodies.length > 0 && !down, `${c.id}: ${hit} pieces in a wall, ${down} of ${c.count} fall when nudged awake`); sb.tidy();
  }
}
{ // the stunt park: a car pushed on by the strip before it goes once round the loop and comes out on its wheels, or flies off the big ramp and lands on them
  const live = { uniforms: {}, scene: new THREE.Scene(), casters: [] }, people = { list: [], ground, aside() {}, startle() {} };
  for (const [name, back, n] of [['大回环', 14, 700], ['超级飞坡', 9, 700]]) for (const kind of [5, 0]) for (const off of [0, 0.7]) {
    const pad = BOOST_PADS.find(q => q.name.startsWith(name)), s = Math.sin(pad.yaw), c = Math.cos(pad.yaw), v = make(kind, pad.x - s * back + c * off, pad.z - c * back - s * off, pad.yaw), traffic = { all: [v], knock() {}, rejoin() {} }, ph = new Physics(RAPIER, grid, levels, people, traffic), sb = new Sandbox(live, ph, { puff() {} }, { crash() {} }), r = new Drive(v, grid, levels, people, traffic, ph); sb.pads(true);
    let top = 0, went = false, tilt = 0, still = 0, far = 0, from = null; for (let i = 0; i < n; i++) { r.update(H, { go: i > 30 ? 1 : 0, steer: 0, stop: false }); sb.update(H, v.pos.x, v.pos.z, r, false); if (!went && Math.hypot(v.pos.x - pad.x, v.pos.z - pad.z) < pad.l / 2) { r.surge(pad.yaw, pad.boost); went = true; } const p = r.rigid.translation(), q0 = r.rigid.rotation(); top = Math.max(top, p.y); if (r.airborne && name === '超级飞坡') { from ??= [p.x, p.z]; } else if (from && !far) far = Math.hypot(p.x - from[0], p.z - from[1]); if (i > n - 60) tilt = Math.max(tilt, Math.hypot(q0.x, q0.z) * 2); if (process.env.TRACE && i % 12 === 0) console.log(i, q(p.x - pad.x), q(p.y), q(p.z - pad.z), q(r.v), r.airborne); }
    say(went && tilt < 0.25 && (name === '大回环' ? top > LOOP.r * 1.6 && r.v > 10 && (v.pos.x - wx(LOOP.sx)) * s > LOOP.r : far > 20), `${name}, ${kind === 5 ? 'sports car' : 'sedan'} ${off} m off the middle: ${q(top)} m up${far ? `, ${q(far)} m far` : ''}, ends ${q((v.pos.x - pad.x) * s + (v.pos.z - pad.z) * c)} m on, tilted ${q(tilt)}`);
  }
}
{ // round the campus at random: never inside a wall, rarely held fast
  let still = 0, n = 0, wall = 0, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const [k, sx, sy] of READY) for (const kind of [k === 4 ? 4 : 0]) { const v = make(kind, wx(sx), wz(sy), 0), probe = new Ride(v, grid, levels, { list: [], ground }, { all: [] }); let ok = false; for (let i = 0; i < 600 && !ok; i++) { const a = i * 2.4, d = Math.sqrt(i) * 0.4; for (const yaw of [0, 1.57]) if (probe.fits(wx(sx) + Math.cos(a) * d, wz(sy) + Math.sin(a) * d, yaw)) { v.pos.set(wx(sx) + Math.cos(a) * d, 0.03, wz(sy) + Math.sin(a) * d); v.yaw = yaw; ok = true; break; } }
    const { r } = scene(v), last = v.pos.clone(); let steer = 0; for (let i = 0; i < 3600; i++) { if (i % 50 === 0) steer = Math.round(rnd() * 2 - 1); r.update(H, { go: 1, steer, stop: false, most: 5.9 }); if (i % 60 === 59) { n++; if (last.distanceTo(v.pos) < 0.3) still++; last.copy(v.pos); } if (i % 10 === 0 && (grid.tall(v.pos.x, v.pos.z) || levels.open(v.pos.x, 0, v.pos.z) !== 'out')) wall++; } }
  say(!wall, `never inside a wall (${wall})`); say(still / n < 0.2, `steered blindly it stands still ${Math.round(still / n * 100)} % of the time`);
}
console.log(bad ? bad + ' FAILED' : 'all physics checks passed'); process.exit(bad ? 1 : 0);

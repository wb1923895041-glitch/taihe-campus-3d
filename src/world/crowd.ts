import * as THREE from 'three';
import { wx, wz } from './layout';
import { shorePoints } from './lake';
import { BOYS, GIRLS, makeRoute, type People, type Pose } from './people';
import { Grid, heights } from '../core/walk';

/* Who is about on the campus between lessons. Ways follow the paths of the model; how many people walk there is made up. */
const BOY = 0, GIRL = 1, MR = 2, MS = 3; // kinds; which face is drawn by lot
let lot = 3; const who1 = (k: number) => { lot = (lot * 31 + 17) % 97; return k === BOY ? BOYS[lot % 2] : k === GIRL ? GIRLS[lot % 4] : k === MR ? 5 : 6; };

export function populate(P: People, world: THREE.Object3D) {
  // height of the ground under a spot, looking down on paving, lawn and bridge only
  const solid: THREE.Object3D[] = []; for (const n of ['site', 'lake', 'sports', 'campus', 'props', 'westgate', 'teaching', 'city-near']) world.traverse(o => { if (o.name === n && !(o as THREE.Mesh).isMesh) solid.push(o); }); /* the water is called 'lake' as well */ world.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  const cut = new Map<string, { a: Float32Array; box: THREE.Box3; mw: THREE.Matrix4 }[]>(); void cut;
  // the merged meshes are big: collect once every triangle that could be a floor, in a coarse table
  const FAR = 470, cell = 2, table = new Map<number, number[]>(), T: number[] = [], key = (i: number, j: number) => (i + 5000) * 10000 + j + 5000; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const o of solid) o.traverse(q => { const m = q as THREE.Mesh; if (!m.isMesh || (m as any).isInstancedMesh || m.name === 'lake' || m.name === 'mirror') return; const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count;
    const high = heights(p, m.matrixWorld); for (let t = 0; t < n; t += 3) { const ia = ix ? ix.getX(t) : t, ib = ix ? ix.getX(t + 1) : t + 1, ic = ix ? ix.getX(t + 2) : t + 2;
      if (high) { const ha = high(ia), hb = high(ib), hc = high(ic); if ((ha > 3.5 && hb > 3.5 && hc > 3.5) || (ha < -0.1 && hb < -0.1 && hc < -0.1)) continue; }
      a.fromBufferAttribute(p, ia).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(p, ib).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(p, ic).applyMatrix4(m.matrixWorld);
      const lo = Math.min(a.y, b.y, c.y), hi = Math.max(a.y, b.y, c.y); if (lo > 3.5 || hi < -0.1 || Math.max(a.x, b.x, c.x) < -FAR || Math.min(a.x, b.x, c.x) > FAR) continue; const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (Math.abs(area) < 0.02 || hi - lo > 1.2) continue;
      const id = T.length; T.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); const i0 = Math.floor(Math.max(-FAR, Math.min(a.x, b.x, c.x)) / cell), i1 = Math.floor(Math.min(FAR, Math.max(a.x, b.x, c.x)) / cell), j0 = Math.floor(Math.max(-FAR, Math.min(a.z, b.z, c.z)) / cell), j1 = Math.floor(Math.min(FAR, Math.max(a.z, b.z, c.z)) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); let l = table.get(k); if (!l) table.set(k, (l = [])); l.push(id); } } }); void ray; void down;
  const ground = (x: number, z: number, max = 0.6) => { let y = -0.08; /* the open country, city.ts */ for (const id of table.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []) { const ax = T[id], az = T[id + 2], bx = T[id + 3], bz = T[id + 5], cx = T[id + 6], cz = T[id + 8], d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az), u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / d, v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / d; if (u < -0.001 || v < -0.001 || u + v > 1.001) continue; const h = T[id + 1] * u + T[id + 4] * v + T[id + 7] * (1 - u - v); if (h > y && h < max) y = h; } return y; };
  P.ground = ground;
  // what stands in the way at body height: hedges, benches, lamps, trunks, walls, the pool
  const busy = new Grid(-185, -80, 175, 90, 0.25); busy.add(world, 0.32, 1.5, m => m.name === 'lake' || m.name === 'mirror', m => /grass|leaf|leaves|glow|spray/.test(m.name) || (m.material as THREE.Material).transparent === true && m.name !== 'lake');
  const free = (x: number, z: number, r: number) => { for (let a = 0; a < 12; a++) for (const q of [0.4, 1]) if (busy.blocked(x + Math.cos(a * 0.5236) * r * q, z + Math.sin(a * 0.5236) * r * q)) return false; return !busy.blocked(x, z); };
  const ways: THREE.Vector3[] = [];
  const way = (pts: [number, number][], closed = false, max = 0.6) => { const w = pts.map(([x, y]) => new THREE.Vector2(wx(x), wz(y))); if (closed) w.push(w[0].clone()); const out: THREE.Vector3[] = []; for (let i = 0; i < w.length - 1; i++) { const n = Math.max(1, Math.ceil(w[i].distanceTo(w[i + 1]) / 0.5)); for (let k = 0; k < n; k++) { const q = w[i].clone().lerp(w[i + 1], k / n); out.push(new THREE.Vector3(q.x, ground(q.x, q.y, max), q.y)); } } if (!closed) { const e = w[w.length - 1]; out.push(new THREE.Vector3(e.x, ground(e.x, e.y, max), e.y)); }
    // step aside where the line runs too close to something, then smooth the bends
    if (max < 1) for (const need of [1.5, 1.0, 0.6]) { const move = out.map((p, i) => { if (free(p.x, p.z, need)) return 0; const a = out[Math.max(i - 1, 0)], b = out[Math.min(i + 1, out.length - 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; for (let d = 0.2; d <= 1.8; d += 0.2) for (const e of [1, -1]) if (free(p.x + nx * d * e, p.z + nz * d * e, need)) return d * e; return 0; });
      for (let k = 0; k < 6; k++) for (let i = 1; i < move.length - 1; i++) move[i] = (move[i - 1] + move[i] * 2 + move[i + 1]) / 4; const was = out.map(p => p.clone()); out.forEach((p, i) => { const a = was[Math.max(i - 1, 0)], b = was[Math.min(i + 1, was.length - 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; p.x += -(b.z - a.z) / l * move[i]; p.z += (b.x - a.x) / l * move[i]; p.y = ground(p.x, p.z, max); }); }
    ways.push(...out);
    for (let k = 0; k < 2; k++) for (let i = 1; i < out.length - 1; i++) out[i].y = Math.max(out[i].y - 0.02, (out[i - 1].y + out[i].y * 2 + out[i + 1].y) / 4); return makeRoute(out, closed); };
  const ring = (x: number, y: number, r: number): [number, number][] => Array.from({ length: 40 }, (_, i) => [x + Math.cos(i / 40 * 6.2832) * r, y + Math.sin(i / 40 * 6.2832) * r]);
  type R = ReturnType<typeof way>; let turn = 0; const dice = (k: number) => { const v = Math.sin(turn * 91.7 + k * 47.3) * 9631.7; return v - Math.floor(v); }, pace = new Map<R, number>();
  const tall = (k: number, q: number) => (k === MR || k === MS ? 0.965 + q * 0.05 : k === BOY ? 0.905 + q * 0.095 : 0.90 + q * 0.085); // pupils differ more than grown-ups
  /** those just added belong together: each talks with the next, the last one with the one before */
  const pair = (first: number) => { const l = P.list.slice(first); if (l.length > 1) l.forEach((q, i) => (q.mate = l[i === 0 ? 1 : i === 1 ? 0 : i - 1])); };
  /** people walking abreast or alone on a way, on its right-hand side: at = share of the way, dirn = heading. Everybody on one way keeps the same pace, so nobody walks through anybody. */
  const walk = (r: R, at: number, who: number[], dirn = 1) => {
    turn++; if (!pace.has(r)) pace.set(r, 1.0 + dice(1) * 0.28); const v = pace.get(r)!, mid = Math.max(0.42, (who.length - 1) * 0.31 + 0.36);
    // how much of the way is blocked for somebody walking this far to the right of its middle
    const tight = (side: number) => { let n = 0; for (let k = 1; k < r.pts.length - 1; k++) { const p = r.pts[k], a = r.pts[k - 1], b = r.pts[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; for (const e of r.closed ? [dirn] : [1, -1]) if (p.y < 0.9 && !free(p.x - (b.z - a.z) / l * side * e, p.z + (b.x - a.x) / l * side * e, 0.22)) n++; } return n; };
    const used: number[] = [], first = P.list.length;
    who.forEach((w, i) => { let side = mid + (i - (who.length - 1) / 2) * 0.64, best = 1e9; for (const s of [side, side * 0.7, 0.45, 0.3]) { const n = tight(s); if (n < best) { best = n; side = s; } } const file = used.filter(u => Math.abs(u - side) < 0.55).length; used.push(side); // narrow path: one behind the other
      const body = who1(w), size = tall(w, dice(i + 3)), clip = dice(i + 9) < 0.5 ? 'walk' : 'walk2', c = (P as any).bodies[body].clips, k = c[clip] ? clip : 'walk'; P.add(body, { pose: 'walk', route: r, at: r.total * at - dirn * file * 1.05 + (dice(i + 5) - 0.5) * 0.3, dirn, size, rate: v / (c[k].speed * size), phase: dice(i + 14), clip: k, side }); }); pair(first); };
  /** a group standing together; it looks for room near the wanted spot, off the ways and clear of hedges, benches and lamps */
  const taken: THREE.Vector3[] = [];
  const stand = (x: number, y: number, who: number[], r = who.length === 2 ? 0.50 : who.length > 3 ? 0.86 : 0.70, face = 0) => {
    turn++; let X0 = wx(x), Z0 = wz(y), done = false; for (let q = 0; q < 260 && !done; q++) { const a = q * 2.39996, d = Math.sqrt(q) * 0.32, X = wx(x) + Math.cos(a) * d, Z = wz(y) + Math.sin(a) * d, R = (who.length > 1 ? r : 0) + 0.42; if (!free(X, Z, R) || ways.some(p => Math.hypot(p.x - X, p.z - Z) < R + 1.35) || taken.some(p => Math.hypot(p.x - X, p.z - Z) < R + p.y)) continue; X0 = X; Z0 = Z; done = true; } if (!done) return; taken.push(new THREE.Vector3(X0, r + 0.6, Z0));
    const first = P.list.length; who.forEach((w, i) => { const t = face + (i + (dice(i) - 0.5) * 0.28) / who.length * Math.PI * 2, far = who.length === 1 ? 0 : r * (0.92 + dice(i + 4) * 0.22), X = X0 + Math.cos(t) * far, Z = Z0 + Math.sin(t) * far, pose: Pose = who.length === 1 ? 'idle' : i === 0 ? 'talk' : dice(i + 7) < 0.6 ? 'listen' : 'idle';
      P.add(who1(w), { pose, pos: new THREE.Vector3(X, ground(X, Z), Z), size: tall(w, dice(i + 11)), phase: dice(i + 17), rate: 0.86 + dice(i + 21) * 0.26, yaw: who.length === 1 ? face : Math.atan2(X0 - X, Z0 - Z) + (dice(i + 25) - 0.5) * 0.5 }); }); pair(first); };

  const fountain = way(ring(206, 303, 11.0), true), axisN = way([[205.3, 291.4], [204.5, 280], [203.5, 266]]), axisS = way([[207.5, 314.5], [208, 328], [208.5, 343]]);
  const bridge = way([[94, 323.6], [111, 322.25], [135.75, 319.7], [160, 317.2], [180, 313.5], [195, 306.8]], false, 3.6), park = way([[194, 298], [178, 291], [160, 286], [147, 293.4]]), park2 = way([[166.5, 318], [172, 328], [184, 334], [203, 333]]);
  const shore = way(shorePoints(2.5, 5.2).map(p => [p.x + 215, p.y + 330] as [number, number]).filter(([x, y]) => !(x > 142 && y > 316) && !(y > 354) && x > 124)), plaza = way([[214, 338], [250, 337], [292, 338], [320, 336]]), plaza2 = way([[322, 342], [285, 345.5], [240, 345], [216, 341]]), road = way([[84, 308], [91.5, 294], [101, 282.5], [113, 274.6], [152, 271.4], [200, 266]]), south = way([[212, 345], [211, 372], [210, 400]]), gate = way([[44, 337], [62, 333], [78, 333], [79, 320], [84, 307]]);
  walk(fountain, 0.12, [GIRL, GIRL]); walk(fountain, 0.55, [BOY]); walk(fountain, 0.80, [MR], -1); walk(axisN, 0.4, [BOY, BOY, GIRL]); walk(axisN, 0.8, [MS], -1); walk(axisS, 0.3, [GIRL, BOY], -1); walk(axisS, 0.75, [BOY]);
  walk(bridge, 0.30, [GIRL, GIRL]); walk(bridge, 0.52, [BOY, BOY], -1); walk(bridge, 0.78, [MR, MS]); walk(park, 0.35, [GIRL]); walk(park, 0.7, [BOY, BOY], -1); walk(park2, 0.5, [MS, GIRL]); walk(shore, 0.3, [BOY]); walk(shore, 0.65, [GIRL, GIRL], -1);
  walk(plaza, 0.15, [BOY, GIRL, BOY]); walk(plaza, 0.42, [GIRL, GIRL]); walk(plaza, 0.62, [BOY, BOY], -1); walk(plaza, 0.86, [MR]); walk(plaza2, 0.2, [GIRL, GIRL, GIRL]); walk(plaza2, 0.45, [BOY]); walk(plaza2, 0.68, [BOY, BOY], -1); walk(plaza2, 0.9, [MS]);
  walk(road, 0.25, [BOY, BOY]); walk(road, 0.6, [GIRL, GIRL], -1); walk(road, 0.85, [MR]); walk(south, 0.4, [BOY, GIRL]); walk(gate, 0.3, [GIRL, BOY]); walk(gate, 0.75, [MR], -1);
  stand(213.5, 311.2, [GIRL, GIRL, BOY]); stand(200.5, 313.6, [BOY, BOY]); stand(262, 341.5, [GIRL, BOY, GIRL, BOY], 0.8); stand(232, 334, [MR, MS]); stand(300, 341, [BOY, BOY, BOY]); stand(246, 330.5, [MS, GIRL, GIRL]); stand(144.8, 295.3, [GIRL, GIRL]); stand(196, 268, [MR, BOY]); stand(70, 330, [BOY, BOY]); stand(284, 332, [GIRL, GIRL]);
  stand(276, 343, [BOY, BOY, GIRL, BOY, GIRL], 0.95); stand(216.5, 297, [GIRL], 0, 2.6); stand(238, 341.5, [BOY], 0, 1.2);
  (window as any).__crowd = { busy, ways, free }; return { ways, free };
}

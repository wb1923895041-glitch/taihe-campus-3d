import * as THREE from 'three';
import type { Cell } from './plan';
import { fitPoint, roomOf, unfitPoint, type Kit, type RoomSort } from './kit';
import { places } from './furn';
import { BOYS, GIRLS, type People, type Pose, type Someone } from './people';

/* Who sits in the furnished rooms: a class with its teacher, a laboratory group, teachers at their desks. Only the rooms the visitor
   can see are filled, the nearest one completely. Class sizes and faces are made up. Places follow the Blender room (interiors.py). */
type Seat = { x: number; z: number; to: number; pose: Pose; who: number; clip?: string };
const r01 = (n: number) => { const v = Math.sin(n * 127.1 + 11.3) * 43758.5453; return v - Math.floor(v); };
const hash = (c: Cell) => { let h = c.f * 31 + c.x0 * 7.3 + c.z0 * 3.1; for (const ch of c.hull.id) h = (h * 33 + ch.charCodeAt(0)) % 9973; return Math.abs(h); };
const BOY = -1, GIRL = -2, MR = 5, MS = 6;

/** kit coordinates of every place; `to` is the way they face (0 = +z, turning toward +x) */
function seats(c: Cell): Seat[] {
  const s: Seat[] = [], h = hash(c), W = -Math.PI / 2; if (c.kind === 'class') {
    s.push({ x: 0.78, z: -3.1 - r01(h) * 1.2, to: Math.PI / 2 + 0.1, pose: 'teach', who: r01(h + 1) < 0.5 ? MR : MS });
    for (let row = 0; row < 7; row++) for (let p = 0; p < 4; p++) for (const o of [0.3, 0.9]) { const n = h + row * 8 + p * 2 + o; if (r01(n) < 0.1) continue; s.push({ x: 1.95 + row * 0.98 + 0.43, z: -(0.8 + p * 1.75 + o), to: W + (r01(n + 5) - 0.5) * 0.16, pose: 'sit', who: r01(n + 9) < 0.5 ? BOY : GIRL }); }
  } else if (c.kind === 'lab') { s.push({ x: 21.4, z: -4.0, to: Math.PI / 2, pose: 'teach', who: MS });
    for (let row = 0; row < 4; row++) for (const y of [2.2, 5.8]) for (const e of [-1, 1]) for (const k of [0, 1]) { const n = h + row * 16 + y * 3 + e + k * 7; if (r01(n) < 0.3) continue; s.push({ x: 20.48 + 3.2 + row * 2.1 + e * 0.95, z: -(y - 0.7 + k * 1.2), to: e > 0 ? W : -W, pose: 'sit', who: r01(n + 9) < 0.5 ? BOY : GIRL }); }
  } else if (c.kind === 'office') for (const cy of [2.3, 5.4]) for (let i = 0; i < 3; i++) for (const e of [-1, 1]) { const n = h + cy * 9 + i * 3 + e; if (r01(n) < 0.45) continue; s.push({ x: 32.72 + 1.6 + i * 1.6 + 0.7, z: -(cy + e * 1.0), to: e > 0 ? 0 : Math.PI, pose: 'sit', who: r01(n + 3) < 0.5 ? MR : MS }); }
  return s;
}

export function fill(people: People, rooms: Cell[], kit: Kit, most = 118) {
  const list: Someone[] = []; let left = most; const usable = rooms.filter(c => c.kind === 'class' || c.kind === 'lab' || c.kind === 'office' || c.kind === 'read' || c.kind === 'art' || c.kind === 'mess' || c.kind === 'bureau');
  usable.slice(0, 5).forEach((c, i) => {
    if (c.kind === 'read' || c.kind === 'art' || c.kind === 'mess' || c.kind === 'bureau') { const staff = c.kind === 'bureau' || (c.hull.id === 'westN' && c.f === 2); // readers here and there, a writing class nearly full; no more than a dozen, all plain furniture in the cell's own metres
      const h = hash(c), turn = Math.atan2(-c.m.elements[2], c.m.elements[0]), all = places(c).filter((_, k) => r01(h + k * 5.3) < (c.kind === 'art' ? 0.75 : c.kind === 'mess' ? 1 : 0.45)).slice(0, c.kind === 'mess' ? 60 : i < 2 ? 14 : 6);
      for (const [k, [x, z, to]] of all.entries()) { if (left-- <= 0) return; const n = h + k * 3.7, l = kit.hall(new THREE.Vector3(x, 1.05, z), c.light), pos = new THREE.Vector3(x, 0, z).applyMatrix4(c.m); list.push(people.make(staff ? (r01(n + 1) < 0.5 ? MR : MS) : [...BOYS, ...GIRLS][Math.floor(r01(n + 1) * 6)], { pose: 'sit', pos, yaw: to + turn + (r01(n + 5) - 0.5) * 0.16, phase: r01(n + 2), rate: 0.85 + r01(n + 4) * 0.3, glow: l.col, way: l.dir.clone().transformDirection(c.m) }, Math.round(n * 10))); }
      return; }
    const all = seats(c), take = i < 2 ? all : all.filter((_, k) => k % 2 === 0), kind = c.kind as RoomSort, fit = roomOf(kind, c).fit, turn = Math.atan2(-c.m.elements[2], c.m.elements[0]), h = hash(c);
    if (take.length > left && i > 0) return;
    for (const [k, s] of take.entries()) {
      if (left-- <= 0) return; const n = h + k * 3.7, body = s.who >= 0 ? s.who : s.who === BOY ? BOYS[Math.floor(r01(n) * 2)] : GIRLS[Math.floor(r01(n) * 4)], pos = fitPoint(kind, fit, new THREE.Vector3(s.x, 0, s.z)), head = pos.clone().setY(s.pose === 'sit' ? 1.05 : 1.4), l = kit.sample(unfitPoint(kind, fit, head), undefined, c.light, c.flip);
      if (s.pose === 'teach' && c.kind === 'class') pos.y = 0.15;
      list.push(people.make(body, { pose: s.pose, pos: pos.applyMatrix4(c.m), yaw: s.to + turn, phase: r01(n + 2), rate: 0.85 + r01(n + 4) * 0.3, glow: l.col, way: l.dir.clone().transformDirection(c.m) }, Math.round(n * 10)));
    }
  });
  people.guests = list;
}

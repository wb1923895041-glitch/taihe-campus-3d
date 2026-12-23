import type { Cell } from './plan';

/* Plain furniture for the rooms without a Blender kit. What stands in them is assumed, not surveyed: the usual things for the use of the room.
   Boxes are [x0, y0, z0, x1, y1, z1, colour] in the cell's own frame; rectangles that block the way go to cell.solid. */
export type Bx = [number, number, number, number, number, number, number];
const WOOD = 0xb08a5a, PALE = 0xd9cdb8, STEEL = 0x9aa3a8, DARK = 0x2b2f33, BLUE = 0x3a5f94, WHITE = 0xe9ebe8, GREY = 0xb9bebf, RED = 0x9c2b22, GREEN = 0x3c6b4c, CARD = 0xb8935f, CLOTH = [0x5b7fae, 0x88a06a, 0xb77f86, 0xa9a08c];

export function furnish(c: Cell): Bx[] {
  const B: Bx[] = [], S: number[][] = [], { L, D, H } = c, rnd = (i: number) => { const v = Math.sin(i * 91.7 + c.x0 * 3.1 + c.z0 * 7.7 + c.f * 13.3) * 43758.5; return v - Math.floor(v); };
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: number) => { B.push([Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), k]); };
  const solid = (x0: number, z0: number, x1: number, z1: number) => S.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
  const table = (x0: number, z0: number, x1: number, z1: number, h: number, k: number) => { box(x0, h - 0.035, z0, x1, h, z1, k); for (const x of [x0 + 0.04, x1 - 0.08]) for (const z of [z0 + 0.04, z1 - 0.08]) box(x, 0, z, x + 0.04, h - 0.035, z + 0.04, STEEL); solid(x0, z0, x1, z1); };
  /** seat centre and the way the back rest lies: 0 +z, 1 +x, 2 -z, 3 -x */
  const chair = (x: number, z: number, back: number, k = DARK) => { box(x - 0.21, 0.43, z - 0.21, x + 0.21, 0.47, z + 0.21, k); for (const a of [-0.18, 0.15]) for (const b of [-0.18, 0.15]) box(x + a, 0, z + b, x + a + 0.03, 0.43, z + b + 0.03, STEEL); const n = back === 0 || back === 1 ? 1 : -1; if (back % 2 === 0) box(x - 0.2, 0.5, z + n * 0.19, x + 0.2, 0.86, z + n * 0.22, k); else box(x + n * 0.19, 0.5, z - 0.2, x + n * 0.22, 0.86, z + 0.2, k); };
  /** doors in a wall keep a clear strip in front of them */
  const free = (w: 'C' | 'W' | 'A' | 'B', a: number, b: number) => c.gaps[w].every(g => g.k === 'win' || g.k === 'pane' || g.b < a - 0.15 || g.a > b + 0.15);
  const cupboard = (x: number, w: number, side: 'W' | 'C', h = 1.85) => { if (!free(side, x, x + w)) return; const z0 = side === 'C' ? -D + 0.02 : -0.44, z1 = z0 + 0.42, f = side === 'C' ? z1 : z0, s = side === 'C' ? 1 : -1; box(x, 0.05, z0, x + w, h, z1, GREY); box(x + w / 2 - 0.005, 0.08, f, x + w / 2 + 0.005, h - 0.03, f + s * 0.004, DARK); for (const e of [-1, 1]) box(x + w / 2 + e * 0.07 - 0.01, h * 0.5, f, x + w / 2 + e * 0.07 + 0.01, h * 0.5 + 0.12, f + s * 0.02, DARK); solid(x, z0, x + w, z1); };

  if (c.kind === 'strip') { // teachers' desks under the windows, cupboards along the inner wall
    const n = Math.floor((L - 0.5) / 1.62), z = -0.42;
    for (let i = 0; i < n; i++) { const x = 0.25 + i * ((L - 0.5) / n), w = 1.35; if (!free('W', x, x + w)) continue;
      table(x, z - 0.66, x + w, z, 0.75, PALE); box(x + w - 0.42, 0.06, z - 0.6, x + w - 0.04, 0.66, z - 0.08, GREY); box(x + 0.38, 0.86, z - 0.2, x + 0.92, 1.2, z - 0.16, DARK); box(x + 0.6, 0.75, z - 0.22, x + 0.7, 0.87, z - 0.16, DARK); box(x + 0.4, 0.75, z - 0.52, x + 0.84, 0.765, z - 0.38, DARK);
      for (let q = 0; q < 4; q++) { const h = 0.75 + q * 0.028; box(x + 0.06 + rnd(i * 9 + q) * 0.03, h, z - 0.4, x + 0.3, h + 0.026, z - 0.1, [WHITE, RED, BLUE, PALE][Math.floor(rnd(i * 5 + q) * 4)]); }
      if (D > 2.3) chair(x + 0.65, z - 0.98, 2); }
    if (D > 2.5) for (let x = 0.4; x < L - 1.3; x += 0.95) cupboard(x, 0.9, 'C');
  } else if (c.kind === 'meeting') {
    const x0 = 1.5, x1 = L - 1.1, zc = -D / 2 + 0.1, w = Math.min(1.3, D - 2.6); if (x1 > x0 + 1 && w > 0.5) { table(x0, zc - w / 2, x1, zc + w / 2, 0.75, WOOD); for (let x = x0 + 0.45; x < x1 - 0.2; x += 0.75) { chair(x, zc + w / 2 + 0.33, 0, BLUE); chair(x, zc - w / 2 - 0.33, 2, BLUE); } }
    box(0.01, 0.95, -D / 2 - 1.1, 0.04, 2.15, -D / 2 + 1.1, WHITE); box(0.01, 0.9, -D / 2 - 1.14, 0.06, 0.95, -D / 2 + 1.14, STEEL);
  } else if (c.kind === 'store') {
    for (const x of [0.04, L - 0.49]) { if (!free(x < 1 ? 'A' : 'B', -D, 0) || (x < 1 ? !free('C', x, x + 0.5) : L < 2.2)) continue; const z0 = -D + (x < 1 ? 1.5 : 0.2), z1 = -0.3; if (z1 - z0 < 0.8) continue; for (let l = 0; l < 4; l++) { const y = 0.12 + l * 0.55; box(x, y, z0, x + 0.45, y + 0.03, z1, STEEL); for (let z = z0 + 0.05, i = 0; z < z1 - 0.4; i++) { const w = 0.3 + rnd(i + l * 17 + x) * 0.25; if (rnd(i * 3 + l) > 0.25) box(x + 0.04, y + 0.03, z, x + 0.41, y + 0.2 + rnd(i * 7 + l) * 0.26, z + w, [CARD, CARD, GREEN, WHITE, BLUE][Math.floor(rnd(i * 11 + l) * 5)]); z += w + 0.06; } } for (const z of [z0, z1 - 0.04]) for (const a of [0, 0.42]) box(x + a, 0, z, x + a + 0.03, 2.1, z + 0.04, DARK); solid(x, z0, x + 0.45, z1); }
  } else if (c.kind === 'wc') { // cubicles along the window wall, basins near the door
    // an inner room is entered from the other side, so everything stands the other way round there
    const turned = !free('W', 0, L), box0 = box, solid0 = solid, both = turned && !free('C', 0, L), near: 'W' | 'C' = turned ? 'W' : 'C';
    { const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: number) => turned ? box0(x0, y0, -D - z0, x1, y1, -D - z1, k) : box0(x0, y0, z0, x1, y1, z1, k), solid = (x0: number, z0: number, x1: number, z1: number) => turned ? solid0(x0, -D - z0, x1, -D - z1) : solid0(x0, z0, x1, z1);
    const n = Math.max(1, Math.floor((L - 0.1) / 0.98)), w = (L - 0.06) / n, d = Math.min(1.25, D - 1.5);
    if (d > 0.8 && !both) { for (let i = 0; i <= n; i++) box(0.02 + i * w, 0.12, -d, 0.045 + i * w, 1.85, -0.03, BLUE); for (let i = 0; i < n; i++) { const x = 0.045 + i * w; box(x + 0.02, 0.12, -d - 0.02, x + w * 0.24, 1.85, -d, BLUE); box(x + w * 0.24, 0.14, -d - 0.015, x + w * 0.24 + 0.6 * w, 1.8, -d + 0.01, PALE); box(x + w / 2 - 0.22, 0, -0.85, x + w / 2 + 0.22, 0.16, -0.25, WHITE); } solid(0, -d - 0.02, L, 0); }
    if (free('B', -D, -d)) { const z0 = -D + 0.15, z1 = -d - 0.35; if (z1 - z0 > 0.6 && free(near, L - 0.6, L)) { box(L - 0.55, 0.72, z0, L - 0.02, 0.82, z1, WHITE); box(L - 0.5, 0, z0 + 0.05, L - 0.1, 0.72, z1 - 0.05, GREY); for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.7) { box(L - 0.12, 0.82, z - 0.012, L - 0.09, 1.0, z + 0.012, STEEL); box(L - 0.24, 0.98, z - 0.012, L - 0.09, 1.0, z + 0.012, STEEL); } box(L - 0.03, 1.15, z0, L - 0.015, 1.9, z1, 0xa9bcc4); solid(L - 0.55, z0, L, z1); } } }
  } else if (c.kind === 'dorm') { // bunk beds along both walls, a table by the window
    for (const x of [0.04, L - 0.96]) { if (x > 1 && L < 2.6) break; for (let z = -0.35; z > -D + 2.5; z -= 2.12) { const z0 = z - 2.0; for (const y of [0.42, 1.55]) { box(x, y - 0.06, z0, x + 0.92, y, z, STEEL); box(x + 0.02, y, z0 + 0.02, x + 0.9, y + 0.09, z - 0.02, WHITE); box(x + 0.02, y + 0.09, z0 + 0.55, x + 0.9, y + 0.15, z - 0.02, CLOTH[Math.floor(rnd(z + y + x) * 4)]); box(x + 0.15, y + 0.09, z0 + 0.06, x + 0.77, y + 0.2, z0 + 0.42, WHITE); } for (const a of [0, 0.88]) for (const b of [z0, z - 0.04]) box(x + a, 0, b, x + a + 0.04, 1.95, b + 0.04, STEEL); box(x < 1 ? x + 0.88 : x, 1.72, z0 + 0.3, x < 1 ? x + 0.91 : x + 0.03, 1.76, z, STEEL); solid(x, z0, x + 0.92, z); } }
    if (L > 3) table(L / 2 - 0.35, -1.2, L / 2 + 0.35, -0.1, 0.75, WOOD);
  } else if (c.kind === 'shed') {
    for (let x = 1.4; x < L - 2.2; x += 2.6) for (const z of [-D / 2 + 1.9, -D / 2 - 1.9]) { if (z > -0.9 || z < -D + 1.6 || !free('C', x, x + 1.8) && z < -D + 2.2) continue; table(x, z - 0.35, x + 1.8, z + 0.35, 0.75, WOOD); for (const s of [-1, 1]) { box(x, 0.41, z + s * 0.62 - 0.14, x + 1.8, 0.45, z + s * 0.62 + 0.14, WOOD); for (const e of [x + 0.1, x + 1.65]) box(e, 0, z + s * 0.62 - 0.1, e + 0.05, 0.41, z + s * 0.62 + 0.1, STEEL); } solid(x, z - 0.76, x + 1.8, z + 0.76); }
  } else if (c.kind === 'hall') {
    if (free('A', -D, 0) && !c.gaps.A.length && D > 3) { box(0.005, 1.0, -D / 2 - 1.2, 0.03, 2.1, -D / 2 + 1.2, STEEL); box(0.03, 1.05, -D / 2 - 1.15, 0.035, 2.05, -D / 2 + 1.15, GREEN); }
  }
  void H; c.solid = S; return B;
}

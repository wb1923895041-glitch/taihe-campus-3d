import type { PieceSpec } from './sandbox';

/* More things to knock down on the open grounds, besides the four of sandbox.ts: a long row of dominoes that winds its way, ten posts to bowl at,
   a tower of light boxes and a castle. Made up for the game, like the others: none of it stands at the school. (sx, sy): survey metres. */
export type Build = { id: string; name: string; sx: number; sy: number; build: (cx: number, cy: number, cz: number, push: (p: PieceSpec) => void) => void };
type C3 = [number, number, number];
const RAINBOW: C3[] = [[0.80, 0.09, 0.08], [0.90, 0.34, 0.05], [0.92, 0.66, 0.06], [0.16, 0.56, 0.20], [0.07, 0.42, 0.74], [0.20, 0.20, 0.62], [0.50, 0.16, 0.58]];

/** the winding way of the long row, metres from its middle; the first stone stands at the south end. Two gaps part it in three: each part begins
    with a stone that turns its face to the ring of the contest, or a ball would only push it aside. */
export function snake(): { x: number; z: number; ry: number }[] {
  const out: { x: number; z: number; ry: number }[] = [], at = (t: number) => [Math.sin(t * Math.PI * 2.2) * 5.2, 17 - 34 * t]; let last = at(0), run = 0; const gap = 0.80;
  for (let i = 0; i <= 4000; i++) { const p = at(i / 4000), d = Math.hypot(p[0] - last[0], p[1] - last[1]); run += d; if (!i || run >= gap) { const q = at(Math.min(1, i / 4000 + 0.002)); out.push({ x: p[0], z: p[1], ry: Math.atan2(q[0] - p[0], q[1] - p[1]) }); run = 0; } last = p; }
  return out.filter((_, i) => i !== 9 && i !== 10 && i !== 31 && i !== 32);
}

export const BUILDS: Build[] = [
  { id: 'snake', name: '长龙骨牌', sx: 381, sy: 86, build: (cx, cy, cz, push) => snake().forEach((p, i) => push({ x: cx + p.x, y: cy + 0.72, z: cz + p.z, ry: p.ry, w: 0.74, h: 1.44, d: 0.16, mass: 38, kind: 'domino', color: RAINBOW[Math.floor(i / 3) % 7], metal: 0.06 })) },
  { id: 'pins', name: '十根木桩', sx: 322, sy: 44, build: (cx, cy, cz, push) => { for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) push({ x: cx + (i - row / 2) * 0.95, y: cy + 0.75, z: cz - row * 0.85, ry: 0, w: 0.32, h: 1.5, d: 0.32, mass: 2.2, kind: 'domino', color: row % 2 ? [0.80, 0.12, 0.10] : [0.82, 0.80, 0.74], metal: 0.06 }); } },
  { id: 'tower', name: '纸箱高塔', sx: 364, sy: 44, build: (cx, cy, cz, push) => { const S = 0.8; for (let f = 0; f < 8; f++) { const n = f < 5 ? 2 : 1; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) push({ x: cx + (i - (n - 1) / 2) * (S + 0.03), y: cy + S * (f + 0.5) + f * 0.004, z: cz + (j - (n - 1) / 2) * (S + 0.03), ry: n === 1 ? (f % 2) * 0.12 : 0, w: S, h: S, d: S, mass: 8, kind: 'wood', color: f % 2 ? [0.62, 0.45, 0.25] : [0.72, 0.55, 0.33], metal: 0.25 }); } } },
  { id: 'castle', name: '积木城堡', sx: 306, sy: 122, build: (cx, cy, cz, push) => {
    const wall: C3 = [0.66, 0.60, 0.50], top: C3 = [0.70, 0.16, 0.12], B = 0.9, H = 0.55;
    for (const x of [-2.7, 2.7]) for (const z of [-1.8, 1.8]) { for (let f = 0; f < 5; f++) push({ x: cx + x, y: cy + H * (f + 0.5) + f * 0.004, z: cz + z, ry: (f % 2) * Math.PI / 2, w: B, h: H, d: B, mass: 62, kind: 'brick', color: wall, metal: 0.05 }); push({ x: cx + x, y: cy + H * 5 + 0.38, z: cz + z, ry: Math.PI / 4, w: 0.8, h: 0.7, d: 0.8, mass: 26, kind: 'domino', color: top, metal: 0.06 }); }
    for (const z of [-1.8, 1.8]) for (let f = 0; f < 3; f++) for (let i = 0; i < 4; i++) { if (z > 0 && f < 2 && (i === 1 || i === 2)) continue; if (z > 0 && f === 2 && i > 0 && i < 3) { if (i === 1) push({ x: cx, y: cy + H * 2.5 + 0.01, z: cz + z, ry: 0, w: 4.2, h: H, d: 0.5, mass: 70, kind: 'wood', color: [0.5, 0.34, 0.18], metal: 0.25 }); continue; } if (z > 0 && f === 2) continue; push({ x: cx - 1.68 + i * 1.12, y: cy + H * (f + 0.5) + f * 0.004, z: cz + z, ry: 0, w: 1.08, h: H, d: 0.5, mass: 46, kind: 'brick', color: wall, metal: 0.05 }); }
    for (const x of [-2.7, 2.7]) for (let f = 0; f < 3; f++) for (let i = 0; i < 2; i++) push({ x: cx + x, y: cy + H * (f + 0.5) + f * 0.004, z: cz - 0.66 + i * 1.32, ry: Math.PI / 2, w: 1.28, h: H, d: 0.5, mass: 46, kind: 'brick', color: wall, metal: 0.05 });
  } },
];

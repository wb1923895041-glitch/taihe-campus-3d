import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* Shapes of ordinary cars and e-bikes, built from side profiles. Nobody's make or model: only the usual proportions.
   Local space: +z is forward, y up, the ground is y = 0. What is paint, glass, lamp or seam is decided per pixel (traffic.ts). */
export type CarSpec = {
  name: string; L: number; W: number; wheel: number; base: number; mid: number; // mid: where the middle between the axles lies
  top: [number, number][]; belt: [number, number]; lean: number; sill: number;   // roofline z,y from tail to nose; belt line height at the tail and at the cowl
  side: [number, number, number]; screen: [number, number]; back: [number, number]; // side windows from, post, to; windscreen from, to; rear window from, to
};
export const CARS: CarSpec[] = [
  { name: 'sedan', L: 4.72, W: 1.83, wheel: 0.335, base: 2.74, mid: 0.02, belt: [0.97, 0.90], lean: 0.46, sill: 0.225,
    top: [[-2.36, 0.93], [-2.24, 1.035], [-1.86, 1.075], [-1.62, 1.12], [-1.05, 1.36], [-0.55, 1.448], [0, 1.462], [0.38, 1.425], [0.85, 1.19], [1.22, 0.985], [1.36, 0.955], [1.75, 0.905], [2.1, 0.82], [2.28, 0.74], [2.36, 0.66]], side: [-1.42, -0.12, 1.02], screen: [0.42, 1.20], back: [-1.66, -0.98] },
  { name: 'suv', L: 4.62, W: 1.87, wheel: 0.365, base: 2.69, mid: 0.02, belt: [1.12, 1.07], lean: 0.36, sill: 0.265,
    top: [[-2.31, 1.02], [-2.27, 1.16], [-2.16, 1.36], [-1.98, 1.58], [-1.80, 1.655], [-1.2, 1.70], [-0.4, 1.70], [0.2, 1.655], [0.52, 1.52], [1.0, 1.265], [1.24, 1.15], [1.4, 1.125], [1.8, 1.09], [2.08, 1.03], [2.24, 0.94], [2.31, 0.83]], side: [-1.80, -0.16, 1.04], screen: [0.44, 1.22], back: [-2.22, -1.96] },
  { name: 'van', L: 4.42, W: 1.70, wheel: 0.315, base: 2.74, mid: 0.05, belt: [1.04, 1.02], lean: 0.20, sill: 0.235,
    top: [[-2.21, 1.00], [-2.19, 1.25], [-2.12, 1.55], [-2.02, 1.715], [-1.85, 1.765], [-0.8, 1.79], [0.2, 1.775], [0.62, 1.71], [0.95, 1.50], [1.40, 1.16], [1.55, 1.075], [1.72, 1.02], [2.0, 0.93], [2.15, 0.82], [2.21, 0.70]], side: [-1.90, 0.12, 1.36], screen: [0.74, 1.52], back: [-2.17, -2.06] },
];
/** kinds of surface handed to the shader */
const PART = { side: 0, house: 1, top: 2, cap: 3, dark: 4, tyre: 5, rim: 6, mirror: 7 } as const;
const sat = (x: number) => Math.min(1, Math.max(0, x));

function smoothTable(p: [number, number][]) { // monotone cubic through the points
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (x: number) => { if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (p[i + 1][0] < x) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t), c = -t * t * (1 - t); return p[i][1] * (1 - a) + p[i + 1][1] * a + h * (m[i] * b + m[i + 1] * c); };
}

/** surfaces are collected as grids: positions, kind of surface and two distances that tell the shader where on it a pixel lies */
type Pt = { x: number; y: number; a: number; b: number };
class Sheets {
  pos: number[] = []; zone: number[] = [];
  grid(rows: { p: number[]; a: number; b: number }[][], kind: number, flip: boolean) {
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[i].length - 1; j++) {
      const q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]]; if (flip) { [q[1], q[2]] = [q[2], q[1]]; [q[4], q[5]] = [q[5], q[4]]; }
      for (const v of q) { this.pos.push(...v.p); this.zone.push(kind, v.a, v.b); }
    }
  }
  geo(crease: number) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('zone', new THREE.Float32BufferAttribute(this.zone, 3)); g.setAttribute('hub', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3 * 2), 2)); return toCreasedNormals(g, crease); }
}
function tag(g: THREE.BufferGeometry, kind: number, hub: [number, number] = [0, 0], a = 0) { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, z = new Float32Array(n * 3), h = new Float32Array(n * 2); for (let i = 0; i < n; i++) { z.set([kind, a, 0], i * 3); h.set(hub, i * 2); } q.deleteAttribute('uv'); q.setAttribute('zone', new THREE.BufferAttribute(z, 3)); q.setAttribute('hub', new THREE.BufferAttribute(h, 2)); return q; }

export function carGeometry(c: CarSpec, fine: boolean) {
  const S = new Sheets(), zr = -c.L / 2, zf = c.L / 2, W = c.W / 2, H = smoothTable(c.top), wheels = [c.mid - c.base / 2, c.mid + c.base / 2], Ra = c.wheel + 0.055;
  // stations along the car: even ones, more where the roofline bends, and the outline of each wheel arch
  const zs: { z: number; arch: number }[] = [], arcN = fine ? 14 : 6, inArch = (z: number) => wheels.some(w => Math.abs(z - w) < Ra + 0.02);
  const plain = fine ? 46 : 20; for (let i = 0; i <= plain; i++) { const z = zr + 0.17 + (c.L - 0.34) * i / plain; if (!inArch(z)) zs.push({ z, arch: -1 }); }
  if (fine) for (const [z] of c.top) if (z > zr + 0.2 && z < zf - 0.2 && !inArch(z)) zs.push({ z: z + 1e-3, arch: -1 });
  wheels.forEach((w, k) => { zs.push({ z: w - Ra - 0.004, arch: -1 }, { z: w + Ra + 0.004, arch: -1 }); for (let i = 0; i <= arcN; i++) zs.push({ z: w - Ra * Math.cos(i / arcN * Math.PI), arch: k }); });
  const round = fine ? 6 : 3; for (let i = 0; i < round; i++) { const u = Math.sin(((i + 1) / round) * Math.PI / 2); zs.push({ z: zf - 0.17 + 0.17 * u, arch: -1 }, { z: zr + 0.17 - 0.17 * u, arch: -1 }); }
  zs.sort((a, b) => a.z - b.z);
  const nSide = fine ? 8 : 3, nHouse = fine ? 4 : 1, nBend = fine ? 5 : 2, nTop = fine ? 6 : 2;
  const width = (z: number) => { const f = sat((z - 1.1) / (zf - 1.1)), r = sat((-1.2 - z) / (-1.2 - zr)); let w = W * (1 - 0.115 * f ** 2.4 - 0.075 * r ** 2.4); const e = Math.min(zf - z, z - zr); if (e < 0.17) { const u = 1 - e / 0.17; w -= 0.17 * (1 - Math.sqrt(Math.max(0, 1 - u * u))); } return w; };
  const beltAt = (z: number) => c.belt[0] + (c.belt[1] - c.belt[0]) * sat((z - zr) / (1.3 - zr));
  // nose and tail lean back towards bonnet and road
  const bend = (x: number, y: number, z: number): number[] => { const f = sat((z - (zf - 0.5)) / 0.5), r = sat((zr + 0.5 - z) / 0.5), low = sat((0.46 - y) / 0.3); const bulge = 0.10 * sat(1 - (x / (W * 0.78)) ** 2) * sat((y - 0.1) / 0.2); return [x, y, z + (f * f - r * r) * bulge - f * f * (0.16 * sat((y - 0.52) / 0.35) ** 2 + 0.07 * low * low) + r * r * (0.05 * sat((y - 0.6) / 0.35) ** 2 + 0.08 * low * low)]; };
  const sec = zs.map(({ z, arch }) => {
    const h = H(z), belt = Math.min(beltAt(z), h - 0.075), w = width(z), k = sat((h - belt - 0.08) / 0.28), yc = h - 0.05 - 0.055 * k; let y0 = c.sill + 0.02 * sat((Math.abs(z) - 1.7) / 0.5);
    if (arch >= 0) { const d = z - wheels[arch]; y0 = c.wheel + Math.sqrt(Math.max(0, Ra * Ra - d * d)); }
    const xs = (y: number) => { const lo = sat((0.56 - y) / 0.36), hi = sat((y - 0.60) / 0.42); let x = w * (1 - 0.055 * lo * lo - 0.055 * hi * hi); for (const q of wheels) x += 0.014 * Math.exp(-(((Math.hypot(z - q, y - c.wheel) - Ra) / 0.045) ** 2)); return x; };
    const xb = xs(belt) - 0.012 * k, xc = xb - (yc - belt) * c.lean, side: Pt[] = [], house: Pt[] = [], top: Pt[] = [], x1 = xc - 0.055 - 0.05 * k;
    for (let j = 0; j <= nSide; j++) { const y = y0 + (belt - y0) * j / nSide; side.push({ x: xs(y), y, a: y - belt, b: 0 }); }
    for (let j = 0; j <= nHouse; j++) { const y = belt + (yc - belt) * j / nHouse; house.push({ x: j ? xb - (y - belt) * c.lean : xs(belt), y, a: y - belt, b: yc - y }); }
    const crown = 0.018 + 0.02 * k, ye = h - crown; // bend from the side into the roof, then a shallow crown
    for (let j = 0; j <= nBend; j++) { const t = j / nBend * Math.PI / 2; top.push({ x: x1 + (xc - x1) * Math.cos(t), y: yc + (ye - yc) * Math.sin(t), a: 0, b: h }); }
    for (let j = 1; j <= nTop; j++) { const t = j / nTop; top.push({ x: x1 * (1 - t), y: ye + crown * (1 - (1 - t) ** 2), a: 0, b: h }); }
    for (const q of top) q.a = xc - q.x; return { z, side, house, top };
  });
  for (const sd of [1, -1]) for (const [name, kind] of [['side', PART.side], ['house', PART.house], ['top', PART.top]] as const) S.grid(sec.map(s => s[name].map(q => ({ p: bend(q.x * sd, q.y, s.z), a: q.a, b: q.b }))), kind, sd > 0);
  // nose and tail faces
  for (const [s, dir] of [[sec[sec.length - 1], 1], [sec[0], -1]] as const) {
    const rows = [...s.side, ...s.house.slice(1), ...s.top.slice(1, nBend + 1)], nx = fine ? 10 : 4, y1 = rows[rows.length - 1].y, yt = s.top[s.top.length - 1].y;
    S.grid(rows.map((q, j) => Array.from({ length: nx + 1 }, (_, i) => { const u = -1 + 2 * i / nx, p = bend(q.x * u, q.y + (j === rows.length - 1 ? (yt - y1) * (1 - u * u) : 0), s.z); return { p, a: u, b: 0 }; })), PART.cap, dir > 0);
  }
  const out = [S.geo(0.62)];
  // under the body and in the wheel arches: black
  out.push(tag(new THREE.BoxGeometry(c.W - 0.34, 0.12, c.L - 0.5).translate(0, c.sill + 0.07, 0), PART.dark));
  for (const w of wheels) for (const sd of [1, -1]) {
    if (fine) out.push(tag(new THREE.CylinderGeometry(Ra + 0.004, Ra + 0.004, 0.42, 20, 1, true).rotateZ(Math.PI / 2).translate(sd * (W - 0.235), c.wheel, w), PART.dark));
    out.push(tag(new THREE.CircleGeometry(Ra + 0.004, fine ? 20 : 8).rotateY(sd * Math.PI / 2).translate(sd * (W - (fine ? 0.44 : 0.12)), c.wheel, w), PART.dark));
    const r = c.wheel, tw = 0.105, seg = fine ? 36 : 12, x = sd * (W - 0.035 - tw), lathe = (p: number[][], part: number, a = 0) => out.push(tag(new THREE.LatheGeometry(p.map(([u, v]) => new THREE.Vector2(u, v)), seg).rotateZ(-sd * Math.PI / 2).translate(x, r, w), part, [r, w], a));
    lathe(fine ? [[r * 0.70, tw * 0.82], [r * 0.80, tw], [r * 0.93, tw * 0.98], [r * 0.985, tw * 0.80], [r, tw * 0.5], [r, -tw * 0.5], [r * 0.985, -tw * 0.80], [r * 0.9, -tw]] : [[r * 0.70, tw * 0.8], [r * 0.95, tw], [r, tw * 0.6], [r, -tw]], PART.tyre);
    lathe(fine ? [[0.001, tw * 0.62], [r * 0.18, tw * 0.60], [r * 0.30, tw * 0.48], [r * 0.62, tw * 0.62], [r * 0.69, tw * 0.80], [r * 0.72, tw * 0.84]] : [[0.001, tw * 0.6], [r * 0.72, tw * 0.8]], PART.rim, r * 0.72);
  }
  if (fine) for (const sd of [1, -1]) { // door mirrors
    const z = c.side[2] - 0.10, y = beltAt(z) + 0.085, g = new THREE.SphereGeometry(1, 14, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.7; p.setXYZ(i, f(p.getX(i)) * 0.115, f(p.getY(i)) * 0.075, Math.max(p.getZ(i), -0.45) * 0.085); } g.computeVertexNormals();
    out.push(tag(g.translate(sd * (W + 0.075), y, z), PART.mirror), tag(new THREE.BoxGeometry(0.12, 0.03, 0.05).translate(sd * (W - 0.03), y - 0.055, z + 0.02), PART.dark));
  }
  const g = mergeGeometries(out)!; out.forEach(q => q.dispose()); return g;
}

/* ---- e-bikes and riders: round forms melted together (a distance field turned into a mesh) ---- */
type V = [number, number, number];
type Blob = { a: V; b: V; r: number; s: number; col: number; flat?: V; box?: boolean }; // capsule from a to b, radius r at a and s at b; flat: an ellipsoid of these half axes
/** colours: 0 painted shell, 1 black plastic, 2 seat, 3 jacket, 4 trousers, 5 skin, 6 helmet, 7 metal, 8 headlamp, 9 tail lamp, 10 shoes, 11 visor */
const cap = (col: number, a: V, b: V, r: number, s = r): Blob => ({ a, b, r, s, col }), egg = (col: number, a: V, flat: V): Blob => ({ a, b: a, r: 1, s: 1, col, flat });
const both = (f: (s: number) => Blob[]) => [...f(1), ...f(-1)];
const box = (col: number, a: V, half: V, r: number, tilt = 0): Blob => ({ a, b: a, r, s: tilt, col, flat: half, box: true }); // rounded block, tilted backwards
const BIKE: Blob[] = [
  box(0, [0, 0.53, -0.40], [0.115, 0.145, 0.30], 0.075, -0.10), box(0, [0, 0.40, -0.22], [0.105, 0.12, 0.13], 0.05), box(1, [0, 0.245, 0.06], [0.10, 0.045, 0.27], 0.03), box(1, [0, 0.30, 0.08], [0.155, 0.018, 0.25], 0.015), // rear cowl, battery box, footboard
  box(0, [0, 0.60, 0.415], [0.165, 0.29, 0.028], 0.027, 0.16), box(0, [0, 0.46, 0.455], [0.085, 0.17, 0.05], 0.045, 0.16), box(0, [0, 0.945, 0.405], [0.115, 0.075, 0.075], 0.05, 0.25), box(8, [0, 0.915, 0.470], [0.075, 0.035, 0.024], 0.016, 0.25), box(1, [0, 1.005, 0.335], [0.085, 0.030, 0.045], 0.02, 0.6), // leg shield, head with its lamp and dial
  ...both(s => [cap(7, [s * 0.065, 0.52, 0.555], [s * 0.065, 0.23, 0.655], 0.020), cap(1, [s * 0.335, 1.035, 0.29], [s * 0.215, 1.03, 0.325], 0.022), cap(1, [s * 0.225, 1.03, 0.325], [0, 1.0, 0.375], 0.016), cap(1, [s * 0.23, 1.04, 0.345], [s * 0.29, 1.19, 0.35], 0.0095), box(1, [s * 0.30, 1.215, 0.345], [0.055, 0.034, 0.012], 0.011), cap(7, [s * 0.09, 0.71, -0.60], [s * 0.09, 0.74, -0.84], 0.012)]), cap(7, [-0.09, 0.74, -0.84], [0.09, 0.74, -0.84], 0.012),
  box(0, [0, 0.425, 0.655], [0.055, 0.016, 0.17], 0.015, 0.10), box(2, [0, 0.725, -0.33], [0.13, 0.045, 0.30], 0.04, -0.05), box(1, [0, 0.44, -0.70], [0.06, 0.012, 0.13], 0.011, 0.35), box(9, [0, 0.605, -0.70], [0.085, 0.028, 0.025], 0.018), cap(1, [0, 0.27, -0.45], [0, 0.25, -0.58], 0.05),
];
const RIDER: Blob[] = [
  egg(4, [0, 0.86, -0.30], [0.165, 0.115, 0.145]), cap(3, [0, 0.93, -0.29], [0, 1.24, -0.23], 0.135, 0.155), egg(3, [0, 1.31, -0.215], [0.195, 0.09, 0.105]), cap(5, [0, 1.36, -0.20], [0, 1.45, -0.18], 0.052, 0.05), egg(5, [0, 1.545, -0.155], [0.075, 0.105, 0.092]), egg(6, [0, 1.60, -0.175], [0.122, 0.115, 0.142]), egg(11, [0, 1.572, -0.052], [0.088, 0.05, 0.030]),
  ...both(s => [cap(4, [s * 0.095, 0.845, -0.24], [s * 0.115, 0.79, 0.15], 0.085, 0.063), cap(4, [s * 0.115, 0.78, 0.155], [s * 0.115, 0.42, 0.11], 0.060, 0.045), cap(10, [s * 0.115, 0.35, 0.07], [s * 0.12, 0.345, 0.24], 0.038, 0.034), cap(3, [s * 0.19, 1.29, -0.215], [s * 0.265, 1.06, -0.05], 0.058, 0.046), cap(3, [s * 0.265, 1.06, -0.05], [s * 0.30, 1.045, 0.27], 0.046, 0.034), egg(5, [s * 0.305, 1.045, 0.335], [0.032, 0.028, 0.045])]),
];
function away(b: Blob, x: number, y: number, z: number) {
  if (b.box) { const c = Math.cos(b.s), s = Math.sin(b.s), Y = y - b.a[1], Z = z - b.a[2], q = [Math.abs(x - b.a[0]) - b.flat![0] + b.r, Math.abs(Y * c - Z * s) - b.flat![1] + b.r, Math.abs(Y * s + Z * c) - b.flat![2] + b.r]; return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(...q), 0) - b.r; }
  if (b.flat) { const X = (x - b.a[0]) / b.flat[0], Y = (y - b.a[1]) / b.flat[1], Z = (z - b.a[2]) / b.flat[2], k = Math.sqrt(X * X + Y * Y + Z * Z), g = Math.hypot(X / b.flat[0], Y / b.flat[1], Z / b.flat[2]); return k < 1e-4 ? -Math.min(...b.flat) : k * (k - 1) / g; }
  const dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1], dz = b.b[2] - b.a[2], px = x - b.a[0], py = y - b.a[1], pz = z - b.a[2], t = sat((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1)); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (b.r + (b.s - b.r) * t);
}
/** each colour is a closed form of its own, so where two meet the edge is clean */
function melted(L: Blob[], cell: number) {
  const ext = (i: number, s: number) => Math[s < 0 ? 'min' : 'max'](...L.flatMap(b => { const e = b.box ? b.flat![i] + 0.12 : b.flat?.[i] ?? Math.max(b.r, b.s); return [b.a[i] + s * e, b.b[i] + s * e]; })) + s * cell * 2.2, lo = [0, 1, 2].map(i => ext(i, -1)), hi = [0, 1, 2].map(i => ext(i, 1)), n = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 1);
  const boxes = L.map(b => { const m = Math.max(b.r, b.s), e = b.box ? b.flat!.map(v => v + 0.12) : b.flat ?? [m, m, m]; return [0, 1, 2].flatMap(i => [Math.min(b.a[i], b.b[i]) - e[i] - 0.08, Math.max(b.a[i], b.b[i]) + e[i] + 0.08]); });
  const field = (x: number, y: number, z: number) => { let d = 0.2; for (let i = 0; i < L.length; i++) { const q = boxes[i]; if (x < q[0] || x > q[1] || y < q[2] || y > q[3] || z < q[4] || z > q[5]) continue; const e = away(L[i], x, y, z), k = 0.022, h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; } return d; };
  const f = new Float32Array(n[0] * n[1] * n[2]), at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k); f.fill(0.2);
  const all = L.map((_, i) => i); for (let k = 0; k < n[2]; k++) { // only the shapes whose box this line of points runs through
    const z = lo[2] + k * cell, slab = all.filter(i => z >= boxes[i][4] && z <= boxes[i][5]); if (!slab.length) continue;
    for (let j = 0; j < n[1]; j++) {
      const y = lo[1] + j * cell; if (!slab.some(i => y >= boxes[i][2] && y <= boxes[i][3])) continue;
      for (let i = 0; i < n[0]; i++) f[at(i, j, k)] = field(lo[0] + i * cell, y, z);
    }
  }
  const id = new Int32Array(f.length).fill(-1), P: number[] = [], N: number[] = [], corners = [0, 1, 2, 3, 4, 5, 6, 7].map(c => [c & 1, (c >> 1) & 1, c >> 2]), edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) { // one point per cell the surface passes through
    const o = at(i, j, k), first = f[o] > 0, X = 1, Y = n[0], Z = n[0] * n[1]; if (f[o + X] > 0 === first && f[o + Y] > 0 === first && f[o + X + Y] > 0 === first && f[o + Z] > 0 === first && f[o + X + Z] > 0 === first && f[o + Y + Z] > 0 === first && f[o + X + Y + Z] > 0 === first) continue;
    const v = corners.map(c => f[at(i + c[0], j + c[1], k + c[2])]); let x = 0, y = 0, z = 0, m = 0; for (const [a, b] of edges) if (v[a] > 0 !== v[b] > 0) { const t = v[a] / (v[a] - v[b]), A = corners[a], B = corners[b]; x += A[0] + (B[0] - A[0]) * t; y += A[1] + (B[1] - A[1]) * t; z += A[2] + (B[2] - A[2]) * t; m++; }
    const p = [lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell], e = 0.004, g = [field(p[0] + e, p[1], p[2]) - field(p[0] - e, p[1], p[2]), field(p[0], p[1] + e, p[2]) - field(p[0], p[1] - e, p[2]), field(p[0], p[1], p[2] + e) - field(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1, d = field(p[0], p[1], p[2]);
    id[at(i, j, k)] = P.length / 3; for (let q = 0; q < 3; q++) { P.push(p[q] - g[q] / l * d); N.push(g[q] / l); }
  }
  const F: number[] = [], quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; F.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const s = f[at(i, j, k)] <= 0;
    if (s !== f[at(i + 1, j, k)] <= 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s); if (s !== f[at(i, j + 1, k)] <= 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s); if (s !== f[at(i, j, k + 1)] <= 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s); }
  const g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], zone: number[] = [];
  for (const f of F) { const v = f * 3; pos.push(P[v], P[v + 1], P[v + 2]); nor.push(N[v], N[v + 1], N[v + 2]); zone.push(20 + L[0].col, 0, 0); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('zone', new THREE.Float32BufferAttribute(zone, 3)); g.setAttribute('hub', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
export function bikeGeometry(rider: boolean, cell: number) {
  const L = rider ? [...BIKE, ...RIDER] : BIKE, parts = [...new Set(L.map(b => b.col))].map(c => { const own = L.filter(b => b.col === c), thin = Math.min(...own.map(b => b.flat ? Math.min(...b.flat) : Math.min(b.r, b.s))); return melted(own, Math.max(Math.min(cell, thin * 1.1), cell * 0.5)); });
  const fine = cell < 0.03, seg = fine ? 28 : 12, wheel = (z: number) => [tag(new THREE.TorusGeometry(0.175, 0.045, fine ? 10 : 5, seg).rotateY(Math.PI / 2).translate(0, 0.22, z), PART.tyre, [0.22, z]), ...[1, -1].map(s => tag(new THREE.LatheGeometry([[0.001, 0.05], [0.05, 0.045], [0.06, 0.02], [0.15, 0.022]].map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateZ(-s * Math.PI / 2).translate(0, 0.22, z), PART.rim, [0.22, z], 0.16))];
  return mergeGeometries([...parts, ...wheel(0.655), ...wheel(-0.62)])!;
}

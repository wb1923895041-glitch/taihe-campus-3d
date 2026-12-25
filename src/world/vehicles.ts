import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { busCockpit, busGeometry } from './bus';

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
  { name: 'sport', L: 4.52, W: 1.96, wheel: 0.34, base: 2.66, mid: -0.02, belt: [0.84, 0.74], lean: 0.56, sill: 0.165,
    top: [[-2.26, 0.80], [-2.17, 0.905], [-1.92, 0.935], [-1.60, 0.985], [-1.10, 1.115], [-0.60, 1.185], [-0.22, 1.20], [0.10, 1.165], [0.62, 0.955], [0.95, 0.825], [1.30, 0.785], [1.70, 0.725], [2.03, 0.625], [2.19, 0.535], [2.26, 0.46]], side: [-1.20, -0.42, 0.74], screen: [0.06, 0.94], back: [-1.62, -0.66] },
  { name: 'bus', L: 7.80, W: 2.28, wheel: 0.44, base: 4.35, mid: 0.08, belt: [1.32, 1.28], lean: 0.10, sill: 0.36,
    top: [[-3.90, 1.35], [-3.86, 2.25], [-3.76, 2.66], [-3.52, 2.76], [-1.8, 2.78], [1.8, 2.78], [3.35, 2.74], [3.62, 2.52], [3.80, 1.90], [3.86, 1.32], [3.90, 0.95]], side: [-3.48, 0.10, 3.22], screen: [3.28, 3.82], back: [-3.85, -3.72] },
];
/** kinds 0,1,2 (sedan/suv/van) and 5,6 (sport/bus) are four-wheeled vehicles; 3,4 are e-bikes */
export const isCar = (kind: number) => kind < 3 || kind >= 5;
export const carSpec = (kind: number): CarSpec => CARS[kind >= 5 ? kind - 2 : Math.min(kind, 2)];
/** kinds of surface handed to the shader. For rim and everything after it the third number of `zone` names an extra that only some vehicles have (EXTRA); a rim
    with a radius (second number) gets its spokes painted, one without is plain metal */
export const PART = { side: 0, house: 1, top: 2, cap: 3, dark: 4, tyre: 5, rim: 6, mirror: 7, chrome: 8, black: 9, paint: 10, disc: 11, plate: 12, caliper: 13, sign: 14, cabin: 15 } as const; // cabin: what one sees from the driver's seat (second number: 0 dashboard, 1 seat, 2 floor, 3 dials, 4 screen, 5 grab rails)
/** which vehicles show a piece; decided from the vehicle's own number in the vertex shader (traffic.ts) */
export const EXTRA = { all: 0, fiveSpokes: 1, tenSpokes: 2, box: 3, basket: 4, parked: 5, quilt: 6 } as const;
export const sat = (x: number) => Math.min(1, Math.max(0, x));

export function smoothTable(p: [number, number][]) { // monotone cubic through the points
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (x: number) => { if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (p[i + 1][0] < x) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t), c = -t * t * (1 - t); return p[i][1] * (1 - a) + p[i + 1][1] * a + h * (m[i] * b + m[i + 1] * c); };
}

/** surfaces are collected as grids: positions, kind of surface and two distances that tell the shader where on it a pixel lies */
type Pt = { x: number; y: number; a: number; b: number };
export class Sheets {
  pos: number[] = []; zone: number[] = [];
  grid(rows: { p: number[]; a: number; b: number }[][], kind: number, flip: boolean) {
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[i].length - 1; j++) {
      const q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]]; if (flip) { [q[1], q[2]] = [q[2], q[1]]; [q[4], q[5]] = [q[5], q[4]]; }
      for (const v of q) { this.pos.push(...v.p); this.zone.push(kind, v.a, v.b); }
    }
  }
  geo(crease: number) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('zone', new THREE.Float32BufferAttribute(this.zone, 3)); g.setAttribute('hub', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3 * 2), 2)); return toCreasedNormals(g, crease); }
}
export function tag(g: THREE.BufferGeometry, kind: number, hub: [number, number] = [0, 0], a = 0, extra = 0) { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, z = new Float32Array(n * 3), h = new Float32Array(n * 2); for (let i = 0; i < n; i++) { z.set([kind, a, extra], i * 3); h.set(hub, i * 2); } q.deleteAttribute('uv'); q.setAttribute('zone', new THREE.BufferAttribute(z, 3)); q.setAttribute('hub', new THREE.BufferAttribute(h, 2)); return q; }


/** a ring of the lofted shapes: centre, half width across, half height along (cos t, sin t) in the y-z plane, roundness (2 an ellipse, more a rounded block) */
export type Ring = { x?: number; y: number; z: number; w: number; h: number; t?: number; e?: number };
/** a smooth skin over rings; `more` rings are put between two given ones; ends: how far the ends are domed; bow: the sides swept back */
export function loft(rings: Ring[], seg: number, more = 1, ends = 0.012, bow = 0) {
  const get = (r: Ring) => [r.x ?? 0, r.y, r.z, r.w, r.h, r.t ?? 0, r.e ?? 2.6], K = rings.map(get), R: number[][] = [], at = (i: number) => K[Math.min(K.length - 1, Math.max(0, i))];
  for (let i = 0; i < K.length - 1; i++) for (let k = 0; k < more; k++) { const t = k / more, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; R.push(b.map((v, q) => v + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * v + 4 * c[q] - d[q] + t * (3 * (v - c[q]) + d[q] - a[q]))))); }
  R.push(K[K.length - 1]);
  if (ends > 0) for (const back of [true, false]) { const a = back ? R[0] : R[R.length - 1], b = back ? R[1] : R[R.length - 2], d = [0, 1, 2].map(i => a[i] - b[i]), l = Math.hypot(...d) || 1, cut = Math.min(ends, a[3] * 0.8, a[4] * 0.8), dome = (u: number) => { const o = ends * Math.sin(u), c = cut * (1 - Math.cos(u)); return [a[0] + d[0] / l * o, a[1] + d[1] / l * o, a[2] + d[2] / l * o, a[3] - c, a[4] - c, a[5], a[6]]; }; const add = [dome(Math.PI / 4), dome(Math.PI / 2)]; if (back) R.unshift(add[1], add[0]); else R.push(...add); }
  const pt = (r: number[], j: number) => { const a = (j % seg) / seg * Math.PI * 2, f = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / r[6]), x = r[0] + r[3] * f(Math.cos(a)), v = r[4] * f(Math.sin(a)); return [x, r[1] + v * Math.cos(r[5]), r[2] + v * Math.sin(r[5]) - bow * x * x]; };
  const P: number[] = [], tri = (...q: number[][]) => { for (const v of q) P.push(...v); };
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < seg; j++) { const a = pt(R[i], j), b = pt(R[i], j + 1), c = pt(R[i + 1], j + 1), d = pt(R[i + 1], j); tri(a, b, c, a, c, d); }
  for (const [r, flip] of [[R[0], true], [R[R.length - 1], false]] as const) { const m = [r[0], r[1], r[2] - bow * r[0] * r[0]]; for (let j = 0; j < seg; j++) if (flip) tri(m, pt(r, j + 1), pt(r, j)); else tri(m, pt(r, j), pt(r, j + 1)); }
  let vol = 0; for (let i = 0; i < P.length; i += 9) vol += P[i] * (P[i + 4] * P[i + 8] - P[i + 5] * P[i + 7]) + P[i + 1] * (P[i + 5] * P[i + 6] - P[i + 3] * P[i + 8]) + P[i + 2] * (P[i + 3] * P[i + 7] - P[i + 4] * P[i + 6]);
  if (vol < 0) for (let i = 0; i < P.length; i += 9) for (let q = 0; q < 3; q++) [P[i + 3 + q], P[i + 6 + q]] = [P[i + 6 + q], P[i + 3 + q]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return toCreasedNormals(g, 0.75);
}
/** a bent rod through the points */
export const rod = (pts: number[][], r: number, seg = 8, parts = (pts.length - 1) * 4) => new THREE.TubeGeometry(pts.length === 2 ? new THREE.LineCurve3(new THREE.Vector3(...pts[0]), new THREE.Vector3(...pts[1])) as THREE.Curve<THREE.Vector3> : new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), pts.length === 2 ? 1 : parts, r, seg, false);
/** a number plate: where on the sheet of plates a pixel lies travels in the last two numbers */
export function plateAt(kind: number, w: number, h: number, y: number, z: number, tilt: number, back: boolean) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv, n = uv.count, q = new Float32Array(n * 3); for (let i = 0; i < n; i++) q.set([kind, uv.getX(i), uv.getY(i)], i * 3);
  g.rotateX(-tilt); if (back) g.rotateY(Math.PI); g.translate(0, y, z); g.deleteAttribute('uv'); g.setAttribute('zone', new THREE.BufferAttribute(q, 3)); g.setAttribute('hub', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g;
}

/** a steering wheel, leaning back by `lean` */
export function helm(x: number, y: number, z: number, r: number, lean: number) {
  const parts = [new THREE.TorusGeometry(r, r * 0.078, 8, 36), ...[0, Math.PI, -Math.PI / 2].map(a => rod([[Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2, 0.015], [Math.cos(a) * r, Math.sin(a) * r, 0]], r * 0.07, 6)), new THREE.SphereGeometry(r * 0.30, 14, 8).scale(1.15, 0.85, 0.28)];
  return parts.map(g => tag(g.rotateX(lean).translate(x, y, z), PART.cabin));
}
/** a flat panel towards the driver; where on it a pixel lies goes into the hub numbers */
export function panel(w: number, h: number, x: number, y: number, z: number, lean: number, style: number) { const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv, q = new Float32Array(uv.count * 2); for (let i = 0; i < uv.count; i++) q.set([1 - uv.getX(i), uv.getY(i)], i * 2); const t = tag(g.rotateY(Math.PI).rotateX(lean).translate(x, y, z), PART.cabin, [0, 0], style); t.setAttribute('hub', new THREE.BufferAttribute(q, 2)); return t; }
export function seat(x: number, y: number, z: number, w: number, tall: number, head = true) {
  const out = [loft([{ x, y: y + 0.02, z: z - 0.02, w: w * 0.92, h: 0.06, e: 4 }, { x, y: y + 0.03, z: z + 0.25, w, h: 0.075, e: 4 }, { x, y: y + 0.04, z: z + 0.46, w: w * 0.94, h: 0.06, e: 4 }], 12, 1, 0.03), loft([{ x, y: y + 0.05, z: z + 0.01, w: w * 0.94, h: 0.07, t: Math.PI / 2, e: 4 }, { x, y: y + tall * 0.55, z: z - 0.07, w, h: 0.065, t: Math.PI / 2, e: 4 }, { x, y: y + tall, z: z - 0.14, w: w * 0.80, h: 0.045, t: Math.PI / 2, e: 3.4 }], 12, 1, 0.03)];
  if (head) out.push(loft([{ x, y: y + tall + 0.07, z: z - 0.15, w: w * 0.44, h: 0.045, t: Math.PI / 2, e: 3 }, { x, y: y + tall + 0.17, z: z - 0.16, w: w * 0.48, h: 0.042, t: Math.PI / 2, e: 3 }], 10, 1, 0.03));
  return out.map(g => tag(g, PART.cabin, [0, 0], 1));
}
/** seen only from the driver's seat, and drawn only then: from outside the panes show a cabin worked out in the shader */
export function cockpit(c: CarSpec) {
  if (c.name === 'bus') return busCockpit(c);
  const H = smoothTable(c.top), beltAt = (z: number) => c.belt[0] + (c.belt[1] - c.belt[0]) * sat((z + c.L / 2) / (1.3 + c.L / 2));
  const zd = c.screen[1], yb = beltAt(zd), w = c.W / 2 - 0.11, out: THREE.BufferGeometry[] = [], low = c.name === 'sport' ? 0.30 : 0.44, zs = c.side[1] - 0.05; const add = (g: THREE.BufferGeometry, style = 0) => out.push(tag(g, PART.cabin, [0, 0], style));
  add(loft([{ y: yb - 0.10, z: zd - 0.43, w, h: 0.055, e: 7 }, { y: yb - 0.055, z: zd - 0.34, w, h: 0.075, e: 7 }, { y: yb - 0.050, z: zd - 0.10, w, h: 0.055, e: 7 }, { y: yb - 0.075, z: zd + 0.06, w: w * 0.96, h: 0.035, e: 7 }], 28, 2, 0.02)); add(new THREE.BoxGeometry(c.W - 0.14, yb - 0.11 - c.sill, 0.10).translate(0, (yb - 0.11 + c.sill) / 2, zd - 0.28)); add(new THREE.BoxGeometry(c.W - 0.24, 0.02, 0.24).translate(0, yb - 0.055, zd + 0.02)); add(new THREE.BoxGeometry(c.W - 0.26, 0.60, 0.02).translate(0, H(zd + 0.08) - 0.355, zd + 0.08)); add(new THREE.BoxGeometry(c.W - 0.26, 0.60, 0.03).translate(0, beltAt(c.back[0]) - 0.36, c.back[0] + (c.name === 'sedan' || c.name === 'sport' ? 0.55 : 0.30)));
  add(loft([{ x: 0.37, y: yb + 0.005, z: zd - 0.46, w: 0.165, h: 0.052, e: 3 }, { x: 0.37, y: yb + 0.012, z: zd - 0.36, w: 0.160, h: 0.048, e: 3 }, { x: 0.37, y: yb - 0.01, z: zd - 0.22, w: 0.12, h: 0.02, e: 3 }], 18, 1, 0)); out.push(panel(0.27, 0.075, 0.37, yb + 0.006, zd - 0.467, 0.12, 3), panel(0.25, 0.135, 0, yb + 0.012, zd - 0.452, 0.14, 4)); add(loft([{ y: yb + 0.012, z: zd - 0.448, w: 0.135, h: 0.077, e: 9 }, { y: yb + 0.010, z: zd - 0.43, w: 0.130, h: 0.072, e: 9 }], 20, 1, 0));
  for (const x of [-0.30, -0.18, 0.18, w - 0.09, 0.09 - w]) add(loft([{ x, y: yb - 0.10, z: zd - 0.460, w: 0.045, h: 0.026, e: 4 }, { x, y: yb - 0.10, z: zd - 0.42, w: 0.045, h: 0.026, e: 4 }], 12, 1, 0.004));
  { const top = Math.min(yb - 0.02, H(zd + 0.75) + (c.name === 'sport' ? 0.05 : -0.05)); for (const sd of [1, -1]) add(new THREE.BoxGeometry(0.03, yb - 0.04 - c.sill, 1.05).translate(sd * (c.W / 2 - 0.10), (yb - 0.04 + c.sill) / 2, zd - 0.47)); for (const sd of [1, -1]) add(new THREE.BoxGeometry(0.03, top - c.sill, 1.75).translate(sd * (c.W / 2 - 0.10), (top + c.sill) / 2, zd - 0.12)); } // the wheel housings from inside
  out.push(...helm(0.37, yb - 0.045, zd - 0.62, 0.178, 0.40)); add(rod([[0.37, yb - 0.05, zd - 0.61], [0.37, yb - 0.12, zd - 0.42]], 0.032, 8)); if (c.screen[0] > c.L * 0.06 + 0.36) add(loft([{ y: H(c.screen[0] + 0.1) - 0.085, z: c.screen[0] + 0.06, w: 0.115, h: 0.030, e: 3 }, { y: H(c.screen[0] + 0.1) - 0.080, z: c.screen[0] + 0.085, w: 0.105, h: 0.026, e: 3 }], 14, 1, 0.006));
  add(new THREE.BoxGeometry(c.W - 0.18, 0.04, zd - c.back[0]).translate(0, c.sill + 0.12, (zd + c.back[0]) / 2), 2); add(loft([{ y: low - 0.02, z: zs - 0.10, w: 0.09, h: 0.13, e: 5 }, { y: low - 0.02, z: zs + 0.45, w: 0.085, h: 0.11, e: 5 }, { y: low + 0.06, z: zd - 0.36, w: 0.11, h: 0.18, e: 5 }], 14, 1, 0.02)); add(rod([[0, low + 0.08, zs + 0.50], [0, low + 0.18, zs + 0.47]], 0.018, 8));
  for (const x of [0.37, -0.37]) out.push(...seat(x, low, zs, 0.24, 0.56)); if (c.name !== 'sport') for (const x of [0.38, -0.38]) out.push(...seat(x, low, c.side[0] + (c.name === 'sedan' ? 0.30 : 0.55), 0.30, 0.52)); const g = mergeGeometries(out)!; out.forEach(q => q.dispose()); return g;
}

/** level 0: at arm's length, 1: across the street, 2: far down the road */
export function carGeometry(c: CarSpec, level: 0 | 1 | 2) {
  if (c.name === 'bus') return busGeometry(c, level);
  const fine = level < 2, hero = level === 0, sport = c.name === 'sport', rr = sport ? 0.80 : 0.70; // rr: how much of the wheel is rim
  const S = new Sheets(), zr = -c.L / 2, zf = c.L / 2, W = c.W / 2, H = smoothTable(c.top), wheels = [c.mid - c.base / 2, c.mid + c.base / 2], Ra = c.wheel + 0.055;
  // stations along the car: even ones, more where the roofline bends, and the outline of each wheel arch
  const zs: { z: number; arch: number }[] = [], arcN = hero ? 18 : fine ? 12 : 6, inArch = (z: number) => wheels.some(w => Math.abs(z - w) < Ra + 0.02);
  const plain = hero ? 46 : fine ? 26 : 20; for (let i = 0; i <= plain; i++) { const z = zr + 0.17 + (c.L - 0.34) * i / plain; if (!inArch(z)) zs.push({ z, arch: -1 }); }
  if (fine) for (const [z] of c.top) if (z > zr + 0.2 && z < zf - 0.2 && !inArch(z)) zs.push({ z: z + 1e-3, arch: -1 });
  wheels.forEach((w, k) => { zs.push({ z: w - Ra - 0.004, arch: -1 }, { z: w + Ra + 0.004, arch: -1 }); for (let i = 0; i <= arcN; i++) zs.push({ z: w - Ra * Math.cos(i / arcN * Math.PI), arch: k }); });
  const round = fine ? 6 : 3; for (let i = 0; i < round; i++) { const u = Math.sin(((i + 1) / round) * Math.PI / 2); zs.push({ z: zf - 0.17 + 0.17 * u, arch: -1 }, { z: zr + 0.17 - 0.17 * u, arch: -1 }); }
  zs.sort((a, b) => a.z - b.z);
  const nSide = hero ? 12 : fine ? 6 : 3, nHouse = hero ? 4 : fine ? 2 : 1, nBend = hero ? 5 : fine ? 3 : 2, nTop = hero ? 6 : fine ? 4 : 2;
  const width = (z: number) => { const f = sat((z - 1.1) / (zf - 1.1)), r = sat((-1.2 - z) / (-1.2 - zr)); let w = W * (1 - 0.115 * f ** 2.4 - 0.075 * r ** 2.4); const e = Math.min(zf - z, z - zr); if (e < 0.17) { const u = 1 - e / 0.17; w -= 0.17 * (1 - Math.sqrt(Math.max(0, 1 - u * u))); } return w; };
  const beltAt = (z: number) => c.belt[0] + (c.belt[1] - c.belt[0]) * sat((z - zr) / (1.3 - zr));
  // nose and tail lean back towards bonnet and road
  const bend = (x: number, y: number, z: number): number[] => { const f = sat((z - (zf - 0.5)) / 0.5), r = sat((zr + 0.5 - z) / 0.5), low = sat((0.46 - y) / 0.3); const bulge = 0.10 * sat(1 - (x / (W * 0.78)) ** 2) * sat((y - 0.1) / 0.2); return [x, y, z + (f * f - r * r) * bulge - f * f * (0.16 * sat((y - 0.52) / 0.35) ** 2 + 0.07 * low * low) + r * r * (0.05 * sat((y - 0.6) / 0.35) ** 2 + 0.08 * low * low)]; };
  const near = (z: number, k: number, r: number) => Math.exp(-(((z - wheels[k]) / r) ** 2));
  const flank = (y: number, z: number, w = width(z)) => {
    if (sport) w -= 0.042 * (1 - Math.min(1, near(z, 0, 0.62) + near(z, 1, 0.50) * 0.75) * sat((y - 0.25) / 0.2)); // waisted between the wheels
    const lo = sat((0.56 - y) / 0.36), hi = sat((y - 0.60) / 0.42); let x = w * (1 - 0.055 * lo * lo - 0.055 * hi * hi); for (const q of wheels) x += 0.014 * Math.exp(-(((Math.hypot(z - q, y - c.wheel) - Ra) / 0.045) ** 2));
    const doors = sat((z - wheels[0] - Ra) / 0.35) * sat((wheels[1] - Ra - z) / 0.35); return x - (sport ? 0.034 : 0.016) * doors * Math.exp(-(((y - c.sill - 0.22) / 0.075) ** 2)); // pressed in above the sill
  };
  const sec = zs.map(({ z, arch }) => {
    const h = H(z), belt = Math.min(beltAt(z), h - 0.075), w = width(z), k = sat((h - belt - 0.08) / 0.28), yc = h - 0.05 - 0.055 * k; let y0 = c.sill + 0.02 * sat((Math.abs(z) - 1.7) / 0.5);
    if (arch >= 0) { const d = z - wheels[arch]; y0 = c.wheel + Math.sqrt(Math.max(0, Ra * Ra - d * d)); }
    const xs = (y: number) => flank(y, z, w);
    const xb = xs(belt) - 0.012 * k, xc = xb - (yc - belt) * c.lean, side: Pt[] = [], house: Pt[] = [], top: Pt[] = [], x1 = xc - 0.055 - 0.05 * k;
    for (let j = 0; j <= nSide; j++) { const y = y0 + (belt - y0) * j / nSide; side.push({ x: xs(y), y, a: y - belt, b: 0 }); }
    for (let j = 0; j <= nHouse; j++) { const y = belt + (yc - belt) * j / nHouse; house.push({ x: j ? xb - (y - belt) * c.lean : xs(belt), y, a: y - belt, b: yc - y }); }
    const crown = 0.018 + 0.02 * k, ye = h - crown; // bend from the side into the roof, then a shallow crown
    for (let j = 0; j <= nBend; j++) { const t = j / nBend * Math.PI / 2; top.push({ x: x1 + (xc - x1) * Math.cos(t), y: yc + (ye - yc) * Math.sin(t), a: 0, b: h }); }
    for (let j = 1; j <= nTop; j++) { const t = j / nTop; top.push({ x: x1 * (1 - t), y: ye + crown * (1 - (1 - t) ** 2), a: 0, b: h }); }
    if (sport) for (const q of top) q.y += (0.040 * near(z, 1, 0.42) + 0.022 * near(z, 0, 0.40)) * Math.exp(-(((q.x - 0.70) / 0.17) ** 2)); // wings standing above the bonnet
    for (const q of top) q.a = xc - q.x; return { z, side, house, top };
  });
  for (const sd of [1, -1]) for (const [name, kind] of [['side', PART.side], ['house', PART.house], ['top', PART.top]] as const) S.grid(sec.map(s => s[name].map(q => ({ p: bend(q.x * sd, q.y, s.z), a: q.a, b: q.b }))), kind, sd > 0);
  // nose and tail faces
  for (const [s, dir] of [[sec[sec.length - 1], 1], [sec[0], -1]] as const) {
    const rows = [...s.side, ...s.house.slice(1), ...s.top.slice(1, nBend + 1)], nx = hero ? 14 : fine ? 8 : 4, y1 = rows[rows.length - 1].y, yt = s.top[s.top.length - 1].y;
    S.grid(rows.map((q, j) => Array.from({ length: nx + 1 }, (_, i) => { const u = -1 + 2 * i / nx, p = bend(q.x * u, q.y + (j === rows.length - 1 ? (yt - y1) * (1 - u * u) : 0), s.z); return { p, a: u, b: 0 }; })), PART.cap, dir > 0);
  }
  const out = [S.geo(0.62)];
  // under the body and in the wheel arches: black
  out.push(tag(new THREE.BoxGeometry(c.W - 0.34, 0.12, c.L - 0.5).translate(0, c.sill + 0.07, 0), PART.dark));
  for (const w of wheels) for (const sd of [1, -1]) {
    if (fine) out.push(tag(new THREE.CylinderGeometry(Ra + 0.004, Ra + 0.004, 0.42, 20, 1, true).rotateZ(Math.PI / 2).translate(sd * (W - 0.235), c.wheel, w), PART.dark));
    out.push(tag(new THREE.CircleGeometry(Ra + 0.004, fine ? 20 : 8).rotateY(sd * Math.PI / 2).translate(sd * (W - (fine ? 0.44 : 0.12)), c.wheel, w), PART.dark));
    const r = c.wheel, tw = 0.105, seg = hero ? 40 : fine ? 24 : 12, x = sd * (W - 0.035 - tw), lathe = (p: number[][], part: number, a = 0) => out.push(tag(new THREE.LatheGeometry(p.map(([u, v]) => new THREE.Vector2(u, v)), seg).rotateZ(-sd * Math.PI / 2).translate(x, r, w), part, [r, w], a));
    lathe(hero ? [[r * rr, tw * 0.82], [r * (rr + 0.02), tw * 0.93], [r * (rr + 0.08), tw], [r * 0.93, tw * 0.98], [r * 0.985, tw * 0.80], [r, tw * 0.5], [r, -tw * 0.5], [r * 0.985, -tw * 0.80], [r * 0.9, -tw]] : fine ? [[r * rr, tw * 0.82], [r * (rr + 0.08), tw], [r * 0.95, tw * 0.94], [r, tw * 0.5], [r, -tw * 0.7], [r * 0.9, -tw]] : [[r * rr, tw * 0.8], [r * 0.95, tw], [r, tw * 0.6], [r, -tw]], PART.tyre);
    if (!hero) { lathe(fine ? [[0.001, tw * 0.62], [r * 0.18, tw * 0.60], [r * 0.30, tw * 0.48], [r * (rr - 0.08), tw * 0.62], [r * (rr + 0.02), tw * 0.84]] : [[0.001, tw * 0.6], [r * (rr + 0.02), tw * 0.8]], PART.rim, r * (rr + 0.02)); continue; }
    // close by the wheel is open: rim, spokes of one of two patterns, nuts, and behind them the brake
    const turn = (g: THREE.BufferGeometry, a: number, part: number, extra = 0) => out.push(tag(g.rotateX(a).translate(x, r, w), part, [r, w], 0, extra)), spoke = (h0: number, h1: number, off = 0) => loft([{ x: sd * tw * 0.60, y: r * 0.12, z: 0, w: 0.013, h: h0, t: Math.PI / 2, e: 4 }, { x: sd * tw * 0.50, y: r * 0.36, z: off * 0.5, w: 0.011, h: (h0 + h1) / 2, t: Math.PI / 2, e: 4 }, { x: sd * tw * 0.70, y: r * (rr - 0.01), z: off, w: 0.010, h: h1, t: Math.PI / 2, e: 4 }], 8, 2, 0);
    lathe([[r * (rr + 0.025), tw * 0.90], [r * (rr - 0.01), tw * 0.86], [r * (rr - 0.035), tw * 0.70], [r * (rr - 0.06), tw * 0.30], [r * (rr - 0.08), -tw * 0.7]], PART.rim); lathe([[0.001, tw * 0.80], [r * 0.08, tw * 0.79], [r * 0.095, tw * 0.72], [r * 0.10, tw * 0.62], [r * 0.20, tw * 0.58], [r * 0.215, tw * 0.40]], PART.rim);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; for (const o of [-1, 1]) turn(spoke(0.014, 0.017, o * r * 0.13), a, PART.rim, EXTRA.fiveSpokes); turn(new THREE.CylinderGeometry(0.0095, 0.0095, 0.014, 6).rotateZ(Math.PI / 2).translate(sd * tw * 0.64, r * 0.148, 0), a + 0.63, PART.rim); }
    for (let k = 0; k < 10; k++) turn(spoke(0.012, 0.0145), k / 10 * Math.PI * 2, PART.rim, EXTRA.tenSpokes);
    out.push(tag(new THREE.CylinderGeometry(r * (rr - 0.20), r * (rr - 0.20), 0.022, 32).rotateZ(Math.PI / 2).translate(x + sd * tw * 0.05, r, w), PART.disc, [r, w], r * (rr - 0.20)), tag(new THREE.CircleGeometry(r * (rr - 0.07), 24).rotateY(sd * Math.PI / 2).translate(x - sd * tw * 0.55, r, w), PART.black));
    out.push(tag(loft([-0.55, -0.25, 0.05, 0.35].map(a => ({ x: x + sd * tw * 0.10, y: r + Math.sin(a) * r * (rr - 0.23), z: w - Math.cos(a) * r * (rr - 0.23), w: 0.030, h: 0.026, t: Math.PI / 2 - a + Math.PI / 2, e: 5 })), 8, 1, 0.006), sport ? PART.caliper : PART.chrome));
  }
  if (fine) for (const sd of [1, -1]) { // door mirrors
    const z = c.side[2] - 0.10, y = beltAt(z) + 0.085, n = hero ? 18 : 10;
    out.push(tag(loft([{ x: sd * (W + 0.075), y, z: z - 0.042, w: 0.112, h: 0.070, e: 3.6 }, { x: sd * (W + 0.075), y, z: z + 0.005, w: 0.115, h: 0.074, e: 3.4 }, { x: sd * (W + 0.068), y: y - 0.003, z: z + 0.055, w: 0.088, h: 0.054, e: 2.8 }], n, 2, 0.022), PART.mirror));
    out.push(tag(loft([{ x: sd * (W - 0.075), y: y - 0.068, z: z + 0.015, w: 0.03, h: 0.016, e: 3 }, { x: sd * (W + 0.03), y: y - 0.066, z: z + 0.012, w: 0.05, h: 0.013, e: 3 }, { x: sd * (W + 0.035), y: y - 0.050, z: z + 0.010, w: 0.045, h: 0.012, e: 3 }], 8, 1, 0), PART.black));
  }
  // number plates on their holders
  const face = (y: number, dir: number) => bend(0, y, dir > 0 ? zf : zr)[2], yf = c.sill + (sport ? 0.135 : 0.20), yr = c.sill + (c.name === 'sedan' ? 0.43 : sport ? 0.365 : 0.45);
  for (const [y, dir] of [[yf, 1], [yr, -1]]) { const z = face(y, dir) + dir * 0.016; out.push(plateAt(PART.plate, 0.44, 0.14, y, z + dir * 0.006, 0, dir < 0)); if (fine) out.push(tag(new THREE.BoxGeometry(0.462, 0.160, 0.05).translate(0, y, z - dir * 0.023), PART.black)); }
  if (fine) {
    const n = hero ? 10 : 6, m = hero ? 2 : 1;
    const doorRear = c.side[0] + (c.name === 'sedan' ? 0.42 : c.name === 'suv' ? 0.72 : 0.50); // same edge as in the shader
    for (const sd of [1, -1]) for (const z of sport ? [c.side[1] + 0.13] : [c.side[1] + 0.13, doorRear + 0.17]) { const y = beltAt(z) - 0.105, x = (q: number, o: number) => sd * (flank(y, q) + o); out.push(tag(loft([[-0.098, 0.004], [-0.078, 0.021], [0, 0.026], [0.078, 0.021], [0.098, 0.004]].map(([d, o]) => ({ x: x(z + d, o), y, z: z + d, w: 0.007, h: 0.0115, e: 3 })), n, m, 0.003), PART.paint)); }
    if (c.name === 'suv') for (const sd of [1, -1]) { const x = sd * (flank(1.0, 0) - 0.30), q = [-1.62, -1.5, -0.9, -0.2, 0.18, 0.28]; out.push(tag(loft(q.map((z, i) => ({ x, y: H(z) + (i === 0 || i === 5 ? -0.050 : 0.004), z, w: 0.014, h: 0.012, e: 3 })), 8, m, 0.01), PART.chrome)); }
    if (sport) {
      const seg = hero ? 26 : 14, sz = zr + 0.20, sy = 1.135, chord = (z: number, y: number, w: number, k: number) => [{ y: y - 0.004, z: z - 0.125, w, h: 0.006 * k, e: 9 }, { y: y + 0.004, z: z - 0.06, w, h: 0.013 * k, e: 9 }, { y: y + 0.004, z: z + 0.03, w, h: 0.018 * k, e: 9 }, { y: y - 0.014, z: z + 0.105, w, h: 0.010 * k, e: 9 }];
      out.push(tag(loft(chord(sz, sy, c.W * 0.425, 1), seg, 1, 0.006), PART.black), tag(loft([{ y: H(zr + 0.22) - 0.004, z: zr + 0.24, w: W * 0.80, h: 0.010, e: 6 }, { y: H(zr + 0.10) + 0.024, z: zr + 0.10, w: W * 0.80, h: 0.014, e: 6 }, { y: H(zr + 0.05) + 0.045, z: zr + 0.030, w: W * 0.77, h: 0.008, e: 6 }], seg, m, 0.006, 0.05), PART.paint)); // aerofoil, and the lip of the boot lid
      for (const sd of [1, -1]) {
        out.push(tag(loft([{ x: sd * 0.46, y: H(sz + 0.09) - 0.02, z: sz + 0.12, w: 0.010, h: 0.060, t: Math.PI / 2, e: 5 }, { x: sd * 0.46, y: sy - 0.10, z: sz + 0.09, w: 0.009, h: 0.046, t: Math.PI / 2, e: 5 }, { x: sd * 0.46, y: sy - 0.008, z: sz + 0.02, w: 0.009, h: 0.055, t: Math.PI / 2, e: 5 }], 8, m, 0), PART.black)); // stays
        out.push(tag(loft([{ x: sd * c.W * 0.428, y: sy - 0.030, z: sz - 0.145, w: 0.006, h: 0.034, e: 6 }, { x: sd * c.W * 0.428, y: sy - 0.020, z: sz, w: 0.006, h: 0.042, e: 6 }, { x: sd * c.W * 0.428, y: sy - 0.030, z: sz + 0.125, w: 0.006, h: 0.026, e: 6 }], 8, m, 0.006), PART.paint)); // end plates
        out.push(tag(loft([wheels[0] + Ra + 0.03, -0.4, 0.5, wheels[1] - Ra - 0.03].map((z, i) => ({ x: sd * (flank(0.22, z) - 0.015 + (i % 3 ? 0.018 : 0)), y: c.sill + 0.012, z, w: 0.050, h: 0.016, e: 5 })), 8, m, 0.01), PART.black)); // side skirts
        for (const x of [0.13, 0.27]) out.push(tag(new THREE.BoxGeometry(0.010, 0.13, 0.34).translate(sd * x, c.sill + 0.055, zr + 0.19), PART.black)); // fins under the tail
      }
      const lip = (z: number, y: number, w: number) => ({ y, z, w, h: 0.011, e: 8 }); out.push(tag(loft([lip(zf - 0.42, c.sill - 0.005, W * 0.86), lip(zf - 0.12, c.sill - 0.008, W * 0.84), lip(zf + 0.055, c.sill - 0.010, W * 0.72)], seg, m, 0.01, 0.10), PART.black)); // splitter
    }
    if (c.name !== 'sedan' && !sport) { const z = c.name === 'suv' ? -1.93 : -2.03, y = H(z) + 0.012, w = W * 0.66; out.push(tag(loft([{ y: H(z + 0.16) - 0.014, z: z + 0.16, w: w * 0.98, h: 0.014, e: 5 }, { y: y - 0.020, z: z + 0.02, w, h: 0.024, e: 5 }, { y: y - 0.046, z: z - 0.10, w: w * 0.96, h: 0.014, e: 5 }], hero ? 24 : 14, m, 0.008, 0.12), PART.paint)); }
    if (c.name === 'sedan' || c.name === 'suv') out.push(tag(loft([{ y: H(-0.98) - 0.005, z: -0.86, w: 0.012, h: 0.006 }, { y: H(-0.98) + 0.012, z: -0.98, w: 0.022, h: 0.020 }, { y: H(-1.1) + 0.034, z: -1.08, w: 0.010, h: 0.026 }], n, m, 0.004), PART.paint)); // aerial
    if (hero) {
      const z0 = c.screen[1] - 0.045; for (const [x0, x1] of [[-0.66, -0.06], [0.02, 0.60]]) { const on = (x: number, z: number, up: number) => [x, H(z) - 0.022 * (x / 0.75) ** 2 + up, z]; out.push(tag(rod([0, 0.25, 0.5, 0.75, 1].map(t => on(x0 + (x1 - x0) * t, z0 - 0.055 - 0.03 * t, 0.016)), 0.0065, 5), PART.black), tag(rod([on(x1 - 0.02, z0 + 0.05, 0.004), on(x1 - 0.14, z0 - 0.02, 0.026), on((x0 + x1) / 2, z0 - 0.07, 0.024)], 0.008, 5), PART.black)); }
    }
    if (sport) for (const sd of [1, -1]) for (const [r0, r1, z] of [[0.052, 0.056, 0.02], [0.040, 0.030, 0.05]]) out.push(tag(new THREE.CylinderGeometry(r0, r1, 0.15, hero ? 20 : 8, 1, true).rotateX(-Math.PI / 2).scale(1.2, 1, 1).translate(sd * 0.42, 0.335, zr + z), r0 > 0.05 ? PART.chrome : PART.black)); // where the flames of the nitro come out (wreck.ts)
    else { const yb = c.sill + 0.045; for (const sd of c.name === 'van' ? [-1] : [1, -1]) out.push(tag(new THREE.CylinderGeometry(0.036, 0.036, 0.16, hero ? 18 : 8, 1, true).rotateX(Math.PI / 2).scale(1.25, 1, 1).translate(sd * W * 0.60, yb, zr + 0.075), PART.chrome)); } // exhaust
  }
  const g = mergeGeometries(out)!; out.forEach(q => q.dispose()); return g;
}

/* ---- e-bikes: lofted panels, rods and turned wheels; riders: round forms melted together (a distance field turned into a mesh) ---- */
type V = [number, number, number];
type Blob = { a: V; b: V; r: number; s: number; col: number; flat?: V }; // capsule from a to b, radius r at a and s at b; flat: an ellipsoid of these half axes
/** colours: 0 painted shell, 1 black plastic, 2 seat, 3 jacket, 4 trousers, 5 skin, 6 helmet, 7 metal, 8 headlamp, 9 tail lamp, 10 shoes, 11 visor, 12 second colour, 13 plate, 14 indicator, 15 brake disc, 16 dial, 17 wire basket, 18 quilt, 19 hair */
const cap = (col: number, a: V, b: V, r: number, s = r): Blob => ({ a, b, r, s, col }), egg = (col: number, a: V, flat: V): Blob => ({ a, b: a, r: 1, s: 1, col, flat });
const both = (f: (s: number) => Blob[]) => [...f(1), ...f(-1)];
/** hands on the grips, feet on the board: the bike below is built round these places */
const RIDER: Blob[] = [
  egg(4, [0, 0.86, -0.30], [0.165, 0.115, 0.145]), cap(3, [0, 0.905, -0.295], [0, 1.24, -0.23], 0.143, 0.155), egg(3, [0, 0.885, -0.29], [0.172, 0.055, 0.150]), egg(3, [0, 1.31, -0.215], [0.195, 0.09, 0.105]), cap(3, [0, 1.36, -0.205], [0, 1.395, -0.195], 0.070, 0.062), cap(5, [0, 1.36, -0.20], [0, 1.45, -0.18], 0.052, 0.05),
  egg(5, [0, 1.535, -0.155], [0.073, 0.108, 0.090]), egg(5, [0, 1.525, -0.066], [0.013, 0.020, 0.020]), egg(5, [0, 1.462, -0.105], [0.040, 0.030, 0.042]), egg(19, [0, 1.535, -0.195], [0.080, 0.095, 0.075]), egg(6, [0, 1.612, -0.175], [0.124, 0.108, 0.144]), egg(6, [0, 1.585, -0.215], [0.118, 0.085, 0.108]), egg(11, [0, 1.578, -0.040], [0.086, 0.015, 0.060]),
  ...both(s => [cap(4, [s * 0.095, 0.845, -0.24], [s * 0.115, 0.79, 0.15], 0.085, 0.063), cap(4, [s * 0.115, 0.78, 0.155], [s * 0.115, 0.43, 0.115], 0.060, 0.050), cap(10, [s * 0.115, 0.365, 0.075], [s * 0.12, 0.345, 0.225], 0.040, 0.034), egg(10, [s * 0.12, 0.338, 0.155], [0.046, 0.018, 0.125]), cap(3, [s * 0.19, 1.29, -0.215], [s * 0.265, 1.06, -0.05], 0.058, 0.048), cap(3, [s * 0.265, 1.06, -0.05], [s * 0.30, 1.045, 0.255], 0.048, 0.037),
    egg(5, [s * 0.300, 1.050, 0.300], [0.034, 0.030, 0.036]), cap(5, [s * 0.282, 1.055, 0.330], [s * 0.284, 1.020, 0.335], 0.012), cap(5, [s * 0.304, 1.056, 0.325], [s * 0.306, 1.020, 0.330], 0.012), cap(5, [s * 0.325, 1.054, 0.318], [s * 0.327, 1.020, 0.322], 0.011)]),
];
function away(b: Blob, x: number, y: number, z: number) {
  if (b.flat) { const X = (x - b.a[0]) / b.flat[0], Y = (y - b.a[1]) / b.flat[1], Z = (z - b.a[2]) / b.flat[2], k = Math.sqrt(X * X + Y * Y + Z * Z), g = Math.hypot(X / b.flat[0], Y / b.flat[1], Z / b.flat[2]); return k < 1e-4 ? -Math.min(...b.flat) : k * (k - 1) / g; }
  const dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1], dz = b.b[2] - b.a[2], px = x - b.a[0], py = y - b.a[1], pz = z - b.a[2], t = sat((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1)); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (b.r + (b.s - b.r) * t);
}
/** each colour is a closed form of its own, so where two meet the edge is clean */
function melted(L: Blob[], cell: number) {
  const ext = (i: number, s: number) => Math[s < 0 ? 'min' : 'max'](...L.flatMap(b => { const e = b.flat?.[i] ?? Math.max(b.r, b.s); return [b.a[i] + s * e, b.b[i] + s * e]; })) + s * cell * 2.2, lo = [0, 1, 2].map(i => ext(i, -1)), hi = [0, 1, 2].map(i => ext(i, 1)), n = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 1);
  const boxes = L.map(b => { const m = Math.max(b.r, b.s), e = b.flat ?? [m, m, m]; return [0, 1, 2].flatMap(i => [Math.min(b.a[i], b.b[i]) - e[i] - 0.08, Math.max(b.a[i], b.b[i]) + e[i] + 0.08]); });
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
export function bikeGeometry(rider: boolean, level: 0 | 1 | 2) {
  const hero = level === 0, far = level === 2, n = hero ? 20 : far ? 6 : 10, m = hero ? 4 : far ? 1 : 2, thin = hero ? 8 : far ? 3 : 5, out: THREE.BufferGeometry[] = [], S = [1, -1];
  const add = (col: number, g: THREE.BufferGeometry, extra: number = EXTRA.all) => out.push(tag(g, 20 + col, [0, 0], 0, extra)), Q = Math.PI / 2;
  // body under the seat, a second colour along its lower edge, seat with a raised place behind
  add(0, loft([{ y: 0.490, z: -0.115, w: 0.092, h: 0.185, t: 0.10, e: 4 }, { y: 0.530, z: -0.26, w: 0.124, h: 0.160, e: 3.6 }, { y: 0.585, z: -0.44, w: 0.126, h: 0.108, e: 3.2 }, { y: 0.628, z: -0.60, w: 0.100, h: 0.070, e: 3 }, { y: 0.660, z: -0.725, w: 0.066, h: 0.038, e: 3 }], n, m, 0.025));
  add(12, loft([{ y: 0.405, z: -0.155, w: 0.112, h: 0.070, e: 4 }, { y: 0.440, z: -0.27, w: 0.1315, h: 0.064, e: 4 }, { y: 0.520, z: -0.42, w: 0.1305, h: 0.040, e: 4 }, { y: 0.590, z: -0.56, w: 0.112, h: 0.018, e: 4 }], n, m, 0.012));
  add(2, loft([{ y: 0.722, z: -0.045, w: 0.070, h: 0.030, e: 3 }, { y: 0.724, z: -0.15, w: 0.108, h: 0.042, e: 3.2 }, { y: 0.722, z: -0.32, w: 0.132, h: 0.045, e: 3.4 }, { y: 0.734, z: -0.44, w: 0.130, h: 0.048, e: 3.4 }, { y: 0.746, z: -0.60, w: 0.112, h: 0.040, e: 3.2 }, { y: 0.745, z: -0.66, w: 0.090, h: 0.030, e: 3 }], n, m, 0.022));
  // board for the feet and the battery below it
  add(1, loft([{ y: 0.302, z: 0.36, w: 0.118, h: 0.016, e: 5 }, { y: 0.298, z: 0.25, w: 0.152, h: 0.019, e: 6 }, { y: 0.298, z: -0.02, w: 0.155, h: 0.019, e: 6 }, { y: 0.300, z: -0.16, w: 0.130, h: 0.019, e: 5 }], n, m, 0.010)); add(1, loft([{ y: 0.250, z: 0.31, w: 0.080, h: 0.034, e: 4 }, { y: 0.238, z: 0.05, w: 0.108, h: 0.044, e: 5 }, { y: 0.245, z: -0.24, w: 0.095, h: 0.044, e: 4 }], n, 1, 0.02));
  // leg shield bent round the knees, ridge down its middle, inner panel
  add(0, loft([{ y: 0.330, z: 0.400, w: 0.105, h: 0.020, t: Q, e: 3 }, { y: 0.440, z: 0.452, w: 0.150, h: 0.024, t: Q - 0.2, e: 3 }, { y: 0.600, z: 0.462, w: 0.176, h: 0.024, t: Q + 0.05, e: 3 }, { y: 0.760, z: 0.440, w: 0.168, h: 0.024, t: Q + 0.16, e: 3 }, { y: 0.885, z: 0.412, w: 0.120, h: 0.026, t: Q + 0.2, e: 3 }], n, m, 0.012, 1.7));
  add(12, loft([{ y: 0.480, z: 0.487, w: 0.034, h: 0.018, t: Q, e: 2.6 }, { y: 0.600, z: 0.492, w: 0.066, h: 0.026, t: Q + 0.05, e: 3 }, { y: 0.750, z: 0.468, w: 0.074, h: 0.026, t: Q + 0.16, e: 3 }, { y: 0.850, z: 0.442, w: 0.050, h: 0.020, t: Q + 0.2, e: 2.6 }], n, m, 0.010, 1.2));
  if (!far) add(1, loft([{ y: 0.42, z: 0.415, w: 0.075, h: 0.022, t: Q - 0.2, e: 4 }, { y: 0.60, z: 0.424, w: 0.100, h: 0.026, t: Q + 0.05, e: 4 }, { y: 0.78, z: 0.398, w: 0.090, h: 0.024, t: Q + 0.16, e: 4 }], n, 1, 0.01));
  // head: lamp, dial, indicators
  add(0, loft([{ y: 0.990, z: 0.300, w: 0.075, h: 0.022, e: 3 }, { y: 0.970, z: 0.355, w: 0.112, h: 0.052, e: 3.2 }, { y: 0.945, z: 0.425, w: 0.122, h: 0.070, e: 3.2 }, { y: 0.930, z: 0.480, w: 0.102, h: 0.056, e: 3 }], n, m, 0.012)); add(8, loft([{ y: 0.928, z: 0.470, w: 0.080, h: 0.040, e: 2.8 }, { y: 0.926, z: 0.500, w: 0.074, h: 0.036, e: 2.8 }], n, 1, 0.008)); add(16, new THREE.BoxGeometry(0.125, 0.010, 0.070).rotateX(0.62).translate(0, 1.022, 0.318));
  if (!far) for (const s of S) { add(14, loft([{ x: s * 0.112, y: 0.898, z: 0.440, w: 0.022, h: 0.012, e: 3 }, { x: s * 0.108, y: 0.898, z: 0.472, w: 0.016, h: 0.009, e: 3 }], 8, 1, 0.004)); add(14, loft([{ x: s * 0.082, y: 0.640, z: -0.690, w: 0.022, h: 0.013, e: 3 }, { x: s * 0.080, y: 0.640, z: -0.722, w: 0.018, h: 0.010, e: 3 }], 8, 1, 0.004)); }
  // bars, grips, brake levers, mirrors
  for (const s of S) {
    add(1, rod([[s * 0.338, 1.035, 0.289], [s * 0.212, 1.03, 0.326]], 0.0185, thin + 2)); add(7, rod([[s * 0.216, 1.03, 0.325], [s * 0.12, 1.012, 0.352], [0, 0.985, 0.36]], 0.011, thin)); add(1, rod([[s * 0.235, 1.035, 0.332], [s * 0.262, 1.120, 0.345], [s * 0.296, 1.178, 0.349]], 0.0062, far ? 3 : 6, far ? 2 : 8));
    add(1, loft([{ x: s * 0.300, y: 1.216, z: 0.338, w: 0.058, h: 0.036, e: 3.2 }, { x: s * 0.300, y: 1.216, z: 0.352, w: 0.050, h: 0.030, e: 2.8 }], far ? 6 : n, 1, 0.007));
    if (!far) { add(7, rod([[s * 0.200, 1.026, 0.346], [s * 0.240, 1.024, 0.372], [s * 0.335, 1.020, 0.342]], 0.0055, 5, 8)); add(1, loft([{ x: s * 0.198, y: 1.032, z: 0.318, w: 0.017, h: 0.021, e: 4 }, { x: s * 0.198, y: 1.032, z: 0.346, w: 0.017, h: 0.018, e: 4 }], 8, 1, 0.004)); }
    if (hero) add(1, rod([[s * 0.195, 1.015, 0.350], [s * 0.150, 0.960, 0.440], [s * 0.090, 0.860, 0.440]], 0.0042, 5, 12)); // cables
    add(7, rod([[s * 0.068, 0.505, 0.555], [s * 0.068, 0.355, 0.610]], 0.0135, thin)); add(1, rod([[s * 0.068, 0.385, 0.598], [s * 0.068, 0.205, 0.660]], 0.0215, thin + 2)); // fork
    add(1, rod([[s * 0.080, 0.262, -0.19], [s * 0.088, 0.22, -0.62]], 0.0165, thin)); add(7, rod([[s * 0.108, 0.500, -0.445], [s * 0.098, 0.262, -0.575]], 0.0085, thin)); if (!far) add(7, rod([[s * 0.107, 0.470, -0.461], [s * 0.100, 0.310, -0.549]], 0.0195, 8)); // swing arm and spring
    add(7, rod([[s * 0.100, 0.690, -0.56], [s * 0.095, 0.735, -0.68], [s * 0.088, 0.742, -0.815], [0, 0.744, -0.842]], 0.0115, thin, far ? 3 : 12));
  }
  add(1, loft([{ y: 0.490, z: 0.505, w: 0.082, h: 0.018, t: 0.4, e: 4 }, { y: 0.510, z: 0.560, w: 0.082, h: 0.016, t: 0.4, e: 4 }], 8, 1, 0.006));
  // mudguards follow the wheels
  const arc = (z: number, R: number, a0: number, a1: number, w: number) => Array.from({ length: hero ? 9 : far ? 4 : 6 }, (_, i, ) => { const t = i / (hero ? 8 : far ? 3 : 5), a = a0 + (a1 - a0) * t; return { y: 0.22 + Math.sin(a) * R, z: z + Math.cos(a) * R, w: w * (0.62 + 0.38 * Math.sin(Math.PI * (0.12 + 0.76 * t))), h: 0.011, t: Q - a, e: 2.6 } as Ring; });
  add(0, loft(arc(0.655, 0.246, 0.35, 2.45, 0.062), n, 1, 0.006)); add(1, loft(arc(-0.62, 0.252, 1.15, 2.75, 0.060), n, 1, 0.006)); out.push(plateAt(33, 0.150, 0.098, 0.505, -0.815, -0.28, true)); add(1, rod([[0, 0.60, -0.66], [0, 0.505, -0.800]], 0.012, thin)); add(9, loft([{ y: 0.657, z: -0.735, w: 0.060, h: 0.026, e: 3 }, { y: 0.657, z: -0.760, w: 0.052, h: 0.020, e: 3 }], n, 1, 0.006));
  // what only some have
  if (!far) add(7, rod([[0.085, 0.235, -0.24], [0.155, 0.012, -0.315], [0.180, 0.010, -0.285]], 0.0095, 6, 6), EXTRA.parked);
  add(1, loft([{ y: 0.895, z: -0.545, w: 0.128, h: 0.118, e: 5 }, { y: 0.895, z: -0.70, w: 0.150, h: 0.122, e: 5 }, { y: 0.895, z: -0.835, w: 0.136, h: 0.112, e: 5 }], n, 1, 0.022), EXTRA.box); if (!far) { add(9, loft([{ y: 0.850, z: -0.850, w: 0.075, h: 0.012, e: 4 }, { y: 0.850, z: -0.862, w: 0.072, h: 0.010, e: 4 }], 8, 1, 0.002), EXTRA.box); }
  { const g = new THREE.BoxGeometry(0.29, 0.185, 0.19), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * 0.80); p.setZ(i, p.getZ(i) * 0.78); } const o = g.toNonIndexed(), q = o.attributes.position, keep: number[] = []; for (let i = 0; i < q.count; i += 3) if (Math.min(q.getY(i), q.getY(i + 1), q.getY(i + 2)) < 0.09) for (let k = i; k < i + 3; k++) keep.push(q.getX(k), q.getY(k), q.getZ(k)); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); b.computeVertexNormals(); add(17, b.translate(0, 0.755, 0.600), EXTRA.basket); if (!far) for (const s of S) add(1, rod([[s * 0.055, 0.700, 0.455], [s * 0.055, 0.668, 0.53], [s * 0.055, 0.660, 0.66]], 0.007, 5, 6), EXTRA.basket); if (!far) add(1, rod([[-0.145, 0.8475, 0.505], [0.145, 0.8475, 0.505], [0.145, 0.8475, 0.695], [-0.145, 0.8475, 0.695], [-0.145, 0.8475, 0.505]], 0.005, 5, 24), EXTRA.basket); }
  add(18, loft([{ y: 0.40, z: 0.400, w: 0.27, h: 0.014, t: Q, e: 3 }, { y: 0.60, z: 0.418, w: 0.33, h: 0.018, t: Q, e: 3 }, { y: 0.82, z: 0.398, w: 0.35, h: 0.018, t: Q, e: 3 }, { y: 0.985, z: 0.372, w: 0.37, h: 0.018, t: Q, e: 3 }], n, m, 0.012, 1.35), EXTRA.quilt); for (const s of S) add(18, loft([{ x: s * 0.350, y: 1.030, z: 0.275, w: 0.040, h: 0.050, e: 2.6 }, { x: s * 0.300, y: 1.030, z: 0.330, w: 0.074, h: 0.060, e: 2.6 }, { x: s * 0.285, y: 1.020, z: 0.385, w: 0.066, h: 0.046, e: 2.6 }], n, 1, 0.02), EXTRA.quilt);
  // wheels: tyre, cast rim, brake disc in front, motor behind
  const seg = hero ? 36 : far ? 12 : 20;
  for (const z of [0.655, -0.62]) {
    const hub: [number, number] = [0.22, z], turned = (p: number[][], part: number, a = 0, s = 1) => out.push(tag(new THREE.LatheGeometry(p.map(([u, v]) => new THREE.Vector2(u, v)), seg).rotateZ(-s * Q).translate(0, 0.22, z), part, hub, a));
    out.push(tag(new THREE.TorusGeometry(0.180, 0.040, hero ? 12 : far ? 5 : 8, seg).rotateY(Q).translate(0, 0.22, z), PART.tyre, hub));
    if (far) { for (const s of S) turned([[0.001, 0.05], [0.05, 0.045], [0.06, 0.02], [0.15, 0.022]], PART.rim, 0.16, s); continue; }
    turned([[0.151, -0.027], [0.156, -0.026], [0.141, -0.014], [0.141, 0.014], [0.156, 0.026], [0.151, 0.027], [0.134, 0.016], [0.134, -0.016], [0.151, -0.027]], PART.rim);
    const back = z < 0, R = back ? 0.078 : 0.032, wd = back ? 0.052 : 0.042; turned([[0.001, -wd - 0.012], [0.014, -wd - 0.012], [0.016, -wd], [R * 0.9, -wd * 0.92], [R, -wd * 0.7], [R, wd * 0.7], [R * 0.9, wd * 0.92], [0.016, wd], [0.014, wd + 0.012], [0.001, wd + 0.012]], PART.rim);
    for (let k = 0; k < 5; k++) out.push(tag(loft([{ y: R * 0.8, z: 0, w: 0.013, h: 0.016, t: Q, e: 4 }, { y: 0.140, z: 0.018, w: 0.011, h: 0.011, t: Q, e: 4 }], hero ? 8 : 4, 1, 0).rotateX(k / 5 * Math.PI * 2).translate(0, 0.22, z), PART.rim, hub));
    if (!back) { out.push(tag(new THREE.RingGeometry(0.040, 0.088, seg).rotateY(Q).translate(0.044, 0.22, z), 35, hub)); add(1, loft([{ x: 0.050, y: 0.265, z: 0.572, w: 0.016, h: 0.030, t: 0.5, e: 4 }, { x: 0.050, y: 0.300, z: 0.590, w: 0.016, h: 0.026, t: 0.9, e: 4 }], 8, 1, 0.005)); }
  }
  if (rider) { const cell = [0.024, 0.036, 0.055][level]; for (const c of new Set(RIDER.map(b => b.col))) { const own = RIDER.filter(b => b.col === c), fineCell = Math.min(...own.map(b => b.flat ? Math.min(...b.flat) : Math.min(b.r, b.s))); out.push(melted(own, Math.max(Math.min(cell, fineCell * 1.1), cell * 0.5))); } }
  const g = mergeGeometries(out)!; out.forEach(q => q.dispose()); return g;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PART, Sheets, helm, loft, panel, plateAt, rod, seat, tag, type CarSpec } from './vehicles';

/* The yellow school bus: an upright body drawn as an outline that rises from the skirt to the roof. Nobody's make; it has what every bus of
   this kind has: a door on the right behind the front corner, hanging mirrors, a black line round the waist, warning lamps at the top corners.
   Same local space as in vehicles.ts: +z forward, +x the driver's side. */
const R1 = 0.30, R2 = 0.22; // corners in front and behind
/** height, and how far sides, front and back stand in there */
const RISE: [number, number, number, number][] = [[0.34, 0.035, 0.070, 0.050], [0.42, 0.010, 0.018, 0.012], [0.56, 0, 0, 0], [0.80, 0, 0, 0], [1.02, 0, 0.004, 0], [1.22, 0.003, 0.018, 0.008], [1.55, 0.018, 0.070, 0.026], [1.90, 0.038, 0.132, 0.050], [2.22, 0.060, 0.190, 0.076], [2.50, 0.088, 0.250, 0.110], [2.60, 0.118, 0.300, 0.150], [2.68, 0.170, 0.372, 0.215], [2.735, 0.265, 0.490, 0.330], [2.765, 0.420, 0.680, 0.520]];
const mirrorY = 1.80;

export function busGeometry(c: CarSpec, level: 0 | 1 | 2) {
  const fine = level < 2, hero = level === 0, HW = c.W / 2, HL = c.L / 2, S = new Sheets(), nf = hero ? 6 : fine ? 3 : 2, nc = hero ? 7 : fine ? 4 : 2, ns = hero ? 16 : fine ? 8 : 3, wheels = [c.mid - c.base / 2, c.mid + c.base / 2], Ra = c.wheel + 0.055, out: THREE.BufferGeometry[] = [], Q = Math.PI / 2;
  // half an outline from the middle of the front to the middle of the back; `a` and `b` are the way along it from either end, measured on the widest one
  const half = HW - R1 + R1 * Q + (c.L - R1 - R2) + R2 * Q + HW - R2;
  const ring = (ins: number, df: number, dr: number) => {
    const w = HW - ins, zf = HL - df, zr = dr - HL, p: { x: number; z: number; a: number }[] = [], bow = (x: number) => 0.055 * (x / HW) ** 2;
    for (let i = 0; i < nf; i++) { const t = i / nf; p.push({ x: (w - R1) * t, z: zf - bow((w - R1) * t), a: (HW - R1) * t }); }
    for (let i = 0; i <= nc; i++) { const t = i / nc * Q; p.push({ x: w - R1 + R1 * Math.sin(t), z: zf - R1 + R1 * Math.cos(t) - bow(w - R1) * Math.cos(t), a: HW - R1 + R1 * t }); }
    const z0 = zf - R1, z1 = zr + R2, a0 = HW - R1 + R1 * Q, side = c.L - R1 - R2; for (let i = 1; i < ns; i++) { const t = i / ns; p.push({ x: w, z: z0 + (z1 - z0) * t, a: a0 + side * t }); }
    for (let i = 0; i <= nc; i++) { const t = i / nc * Q; p.push({ x: w - R2 + R2 * Math.cos(t), z: z1 - R2 * Math.sin(t), a: a0 + side + R2 * t }); }
    for (let i = 1; i <= nf; i++) { const t = i / nf; p.push({ x: (w - R2) * (1 - t), z: zr, a: a0 + side + R2 * Q + (HW - R2) * t }); }
    return p;
  };
  const rows = RISE.filter((_, i) => hero || [0, 1, 3, 5, 7, 9, 11, 13].includes(i)), wall = rows.filter(r => r[0] <= 2.5), roof = rows.filter(r => r[0] >= 2.5);
  for (const sd of [1, -1]) {
    const grid = (l: typeof RISE) => l.map(([y, ins, df, dr]) => ring(ins, df, dr).map(q => ({ p: [q.x * sd, y, q.z], a: q.a, b: half - q.a })));
    S.grid(grid(wall), PART.side, sd > 0); const top = grid(roof); top.push(top[top.length - 1].map(q => ({ p: [0, 2.785, Math.max(-HL + 0.9, Math.min(HL - 1.1, q.p[2]))], a: q.a, b: q.b }))); S.grid(top, PART.top, sd > 0);
  }
  out.push(S.geo(0.62));
  // underneath, wheel housings, black rings round the openings
  out.push(tag(new THREE.BoxGeometry(c.W - 0.5, 0.14, c.L - 0.7).translate(0, 0.42, 0), PART.dark));
  for (const w of wheels) for (const sd of [1, -1]) {
    out.push(tag(new THREE.CircleGeometry(Ra + 0.03, fine ? 24 : 10).rotateY(sd * Q).translate(sd * (HW - (fine ? 0.50 : 0.24)), c.wheel, w), PART.black));
    if (fine) out.push(tag(new THREE.CylinderGeometry(Ra + 0.012, Ra + 0.012, 0.50, 26, 1, true, -0.12, Math.PI + 0.24).rotateZ(Q).rotateX(0).translate(sd * (HW - 0.245), c.wheel, w), PART.black));
    if (fine) out.push(tag(new THREE.TorusGeometry(Ra + 0.012, 0.022, 6, hero ? 34 : 18, Math.PI + 0.16).rotateZ(-0.08).rotateY(Q).translate(sd * (HW - 0.004), c.wheel, w), PART.black));
    const r = c.wheel, tw = 0.13, back = w < 0, x = sd * (HW - 0.055 - tw), seg = hero ? 40 : fine ? 22 : 12, lathe = (p: number[][], part: number, a = 0) => out.push(tag(new THREE.LatheGeometry(p.map(([u, v]) => new THREE.Vector2(u, v)), seg).rotateZ(-sd * Q).translate(x, r, w), part, [r, w], a));
    lathe(fine ? [[r * 0.60, tw * 0.80], [r * 0.66, tw * 0.96], [r * 0.78, tw], [r * 0.93, tw * 0.96], [r * 0.99, tw * 0.78], [r, tw * 0.5], [r, -tw * 0.6], [r * 0.95, -tw]] : [[r * 0.60, tw * 0.8], [r * 0.95, tw], [r, tw * 0.6], [r, -tw]], PART.tyre);
    if (back && fine) out.push(tag(new THREE.CylinderGeometry(r, r, 0.24, seg, 1, true).rotateZ(Q).translate(x - sd * 0.28, r, w), PART.tyre, [r, w])); // twin tyres
    // pressed steel: in front the hub stands out, behind it lies deep
    lathe(back ? [[0.001, -tw * 0.05], [r * 0.12, -tw * 0.10], [r * 0.15, -tw * 0.55], [r * 0.34, -tw * 0.62], [r * 0.46, -tw * 0.35], [r * 0.54, tw * 0.45], [r * 0.60, tw * 0.90], [r * 0.625, tw * 0.94]] : [[0.001, tw * 1.12], [r * 0.10, tw * 1.08], [r * 0.14, tw * 0.80], [r * 0.32, tw * 0.72], [r * 0.40, tw * 0.55], [r * 0.52, tw * 0.10], [r * 0.565, tw * 0.55], [r * 0.60, tw * 0.90], [r * 0.625, tw * 0.94]], PART.rim, r * 0.62);
    if (hero) for (let k = 0; k < 10; k++) out.push(tag(new THREE.CylinderGeometry(0.013, 0.014, 0.030, 6).rotateZ(Q).translate(sd * tw * (back ? -0.50 : 0.80), r * 0.255, 0).rotateX(k / 10 * Math.PI * 2).translate(x, r, w), PART.chrome, [0, 0]));
  }
  const plateZ = [HL + 0.012, -HL - 0.012]; out.push(plateAt(PART.plate, 0.44, 0.14, 0.475, plateZ[0], 0, false), plateAt(PART.plate, 0.44, 0.14, 0.70, plateZ[1], 0, true));
  if (!fine) return done(out);
  for (const [y, z] of [[0.475, plateZ[0] - 0.030], [0.70, plateZ[1] + 0.030]]) out.push(tag(new THREE.BoxGeometry(0.462, 0.160, 0.05).translate(0, y, z), PART.black));
  const n = hero ? 14 : 8, thin = hero ? 8 : 5;
  // mirrors hanging in front of the corners
  for (const sd of [1, -1]) {
    out.push(tag(rod([[sd * 1.045, 2.44, HL - 0.52], [sd * 1.10, 2.42, HL - 0.10], [sd * 1.24, 2.30, HL + 0.02], [sd * 1.26, 2.08, HL + 0.03]], 0.017, thin, hero ? 16 : 8), PART.black));
    out.push(tag(loft([{ x: sd * 1.26, y: mirrorY + 0.02, z: HL - 0.015, w: 0.098, h: 0.225, e: 4 }, { x: sd * 1.26, y: mirrorY + 0.02, z: HL + 0.035, w: 0.094, h: 0.215, e: 3.6 }, { x: sd * 1.26, y: mirrorY + 0.03, z: HL + 0.075, w: 0.066, h: 0.165, e: 3 }], n, 1, 0.012), PART.mirror));
  }
  // cooling unit and hatches on the roof
  out.push(tag(loft([{ y: 2.79, z: -1.25, w: 0.60, h: 0.050, e: 5 }, { y: 2.855, z: -1.02, w: 0.68, h: 0.112, e: 5 }, { y: 2.862, z: 0.95, w: 0.68, h: 0.112, e: 5 }, { y: 2.80, z: 1.42, w: 0.58, h: 0.045, e: 5 }], hero ? 26 : 14, 1, 0.03), PART.paint));
  for (const z of [-2.35, 2.15]) out.push(tag(loft([{ y: 2.765, z: z - 0.28, w: 0.30, h: 0.040, e: 7 }, { y: 2.770, z: z + 0.28, w: 0.30, h: 0.040, e: 7 }], n, 1, 0.012), PART.paint));
  // warning lamps at the upper corners, front and back
  for (const sd of [1, -1]) for (const [x, y, z, back] of [[0.70, 2.585, HL - 0.345, 0], [0.76, 2.575, 0.190 - HL, 1]]) out.push(tag(loft([{ x: sd * x, y, z: z + (back ? 0.05 : -0.05), w: 0.075, h: 0.052, e: 3 }, { x: sd * x, y, z: z + (back ? -0.055 : 0.055), w: 0.068, h: 0.046, e: 3 }], n, 1, 0.014), PART.caliper));
  // folded stop sign on the driver's side, grab rails of the door, wipers, exhaust
  { const g = new THREE.CircleGeometry(0.185, 8, Q / 4), uv = g.toNonIndexed(), t = tag(uv.clone().rotateY(Q).translate(HW + 0.030, 1.115, 2.02), PART.sign), a = uv.attributes.uv, z = t.attributes.zone as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) z.setXYZ(i, PART.sign, a.getX(i), a.getY(i)); out.push(t, tag(new THREE.CylinderGeometry(0.190, 0.190, 0.022, 8).rotateX(0).rotateZ(Q).rotateX(Q / 4).translate(HW + 0.017, 1.115, 2.02), PART.black)); }
  for (const [x0, x1] of [[-0.86, -0.06], [0.06, 0.86]]) { const on = (x: number, y: number, up: number) => [x, y, HL - 0.022 - (y - 1.22) * 0.158 - 0.055 * (x / HW) ** 2 + up]; out.push(tag(rod([on(x0, 1.315, 0.02), on((x0 + x1) / 2, 1.335, 0.02), on(x1, 1.355, 0.02)], 0.009, 5), PART.black), tag(rod([on(x1 - 0.06, 1.19, 0.01), on(x1 - 0.16, 1.27, 0.035), on((x0 + x1) / 2, 1.335, 0.03)], 0.010, 5), PART.black)); }
  out.push(tag(new THREE.CylinderGeometry(0.045, 0.045, 0.2, hero ? 14 : 8, 1, true).rotateX(Q).translate(-0.72, 0.36, 0.06 - HL), PART.chrome));
  return done(out);
}
/** what one sees from the driver's place */
export function busCockpit(c: CarSpec) {
  const out: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, style = 0) => out.push(tag(g, PART.cabin, [0, 0], style)), y = 1.24;
  add(new THREE.BoxGeometry(c.W - 0.12, 0.04, c.L - 0.6).translate(0, 0.92, -0.05), 2); add(loft([{ y: y - 0.10, z: 3.20, w: 0.98, h: 0.07, e: 7 }, { y: y - 0.02, z: 3.30, w: 1.00, h: 0.09, e: 7 }, { y: y - 0.02, z: 3.55, w: 0.95, h: 0.07, e: 7 }, { y: y - 0.05, z: 3.70, w: 0.80, h: 0.04, e: 7 }], 28, 2, 0.02)); add(new THREE.BoxGeometry(1.95, 0.32, 0.08).translate(0, y - 0.20, 3.36));
  add(loft([{ x: 0.52, y: y + 0.045, z: 3.165, w: 0.24, h: 0.085, e: 4 }, { x: 0.52, y: y + 0.05, z: 3.30, w: 0.23, h: 0.075, e: 4 }, { x: 0.52, y: y + 0.03, z: 3.45, w: 0.18, h: 0.03, e: 4 }], 18, 1, 0)); out.push(panel(0.42, 0.13, 0.52, y + 0.048, 3.158, 0.30, 3), panel(0.26, 0.15, 0.06, y + 0.03, 3.165, 0.30, 4), ...helm(0.52, y + 0.03, 2.98, 0.235, 0.85)); add(rod([[0.52, y + 0.02, 2.99], [0.52, 0.95, 3.22]], 0.035, 8));
  out.push(...seat(0.52, 1.12, 2.34, 0.25, 0.62)); for (let k = 0; k < 6; k++) for (const x of [0.62, -0.62]) if (k < 5 || x > 0) for (const o of [-0.20, 0.20]) out.push(...seat(x + o, 1.12, 1.35 - k * 0.80, 0.19, 0.60, false));
  for (const [x, z] of [[-0.30, 2.70], [0.28, 2.02], [-0.30, 1.75]]) add(rod([[x, 0.94, z], [x, 2.72, z]], 0.017, 8), 5); for (const x of [0.36, -0.36]) add(rod([[x, 2.50, 1.7], [x, 2.50, -3.2]], 0.015, 8), 5);
  return done(out);
}
function done(out: THREE.BufferGeometry[]) { const g = mergeGeometries(out)!; out.forEach(q => q.dispose()); return g; }

const f = (v: number) => v.toFixed(3);
/** head: the light of the place and the helpers all vehicles share; tail: from surface to screen colour (traffic.ts) */
export function busShader(c: CarSpec, head: string, tail: string) {
  const w1 = c.mid - c.base / 2, w2 = c.mid + c.base / 2;
  return /* glsl */ `${head}
  const float HW = ${f(c.W / 2)}, HL = ${f(c.L / 2)}, WR = ${f(c.wheel)}, RA = ${f(c.wheel + 0.055)};
  float words(vec2 uv, float k){ if (uv.x < 0.01 || uv.x > 0.99 || uv.y < 0.02 || uv.y > 0.98) return 0.0; float x0 = k < 0.5 ? 0.0 : k < 1.5 ? 0.25 : 0.75, w = k > 0.5 && k < 1.5 ? 0.5 : 0.25; return texture2D(tPlates, vec2(x0 + uv.x * w, uv.y / 3.0)).r; }
  float disc(vec2 p, float r){ return length(p) - r; }
  /** through a pane: rows of seats, the windows across and at the ends */
  vec3 cabin(vec3 p, vec3 r, vec3 rw, vec3 light){
    float tx = abs(r.x) > 1e-3 ? ((r.x > 0.0 ? 1.06 : -1.06) - p.x) / r.x : 99.0, tz = abs(r.z) > 1e-3 ? ((r.z > 0.0 ? 3.62 : -3.78) - p.z) / r.z : 99.0, ty = abs(r.y) > 1e-3 ? ((r.y > 0.0 ? 2.58 : 0.94) - p.y) / r.y : 99.0; tx = tx < 0.02 ? 99.0 : tx; tz = tz < 0.02 ? 99.0 : tz; ty = ty < 0.02 ? 99.0 : ty; float t = min(tx, min(ty, tz)); vec3 q = p + r * t, col;
    if (t == ty) col = light * (r.y > 0.0 ? 0.16 : 0.030); else { bool pane = q.y > 1.29 && q.y < 2.20 && (t == tx ? abs(q.z + 0.3) < 2.95 && abs(fract((q.z - 2.62) / 0.995) - 0.5) < 0.455 || q.z > 2.85 && q.z < 3.45 : abs(q.x) < 0.88); col = pane ? street(rw, 1.6) * 0.60 : light * 0.055; }
    for (int i = 0; i < 6; i++) { float zs = 1.24 - 0.80 * float(i), ts = (zs - p.z) / r.z; if (ts <= 0.0 || ts >= t) continue; vec3 s = p + r * ts; float d = box2(vec2(abs(abs(s.x) - 0.62) - 0.20, s.y - 1.36), vec2(0.185, 0.36), 0.08); float m = smoothstep(0.012, -0.012, d); if (m > 0.0) { col = mix(col, light * vec3(0.030, 0.055, 0.115) * (0.7 + 0.5 * smoothstep(1.3, 1.7, s.y)), m); if (m > 0.5) t = ts; } }
    { float zs = 2.24, ts = (zs - p.z) / r.z; if (ts > 0.0 && ts < t) { vec3 s = p + r * ts; float d = min(box2(vec2(s.x - 0.52, s.y - 1.42), vec2(0.24, 0.36), 0.08), box2(vec2(s.x - 0.52, s.y - 1.90), vec2(0.11, 0.08), 0.05)); col = mix(col, light * 0.04, smoothstep(0.012, -0.012, d)); if (vState.w > 0.5) { vec3 h = p + r * ((zs + 0.14 - p.z) / r.z); float e = min(length((h.xy - vec2(0.52, 1.92)) * vec2(1.1, 0.9)) - 0.105, box2(h.xy - vec2(0.52, 1.56), vec2(0.23, 0.26), 0.12)); col = mix(col, light * (h.y > 1.82 ? vec3(0.075, 0.05, 0.038) : vec3(0.035, 0.045, 0.07)), smoothstep(0.012, -0.012, e)); } } }
    if (r.y < -0.01) { float td = (1.25 - p.y) / r.y; vec3 s = p + r * td; if (td > 0.0 && td < t && s.z > 3.18) col = light * 0.045; }
    { float zw = 3.0, tw = (zw - p.z) / r.z; if (tw > 0.0 && tw < t) { vec3 s = p + r * tw; float o = length((s.xy - vec2(0.52, 1.27)) * vec2(1.0, 1.5)); col = mix(col, light * 0.05, smoothstep(0.026, 0.012, abs(o - 0.235))); } }
    return col; }
  void main(){
    float gone = hidden(0.04); if (gone <= 0.01) discard; int kind = int(vZ.x + 0.5); float ay = vL.y, ax = abs(vL.x), z = vL.z, seed = vState.z, moving = step(0.5, mod(vState.w, 2.0)), highBeam = step(3.5, mod(vState.w, 8.0)), night = max(clamp(lamps * 2.2, 0.0, 1.0), highBeam);
    vec3 n = normalize(vN), ray = normalize(vW - eye), alb = pow(vPaint.rgb, vec3(2.2)), glow = vec3(0.0), tint = vec3(0.56, 0.61, 0.60); bool behind = dot(n, ray) > 0.0; if (behind) n = normalize(n - 1.02 * dot(n, ray) * ray);
    vec3 rl = vec3(ray.x * vSC.y - ray.z * vSC.x, ray.y, ray.x * vSC.x + ray.z * vSC.y); vec2 deep = vL.xy + rl.xy * (0.045 / max(abs(rl.z), 0.3));
    float metal = vPaint.w, shine = 1.0, gloss = 600.0, glass = 0.0, hollow = 0.0, inner = 0.0, dark = 0.0, gap = 0.0, ink = 0.0;
    if (kind == 0) {
      float a = vZ.y, b = vZ.z, arch = min(length(vec2(z - ${f(w1)}, ay - WR)), length(vec2(z - ${f(w2)}, ay - WR))) - RA; bool nose = a < 1.31, tail = b < 1.262, left = vL.x > 0.0; if (!nose && !tail && arch < 0.0) discard;
      if (nose) {
        vec2 p = vec2(a * sign(vL.x), ay); tint = vec3(0.74, 0.80, 0.78); float scr = box2(p - vec2(0.0, 1.865), vec2(1.12, 0.625), 0.13); glass = edge(scr + 0.045); dark = edge(scr);
        float head = box2(p - vec2(0.0, 2.405), vec2(0.66, 0.066), 0.02); if (glass > 0.0 && ay > 2.33) { dark = 1.0; glass = 0.0; } // the sign above the driver's view
        if (head < 0.0 && vIn < 0.5) { float w = words(vec2((p.x + 0.13) / 0.26, (ay - 2.342) / 0.126), 0.0), led = mix(1.0, smoothstep(0.5, 0.25, max(abs(fract(p.x * 85.0) - 0.5), abs(fract(ay * 85.0) - 0.5))) * 1.5, 1.0 - smoothstep(0.25, 0.6, fwidth(p.x) * 85.0)); glow += vec3(1.0, 0.36, 0.03) * w * led * mix(0.55, 1.1, night); }
        ink = words(vec2((p.x + 0.27) / 0.54, (ay - 0.955) / 0.27), 0.0);
        float ld = box2(vec2(a - 0.86, ay - 0.795), vec2(0.265, 0.098), 0.060), lamp = edge(ld), gr = box2(p - vec2(0.0, 0.795), vec2(0.50, 0.062), 0.03), low = box2(p - vec2(0.0, 0.475), vec2(0.62, 0.052), 0.03), fog = box2(vec2(a - 0.88, ay - 0.475), vec2(0.115, 0.048), 0.03);
        if (gr < 0.0 || low < 0.0 || fog < 0.0) { float bars = smoothstep(0.24, 0.36, abs(fract((gr < 0.0 ? deep.y : ay) * 34.0) - 0.5)) * (1.0 - smoothstep(0.012, 0.03, fwidth(ay))); alb = vec3(0.008) + vec3(gr < 0.0 ? 0.13 : 0.03) * bars; metal = 0.5 * bars; shine = 0.3 * bars; gloss = 60.0; hollow = 1.0; if (fog < 0.0) { float o = disc(vec2(a - 0.88, ay - 0.475), 0.036); if (o < 0.0) { alb = vec3(0.42); shine = 0.8; hollow = 0.0; } } }
        gap = max(gap, max(seam(ay - 0.625, 0.006), 0.6 * edge(abs(gr - 0.006) - 0.004))); gap = max(gap, seam(box2(p - vec2(0.0, 0.795), vec2(0.60, 0.145), 0.04), 0.005) * step(0.63, ay));
        if (lamp > 0.0) { float x = a - 0.86 + (abs(deep.x) - ax) * 0.8, y = ay - 0.795, l1 = length(vec2(x + 0.145, y)), l2 = length(vec2(x + 0.005, y)), l = min(l1, l2); vec3 in1 = mix(vec3(0.035), vec3(0.16), smoothstep(0.3, 0.9, abs(sin(x * 70.0))) * step(0.08, x)); in1 = mix(in1, vec3(0.45), smoothstep(0.066, 0.061, l) * smoothstep(0.050, 0.054, l)); float orb = smoothstep(0.052, 0.048, l); in1 = mix(in1, vec3(0.10, 0.11, 0.12) + 0.45 * smoothstep(0.018, 0.0, length(vec2((l1 < l2 ? x + 0.145 : x + 0.005) + 0.016, y - 0.018))), orb);
          float strip = edge(abs(y - 0.076) - 0.006) * step(-0.21, x); in1 = mix(in1, vec3(0.6), strip); in1 = mix(in1, vec3(0.42, 0.13, 0.012), step(0.085, x) * step(abs(y), 0.045)); in1 *= mix(0.35, 1.0, smoothstep(0.0, -0.010, ld)); alb = in1; metal = gap = hollow = 0.0; shine = 0.9; glow += moving * (vec3(1.0, 0.96, 0.88) * (orb * 5.0 + 0.25) * night + vec3(1.0) * strip * mix(0.7, 1.7, night)); }
        gap = max(gap, 0.5 * edge(abs(ld - 0.004) - 0.004));
      } else if (tail) {
        vec2 p = vec2(-b * sign(vL.x), ay); float win = box2(p - vec2(0.0, 1.80), vec2(0.86, 0.43), 0.11); glass = edge(win + 0.035); dark = edge(win); ink = words(vec2((p.x + 0.58) / 1.16, (ay - 0.98) / 0.29), 1.0);
        ink = max(ink, edge(abs(ay - 1.065) - 0.030) * step(0.80, b)); gap = max(seam(box2(p - vec2(0.0, 1.43), vec2(0.74, 0.90), 0.06), 0.006), seam(ay - 0.50, 0.006)); dark = max(dark, edge(ay - 0.485));
        float tray = box2(vec2(b - 0.985, ay - 0.80), vec2(0.105, 0.235), 0.05); if (tray < 0.0) { float l = 9.0; vec3 lens = vec3(0.0); float dy = ay - 0.80; vec2 e = vec2(b - 0.985, 0.0); float l1 = disc(vec2(e.x, dy - 0.145), 0.066), l2 = disc(vec2(e.x, dy), 0.066), l3 = disc(vec2(e.x, dy + 0.145), 0.066), rib = 0.7 + 0.3 * sin(length(vec2(e.x, min(abs(dy), min(abs(dy - 0.145), abs(dy + 0.145))))) * 420.0) * (1.0 - smoothstep(0.004, 0.012, fwidth(ay)));
          alb = vec3(0.018); metal = 0.0; shine = 0.6; dark = 0.0; ink = 0.0; if (l1 < 0.0) { alb = vec3(0.30, 0.010, 0.010) * rib; glow = moving * vec3(1.0, 0.045, 0.02) * (night * 0.7 + vState.y * 1.6); } else if (l2 < 0.0) alb = vec3(0.40, 0.13, 0.015) * rib; else if (l3 < 0.0) alb = vec3(0.36) * rib; }
        float refl = edge(box2(vec2(b - 0.80, ay - 0.44), vec2(0.09, 0.016), 0.008)); if (refl > 0.0) { alb = vec3(0.30, 0.012, 0.012); dark *= 1.0 - refl; metal = 0.0; }
        float hatch = box2(p - vec2(0.0, 0.70), vec2(0.27, 0.10), 0.03); if (hatch < 0.0) alb *= 0.7; gap = max(gap, 0.4 * edge(abs(hatch) - 0.004));
      } else {
        float band = box2(vec2(z + 0.365, ay - 1.745), vec2(3.02, 0.505), 0.09), u = fract((z - 2.62) / 0.995) - 0.5, w = box2(vec2(u * 0.995, ay - 1.745), vec2(0.468, 0.452), 0.06); dark = edge(band); glass = edge(w) * step(band, -0.02); float bar = max(edge(abs(u * 0.995) - 0.009) * step(ay, 1.96), edge(abs(ay - 1.96) - 0.009)); if (glass > 0.0) { glass *= 1.0 - bar; if (bar > 0.0) { alb = vec3(0.05); } }
        ink = edge(abs(ay - 1.065) - 0.030);
        if (left) { float d = box2(vec2(z - 3.08, ay - 1.73), vec2(0.37, 0.52), 0.09); dark = max(dark, edge(d)); float g1 = edge(d + 0.035) * (1.0 - edge(abs(z - 3.06) - 0.010)); glass = max(glass, g1); if (z > 2.68) { gap = max(gap, 0.0); } }
        else { float d = box2(vec2(z - 3.155, ay - 1.34), vec2(0.365, 0.945), 0.05); if (d < 0.0) { ink = 0.0; } dark = max(dark, edge(d + 0.012)); float leaf = box2(vec2(abs(z - 3.155) - 0.175, ay - 1.36), vec2(0.140, 0.850), 0.05); glass = max(glass, edge(leaf)); gap = max(gap, seam(d, 0.007)); gap = max(gap, seam(z - 3.155, 0.006) * step(d, 0.0)); }
        vec2 t = vec2(0.5 + (left ? -1.0 : 1.0) * (z - 0.08) / 0.64, (ay - 0.655) / 0.32); ink = max(ink, words(t, 0.0)); // 校车
        float h = min(box2(vec2(abs(z - 0.08) - 1.02, ay - 0.74), vec2(0.46, 0.20), 0.03), 9.0); gap = max(gap, seam(h, 0.006)); { vec2 k = vec2(abs(abs(z - 0.08) - 1.02) - 0.36, ay - 0.60); float e = box2(k, vec2(0.035, 0.014), 0.008); if (e < 0.0) { alb = vec3(0.02); metal = 0.0; } }
        float lv = box2(vec2(z + 3.12, ay - 0.80), vec2(0.27, 0.15), 0.03); if (lv < 0.0) { float s = smoothstep(0.1, 0.5, abs(fract(ay * 26.0) - 0.5)); alb *= mix(0.25, 1.0, s); n.y += 0.5 * (s - 0.5); n = normalize(n); } gap = max(gap, 0.6 * edge(abs(lv) - 0.004)); if (left) gap = max(gap, seam(box2(vec2(z + 1.40, ay - 0.88), vec2(0.10, 0.10), 0.02), 0.005));
        gap = max(gap, max(seam(ay - 0.53, 0.005), seam(z - 2.80, 0.004) * step(ay, 1.2) * (left ? 1.0 : 0.0))); dark = max(dark, edge(ay - 0.40)); dark = max(dark, edge(arch - 0.02));
        float side = edge(box2(vec2(abs(z - 0.08) - 1.02, ay - 0.47), vec2(0.045, 0.014), 0.006)); if (side > 0.0) { alb = vec3(0.42, 0.14, 0.015); metal = gap = 0.0; dark = 0.0; }
      }
      if (vIn > 0.5 && behind) { if (glass > 0.5) discard; inner = ay > 1.24 ? 0.30 : 0.10; }
    } else if (kind == 2) { float rb = abs(fract(z / 0.995) - 0.5) * 0.995; gap = max(seam(rb, 0.004) * 0.7, seam(abs(vL.x) - 0.80, 0.004)); if (vIn > 0.5 && behind) inner = 0.34; }
    else if (kind == 4) { alb = vec3(0.006); metal = shine = 0.0; if (vIn > 0.5) discard; }
    else if (kind == 5) { float r = length(vL.yz - vHub) / vHub.x; alb = vec3(0.022) * (r > 0.97 ? 0.7 + 0.8 * step(0.35, abs(fract(vL.x * 24.0) - 0.5) * 2.0) : 1.0 - 0.35 * smoothstep(0.02, 0.0, abs(r - 0.86))); alb = mix(alb, vec3(0.10, 0.09, 0.075), 0.22); metal = 0.0; shine = 0.10; gloss = 14.0; }
    else if (kind == 6) { vec2 q = vL.yz - vHub; float r = length(q) / vZ.y, an = atan(q.x, q.y) / 6.2831853, hole = length(vec2((fract(an * 8.0) - 0.5) * 0.785 * 0.70, (r - 0.70) * 1.15)) - 0.095; alb = vec3(0.34, 0.345, 0.36) * mix(0.55, 1.0, smoothstep(0.80, 0.95, r) + smoothstep(0.62, 0.45, r)); alb = mix(alb, vec3(0.012), edge(hole)); metal = 0.35 * (1.0 - edge(hole)); shine = 0.3 * (1.0 - edge(hole)); gloss = 50.0; alb = mix(alb, vec3(0.12, 0.10, 0.08), 0.25); }
    else if (kind == 7) { if (dot(normalize(vN), vec3(vSC.x, 0.0, vSC.y)) < -0.75) { alb = vec3(0.02); shine = 6.0; } else { alb = vec3(0.013); shine = 0.4; } metal = 0.0; }
    else if (kind == 8) { alb = vec3(0.38); metal = 0.8; shine = 0.6; gloss = 90.0; if (z < -HL + 0.2 && behind) { alb = vec3(0.012); metal = shine = 0.0; } }
    else if (kind == 9) { alb = vec3(0.014); metal = 0.0; shine = 0.35; gloss = 60.0; }
    else if (kind == 10) { if (n.y < 0.5 && abs(ay - 2.86) < 0.055 && z > -1.0 && z < 0.95) alb *= mix(0.25, 1.0, smoothstep(0.1, 0.5, abs(fract(ay * 32.0) - 0.5))); if (n.y > 0.6 && abs(z + 0.03) < 0.8 && ax < 0.56) { float o = min(length(vec2(vL.x, abs(z + 0.03) - 0.42)), 9.0); if (o < 0.30) alb *= 0.35 + 0.5 * step(0.5, fract(o * 34.0)); } }
    else if (kind == 12) { alb = plate(vZ.yz, 0.0, 8.0, seed) * 0.62; metal = 0.0; shine = 0.25; gloss = 60.0; }
    else if (kind == 13) { alb = vec3(0.42, 0.13, 0.012); metal = 0.0; shine = 0.9; }
    else if (kind == 14) { float w = words(vZ.yz, 2.0); alb = mix(vec3(0.45, 0.010, 0.012), vec3(0.62), max(w, 0.0)); metal = 0.0; shine = 0.3; }
    if (ink > 0.0) { alb = mix(alb, vec3(0.012), ink * (1.0 - dark)); metal *= 1.0 - ink; }
    if (dark > 0.0) { alb = mix(alb, vec3(0.013), dark); metal *= 1.0 - dark; shine = mix(shine, min(shine, 0.45), dark); }
    alb *= 1.0 - 0.88 * min(gap, 1.0); shine *= 1.0 - 0.7 * min(gap, 1.0); if (kind == 0) alb = mix(alb, vec3(0.16, 0.145, 0.12), 0.20 * smoothstep(0.75, 0.35, ay));
    if (winter > 0.5 && (kind == 0 || kind == 2 || kind == 10) && n.y > 0.35) { float s = n1(vL.x * 7.0 + seed * 40.0) * 0.5 + n1(vL.z * 6.0 + vL.x * 3.0) * 0.5, lie = smoothstep(0.45, 0.85, n.y + (s - 0.5) * 0.5) * (moving > 0.5 ? smoothstep(0.50, 0.72, s) : 1.0); alb = mix(alb, vec3(0.80, 0.84, 0.90), lie); metal *= 1.0 - lie; shine *= 1.0 - lie; }
    ${tail}`;
}

import * as THREE from 'three';
import { LIVE_LIGHT, LivePass } from '../core/live';
import type { PhotoPass } from '../core/photoproject';
import { wx, wz } from './layout';
import { CARS, CarSpec, bikeGeometry, carGeometry } from './vehicles';

/* Cars and e-bikes on the two streets beside the campus. They are made up; the real streets are simply as busy as this.
   Drawn with everything that moves (LivePass), over the relit picture: no street picture is ever projected onto them. */
const G = (v: number) => v.toFixed(3);
const MAX = 90, near2 = 46 * 46;

const vertexShader = /* glsl */ `attribute vec3 zone; attribute vec2 hub; attribute vec4 place, paint, state; varying vec3 vL, vN, vW, vZ; varying vec2 vHub; varying vec4 vPaint, vState; varying vec2 vSC;
  void main(){ vec3 p = position, n = normal; vL = p; vZ = zone; vHub = hub; vPaint = paint; vState = state;
    if (zone.x > 4.5 && zone.x < 6.5) { float a = state.x / hub.x, c = cos(a), s = sin(a); vec2 q = p.yz - hub; p.yz = hub + vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c); }
    float c = cos(place.w), s = sin(place.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); vSC = vec2(s, c); vN = R * n; vW = R * p + place.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;

/** light and mirror image of the street for something shiny */
const SHINE = /* glsl */ `uniform vec3 horizon, zenith;
  float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 91.3) * 4375.5), fract(sin((i + 1.0) * 91.3) * 4375.5), f); }
  vec3 street(vec3 r, float y){ // what a polished surface at height y sees in direction r
    float a = atan(r.z, r.x) * 6.0, town = 0.09 + 0.16 * n1(a) * n1(a * 2.7 + 4.0), blur = 0.035; vec3 sky = mix(horizon, zenith, 1.0 - exp(-max(r.y, 0.0) * 3.2)) + sunC * 0.10 * pow(max(dot(r, dir), 0.0), 12.0);
    vec3 walls = skyC * mix(0.22, 0.42, n1(a * 1.7 + 9.0)) + sunC * 0.09 + lamps * vec3(0.05, 0.036, 0.022), road = (skyC * 0.8 + sunC * max(dir.y, 0.0) * 0.8) * 0.085 + lamps * vec3(0.022, 0.018, 0.012); road *= mix(0.35, 1.0, clamp(y * 1.6, 0.0, 1.0));
    return mix(road, mix(walls, sky, smoothstep(town - blur, town + blur, r.y)), smoothstep(-0.03, 0.012, r.y)); }
  float edge(float d){ return clamp(0.5 - d / (fwidth(d) + 1e-5), 0.0, 1.0); } // inside where d < 0
  float seam(float d, float w){ float f = max(fwidth(d), w); return (w / f) * (1.0 - smoothstep(0.3 * f, f, abs(d))); }
  float box2(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  vec3 daylight(vec3 w, vec3 n, float y, out float sh){ // sky, bounce and lamps on a surface; sh: sunshine
    vec3 gs, gb; float nl = max(dot(n, dir), 0.0); sh = nl > 0.0 ? sunny3(w, n) : 0.0; vec3 amb = skyC * mix(0.42, 1.0, n.y * 0.5 + 0.5) + sunC * 0.10 * (0.5 - 0.5 * n.y); float gk = bounce(w + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk);
    return (amb + (lamps > 0.0 ? lamps * lampLight(w, n, 0.0) : vec3(0.0))) * mix(0.42, 1.0, smoothstep(0.0, 0.75, y + 0.5 * max(n.y, 0.0))); }`;

function carShader(c: CarSpec) {
  const wz1 = c.mid - c.base / 2, wz2 = c.mid + c.base / 2, nose = c.top[c.top.length - 1][1], tail = c.top[0][1], van = c.name === 'van', suv = c.name === 'suv', sedan = c.name === 'sedan';
  return /* glsl */ `${LIVE_LIGHT} ${SHINE} varying vec3 vL, vN, vW, vZ; varying vec2 vHub, vSC; varying vec4 vPaint, vState;
  const float HW = ${G(c.W / 2)}, HL = ${G(c.L / 2)}, WR = ${G(c.wheel)}, RA = ${G(c.wheel + 0.055)}, SILL = ${G(c.sill)}, B0 = ${G(c.side[0])}, B1 = ${G(c.side[1])}, B2 = ${G(c.side[2])};
  float beltAt(float z){ return mix(${G(c.belt[0])}, ${G(c.belt[1])}, clamp((z + HL) / (1.3 + HL), 0.0, 1.0)); }
  float sideWindow(float z, float a, float b, float grow){ // a: above the belt line, b: below the roof rail
    return max(max(0.026 - a, 0.046 - b) - grow, max(B0 + a * ${G(sedan ? 1.0 : suv ? 0.42 : 0.12)} - z, z - B2 - 0.16) - grow); }
  /** looking in through a window: seats and headrests before the windows of the far side */
  vec3 cabin(vec3 p, vec3 r, vec3 rw, vec3 light){
    vec3 col = light * 0.022; float x1 = r.x > 0.0 ? HW - 0.20 : 0.20 - HW, tx = abs(r.x) > 1e-3 ? (x1 - p.x) / r.x : 99.0, z1 = r.z > 0.0 ? ${G((c.screen[0] + c.screen[1]) / 2)} : ${G(c.back[1])}, tz = abs(r.z) > 1e-3 ? (z1 - p.z) / r.z : 99.0; if (tz < 0.0) tz = 99.0; if (tx < 0.0) tx = 99.0;
    float t = min(tx, tz); vec3 q = p + r * t; float belt = beltAt(q.z), top = belt + ${G(sedan ? 0.40 : suv ? 0.50 : 0.62)}; bool out1 = q.y > belt + 0.03 && q.y < top && (tx < tz ? q.z > B0 + 0.12 && q.z < B2 && abs(q.z - B1) > 0.05 : abs(q.x) < HW - 0.30);
    if (out1) col = street(rw, 1.0) * 0.62; else if (q.y < belt) col *= 0.7;
    for (int i = 0; i < 2; i++) { float zs = i == 0 ? B1 - 0.02 : B0 + ${G(sedan ? 0.32 : 0.55)}, ts = (zs - p.z) / r.z; if (ts <= 0.0 || ts >= t) continue; vec3 s = p + r * ts; float ax = abs(abs(s.x) - 0.37), b0 = beltAt(zs);
      float seat = min(box2(vec2(ax, s.y - b0 + 0.22), vec2(0.235, 0.36), 0.10), box2(vec2(ax, s.y - b0 - 0.24), vec2(0.13, 0.075), 0.05)); col = mix(col, light * 0.045, smoothstep(0.012, -0.012, seat));
      if (i == 0 && vState.w > 0.5) { float zh = zs + 0.12, th = (zh - p.z) / r.z; if (th > 0.0 && th < t) { vec3 h = p + r * th; vec2 e = vec2(h.x - 0.37, h.y - b0 - 0.21); float man = min(length(e * vec2(1.15, 0.9)) - 0.105, box2(vec2(h.x - 0.37, h.y - b0 + 0.22), vec2(0.22, 0.27), 0.12)); col = mix(col, light * (e.y > -0.02 ? vec3(0.075, 0.05, 0.038) : vec3(0.05) * (0.5 + fract(vState.z * 5.3))), smoothstep(0.012, -0.012, man)); } } }
    return col; }
  void main(){
    float gone = hidden(0.04); if (gone <= 0.01) discard; int kind = int(vZ.x + 0.5); float ay = vL.y, ax = abs(vL.x), z = vL.z, seed = vState.z, ev = step(1.5, mod(vState.w, 4.0)), moving = step(0.5, mod(vState.w, 2.0)), night = clamp(lamps * 2.2, 0.0, 1.0);
    vec3 n = normalize(vN), ray = normalize(vW - eye), alb = pow(vPaint.rgb, vec3(2.2)), glow = vec3(0.0); if (dot(n, ray) > 0.0 && kind != 4) n = normalize(n - 1.02 * dot(n, ray) * ray);
    float metal = vPaint.w, shine = 1.0, gloss = 700.0, glass = 0.0; // shine: how much of the clear coat's mirror image shows
    float front = HL - z, rear = z + HL;
    if (kind <= 3) {
      float belt = beltAt(z), a = vZ.y, b = vZ.z, dark = 0.0, gap = 0.0, arch = min(length(vec2(z - ${G(wz1)}, ay - WR)), length(vec2(z - ${G(wz2)}, ay - WR))) - RA;
      if (kind == 0) { // flanks: doors, handles, sill
        float d = ay - belt + 0.20; n.y += 0.20 * (smoothstep(-0.030, -0.004, d) - smoothstep(0.004, 0.05, d)); n = normalize(n);
        float zA = B2 - 0.02 - 0.10 * smoothstep(0.5, 0.2, ay), zC = B0 + ${G(sedan ? 0.42 : suv ? 0.72 : 0.50)};
        float low = smoothstep(0.0, 0.012, ay - SILL - 0.10); gap = max(max(seam(z - zA, 0.0045), seam(z - B1 + 0.02, 0.0045)) * low, seam(ay - SILL - 0.10, 0.004) * step(zC, z) * step(z, zA));
        float rearEdge = max(zC, ${G(wz1)} + sqrt(max(0.0, (RA + 0.07) * (RA + 0.07) - (ay - WR) * (ay - WR)))); gap = max(gap, seam(z - rearEdge, 0.0045) * low);
        for (int i = 0; i < 2; i++) { vec2 h = vec2(z - (i == 0 ? B1 + 0.13 : zC + 0.17), ay - belt + 0.105); float e = box2(h, vec2(0.095, 0.014), 0.013); gap = max(gap, 0.75 * smoothstep(0.020, 0.0, abs(box2(h + vec2(0.0, 0.006), vec2(0.075, 0.030), 0.03))) * step(h.y, 0.0)); if (e < 0.0) n = normalize(n + vec3(0.0, h.y * 40.0, 0.0)); }
        dark = max(dark, ${suv ? 'max(edge(arch - 0.055), edge(ay - SILL - 0.13))' : 'edge(ay - SILL - 0.028)'});
      } else if (kind == 1) {
        float w = sideWindow(z, a, b, 0.0); glass = edge(w); dark = edge(sideWindow(z, a, b, 0.018)) * (1.0 - glass); float post = edge(abs(z - B1 - a * 0.06) - 0.040)${van ? ' + edge(abs(z + 0.86) - 0.05)' : ''}; if (glass > 0.0) { dark = max(dark, post); glass *= 1.0 - min(post, 1.0); }
      } else if (kind == 2) {
        float roofIn = vZ.y, scr = max(max(${G(c.screen[0])} - z, z - ${G(c.screen[1] - 0.03)}), 0.050 - roofIn), bck = max(max(${G(c.back[0])} - z, z - (${G(c.back[1])})), 0.075 - roofIn); float w = min(scr, bck); glass = edge(w + 0.035); dark = edge(w) * (1.0 - glass); // black print round the glued-in glass
        dark = max(dark, edge(abs(z - ${G(c.screen[1])}) - 0.035) * step(0.03, roofIn)); if (z > ${G(c.screen[1] + 0.03)}) gap = seam(ax - HW * 0.80 + 0.03 * (z - 1.2), 0.0045); ${sedan ? 'if (z < -1.72) gap = max(seam(ax - HW * 0.78, 0.0045), seam(z + 1.70, 0.005));' : ''}
      }
      // face and back
      if (front < 0.75) {
        float yl = ${G(nose - 0.055)} + 0.24 * front, ht = (0.056 - 0.045 * front) * smoothstep(0.30, 0.50, ax), lamp = edge(max(max(abs(ay - yl) - ht, 0.40 - ax), front - 0.60));
        float grille = ev < 0.5 ? edge(box2(vec2(vL.x, ay - ${G(nose - 0.135)}), vec2(0.40 - 0.35 * max(${G(nose - 0.135)} - ay, 0.0), ${suv ? '0.115' : '0.080'}), 0.035)) : 0.0, intake = edge(box2(vec2(vL.x, ay - ${G(c.sill + 0.10)}), vec2(0.58, 0.055), 0.03)); if (front > 0.32 || (kind != 3 && kind != 0)) grille = intake = 0.0;
        float slats = smoothstep(0.25, 0.5, abs(fract(ay * 32.0) - 0.5)) * (1.0 - smoothstep(0.012, 0.04, fwidth(ay))); dark = max(dark, max(grille, intake)); if (kind == 0 || kind == 3) dark = max(dark, edge(ay - SILL - 0.045));
        if (grille > 0.5) { alb = vec3(0.012 + 0.10 * slats); dark = 0.0; metal = 0.0; shine = 0.35 * slats; gloss = 80.0; }
        float plate = kind == 3 ? box2(vec2(vL.x, ay - ${G(c.sill + 0.20)}), vec2(0.22, 0.07), 0.008) : 1.0; if (plate < 0.0) { alb = mix(mix(vec3(0.012, 0.065, 0.36), mix(vec3(0.10, 0.42, 0.16), vec3(0.55, 0.62, 0.55), smoothstep(0.0, 0.14, ay - ${G(c.sill + 0.13)})), ev), vec3(0.6), smoothstep(-0.010, -0.007, plate) * step(plate, -0.003)); dark = 0.0; metal = 0.0; shine = 0.25; gap = 0.0; }
        if (lamp > 0.0) { float s1 = length(vec2(ax - 0.56, ay - yl + 0.004)) - 0.032, s2 = length(vec2(ax - 0.67, ay - yl - 0.004)) - 0.028, strip = abs(ay - yl + ht * 0.72) - 0.006; vec3 in1 = mix(vec3(0.05), vec3(0.42), 0.5 + 0.5 * sin(ax * 90.0) * step(abs(ay - yl), ht * 0.4)); float beam = smoothstep(0.006, -0.006, min(s1, s2)); in1 = mix(in1, vec3(0.62), beam);
          alb = mix(alb, in1, lamp); metal *= 1.0 - lamp; dark *= 1.0 - lamp; gap *= 1.0 - lamp; glow += lamp * moving * (vec3(1.0, 0.96, 0.88) * (beam * 5.5 + 0.35) * night + vec3(1.0) * smoothstep(0.004, -0.004, strip) * mix(0.55, 1.6, night)); }
      }
      if (rear < 0.6) {
        float yt = ${G(tail - (sedan ? 0.075 : 0.13))}, ht = ${sedan ? '0.052' : suv ? '0.085' : '0.16'}, inn = ${sedan ? '0.42' : suv ? '0.50' : '0.62'}, lamp = edge(max(max(abs(ay - yt) - ht, inn - ax), rear - ${sedan ? '0.40' : '0.26'}));${sedan ? ' if (seed > 0.55 && kind != 2) lamp = max(lamp, edge(max(abs(ay - yt - 0.02) - 0.014, rear - 0.3)));' : ''}
        if (kind == 0 || kind == 3) dark = max(dark, edge(ay - ${G(c.sill + (sedan ? 0.09 : 0.15))}));
        ${sedan ? '' : `if (kind == 3) gap = max(gap, seam(ay - ${G(c.sill + 0.30)}, 0.005));`}
        float plate = kind == 3 ? box2(vec2(vL.x, ay - ${G(c.sill + 0.41)}), vec2(0.22, 0.07), 0.008) : 1.0; if (plate < 0.0) { alb = mix(mix(vec3(0.012, 0.065, 0.36), vec3(0.30, 0.52, 0.32), ev), vec3(0.6), smoothstep(-0.010, -0.007, plate) * step(plate, -0.003)); dark = gap = metal = 0.0; shine = 0.25; } else if (plate < 0.035) alb *= 0.55;
        if (lamp > 0.0) { float rib = 0.75 + 0.25 * sin(ay * 160.0); alb = mix(alb, vec3(0.30, 0.012, 0.012) * rib, lamp); metal *= 1.0 - lamp; dark *= 1.0 - lamp; gap *= 1.0 - lamp; glow += lamp * moving * vec3(1.0, 0.045, 0.02) * (0.55 * night + 1.5 * vState.y); }
      }
      if (dark > 0.0) { alb = mix(alb, vec3(0.013), dark); metal *= 1.0 - dark; shine = mix(shine, 0.30, dark); gloss = mix(gloss, 60.0, dark); }
      alb *= 1.0 - 0.88 * min(gap, 1.0); shine *= 1.0 - 0.7 * min(gap, 1.0); alb = mix(alb, vec3(0.16, 0.145, 0.12), 0.16 * smoothstep(0.55, 0.2, ay) * (1.0 - glass)); // road dust low down
      if (winter > 0.5 && kind >= 1 && n.y > 0.35) { float s = n1(vL.x * 7.0 + seed * 40.0) * 0.5 + n1(vL.z * 6.0 + vL.x * 3.0) * 0.5, lie = smoothstep(0.45, 0.85, n.y + (s - 0.5) * 0.5) * (moving > 0.5 ? smoothstep(0.50, 0.72, s) * (1.0 - glass) : 1.0); alb = mix(alb, vec3(0.80, 0.84, 0.90), lie); glass *= 1.0 - lie; metal *= 1.0 - lie; shine *= 1.0 - lie; }
    } else if (kind == 4) { if (ay < SILL + 0.012) discard; alb = vec3(0.006); metal = shine = 0.0; }
    else if (kind == 5) { float r = length(vL.yz - vHub) / vHub.x; alb = vec3(0.022) * (r > 0.96 ? 1.25 + 0.4 * sin(vL.x * 260.0) : 1.0 - 0.35 * smoothstep(0.02, 0.0, abs(r - 0.86))); alb = mix(alb, vec3(0.10, 0.09, 0.075), 0.22); metal = 0.0; shine = 0.10; gloss = 14.0; }
    else if (kind == 6) { vec2 q = vL.yz - vHub; float r = length(q) / vZ.y, a = atan(q.x, q.y) / 6.2831853, five = abs(fract(a * 5.0 + 0.5) - 0.5) * 2.0, spoke = seed < 0.5 ? smoothstep(0.42, 0.30, five) * (1.0 - 0.7 * smoothstep(0.10, 0.02, five) * smoothstep(0.3, 0.6, r)) : smoothstep(0.55, 0.40, abs(fract(a * 10.0) - 0.5) * 2.0 * (0.5 + r)), rimE = smoothstep(0.86, 0.90, r), hubE = smoothstep(0.26, 0.22, r), k = max(max(spoke, rimE), hubE); k = mix(k, 0.6, smoothstep(0.02, 0.10, fwidth(r)));
      alb = mix(vec3(0.015), vec3(0.42, 0.43, 0.45), k); metal = 0.55 * k; shine = 0.35 * k; gloss = 60.0; }
    else { if (dot(n, vec3(vSC.x, 0.0, vSC.y)) < -0.75) { alb = vec3(0.02); shine = 6.0; metal = 0.0; } else if (ay < beltAt(z) + 0.05) { alb = vec3(0.013); metal = 0.0; shine = 0.3; } }
    float sh; vec3 light = daylight(vW, n, ay, sh); float nl = max(dot(n, dir), 0.0), cs = max(dot(-ray, n), 0.0); vec3 r = reflect(ray, n), env = street(r, ay);
    if (lamps > 0.0) env += lamps * lampGlint(vW, r, 260.0);
    vec3 body = alb * (light + sunC * nl * sh) * (1.0 - 0.45 * metal) + alb * metal * (env * 0.55 + sunC * sh * pow(max(dot(normalize(dir - ray), n), 0.0), 18.0) * 0.8);
    float fr = 0.045 + 0.955 * pow(1.0 - cs, 5.0); body += min(env, vec3(1.6)) * fr * shine + sunC * sh * pow(max(dot(r, dir), 0.0), gloss) * shine * (gloss > 300.0 ? 2.6 : 0.12);
    if (glass > 0.0) { vec3 rl = vec3(ray.x * vSC.y - ray.z * vSC.x, ray.y, ray.x * vSC.x + ray.z * vSC.y), inn = cabin(vL, rl, ray, skyC * 0.8 + sunC * 0.25 + lamps * 0.12) * (kind == 1 && z < B1 ? vec3(0.42, 0.46, 0.45) : vec3(0.74, 0.80, 0.78)), pane = inn * (1.0 - fr) + min(env, vec3(1.4)) * (fr + 0.02) + sunC * sh * pow(max(dot(r, dir), 0.0), 900.0) * 2.6; body = mix(body, pane, glass); }
    body += glow; float air = (1.0 - exp(-max(length(vW - eye) - mix(260.0, 110.0, winter), 0.0) * mix(0.00042, 0.0011, winter))) * 0.85; body = mix(body, horizon, air);
    gl_FragColor = vec4(finish(body, vW) * gone, gone); }`;
}
const bikeShader = /* glsl */ `${LIVE_LIGHT} ${SHINE} varying vec3 vL, vN, vW, vZ; varying vec2 vHub, vSC; varying vec4 vPaint, vState;
  vec3 pickc(float s, vec3 a, vec3 b, vec3 c, vec3 d){ return s < 0.25 ? a : s < 0.5 ? b : s < 0.75 ? c : d; }
  void main(){ float gone = hidden(0.04); if (gone <= 0.01) discard; int kind = int(vZ.x + 0.5) - 20, k0 = int(vZ.x + 0.5); float s = vState.z, moving = step(0.5, vState.w), night = clamp(lamps * 2.2, 0.0, 1.0); vec3 n = normalize(vN), ray = normalize(vW - eye), alb = pow(vPaint.rgb, vec3(2.2)), glow = vec3(0.0); if (dot(n, ray) > 0.0) n = -n; float shine = 1.0, gloss = 300.0;
    if (k0 == 5) { alb = vec3(0.022); shine = 0.08; gloss = 14.0; } else if (k0 == 6) { vec2 q = vL.yz - vHub; float a = atan(q.x, q.y); alb = mix(vec3(0.02), vec3(0.22), max(step(0.72, abs(fract(a / 6.2831853 * 5.0) - 0.5) * 2.0), step(length(q), 0.055))); shine = 0.2; gloss = 40.0; }
    else if (kind == 1) { alb = vec3(0.018); shine = 0.25; gloss = 40.0; } else if (kind == 2) { alb = vec3(0.022, 0.020, 0.019); shine = 0.3; gloss = 30.0; } else if (kind == 7) { alb = vec3(0.30); shine = 0.6; }
    else if (kind == 3) { alb = pickc(fract(s * 7.13), vec3(0.030, 0.045, 0.11), vec3(0.055), vec3(0.24, 0.23, 0.20), vec3(0.16, 0.025, 0.030)); alb *= 0.85 + 0.3 * n1(vL.y * 26.0 + sin(vL.x * 14.0) * 2.0); shine = 0.05; gloss = 12.0; }
    else if (kind == 4) { alb = pickc(fract(s * 3.71), vec3(0.022, 0.026, 0.040), vec3(0.035), vec3(0.07, 0.085, 0.13), vec3(0.09, 0.08, 0.065)); alb *= 0.85 + 0.3 * n1(vL.y * 22.0 + vL.z * 9.0); shine = 0.03; gloss = 12.0; }
    else if (kind == 5) { alb = vec3(0.40, 0.235, 0.165); shine = 0.15; gloss = 24.0; } else if (kind == 6) { alb = pickc(fract(s * 5.37), vec3(0.70), vec3(0.03, 0.10, 0.34), vec3(0.62, 0.40, 0.035), vec3(0.03)); } else if (kind == 11) { alb = vec3(0.012); shine = 1.5; } else if (kind == 10) { alb = fract(s * 9.1) < 0.5 ? vec3(0.5) : vec3(0.03); shine = 0.1; gloss = 20.0; }
    else if (kind == 8) { alb = vec3(0.45); glow = moving * night * vec3(1.0, 0.95, 0.85) * 3.0; } else if (kind == 9) { alb = vec3(0.28, 0.012, 0.012); glow = moving * night * vec3(1.0, 0.04, 0.02) * 0.7; }
    if (winter > 0.5 && moving < 0.5 && n.y > 0.4) alb = mix(alb, vec3(0.80, 0.84, 0.90), smoothstep(0.45, 0.8, n.y + 0.3 * (n1(vL.z * 9.0 + s * 30.0) - 0.5)));
    float sh; vec3 light = daylight(vW, n, vL.y, sh); float nl = max(dot(n, dir), 0.0); vec3 r = reflect(ray, n), env = street(r, vL.y); if (lamps > 0.0) env += lamps * lampGlint(vW, r, 120.0); float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-ray, n), 0.0), 5.0);
    vec3 lit = alb * (light + sunC * nl * sh) + min(env, vec3(1.6)) * fr * shine + sunC * sh * pow(max(dot(r, dir), 0.0), gloss) * shine * (gloss > 200.0 ? 1.8 : 0.10) + glow; gl_FragColor = vec4(finish(lit, vW) * gone, gone); }`;

export type Kind = 0 | 1 | 2 | 3 | 4; // sedan, suv, van, ridden e-bike, parked e-bike
type Lane = { pts: THREE.Vector3[]; len: number[]; total: number; list: Vehicle[] };
export type Vehicle = { kind: Kind; half: number; at: number; off: number; v: number; want: number; brake: number; roll: number; paint: THREE.Vector4; seed: number; flags: number; pos: THREE.Vector3; yaw: number; lane: Lane | null };
type Fleet = { meshes: THREE.Mesh[]; attrs: THREE.InstancedBufferAttribute[][]; count: number[] };

/** what people here drive: mostly white, black, grey and silver; share, colour, how metallic */
const PAINTS: [number, string, number][] = [[0.36, '#eceeee', 0.05], [0.17, '#0c0d10', 0.35], [0.14, '#6f747a', 0.8], [0.13, '#b3b7ba', 0.9], [0.07, '#5e1016', 0.35], [0.06, '#1c2c4c', 0.5], [0.04, '#8c7f6a', 0.7], [0.03, '#24463c', 0.4]];
const BIKES = ['#e9e9e6', '#17181b', '#8e1b20', '#2f4f7d', '#d8d4c8', '#17181b', '#c9b4b4'];

/** 观音堂街, survey metres */
export const EAST: [number, number][] = [[413, -390], [410, 60], [406, 200], [402, 262], [399.5, 322], [384, 340], [368, 354], [363, 440], [356, 520], [350, 750]];

export class Traffic {
  readonly group = new THREE.Group(); readonly all: Vehicle[] = []; private fleets: Fleet[] = []; private lanes: Lane[] = []; private blob: THREE.InstancedMesh; private beams: THREE.InstancedMesh; reach = 430;
  private s = 4711; private rnd() { return (this.s = (this.s * 16807) % 2147483647) / 2147483647; }

  constructor(live: LivePass, light: PhotoPass['light']) {
    const uniforms = { ...live.uniforms, horizon: { value: light.horizon }, zenith: { value: light.zenith } };
    const fleet = (geos: THREE.BufferGeometry[], fragmentShader: string) => {
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, toneMapped: false, side: THREE.DoubleSide }), f: Fleet = { meshes: [], attrs: [], count: [] };
      for (const src of geos) {
        const g = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a as THREE.BufferAttribute);
        const attrs = ['place', 'paint', 'state'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0;
        const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; this.group.add(m); f.meshes.push(m); f.attrs.push(attrs); f.count.push(0);
      }
      this.fleets.push(f);
    };
    for (const c of CARS) fleet([carGeometry(c, true), carGeometry(c, false)], carShader(c));
    fleet([bikeGeometry(true, 0.024), bikeGeometry(true, 0.055)], bikeShader); fleet([bikeGeometry(false, 0.024), bikeGeometry(false, 0.055)], bikeShader);
    const flat = (fragment: string) => {
      const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 1));
      const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: `attribute float tone; varying vec2 q; varying float vT; void main(){ q = uv * 2.0 - 1.0; vT = tone; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`, fragmentShader: `${LIVE_LIGHT} varying vec2 q; varying float vT; void main(){ ${fragment} }`, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), MAX * 3);
      m.frustumCulled = false; m.renderOrder = 0; m.count = 0; return m;
    };
    // the dark under a car, and the light its lamps throw on the road
    this.blob = flat(`vec2 e = max(abs(q) - vec2(0.55, 0.78), 0.0) / vec2(0.45, 0.22); float k = max(0.0, 1.0 - length(e)); if (hidden(0.03) <= 0.0 || k <= 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * 0.82 * vT);`);
    this.beams = flat(`if (hidden(0.03) <= 0.0) discard; float t = q.y * 0.5 + 0.5, w = mix(0.22, 0.95, t), k = smoothstep(w, w * 0.25, abs(q.x)) * smoothstep(0.0, 0.10, t) * pow(1.0 - t, 1.3) * 1.5; gl_FragColor = vec4(pow(vec3(1.0, 0.93, 0.80) * k * 0.16 * clamp(lamps * 1.5, 0.0, 1.0), vec3(0.75)) * vT, 0.0);`);
    this.fill(); live.scene.add(this.group, this.blob, this.beams); live.casters.push(this.group);
  }
  show(on: boolean) { this.group.visible = this.blob.visible = this.beams.visible = on; }

  /** off: metres to the right of the drawn line */
  private lane(pts: [number, number][], off: number): Lane {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(wx(x), 0, wz(y))), false, 'centripetal'), n = Math.ceil(c.getLength() / 5); c.arcLengthDivisions = n * 4; const raw = c.getSpacedPoints(n), len = [0];
    const out = raw.map((p, i) => { const a = raw[Math.max(0, i - 1)], b = raw[Math.min(n, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); return new THREE.Vector3(p.x - dz / l * off, 0, p.z + dx / l * off); });
    for (let i = 1; i < out.length; i++) len.push(len[i - 1] + out[i].distanceTo(out[i - 1])); return { pts: out, len, total: len[len.length - 1], list: [] };
  }
  private paint(kind: Kind) {
    const v = new THREE.Vector4(), c = new THREE.Color(); if (kind > 2) c.set(BIKES[Math.floor(this.rnd() * BIKES.length)]);
    else { let r = this.rnd() * (kind === 2 ? 0.75 : 1), i = 0; while (i < PAINTS.length - 1 && r > PAINTS[i][0]) r -= PAINTS[i++][0]; c.set(PAINTS[i][1]); v.w = PAINTS[i][2]; }
    c.convertLinearToSRGB(); v.x = c.r; v.y = c.g; v.z = c.b; return v;
  }
  private make(kind: Kind, o: Partial<Vehicle>): Vehicle {
    const seed = this.rnd(), v: Vehicle = { kind, half: kind > 2 ? 0.9 : CARS[kind].L / 2, at: 0, off: 0, v: 0, want: 0, brake: 0, roll: this.rnd() * 9, paint: this.paint(kind), seed, flags: 0, pos: new THREE.Vector3(), yaw: 0, lane: null, ...o }; if (kind < 2 && seed > 0.70) v.flags += 2; this.all.push(v); return v; // flags: 1 on the road, 2 electric
  }
  /** one more vehicle standing somewhere, for the player to use */
  park(kind: Kind, x: number, z: number, yaw: number, color?: string) { const v = this.make(kind, { pos: new THREE.Vector3(x, 0.03, z), yaw }); if (color) { const c = new THREE.Color(color).convertLinearToSRGB(); v.paint.set(c.r, c.g, c.b, 0.2); } return v; }
  private body(): Kind { const r = this.rnd(); return r < 0.52 ? 0 : r < 0.88 ? 1 : 2; }

  private fill() {
    const flow = (l: Lane, gap: number, speed: number, bikes = false) => { this.lanes.push(l); for (let at = this.rnd() * gap; at < l.total - gap * 0.4; at += gap * (0.35 + 1.3 * this.rnd())) { const want = speed * (0.85 + this.rnd() * 0.3), v = this.make(bikes ? 3 : this.body(), { at, want, v: want * 0.95, off: (this.rnd() - 0.5) * 0.3, lane: l }); v.flags |= 1; l.list.push(v); } };
    // 国泰路: two lanes each way and room for e-bikes along the kerb; everybody keeps to the right
    for (const [sx, south, gap, speed, bikes] of [[6.5, 1, 62, 9.5, 0], [10.6, 1, 74, 12, 0], [21.5, 0, 62, 9.5, 0], [17.4, 0, 74, 12, 0], [4.35, 1, 58, 5.6, 1], [23.65, 0, 58, 5.6, 1]]) flow(this.lane(south ? [[sx, -440], [sx, 230], [sx, 900]] : [[sx, 900], [sx, 230], [sx, -440]], 0), gap, speed, !!bikes);
    // 观音堂街: narrow, slow, parked cars down one side
    const east = EAST;
    flow(this.lane(east, 1.15), 130, 5.5); flow(this.lane([...east].reverse(), 1.9), 130, 5.5); flow(this.lane([...east].reverse(), 3.6), 95, 4.6, true);
    const side = this.lane(east.slice(0, 5), 3.35), p = new THREE.Vector3();
    for (let at = 40; at < side.total - 45; at += 5.3 + this.rnd() * this.rnd() * 7) {
      const yaw = this.on(side, at, p); if (p.z > wz(232) && p.z < wz(280)) continue; // the east gate stays clear
      if (this.rnd() < 0.24) for (let k = 0; k < 4; k++) this.make(4, { pos: new THREE.Vector3(p.x - 0.1 + this.rnd() * 0.1, 0.04, p.z + k * 0.72 - 1), yaw: yaw + Math.PI / 2 + 0.3 + this.rnd() * 0.12 });
      else this.make(this.body(), { pos: p.clone().setY(0.045), yaw: yaw + (this.rnd() - 0.5) * 0.03 });
    }
    // e-bikes left on the wide pavement across the street from the gate
    for (const [sx, y0, n] of [[-1.6, 302, 7], [-1.6, 381, 9], [-1.6, 262, 6], [-1.6, 214, 8], [-1.6, 430, 7]]) for (let k = 0; k < n; k++) if (this.rnd() < 0.88) this.make(4, { pos: new THREE.Vector3(wx(sx + (this.rnd() - 0.5) * 0.2), 0.1, wz(y0 + k * 0.74)), yaw: Math.PI / 2 + 0.22 + (this.rnd() - 0.5) * 0.14 });
  }

  private on(l: Lane, at: number, out: THREE.Vector3) { const s = Math.min(Math.max(at, 0), l.total); let lo = 0, hi = l.len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (l.len[m] <= s) lo = m; else hi = m; } const a = l.pts[lo], b = l.pts[hi]; out.lerpVectors(a, b, (s - l.len[lo]) / (l.len[hi] - l.len[lo])); return Math.atan2(b.x - a.x, b.z - a.z); }

  private seen = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere(); private m = new THREE.Matrix4(); private sc = new THREE.Vector3();
  /** walker: where a visitor stands; nobody drives into him. ride: what he sits in, half its length and width */
  update(dt: number, cam: THREE.PerspectiveCamera, night: number, walker: THREE.Vector3 | null = null, ride: { body: { yaw: number }; half: number; wide: number } | null = null) {
    dt = Math.min(dt, 0.1);
    for (const l of this.lanes) {
      const n = l.list.length; l.list.sort((a, b) => a.at - b.at);
      for (let i = 0; i < n; i++) {
        const c = l.list[i], f = l.list[(i + 1) % n]; let gap = f.at - c.at - f.half - c.half, dv = c.v - f.v; if (i === n - 1) gap += l.total;
        if (walker && walker.y < 4) { const dx = walker.x - c.pos.x, dz = walker.z - c.pos.z, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), t = ride ? ride.body.yaw - c.yaw : 0, co = Math.abs(Math.cos(t)), si = Math.abs(Math.sin(t)), long = ride ? ride.half * co + ride.wide * si : 0, broad = ride ? ride.half * si + ride.wide * co : 0,
          along = dx * fx + dz * fz, ahead = along - c.half - 1 - long, side = Math.abs(dx * fz - dz * fx); if (along > 0 && ahead < 40 && side < (c.kind > 2 ? 0.9 : ride ? 1.35 : 1.6) + broad && ahead < gap) { gap = Math.max(ahead, 0.3); dv = c.v; } }
        const want = (c.kind > 2 ? 1.6 : 2.6) + Math.max(0, c.v * 1.35 + c.v * dv / 3.9), a = THREE.MathUtils.clamp(1.3 * (1 - (c.v / c.want) ** 4 - (want / Math.max(gap, 0.2)) ** 2), -6, 1.3);
        c.v = Math.max(0, c.v + a * dt); c.brake += ((a < -0.7 ? 1 : 0) - c.brake) * Math.min(1, dt * 8); c.at += c.v * dt; c.roll += c.v * dt; if (c.at > l.total) c.at -= l.total;
        c.yaw = this.on(l, c.at, c.pos); c.pos.x -= Math.cos(c.yaw) * c.off; c.pos.z += Math.sin(c.yaw) * c.off; c.pos.y = 0.012;
      }
    }
    for (const f of this.fleets) f.count.fill(0); let shade = 0, beam = 0; this.seen.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const put = (mesh: THREE.InstancedMesh, i: number, c: Vehicle, w: number, len: number, fwd: number, y: number, k: number) => { mesh.setMatrixAt(i, this.m.makeRotationY(c.yaw + Math.PI).scale(this.sc.set(w, 1, len)).setPosition(c.pos.x + Math.sin(c.yaw) * fwd, c.pos.y + y, c.pos.z + Math.cos(c.yaw) * fwd)); mesh.geometry.attributes.tone.setX(i, k); };
    for (const c of this.all) {
      const d2 = c.pos.distanceToSquared(cam.position); if (d2 > this.reach * this.reach || (c.kind > 2 && d2 > 190 * 190)) continue; this.ball.center.copy(c.pos).y += 0.8; this.ball.radius = d2 < 4900 ? 7 : 3; if (!this.seen.intersectsSphere(this.ball)) continue;
      const f = this.fleets[c.kind], lod = d2 < near2 ? 0 : 1, i = f.count[lod]; if (i >= MAX) continue; f.count[lod]++; const [a, b, s] = f.attrs[lod]; a.setXYZW(i, c.pos.x, c.pos.y, c.pos.z, c.yaw); b.setXYZW(i, c.paint.x, c.paint.y, c.paint.z, c.paint.w); s.setXYZW(i, c.roll, c.brake, c.seed, c.flags); const car = c.kind < 3;
      if (d2 < 150 * 150 && shade < MAX * 3) put(this.blob, shade++, c, car ? CARS[c.kind].W + 0.45 : 0.7, car ? c.half * 2 + 0.5 : 2, 0, 0.022, car ? 1 : 0.55);
      if (night > 0.02 && c.flags & 1 && beam < MAX * 3) put(this.beams, beam++, c, car ? 5.6 : 2.2, car ? 17 : 7, car ? c.half + 8.4 : 4.4, 0.045, car ? 1 : 0.45);
    }
    for (const f of this.fleets) f.meshes.forEach((m, k) => { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = f.count[k]; m.visible = f.count[k] > 0; for (const a of f.attrs[k]) { a.clearUpdateRanges(); a.addUpdateRange(0, f.count[k] * 4); a.needsUpdate = true; } });
    for (const [m, n] of [[this.blob, shade], [this.beams, beam]] as const) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.tone.needsUpdate = true; }
  }
}

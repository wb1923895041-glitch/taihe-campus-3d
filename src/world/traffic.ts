import * as THREE from 'three';
import { LIVE_LIGHT, LivePass } from '../core/live';
import type { PhotoPass } from '../core/photoproject';
import { wx, wz } from './layout';
import { busShader } from './bus';
import { CARS, CarSpec, EXTRA, bikeGeometry, carGeometry, carSpec, cockpit, isCar } from './vehicles';

/* Cars and e-bikes on the two streets beside the campus. They are made up; the real streets are simply as busy as this.
   Drawn with everything that moves (LivePass), over the relit picture: no street picture is ever projected onto them. */
const G = (v: number) => v.toFixed(3);
const MAX = 90, near2 = 46 * 46, close2 = 13 * 13;

/** pieces only some vehicles have */
const HAS = /* glsl */ `uniform float winter; bool has(float e, float seed, float on){ return e < 0.5 ? true : e < ${G(EXTRA.fiveSpokes + 0.5)} ? seed < 0.5 : e < ${G(EXTRA.tenSpokes + 0.5)} ? seed >= 0.5 : e < ${G(EXTRA.box + 0.5)} ? fract(seed * 11.3) < 0.28 : e < ${G(EXTRA.basket + 0.5)} ? fract(seed * 17.7) < 0.32 : e < ${G(EXTRA.parked + 0.5)} ? on < 0.5 : winter > 0.5 && fract(seed * 23.1) < 0.6; }`;
const vertexShader = /* glsl */ `${HAS} attribute vec3 zone; attribute vec2 hub; attribute vec4 place, paint, state, lie, sway; varying vec3 vL, vN, vW, vZ; varying vec2 vHub; varying vec4 vPaint, vState; varying vec2 vSC; varying vec2 vHurt; varying float vIn;
  float lump(vec3 q){ return sin(q.x * 7.3 + q.y * 5.1 + 1.3) * sin(q.y * 9.7 - q.z * 6.1) * 0.5 + sin(q.x * 15.0 - q.z * 11.0 + q.y * 3.0) * 0.25 + 0.5; }
  /** sheet metal pushed in where it was hit */
  void dented(inout vec3 p, inout vec3 n){ vHurt = vec2(0.0); if (lie.w + sway.w < 0.5) return; vec4 h = vec4(mod(lie.w, 32.0), floor(lie.w / 32.0), mod(sway.w, 32.0), floor(sway.w / 32.0)) / 31.0; float k = lump(p), a = smoothstep(HL - 1.15, HL, p.z) * h.x, b = smoothstep(HL - 1.0, HL, -p.z) * h.y, l = smoothstep(0.45, 0.85, p.x) * h.z, r = smoothstep(0.45, 0.85, -p.x) * h.w, low = smoothstep(1.35, 0.9, p.y);
    p.z += (b - a) * (0.16 + 0.42 * k) * low; p.y += (a * smoothstep(0.55, 0.95, p.y) - b * 0.4) * (k - 0.25) * 0.26 * low; p.x += (r - l) * (0.03 + 0.20 * k) * (0.45 + 0.55 * low); vHurt = vec2(max(a, b), max(l, r)); n = normalize(n + (vec3(lump(p * 1.7 + 3.0), lump(p * 1.9 + 7.0), lump(p * 1.6 + 11.0)) - 0.5) * 1.5 * max(vHurt.x, vHurt.y) * (HL > 3.0 ? low : 1.0)); }
  vec3 pitched(vec3 q, float a){ float c = cos(a), s = sin(a); return vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c); } vec3 rolled(vec3 q, float a){ float c = cos(a), s = sin(a); return vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z); }
  void main(){ vec3 p = position, n = normal; vIn = 0.0; if (HL > 0.0) { vec3 e = cameraPosition - place.xyz; float c = cos(place.w), s = sin(place.w); e = vec3(e.x * c - e.z * s, e.y, e.x * s + e.z * c); if (lie.x != 0.0 || lie.y != 0.0) e = rolled(pitched(e, -lie.x), -lie.y); vIn = abs(e.x) < HW - 0.12 && abs(e.z) < HL - 0.3 && e.y > 0.5 && e.y < TOP - 0.04 ? 1.0 : 0.0; } vL = p; vZ = zone; vHub = hub; vPaint = paint; vState = state;
    if (zone.x > 4.5 && zone.x < 6.5) { float a = state.x / hub.x, c = cos(a), s = sin(a); vec2 q = p.yz - hub; p.yz = hub + vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c); }
    if (zone.x > 4.5 && zone.x < 6.5 || abs(zone.x - 11.0) < 0.1) { if (lie.z != 0.0 && hub.y > 0.0) { float c = cos(lie.z), s = sin(lie.z); vec2 o = vec2(sign(p.x) * PIVOT, hub.y), q = p.xz - o; p.xz = o + vec2(q.x * c + q.y * s, q.y * c - q.x * s); n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s); } } // front wheels turn with the steering
    else { if (HL > 0.0) dented(p, n); if (sway.xyz != vec3(0.0)) { p = pitched(rolled(p - vec3(0.0, 0.45, 0.0), sway.y), sway.x) + vec3(0.0, 0.45 + sway.z, 0.0); n = pitched(rolled(n, sway.y), sway.x); } }
    if (lie.x != 0.0 || lie.y != 0.0) { p = pitched(rolled(p, lie.y), lie.x); n = pitched(rolled(n, lie.y), lie.x); }
    float c = cos(place.w), s = sin(place.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); vSC = vec2(s, c); vN = R * n; vW = R * p + place.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    if (abs(zone.x - 15.0) < 0.5 ? vIn < 0.5 : vIn > 0.5 && (abs(zone.x - 5.0) < 1.5 || zone.x > 9.5 && zone.x < 13.5) || zone.x > 5.5 && abs(zone.x - 12.0) > 0.5 && abs(zone.x - 14.0) > 0.5 && abs(zone.x - 33.0) > 0.5 && !has(zone.z, state.z, mod(state.w, 2.0))) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;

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

/** number plates and the lettering of the school bus, drawn once: blue, green for electric cars, white for e-bikes. Every number holds an I or an O, letters that real plates leave out, so none belongs to anybody. */
function plates() {
  const c = document.createElement('canvas'), W = 256, H = 84; c.width = W * 4; c.height = H * 6; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['I3O82', '7O6I5', 'AI29O', '4O1I8', 'O58I2', 'I9O37', 'B6IO4', '2IO73', 'DI20O5', 'D8O4I1', 'DO63I7', 'D5IO92', 'I0274', 'O5836', '4I907', '71O62'].forEach((t, k) => {
    const x = k % 4 * W, y = (k >> 2) * H, kind = k < 8 ? 0 : k < 12 ? 1 : 2, ink = kind ? '#101214' : '#f4f5f6'; let fill: string | CanvasGradient = kind ? '#eef0ee' : '#123a9c'; if (kind === 1) { fill = g.createLinearGradient(0, y, 0, y + H); fill.addColorStop(0, '#dfeee2'); fill.addColorStop(1, '#4fae6a'); }
    g.fillStyle = fill; g.fillRect(x, y, W, H); g.strokeStyle = ink; g.lineWidth = 2.5; g.strokeRect(x + 5, y + 5, W - 10, H - 10); g.fillStyle = ink;
    if (kind === 2) { g.font = '600 24px sans-serif'; g.fillText('太和', x + W / 2, y + 22); g.font = '700 42px Arial, sans-serif'; g.fillText(t, x + W / 2, y + 56, W - 40); return; }
    g.font = '600 50px "Heiti SC", "Microsoft YaHei", sans-serif'; g.fillText('皖', x + 36, y + H / 2 + 2, 44); g.font = '700 58px "DIN Alternate", "Arial Narrow", Arial, sans-serif'; g.fillText('K', x + 78, y + H / 2 + 3, 32); g.beginPath(); g.arc(x + 101, y + H / 2, 4, 0, 7); g.fill();
    const step = 142 / t.length; [...t].forEach((q, i) => g.fillText(q, x + 108 + step * (i + 0.5), y + H / 2 + 3, step - 3));
  });
  g.fillStyle = '#000'; g.fillRect(0, H * 4, W * 4, H * 2); g.fillStyle = '#fff'; const say = (t: string, x: number, y: number, px: number, wide: number) => { g.font = `900 ${px}px "Heiti SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`; g.fillText(t, x, y, wide); };
  say('校车', W / 2, H * 5 + 4, 118, W - 14); say('停车等候  请勿超越', W * 2, H * 5 + 4, 54, W * 2 - 16); say('停', W * 3.5, H * 5 + 5, 112, W); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; g.lineTo(W * 3.5 + Math.cos(a) * 118, H * 5 + Math.sin(a) * 78); } g.closePath(); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
const PLATE = /* glsl */ `uniform sampler2D tPlates; vec3 plate(vec2 uv, float row, float n, float seed){ float k = floor(fract(seed * 13.7) * n); vec2 c = vec2(mod(k, 4.0), row + floor(k / 4.0)); return pow(texture2D(tPlates, vec2((c.x + uv.x) / 4.0, 1.0 - (c.y + 1.0 - uv.y) / 6.0)).rgb, vec3(2.2)); }`;

const CARHEAD = /* glsl */ `${LIVE_LIGHT} ${SHINE} ${PLATE} varying vec3 vL, vN, vW, vZ; varying vec2 vHub, vSC, vHurt; varying vec4 vPaint, vState; varying float vIn; `;
/** the end of every car's shader: dents, light, mirror images, panes, the inside, haze */
const TAIL = /* glsl */ `{ float hurt = max(vHurt.x, vHurt.y); hurt *= WORN * smoothstep(LOW + 0.25, LOW, vL.y); if (hurt > 0.03) { float q = n1(vL.y * 34.0 + 1.6 * sin(vL.z * 2.3 + vL.x * 1.7)) * 0.42 + n1(vL.z * 3.7 + vL.x * 3.1 + vL.y * 5.0) * 0.58, bare = smoothstep(0.62 - 0.42 * hurt, 0.74 - 0.42 * hurt, q) * (1.0 - glass); alb = mix(alb, vec3(0.10, 0.10, 0.105), 0.75 * bare); shine *= 1.0 - 0.75 * bare; metal *= 1.0 - 0.4 * bare; glow *= 1.0 - smoothstep(0.25, 0.45, vHurt.x); } } // paint scraped off, lamps out
    float sh; vec3 light = daylight(vW, n, ay, sh); if (hollow > 0.0) { light *= mix(1.0, 0.45, hollow); sh *= mix(1.0, 0.25, hollow); } float nl = max(dot(n, dir), 0.0), cs = max(dot(-ray, n), 0.0); vec3 r = reflect(ray, n), env = street(r, ay);
    if (lamps > 0.0) env += lamps * lampGlint(vW, r, 260.0);
    vec3 body = alb * (light + sunC * nl * sh) * (1.0 - 0.45 * metal) + alb * metal * (env * 0.55 + sunC * sh * pow(max(dot(normalize(dir - ray), n), 0.0), 18.0) * 0.8);
    float fr = 0.045 + 0.955 * pow(1.0 - cs, 5.0); body += min(env, vec3(1.6)) * fr * shine + sunC * sh * pow(max(dot(r, dir), 0.0), gloss) * shine * (gloss > 300.0 ? 2.6 : 0.12);
    if (glass > 0.0) { vec3 inn = cabin(vL, rl, ray, skyC * 0.8 + sunC * 0.25 + lamps * 0.12) * tint, pane = inn * (1.0 - fr) + min(env, vec3(1.4)) * (fr + 0.02) + sunC * sh * pow(max(dot(r, dir), 0.0), 900.0) * 2.6; body = mix(body, pane, glass); }
    if (kind == 15) { // what surrounds the driver
      vec3 base = vec3(0.030, 0.031, 0.034); float own = 0.0; vec2 q = vHub; if (vZ.y < 0.5) base *= n.y > 0.6 ? 0.75 : 1.0; else if (vZ.y < 1.5) base = mix(SEAT, SEAT * 0.55, step(0.5, abs(fract(vL.x * 9.0) - 0.5) * 2.4 - 0.1) * 0.5); else if (vZ.y < 2.5) base = vec3(0.020);
      else if (vZ.y < 3.5) { vec2 d = vec2((abs(q.x - 0.5) - 0.27) * ASPECT, q.y - 0.48); float o = length(d), an = atan(d.x, d.y); base = vec3(0.004); own = 0.55 * (edge(abs(o - 0.40) - 0.018) + edge(max(abs(o - 0.34) - 0.035, abs(fract(an * 3.2) - 0.5) - 0.07)) * step(abs(an), 2.4)); float to = q.x < 0.5 ? -1.9 + 3.0 * clamp(vState.x * 0.0 + 0.12, 0.0, 1.0) : -1.4; vec2 e = vec2(cos(to) * d.x - sin(to) * d.y, sin(to) * d.x + cos(to) * d.y); own += 0.9 * edge(max(abs(e.x) - 0.014, max(-e.y, e.y - 0.31))); own += 0.35 * edge(box2(q - vec2(0.5, 0.45), vec2(0.045, 0.24), 0.02)); }
      else if (vZ.y < 4.5) { base = vec3(0.005); own = 0.10 + 0.22 * edge(abs(q.y - 0.30 - 0.18 * sin(q.x * 5.0)) - 0.022) + 0.12 * edge(abs(q.x - 0.62 + q.y * 0.2) - 0.016) + 0.30 * edge(length((q - vec2(0.55, 0.42)) * vec2(1.8, 1.0)) - 0.05) + 0.16 * step(0.88, q.y); own *= step(0.03, q.x) * step(q.x, 0.97) * step(0.05, q.y) * step(q.y, 0.95); }
      else base = vec3(0.30, 0.22, 0.03);
      vec3 soft = skyC * mix(0.30, 0.95, n.y * 0.5 + 0.5) + sunC * 0.16 + lamps * 0.05; body = base * soft + vec3(0.62, 0.80, 0.95) * own * mix(0.75, 0.16, clamp(lamps * 2.2, 0.0, 1.0)) * 0.55; }
    else if (inner > 0.0) body = vec3(inner) * vec3(1.0, 0.97, 0.92) * (skyC * mix(0.55, 0.30, n.y * 0.5 + 0.5) + sunC * 0.09 + lamps * 0.04) * mix(1.0, 0.75, clamp(gap, 0.0, 1.0)); // roof lining, pillars and door panels
    body += glow; float air = (1.0 - exp(-max(length(vW - eye) - mix(260.0, 110.0, winter), 0.0) * mix(0.00042, 0.0011, winter))) * 0.85; body = mix(body, horizon, air);
    gl_FragColor = vec4(finish(body, vW) * gone, gone); }`;
const CABIN = (c: CarSpec) => `const vec3 SEAT = vec3(${c.name === 'bus' ? '0.030, 0.055, 0.115' : c.name === 'sport' ? '0.060, 0.012, 0.013' : '0.042, 0.040, 0.038'}); const float ASPECT = ${c.name === 'bus' ? '3.2' : '3.6'}, LOW = ${c.name === 'bus' ? '1.05' : '9.0'}, WORN = ${c.name === 'bus' ? '0.55' : '1.0'}; // up to where and how much the paint comes off in a crash\n`;

/** nose and tail of the sport car: slim lamps, one wide low mouth, a line of light across the tail over a black diffuser */
const sportFaces = (c: CarSpec, nose: number, tail: number) => /* glsl */ `if (front < 0.85) {
        float back = max(front, 0.0), s = ax + back * 0.75, yl = ${G(nose + 0.095)} + 0.20 * (s - 0.45), ht = 0.034 * smoothstep(1.24, 0.95, s) + 0.006, ld = max(max(abs(ay - yl) - ht, 0.50 - 0.9 * (ay - yl) - s), s - 1.22), lamp = edge(ld); bool skin = kind == 3 || kind == 0;
        if (skin && front < 0.40) {
          vec2 q = vL.xy - vec2(0.0, ${G(c.sill + 0.150)}), d = deep - vec2(0.0, ${G(c.sill + 0.150)}); float mouth = box2(q, vec2(0.46 - 0.55 * q.y, 0.082), 0.030), in1 = box2(d, vec2(0.46 - 0.55 * d.y, 0.082), 0.030), sideIn = box2(vec2(ax - 0.735 + 0.35 * q.y, q.y - 0.010), vec2(0.105, 0.092), 0.030), in2 = box2(vec2(abs(deep.x) - 0.735 + 0.35 * d.y, d.y - 0.010), vec2(0.105, 0.092), 0.030);
          if (mouth < 0.0 || sideIn < 0.0) { bool mid1 = mouth < 0.0; float wide = 1.0 - smoothstep(0.012, 0.04, fwidth(ay)), bars = max(smoothstep(0.30, 0.42, abs(fract((d.x + d.y * 0.6) * 26.0) - 0.5)), smoothstep(0.30, 0.42, abs(fract((d.x - d.y * 0.6) * 26.0) - 0.5))); if (!mid1) bars = smoothstep(0.38, 0.44, abs(fract(d.y * 11.0) - 0.5)); bars = mix(0.35, bars, wide) * step(mid1 ? in1 : in2, 0.0); alb = vec3(0.005) + vec3(0.035) * bars; metal = 0.0; shine = 0.25 * bars; gloss = 60.0; hollow = 1.0; }
          else gap = max(gap, 0.45 * edge(min(mouth, sideIn) - 0.005)); }
        if (skin) dark = max(dark, edge(ay - SILL - 0.042)); if (kind >= 2) gap = max(gap, seam(ay - ${G(nose + 0.055)} - 0.06 * ax, 0.0045) * step(ax, 0.62) * step(front, 0.30)); // bonnet lid
        if (lamp > 0.0) { float sx = s + (abs(deep.x) - ax) * 0.7, dy = deep.y - yl; vec3 in1 = vec3(0.012); float orb = 0.0; for (int i = 0; i < 3; i++) { float o = box2(vec2(sx - 0.66 - 0.105 * float(i), dy + 0.006), vec2(0.034, 0.013), 0.006); orb = max(orb, edge(o)); in1 = mix(in1, vec3(0.20), edge(abs(o - 0.003) - 0.002)); } in1 = mix(in1, vec3(0.30, 0.33, 0.36), orb); float line = edge(max(abs(ay - yl + ht * 0.70) - 0.0050, 0.52 - s)); in1 = mix(in1, vec3(0.62), line); in1 = mix(in1, vec3(0.42, 0.13, 0.012), smoothstep(1.06, 1.08, s) * 0.7); in1 *= mix(0.35, 1.0, smoothstep(0.0, -0.006, ld));
          alb = mix(alb, in1, lamp); metal *= 1.0 - lamp; dark *= 1.0 - lamp; gap *= 1.0 - lamp; hollow *= 1.0 - lamp; shine = mix(shine, 0.9, lamp); glow += lamp * moving * (vec3(0.96, 0.98, 1.0) * (orb * 4.5 + 0.2) * night + vec3(1.0) * line * mix(0.85, 1.9, night)); }
      }
      if (rear < 0.75 && z < 0.0) {
        float back = max(rear, 0.0), s = ax + back * 0.9, yt = ${G(tail - 0.045)} + 0.05 * back; bool skin = kind == 3 || kind == 0; float ht = 0.014 + 0.018 * smoothstep(0.55, 0.85, s), ld = max(abs(ay - yt) - ht, s - 1.14), lamp = skin ? edge(ld) : 0.0;
        if (skin) { float dif = ay - ${G(c.sill + 0.245)} + 0.10 * smoothstep(0.60, 0.90, ax) + 0.10 * smoothstep(0.05, 0.35, rear); if (dif < 0.0) { alb = vec3(0.011); metal = 0.0; shine = 0.30; gloss = 60.0; if (kind == 3 && ay < ${G(c.sill + 0.11)}) hollow = 0.7; } else gap = max(gap, 0.6 * edge(dif - 0.004)); dark = 0.0;
          float vent = box2(vec2(ax - 0.80, ay - ${G(c.sill + 0.355)}), vec2(0.022, 0.075), 0.015) + step(0.4, rear); if (vent < 0.0) { alb = vec3(0.006); metal = shine = 0.0; hollow = 1.0; }
          float cup = kind == 3 ? box2(vL.xy - vec2(0.0, ${G(c.sill + 0.365)}), vec2(0.30, 0.092), 0.03) : 1.0; if (cup < 0.0) { n.y += 0.35 * smoothstep(-0.05, 0.0, cup) * sign(${G(c.sill + 0.365)} - ay); n = normalize(n); alb *= 0.7; } else gap = max(gap, 0.35 * edge(cup - 0.004)); gap = max(gap, seam(ay - yt + 0.055, 0.004) * step(0.34, ax));
          float fog = edge(box2(vL.xy - vec2(0.0, ${G(c.sill + 0.085)}), vec2(0.050, 0.020), 0.010)); if (kind == 3 && fog > 0.0) { alb = vec3(0.26, 0.010, 0.010); hollow = 0.0; glow += moving * vec3(1.0, 0.045, 0.02) * night * 0.5; } }
        float tray = skin ? edge(max(abs(ay - yt) - ht - 0.012, s - 1.15)) : 0.0; if (tray > 0.0) { alb = mix(alb, vec3(0.010), tray); metal *= 1.0 - tray; gap *= 1.0 - tray; }
        if (lamp > 0.0) { float line = edge(max(abs(ay - yt) - 0.0055, s - 1.10)), blade = step(0.62, s) * edge(abs(fract((s - ay * 0.8) * 13.0) - 0.5) - 0.24); vec3 in1 = mix(vec3(0.022, 0.002, 0.002), vec3(0.19, 0.006, 0.007), max(line, blade)); alb = mix(alb, in1, lamp); metal *= 1.0 - lamp; shine = mix(shine, 0.9, lamp); glow += lamp * moving * vec3(1.0, 0.045, 0.02) * (max(line, blade * 0.6) * (0.35 + night * 1.1) + vState.y * 1.5 * max(line, step(0.62, s))); }
      }`;
/** nose and tail of the ordinary cars */
function faces(c: CarSpec, nose: number, tail: number) {
  const van = c.name === 'van', suv = c.name === 'suv', sedan = c.name === 'sedan';
  return /* glsl */ `if (front < 0.75) {
        float back = max(front, 0.0), s = ax + back * 0.85, yl = ${G(nose - 0.055)} + 0.24 * back, ht = mix(0.026, 0.050, smoothstep(0.42, 0.62, s)) * (1.0 - 0.8 * smoothstep(0.86, 1.20, s)), ld = max(max(abs(ay - yl) - ht, 0.415 + 0.5 * (yl - ay) - s), s - 1.20), lamp = edge(ld);
        bool skin = kind == 3 || kind == 0, open = front < 0.32 && skin; float type = floor(fract(seed * 3.7) * 3.0);
        if (open) {
          vec2 gc = vec2(0.0, ${G(nose - 0.135)}), gh = vec2(0.40, ${suv ? '0.115' : '0.080'}); vec2 q = vL.xy - gc; float k = 0.35 * max(-q.y, 0.0), gr = ev < 0.5 ? box2(q, gh - vec2(k, 0.0), 0.035) : 1.0, gi = min(box2(vL.xy - vec2(0.0, ${G(c.sill + 0.10)}), vec2(0.56, 0.050), 0.03), box2(vec2(ax - 0.70, ay - ${G(c.sill + 0.16)}), vec2(0.055, 0.075), 0.03)), frame = edge(abs(gr - 0.004) - 0.007);
          vec2 d = deep - gc; float in1 = ev < 0.5 ? box2(d, gh - vec2(0.35 * max(-d.y, 0.0), 0.0), 0.035) : 1.0, in2 = min(box2(deep - vec2(0.0, ${G(c.sill + 0.10)}), vec2(0.56, 0.050), 0.03), box2(vec2(abs(deep.x) - 0.70, deep.y - ${G(c.sill + 0.16)}), vec2(0.055, 0.075), 0.03)), wide = 1.0 - smoothstep(0.012, 0.04, fwidth(ay));
          float hole = max(edge(gr), edge(gi)), floorIt = step(gr, 0.0) * step(in1, 0.0) + step(gi, 0.0) * step(in2, 0.0);
          if (hole > 0.0) {
            vec2 m = gr < 0.0 ? d : deep; float bars = gr < 0.0 && type < 0.5 ? smoothstep(0.22, 0.34, abs(fract(m.y * 30.0) - 0.5)) : gr < 0.0 && type < 1.5 ? smoothstep(0.24, 0.36, abs(fract(m.x * 26.0) - 0.5)) : max(smoothstep(0.32, 0.44, abs(fract((m.x + m.y * 0.6) * 24.0) - 0.5)), smoothstep(0.32, 0.44, abs(fract((m.x - m.y * 0.6) * 24.0) - 0.5)));
            bars = mix(0.4, bars, wide) * min(floorIt, 1.0); alb = mix(alb, vec3(0.006) + vec3(gr < 0.0 && type < 1.5 ? 0.22 : 0.035) * bars, hole); metal = mix(metal, 0.6 * bars, hole); shine = mix(shine, 0.30 * bars, hole); gloss = 60.0; hollow = hole; dark = 0.0;
            float fog = length(vec2(ax - 0.70, ay - ${G(c.sill + 0.16)})) - 0.030; if (gi < 0.0 && fog < 0.0) { alb = vec3(0.42); shine = 0.8; hollow = 0.0; }
          }
          if (ev < 0.5 && type < 1.5 && frame > 0.0) { alb = mix(alb, vec3(0.50), frame); metal = mix(metal, 0.95, frame); shine = mix(shine, 0.8, frame); hollow *= 1.0 - frame; }
          float badge = length(vL.xy - vec2(0.0, ${G(nose - (suv ? 0.115 : 0.105))})) - 0.036; if (badge < 0.0) { float e = edge(badge); alb = mix(alb, vec3(0.52) * (0.45 + 0.55 * step(-0.008, badge)), e); metal = 0.9; shine = 0.8; hollow = 0.0; } // a plain disc, nobody's badge
          gap = max(gap, seam(box2(vL.xy - vec2(0.33, ${G(c.sill + 0.22)}), vec2(0.026, 0.026), 0.008), 0.003)); for (int i = 0; i < 2; i++) { float se = length(vec2(ax - (i == 0 ? 0.34 : 0.62), ay - ${G(c.sill + 0.29)})) - 0.011; gap = max(gap, 0.6 * edge(abs(se) - 0.0015)); }
        }
        if (skin) { dark = max(dark, edge(ay - SILL - 0.040)); gap = max(gap, seam(ay - yl + ht + 0.018, 0.0045) * step(0.62, s) * step(front, ${G(c.L / 2 - (c.mid + c.base / 2) - c.wheel - 0.055)})); } // bumper against wing
        if (kind >= 2) gap = max(gap, seam(ay - ${G(nose + 0.004)} - 0.02 * (1.0 - ax), 0.0045) * step(ax, 0.60) * step(front, 0.35)); // bonnet lid
        if (lamp > 0.0) { // clear cover, dark housing, two lenses, a line of light along the top and an amber corner
          float dx = (abs(deep.x) - ax) * 0.8, sx = s + dx, dy = deep.y - yl; float l1 = length(vec2(sx - 0.60, dy + 0.004)), l2 = length(vec2(sx - 0.70, dy + 0.002)), R1 = 0.030, lens = min(l1, l2); float strip = max(abs(ay - yl - ht * 0.66) - 0.0055, 0.46 - s), low = max(abs(ay - yl + ht * 0.72) - 0.004, s - 0.98);
          vec3 in1 = mix(vec3(0.020), vec3(0.13), smoothstep(0.3, 0.9, abs(sin(sx * 60.0))) * step(0.76, sx)); in1 = mix(in1, vec3(0.42), smoothstep(R1 + 0.007, R1 + 0.003, lens) * smoothstep(R1 - 0.002, R1 + 0.001, lens)); float orb = smoothstep(R1, R1 - 0.003, lens); in1 = mix(in1, vec3(0.05, 0.06, 0.075) + 0.5 * smoothstep(0.012, 0.0, length(vec2((l1 < l2 ? sx - 0.60 : sx - 0.70) + 0.010, dy - 0.010))), orb);
          in1 = mix(in1, vec3(0.60), max(edge(strip), 0.6 * edge(low))); in1 = mix(in1, vec3(0.42, 0.13, 0.012), smoothstep(1.02, 1.05, s) * step(dy, ht * 0.5) * 0.7); in1 *= mix(0.35, 1.0, smoothstep(0.0, -0.007, ld));
          alb = mix(alb, in1, lamp); metal *= 1.0 - lamp; dark *= 1.0 - lamp; gap *= 1.0 - lamp; hollow *= 1.0 - lamp; shine = mix(shine, 0.9, lamp); glow += lamp * moving * (vec3(1.0, 0.96, 0.88) * (orb * 5.5 + 0.30) * night + vec3(1.0) * edge(strip) * mix(0.75, 1.8, night)); }
      }
      if (rear < 0.75 && z < 0.0) {
        float back = max(rear, 0.0), s = ax + back * 0.9; bool skin = kind == 3 || kind == 0;
        float yt = ${G(tail - (sedan ? 0.085 : 0.13))} + ${sedan ? '0.10' : '0.0'} * back, ht = ${sedan ? '0.054 * (1.0 - 0.45 * smoothstep(0.80, 1.10, s))' : suv ? '0.080' : '0.165'}, inn = ${sedan ? '0.43' : suv ? '0.47' : '0.64'}, ld = max(max(abs(ay - yt) - ht, inn + ${van ? '0.0' : '0.4 * (yt - ay)'} - s), s - ${sedan ? '1.12' : '1.02'}), lamp = edge(ld), band = 0.0;${van ? '' : ` if (seed > 0.55 && kind != 2) { band = edge(max(abs(ay - yt - 0.012) - 0.013, s - inn - 0.03)); lamp = max(lamp, band); }`}
        if (skin) { dark = max(dark, edge(ay - ${G(c.sill + 0.03)} - ${suv ? '0.12' : '0.075 * smoothstep(0.50, 0.12, rear)'}));
          float lip = ${G(c.sill + (sedan ? 0.30 : 0.31))}; gap = max(gap, max(seam(ay - lip, 0.0045) * step(${sedan ? '0.0' : '0.0'}, 0.66 - ax) * step(kind == 3 ? 0.0 : 9.0, 1.0), kind == 3 ? seam(ax - 0.66, 0.0045) * step(lip, ay) : 0.0)); gap = max(gap, seam(ay - yt + ht + 0.014, 0.0045) * step(0.70, s) * step(rear, ${G(c.L / 2 + (c.mid - c.base / 2) - c.wheel - 0.055)}));
          float refl = edge(box2(vec2(ax - 0.62, ay - ${G(c.sill + (sedan ? 0.135 : 0.195))}), vec2(0.075, 0.013), 0.008)) * step(rear, 0.35); if (refl > 0.0) { alb = mix(alb, vec3(0.30, 0.012, 0.012) * (0.7 + 0.6 * step(0.5, fract(ax * 90.0))), refl); metal *= 1.0 - refl; dark *= 1.0 - refl; }
          float cup = kind == 3 ? box2(vL.xy - vec2(0.0, ${G(c.sill + (sedan ? 0.43 : 0.45))}), vec2(0.31, 0.105), 0.03) : 1.0; if (cup < 0.0) { n.y += 0.35 * smoothstep(-0.05, 0.0, cup) * sign(${G(c.sill + (sedan ? 0.43 : 0.45))} - ay); n = normalize(n); alb *= mix(0.55, 0.85, smoothstep(${G(c.sill + 0.53)}, ${G(c.sill + 0.36)}, ay)); } else gap = max(gap, 0.35 * edge(cup - 0.004));
          float bar = kind == 3 ? edge(box2(vL.xy - vec2(0.0, ${G(c.sill + (sedan ? 0.555 : 0.575))}), vec2(0.30, 0.011), 0.008)) : 0.0; alb = mix(alb, vec3(0.42), bar); metal = mix(metal, 0.9, bar); for (int i = 0; i < 2; i++) { float se = length(vec2(ax - (i == 0 ? 0.26 : 0.56), ay - ${G(c.sill + 0.235)})) - 0.011; gap = max(gap, 0.6 * edge(abs(se) - 0.0015)); } }
        ${sedan ? '' : `if (kind == 2) { float stop = edge(box2(vec2(vL.x, ay - ${G(suv ? 1.625 : 1.725)}), vec2(0.15, 0.008), 0.006)); alb = mix(alb, vec3(0.26, 0.012, 0.012), stop); metal *= 1.0 - stop; glow += stop * moving * vec3(1.0, 0.045, 0.02) * 2.0 * vState.y; }`}
        if (lamp > 0.0) { // red cover over a dark tray, a bent line of light, white and amber places below
          float lx = s + (abs(deep.x) - ax) * 0.8, dy = ay - yt; float tube = edge(min(max(abs(dy - ht * 0.55) - 0.0065, inn + 0.03 - s), max(abs(s - ${sedan ? '1.02' : '0.92'}) - 0.0065, abs(dy) - ht * 0.6)) ), cell = 0.7 + 0.3 * step(0.5, fract(lx * 34.0)) * step(0.3, fract(deep.y * 60.0)); vec3 in1 = vec3(0.21, 0.008, 0.009) * cell; in1 = mix(in1, vec3(0.42, 0.03, 0.025), tube);
          float white = edge(max(abs(dy + ht * 0.52) - ht * 0.26, max(inn + 0.05 - s, s - inn - 0.17))) * (1.0 - band), amber = edge(max(abs(dy + ht * 0.52) - ht * 0.26, max(inn + 0.18 - s, s - inn - 0.31))) * (1.0 - band); in1 = mix(in1, vec3(0.34, 0.33, 0.33) * cell, white); in1 = mix(in1, vec3(0.34, 0.11, 0.015) * cell, amber); in1 *= mix(0.35, 1.0, max(smoothstep(0.0, -0.007, ld), band));
          alb = mix(alb, in1, lamp); metal *= 1.0 - lamp; dark *= 1.0 - lamp; gap *= 1.0 - lamp; shine = mix(shine, 0.9, lamp); glow += lamp * moving * vec3(1.0, 0.045, 0.02) * (night * (0.22 + 1.5 * max(tube, band * 0.7)) + vState.y * (1.0 - max(white, amber)) * 1.5); }
      }`;
}
function carShader(c: CarSpec) {
  const wz1 = c.mid - c.base / 2, wz2 = c.mid + c.base / 2, nose = c.top[c.top.length - 1][1], tail = c.top[0][1], van = c.name === 'van', suv = c.name === 'suv', sport = c.name === 'sport', sedan = c.name === 'sedan' || sport;
  return /* glsl */ `${CARHEAD}${CABIN(c)}
  const float HW = ${G(c.W / 2)}, HL = ${G(c.L / 2)}, WR = ${G(c.wheel)}, RA = ${G(c.wheel + 0.055)}, SILL = ${G(c.sill)}, B0 = ${G(c.side[0])}, B1 = ${G(c.side[1])}, B2 = ${G(c.side[2])}; const vec3 CALIPER = vec3(0.42, 0.24, 0.015);
  float beltAt(float z){ return mix(${G(c.belt[0])}, ${G(c.belt[1])}, clamp((z + HL) / (1.3 + HL), 0.0, 1.0)); }
  float sideWindow(float z, float a, float b, float grow){ // a: above the belt line, b: below the roof rail
    return max(max(0.026 - a, 0.046 - b) - grow, max(B0 + a * ${G(sedan ? 1.0 : suv ? 0.42 : 0.12)} - z, z - B2 - 0.16) - grow); }
  /** looking in through a window: seats and headrests before the windows of the far side */
  vec3 cabin(vec3 p, vec3 r, vec3 rw, vec3 light){
    vec3 col = light * 0.022; float x1 = r.x > 0.0 ? HW - 0.20 : 0.20 - HW, tx = abs(r.x) > 1e-3 ? (x1 - p.x) / r.x : 99.0, z1 = r.z > 0.0 ? ${G((c.screen[0] + c.screen[1]) / 2)} : ${G(c.back[1])}, tz = abs(r.z) > 1e-3 ? (z1 - p.z) / r.z : 99.0; if (tz < 0.0) tz = 99.0; if (tx < 0.0) tx = 99.0;
    float t = min(tx, tz); vec3 q = p + r * t; float belt = beltAt(q.z), top = belt + ${G(sedan ? 0.40 : suv ? 0.50 : 0.62)}; bool out1 = q.y > belt + 0.03 && q.y < top && (tx < tz ? q.z > B0 + 0.12 && q.z < B2 && abs(q.z - B1) > 0.05 : abs(q.x) < HW - 0.30);
    if (out1) col = street(rw, 1.0) * 0.62; else if (q.y < belt) col *= 0.7;
    if (r.y < -0.01) { float td = (belt - 0.015 - p.y) / r.y; vec3 s = p + r * td; if (td > 0.0 && td < t && s.z > B2 - 0.42 && abs(s.x) < HW - 0.12) { col = light * mix(0.030, 0.055, smoothstep(B2 - 0.40, B2 + 0.1, s.z)); t = td; } } // dashboard
    { float zw = B1 + 0.62, tw = (zw - p.z) / r.z; if (tw > 0.0 && tw < t) { vec3 s = p + r * tw; float o = length(vec2(s.x - 0.37, s.y - beltAt(zw) - 0.03)); col = mix(col, light * 0.065, max(smoothstep(0.022, 0.010, abs(o - 0.180)), smoothstep(0.06, 0.05, o))); } } // steering wheel
    for (int i = 0; i < 2; i++) { float zs = i == 0 ? B1 - 0.02 : B0 + ${G(sedan ? 0.32 : 0.55)}, ts = (zs - p.z) / r.z; if (ts <= 0.0 || ts >= t) continue; vec3 s = p + r * ts; float ax = abs(abs(s.x) - 0.37), b0 = beltAt(zs);
      float seat = min(box2(vec2(ax, s.y - b0 + 0.22), vec2(0.235, 0.36), 0.10), box2(vec2(ax, s.y - b0 - 0.24), vec2(0.13, 0.075), 0.05)); col = mix(col, light * 0.045, smoothstep(0.012, -0.012, seat));
      if (i == 0 && vState.w > 0.5) { float zh = zs + 0.12, th = (zh - p.z) / r.z; if (th > 0.0 && th < t) { vec3 h = p + r * th; vec2 e = vec2(h.x - 0.37, h.y - b0 - 0.21); float man = min(length(e * vec2(1.15, 0.9)) - 0.105, box2(vec2(h.x - 0.37, h.y - b0 + 0.22), vec2(0.22, 0.27), 0.12)); col = mix(col, light * (e.y > -0.02 ? vec3(0.075, 0.05, 0.038) : vec3(0.05) * (0.5 + fract(vState.z * 5.3))), smoothstep(0.012, -0.012, man)); } } }
    return col; }
  void main(){
    float gone = hidden(0.04); if (gone <= 0.01) discard; int kind = int(vZ.x + 0.5); float ay = vL.y, ax = abs(vL.x), z = vL.z, seed = vState.z, ev = step(1.5, mod(vState.w, 4.0)), moving = step(0.5, mod(vState.w, 2.0)), highBeam = step(3.5, mod(vState.w, 8.0)), night = max(clamp(lamps * 2.2, 0.0, 1.0), highBeam);
    vec3 n = normalize(vN), ray = normalize(vW - eye), alb = pow(vPaint.rgb, vec3(2.2)), glow = vec3(0.0), tint = vec3(0.74, 0.80, 0.78); if (dot(n, ray) > 0.0 && kind != 4) n = normalize(n - 1.02 * dot(n, ray) * ray);
    vec3 rl = vec3(ray.x * vSC.y - ray.z * vSC.x, ray.y, ray.x * vSC.x + ray.z * vSC.y); vec2 deep = vL.xy + rl.xy * (0.045 / max(abs(rl.z), 0.3)); // where the look goes 4.5 cm behind the skin of nose and tail
    float metal = vPaint.w, shine = 1.0, gloss = 700.0, glass = 0.0, hollow = 0.0, inner = 0.0, gap = 0.0; if (kind == 1 && z < B1) tint = vec3(0.42, 0.46, 0.45); // shine: how much of the clear coat's mirror image shows
    float front = HL - z, rear = z + HL;
    if (kind <= 3) {
      float belt = beltAt(z), a = vZ.y, b = vZ.z, dark = 0.0, arch = min(length(vec2(z - ${G(wz1)}, ay - WR)), length(vec2(z - ${G(wz2)}, ay - WR))) - RA;
      if (kind == 0) { // flanks: doors, handles, sill
        float d = ay - belt + 0.20; n.y += 0.20 * (smoothstep(-0.030, -0.004, d) - smoothstep(0.004, 0.05, d)); n = normalize(n);
        float zA = B2 - 0.02 - 0.10 * smoothstep(0.5, 0.2, ay), zC = ${sport ? 'B1 - 0.02' : `B0 + ${G(sedan ? 0.42 : suv ? 0.72 : 0.50)}`};
        float low = smoothstep(0.0, 0.012, ay - SILL - 0.10); gap = max(max(seam(z - zA, 0.0045), seam(z - B1 + 0.02, 0.0045)) * low, seam(ay - SILL - 0.10, 0.004) * step(zC, z) * step(z, zA));
        float rearEdge = max(zC, ${G(wz1)} + sqrt(max(0.0, (RA + 0.07) * (RA + 0.07) - (ay - WR) * (ay - WR)))); ${sport ? '' : 'gap = max(gap, seam(z - rearEdge, 0.0045) * low);'}
        for (int i = 0; i < ${sport ? 1 : 2}; i++) { vec2 h = vec2(z - (i == 0 ? B1 + 0.13 : zC + 0.17), ay - belt + 0.105); float e = 0.0; gap = max(gap, 0.55 * smoothstep(0.004, -0.018, box2(h, vec2(0.070, 0.026), 0.024))); }
        { float cr = ay - SILL - 0.30 - 0.05 * (z + 1.0); n.y -= 0.16 * (smoothstep(-0.05, -0.004, cr) - smoothstep(0.004, 0.012, cr)) * smoothstep(${G(wz1)} + RA, ${G(wz1)} + RA + 0.4, z) * smoothstep(${G(wz2)} - RA, ${G(wz2)} - RA - 0.4, z); n = normalize(n); } // lower crease
        gap = max(gap, seam(box2(vec2(z - ${G(wz1)} - 0.02, ay - belt + 0.20), vec2(0.075, 0.075), 0.02), 0.004) * step(vL.x, 0.0)); // filler flap
        ${sport ? `{ vec2 q = vec2(z + 0.80 - 0.35 * (ay - 0.56), ay - 0.56); float in1 = box2(q, vec2(0.085 + 0.10 * (ay - 0.42), 0.125), 0.035); if (in1 < 0.0) { alb = vec3(0.005) + vec3(0.03) * smoothstep(0.30, 0.42, abs(fract((q.x + q.y * 0.4) * 22.0) - 0.5)); metal = 0.0; shine = 0.1; hollow = 1.0; gap = 0.0; } else { n.x += sign(vL.x) * 0.0; gap = max(gap, 0.4 * edge(in1 - 0.004)); }
          vec2 v = vec2(z - B2 - 0.13, ay - 0.60); float vent = box2(v, vec2(0.035, 0.085), 0.02); if (vent < 0.0) { alb = mix(vec3(0.006), vec3(0.04), step(0.5, fract(ay * 42.0))); metal = 0.0; shine = 0.15; hollow = 1.0; } }` : ''} // air for the brakes and behind the front wheel
        dark = max(dark, ${suv ? 'max(edge(arch - 0.055), edge(ay - SILL - 0.13))' : 'edge(ay - SILL - 0.028)'});
      } else if (kind == 1) {
        float w = sideWindow(z, a, b, 0.0); glass = edge(w); dark = edge(sideWindow(z, a, b, 0.018)) * (1.0 - glass); float post = edge(abs(z - B1 - a * 0.06) - 0.040)${van ? ' + edge(abs(z + 0.86) - 0.05)' : ''}; if (glass > 0.0) { dark = max(dark, post); glass *= 1.0 - min(post, 1.0); }
        ${sport ? 'if (z < B1 - 0.05 && glass > 0.0) tint *= 0.6;' : van ? '' : 'float trim = edge(abs(a - 0.012) - 0.007) * step(B0 + 0.02, z) * step(z, B2 + 0.16); if (trim > 0.0) { alb = mix(alb, vec3(0.45), trim); metal = mix(metal, 0.9, trim); dark *= 1.0 - trim; }'}
      } else if (kind == 2) {
        float roofIn = vZ.y, scr = max(max(${G(c.screen[0])} - z, z - ${G(c.screen[1] - 0.03)}), 0.050 - roofIn), bck = max(max(${G(c.back[0])} - z, z - (${G(c.back[1])})), 0.075 - roofIn); ${sedan ? '' : `float roofY = ${G(c.name === 'suv' ? 1.60 : 1.70)}; bck = z < ${G(c.name === 'suv' ? -1.80 : -1.95)} ? max(max(${G(c.belt[0] + 0.075)} - ay, ay - roofY), 0.085 - roofIn) : 1.0; if (bck > 0.0 && z < ${G(-1.7)}) { gap = max(gap, seam(roofIn - 0.030, 0.005)); }`} float w = min(scr, bck); glass = edge(w + 0.035); dark = edge(w) * (1.0 - glass); // black print round the glued-in glass
        dark = max(dark, edge(abs(z - ${G(c.screen[1])}) - 0.035) * step(0.03, roofIn)); if (z > ${G(c.screen[1] + 0.03)}) gap = seam(ax - HW * 0.80 + 0.03 * (z - 1.2), 0.0045); ${sedan ? sport ? 'if (z < -1.66) gap = max(seam(ax - HW * 0.76, 0.0045), seam(z + 1.66, 0.005)); if (z > 1.12 && z < 1.58) { vec2 q = vec2(ax - 0.34 - 0.10 * (z - 1.35), z - 1.35); float v = box2(q, vec2(0.105, 0.15), 0.04); if (v < 0.0) { float s = smoothstep(0.15, 0.4, abs(fract(z * 17.0) - 0.5)); alb = mix(vec3(0.004), vec3(0.030), s); metal = 0.0; shine = 0.15; } else gap = max(gap, 0.4 * edge(v - 0.004)); }' : 'if (z < -1.72) gap = max(seam(ax - HW * 0.78, 0.0045), seam(z + 1.70, 0.005));' : ''}
      }
      // the face: lamps that run back into the wings, grille and air intakes lying behind the skin
      ${sport ? sportFaces(c, nose, tail) : faces(c, nose, tail)}
      if (vIn > 0.5 && dot(normalize(vN), ray) > 0.0) { if (glass > 0.5) discard; inner = kind == 0 || kind == 3 ? 0.045 : z > ${G(c.screen[1] - 0.04)} ? 0.035 : dark > 0.5 ? 0.06 : 0.30; glow = vec3(0.0); }
      if (dot(normalize(vN), ray) > 0.25) { dark = 1.0; glass = 0.0; shine = 0.0; } // the inside of the sheet metal, seen past a wheel
      if (dark > 0.0) { alb = mix(alb, vec3(0.013), dark); metal *= 1.0 - dark; shine = mix(shine, min(shine, 0.30), dark); gloss = mix(gloss, 60.0, dark); }
      alb *= 1.0 - 0.88 * min(gap, 1.0); shine *= 1.0 - 0.7 * min(gap, 1.0); alb = mix(alb, vec3(0.16, 0.145, 0.12), 0.16 * smoothstep(0.55, 0.2, ay) * (1.0 - glass)); // road dust low down
      if (winter > 0.5 && kind >= 1 && n.y > 0.35) { float s = n1(vL.x * 7.0 + seed * 40.0) * 0.5 + n1(vL.z * 6.0 + vL.x * 3.0) * 0.5, lie = smoothstep(0.45, 0.85, n.y + (s - 0.5) * 0.5) * (moving > 0.5 ? smoothstep(0.50, 0.72, s) * (1.0 - glass) : 1.0); alb = mix(alb, vec3(0.80, 0.84, 0.90), lie); glass *= 1.0 - lie; metal *= 1.0 - lie; shine *= 1.0 - lie; }
    } else if (kind == 4) { if (ay < SILL + 0.012 || vIn > 0.5) discard; alb = vec3(0.006); metal = shine = 0.0; }
    else if (kind == 5) { float r = length(vL.yz - vHub) / vHub.x; alb = vec3(0.022) * (r > 0.96 ? 1.25 + 0.4 * sin(vL.x * 260.0) : 1.0 - 0.35 * smoothstep(0.02, 0.0, abs(r - 0.86))); alb = mix(alb, vec3(0.10, 0.09, 0.075), 0.22); metal = 0.0; shine = 0.10; gloss = 14.0; }
    else if (kind == 6 && vZ.y < 0.001) { float r = length(vL.yz - vHub) / vHub.x; float out1 = smoothstep(-0.115, -0.060, abs(vL.x) - HW + 0.035 - 0.0); alb = vec3(0.21, 0.215, 0.225) * mix(0.12, 1.0, out1) * ${sport ? '0.22' : '(seed > 0.8 ? 0.35 : 1.0)'}; metal = 0.55; shine = 0.45; gloss = 60.0; }
    else if (kind == 6) { vec2 q = vL.yz - vHub; float r = length(q) / vZ.y, a = atan(q.x, q.y) / 6.2831853, five = abs(fract(a * 5.0 + 0.5) - 0.5) * 2.0, spoke = seed < 0.5 ? smoothstep(0.42, 0.30, five) * (1.0 - 0.7 * smoothstep(0.10, 0.02, five) * smoothstep(0.3, 0.6, r)) : smoothstep(0.55, 0.40, abs(fract(a * 10.0) - 0.5) * 2.0 * (0.5 + r)), rimE = smoothstep(0.86, 0.90, r), hubE = smoothstep(0.26, 0.22, r), k = max(max(spoke, rimE), hubE); k = mix(k, 0.6, smoothstep(0.02, 0.10, fwidth(r)));
      alb = mix(vec3(0.015), vec3(0.21, 0.215, 0.225), k); metal = 0.55 * k; shine = 0.35 * k; gloss = 60.0; }
    else if (kind == 8) { alb = vec3(0.42); metal = 0.85; shine = 0.7; gloss = 90.0; if (z < -HL + 0.17 && dot(vN, ray) > 0.0) { alb = vec3(0.012); metal = shine = 0.0; } }
    else if (kind == 9) { alb = vec3(0.014); metal = 0.0; shine = 0.35; gloss = 60.0; }
    else if (kind == 10) { if (${suv || van ? 'rear < 0.5 && ' : 'false && '}seed < 0.35) { alb = vec3(0.013); metal = 0.0; } }
    else if (kind == 11) { float r = length(vL.yz - vHub) / vZ.y; alb = vec3(0.20) * (0.85 + 0.15 * sin(r * 160.0)) * (r < 0.52 ? 0.35 : 1.0); metal = 0.7; shine = 0.25; gloss = 30.0; }
    else if (kind == 13) { alb = CALIPER; metal = 0.0; shine = 0.5; }
    else if (kind == 12) { alb = plate(vZ.yz, ev > 0.5 ? 2.0 : 0.0, ev > 0.5 ? 4.0 : 8.0, seed) * 0.62; metal = 0.0; shine = 0.25; gloss = 60.0; }
    else { if (dot(n, vec3(vSC.x, 0.0, vSC.y)) < -0.75) { alb = vec3(0.02); shine = 6.0; metal = 0.0; } else if (ay < beltAt(z) + 0.05) { alb = vec3(0.013); metal = 0.0; shine = 0.3; } else if (abs(ay - beltAt(z) - 0.078) < 0.005 && ax > HW + 0.06) { alb = vec3(0.20, 0.075, 0.014); metal = 0.0; } }
    ${TAIL}`;
}
const bikeShader = /* glsl */ `${LIVE_LIGHT} ${SHINE} ${PLATE} varying vec3 vL, vN, vW, vZ; varying vec2 vHub, vSC; varying vec4 vPaint, vState;
  vec3 pickc(float s, vec3 a, vec3 b, vec3 c, vec3 d){ return s < 0.25 ? a : s < 0.5 ? b : s < 0.75 ? c : d; }
  void main(){ float gone = hidden(0.04); if (gone <= 0.01) discard; int kind = int(vZ.x + 0.5) - 20, k0 = int(vZ.x + 0.5); float s = vState.z, moving = step(0.5, mod(vState.w, 2.0)), highBeam = step(3.5, mod(vState.w, 8.0)), night = max(clamp(lamps * 2.2, 0.0, 1.0), highBeam); vec3 n = normalize(vN), ray = normalize(vW - eye), alb = pow(vPaint.rgb, vec3(2.2)), glow = vec3(0.0); if (dot(n, ray) > 0.0) n = -n; float shine = 1.0, gloss = 300.0;
    if (k0 == 5) { alb = vec3(0.022); shine = 0.08; gloss = 14.0; } else if (k0 == 6 && vZ.y < 0.001) { float r = length(vL.yz - vHub); alb = s < 0.6 ? vec3(0.035) : vec3(0.30); if (r > 0.150) alb = vec3(0.34); if (r < 0.082 && abs(vL.x) < 0.05 && vHub.y < 0.0) alb = vec3(0.16) * (0.75 + 0.25 * sin(atan(vL.y - vHub.x, vL.z - vHub.y) * 40.0) * step(0.055, r)); shine = 0.45; gloss = 50.0; }
    else if (k0 == 6) { vec2 q = vL.yz - vHub; float a = atan(q.x, q.y); alb = mix(vec3(0.02), vec3(0.22), max(step(0.72, abs(fract(a / 6.2831853 * 5.0) - 0.5) * 2.0), step(length(q), 0.055))); shine = 0.2; gloss = 40.0; }
    else if (kind == 0) { float g = seam(abs(vL.z + 0.36) - 0.002, 0.003) * step(vL.y, 0.66) * step(0.05, abs(vL.x)) * step(vL.z, 0.0); alb *= 1.0 - 0.8 * g; shine *= 1.0 - g; }
    else if (kind == 1) { alb = vec3(0.018); shine = 0.25; gloss = 40.0; float fw = 1.0 - smoothstep(0.004, 0.02, fwidth(vL.z) + fwidth(vL.x)); if (vL.y > 0.306 && vL.y < 0.325 && n.y > 0.7) alb *= 1.0 + 0.9 * fw * (step(0.6, fract(vL.z * 42.0)) - 0.4); if (vL.y > 1.0 && abs(vL.x) > 0.215 && vL.z < 0.335) alb *= 1.0 + 0.8 * fw * (step(0.5, fract(abs(vL.x) * 110.0)) - 0.5); if (vL.y > 1.17 && dot(n, vec3(vSC.x, 0.0, vSC.y)) < -0.8 && abs(vL.x) > 0.24) { alb = vec3(0.02); shine = 5.0; } }
    else if (kind == 2) { alb = vec3(0.022, 0.020, 0.019); if (s > 0.7) alb = vec3(0.10, 0.052, 0.028); float st = max(seam(abs(vL.x) - 0.098, 0.0022), seam(vL.z + 0.385, 0.004)) * step(0.745, vL.y); alb *= 1.0 - 0.6 * st; shine = 0.3; gloss = 30.0; } else if (kind == 7) { alb = vec3(0.30); shine = 0.6; float w = (vL.y - 0.31) / 0.16; if (vL.z < -0.44 && vL.z > -0.57 && w > 0.0 && w < 1.0 && abs(vL.x) > 0.082) { alb = mix(vec3(0.02), vec3(0.34, 0.02, 0.02), step(0.45, fract(vL.y * 62.0))); } }
    else if (kind == 12) { alb = s < 0.35 ? alb * 0.55 : s < 0.7 ? vec3(0.045) : vec3(0.42); shine = 0.8; } else if (kind == 13) { alb = plate(vZ.yz, 3.0, 4.0, s) * 0.7; shine = 0.15; gloss = 30.0; } else if (kind == 14) { alb = vec3(0.42, 0.14, 0.015); }
    else if (kind == 15) { vec2 q = vL.yz - vHub; float r = length(q), a = atan(q.x, q.y); if (r < 0.058 && abs(fract(a * 0.7957747) - 0.5) < 0.30) discard; alb = vec3(0.30) * (1.0 - 0.8 * step(0.7, fract(a * 3.8197186)) * step(abs(r - 0.073), 0.004)); shine = 0.4; gloss = 40.0; }
    else if (kind == 16) { alb = vec3(0.01); shine = 1.2; if (n.y > 0.4 && abs(vL.x) < 0.045) glow = moving * vec3(0.10, 0.45, 0.55) * step(0.5, fract(vL.x * 55.0)) * step(abs(vL.y - 1.024), 0.008) * 0.8; }
    else if (kind == 17) { vec3 g3 = abs(fract(vL * vec3(48.0, 48.0, 48.0)) - 0.5); float fw = max(max(fwidth(vL.x), fwidth(vL.y)), fwidth(vL.z)) * 48.0, w = max(0.09, fw * 0.5), k = max(abs(vN.y) > 0.6 ? step(g3.y, -1.0) : step(g3.y, w), max(step(g3.x, w) * step(abs(dot(n, vec3(vSC.y, 0.0, -vSC.x))), 0.6), step(g3.z, w) * step(abs(dot(n, vec3(vSC.x, 0.0, vSC.y))), 0.6))); if (k < 0.5) discard; alb = vec3(0.04); shine = 0.3; gloss = 40.0; }
    else if (kind == 18) { vec2 q = vL.xy * vec2(11.0, 11.0); float d = min(abs(fract(q.x + q.y) - 0.5), abs(fract(q.x - q.y) - 0.5)); alb = pickc(fract(s * 4.3), vec3(0.05, 0.075, 0.17), vec3(0.23, 0.035, 0.05), vec3(0.055), vec3(0.20, 0.15, 0.11)) * mix(0.55, 1.08, smoothstep(0.0, 0.16, d)); shine = 0.05; gloss = 10.0; } else if (kind == 19) { alb = vec3(0.012); shine = 0.2; gloss = 30.0; }
    else if (kind == 3) { alb = pickc(fract(s * 7.13), vec3(0.030, 0.045, 0.11), vec3(0.055), vec3(0.24, 0.23, 0.20), vec3(0.16, 0.025, 0.030)); alb *= 0.85 + 0.3 * n1(vL.y * 26.0 + sin(vL.x * 14.0) * 2.0); shine = 0.05; gloss = 12.0; }
    else if (kind == 4) { alb = pickc(fract(s * 3.71), vec3(0.022, 0.026, 0.040), vec3(0.035), vec3(0.07, 0.085, 0.13), vec3(0.09, 0.08, 0.065)); alb *= 0.85 + 0.3 * n1(vL.y * 22.0 + vL.z * 9.0); shine = 0.03; gloss = 12.0; }
    else if (kind == 5) { alb = vec3(0.40, 0.235, 0.165); shine = 0.15; gloss = 24.0; if (vL.y > 1.5 && vL.z > -0.12) { vec2 e = vec2(abs(vL.x) - 0.027, vL.y - 1.548); alb = mix(alb, vec3(0.035, 0.022, 0.018), max(edge(length(e * vec2(0.55, 1.2)) - 0.0065), 0.8 * edge(box2(e - vec2(0.002, 0.021), vec2(0.015, 0.003), 0.003)))); } if (vL.y > 1.48 && vL.y < 1.51 && vL.z > -0.10) alb = mix(alb, vec3(0.30, 0.10, 0.085), 0.8 * edge(box2(vec2(vL.x, vL.y - 1.492), vec2(0.019, 0.0045), 0.004))); } else if (kind == 6) { alb = pickc(fract(s * 5.37), vec3(0.70), vec3(0.03, 0.10, 0.34), vec3(0.62, 0.40, 0.035), vec3(0.03)); } else if (kind == 11) { alb = vec3(0.012); shine = 1.5; } else if (kind == 10) { alb = fract(s * 9.1) < 0.5 ? vec3(0.5) : vec3(0.03); shine = 0.1; gloss = 20.0; }
    else if (kind == 8) { vec2 q = vL.xy - vec2(0.0, 0.927); float ring = box2(q, vec2(0.066, 0.030), 0.024), orb = length(vec2(abs(q.x) - 0.026, q.y)) - 0.018; alb = mix(vec3(0.05), vec3(0.6), max(edge(abs(ring) - 0.005), 0.0)); alb = mix(alb, vec3(0.30, 0.33, 0.37), edge(orb)); glow = moving * (night * vec3(1.0, 0.95, 0.85) * (0.4 + 4.5 * edge(orb)) + vec3(0.9) * edge(abs(ring) - 0.005) * mix(0.5, 1.4, night)); } else if (kind == 9) { alb = vec3(0.28, 0.012, 0.012); glow = moving * night * vec3(1.0, 0.04, 0.02) * 0.7; }
    if (winter > 0.5 && moving < 0.5 && n.y > 0.4) alb = mix(alb, vec3(0.80, 0.84, 0.90), smoothstep(0.45, 0.8, n.y + 0.3 * (n1(vL.z * 9.0 + s * 30.0) - 0.5)));
    float sh; vec3 light = daylight(vW, n, vL.y, sh); float nl = max(dot(n, dir), 0.0); vec3 r = reflect(ray, n), env = street(r, vL.y); if (lamps > 0.0) env += lamps * lampGlint(vW, r, 120.0); float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-ray, n), 0.0), 5.0);
    vec3 lit = alb * (light + sunC * nl * sh) + min(env, vec3(1.6)) * fr * shine + sunC * sh * pow(max(dot(r, dir), 0.0), gloss) * shine * (gloss > 200.0 ? 1.8 : 0.10) + glow; gl_FragColor = vec4(finish(lit, vW) * gone, gone); }`;

export type Kind = 0 | 1 | 2 | 3 | 4 | 5 | 6; // sedan, suv, van, ridden e-bike, parked e-bike, sport, bus
export type Lane = { pts: THREE.Vector3[]; len: number[]; total: number; list: Vehicle[] };
export type Vehicle = { kind: Kind; half: number; at: number; off: number; dodge?: number; v: number; want: number; brake: number; roll: number; paint: THREE.Vector4; seed: number; flags: number; pos: THREE.Vector3; yaw: number; lane: Lane | null; /** how it lies on the ground: pitch, roll, angle of the front wheels */ lie?: THREE.Vector4; /** dents, 0 to 1: nose, tail, left (+x) and right side */ hurt?: THREE.Vector4; /** and its body on the springs: pitch, roll, rise */ sway?: THREE.Vector4; /** knocked out of its place: others drive round it */ astray?: boolean; /** s for which it has kept others standing */ holds?: number; /** the lane it was knocked out of */ from?: Lane };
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
    const uniforms = { ...live.uniforms, horizon: { value: light.horizon }, zenith: { value: light.zenith }, tPlates: { value: plates() } };
    const fleet = (geos: THREE.BufferGeometry[], fragmentShader: string, spec?: CarSpec) => {
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: `const float HL = ${G(spec ? spec.L / 2 : 0)}, HW = ${G(spec ? spec.W / 2 : 0)}, TOP = ${G(spec ? Math.max(...spec.top.map(t => t[1])) : 0)}, PIVOT = ${G(spec ? spec.W / 2 - 0.16 : 0)};\n` + vertexShader, fragmentShader, toneMapped: false, side: THREE.DoubleSide }), f: Fleet = { meshes: [], attrs: [], count: [] };
      for (const src of geos) {
        const g = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a as THREE.BufferAttribute);
        const attrs = ['place', 'paint', 'state', 'lie', 'sway'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0;
        const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; this.group.add(m); f.meshes.push(m); f.attrs.push(attrs); f.count.push(0);
      }
      this.fleets.push(f);
    };
    for (const c of CARS.slice(0, 3)) fleet([carGeometry(c, 0), carGeometry(c, 1), carGeometry(c, 2), cockpit(c)], c.name === 'bus' ? busShader(c, CARHEAD + CABIN(c), TAIL) : carShader(c), c);
    for (const rider of [true, false]) fleet([bikeGeometry(rider, 0), bikeGeometry(rider, 1), bikeGeometry(rider, 2)], bikeShader);
    for (const c of CARS.slice(3)) fleet([carGeometry(c, 0), carGeometry(c, 1), carGeometry(c, 2), cockpit(c)], c.name === 'bus' ? busShader(c, CARHEAD + CABIN(c), TAIL) : carShader(c), c);
    const flat = (fragment: string) => {
      const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 1));
      const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: `attribute float tone; varying vec2 q; varying float vT; void main(){ q = uv * 2.0 - 1.0; vT = tone; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`, fragmentShader: `${LIVE_LIGHT} varying vec2 q; varying float vT; void main(){ ${fragment} }`, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), MAX * 3);
      m.frustumCulled = false; m.renderOrder = 0; m.count = 0; return m;
    };
    // the dark under a car, and the light its lamps throw on the road
    this.blob = flat(`vec2 e = max(abs(q) - vec2(0.55, 0.78), 0.0) / vec2(0.45, 0.22); float k = max(0.0, 1.0 - length(e)); if (hidden(0.03) <= 0.0 || k <= 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * 0.82 * vT);`);
    this.beams = flat(`if (hidden(0.03) <= 0.0) discard; float t = q.y * 0.5 + 0.5, w = mix(0.22, 0.95, t), k = smoothstep(w, w * 0.25, abs(q.x)) * smoothstep(0.0, 0.10, t) * pow(1.0 - t, 1.3) * 1.5; float pw = max(clamp(lamps * 1.5, 0.0, 1.0), step(1.5, vT) * 0.85); gl_FragColor = vec4(pow(vec3(1.0, 0.93, 0.80) * k * 0.18 * pw, vec3(0.75)) * min(vT, 1.4), 0.0);`);
    this.fill(); live.scene.add(this.group, this.blob, this.beams); live.casters.push(this.group);
  }
  /** the finest shape of a kind and what it is painted with, for a picture of it elsewhere */
  shape(kind: Kind) { const m = this.fleets[kind].meshes[0]; return { geometry: m.geometry, material: m.material as THREE.ShaderMaterial }; }
  show(on: boolean) { this.group.visible = this.blob.visible = this.beams.visible = on; }

  /** off: metres to the right of the drawn line */
  private lane(pts: [number, number][], off: number): Lane {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(wx(x), 0, wz(y))), false, 'centripetal'), n = Math.ceil(c.getLength() / 5); c.arcLengthDivisions = n * 4; const raw = c.getSpacedPoints(n), len = [0];
    const out = raw.map((p, i) => { const a = raw[Math.max(0, i - 1)], b = raw[Math.min(n, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); return new THREE.Vector3(p.x - dz / l * off, 0, p.z + dx / l * off); });
    for (let i = 1; i < out.length; i++) len.push(len[i - 1] + out[i].distanceTo(out[i - 1])); return { pts: out, len, total: len[len.length - 1], list: [] };
  }
  private paint(kind: Kind) {
    const v = new THREE.Vector4(), c = new THREE.Color(); if (!isCar(kind)) c.set(BIKES[Math.floor(this.rnd() * BIKES.length)]);
    else if (kind === 5) { c.set('#c81d25'); v.w = 0.72; }
    else if (kind === 6) { c.set('#d99b1e'); v.w = 0.25; }
    else { let r = this.rnd() * (kind === 2 ? 0.75 : 1), i = 0; while (i < PAINTS.length - 1 && r > PAINTS[i][0]) r -= PAINTS[i++][0]; c.set(PAINTS[i][1]); v.w = PAINTS[i][2]; }
    c.convertLinearToSRGB(); v.x = c.r; v.y = c.g; v.z = c.b; return v;
  }
  private make(kind: Kind, o: Partial<Vehicle>): Vehicle {
    const seed = this.rnd(), v: Vehicle = { kind, half: isCar(kind) ? carSpec(kind).L / 2 : 0.9, at: 0, off: 0, v: 0, want: 0, brake: 0, roll: this.rnd() * 9, paint: this.paint(kind), seed, flags: 0, pos: new THREE.Vector3(), yaw: 0, lane: null, ...o }; if (kind < 2 && seed > 0.70) v.flags += 2; this.all.push(v); return v; // flags: 1 on the road, 2 electric, 4 manual headlights
  }
  /** one more vehicle standing somewhere, for the player to use */
  park(kind: Kind, x: number, z: number, yaw: number, color?: string) { const v = this.make(kind, { pos: new THREE.Vector3(x, 0.03, z), yaw }); if (color) { const c = new THREE.Color(color).convertLinearToSRGB(); v.paint.set(c.r, c.g, c.b, kind === 5 ? 0.72 : 0.22); } return v; }
  private body(): Kind { const r = this.rnd(); return r < 0.50 ? 0 : r < 0.84 ? 1 : r < 0.96 ? 2 : 5; }

  /** would it touch another vehicle of the traffic, moved over that far from the middle of its lane? */
  private beside(c: Vehicle, to: number) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), by = to - (c.dodge ?? 0), half = (v: Vehicle) => isCar(v.kind) ? carSpec(v.kind).W / 2 : 0.35;
    for (const l of this.lanes) for (const o of l.list) {
      if (o === c || (l === c.lane && Math.abs(by) < 0.02)) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z; if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue;
      const along = dx * fx + dz * fz, side = dx * fz - dz * fx, near = o.half + c.half, room = half(o) + half(c) + 0.2; // dodge > 0 goes to the side where `side` is negative
      if (along > near + 1 + Math.max(0, c.v - o.v) || along < -near - 1 - Math.max(0, o.v - c.v) * 1.5) continue; if (Math.abs(side + by) < room && Math.abs(side + by) < Math.abs(side) + 0.01) return true;
    } return false;
  }
  /** nearby traffic hears a horn and nudges aside or slows down */
  honk(x: number, z: number, yaw: number) {
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    for (const l of this.lanes) for (const c of l.list) {
      const dx = c.pos.x - x, dz = c.pos.z - z, d = Math.hypot(dx, dz); if (d > 26) continue;
      const along = dx * sx + dz * sz; if (along < -2) continue;
      const side = dx * sz - dz * sx;
      c.dodge = THREE.MathUtils.clamp((c.dodge ?? 0) + (side >= 0 ? -1.15 : 1.15) * (Math.cos(c.yaw - yaw) < 0 ? -1 : 1), -1.55, 1.55); // out of his way
      c.brake = Math.max(c.brake, 0.8);
    }
  }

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

  /** hit hard enough to leave its lane; from now on physics.ts moves it */
  knock(v: Vehicle) { const l = v.lane; if (!l) return; l.list.splice(l.list.indexOf(v), 1); v.from = l; v.lane = null; v.flags &= ~1; v.astray = true; v.brake = 1; v.dodge = 0; }
  /** nobody sees it any more: repaired and back in the traffic. Those it held up stand close behind it, so without a gap there it takes the next one that is out of sight of the visitor at x, z too; without x, z only its own place will do */
  rejoin(v: Vehicle, x?: number, z?: number) {
    const l = v.from; if (!l) return false; const free = (at: number) => !l.list.some(c => { const d = Math.abs(c.at - at); return Math.min(d, l.total - d) < 14; });
    if (!free(v.at)) { if (x === undefined || z === undefined) return false; let to = -1; for (let k = 1; k * 12 < l.total && to < 0; k++) { const at = (v.at + k * 12) % l.total; if (!free(at)) continue; this.on(l, at, this.spot); if (Math.hypot(this.spot.x - x, this.spot.z - z) > 85) to = at; } if (to < 0) return false; v.at = to; }
    v.lane = l; v.from = undefined; v.flags |= 1; v.astray = false; v.hurt = v.lie = v.sway = undefined; v.brake = 0; v.v = v.want * 0.6; v.yaw = this.on(l, v.at, v.pos); l.list.push(v); return true;
  }

  private on(l: Lane, at: number, out: THREE.Vector3) { const s = Math.min(Math.max(at, 0), l.total); let lo = 0, hi = l.len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (l.len[m] <= s) lo = m; else hi = m; } const a = l.pts[lo], b = l.pts[hi]; out.lerpVectors(a, b, (s - l.len[lo]) / (l.len[hi] - l.len[lo])); return Math.atan2(b.x - a.x, b.z - a.z); }

  private spot = new THREE.Vector3(); private seen = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere(); private m = new THREE.Matrix4(); private sc = new THREE.Vector3();
  /** walker: where a visitor stands; nobody drives into him. ride: what he sits in, half its length and width */
  update(dt: number, cam: THREE.PerspectiveCamera, night: number, walker: THREE.Vector3 | null = null, ride: { body: { yaw: number }; half: number; wide: number } | null = null) {
    dt = Math.min(dt, 0.1); this.back(cam.position.x, cam.position.z);
    const strays = this.all.filter(v => v.astray && !v.lane && (!ride || v !== ride.body));
    for (const l of this.lanes) {
      const n = l.list.length; l.list.sort((a, b) => a.at - b.at);
      for (let i = 0; i < n; i++) {
        const c = l.list[i], f = l.list[(i + 1) % n], car = isCar(c.kind); let gap = f.at - c.at - f.half - c.half, dv = c.v - f.v, round: [number, number] | null = null; const now = c.dodge ?? 0, past = (side: number, need: number) => { const a = now + need - side, b = now - need - side; if (!round || Math.max(Math.abs(round[0]), Math.abs(round[1])) < Math.max(Math.abs(a), Math.abs(b))) round = [a, b]; }; // how far over it has to be to get past, to either side if (i === n - 1) gap += l.total;
        if (walker && walker.y < 4) { const dx = walker.x - c.pos.x, dz = walker.z - c.pos.z, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), t = ride ? ride.body.yaw - c.yaw : 0, co = Math.abs(Math.cos(t)), si = Math.abs(Math.sin(t)), long = ride ? ride.half * co + ride.wide * si : 0, broad = ride ? ride.half * si + ride.wide * co : 0,
          along = dx * fx + dz * fz, ahead = along - c.half - 1 - long, sideSigned = dx * fz - dz * fx, side = Math.abs(sideSigned);
          if (along > 0 && ahead < 40 && side < (!car ? 0.9 : ride ? 1.35 : 1.6) + broad) {
            if (ahead < gap) { gap = Math.max(ahead, 0.3); dv = c.v; }
          }
          if (ride && along > -c.half - long && ahead < 22 && side < (!car ? 1.2 : 1.7) + broad) past(sideSigned, (!car ? 1.0 : 1.45) + broad); }
        for (const v of strays) { const dx = v.pos.x - c.pos.x, dz = v.pos.z - c.pos.z, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), along = dx * fx + dz * fz, ahead = along - c.half - v.half - 0.6, sideSigned = dx * fz - dz * fx; if (along > 0 && ahead < 40 && Math.abs(sideSigned) < (!car ? 0.4 : 1.0) + (!isCar(v.kind) ? 0.6 : 1.1)) { if (ahead < gap) { gap = Math.max(ahead, 0.3); dv = c.v; } if (ahead < 6 && c.v < 0.2) v.holds = (v.holds ?? 0) + dt; } const wide = (!car ? 0.4 : 1.0) + (!isCar(v.kind) ? 0.6 : 1.1); if (along > -c.half - v.half && ahead < 26 && Math.abs(sideSigned) < wide + 0.35) past(sideSigned, wide + 0.1); } // knocked into the road
        let wantDodge = 0; if (round) { const to = (round as [number, number]).filter(d => Math.abs(d) < 2.9).sort((a, b) => Math.abs(a - now) - Math.abs(b - now)).find(d => !this.beside(c, d)); wantDodge = to ?? now; } // the nearer way round, but not into whoever rides or drives beside it
        else if (Math.abs(now) > 0.02 && this.beside(c, 0)) wantDodge = now;
        c.dodge = now + (wantDodge - now) * (1 - Math.exp(-dt * (round ? 2.4 : 1.1)));
        const want = (!car ? 1.6 : 2.6) + Math.max(0, c.v * 1.35 + c.v * dv / 3.9), a = THREE.MathUtils.clamp(1.3 * (1 - (c.v / c.want) ** 4 - (want / Math.max(gap, 0.2)) ** 2), -6, 1.3);
        c.v = Math.max(0, c.v + a * dt); c.brake += ((a < -0.7 ? 1 : 0) - c.brake) * Math.min(1, dt * 8); c.at += c.v * dt; c.roll += c.v * dt; if (c.at > l.total) c.at -= l.total;
        c.yaw = this.on(l, c.at, c.pos); const lat = c.off + (c.dodge ?? 0); c.pos.x -= Math.cos(c.yaw) * lat; c.pos.z += Math.sin(c.yaw) * lat; c.pos.y = 0.012;
      }
    }
    for (const f of this.fleets) f.count.fill(0); let shade = 0, beam = 0; this.seen.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const put = (mesh: THREE.InstancedMesh, i: number, c: Vehicle, w: number, len: number, fwd: number, y: number, k: number) => { mesh.setMatrixAt(i, this.m.makeRotationY(c.yaw + Math.PI).scale(this.sc.set(w, 1, len)).setPosition(c.pos.x + Math.sin(c.yaw) * fwd, c.pos.y + y, c.pos.z + Math.cos(c.yaw) * fwd)); mesh.geometry.attributes.tone.setX(i, k); };
    for (const c of this.all) {
      const car = isCar(c.kind), d2 = c.pos.distanceToSquared(cam.position); if (d2 > this.reach * this.reach || (!car && d2 > 190 * 190)) continue; this.ball.center.copy(c.pos).y += 0.8; this.ball.radius = d2 < 4900 ? 7 : 3; if (!this.seen.intersectsSphere(this.ball)) continue;
      const f = this.fleets[c.kind], lod = d2 < close2 ? 0 : d2 < near2 ? 1 : 2, { x, z } = cam.position, inside = car && d2 < 25 && Math.abs((x - c.pos.x) * Math.cos(c.yaw) - (z - c.pos.z) * Math.sin(c.yaw)) < 1.2 && Math.abs((x - c.pos.x) * Math.sin(c.yaw) + (z - c.pos.z) * Math.cos(c.yaw)) < c.half; if (f.count[lod] >= MAX) continue; const h = c.hurt, two = (p: number, q: number) => Math.round(p * 31) + 32 * Math.round(q * 31), h1 = h ? two(h.x, h.y) : 0, h2 = h ? two(h.z, h.w) : 0;
      for (const k of inside ? [lod, 3] : [lod]) { const i = f.count[k]++, [a, b, s, l, w] = f.attrs[k]; if (c.lie) l.setXYZW(i, c.lie.x, c.lie.y, c.lie.z, h1); else l.setXYZW(i, 0, 0, 0, h1); if (c.sway) w.setXYZW(i, c.sway.x, c.sway.y, c.sway.z, h2); else w.setXYZW(i, 0, 0, 0, h2); a.setXYZW(i, c.pos.x, c.pos.y, c.pos.z, c.yaw); b.setXYZW(i, c.paint.x, c.paint.y, c.paint.z, c.paint.w); s.setXYZW(i, c.roll, c.brake, c.seed, c.flags); }
      if (d2 < 150 * 150 && shade < MAX * 3) put(this.blob, shade++, c, car ? carSpec(c.kind).W + 0.45 : 0.7, car ? c.half * 2 + 0.5 : 2, 0, 0.022, car ? 1 : 0.55);
      const hi = !!(c.flags & 4);
      if ((night > 0.02 || hi) && c.flags & 1 && beam < MAX * 3) put(this.beams, beam++, c, car ? (hi ? 7.2 : 5.6) : 2.5, car ? (hi ? 24 : 17) : 8.5, car ? c.half + (hi ? 11.8 : 8.4) : 4.8, 0.045, hi ? (car ? 2.0 : 1.7) : (car ? 1 : 0.45));
    }
    for (const f of this.fleets) f.meshes.forEach((m, k) => { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = f.count[k]; m.visible = f.count[k] > 0; for (const a of f.attrs[k]) { a.clearUpdateRanges(); a.addUpdateRange(0, f.count[k] * 4); a.needsUpdate = true; } });
    for (const [m, n] of [[this.blob, shade], [this.beams, beam]] as const) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.tone.needsUpdate = true; }
  }

  /* for those who have a part in the game, see game/life.ts */
  /** a way of its own for somebody who is not part of the traffic, survey metres */
  course(pts: [number, number][]): Lane { return this.lane(pts, 0); }
  /** the place that far along; its heading */
  along(l: Lane, at: number, out: THREE.Vector3) { return this.on(l, at, out); }
  /** one more vehicle in a lane (0, 1 south, 2, 3 north; 4, 5 e-bikes) of 国泰路, in the gap nearest to that place */
  enter(kind: Kind, lane: number, at: number, want: number, color: string, was: Vehicle | null = null): Vehicle {
    const l = this.lanes[lane], v = was ?? this.park(kind, 0, 0, 0, color); if (v.lane) v.lane.list.splice(v.lane.list.indexOf(v), 1); let best = at; for (let d = 0; d < 200; d += 4) { if (l.list.every(c => Math.abs(c.at - at - d) > 14)) { best = at + d; break; } }
    v.at = best; v.off = v.dodge = 0; v.want = want; v.v = want * 0.8; v.lane = l; v.from = undefined; v.astray = false; v.flags |= 1; v.brake = 0; v.hurt = v.lie = v.sway = undefined; v.yaw = this.on(l, v.at, v.pos); l.list.push(v); return v;
  }
  /** 国泰路 is closed for a race: nobody at all, or a few in the outer lanes. Whoever is taken out waits elsewhere until open() */
  private kept: { v: Vehicle; l: Lane }[] = []; private closed = false;
  close(some: boolean, moved: (v: Vehicle) => void) {
    this.closed = true; const road = this.lanes.slice(0, 4), out = (v: Vehicle, l: Lane) => { v.lane = null; v.from = undefined; v.astray = false; v.v = 0; this.kept.push({ v, l }); v.pos.set(3000 + this.kept.length * 9, 0, 3000); moved(v); };
    for (const v of this.all) if (v.astray && v.from && road.includes(v.from)) out(v, v.from);
    road.forEach((l, k) => { const stay = l.list.filter((_, i) => some && k % 2 === 0 && i % 3 === 0); for (const v of l.list) if (!stay.includes(v)) out(v, l); l.list.length = 0; l.list.push(...stay); });
  }
  /** they come back one after the other, where he at x, z does not see it */
  open() { this.closed = false; }
  private back(x: number, z: number) {
    const q = this.kept.at(-1); if (this.closed || !q) return; const at = Math.random() * q.l.total; this.on(q.l, at, this.spot); if (Math.hypot(this.spot.x - x, this.spot.z - z) < 130 || q.l.list.some(c => { const d = Math.abs(c.at - at); return Math.min(d, q.l.total - d) < 16; })) return;
    this.kept.pop(); const v = q.v; v.at = at; v.lane = q.l; v.flags |= 1; v.hurt = v.lie = v.sway = undefined; v.brake = v.dodge = 0; v.v = v.want * 0.8; v.yaw = this.on(q.l, at, v.pos); q.l.list.push(v);
  }
  /** a car of the traffic that waits beside him, for whom he stands in the way or at whose door he is */
  waiting(x: number, z: number): Vehicle | null {
    /* it stops some metres short of him */ let best: Vehicle | null = null, bd = 1.7; for (const l of this.lanes) for (const v of l.list) { if (!isCar(v.kind) || v.v > 1.2) continue; const dx = x - v.pos.x, dz = z - v.pos.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw), ahead = dx * s + dz * c, d = Math.hypot(Math.max(0, ahead > 0 ? ahead - v.half - 3.6 : -ahead - v.half), Math.max(0, Math.abs(dx * c - dz * s) - carSpec(v.kind).W / 2)); if (d < bd) { bd = d; best = v; } } return best;
  }
}

import * as THREE from 'three';
import { std, globalUniforms } from '../core/materials';
import { openHulls, OPEN_GLSL } from './hulls';

/* Rooms behind the glass. Every window looks into a room with real depth: the shader follows the line of sight into a
 * box with walls, lamps, desks, seated pupils, shelves … What stands in each room is made up, not surveyed. */

export type RoomKind = 'class' | 'office' | 'home';
const KIND: Record<RoomKind, number> = { class: 0, office: 1, home: 2 };

/** Where the glass lies in its room. 'uv': u counts rooms along the face (three bays each), v counts storeys. 'world': taken from the position, for 9.6 m rooms and 3.6 m storeys; uv runs 0..1 over one window. */
export type RoomSpec = { kind: RoomKind; from: 'uv' | 'world'; width: number; storey: number; win?: [number, number]; share?: number; bays?: number; curtains?: boolean; tint?: number; round?: boolean; keep?: boolean; /** how much of the glass mirrors (0..1), and how much of what it mirrors is open sky */ coat?: number; sky?: number; /** 1: blue curtains, as in the south row */ cloth?: number };

export const ROOM_COMMON = /* glsl */ `
  varying vec2 vWu; uniform float uNight; uniform vec2 uWin, uRoom; uniform float uShare, uBays, uKind, uCurtain; uniform vec3 uTint; uniform float uCloth, uCoat, uSky;
  float h1(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5453); }
  vec3 books(vec2 q, float id){ // spines on shelves 0.36 m apart
    vec2 c = vec2(floor(q.x / 0.045), floor(q.y / 0.36)); float r = h1(vec3(c, id)), y = fract(q.y / 0.36);
    if (y < 0.08) return vec3(0.42, 0.29, 0.17); if (y > 0.62 + 0.3 * r) return vec3(0.09, 0.07, 0.05);
    return mix(mix(vec3(0.62, 0.58, 0.5), vec3(0.15, 0.26, 0.45), step(0.45, r)), vec3(0.5, 0.13, 0.1), step(0.8, r)); }
  /** distance along the ray to an ellipsoid, or -1 */
  float ell(vec3 o, vec3 d, vec3 c, vec3 r, out vec3 n){ vec3 a = (o - c) / r, b = d / r; float A = dot(b, b), B = dot(a, b), D = B * B - A * (dot(a, a) - 1.0); n = vec3(0.0); if (D < 0.0) return -1.0; float s = (-B - sqrt(D)) / A; n = normalize((a + b * s) / r); return s; }
  vec3 roomCol(vec3 o, vec3 d, vec3 id, float lampOn, float plain){
    vec3 B = vec3(uRoom.x, uRoom.y - 0.35, 7.2);
    vec3 k = (mix(vec3(0.0), B, step(0.0, d)) - o) / d; float t = min(k.x, min(k.y, k.z)); vec3 p = o + d * t, c;
    float r = h1(id + 9.0); bool lab = uKind < 0.5 && r > 0.84, office = uKind > 0.5 && uKind < 1.5 || uKind < 0.5 && r > 0.72 && !lab, home = uKind > 1.5;
    vec3 wall = home ? mix(vec3(0.78, 0.74, 0.66), vec3(0.66, 0.72, 0.74), step(0.5, r)) : vec3(0.76, 0.75, 0.70), dado = office || home ? wall : vec3(0.36, 0.52, 0.45);
    if (t == k.z) { // far wall
      c = p.y < 1.15 ? dado : wall;
      if (office) { float bk = h1(vec3(floor(p.x / 1.1), id.xy)); if (p.y < 2.05 && bk > 0.62) c = mix(books(p.xy, id.x), vec3(0.34, 0.33, 0.30), 0.55); else if (bk < 0.2 && p.y > 0.7 && p.y < 1.9) c = vec3(0.62, 0.61, 0.57); }
      else if (home) { if (p.x > 1.2 && p.x < 3.0 && p.y < 2.2) c = vec3(0.4, 0.27, 0.16) * (abs(p.x - 2.1) < 0.01 ? 0.4 : 1.0); }
      else { float wx = abs(fract(p.x / 3.2) - 0.5); if (wx < 0.3 && p.y > 1.15 && p.y < 2.55) c = wx > 0.27 || wx < 0.012 ? vec3(0.8) : vec3(1.0, 1.05, 1.1) * mix(1.4, 0.15, uNight); }
      if (p.x > B.x - 1.3 && p.x < B.x - 0.3 && p.y < 2.1) c = vec3(0.36, 0.24, 0.13);
    } else if (t == k.y) {
      if (d.y > 0.0) { c = vec3(0.72); vec2 l = vec2(abs(fract(p.x / 3.2) - 0.5) * 3.2, abs(fract(p.z / 2.4) - 0.5) * 2.4); if (l.x < 0.62 && l.y < 0.09) c = vec3(0.85) + lampOn * 4.5;
        else if (!home) { vec2 f = vec2(fract(p.x / 3.2 + 0.5) - 0.5, fract(p.z / 3.6) - 0.5) * vec2(3.2, 3.6); float q = length(f), a = atan(f.y, f.x); if (q < 0.1 || (q < 0.6 && abs(sin(a * 1.5 + id.x)) < 0.16)) c = vec3(0.45); } } // ceiling fans
      else { vec2 g = abs(fract(p.xz / 0.8) - 0.5); c = (home ? vec3(0.46, 0.33, 0.2) : vec3(0.5, 0.48, 0.44)) * (max(g.x, g.y) > 0.485 ? 0.75 : 1.0); }
    } else { // side walls
      c = p.y < 1.15 ? dado : wall;
      if (!office && !home && p.z > 1.2 && p.z < 6.0) {
        if (d.x < 0.0) { if (p.y > 0.95 && p.y < 2.25) c = abs(p.z - 3.6) < 0.95 ? mix(vec3(0.1, 0.16, 0.22), vec3(0.75, 0.85, 0.95), 0.75 * step(0.4, r)) : vec3(0.05, 0.16, 0.12); else if (p.y > 2.45 && p.y < 2.75 && fract(p.z * 1.6) < 0.62) c = vec3(0.7, 0.1, 0.07); }
        else if (p.y > 0.95 && p.y < 2.2) c = mix(vec3(0.62, 0.16, 0.1), vec3(0.8, 0.72, 0.48), step(0.5, h1(vec3(floor(p.yz * 2.6), id.x))));
      } else if (office && p.y < 2.0 && p.z > 2.5 && r > 0.5) c = mix(books(p.zy, id.x + 3.0), vec3(0.34, 0.33, 0.30), 0.55);
    }
    if (plain < 0.98) {
      if (!home) {
        // rows of desks with whoever sits at them, seen edge-on: one upright plane a row
        float full = office ? 0.45 : r < 0.12 ? 0.0 : 0.86, tall = office ? 1.12 : 0.76;
        for (int i = 0; i < 7; i++) {
          float xi = 2.1 + float(i) * (B.x - 3.0) / 7.0, s = (xi - o.x) / d.x; vec3 q = o + d * s; if (s <= 0.0 || s >= t || q.z < 0.6 || q.z > 6.6 || q.y > 1.5) continue;
          float fz = (fract((q.z - 0.6) / 1.5) - 0.5) * 1.5;
          vec3 cc = vec3(-1.0);
          if (q.y < tall && abs(fz) < 0.62) cc = office ? vec3(0.42, 0.47, 0.52) : lab ? vec3(0.72, 0.73, 0.72) : (abs(fz) < 0.015 ? vec3(0.2) : vec3(0.55, 0.40, 0.24));
          if (cc.x >= 0.0) { t = s; p = q; c = cc * (0.75 + 0.25 * smoothstep(0.0, 0.9, q.y)); }
        }
        if (d.y < 0.0) { float s = (0.77 - o.y) / d.y; vec3 q = o + d * s; if (s > 0.0 && s < t && q.z > 0.6 && q.z < 6.6) { // desk tops: books, papers, screens
          float row = (q.x - 2.1) / ((B.x - 3.0) / 7.0), fr = fract(row), fz = (fract((q.z - 0.6) / 1.5) - 0.5) * 1.5;
          if (row > 0.0 && row < 7.0 && fr < 0.42 && abs(fz) < 0.62) { float g = h1(vec3(floor(vec2(q.x / 0.24, q.z / 0.3)), id.x + id.y)); t = s; p = q; c = g > 0.6 ? mix(vec3(0.8, 0.78, 0.72), vec3(0.16, 0.3, 0.52), step(0.86, g)) : lab ? vec3(0.2, 0.22, 0.24) : vec3(0.62, 0.46, 0.28); } } }
        // the people: head, shoulders and arms as rounded bodies, facing the blackboard, no two sitting alike
        float gap = (B.x - 3.0) / 7.0;
        for (int i = 0; i < 8; i++) {
          float zc = 0.6 + 0.44 + float(i / 2) * 1.5 + float(i % 2) * 0.62, s = (zc - o.z) / d.z; if (s <= 0.0 || s > t + 0.4) continue;
          float at = floor((o.x + d.x * s - 2.1 - 0.42) / gap + 0.5); if (at < 0.0 || at > 6.0) continue;
          vec3 k = vec3(at, float(i), id.x + id.y * 3.0); float h = h1(k), h2 = h1(k + 3.3), h3 = h1(k + 7.7); if (h > full) continue;
          vec3 seat = vec3(2.1 + 0.42 + at * gap + (h2 - 0.5) * 0.1, (h3 - 0.5) * 0.1, zc + (h2 - 0.5) * 0.09), n, m = vec3(0.0), hd = seat + vec3(-0.05 - 0.13 * h3, 1.235 - 0.05 * h3, (h - 0.4) * 0.07); float b = 1e5, e; vec3 cc;
          vec3 shirt = office ? mix(vec3(0.72, 0.72, 0.7), vec3(0.17, 0.2, 0.27), step(0.45, h2)) : vec3(0.075, 0.16, 0.40), skin = vec3(0.60, 0.42, 0.32) * (0.85 + 0.3 * h2);
          e = ell(o, d, seat + vec3(0.0, 0.80, 0.0), vec3(0.135, 0.33, 0.215), n); if (e > 0.0 && e < b) { b = e; m = n; cc = !office && o.y + d.y * e > seat.y + 0.985 ? vec3(0.74, 0.76, 0.79) : shirt; }
          e = ell(o, d, seat + vec3(-0.2, 0.84, 0.0), vec3(0.2, 0.06, 0.24), n); if (e > 0.0 && e < b) { b = e; m = n; cc = office ? shirt : vec3(0.70, 0.72, 0.76); }
          e = ell(o, d, seat + vec3(-0.03, 1.10, 0.0), vec3(0.05, 0.09, 0.05), n); if (e > 0.0 && e < b) { b = e; m = n; cc = skin * 0.8; }
          e = ell(o, d, hd, vec3(0.098, 0.122, 0.086), n); if (e > 0.0 && e < b) { b = e; m = n; cc = n.y > 0.42 || n.x > (h2 > 0.5 ? -0.25 : 0.12) ? vec3(0.030, 0.025, 0.022) * (1.0 + 2.0 * max(n.y, 0.0)) : skin; }
          if (h2 > 0.62) { e = ell(o, d, hd + vec3(0.095, -0.09, 0.0), vec3(0.035, 0.13, 0.04), n); if (e > 0.0 && e < b) { b = e; m = n; cc = vec3(0.03, 0.025, 0.022); } } // ponytail
          if (b < t) { t = b; p = o + d * b; c = cc * (0.62 + 0.42 * max(-m.z, 0.0) + 0.24 * m.y); }
        }
      } else { // a home: sofa or bed against the side, a table lamp glow
        float s = (0.55 - o.y) / d.y; vec3 q = o + d * s; if (s > 0.0 && s < t && q.x > 3.6 && q.x < 5.8 && q.z > 1.6 && q.z < 4.4) { t = s; p = q; c = mix(vec3(0.62, 0.3, 0.26), vec3(0.4, 0.5, 0.62), step(0.5, h1(id + 4.0))) * (q.z < 2.2 ? 1.25 : 1.0); }
      }
    }
    c = mix(c, vec3(0.42, 0.42, 0.38), plain * 0.6); // from afar a room is just a tone
    float corner = min(min(p.x, B.x - p.x), min(p.y + 0.15, B.y - p.y + 0.15)); c *= 0.72 + 0.28 * smoothstep(0.0, 0.7, corner);
    float fall = mix(1.0, 0.3, clamp(p.z / 6.0, 0.0, 1.0)); // daylight dies away from the window
    float day = mix(0.20, 0.0, uNight) * (fall + 0.35 * lampOn);
    return c * (day + lampOn * mix(0.07, 0.75, uNight) * (h1(id + 5.0) < 0.42 ? vec3(0.90, 0.97, 1.02) : h1(id + 5.0) < 0.76 ? vec3(1.0, 0.91, 0.76) : vec3(0.98, 0.76, 0.50)) * (0.72 + 0.42 * h1(id + 8.0)) + 0.004);
  }`;

/** Adds the room to a glass material. The alpha it writes marks glass for the relighting pass. */
export function roomPatch(sh: any, s: RoomSpec) {
  Object.assign(sh.uniforms, { uNight: globalUniforms.uNight, uWin: { value: new THREE.Vector2(...(s.win ?? [2, 2])) }, uRoom: { value: new THREE.Vector2(s.width, s.storey) }, uShare: { value: s.share ?? 0.66 }, uBays: { value: s.bays ?? 3 }, uKind: { value: KIND[s.kind] }, uCurtain: { value: s.curtains === false ? 0 : 1 }, uTint: { value: new THREE.Color(s.tint ?? 0xffffff) }, uCloth: { value: s.cloth ?? 0 }, uCoat: { value: s.coat ?? (s.keep ? 0.34 : 0.17) }, uSky: { value: s.sky ?? 0 }, ...(s.keep ? {} : openHulls) });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWu = uv;');
  const where = s.from === 'uv' ? /* glsl */ `
      vec2 ru = vec2(fract(vWu.x) * uRoom.x, fract(vWu.y) * uRoom.y); vec3 rid = vec3(floor(vWu), ${s.round ? '3.0' : 'floor(dot(vSnowP, wN) + 0.5)'});
      float bay = fract(vWu.x) * uBays; vec3 wid = vec3(floor(vWu.x) * uBays + floor(bay), rid.yz); float wu = (fract(bay) - 0.5) / uShare + 0.5;` : /* glsl */ `
      float al = dot(vSnowP, wT); vec2 ru = vec2(mod(al, uRoom.x), mod(vSnowP.y, uRoom.y)); vec3 rid = vec3(floor(al / uRoom.x), floor(vSnowP.y / uRoom.y), floor(dot(vSnowP, wN)));
      vec3 wid = floor((vSnowP - wT * (vWu.x - 0.5) * uWin.x - vec3(0.0, (vWu.y - 0.5) * uWin.y, 0.0)) * 2.0 + 0.5); float wu = vWu.x;`;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + ROOM_COMMON + (s.keep ? '' : OPEN_GLSL))
    .replace('#include <color_fragment>', `#include <color_fragment>
      ${s.keep ? '' : 'if (opened(vSnowP)) discard;'}
      vec3 wN = normalize(vSnowN), wT = abs(wN.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), wN)); ${where}
      vec3 rd = normalize(vSnowP - cameraPosition), ld = vec3(dot(rd, wT), rd.y, max(-dot(rd, wN), 0.02)); ld += (step(0.0, ld) * 2.0 - 1.0) * 1e-4;
      float lampOn = step(mix(0.42, 0.3, uNight), h1(rid)), away = smoothstep(70.0, 190.0, distance(vSnowP, cameraPosition));
      vec3 inside = roomCol(vec3(ru.x, clamp(ru.y, 0.05, uRoom.y - 0.4), 0.001), ld, rid, lampOn, away);
      float r0 = h1(wid), r1 = h1(wid + 3.1), cu = wu + ld.x / ld.z * 0.1 / 2.0; // curtains hang just behind the glass, drawn differently in every bay
      float r2 = h1(wid + 6.7), r3 = h1(wid + 8.9), cl = r0 < 0.42 ? 0.0 : r0 < 0.62 ? 0.05 + 0.13 * r1 : r0 < 0.84 ? 0.2 + 0.36 * r1 : 1.0, cr = r1 < 0.45 ? 0.0 : r1 < 0.8 ? 0.04 + 0.14 * r2 : 0.2 + 0.25 * r2;
      float cur = max(step(cu, cl), step(1.0 - cr, cu)) * uCurtain, fold = 0.72 + 0.28 * sin(cu * 62.0 + sin(cu * 17.0 + r0 * 9.0) * 1.8);
      float kc = h1(rid + 2.0); vec3 cc = uCloth > 0.5 ? mix(vec3(0.16, 0.27, 0.55), vec3(0.24, 0.36, 0.62), kc) : kc < 0.4 ? vec3(0.42, 0.50, 0.58) : kc < 0.8 ? vec3(0.70, 0.68, 0.61) : vec3(0.80, 0.80, 0.78); cc *= 0.8 + 0.35 * r3;
      diffuseColor.rgb = mix(vec3(0.012), cc * fold * 0.5, cur); inside = mix(inside, cc * fold * (0.10 * (1.0 - uNight) + lampOn * uNight * 0.35), cur) * uTint; if (abs(wN.y) > 0.9) inside = vec3(0.02);
      { /* by day a pane is first of all a mirror: pale where it shows the sky, dim where it shows trees and houses; now and then a sash stands open */
        float pn = floor(wu * 2.0), hp = h1(wid + pn * 3.0 + 41.0); bool ajar = hp > 0.90 - 0.12 * uSky && uCurtain > 0.5; vec3 rf = reflect(rd, wN); rf.y += (h1(wid + pn + 17.0) - 0.5) * (uCurtain > 0.5 ? 0.09 : 0.02);
        float edge = snowNoise(vec2(atan(rf.x, rf.z) * 9.0, floor(rid.y))) * 0.20, sky = max(smoothstep(0.02 + edge, 0.12 + edge, rf.y), uSky * (uCoat > 0.5 ? 0.86 : 0.55 + 0.45 * h1(wid + pn + 53.0)) * (0.9 + 0.12 * h1(wid + pn + 29.0))); vec3 seen = mix(vec3(0.055, 0.065, 0.062), mix(vec3(0.80, 0.86, 0.92), vec3(0.42, 0.56, 0.78), smoothstep(0.1, 0.9, rf.y)), sky) * (1.0 - uNight);
        float F = ajar ? 0.0 : uCoat + (1.0 - uCoat) * pow(1.0 - max(-dot(rd, wN), 0.0), 5.0), dusty = 0.03 * snowNoise(vec2(wu * 5.0, vSnowP.y * 2.0) + wid.xy) * (1.0 - uNight);
        inside = (ajar ? inside * 0.5 : inside) * (1.0 - F) + seen * F * mix(vec3(1.0), uTint, 0.35) + (ajar ? 0.0 : dusty); }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float pn = step(0.5, wu); vec2 wb = vec2(h1(wid + pn + 11.0), h1(wid + pn + 23.0)) - 0.5; wb += (vec2(snowNoise(vSnowP.xy * 1.7 + vSnowP.zz), snowNoise(vSnowP.zy * 1.9 + 3.0)) - 0.5) * 0.5;
        normal = normalize(normal + (viewMatrix * vec4(wT * wb.x + vec3(0.0, wb.y, 0.0), 0.0)).xyz * 0.035); }`)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += inside * 0.88;')
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.25;');
}

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function roomMat(s: RoomSpec) {
  const key = JSON.stringify(s); let m = cache.get(key);
  if (!m) {
    m = std({ color: 0xffffff, roughness: 0.06, metalness: 0, envMapIntensity: 1.0, snow: 0 }); const a = m as any, prev = a.onBeforeCompile;
    a.onBeforeCompile = (sh: any, r: any) => { prev(sh, r); roomPatch(sh, s); };
    a.customProgramCacheKey = () => '|snow|rooms_' + s.from + (s.round ? 'r' : '') + (s.keep ? 'k' : ''); m.name = 'room_' + s.kind; cache.set(key, m);
  }
  return m;
}

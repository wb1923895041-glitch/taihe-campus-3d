/* How the houses of the county look: one plain body for all of them, and a shader that gives it the walls, doors, windows, shops and roofs of this part of
   Anhui. What a house is (kind, storeys, lot, pitch of the roof …) travels in the whole part of its instance colour, its colour in the fraction, so that a
   square kilometre of houses is still one draw call and there is nothing to load.
   A house here turns a tiled front with a big iron door to the south and leaves its other walls in bare brick or cement; a street has shutters and signs
   below and flats above; old flats have glazed-in balconies, each in its own way; new towers stand on a stone base with bands of balconies. */
import * as THREE from 'three';
import { globalUniforms, std } from '../core/materials';
import { ROOM, TRADES, shopPictures } from './shops';

/** TILED white or beige tiles in front, BRICK red brick all round, RENDER cement, PAINT the painted rows of new villages, WORKS halls, WALL yard walls, GATE over a yard gate, LEAF leaf of an iron gate, FLOOR concrete of a yard, FLATS of the last century, TOWER new ones, BOX stair and lift houses, OFFICE ribbons of windows */
export const KIND = { TILED: 0, BRICK: 1, RENDER: 2, PAINT: 3, WORKS: 4, WALL: 5, GATE: 6, LEAF: 7, FLOOR: 8, FLATS: 9, TOWER: 10, BOX: 11, OFFICE: 12 } as const;
/** what sticks out of the front: nothing, the signs over the shops, a gallery before the first floor, a slab under the eaves, the slab over a shop that is not one */
export const OUT = { NONE: 0, SIGNS: 1, GALLERY: 2, EAVES: 3 } as const;
export interface Looks { kind: number; floors?: number; /** 0 … 1 */ lot?: number; out?: number; /** metres from the top of the walls to the ridge */ rise?: number; /** metres the walls stand above a flat roof */ rim?: number }
const frac = (v: number) => Math.min(0.998, Math.max(0, v));
/** colour and looks as the three numbers of an instance colour */
export const packed = (c: THREE.Color, l: Looks): [number, number, number] => [l.kind + 16 * (l.floors ?? 1) + frac(c.r), Math.floor((l.lot ?? 0) * 255.9) + 256 * (l.out ?? 0) + frac(c.g), Math.min(63, Math.round((l.rise ?? 0) * 10)) + 64 * Math.min(15, Math.round((l.rim ?? 0) * 10)) + frac(c.b)];

/* ---- bodies, one metre each way; `part`: 0 the walls, 1 a gable's peak, 2 the roof between the parapets, 3 what sticks out; then metres to move inwards along x and z ---- */
type V = [number, number, number, number?, number?, number?];
class Shape { p: number[] = []; n: number[] = []; a: number[] = [];
  quad(a: V, b: V, c: V, d: V, n: [number, number, number]) { for (const v of [a, b, c, a, c, d]) this.vertex(v, n); }
  tri(a: V, b: V, c: V, n: [number, number, number]) { for (const v of [a, b, c]) this.vertex(v, n); }
  private vertex(v: V, n: [number, number, number]) { this.p.push(v[0], v[1], v[2]); this.n.push(...n); this.a.push(v[3] ?? 0, v[4] ?? 0, v[5] ?? 0); }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(this.a, 3)); return g; } }
const sides = (s: Shape) => { const h = 0.5; s.quad([-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h], [0, 0, 1]); s.quad([h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h], [0, 0, -1]); s.quad([h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h], [1, 0, 0]); s.quad([-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h], [-1, 0, 0]);
  s.tri([h, 1, h], [h, 1, -h], [h, 1, 0, 1], [1, 0, 0]); s.tri([-h, 1, -h], [-h, 1, h], [-h, 1, 0, 1], [-1, 0, 0]); };
/** a house near by: walls, gables, parapets with the roof sunk between them, signs or a gallery in front */
export function houseNear() {
  const s = new Shape(), h = 0.5, T = 0.2; sides(s); const ring: [number, number][] = [[-h, h], [h, h], [h, -h], [-h, -h]];
  for (let i = 0; i < 4; i++) { const [a, b] = ring[i], [c, d] = ring[(i + 1) % 4], ia = -Math.sign(a) * T, ib = -Math.sign(b) * T, ic = -Math.sign(c) * T, id = -Math.sign(d) * T;
    s.quad([a, 1, b], [c, 1, d], [c, 1, d, 0, ic, id], [a, 1, b, 0, ia, ib], [0, 1, 0]); s.quad([c, 1, d, 2, ic, id], [a, 1, b, 2, ia, ib], [a, 1, b, 0, ia, ib], [c, 1, d, 0, ic, id], i === 0 ? [0, 0, -1] : i === 1 ? [-1, 0, 0] : i === 2 ? [0, 0, 1] : [1, 0, 0]); }
  s.quad([-h, 1, h, 2, T, -T], [h, 1, h, 2, -T, -T], [h, 1, -h, 2, -T, T], [-h, 1, -h, 2, T, T], [0, 1, 0]);
  s.quad([-h, 0, 1, 3], [h, 0, 1, 3], [h, 1, 1, 3], [-h, 1, 1, 3], [0, 0, 1]); s.quad([h, 0, 1, 3], [h, 0, 0, 3], [h, 1, 0, 3], [h, 1, 1, 3], [1, 0, 0]); s.quad([-h, 0, 0, 3], [-h, 0, 1, 3], [-h, 1, 1, 3], [-h, 1, 0, 3], [-1, 0, 0]);
  s.quad([-h, 1, 1, 3], [h, 1, 1, 3], [h, 1, 0, 3], [-h, 1, 0, 3], [0, 1, 0]); s.quad([-h, 0.11, 1, 3], [h, 0.11, 1, 3], [h, 0.11, 0, 3], [-h, 0.11, 0, 3], [0, 1, 0]); s.quad([-h, 0, 0, 3], [h, 0, 0, 3], [h, 0, 1, 3], [-h, 0, 1, 3], [0, -1, 0]); return s.done();
}
/** the same from afar, and for all that is no more than a box */
export function houseFar() { const s = new Shape(), h = 0.5; sides(s); s.quad([-h, 1, h], [h, 1, h], [h, 1, -h], [-h, 1, -h], [0, 1, 0]); return s.done(); }
/** One stair of a new tower: to the south the living rooms come forward on both sides of the bedrooms, to the north the lifts do */
export function towerUnit() {
  const s = new Shape(), P: [number, number][] = [[-0.5, 0.42], [-0.44, 0.42], [-0.44, 0.5], [-0.16, 0.5], [-0.16, 0.40], [0.16, 0.40], [0.16, 0.5], [0.44, 0.5], [0.44, 0.42], [0.5, 0.42], [0.5, -0.38], [0.20, -0.38], [0.20, -0.5], [-0.20, -0.5], [-0.20, -0.38], [-0.5, -0.38]];
  P.forEach(([x0, z0], i) => { const [x1, z1] = P[(i + 1) % P.length], n: [number, number, number] = [Math.sign(z0 - z1) * -1 || 0, 0, Math.sign(x1 - x0) || 0]; n[0] = z1 < z0 ? 1 : z1 > z0 ? -1 : 0; s.quad([x0, 0, z0], [x1, 0, z1], [x1, 1, z1], [x0, 1, z0], n); s.quad([x1, 1, z1, 2], [x0, 1, z0, 2], [x0, 1, z0], [x1, 1, z1], [-n[0], 0, -n[2]]); });
  for (const t of THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(p[0], -p[1])), [])) { const [a, b, c] = t.map(i => P[i]), up = (b[0] - a[0]) * -(c[1] - a[1]) - -(b[1] - a[1]) * (c[0] - a[0]) > 0; const q = up ? [a, b, c] : [a, c, b]; s.tri([q[0][0], 1, q[0][1], 2], [q[1][0], 1, q[1][1], 2], [q[2][0], 1, q[2][1], 2], [0, 1, 0]); }
  return s.done();
}
/** two slopes to a ridge along x, from -0.5 to 0.5 and one metre up; near by its edge has the thickness of boards and tiles */
export function gableRoof(edge: boolean) {
  const s = new Shape(), h = 0.5, k = Math.SQRT1_2; s.quad([-h, 0, h], [h, 0, h], [h, 1, 0], [-h, 1, 0], [0, k, k]); s.quad([h, 0, -h], [-h, 0, -h], [-h, 1, 0], [h, 1, 0], [0, k, -k]);
  if (edge) { const e = 4; s.quad([-h, 0, h, e], [h, 0, h, e], [h, 0, h], [-h, 0, h], [0, 0, 1]); s.quad([h, 0, -h, e], [-h, 0, -h, e], [-h, 0, -h], [h, 0, -h], [0, 0, -1]);
    for (const x of [h, -h]) { const n: [number, number, number] = [Math.sign(x), 0, 0]; s.quad([x, 0, h, e], [x, 1, 0, e], [x, 1, 0], [x, 0, h], n); s.quad([x, 1, 0, e], [x, 0, -h, e], [x, 0, -h], [x, 1, 0], n); } }
  return s.done();
}
/** a solar water heater, in metres: sloping tubes to the south, the white tank above */
export function heater() {
  const s = new Shape(), put = (g: THREE.BufferGeometry, v: number) => { const q = g.toNonIndexed(), p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i++) { s.p.push(p.getX(i), p.getY(i), p.getZ(i)); s.n.push(n.getX(i), n.getY(i), n.getZ(i)); s.a.push(5, v, 0); } };
  put(new THREE.PlaneGeometry(1.7, 1.75).rotateX(-0.78).translate(0, 0.72, 0.1), 0); put(new THREE.CylinderGeometry(0.24, 0.24, 1.95, 7, 1).rotateZ(Math.PI / 2).translate(0, 1.5, -0.56), 1); put(new THREE.BoxGeometry(0.05, 1.4, 0.05).translate(-0.7, 0.7, -0.55), 2); put(new THREE.BoxGeometry(0.05, 1.4, 0.05).translate(0.7, 0.7, -0.55), 2); return s.done();
}

/* ---- the shaders ---- */
const VERT_HEAD = /* glsl */ `#include <common>
attribute vec3 part; varying vec4 vWhat; varying vec3 vLoc; varying vec3 vFace; varying vec3 vSize; varying vec2 vPart;`;
const VERT_COLOR = /* glsl */ `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = fract(instanceColor.rgb); vec3 whole = floor(instanceColor.rgb); vWhat = vec4(mod(whole.r, 16.0), floor(whole.r / 16.0), mod(whole.g, 256.0), floor(whole.g / 256.0)); vec2 top_ = vec2(mod(whole.b, 64.0), floor(whole.b / 64.0)) * 0.1;
#else
  vec2 top_ = vec2(0.0); vWhat = vec4(0.0);
#endif
  vPart = part.xy;`;
const sized = /* glsl */ `#ifdef USE_INSTANCING
  vec3 big_ = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
  vec3 big_ = vec3(1.0);
#endif`;
const COMMON = /* glsl */ `
varying vec4 vWhat; varying vec3 vLoc; varying vec3 vFace; varying vec3 vSize; varying vec2 vPart; uniform float uNight; float pane_ = 0.0, near_ = 1.0; vec3 lit_ = vec3(0.0);
float fh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }
// how much of the picture point a rectangle covers; and a grid of lines \`w\` wide every \`g\` metres, which greys out evenly when it gets too fine
float bx(vec2 p, vec2 c, vec2 h, vec2 a){ vec2 d = abs(p - c), k = clamp((min(d + a * 0.5, h) - max(d - a * 0.5, -h)) / a, 0.0, 1.0); return k.x * k.y; }
float ln(float x, float g, float w, float a){ float f = abs(fract(x / g + 0.5) - 0.5) * g; return mix(clamp((w * 0.5 - f) / a + 0.5, 0.0, 1.0), w / g, smoothstep(0.25, 0.7, a / g)); }`;

/** walls of every kind */
export function houseWalls() {
  const m = std({ roughness: 0.9 }); m.fog = false; m.name = 'homes_walls'; const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); Object.assign(sh.uniforms, shopPictures, { uNight: globalUniforms.uNight, tDoor: { value: doorSheet() } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <color_vertex>', VERT_COLOR).replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      ${sized}
      { float tall = big_.y - top_.y, storey = tall / max(vWhat.y, 1.0); vec3 at = position * big_; at.xz += part.yz;
        if (part.x > 2.5) { float o = vWhat.w; vec3 s = o < 0.5 ? vec3(0.0) : o < 1.5 ? vec3(min(storey, 3.4) - 0.52, 0.74 + 0.5 * fract(vWhat.z * 0.137), 0.16 + 0.34 * fract(vWhat.z * 0.371)) : o < 2.5 ? vec3(storey - 0.14, 1.18, 1.25) : vec3(tall - 0.16, 0.16, 0.55); // from, height, depth
          at = vec3(position.x * big_.x, s.x + position.y * s.y, big_.z * 0.5 + position.z * s.z); vSize = vec3(big_.x, s.y, s.z); vLoc = vec3(at.x, position.y * s.y, position.z * s.z); if (o < 0.5) at = vec3(0.0); }
        else { if (part.x > 1.5) at.y -= top_.y; else if (part.x > 0.5) at.y += top_.x; vSize = vec3(big_.x, tall, big_.z); vLoc = at; }
        vFace = normal; transformed = at / big_; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tSigns, tRooms, tPanes, tDoor;' + COMMON + FINISH + WORN)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WALLS)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, pane_);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit_;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (pane_ > 0.6 && near_ > 0.3) gl_FragColor.a = 0.25; // a pane: the relighting mirrors the sky in it'); };
  const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + '|homes_walls'; return m;
}
/** tiles, coloured sheets, and the heaters that stand on flat roofs. The kind is 0 tiles, 1 sheets */
export function houseRoofs() {
  const m = std({ roughness: 0.85, side: THREE.DoubleSide }); m.fog = false; m.name = 'homes_roofs'; const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.uniforms.uNight = globalUniforms.uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <color_vertex>', VERT_COLOR).replace('#include <begin_vertex>', `#include <begin_vertex>\n${sized}\n{ vec3 at = position * big_; if (part.x > 3.5 && part.x < 4.5) at.y -= 0.13; vSize = big_; vLoc = at; vFace = normal; transformed = at / big_; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + COMMON).replace('#include <color_fragment>', '#include <color_fragment>\n' + ROOFING)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, pane_);'); };
  const key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + '|homes_roofs'; return m;
}

/** red paper by the doors and the tiled words over the gates: eight strips of couplets, eight lintels */
function doorSheet() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!, F = '"KaiTi","STKaiti","Noto Serif SC","SimSun",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['春风送暖千家乐', '瑞气盈门万事兴', '平安如意人多福', '和顺满堂春永驻', '门迎百福年年好', '户纳千祥岁岁安', '勤劳门第春光好', '和睦人家幸福多'].forEach((t, i) => { const x = i * 64; g.fillStyle = '#b3160f'; g.fillRect(x, 0, 64, 256); g.fillStyle = '#e9b64a'; g.font = `bold 34px ${F}`; [...t].forEach((ch, k) => g.fillText(ch, x + 32, 22 + k * 35.5)); });
  ['家和万事兴', '幸福之家', '吉祥如意', '紫气东来', '福满人间', '鸿福临门', '祥和人家', '锦绣前程'].forEach((t, i) => { const x = (i % 2) * 256, y = 256 + (i >> 1) * 64; g.fillStyle = ['#8c1712', '#a33a1e', '#7c1a16', '#9a2018'][i >> 1]; g.fillRect(x, y, 256, 64); g.strokeStyle = '#d9a63c'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, 246, 54); g.fillStyle = '#f0c95a'; g.font = `bold 42px ${F}`; const s = 220 / t.length; [...t].forEach((ch, k) => g.fillText(ch, x + 128 + (k - (t.length - 1) / 2) * s, y + 34)); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const FINISH = /* glsl */ `
vec3 bricks(vec2 p, vec2 a, vec3 c){ float row = floor(p.y / 0.075), joint = max(ln(p.y + 0.0375, 0.075, 0.012, a.y), ln(p.x + row * 0.12, 0.25, 0.012, a.x)), one = fh(vec2(floor((p.x + row * 0.12 + 0.125) / 0.25), row)), fine = 1.0 - smoothstep(0.10, 0.25, max(a.x, a.y * 2.0));
  return mix(c * (1.0 + (one - 0.5) * 0.45 * fine), vec3(0.30, 0.25, 0.21), joint * 0.45); }
vec3 tiles(vec2 p, vec2 a, vec3 c, vec2 g){ float one = fh(floor(p / g + 0.5)), fine = 1.0 - smoothstep(0.3, 0.8, max(a.x / g.x, a.y / g.y)); return c * (1.0 + (one - 0.5) * 0.10 * fine) * (1.0 - 0.28 * max(ln(p.x + g.x * 0.5, g.x, 0.008, a.x), ln(p.y + g.y * 0.5, g.y, 0.008, a.y))); }
vec3 cement(vec2 p, vec3 c){ return c * (0.80 + 0.34 * fn(p * 0.45) + 0.10 * fn(p * 3.1)); }
/* a window in its opening: shade of the reveal, white frame, sliding panes of bluish glass, curtains, bars; p from the middle of the opening, h its half size */
float open_ = 0.0; vec3 rd_ = vec3(0.0, 0.0, 1.0); // the way one looks, along the wall, up and into it
float skew(float x, float deep){ return clamp(x / rd_.z, -3.0, 3.0) * deep * near_; }
/* the cheeks of an opening: where the look goes past the edge of what stands \`deep\` metres in the wall it meets the sill, the lintel or a side */
vec3 cheek(vec2 q, vec2 h, vec3 wall){ vec2 o = abs(q) - h; return o.y > o.x ? (q.y < 0.0 ? vec3(0.40, 0.385, 0.36) : wall * 0.34) : wall * (q.x < 0.0 ? 0.72 : 0.50); }
void window_(inout vec3 c, vec2 p, vec2 h, vec2 a, float lot, vec2 id, float bars, float wings){
  float hole = bx(p, vec2(0.0), h, a); if (hole <= 0.0) { float sill = bx(p, vec2(0.0, -h.y - 0.04), vec2(h.x + 0.06, 0.04), a), wash = bx(p, vec2(0.0, -h.y - 0.55), vec2(h.x, 0.48), a) * smoothstep(0.45, 0.8, fn(vec2(p.x * 7.0 + id.x * 9.0, id.y * 3.0))) * near_; c *= 1.0 + 0.16 * sill - 0.22 * wash * smoothstep(-h.y - 1.0, -h.y, p.y); return; }
  open_ = 1.0; vec2 o = p; vec3 wall = c; p += vec2(skew(rd_.x, 0.15), skew(rd_.y, 0.15)); float in_ = bx(p, vec2(0.0), h, a);
  float r = fh(id * 1.7 + lot), t = fh(id * 2.9 + lot + 7.0), drape = fh(id * 3.3 + lot + 3.0), mull = ln(p.x + h.x, 2.0 * h.x / wings, 0.055, a.x), rim = 1.0 - bx(p, vec2(0.0), h - 0.06, a), frame = clamp(max(mull, rim), 0.0, 1.0);
  vec3 glass = mix(vec3(0.030, 0.045, 0.052), vec3(0.10, 0.155, 0.19), smoothstep(-h.y, h.y, p.y) * (0.3 + 0.7 * r)); float hung = drape < 0.34 ? 1.0 : drape < 0.66 ? step(h.x * 0.45, abs(p.x)) : 0.0; vec3 cloth = (t < 0.3 ? vec3(0.34, 0.20, 0.15) : t < 0.65 ? vec3(0.40, 0.37, 0.30) : vec3(0.20, 0.26, 0.33)) * (0.82 + 0.18 * sin(p.x * 42.0) * near_);
  glass = mix(glass, cloth * 0.55, hung * 0.8); float shade = smoothstep(h.y - 0.34, h.y - 0.10, p.y) * 0.55 + smoothstep(h.x - 0.16, h.x - 0.05, abs(p.x)) * 0.25; vec3 w = mix(glass, fh(vec2(lot, 3.0)) < 0.75 ? vec3(0.60, 0.61, 0.60) : vec3(0.16, 0.11, 0.09), frame); w *= 1.0 - shade * near_;
  w = mix(cheek(p, h, wall), w, in_); float bar = bars * max(ln(o.x, 0.125, 0.020, a.x), ln(o.y, 0.62, 0.025, a.y)); w = mix(w, vec3(0.44, 0.45, 0.46), bar * 0.9); c = mix(c, w, hole); hole *= in_; pane_ = max(pane_, hole * (1.0 - frame) * (1.0 - bar) * (1.0 - hung * 0.7));
  float home = fh(id * 1.3 + lot + 11.0); vec3 lamp = t < 0.55 ? vec3(1.0, 0.70, 0.38) : t < 0.88 ? vec3(1.0, 0.87, 0.68) : vec3(0.72, 0.88, 1.0); lit_ += hole * (1.0 - frame * 0.9) * (1.0 - bar * 0.7) * step(0.62, home) * uNight * lamp * mix(0.8, 0.45 + 0.35 * t, hung) * (0.45 + 0.6 * r); }
`;
/** a shop: the room behind the glass is found as on the streets by the school, or the shutter is down */
const SHOP = /* glsl */ `if (front && out_ == 1.0 && !stuck && fl < 0.5 && abs(n.y) < 0.5) {
      float k_ = max(1.0, floor(L / 3.9 + 0.5)), v = (s / L + 0.5) * k_, j = clamp(floor(v), 0.0, k_ - 1.0), sw = L / k_, tall = min(storey, 3.4) - 0.52; vec2 o = vec2((v - j - 0.5) * sw, y) ; vec2 b = vec2(sw * 0.5 - 0.17, tall * 0.5 - 0.06); vec2 o0 = o; o += vec2(skew(rd_.x, 0.24), skew(rd_.y, 0.24)); if (any(greaterThan(abs(o0 - vec2(0.0, tall * 0.5 + 0.06)), b))) o = o0; vec2 w = (o - vec2(0.0, tall * 0.5 + 0.06)) / (2.0 * b) + 0.5; c = o == o0 ? vec3(0.42, 0.40, 0.37) * (0.85 + 0.25 * fn(p * 2.0)) : cheek(o - vec2(0.0, tall * 0.5 + 0.06), b, vec3(0.42, 0.40, 0.37));
      if (w.x > 0.0 && w.x < 1.0 && w.y > 0.0 && w.y < 1.0) { float trade = mod(lot * 5.0 + j * 11.0, 32.0), f = fh(vec2(j, lot + 31.0)) < 0.22 ? 2.0 : float(TRADE[int(trade)]); vec2 cell = vec2(mod(f, 4.0), 1.0 - floor(f / 4.0)), g = vec2(0.25, 0.5) / (2.0 * b), gx = sdx * g, gy = sdy * g; vec4 pn_ = textureGrad(tPanes, (cell + clamp(w, 0.006, 0.994)) * vec2(0.25, 0.5), gx, gy);
        vec3 wN = normalize(vSnowN), wT = vec3(wN.z, 0.0, -wN.x), R = normalize(vSnowP - cameraPosition), S = vec3(2.0 * b, 3.6), d = vec3(dot(R, wT), R.y, max(-dot(R, wN), 0.03)); d += (step(0.0, d) * 2.0 - 1.0) * 1e-4; vec3 e = vec3(w * S.xy, 0.0), t3 = vec3(((d.x > 0.0 ? S.x : 0.0) - e.x) / d.x, ((d.y > 0.0 ? S.y : 0.0) - e.y) / d.y, S.z / d.z), h = e + d * min(t3.x, min(t3.y, t3.z));
        vec2 vp = vec2(0.5, ${ROOM.vp.toFixed(4)}), pu = clamp(vp + (h.xy / S.xy - vp) / (1.0 + h.z / S.z * ${ROOM.deep.toFixed(4)}), 0.006, 0.994); float own_ = fh(vec2(j * 3.0 + 1.0, lot + 17.0)), stock = fract(own_ * 7.0); if (own_ < 0.5) pu.x = 1.0 - pu.x; vec3 room = textureGrad(tRooms, (cell + pu) * vec2(0.25, 0.5), gx, gy).rgb; room = mix(room, stock < 0.33 ? room.gbr : stock < 0.66 ? room.brg : room, 0.45) * (0.75 + 0.4 * fract(own_ * 13.0)); /* no two shops keep the same goods */ float lamp = step(0.25, fh(vec2(j, lot + 5.0))); c = mix(vec3(0.012), pn_.rgb, pn_.a); pane_ = step(pn_.a, 0.5);
        lit_ += room * mix(0.42 * mix(1.0, 0.5, h.z / S.z) + 0.12 * lamp, mix(0.10, 0.85, lamp), uNight) * mix(vec3(1.0), vec3(1.0, 0.88, 0.70), uNight) * (1.0 - pn_.a) + c * uNight * 0.10; } }`;
/** what years do to a wall: mended places, paint come off, hairline cracks, moss at the foot, scraps of bills */
const WORN = /* glsl */ `
vec3 worn(vec3 c, vec2 p, vec2 a, float lot, float kind, bool best){ if (pane_ > 0.1 || open_ > 0.5) return c; vec3 o = c; vec2 cell = floor(p / vec2(2.7, 1.9) + fh(vec2(lot, 8.0))), f = (fract(p / vec2(2.7, 1.9) + fh(vec2(lot, 8.0))) - 0.5) * vec2(2.7, 1.9); float u = fh(cell + lot * 3.0), edge = (fn(p * 5.0) - 0.5) * 0.25;
  if (u < (best ? 0.05 : 0.20)) { vec2 h = vec2(0.35 + 0.7 * fh(cell + 5.0), 0.25 + 0.5 * fh(cell + 9.0)); float m = 1.0 - smoothstep(-0.006, 0.006, max(abs(f.x) - h.x, abs(f.y) - h.y) + edge * 0.5 + (fn(p * 21.0) - 0.5) * 0.06); o = mix(o, vec3(0.37, 0.36, 0.335) * (0.8 + 0.4 * fn(p * 6.0)), m * 0.8); }
  vec2 r = p + 0.22 * vec2(fn(p * 3.1 + lot), fn(p * 3.1 + lot + 40.0)) + 0.07 * vec2(fn(p * 11.0), fn(p * 11.0 + 17.0)) + 0.025 * vec2(fn(p * 37.0), fn(p * 37.0 + 9.0));
  if (kind == 3.0 || kind == 5.0 && fh(vec2(lot, 1.0)) >= 0.5 || kind == 9.0 || kind == 2.0) { float gone = fn(r * vec2(0.8, 1.2) + lot) * 0.7 + fn(r * 3.7 + lot) * 0.3 + 0.13 * (1.0 - smoothstep(0.0, 1.1, p.y)) - (best ? 0.06 : 0.0), off = smoothstep(0.735, 0.742 + a.x, gone), lip = smoothstep(0.722, 0.735, gone) * (1.0 - off);
    o = mix(o * (1.0 + 0.10 * lip), mix(vec3(0.34, 0.325, 0.295), bricks(p, a, vec3(0.31, 0.15, 0.10)), step(0.765, gone) * step(0.5, fh(vec2(lot, 77.0)))) * (0.72 + 0.35 * fn(p * 13.0)) * (0.72 + 0.28 * smoothstep(0.742, 0.755, gone)), off * 0.85); }
  float crack = abs(fn(r * vec2(0.9, 0.55) + lot * 2.0) - 0.5); if (kind != 1.0) o *= 1.0 - 0.42 * (1.0 - smoothstep(0.0012, 0.0035 + a.x * 0.4, crack)) * smoothstep(0.62, 0.70, fn(p * 0.45 + lot * 5.0)) * (1.0 - smoothstep(0.006, 0.02, a.x));
  o = mix(o, vec3(0.085, 0.10, 0.06), 0.45 * (1.0 - smoothstep(0.05, 0.45, p.y + 0.5 * (fn(vec2(p.x * 1.7, lot)) - 0.4))));
  vec2 b = vec2(mod(p.x + lot, 3.1) - 1.5, p.y - 1.45); float k = fh(vec2(floor((p.x + lot) / 3.1), lot)); if (k < 0.22 && !best) { float bill = bx(b, vec2((k - 0.1) * 4.0, k), vec2(0.15, 0.21), a); o = mix(o, k < 0.08 ? vec3(0.50, 0.46, 0.36) : k < 0.15 ? vec3(0.42, 0.10, 0.07) : vec3(0.45, 0.47, 0.50), bill * 0.8); o = mix(o, vec3(0.08), bill * step(0.5, fract(b.y * 22.0)) * step(0.35, fn(b * 60.0)) * 0.5); }
  return o * (0.94 + 0.12 * fn(p * 11.0)); }`;
const WALLS = /* glsl */ `{
  float kind = floor(vWhat.x + 0.5), floors = max(1.0, floor(vWhat.y + 0.5)), lot = floor(vWhat.z + 0.5), out_ = floor(vWhat.w + 0.5); vec3 n = vFace, own = diffuseColor.rgb; bool front = n.z > 0.5, back = n.z < -0.5, stuck = vPart.x > 2.5;
  float s = abs(n.z) > 0.5 ? vLoc.x * sign(n.z) : -vLoc.z * sign(n.x), L = abs(n.z) > 0.5 ? vSize.x : vSize.z, y = vLoc.y; vec2 p = vec2(s, y), a = max(fwidth(p), vec2(1e-4)); near_ = 1.0 - smoothstep(0.10, 0.34, max(a.x, a.y)); float l1 = fh(vec2(lot, 1.0)), l2 = fh(vec2(lot, 2.0)), l3 = fh(vec2(lot, 5.0));
  { vec3 wN = normalize(vSnowN), R = normalize(vSnowP - cameraPosition); rd_ = vec3(dot(R, vec3(wN.z, 0.0, -wN.x)), R.y, max(-dot(R, wN), 0.05)); }
  vec2 sdx = dFdx(p), sdy = dFdy(p); vec3 red = vec3(0.335, 0.135, 0.088) * (0.85 + 0.3 * l2), grey = vec3(0.30, 0.29, 0.27), c = own;
  float storey = vSize.y / floors, fl = clamp(floor(y / storey), 0.0, floors - 1.0), fy = y - fl * storey;
  if (abs(n.y) > 0.5) { // roofs of concrete, tops of walls, yards, slabs
    vec2 q = vLoc.xz; if (kind == 6.0 || kind == 5.0) c = vec3(0.25, 0.10, 0.07); else { float stain = fn(q * 0.35 + lot), wet = smoothstep(0.55, 0.75, fn(q * 0.16 + lot * 3.0)); c = (kind == 8.0 ? vec3(0.36, 0.345, 0.315) : vec3(0.285, 0.280, 0.265)) * (0.72 + 0.45 * stain); c *= 1.0 - 0.25 * wet; vec2 qa = max(fwidth(q), vec2(1e-4)); c *= 1.0 - 0.3 * max(ln(q.x, 4.1, 0.05, qa.x), ln(q.y, 4.1, 0.05, qa.y));
      if (kind == 8.0 && floors > 1.5) { vec3 slab = lot > 128.0 ? vec3(0.36, 0.345, 0.32) : vec3(0.33, 0.27, 0.235); vec2 g = vec2(0.5, 0.5); c = tiles(q, qa, slab, g) * (0.72 + 0.4 * stain); } // pavement of square slabs
      if (vPart.x > 1.5 && vPart.x < 2.5) { if (l1 < 0.16) c = vec3(0.105, 0.108, 0.11) * (0.75 + 0.55 * stain) * (1.0 + 0.35 * ln(q.x, 1.02, 0.06, qa.x)); /* felt in strips */ vec2 e = vSize.xz * 0.5 - abs(q); c *= 0.72 + 0.28 * smoothstep(0.1, 1.1, min(e.x, e.y)); } else if (stuck && out_ == 2.0 && vLoc.y > 0.5 && vLoc.z < vSize.z - 0.12) discard; else if (vPart.x < 0.5 && kind < 4.0) c = vec3(0.42, 0.40, 0.37); } }
  else if (stuck) { float end_ = abs(n.x);
    if (out_ == 1.0) { float m_ = max(1.0, floor(vSize.x / 3.9 + 0.5)), u = (s / L + 0.5) * m_; if (end_ > 0.5) { c = vec3(0.30, 0.29, 0.28); } else { float i = floor(u), k = mod(lot * 5.0 + i * 11.0, 32.0), f = fract(u); vec2 cell = vec2(mod(k, 4.0), 8.0 - floor(k / 4.0)), uv = vec2(0.006 + clamp((f - 0.02) / 0.96, 0.0, 1.0) * 0.988, 0.01 + y / vSize.y * 0.98); vec2 g = vec2(m_ / L, 1.0 / vSize.y) * vec2(0.25, 1.0 / 9.0); c = textureGrad(tSigns, (cell + uv) * vec2(0.25, 1.0 / 9.0), sdx * g, sdy * g).rgb; if (near_ > 0.0) c *= 0.82 + 0.25 * fn(vec2(s * 1.7, y * 0.9) + lot); c *= 1.0 - bx(vec2(f, 0.0), vec2(0.0), vec2(0.02, 1.0), vec2(fwidth(u) + 1e-4, 1.0)) * 0.6; lit_ += c * uNight * 0.75 * step(0.25, fh(vec2(i, lot + 9.0))); } }
    else if (out_ == 2.0) { float rail = 1.0; if (y > 0.24 && y < vSize.y - 0.12) { float pil = bx(vec2(mod(s + L * 0.5, 3.4) - 1.7, 0.0), vec2(1.7, 0.0), vec2(0.14, 9.0), a) + bx(vec2(mod(s + L * 0.5, 3.4) - 1.7, 0.0), vec2(-1.7, 0.0), vec2(0.14, 9.0), a), v = (y - 0.24) / (vSize.y - 0.36), w = l3 < 0.5 ? 0.045 + 0.045 * sin(v * 6.283 - 0.9) * (1.0 - v) + 0.02 : 0.018, f = abs(fract(s / 0.22 + 0.5) - 0.5) * 0.22; rail = max(pil, mix(step(f, w), w / 0.11, smoothstep(0.08, 0.2, a.x))); if (rail < 0.3 && near_ > 0.25) discard; }
      c = l3 < 0.5 ? vec3(0.62, 0.60, 0.56) : y < 0.25 ? vec3(0.58, 0.56, 0.52) : vec3(0.50, 0.51, 0.52); if (y > 0.24 && y < vSize.y - 0.12) c *= mix(0.45, 1.0, clamp(rail, 0.0, 1.0)); if (y < 0.24) c = mix(c, l2 < 0.5 ? vec3(0.36, 0.11, 0.07) : vec3(0.55, 0.43, 0.24), 0.6); }
    else c = vec3(0.50, 0.48, 0.45) * (0.85 + 0.2 * fn(p * vec2(1.5, 6.0))); }
  else if (kind == 5.0) { c = l1 < 0.5 ? bricks(p, a, red) : l1 < 0.8 ? cement(p, vec3(0.58, 0.57, 0.54)) : cement(p, grey * 1.1); c *= mix(0.72, 1.0, smoothstep(0.0, 0.5, y + 0.3 * fn(vec2(s * 1.3, lot)))); if (y > vSize.y - 0.14) c = vec3(0.24, 0.095, 0.065); }
  else if (kind == 6.0) { vec3 t = l1 < 0.5 ? vec3(0.37, 0.10, 0.065) : vec3(0.56, 0.52, 0.46); c = tiles(p, a, t, vec2(0.3, 0.3)); if (abs(n.z) > 0.5 && y > vSize.y - 0.95 && vSize.x > 1.5) { vec2 w = vec2(min(1.15, vSize.x * 0.4), 0.29), q = (p - vec2(0.0, vSize.y - 0.52)) / (2.0 * w) + 0.5; float k = floor(l2 * 7.99); vec2 g = vec2(0.5, 0.125) / (2.0 * w); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) c = textureGrad(tDoor, (vec2(mod(k, 2.0), 3.0 - floor(k / 2.0)) + q) * vec2(0.5, 0.125), sdx * g, sdy * g).rgb; } }
  else if (kind == 7.0) { c = l1 < 0.6 ? vec3(0.34, 0.035, 0.028) : l1 < 0.85 ? vec3(0.13, 0.075, 0.05) : vec3(0.05, 0.10, 0.20); vec2 g = vec2(fract((s / L + 0.5) * 2.0), fract(y / vSize.y * 3.0)); c *= 0.8 + 0.35 * bx(g, vec2(0.5), vec2(0.36, 0.40), vec2(0.06)); vec2 st = vec2(mod(s, 0.3) - 0.15, mod(y, 0.3) - 0.15); c = mix(c, vec3(0.62, 0.43, 0.14), near_ * (1.0 - smoothstep(0.03, 0.045, length(st))) * (1.0 - smoothstep(0.02, 0.06, a.x))); }
  else if (kind == 8.0) c = vec3(0.34, 0.33, 0.30);
  else if (kind == 11.0) { c = cement(p, own); c *= 1.0 - 0.25 * smoothstep(0.5, 0.9, fn(vec2(s * 4.0, y * 0.3))); if (back && vSize.y < 4.0) c = mix(c, vec3(0.20, 0.07, 0.05), bx(p, vec2(0.0, 1.0), vec2(0.45, 1.0), a)); }
  else if (kind == 4.0) { // halls: a plinth of brick or render, sheets above it, a ribbon of windows under the eaves, roller doors
    float plinth = step(y, 1.15); vec3 sheet = own * (0.86 + 0.20 * fn(vec2(s * 0.3, y * 0.15) + lot)) * (1.0 - 0.16 * ln(s, 0.9, 0.05, a.x) - 0.10 * ln(s, 0.3, 0.06, a.x)); c = mix(sheet, cement(p, vec3(0.44, 0.42, 0.39)), plinth); float m_ = max(1.0, floor(L / 6.0 + 0.5)), u = (s / L + 0.5) * m_, i = floor(u), cw = L / m_; vec2 q = vec2((fract(u) - 0.5) * cw, y); bool gate = front && mod(i + lot, 4.0) < 1.0;
    if (gate) { float door = bx(q, vec2(0.0, 2.1), vec2(1.9, 2.1), a); c = mix(c, (l1 < 0.5 ? vec3(0.42, 0.44, 0.46) : vec3(0.10, 0.22, 0.38)) * (1.0 - 0.28 * ln(y, 0.16, 0.04, a.y)), door); c *= 1.0 - 0.45 * bx(q, vec2(0.0, 4.15), vec2(2.05, 0.10), a); } else if (vSize.y > 5.0 || i != 0.0) window_(c, q - vec2(0.0, vSize.y - 1.75), vec2(cw * 0.36, 0.55), a, lot, vec2(i, n.x + 2.0 * n.z), 0.0, 4.0); c *= mix(vec3(0.70, 0.67, 0.62), vec3(1.0), smoothstep(0.0, 1.3, y + 0.6 * fn(vec2(s * 0.7, lot)))); }
  else if (kind == 9.0 || kind == 10.0 || kind == 12.0) { // blocks of flats and offices
    float top = y - vSize.y, per = kind == 12.0 ? 3.9 : 3.5, m_ = max(1.0, floor(L / per + 0.5)), u = (s / L + 0.5) * m_, i = clamp(floor(u), 0.0, m_ - 1.0), cw = L / m_; vec2 q = vec2((u - i - 0.5) * cw, fy); vec2 id = vec2(i + (front ? 0.0 : back ? 40.0 : n.x > 0.0 ? 80.0 : 120.0), fl);
    vec3 accent = l1 < 0.25 ? vec3(0.27, 0.10, 0.07) : l1 < 0.5 ? vec3(0.33, 0.22, 0.13) : l1 < 0.75 ? vec3(0.22, 0.235, 0.25) : vec3(0.48, 0.34, 0.20), trim = vec3(0.62, 0.61, 0.58);
    c = own * (0.88 + 0.20 * fn(p * 0.17 + lot)); if (kind == 9.0) { c *= 1.0 - 0.22 * smoothstep(0.5, 0.95, fn(vec2(s * 2.3, y * 0.13) + lot)); if (l2 < 0.35) c = tiles(p, a, c, vec2(0.24, 0.07)); c *= 1.0 - 0.22 * ln(y, storey, 0.10, a.y); }
    bool base = kind == 10.0 && fl < 2.0 + step(0.5, l3), crown = kind == 10.0 && floors > 9.0 && fl > floors - 2.5, strip = kind == 10.0 && (front || back ? mod(i, 3.0) == 1.0 : m_ > 2.5 && abs(i - floor(m_ * 0.5)) < 0.5);
    if (base) c = tiles(p, a, accent * 0.9, vec2(0.9, 0.6)); else if (strip || crown) c = accent * (0.9 + 0.16 * fn(p * 0.2)); if (kind == 10.0) c = mix(c, trim, bx(vec2(0.0, fy), vec2(0.0, 0.06), vec2(1.0, base || crown ? 0.12 : 0.07), vec2(1.0, a.y)) * (strip ? 0.9 : 0.55));
    if (top > -0.05) { if (kind != 10.0 && l3 < 0.5) c = mix(c, accent, 0.7); if (top > 0.0 && kind == 9.0) c *= 0.92; }
    else if (kind == 12.0) { window_(c, q - vec2(0.0, 1.85), vec2(cw * (l3 < 0.5 ? 0.49 : 0.40), 0.85), a, lot, id, 0.0, 3.0); if (fl < 0.5 && front && abs(i - floor(m_ * 0.5)) < 0.5) { c = mix(c, vec3(0.05, 0.06, 0.065), bx(q, vec2(0.0, 1.4), vec2(cw * 0.45, 1.4), a)); } }
    else if (front) { float turn_ = mod(i + floor(l2 * 2.0), 2.0); bool bal = kind == 9.0 ? turn_ < 0.5 && m_ > 1.5 : !strip && fl > 0.5; // the sunny side: every other bay a balcony, in the old blocks glazed in by each family as it liked
      if (bal && (kind == 10.0 || fl > 0.5)) { float hx = cw * 0.46, own_ = fh(id + lot); vec3 panel = kind == 10.0 ? trim * 0.92 : c * 1.06; c = mix(c, panel, bx(q, vec2(0.0, 0.50), vec2(hx, 0.56), a)); c *= 1.0 - 0.55 * bx(q, vec2(0.0, -0.06), vec2(hx, 0.05), a);
        if (kind == 10.0 && own_ < 0.35) { float op = bx(q, vec2(0.0, 1.95), vec2(hx - 0.06, 0.88), a); c = mix(c, vec3(0.055, 0.058, 0.06) + 0.05 * smoothstep(1.2, 2.6, fy), op); c = mix(c, vec3(0.42), op * bx(q, vec2(0.0, 1.16), vec2(hx, 0.03), a)); lit_ += op * uNight * step(0.55, fh(id + lot + 4.0)) * vec3(1.0, 0.75, 0.45) * 0.4; } else window_(c, q - vec2(0.0, 1.95), vec2(hx - 0.05, 0.88), a, lot, id, kind == 9.0 ? step(own_, 0.35) : 0.0, 4.0); }
      else window_(c, q - vec2(0.0, 1.72), vec2(min(0.95, cw * 0.36), 0.80), a, lot, id, kind == 9.0 && fl < 2.0 ? 1.0 : 0.0, 2.0);
      float cool = step(fh(id * 1.9 + lot), 0.5) * bx(q, vec2(cw * 0.5 - 0.45, 0.55), vec2(0.40, 0.27), a) * (bal ? 0.0 : 1.0); c = mix(c, vec3(0.55, 0.55, 0.53), cool); c = mix(c, vec3(0.16), cool * near_ * (1.0 - smoothstep(0.19, 0.22, length(q - vec2(cw * 0.5 - 0.53, 0.55))))); }
    else if (back) { float st = mod(i, 4.0); if (st == 1.0) { float yy = mod(y + storey * 0.5, storey); if (y > storey * 0.9) window_(c, vec2(q.x, yy - 1.5), vec2(0.62, 0.62), a, lot, vec2(id.x, floor(y / storey + 0.5)), 0.0, 2.0); else { c = mix(c, vec3(0.13, 0.06, 0.045), bx(q, vec2(0.0, 1.1), vec2(0.75, 1.1), a)); c = mix(c, trim * 0.8, bx(q, vec2(0.0, 2.5), vec2(1.1, 0.07), a)); } }
      else { window_(c, q - vec2(0.0, 1.85), vec2(st == 0.0 ? 0.42 : 0.72, 0.66), a, lot, id, kind == 9.0 && fl < 2.0 ? 1.0 : 0.0, 2.0); float pipe = bx(vec2(q.x, 0.0), vec2(cw * 0.5 - 0.12, 0.0), vec2(0.055, 1.0), vec2(a.x, 1.0)); c = mix(c, vec3(0.48, 0.48, 0.45), pipe * near_ * 0.9); } }
    else if (abs(i - floor(m_ * 0.5)) < 0.5 && m_ > 1.5) window_(c, q - vec2(0.0, 1.8), vec2(0.45, 0.62), a, lot, id, 0.0, 2.0);
    c *= mix(vec3(0.76, 0.73, 0.68), vec3(1.0), smoothstep(0.0, 1.6, y + 0.8 * fn(vec2(s * 0.5, lot)))); }
  else { // a family's house: the front in its best, the other walls as they were built
    bool shop = out_ == 1.0, tiled = kind == 0.0; float m_ = max(1.0, floor(L / 3.5 + 0.5)), u = (s / L + 0.5) * m_, i = clamp(floor(u), 0.0, m_ - 1.0), cw = L / m_; vec2 q = vec2((u - i - 0.5) * cw, fy), id = vec2(i + (front ? 0.0 : back ? 40.0 : n.x > 0.0 ? 80.0 : 120.0), fl);
    vec3 accent = l2 < 0.5 ? vec3(0.34, 0.10, 0.065) : l2 < 0.8 ? vec3(0.50, 0.36, 0.17) : vec3(0.16, 0.22, 0.30);
    if (kind == 1.0) c = bricks(p, a, red); else if (kind == 2.0) c = cement(p, own); else if (kind == 3.0) { c = own * (0.93 + 0.12 * fn(p * 0.4 + lot)); } else if (front) c = tiles(p, a, own, l3 < 0.5 ? vec2(0.10, 0.20) : vec2(0.25, 0.33)); else c = l3 < 0.65 ? bricks(p, a, red) : cement(p, grey * (0.95 + 0.3 * l1));
    if (kind == 1.0 || tiled && !front && l3 < 0.65) c = mix(c, vec3(0.37, 0.355, 0.33), bx(vec2(0.0, fy), vec2(0.0, storey - 0.14), vec2(1.0, 0.13), vec2(1.0, a.y)) * 0.85); // the ring beam of concrete shows
    if (front && tiled) { c = mix(c, accent, bx(vec2(0.0, fy), vec2(0.0, storey - 0.22), vec2(1.0, 0.09), vec2(1.0, a.y))); if (l1 < 0.55) c = mix(c, accent, bx(vec2(abs(q.x), 0.0), vec2(cw * 0.5, 0.0), vec2(0.13, 1.0), vec2(a.x, 1.0)) * 0.9); }
    if (kind == 3.0) { if (y < 0.75) c = mix(c, vec3(0.27, 0.27, 0.265), 0.85); c = mix(c, vec3(0.60), bx(vec2(0.0, fy), vec2(0.0, storey - 0.08), vec2(1.0, 0.07), vec2(1.0, a.y))); }
    if (y > vSize.y) { if (front && tiled) c = mix(c, accent, step(fract(s / 0.9), 0.35) * 0.7); }
    else if (front && shop && fl < 0.5) {}
    else if (front && L > 5.0) { bool mid = abs(i - floor(m_ * 0.5)) < 0.5; float hw = min(cw * 0.36, 0.85 + 0.35 * l1), dh = min(2.55, storey - 0.55); vec2 door_ = q; vec3 wall_ = c; if (mid && fl < 0.5 && !shop && abs(q.x) < hw && fy < dh) { open_ = 1.0; q += vec2(skew(rd_.x, 0.2), skew(rd_.y, 0.2)); fy = q.y; } if (mid && fl < 0.5 && !shop) { vec3 leaf = l1 < 0.45 ? vec3(0.28, 0.035, 0.028) : l1 < 0.75 ? vec3(0.15, 0.085, 0.055) : vec3(0.36, 0.37, 0.38); vec2 g = vec2(fract((q.x / hw + 1.0) * 2.0), fract(fy / dh * 3.0)); leaf *= 0.78 + 0.36 * bx(g, vec2(0.5), vec2(0.37, 0.42), vec2(0.08)); leaf *= 1.0 - 0.7 * ln(q.x + hw, 2.0 * hw, 0.03, a.x); if (fy > dh - 0.45) leaf = vec3(0.07, 0.10, 0.12);
        c = mix(c, vec3(0.50, 0.49, 0.47), bx(q, vec2(0.0, dh * 0.5), vec2(hw + 0.08, dh * 0.5 + 0.08), a)); c = mix(c, leaf * (1.0 - 0.45 * smoothstep(dh - 0.25, dh, fy)), bx(q, vec2(0.0, dh * 0.5), vec2(hw, dh * 0.5), a)); } if (mid && fl < 0.5 && !shop && abs(door_.x) < hw && door_.y < dh && (abs(q.x) > hw || fy > dh || fy < 0.0)) c = cheek(q - vec2(0.0, dh * 0.5), vec2(hw, dh * 0.5), wall_); if (mid && fl < 0.5 && !shop) {
        float cu = (abs(q.x) - hw - 0.14) / 0.24, cv = (fy - 0.45) / 1.75; if (l2 > 0.2 && abs(door_.x) > hw && cu > 0.0 && cu < 1.0 && cv > 0.0 && cv < 1.0) { float k = floor(l3 * 3.99) * 2.0 + step(0.0, q.x); vec2 g2 = vec2(0.125 / 0.24, 0.5 / 1.75); c = textureGrad(tDoor, vec2((k + (q.x > 0.0 ? cu : 1.0 - cu)) * 0.125, 0.5 + cv * 0.5), sdx * g2, sdy * g2).rgb * 0.9; } }
      else if (mid && fl > 0.5 && out_ == 2.0) window_(c, q - vec2(0.0, 1.25), vec2(min(1.1, cw * 0.38), 1.12), a, lot, id, 0.0, 4.0); else window_(c, q - vec2(0.0, min(1.75, storey * 0.54)), vec2(min(0.92, cw * 0.34), 0.76), a, lot, id, fl < 0.5 ? step(0.2, l1) : step(0.75, l1), 3.0); }
    else if (front) { c = mix(c, vec3(0.16, 0.10, 0.07), bx(p, vec2(-L * 0.2, 1.0), vec2(0.42, 1.0), a)); window_(c, p - vec2(L * 0.22, 1.5), vec2(min(0.5, L * 0.14), 0.45), a, lot, id, 1.0, 2.0); }
    else if (fh(id + lot) < (back ? 0.62 : 0.14)) window_(c, q - vec2(0.0, min(1.95, storey * 0.6)), vec2(0.50, 0.46), a, lot, id, 1.0, 2.0);
    if (!front && near_ > 0.0 && fh(id * 2.1 + lot) < 0.3 && fl < floors) { float cool = bx(q, vec2(cw * 0.5 - 0.6, 2.2), vec2(0.40, 0.27), a); c = mix(c, vec3(0.55, 0.55, 0.53), cool * 0.95); c = mix(c, vec3(0.16), cool * near_ * (1.0 - smoothstep(0.19, 0.22, length(q - vec2(cw * 0.5 - 0.68, 2.2))))); }
    float low = fn(vec2(s * 0.8, lot)); c *= mix(vec3(0.68, 0.65, 0.58), vec3(1.0), smoothstep(0.0, 0.9, y + 0.5 * low)); c *= 1.0 - 0.18 * smoothstep(0.55, 0.9, fn(vec2(s * 2.1, y * 0.22) + lot)); }
  if (kind != 7.0 && kind != 8.0 && kind != 10.0 && !stuck && abs(n.y) < 0.5 && near_ > 0.0 && y < vSize.y) c = worn(c, p, a, lot, kind, front && kind != 2.0);
  ${SHOP}
  diffuseColor.rgb = c; }`.replace('{\n', `{\n  const int TRADE[32] = int[32](${Array.from({ length: 32 }, (_, i) => TRADES[i] ?? 0).join(', ')});\n`);
const ROOFING = /* glsl */ `{
  float kind = floor(vWhat.x + 0.5), lot = floor(vWhat.z + 0.5); vec3 c = diffuseColor.rgb; vec2 p = vec2(vLoc.x, length(vec2(vLoc.z, vSize.y - vLoc.y))), a = max(fwidth(p), vec2(1e-4)); near_ = 1.0 - smoothstep(0.10, 0.34, max(a.x, a.y));
  if (vPart.x > 4.5) { vec2 q = vLoc.xy; float w = max(fwidth(q.x), 1e-4); c = vPart.y < 0.5 ? mix(vec3(0.022, 0.028, 0.045), vec3(0.34), ln(q.x, 0.085, 0.022, w)) : vPart.y < 1.5 ? vec3(0.66, 0.67, 0.68) : vec3(0.40); pane_ = vPart.y < 0.5 ? 0.7 : 0.0; }
  else if (vPart.x > 3.5) c *= 0.55;
  else if (abs(vFace.y) < 0.2) c *= 0.62;
  else if (kind < 0.5) { // courses of tiles, each a little other than the next, darker where the rain runs, a row of caps along the ridge
    float row = floor(p.y / 0.32), one = fh(vec2(floor(p.x / 0.21), row) + lot), fine = 1.0 - smoothstep(0.12, 0.3, max(a.x, a.y)); c *= 1.0 + (one - 0.5) * 0.24 * fine; c *= 1.0 - 0.34 * ln(p.y, 0.32, 0.06, a.y); c *= 0.90 + 0.18 * mix(0.5, 0.5 + 0.5 * sin(p.x / 0.21 * 6.2832), fine);
    float age = fn(p * vec2(0.9, 0.35) + lot); c *= 0.74 + 0.44 * age; c = mix(c, vec3(0.095, 0.10, 0.075), 0.35 * smoothstep(0.62, 0.9, fn(p * 0.5 + lot * 7.0))); c = mix(c, c * 0.68 + 0.03, 1.0 - smoothstep(0.16, 0.16 + a.y, p.y)); }
  else { float rib = ln(p.x, 0.38, 0.07, a.x); c *= 1.0 + 0.16 * rib - 0.20 * ln(p.x + 0.07, 0.38, 0.05, a.x) - 0.10 * ln(p.y, 6.0, 0.05, a.y); c *= 0.86 + 0.24 * fn(p * vec2(0.5, 0.12) + lot); c = mix(c, vec3(0.20, 0.12, 0.07), 0.45 * smoothstep(0.72, 0.95, fn(p * vec2(1.6, 0.25) + lot * 5.0))); c = mix(c, vec3(0.60), (1.0 - smoothstep(0.2, 0.2 + a.y, p.y)) * 0.5); }
  diffuseColor.rgb = c; }`;

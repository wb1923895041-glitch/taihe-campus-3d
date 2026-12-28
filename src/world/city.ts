import * as THREE from 'three';
import { Batch, crate, mat4 } from '../core/batch';
import { patch, weatherFloor } from './teachmats';
import { oldFelt, fadedSheet, agedGlaze } from './aging';
import { std, globalUniforms } from '../core/materials';
import { seed, rand, rr, pick, T } from '../core/textures';
import { rowAt, goOn } from '../core/random';
import { tower, bmats, building, hipRoof, towerDetail } from './buildings';
import { CAMPUS_POLY, wx, wz } from './layout';
import { StreetFronts } from './shops';
import { inTheWay, pastTown } from './roadplan';
import { buildRealTown, realRoad } from './realtown';
import { REAL } from './realmap';

/**
 * Surrounding 太和县城, traced from the satellite mosaic: high-rise compounds to the
 * north-west and north, six-storey slabs to the east, dense low-rise with blue steel and
 * red tile roofs to the south, and a procedural ring beyond the surveyed tile.
 */
type Box = [number, number, number, number]; // survey sx0, sy0, sx1, sy1

const HIGH: [number, number, number, number, number][] = [
  // NW compound
  [65, 0, 105, 13, 26], [115, 0, 150, 13, 24], [55, 38, 100, 53, 26], [107, 35, 150, 50, 24], [55, 80, 100, 95, 26],
  [103, 78, 147, 93, 24], [52, 125, 97, 140, 22], [100, 125, 145, 140, 22], [50, 170, 100, 186, 18], [50, 215, 120, 233, 20],
  // N compound west of the sports ground
  [180, 8, 210, 24, 26], [215, 5, 250, 22, 28], [185, 45, 215, 62, 24], [240, 45, 275, 62, 26], [180, 80, 220, 97, 24],
  [235, 80, 275, 97, 26], [175, 117, 215, 135, 22], [225, 117, 270, 135, 24],
];
const MID: [number, number, number, number, number, string][] = [
  [156, 176, 186, 220, 6, 'cityC'], [196, 187, 220, 206, 1, 'cityA'], [226, 214, 262, 230, 4, 'cityD'], [224, 240, 262, 254, 4, 'cityB'], [226, 162, 262, 182, 3, 'cityB'],
  [226, 186, 262, 206, 4, 'cityD'], [268, 224.6, 321.6, 237.4, 6, 'dorm'], [326, 232, 348, 245, 3, 'ghost'], [349.4, 225.2, 395, 237, 6, 'dorm'], [326, 200, 392, 212, 5, 'cityC'],
  [340, 170, 378, 181, 3, 'cityB'], [382, 166, 398, 176, 2, 'cityD'], [82, 246, 110, 259, 3, 'cityD'], [52, 245, 78, 257, 3, 'cityD'],
];

/** Streets whose houses have shops: centre line, how far a front may stand from it, height of the pavement before it. Roads as laid in site.ts. */
const STREETS: [[number, number][], number, number][] = [
  [[[14, -260], [14, 640]], 26, 0.1], [[[413, -400], [410, 60], [406, 200], [402, 262], [401, 328], [368, 352], [363, 440], [356, 520], [350, 760]], 22, 0.05],
  [[[24, 409], [180, 427], [356, 445], [700, 474]], 22, 0.05], [[[24, 160], [156, 160]], 14, 0.05], [[[406, 200], [600, 200]], 14, 0.05], [[[411, 40], [600, 40]], 14, 0.05], [[[-6, 300], [-160, 300]], 14, 0.05], [[[-6, 60], [-160, 60]], 14, 0.05],
];
/** x of the middle of 观音堂街 north of its bend. */
const eastRoad = (y: number) => y < 60 ? 413 - (y + 400) * 3 / 460 : y < 200 ? 410 - (y - 60) * 4 / 140 : y < 262 ? 406 - (y - 200) * 4 / 62 : 402 - (y - 262) / 66;

const KEEP_OUT: Box[] = [
  [-9, -2000, 33, 2000],        // 国泰路
  [393, -2000, 421, 332],       // 观音堂街
  [24, 155, 160, 165],          // compound road
  [146, -2000, 163, 152],       // lane between compounds
  [100, 250, 400, 271],         // north lane
  [279, 0, 401, 152],           // sports ground
  [24, 398, 180, 424], [180, 414, 356, 446], [356, 434, 760, 478], [355, 324, 410, 362], [346, 356, 368, 800],
  [-2000, 293, -6, 307], [-2000, 53, -6, 67], [401, 193, 2000, 207], [401, 33, 2000, 47],
];

/** Houses of the town as they stand in the world: x0, z0, x1, z1, height. The walking grid ends 470 m out; beyond it these are what one runs into. */
export const TOWN_BLOCKS: [number, number, number, number, number][] = [];

function inPoly(x: number, y: number, poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** survey metres outside the tile drawn by hand from the satellite picture (and the row along 国泰路 facing the school) */
const outside = (sx: number, sy: number) => sx < -30 || sx > 527 || sy < -15 || sy > 527;

export function buildCity(root: THREE.Group) {
  const near = new Batch(), far = new Batch();
  const M = bmats();
  seed(2026);
  const roofs = {
    blue: patch(std({ color: 0x356390, roughness: 0.55, metalness: 0.1 }), 'sheet', fadedSheet),
    red: patch(std({ color: 0x8c4535, roughness: 0.75, normalMap: T.roofTiles('grey').normal }), 'glaze', agedGlaze),
    grey: patch(std({ color: 0x6b6e6e, normalMap: T.roofTiles('grey').normal, roughness: 0.85 }), 'glaze', agedGlaze),
  };
  roofs.blue.name = 'cityroof_blue'; roofs.red.name = 'cityroof_red'; roofs.grey.name = 'cityroof_grey';
  const placed: Box[] = [];
  const hit = (bx: Box, pad = 2) => placed.some(p => bx[0] < p[2] + pad && bx[2] > p[0] - pad && bx[1] < p[3] + pad && bx[3] > p[1] - pad)
    || KEEP_OUT.some(k => bx[0] < k[2] && bx[2] > k[0] && bx[1] < k[3] && bx[3] > k[1])
    || [[bx[0], bx[1]], [bx[2], bx[1]], [bx[0], bx[3]], [bx[2], bx[3]], [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2]].some(([x, y]) => inPoly(x, y, CAMPUS_POLY))
    || (bx[0] < 372 && bx[2] > 346 && bx[1] < 445 && bx[3] > 336); // street bend by the SE corner
  // faded massing silhouettes: plain matte volumes washed toward the haze colour
  const sil = new THREE.MeshStandardMaterial({ color: 0xaab1b7, roughness: 1, envMapIntensity: 1 });
  sil.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.3);\n#endif');
  };
  sil.customProgramCacheKey = () => 'silhouette';
  const PAL = [0xc9bfaa, 0xbfa27c, 0xa3a8a8, 0xd2cbb9, 0x9a8272, 0xb7afa0, 0xcdb084, 0x8f9795, 0xc6c7c5].map((hex, i) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92, envMapIntensity: 1 });
    m.name = 'city_' + i;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = globalUniforms.uNight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCp; varying vec3 vCn; varying vec2 vCu;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCp = (modelMatrix * vec4(position, 1.0)).xyz; vCn = normalize(mat3(modelMatrix) * normal); vCu = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vCp; varying vec3 vCn; varying vec2 vCu; uniform float uNight; float cityGlass = 0.0; vec3 cityLit = vec3(0.0);
        float ch(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1.0, 0.0)), f.x), mix(ch(i + vec2(0.0, 1.0)), ch(i + vec2(1.0, 1.0)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (abs(vCn.y) < 0.5) {
          bool sideX = abs(vCn.x) > abs(vCn.z);
          float bays = max(1.0, floor(vCu.y / 3.4 + 0.5)); vec2 q = vec2(vCu.x / vCu.y * bays, vCp.y / 3.0); // whole windows on every face: metres along it and its length come with the box
          vec2 id = floor(q), f = fract(q), aa = fwidth(q) + 1e-4; float col = min(id.x, bays - 1.0); id.x = col + floor(vCu.y * 53.0) * 3.0 + (vCn.x + vCn.z > 0.0 ? 17.0 : 0.0);
          float wide = ch(vec2(id.x, sideX ? 1.0 : 2.0)) < 0.5 ? 0.18 : 0.27;
          vec2 a = smoothstep(vec2(wide, 0.3) - aa, vec2(wide, 0.3) + aa, f) * (1.0 - smoothstep(vec2(1.0 - wide, 0.82) - aa, vec2(1.0 - wide, 0.82) + aa, f));
          float win = a.x * a.y * step(1.0, id.y + 1.0);
          float mull = 1.0 - smoothstep(0.012, 0.012 + aa.x, abs(f.x - 0.5));
          float fade = 1.0 - clamp(max(aa.x, aa.y) * 1.6 - 0.35, 0.0, 1.0);
          float r = ch(id);
          // rendered walls: tone drifting over metres, rain runs from the sills, a pour line at every storey, dust near the street
          float al = q.x * 3.3, big = cn(vec2(al, vCp.y) * 0.16) * 0.6 + cn(vec2(al, vCp.y) * 0.6 + 9.0) * 0.4;
          diffuseColor.rgb *= 0.86 + 0.24 * big;
          float run = cn(vec2(al * 5.0, vCp.y * 0.25)) * smoothstep(0.34, 0.26, f.y) * step(wide - 0.03, f.x) * step(f.x, 1.03 - wide);
          diffuseColor.rgb *= 1.0 - 0.30 * smoothstep(0.35, 0.85, run) * fade;
          diffuseColor.rgb *= 1.0 - 0.13 * (1.0 - smoothstep(0.012, 0.012 + aa.y, abs(f.y - 0.06))) * fade;
          diffuseColor.rgb *= mix(vec3(0.76, 0.74, 0.70), vec3(1.0), smoothstep(0.0, 3.5, vCp.y + big * 1.2));
          // the opening: white frame, shade of the lintel on the pane, a sill that catches the light
          vec2 g = (f - vec2(wide, 0.3)) / vec2(1.0 - 2.0 * wide, 0.52), rim = min(g, 1.0 - g) * vec2((1.0 - 2.0 * wide) * 3.3, 1.56); // metres from the edge
          float frame = win * max(1.0 - smoothstep(0.05, 0.05 + aa.x * 3.3, rim.x), 1.0 - smoothstep(0.05, 0.05 + aa.y * 3.0, rim.y)); frame = max(frame, win * mull);
          float sill = a.x * (1.0 - smoothstep(0.02, 0.02 + aa.y, abs(f.y - 0.275)));
          diffuseColor.rgb *= 1.0 + 0.18 * sill * fade;
          float drapes = ch(id * 3.1 + 5.0), side = step(g.x, 0.5), pleat = 0.9 + 0.1 * sin(al * 38.0);
          vec3 glass = mix(vec3(0.045, 0.055, 0.06), vec3(0.20, 0.25, 0.29), smoothstep(0.0, 1.0, g.y) * (0.35 + 0.65 * r));
          vec3 cloth0 = mix(vec3(0.46, 0.43, 0.37), vec3(0.30, 0.36, 0.42), step(0.5, fract(drapes * 13.0))) * mix(1.0, pleat, fade);
          float hung = drapes < 0.30 ? 1.0 : drapes < 0.62 ? max(step(g.x, 0.24), step(0.76, g.x)) : drapes < 0.74 ? side : 0.0;
          glass = mix(glass, cloth0 * 0.62, hung * 0.85);
          glass *= mix(1.0, 0.55, smoothstep(0.74, 0.92, g.y) * fade);
          cityGlass = win * (1.0 - frame * fade);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * mix(0.6, 0.94, fade));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.59, 0.58), frame * fade);
          // what hangs on the walls of the lanes: rain pipes between the bays, a cooler under some windows with its rust, bars before the ground floor
          float pipe = step(0.62, ch(vec2(id.x, 41.0))) * (1.0 - smoothstep(0.016, 0.016 + aa.x, abs(f.x - 0.035))), clip = 1.0 - 0.35 * (1.0 - smoothstep(0.02, 0.02 + aa.y, abs(f.y - 0.5)));
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35 * step(0.62, ch(vec2(id.x, 41.0))) * (1.0 - smoothstep(0.012, 0.012 + aa.x, abs(f.x - 0.062))) * fade), vec3(0.50, 0.50, 0.47) * clip, pipe * fade);
          if (id.y > 0.5 && ch(id * 1.9 + 21.0) < 0.24) { vec2 k = vec2(f.x - 0.63, f.y - 0.145) * vec2(3.3, 3.0), h = abs(k) - vec2(0.42, 0.27); vec2 ks = vec2(k.x - 0.05, k.y + 0.09); vec2 hs = abs(ks) - vec2(0.44, 0.27);
            float body = 1.0 - smoothstep(0.0, aa.x * 3.3, max(h.x, h.y)), under = 1.0 - smoothstep(0.0, 0.05 + aa.x * 3.3, max(hs.x, hs.y)), fan = length(k + vec2(0.12, 0.0));
            vec3 cool = mix(vec3(0.60, 0.60, 0.57), vec3(0.17), (1.0 - smoothstep(0.20, 0.20 + aa.x * 3.3, fan)) * (0.75 + 0.25 * sin(fan * 90.0) * fade));
            diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.45 * under * fade), cool, body * fade); }
          if (id.y < 0.5) { float bar = 1.0 - smoothstep(0.07, 0.07 + aa.x * 24.0, abs(fract(f.x * 24.0) - 0.5) - 0.02); bar = max(bar, 1.0 - smoothstep(0.012, 0.012 + aa.y, abs(f.y - 0.56))); cityGlass *= 1.0 - win * bar * fade * 0.8; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.35, 0.35), win * bar * fade * 0.8); }
          float home = ch(id * 1.7 + 3.0), tone = ch(id * 2.3 + 11.0), drape = ch(id * 3.1 + 5.0); // some at home, each with lamps of its own, many behind curtains
          vec3 lampC = tone < 0.5 ? vec3(1.0, 0.70, 0.38) : tone < 0.82 ? vec3(1.0, 0.86, 0.66) : tone < 0.95 ? vec3(0.80, 0.92, 1.0) : vec3(0.42, 0.55, 0.85);
          float cloth = drape < 0.45 ? 0.55 + 0.12 * sin(f.x * 70.0) * fade : drape < 0.7 && f.x < 0.5 ? 0.5 : 1.0, glowIn = mix(1.0, 0.72 + 0.5 * smoothstep(0.3, 0.8, f.y), fade);
          cityLit = win * step(0.66, home) * uNight * lampC * cloth * glowIn * (0.45 + 0.75 * ch(id * 1.3 + 7.0)) * (1.0 - mull * 0.85 * fade);
        }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.25, cityGlass);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cityLit * 1.05;')
        .replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.03);\n#endif');
    };
    m.customProgramCacheKey = () => 'citywin3';
    return m;
  });
  const silTop = sil.clone(); silTop.color.set(0x9aa1a7); silTop.onBeforeCompile = sil.onBeforeCompile; silTop.customProgramCacheKey = () => 'silhouette';
  const TOWN = PAL.slice(0, 8); // the ninth is the white of the flats beside the north lane
  const fronts = new StreetFronts(near), houses: [Box, number, number][] = [], ledge = patch(std({ color: 0x6f6c66, roughness: 0.92 }), 'felt', oldFelt);
  const put = (bx: Box, floors: number, style: string, _roofKind?: 'blue' | 'red' | 'grey' | 'flat', resi = style !== 'shop') => {
    if (style !== 'ghost') placed.push(bx);
    const [sx0, sy0, sx1, sy1] = bx;
    const x = wx((sx0 + sx1) / 2), z = wz((sy0 + sy1) / 2), w = sx1 - sx0, d = sy1 - sy0;
    const H = floors * (style === 'shop' ? 4 : 3);
    // beyond the surveyed tile the town is the one of the map (realtown.ts); these only draw their numbers, so that the houses inside stay as they were
    const beyond = REAL.ready && outside((sx0 + sx1) / 2, (sy0 + sy1) / 2);
    const ghost = style === 'ghost' || beyond, target = ghost ? new Batch() : Math.hypot(x, z) > 560 ? far : near; // a ghost only draws its random numbers, so that the rest of the town stays as it was
    const body = new THREE.BoxGeometry(w, H, d), uv = body.attributes.uv, nor = body.attributes.normal; for (let i = 0; i < uv.count; i++) { const len = Math.abs(nor.getX(i)) > 0.5 ? d : w; uv.setXY(i, uv.getX(i) * len, len); }
    target.add(body, style === 'dorm' ? PAL[8] : pick(TOWN), mat4(x, H / 2, z));
    if (!ghost) TOWN_BLOCKS.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2, H]);
    if (target === near) houses.push([bx, floors, H]);
    target.add(crate(w + 0.4, 0.8, d + 0.4), target === near ? ledge : silTop, mat4(x, H + 0.4, z), { cast: false });
    if (floors > 10) target.add(crate(w * 0.4, 3.6, d * 0.45), silTop, mat4(x, H + 1.8, z), { cast: false });
    if (target !== near && !ghost) return;
    // pitched blue steel / red tile roofs on the old low-rise town, as in the aerial footage
    if (_roofKind && _roofKind !== 'flat' && floors <= 5) hipRoof(target, roofs[_roofKind], x, H + 0.8, z, w + 0.6, d + 0.6, Math.min(w, d) * 0.22);
    else towerDetail(target, x, z, w, d, floors, style === 'shop' ? 4 : 3, resi, 0, style === 'dorm');
  };

  for (const [a, b2, c, d, f] of HIGH) put([a, b2, c, d], f, pick(['cityA', 'cityA', 'cityC']));
  for (const [a, b2, c, d, f, st] of MID) put([a, b2, c, d], f, st, f <= 3 ? pick(['blue', 'grey']) : 'flat');
  { const at = rowAt(); put([328, 225.2, 349, 237], 6, 'dorm', 'flat'); goOn(at); } // the west half of the second block of flats beside the lane (satellite tile): white and six storeys like the first
  // east six-storey slabs (rows E–W)
  for (let y = 20; y <= 320; y += 44) for (const [x0, x1] of [[423, 466], [471, 512]]) if (!hit([x0, y - 6, x1, y + 6])) put([x0, y - 6, x1, y + 6], 6, pick(['cityA', 'cityD']), 'flat');
  // the row of houses on the west side of 国泰路, facing the school: joined blocks of differing height with a lane now and then
  for (let y = -240; y < 620;) {
    const run = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < run; i++) { const w = rr(13, 30), bx: Box = [-10 - rr(11, 14), y, -10 - (rand() < 0.25 ? rr(0.4, 1.2) : 0), y + w]; if (!hit(bx, 0)) put(bx, pick([2, 3, 4, 4, 5, 5, 6, 6, 7]), 'cityA', pick(['flat', 'flat', 'flat', 'blue', 'red']), i === run - 1); y += w; }
    y += rr(3.5, 6);
  }
  // low shops between the gable ends along 观音堂街
  for (let y = -200; y < 322;) { const w = rr(9, 22), x0 = Math.max(eastRoad(y), eastRoad(y + w)) + 9.6, bx: Box = [x0, y, 422.6, y + w]; if (![[193, 207], [33, 47]].some(k => y < k[1] && y + w > k[0])) put(bx, pick([1, 1, 2, 2, 3]), 'cityB', pick(['flat', 'flat', 'blue', 'red']), false); y += w + (rand() < 0.3 ? rr(2.5, 5) : 0); }
  for (let y = 374; y < 430;) { const w = rr(10, 18), bx: Box = [374, y, 385, y + w]; if (!hit(bx, 0)) put(bx, pick([2, 3, 3]), 'cityB', pick(['flat', 'red']), false); y += w; }
  // dense low-rise fill: south, south-east, south-west, beyond the tile
  // dense fill laid out in rows of blocks separated by narrow lanes, like the old town
  const fill = (area: Box, _n: number, fl: [number, number], styles: string[], roofsP: ('blue' | 'red' | 'grey' | 'flat')[], occ = 0.86) => {
    for (let y = area[1]; y < area[3]; ) {
      const d = rr(9, 14);
      for (let x = area[0] + rr(0, 4); x < area[2]; ) {
        const w = rr(9, 26);
        const bx: Box = [x, y, Math.min(x + w, area[2]), y + d];
        if (bx[2] - bx[0] > 6 && rand() < occ && !hit(bx, 0.8)) put(bx, Math.round(rr(fl[0], fl[1])), pick(styles), pick(roofsP));
        x += w + rr(1.5, 4);
      }
      y += d + rr(3, 7);
    }
  };
  fill([30, 404, 600, 620], 0, [2, 5], ['cityB', 'cityD', 'shop', 'old', 'cityA', 'cityC'], ['blue', 'blue', 'red', 'grey', 'flat']);
  fill([360, 336, 600, 404], 0, [2, 4], ['cityB', 'cityD', 'old'], ['red', 'red', 'blue', 'grey']);
  fill([-320, -250, -10, 760], 0, [4, 8], ['cityA', 'cityB', 'cityC', 'shop', 'cityD'], ['flat', 'blue', 'grey'], 0.7);
  fill([515, -250, 800, 336], 0, [5, 8], ['cityA', 'cityD', 'cityC'], ['flat', 'blue', 'grey'], 0.7);
  fill([30, 620, 800, 800], 0, [3, 7], ['cityB', 'cityD', 'old', 'shop'], ['blue', 'red', 'flat'], 0.75);
  fill([160, -260, 400, -10], 0, [5, 9], ['cityA', 'cityC', 'cityD'], ['flat', 'grey'], 0.6);
  fill([-320, -420, 800, -260], 0, [6, 12], ['cityA', 'cityC', 'cityD'], ['flat'], 0.55);

  // high-rise clusters further out (skyline)
  const clusters = [
    { cx: 600, cy: -260, n: 10, f: [22, 32] }, { cx: 180, cy: -320, n: 12, f: [22, 33] }, { cx: -200, cy: -260, n: 10, f: [20, 30] },
    { cx: -380, cy: 360, n: 8, f: [16, 26] }, { cx: 820, cy: 420, n: 10, f: [18, 28] }, { cx: 360, cy: 900, n: 8, f: [16, 26] },
    { cx: -420, cy: 900, n: 8, f: [14, 22] }, { cx: 980, cy: 60, n: 10, f: [20, 30] },
  ];
  for (const c of clusters) {
    for (let i = 0, tries = 0; i < c.n && tries < 300; tries++) {
      const slab = rand() < 0.4;
      const w = slab ? rr(40, 60) : rr(18, 26), d = slab ? rr(13, 16) : rr(16, 22);
      const sx = c.cx + rr(-150, 150), sy = c.cy + rr(-120, 120);
      const bx: Box = [sx, sy, sx + w, sy + d];
      if (hit(bx, 8)) continue;
      put(bx, Math.round(rr(c.f[0], c.f[1]) * (slab ? 0.7 : 1)), pick(['cityA', 'cityA', 'cityC', 'cityD']));
      i++;
    }
  }
  // towers on the outskirts, with windows like the rest since one flies past them; only where the town still is: beyond the ring road lie the fields (farmland.ts)
  for (let i = 0; i < (REAL.ready ? 0 : 180); i++) {
    const a = rand() * Math.PI * 2, r = rr(1100, 1900);
    const w = rr(20, 50), h = rr(20, 90);
    const deep = rr(15, 30), turned = rand() * 3, x = Math.cos(a) * r, z = Math.sin(a) * r; if (inTheWay(x, z) || pastTown(x, z) > -60) continue; // the airfield and the ring road of the game, see world_ext.ts
    { const g = new THREE.BoxGeometry(w, h, deep), uv = g.attributes.uv, nor = g.attributes.normal; for (let v = 0; v < uv.count; v++) { const len = Math.abs(nor.getX(v)) > 0.5 ? deep : w; uv.setXY(v, uv.getX(v) * len, len); } far.add(g, TOWN[i % TOWN.length], mat4(x, h / 2, z, turned), { cast: false }); far.add(crate(w + 0.5, 0.9, deep + 0.5), silTop, mat4(x, h + 0.4, z, turned), { cast: false }); } const half = Math.max(w, deep) / 2; TOWN_BLOCKS.push([x - half, z - half, x + half, z + half, h]);
  }
  // every face that looks on a street within reach, with nothing standing in between, gets its shops
  for (const [bx, floors] of houses) {
    const cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
    for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const fx = nx ? (nx > 0 ? bx[2] : bx[0]) : cx, fy = ny ? (ny > 0 ? bx[3] : bx[1]) : cy, len = nx ? bx[3] - bx[1] : bx[2] - bx[0]; if (len < 5) continue;
      const st = STREETS.find(([p, reach]) => p.some((a, i) => { const e = p[i + 1]; if (!e) return false; const dx = e[0] - a[0], dy = e[1] - a[1], t = ((fx - a[0]) * dx + (fy - a[1]) * dy) / (dx * dx + dy * dy); if (t < 0 || t > 1) return false; const vx = a[0] + dx * t - fx, vy = a[1] + dy * t - fy, l = Math.hypot(vx, vy); return l < reach && (vx * nx + vy * ny) / l > 0.85; }));
      if (!st || [1.5, 4, 7].some(o => placed.some(q => fx + nx * o > q[0] && fx + nx * o < q[2] && fy + ny * o > q[1] && fy + ny * o < q[3]))) continue;
      fronts.face(wx(fx), wz(fy), Math.atan2(nx, ny), len, floors, st[2]);
    }
  }
  buildRealTown(root, { walls: TOWN, ledge, top: silTop, roofs: { grey: roofs.grey, red: roofs.red, blue: roofs.blue }, road: realRoad(T, patch, weatherFloor) });
  const nearG = near.build('city-near'), farG = far.build('city-far');
  farG.traverse(o => { (o as THREE.Mesh).castShadow = false; });
  root.add(nearG, farG);
  void M; void building; void tower; void hipRoof; void roofs;
  // the green between the houses that every aerial photograph of the town shows: trees in yards and wherever a lane widens. Own numbers, so the houses keep their places
  const green: { sp: 'camphor'; x: number; z: number; s: number; yard: true }[] = []; let k = 7331; const own = () => (k = (k * 48271) % 2147483647) / 2147483647;
  for (let n = 0; n < 40000 && green.length < 420; n++) {
    const sx = -190 + own() * 830, sy = -170 + own() * 830, s = 0.42 + own() * 0.42, r = 0.9 + s; if (Math.hypot(sx - 215, sy - 330) > 430) continue;
    if (hit([sx - r, sy - r, sx + r, sy + r], 0) || green.some(t => Math.hypot(t.x - wx(sx), t.z - wz(sy)) < 4.5)) continue;
    // a yard has a wall of a house near it; open ground stays open
    if (REAL.ready && outside(sx, sy)) continue;
    if (!placed.some(p => sx > p[0] - 14 && sx < p[2] + 14 && sy > p[1] - 14 && sy < p[3] + 14)) continue;
    green.push({ sp: 'camphor', x: wx(sx), z: wz(sy), s, yard: true });
  }
  return green;
}

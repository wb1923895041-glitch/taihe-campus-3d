/* What years outdoors do to walls and roofs. Everything is worked out from the place in the world, so nothing repeats and no two
 * storeys look alike. Colours and marks follow the photographs of the school: rain runs from ledges, pale veils on the stone of the new
 * block, open courses in the white strip tiles, sheet roofs faded along their ribs, rust on the oldest one, felt with ponds and patches. */

type Patch = (sh: any) => void;
const HEAD = /* glsl */ `
  float agF(vec2 p){ return snowNoise(p) * 0.55 + snowNoise(p * 2.3 + 7.7) * 0.29 + snowNoise(p * 5.9 + 3.1) * 0.16; }
  /* rain runs in lanes w metres wide; t: metres below the ledge they start from, id: which ledge */
  float agRuns(float al, float t, float w, float id, float share){
    float c = al / w, k = floor(c), r = snowHash(vec2(k, id)), r2 = snowHash(vec2(k + 31.0, id)); if (r > share) return 0.0;
    float d = abs(fract(c) - 0.3 - 0.4 * r2), half_ = 0.10 + 0.22 * r2, len = 0.5 + 2.6 * r2 * r2;
    return (1.0 - smoothstep(half_ * 0.3, half_ + fwidth(c), d)) * (1.0 - smoothstep(len * 0.25, len, t)) * (0.55 + 0.45 * snowNoise(vec2(al * 9.0, t * 1.7))) * (1.0 - smoothstep(0.35, 1.1, fwidth(c))); }`;
const after = (sh: any, body: string) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${body}`).replace('void main() {', HEAD + '\nvoid main() {');
};
const AL = 'float al = abs(vSnowN.x) > abs(vSnowN.z) ? vSnowP.z : vSnowP.x, side = floor(dot(vSnowP, vec3(vSnowN.x, 0.0, vSnowN.z)) * 0.5);';

/** Painted or tiled walls: drifting tone, dust, runs below the ledges and splash at the foot. storey: metres between ledges. */
export const wallWear = (storey = 3.6, more = ''): Patch => (sh) => after(sh, `
    if (abs(vSnowN.y) < 0.5) {
      ${AL} float y = vSnowP.y, st = y / ${storey.toFixed(2)}, t = (1.0 - fract(st)) * ${storey.toFixed(2)}, id = floor(st) + side * 17.0;
      float big = agF(vec2(al, y) * 0.16 + side), mid = agF(vec2(al * 0.9, y * 0.55) + 11.0);
      diffuseColor.rgb *= 0.86 + 0.26 * big; diffuseColor.rgb *= mix(vec3(1.025, 1.0, 0.965), vec3(0.985, 1.0, 1.02), snowNoise(vec2(al, y) * 0.09 + 5.0));
      diffuseColor.rgb *= 1.0 - 0.10 * smoothstep(0.55, 0.85, mid);
      ${more}
      float run = max(agRuns(al, t, 0.31, id, 0.16) * 0.7, max(agRuns(al, t, 0.13, id + 3.0, 0.20) * 0.9, agRuns(al + 0.07, t, 0.055, id + 9.0, 0.24)));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.65, 0.63), run * (0.15 + 0.6 * smoothstep(0.3, 0.7, big)));
      diffuseColor.rgb *= 1.0 - 0.13 * (1.0 - smoothstep(0.0, 0.32, t)) * (0.4 + 0.6 * mid); /* damp under the ledge */
      diffuseColor.rgb *= mix(vec3(0.70, 0.68, 0.63), vec3(1.0), smoothstep(0.0, 1.0, y + big * 0.8 - 0.25));
    }`);

/** White strip tiles of the south row: courses 0.36 m high whose joints have gone dark, unevenly. */
export const stripTiles = wallWear(3.3, /* glsl */ `
      { float c = y / 0.36, w = fwidth(c), e = abs(fract(c) - 0.5), j = smoothstep(0.5 - 0.045 - w, 0.5 - 0.02, e) * min(1.0, 0.09 / max(w, 0.02));
        diffuseColor.rgb *= 1.0 - (0.26 + 0.46 * agF(vec2(al * 0.7, floor(c + 0.5) * 3.7))) * j;
        diffuseColor.rgb *= 0.965 + 0.06 * snowHash(vec2(floor(c), floor(al / 1.1) + side)); }`);

/** Grey stone of the new block: slabs from different batches, cloudy, with pale veils where the joints were washed. */
export const veiledStone: Patch = (sh) => after(sh, `
    { bool lying = abs(vSnowN.y) > 0.5; ${AL} vec2 q = lying ? vSnowP.xz : vec2(al, vSnowP.y); vec2 s = q / vec2(1.2, 0.6); s.x += 0.5 * mod(floor(s.y), 2.0);
      float far = clamp(max(fwidth(s.x), fwidth(s.y)) * 1.3 - 0.35, 0.0, 1.0), h = snowHash(floor(s) + side);
      float cl = agF(q * vec2(1.1, 0.8) + h * 9.0), veil = smoothstep(0.50, 0.78, agF(q * vec2(0.55, 0.8) + 21.0)) * (0.45 + 0.55 * snowNoise(q * vec2(7.0, 4.0)));
      diffuseColor.rgb *= mix(0.90 + 0.20 * h, 1.0, far) * (0.74 + 0.50 * cl); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.52, 0.55), veil * 0.42);
      diffuseColor.rgb *= 0.88 + 0.22 * agF(q * 0.13 + 3.0);
      if (!lying) { float t = (1.0 - fract(vSnowP.y / 3.9)) * 3.9, id = floor(vSnowP.y / 3.9) + side * 13.0;
        diffuseColor.rgb *= 1.0 - 0.26 * max(agRuns(al, t, 0.4, id, 0.3), agRuns(al, t, 0.13, id + 5.0, 0.24)); diffuseColor.rgb *= mix(vec3(0.74, 0.72, 0.68), vec3(1.0), smoothstep(0.0, 0.8, vSnowP.y + cl * 0.5 - 0.15)); }
    }`);

const SLOPE = /* glsl */ `vec2 dn = normalize(vSnowN.xz + vec2(1e-4, 0.0)); float ac = dot(vSnowP.xz, vec2(-dn.y, dn.x)), down = dot(vSnowP.xz, dn);`;
/** Colour-coated steel sheet: chalky and faded in long strips, dust in the troughs, laps across the slope. */
export const fadedSheet: Patch = (sh) => after(sh, `
    if (vSnowN.y > 0.25) { ${SLOPE}
      float sheet = floor(ac / 0.95), h = snowHash(vec2(sheet, 4.0)), fade = agF(vec2(ac * 0.35, down * 0.16)), streak = agF(vec2(ac * 2.6, down * 0.22) + 5.0);
      float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * vec3(1.05, 1.06, 1.05) + 0.045, 0.10 + 0.30 * fade);
      diffuseColor.rgb *= (0.93 + 0.12 * h) * (0.82 + 0.34 * streak);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.185, 0.16), 0.38 * smoothstep(0.58, 0.86, agF(vec2(ac * 1.7, down * 0.5) + 17.0)));
      float lap = down / 5.6 + 0.03 * h, w = fwidth(down) / 5.6; diffuseColor.rgb *= 1.0 - 0.15 * (1.0 - smoothstep(0.004, 0.010 + w, abs(fract(lap) - 0.5)));
    } else diffuseColor.rgb *= 0.86 + 0.2 * snowNoise(vSnowP.xz * 1.3);`);
/** Old corrugated iron: pale zinc, whole sheets eaten by rust, more towards the ridge. */
export const rustySheet: Patch = (sh) => after(sh, `
    if (vSnowN.y > 0.25) { ${SLOPE}
      float c = ac / 0.88, sheet = floor(c), h = snowHash(vec2(sheet, dn.x > 0.0 || dn.y > 0.0 ? 1.0 : 2.0)), n = agF(vec2(ac * 1.1, down * 0.55) + sheet * 3.0), fine = agF(vec2(ac * 6.0, down * 1.6));
      float rust = smoothstep(0.46, 0.64, n * 0.65 + fine * 0.35 + (h - 0.55) * 0.42);
      float rib = 0.5 + 0.5 * sin(ac * 41.0), rw = 1.0 - smoothstep(0.5, 1.6, fwidth(ac * 41.0)); 
      vec3 zinc = vec3(0.54, 0.53, 0.50) * (0.80 + 0.34 * agF(vec2(ac * 2.0, down * 0.3) + 9.0)), iron = mix(vec3(0.33, 0.125, 0.055), vec3(0.20, 0.085, 0.05), fine);
      diffuseColor.rgb = mix(zinc, iron, rust) * mix(1.0, 0.74 + 0.40 * rib, rw);
      diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.01, 0.03 + fwidth(c), abs(fract(c) - 0.5) < 0.47 ? 1.0 : 0.0));
    }`);
/** Flat roofs: strips of black felt that have greyed, seams, ponds that dried out, newer patches. */
export const oldFelt: Patch = (sh) => after(sh, `
    if (vSnowN.y > 0.5) { vec2 q = vSnowP.xz; float s = q.y, w = fwidth(s), n = agF(q * 0.23), m = agF(q * 0.9 + 4.0), h = snowHash(vec2(floor(s), floor(q.x / 9.0 + 0.37 * floor(s))));
      diffuseColor.rgb *= (0.66 + 0.50 * n) * (0.94 + 0.08 * h);
      float po = agF(q * 0.17 + 40.0) + 0.08 * (m - 0.5), pond = smoothstep(0.60, 0.72, po); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.285, 0.25) * (0.6 + 0.6 * m), 0.24 * pond);
      diffuseColor.rgb *= 1.0 + 0.16 * smoothstep(0.03, 0.0, abs(po - 0.61)); /* the rim a puddle leaves */
      diffuseColor.rgb *= 1.0 - 0.16 * (1.0 - smoothstep(0.012, 0.03 + w, abs(fract(s) - 0.5)));
      /* chalk where water stood along the laps, and scuffs worn through to the pale backing */
      float lapn = agF(vec2(q.x * 0.55, floor(s + 0.5) * 5.3)), far = clamp(w * 1.6, 0.0, 1.0), chalk = smoothstep(0.50, 0.66, lapn) * (1.0 - smoothstep(0.03, 0.10 + w, abs(fract(s) - 0.5) - 0.05 * agF(q * 3.0))) * (0.5 + 0.5 * snowNoise(q * vec2(6.0, 11.0)));
      float scuff = smoothstep(0.66, 0.82, agF(q * vec2(0.62, 1.15) + 71.0) + 0.16 * (agF(q * 5.0) - 0.5)) * smoothstep(0.35, 0.7, snowNoise(q * 7.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.385), max(chalk * 0.17 * (1.0 - 0.5 * far), scuff * 0.24));
      vec2 pc = floor(q / vec2(3.1, 2.3)); if (snowHash(pc + 5.0) > 0.93) { vec2 f = abs(fract(q / vec2(3.1, 2.3)) - 0.5); if (max(f.x, f.y) < 0.34) diffuseColor.rgb = mix(diffuseColor.rgb, snowHash(pc) > 0.5 ? vec3(0.055) : vec3(0.36, 0.37, 0.38), 0.75); }
    }`);
/** Hand-made tiles that have lost their glaze: washed-out red, soot down the slope, grey lichen. */
export const oldTile: Patch = (sh) => after(sh, `
    { float n = agF(vSnowP.xz * 0.6 + vSnowP.y), f = agF(vSnowP.xz * vec2(5.0, 2.6) + vSnowP.y * 3.0), h = snowHash(floor(vec2(vSnowP.x * 2.94, vSnowP.y * 2.4 + vSnowP.z * 2.4)));
      diffuseColor.rgb *= (0.74 + 0.46 * h) * (0.72 + 0.56 * n); float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * vec3(1.06, 1.02, 0.98) + 0.012, 0.22 + 0.45 * smoothstep(0.45, 0.75, f));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.042, 0.038), 0.42 * smoothstep(0.50, 0.78, n * 0.55 + f * 0.45)); }`);
/** Old grey clay and brick: black where the rain stands, dusty in between. */
export const sooty: Patch = (sh) => after(sh, `
    { float n = agF(vSnowP.xz * 0.9 + vSnowP.y * 1.3), f = agF(vec2(vSnowP.x + vSnowP.z, vSnowP.y) * vec2(6.0, 3.0)); diffuseColor.rgb *= (0.60 + 0.80 * n) * (0.76 + 0.5 * f); }`);
/** Oil paint on timber after years of sun: chalky, dusty, dirt in the lower corners. */
export const fadedPaint: Patch = (sh) => after(sh, `
    { float al = vSnowP.x + vSnowP.z, n = agF(vec2(al, vSnowP.y) * 1.3), f = agF(vec2(al * 7.0, vSnowP.y * 1.6)), l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * vec3(1.03, 1.0, 0.96), 0.24 + 0.24 * n); diffuseColor.rgb *= (0.68 + 0.42 * n) * (0.88 + 0.22 * f); }`);
/** Old brick of the hall: uneven courses, soot under the eaves, damp and pale salts near the ground. */
export const oldBrick: Patch = (sh) => after(sh, `
    if (abs(vSnowN.y) < 0.5) { ${AL} float y = vSnowP.y, big = agF(vec2(al, y) * 0.33 + side), mid = agF(vec2(al, y) * 1.4 + 7.0), fine = agF(vec2(al * 5.0, y * 6.0));
      diffuseColor.rgb *= (0.66 + 0.62 * big) * (0.80 + 0.40 * mid) * (0.88 + 0.24 * fine); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(4.0, 5.7, y + mid * 0.8);
      float salt = smoothstep(0.52, 0.70, mid * 0.6 + fine * 0.4) * smoothstep(2.6, 1.7, y) * smoothstep(0.5, 1.2, y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.31, 0.28), 0.5 * salt);
      diffuseColor.rgb *= mix(vec3(0.52, 0.50, 0.46), vec3(1.0), smoothstep(0.3, 1.5, y + big - 0.4)); }`);
/** Glazed tiles: every tile fired a little differently, soot and moss in the valleys, dull runs, a few bare spots. */
export const agedGlaze: Patch = (sh) => after(sh, `
    { ${SLOPE} float n = agF(vSnowP.xz * 0.55 + vSnowP.y), fine = agF(vec2(ac * 4.0, down * 3.0)); vec2 tc = vec2(floor(ac * 4.0), floor(length(vec2(down, vSnowP.y)) * 3.0)); float far = clamp(fwidth(ac) * 9.0 - 0.4, 0.0, 1.0), h = snowHash(tc);
      diffuseColor.rgb *= mix(0.80 + 0.36 * h, 0.98, far); float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l), 0.10 + 0.22 * n); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.062, 0.050), 0.55 * smoothstep(0.50, 0.80, n * 0.6 + fine * 0.4));
      diffuseColor.rgb *= 0.84 + 0.26 * agF(vec2(ac * 2.0, down * 0.35)); }`);
/** The school's old yards and lanes: concrete cast in place, big bays with tarred joints, cracks, mended bays, damp stains, dust. */
const yard = (more: string, marks = 1, joints = 0.62): Patch => (sh) => {
  after(sh, `
    if (vSnowN.y > 0.5) { vec2 q = vSnowP.xz, b = q / vec2(6.2, 4.9); b.x += 0.31 * floor(b.y); vec2 e = 0.5 - abs(fract(b) - 0.5); e *= vec2(6.2, 4.9); float h = snowHash(floor(b)), h2 = snowHash(floor(b) + 19.0), px = max(fwidth(q.x), fwidth(q.y));
      float big = agF(q * 0.09), mid = agF(q * 0.42 + 6.0), fine = agF(q * 3.1);
      diffuseColor.rgb *= (0.90 + 0.17 * h) * (0.84 + 0.30 * big) * (0.90 + 0.20 * mid) * (0.95 + 0.10 * fine); diffuseColor.rgb *= mix(vec3(1.03, 1.0, 0.94), vec3(0.96, 1.0, 1.05), h2);
      if (h2 > 0.90) diffuseColor.rgb *= 0.80; /* a bay cast anew */
      float wob = (snowNoise(q * 1.3) - 0.5) * 0.06, j = min(e.x, e.y) + wob, gap = 0.018 + 0.05 * smoothstep(0.5, 0.8, snowNoise(q * 0.31 + 3.0)); diffuseColor.rgb *= 1.0 - ${joints.toFixed(2)} * (1.0 - smoothstep(gap, gap + 0.02 + px, j)) * min(1.0, 0.06 / max(px, 0.02));
      float cr = abs(agF(q * 0.21 + (vec2(snowNoise(q * 1.7), snowNoise(q * 1.7 + 8.0)) - 0.5) * 0.10 + h * 40.0) - 0.5), crack = (1.0 - smoothstep(0.0008, 0.0022 + px * 0.10, cr)) * smoothstep(0.45, 0.62, snowNoise(q * 0.12 + 27.0)) * min(1.0, 0.04 / max(px, 0.02)); diffuseColor.rgb *= 1.0 - ${(0.6 * marks).toFixed(2)} * crack;
      float st = agF(q * vec2(0.20, 0.34) + 61.0) + 0.10 * (fine - 0.5), stain = smoothstep(0.69, 0.71, st); diffuseColor.rgb *= 1.0 - ${(0.34 * marks).toFixed(2)} * stain * (0.7 + 0.3 * mid);
      diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.55, 0.75, agF(q * 0.7 + 90.0));
      ${more}
    }`);
};
export const castYard = yard('');
/** The forecourt inside the west gate (drone film 2025): the joints hardly show, but it is mottled all over, with grey cloudy patches where the reddish top has worn off. */
export const castFore = yard(/* glsl */ `
      { float w1 = agF(q * 0.16 + 33.0) * 0.6 + agF(q * 0.55 + 9.0) * 0.4, l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.97, 0.92) * l, 0.75 * smoothstep(0.50, 0.66, w1)); diffuseColor.rgb *= 1.0 - 0.34 * smoothstep(0.60, 0.72, agF(q * vec2(0.21, 0.27) + 71.0)); diffuseColor.rgb *= 1.0 + 0.16 * smoothstep(0.58, 0.74, agF(q * 0.33 + 50.0)); }`, 0.5, 0.2);
/** Ground between the houses of the town: the same bays, without the sharp cracks and stains, which would repeat over square kilometres. */
export const townYard = yard('', 0);
/** The lane by 花戏楼: the strip over the drain was cast later, paler and straighter than the rest; wet runs come out from the wall side. */
export const castLane = yard(/* glsl */ `
      { float off = abs(q.y + 66.9 + 0.10 * (snowNoise(vec2(q.x * 1.9, 1.0)) - 0.5)), band = 1.0 - smoothstep(0.62, 0.66 + px, off); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.585, 0.54) * (0.86 + 0.22 * agF(q * vec2(0.5, 2.0))), 0.42 * band);
        float wet = smoothstep(0.60, 0.63, agF(vec2(q.x * 0.24, q.y * 0.5) + 13.0) + 0.12 * smoothstep(-68.0, -64.0, q.y)); diffuseColor.rgb *= 1.0 - 0.30 * wet; }`);
/** Cement, stone trims: blotches and dark runs, no storeys known. */
export const plainWear = wallWear(3.6);

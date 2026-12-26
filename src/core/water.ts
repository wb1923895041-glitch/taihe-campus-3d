import * as THREE from 'three';

/* Water of the lake and of the fountain, worked out per pixel while the campus is relit:
   ripples in several sizes, the planar mirror of the banks, a murky body one can look into near the stones, sun glitter. */
export const waterUniforms: Record<string, THREE.IUniform> = {
  tMirror: { value: null }, mirrorM: { value: new THREE.Matrix4() }, mirrorGain: { value: 1.25 },
  /** metres to the shore over the lake's box, 0…10 m */
  tShore: { value: null },
  fountainAt: { value: new THREE.Vector2(-9, -27) }, jetsOn: { value: 1 },
  /** 0…1, how hard it rains on the lake */
  rain: { value: 0 },
  /** 0…1, how wet the paving is; it stays wet for a while after the rain */
  soaked: { value: 0 },
  /** fog: how much of the light each metre takes near the ground, and its colour */
  mist: { value: 0 }, fogC: { value: new THREE.Color(0.6, 0.65, 0.7) },
};
/** Fog lies low: what is left of the view through it from the eye to `dist` metres along `up` (the sine of the way's slope). */
export const MIST_GLSL = /* glsl */ `
  uniform float mist; uniform vec3 fogC;
  float misty(float eyeY, float up, float dist){ float h = 45.0, k = up * dist / h; return 1.0 - exp(-mist * exp(-max(eyeY, 0.0) / h) * dist * (abs(k) < 0.01 ? 1.0 : (1.0 - exp(-max(k, -6.0))) / max(k, -6.0))); }`;
export const WATER_GLSL = /* glsl */ `
  uniform sampler2D tMirror; uniform mat4 mirrorM; uniform float mirrorGain, jetsOn, rain, soaked; uniform vec2 fountainAt;
  vec3 slope1(vec2 p){ float c = vn(p); return vec3(vn(p + vec2(0.25, 0.0)) - c, vn(p + vec2(0.0, 0.25)) - c, c); }
  /** Slopes of the surface (xy): fourteen trains of waves from 2.6 m down to 5 cm, each running at the speed water gives its length, stirred by puffs of wind that
      wander over the pond. Trains too fine for a picture point are left out and add to z instead, the roughness that blurs what is mirrored. */
  vec3 ripples(vec2 p, float dist, vec3 ray){
    vec2 far1 = ray.xz / max(-ray.y, 0.03); float px = dist * 0.0011, puff = smoothstep(0.34, 0.74, vn(p * 0.085 + time * vec2(0.030, 0.014)) * 0.7 + vn(p * 0.31 - time * vec2(0.022, 0.035)) * 0.3);
    p += (vec2(vn(p * 0.23), vn(p * 0.23 + 17.0)) - 0.5) * 1.6; vec2 s = vec2(0.0); float rest = 0.0, k = 2.42, a = 0.62;
    for (int i = 0; i < 14; i++) {
      a += i % 2 == 0 ? 0.83 : -1.31; vec2 d = vec2(cos(a), sin(a)); float along = dot(d, far1), seen = 1.0 - smoothstep(0.9, 2.6, k * px * sqrt(1.0 + along * along)), h = i < 4 ? 0.0022 : mix(0.0032, 0.0105, puff);
      s += d * cos(dot(d, p) * k + time * sqrt(9.81 * k) * 0.8 + float(i) * 2.1) * h * seen; rest += h * h * (1.0 - seen * seen); k *= 1.36; }
    return vec3(s, sqrt(rest * 0.5));
  }
  /** rings of raindrops: in every cell one drop at a time, its ring running out and dying away */
  vec2 drops(vec2 p, float dist){
    vec2 s = vec2(0.0); float fade = 1.0 - smoothstep(9.0, 30.0, dist); if (fade <= 0.0) return s;
    for (int l = 0; l < 3; l++) { vec2 q = p * (1.5 + float(l) * 0.55) + float(l) * 7.3, id = floor(q); float r0 = h2(id + 0.7), t = time * 1.25 + r0, n = floor(t), a = fract(t);
      vec2 d = fract(q) - 0.5 - (vec2(h2(id + n * 1.3), h2(id * 1.7 + n * 2.1)) - 0.5) * 0.44; float r = length(d), w = r - a * 0.34; s += d / max(r, 0.02) * sin(w * 62.0) * exp(-w * w * 900.0) * (1.0 - a) * (1.0 - a); }
    return s * 0.55 * fade; }
  float caustic(vec2 p){ float a = vn(p * 2.1 + time * 0.35), b = vn(p * 2.3 - time * 0.31 + 7.0); return pow(1.0 - abs(a - b), 14.0); }
  /** what stands behind the water, upside down: where the ray thrown back by the ripple comes out, some metres on. Sharp at the foot of a wall, drawn out up and down by the ripples the further it is from there */
  vec3 mirrored(vec3 w, vec3 s, vec3 rr, float dist, float off){
    float far = mix(1.0, 24.0, smoothstep(0.0, 9.0, off)); vec4 q = mirrorM * vec4(w + rr * far, 1.0), e = mirrorM * vec4(w + (rr + vec3(0.0, 0.010 + s.z * 3.4, 0.0)) * far, 1.0);
    vec2 u = q.xy / q.w, draw = e.xy / e.w - u; float j = ign(gl_FragCoord.xy + 31.0); vec4 m = vec4(0.0); float wsum = 0.0;
    for (int i = 0; i < 8; i++) { float t = (float(i) + j) / 4.0 - 1.0, k = exp(-2.2 * t * t); m += texture2D(tMirror, clamp(u + draw * t, 0.002, 0.998)) * k; wsum += k; } m /= wsum;
    float solid = smoothstep(0.03, 0.22, m.a); vec3 c = m.rgb * mirrorGain; if (solid < 1.0) c = mix(min(skyAt(rr), vec3(1.15)), c, solid); return c; }
  vec3 pond3(vec3 w, vec3 ray, float dist, float sh, vec3 pic, float picK, vec3 amb){
    float off = texture2D(tFine, vUv).g * 10.0;
    vec3 rip = ripples(w.xz, dist, ray); vec2 s = rip.xy * mix(0.55, 1.0, smoothstep(0.0, 1.2, off)); if (rain > 0.01) { s += drops(w.xz, dist) * rain; rip.z += 0.02 * rain * smoothstep(6.0, 26.0, dist); } vec3 n = normalize(vec3(-s.x, 1.0, -s.y)), rr = reflect(ray, n); rr.y = max(abs(rr.y), 0.01);
    float cosv = max(dot(-ray, n), 0.0), fr = 0.022 + 0.978 * pow(1.0 - cosv, 5.0); fr = min(fr, 0.90);
    vec3 t = refract(ray, n, 0.752); t.y = min(t.y, -0.12); float deep = min(0.22 + off * 0.55, 1.7), way = deep / -t.y; vec2 b = w.xz + t.xz / -t.y * deep;
    // bed: silt, pebbles near the wall, algae
    float g = vn(b * 1.3), g2 = vn(b * 5.2), g3 = vn(b * 17.0); vec3 bed = mix(vec3(0.115, 0.095, 0.058), vec3(0.20, 0.175, 0.12), g2 * 0.6 + g3 * 0.4); bed = mix(bed, vec3(0.050, 0.075, 0.026), smoothstep(0.45, 0.75, g)); bed *= 0.75 + 0.5 * g3;
    vec3 down = amb * 0.8 + sunC * sh * (0.55 + 0.9 * caustic(b * 1.2) * exp(-deep * 1.2)), T = exp(-way * vec3(2.3, 1.55, 2.5) * 0.9);
    float silt = 0.8 + 0.4 * vn(w.xz * 0.12 + time * 0.01); vec3 body = mix(vec3(0.052, 0.062, 0.036), vec3(0.098, 0.126, 0.068), smoothstep(0.12, 0.60, cosv)) * silt * (1.0 + clamp(dot(s, dir.xz * 5.0 - normalize(ray.xz) * 3.0), -0.45, 0.6)) * (amb + sunC * mix(0.10, 0.42, sh)); body = mix(body, pic * (amb + sunC * mix(0.12, 0.6, sh)), smoothstep(30.0, 95.0, dist) * picK * 0.75);
    vec3 c = mix(body, bed * down * vec3(0.72, 0.80, 0.60), T) * (1.0 - fr);
    // willow leaves and dust drift into the quiet corners
    float px = dist * 0.0011; if (px < 0.03 && off < 3.2) { vec2 f = w.xz * 9.0 + s * 3.0 + vec2(time * 0.015, 0.0), id = floor(f); float r1 = h2(id + 3.3), r2 = h2(id * 1.7 + 9.1), drift = smoothstep(0.45, 0.8, vn(w.xz * 0.45 + 11.0)) * smoothstep(3.2, 0.2, off); if (r1 < drift * 0.22) { float a = r2 * 6.28; vec2 d = fract(f) - 0.5; d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; float e = 1.0 - length(d * vec2(2.4, 9.0)); float k = smoothstep(0.0, 0.25 + px * 14.0, e) * (1.0 - smoothstep(0.015, 0.03, px)); c = mix(c, mix(vec3(0.26, 0.30, 0.08), vec3(0.42, 0.34, 0.10), r2) * (amb + sunC * sh * 0.8), k); fr *= 1.0 - k; } }
    c += mirrored(w, vec3(s, rip.z), rr, dist, off) * fr;
    // glitter: many small facets, each looking for the sun
    vec2 s2 = s + slope1(w.xz * 23.0 + time * 1.7).xy * 0.10 * (1.0 - smoothstep(0.01, 0.05, px)); vec3 r2 = reflect(ray, normalize(vec3(-s2.x, 1.0, -s2.y))); float gl = max(dot(r2, dir), 0.0); c += sunC * sh * (pow(gl, 1400.0) * 9.0 + pow(gl, 160.0) * 0.22);
    // a thin bright line where the water climbs the stones
    float lip = smoothstep(0.10, 0.02, off + 0.03 * vn(w.xz * 6.0 + time * 0.4)); c = mix(c, c * 1.5 + 0.02 * amb, lip * (1.0 - smoothstep(0.02, 0.08, px)));
    return c;
  }
  /** the fountain's pool: small tiles under clear water, rings running out from where the arcs come down */
  vec3 basin3(vec3 w, vec3 ray, float dist, float sh, vec3 amb){
    vec2 p = w.xz - fountainAt; float r = length(p), a = atan(p.y, p.x), px = dist * 0.0011; vec2 er = p / r; float boil = exp(-pow((r - 5.0) / 0.85, 2.0)) + 0.9 * exp(-pow((r - 3.6) / 0.35, 2.0)); boil *= jetsOn; float ringK = r > 5.9 ? 0.55 : 1.0;
    float far1 = 1.0 - smoothstep(0.03, 0.16, px), wave = cos((r - 5.0) * 15.0 - time * 7.0 + 1.6 * sin(a * 10.0)) * exp(-abs(r - 5.0) * 0.5) * 0.055 * far1; vec2 s = er * wave * jetsOn * ringK + ripples(w.xz * 1.6 + 40.0, dist * 1.6, ray).xy * (0.8 + 1.0 * jetsOn);
    s += slope1(w.xz * 7.0 + time * vec2(1.9, -1.3)).xy * 0.35 * boil * far1; vec3 n = normalize(vec3(-s.x, 1.0, -s.y)), rr = reflect(ray, n); rr.y = max(abs(rr.y), 0.01); float cosv = max(dot(-ray, n), 0.0), fr = 0.022 + 0.978 * pow(1.0 - cosv, 5.0);
    vec3 t = refract(ray, n, 0.752); t.y = min(t.y, -0.2); float deep = 0.40, way = deep / -t.y; vec2 b = p + t.xz / -t.y * deep; if (length(b) > 8.8) b *= 8.8 / length(b);
    vec2 tl = b * 9.0, id = floor(tl), f = abs(fract(tl) - 0.5); float line = 1.0 - smoothstep(0.42, 0.47, max(f.x, f.y)), lf = 1.0 - smoothstep(0.02, 0.07, px); float v = h2(id); vec3 tile = mix(vec3(0.066, 0.104, 0.094), vec3(0.108, 0.150, 0.130), mix(0.5, v, lf)); float rb = length(b); tile = mix(tile, vec3(0.035, 0.075, 0.12), step(0.0, 0.16 - abs(rb - 7.7)) * 0.85); tile *= mix(0.92, mix(0.62, 1.0, line), lf);
    vec3 c = tile * (amb * 0.85 + sunC * sh * (0.62 + 0.75 * caustic(b * 1.7))) * exp(-way * vec3(0.50, 0.20, 0.27)) * (1.0 - fr);
    for (int i = 0; i < 1; i++) { float k = (floor(a / 0.6283) + 0.5) * 0.6283; vec2 l = vec2(cos(k), sin(k)) * 7.7; c += lamps * vec3(1.0, 0.92, 0.72) * 0.55 * exp(-dot(b - l, b - l) * 1.6); }
    // reflection: the sky, the stone in the middle and whatever the picture shows there
    vec3 sky = min(skyAt(rr), vec3(1.15)); float bb = dot(p, rr.xz), cc = r * r - 4.0, h = -1.0, disc = bb * bb - dot(rr.xz, rr.xz) * cc; if (disc > 0.0 && bb < 0.0) h = 0.45 + rr.y * (-bb - sqrt(disc)) / dot(rr.xz, rr.xz);
    vec3 stone = vec3(0.36, 0.33, 0.29) * (amb + sunC * 0.35); sky = mix(sky, stone, step(0.0, h) * smoothstep(2.0, 1.85, h) * 0.8); vec3 trees = vec3(0.05, 0.085, 0.03) * (skyC + sunC * 0.4); sky = mix(trees, sky, smoothstep(0.10, 0.26, rr.y + 0.10 * vn(rr.xz * 14.0)));
    c += sky * fr; vec3 r2 = reflect(ray, normalize(vec3(-s.x * 1.2, 1.0, -s.y * 1.2))); c += sunC * sh * pow(max(dot(r2, dir), 0.0), 500.0) * 4.0;
    float fo = vn(p * 4.3 + time * vec2(0.5, 0.3)) * 0.34 + vn(p * 12.0 - time * vec2(0.9, 1.1)) * 0.36 + vn(p * 31.0 + time * vec2(1.6, -1.2)) * 0.30, foam = smoothstep(0.52 - 0.13 * boil, 0.90 - 0.10 * boil, fo) * clamp(boil * 1.1 + 0.04 * jetsOn, 0.0, 1.0); c = mix(c, vec3(0.80, 0.84, 0.86) * (amb + sunC * sh * 0.75), foam * 0.50); return c;
  }`;

/* The country round the town. Beyond the ring road the ground was the town's concrete for kilometres on end; from the air it read as one
   grey slab. Now it is the plain of northern Anhui: wheat in long strips inside square blocks of lanes and poplars, a village here and there
   among its trees. Worked out in the shader from where the ground lies, so nothing repeats and nothing is downloaded. */
type Patch = (sh: any) => void;
const FARM = /* glsl */ `
      { vec2 q = vSnowP.xz; float px = max(fwidth(q.x), fwidth(q.y));
        /* how far outside the ring road: inside it the town's concrete stays */
        vec2 o = abs(q - vec2(-80.0, -50.0)) - vec2(1110.0, 1010.0);
        float beyond = length(max(o, 0.0)) + min(max(o.x, o.y), 0.0) - 300.0 + (snowNoise(q * 0.008) - 0.5) * 80.0, farm = smoothstep(0.0, 40.0, beyond);
        if (farm > 0.0) {
          /* the plain round 太和: square blocks between lanes, each sown in long strips, some one way and some the other */
          vec2 bi = floor(q / 640.0), bp = q - bi * 640.0; float hb = snowHash(bi + 5.3);
          vec2 p = hb > 0.5 ? bp.yx : bp; float sw = 34.0 + 30.0 * snowHash(bi + 8.1), si = floor(p.x / sw), cut = 640.0 / (1.0 + floor(3.0 * snowHash(vec2(si, 2.0) + bi)));
          vec2 id = vec2(si, floor(p.y / cut)) + bi * 37.0; float h = snowHash(id), h2 = snowHash(id + 23.0);
          vec2 e2 = vec2(min(fract(p.x / sw) * sw, sw - fract(p.x / sw) * sw), min(fract(p.y / cut) * cut, cut - fract(p.y / cut) * cut));
          vec3 crop = vec3(0.34, 0.45, 0.19) * (0.86 + 0.24 * h2);
          if (h > 0.70) crop = vec3(0.42, 0.52, 0.22) * (0.9 + 0.15 * h2); if (h > 0.86) crop = vec3(0.62, 0.56, 0.33); if (h > 0.94) crop = vec3(0.47, 0.40, 0.31);
          crop *= 0.92 + 0.16 * snowNoise(q * vec2(0.05, 0.02) + h * 40.0);
          float rows = 0.5 + 0.5 * sin(p.x * 9.0), near = clamp(1.6 - px * 6.0, 0.0, 1.0); crop *= 1.0 - 0.08 * rows * near;
          float ridge = 1.0 - smoothstep(0.5, 0.9 + 1.5 * px, min(e2.x, e2.y)); crop = mix(crop, vec3(0.48, 0.43, 0.34), 0.55 * ridge);
          /* a dirt lane on two sides of every block, poplars along it */
          vec2 eb = min(bp, 640.0 - bp); float eg = min(eb.x, eb.y);
          float lane = 1.0 - smoothstep(2.5, 3.0 + 1.5 * px, abs(eg - 6.0)); float trees = (1.0 - smoothstep(4.0, 5.0 + 1.5 * px, abs(eg - 13.0))) * smoothstep(0.30, 0.55, snowNoise(q * 0.18 + 3.0));
          crop = mix(crop, vec3(0.15, 0.22, 0.09) * (0.8 + 0.4 * snowNoise(q * 0.6)), trees * 0.9); crop = mix(crop, vec3(0.58, 0.54, 0.47), lane);
          /* villages: roofs of grey tile and red brick among dense trees */
          float vil = smoothstep(0.76, 0.80, snowNoise(q * 0.004 + 4.0) * 0.75 + snowNoise(q * 0.018) * 0.25);
          if (vil > 0.0) { vec3 v = vec3(0.14, 0.21, 0.09) * (0.75 + 0.5 * snowNoise(q * 0.25)); vec2 c = floor(q / 17.0), f = abs(fract(q / 17.0) * 17.0 - 8.5 - (vec2(snowHash(c + 3.0), snowHash(c + 9.0)) - 0.5) * 4.0); float r = snowHash(c + 31.0);
            vec3 roof = r < 0.35 ? vec3(0.44, 0.44, 0.45) : r < 0.55 ? vec3(0.52, 0.34, 0.27) : vec3(0.62, 0.62, 0.60);
            float house = step(0.35, snowHash(c + 7.0)) * (1.0 - smoothstep(4.0, 4.5 + px, f.x)) * (1.0 - smoothstep(6.0, 6.5 + px, f.y));
            v = mix(mix(v, vec3(0.40, 0.37, 0.32), 0.5 * (1.0 - smoothstep(6.5, 7.5, max(f.x, f.y))) * step(0.35, snowHash(c + 7.0))), roof, house); crop = mix(crop, v, vil); }
          crop *= 0.88 + 0.24 * snowNoise(q * 0.0016 + 2.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, pow(crop, vec3(2.2)), farm);
        }
      }
`;
/** after the town's concrete has been laid and before the snow falls on it */
export const farmland: Patch = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('float snowAmt = snowCover();', FARM + '\n        float snowAmt = snowCover();');
};

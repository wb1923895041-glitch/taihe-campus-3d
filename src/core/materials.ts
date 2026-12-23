import * as THREE from 'three';

/**
 * Shared uniforms every campus material reads, so time of day and season change
 * the whole scene in one place.
 */
export const globalUniforms = {
  uSnow: { value: 0 },      // 0..1 snow cover on upward-facing surfaces
  uNight: { value: 0 },     // 0..1 how dark it is (drives lit windows, lamps)
  uTime: { value: 0 },
};

const SNOW_VERT_DECL = /* glsl */ `
varying vec3 vSnowN;
varying vec3 vSnowP;
`;
const SNOW_VERT_BODY = /* glsl */ `
#ifdef USE_INSTANCING
  mat4 snowM = modelMatrix * instanceMatrix;
#else
  mat4 snowM = modelMatrix;
#endif
  vSnowP = (snowM * vec4(transformed, 1.0)).xyz;
  vSnowN = normalize(mat3(snowM) * objectNormal);
`;
const SNOW_FRAG_DECL = /* glsl */ `
uniform float uSnow;
uniform float uSnowMask;
varying vec3 vSnowN;
varying vec3 vSnowP;
float snowHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snowNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(snowHash(i), snowHash(i+vec2(1,0)), f.x), mix(snowHash(i+vec2(0,1)), snowHash(i+vec2(1,1)), f.x), f.y);
}
float snowCover(){
  float n = snowNoise(vSnowP.xz * 0.9) * 0.6 + snowNoise(vSnowP.xz * 4.0) * 0.4;
  float up = vSnowN.y + (n - 0.5) * 0.45;
  return smoothstep(0.35, 0.75, up) * uSnow * uSnowMask;
}
`;

/** Inject snow accumulation into a standard/physical material. */
export function withSnow<T extends THREE.Material>(mat: T, mask = 1): T {
  const m = mat as any;
  m.userData.snowMask = { value: mask };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader: any, r: any) => {
    prev?.call(m, shader, r);
    shader.uniforms.uSnow = globalUniforms.uSnow;
    shader.uniforms.uSnowMask = m.userData.snowMask;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + SNOW_VERT_DECL)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + SNOW_VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SNOW_FRAG_DECL)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float snowAmt = snowCover();
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99), snowAmt);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.62, snowAmt);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.0, snowAmt);`,
      );
  };
  const prevKey = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|snow';
  return mat;
}

/** Windows lit at night: emissive intensity follows uNight with a per-material scale. */
export function withNightEmissive<T extends THREE.MeshStandardMaterial>(mat: T, strength = 1): T {
  const m = mat as any;
  m.userData.nightStrength = strength;
  nightMaterials.push(m);
  return mat;
}
export const nightMaterials: THREE.MeshStandardMaterial[] = [];

export function std(p: THREE.MeshStandardMaterialParameters & { snow?: number } = {}) {
  const { snow = 1, ...rest } = p;
  return withSnow(new THREE.MeshStandardMaterial(rest), snow);
}

export function phys(p: THREE.MeshPhysicalMaterialParameters & { snow?: number } = {}) {
  const { snow = 1, ...rest } = p;
  return withSnow(new THREE.MeshPhysicalMaterial(rest), snow);
}

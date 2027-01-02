/* Soil, grass, grit, concrete, tar and paving stones as they look at one's feet, out in the county: eight scanned or laid pictures (scripts/ground/pack.py)
   that say how much lighter or darker than its mean a spot is. They only come after the campus is on the screen, and from afar their smaller copies are
   plain grey, so the ground keeps its colours and nothing glitters. */
import * as THREE from 'three';

const N = 1024, LAYERS = 8;
export const NEAR = { soil: 0, grass: 1, grit: 2, cast: 3, tar: 4, grey: 5, brick: 6, blind: 7 } as const;
/** metres the picture of a layer covers; whole parts of 24, see GROUND */
export const COVERS = [2, 2, 3, 4, 4, 2.4, 1.6, 1.2];
export const nearUniforms = { tNear: { value: null as THREE.Texture | null }, /** 0…1, as they come in */ uNearIn: { value: 0 } };

export const NEAR_GLSL = /* glsl */ `
uniform highp sampler2DArray tNear; uniform float uNearIn;
/** the place on the ground, counted from a corner near the eye: far from the school a number of metres is too coarse for a grain of sand */
vec2 gNear = vec2(0.0);
vec3 nearBy(float k, vec2 g, vec2 dx, vec2 dy, float a, float b){ // twice, the second turned and wider, or one saw the same stone every few steps
  vec3 p = textureGrad(tNear, vec3(g / a, k), dx / a, dy / a).rgb * 2.0, q = textureGrad(tNear, vec3(g.y / b + 0.37, 0.61 - g.x / b, k), vec2(dx.y, -dx.x) / b, vec2(dy.y, -dy.x) / b).rgb * 2.0; return mix(vec3(1.0), p * mix(vec3(1.0), q, 0.6), uNearIn); }
`;

export class NearPictures {
  private rt: THREE.WebGLArrayRenderTarget | null = null; private from: THREE.Texture | null = null; private next = 0; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private scene = new THREE.Scene(); private mat: THREE.ShaderMaterial | null = null; changed = false;
  constructor() { const t = new THREE.DataArrayTexture(new Uint8Array(4 * LAYERS).fill(127), 1, 1, LAYERS); t.needsUpdate = true; nearUniforms.tNear.value = t; }
  async load(url: string) {
    const b = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = new THREE.Texture(b as any); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.flipY = false; t.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({ uniforms: { t: { value: t }, k: { value: 0 } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D t; uniform int k; void main(){ gl_FragColor = vec4(texelFetch(t, ivec2(gl_FragCoord.xy) + ivec2(k % 2, k / 2) * ${N}, 0).rgb, 1.0); }`, depthTest: false, depthWrite: false, toneMapped: false });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q); this.from = t;
    this.rt = new THREE.WebGLArrayRenderTarget(N, N, LAYERS, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace, anisotropy: 8, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  }
  /** one picture at a time goes over to the card, so nobody feels it */
  update(gl: THREE.WebGLRenderer, all = false) {
    const u = nearUniforms.uNearIn; if (!this.rt) return; if (!this.from) { if (u.value < 1) { u.value = all ? 1 : Math.min(1, u.value + 0.04); this.changed = true; } return; }
    const was = gl.getRenderTarget(), auto = gl.autoClear, shadows = gl.shadowMap.autoUpdate; gl.autoClear = false; gl.shadowMap.autoUpdate = false;
    do { this.rt.texture.mipmapsAutoUpdate = this.next === LAYERS - 1; this.mat!.uniforms.k.value = this.next; gl.setRenderTarget(this.rt, this.next); gl.render(this.scene, this.cam); } while (++this.next < LAYERS && all);
    gl.setRenderTarget(was); gl.autoClear = auto; gl.shadowMap.autoUpdate = shadows;
    if (this.next === LAYERS) { nearUniforms.tNear.value = this.rt.texture; (this.from.image as ImageBitmap).close(); this.from.dispose(); this.mat!.dispose(); this.from = null; if (all) u.value = 1; this.changed = true; }
  }
}

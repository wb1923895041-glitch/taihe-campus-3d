import * as THREE from 'three';
import { cut } from './lite';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { BOUNCE_GLSL } from './bounce';
import { ROOM_FILM, roomView } from './roomlight';
import { LAMP_GLSL, lampUniforms } from './lamplight';
import { MIST_GLSL, waterUniforms } from './water';
import { type DepthRenderPass, type PhotoPass, SHARP_GLSL, sharpArea } from './photoproject';

/* Everything that moves (people, falling water) is drawn over the finished, settled picture with its own edge smoothing,
   in the same light and through the same film curve as the relit campus.

   People indoors carry their light with them (it was looked up where they stand, see Kit.sample): the shader of a figure takes per
   person a colour `glow` (rgb), the way it comes from `way` (world space, not normalised) and a flag, and uses
     amb = glowOn(glow, way, n)     light on a surface facing n, in place of sky and bounced light; the sun (sunC, sunny3) stays as outdoors
     roomFinish(lit)                in place of finish(lit, w): the indoor film at the exposure the eye has settled on */

/** light arriving at a spot, and the way from light to screen colour; shared by all live materials */
export const LIVE_LIGHT = /* glsl */ `
  precision highp float; precision highp sampler2DShadow;
  uniform sampler2D tDepth, tWide; uniform sampler2DShadow tNear; uniform mat4 nearM, wideM, pinv; uniform vec3 eye, dir, sunC, skyC, horizon; uniform float lamps, nearOn, winter, cinema, wet; uniform vec2 res; uniform float time;
  ${BOUNCE_GLSL} ${LAMP_GLSL} ${MIST_GLSL} ${SHARP_GLSL}
  float hidden(float soft){ // is this bit behind the campus?
    float d = texture2D(tDepth, gl_FragCoord.xy / res).r; vec4 a = pinv * vec4(0.0, 0.0, d * 2.0 - 1.0, 1.0), b = pinv * vec4(0.0, 0.0, gl_FragCoord.z * 2.0 - 1.0, 1.0);
    vec4 o = pinv * vec4(0.0, 0.0, -1.0, 1.0); float z = b.z / b.w; /* far out the depth is told in steps of half a metre and more: the ring road, a hand above the ground, came and went in black dashes */
    return smoothstep(0.0, soft, z - a.z / a.w + 0.012 + z * z * 4e-7 / max(-o.z / o.w, 0.05)); }
  float sunny3(vec3 w, vec3 n){
    vec4 a = nearM * vec4(w + dir * 0.05 + n * 0.03, 1.0), b = wideM * vec4(w + dir * 0.6 + n * 0.1, 1.0); float lit = 0.0;
    for (int i = 0; i < 4; i++) lit += textureLod(tNear, vec3(a.xy + (vec2(float(i % 2), float(i / 2)) - 0.5) / 2600.0, a.z), 0.0) * 0.25;
    vec2 e = abs(a.xy - 0.5); vec2 f = abs(b.xy - 0.5); float wide = mix(b.z - 0.0002 <= textureLod(tWide, b.xy, 0.0).r ? 1.0 : 0.0, 1.0, smoothstep(0.46, 0.5, max(f.x, f.y))); /* the wide map ends some 1400 m out: open sun beyond it, not stripes */ return mix(wide, lit, nearOn * (1.0 - smoothstep(0.44, 0.49, max(e.x, e.y))) * sharpAt(w.xz)); }
  vec3 film(vec3 lit){
    { vec4 v = pinv * vec4(gl_FragCoord.xy / res * 2.0 - 1.0, gl_FragCoord.z * 2.0 - 1.0, 1.0); vec3 q = v.xyz / v.w; float dist = length(q);
      if (dist > 200.0) { /* the same haze as over the campus (photoproject.ts): without it the ring road lay black on the pale plain */ float y = max(eye.y + dot(viewMatrix[1].xyz, q), 0.0), high = smoothstep(30.0, 130.0, eye.y), thin = max(eye.y - y, 1.0) / 1400.0; thin = mix(1.0, (exp(-y / 1400.0) - exp(-eye.y / 1400.0)) / thin, smoothstep(150.0, 600.0, eye.y)) * mix(1.0, 0.5, smoothstep(200.0, 1000.0, eye.y));
        lit = mix(lit, horizon, smoothstep(200.0, 320.0, dist) * (1.0 - exp(-max(thin, 0.0) * (max(dist - mix(260.0, 110.0, winter), 0.0) * mix(0.00042 * (1.0 - 0.4 * high), 0.0011, winter) + (dist - 60.0) * 0.00065 * (1.0 - 0.85 * high) * (1.0 - winter)))) * 0.85); } }
    if (mist > 0.0) { vec4 v = pinv * vec4(gl_FragCoord.xy / res * 2.0 - 1.0, gl_FragCoord.z * 2.0 - 1.0, 1.0); lit = mix(lit, fogC, misty(eye.y, 0.0, length(v.xyz / v.w))); }
    lit = max(lit, 0.0); vec3 hi = max(lit - 0.55, 0.0); lit = min(lit, 0.55) + 0.45 * (1.0 - exp(-hi / 0.45)); lit = pow(lit, vec3(1.0 / 2.2));
    float luma = dot(lit, vec3(0.2126, 0.7152, 0.0722));
    lit = mix(vec3(luma), lit, mix(1.0, 0.94, clamp(lamps, 0.0, 1.0)));
    if (cinema > 0.01) { vec3 coolSh = lit * vec3(0.92, 0.97, 1.05), warmHi = lit * vec3(1.04, 1.00, 0.95); lit = mix(lit, mix(coolSh, warmHi, smoothstep(0.18, 0.78, luma)), cinema * 0.55); }
    return clamp(mix(lit, lit * lit * (3.0 - 2.0 * lit), 0.14 + cinema * 0.12), 0.0, 1.0); }
  uniform float roomE, roomX; // brightness of the room light at this hour, exposure of the rooms
  ${ROOM_FILM}
  vec3 glowOn(vec3 glow, vec3 way, vec3 n){ return glow * 1.5 * max(1.0 + 1.1 * dot(way, n), 0.42); } // softer than on walls: a face also gets light back from desks, paper and the people around
  vec3 roomFinish(vec3 lit){ return roomFilm(lit * roomE, roomX, gl_FragCoord.xy / res - 0.5); }
  // kept until the figures in people.ts carry their own light
  bool inside(vec3 w){ return false; } vec3 roomGlow(vec3 w, vec3 n){ return vec3(0.0); } vec3 roomSun(vec3 w){ return vec3(0.0); } vec3 finish(vec3 lit, vec3 w){ return film(lit); }`;

export class LivePass extends Pass {
  readonly scene = new THREE.Scene();
  /** shadow casters only: seen by the sun, never by the visitor */
  readonly casters: THREE.Object3D[] = [];
  readonly uniforms: Record<string, THREE.IUniform>;
  indoor = false; /** time stands still (photo mode) */ hold = false; /** cinematic portrait lighting strength 0..1 */ cinema = 0; private cinNow = 0; private t = 0;
  readonly rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });
  readonly folk = new THREE.WebGLRenderTarget(cut(2048), cut(2048), { depthTexture: new THREE.DepthTexture(cut(2048), cut(2048), THREE.UnsignedIntType) });
  private quad = new FullScreenQuad(); /** the shadows of this picture have already worked out where everything stands */ private placed = false;
  private over = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform sampler2D a, b; varying vec2 vUv; void main(){ vec4 l = texture2D(b, vUv); gl_FragColor = vec4(texture2D(a, vUv).rgb * (1.0 - l.a) + l.rgb, 1.0); }` });
  constructor(private source: DepthRenderPass, private camera: THREE.PerspectiveCamera, private photo: PhotoPass) {
    super(); const L = photo.light, v = (x: any) => ({ value: x });
    this.uniforms = { tDepth: v(null), tWide: v(null), tNear: v(null), nearM: v(new THREE.Matrix4()), wideM: v(photo.wideMatrix), pinv: v(new THREE.Matrix4()), eye: v(new THREE.Vector3()), dir: v(L.dir), sunC: v(L.sun), skyC: v(L.sky), horizon: v(L.horizon), uSharp: sharpArea.at, lamps: v(0), nearOn: v(0), winter: v(0), cinema: v(0), wet: v(0), res: v(new THREE.Vector2()), time: v(0), roomE: roomView.e, roomX: roomView.exposure, mist: waterUniforms.mist, fogC: waterUniforms.fogC, ...photo.bounce.uniforms, ...lampUniforms };
    this.scene.matrixWorldAutoUpdate = true;
  }
  override setSize(w: number, h: number) { this.rt.setSize(w, h); }
  /** the sun's view of the people, before the campus is relit */
  shadows(renderer: THREE.WebGLRenderer) {
    const sun = this.photo.sun, on = !!sun?.shadow.map && this.casters.some(c => c.visible); this.photo.folkOn = on; if (!on) return;
    const prev = renderer.getRenderTarget(), was = this.scene.children.map(c => c.visible); this.scene.children.forEach(c => (c.visible = this.casters.includes(c) && c.visible));
    renderer.setRenderTarget(this.folk); renderer.clear(); renderer.render(this.scene, sun!.shadow.camera); this.placed = true; renderer.setRenderTarget(prev); this.scene.children.forEach((c, i) => (c.visible = was[i]));
    this.photo.folk = this.folk.depthTexture!;
  }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number) {
    const u = this.uniforms, c = this.camera, sh = this.photo.sun?.shadow, near = sh?.map?.depthTexture; const step = Math.min(dt, 0.1); if (!this.hold) this.t += step; u.time.value = this.t;
    this.cinNow += (this.cinema - this.cinNow) * (1 - Math.exp(-step * 6)); u.cinema.value = this.cinNow; u.wet.value = waterUniforms.soaked.value;
    u.tDepth.value = this.source.rt.depthTexture; u.tWide.value = this.photo.wideMap; u.wideM.value = this.photo.wideMatrix; u.nearOn.value = near ? 1 : 0; if (near) { u.tNear.value = near; u.nearM.value.copy(sh!.matrix); }
    u.pinv.value.copy(c.projectionMatrixInverse); u.eye.value.setFromMatrixPosition(c.matrixWorld); u.lamps.value = this.photo.light.lamps; u.winter.value = this.photo.season === 'winter' ? 1 : 0; u.res.value.set(this.rt.width, this.rt.height);
    const col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha(); renderer.setClearColor(0, 0); renderer.setRenderTarget(this.rt); renderer.clear(); this.scene.matrixWorldAutoUpdate = !this.placed; renderer.render(this.scene, c); this.scene.matrixWorldAutoUpdate = true; this.placed = false; renderer.setClearColor(col, al);
    this.over.uniforms.a.value = readBuffer.texture; this.over.uniforms.b.value = this.rt.texture; this.quad.material = this.over; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
}

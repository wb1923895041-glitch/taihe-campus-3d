import * as THREE from 'three';
import { fill } from './picture';
import { cut } from './lite';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { Bounce, BOUNCE_GLSL } from './bounce';
import { ROOM_FILM, roomView } from './roomlight';
import { LAMP_GLSL, lampUniforms } from './lamplight';
import { WATER_GLSL, waterUniforms, MIST_GLSL } from './water';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';

/** The clouds in the sky (see skyAt below), to be tuned by eye: the height of their layer in metres, how large they are (larger
    number, smaller clouds; 1.15 is how they always looked from the ground), and how much of the sky they cover (1 as before, 0 none). */
export const CLOUDS = { base: 1800, scale: 1.15, amount: 1, /** the clouds seen from above, once the eye has climbed over them: 1 as thick as from below, 0 none */ sea: 1 };
const CLOUD_GLSL = `const float CLOUD_BASE = ${CLOUDS.base.toFixed(1)}, CLOUD_SCALE = ${CLOUDS.scale.toFixed(3)}, CLOUD_AMOUNT = ${CLOUDS.amount.toFixed(3)}, CLOUD_SEA = ${CLOUDS.sea.toFixed(3)};`;

/** A picture and the camera it was taken with (it was made from a render of this very model, so it lines up). */
export type PhotoView = {
  id: string; pos: THREE.Vector3; target: THREE.Vector3; fov: number;
  /** things in the picture that do not stand in the model (cars, people, water): shown only from the picture's own spot. Ellipses (u, v from the top left, ru, rv) */
  mask?: [number, number, number, number][];
};

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// level 0 is asked for outright: with implied gradients the Windows shader translator unrolls every loop, which takes many seconds
const LEVEL0 = '#undef texture2D\n#define texture2D(t, u) textureLod(t, u, 0.0)\n';
const raw = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: LEVEL0 + fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });

/** AgX tone curve for greys, as it leaves the base render (three's own fit) */
const agx = (v: number) => { const x = THREE.MathUtils.clamp((Math.log2(Math.max(v, 1e-10)) + 12.47393) / 16.5, 0, 1), y = 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x * x + 0.1191 * x - 0.00232, l = Math.max(y, 0) ** 2.2; return l < 0.0031308 ? l * 12.92 : 1.055 * l ** 0.41666 - 0.055; };
/** after dark the base render is faint: `recovered` gives back the colour a surface has by day, `glowing` what shines by itself */
const dayBack = { key: '', uniforms: { back: { value: Array(65).fill(0) as number[] }, dimOn: { value: 0 }, dimCap: { value: 1 } } };
function setDim(dim: number, exposure: number) {
  const key = dim.toFixed(4) + exposure.toFixed(4); if (key === dayBack.key) return; dayBack.key = key; const white = 1.7; let j = 0; // white: as bright as paint gets in the day's flat light
  for (let i = 0; i < 65; i++) { while (j < 4000 && agx(1e-4 * 1.0035 ** j * exposure * dim) < (i / 64) ** 1.5) j++; dayBack.uniforms.back.value[i] = i ? agx(Math.min(1e-4 * 1.0035 ** j, white) * 0.9) : 0; }
  dayBack.uniforms.dimOn.value = dim < 0.995 ? 1 : 0; dayBack.uniforms.dimCap.value = agx(white * exposure * dim);
}
const BACK_GLSL = /* glsl */ `uniform float back[65], dimOn, dimCap;
      float back1(float v){ v = pow(clamp(v, 0.0, 1.0), 0.6667) * 63.999; int i = int(v); return mix(back[i], back[i + 1], fract(v)); }
      vec3 recovered(vec3 c){ if (dimOn < 0.5) return c; return vec3(back1(c.r), back1(c.g), back1(c.b)); }
      vec3 glowing(vec3 c){ return max(pow(clamp(c, 0.0, 1.0), vec3(2.2)) - pow(dimCap, 2.2) * dimOn, 0.0); }`;

/** RenderPass that keeps the depth of the beauty render, so later passes know where each pixel lies. */
export class DepthRenderPass extends RenderPass {
  rt: THREE.WebGLRenderTarget;
  private quad = new FullScreenQuad(raw(`uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }`, { t: { value: null } }));
  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    super(scene, camera);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  }
  override setSize(w: number, h: number) { this.rt.setSize(w, h); }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number, mask: boolean) {
    super.render(renderer, writeBuffer, this.rt, dt, mask);
    (this.quad.material as THREE.ShaderMaterial).uniforms.t.value = this.rt.texture;
    renderer.setRenderTarget(readBuffer); this.quad.render(renderer);
  }
}

/** Where the sharp shadow map counts: middle (x, z), radius, and how much of it is shown. The photo look and the plain, which draws its own shadows
    everywhere else, go by the same patch, so that one takes over where the other ends. */
export const sharpArea = { at: { value: new THREE.Vector4(0, 0, 1e9, 1) } };
export const SHARP_GLSL = /* glsl */ `uniform vec4 uSharp; float sharpAt(vec2 q){ return uSharp.w * (1.0 - smoothstep(uSharp.z * 0.6, uSharp.z, length(q - uSharp.xy))); }`;
const PW = cut(2560), PH = cut(1440), DW = cut(2048), DH = cut(1152), WIDE = cut(4096), FOLK = cut(2048);

/**
 * Paints the pictures onto the model. For every pixel the world position is rebuilt from depth and looked up in each
 * picture; a picture only counts where its own camera could really see that point. Surfaces no picture shows keep the
 * modelled material, shifted to the colour the nearby pictures have.
 */
/** the camera a picture was taken with */
const eyeOf = () => new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 6000), stand = (cam: THREE.PerspectiveCamera, v: PhotoView) => { cam.fov = v.fov; cam.position.copy(v.pos); cam.lookAt(v.target); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
export class PhotoPass extends Pass {
  strength = 1;
  ready = false;
  debug = 0;
  private photos!: THREE.WebGLArrayRenderTarget;
  private depths!: THREE.WebGLArrayRenderTarget;
  private paint = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, count: 2, type: THREE.HalfFloatType }); // colour + cover (for rooms: their finished light), and how finely the pictures resolve the spot
  private ratio = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private project!: THREE.ShaderMaterial; private measure!: THREE.ShaderMaterial; private mix!: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();

  constructor(private source: DepthRenderPass, private camera: THREE.PerspectiveCamera, private ao: () => THREE.Texture) { super(); this.enabled = false; }

  /** the sun over the campus: direction, its colour, sky light, horizon and zenith; set by the environment */
  light = { dir: new THREE.Vector3(0, 1, 0), sun: new THREE.Color(), sky: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color(), lamps: 0, dim: 1, lift: 0.9 };
  sun: THREE.DirectionalLight | null = null;
  time = 0; frame = 0;
  season: 'summer' | 'autumn' | 'winter' = 'summer'; readonly round = new THREE.Vector2();
  /** where leaves have come down: ginkgo yellow, brown, willow (400 × 260 m around the campus) */
  fallen: THREE.Texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  rim = 1; // darker picture corners
  plush = true; // small shadows and mirrored surroundings, on cards that keep up
  relief = 1; // how far joints and grain stand out
  /** Rooms in the picture (alpha mark, see roomlight.ts). exposure: 1 for an eye that has settled indoors, less by day from outside;
      inside: 0 outdoors .. 1 in a room; view: how much brighter the campus then looks through the window. look() moves them. */
  room = { exposure: 1, inside: 0, view: 1 };
  /** call once a frame; inside: does the visitor stand in a room, corridor or stair? dt = Infinity settles at once */
  look(inside: boolean, dt: number) {
    const r = this.room, dark = THREE.MathUtils.smoothstep(this.light.lamps, 0.02, 0.55), to = (v: number, w: number, s: number) => Math.abs(w - v) < 0.002 ? w : v + (w - v) * (1 - Math.exp(-dt * s));
    r.inside = to(r.inside, inside ? 1 : 0, 2.6); r.exposure = to(r.exposure, inside ? 1 : THREE.MathUtils.lerp(0.42, 1, dark), 2.2); r.view = 1 + (THREE.MathUtils.lerp(1.7, 0.85, dark) - 1) * r.inside;
    roomView.exposure.value = r.exposure; roomView.inside.value = r.inside;
  }
  /** people walking about: their shadow map (same view as the sun's) */
  folk: THREE.Texture | null = null; folkOn = false; before: (r: THREE.WebGLRenderer) => void = () => {};
  get wideMap() { return this.wide.depthTexture; } get wideMatrix() { return this.wideMat; }
  readonly bounce = new Bounce();
  private wide = new THREE.WebGLRenderTarget(WIDE, WIDE, { depthTexture: new THREE.DepthTexture(WIDE, WIDE, THREE.UnsignedIntType) });
  private wideMat = new THREE.Matrix4();
  /** one shadow map over the whole town, for everything outside the sharp one around the view */
  bakeShadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hide: THREE.Object3D[]) {
    const cam = new THREE.OrthographicCamera(-620, 620, 620, -620, 10, 3000); cam.position.copy(this.light.dir).multiplyScalar(1400); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const was = hide.map(o => o.visible), prev = renderer.getRenderTarget(); hide.forEach(o => (o.visible = false));
    this.wide.depthTexture!.minFilter = this.wide.depthTexture!.magFilter = THREE.NearestFilter;
    renderer.setRenderTarget(this.wide); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(prev);
    hide.forEach((o, i) => (o.visible = was[i]));
    this.wideMat.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }

  private slots: { id: string; at: THREE.Vector3 }[] = []; private uploader = raw(`uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }`, { t: { value: null } }); private coming = new Set<number>();
  /** rebuilt: places modelled anew after the pictures were made; a picture says nothing about them, nor (behind) about what is seen past them.
      The shaders and the memory, which need nothing of the campus yet: made first, so that the browser can translate them while it is being built. */
  prepare(views: PhotoView[], rebuilt: { box: THREE.Box3; behind: boolean }[] = []) {
    const n = views.length; this.views = views; this.slots = views.map(v => ({ id: v.id, at: v.pos.clone() }));
    this.photos = new THREE.WebGLArrayRenderTarget(PW, PH, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.depths = new THREE.WebGLArrayRenderTarget(DW, DH, n, { depthBuffer: false, format: THREE.RGFormat, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    // what each picture's camera sees: distance per pixel; negative right behind an outline, where colours of the thing in front spill over
    const shot = this.shot = new THREE.WebGLRenderTarget(DW, DH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(DW, DH, THREE.UnsignedIntType) });
    this.bake = raw(/* glsl */ `uniform sampler2D d, col; uniform vec4 m[8]; uniform mat4 ivp; uniform vec3 from, fwd, lo[8], hi[8]; uniform float past[8]; varying vec2 vUv;
      float z(vec2 u){ float k = texture2D(d, u).r; return k >= 0.9999999 ? 20000.0 : 0.5 * 6000.0 / (6000.0 - k * 5999.5); }
      void main(){
        float c = z(vUv), near = c; vec2 px = 1.0 / vec2(2048.0, 1152.0);
        for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; near = min(near, z(vUv + vec2(cos(a), sin(a)) * px * (i % 2 == 0 ? 3.0 : 1.7))); }
        bool spill = near < c * 0.97 - 0.35;
        // the trees in the picture are not the trees that stand here: nothing they touch may be taken from it
        for (int i = 0; i < 40; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 40.0) * 13.0; vec2 q = vUv + vec2(cos(a), sin(a)) * px * r; float k = texture2D(col, q).a; if (k > 0.35 && k < 0.75 && z(q) < c + 0.5) c = 30000.0; }
        float solid = 1.0, gone = 1.0; vec4 q = ivp * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 ray = normalize(q.xyz / q.w - from); float far = z(vUv) / dot(ray, fwd);
        for (int i = 0; i < 8; i++) { vec3 a = (lo[i] - from) / ray, b = (hi[i] - from) / ray, n = min(a, b), f = max(a, b); float t0 = max(max(n.x, n.y), max(n.z, 0.0)), t1 = min(f.x, min(f.y, f.z)); if (t1 > t0 && t0 < far + 0.1 && far < t1 + 0.1 + past[i]) gone = 0.0; }
        for (int i = 0; i < 8; i++) if (m[i].z > 0.0) solid *= smoothstep(0.85, 1.15, length((vec2(vUv.x, 1.0 - vUv.y) - m[i].xy) / m[i].zw));
        gl_FragColor = vec4(spill ? -c : c, gone > 0.5 ? solid : -1.0, 0.0, 1.0);
      }`, { d: { value: shot.depthTexture }, col: { value: shot.texture }, m: { value: [] }, ivp: { value: new THREE.Matrix4() }, from: { value: new THREE.Vector3() }, fwd: { value: new THREE.Vector3() }, ...Object.fromEntries((['lo', 'hi'] as const).map(k => [k, { value: Array.from({ length: 8 }, (_, i) => rebuilt[i]?.box[k === 'lo' ? 'min' : 'max'] ?? new THREE.Vector3(0, -1e4, 0)) }])), past: { value: Array.from({ length: 8 }, (_, i) => rebuilt[i]?.behind ? 1e6 : 0) } });
    const vp: THREE.Matrix4[] = [], pos: THREE.Vector3[] = [], fw: THREE.Vector3[] = [], fl: number[] = [], cam = eyeOf();
    for (const v of views) {
      stand(cam, v); vp.push(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); pos.push(v.pos.clone());
      fw.push(cam.getWorldDirection(new THREE.Vector3())); fl.push(PH / 2 / Math.tan(THREE.MathUtils.degToRad(v.fov / 2)));
    }

    this.project = raw(/* glsl */ `precision highp float; precision highp sampler2DArray; layout(location = 1) out highp vec4 fineness;
      uniform sampler2D tDepth, tShore, tScene; uniform sampler2DArray photos, depths; uniform mat4 inv, vp[N]; uniform vec3 pos[N], fw[N], eye; uniform float fl[N], have[N], focal, winter; uniform bool shown; varying vec2 vUv;
      vec3 world(vec2 u, float d){ vec4 p = inv * vec4(vec3(u, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w + eye; }
      void main(){
        vec4 own = texture2D(tScene, vUv); if (own.a > 0.8 && own.a < 0.93) { gl_FragColor = vec4(own.rgb, 0.0); fineness = vec4(0.0, 0.0, own.a, 1.0); return; } // a room: no picture shows it
        float d = texture2D(tDepth, vUv).r; bool sky = d >= 0.9999999; if (sky && !shown) { gl_FragColor = vec4(0.0); fineness = vec4(0.0, 0.0, own.a, 1.0); return; } // the relighting draws its own sky: searching all the pictures for it was for nothing
        vec3 w = world(vUv, min(d, 0.9999)), ray = normalize(w - eye); if (sky) w = eye + ray * 4000.0;
        // surface direction from neighbouring depths, taking the side that lies on the same surface
        vec2 px = 1.0 / vec2(textureSize(tDepth, 0));
        vec3 xa = world(vUv + vec2(px.x, 0.0), texture2D(tDepth, vUv + vec2(px.x, 0.0)).r) - w, xb = w - world(vUv - vec2(px.x, 0.0), texture2D(tDepth, vUv - vec2(px.x, 0.0)).r);
        vec3 ya = world(vUv + vec2(0.0, px.y), texture2D(tDepth, vUv + vec2(0.0, px.y)).r) - w, yb = w - world(vUv - vec2(0.0, px.y), texture2D(tDepth, vUv - vec2(0.0, px.y)).r);
        vec3 nor = normalize(cross(dot(xa, xa) < dot(xb, xb) ? xa : xb, dot(ya, ya) < dot(yb, yb) ? ya : yb));
        if (dot(nor, ray) > 0.0) nor = -nor; // toward the viewer: a picture of the other side of a thin wall must not show through
        float dist = length(w - eye);
        // walls and roofs of the school wear their own materials, set after photographs: the painted pictures show tiles, windows and colours that are not there. The ground keeps them
        bool town = (w.x < -181.0 && !(w.x > -190.2 && w.z > -18.0 && w.z < 33.0 && w.y < 0.2)) || w.x > 192.0 || w.z > 112.0 || (w.z < -85.0 && w.z > -172.0) || (w.z < -172.0 && (w.x < 60.0 || w.x > 192.0)), bridge = w.x > -112.0 && w.x < -52.0 && w.z > -16.0 && w.z < -4.0 && w.y < 5.0, leafy = own.a > 0.35 && own.a < 0.75;
        float aloft = town ? smoothstep(115.0, 160.0, eye.y) : 1.0; bool yard = (w.x > -13.0 && w.x < 157.0 && w.z > -4.0) || (w.x > 150.0 && w.x < 192.0 && w.z > -59.0) || (w.x > -87.0 && w.z > 62.0) || (w.x > -63.0 && w.x < 157.0 && w.z > (w.x > 46.0 && w.x < 108.6 ? -85.0 : -74.0) && w.z < -59.0); // cast concrete, as the aerial photographs show
        if (!sky && !leafy && (max(abs(w.x), abs(w.z)) > 1300.0 /* out on the plain a picture has only its own sky to give */ || aloft <= 0.0 /* pictures drawn from far off: up close they were a blur over streets and houses that have materials of their own; from high up they are what makes the town dense (aloft fades them in) */ || !town && (yard ? w.y > -0.3 : w.y > (bridge ? -0.5 : nor.y > 0.8 ? (own.g > max(own.r * 1.06, own.b * 1.25) ? 0.55 : -0.02) : 0.16)))) { gl_FragColor = vec4(0.0); fineness = vec4(0.0, 0.0, own.a, 0.0); return; }
        vec3 sum = vec3(0.0); float tot = 0.0, best = 0.0, res = 0.0;
        for (int i = 0; i < N; i++) {
          if (have[i] <= 0.0) continue; vec4 q = vp[i] * vec4(w, 1.0); if (q.w < 0.5) continue;
          vec2 u = q.xy / q.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) continue;
          float home = exp(-dot(pos[i] - eye, pos[i] - eye) / 6.0);
          vec2 e = smoothstep(vec2(0.0), vec2(mix(0.06, 0.012, home)), min(u, 1.0 - u)); float frame = e.x * e.y; if (frame <= 0.0) continue;
          vec3 to = w - pos[i]; float r = length(to); to /= r;
          float seen = 0.0, tol = 0.12 + q.w * 0.006;
          for (int k = 0; k < 4; k++) {
            vec2 o = (vec2(float(k % 2), float(k / 2)) - 0.5) / vec2(${DW}.0, ${DH}.0); vec2 zs = textureLod(depths, vec3(u + o, float(i)), 0.0).rg; float z = zs.r, solid = zs.g < 0.0 ? 0.0 : max(zs.g, home * (1.0 - winter));
            if (sky) seen += z > 9000.0 ? 1.0 : z < -9000.0 ? home : 0.0; else seen += abs(abs(z) - q.w) < tol ? (z > 0.0 ? 1.0 : home) * solid : 0.0;
          }
          seen = smoothstep(0.2, 1.0, seen * 0.25); if (seen <= 0.0) continue;
          float face = sky ? 1.0 : mix(smoothstep(0.03, 0.2, -dot(nor, to)), 1.0, home);
          // how finely the picture shows this spot compared with the screen, and how similar the viewing direction is
          float sharp = (fl[i] / r) / (focal / dist) * mix(clamp(-dot(nor, to) / max(-dot(nor, ray), 0.05), 0.15, 1.0), 1.0, home), // a wall the picture saw at a slant is stretched
             same = max(0.0, dot(to, ray));
          if (sky) { sharp = 1.0; same = 1.0; face = exp(-dot(pos[i] - eye, pos[i] - eye) / 400.0); }
          float fine = smoothstep(0.03, 0.2, sharp), ok = seen * face * frame * fine * have[i]; if (ok <= 0.001) continue;
          float wt = ok * (0.05 + pow(same, 6.0)) * min(sharp, 2.0); wt *= wt;
          sum += textureLod(photos, vec3(u, float(i)), max(0.0, log2(sharp) - 0.35)).rgb * wt; tot += wt; best = max(best, ok); res += max(home, min(sharp, 1.5) / 1.5) * wt;
        }
        gl_FragColor = tot > 0.0 ? vec4(sum / tot, aloft * smoothstep(0.0, 0.6, best)) : vec4(0.0); fineness = vec4(tot > 0.0 ? res / tot : 0.0, texture2D(tShore, (w.xz - vec2(-102.0, -47.0)) / vec2(52.0, 81.0)).r, texture2D(tScene, vUv).a, 1.0); // what kind of surface it is travels along: the relighting has no texture unit to spare
      }`, { tScene: { value: this.source.rt.texture }, tDepth: { value: this.source.rt.depthTexture }, tShore: waterUniforms.tShore, photos: { value: this.photos.texture }, depths: { value: this.depths.texture }, inv: { value: new THREE.Matrix4() }, vp: { value: vp }, pos: { value: pos }, fw: { value: fw }, fl: { value: fl }, have: { value: Array(n).fill(0) }, eye: { value: new THREE.Vector3() }, focal: { value: 1 }, winter: { value: 0 }, shown: { value: false } }, { N: n });
    this.measure = raw(/* glsl */ `uniform sampler2D tDiffuse, tPaint, tDepth; varying vec2 vUv; ${BACK_GLSL} void main(){
        vec4 p = texture2D(tPaint, vUv); float a = texture2D(tDepth, vUv).r >= 0.9999999 ? 0.0 : p.a * p.a;
        vec3 c = clamp(recovered(texture2D(tDiffuse, vUv).rgb), 0.04, 0.96), q = clamp(p.rgb, 0.04, 0.96);
        gl_FragColor = vec4(clamp(log(q * (1.0 - c) / (c * (1.0 - q))), -1.6, 1.6) * a, a); }`,
      { tDiffuse: { value: null }, tPaint: { value: this.paint.texture }, tDepth: { value: this.source.rt.depthTexture }, ...dayBack.uniforms });
    this.mix = raw(/* glsl */ `precision highp float; precision highp sampler2DShadow;
      uniform sampler2D tDiffuse, tPaint, tRatio, tDepth, tAO, tWide, tFine, tFolk; uniform float folkOn; uniform sampler2DShadow tNear; uniform mat4 inv, nearM, wideM, view; uniform vec3 eye, dir, sunC, skyC, horizon, zenith;
      uniform float autumn, winter, rim, relief; uniform sampler2D tFall; uniform vec3 room; uniform vec2 round_; /* how far the eye has been brought round the world: the clouds stay where they were */ uniform mat4 fwd; uniform float plush, strength, lamps, time, frame, nearOn, nearSize; uniform int debug; varying vec2 vUv;
      ${CLOUD_GLSL}
      ${BOUNCE_GLSL} ${LAMP_GLSL} ${BACK_GLSL}
      ${ROOM_FILM}
      vec3 world(vec2 u){ vec4 p = inv * vec4(vec3(u, min(texture2D(tDepth, u).r, 0.99999)) * 2.0 - 1.0, 1.0); return p.xyz / p.w + eye; }
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p + 5.588238 * frame, vec2(0.06711056, 0.00583715)))); }
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 6; i++) { v += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return v; }
      vec3 skyAt(vec3 r){
        float up = max(r.y, 0.0), s = max(dot(r, dir), 0.0);
        vec3 c = mix(horizon, zenith, 1.0 - exp(-up * 3.2)); c += sunC * (0.05 * pow(s, 6.0) + 0.16 * pow(s, 60.0) + 2.5 * smoothstep(0.99985, 0.99995, s));
        /* the clouds lie on a layer CLOUD_BASE metres up: they slide past as the eye travels, come closer as it climbs, and are gone once it is above them; from the ground they look as before */
        float below = max(1.0 - eye.y / CLOUD_BASE, 0.0);
        vec2 q = (eye.xz + round_) * (CLOUD_SCALE / CLOUD_BASE) + r.xz * below / (up + 0.16 * below + 1e-4) * CLOUD_SCALE + time * 0.0016; float bend = 0.6 * fbm(q * 1.7), n = fbm(q + bend), n2 = fbm(q + dir.xz * 0.12 + bend);
        float cover = smoothstep(mix(0.50, 0.18, winter), mix(0.78, 0.62, winter), n) * smoothstep(0.02, 0.2, up) * smoothstep(0.0, 0.12, below) * CLOUD_AMOUNT; vec3 cl = skyC * mix(0.95, 0.55, clamp(lamps, 0.0, 1.0)) + sunC * (0.34 + 0.9 * clamp((n - n2) * 2.2 + 0.12, 0.0, 0.55));
        return mix(c, cl, cover * 0.85);
      }
      ${MIST_GLSL} ${WATER_GLSL}
      /* ---- seasons: worked on the finished surface colour, so autumn and winter keep every detail of the pictures ---- */
      float veg(vec3 c){ float g = (c.g - max(c.r, c.b)) / max(c.g, 0.05); return smoothstep(0.015, 0.10, g) * smoothstep(-0.05, 0.06, (c.r - c.b) / max(c.g, 0.05)); } // foliage and grass, not green glazed tiles
      float swept(vec3 w){ vec2 q = (w.xz + vec2(200.0, 130.0) + (vec2(vn(w.xz * 0.6), vn(w.xz * 0.6 + 9.0)) - 0.5) * 0.35 + (vec2(vn(w.xz * 7.0), vn(w.xz * 7.0 + 9.0)) - 0.5) * 0.16) / vec2(400.0, 260.0); return q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 ? 0.0 : texture2D(tFall, vec2(q.x, max(0.5 + q.y * 0.5, 0.5015))).r; } // ways that are walked and cleared
      vec4 litter(vec3 w, float dist, float much){ // fallen leaves: colour, cover
        vec2 q = (w.xz + vec2(200.0, 130.0)) / vec2(400.0, 260.0); if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec4(0.0);
        vec3 k = texture2D(tFall, vec2(q.x, min(q.y * 0.5, 0.4985))).rgb * (1.0 - 0.75 * swept(w)) * much; float all = k.r + k.g + k.b; if (all < 0.01) return vec4(0.0);
        float heap = 0.55 + 0.9 * vn(w.xz * 0.7) * vn(w.xz * 2.3 + 7.0), dens = clamp(all * heap, 0.0, 0.92);
        vec3 mean = (k.r * vec3(0.86, 0.66, 0.13) + k.g * vec3(0.60, 0.38, 0.17) + k.b * vec3(0.66, 0.60, 0.25)) / all; float px1 = dist * 0.0011;
        vec4 o = vec4(mean, dens * 0.62); float near = 1.0 - smoothstep(0.02, 0.075, px1); if (near <= 0.0) return o;
        vec4 one = vec4(mean, 0.0); float top = -1.0;
        for (int l = 0; l < 2; l++) { vec2 g = w.xz * (l == 0 ? 8.5 : 6.1) + float(l) * 3.7, id = floor(g);
          for (int i = 0; i < 9; i++) { vec2 c = id + vec2(float(i % 3), float(i / 3)) - 1.0; float r1 = h2(c + 0.37 + float(l) * 11.0), r2 = h2(c * 1.7 + 3.1), r3 = h2(c * 2.3 + 9.2); if (r1 > dens * 1.05) continue;
            vec2 d = g - c - 0.2 - 0.6 * vec2(r2, r3); float a = r3 * 6.2832; d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; float lobe = r2 * all < k.r ? 0.40 * (0.72 + 0.28 * smoothstep(-0.9, 0.7, d.y / 0.4)) : 0.36 * (0.82 + 0.18 * cos(5.0 * atan(d.y, d.x)));
            float e = lobe * (0.7 + 0.5 * r3) - length(d * vec2(1.0, 1.35)), s = smoothstep(-0.02, 0.04 + px1 * 6.0, e); if (s > 0.0 && r3 + float(l) > top) { top = r3 + float(l); vec3 t = r2 * all < k.r ? vec3(0.90, 0.68, 0.12) : r2 * all < k.r + k.g ? vec3(0.62, 0.37, 0.15) : vec3(0.68, 0.62, 0.26);
              one = vec4(t * (0.62 + 0.6 * r1 / max(dens, 0.2)) * (0.86 + 0.14 * smoothstep(0.0, 0.05, abs(d.x))), s); } } }
        return mix(o, one, near);
      }
      /* what years of feet, rain and brooms do to the paving: tone, slabs laid anew, dirt that gathers where nobody walks, marks, grain.
         x puddle, y damp */
      float grit(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); ivec2 k = ivec2(i); vec4 h; for (int n = 0; n < 4; n++) { uvec2 v = uvec2(k + ivec2(n & 1, n >> 1)) * uvec2(1664525u, 1013904223u); v.x += v.y * 1664525u; v.y += v.x * 1013904223u; v ^= v >> 16u; v.x += v.y * 1664525u; h[n] = float((v.x ^ (v.x >> 16u)) & 65535u) / 65535.0; } return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
      vec2 worn(inout vec3 c, vec3 w, float dist, float open, float tiled){
        vec2 q = w.xz; float px = dist * 0.0011, l = dot(c, vec3(0.3, 0.55, 0.15)), sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)), plain = 1.0 - smoothstep(0.22, 0.34, sat);
        c *= mix(1.0, (min(l, 0.40) + max(l - 0.40, 0.0) * 0.46) / max(l, 0.01), plain) * (tiled > 0.0 ? 1.0 : mix(1.0, 1.32, plain)); if (w.x > -190.2 && w.x < -169.2 && w.z > -18.0 && w.z < 36.0) c *= mix(1.0, 0.56, plain); /* under the yellow grid the ground is nearly black on the drone film */ float calm = 1.0 - 0.55 * smoothstep(70.0, 220.0, dist) - 0.2 * step(tiled, 0.0); c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.30 * plain); /* photographs show the paving hardly lighter than the grey walls */
        float big = vn(q * 0.11) * 0.5 + vn(q * 0.37 + 7.0) * 0.3 + vn(q * 1.3 + 3.0) * 0.2, mid = vn(q * 2.7 + 5.0), edge = 1.0 - smoothstep(0.30, 0.72, open + (big - 0.5) * 0.3), walked = swept(w);
        c *= mix(1.0, 0.80 + 0.38 * big, calm); c *= mix(vec3(1.0), vec3(0.74, 0.72, 0.66), edge * (0.55 + 0.45 * mid) * (1.0 - 0.5 * walked)); c *= 1.0 + 0.05 * walked;
        if (tiled > 0.0 && px < 0.12) { vec2 s = q / 0.6, id = floor(s), f = abs(fract(s) - 0.5); float r1 = h2(id + 3.0), r2 = h2(id * 1.7 + 11.0), near = tiled * (1.0 - smoothstep(0.03, 0.12, px));
          c *= mix(1.0, (0.92 + 0.15 * r1) * (r2 > 0.972 ? 0.80 : 1.0), near);
          float joint = smoothstep(0.5 - 0.035 - px, 0.5 - 0.008, max(f.x, f.y)); c = mix(c, vec3(0.20, 0.20, 0.145), joint * near * (0.10 + 0.50 * smoothstep(0.45, 0.75, vn(q * 0.9 + 17.0) + 0.35 * edge)));
          if (r2 < 0.035) { vec2 g = fract(s) - 0.5; float a = r1 * 6.2832, k = abs(dot(g, vec2(cos(a), sin(a))) + 0.10 * (vn(q * 9.0) - 0.5) + 0.2 * (r1 - 0.5)); c *= 1.0 - 0.55 * near * (1.0 - smoothstep(0.004, 0.010 + px, k)); } } /* a cracked slab */
        float mark = vn(q * 0.83 + 11.0) * 0.55 + vn(q * 2.9 + 1.0) * 0.30 + vn(q * 8.7) * 0.15; c *= 1.0 - calm * (0.13 * smoothstep(0.64, 0.73, mark) + 0.09 * smoothstep(0.60, 0.80, vn(q * 0.55 + 31.0)));
        if (px < 0.03) { float k = 1.0 - smoothstep(0.004, 0.03, px); vec2 g = mat2(0.82, 0.57, -0.57, 0.82) * q; c *= 1.0 + k * (0.14 * (grit(g * 27.0) - 0.5) + 0.12 * (grit(g * 61.0) - 0.5) + 0.20 * (grit(g * 137.0) - 0.5) * (1.0 - smoothstep(0.002, 0.012, px))); } /* sand and grit */
        float low = vn(q * 0.13 + 21.0) * 0.55 + vn(q * 0.43 + 5.0) * 0.30 + vn(q * 1.9 + 2.0) * 0.11 + vn(q * 7.0) * 0.04, sees = smoothstep(0.35, 0.55, open), damp = smoothstep(0.685, 0.715, low) * sees;
        c *= mix(vec3(1.0), vec3(0.66, 0.65, 0.64), damp * calm); vec2 lies = vec2(smoothstep(0.725, 0.732, low) * sees, damp);
        if (soaked > 0.01) { float brim = mix(0.725, 0.605, soaked), wetter = soaked * smoothstep(0.30, 0.55, open), film1 = wetter * (0.55 + 0.45 * smoothstep(0.45, 0.62, low)); /* it rains: the hollows fill up, everything else is dark and shines */
          c *= 1.0 - 0.34 * wetter * (1.0 - lies.y); lies = vec2(max(lies.x, smoothstep(brim, brim + 0.02, low) * wetter), max(lies.y, film1)); }
        return lies; }
      float snowOn(vec3 w, vec3 n, float open, vec3 c, float dist){ // how much snow lies on a surface that sees that much of the sky
        float rough = vn(w.xz * 0.35) * 0.5 + vn(w.xz * 1.3) * 0.3 + vn(w.xz * 5.0) * 0.2, lum = dot(c, vec3(0.3, 0.5, 0.2)), a = smoothstep(0.42, 0.78, n.y + (rough - 0.5) * 0.3);
        a *= smoothstep(0.16, 0.46, open + (rough - 0.5) * 0.2);
        if (n.y < 0.93 && w.y > 0.6) a *= mix(1.0, smoothstep(0.02, 0.22, rough + 0.12 - lum * 0.35), 0.5); // pitched roofs: tile ridges show through
        else if (w.y < 0.6 || (w.y < 3.6 && w.z > -31.0 && w.z < 0.0 && w.x > -122.0 && w.x < -18.0)) { // paving: untouched it stays white, walked ways are swept down to the wet stone with a dusting in the joints
          float s = swept(w), px = dist * 0.0011, dust = mix(0.16, smoothstep(0.45, 0.95, vn(w.xz * 2.1) * 0.35 + vn(w.xz * 19.0) * 0.30 + vn(w.xz * 53.0) * 0.35), 1.0 - smoothstep(0.02, 0.09, px)); a *= mix(1.0, 0.10 + 0.30 * dust, smoothstep(0.35, 0.65, s));
          float rx = abs(w.x + 201.0); if (rx < 10.9) { float tr = min(min(abs(rx - 3.4), abs(rx - 7.5)), 9.0), rut = abs(tr - 0.78) + (rough - 0.5) * 0.5; a *= mix(0.04, mix(0.42, 1.0, smoothstep(9.3, 10.4, rx + (rough - 0.5) * 1.6)), smoothstep(0.20, 0.55, rut)); } } // 国泰路: wheels keep the lanes open, slush between them, snow along the kerb
        return a;
      }
      ${SHARP_GLSL}
      float shade(vec3 w, vec3 n, float leaf){
        float turn = ign(gl_FragCoord.xy) * 6.2831853, lit = 0.0, wlit = 0.0, folk = 0.0;
        vec4 a = nearM * vec4(w + dir * mix(0.06, 0.7, leaf) + n * mix(0.10, 0.0, leaf), 1.0), b = wideM * vec4(w + dir * mix(0.5, 1.2, leaf) + n * mix(0.35, 0.0, leaf), 1.0);
        // of the two maps only the one that counts here is read: the sharp one around the view, the wide one beyond, both where they meet
        vec2 e = abs(a.xy - 0.5), f = abs(b.xy - 0.5); float edge = max(e.x, e.y), sharp = nearOn * (1.0 - smoothstep(0.44, 0.49, edge)) * sharpAt(w.xz); bool useNear = sharp > 0.0, useWide = sharp < 1.0, useFolk = folkOn > 0.5 && nearOn > 0.5 && edge < 0.499;
        for (int i = 0; i < 10; i++) {
          float t = float(i) * 2.3999632 + turn; vec2 o = vec2(cos(t), sin(t)) * sqrt((float(i) + 0.5) / 10.0);
          if (useNear) lit += textureLod(tNear, vec3(a.xy + o * 1.8 / nearSize, a.z), 0.0); if (useFolk) folk += a.z - 0.00006 <= texture2D(tFolk, a.xy + o * 1.3 / ${FOLK}.0).r ? 0.0 : 0.1; if (useWide) wlit += b.z - 0.0002 <= texture2D(tWide, b.xy + o * 1.5 / ${WIDE}.0).r ? 1.0 : 0.0;
        }
        /* beyond the town: no map, and what stands too small to be seen takes a fifth of the sun. By the distance from the eye alone, in the sharp map's patch too: else the patch is a bright spot that runs over the fields */
        float out_ = smoothstep(0.46, 0.5, max(f.x, f.y)); wlit = mix(wlit * 0.1, 1.0, out_);
        return mix(wlit, lit * 0.1, sharp) * mix(1.0, 0.8, out_ * smoothstep(90.0, 600.0, length(w - eye))) * (1.0 - folk);
      }
      /* where a ray from w meets something the screen shows: xy the spot, z 1 on a hit. thick: how deep things are taken to be */
      vec3 meet(vec3 w, vec3 r, float len, float thick, int n, float grow){
        float j = ign(gl_FragCoord.xy + 17.0), last = 0.0;
        for (int i = 0; i < n; i++) { float t = len * pow((float(i) + 0.35 + 0.65 * j) / float(n), grow); vec4 q = fwd * vec4(w + r * t, 1.0); if (q.w < 0.05) break; vec2 u = q.xy / q.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
          vec4 a = inv * vec4(vec3(u, texture2D(tDepth, u).r) * 2.0 - 1.0, 1.0); float gap = length(w + r * t - eye) - length(a.xyz / a.w); if (gap > 0.012 + t * 0.02 && gap < thick + (t - last)) return vec3(u, 1.0); last = t; }
        return vec3(0.0); }
      void main(){
        float mark = texture2D(tFine, vUv).b; // indoors the light is finished already and only needs developing
        if (mark > 0.8 && mark < 0.93) { vec3 o = roomFilm(texture2D(tPaint, vUv).rgb * mix(1.0, texture2D(tAO, vUv).r, 0.85), room.x, vUv - 0.5); if (mist > 0.0) { vec3 v = world(vUv) - eye; float l = length(v); o = mix(o, pow(clamp(fogC, 0.0, 1.0), vec3(1.0 / 2.2)), misty(eye.y, v.y / l, max(l - 12.0, 0.0))); } /* fog in front of the windows, none in the room one stands in */ gl_FragColor = vec4(o, 1.0); return; }
        vec4 p = texture2D(tPaint, vUv); vec3 base = texture2D(tDiffuse, vUv).rgb, c = recovered(base), day = c, lit; float d = texture2D(tDepth, vUv).r;
        if (strength <= 0.0) { gl_FragColor = vec4(base, 1.0); return; } // photo look off: the outdoor picture stays as rendered
        vec3 w = world(vUv), ray = normalize(w - eye);
        if (d < 0.9999999 && ray.y < -1e-5) { /* far out the depth is told too roughly: what lies on the plain is put on the plain */ float t = (eye.y + 0.08) / -ray.y, D = length(w - eye); if (D > 1500.0 && (d > 0.99999 || abs(w.y + 0.08) < 0.3 + D * 2e-4 - ray.y * D * D * 4e-7)) w = eye + ray * t; }
        if (d >= 0.9999999) { lit = skyAt(ray); if (mist > 0.0) lit = mix(lit, fogC, misty(eye.y, max(ray.y, 0.0), 4000.0)); }
        else {
          vec2 px = 1.0 / vec2(textureSize(tDepth, 0)); float glass = step(mark, 0.35), leaf = step(mark, 0.75) - glass, dist = length(w - eye);
          vec4 s = vec4(0.0052, 0.005, 0.0048, 0.02); float k = 1.0; // with no picture around: the pictures' usual step up in brightness
          for (int l = leaf > 0.5 ? 3 : 4; l < 11; l++) { s += textureLod(tRatio, vUv, float(l)) * k; k *= 0.5; }
          vec3 t = clamp(s.rgb / s.a, -0.6, 0.8); float g = clamp(dot(t, vec3(0.333)), -0.30, 0.32); t = exp(vec3(g) + clamp(t - g, leaf > 0.5 ? -0.30 : -0.08, leaf > 0.5 ? 0.30 : 0.08) * (leaf > 0.5 ? 0.6 * (1.0 - max(autumn, winter)) : 0.7)); /* a trace of the pictures' hue, never a stain: spread out over whole walls it turned them pink and mint */
          t = mix(vec3(1.3), t, step(0.5, texture2D(tFine, vUv).a)); // walls and roofs with their own material: no tint from the pictures round about
          c = clamp(c, 0.0, 1.0); c = t * c / (1.0 + (t - 1.0) * c); // tone curve that keeps black and white
          // a little more bite in the pictures
          vec4 q = vec4(0.0); for (int i = 0; i < 4; i++) { vec2 o = (i < 2 ? vec2(1.3, 0.0) : vec2(0.0, 1.3)) * (i % 2 == 0 ? 1.0 : -1.0); vec4 y = texture2D(tPaint, vUv + o * px); q += vec4(y.rgb * y.a, y.a); }
          if (q.a > 3.6) p.rgb = clamp(p.rgb + clamp((p.rgb - q.rgb / q.a) * 0.55, -0.09, 0.09), 0.0, 1.0);
          // where a picture is too coarse for this distance, the model's own crisp joints, frames and tiles carry the detail in the picture's colours
          float fine = smoothstep(0.32, 0.62, texture2D(tFine, vUv).r); float spring = 1.0 - smoothstep(8.75, 8.95, length(w.xz - fountainAt)); spring *= step(0.30, w.y) * step(w.y, 6.0); p.a *= 1.0 - spring; { float town = max(max(step(w.x, -181.0), step(192.0, w.x)), max(step(112.0, w.z), step(w.z, -85.0) * step(-172.0, w.z))) * step(0.3, w.y); p.a *= 1.0 - town * (1.0 - smoothstep(90.0, 190.0, dist)); } /* the town is only a blur in the pictures: from nearby its own windows show */ c = mix(c, p.rgb, p.a * fine * (1.0 - leaf));
          if (spring > 0.5) { c = mix(day, c, 0.35); float wetS = smoothstep(1.35, 0.5, w.y + 0.5 * vn(vec2(atan(w.z - fountainAt.y, w.x - fountainAt.x) * 14.0, w.y * 1.5))); c *= 1.0 - 0.30 * wetS * (1.0 - winter); }
          if (w.y > -0.54 && w.y < 0.05 && w.x > -102.0 && w.x < -51.0 && w.z > -47.0 && w.z < 34.0) c *= mix(0.50, 1.0, smoothstep(-0.46, -0.34, w.y + 0.07 * vn(w.xz * 2.3))); // the stone is wet just above the water
          if (eye.y > 160.0 && dist > 500.0 && leaf < 0.5) { // the town from the air: bare concrete in full sun was one pale sheet. Seen from afar its roofs are weathered, some of them tiled, and yards and trees fill the gaps
            vec2 o = abs(w.xz - vec2(-3.0, 13.0)) - vec2(190.0, 100.0); float far_ = smoothstep(500.0, 1100.0, dist) * smoothstep(0.0, 40.0, max(o.x, o.y)) * (1.0 - smoothstep(2000.0, 2300.0, max(abs(w.x), abs(w.z)))); if (w.y < 1.0) far_ *= step(abs(w.x + 25.0), 580.0) * step(abs(w.z + 140.0), 640.0); 
            float l = dot(c, vec3(0.3, 0.55, 0.15)), pale = smoothstep(0.42, 0.62, l) * far_; if (max(o.x, o.y) <= 0.0) c *= 1.0 - 0.22 * smoothstep(0.42, 0.62, l) * smoothstep(700.0, 1300.0, dist); float roof = vn(floor(w.xz / 13.0) * 7.31), mossy = vn(w.xz * 0.035);
            c = mix(c, c * (w.y < 1.0 ? mix(vec3(0.60, 0.62, 0.52), vec3(0.42, 0.50, 0.32), smoothstep(0.45, 0.6, mossy)) : roof < 0.36 ? vec3(0.72, 0.50, 0.42) : roof < 0.6 ? vec3(0.62, 0.62, 0.63) : vec3(0.80, 0.78, 0.74)), pale); }
          // surface direction from the neighbouring depths
          vec3 xa = world(vUv + vec2(px.x, 0.0)) - w, xb = w - world(vUv - vec2(px.x, 0.0)), ya = world(vUv + vec2(0.0, px.y)) - w, yb = w - world(vUv - vec2(0.0, px.y));
          vec3 n = normalize(cross(dot(xa, xa) < dot(xb, xb) ? xa : xb, dot(ya, ya) < dot(yb, yb) ? ya : yb)); if (dot(n, ray) > 0.0) n = -n;
          vec3 flatN = n;
          if (glass < 0.5 && leaf < 0.5 && dist < 48.0) { // joints, grain and pointing stand out: the material's own light and dark is read as height, a few millimetres at most
            vec3 sx = xa + xb, sy = ya + yb; float plane = max(max(abs(dot(xa, n)), abs(dot(xb, n))) / max(length(sx), 1e-5), max(abs(dot(ya, n)), abs(dot(yb, n))) / max(length(sy), 1e-5));
            float k0 = relief * (1.0 - smoothstep(16.0, 48.0, dist)) * (1.0 - smoothstep(0.03, 0.10, plane)); if (k0 > 0.001) {
              vec3 L = vec3(0.3, 0.55, 0.15); float hx = dot(texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb - texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb, L), hy = dot(texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb - texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb, L);
              float deepest = 0.034 * k0; hx = clamp(hx, -0.35, 0.35) * deepest; hy = clamp(hy, -0.35, 0.35) * deepest;
              vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (hx * r1 + hy * r2) / max(abs(det), 1e-9); float gl = length(gr); gr *= min(1.0, 0.55 / max(gl, 1e-5)); n = normalize(n - gr); } }
          vec3 gs, gb; float gk = bounce(w, flatN, leaf, gs, gb); // traced light: deep courts and eaves get less sky, shade beside sunny walls glows in their colour
          float open = mix(0.9, dot(gs, vec3(0.333)), gk), pond = step(abs(w.y + 0.57), 0.02 + dist * 0.0003) * step(0.9, n.y) * step(-100.0, w.x) * step(w.x, -53.0) * step(-45.0, w.z) * step(w.z, 32.0), snowy = 0.0, wet = 0.0;
          if (autumn + winter < 0.5 && w.y < 0.40 && w.y > 0.02 && max(abs(w.x), abs(w.z)) < 1200.0 /* crops are no lawn */ && (leaf > 0.5 || ((flatN.y > 0.85 || w.y < 0.16) && w.z > -128.0))) { // a real lawn (the sports ground north of -128 has artificial turf): less vivid, paler and yellower in patches, darker where it stays damp
            float v = leaf > 0.5 ? 1.0 : veg(c), l = dot(c, vec3(0.3, 0.55, 0.15)), a1 = vn(w.xz * 0.23 + 2.0) * 0.55 + vn(w.xz * 0.9 + 8.0) * 0.3 + vn(w.xz * 3.7) * 0.15;
            c = mix(c, l * mix(vec3(0.93, 1.09, 0.62), vec3(1.20, 1.12, 0.72), smoothstep(0.35, 0.72, a1)) * mix(0.74, 1.04, smoothstep(0.2, 0.7, a1)), 0.86 * v); }
          if (leaf > 0.5 && w.y > 0.36) { float l = dot(c, vec3(0.3, 0.55, 0.15)); c = mix(c, l * vec3(0.98, 1.10, 0.62), 0.42 * (1.0 - max(autumn, winter)) * step(c.r, c.g)); } // crowns and hedges: olive rather than emerald
          vec2 water = vec2(0.0); bool gate = w.x > -190.2 && w.x < -169.0 && w.z > -18.0 && w.z < 36.0; bool ours = (gate || w.x > -181.0) && w.x < 192.0 && w.z < 112.0 && w.z > -85.0;
          if (ours && glass < 0.5 && leaf < 0.5 && pond < 0.5 && flatN.y > 0.93 && w.y < 0.36 && w.y > -0.03 && c.g < max(c.r * 1.05, c.b * 1.2)) {
            bool castG = (w.x > -169.2 && w.x < -109.0 && w.z > -18.0 && w.z < 29.4 + 0.13 * max(0.0, w.x + 158.0)) || (w.x > -13.0 && w.x < 157.0 && w.z > -4.0) || (w.x > 150.0 && w.x < 192.0 && w.z > -59.0) || (w.x > -87.0 && w.z > 62.0) || (w.x > -63.0 && w.x < 157.0 && w.z > (w.x > 46.0 && w.x < 108.6 ? -85.0 : -74.0) && w.z < -59.0);
            water = worn(c, w, dist, open, castG ? 0.0 : smoothstep(0.42, 0.56, dot(c, vec3(0.3, 0.55, 0.15)))); if (winter > 0.5) water = vec2(0.0);
            if (autumn + winter < 0.5 && dist < 60.0) { vec4 f = litter(w, dist, 0.16 + 0.30 * (1.0 - smoothstep(0.35, 0.7, open))); c = mix(c, f.rgb * vec3(0.72, 0.74, 0.70), f.a * 0.85); } }
          if (autumn > 0.0 && glass < 0.5 && leaf < 0.5) {
            float v = veg(c) * (1.0 - pond) * step(-128.0, w.z), l = dot(c, vec3(0.3, 0.55, 0.15)), pick = vn(w.xz * 0.11 + 5.0) * 0.6 + vn(w.xz * 0.9) * 0.4; bool lawn = n.y > 0.85 && w.y < 0.36;
            vec3 dry = l * (lawn ? mix(vec3(1.10, 1.14, 0.50), vec3(1.38, 1.22, 0.66), pick) : vec3(1.02, 1.08, 0.52)); // grass yellows; clipped hedges are evergreen here
            c = mix(c, dry, v * autumn * (lawn ? 0.62 : 0.25));
            if (n.y > 0.8 && w.y < 1.0 && pond < 0.5) { vec4 f = litter(w, dist, 1.0); c = mix(c, f.rgb, f.a * autumn * smoothstep(0.15, 0.5, open)); }
          }
          if (winter > 0.0 && glass < 0.5 && leaf < 0.5) {
            float v = veg(c), l = dot(c, vec3(0.3, 0.55, 0.15)); c = mix(c, l * vec3(1.12, 1.0, 0.76), v * winter * 0.75); snowy = snowOn(w, n, open, c, dist) * winter; if (w.y < 0.1 && max(abs(w.x + 25.0) - 590.0, abs(w.z + 140.0) - 650.0) > 0.0) snowy *= 0.46 + 0.52 * smoothstep(0.24, 0.50, l); /* fields: thin snow, the rows, ditches and lanes show through */
            if (pond > 0.5) { float crust = vn(w.xz * 0.16 + 3.0) * 0.6 + vn(w.xz * 0.7) * 0.3 + vn(w.xz * 3.1) * 0.1; c = mix(c, vec3(0.50, 0.57, 0.60) + 0.05 * vn(w.xz * 1.9), 0.55); snowy = smoothstep(0.50, 0.66, crust) * 0.8; }
            else { wet = step(0.8, n.y) * step(w.y, 4.0) * smoothstep(0.12, 0.4, open) * (1.0 - snowy) * winter; c = mix(c, c * mix(0.60, 0.9, snowy), step(0.8, n.y) * smoothstep(0.2, 0.5, open)); } // melt water darkens what lies bare
            vec2 g1 = w.xz * 2.2, g2 = w.xz * 9.0; float soft = 1.0 / (1.0 + dist * 0.03); vec2 b2 = vec2(vn(g1 + vec2(0.3, 0.0)) - vn(g1), vn(g1 + vec2(0.0, 0.3)) - vn(g1)) + 0.45 * vec2(vn(g2 + vec2(0.3, 0.0)) - vn(g2), vn(g2 + vec2(0.0, 0.3)) - vn(g2));
            n = normalize(n - vec3(b2.x, 0.0, b2.y) * 0.55 * soft * snowy); c = mix(c, vec3(0.905, 0.925, 0.955) - 0.05 * vn(w.xz * 0.8), snowy);
          }
          if (leaf > 0.5) c = mix(c, c * 1.25 + 0.03, winter);
          float nl = mix(max(dot(n, dir), 0.0), mix(0.10, 0.92, smoothstep(0.12, 0.95, (mark - 0.40) / 0.30)), leaf), up = mix(n.y * 0.5 + 0.5, 0.72, leaf);
          float sh = nl > 0.0 ? shade(w, flatN, leaf) * smoothstep(0.0, 0.08, nl) : 0.0;
          if (plush > 0.5 && sh > 0.02 && glass < 0.5 && dist < 45.0) sh *= 1.0 - (leaf > 0.5 ? 0.45 : 0.85) * (1.0 - smoothstep(25.0, 45.0, dist)) * meet(w + flatN * (0.008 + dist * 0.0012), dir, 0.16 + dist * 0.014, 0.25, 7, 1.3).z; // the small shadows a shadow map is too coarse for: sills, kerbs, frames, blades
          float ao = mix(texture2D(tAO, vUv).r, 1.0, mix(0.25, 0.7, leaf));
          vec3 alb = pow(c, vec3(2.2)); ao = leaf > 0.5 ? ao : pow(ao, 1.35);
          vec3 amb = skyC * mix(0.62, 1.0, up) * ao + sunC * 0.09 * (1.0 - up); // sky from above, light bounced off the ground from below
          if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) * ao + sunC * gb * BACK * mix(ao, 1.0, 0.4), gk);
          if (leaf < 0.5) amb *= 1.0 + mix(0.32, 0.10, winter) * dot(n.xz, normalize(dir.xz + 1e-4)) * (1.0 - clamp(lamps, 0.0, 1.0));
          lit = alb * (amb + sunC * nl * sh);
          if (glass < 0.5 && leaf < 0.5 && pond < 0.5) { // stone, tile, paint and asphalt are not chalk: they throw back the sun and, at a low angle, the sky and what stands behind
            float floorish = step(0.9, flatN.y) * step(w.y, 1.4), grass = floorish * veg(day), lum = dot(alb, vec3(0.3, 0.55, 0.15)), wear = vn(w.xz * 0.45 + w.y * 0.6) * 0.6 + vn(w.xz * 3.1 + w.y * 2.7) * 0.4;
            float ro = clamp(mix(mix(0.50, 0.66, wear), mix(0.66, 0.38, smoothstep(0.10, 0.45, lum)) + 0.26 * (wear - 0.5), floorish), 0.24, 0.85), gloss = (1.0 - grass) * (1.0 - snowy) * mix(0.45, 1.0, floorish) * (1.0 - smoothstep(25.0, 130.0, dist) * 0.85);
            if (gloss > 0.01) { float nv = max(dot(n, -ray), 0.02), a2 = ro * ro * ro * ro; vec3 hv = normalize(dir - ray); float nh = max(dot(n, hv), 0.0), dn = nh * nh * (a2 - 1.0) + 1.0, fs = 0.04 + 0.96 * pow(1.0 - max(dot(hv, dir), 0.0), 5.0);
              lit += gloss * sunC * sh * nl * min(a2 / (dn * dn) * 0.25 * fs / max(mix(nv * nl * 4.0, 1.0, ro) , 0.05) , 2.2);
              float fr = 0.03 + max(0.86 - ro, 0.0) * 0.62 * pow(1.0 - max(dot(flatN, -ray), 0.0), 5.0); // rough stone hides its own mirror at a low angle
              vec3 rr = reflect(ray, normalize(mix(flatN, n, 0.35))); rr.y = floorish > 0.5 ? abs(rr.y) : rr.y;
              vec3 air = rr.y > 0.0 ? mix(horizon, zenith, 1.0 - exp(-rr.y * 3.2)) : skyC * 0.30; air = mix(air, vec3(dot(air, vec3(0.3, 0.55, 0.15))), 0.45); /* clouds and dust: the sheen on paving is nearly grey */ 
              if (plush > 0.5 && floorish > 0.5 && dist < 70.0 && fr > 0.05) { vec3 h = meet(w + flatN * 0.02, normalize(rr + (vec3(h2(gl_FragCoord.xy + frame), h2(gl_FragCoord.yx + frame * 1.7), 0.5) - 0.5) * ro * 0.16), 45.0, 1.5, 12, 2.0); if (h.z > 0.5) { vec2 ed = smoothstep(vec2(0.0), vec2(0.08), min(h.xy, 1.0 - h.xy)); air = mix(air, pow(clamp(recovered(texture2D(tDiffuse, h.xy).rgb), 0.0, 1.0), vec3(2.2)) * (skyC * 0.8 + sunC * 0.25), ed.x * ed.y); } }
              lit = lit * (1.0 - fr * gloss * 0.6) + min(air, vec3(1.3)) * fr * gloss * mix(ao, 1.0, 0.3) * smoothstep(0.05, 0.75, open) * (1.0 - 0.6 * clamp(lamps, 0.0, 1.0));
              if (lamps > 0.0 && floorish > 0.5) lit += lampGlint(w, rr, 22.0) * lamps * gloss * (0.02 + 0.22 * pow(1.0 - max(dot(flatN, -ray), 0.0), 4.0)); /* trodden stone shines under the lamps */ } }
          if (water.y > 0.0) { /* rain that has not dried: a dark damp rim, and in the hollow a thin sheet that mirrors sky and walls */
            vec3 pn = normalize(vec3((vn(w.xz * 5.0 + time * 0.5) - 0.5) * 0.012, 1.0, (vn(w.xz * 5.0 - time * 0.4 + 9.0) - 0.5) * 0.012)), rr = reflect(ray, pn); rr.y = abs(rr.y); float fr = 0.025 + 0.975 * pow(1.0 - max(dot(-ray, pn), 0.0), 5.0);
            if (rain > 0.01 && dist < 30.0) { vec2 dr = drops(w.xz, dist) * rain * (0.35 + 0.65 * water.x); pn = normalize(pn + vec3(-dr.x, 0.0, -dr.y) * 0.8); rr = reflect(ray, pn); rr.y = abs(rr.y); }
            vec3 seen = min(skyAt(rr), vec3(1.2)); if (dist < 90.0 && (water.x > 0.02 || soaked < 0.01)) { vec3 h = meet(w + vec3(0.0, 0.02, 0.0), rr, 60.0, 2.5, 18, 2.0); if (h.z > 0.5) { vec2 ed = smoothstep(vec2(0.0), vec2(0.06), min(h.xy, 1.0 - h.xy)); seen = mix(seen, pow(clamp(recovered(texture2D(tDiffuse, h.xy).rgb), 0.0, 1.0), vec3(2.2)) * (skyC * 0.8 + sunC * 0.3), ed.x * ed.y); } }
            if (lamps > 0.0) seen += lampGlint(w, rr, 260.0) * lamps * 1.6;
            lit = lit * (1.0 - (0.30 + 0.70 * fr) * water.x) + seen * fr * mix(mix(0.12, 0.62, soaked) * water.y, 1.0, water.x) + sunC * sh * water.x * 2.5 * pow(max(dot(rr, dir), 0.0), 700.0); }
          lit += alb * vec3(1.0, 0.95, 0.4) * sunC * leaf * sh * 0.35 * pow(max(dot(ray, dir), 0.0), 3.0); // sun through the leaves
          if (wet > 0.0) { vec3 rr = reflect(ray, normalize(n + vec3(vn(w.xz * 3.0) - 0.5, 0.0, vn(w.xz * 3.0 + 5.0) - 0.5) * 0.10)); lit += min(skyAt(vec3(rr.x, abs(rr.y), rr.z)), vec3(1.0)) * (0.03 + 0.97 * pow(1.0 - max(dot(-ray, n), 0.0), 5.0)) * wet * 0.42 * smoothstep(0.1, 0.7, open); } // wet stone shines
          if (leaf > 0.5) lit = mix(vec3(dot(lit, vec3(0.2126, 0.7152, 0.0722))), lit, 0.82);
          vec3 b = pow(clamp(base, 0.0, 1.0), vec3(2.2));
          if (lamps > 0.0) { // after dark: the lamps round about, what they and the lit windows throw back from walls and ground, and things that shine by themselves
            float shut = gk > 0.0 ? clamp(1.0 - open, 0.0, 1.0) : 0.35, low = exp(-max(w.y, 0.0) * 0.07);
            lit += alb * lamps * (lampLight(w, n, leaf) * mix(ao, 1.0, 0.4) + vec3(1.0, 0.79, 0.56) * (0.022 + 0.095 * shut * low + 0.045 * low * (1.0 - abs(n.y))) * ao) + mix(glowing(base), b, glass) * lamps; }
          if (glass > 0.5) { // windows: the room behind, the sky on the pane; from high up the picture's own windows
            vec3 rr = reflect(ray, n); float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-ray, n), 0.0), 5.0), near = 1.0 - smoothstep(110.0, 230.0, dist) * p.a * fine;
            vec3 room = b * 1.35 + min(skyAt(vec3(rr.x, abs(rr.y), rr.z)), vec3(1.2)) * fr * 0.7 + sunC * sh * pow(max(dot(rr, dir), 0.0), 900.0) * 3.0;
            lit = mix(lit, room, near);
          }
          // the lake: it mirrors the sky and whatever stands behind it, stronger at a low angle, and glitters towards the sun
          if (abs(w.y + 0.57) < 0.02 + dist * 0.0003 && n.y > 0.9 && w.x > -100.0 && w.x < -53.0 && w.z > -45.0 && w.z < 32.0) {
            if (winter > 0.5) {
            vec2 f1 = w.xz * 1.1 + time * vec2(0.22, 0.16), f2 = w.xz * 2.9 - time * vec2(0.3, 0.1); float calm = 1.0 / (1.0 + dist * 0.012);
            vec3 wn = normalize(vec3((vn(f1) - vn(f1 + vec2(0.35, 0.0)) + 0.4 * (vn(f2) - vn(f2 + vec2(0.35, 0.0)))) * 0.10 * calm, 1.0, (vn(f1) - vn(f1 + vec2(0.0, 0.35)) + 0.4 * (vn(f2) - vn(f2 + vec2(0.0, 0.35)))) * 0.10 * calm));
            vec3 rr = reflect(ray, wn); rr.y = abs(rr.y); float fr = 0.03 + 0.97 * pow(1.0 - max(dot(-ray, wn), 0.0), 5.0);
            float clear = smoothstep(0.10, 0.34, dot(b, vec3(0.333)) * 2.2); // the modelled mirror tells where trees and roofs stand in the way of the sky
            fr *= 1.0 - winter * mix(0.55, 1.0, snowy); lit = lit * (1.0 - fr) + mix(alb * skyC, min(skyAt(rr), vec3(1.2)), mix(0.35, 1.0, clear)) * (fr + 0.07 * (1.0 - winter)) + sunC * sh * 1.6 * (1.0 - winter * 0.8) * pow(max(dot(rr, dir), 0.0), 420.0);
            } else lit = pond3(w, ray, dist, sh, alb, p.a * fine, amb);
          }
          if (winter < 0.5 && spring > 0.5 && abs(w.y - 0.45) < 0.012 + dist * 0.0003 && n.y > 0.9 && length(w.xz - fountainAt) > 3.3) lit = basin3(w, ray, dist, sh, amb);
          float high = smoothstep(30.0, 130.0, eye.y), thin = max(eye.y - w.y, 1.0) / 1400.0; thin = mix(1.0, (exp(-max(w.y, 0.0) / 1400.0) - exp(-eye.y / 1400.0)) / thin, smoothstep(150.0, 600.0, eye.y)) * mix(1.0, 0.5, smoothstep(200.0, 1000.0, eye.y)); /* the haze lies on the plain: the higher one is, the less of the way leads through it */  vec3 far = mix(horizon, skyAt(normalize(vec3(ray.x, 0.03, ray.z))), 0.4); lit = mix(lit, far, (1.0 - exp(-thin * (max(dist - mix(260.0, 110.0, winter), 0.0) * mix(0.00042 * (1.0 - 0.4 * high), 0.0011, winter) + max(dist - 60.0, 0.0) * 0.00065 * (1.0 - 0.85 * high) * (1.0 - winter)))) * mix(0.85, 1.0, smoothstep(6000.0, 40000.0, dist))); // air: a plain in Anhui is never quite clear, but the haze lies low: aerial photographs of the campus are crisp
          if (mist > 0.0) lit = mix(lit, fogC, misty(eye.y, ray.y, dist));
        }
        { /* from above the cloud layer: the same clouds, seen from on top, between the eye and the ground */
          float top = eye.y - CLOUD_BASE, hitY = d >= 0.9999999 ? -1e9 : w.y;
          if (top > 0.0 && ray.y < -0.001 && hitY < CLOUD_BASE) {
            float t = top / -ray.y; vec2 q = (eye.xz + round_ + ray.xz * t) * (CLOUD_SCALE / CLOUD_BASE) + time * 0.0016;
            float bend = 0.6 * fbm(q * 1.7), n = fbm(q + bend), n2 = fbm(q + dir.xz * 0.12 + bend);
            float cover = smoothstep(mix(0.50, 0.18, winter), mix(0.78, 0.62, winter), n) * smoothstep(0.0, 0.08, -ray.y) * smoothstep(0.0, 150.0, top) * (1.0 - smoothstep(15000.0, 40000.0, t)) * CLOUD_AMOUNT * CLOUD_SEA;
            vec3 cl = skyC * mix(0.95, 0.55, clamp(lamps, 0.0, 1.0)) + sunC * (0.34 + 0.25 * max(dir.y, 0.0) + 0.9 * clamp((n - n2) * 2.2 + 0.12, 0.0, 0.55));
            lit = mix(lit, cl, cover * 0.85);
          }
        }
        lit = max(lit, 0.0) * room.z; vec3 hi = max(lit - 0.55, 0.0); lit = min(lit, 0.55) + 0.45 * (1.0 - exp(-hi / 0.45)); // soft shoulder
        { float lead = lit.r - max(lit.g, lit.b); float k = smoothstep(0.10, 0.42, lead) * smoothstep(0.45, 0.85, lead / max(lit.r, 1e-3)); lit = mix(lit, vec3(dot(lit, vec3(0.34, 0.5, 0.16))), 0.24 * k) * (1.0 - 0.24 * k); } // sunlit red paint and cloth fade towards what a camera sees
        lit = pow(lit, vec3(1.0 / 2.2)); lit = mix(vec3(dot(lit, vec3(0.2126, 0.7152, 0.0722))), lit, mix(1.0, 0.94, clamp(lamps, 0.0, 1.0)));
        lit = mix(lit, lit * lit * (3.0 - 2.0 * lit), 0.14);
        vec2 v = vUv - 0.5; lit *= 1.0 - dot(v, v) * 0.14 * rim;
        if (debug == 2 && d < 0.9999999) { vec3 a, b; vec3 xa = dFdx(w), ya = dFdy(w), nn = normalize(cross(xa, ya)); if (dot(nn, ray) > 0.0) nn = -nn; bounce(w, nn, 0.0, a, b); lit = pow(a * 0.5 + b * 1.5, vec3(1.0 / 2.2)); }
        if (debug == 1) lit = mix(vec3(1.0, 0.0, 0.6), p.rgb, p.a);
        gl_FragColor = vec4(mix(base, clamp(lit, 0.0, 1.0), strength), 1.0);
      }`, { tDiffuse: { value: null }, tPaint: { value: this.paint.texture }, tRatio: { value: this.ratio.texture }, tDepth: { value: this.source.rt.depthTexture }, tFine: { value: this.paint.textures[1] }, tAO: { value: null }, tWide: { value: this.wide.depthTexture }, tNear: { value: null },
        rim: { value: 1 }, relief: { value: 1 }, plush: { value: 1 }, fwd: { value: new THREE.Matrix4() }, autumn: { value: 0 }, winter: { value: 0 }, tFall: { value: this.fallen }, room: { value: new THREE.Vector3(1, 0, 1) }, round_: { value: this.round }, strength: { value: 1 }, debug: { value: 0 }, time: { value: 0 }, frame: { value: 0 }, nearOn: { value: 0 }, nearSize: { value: 4096 }, nearM: { value: new THREE.Matrix4() }, wideM: { value: this.wideMat }, uSharp: sharpArea.at, view: { value: new THREE.Matrix4() },
        dir: { value: this.light.dir }, sunC: { value: this.light.sun }, skyC: { value: this.light.sky }, horizon: { value: this.light.horizon }, zenith: { value: this.light.zenith }, lamps: { value: 0 }, inv: this.project.uniforms.inv, eye: this.project.uniforms.eye, tFolk: { value: null }, folkOn: { value: 0 }, tMirror: waterUniforms.tMirror, mirrorM: waterUniforms.mirrorM, mirrorGain: waterUniforms.mirrorGain, fountainAt: waterUniforms.fountainAt, jetsOn: waterUniforms.jetsOn, rain: waterUniforms.rain, soaked: waterUniforms.soaked, mist: waterUniforms.mist, fogC: waterUniforms.fogC, ...this.bounce.uniforms, ...lampUniforms, ...dayBack.uniforms });
  }
  private views: PhotoView[] = []; private shot!: THREE.WebGLRenderTarget; private bake: THREE.ShaderMaterial | null = null;
  /** Everything the pictures need except themselves: they are added one by one with `add` as they arrive. */
  async load(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const t0 = performance.now(), took = (k: string) => ((window as any).__load ??= []).push(['  ' + k, Math.round(performance.now() - t0)]);
    const prev = renderer.getRenderTarget(), shot = this.shot, bake = this.bake!, cam = eyeOf(); this.mix.uniforms.tFall.value = this.fallen;
    this.views.forEach((v, i) => {
      stand(cam, v); renderer.setRenderTarget(shot); renderer.clear(); renderer.render(scene, cam);
      bake.uniforms.m.value = Array.from({ length: 8 }, (_, k) => new THREE.Vector4(...(v.mask?.[k] ?? [0, 0, 0, 0])));
      bake.uniforms.ivp.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); bake.uniforms.from.value.copy(cam.position); cam.getWorldDirection(bake.uniforms.fwd.value);
      this.quad.material = bake; renderer.setRenderTarget(this.depths, i); this.quad.render(renderer); if (!i) { renderer.getContext().finish(); took('first depth'); }
    });
    renderer.getContext().finish(); took('depths');
    shot.depthTexture!.dispose(); shot.dispose(); bake.dispose(); this.bake = null; renderer.setRenderTarget(prev);
    this.ready = this.enabled = true;
  }
  /** one picture has arrived: unpacked beside the page, then it fades in (see `fade`) */
  async add(renderer: THREE.WebGLRenderer, id: string, uri: string) {
    const i = this.slots.findIndex(s => s.id === id); if (i < 0) return;
    const tx = new THREE.Texture(); tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter; tx.colorSpace = THREE.NoColorSpace; await fill(tx, uri, false);
    const prev = renderer.getRenderTarget(); this.uploader.uniforms.t.value = tx; this.quad.material = this.uploader; renderer.setRenderTarget(this.photos, i); this.quad.render(renderer); tx.dispose(); this.uploader.uniforms.t.value = null; renderer.setRenderTarget(prev); this.coming.add(i);
  }
  /** the picture taken nearest to p, of those still missing */
  nearest(p: THREE.Vector3, missing: (id: string) => boolean) { let best: string | null = null, d = 1e9; for (const s of this.slots) if (missing(s.id)) { const q = s.at.distanceTo(p); if (q < d) { d = q; best = s.id; } } return best; }
  /** pictures and traced light that have just arrived come in within a second and a half; true while anything changes */
  fade(dt: number) {
    const k = dt / 1.5, have = this.project?.uniforms.have.value as number[] | undefined, sky = this.bounce.uniforms.gOn; let busy = false;
    for (const i of this.coming) { have![i] = Math.min(1, have![i] + k); busy = true; if (have![i] === 1) this.coming.delete(i); }
    if (this.bounce.on && sky.value < 1) { sky.value = Math.min(1, sky.value + k); busy = true; } return busy;
  }

  override setSize(w: number, h: number) { this.paint.setSize(w, h); this.ratio.setSize(w >> 1, h >> 1); }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.project.uniforms, c = this.camera;
    // places are worked out from the eye, which is added last: from the middle of the campus the rounding grew with the distance, and 2 km out the ground was full of black dots
    u.inv.value.copy(c.matrixWorld).setPosition(0, 0, 0).multiply(c.projectionMatrixInverse); u.eye.value.setFromMatrixPosition(c.matrixWorld);
    u.winter.value = this.season === 'winter' ? 1 : 0; u.focal.value = this.paint.height / 2 / Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
    u.shown.value = this.debug === 1; this.before(renderer);
    const run = (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) => { this.quad.material = m; renderer.setRenderTarget(t); this.quad.render(renderer); };
    run(this.project, this.paint); /* also with the photo look off: it hands on the rooms and what kind of surface each pixel is */
    this.measure.uniforms.tDiffuse.value = this.mix.uniforms.tDiffuse.value = readBuffer.texture;
    setDim(this.light.dim, this.light.lift); if (this.strength > 0) run(this.measure, this.ratio);
    this.mix.uniforms.room.value.set(this.room.exposure, this.room.inside, this.room.view);
    const m = this.mix.uniforms, sh = this.sun?.shadow, near = sh?.map?.depthTexture; m.tAO.value = this.ao(); m.nearOn.value = near ? 1 : 0;
    if (near) { m.tNear.value = near; m.nearM.value.copy(sh!.matrix); m.nearSize.value = sh!.mapSize.x; }
    m.tFolk.value = this.folk; m.folkOn.value = this.folkOn && this.folk ? 1 : 0;
    m.autumn.value = this.season === 'autumn' ? 1 : 0; m.winter.value = this.season === 'winter' ? 1 : 0; m.rim.value = this.rim; m.plush.value = this.plush ? 1 : 0; m.fwd.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); m.relief.value = this.relief; m.tFall.value = this.fallen;
    m.lamps.value = this.light.lamps; m.time.value = this.time; m.frame.value = this.frame % 64;
    this.mix.uniforms.strength.value = this.strength; this.mix.uniforms.debug.value = this.debug;
    run(this.mix, this.renderToScreen ? null : writeBuffer);
  }
}

/** Falling snow in front of the finished picture; it knows how far away everything is, so flakes pass behind walls and trees. */
export class FlakePass extends Pass {
  private quad = new FullScreenQuad(); private t = 0;
  private m = raw(/* glsl */ `uniform sampler2D tDiffuse, tDepth, tScene, tFolk; uniform mat4 inv; uniform vec3 eye; uniform float time, bright, res, from, within, much; varying vec2 vUv;
    float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main(){
      vec4 p = inv * vec4(vec3(vUv, min(texture2D(tDepth, vUv).r, 0.99999)) * 2.0 - 1.0, 1.0); vec3 w = p.xyz / p.w - eye; float dist = length(w); vec3 r = w / dist; float sum = 0.0;
      float mark = texture2D(tScene, vUv).a; bool room = mark > 0.8 && mark < 0.93; // snow falls outside: not in the room one stands in, nor behind the panes one looks into
      if (room) dist *= 0.6 * (1.0 - within); if (within > 0.5 && texture2D(tFolk, vUv).a > 0.5) dist = 0.0;
      vec2 a = vec2(atan(r.x, r.z), r.y / max(length(r.xz), 0.25));
      for (int i = 0; i < 8; i++) {
        float D = 2.2 * pow(1.55, float(i)); if (dist < D) break; if (D < max(from, within * 6.0)) continue; float cell = 0.55 + float(i) * 0.10, n = max(3.0, floor(6.2831853 * D / cell)), k = n / 6.2831853;
        vec2 g = a * k; g.y += time * (1.05 + 0.12 * float(i % 3)) / cell; g.x += sin(time * 0.35 + float(i) * 2.1 + g.y * 0.25) * 0.35; vec2 id = floor(g), f = fract(g) - 0.5; id.x = mod(id.x, n);
        float r1 = h2(id + float(i) * 17.3), r2 = h2(id * 1.31 + 4.7), r3 = h2(id * 0.77 + 8.1); vec2 o = (vec2(r1, r2) - 0.5) * 0.7 + 0.08 * vec2(sin(time * 1.3 + r1 * 40.0), cos(time * 1.1 + r2 * 40.0));
        float size = (0.007 + 0.010 * r3) / cell, blur = max(1.2 * D / res / cell, size * (i < 2 ? 0.9 : 0.4)), d = length(f - o); sum += smoothstep(size + blur, max(size - blur, 0.0), d) * min(1.0, size / blur * 1.4) * (i < 2 ? 0.45 : 0.85) * step(r1 * 0.5 + r3 * 0.5, much);
      }
      gl_FragColor = vec4(mix(texture2D(tDiffuse, vUv).rgb, vec3(0.97, 0.98, 1.0) * bright, min(sum, 0.9) * (1.0 - smoothstep(0.8, 1.6, abs(a.y)))), 1.0);
    }`, { tDiffuse: { value: null }, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, time: { value: 0 }, bright: { value: 1 }, res: { value: 1000 }, from: { value: 0 }, much: { value: 0.72 }, tScene: { value: null }, tFolk: { value: null }, within: roomView.inside });
  bright = 1; from = 0; /** share of the flakes that fall, 0…1 */ much = 0.72; hold = false; /** the picture of the people (LivePass) */ folk: THREE.Texture | null = null;
  constructor(private source: DepthRenderPass, private camera: THREE.PerspectiveCamera) { super(); this.enabled = false; }
  override setSize(_w: number, h: number) { this.m.uniforms.res.value = h; }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number) {
    const u = this.m.uniforms, c = this.camera; if (!this.hold) this.t += Math.min(dt, 0.1); u.time.value = this.t; u.much.value = this.much; u.tDiffuse.value = readBuffer.texture; u.tDepth.value = this.source.rt.depthTexture; u.bright.value = this.bright; u.from.value = this.from; u.tScene.value = this.source.rt.texture; u.tFolk.value = this.folk;
    u.inv.value.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse); u.eye.value.setFromMatrixPosition(c.matrixWorld);
    this.quad.material = this.m; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
}

/** Every frame is shifted by part of a pixel and averaged with the ones before: at rest until edges, leaves and shadow rims are clean,
    on the move by looking up where each spot was a moment ago, held within the colours around it so nothing trails. */
export class SettlePass extends Pass {
  private a = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.HalfFloatType });
  private b = this.a.clone();
  private quad = new FullScreenQuad();
  private mixer = raw(/* glsl */ `precision highp float; uniform sampler2D now, past, marks, tDepth; uniform mat4 inv, before; uniform float k, still, fresh; varying vec2 vUv;
    vec3 yc(vec3 c){ return vec3(dot(c, vec3(0.25, 0.5, 0.25)), c.r - c.b, c.g - 0.5 * (c.r + c.b)); } vec3 rgb(vec3 y){ float t = y.x - y.z * 0.5, g = y.z + t, b = t - y.y * 0.5; return vec3(b + y.y, g, b); }
    vec3 crisp(vec2 u, vec2 size){ // Catmull-Rom in five looks: the past does not blur as it is moved along
      vec2 p = u * size, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, t0 = (c - 1.0) / size, t3 = (c + 2.0) / size, t12 = (c + w2 / w12) / size;
      vec4 s = vec4(texture2D(past, vec2(t12.x, t0.y)).rgb, 1.0) * w12.x * w0.y + vec4(texture2D(past, vec2(t0.x, t12.y)).rgb, 1.0) * w0.x * w12.y + vec4(texture2D(past, t12).rgb, 1.0) * w12.x * w12.y + vec4(texture2D(past, vec2(t3.x, t12.y)).rgb, 1.0) * w3.x * w12.y + vec4(texture2D(past, vec2(t12.x, t3.y)).rgb, 1.0) * w12.x * w3.y;
      return max(s.rgb / s.a, 0.0); }
    void main(){
      float m = texture2D(marks, vUv).a, leaf = step(0.35, m) * step(m, 0.75); vec3 c = texture2D(now, vUv).rgb;
      if (fresh > 0.5) { gl_FragColor = vec4(c, 1.0); return; }
      if (still > 7.5) { gl_FragColor = vec4(mix(texture2D(past, vUv).rgb, c, max(k, leaf * 0.16)), 1.0); return; }
      vec2 size = vec2(textureSize(now, 0)), px = 1.0 / size; vec3 m1 = vec3(0.0), m2 = vec3(0.0); float d = 1.0; vec2 at = vUv;
      for (int i = 0; i < 9; i++) { vec2 u = vUv + (vec2(float(i % 3), float(i / 3)) - 1.0) * px; vec3 y = yc(texture2D(now, u).rgb); m1 += y; m2 += y * y; float z = texture2D(tDepth, u).r; if (z < d) { d = z; at = u; } }
      m1 /= 9.0; vec3 dev = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) * 1.25 + 0.004;
      vec4 w = inv * vec4(vec3(at, d) * 2.0 - 1.0, 1.0), q = before * vec4(w.xyz / w.w, 1.0); vec2 u = vUv + (q.xy / q.w * 0.5 + 0.5 - at);
      if (q.w <= 0.0 || u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) { gl_FragColor = vec4(rgb(mix(yc(c), m1, 0.5)), 1.0); return; }
      vec3 h = yc(crisp(u, size)), e = abs((h - m1) / dev); float far = max(e.x, max(e.y, e.z)); if (far > 1.0) h = m1 + (h - m1) / far;
      vec3 y = yc(c); float kk = max(mix(0.10, 0.30, leaf), 0.35 * smoothstep(0.02, 0.12, length(u - vUv))), wa = kk / (1.0 + y.x), wb = (1.0 - kk) / (1.0 + h.x);
      gl_FragColor = vec4(max(rgb((y * wa + h * wb) / (wa + wb)), 0.0), 1.0); }`,
    { marks: { value: null }, now: { value: null }, past: { value: null }, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, before: { value: new THREE.Matrix4() }, k: { value: 1 }, still: { value: 0 }, fresh: { value: 1 } });
  private show = raw(`uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0); }`, { t: { value: null } });
  private last = new THREE.Matrix4(); private lastP = new THREE.Matrix4(); private seen = new THREE.Matrix4(); private seeing = new THREE.Matrix4(); private lastAt = new THREE.Vector3(); private pace = new THREE.Vector3(); still = 0; private fresh = true; private step = 0;
  constructor(private camera: THREE.PerspectiveCamera, private source: DepthRenderPass) { super(); }
  override setSize(w: number, h: number) { this.a.setSize(w, h); this.b.setSize(w, h); this.still = 0; this.fresh = true; }
  /** the eye has been put elsewhere by so much, and all it sees with it: what was drawn still stands in the same place of the picture */
  moved(dx: number, dz: number) { this.seeing.multiply(new THREE.Matrix4().makeTranslation(-dx, 0, -dz)); }
  /** before drawing: shift the view by part of a pixel, and remember where it was */
  begin() {
    const c = this.camera, w = this.a.width, h = this.a.height; c.updateMatrixWorld(); if (c.view) c.clearViewOffset();
    let moved = 0; for (let i = 0; i < 16; i++) moved = Math.max(moved, Math.abs(c.matrixWorld.elements[i] - this.last.elements[i]) * (i > 11 ? 0.02 : 1), Math.abs(c.projectionMatrix.elements[i] - this.lastP.elements[i]));
    this.still = moved > 2e-5 ? 0 : this.still + 1; this.last.copy(c.matrixWorld); this.lastP.copy(c.projectionMatrix);
    const at = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld); const step = at.clone().sub(this.lastAt); if (step.distanceTo(this.pace) > 5 + this.pace.length() * 0.6) this.fresh = true; this.pace.copy(step); this.lastAt.copy(at); // a jump, not a step: a jet does ten metres from one picture to the next, and without the past all its pictures shimmered
    this.seen.copy(this.seeing); this.seeing.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const halton = (i: number, b: number) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, i = this.step++ % 32 + 1;
    c.setViewOffset(w, h, halton(i, 2) - 0.5, halton(i, 3) - 0.5, w, h);
  }
  end() { if (this.camera.view) this.camera.clearViewOffset(); }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const m = this.mixer.uniforms, c = this.camera; m.now.value = readBuffer.texture; m.marks.value = this.source.rt.texture; m.tDepth.value = this.source.rt.depthTexture; m.past.value = this.b.texture; m.k.value = Math.max(1 / 24, 1 / (this.still + 2)); m.still.value = this.still; m.fresh.value = this.fresh ? 1 : 0; this.fresh = false;
    m.inv.value.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse); m.before.value.copy(this.seen);
    this.quad.material = this.mixer; renderer.setRenderTarget(this.a); this.quad.render(renderer);
    this.show.uniforms.t.value = this.a.texture; this.quad.material = this.show; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    [this.a, this.b] = [this.b, this.a]; this.end(); // what moves is drawn after this, without the shift
  }
}

/** The last step: brings the picture to the size of the screen and gives edges back the bite that averaging and enlarging take (after AMD's CAS). */
export class CrispPass extends Pass {
  amount = 0.5; private quad = new FullScreenQuad();
  private m = raw(/* glsl */ `precision highp float; uniform sampler2D t; uniform float amount; varying vec2 vUv;
    void main(){ vec2 p = 1.0 / vec2(textureSize(t, 0)); vec3 e = texture2D(t, vUv).rgb, a = texture2D(t, vUv + vec2(0.0, p.y)).rgb, b = texture2D(t, vUv - vec2(0.0, p.y)).rgb, c = texture2D(t, vUv + vec2(p.x, 0.0)).rgb, d = texture2D(t, vUv - vec2(p.x, 0.0)).rgb;
      vec3 lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d))), k = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, 1e-4), 0.0, 1.0)); float w = -k.g / mix(8.0, 5.0, amount) * smoothstep(0.08, 0.40, e.g) * smoothstep(0.012, 0.06, hi.g - lo.g); // grain in the dark and on plain walls is left alone
      gl_FragColor = vec4(clamp(((a + b + c + d) * w + e) / (1.0 + 4.0 * w), 0.0, 1.0), 1.0); }`, { t: { value: null }, amount: { value: 0.5 } });
  override setSize() {}
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.m.uniforms.t.value = readBuffer.texture; this.m.uniforms.amount.value = this.amount; this.quad.material = this.m; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer); }
}

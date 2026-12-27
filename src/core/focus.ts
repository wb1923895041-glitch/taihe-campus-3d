import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import type { LivePass } from './live';
import type { DepthRenderPass } from './photoproject';

/** The blur of a wide open lens, for photo mode only: off, it costs nothing. What is nearer or farther than the focus is spread over a
    disc of the size a real lens would give it; bright spots stay bright and become round. */
export class FocusPass extends Pass {
  /** how far the lens is open, 0…1 */ open = 0; /** metres to what is sharp; 0: whatever is in the middle of the picture */ at = 0; /** bokeh sample taps (150 photo, 36 realtime cutscene) */ taps = 150;
  private folk = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }); private quad: FullScreenQuad;
  private m = new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, tDepth: { value: null }, tFolk: { value: null }, near: { value: 0.1 }, far: { value: 1000 }, open: { value: 0 }, at: { value: 0 }, taps: { value: 150 }, px: { value: new THREE.Vector2() }, most: { value: 20 } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; uniform sampler2D t, tDepth, tFolk; uniform float near, far, open, at, most, taps; uniform vec2 px; varying vec2 vUv;
      float far1(vec2 u){ float d = min(texture2D(tDepth, u).r, texture2D(tFolk, u).r); return near * far / (far - d * (far - near)); }
      void main(){
        float f = at; if (f <= 0.0) { f = 1e6; for (int i = 0; i < 9; i++) f = min(f, far1(vec2(0.5) + (vec2(float(i % 3), float(i / 3)) - 1.0) * px * 5.0)); } f = clamp(f, 0.4, 400.0);
        // size of the disc in picture points: a 50 mm lens stopped at f/1.2 when fully open, a little stronger than life far away
        float k = open * most * 3.2; vec3 c = texture2D(t, vUv).rgb; float z = far1(vUv), own = min(most, abs(1.0 / f - 1.0 / z) * k * min(f, 9.0)), n = 1.0; vec3 sum = c * c * (1.0 + 3.0 * pow(max(c.r, max(c.g, c.b)), 6.0)); n = 1.0 + 3.0 * pow(max(c.r, max(c.g, c.b)), 6.0);
        float r = 0.9, a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 0.8, stepK = most * most / max(taps * 2.0, 32.0);
        for (int i = 0; i < 150; i++) { if (float(i) >= taps || r > most) break; a += 2.39996323; vec2 u = vUv + vec2(cos(a), sin(a)) * px * r; vec3 s = texture2D(t, u).rgb; float zs = far1(u), size = min(most, abs(1.0 / f - 1.0 / zs) * k * min(f, 9.0)); if (zs > z + 0.05) size = min(size, own * 1.6);
          float w = smoothstep(r - 1.0, r + 1.0, size) * (1.0 + 3.0 * pow(max(s.r, max(s.g, s.b)), 6.0)); sum += s * s * w; n += w; r += stepK / r; }
        gl_FragColor = vec4(sqrt(sum / n), 1.0);
      }` });
  constructor(private source: DepthRenderPass, private camera: THREE.PerspectiveCamera, private live: LivePass) { super(); this.enabled = false; this.quad = new FullScreenQuad(this.m); }
  override setSize(w: number, h: number) { this.m.uniforms.px.value.set(1 / w, 1 / h); this.m.uniforms.most.value = h / 42; }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.m.uniforms, w = readBuffer.width, h = readBuffer.height; if (this.folk.width !== w || this.folk.height !== h) this.folk.setSize(w, h);
    renderer.setRenderTarget(this.folk); renderer.clear(); renderer.render(this.live.scene, this.camera); // people and vehicles are not in the depth of the campus
    u.t.value = readBuffer.texture; u.tDepth.value = this.source.rt.depthTexture; u.tFolk.value = this.folk.depthTexture; u.near.value = this.camera.near; u.far.value = this.camera.far; u.open.value = this.open; u.at.value = this.at; u.taps.value = this.taps;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
}

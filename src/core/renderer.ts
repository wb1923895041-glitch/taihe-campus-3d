import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { DepthRenderPass, FlakePass, PhotoPass, SettlePass } from './photoproject';
import { LivePass } from './live';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

/** Film-style grade applied in linear HDR before tone mapping. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.32 },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.14 },
    uWarm: { value: 0.0 },
    uBalance: { value: new THREE.Vector3(1, 1, 1) }, // white balance, set for the rooms
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 uBalance; uniform float uVignette, uSaturation, uWarm, uTime, uContrast; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb *= uBalance;
      c.rgb = pow(max(c.rgb, vec3(0.0)) / 0.18, vec3(uContrast)) * 0.18; // contrast in log space
      float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSaturation);
      // split-tone: cool shadows, warm highlights
      vec3 sh = vec3(1.0, 1.0, 1.0), hi = vec3(1.03 + uWarm, 1.0, 0.97 - uWarm*0.5);
      c.rgb *= mix(sh, hi, smoothstep(0.05, 1.2, l));
      vec2 d = vUv - 0.5; float v = 1.0 - dot(d, d) * uVignette * 2.2;
      c.rgb *= v;
      c.rgb += (h(vUv * 1000.0) - 0.5) * 0.006; // fine grain / dither
      gl_FragColor = c;
    }`,
};

export type Quality = 'high' | 'medium';

export class Renderer {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  gtao: GTAOPass;
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  smaa: SMAAPass;
  renderPass: DepthRenderPass;
  photo: PhotoPass;
  settle: SettlePass;
  flakes: FlakePass;
  live: LivePass;
  quality: Quality;

  constructor(container: HTMLElement, public scene: THREE.Scene, public camera: THREE.PerspectiveCamera) {
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, logarithmicDepthBuffer: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    this.renderer = r;
    const gpuTier = (r.capabilities.maxTextureSize >= 16384) ? 'high' : 'medium';
    this.quality = (localStorage.getItem('taihe.quality') as Quality) || gpuTier;

    const w = container.clientWidth, h = container.clientHeight;
    this.composer = new EffectComposer(r);
    this.renderPass = new DepthRenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.gtao = new GTAOPass(scene, camera, w, h);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.85;
    this.gtao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.4, thickness: 3, scale: 1.0, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    this.gtao.setGBuffer(this.renderPass.rt.depthTexture!); // the real depth, with every gap between leaves; also saves drawing the scene twice
    this.composer.addPass(this.gtao);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.45, 3.2);
    this.composer.addPass(this.bloom);

    this.grade = new ShaderPass(GradeShader as any);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.photo = new PhotoPass(this.renderPass, camera, () => this.gtao.pdRenderTarget.texture);
    this.composer.addPass(this.photo);
    this.smaa = new SMAAPass();
    this.composer.addPass(this.smaa);
    this.settle = new SettlePass(camera, () => this.renderPass.rt.texture);
    this.composer.addPass(this.settle);
    this.live = new LivePass(this.renderPass, camera, this.photo); this.composer.addPass(this.live); this.photo.before = r => this.live.shadows(r);
    this.flakes = new FlakePass(this.renderPass, camera); this.flakes.folk = this.live.rt.texture; this.composer.addPass(this.flakes);

    this.applyQuality();
    this.resize(w, h);
  }

  /** Finer screens than the graphics card can keep up with are drawn a little coarser, step by step, never below one picture point per CSS pixel. */
  private give = 1; private paces: number[] = []; private slow = 0;
  pace(ms: number) {
    if (ms > 400 || document.hidden) { this.paces = []; return; } if (this.paces.push(ms) < 45) return;
    const mid = this.paces.sort((a, b) => a - b)[22]; this.paces = []; this.slow = mid > 29 ? this.slow + 1 : 0;
    if (this.slow < 2 || this.renderer.getPixelRatio() <= 1.001) return; this.slow = 0; this.give *= 0.84; this.applyQuality();
  }
  applyQuality() {
    const hi = this.quality === 'high';
    this.gtao.enabled = true;
    this.gtao.updateGtaoMaterial({ samples: hi ? 16 : 8 });
    const own = window.devicePixelRatio || 1, full = Math.min(own, hi ? 2 : 1.25), pr = Math.max(Math.min(full, 1), full * this.give);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    localStorage.setItem('taihe.quality', this.quality);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  /** contact shadows fit the scale of what is around: courts and eaves outside, chair legs and shelves in a room */
  private near = -1;
  private occlusion() { const k = Math.round(this.photo.room.inside * 20) / 20; if (k === this.near) return; this.near = k; this.gtao.updateGtaoMaterial({ radius: THREE.MathUtils.lerp(2.2, 0.45, k), thickness: THREE.MathUtils.lerp(3, 0.6, k) }); }

  render(dt: number) {
    this.occlusion();
    (this.grade.uniforms as any).uTime.value += dt;
    this.photo.time += dt; this.photo.frame++;
    const el = this.renderer.domElement; this.settle.begin(el.width, el.height);
    this.composer.render(dt); this.settle.end();
  }
}

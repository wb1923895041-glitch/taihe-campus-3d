import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { CrispPass, DepthRenderPass, FlakePass, PhotoPass, SettlePass } from './photoproject';
import { FocusPass } from './focus';
import { LivePass } from './live';
import { PHONE } from './lite';
import { allowRanges } from './ranges';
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
    uDetroit: { value: 0.0 },
    uBalance: { value: new THREE.Vector3(1, 1, 1) }, // white balance, set for the rooms
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 uBalance; uniform float uVignette, uSaturation, uWarm, uDetroit, uTime, uContrast; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb *= uBalance;
      float ctr = uContrast + uDetroit * 0.10;
      c.rgb = pow(max(c.rgb, vec3(0.0)) / 0.18, vec3(ctr)) * 0.18; // contrast in log space
      float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSaturation - uDetroit * 0.08);
      // split-tone: Detroit cool-steel shadows, warm amber highlights
      vec3 sh = mix(vec3(1.0), vec3(0.90, 0.96, 1.07), uDetroit);
      vec3 hi = mix(vec3(1.03 + uWarm, 1.0, 0.97 - uWarm * 0.5), vec3(1.07 + uWarm, 1.01, 0.93 - uWarm * 0.4), uDetroit);
      c.rgb *= mix(sh, hi, smoothstep(0.04, 1.05, l));
      vec2 d = vUv - 0.5; float v = 1.0 - dot(d, d) * (uVignette + uDetroit * 0.20) * 2.2;
      c.rgb *= v;
      c.rgb += (h(vUv * 1000.0) - 0.5) * (0.006 + uDetroit * 0.004); // fine 35mm grain
      gl_FragColor = c;
    }`,
};

export type Quality = 'high' | 'medium';
/** the player's choice in the game: by itself, always light, always fine */
export type PlayLook = 'auto' | 'smooth' | 'fine';
const FLOOR = 0.5, KEPT = PHONE ? 'taihe.quality.phone' : 'taihe.quality';
const readStore = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeStore = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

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
  flakes: FlakePass; focus: FocusPass;
  live: LivePass;
  quality: Quality;

  constructor(container: HTMLElement, public scene: THREE.Scene, public camera: THREE.PerspectiveCamera) {
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, logarithmicDepthBuffer: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap; // what three turns PCFSoft into at the first shadow; set here, or every shader made before that would be made twice
    container.appendChild(r.domElement);
    this.renderer = r; allowRanges(r);
    const gpuTier = PHONE ? 'medium' : (r.capabilities.maxTextureSize >= 16384) ? 'high' : 'medium';
    this.quality = (readStore(KEPT) as Quality) || gpuTier;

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
    // `applyQuality` goes from 16 samples to 8 and back in the middle of the game: both shaders are made with the others and kept, or the picture stops for 50 ms just when the card is behind
    const ao = this.gtao.gtaoMaterial; Object.assign(this.gtao, { both: [16, 8].map(n => { const m = ao.clone(); m.uniforms = ao.uniforms; m.defines.SAMPLES = n; return m; }) });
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
    this.settle = new SettlePass(camera, this.renderPass);
    this.composer.addPass(this.settle);
    this.live = new LivePass(this.renderPass, camera, this.photo); this.composer.addPass(this.live); this.photo.before = r => this.live.shadows(r);
    this.focus = new FocusPass(this.renderPass, camera, this.live); this.composer.addPass(this.focus);
    this.flakes = new FlakePass(this.renderPass, camera); this.flakes.folk = this.live.rt.texture; this.composer.addPass(this.flakes); this.composer.addPass(new CrispPass());

    this.applyQuality();
    this.resize(w, h);
  }

  /** Finer screens than the graphics card can keep up with are drawn a little coarser, step by step, never below one picture point per CSS pixel. */
  private give = 1; private paces: number[] = []; private slow = 0;
  /** In the game even motion comes first: it aims at 60 pictures a second and may go below one picture point per CSS pixel. */
  brisk = false; lean = false; play: PlayLook = (readStore('taihe.play') as PlayLook) || 'auto';
  private points = 1; private tried: { give: number; ms: number }[] = []; private done = false;
  get plain() { return this.quality !== 'high' || (this.brisk && (this.play === 'smooth' || (this.play === 'auto' && this.lean))); }
  setBrisk(on: boolean) { if (this.brisk === on) return; this.brisk = on; this.renew(); }
  setPlay(p: PlayLook) { this.play = p; writeStore('taihe.play', p); this.renew(); }
  private renew() { this.give = 1; this.lean = false; this.tried = []; this.done = false; this.paces = []; this.slow = 0; if (this.brisk && this.play === 'auto') { const g = +(readStore('taihe.give') ?? 1) / 0.85; /* one step better than last time: a passing slowness is not held against the machine */ if (g < 1) { this.give = Math.max(FLOOR, g); this.lean = true; } if (PHONE) this.lean = true; } this.applyQuality(); }
  private keepUp() { // called with 45 pictures' worth of times
    const l = this.paces.sort((a, b) => a - b).slice(0, 41), ms = l.reduce((a, b) => a + b, 0) / l.length; this.paces = []; if (this.play !== 'auto' || this.done) return;
    this.slow = ms > 20.5 ? this.slow + 1 : 0; if (this.slow < 2 && ms < 34) return; if (ms <= 20.5) return; this.slow = 0;
    if (!this.lean) { this.lean = true; this.applyQuality(); return; }
    // fewer picture points have not helped twice running: the graphics card is not what is slow, so the picture stays sharp
    const t = this.tried; if (t.length >= 2 && ms > t[t.length - 2].ms * 0.95) { this.give = t[t.length - 2].give; this.done = true; }
    else if (this.give <= FLOOR) { this.done = true; return; } else { t.push({ give: this.give, ms }); this.give = Math.max(FLOOR, this.give * 0.85); }
    writeStore('taihe.give', String(this.give)); this.applyQuality();
  }
  pace(ms: number) {
    if (ms > 400 || document.hidden) { this.paces = []; return; } if (this.paces.push(ms) < 45) return; if (this.brisk) return this.keepUp();
    const mid = this.paces.sort((a, b) => a - b)[22]; this.paces = []; this.slow = mid > 29 ? this.slow + 1 : 0;
    if (this.slow < 2 || this.points <= 1.001) return; this.slow = 0; this.give *= 0.84; this.applyQuality();
  }
  applyQuality() {
    const hi = !this.plain;
    this.gtao.enabled = true;
    this.gtao.updateGtaoMaterial({ samples: hi ? 16 : 8 });
    const own = window.devicePixelRatio || 1, full = Math.min(own, this.quality === 'high' ? (this.brisk && this.play !== 'fine' ? 1.5 : 2) : 1.25), pr = this.brisk && this.play !== 'fine' ? Math.min(full, Math.max(0.6, full * (this.play === 'smooth' ? 0.65 : this.give))) : Math.max(Math.min(full, 1), full * this.give);
    this.photo.plush = hi; this.points = pr;
    this.renderer.setPixelRatio(Math.max(pr, full)); // the page always gets a full-size picture; only what is worked out behind it gets coarser
    this.composer.setPixelRatio(pr);
    writeStore(KEPT, this.quality);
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

  /** Detroit cinematic color grade preset (cool shadows, warm highlights, richer bloom) */
  detroit = readStore('taihe.detroit') !== '0';
  private detNow = 0;
  setDetroit(on: boolean) { this.detroit = on; writeStore('taihe.detroit', on ? '1' : '0'); }

  render(dt: number) {
    this.occlusion();
    this.gtao.blendIntensity = this.photo.enabled && this.photo.strength > 0 ? 0 : 0.85; // the relighting puts the contact shadows in itself: taken off the base picture as well, eaves and corners went black
    const want = this.detroit ? Math.max(0.58, this.live.cinema) : this.live.cinema * 0.72;
    this.detNow += (want - this.detNow) * (1 - Math.exp(-Math.min(dt, 0.1) * 5));
    (this.grade.uniforms as any).uDetroit.value = this.detNow;
    this.bloom.strength = 0.22 + this.detNow * 0.14;
    (this.grade.uniforms as any).uTime.value += dt;
    if (!this.live.hold) this.photo.time += dt; this.photo.frame++;
    this.settle.begin();
    // the scene is drawn several times over (shadows, reflection, picture): its places are worked out once
    this.scene.updateMatrixWorld(); this.scene.matrixWorldAutoUpdate = false; this.composer.render(dt); this.scene.matrixWorldAutoUpdate = true; this.settle.end();
  }
}

import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { waterUniforms } from '../core/water';

/* Dynamic 3D angled rainfall rendered in LivePass around the camera, hidden indoors or behind campus geometry. */
const DROPS = 850, SPAN = 38, HEIGHT = 22;

export class Weather {
  private mesh: THREE.Mesh;
  private center = { value: new THREE.Vector3() };
  private strength = { value: 0 };
  active = false;

  constructor(live: LivePass) {
    const q = new THREE.InstancedBufferGeometry();
    const pane = new THREE.PlaneGeometry(0.022, 0.72);
    q.index = pane.index;
    q.setAttribute('position', pane.attributes.position);
    const seed = new Float32Array(DROPS * 4);
    for (let i = 0; i < DROPS; i++) {
      seed[i * 4] = Math.random();
      seed[i * 4 + 1] = Math.random();
      seed[i * 4 + 2] = Math.random();
      seed[i * 4 + 3] = 0.7 + Math.random() * 0.6;
    }
    q.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    q.instanceCount = DROPS;

    this.mesh = new THREE.Mesh(q, new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms, center: this.center, rainOn: this.strength },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        uniform vec3 center;
        uniform float time;
        varying float vAlpha;
        varying vec2 vUv;
        void main(){
          vUv = position.xy / vec2(0.022, 0.72) + 0.5;
          float fall = fract(seed.y - time * (1.05 + seed.w * 0.45));
          vec3 p = vec3(
            (fract(seed.x + center.x / ${SPAN.toFixed(1)} - time * 0.04) - 0.5) * ${SPAN.toFixed(1)},
            fall * ${HEIGHT.toFixed(1)} - 2.0,
            (fract(seed.z + center.z / ${SPAN.toFixed(1)} - time * 0.02) - 0.5) * ${SPAN.toFixed(1)}
          ) + vec3(center.x, max(0.0, center.y - 3.0), center.z);
          /* slight wind slant + billboard horizontally around camera */
          vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
          vec3 slant = normalize(vec3(0.09, 1.0, 0.04));
          vec3 w = p + right * position.x + slant * position.y * seed.w;
          float dist = length(w - center);
          vAlpha = smoothstep(${(SPAN * 0.5).toFixed(1)}, 8.0, dist) * smoothstep(0.0, 0.15, fall) * smoothstep(1.0, 0.85, fall);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `${LIVE_LIGHT}
        uniform float rainOn;
        varying float vAlpha;
        varying vec2 vUv;
        void main(){
          float g = hidden(0.08);
          float streak = smoothstep(0.5, 0.0, abs(vUv.x - 0.5)) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
          float a = streak * vAlpha * rainOn * g * 0.42;
          if (a < 0.005) discard;
          vec3 col = mix(vec3(0.75, 0.84, 0.96), vec3(0.42, 0.52, 0.68), clamp(lamps, 0.0, 1.0));
          gl_FragColor = vec4(col * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    live.scene.add(this.mesh);
  }

  update(dt: number, camPos: THREE.Vector3, raining: boolean, indoor: boolean) {
    this.active = raining && !indoor;
    const target = this.active ? 1 : 0;
    this.strength.value += (target - this.strength.value) * (1 - Math.exp(-dt * 4));
    this.mesh.visible = this.strength.value > 0.01; waterUniforms.rain.value += ((raining ? 1 : 0) - waterUniforms.rain.value) * (1 - Math.exp(-dt * 2));
    if (this.mesh.visible) this.center.value.copy(camPos);
  }
  /** the game is left: the rain goes with it */
  stop() { this.active = false; this.strength.value = 0; this.mesh.visible = false; waterUniforms.rain.value = 0; }
}

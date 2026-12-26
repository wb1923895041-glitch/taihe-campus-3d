import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';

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

    // Phase E: Procedural 3D jagged lightning bolt rendered in LivePass during thunderstorms
    const boltPos = new Float32Array(28 * 2 * 3);
    this.boltGeo = new THREE.BufferGeometry();
    this.boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPos, 3));
    this.boltMat = new THREE.ShaderMaterial({
      uniforms: { ...live.uniforms, uFlash: this.flashU },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uFlash; void main(){ if (uFlash <= 0.01) discard; vec3 c = vec3(0.88, 0.95, 1.4) * (1.2 + uFlash); gl_FragColor = vec4(c * uFlash, uFlash); }`,
    });
    this.bolt = new THREE.LineSegments(this.boltGeo, this.boltMat);
    this.bolt.frustumCulled = false;
    this.bolt.renderOrder = 6;
    this.bolt.visible = false;
    live.scene.add(this.bolt);
  }

  storm = false;
  flash = 0;
  private boltGeo: THREE.BufferGeometry;
  private boltMat: THREE.ShaderMaterial;
  private bolt: THREE.LineSegments;
  private flashU = { value: 0 };
  private boltCd = 4.5;
  private thunderWait = -1;

  private strikeBolt(cx: number, cz: number) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 85 + Math.random() * 140;
    let x = cx + Math.cos(ang) * dist, y = 165, z = cz + Math.sin(ang) * dist;
    const arr = this.boltGeo.attributes.position.array as Float32Array;
    let idx = 0;
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      if (idx + 6 > arr.length) return;
      arr[idx++] = ax; arr[idx++] = ay; arr[idx++] = az;
      arr[idx++] = bx; arr[idx++] = by; arr[idx++] = bz;
    };
    for (let i = 0; i < 16; i++) {
      const nx = x + (Math.random() - 0.5) * 14;
      const ny = y - 10.2;
      const nz = z + (Math.random() - 0.5) * 14;
      seg(x, y, z, nx, ny, nz);
      if (i % 4 === 2 && idx + 12 <= arr.length) {
        // Forked side branch
        const bx = nx + (Math.random() - 0.5) * 26, by = ny - 14, bz = nz + (Math.random() - 0.5) * 26;
        seg(nx, ny, nz, bx, by, bz);
        seg(bx, by, bz, bx + (Math.random() - 0.5) * 14, by - 11, bz + (Math.random() - 0.5) * 14);
      }
      x = nx; y = ny; z = nz;
    }
    this.boltGeo.attributes.position.needsUpdate = true;
    this.flash = 1.0;
    this.bolt.visible = true;
    this.thunderWait = 0.28 + Math.random() * 0.55;
  }

  update(dt: number, camPos: THREE.Vector3, raining: boolean, indoor: boolean, onThunder?: (intensity: number) => void) {
    this.active = raining && !indoor;
    const target = this.active ? (this.storm ? 1.45 : 1) : 0;
    this.strength.value += (target - this.strength.value) * (1 - Math.exp(-dt * 4));
    this.mesh.visible = this.strength.value > 0.01;
    if (this.mesh.visible) this.center.value.copy(camPos);

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3.4);
      const flick = this.flash > 0.45 && this.flash < 0.65 ? 0.35 : this.flash;
      this.flashU.value = flick;
      this.bolt.visible = flick > 0.02 && !indoor;
    } else {
      this.flashU.value = 0;
      this.bolt.visible = false;
    }

    if (this.thunderWait > 0) {
      this.thunderWait -= dt;
      if (this.thunderWait <= 0) {
        this.thunderWait = -1;
        onThunder?.(0.75 + Math.random() * 0.35);
      }
    }

    if (this.active && this.storm) {
      this.boltCd -= dt;
      if (this.boltCd <= 0) {
        this.boltCd = 5.5 + Math.random() * 6.5;
        this.strikeBolt(camPos.x, camPos.z);
      }
    } else {
      this.boltCd = Math.min(this.boltCd, 3.0);
    }
  }
}

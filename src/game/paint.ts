import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';

/* Splashes of paint (snow in winter) on the ground, on walls and in rooms. They keep a store of their own, so a painted wall is not wiped by the
   next crash. The oldest goes first. */
const MOST = 180;
const _m = new THREE.Matrix4(), _o = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3();

export class Splats {
  private mesh: THREE.InstancedMesh; private tint: THREE.InstancedBufferAttribute; private n = 0;
  constructor(group: THREE.Object3D, live: LivePass) {
    const g = new THREE.PlaneGeometry(2, 2); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); g.setAttribute('tint', this.tint);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: live.uniforms, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 tint; varying vec4 vT; varying vec2 q; varying vec3 vW, vN, vX, vY; void main(){ q = position.xy; vT = tint; vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vX = normalize(instanceMatrix[0].xyz); vY = normalize(instanceMatrix[1].xyz); vN = normalize(instanceMatrix[2].xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${LIVE_LIGHT} varying vec4 vT; varying vec2 q; varying vec3 vW, vN, vX, vY;
        float h1(float n){ return fract(sin(n * 91.7 + vT.w * 47.3) * 43758.5453); }
        /* one big blot with fingers, drops flung out of it, and on a wall runs that trickle down */
        float height(vec2 p){ float a = atan(p.y, p.x), r = length(p), e = 0.36 + 0.07 * sin(a * 3.0 + vT.w * 20.0) + 0.06 * sin(a * 7.0 + vT.w * 71.0) + 0.045 * sin(a * 13.0 + vT.w * 133.0); float f = smoothstep(e, e - 0.13, r);
          for (int i = 0; i < 11; i++) { float k = float(i), an = k * 0.571 + h1(k) * 0.5, d = 0.46 + 0.42 * h1(k + 20.0), s = 0.035 + 0.05 * h1(k + 40.0); vec2 c = vec2(cos(an), sin(an)), v = p - c * d; v = vec2(dot(v, c) * 0.62, dot(v, vec2(-c.y, c.x))); f = max(f, smoothstep(s, s * 0.35, length(v))); }
          if (abs(vN.y) < 0.5) for (int i = 0; i < 4; i++) { float x = (h1(float(i) + 60.0) - 0.5) * 0.56, l = 0.30 + 0.50 * h1(float(i) + 70.0), w = 0.026 * (1.0 + 0.5 * smoothstep(l - 0.1, l, -p.y)); f = max(f, smoothstep(w, w * 0.3, abs(p.x - x)) * step(p.y, 0.0) * smoothstep(l + 0.03, l - 0.03, -p.y)); }
          return f; }
        void main(){
          float g = hidden(0.06); if (g <= 0.01) discard; float f = height(q); if (f < 0.02) discard; vec2 e = vec2(0.02, 0.0); float dx = height(q + e.xy) - height(q - e.xy), dy = height(q + e.yx) - height(q - e.yx);
          vec3 n = normalize(vN - (vX * dx + vY * dy) * 0.55), ray = normalize(vW - eye); float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW + vN * 0.03, vN) : 0.0; vec3 L = skyC * mix(0.55, 1.0, vN.y * 0.5 + 0.5) + sunC * nl * sh; if (lamps > 0.0) L += lamps * lampLight(vW, vN, 0.0);
          vec3 c = vT.rgb * L * (0.82 + 0.18 * f) + (sunC * sh * 0.5 + skyC * 0.05) * pow(max(dot(n, normalize(dir - ray)), 0.0), 60.0); float a = smoothstep(0.05, 0.4, f) * 0.96 * g; gl_FragColor = vec4(film(c) * a, a); }` }), MOST);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 1; group.add(this.mesh);
  }
  /** c: display colour */
  add(p: THREE.Vector3, n: THREE.Vector3, size: number, c: THREE.Color) {
    const i = this.n++ % MOST, lies = Math.abs(n.y) > 0.9, a = lies ? Math.random() * 6.283 : 0; _u.set(lies ? Math.sin(a) : 0, lies ? 0 : 1, lies ? Math.cos(a) : 0);
    this.mesh.setMatrixAt(i, _m.lookAt(n, _o.set(0, 0, 0), _u).scale(_s.set(size, size, size)).setPosition(p.x + n.x * 0.025, p.y + n.y * 0.025, p.z + n.z * 0.025));
    this.tint.setXYZW(i, c.r * c.r, c.g * c.g, c.b * c.b, Math.random()); this.tint.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true; this.mesh.count = Math.min(MOST, this.n);
  }
  clear() { this.n = this.mesh.count = 0; }
}

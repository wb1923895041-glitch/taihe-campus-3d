import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';

/* The gates of a race: a dark frame over the road with a curtain of light, blue where to go next and gold for the one after it. After those in PR 53. */
const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const BLEND = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export class Arches {
  private two: { g: THREE.Group; m: THREE.ShaderMaterial }[] = [];
  constructor(live: LivePass) {
    const dark = new THREE.ShaderMaterial({ uniforms: { ...live.uniforms }, vertexShader: VERT, ...BLEND, depthWrite: true, fragmentShader: `${LIVE_LIGHT} varying vec2 vUv; void main(){ float g = hidden(0.05); if (g <= 0.01) discard; vec3 c = mix(vec3(0.10, 0.12, 0.16), vec3(0.17, 0.20, 0.27), step(0.5, fract(vUv.x * 8.0 + vUv.y * 8.0))) * (skyC * 0.7 + sunC * 0.45); gl_FragColor = vec4(film(c) * g, g); }` });
    const post = new THREE.CylinderGeometry(0.2, 0.28, 6.6, 10), beam = new THREE.BoxGeometry(12.4, 0.8, 0.44), trim = new THREE.BoxGeometry(11.6, 0.16, 0.5), sheet = new THREE.PlaneGeometry(11.5, 5.9);
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group(), m = new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, next: { value: i ? 0 : 1 }, end: { value: 0 } }, vertexShader: VERT, side: THREE.DoubleSide, ...BLEND, fragmentShader: `${LIVE_LIGHT} uniform float next, end; varying vec2 vUv; void main(){ float g = hidden(0.06); if (g <= 0.01) discard;
        float edge = 1.0 - smoothstep(0.0, 0.16, min(vUv.x, 1.0 - vUv.x)), low = 1.0 - vUv.y, board = step(0.84, vUv.y) * end; vec3 c = mix(vec3(1.1, 0.76, 0.15), vec3(0.2, 1.15, 1.35), next); c = mix(c, vec3(mod(floor(vUv.x * 28.0) + floor(vUv.y * 14.0), 2.0) * 1.2 + 0.06), board);
        float a = max((0.07 + edge * 0.5 + low * low * 0.16) * mix(0.55, 1.0, next), board * 0.9) * g; gl_FragColor = vec4(film(c) * a, a); }` });
      for (const s of [-6, 6]) { const p = new THREE.Mesh(post, dark); p.position.set(s, 3.3, 0); g.add(p); } const b = new THREE.Mesh(beam, dark), t = new THREE.Mesh(trim, m), c = new THREE.Mesh(sheet, m); b.position.y = 6.5; t.position.y = 6.02; c.position.y = 3; g.add(b, t, c); g.renderOrder = 4; g.visible = false; live.scene.add(g); this.two.push({ g, m });
    }
  }
  /** which of the two, where, facing where; `last`: the finish */
  at(i: 0 | 1, p: THREE.Vector3, yaw: number, last: boolean) { const { g, m } = this.two[i]; g.visible = true; g.position.set(p.x, 0.03, p.z); g.rotation.y = yaw; m.uniforms.end.value = last ? 1 : 0; }
  off(i?: 0 | 1) { this.two.forEach((q, k) => { if (i === undefined || i === k) q.g.visible = false; }); }
}

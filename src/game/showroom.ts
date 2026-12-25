import * as THREE from 'three';
import type { LivePass } from '../core/live';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec, isCar } from '../world/vehicles';

/* A vehicle on its own, for the garage of the terminal. It is drawn by the game's own renderer with the very material it has on the street,
   under a light of its own, into a small picture that is then copied to an ordinary canvas: no second graphics context and nothing to compile. */
type Kind = Vehicle['kind'];
const LIGHT = { dir: new THREE.Vector3(0.42, 0.78, 0.46).normalize(), sunC: new THREE.Color(1.5, 1.44, 1.34), skyC: new THREE.Color(0.86, 0.9, 0.98), horizon: new THREE.Color(0.86, 0.9, 0.96), zenith: new THREE.Color(0.34, 0.46, 0.66) };

export class Showroom {
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(24, 2, 0.5, 60); private rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });
  private made = new Map<Kind, THREE.Mesh>(); private white: THREE.DataTexture; private flat = new THREE.Matrix4().makeScale(0, 0, 0); private bytes = new Uint8Array(0);
  private dark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 q; void main(){ q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 q; void main(){ vec2 e = max(abs(q) - vec2(0.42, 0.66), 0.0) / vec2(0.58, 0.34); float k = max(0.0, 1.0 - length(e)); gl_FragColor = vec4(0.0, 0.02, 0.07, k * k * 0.62); }' }));
  constructor(private gl: THREE.WebGLRenderer, private live: LivePass, private traffic: Traffic) {
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true; this.dark.renderOrder = -1; this.scene.add(this.dark);
  }
  private mesh(kind: Kind) {
    let m = this.made.get(kind); if (m) return m; const src = this.traffic.shape(kind), g = new THREE.InstancedBufferGeometry(), one = (k: string, v: number[]) => g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(v), 4));
    for (const k of ['position', 'normal', 'zone', 'hub']) g.setAttribute(k, src.geometry.attributes[k]);
    one('place', [0, 0, 0, 0]); one('paint', [1, 1, 1, 0.3]); one('state', [0.4, 0, 0.42, 0]); one('lie', [0, 0, 0, 0]); one('sway', [0, 0, 0, 0]); g.instanceCount = 1;
    m = new THREE.Mesh(g, src.material); m.frustumCulled = false; this.scene.add(m); this.made.set(kind, m); return m;
  }
  /** yaw: how far it is turned; the canvas is filled in its own size */
  draw(c: HTMLCanvasElement, kind: Kind, paint: string, yaw: number) {
    const dpr = Math.min(2, devicePixelRatio), box = c.getBoundingClientRect(), w = Math.round(box.width * dpr), h = Math.round(box.height * dpr); if (!w || !h) return;
    const me = this.mesh(kind), half = isCar(kind) ? carSpec(kind).L / 2 : 0.95, high = kind === 6 ? 2.8 : isCar(kind) ? carSpec(kind).top.reduce((a, p) => Math.max(a, p[1]), 0) : 1.15, wide = isCar(kind) ? carSpec(kind).W : 0.7;
    this.made.forEach(m => m.visible = m === me); const col = new THREE.Color(paint).convertLinearToSRGB(), at = me.geometry.attributes; (at.paint as THREE.BufferAttribute).setXYZW(0, col.r, col.g, col.b, kind === 5 ? 0.72 : 0.28).needsUpdate = true; (at.place as THREE.BufferAttribute).setW(0, yaw).needsUpdate = true;
    this.dark.scale.set(wide * 1.5, 1, half * 2 * 1.22); this.dark.rotation.y = yaw;
    // far enough back that it fits however it is turned
    const cam = this.cam; cam.aspect = w / h; const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max((half * 1.03 + 0.1) / (t * cam.aspect), (high * 0.62 + half * 0.2) / t) + half * 0.45, up = 0.2;
    cam.position.set(0, high * 0.46 + d * Math.sin(up), d * Math.cos(up)); cam.lookAt(0, high * 0.46, 0); cam.far = d + 20; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.rt.setSize(w, h);
    // the street's light, shadows and depth are set aside for this one picture
    const u = { ...this.live.uniforms, ...this.traffic.shape(kind).material.uniforms } as Record<string, THREE.IUniform>;
    const own: Record<string, unknown> = { tDepth: this.white, tWide: this.white, wideM: this.flat, pinv: cam.projectionMatrixInverse, eye: cam.position, ...LIGHT, lamps: 0, nearOn: 0, winter: 0, res: new THREE.Vector2(w, h) }, was = Object.keys(own).map(k => [u[k], u[k].value] as const);
    const gl = this.gl, target = gl.getRenderTarget(), clear = gl.autoClear, ink = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
    try {
      for (const k in own) u[k].value = own[k]; gl.autoClear = true; gl.setClearColor(0, 0); gl.setRenderTarget(this.rt); gl.render(this.scene, cam);
      if (this.bytes.length !== w * h * 4) this.bytes = new Uint8Array(w * h * 4); gl.readRenderTargetPixels(this.rt, 0, 0, w, h, this.bytes);
    } finally { for (const [q, v] of was) q.value = v; gl.setRenderTarget(target); gl.autoClear = clear; gl.setClearColor(ink, alpha); }
    c.width = w; c.height = h; const g = c.getContext('2d')!, im = g.createImageData(w, h), a = this.bytes, b = im.data;
    for (let y = 0; y < h; y++) for (let x = 0, i = (h - 1 - y) * w * 4, j = y * w * 4; x < w; x++, i += 4, j += 4) { const k = a[i + 3]; if (!k) continue; const f = k < 255 ? 255 / k : 1; b[j] = a[i] * f; b[j + 1] = a[i + 1] * f; b[j + 2] = a[i + 2] * f; b[j + 3] = k; }
    g.putImageData(im, 0, 0);
  }
}

import * as THREE from 'three';

/** Height of whatever stands on the ground, seen from above; keeps the aerial camera out of the buildings. */
export class Roofs {
  private h: Float32Array; private n = 2048; private half = 512; private top = 200;
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hide: THREE.Object3D[]) {
    const { n, half, top } = this, cam = new THREE.OrthographicCamera(-half, half, half, -half, 0, top);
    cam.position.set(0, top, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const rt = new THREE.WebGLRenderTarget(n, n), px = new Uint8Array(n * n * 4), prev = renderer.getRenderTarget(), bg = scene.background;
    const vis = hide.map(o => o.visible); hide.forEach(o => (o.visible = false));
    scene.overrideMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); scene.background = null;
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, n, n, px);
    renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); scene.overrideMaterial = null; scene.background = bg; hide.forEach((o, i) => (o.visible = vis[i])); rt.dispose();
    // three packs depth with the most significant byte in red
    const raw = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) raw[i] = Math.max(0, top * (1 - (px[i * 4] / 256 + px[i * 4 + 1] / 65536 + px[i * 4 + 2] / 16777216)));
    // poles, wires and flags are thin: only what is at least 1.5 m wide counts
    this.h = new Float32Array(n * n);
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { let m = 1e9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) m = Math.min(m, raw[(y + j) * n + x + i]); this.h[y * n + x] = m; }
  }
  at(x: number, z: number) {
    const i = Math.floor((x + this.half) / (2 * this.half) * this.n), j = Math.floor((this.half - z) / (2 * this.half) * this.n);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.h[j * this.n + i];
  }
  private hit(p: THREE.Vector3) { for (const [x, z] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (this.at(p.x + x, p.z + z) > p.y - 0.8) return true; return false; }
  /** Does a building stand between the camera and most of the way to what it looks at? */
  private blocked(pos: THREE.Vector3, target: THREE.Vector3) {
    if (this.hit(pos)) return true;
    const p = new THREE.Vector3(), len = pos.distanceTo(target);
    for (let s = 1; s < len * 0.7; s += 1) { p.lerpVectors(pos, target, s / len); if (this.at(p.x, p.z) > p.y) return true; }
    return false;
  }
  /** Gives the camera a clear view of its target: a little closer if that is enough, otherwise higher, over the roofs. */
  free(pos: THREE.Vector3, target: THREE.Vector3) {
    if (!this.blocked(pos, target)) return;
    const p = new THREE.Vector3();
    for (let k = 0.02; k <= 0.36; k += 0.02) { p.lerpVectors(pos, target, k); if (!this.blocked(p, target)) { pos.copy(p); return; } }
    const o = new THREE.Spherical().setFromVector3(p.copy(pos).sub(target));
    while (o.phi > 0.2) { o.phi -= 0.04; p.setFromSpherical(o).add(target); if (!this.blocked(p, target)) break; }
    pos.copy(p);
  }
}

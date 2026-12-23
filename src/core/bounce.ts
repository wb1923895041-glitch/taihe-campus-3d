import * as THREE from 'three';

/* Light that has been around a corner: how much sky every spot of the campus sees, and what colour the sunny walls and
   paving throw back into the shade. Traced beforehand over the whole model (src/dev/bakelight.ts), one point every 2 m. */
export const GRID = { x0: -186, y0: 0.8, z0: -96, s: 2, nx: 188, ny: 16, nz: 104, hours: [6, 8, 10, 12, 14, 16, 18] };
export const SUN_SCALE = 0.5; // brightest stored bounce

export class Bounce {
  on = false;
  uniforms: Record<string, THREE.IUniform> = { gOn: { value: 0 }, gSky: { value: null }, gBack: { value: null }, gSun: { value: null }, gDir: { value: null } };
  private d!: Uint8Array; private sun!: THREE.Data3DTexture; private dir!: THREE.Data3DTexture; private at = -1;
  async load(b64: string) {
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const p = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const n = GRID.nx * GRID.ny * GRID.nz, blocks = 2 + 2 * GRID.hours.length; let at = 0;
    if (p.length !== n * (blocks * 3 + 1)) throw new Error('light data does not fit the grid');
    const d = this.d = new Uint8Array(n * 4 * blocks).fill(255), nx = GRID.nx;
    for (let k = 0; k < blocks; k++) for (let c = 0; c < (k ? 3 : 4); c++) for (let i = 0, o = k * n * 4 + c; i < n; i += nx) for (let x = 0, v = 0; x < nx; x++, o += 4) { v = (v + p[at++]) & 255; d[o] = v > 127 ? 255 : v * 2; }
    const tex = (a: Uint8Array) => { const t = new THREE.Data3DTexture(a as any, GRID.nx, GRID.ny, GRID.nz); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
    this.uniforms.gSky.value = tex(this.d.subarray(0, n * 4)); this.uniforms.gBack.value = tex(this.d.subarray(n * 4, n * 8));
    this.uniforms.gSun.value = this.sun = tex(new Uint8Array(n * 4)); this.uniforms.gDir.value = this.dir = tex(new Uint8Array(n * 4));
    this.on = true; this.uniforms.gOn.value = 1;
  }
  /** blend the two nearest traced hours */
  setHour(h: number) {
    if (!this.on || Math.abs(h - this.at) < 0.04) return; this.at = h;
    const H = GRID.hours, f = THREE.MathUtils.clamp((h - H[0]) / (H[1] - H[0]), 0, H.length - 1), i = Math.min(Math.floor(f), H.length - 2), k = Math.round((f - i) * 256), n = GRID.nx * GRID.ny * GRID.nz, m = n * 4;
    const a = n * 8 + i * m * 2, b = a + m * 2, d = this.d, s = this.sun.image.data as unknown as Uint8Array, r = this.dir.image.data as unknown as Uint8Array;
    for (let q = 0; q < m; q++) { s[q] = (d[a + q] * (256 - k) + d[b + q] * k) >> 8; r[q] = (d[a + m + q] * (256 - k) + d[b + m + q] * k) >> 8; }
    this.sun.needsUpdate = this.dir.needsUpdate = true;
  }
}
/** `bounce(w, n, sky, sunny)`: sky light and returned sunlight arriving at a spot facing n; false outside the grid. */
export const BOUNCE_GLSL = /* glsl */ `
  precision highp sampler3D; uniform sampler3D gSky, gBack, gSun, gDir; uniform float gOn;
  float bounce(vec3 w, vec3 n, float leaf, out vec3 sky, out vec3 sunny){
    const vec3 lo = vec3(${GRID.x0}.0, ${GRID.y0}, ${GRID.z0}.0), size = vec3(${GRID.nx}.0, ${GRID.ny}.0, ${GRID.nz}.0);
    vec3 g = (w + n * 1.3 * (1.0 - leaf) - lo) / ${GRID.s}.0 + 0.5; g.y = clamp(g.y, 0.5, size.y - 0.5); vec3 u = g / size;
    vec3 e = min(g, size - g); float k = gOn * smoothstep(1.0, 9.0, min(e.x, e.z)) * (1.0 - smoothstep(30.0, 36.0, w.y)); sky = sunny = vec3(0.0); if (k <= 0.0) return 0.0;
    vec4 a = texture(gSky, u); vec3 b = texture(gBack, u).rgb, s = texture(gSun, u).rgb, d = texture(gDir, u).xyz * 2.0 - 1.0; float f = 1.0 - leaf;
    sky = vec3(max(a.x + 2.0 * dot(a.yzw - 0.5, n) * f, 0.0)) + b * b * ${SUN_SCALE};
    sunny = s * s * ${SUN_SCALE} * max(1.0 + 1.6 * dot(d, n) * f, 0.15);
    return k;
  }
  // light goes round more than one corner: pale walls hand it on, so deep courts and lanes are dim, not black
  vec3 skyShare(vec3 gs){ return pow(gs, vec3(0.52)) * 0.91; }
  const float BACK = 2.1;`;

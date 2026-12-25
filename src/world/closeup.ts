import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { canvas, toTex } from '../core/textures';

/* What one only notices from nearby: sashes, handles, gaskets, manholes, gratings, door leaves. It is kept as instances in cells of
   the ground and drawn only around the visitor, so the view from the air costs nothing. */
const CELL = 22, NEAR = 52;
type Shape = 'tuft' | 'bloom' | 'box' | 'cyl' | 'disc' | 'ball' | 'ring' | 'pane';
/** leaves springing from one point, and a five-petalled flower */
export function leaves(n: number, flower: boolean) {
  const pos: number[] = [], nor: number[] = []; let q = 9; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) { const a = flower ? i / n * 6.283 : i * 2.4, up = flower ? 0.16 : 0.1 + 0.95 * rnd(), l = flower ? 1 : 0.65 + 0.4 * rnd(), w = flower ? 0.36 : 0.13 + 0.06 * rnd(), c = Math.cos(a), s = Math.sin(a), h = Math.cos(up) * l, v = Math.sin(up) * l, P = (t: number, e: number) => [c * h * t - s * w * e, v * t - (flower ? 0 : 0.2 * t * t), s * h * t + c * w * e];
    const [o, l1, r1, tip] = [P(0.05, 0), P(0.6, 1), P(0.6, -1), P(1, 0)]; for (const t of [[o, l1, r1], [l1, tip, r1]]) for (const p of t) { pos.push(...p); nor.push(c * 0.3, 0.95, s * 0.3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
const SHAPES: Record<Shape, () => THREE.BufferGeometry> = {
  tuft: () => leaves(26, false), bloom: () => leaves(5, true),
  box: () => new THREE.BoxGeometry(1, 1, 1), cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 14), disc: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 40),
  ball: () => new THREE.SphereGeometry(0.5, 14, 10), ring: () => new THREE.TorusGeometry(0.5, 0.08, 8, 28), pane: () => new THREE.PlaneGeometry(1, 1),
};
const _s = new THREE.Matrix4(), _v = new THREE.Vector3();
type Cell = { x: number; z: number; r: number; parts: Map<string, { mat: THREE.Material; shape: Shape; m: number[]; im?: THREE.InstancedMesh }>; group: THREE.Group };

class Closeup {
  readonly group = new THREE.Group(); private cells = new Map<string, Cell>(); private shapes = new Map<Shape, THREE.BufferGeometry>(); count = 0; /** set while something is built that can be knocked over: gets a way to hide each part */ owner: ((on: boolean) => void)[] | null = null;
  constructor() { this.group.name = 'closeup'; }
  put(mat: THREE.Material, shape: Shape, m: THREE.Matrix4) {
    const e = m.elements, i = Math.floor(e[12] / CELL), j = Math.floor(e[14] / CELL), key = i + ',' + j; let c = this.cells.get(key);
    if (!c) this.cells.set(key, c = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, r: CELL * 0.71, parts: new Map(), group: new THREE.Group() });
    const k = mat.uuid + shape; let p = c.parts.get(k); if (!p) c.parts.set(k, p = { mat, shape, m: [] }); for (let q = 0; q < 16; q++) p.m.push(e[q]); this.count++;
    if (this.owner) { const at = p.m.length / 16 - 1, q = p, own = m.clone(); this.owner.push(on => { if (q.im) { q.im.setMatrixAt(at, on ? own : _s.makeScale(0, 0, 0)); q.im.instanceMatrix.needsUpdate = true; } }); }
  }
  /** a box of size w × h × d at a place given in a frame */
  box(mat: THREE.Material, F: THREE.Matrix4, w: number, h: number, d: number) { this.put(mat, 'box', F.clone().multiply(_s.makeScale(w, h, d))); }
  cyl(mat: THREE.Material, F: THREE.Matrix4, r: number, h: number, shape: 'cyl' | 'disc' = 'cyl') { this.put(mat, shape, F.clone().multiply(_s.makeScale(r * 2, h, r * 2))); }
  ball(mat: THREE.Material, F: THREE.Matrix4, w: number, h = w, d = w) { this.put(mat, 'ball', F.clone().multiply(_s.makeScale(w, h, d))); }
  build() {
    for (const c of this.cells.values()) {
      for (const p of c.parts.values()) {
        let g = this.shapes.get(p.shape); if (!g) this.shapes.set(p.shape, g = SHAPES[p.shape]());
        const n = p.m.length / 16, im = new THREE.InstancedMesh(g, p.mat, n); (im.instanceMatrix.array as Float32Array).set(p.m); p.im = im; im.name = 'closeup'; im.castShadow = false; im.receiveShadow = true; im.matrixAutoUpdate = false; im.computeBoundingSphere(); c.group.add(im);
      }
      c.parts.clear(); c.group.visible = false; this.group.add(c.group);
    }
    return this.group;
  }
  update(eye: THREE.Vector3, walking: boolean) {
    const low = walking || eye.y < 7; /* from the air the pictures rule */ this.group.visible = low; if (!low) return;
    for (const c of this.cells.values()) c.group.visible = _v.set(c.x - eye.x, Math.max(0, eye.y - 20), c.z - eye.z).length() < NEAR + c.r;
  }
}
export const near = new Closeup();

/* ---- materials ---- */
function mk() {
  const iron = (kind: 'round' | 'grate', ch = '') => {
    const { c, g } = canvas(256); g.fillStyle = '#4b4a47'; g.fillRect(0, 0, 256, 256);
    if (kind === 'round') {
      g.strokeStyle = '#75736e'; g.lineWidth = 7; for (const r of [118, 96]) { g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
      g.strokeStyle = '#1f1e1c'; g.lineWidth = 3; for (const r of [123, 90]) { g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
      g.save(); g.beginPath(); g.arc(128, 128, 88, 0, 7); g.clip(); for (let y = -1; y < 13; y++) for (let x = -1; x < 13; x++) { g.save(); g.translate(x * 22 + (y % 2) * 11, y * 20); g.rotate((x + y) % 2 ? 0.8 : -0.8); g.fillStyle = '#7b7974'; g.fillRect(-7, -2.6, 14, 5.2); g.fillStyle = '#23221f'; g.fillRect(-7, 2.6, 14, 1.8); g.restore(); } g.restore();
      g.fillStyle = '#4b4a47'; g.beginPath(); g.arc(128, 128, 34, 0, 7); g.fill(); g.strokeStyle = '#75736e'; g.lineWidth = 4; g.stroke(); g.fillStyle = '#8d8a84'; g.font = '600 40px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 128, 130);
      g.fillStyle = '#161513'; for (const a of [0.4, 3.54]) { g.beginPath(); g.arc(128 + Math.cos(a) * 107, 128 + Math.sin(a) * 107, 6, 0, 7); g.fill(); }
    } else { g.fillStyle = '#6d6b66'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#0f0f0e'; for (let i = 0; i < 9; i++) for (const y of [16, 136]) g.fillRect(16 + i * 25.5, y, 13, 104); g.strokeStyle = '#34322f'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 250); }
    return std({ map: toTex(c, { wrap: false }), roughness: 0.7, metalness: 0.4, snow: 0.6 });
  };
  const blade = (() => { const { c, g } = canvas(128); g.fillStyle = '#8f908c'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#121211'; for (let i = 0; i < 6; i++) g.fillRect(6 + i * 21, 12, 11, 104); return toTex(c); })();
  return {
    rubber: std({ color: 0x17181a, roughness: 0.8, snow: 0 }), handle: std({ color: 0x8b9094, roughness: 0.3, metalness: 0.8, snow: 0 }), steel: std({ color: 0xc4c8ca, roughness: 0.25, metalness: 0.9, snow: 0.1 }),
    dark: std({ color: 0x24272a, roughness: 0.5, metalness: 0.5, snow: 0.1 }), white: std({ color: 0xe8e9e6, roughness: 0.45, snow: 0.1 }), yellow: std({ color: 0xe3b021, roughness: 0.6, snow: 0.2 }), red: std({ color: 0xb8201a, roughness: 0.45, snow: 0.1 }),
    leaf: new THREE.MeshPhysicalMaterial({ color: 0xa9c4c8, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
    rain: iron('round', '雨'), foul: iron('round', '污'), power: iron('round', '电'), grate: iron('grate'), slot: std({ map: blade, roughness: 0.6, metalness: 0.4, snow: 0.6 }), joint: std({ color: 0x4d4b47, roughness: 0.95 }), stain: std({ color: 0x3f3d3a, roughness: 1 }),
    lit: withNightEmissive(std({ color: 0xf2f1ec, emissive: 0xffe3b8, emissiveIntensity: 0, roughness: 0.4, snow: 0 }), 4),
    sensor: std({ color: 0x0c0d0e, roughness: 0.15, metalness: 0.4, snow: 0 }),
  };
}
let _m: ReturnType<typeof mk> | null = null;
export const nm = () => (_m ??= mk());

/** lights over the doors, handed to the lamp table (props.ts) */
export const doorLights: { x: number; y: number; z: number; kind: 0 }[] = [];
/** Two or more sliding sashes in an aluminium window: P gives places on the wall (k along it, height, outwards). */
export function sashes(P: (k: number, y: number, out: number) => THREE.Matrix4, k: number, yb: number, w: number, h: number, top: number, n: number, z: number, frame: THREE.Material) {
  const N = nm(), cw = w / n, y0 = yb + 0.07, y1 = top - 0.025, yc = (y0 + y1) / 2, sh = y1 - y0;
  for (let i = 0; i < n; i++) {
    const x = k - w / 2 + (i + 0.5) * cw, dz = z + (i % 2 ? -0.012 : 0.03), s = i % 2 ? -1 : 1;
    near.box(frame, P(x, y0 + 0.028, dz), cw + 0.03, 0.056, 0.034); near.box(frame, P(x, y1 - 0.024, dz), cw + 0.03, 0.048, 0.034);
    for (const e of [-1, 1]) near.box(frame, P(x + e * (cw / 2 - 0.012), yc, dz), 0.05, sh, 0.034);
    // black seal round the pane
    near.box(N.rubber, P(x, y0 + 0.062, dz), cw - 0.06, 0.012, 0.028); near.box(N.rubber, P(x, y1 - 0.054, dz), cw - 0.06, 0.012, 0.028);
    for (const e of [-1, 1]) near.box(N.rubber, P(x + e * (cw / 2 - 0.043), yc, dz), 0.012, sh - 0.1, 0.028);
    if (n < 3 || i !== 1) near.box(N.dark, P(x + s * (cw / 2 - 0.012), yb + Math.min(sh * 0.5, 0.75), dz + 0.022), 0.022, 0.15, 0.014);
  }
  for (const y of [yb + 0.072, yb + 0.078]) near.box(N.handle, P(k, y, z + (y > yb + 0.075 ? -0.03 : 0.052)), w - 0.1, 0.012, 0.006); // the rails they run on
  for (const e of [-0.3, 0.3]) near.box(N.rubber, P(k + e * w, yb + 0.022, z + 0.052), 0.045, 0.009, 0.004); // weep holes
  void h;
}
/** Glazed leaf of a door standing open; F: at the hinge, x along the leaf, z across it. */
export function doorLeaf(F: THREE.Matrix4, w: number, h: number, frame: THREE.Material) {
  const N = nm(), at = (x: number, y: number, z = 0) => F.clone().multiply(mat4(x, y, z));
  for (const x of [0.035, w - 0.035]) near.box(frame, at(x, h / 2), 0.07, h, 0.045);
  for (const [y, t] of [[0.09, 0.18], [h - 0.05, 0.1]]) near.box(frame, at(w / 2, y), w, t, 0.045);
  near.put(N.leaf, 'pane', at(w / 2, h / 2 + 0.03).multiply(new THREE.Matrix4().makeScale(w - 0.14, h - 0.28, 1)));
  for (const s of [-1, 1]) { near.cyl(N.steel, at(w - 0.16, h * 0.48, s * 0.065), 0.014, 0.62); for (const y of [-0.24, 0.24]) near.box(N.steel, at(w - 0.16, h * 0.48 + y, s * 0.042), 0.018, 0.018, 0.05); near.box(N.red, at(w / 2, h * 0.52, s * 0.004), w - 0.16, 0.05, 0.002); }
  for (const y of [0.25, h / 2, h - 0.25]) near.cyl(N.handle, at(0.0, y, 0.02), 0.014, 0.11);
}
/** Stainless handrail along steps: from the top (F origin) out along +z over `run`, down `drop`. */
export function stairRail(F: THREE.Matrix4, run: number, drop: number) {
  const N = nm(), at = (x: number, y: number, z: number, rx = 0) => F.clone().multiply(mat4(x, y, z, 0, 1, 1, 1, rx)), len = Math.hypot(run, drop), a = Math.atan2(drop, run);
  for (const y of [0.9, 0.5]) { near.cyl(N.steel, at(0, y - drop / 2, run / 2, Math.PI / 2 + a), y > 0.6 ? 0.026 : 0.014, len); near.ball(N.steel, at(0, y, 0), 0.056); near.ball(N.steel, at(0, y - drop, run), 0.056); }
  const n = Math.max(1, Math.round(run / 0.9)); for (let i = 0; i <= n; i++) { const t = i / n; near.cyl(N.steel, at(0, 0.45 - drop * t, run * t), 0.021, 0.9); near.cyl(N.steel, at(0, 0.008 - drop * t, run * t), 0.05, 0.014); }
}
export function wallCamera(F: THREE.Matrix4) { const N = nm(), at = (x: number, y: number, z: number, rx = 0) => F.clone().multiply(mat4(x, y, z, 0, 1, 1, 1, rx)); near.box(N.white, at(0, 0, 0.03), 0.09, 0.09, 0.05); near.box(N.white, at(0, -0.02, 0.12), 0.03, 0.03, 0.2); near.box(N.white, at(0, -0.06, 0.24, 0.25), 0.085, 0.08, 0.24); near.cyl(N.sensor, at(0, -0.09, 0.36, Math.PI / 2 + 0.25), 0.03, 0.02); }

/** Covers and gratings in the ground, survey-free world places: x, z, height of the paving there. */
export function manhole(x: number, z: number, y: number, kind: 'rain' | 'foul' | 'power', r = 0.36) {
  const N = nm(), a = (x * 7 + z * 3) % 6; near.cyl(N.joint, mat4(x, y + 0.001, z), r + 0.13, 0.008, 'disc'); near.cyl(N.dark, mat4(x, y + 0.003, z), r + 0.03, 0.01, 'disc'); near.cyl(N[kind], mat4(x, y + 0.006, z, a), r, 0.012, 'disc');
}
export function gully(x: number, z: number, y: number, ry: number) { const N = nm(); near.box(N.joint, mat4(x, y + 0.001, z, ry), 0.92, 0.008, 0.56); near.box(N.grate, mat4(x, y + 0.004, z, ry), 0.78, 0.012, 0.42); }

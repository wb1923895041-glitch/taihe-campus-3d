import * as THREE from 'three';
import { mat4 } from '../core/batch';
import { std } from '../core/materials';
import { near, nm } from './closeup';

/* Things one walks past: lamps, benches, bins, gates, stone lions, panelled doors. */
export type Add = (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, opt?: any) => unknown;
/** Things the generated pictures show but the school's photographs do not (black lanterns, stone lions, a silver gate): blocks stand in for
    them while the depth of the pictures is taken, so that they are not painted onto what is really there. */
export const pictured: { x: number; z: number; w: number; h: number; d: number; y?: number; ry?: number }[] = [];
/** places rebuilt from photographs after the pictures were made (at most 8): the pictures are not painted on them. behind: nor on what is seen past them, where the outline has changed a lot */
export const rebuilt: { box: THREE.Box3; behind: boolean }[] = [];
export const rebuiltAt = (x: number, z: number, w: number, d: number, h: number, behind = true) => { rebuilt.push({ behind, box: new THREE.Box3(new THREE.Vector3(x - w / 2, -0.2, z - d / 2), new THREE.Vector3(x + w / 2, h, z + d / 2)) }); };
export const pictureBlocks = () => { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial(); for (const p of pictured) { const b = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), m); b.position.set(p.x, (p.y ?? 0) + p.h / 2, p.z); b.rotation.y = p.ry ?? 0; g.add(b); } g.updateMatrixWorld(true); return g; };
const lathe = (p: [number, number][], n = 16) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), n);
const small = { cast: false };

let POST: THREE.BufferGeometry | null = null, MAST: THREE.BufferGeometry | null = null;
/** The garden lamps of the school (photograph of the fountain garden): white post, brass crown of curved arms, upright magnolia-bud lamps. */
let BUD: THREE.BufferGeometry | null = null, URN: THREE.BufferGeometry | null = null, ARM: THREE.BufferGeometry | null = null, BRASS: THREE.Material | null = null, WHITE: THREE.Material | null = null;
export const GARDEN_LAMP_Y = 4.25;
export function gardenPost(add: Add, x: number, z: number, glow: THREE.Material) {
  WHITE ??= std({ color: 0xe4e4df, roughness: 0.42, snow: 0.2 }); BRASS ??= std({ color: 0xa88a4e, roughness: 0.42, metalness: 0.75, snow: 0.3 });
  POST ??= lathe([[0, 0], [0.17, 0], [0.17, 0.05], [0.13, 0.09], [0.125, 0.5], [0.085, 0.58], [0.075, 0.66], [0.058, 3.62], [0, 3.62]], 20);
  URN ??= lathe([[0, 3.58], [0.075, 3.6], [0.1, 3.66], [0.065, 3.74], [0.05, 3.82], [0.085, 3.92], [0.12, 4.0], [0.07, 4.08], [0.04, 4.2], [0.07, 4.26], [0.075, 4.29], [0, 4.29]], 16);
  BUD ??= lathe([[0, 0], [0.045, 0.01], [0.082, 0.08], [0.09, 0.15], [0.072, 0.25], [0.035, 0.34], [0, 0.385]], 12);
  ARM ??= new THREE.TubeGeometry(new THREE.CubicBezierCurve3(new THREE.Vector3(0.05, 3.92, 0), new THREE.Vector3(0.22, 3.78, 0), new THREE.Vector3(0.42, 3.82, 0), new THREE.Vector3(0.4, 4.08, 0)), 12, 0.017, 7);
  add(POST, WHITE, mat4(x, 0, z)); add(URN, BRASS, mat4(x, 0, z)); add(BUD, glow, mat4(x, 4.28, z, 0, 1.15, 1.15, 1.15), small);
  const cup = lathe([[0, 0], [0.03, 0], [0.06, 0.045], [0.062, 0.065], [0, 0.065]], 10);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a), k = Math.sin(a); add(ARM, BRASS, mat4(x, 0, z, a), small); add(cup, BRASS, mat4(x + c * 0.4, 4.06, z - k * 0.4), small); add(BUD, glow, mat4(x + c * 0.4, 4.11, z - k * 0.4), small); }
}
/** Street light: flanged tapering mast, curved arm, flat lamp head. */
export function streetMast(add: Add, x: number, z: number, ry: number, metal: THREE.Material, glow: THREE.Material) {
  MAST ??= lathe([[0, 0], [0.22, 0], [0.22, 0.04], [0.13, 0.06], [0.125, 0.9], [0.11, 1.0], [0.065, 7.6], [0, 7.62]], 12); add(MAST, metal, mat4(x, 0, z));
  const F = mat4(x, 0, z, ry), P = (t: number) => [1.05 * t, 7.5 + 0.42 * Math.sin(t * Math.PI / 2)]; for (let i = 0; i < 5; i++) { const [a, b] = P(i / 5), [c, d] = P((i + 1) / 5), l = Math.hypot(c - a, d - b); add(new THREE.CylinderGeometry(0.036, 0.04, l + 0.02, 8), metal, F.clone().multiply(mat4((a + c) / 2, (b + d) / 2, 0, 0, 1, 1, 1, 0, Math.atan2(d - b, c - a) - Math.PI / 2))); }
  add(new THREE.BoxGeometry(0.72, 0.07, 0.3), metal, F.clone().multiply(mat4(1.4, 7.92, 0))); add(new THREE.BoxGeometry(0.42, 0.05, 0.2), metal, F.clone().multiply(mat4(1.35, 7.975, 0)), small); add(new THREE.BoxGeometry(0.56, 0.02, 0.24), glow, F.clone().multiply(mat4(1.44, 7.877, 0)), small);
  near.box(nm().handle, F.clone().multiply(mat4(0, 0.55, 0.124)), 0.12, 0.3, 0.012); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; near.cyl(nm().handle, mat4(x + Math.cos(a) * 0.175, 0.065, z + Math.sin(a) * 0.175), 0.016, 0.05); }
}
/** Slatted park bench with cast ends; it looks along its own +z. */
export function bench(add: Add, x: number, z: number, ry: number, wood: THREE.Material, metal: THREE.Material, y = 0.1) {
  const at = (a: number, b: number, c: number, rx = 0) => mat4(x, y, z, ry).multiply(mat4(a, b, c, 0, 1, 1, 1, rx)), W = 1.75;
  for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(W, 0.035, 0.074), wood, at(0, 0.43 - 0.006 * i * (4 - i) * 0.7, -0.18 + i * 0.092));
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(W, 0.072, 0.03), wood, at(0, 0.54 + i * 0.094, -0.262 - i * 0.022, -0.23));
  for (const e of [-1, 0, 1]) { const k = e * (W / 2 - 0.12);
    add(new THREE.BoxGeometry(0.045, 0.045, 0.5), metal, at(k, 0.395, 0)); add(new THREE.BoxGeometry(0.045, 0.52, 0.04), metal, at(k, 0.64, -0.3, -0.23)); add(new THREE.BoxGeometry(0.045, 0.42, 0.045), metal, at(k, 0.2, 0.2, -0.1)); add(new THREE.BoxGeometry(0.045, 0.42, 0.045), metal, at(k, 0.2, -0.22, 0.14)); add(new THREE.BoxGeometry(0.06, 0.03, 0.56), metal, at(k, 0.015, 0), small);
    if (e) { add(new THREE.BoxGeometry(0.05, 0.03, 0.44), metal, at(k, 0.66, -0.02)); add(new THREE.BoxGeometry(0.04, 0.24, 0.04), metal, at(k, 0.54, 0.17)); }
    for (let i = 0; i < 5; i++) near.cyl(nm().handle, at(k, 0.449 - 0.006 * i * (4 - i) * 0.7, -0.18 + i * 0.092), 0.008, 0.006); }
}
let BINS: THREE.Material[] | null = null;
/** A pair of sorting bins under one roof. */
export function bins(add: Add, x: number, z: number, ry: number, metal: THREE.Material, y = 0.03) {
  BINS ??= [0x2f6fb0, 0x5c6266].map(c => std({ color: c, roughness: 0.45, metalness: 0.2, snow: 0.4 })); const at = (a: number, b: number, c: number, rx = 0) => mat4(x, y, z, ry).multiply(mat4(a, b, c, 0, 1, 1, 1, rx));
  for (const e of [-1, 1]) { add(new THREE.BoxGeometry(0.4, 0.68, 0.36), BINS[e > 0 ? 1 : 0], at(e * 0.23, 0.45, 0)); near.box(nm().rubber, at(e * 0.23, 0.68, 0.182), 0.27, 0.12, 0.006); near.box(nm().white, at(e * 0.23, 0.46, 0.182), 0.16, 0.16, 0.004); near.box(BINS[e > 0 ? 1 : 0], at(e * 0.23, 0.46, 0.185), 0.1, 0.1, 0.003); near.cyl(nm().handle, at(e * 0.23 + 0.15, 0.3, 0.183, Math.PI / 2), 0.012, 0.012); near.box(nm().rubber, at(e * 0.23, 0.15, 0.182), 0.36, 0.008, 0.004); }
  for (const e of [-1, 0, 1]) add(new THREE.BoxGeometry(0.035, 0.98, 0.3), metal, at(e * 0.45, 0.49, 0)); add(new THREE.BoxGeometry(1.02, 0.035, 0.48), metal, at(0, 1.0, 0, 0.08)); add(new THREE.BoxGeometry(0.94, 0.03, 0.34), metal, at(0, 0.09, 0), small);
}
/** Folding electric gate, pushed together or drawn out: F at its near end, running along +x. */
export function foldGate(add: Add, F: THREE.Matrix4, len: number, metal: THREE.Material, dark: THREE.Material, spikes = false) {
  const n = Math.max(2, Math.round(len / 0.42)), s = len / n, at = (x: number, y: number, z: number, rz = 0, rx = 0) => F.clone().multiply(mat4(x, y, z, 0, 1, 1, 1, rx, rz)), a = Math.atan2(0.62, s), dl = Math.hypot(0.62, s);
  for (let i = 0; i <= n; i++) { const x = i * s; for (const e of [-1, 1]) add(new THREE.BoxGeometry(0.045, 1.42, 0.03), metal, at(x, 0.83, e * 0.2)); if (spikes) for (const e of [-1, 1]) add(new THREE.ConeGeometry(0.032, 0.2, 4), metal, at(x, 1.64, e * 0.2), small); else add(new THREE.CylinderGeometry(0.03, 0.03, 0.43, 8).rotateX(Math.PI / 2), metal, at(x, 1.55, 0)); for (const y of [0.16, 0.8]) add(new THREE.BoxGeometry(0.03, 0.03, 0.4), metal, at(x, y, 0), small);
    if (i % 2 === 0) for (const e of [-1, 1]) add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12).rotateX(Math.PI / 2), dark, at(x, 0.06, e * 0.2), small);
    if (i < n) for (const e of [-1, 1]) for (const y of [0.5, 1.14]) for (const d of [-1, 1]) add(new THREE.BoxGeometry(dl, 0.022, 0.012), metal, at(x + s / 2, y, e * (0.222 + (d > 0 ? 0.012 : 0)), d * a), small);
    if (i < n) for (const e of [-1, 1]) for (const y of [0.5, 1.14]) near.cyl(nm().handle, at(x + s / 2, y, e * 0.24, 0, Math.PI / 2), 0.016, 0.02); }
  // the drive at the end
  add(new THREE.BoxGeometry(0.62, 1.5, 0.52), metal, at(-0.36, 0.83, 0)); add(new THREE.BoxGeometry(0.66, 0.08, 0.56), dark, at(-0.36, 1.6, 0)); for (const e of [-1, 1]) { near.box(nm().sensor, at(-0.36, 1.2, e * 0.262), 0.46, 0.18, 0.006); near.box(nm().red, at(-0.36, 0.86, e * 0.262), 0.5, 0.05, 0.005); near.box(nm().yellow, at(-0.36, 0.3, e * 0.262), 0.5, 0.1, 0.005); near.box(nm().dark, at(-0.36, 0.55, e * 0.262), 0.3, 0.2, 0.004); }
  add(new THREE.BoxGeometry(len + 1.2, 0.012, 0.05), dark, at(len / 2, 0.035, -0.2), small); add(new THREE.BoxGeometry(len + 1.2, 0.012, 0.05), dark, at(len / 2, 0.035, 0.2), small);
}
/** Pair of timber leaves: lattice above, carved panels below. F: middle of the threshold on the wall face, +z outwards. */
export function panelDoor(add: Add, F: THREE.Matrix4, w: number, h: number, wood: THREE.Material, bars: THREE.Material, back: THREE.Material, stone: THREE.Material) {
  const at = (x: number, y: number, z: number) => F.clone().multiply(mat4(x, y, z)), box = (m: THREE.Material, x: number, y: number, z: number, a: number, b: number, c: number) => add(new THREE.BoxGeometry(a, b, c), m, at(x, y, z), small);
  box(back, 0, h / 2, 0.02, w, h, 0.03); box(wood, 0, h - 0.07, 0.1, w + 0.02, 0.14, 0.16); for (const e of [-1, 1]) box(wood, e * (w / 2 - 0.06), h / 2, 0.1, 0.12, h, 0.16); box(stone, 0, 0.06, 0.12, w + 0.3, 0.12, 0.26);
  const n = 4, cw = (w - 0.24) / n, y0 = 0.13, H = h - 0.27; for (let i = 0; i < n; i++) { const x = -w / 2 + 0.12 + (i + 0.5) * cw, q = 0.06;
    for (const e of [-1, 1]) box(wood, x + e * (cw / 2 - q / 2 - 0.004), y0 + H / 2, 0.075, q, H, 0.055); for (const [t, k] of [[0.03, 0.06], [0.36, 0.06], [0.45, 0.05], [0.97, 0.06]]) box(wood, x, y0 + H * t, 0.075, cw - 0.01, k, 0.055);
    box(wood, x, y0 + H * 0.195, 0.052, cw - 0.1, H * 0.28, 0.03); box(bars, x, y0 + H * 0.195, 0.07, cw - 0.2, H * 0.2, 0.02); box(wood, x, y0 + H * 0.405, 0.055, cw - 0.1, H * 0.06, 0.03);
    const a = y0 + H * 0.47, b = y0 + H * 0.95, m = 7; for (let k = 1; k < 4; k++) box(bars, x - cw / 2 + 0.05 + (cw - 0.1) * k / 4, (a + b) / 2, 0.068, 0.018, b - a, 0.022); for (let k = 1; k < m; k++) box(bars, x, a + (b - a) * k / m, 0.066, cw - 0.1, 0.018, 0.022); }
  for (const e of [-1, 1]) near.put(nm().handle, 'ring', at(e * 0.09, y0 + H * 0.4, 0.115).multiply(new THREE.Matrix4().makeScale(0.11, 0.11, 0.11)));
}
/** Lettering cut from metal: the same cut-out in a stack of thin layers. */
export function raised(add: Add, g: THREE.BufferGeometry, m: THREE.Material, F: THREE.Matrix4, depth = 0.07, n = 5) { for (let i = 0; i < n; i++) add(g, m, F.clone().multiply(mat4(0, 0, depth * i / (n - 1))), small); }

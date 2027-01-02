import * as THREE from 'three';
import { WORLD_LIMIT } from '../world/roadplan';
import { sampleWind3D } from './flight';

/* Falling, flying a wingsuit and hanging under a canopy: where somebody in the air goes and how he lies in the air. No pictures in here, so that
   it can be run without a page. +yaw turns left; `side` and a bank to the right are positive; a nose that points down is a positive pitch. */
export type SkyMode = null | 'freefall' | 'wingsuit' | 'chute';
export type Air = {
  vel: THREE.Vector3; yaw: number; /** of the wing or of the falling body, radians */ bank: number; nose: number; /** seconds in this way of flying */ t: number;
  /** the canopy: 0 in its bag, 1 a wing; how long that takes; both toggles, 0 up, 1 right down */ open: number; takes: number; left: number; right: number;
  /** lift and drag of the wingsuit, per speed squared */ lift: number; drag: number; /** the wings of the suit, 0 folded, 1 full of air */ spread: number; /** pulled up just above the ground */ flare: boolean;
};
export const newAir = (): Air => ({ vel: new THREE.Vector3(), yaw: 0, bank: 0, nose: 1.45, t: 0, open: 0, takes: 2, left: 0, right: 0, lift: 0, drag: 0, spread: 0, flare: false });

export const G = 9.8;
const EDGE = WORLD_LIMIT - 40, /** a body belly down falls no faster, m/s */ FALL = 53, gust = new THREE.Vector3(), { clamp, lerp } = THREE.MathUtils, near = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
/** lift and drag at which the suit flies steadily: gliding, diving, slow with the nose up. Speed and angle follow from them. */
const steady = (v: number, ratio: number) => { const a = Math.atan(1 / ratio); return { lift: G * Math.cos(a) / (v * v), drag: G * Math.sin(a) / (v * v) }; };
const GLIDE = steady(30, 3.1), DIVE = steady(50, 2.1), SLOW = steady(21, 2.6);

/** height at which a canopy must be thrown, so that it is open in time */
export const pullAt = (fall: number) => Math.max(26, 8 + fall * 1.75);
/** the lowest a wingsuit gets before its canopy comes out by itself */
export const lastChance = (fall: number) => Math.max(5, fall * 1.1 - 2.5);
/** begins another way of flying */
export function enter(a: Air, mode: Exclude<SkyMode, null>, high: number) {
  a.t = 0; a.flare = false; if (mode !== 'chute') { a.open = a.left = a.right = 0; if (mode === 'wingsuit') { a.lift = GLIDE.lift; a.drag = GLIDE.drag * 0.5; a.spread = 0; } return; }
  // the slider lets it open slowly from a fast fall, and quickly when there is little height left
  a.open = 0; a.takes = clamp(high / Math.max(-a.vel.y + 4, 8) * 0.62, 0.75, 2.4);
}

/** one step; `high`: metres above ground or roof */
export function stepSky(mode: Exclude<SkyMode, null>, pos: THREE.Vector3, a: Air, go: number, side: number, high: number, dt: number, wind = 0, time = 0) {
  const h = Math.min(dt, 0.05), v = a.vel; a.t += h; go = clamp(go, -1, 1); side = clamp(side, -1, 1);
  if (mode === 'freefall') {
    a.bank += (side * 0.32 - a.bank) * near(h, 3.5); a.yaw -= a.bank * 2.4 * h; a.nose += (1.5 + go * 0.3 - a.nose) * near(h, 3); a.spread = Math.max(0, a.spread - h * 3);
    const V = v.length(), k = G / (FALL * FALL) * V, s = Math.sin(a.yaw), c = Math.cos(a.yaw), push = go * Math.min(6, 2.5 + 0.09 * V);
    v.y -= (G + k * v.y) * h; v.x += (s * push - v.x * (k + 0.16)) * h; v.z += (c * push - v.z * (k + 0.16)) * h;
  } else if (mode === 'wingsuit') {
    a.spread = Math.min(1, a.spread + h / 0.7); const to = go > 0 ? DIVE : go < 0 ? SLOW : GLIDE, e = near(h, 2.6), w = Math.abs(go); a.lift += (lerp(GLIDE.lift, to.lift, w) - a.lift) * e; a.drag += (lerp(GLIDE.drag, to.drag, w) - a.drag) * e;
    a.bank += (side * 0.85 - a.bank) * near(h, 2.8); let u = Math.hypot(v.x, v.z); const was = Math.atan2(v.x, v.z), V = Math.hypot(u, v.y), q = V * V;
    // just out of the door there is too little wind for any lift: the suit gets going sooner than a real one would
    const help = Math.exp(-a.t / 1.6) * a.spread * clamp((32 - V) / 14, 0, 1), L = Math.min(a.lift * q * (1 + 2.2 * help), 2.5 * G) * Math.cos(a.bank * 0.55), D = a.drag * q * (1 - 0.6 * help) * (high < 16 ? 0.68 : 1), /* close to the ground the air carries better: that makes skimming it worth while */ i = V > 0.1 ? 1 / V : 0;
    u = Math.max(0, u + ((-v.y * L - u * D) * i + 7 * help) * h); v.y += ((u * L - v.y * D) * i - G) * h;
    const dir = u > 2 && a.t > 0.4 ? a.yaw : lerpTurn(u > 2 ? was : a.yaw, a.yaw, near(h, 5)); a.yaw -= Math.tan(a.bank) * G * 1.7 / Math.max(V, 20) * h; v.x = Math.sin(dir) * u; v.z = Math.cos(dir) * u;
    a.nose += (1.45 + Math.atan2(-v.y, Math.max(u, 1)) * 0.75 - (a.lift > GLIDE.lift ? 0.16 : 0) - a.nose) * near(h, 3.2);
  } else {
    a.spread = Math.max(0, a.spread - h * 2.5); a.open = Math.min(1, a.open + h / a.takes); const flies = THREE.MathUtils.smoothstep(a.open, 0.55, 1), s = Math.sin(a.yaw), c = Math.cos(a.yaw);
    if (a.open > 0.8 && high < 3.4 && v.y < 0) a.flare = true; else if (high > 6.5) a.flare = false; // it was a roof, and he has sailed past it
    const brake = a.flare ? 1 : Math.max(0, -go) * 0.55, pull = (x: number) => clamp(brake + Math.max(0, x) * (a.flare ? 0.1 : 0.62), 0, 1) * flies; a.right += (pull(side) - a.right) * near(h, a.flare ? 3.2 : 4.5); a.left += (pull(-side) - a.left) * near(h, a.flare ? 3.2 : 4.5);
    a.bank += (side * (a.flare ? 0.12 : go > 0 ? 0.78 : 0.68) * flies - a.bank) * near(h, 2.4); let u = v.x * s + v.z * c, x = v.x * c - v.z * s;
    const fast = a.flare ? 2.2 : go > 0 ? lerp(9.4, 13.2, go) : lerp(9.4, 5.6, -go), sink = a.flare ? 1.0 : go > 0 ? lerp(3.7, 5.9, go) : lerp(3.7, 2.9, -go);
    // speed that is taken away turns into lift, speed that is missing costs height: that is what a flare is
    const spare = clamp((u - fast) * (go < 0 || a.flare ? 0.5 : 0.2), -1, 4), want = -clamp(sink / Math.pow(Math.cos(a.bank), 1.6) - spare * flies, 0.45, 9);
    const swing = flies < 1 ? Math.min(9, Math.max(0, u - 13) * 0.6) * THREE.MathUtils.smoothstep(a.open, 0.1, 0.4) : 0; // thrown at the speed of a wingsuit it swings him up
    const catchIt = a.open * a.open * 5 + swing * 0.4, most = 30 * a.open + 4; v.y += clamp((want + swing - v.y) * (flies >= 1 ? 2.6 : catchIt), -G, most) * h - G * (1 - THREE.MathUtils.smoothstep(a.open, 0.1, 0.7)) * h;
    const slow = 1 - Math.exp(-h * (flies < 1 ? 1.6 * a.open : a.flare ? 0.85 : 0.8)); u += (fast - u) * slow; x += -x * near(h, 1 + 2 * flies); v.x = s * u + c * x; v.z = c * u - s * x; a.yaw -= Math.tan(a.bank) * G / Math.max(Math.abs(u), 6.5) * h;
    if (high < 9) v.y = Math.max(v.y, -1.4 - Math.sqrt(2 * 16 * Math.max(0, high - 0.5))); // never hard on the ground, however late it opened
    a.nose += ((go > 0 ? 0.16 : 0.05) * flies - Math.max(0, u - fast) * 0.035 - (a.flare ? 0.1 : 0) - a.nose) * near(h, 2.5);
  }
  if (wind > 0.02) { sampleWind3D(pos.x, pos.y, pos.z, time, wind * 0.72, gust); v.x += gust.x * h; v.z += gust.z * h; }
  pos.addScaledVector(v, h); pos.x = clamp(pos.x, -EDGE, EDGE); pos.z = clamp(pos.z, -EDGE, EDGE);
}
function lerpTurn(a: number, b: number, k: number) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k; }
const Q = new THREE.Quaternion(), E = new THREE.Euler(), ALONG = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0);
/** turns a figure: his heading, then a bank about the way he flies, then belly down by `hang` radians. `q` gets the turn */
export function lieOn(s: { yaw: number; tip?: { x: number; y: number } }, yaw: number, hang: number, bank: number, q = new THREE.Quaternion()) {
  q.setFromEuler(E.set(0, yaw, 0)).multiply(Q.setFromAxisAngle(ALONG, bank)).multiply(Q.setFromAxisAngle(ACROSS, hang)); E.setFromQuaternion(q, 'YXZ'); s.yaw = E.y; s.tip = { x: E.x, y: E.z };
}

import { createNoise2D, createNoise3D } from 'simplex-noise';

/* Customized Simplex-Noise 2D/3D procedural physics & camera turbulence kit
   (built on jwagner/simplex-noise.js, MIT).
   Provides deterministic continuous multi-octave 3D atmospheric wind turbulence,
   GDC-style trauma² camera shake, and high-speed asphalt micro-vibration. */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noise2D = createNoise2D(mulberry32(19380501));
const noise3D = createNoise3D(mulberry32(20250901));

/** Continuous 2-octave 3D atmospheric wind gust vector (m/s²) at world (x, y, z) and time t */
export function sampleWind3D(
  x: number,
  y: number,
  z: number,
  t: number,
  intensity: number,
  out: { x: number; y: number; z: number },
) {
  if (intensity <= 0.001) {
    out.x = out.y = out.z = 0;
    return out;
  }
  const sx = x * 0.014, sy = y * 0.022, sz = z * 0.014, st = t * 0.48;
  // Primary low-frequency shear + high-frequency gust octave
  const gx = noise3D(sx + st, sy, sz) * 0.72 + noise3D(sx * 2.4 + st * 2.1, sy * 2.2, sz * 2.4) * 0.28;
  const gy = noise3D(sx, sy + st * 1.15, sz + 31.7) * 0.65 + noise3D(sx * 2.2, sy * 2.5 + st * 2.4, sz * 2.2) * 0.35;
  const gz = noise3D(sx + 17.3, sy, sz + st) * 0.72 + noise3D(sx * 2.4, sy * 2.2, sz * 2.4 + st * 2.1) * 0.28;
  out.x = gx * 6.4 * intensity;
  out.y = gy * 2.6 * intensity;
  out.z = gz * 6.4 * intensity;
  return out;
}

/** Organic cinema camera trauma shake (quadratic trauma curve × continuous 2D Simplex noise) */
export function sampleCameraShake(trauma: number, t: number) {
  const k = Math.min(1, Math.max(0, trauma));
  const sq = k * k;
  const f = t * 19;
  return {
    pitch: noise2D(f, 1.3) * 0.032 * sq,
    yaw: noise2D(f, 7.7) * 0.024 * sq,
    roll: noise2D(f, 15.1) * 0.042 * sq,
    dy: noise2D(f * 1.3, 23.9) * 0.075 * sq,
  };
}

/** Subtle road-surface micro-undulation torque/grip ripple at world (x, z) */
export function sampleRoadRipple(x: number, z: number) {
  return noise2D(x * 0.35, z * 0.35) * 0.65 + noise2D(x * 1.1, z * 1.1) * 0.35;
}

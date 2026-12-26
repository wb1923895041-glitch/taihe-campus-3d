import confetti from 'canvas-confetti';

/* Customized Celebration VFX Director (powered by catdad/canvas-confetti, ISC).
   Fires themed hardware-smooth particle bursts on GT Race Victory, Achievement Unlock,
   12 Sky Rings Grand Slam, and the 《太和风暴》 Campaign Finale. */

const TAIHE_GOLD = ['#ffcf3f', '#f59e0b', '#38bdf8', '#1c3f95', '#ffffff'];
const GT_NEON = ['#22d3ee', '#facc15', '#f43f5e', '#a855f7', '#4ade80'];

function safeFire(opts: confetti.Options) {
  try {
    void confetti({ disableForReducedMotion: true, zIndex: 30, ...opts });
  } catch {
    /* headless / non-canvas environment */
  }
}

/** Twin side-cannon celebration for GT Racing League Podium / Victory */
export function celebrateRaceWin(firstPlace: boolean) {
  const colors = firstPlace ? GT_NEON : TAIHE_GOLD;
  safeFire({ particleCount: firstPlace ? 70 : 38, angle: 60, spread: 58, origin: { x: 0.05, y: 0.72 }, colors });
  safeFire({ particleCount: firstPlace ? 70 : 38, angle: 120, spread: 58, origin: { x: 0.95, y: 0.72 }, colors });
  if (firstPlace) {
    setTimeout(() => safeFire({ particleCount: 55, spread: 85, startVelocity: 42, origin: { x: 0.5, y: 0.55 }, colors }), 260);
  }
}

/** Golden starburst when unlocking an achievement or completing a mission */
export function celebrateAchievement() {
  safeFire({
    particleCount: 44,
    spread: 72,
    startVelocity: 32,
    ticks: 130,
    origin: { x: 0.5, y: 0.24 },
    colors: TAIHE_GOLD,
  });
}

/** Multi-salvo grand finale celebration for Campaign Chapter 4 & 12 Sky Rings Grand Slam */
export function celebrateGrandFinale() {
  const salvos = [0, 320, 680, 1080];
  salvos.forEach((delay, idx) => {
    setTimeout(() => {
      safeFire({
        particleCount: 65,
        angle: idx % 2 === 0 ? 58 : 122,
        spread: 68,
        startVelocity: 48,
        origin: { x: idx % 2 === 0 ? 0.08 : 0.92, y: 0.78 },
        colors: idx % 2 === 0 ? TAIHE_GOLD : GT_NEON,
      });
    }, delay);
  });
}

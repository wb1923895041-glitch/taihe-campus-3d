import * as THREE from 'three';
import type { Noises } from './fx';

/* Phase D: GTA V-style 3-step Cloud-Zoom Switch Camera + Letterbox Cutscene Director.
   Takes temporary camera control during fast-travel, campaign chapter intros, and festival finales. */

export type CutShot = {
  from: [number, number, number];
  to: [number, number, number];
  look: [number, number, number];
  dur: number;
  caption?: string;
};

type ZoomState = {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  step: number;
  swapped: boolean;
  onArrive?: () => void;
  onDone?: () => void;
};

type CutState = {
  shots: CutShot[];
  idx: number;
  t: number;
  onDone?: () => void;
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

export class Cinema {
  private zoom: ZoomState | null = null;
  private cut: CutState | null = null;
  caption = '';

  constructor(private noise: Noises) {}

  get active() { return !!(this.zoom || this.cut); }
  get isCutscene() { return !!this.cut; }

  /** Trigger GTA V signature 3-step cloud-zoom aerial transition */
  cloudZoom(from: THREE.Vector3, to: THREE.Vector3, onArrive?: () => void, onDone?: () => void) {
    this.cut = null;
    this.caption = '';
    document.body.classList.remove('cinema');
    this.zoom = {
      from: from.clone(),
      to: to.clone(),
      t: 0,
      step: 0,
      swapped: false,
      onArrive,
      onDone,
    };
    this.noise.cloudZoom(0);
  }

  /** Play a multi-shot letterbox cinematic cutscene */
  playCutscene(shots: CutShot[], onDone?: () => void) {
    if (!shots.length) { onDone?.(); return; }
    this.zoom = null;
    this.cut = { shots, idx: 0, t: 0, onDone };
    this.caption = shots[0].caption ?? '';
    document.body.classList.add('cinema');
  }

  skip() {
    if (this.cut) {
      const done = this.cut.onDone;
      this.cut = null;
      this.caption = '';
      document.body.classList.remove('cinema');
      done?.();
      return true;
    }
    if (this.zoom) {
      if (!this.zoom.swapped) this.zoom.onArrive?.();
      const done = this.zoom.onDone;
      this.zoom = null;
      done?.();
      return true;
    }
    return false;
  }

  clear() {
    this.zoom = null;
    this.cut = null;
    this.caption = '';
    document.body.classList.remove('cinema');
  }

  /** Returns true while Cinema owns the camera this frame */
  update(dt: number, cam: THREE.PerspectiveCamera): boolean {
    if (this.zoom) {
      const z = this.zoom;
      z.t += dt;
      // 7-beat GTA V rhythm: 0.0-0.9s rise (3 steps), 0.9-1.55s high glide, 1.55-2.45s plunge (3 steps)
      const DUR = 2.45;
      const u = THREE.MathUtils.clamp(z.t / DUR, 0, 1);

      // Rhythmic audio beats
      const beatTimes = [0.28, 0.56, 1.55, 1.85, 2.15];
      if (z.step < beatTimes.length && z.t >= beatTimes[z.step]) {
        this.noise.cloudZoom(z.step < 2 ? z.step + 1 : 4 - z.step);
        z.step++;
      }

      if (!z.swapped && z.t >= 1.18) {
        z.swapped = true;
        z.onArrive?.();
      }

      // Compute stepped vertical altitude curve (iconic 3-tier jump up and down)
      const tier = (p: number) => {
        const s = Math.floor(p * 3) / 3;
        const f = THREE.MathUtils.smoothstep((p * 3) % 1, 0, 0.45);
        return (s + f / 3);
      };

      let x: number, y: number, zv: number, lookY: number;
      if (z.t < 0.9) {
        const p = tier(z.t / 0.9);
        x = z.from.x;
        zv = z.from.z;
        y = THREE.MathUtils.lerp(Math.max(4, z.from.y + 4), 175, p);
        lookY = z.from.y;
      } else if (z.t < 1.55) {
        const p = THREE.MathUtils.smoothstep((z.t - 0.9) / 0.65, 0, 1);
        x = THREE.MathUtils.lerp(z.from.x, z.to.x, p);
        zv = THREE.MathUtils.lerp(z.from.z, z.to.z, p);
        y = 175 + Math.sin(p * Math.PI) * 18;
        lookY = THREE.MathUtils.lerp(z.from.y, z.to.y, p);
      } else {
        const p = tier(Math.min(1, (z.t - 1.55) / 0.9));
        x = z.to.x;
        zv = z.to.z;
        y = THREE.MathUtils.lerp(175, Math.max(4.5, z.to.y + 4.5), p);
        lookY = z.to.y;
      }

      cam.position.set(x - 4, y, zv + 6);
      cam.lookAt(x, lookY, zv);
      if (Math.abs(cam.fov - 58) > 0.1) { cam.fov += (58 - cam.fov) * (1 - Math.exp(-dt * 6)); cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();

      if (u >= 1) {
        const done = z.onDone;
        this.zoom = null;
        done?.();
      }
      return true;
    }

    if (this.cut) {
      const c = this.cut;
      const sh = c.shots[c.idx];
      c.t += dt;
      const u = THREE.MathUtils.clamp(c.t / Math.max(0.5, sh.dur), 0, 1);
      const sm = THREE.MathUtils.smoothstep(u, 0, 1);
      _a.set(...sh.from);
      _b.set(...sh.to);
      _c.set(...sh.look);
      cam.position.lerpVectors(_a, _b, sm);
      cam.lookAt(_c);
      if (Math.abs(cam.fov - 50) > 0.1) { cam.fov += (50 - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
      this.caption = sh.caption ?? '';

      if (u >= 1) {
        c.idx++;
        c.t = 0;
        if (c.idx >= c.shots.length) {
          const done = c.onDone;
          this.cut = null;
          this.caption = '';
          document.body.classList.remove('cinema');
          done?.();
        }
      }
      return true;
    }

    return false;
  }
}

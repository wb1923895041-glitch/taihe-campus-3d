import * as THREE from 'three';
import type { LivePass } from '../core/live';
import type { XZ } from './nav';
import { Beacon } from './fx';
import './guide.css';

/* Shows in the world itself where to go: a mark on the screen over the place (at the edge when it lies elsewhere), a ring before the door of
   the house when the place is a room, and arrows on the floor from that door to the room. The yellow line is drawn on the small map only. */

const N = 11, GAP = 1.15, UP = new THREE.Vector3(0, 1, 0);
export type Aim = {
  /** what the mark stands over */ at: { x: number; y: number; z: number } | null; name: string; /** metres to go */ far: number;
  /** the door to go in by, while he is outside */ door: XZ | null;
  /** the way to lay arrows on, from where he stands */ way: XZ[] | null; me: THREE.Vector3; floor: (x: number, z: number, y: number) => number;
};

/** the point of a way nearest to somebody and how far off it is, looked for among the first `far` metres: down a staircase the way passes below itself, and the flight under his feet must not count */
export function onWay(w: XZ[], x: number, z: number, far: number): [number, number] {
  let k = 0, bd = 1e9, run = 0; for (let i = 0; i < Math.min(w.length, 60) && run <= far; i++) { const d = Math.hypot(w[i][0] - x, w[i][1] - z); if (d < bd) { bd = d; k = i; } if (i + 1 < w.length) run += Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]); } return [k, bd];
}

export class Guide {
  private gate: Beacon; private arrows: THREE.InstancedMesh; private mark = document.createElement('div'); private was = ''; private t = 0;
  private v = new THREE.Vector3(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private one = new THREE.Vector3();
  constructor(ui: HTMLElement, live: LivePass) {
    this.gate = new Beacon(live); this.mark.id = 'g-mark'; this.mark.hidden = true; this.mark.innerHTML = '<i></i><span></span>'; ui.prepend(this.mark);
    const s = new THREE.Shape(); s.moveTo(0, 0.3); s.lineTo(0.24, -0.02); s.lineTo(0.24, -0.2); s.lineTo(0, 0.1); s.lineTo(-0.24, -0.2); s.lineTo(-0.24, -0.02);
    // the shape points along +y; laid on the floor it points along +z
    this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffcf3f', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), N);
    this.arrows.frustumCulled = false; this.arrows.visible = false; this.arrows.renderOrder = 3; live.scene.add(this.arrows);
  }
  off() { this.gate.off(); this.arrows.visible = false; if (!this.mark.hidden) this.mark.hidden = true; }

  update(dt: number, cam: THREE.PerspectiveCamera, a: Aim) {
    this.t += dt; if (a.door) this.gate.at(a.door[0], a.floor(a.door[0], a.door[1], 0.3), a.door[1], 1.1, 3.4); else this.gate.off();
    this.lay(a); this.point(cam, a);
  }

  private lay(a: Aim) {
    const w = a.way; if (!w || w.length < 2) { this.arrows.visible = false; return; }
    let [k] = onWay(w, a.me.x, a.me.z, 3);
    let y = a.me.y, run = 0, next = 0.9 + (this.t * 0.9) % GAP, n = 0;
    for (; k + 1 < w.length && n < N; k++) {
      const [x0, z0] = w[k], dx = w[k + 1][0] - x0, dz = w[k + 1][1] - z0, l = Math.hypot(dx, dz); if (l < 1e-4) continue;
      while (next <= run + l && n < N) {
        const u = (next - run) / l, x = x0 + dx * u, z = z0 + dz * u, fade = Math.min(1, (n + 0.6) / 1.2, (N - n) / 3); y = a.floor(x, z, y);
        // over a few points the way is smoother than from one to the next
        const e = w[Math.min(w.length - 1, k + 3)]; this.q.setFromAxisAngle(UP, Math.atan2(e[0] - x0, e[1] - z0));
        this.arrows.setMatrixAt(n++, this.m.compose(this.v.set(x, y + 0.045, z), this.q, this.one.setScalar(fade * 1.2))); next += GAP;
      }
      y = a.floor(w[k + 1][0], w[k + 1][1], y); run += l;
    }
    this.arrows.count = n; this.arrows.visible = n > 0; this.arrows.instanceMatrix.needsUpdate = true;
  }

  private point(cam: THREE.PerspectiveCamera, a: Aim) {
    const p = a.at; if (!p) { this.mark.hidden = true; return; }
    const v = this.v.set(p.x, p.y, p.z).applyMatrix4(cam.matrixWorldInverse), behind = v.z > -0.1; v.applyMatrix4(cam.projectionMatrix); if (behind) { v.x = -v.x; v.y = -Math.abs(v.y); if (Math.hypot(v.x, v.y) < 1) v.multiplyScalar(2 / Math.max(0.01, Math.hypot(v.x, v.y))); }
    const X = 0.9, T = 0.6, B = -0.42, out = behind || Math.abs(v.x) > X || v.y > T || v.y < B; // clear of the clock above and the map below
    if (!out && a.far < 5) { this.mark.hidden = true; return; }
    const dx = v.x, dy = v.y; let x = THREE.MathUtils.clamp(v.x, -X, X), y = THREE.MathUtils.clamp(v.y, B, T); if (behind && Math.abs(dx) < X) x = dx < 0 ? -X : X;
    const W = innerWidth, H = innerHeight, edge = 1 - 190 / W; x = THREE.MathUtils.clamp(x, -edge, edge); if ((x * 0.5 + 0.5) * W < 370) y = Math.max(y, 1 - (H - 250) / H * 2); if ((x * 0.5 + 0.5) * W > W - 230) y = Math.min(y, 1 - 190 / H * 2); const turn = out ? Math.round(Math.atan2((dx - x || dx) * W, (dy - y) * H || 1e-3) * 180 / Math.PI) : 180;
    const key = `translate(${((x * 0.5 + 0.5) * W).toFixed(0)}px,${((0.5 - y * 0.5) * H).toFixed(0)}px)|${turn}|${a.name}|${Math.round(a.far)}`; this.mark.hidden = false; if (key === this.was) return; this.was = key;
    this.mark.style.transform = key.slice(0, key.indexOf('|')); this.mark.classList.toggle('out', out); (this.mark.firstChild as HTMLElement).style.transform = `rotate(${turn}deg)`;
    (this.mark.lastChild as HTMLElement).textContent = `${a.name ? a.name + '　' : ''}${Math.round(a.far)} 米`;
  }
}

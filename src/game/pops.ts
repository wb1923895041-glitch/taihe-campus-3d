import * as THREE from 'three';

/* Short words that rise from the spot where something just happened: a count, a doubled point, "全倒". They are part of the page, not of the
   picture, and there are never more than a dozen of them. */
const MOST = 12, _v = new THREE.Vector3();
type Pop = { el: HTMLElement; at: THREE.Vector3; t: number; life: number; key: string };

export class Pops {
  private root = document.createElement('div'); private list: Pop[] = [];
  constructor(ui: HTMLElement, private camera: THREE.Camera) { this.root.id = 'g-pops'; ui.append(this.root); }
  /** size 1 is a plain number, 2 fills the eye. A word with the same `key` takes the place of the last one, so that a count goes on in one spot. */
  say(text: string, at: THREE.Vector3, size = 1, ink = '#fff', key = '') {
    let p = key ? this.list.find(q => q.key === key) : undefined;
    if (!p) { if (this.list.length >= MOST) this.list.shift()!.el.remove(); p = { el: document.createElement('b'), at: new THREE.Vector3(), t: 0, life: 1, key }; this.root.append(p.el); this.list.push(p); }
    p.at.copy(at); p.t = 0; p.life = 0.85 + size * 0.3; p.el.textContent = text; p.el.style.fontSize = `${Math.round(17 + size * 11)}px`; p.el.style.color = ink;
  }
  clear() { for (const p of this.list) p.el.remove(); this.list = []; }
  update(dt: number) {
    if (!this.list.length) return; const W = innerWidth, H = innerHeight;
    this.list = this.list.filter(p => {
      if ((p.t += dt) > p.life) { p.el.remove(); return false; } const k = p.t / p.life; _v.copy(p.at).project(this.camera); if (_v.z > 1) { p.el.style.opacity = '0'; return true; }
      // whatever happens beside the picture is told at its edge
      const x = THREE.MathUtils.clamp((_v.x * 0.5 + 0.5) * W, 70, W - 70), y = THREE.MathUtils.clamp((0.5 - _v.y * 0.5) * H, 190, H - 190) - 46 * (1 - (1 - k) ** 3), s = 1 + 0.45 * Math.exp(-p.t * 14);
      p.el.style.opacity = String(k < 0.7 ? 1 : (1 - k) / 0.3); p.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${s.toFixed(3)})`; return true;
    });
  }
}

/* What the pilot sees under load: held at high positive G the edges of the view go grey and close in (as the blood leaves the eyes),
   held at negative G the view goes red. It builds up over seconds and clears again when the load comes off; it never goes fully dark,
   so the game stays playable. Tune it here. */
export const G_VISION = {
  /** G above which the grey starts to build, and how many seconds of 2 G beyond that bring it in fully */ greyFrom: 6.5, greyBuild: 3.2,
  /** negative G beyond which the red starts to build, and its build time */ redFrom: -1.8, redBuild: 2.2,
  /** seconds for the view to clear once the load is gone */ clear: 1.6,
  /** the darkest the view gets, 0…1 */ most: 0.82,
};

export class GVision {
  private grey = 0; private red = 0; private el: HTMLDivElement; private was = '';
  constructor(root: HTMLElement) {
    const e = this.el = document.createElement('div');
    e.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:17;opacity:0';
    root.append(e);
  }
  /** `g`: load factor now; `on`: false on the ground or out of the jet, so the view clears */
  update(dt: number, g: number, on: boolean) {
    const k = G_VISION;
    const toward = (v: number, want: number, up: number) => want > v ? Math.min(want, v + dt / up) : Math.max(want, v - dt / k.clear);
    this.grey = toward(this.grey, on ? Math.min(1, Math.max(0, (g - k.greyFrom) / 2)) : 0, k.greyBuild);
    this.red = toward(this.red, on ? Math.min(1, Math.max(0, (k.redFrom - g) / 1.5)) : 0, k.redBuild);
    const grey = this.grey * this.grey * (3 - 2 * this.grey), red = this.red * this.red * (3 - 2 * this.red);
    const a = Math.max(grey, red) * k.most, inner = Math.round(62 - 40 * Math.max(grey, red)); // the clear middle shrinks as it builds
    const css = a < 0.01 ? 'none' : red > grey
      ? `radial-gradient(circle at 50% 50%, rgba(150,10,10,${(a * 0.35).toFixed(2)}) ${inner}%, rgba(110,0,0,${a.toFixed(2)}) 100%)`
      : `radial-gradient(circle at 50% 50%, rgba(20,20,22,0) ${inner}%, rgba(12,12,14,${a.toFixed(2)}) 100%)`;
    if (css !== this.was) { this.was = css; this.el.style.background = css; this.el.style.opacity = a < 0.01 ? '0' : '1'; }
  }
}

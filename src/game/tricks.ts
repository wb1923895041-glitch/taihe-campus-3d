import type { Drive } from './drive';

/* What a driver does in the air and sideways, told trick by trick. Knows nothing of the screen or of credits. */
export type Trick = { kind: 'jump' | 'drift'; label: string; detail: string; /** credits before the combo is counted in */ pay: number; /** metres: how far the jump went over the ground, or how long the slide was */ far: number; air: number; peak: number; flips: number; clean: boolean };
const TURN = Math.PI * 2, whole = (a: number) => Math.floor((Math.abs(a) + 0.9) / TURN); // nearly round counts, it rights itself for the rest
const TIMES = ['', '', '双重', '三重', '四重', '五重'];

export class Tricks {
  private from: { x: number; z: number } | null = null; private air = 0; private peak = 0; private over = 0; private side = 0; private spin = 0; private slid = 0; private still = 0;
  /** where it last left the ground */ readonly off = { x: 0, z: 0 };
  /** what is going on right now, for the screen; empty when nothing is */ live = '';
  reset() { this.from = null; this.air = this.peak = this.over = this.side = this.spin = this.slid = this.still = 0; this.live = ''; }

  /** names of the turns made so far */
  private turns() {
    const n: string[] = [], f = whole(this.over), s = whole(this.side), y = Math.floor((Math.abs(this.spin) + 0.5) / Math.PI);
    if (f) n.push(`${TIMES[f] ?? f + ' 重'}${this.over > 0 ? '前' : '后'}空翻`); if (s) n.push(`${TIMES[s] ?? s + ' 重'}侧滚`); if (y && !f && !s) n.push(`转体 ${y * 180}°`); return n;
  }

  update(dt: number, d: Drive): Trick | null {
    const p = d.body.pos; this.live = '';
    if (d.airborne) {
      if (!this.from) { this.from = { x: p.x, z: p.z }; this.off.x = p.x; this.off.z = p.z; this.air = this.peak = 0; }
      this.air += dt; this.peak = Math.max(this.peak, d.airPeak); this.over = d.turned.x; this.spin = d.turned.y; this.side = d.turned.z;
      if (this.air > 0.35) this.live = ['🚀 腾空 ' + this.air.toFixed(1) + ' 秒', ...this.turns()].join('　'); return null;
    }
    if (this.from) {
      const far = Math.hypot(p.x - this.from.x, p.z - this.from.z), turned = this.turns(), all = whole(this.over) + whole(this.side), air = this.air, peak = this.peak, up = Math.cos(d.body.lie?.x ?? 0) * Math.cos(d.body.lie?.y ?? 0), clean = up > 0.94 && !d.scraped, flips = clean && far > 5 ? all : 0, names = flips || clean && !all ? turned : [];
      this.reset(); d.airTime = d.airPeak = 0;
      if (all && !flips && far > 5) return { kind: 'jump', label: '💥 差一点！', detail: `${turned.join(' + ')}没站稳，早点松开空格就能自动摆正`, pay: 5, far, air, peak, flips: 0, clean };
      if ((air > 0.5 && peak > 0.9 && (far > 6 || peak > 3) || flips && air > 0.4) && !all === !flips) {
        const good = clean && up > 0.985 && d.blow.hard < 3; return { kind: 'jump', label: names.length ? `🚀 ${names.join(' + ')}！` : '🚀 特技飞跃！', detail: `滞空 ${air.toFixed(1)} 秒 · 最高 ${peak.toFixed(1)} 米 · 飞出 ${far.toFixed(0)} 米${good ? ' · 平稳落地' : ''}`, pay: Math.min(40, Math.round(8 + peak * 4 + air * 8)) + Math.min(60, flips * 20) + (names.length && good ? 10 : 0), far, air, peak, flips, clean };
      }
      return null;
    }
    // a slide: short gaps between two bends still count as the same one
    if (d.drifting || d.slide[1] > 1.3) { this.still = 0; this.slid = d.driftDist; } else this.still += dt;
    if (this.slid > 6) this.live = `💨 漂移 ${Math.round(this.slid)} 米`;
    if (this.still > 0.55 && d.driftDist) {
      const far = this.slid; this.slid = 0; d.driftDist = 0; this.live = '';
      if (far > 14) return { kind: 'drift', label: far > 90 ? '💨 漂移大师！' : '💨 极限漂移！', detail: `连续甩尾 ${Math.round(far)} 米`, pay: Math.min(45, Math.round(9 + far * 0.4)), far, air: 0, peak: 0, flips: 0, clean: true };
    }
    return null;
  }
}

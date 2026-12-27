import * as THREE from 'three';
import type { LivePass } from '../core/live';
import { Beacon, type Noises } from './fx';
import type { Mission } from './missions';
import type { XZ } from './nav';

/* What the contests against the clock, for points and for a place have in common: a card that says in one line what counts, three-two-one, the clock with
   the medal that can still be had, how one stands at every gate, a mark on the screen where to go, and the result. R starts the same thing again at once.
   play.ts does the steps of the job itself; nothing here moves the camera. */
export type Trial = { /** time: the faster the better; show: points until the time is up; place: against others */ kind: 'time' | 'show' | 'place'; /** in one line, what counts */ rule: string; keys: string;
  /** what one sits in, and where it waits; without a place: on the grid of the race, or on the pad */ ride: 4 | 5 | 'heli'; at?: [sx: number, sy: number]; /** degrees, 0 = south, 90 = east */ yaw?: number;
  /** gold, silver, bronze: seconds, points or places */ goals: [number, number, number]; /** show: how long */ sec?: number; /** the road outside is closed for it, or nearly so */ road?: 'empty' | 'few' };
type Record_ = { best: number; /** 1 gold to 3 bronze, 0 none */ medal: number; /** seconds at each gate */ splits: number[] };
export type Prize = { medal: number; /** better than the medal had before */ better: boolean; first: boolean; record: boolean };

const KEY = 'taihe-trial', NAMES = ['', '金牌', '银牌', '铜牌'], CHAIN = 8;
/** a gate missed by less than that counts, but costs time */
export const WIDE = 17, FINE = 2;
export const tenths = (s: number) => { const t = Math.max(0, Math.round(s * 10)); return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`; };
const el = (id: string, ui: HTMLElement) => { const e = document.createElement('div'); e.id = id; e.className = 'empty'; ui.append(e); return e; };

export class Trials {
  private m: Mission | null = null; private phase: 'card' | 'count' | 'run' | 'over' = 'over'; private count = 0; private shown = -1; private endT = 0;
  time = 0; score = 0; place = 0; private chain = 0; private chainT = 0; private did = new Map<string, number>(); private last = ''; private lastT = 0;
  private splits: number[] = []; private far: number[] = []; private gap: { text: string; good: boolean } | null = null; private told = 4;
  private all: Record<string, Record_> = {}; private next: Beacon; private box: Record<'card' | 'hud' | 'mid' | 'mark', HTMLElement>; private text: Record<string, string> = {}; private p = new THREE.Vector3();
  constructor(live: LivePass, private ui: HTMLElement, private noise: Noises) {
    try { this.all = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* private window */ }
    this.next = new Beacon(live); this.box = { hud: el('t-hud', ui), mid: el('t-mid', ui), mark: el('t-mark', ui), card: el('t-card', ui) };
  }
  private put(id: keyof Trials['box'], html: string) { if (this.text[id] === html) return; this.text[id] = html; const e = this.box[id]; e.innerHTML = html; e.classList.toggle('empty', !html); }
  get on() { return !!this.m; }
  /** nobody drives off yet */ get held() { return !!this.m && (this.phase === 'card' || this.phase === 'count'); }
  get waiting() { return !!this.m && this.phase === 'card'; }
  get show() { return this.m?.trial!.kind === 'show' && this.phase === 'run'; }
  /** show: the time is up */ get out() { return !!this.m && this.m.trial!.kind === 'show' && this.time >= this.m.trial!.sec!; }

  /** far: metres from the start to each gate; quick: tried just now, no card */
  begin(m: Mission, far: number[], quick: boolean) {
    this.m = m; this.time = this.score = this.place = this.chain = this.chainT = 0; this.did.clear(); this.last = ''; this.splits = []; this.far = far; this.gap = null; this.told = 4; this.shown = -1; this.endT = 0; this.phase = quick ? 'count' : 'card'; this.count = 2.4; this.ui.classList.add('trial');
    const t = m.trial!, was = this.all[m.id]; this.put('hud', ''); if (quick) { this.put('card', ''); return; }
    this.put('card', `<h2>${m.name}</h2><p>${t.rule}</p>${this.medals(t, was?.medal ?? 0)}${was ? `<small>你的最好成绩　${this.say(t, was.best)}</small>` : ''}<p class="t-keys">${t.keys}</p><b>按 <kbd>W</kbd> 开始</b>`);
  }
  private say(t: Trial, v: number) { return t.kind === 'time' ? tenths(v) : t.kind === 'show' ? `${v} 分` : `第 ${v} 名`; }
  private medals(t: Trial, had: number) { return `<ul>${t.goals.map((g, i) => `<li class="m${i + 1}${had && had <= i + 1 ? ' had' : ''}"><i></i>${NAMES[i + 1]}<b>${t.kind === 'time' ? tenths(g) : t.kind === 'show' ? g + ' 分' : `第 ${g} 名`}</b></li>`).join('')}</ul>`; }
  /** the player is ready */
  go() { if (this.phase !== 'card' || !this.m) return; this.phase = 'count'; this.put('card', ''); if (this.m.trial!.kind === 'place') this.phase = 'run'; /* the race counts down itself */ }
  quit() { this.m = null; this.phase = 'over'; this.next.off(); for (const k of ['hud', 'mid', 'mark'] as const) this.put(k, ''); if (this.endT <= 0) this.put('card', ''); this.ui.classList.remove('trial'); }

  update(dt: number, going: boolean) {
    if (this.endT > 0 && ((this.endT -= dt) <= 0 || (going && this.endT < 4.5))) { this.endT = 0; if (!this.m) this.put('card', ''); }
    if (!this.m) return; if (this.phase === 'card') { if (going) this.go(); return; }
    if (this.phase === 'count') { this.count -= dt; const n = Math.ceil(this.count / 0.8); if (n !== this.shown) { this.shown = n; if (n > 0) { this.put('mid', String(n)); this.noise.ping(); } } if (this.count <= 0) { this.phase = 'run'; this.put('mid', '冲！'); this.noise.combo(4); } return; }
    if (this.phase !== 'run') return; this.time += dt; if (this.time > 0.8) this.put('mid', ''); this.lastT -= dt; if (this.chainT > 0 && (this.chainT -= dt) <= 0) this.chain = 0; this.hud();
  }

  /** through a gate, or past it */
  gate(i: number, missed: boolean) {
    if (!this.m || this.m.trial!.kind !== 'time') return; if (missed) this.time += FINE; this.splits[i] = this.time; const was = this.all[this.m.id], n = this.far.length, gold = this.m.trial!.goals[0], own = was?.splits.length === n, aim = own ? was!.splits[i] : gold * this.far[i] / (this.far[n - 1] || 1), d = this.time - aim;
    this.gap = { text: `${missed ? `漏门 +${FINE} 秒　` : ''}比${own ? '你的最好' : '金牌'}${d < 0 ? '快' : '慢'} ${Math.abs(d).toFixed(1)} 秒`, good: d <= 0 && !missed }; if (missed) this.noise.fail(); else this.noise.combo(Math.min(5, 1 + Math.floor(5 * i / n)));
  }
  /** show: a trick is worth `pay` credits elsewhere; here ten times as many points, more in a row, less when it is always the same. What it came to */
  trick(name: string, pay: number): string {
    if (!this.show) return ''; const n = this.did.get(name) ?? 0; this.did.set(name, n + 1); this.chain = Math.min(5, this.chain + 1); this.chainT = CHAIN; const got = Math.round(pay * 10 * (1 + (this.chain - 1) * 0.5) / (n + 1) / 10) * 10; this.score += got;
    this.last = `+${got}${n ? '　重复动作，分数打折' : ''}`; this.lastT = 2.6; return `+${got} 分`;
  }
  private hud() {
    const m = this.m!, t = m.trial!; if (t.kind === 'place') return; // see life.ts
    const v = t.kind === 'time' ? this.time : this.score, k = t.kind === 'time' ? t.goals.findIndex(g => v <= g) + 1 : 0;
    if (t.kind === 'time') { if (k !== this.told) { if (this.told !== 4) this.noise.bump(5); this.told = k; } const a = k ? t.goals[k - 1] : 1, b = k > 1 ? t.goals[k - 2] : 0;
      this.put('hud', `<b>${tenths(v)}</b><i class="m${k}"><u style="width:${k ? Math.round(100 - (v - b) / (a - b) * 100) : 0}%"></u></i><span>${k ? `${NAMES[k]}还剩 ${(a - v).toFixed(1)} 秒` : '没有奖牌了，按 R 重来'}</span>${this.gap ? `<em class="${this.gap.good ? 'good' : 'bad'}">${this.gap.text}</em>` : ''}`);
    } else { const left = Math.max(0, t.sec! - this.time), have = t.goals.findIndex(g => v >= g) + 1, want = have ? have - 1 : 3, g = want ? t.goals[want - 1] : 0, from = have ? t.goals[have - 1] : 0;
      this.put('hud', `<b class="${left < 10 ? 'late' : ''}">${left ? tenths(left) : '最后一个动作！'}</b><strong>${v} 分</strong><i class="m${want || 1}"><u style="width:${want ? Math.round((v - from) / (g - from) * 100) : 100}%"></u></i><span>${want ? `再得 ${g - v} 分就是${NAMES[want]}` : '金牌到手，继续刷新纪录'}</span>${this.lastT > 0 ? `<em class="${this.last.includes('打折') ? 'bad' : 'good'}">${this.last}</em>` : this.chainT > 0 ? `<em class="good">连着做 ×${(1 + Math.min(4, this.chain) * 0.5).toFixed(1)}　${this.chainT.toFixed(1)} 秒</em>` : ''}`); }
  }
  /** the gate after the next one, paler */
  ahead(x: number, y: number, z: number, r: number) { this.next.at(x, y, z, r, 2.2, '#4aa8ff'); } alone() { this.next.off(); }

  /** an arrow at the edge of the screen, or a mark over the place itself */
  mark(cam: THREE.PerspectiveCamera, to: THREE.Vector3 | null, me: THREE.Vector3, high = false) {
    if (!to || this.held) { this.put('mark', ''); return; } const d = Math.round(Math.hypot(to.x - me.x, to.z - me.z)), up = Math.round(to.y - me.y); this.p.copy(to).applyMatrix4(cam.matrixWorldInverse); const back = this.p.z > 0; this.p.applyMatrix4(cam.projectionMatrix); let x = this.p.x, y = this.p.y; if (back) { x = -x; y = -1; }
    const out = back || Math.abs(x) > 0.9 || Math.abs(y) > 0.8; if (out) { const k = Math.min(0.9 / Math.max(Math.abs(x), 1e-3), 0.62 / Math.max(Math.abs(y), 1e-3)); x *= k; y *= k; }
    if (!out && d < 14) { this.put('mark', ''); return; } this.put('mark', `<i style="transform:rotate(${out ? Math.round(Math.atan2(x, y) * 180 / Math.PI) : 180}deg)"></i><b>${d} 米</b>${high && Math.abs(up) > 4 ? `<small>${up > 0 ? '升高' : '降低'} ${Math.abs(up)} 米</small>` : ''}`); this.box.mark.style.transform = `translate(-50%, -50%) translate(${((x + 1) * 50).toFixed(1)}vw, ${((1 - y) * 50).toFixed(1)}vh)`;
  }

  /** done; `take`: seconds off for a good landing */
  finish(take = 0): Prize {
    const m = this.m!, t = m.trial!, v = t.kind === 'time' ? Math.max(1, Math.round((this.time - take) * 10) / 10) : t.kind === 'show' ? this.score : this.place, less = t.kind !== 'show', was = this.all[m.id], medal = t.goals.findIndex(g => less ? v <= g : v >= g) + 1, record = !was || (less ? v < was.best : v > was.best), better = !!medal && (!was?.medal || medal < was.medal);
    this.all[m.id] = { best: record ? v : was.best, medal: better ? medal : was?.medal ?? 0, splits: record ? this.splits : was.splits }; try { localStorage.setItem(KEY, JSON.stringify(this.all)); } catch { /* private window */ }
    const want = medal ? medal - 1 : 3, g = want ? t.goals[want - 1] : 0, more = !want ? '' : t.kind === 'time' ? `再快 ${(v - g + 0.05).toFixed(1)} 秒就是${NAMES[want]}` : t.kind === 'show' ? `再多 ${g - v} 分就是${NAMES[want]}` : `再超一辆就是${NAMES[want]}`;
    this.card = { medal, value: this.say(t, v), more, note: `${record && was ? '新纪录！比上次' + (t.kind === 'time' ? `快 ${(was.best - v).toFixed(1)} 秒` : t.kind === 'show' ? `多 ${v - was.best} 分` : '名次高') : was ? `最好成绩 ${this.say(t, Math[less ? 'min' : 'max'](v, was.best))}` : ''}${take ? `　落地精准 −${take} 秒` : ''}` }; this.name = m.name;
    return { medal, better, first: !was, record };
  }
  private card: { medal: number; value: string; more: string; note: string } | null = null; private name = '';
  /** the result, after quit() */
  result(pay: number) { const c = this.card; if (!c) return; this.card = null; this.endT = 9; this.put('card', `<h2>${this.name}</h2><div class="t-win m${c.medal}"><i></i><span>${c.medal ? NAMES[c.medal] : '跑完全程'}</span><strong>${c.value}</strong></div>${c.more ? `<p>${c.more}</p>` : ''}${c.note ? `<small>${c.note}</small>` : ''}<small>学分 +${pay}</small><b><kbd>R</kbd> 马上再来一次</b>`); }
  hush() { this.endT = 0; if (!this.m) this.put('card', ''); }

  /** for the terminal */
  about(m: Mission): { best: string; medal: string; goals: string } | null { const t = m.trial, r = this.all[m.id]; return t ? { best: r ? this.say(t, r.best) : '', medal: NAMES[r?.medal ?? 0], goals: t.goals.map((g, i) => `${NAMES[i + 1][0]} ${this.say(t, g)}`).join('，') } : null; }
}

/** the way driven in the last seconds, so that one can stand again where the run-up began */
export class Track {
  private list: { x: number; z: number; yaw: number; t: number; far: number }[] = []; private t = 0; private due = 0; private far = 0; private was: XZ = [0, 0];
  reset() { this.list = []; this.due = 0; }
  note(dt: number, x: number, z: number, yaw: number, down: boolean) { this.t += dt; this.far += Math.min(3, Math.hypot(x - this.was[0], z - this.was[1])); this.was = [x, z]; if (!down || (this.due -= dt) > 0) return; this.due = 0.2; this.list.push({ x, z, yaw, t: this.t, far: this.far }); if (this.list.length > 110) this.list.shift(); }
  /** `run` metres of the way before the place, and nothing in the way there; the newest that will do */
  back(x: number, z: number, run: number, free: (x: number, z: number, yaw: number) => boolean) {
    const l = this.list; let i = l.length - 1; for (let bd = 1e9, k = i; k >= 0; k--) { const d = Math.hypot(l[k].x - x, l[k].z - z); if (d < bd) { bd = d; i = k; } } const at = l[i]?.far ?? 0; let first = -1;
    for (let k = i; k >= 0; k--) if (free(l[k].x, l[k].z, l[k].yaw) && Math.hypot(l[k].x - x, l[k].z - z) > 12) { first = k; if (at - l[k].far >= run) return l[k]; } return first < 0 ? null : l[first];
  }
}

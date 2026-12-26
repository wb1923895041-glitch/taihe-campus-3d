import type { Album, Shot } from './album';
import { RADIO_NAMES } from './fx';
import { ICON, svgIcon, type IconName } from './icons';
import { FEATS, FLAMES, GLOWS, starRow, starsFor, type Flair } from './feats';
import type { Spot } from './missions';
import type { XZ } from './nav';
import { RACES, type RaceId } from './race';
import { topSpeed } from './ride';
import { rigOf } from './rigs';

/* The campus terminal (B): a big enamel plate like the ones beside the school's doors, blue rim, white face. Eight pages: overview, map,
   jobs, garage (incl. "太和号" helicopter & 3D showroom), tuning (120Hz Sim/Comfort + F9 TITAN PRO Studio + 6 upgrades),
   campus (time, season, weather, radio, GT Racing League, 300-drone Festival, 《太和风暴》 campaign), album, career. */

export type Upgrades = { turbo: number; tires: number; drift: number; air: number; cannon: number; pad: number };
export type CareerStats = {
  bestJump: number;
  bestDrift: number;
  nearMiss: number;
  destroyed: number;
  goals: number;
  photos: number;
  maxCombo: number;
  /** most stars he got away from; jobs done unseen */
  escaped: number;
  ghost: number;
  /** Project TITAN aerial rings & GT races won */
  skyRings: number;
  racesWon: number;
};

export const DEFAULT_UPGRADES = (): Upgrades => ({ turbo: 0, tires: 0, drift: 0, air: 0, cannon: 0, pad: 0 });
export const DEFAULT_STATS = (): CareerStats => ({ bestJump: 0, bestDrift: 0, nearMiss: 0, destroyed: 0, goals: 0, photos: 0, maxCombo: 1, escaped: 0, ghost: 0, skyRings: 0, racesWon: 0 });

export const PAINTS: { name: string; hex: string }[] = [
  { name: '烈焰红', hex: '#c81d25' },
  { name: '太和蓝', hex: '#1c3f95' },
  { name: '暗夜黑', hex: '#181a20' },
  { name: '竞速黄', hex: '#e6b800' },
  { name: '极光白', hex: '#eef1f5' },
  { name: '翡翠绿', hex: '#168a53' },
];

export type CarKind = 5 | 6 | 1 | 0 | 4;
/** pull, grip: as in drive.ts, for the bars */
export const GARAGE_CARS: { kind: CarKind; name: string; desc: string; cost: number }[] = [
  { kind: 5, name: 'GT 跑车', desc: '最快的一辆，冲飞坡和 GT 竞速就靠它', cost: 15 },
  { kind: 6, name: '校园巴士', desc: '又重又长，撞得开，转弯要提前', cost: 15 },
  { kind: 1, name: '越野 SUV', desc: '车身又高又软，比轿车稍慢，转弯会侧倾', cost: 10 },
  { kind: 0, name: '家用轿车', desc: '不起眼，但校内外都好开', cost: 0 },
  { kind: 4, name: '校园电驴', desc: '小路、桥上都能走，上课不迟到', cost: 0 },
];

/** at: what a level is worth, from the numbers in drive.ts, gadgets.ts */
export const UPGRADE_SPECS: { key: keyof Upgrades; name: string; icon: IconName; desc: string; costs: [number, number]; at: [string, (lv: number) => string][] }[] = [
  { key: 'turbo', name: '涡轮增压', icon: 'turbo', desc: '平时加速和极速都提高，氮气喷得更久、推力更足。', costs: [40, 80], at: [['极速', lv => `${100 + lv * 5}%`], ['满罐能喷', lv => `${((1 + lv * 0.35) / 0.34).toFixed(1)} 秒`], ['氮气推力', lv => `${Math.round((3.4 + lv * 0.95) / 3.4 * 100)}%`]] },
  { key: 'tires', name: '赛事轮胎', icon: 'tyre', desc: '过弯更稳，雨天和雪天也抓得住路面，提升空气下压力。', costs: [35, 70], at: [['干地抓地', lv => `${100 + lv * 14}%`], ['雨天抓地', lv => `${Math.round((0.74 + lv * 0.10) * (1 + lv * 0.14) * 100)}%`]] },
  { key: 'drift', name: '漂移套件', icon: 'drift', desc: '甩尾时掉速更少，弯划得更紧。点一下空格甩尾，松开后按住油门一直漂。', costs: [35, 70], at: [['漂移掉速', lv => `${100 - lv * 22}%`], ['转弯力', lv => `${100 + lv * 8}%`]] },
  { key: 'air', name: '空中姿态', icon: 'jump', desc: '腾空时翻得更快，松手后更快摆正。空中按住空格，W S 空翻，A D 侧滚。', costs: [35, 70], at: [['空翻一圈', lv => `${(6.283 / (6.4 + lv * 1.1)).toFixed(2)} 秒`], ['摆正速度', lv => `${100 + lv * 50}%`]] },
  { key: 'cannon', name: '空气炮/引力超频', icon: 'cannon', desc: '气浪更宽更猛，引力枪电磁抛射速度同步飙升（对应 2 号与 7 号）。', costs: [45, 90], at: [['气浪半径', lv => `${13.5 + lv * 5} 米`], ['引力抛速', lv => `${28 + lv * 6} m/s`]] },
  { key: 'pad', name: '弹射板强化', icon: 'pad', desc: '人和车都弹得更高，对应道具栏的 5 号。', costs: [40, 80], at: [['弹起速度', lv => `${100 + lv * 28}%`]] },
];

export const TELEPORTS: { name: string; spot: Spot }[] = [
  { name: '西大门', spot: [58, 335.5] },
  { name: '🛫 太和航空基地（1.6km 战机跑道）', spot: [-818, 862] },
  { name: '🛣️ 环城超跑高速（西环直线）', spot: [-1165, 890] },
  { name: '🏎️ 环城超跑高速（北环极速段）', spot: [15, -920] },
  { name: '西门奇观工地', spot: [-14, 342] },
  { name: '状元湖', spot: [136, 320] },
  { name: '综合楼', spot: [197, 266] },
  { name: '集会广场', spot: [272, 344] },
  { name: '北运动场停机坪', spot: [336, 122] },
  { name: '东大门', spot: [374, 262] },
];

export const RANKS = [
  { name: '太和新生', need: 0 },
  { name: '校园达人', need: 80 },
  { name: '飞车专家', need: 220 },
  { name: '物理奇才', need: 420 },
  { name: '太和传奇', need: 700 },
] as const;

const levels = (u: Upgrades) => u.turbo + u.tires + u.drift + u.air + u.cannon + u.pad;
/** best: the highest it has ever been. Spending credits on a car never costs a rank */
export const scoreOf = (credit: number, doneCount: number, up: Upgrades, best = 0) => Math.max(best, credit + doneCount * 35 + levels(up) * 45);
export function rankFor(credit: number, doneCount: number, up: Upgrades, best = 0) {
  const score = scoreOf(credit, doneCount, up, best);
  let cur = 0;
  for (let i = 0; i < RANKS.length; i++) if (score >= RANKS[i].need) cur = i;
  const next = RANKS[cur + 1];
  const pct = next ? Math.min(100, Math.round(((score - RANKS[cur].need) / (next.need - RANKS[cur].need)) * 100)) : 100;
  return { ...RANKS[cur], score, next, pct };
}

export type Achievement = { id: string; icon: IconName; name: string; desc: string; /** how far, out of how much */ at: (s: CareerStats, up: Upgrades) => [number, number]; unit: string };
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'air', icon: 'jump', name: '空中飞人', desc: '开车一次飞起超过 3.5 米', at: s => [s.bestJump, 3.5], unit: '米' },
  { id: 'drift', icon: 'drift', name: '秋名山车神', desc: '一次连续漂移超过 35 米', at: s => [s.bestDrift, 35], unit: '米' },
  { id: 'miss', icon: 'miss', name: '刀尖舞者', desc: '极限擦车 8 次', at: s => [s.nearMiss, 8], unit: '次' },
  { id: 'wreck', icon: 'wreck', name: '拆迁大队长', desc: '拆掉 40 块构件', at: s => [s.destroyed, 40], unit: '块' },
  { id: 'sky', icon: 'jump', name: '云端飞侠', desc: '累计穿越 5 道金色空中飞环', at: s => [s.skyRings, 5], unit: '道' },
  { id: 'race', icon: 'flag', name: '国泰车王', desc: '赢得 1 场校园 GT 竞速冠军', at: s => [s.racesWon, 1], unit: '场' },
  { id: 'runner', icon: 'guard', name: '金蝉脱壳', desc: '被三星以上追赶时成功脱身', at: s => [s.escaped, 3], unit: '星' },
  { id: 'ghost', icon: 'flag', name: '来无影去无踪', desc: '一次都没被发现，完成逃课大作战', at: s => [s.ghost, 1], unit: '次' },
  { id: 'photo', icon: 'camera', name: '校园摄影师', desc: '用拍照模式存下 1 张照片', at: s => [s.photos, 1], unit: '张' },
  { id: 'tune', icon: 'wrench', name: '满配极客', desc: '买下 4 级改装', at: (_s, u) => [levels(u), 4], unit: '级' },
];
export const earned = (a: Achievement, s: CareerStats, u: Upgrades) => { const [n, all] = a.at(s, u); return n >= all; };

export type Season = 'summer' | 'autumn' | 'winter';
/** on: being done now; open: can be started; done: finished once; shut: another one comes first */
export type JobLine = { id: string; name: string; brief: string; credit: number; limit?: number; medals?: [number, number, number]; steps: string[]; state: 'on' | 'open' | 'done' | 'shut'; /** seconds */ best: number; first?: string; away: number; at: XZ; spot: Spot };
export type PhoneHost = {
  credit(): number; score(): number; doneCount(): number; upgrades(): Upgrades; stats(): CareerStats; paint(): string; stars(): number;
  clock(): string; where(): string;
  jobs(): JobLine[]; /** what the line at the foot of the screen says */ now(): { name: string; text: string } | null; track(id: string): void; drop(): void;
  /** draws the plan of the campus and tells where things lie on it */ map(c: HTMLCanvasElement): { at: (p: XZ) => XZ; spot: (x: number, y: number) => XZ }; place(s: Spot): XZ; me(): XZ; away(p: XZ): number; guide(p: XZ, name: string): void; teleport(s: Spot, name: string): void;
  riding(): number | null; summon(kind: CarKind, cost: number): void; summonHeli(): void; summonJet(): void; setPaint(hex: string): void; preview(c: HTMLCanvasElement, kind: CarKind, paint: string, yaw: number): void;
  buyUpgrade(key: keyof Upgrades, cost: number): void;
  assistMode(): 'sim' | 'comfort'; toggleAssist(): void; openStudio(): void;
  festivalOn(): boolean; toggleFestival(): void;
  raceActive(): boolean; startRace(id: RaceId): void; stopRace(): void; startCampaign(): void;
  onTabRender?: (root: HTMLElement) => void;
  hour(): number; setHour(h: number): void; season(): Season; setSeason(s: Season): void; /** the kinds of weather on offer in this season, and the one there is */ weathers(): { id: string; name: string; off?: boolean }[]; weather(id?: string): string; radio(n?: number): number; sound(on?: boolean): boolean;
  repair(): void; photo(): void; apologize(): void; close(): void;
  /** frogs and their family met since the page was opened: how many, out of how many (0: nobody yet) */ met(): { frogs: [number, number]; family: [number, number] };
  album: Album;
  /** best results of the challenges; colours opened by their stars */ feats(): Record<string, number>; flair(): Flair; setFlair(part: keyof Flair, i: number): void;
};

const TABS = [['home', '总览', 'home'], ['map', '地图', 'map'], ['jobs', '任务', 'flag'], ['cars', '车库', 'car'], ['tune', '改装', 'wrench'], ['campus', '盛典', 'sun'], ['album', '相册', 'camera'], ['career', '生涯', 'medal']] as const satisfies readonly (readonly [string, string, IconName])[];
export type Tab = typeof TABS[number][0];
const HOURS: [string, number][] = [['清晨', 6.4], ['下午', 14], ['黄昏', 17.2], ['夜晚', 20.2]], SEASONS: [Season, string][] = [['summer', '盛夏'], ['autumn', '金秋'], ['winter', '瑞雪']];
const safe = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, far = (d: number) => d < 1000 ? `${Math.round(d)} 米` : `${(d / 1000).toFixed(1)} 公里`;
const oclock = (h: number) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const medalOf = (j: JobLine) => { if (!j.medals || j.state !== 'done') return ''; const k = j.medals.findIndex(q => j.best <= q); return k < 0 ? '' : ['金牌', '银牌', '铜牌'][k]; };
/** a button: what it does goes into data-do, `on` marks the chosen one of several */
const btn = (what: string, text: string, o: { cls?: string; on?: boolean; off?: boolean; label?: string } = {}) => `<button type="button" data-do="${what}"${o.cls || o.on ? ` class="${o.cls ?? ''}${o.on ? ' on' : ''}"` : ''}${o.on !== undefined ? ` aria-pressed="${o.on}"` : ''}${o.off ? ' disabled' : ''}${o.label ? ` aria-label="${o.label}" title="${o.label}"` : ''}>${text}</button>`;
const bar = (k: number) => `<span class="ph-line"><i style="width:${Math.round(Math.min(1, Math.max(0, k)) * 100)}%"></i></span>`;

export class CampusPhone {
  readonly root: HTMLElement; open = false;
  private tab: Tab = 'home'; private body: HTMLElement; private log: { at: string; text: string }[] = [];
  private car: CarKind = 5; private yaw = 0.7; private turn = 0; private thumbs = new Map<string, HTMLCanvasElement>();
  private job = ''; private pick: { name: string; p: XZ; spot?: Spot; job?: string } | null = null; private plan: ReturnType<PhoneHost['map']> | null = null;
  private shots: Shot[] = []; private shot = 0; private urls: string[] = []; private sure = false; private noteT = 0;

  constructor(private host: PhoneHost) {
    host.album.added = () => { this.shot = 0; if (this.open && this.tab === 'album') void this.load(); };
    const t = document.createElement('template');
    t.innerHTML = `<div id="g-phone" role="dialog" aria-label="校园终端" hidden><div class="ph-plate">
      <nav class="ph-rail"><h2>校园终端</h2>${TABS.map(([id, name, icon], i) => `<button type="button" data-tab="${id}">${ICON[icon]}<span>${name}</span><kbd>${i + 1}</kbd></button>`).join('')}<p class="ph-now"></p></nav>
      <header class="ph-head"><h3></h3><span class="ph-credit">学分 <b></b></span><button type="button" class="ph-x" data-do="close" aria-label="关闭终端">${ICON.close}</button></header>
      <div class="ph-body"></div>
      <footer class="ph-foot"><p class="ph-note" role="status"></p><p class="ph-keys"><kbd>Q</kbd><kbd>E</kbd> 换页 <kbd>方向键</kbd> 移动 <kbd>回车</kbd> 确定 <kbd>F9</kbd> 物理调校 <kbd>B</kbd> 关闭</p></footer>
    </div></div>`;
    this.root = t.content.firstElementChild as HTMLElement; this.body = this.root.querySelector('.ph-body')!;
    this.root.addEventListener('click', e => {
      if (e.target === this.root) return this.host.close(); const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b) { if (e.target instanceof HTMLCanvasElement && e.target.id === 'ph-map') this.spot(e); return; }
      if (b.disabled) return; if (b.dataset.tab) this.go(b.dataset.tab as Tab); else if (b.dataset.do) this.press(b.dataset.do);
    });
    this.root.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.id === 'ph-hour') { this.host.setHour(+i.value); this.hour(); } });
    // the car on its stand is turned by dragging
    let x: number | null = null; this.body.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).id === 'ph-car') { x = e.clientX; this.turn = 0; (e.target as HTMLElement).setPointerCapture(e.pointerId); } });
    this.body.addEventListener('pointermove', e => { if (x === null) return; this.yaw += (e.clientX - x) * 0.011; x = e.clientX; this.show3(); }); for (const n of ['pointerup', 'pointercancel']) this.body.addEventListener(n, () => { x = null; });
    addEventListener('resize', () => { if (this.open) this.render(); });
  }

  show(on: boolean) {
    this.open = on; this.root.hidden = !on; document.body.classList.toggle('phone-open', on); this.sure = false;
    if (!on) { this.turn = 0; this.forget(); if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); return; }
    this.pick = null; this.say(''); this.go(this.tab);
  }
  /** something worth reading later; it stands on the overview */
  tell(text: string) { this.log.unshift({ at: this.host.clock(), text }); this.log.length = Math.min(this.log.length, 12); }
  /** the answer to a press, at the foot of the terminal */
  say(html: string) { const n = this.root.querySelector<HTMLElement>('.ph-note')!; n.innerHTML = html; clearTimeout(this.noteT); if (html) this.noteT = window.setTimeout(() => { n.innerHTML = ''; }, 4200); }
  go(tab: Tab) {
    this.tab = tab; this.sure = false; this.body.scrollTop = 0; this.body.innerHTML = ''; this.render(); if (tab === 'cars') this.swing(); if (tab === 'album') void this.load();
    this.host.onTabRender?.(this.root);
    this.root.querySelector<HTMLElement>(`[data-tab=${tab}]`)!.focus({ preventScroll: true });
  }

  /* ---- keys ---- */
  /** true: the key was meant for the terminal */
  key(e: KeyboardEvent): boolean {
    const c = e.code, slider = (e.target as HTMLElement).tagName === 'INPUT'; if (e.ctrlKey || e.altKey || e.metaKey) return true;
    if (c === 'KeyB' || c === 'Escape' || c === 'KeyP') { if (!e.repeat) this.host.close(); e.preventDefault(); return true; }
    if (c === 'Tab') { const all = this.stops(), i = all.indexOf(document.activeElement as HTMLElement), n = all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]; n?.focus(); e.preventDefault(); return true; }
    const now = TABS.findIndex(t => t[0] === this.tab); if (c === 'KeyQ' || c === 'KeyE') { this.go(TABS[(now + (c === 'KeyE' ? 1 : TABS.length - 1)) % TABS.length][0]); return true; }
    const d = /^(?:Digit|Numpad)([1-8])$/.exec(c); if (d) { this.go(TABS[+d[1] - 1][0]); return true; }
    if (c === 'PageDown' || c === 'PageUp') { this.body.scrollBy({ top: (c === 'PageDown' ? 0.8 : -0.8) * this.body.clientHeight, behavior: 'smooth' }); e.preventDefault(); return true; }
    if (slider && (c === 'ArrowLeft' || c === 'ArrowRight')) return true;
    const way = ({ ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] } as Record<string, [number, number]>)[c]; if (way) { this.step(way[0], way[1]); e.preventDefault(); }
    return true;
  }
  private stops() { return [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter(b => b.offsetParent); }
  /** to the nearest button that way; what lies straight ahead counts as nearer than what lies aside */
  private step(dx: number, dy: number) {
    const from = document.activeElement as HTMLElement; if (!this.root.contains(from)) { this.stops()[0]?.focus(); return; } const a = from.getBoundingClientRect(); let best: HTMLElement | null = null, bd = 1e9;
    for (const b of this.stops()) { if (b === from) continue; const r = b.getBoundingClientRect(), ahead = dx ? (dx > 0 ? r.left - a.right : a.left - r.right) : (dy > 0 ? r.top - a.bottom : a.top - r.bottom); if (ahead < -4) continue;
      const aside = dx ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right), off = dx ? Math.abs(r.top + r.height / 2 - a.top - a.height / 2) : Math.abs(r.left + r.width / 2 - a.left - a.width / 2), d = Math.max(0, ahead) + aside * 3 + off * 0.2; if (d < bd) { bd = d; best = b; } }
    // from the page back to the list of pages: to the page that is open
    if (best?.dataset.tab && !from.dataset.tab) best = this.root.querySelector(`[data-tab=${this.tab}]`); best?.focus(); best?.scrollIntoView({ block: 'nearest' });
  }

  private press(what: string) {
    const h = this.host, i = what.indexOf(':'), act = i < 0 ? what : what.slice(0, i), arg = i < 0 ? '' : what.slice(i + 1), sure = this.sure; this.sure = false;
    switch (act) {
      case 'close': return h.close();
      case 'tab': return this.go(arg as Tab);
      case 'track': h.track(arg); return;
      case 'drop': h.drop(); break;
      case 'job': this.job = arg; break;
      case 'tojob': this.job = arg; return this.go('jobs');
      case 'visit': { const j = h.jobs().find(j => j.id === arg); if (j) h.teleport(j.spot, `${j.name}的起点`); return; }
      case 'pick': { const t = TELEPORTS[+arg]; this.pick = { name: t.name, p: h.place(t.spot), spot: t.spot }; break; }
      case 'pickjob': { const j = h.jobs().find(j => j.id === arg)!; this.pick = { name: j.name, p: j.at, spot: j.spot, job: j.id }; break; }
      case 'guide': if (this.pick) { if (this.pick.job) h.track(this.pick.job); else h.guide(this.pick.p, this.pick.name); } return;
      case 'teleport': if (this.pick?.spot) h.teleport(this.pick.spot, this.pick.name); return;
      case 'car': this.car = +arg as CarKind; this.render(); return this.swing();
      case 'paint': h.setPaint(arg); break;
      case 'flame': case 'glow': h.setFlair(act, +arg); break;
      case 'summon': h.summon(this.car, GARAGE_CARS.find(c => c.kind === this.car)!.cost); if (!this.open) return; break;
      case 'heli': h.summonHeli(); if (!this.open) return; break;
      case 'jet': h.summonJet(); if (!this.open) return; break;
      case 'up': { const u = UPGRADE_SPECS.find(u => u.key === arg)!; h.buyUpgrade(u.key, u.costs[h.upgrades()[u.key]]); break; }
      case 'assist': h.toggleAssist(); break;
      case 'studio': h.openStudio(); return;
      case 'festival': h.toggleFestival(); break;
      case 'race': h.startRace(arg as RaceId); return;
      case 'abortRace': h.stopRace(); break;
      case 'camp': h.startCampaign(); return;
      case 'hour': h.setHour(+arg); break;
      case 'season': h.setSeason(arg as Season); break;
      case 'weather': h.weather(arg); break;
      case 'radio': h.radio(+arg); break;
      case 'sound': h.sound(arg === '1'); break;
      case 'repair': h.repair(); break;
      case 'photo': return h.photo();
      case 'sorry': h.apologize(); break;
      case 'shot': this.shot = +arg; break;
      case 'save': { const s = this.shots.find(s => s.id === this.shot); if (s) { const a = document.createElement('a'), u = URL.createObjectURL(s.full); a.href = u; a.download = `taihe-campus-${s.at}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); this.say('照片已下载'); } break; }
      case 'delete': if (!sure) { this.sure = true; break; } void h.album.remove(this.shot).then(() => { this.say('照片已删除'); return this.load(); }); return;
    }
    this.render();
  }

  /* ---- pages ---- */
  /** the page is written anew; the button that had the focus keeps it */
  render() {
    const at = document.activeElement as HTMLElement | null, held = at && this.body.contains(at) ? at.dataset.do ?? '#' + at.id : '', top = this.body.scrollTop, inner = [...this.body.querySelectorAll('.ph-scroll')].map(e => e.scrollTop);
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => { const on = b.dataset.tab === this.tab; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
    this.root.querySelector('.ph-head h3')!.textContent = TABS.find(t => t[0] === this.tab)![1]; this.root.querySelector('.ph-credit b')!.textContent = String(this.host.credit());
    this.root.querySelector('.ph-now')!.innerHTML = `<b>${this.host.clock()}</b>${SEASONS.find(s => s[0] === this.host.season())![1]}，${this.host.weathers().find(w => w.id === this.host.weather())?.name ?? ''}<br>${safe(this.host.where())}`;
    this.body.className = `ph-body ph-${this.tab}`; this.body.innerHTML = this[this.tab](); this.body.scrollTop = top; this.body.querySelectorAll('.ph-scroll').forEach((e, i) => { e.scrollTop = inner[i] ?? 0; });
    if (held) { const all = [...this.body.querySelectorAll<HTMLElement>('button, input')], b = all.find(b => (b.dataset.do ?? '#' + b.id) === held && !(b as HTMLButtonElement).disabled) ?? all.find(b => b.classList.contains('main') && !(b as HTMLButtonElement).disabled); (b ?? this.root.querySelector<HTMLElement>(`[data-tab=${this.tab}]`))!.focus({ preventScroll: true }); }
    if (this.tab === 'map') this.chart(); if (this.tab === 'cars') { this.small(); this.show3(); }
  }
  private rank() { return rankFor(this.host.credit(), this.host.doneCount(), this.host.upgrades(), this.host.score()); }

  private home() {
    const h = this.host, r = this.rank(), now = h.now(), jobs = h.jobs(), stars = h.stars(), next = jobs.filter(j => j.state === 'open').sort((a, b) => a.away - b.away)[0];
    const task = now ? `<h4>正在做：${safe(now.name)}</h4><p>${now.text || '按屏幕下方的提示继续。'}</p><div class="ph-row">${btn('close', '继续任务', { cls: 'main' })}${btn('drop', '放弃任务')}</div>`
      : next ? `<h4>下一件：${safe(next.name)}</h4><p>${safe(next.brief)}</p><div class="ph-row">${btn('track:' + next.id, '黄线带路', { cls: 'main' })}${btn('tojob:' + next.id, '看详情')}<small>离你 ${far(next.away)}，做完得 ${next.credit} 学分</small></div>`
      : `<h4>任务全部做完了</h4><p>每件都可以再做一次，刷新成绩。</p><div class="ph-row">${btn('tab:jobs', '看任务', { cls: 'main' })}</div>`;
    return `<section class="ph-pass"><h4>${r.name}</h4><dl><div><dt>完成任务</dt><dd>${h.doneCount()} / ${jobs.length}</dd></div><div><dt>徽章</dt><dd>${ACHIEVEMENTS.filter(a => earned(a, h.stats(), h.upgrades())).length} / ${ACHIEVEMENTS.length}</dd></div></dl>${bar(r.pct / 100)}<p>${r.next ? `再得 ${Math.ceil(r.next.need - r.score)} 分，升为“${r.next.name}”` : '已经是最高等级'}</p></section>
      <section class="ph-task">${task}</section>
      ${stars ? `<section class="ph-alarm">${ICON.guard}<p><b>保安正在找你，${stars} 星</b>躲开他们的视线，或者花 20 学分认错。</p>${btn('sorry', '认错，20 学分', { off: h.credit() < 20 })}</section>` : ''}
      <section class="ph-log"><h4>最近发生</h4>${this.log.length ? `<ol>${this.log.slice(0, stars ? 4 : 6).map(l => `<li><time>${l.at}</time>${l.text}</li>`).join('')}</ol>` : '<p class="ph-none">还没有记录。做任务、玩特技、升级改装后，会记在这里。</p>'}</section>
      <section class="ph-quick"><h4>马上去做</h4>${btn('jet', `✈️ 直飞「太和苍穹号」隐身战机 (跑道待命)`)}${btn('tab:cars', `${ICON.car}叫一辆车`)}${btn('heli', `${svgIcon('heli', 18)}召唤「太和号」直升机`)}${btn('camp', `${svgIcon('zap', 18)}开启《太和风暴》主线`)}${btn('studio', `${svgIcon('sliders', 18)}物理与光影调校台 (F9)`)}${btn('festival', `${svgIcon('sparkles', 18)}${h.festivalOn() ? '关闭 300 架无人机盛典' : '开启状元湖无人机盛典'}`)}${btn('photo', `${ICON.camera}打开拍照模式`)}${btn('repair', `${ICON.broom}复原撞坏的东西`)}</section>`;
  }

  private map() {
    const h = this.host, p = this.pick, busy = !!h.now();
    const card = p ? `<h4>${safe(p.name)}</h4><p>离你 ${far(h.away(p.p))}${p.job ? '，任务起点' : ''}</p>${p.spot ? btn('teleport', '云端俯冲传送', { cls: 'main' }) : ''}${btn('guide', '黄线带路', { off: busy, cls: p.spot ? '' : 'main' })}${busy ? '<small>做任务时，黄线只指向任务地点。</small>' : ''}` : '<h4>想去哪里？</h4><p>在图上点一个地点，或者从下面选。点空地可以让黄线带路。</p>';
    return `<div class="ph-chart"><canvas id="ph-map"></canvas></div><aside><section class="ph-pick">${card}</section><div class="ph-scroll ph-places">${TELEPORTS.map((t, i) => btn('pick:' + i, `${ICON.pin}<span>${t.name}</span><small>${far(h.away(h.place(t.spot)))}</small>`, { on: p?.spot === t.spot })).join('')}</div></aside>`;
  }
  /** the plan with its pins. Drawn twice: the names on it keep clear of the pins, and those are only placed once the scale is known */
  private chart() {
    const c = this.body.querySelector<HTMLCanvasElement>('#ph-map')!, box = c.parentElement!, h = this.host, taken: XZ[] = [], put = (p: XZ, html: string, aside = false) => { let [x, y] = this.plan!.at(p); if (aside) while (taken.some(q => Math.hypot(q[0] - x, q[1] - y) < 24)) { x += 15; y -= 15; } taken.push([x, y]); const e = document.createElement('div'); e.className = 'ph-pin'; e.style.cssText = `left:${x}px;top:${y}px`; e.innerHTML = html; box.append(e); };
    this.plan = h.map(c); TELEPORTS.forEach((t, i) => put(h.place(t.spot), btn('pick:' + i, ICON.pin, { on: this.pick?.spot === t.spot, label: t.name })));
    if (!h.now()) for (const j of h.jobs()) if (j.state === 'open') put(j.at, btn('pickjob:' + j.id, '!', { cls: 'job', on: this.pick?.job === j.id, label: `任务：${j.name}` }), true); if (this.pick && !this.pick.spot) put(this.pick.p, '<i></i>'); put(h.me(), '<b>你在这里</b>'); this.plan = h.map(c);
  }
  private spot(e: MouseEvent) { const b = (e.target as HTMLElement).getBoundingClientRect(), k = (e.target as HTMLElement).clientWidth / b.width; this.pick = { name: '图上选的位置', p: this.plan!.spot((e.clientX - b.left) * k, (e.clientY - b.top) * k) }; this.render(); }

  private jobs() {
    const all = this.host.jobs(), order = { on: 0, open: 1, done: 2, shut: 3 }, list = [...all].sort((a, b) => order[a.state] - order[b.state]), j = list.find(j => j.id === this.job) ?? list[0]; this.job = j.id; const busy = all.some(q => q.state === 'on');
    const mark = (q: JobLine) => q.state === 'on' ? '进行中' : q.state === 'done' ? medalOf(q) || '已完成' : q.state === 'shut' ? '未解锁' : `${q.credit} 学分`;
    const facts = [['奖励', j.state === 'done' ? `再做一次得 ${Math.round(j.credit / 4)} 学分` : `${j.credit} 学分`], ...(j.limit ? [['限时', mins(j.limit)]] : []), ...(j.medals ? [['奖牌', `金 ${mins(j.medals[0])}，银 ${mins(j.medals[1])}，铜 ${mins(j.medals[2])}`]] : []), ...(j.state === 'done' && (j.limit || j.medals) ? [['最好成绩', `${mins(j.best)}${medalOf(j) ? '，' + medalOf(j) : ''}`]] : []), ...(j.state === 'on' ? [] : [['起点', `离你 ${far(j.away)}`]])];
    const acts = j.state === 'on' ? btn('close', '继续任务', { cls: 'main' }) + btn('drop', '放弃任务') : j.state === 'shut' ? `<p class="ph-none">先完成“${safe(j.first ?? '')}”，这件任务就会解锁。</p>` : btn('track:' + j.id, '黄线带路', { cls: 'main', off: busy }) + btn('visit:' + j.id, '传送到起点', { off: busy }) + (busy ? '<small>手上的任务做完或放弃后再接。</small>' : '<small>走进光圈按 E 开始。</small>');
    return `<div class="ph-scroll ph-list">${list.map(q => btn('job:' + q.id, `${ICON[q.state === 'shut' ? 'lock' : q.state === 'done' ? 'check' : 'flag']}<span>${safe(q.name)}</span><small>${mark(q)}</small>`, { on: q === j, cls: q.state })).join('')}</div>
      <article class="ph-scroll"><h4>${safe(j.name)}</h4><p>${safe(j.brief)}</p><dl>${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><ol>${j.steps.map(s => `<li>${safe(s)}</li>`).join('')}</ol><div class="ph-row">${acts}</div></article>`;
  }

  private cars() {
    const h = this.host, c = GARAGE_CARS.find(c => c.kind === this.car)!, up = h.upgrades(), paint = h.paint(), short = c.cost - h.credit(), top = topSpeed(c.kind) * (1 + up.turbo * 0.05) * (1.32 + up.turbo * 0.06) * 3.6, rig = rigOf(c.kind, c.kind !== 4), pull = rig.pull * (1 + up.turbo * 0.12) * (1.55 + up.turbo * 0.15), grip = rig.mu * (1 + up.tires * 0.14);
    const figure = (name: string, k: number, v = '') => `<div><dt>${name}</dt><dd>${bar(k)}<b>${v}</b></dd></div>`, on = h.riding();
    return `<div class="ph-list">${GARAGE_CARS.map(q => btn('car:' + q.kind, `<canvas data-car="${q.kind}"></canvas><span>${q.name}</span><small>${q.cost ? q.cost + ' 学分' : '免费'}</small>`, { on: q === c })).join('')}</div>
      <div class="ph-stand"><canvas id="ph-car" title="按住拖动可以转"></canvas><h4>${c.name}</h4><p>${c.desc}</p>
      <dl>${figure('氮气极速', top / 170, Math.round(top) + ' km/h')}${figure('加速', pull / 19.5)}${figure('抓地', grip / 1.65)}</dl>
      <div class="ph-paints"><span>车漆</span>${PAINTS.map(p => btn('paint:' + p.hex, `<i style="background:${p.hex}"></i>`, { on: p.hex === paint, label: p.name })).join('')}<small>${PAINTS.find(p => p.hex === paint)?.name ?? ''}${on !== null ? '，正在开的车与直升机会立刻换上' : ''}</small></div>
      ${this.flair()}
      <div class="ph-row">${btn('summon', short > 0 ? `学分不够，还差 ${short}` : `叫到身边${c.cost ? `，${c.cost} 学分` : ''}`, { cls: 'main', off: short > 0 })}${btn('heli', '🚁 召唤直升机')}${btn('jet', '✈️ 登机「太和苍穹号」战机')}<small>超跑/直升机停在前方；战机直接空降 1.6km 跑道一键加力起飞！</small></div></div>`;
  }
  private stars3() { const f = this.host.feats(); return FEATS.reduce((n, q) => n + starsFor(q, f[q.id]), 0); }
  /** colours of the nitro flame and of the light underneath */
  private flair() {
    const n = this.stars3(), now = this.host.flair(), row = (part: keyof Flair, name: string, list: typeof FLAMES) => `<div class="ph-seg ph-flair"><span>${name}</span>${list.map((q, i) => btn(`${part}:${i}`, `<i style="background:${q.hue < 0 ? (part === 'flame' ? 'linear-gradient(90deg,#4aa8ff,#ff8a2a)' : '#9aa5b5') : q.hue > 1 ? 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' : `hsl(${q.hue * 360} 90% 55%)`}"></i>${q.need > n ? `${q.need} 星` : q.name}`, { on: now[part] === i, off: q.need > n, label: q.need > n ? `${q.name}，要 ${q.need} 颗挑战星` : q.name })).join('')}</div>`;
    return row('flame', '氮气', FLAMES) + row('glow', '底灯', GLOWS);
  }
  private show3() { const c = this.body.querySelector<HTMLCanvasElement>('#ph-car'); if (c) this.host.preview(c, this.car, this.host.paint(), this.yaw); }
  private small() {
    const paint = this.host.paint(); this.body.querySelectorAll<HTMLCanvasElement>('canvas[data-car]').forEach(c => { const kind = +c.dataset.car! as CarKind, key = `${kind}${paint}${c.clientWidth}`; let t = this.thumbs.get(key); if (!t) { this.host.preview(c, kind, paint, 0.95); t = document.createElement('canvas'); t.width = c.width; t.height = c.height; t.getContext('2d')!.drawImage(c, 0, 0); this.thumbs.set(key, t); return; } c.width = t.width; c.height = t.height; c.getContext('2d')!.drawImage(t, 0, 0); });
  }
  /** another car comes round into view, then stands still */
  private swing() {
    this.yaw = 0.7; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const mine = this.turn = Math.random(), t0 = performance.now();
    const go = (t: number) => { if (mine !== this.turn || this.tab !== 'cars' || !this.open) return; const k = Math.min(1, Math.max(0, (t - t0) / 700)); this.yaw = 0.7 - 1.1 * (1 - k) ** 3; this.show3(); if (k < 1) requestAnimationFrame(go); }; requestAnimationFrame(go);
  }

  private tune() {
    const h = this.host, up = h.upgrades(), credit = h.credit(), sim = h.assistMode() === 'sim';
    const titanHead = `<div class="ph-titan-bar"><b>120Hz 车辆动力学与电控实验室</b>${btn('assist', sim ? '🔥 拟真赛道模式（SIM）· 点此切舒适' : '🛡️ 辅助舒适模式（COMFORT）· 点此切拟真', { on: sim })}${btn('studio', '🎛️ 打开 TITAN PRO 实时调校台 (F9)', { cls: 'main' })}</div>`;
    return titanHead + UPGRADE_SPECS.map(u => { const lv = up[u.key], full = lv >= 2, cost = full ? 0 : u.costs[lv], short = cost - credit;
      return `<section>${ICON[u.icon]}<div><h4>${u.name}</h4><p>${u.desc}</p></div><span class="ph-level" role="img" aria-label="${lv} 级，最高 2 级"><i class="${lv > 0 ? 'on' : ''}"></i><i class="${lv > 1 ? 'on' : ''}"></i></span>
        <dl>${u.at.map(([n, f]) => `<div><dt>${n}</dt><dd>${f(lv)}${full ? '' : `<em>升级后 ${f(lv + 1)}</em>`}</dd></div>`).join('')}</dl>${btn('up:' + u.key, full ? '已满级' : short > 0 ? `还差 ${short} 学分` : `升到 ${lv + 1} 级，${cost} 学分`, { cls: 'main', off: full || short > 0 })}</section>`; }).join('');
  }

  private campus() {
    const h = this.host, t = h.hour(), s = h.season(), sky = h.weather(), radio = h.radio(), sound = h.sound(), stars = h.stars(), fest = h.festivalOn(), racing = h.raceActive();
    const group = (name: string, inner: string, hint = '') => `<section><h4>${name}</h4><div class="ph-seg">${inner}</div>${hint ? `<small>${hint}</small>` : ''}</section>`;
    const races = RACES.map(r => btn('race:' + r.id, `${r.storm ? '⚡' : '🏁'} ${r.name} (+${r.credit})`)).join('') + (racing ? btn('abortRace', '🛑 退出当前 GT 赛', { cls: 'warn' }) : '');
    return `<section class="ph-hour"><h4>时辰</h4><output>${oclock(t)}</output><input id="ph-hour" type="range" min="5.4" max="21" step="0.1" value="${t}" aria-label="时辰"><div class="ph-seg">${HOURS.map(([n, v]) => btn('hour:' + v, n, { on: Math.abs(v - t) < 0.35 })).join('')}</div></section>
      ${group('时节', SEASONS.map(([k, n]) => btn('season:' + k, n, { on: k === s })).join(''), '换季时画面会停一两秒。')}
      ${group('天气', h.weathers().map(w => btn('weather:' + w.id, w.name, { on: w.id === sky, off: w.off })).join(''), s === 'winter' ? '瑞雪时节不下雨，路面有雪会打滑。' : '雷阵雨会打闪打雷并产生侧风，路面湿滑更易漂移。')}
      ${group('校园 GT 竞速联赛（真实实体碰撞）', races, '3 条全校园赛道 + 碳纤维拱门 + 3 台 AI 跑车同场竞速。')}
      ${group('车载电台', RADIO_NAMES.map((n, i) => btn('radio:' + i, i ? n : '关闭', { on: i === radio })).join(''), '上车后播放，开车时按 C 换台。')}
      ${group('声音', btn('sound:1', '开', { on: sound }) + btn('sound:0', '关', { on: !sound }))}
      <section class="ph-serve">${svgIcon('sparkles', 22)}<p><b>状元湖 300 架无人机夜空盛典</b>夜空编队拼出 1938 / 太和 / 双星环 / 璀璨飞翼与烟花矩阵。</p>${btn('festival', fest ? '关闭盛典' : '开启盛典', { cls: fest ? 'warn' : 'main' })}</section>
      <section class="ph-serve">${svgIcon('zap', 22)}<p><b>《太和风暴》4 章史诗主线</b>极速入场 → 雷暴天网 → 引力奇观 → 云端无人机盛典。</p>${btn('camp', '立即出发', { cls: 'main' })}</section>
      <section class="ph-serve">${ICON.broom}<p><b>复原校园与沙盒奇观</b>撞坏的墙、路灯、36 块多米诺、七层巨塔和砖屋全部恢复原样。</p>${btn('repair', '全部复原')}</section>
      <section class="ph-serve">${ICON.guard}<p><b>向保安认错</b>${stars ? `现在有 ${stars} 星，认错后保安与巡逻直升机不再追你。` : '现在没有保安在找你。'}</p>${btn('sorry', '认错，20 学分', { off: !stars || h.credit() < 20 })}</section>`;
  }
  /** while the slider moves only what depends on it is written anew */
  private hour() { const t = this.host.hour(); this.body.querySelector('.ph-hour output')!.textContent = oclock(t); this.root.querySelector('.ph-now b')!.textContent = this.host.clock(); HOURS.forEach(([, v]) => { const b = this.body.querySelector(`[data-do="hour:${v}"]`), on = Math.abs(v - t) < 0.35; b?.classList.toggle('on', on); b?.setAttribute('aria-pressed', String(on)); }); }

  private album() {
    if (!this.shots.length) return `<div class="ph-empty">${ICON.camera}<h4>还没有照片</h4><p>拍照模式里时间会停住，镜头可以自由飞，还能换滤镜。拍下的照片会存在这里。</p>${btn('photo', '打开拍照模式', { cls: 'main' })}</div>`;
    const i = Math.max(0, this.shots.findIndex(s => s.id === this.shot)), s = this.shots[i]; this.shot = s.id; const d = new Date(s.at);
    return `<figure><img src="${this.urls[i * 2 + 1]}" alt="在${safe(s.place)}拍的照片"><figcaption><h4>${safe(s.place)}</h4><span>${d.getMonth() + 1} 月 ${d.getDate()} 日 ${oclock(d.getHours() + d.getMinutes() / 60)}，${s.w} × ${s.h}</span>${btn('save', '下载原图', { cls: 'main' })}${btn('delete', this.sure ? '确定删除？' : '删除', { cls: this.sure ? 'warn' : '' })}</figcaption></figure>
      <div class="ph-scroll ph-shots">${this.shots.map((q, k) => btn('shot:' + q.id, `<img src="${this.urls[k * 2]}" alt="">`, { on: q === s, label: `${safe(q.place)}的照片` })).join('')}${btn('photo', `${ICON.camera}再拍一张`, { cls: 'add' })}</div>`;
  }
  private async load() { const list = await this.host.album.list(); this.forget(); if (!this.open || this.tab !== 'album') return; this.shots = list; this.urls = list.flatMap(s => [URL.createObjectURL(s.small), URL.createObjectURL(s.full)]); this.render(); }
  private forget() { this.urls.forEach(u => URL.revokeObjectURL(u)); this.urls = []; this.shots = []; }

  private career() {
    const h = this.host, st = h.stats(), up = h.upgrades(), r = this.rank(), met = h.met(), at = RANKS.findIndex(q => q.name === r.name), pets = (n: [number, number]) => n[1] ? `${n[0]} / ${n[1]}` : '还没遇到';
    const facts = [['完成任务', `${h.doneCount()} / ${h.jobs().length}`], ['GT 冠军', `${st.racesWon} 次`], ['空中飞环', `${st.skyRings} 道`], ['最高飞跃', `${st.bestJump.toFixed(1)} 米`], ['最长漂移', `${Math.round(st.bestDrift)} 米`], ['极限擦车', `${st.nearMiss} 次`], ['拆毁构件', `${st.destroyed} 块`], ['最高连击', `${st.maxCombo} 连`], ['拍下照片', `${st.photos} 张`], ['遇到奶蛙', pets(met.frogs)]];
    return `<section class="ph-ranks"><ol>${RANKS.map((q, i) => `<li class="${i < at ? 'past' : i === at ? 'on' : ''}"><i></i><b>${q.name}</b><small>${q.need} 分</small></li>`).join('')}</ol><p>${r.next ? `现在 ${Math.floor(r.score)} 分，再得 ${Math.ceil(r.next.need - r.score)} 分升级。` : `现在 ${Math.floor(r.score)} 分，已经是最高等级。`}学分、完成的任务和改装都算分，花掉学分不会降级。</p></section>
      <dl class="ph-facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
      <section class="ph-feats"><h4>特技挑战<small>${this.stars3()} / ${FEATS.length * 3} 星，每颗新星 15 学分，星数在车库里解锁火焰和底灯</small></h4>${FEATS.map(q => { const v = h.feats()[q.id], s = starsFor(q, v), next = q.goals[s]; return `<div title="${q.tip}"><b>${q.name}</b><i>${starRow(s)}</i><small>${v === undefined ? '还没试过' : `最好 ${v} ${q.unit}`}${next ? `，${s + 1} 星要 ${next} ${q.unit}` : ''}</small></div>`; }).join('')}</section>
      <section class="ph-badges"><h4>徽章<small>每枚奖励 25 学分</small></h4>${ACHIEVEMENTS.map(a => { const [n, all] = a.at(st, up), got = n >= all; return `<div class="${got ? 'on' : ''}">${ICON[a.icon]}<p><b>${a.name}</b>${a.desc}</p>${got ? '<small>已获得</small>' : `${bar(n / all)}<small>${n % 1 ? n.toFixed(1) : n} / ${all} ${a.unit}</small>`}</div>`; }).join('')}</section>`;
  }
}

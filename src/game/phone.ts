import { svgIcon } from './icons';
import type { Spot } from './missions';
import { RACES, type RaceId } from './race';

/* In-game GTA-style Campus Smartphone ("太和校园终端", opened with B key or touch button).
   Project TITAN Command Deck: summon supercars & "太和号" helicopter, paint, upgrade Rapier physics,
   launch GT Racing League circuits, cycle Thunderstorm weather, trigger 300-drone Festival Show,
   cloud-zoom fast-travel, and launch the 4-chapter 《太和风暴》 epic campaign. */

export type Upgrades = { turbo: number; tires: number; cannon: number; pad: number };
export type CareerStats = {
  bestJump: number;
  bestDrift: number;
  nearMiss: number;
  destroyed: number;
  goals: number;
  photos: number;
  maxCombo: number;
  skyRings: number;
  racesWon: number;
};

export const DEFAULT_UPGRADES = (): Upgrades => ({ turbo: 0, tires: 0, cannon: 0, pad: 0 });
export const DEFAULT_STATS = (): CareerStats => ({ bestJump: 0, bestDrift: 0, nearMiss: 0, destroyed: 0, goals: 0, photos: 0, maxCombo: 1, skyRings: 0, racesWon: 0 });

export const PAINTS: { name: string; hex: string }[] = [
  { name: '烈焰红', hex: '#c81d25' },
  { name: '太和蓝', hex: '#1c3f95' },
  { name: '暗夜黑', hex: '#181a20' },
  { name: '竞速黄', hex: '#e6b800' },
  { name: '极光白', hex: '#eef1f5' },
  { name: '翡翠绿', hex: '#168a53' },
];

export const GARAGE_CARS: { kind: 5 | 6 | 1 | 0 | 4; name: string; icon: string; desc: string; cost: number }[] = [
  { kind: 5, name: 'GT 跑车', icon: '🏎️', desc: '极速 157+ km/h · 飞坡竞速利器', cost: 15 },
  { kind: 6, name: '校园巴士', icon: '🚌', desc: '重型校巴 · 超强撞击动量', cost: 15 },
  { kind: 1, name: '越野 SUV', icon: '🚙', desc: '均衡底盘 · 稳健全能', cost: 10 },
  { kind: 0, name: '家用轿车', icon: '🚗', desc: '灵巧好开 · 校园代步', cost: 0 },
  { kind: 4, name: '校园电驴', icon: '🛵', desc: '穿梭小径 · 上课不迟到', cost: 0 },
];

export const UPGRADE_SPECS: { key: keyof Upgrades; name: string; icon: string; desc: string; costs: [number, number] }[] = [
  { key: 'turbo', name: '涡轮增压', icon: '🔥', desc: '氮气续航 +35%/级 · 充能与推力飙升', costs: [40, 80] },
  { key: 'tires', name: '赛事光头胎', icon: '🛞', desc: '过弯抓地 +14%/级 · 雨雪路面更稳', costs: [35, 70] },
  { key: 'cannon', name: '空气炮/引力超频', icon: '💨', desc: '气浪半径 +5m/级 · 引力抛射 +6m/s', costs: [45, 90] },
  { key: 'pad', name: '超级弹射芯', icon: '⚡', desc: '弹簧跳板起跳高度 +28%/级', costs: [40, 80] },
];

export const TELEPORTS: { name: string; icon: string; spot: Spot }[] = [
  { name: '西大门', icon: '🏫', spot: [58, 335.5] },
  { name: '西门奇观工地', icon: '🧱', spot: [-14, 342] },
  { name: '状元湖', icon: '🌊', spot: [136, 320] },
  { name: '综合楼', icon: '🏢', spot: [197, 266] },
  { name: '集会广场', icon: '🚩', spot: [272, 344] },
  { name: '北运动场停机坪', icon: '🚁', spot: [338, 86] },
  { name: '东大门', icon: '⛩️', spot: [374, 262] },
];

export const RANKS = [
  { name: '太和新生', need: 0, badge: '🌱' },
  { name: '校园达人', need: 80, badge: '⭐' },
  { name: '飞车专家', need: 220, badge: '🏎️' },
  { name: '物理奇才', need: 420, badge: '⚡' },
  { name: '太和传奇', need: 700, badge: '👑' },
] as const;

export function rankFor(credit: number, doneCount: number, up: Upgrades) {
  const score = credit + doneCount * 35 + (up.turbo + up.tires + up.cannon + up.pad) * 45;
  let cur = 0;
  for (let i = 0; i < RANKS.length; i++) if (score >= RANKS[i].need) cur = i;
  const next = RANKS[cur + 1];
  const pct = next ? Math.min(100, Math.round(((score - RANKS[cur].need) / (next.need - RANKS[cur].need)) * 100)) : 100;
  return { ...RANKS[cur], score, next, pct };
}

export type Achievement = { id: string; icon: string; name: string; desc: string; ok: (s: CareerStats, done: number, up: Upgrades) => boolean };
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'air', icon: '🚀', name: '空中飞人', desc: '单次飞车滞空超过 3.5 米', ok: s => s.bestJump >= 3.5 },
  { id: 'drift', icon: '💨', name: '秋名山车神', desc: '单次连续漂移超过 35 米', ok: s => s.bestDrift >= 35 },
  { id: 'miss', icon: '⚡', name: '刀尖舞者', desc: '累计完成 8 次极限擦车', ok: s => s.nearMiss >= 8 },
  { id: 'wreck', icon: '🧱', name: '拆迁大队长', desc: '累计拆毁 40 块物理构件', ok: s => s.destroyed >= 40 },
  { id: 'sky', icon: '🚁', name: '云端飞侠', desc: '累计穿越 5 道金色空中飞环', ok: s => s.skyRings >= 5 },
  { id: 'race', icon: '🏁', name: '国泰车王', desc: '赢得 1 场校园 GT 竞速冠军', ok: s => s.racesWon >= 1 },
  { id: 'photo', icon: '📸', name: '校园摄影师', desc: '使用拍照模式保存 1 张照片', ok: s => s.photos >= 1 },
  { id: 'tune', icon: '🔧', name: '满配极客', desc: '累计购买 4 级物理改装', ok: (_s, _d, u) => u.turbo + u.tires + u.cannon + u.pad >= 4 },
];

export type PhoneHost = {
  credit: () => number;
  doneCount: () => number;
  totalMissions: () => number;
  upgrades: () => Upgrades;
  stats: () => CareerStats;
  paint: () => string;
  stars: () => number;
  assistMode: () => 'sim' | 'comfort';
  weatherMode: () => 'clear' | 'rain' | 'storm';
  festivalOn: () => boolean;
  raceActive: () => boolean;
  clockText: () => string;
  summon: (kind: 5 | 6 | 1 | 0 | 4, cost: number) => void;
  summonHeli: () => void;
  setPaint: (hex: string) => void;
  buyUpgrade: (key: keyof Upgrades, cost: number) => void;
  toggleAssist: () => void;
  openStudio: () => void;
  onTabRender?: (root: HTMLElement) => void;
  teleport: (spot: Spot, name: string) => void;
  startRace: (id: RaceId) => void;
  stopRace: () => void;
  startCampaign: () => void;
  cycleWeather: () => void;
  toggleFestival: () => void;
  repairWorld: () => void;
  openPhoto: () => void;
  apologize: () => void;
  close: () => void;
};

type Tab = 'garage' | 'tune' | 'world' | 'career';

export class CampusPhone {
  readonly root: HTMLElement;
  open = false;
  private tab: Tab = 'garage';

  constructor(private host: PhoneHost) {
    const t = document.createElement('template');
    t.innerHTML = `
      <aside id="g-phone" hidden>
        <div class="ph-top">
          <span class="ph-brand">${svgIcon('phone', 15)} 太和校园终端 · TITAN</span>
          <span class="ph-clock">15:30</span>
          <button type="button" class="ph-x" aria-label="关闭终端">${svgIcon('close', 14)}</button>
        </div>
        <div class="ph-bar">
          <span class="ph-rank">🌱 太和新生</span>
          <span class="ph-cred">学分 <b>0</b></span>
        </div>
        <nav class="ph-tabs">
          <button type="button" data-tab="garage" class="on">${svgIcon('car', 14)} 载具</button>
          <button type="button" data-tab="tune">${svgIcon('sliders', 14)} 改装</button>
          <button type="button" data-tab="world">${svgIcon('flag', 14)} 盛典</button>
          <button type="button" data-tab="career">${svgIcon('trophy', 14)} 生涯</button>
        </nav>
        <div class="ph-body"></div>
      </aside>`.trim();
    this.root = t.content.firstElementChild as HTMLElement;
    this.bind();
  }

  private bind() {
    this.root.querySelector('.ph-x')!.addEventListener('click', () => this.host.close());
    this.root.querySelector('.ph-tabs')!.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-tab]');
      if (!b?.dataset.tab) return;
      this.tab = b.dataset.tab as Tab;
      this.render();
      this.host.onTabRender?.(this.root);
    });
    this.root.querySelector('.ph-body')!.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b || (b as HTMLButtonElement).disabled) return;
      const d = b.dataset;
      if (d.heli !== undefined) { this.host.summonHeli(); this.render(); }
      else if (d.car !== undefined) { this.host.summon(+d.car as 5 | 6 | 1 | 0 | 4, +(d.cost ?? 0)); this.render(); }
      else if (d.paint) { this.host.setPaint(d.paint); this.render(); }
      else if (d.up) { this.host.buyUpgrade(d.up as keyof Upgrades, +(d.cost ?? 0)); this.render(); }
      else if (d.tp !== undefined) { const tp = TELEPORTS[+d.tp]; if (tp) this.host.teleport(tp.spot, tp.name); }
      else if (d.race) { this.host.startRace(d.race as RaceId); }
      else if (d.act === 'abortRace') { this.host.stopRace(); this.render(); }
      else if (d.act === 'assist') { this.host.toggleAssist(); this.render(); }
      else if (d.act === 'studio') { this.host.openStudio(); }
      else if (d.act === 'camp') { this.host.startCampaign(); }
      else if (d.act === 'weather') { this.host.cycleWeather(); this.render(); }
      else if (d.act === 'festival') { this.host.toggleFestival(); this.render(); }
      else if (d.act === 'repair') { this.host.repairWorld(); this.render(); }
      else if (d.act === 'photo') { this.host.openPhoto(); }
      else if (d.act === 'clear') { this.host.apologize(); this.render(); }
    });
  }

  show(on: boolean) {
    this.open = on;
    this.root.hidden = !on;
    if (on) this.render();
  }

  render() {
    const credit = this.host.credit(), up = this.host.upgrades(), st = this.host.stats(), done = this.host.doneCount();
    const rk = rankFor(credit, done, up);
    this.root.querySelector('.ph-clock')!.textContent = this.host.clockText();
    this.root.querySelector('.ph-rank')!.textContent = `${rk.badge} ${rk.name}`;
    this.root.querySelector('.ph-cred b')!.textContent = String(credit);
    this.root.querySelectorAll<HTMLElement>('.ph-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));

    const body = this.root.querySelector('.ph-body')!;
    if (this.tab === 'garage') {
      const curPaint = this.host.paint();
      const swatches = PAINTS.map(p => `<button type="button" class="ph-swatch ${p.hex === curPaint ? 'on' : ''}" data-paint="${p.hex}" title="${p.name}" style="background:${p.hex}"></button>`).join('');
      const cars = GARAGE_CARS.map(c => {
        const afford = credit >= c.cost;
        return `<button type="button" class="ph-card" data-car="${c.kind}" data-cost="${c.cost}" ${afford ? '' : 'disabled'}>
          <span class="ph-ic">${c.icon}</span>
          <span class="ph-info"><b>${c.name}</b><small>${c.desc}</small></span>
          <span class="ph-price">${c.cost ? c.cost + ' 学分' : '免费'}</span>
        </button>`;
      }).join('');
      body.innerHTML = `
        <div class="ph-sec"><span>专属涂装（实时同步跑车与直升机）</span><div class="ph-swatches">${swatches}</div></div>
        <div class="ph-sec"><span>海陆空载具一键呼叫</span><div class="ph-list">
          <button type="button" class="ph-card ph-epic" data-heli="1">
            <span class="ph-ic">🚁</span>
            <span class="ph-info"><b>召唤「太和号」涡轴直升机</b><small>空降至前方空地 · 140m 巡航 · 随时高空跳伞/翼装</small></span>
            <span class="ph-price">免费呼叫</span>
          </button>
          ${cars}
        </div></div>`;
      return;
    }

    if (this.tab === 'tune') {
      const sim = this.host.assistMode() === 'sim';
      const items = UPGRADE_SPECS.map(u => {
        const lv = up[u.key], max = lv >= 2, cost = max ? 0 : u.costs[lv], afford = !max && credit >= cost;
        const pips = [0, 1].map(i => `<i class="${lv > i ? 'on' : ''}"></i>`).join('');
        return `<button type="button" class="ph-card" data-up="${u.key}" data-cost="${cost}" ${max || !afford ? 'disabled' : ''}>
          <span class="ph-ic">${u.icon}</span>
          <span class="ph-info"><b>${u.name} <span class="ph-pips">${pips}</span></b><small>${u.desc}</small></span>
          <span class="ph-price ${max ? 'max' : ''}">${max ? '已满级' : cost + ' 学分'}</span>
        </button>`;
      }).join('');
      body.innerHTML = `
        <div class="ph-sec"><span>120Hz 车辆动力学与电控调校</span><div class="ph-list">
          <button type="button" class="ph-card ${sim ? 'ph-epic' : 'ph-live'}" data-act="assist">
            <span class="ph-ic">${sim ? svgIcon('flame', 20) : svgIcon('shield', 20)}</span>
            <span class="ph-info"><b>${sim ? '拟真赛道模式（SIM）' : '辅助舒适模式（COMFORT）'}</b><small>${sim ? '强重心转移 · 后驱甩尾 · 真实 6 速扭矩与下压力' : '强力 TCS 牵引力控制 + ABS 防抱死 · 雨雪极稳'}</small></span>
            <span class="ph-price">点此切换</span>
          </button>
          <button type="button" class="ph-card ph-live" data-act="studio">
            <span class="ph-ic">${svgIcon('sliders', 20)}</span>
            <span class="ph-info"><b>打开 TITAN PRO 实时调校台</b><small>Tweakpane 实验室：月球重力 · 抓地/下压力 · HDR 辉光与胶片调色</small></span>
            <span class="ph-price">快捷键 F9</span>
          </button>
        </div></div>
        <div class="ph-sec"><span>物理改装实时生效于 Rapier 引擎</span><div class="ph-list">${items}</div></div>`;
      return;
    }

    if (this.tab === 'world') {
      const tps = TELEPORTS.map((t, i) => `<button type="button" class="ph-chip" data-tp="${i}">${t.icon} ${t.name}</button>`).join('');
      const stars = this.host.stars(), wmode = this.host.weatherMode(), fest = this.host.festivalOn(), racing = this.host.raceActive();
      const wLabel = wmode === 'storm' ? '⛈️ 当前：雷暴闪电（点此转晴）' : wmode === 'rain' ? '🌧️ 当前：细雨模式（点此升级雷暴）' : '☀️ 当前：晴朗天气（点此开启细雨）';
      const abortBtn = racing
        ? `<button type="button" class="ph-card ph-warn" data-act="abortRace"><span class="ph-ic">🛑</span><span class="ph-info"><b>退出当前 GT 赛事</b><small>立即结束比赛并清空赛道拱门与 AI 对手</small></span><span class="ph-price">退出</span></button>`
        : '';
      const races = RACES.map(r => `<button type="button" class="ph-card" data-race="${r.id}">
        <span class="ph-ic">${r.storm ? '⚡' : '🏁'}</span>
        <span class="ph-info"><b>${r.name}</b><small>${r.desc}</small></span>
        <span class="ph-price">+${r.credit} 学分</span>
      </button>`).join('');
      body.innerHTML = `
        <div class="ph-sec"><span>🎬 史诗主线战役</span><div class="ph-list">
          <button type="button" class="ph-card ph-epic" data-act="camp"><span class="ph-ic">🌩️</span><span class="ph-info"><b>开启《太和风暴》4 章主线</b><small>极速入场 → 雷暴天网 → 引力奇观 → 无人机云端盛典</small></span><span class="ph-price">立即出发</span></button>
        </div></div>
        <div class="ph-sec"><span>🏁 校园 GT 竞速联赛（真实实体碰撞）</span><div class="ph-list">${abortBtn}${races}</div></div>
        <div class="ph-sec"><span>☁️ 高空云层俯冲传送</span><div class="ph-grid">${tps}</div></div>
        <div class="ph-sec"><span>🌌 天象盛典与世界指令</span><div class="ph-list">
          <button type="button" class="ph-card ${fest ? 'ph-live' : ''}" data-act="festival"><span class="ph-ic">🎆</span><span class="ph-info"><b>${fest ? '关闭 300 架无人机灯光秀' : '开启状元湖 300 架无人机盛典'}</b><small>夜空编队拼出 1938 / 太和 / 双星环 / 璀璨飞翼 + 烟花矩阵</small></span><span class="ph-price ${fest ? 'max' : ''}">${fest ? '演出中' : '免费'}</span></button>
          <button type="button" class="ph-card ${wmode !== 'clear' ? 'ph-live' : ''}" data-act="weather"><span class="ph-ic">${wmode === 'storm' ? '⛈️' : wmode === 'rain' ? '🌧️' : '☀️'}</span><span class="ph-info"><b>${wLabel}</b><small>晴朗 / 细雨 / 3D 分叉雷暴闪电 + 物理侧风与滚雷</small></span><span class="ph-price">切换</span></button>
          <button type="button" class="ph-card" data-act="repair"><span class="ph-ic">🔧</span><span class="ph-info"><b>复原巨型多米诺与七层巨塔</b><small>一键重建全部可破坏沙盒奇观与路灯</small></span><span class="ph-price">免费</span></button>
          <button type="button" class="ph-card" data-act="photo"><span class="ph-ic">📸</span><span class="ph-info"><b>时间冻结拍照模式</b><small>自由飞行镜头 + 4 种滤镜导出高清 PNG</small></span><span class="ph-price">快捷键 K</span></button>
          <button type="button" class="ph-card" data-act="clear" ${stars > 0 && credit >= 20 ? '' : 'disabled'}><span class="ph-ic">🙏</span><span class="ph-info"><b>向保安诚恳认错</b><small>${stars > 0 ? `立即解除当前 ${stars}★ 校园通缉与路障` : '当前无通缉星级'}</small></span><span class="ph-price">20 学分</span></button>
        </div></div>`;
      return;
    }

    // career tab
    const achs = ACHIEVEMENTS.map(a => {
      const got = a.ok(st, done, up);
      return `<div class="ph-ach ${got ? 'on' : ''}"><span>${a.icon}</span><div><b>${a.name}</b><small>${a.desc}</small></div></div>`;
    }).join('');
    body.innerHTML = `
      <div class="ph-rankbox">
        <div class="ph-rhead"><b>${rk.badge} ${rk.name}</b><span>${rk.next ? `距离「${rk.next.name}」${rk.pct}%` : '最高荣誉'}</span></div>
        <div class="ph-prog"><i style="width:${rk.pct}%"></i></div>
      </div>
      <div class="ph-stats">
        <div><small>完成任务</small><b>${done} / ${this.host.totalMissions()}</b></div>
        <div><small>GT 冠军</small><b>${st.racesWon} 次</b></div>
        <div><small>空中飞环</small><b>${st.skyRings} 道</b></div>
        <div><small>最高飞跃</small><b>${st.bestJump.toFixed(1)} m</b></div>
        <div><small>极限擦车</small><b>${st.nearMiss} 次</b></div>
        <div><small>拆毁构件</small><b>${st.destroyed} 块</b></div>
      </div>
      <div class="ph-sec"><span>荣誉徽章</span><div class="ph-achs">${achs}</div></div>`;
  }
}

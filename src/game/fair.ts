import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import { snake } from './builds';
import { Beacon, type Noises } from './fx';
import type { GadgetId, Gadgets } from './gadgets';
import type { Marks } from './marks';
import type { Sandbox } from './sandbox';

/* Small contests on the sports ground with what the player carries: a ring to stand in, a few shots, a score, up to three stars.
   The clock starts with the first shot. After the last one the player may walk up to whatever is still falling. R begins again at any time, also
   when it is over, without going back to the ring. New stars are paid in full, a new record a little, anything else next to nothing. */
type Game = { id: string; name: string; rule: string; /** one line, stays in view */ short: string; at: [number, number]; to: [number, number]; tool: GadgetId; /** shots, 0: any number */ shots: number; /** seconds */ time: number; stars: [number, number, number]; unit: string };
const HEAD = snake()[0], SPOT: [number, number] = [381 + HEAD.x, 86 + HEAD.z];
const GAMES: Game[] = [
  { id: 'pins', name: '十根木桩', rule: '两颗弹力球，打倒十根木桩', short: '第一颗打正中，第二颗补剩下的', at: [322, 62], to: [322, 44], tool: 'bouncy', shots: 2, time: 40, stars: [4, 7, 10], unit: '根' },
  { id: 'snake', name: '一推到底', rule: '长龙断成三段，三颗球让它全倒下', short: '打每一段的头一块，越远越要抬高一点', at: [SPOT[0] - 1, SPOT[1] + 7], to: SPOT, tool: 'bouncy', shots: 3, time: 60, stars: [9, 29, 49], unit: '块' },
  { id: 'tower', name: '三球拆塔', rule: '三颗球，把纸箱塔拆光', short: '先打底下，塔会自己倒', at: [364, 60], to: [364, 44], tool: 'bouncy', shots: 3, time: 45, stars: [12, 18, 22], unit: '个' },
  { id: 'range', name: '气球靶场', rule: '30 秒打气球，连中不断分数翻倍，金色的算三个', short: '连中 4 个后每个算两分，8 个后算三分，打空就断', at: [312, 100], to: [312, 80], tool: 'paint', shots: 0, time: 30, stars: [12, 28, 45], unit: '分' },
];
const KEY = 'taihe.fair', PAY = [15, 25, 40], ALL = 100, BALLOONS = 9, R = 0.42, AFTER = 16;
type Balloon = { mesh: THREE.Mesh; x: number; y: number; z: number; swing: number; seed: number; gold: boolean; out: number };
export type FairHost = {
  pay(n: number, text: string): void; say(text: string, s: number): void; title(a: string, b: string): void; select(id: GadgetId): void; face(x: number, z: number): void; put(x: number, z: number): void;
  /** a word that rises from there, see pops.ts */ pop(text: string, at: THREE.Vector3, size?: number, ink?: string, key?: string): void; /** time holds its breath for so many seconds */ beat(s: number): void;
};
const GOLD = '#ffd84a';

export class Fair {
  now: Game | null = null; /** just over: R takes it up again */ over: Game | null = null; private overT = 0; private left = 0; private t = 0; private calm = 0; score = 0; private streak = 0; private going = false; private rings: Beacon[]; /** stars by name, and the best score under name# */ private best: Record<string, number>; private balloons: Balloon[] = []; private hud: HTMLElement | null = null; private end1 = '';
  private air = new Set<THREE.Vector3>(); private used = new Set<THREE.Vector3>(); private at = new THREE.Vector3();
  constructor(live: LivePass, private box: Sandbox, private tools: Gadgets, private marks: Marks, private noise: Noises, private floor: (x: number, z: number) => number, private h: FairHost) {
    try { this.best = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { this.best = {}; }
    this.rings = GAMES.map(() => new Beacon(live)); const ball = new THREE.SphereGeometry(R, 24, 18).scale(1, 1.18, 1);
    for (let i = 0; i < BALLOONS; i++) {
      const gold = i === 0, tint = new THREE.Color().setHSL(gold ? 0.13 : (i * 0.381) % 1, gold ? 1 : 0.82, 0.5), mesh = new THREE.Mesh(ball, new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, tint: { value: tint } }, toneMapped: false,
        vertexShader: `varying vec3 vN, vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = mat3(modelMatrix) * normal; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `${LIVE_LIGHT} uniform vec3 tint; varying vec3 vN, vW; void main(){ if (hidden(0.03) < 0.5) discard; vec3 n = normalize(vN), ray = normalize(vW - eye); float nl = max(dot(n, dir), 0.0), sh = nl > 0.0 ? sunny3(vW, n) : 0.0, through = pow(max(dot(ray, dir), 0.0), 3.0); vec3 L = skyC * mix(0.55, 1.0, n.y * 0.5 + 0.5) + sunC * (nl * sh + 0.25 * through); if (lamps > 0.0) L += lamps * lampLight(vW, n, 0.3); vec3 c = tint * L + (skyC * 0.6 * pow(1.0 - abs(dot(n, ray)), 3.0)) + sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), 90.0) * 1.2; gl_FragColor = vec4(film(c), 1.0); }` }));
      mesh.visible = false; mesh.frustumCulled = false; live.scene.add(mesh); this.balloons.push({ mesh, x: 0, y: 0, z: 0, swing: 0, seed: i * 1.7, gold, out: 0 });
    }
  }
  /** rings and results on the map */
  spots() { return GAMES.map(g => ({ x: wx(g.at[0]), z: wz(g.at[1]), name: g.name, stars: this.best[g.id] ?? 0 })); }
  show(on: boolean) { GAMES.forEach((g, i) => { if (on && !this.now && !this.hush) { const x = wx(g.at[0]), z = wz(g.at[1]); this.rings[i].at(x, this.floor(x, z), z, 1.3, 0.9, '#7fe3ff'); } else this.rings[i].off(); }); if (!on) this.drop(); }
  /** on a job the rings would be taken for its goals */
  quiet(busy: boolean) { if (busy === this.hush) return; this.hush = busy; if (busy) { this.drop(); for (const r of this.rings) r.off(); } else this.show(true); } private hush = false;
  near(p: THREE.Vector3): Game | null { return this.now ? null : GAMES.find(g => Math.hypot(wx(g.at[0]) - p.x, wz(g.at[1]) - p.z) < 1.7) ?? null; }
  label(g: Game) { const s = this.best[g.id] ?? 0; return `挑战：${g.name}　${'★'.repeat(s)}${'☆'.repeat(3 - s)}`; }

  begin(g: Game, hud: HTMLElement) {
    this.now = g; this.over = null; this.hud = hud; this.left = g.shots; this.t = g.time; this.score = this.streak = this.calm = 0; this.going = false; this.air.clear(); this.used.clear(); for (const r of this.rings) r.off(); this.box.rebuild(g.id); this.tools.wipe(); this.h.put(wx(g.at[0]), wz(g.at[1])); this.h.face(wx(g.to[0]), wz(g.to[1])); this.h.select(g.tool);
    if (g.id === 'range') this.balloons.forEach(b => this.float(b)); this.h.say(`<b>${g.name}</b>　${g.rule}`, 4); this.noise.ping(); this.draw();
  }
  /** from the beginning, at once; false: there is nothing to begin again */
  retry() { const g = this.now ?? this.over; if (!g || !this.hud || (this.now && !this.going)) return !!this.now; for (const b of this.balloons) b.mesh.visible = false; this.begin(g, this.hud); return true; }
  /** may this be fired now? counts the shot */
  shot(tool: GadgetId): boolean {
    const g = this.now; if (!g) return true; if (tool !== g.tool) { this.h.say(`这个挑战只能用${g.tool === 'paint' ? '彩绘球' : '弹力球'}`, 2); return false; } this.going = true; if (!g.shots) return true; if (this.left <= 0) return false; this.left--; this.calm = 0; this.draw(); return true;
  }
  drop(why = '') { this.over = null; if (this.hud) this.hud.hidden = true; if (!this.now) return; this.now = null; for (const b of this.balloons) b.mesh.visible = false; if (why) { this.h.say(why, 2.5); this.noise.fail(); } }

  update(dt: number, t: number, p: THREE.Vector3) {
    if (this.over && ((this.overT -= dt) <= 0 || Math.hypot(p.x - wx(this.over.at[0]), p.z - wz(this.over.at[1])) > 45)) this.drop();
    const g = this.now; if (!g) return; const was = this.t; if (this.going) this.t -= dt; const a = Math.hypot(p.x - wx(g.at[0]), p.z - wz(g.at[1]));
    if (a > 4.5 && (!g.shots || this.left > 0)) { this.drop('走出圈外了，这一局不算'); this.show(true); return; }
    if (g.id === 'range') { this.shoot(dt, t); if (this.going && this.t < 5 && this.t > 0 && Math.ceil(this.t) !== Math.ceil(was)) this.noise.tick(); }
    else {
      const [n, all] = this.box.fallen(g.id); if (n !== this.score) this.fell(g, n, all); if (this.left <= 0) this.calm += dt;
      if (this.left <= 0 && this.calm > 0.8 && this.box.still(g.id)) this.calm = 9;
    }
    if (this.t <= 0 || this.calm > (g.id === 'snake' ? 2.6 : 3.6) || (g.id !== 'range' && this.score >= this.box.fallen(g.id)[1] && this.calm > 0.7) || (g.id !== 'range' && this.score >= this.box.fallen(g.id)[1] && this.left > 0 && (this.calm += dt) > 0.7)) this.end(g); else this.draw();
  }
  /** more of it has come down: the count climbs, and so does the note */
  private fell(g: Game, n: number, all: number) {
    const was = this.score, star = g.stars.filter(s => n >= s).length > g.stars.filter(s => was >= s).length; this.score = n; this.calm = 0; this.at.copy(this.box.last); this.at.y = Math.max(this.at.y, 0.6) + 0.9;
    this.noise.climb(Math.round(n / all * 21)); this.h.pop(n >= all ? '全倒！' : String(n), this.at, n >= all ? 3 : star ? 2 : 1.2, star || n >= all ? GOLD : '#fff', 'fall');
    if (n >= all) { this.h.beat(0.45); this.marks.puff(6, this.at.x, this.at.y, this.at.z, 26, 7, 0.14, 1.1, 0, 0, 0.13, 2.5); } else if (star) this.noise.ping();
  }
  private float(b: Balloon) { const near = Math.random(), d = 11 + near * 20; b.x = wx(312) + (Math.random() - 0.5) * (10 + d * 0.6); b.z = wz(100) - d; b.y = this.floor(b.x, b.z) + 1.2 + Math.random() * 6; b.swing = b.gold ? 3.4 : Math.random() < 0.4 ? 1.8 : 0.35; b.out = 0; b.mesh.visible = true; }
  /** what a balloon is worth now */ private get times() { return this.streak >= 8 ? 3 : this.streak >= 4 ? 2 : 1; }
  private shoot(dt: number, t: number) {
    const fly = this.tools.flying(); for (const q of this.air) if (!fly.includes(q)) { if (!this.used.has(q) && this.streak) { if (this.streak >= 4) this.h.pop('断了', q, 1, '#c9d2df'); this.streak = 0; } this.used.delete(q); this.air.delete(q); } for (const q of fly) this.air.add(q);
    for (const b of this.balloons) {
      if (b.out > 0) { if ((b.out -= dt) <= 0) this.float(b); continue; } b.mesh.position.set(b.x + Math.sin(t * (b.gold ? 1.3 : 0.7) + b.seed) * b.swing, b.y + Math.sin(t * 0.9 + b.seed * 2) * 0.25, b.z);
      for (const q of fly) if (q.distanceTo(b.mesh.position) < R + 0.42) {
        const two = this.used.has(q), from = this.times; this.used.add(q); this.streak++; const k = this.times, n = (b.gold ? 3 : 1) * k; this.score += n; const at = b.mesh.position; this.marks.puff(6, at.x, at.y, at.z, 14, 5, 0.12, 0.6, 0, 0, (b.mesh.material as THREE.ShaderMaterial).uniforms.tint.value.getHSL({ h: 0, s: 0, l: 0 }).h);
        this.noise.pop(); this.noise.climb(Math.min(18, this.streak)); this.h.pop(two ? `一箭双雕 +${n}` : `+${n}`, at, b.gold || two ? 2 : 1 + k * 0.2, b.gold || k > 1 ? GOLD : '#fff'); if (k > from) this.h.say(`连中 ${this.streak} 个，每个算 <b>${k}</b> 分`, 1.6); b.mesh.visible = false; b.out = 0.5 + Math.random() * 0.6; break;
      }
    }
  }
  private end(g: Game) {
    const stars = g.stars.filter(s => this.score >= s).length, was = this.best[g.id] ?? 0, old = this.best[g.id + '#'] ?? 0, record = this.score > old; let pay = 0; for (let i = was; i < stars; i++) pay += PAY[i]; if (!pay && stars) pay = record && old ? 12 : 2 + stars * 2;
    if (stars > was) this.best[g.id] = stars; if (record) this.best[g.id + '#'] = this.score; const all = !this.best.all && GAMES.every(q => this.best[q.id] === 3); if (all) this.best.all = 1; if (record || stars > was) try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch { /* private window */ }
    const next = g.stars[stars]; this.end1 = `<em>${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</em><b>${g.name}</b><span>${this.score} ${g.unit}</span>`; this.now = null; for (const b of this.balloons) b.mesh.visible = false; this.over = g; this.overT = AFTER; this.show(true); this.show1(record && old ? '新纪录！' : `最好 ${Math.max(old, this.score)} ${g.unit}`, next ? `再多 ${next - this.score} ${g.unit}就是${['一', '两', '三'][stars]}星` : '满分');
    if (stars === 3) { this.h.title('★★★', `${g.name}　${this.score} ${g.unit}，满分！`); this.h.beat(0.2); } if (pay) this.h.pay(pay, `${g.name} ${stars} 星`); if (all) { this.h.pay(ALL, '北操场四个挑战全部三星'); this.h.title('十二颗星集齐', `北操场四个挑战全部三星　学分 +${ALL}`); } if (stars) this.noise.pass(); else this.noise.fail();
  }
  /** the result stays in view as long as R begins again */
  private show1(a: string, b: string) { const e = this.hud; if (!e) return; e.hidden = false; e.className = 'over'; e.innerHTML = `${this.end1}<p>${a}　${b}</p><p><kbd>R</kbd> 马上再来</p>`; this.rows = ''; } private rows = '';
  private draw() {
    const g = this.now, e = this.hud; if (!g || !e) return; e.hidden = false; const top = g.stars[2], late = !g.shots && this.t < 5.5, side = g.shots ? '●'.repeat(this.left) + '○'.repeat(g.shots - this.left) : `${Math.max(0, Math.ceil(this.t))} 秒${this.times > 1 ? `　×${this.times}` : ''}`, best = this.best[g.id + '#'];
    const text = `<b>${g.name}</b><span>${this.score}<small> ${g.unit}</small></span><i class="${late ? 'late' : ''}">${side}</i><u><s style="width:${Math.min(100, this.score / top * 100).toFixed(0)}%"></s>${g.stars.map(s => `<q class="${this.score >= s ? 'on' : ''}" style="left:${s / top * 100}%">★<small>${s}</small></q>`).join('')}</u><p>${this.going ? best ? `最好 ${best} ${g.unit}　<kbd>R</kbd> 重来` : '<kbd>R</kbd> 重来' : g.short}</p>`;
    if (text !== this.rows) { e.className = ''; e.innerHTML = this.rows = text; }
  }
}

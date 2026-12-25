import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import { snake } from './builds';
import { Beacon, type Noises } from './fx';
import type { GadgetId, Gadgets } from './gadgets';
import type { Marks } from './marks';
import type { Sandbox } from './sandbox';

/* Small contests on the sports ground with what the player carries: a ring to stand in, a few shots, a score, up to three stars.
   A better result than ever before is paid in full for every new star, anything else with a little. */
type Game = { id: string; name: string; rule: string; at: [number, number]; to: [number, number]; tool: GadgetId; /** shots, 0: any number */ shots: number; /** seconds */ time: number; stars: [number, number, number]; unit: string; build?: string };
const HEAD = snake()[0], SPOT: [number, number] = [381 + HEAD.x, 86 + HEAD.z];
const GAMES: Game[] = [
  { id: 'pins', name: '十根木桩', rule: '两颗弹力球，打倒十根木桩', at: [322, 62], to: [322, 44], tool: 'bouncy', shots: 2, time: 40, stars: [5, 8, 10], unit: '根' },
  { id: 'snake', name: '一推到底', rule: '只有一颗球，让整条长龙倒下去', at: [SPOT[0] - 1, SPOT[1] + 7], to: SPOT, tool: 'bouncy', shots: 1, time: 45, stars: [20, 45, 60], unit: '块' },
  { id: 'tower', name: '三球拆塔', rule: '三颗球，把纸箱塔拆光', at: [364, 60], to: [364, 44], tool: 'bouncy', shots: 3, time: 45, stars: [12, 18, 22], unit: '个' },
  { id: 'range', name: '气球靶场', rule: '30 秒里用彩绘球打爆气球，金色的算三个', at: [312, 100], to: [312, 80], tool: 'paint', shots: 0, time: 30, stars: [8, 15, 22], unit: '分' },
];
const KEY = 'taihe.fair', PAY = [15, 25, 40], BALLOONS = 9, R = 0.42;
type Balloon = { mesh: THREE.Mesh; x: number; y: number; z: number; swing: number; seed: number; gold: boolean; out: number };
export type FairHost = { pay(n: number, text: string): void; say(text: string, s: number): void; title(a: string, b: string): void; select(id: GadgetId): void; face(x: number, z: number): void; put(x: number, z: number): void };

export class Fair {
  now: Game | null = null; private left = 0; private t = 0; private calm = 0; private score = 0; private streak = 0; private rings: Beacon[]; private best: Record<string, number>; private balloons: Balloon[] = []; private hud: HTMLElement | null = null;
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
  quiet(busy: boolean) { if (busy === this.hush) return; this.hush = busy; if (busy) for (const r of this.rings) r.off(); else this.show(true); } private hush = false;
  near(p: THREE.Vector3): Game | null { return this.now ? null : GAMES.find(g => Math.hypot(wx(g.at[0]) - p.x, wz(g.at[1]) - p.z) < 1.7) ?? null; }
  label(g: Game) { const s = this.best[g.id] ?? 0; return `挑战：${g.name}　${'★'.repeat(s)}${'☆'.repeat(3 - s)}`; }

  begin(g: Game, hud: HTMLElement) {
    this.now = g; this.hud = hud; this.left = g.shots; this.t = g.time; this.score = this.streak = this.calm = 0; for (const r of this.rings) r.off(); this.box.rebuild(g.id); this.tools.wipe(); this.h.put(wx(g.at[0]), wz(g.at[1])); this.h.face(wx(g.to[0]), wz(g.to[1])); this.h.select(g.tool);
    if (g.id === 'range') this.balloons.forEach(b => this.float(b)); this.h.title(g.name, g.rule); this.noise.ping(); this.draw();
  }
  /** may this be fired now? counts the shot */
  shot(tool: GadgetId): boolean { const g = this.now; if (!g) return true; if (tool !== g.tool) { this.h.say(`这个挑战只能用${g.tool === 'paint' ? '彩绘球' : '弹力球'}`, 2); return false; } if (!g.shots) return true; if (this.left <= 0) return false; this.left--; this.calm = 0; this.draw(); return true; }
  drop(why = '') { if (!this.now) return; this.now = null; for (const b of this.balloons) b.mesh.visible = false; if (this.hud) { this.hud.hidden = true; } if (why) { this.h.say(why, 2.5); this.noise.fail(); } }

  update(dt: number, t: number, p: THREE.Vector3) {
    const g = this.now; if (!g) return; this.t -= dt; const a = Math.hypot(p.x - wx(g.at[0]), p.z - wz(g.at[1])); if (a > 4.5) { this.drop('走出圈外了，这一局不算'); this.show(true); return; }
    if (g.id === 'range') this.shoot(dt, t); else { const n = this.box.fallen(g.id)[0]; if (n !== this.score) { this.score = n; this.calm = 0; } if (this.left <= 0) this.calm += dt; }
    if (this.t <= 0 || this.calm > (g.id === 'snake' ? 2.6 : 3.6) || (g.build === undefined && g.id !== 'range' && this.score >= this.box.fallen(g.id)[1] && this.calm > 0.4)) this.end(g); else this.draw();
  }
  private float(b: Balloon) { const near = Math.random(), d = 11 + near * 20; b.x = wx(312) + (Math.random() - 0.5) * (10 + d * 0.6); b.z = wz(100) - d; b.y = this.floor(b.x, b.z) + 1.2 + Math.random() * 6; b.swing = b.gold ? 3.4 : Math.random() < 0.4 ? 1.8 : 0.35; b.out = 0; b.mesh.visible = true; }
  private shoot(dt: number, t: number) {
    const fly = this.tools.flying(); for (const b of this.balloons) {
      if (b.out > 0) { if ((b.out -= dt) <= 0) this.float(b); continue; } b.mesh.position.set(b.x + Math.sin(t * (b.gold ? 1.3 : 0.7) + b.seed) * b.swing, b.y + Math.sin(t * 0.9 + b.seed * 2) * 0.25, b.z);
      for (const q of fly) if (q.distanceTo(b.mesh.position) < R + 0.42) { this.score += b.gold ? 3 : 1; this.streak++; const at = b.mesh.position; this.marks.puff(6, at.x, at.y, at.z, 14, 5, 0.12, 0.6, 0, 0, (b.mesh.material as THREE.ShaderMaterial).uniforms.tint.value.getHSL({ h: 0, s: 0, l: 0 }).h); this.noise.pop(); b.mesh.visible = false; b.out = 0.7 + Math.random() * 0.9; break; }
    }
  }
  private end(g: Game) {
    const stars = g.stars.filter(s => this.score >= s).length, was = this.best[g.id] ?? 0; let pay = 0; for (let i = was; i < stars; i++) pay += PAY[i]; if (!pay && stars) pay = 5; if (stars > was) { this.best[g.id] = stars; try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch { /* private window */ } }
    this.drop(); this.show(true); this.h.title(`${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}　${this.score} ${g.unit}`, stars === 3 ? `${g.name}　满分！` : `${g.name}　三星要 ${g.stars[2]} ${g.unit}，按 E 再来一次`); if (pay) this.h.pay(pay, `${g.name} ${stars} 星`); if (stars) this.noise.pass(); else this.noise.fail();
  }
  private draw() { const g = this.now, e = this.hud; if (!g || !e) return; e.hidden = false; const shots = g.shots ? '●'.repeat(this.left) + '○'.repeat(g.shots - this.left) : `${Math.ceil(this.t)} 秒`, text = `<b>${g.name}</b><span>${this.score} ${g.unit}</span><i>${shots}</i>`; if (e.innerHTML !== text) e.innerHTML = text; }
}

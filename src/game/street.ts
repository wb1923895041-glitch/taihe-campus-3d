import * as THREE from 'three';
import type { Grid } from '../core/walk';
import { wx, wz } from '../world/layout';
import { BOYS, GIRLS, makeRoute, pupil, type People, type Route, type Someone } from '../world/people';
import { EAST } from '../world/traffic';
import type { Bubbles } from './cast';

/* Passers-by on the pavements of 国泰路 and 观音堂街. There are always the same few dozen of them: whoever is left far behind turns up again further
   on, out of sight, so the street is lively wherever the player goes and costs the same everywhere. */
type Walk = { route: Route; side: number };
type Pass = { group: Someone[]; walk: number };
const SAY = {
  hello: ['今天车真多啊。', '晚上吃什么？', '作业写完了吗？', '前面那家面馆还不错。', '走快点，要迟到了。', '周末一起打球去？', '老唐修车手艺真好。'],
  story0: ['听说综合楼二楼以前有个老广播室，锁了二十多年了。', '昨晚路过校门，好像有辆老灰车停了很久。', '你收音机调到 98.7 试试，夜里偶尔有沙沙声。'],
  story1: ['听说昨晚综合楼二楼居然亮灯了，保安跑了好几趟！', '对面修车铺的老唐，最近总在捣鼓老式收音机。', '有人看见雨夜里操场有直升机升空，是在拍校庆吗？'],
  story2: ['昨晚 98.7 的广播你听见了吗？我妈说那是她当年高中的校园电台！', '听说有个二十五年前的老站长回太和了，还带着一只旧铁箱。', '科技楼实验室今天一早灯就亮着，听说在修老磁带。'],
  story3: ['今晚 98.7 又有新节目！两代播音员一起录的！', '太和之声真的重新开播了，晚自习下课听着真舒服。', '听说状元湖和花戏楼的故事都被写进新广播稿里了！'],
  wet: ['哎呀，忘带伞了！', '雨越下越大了。', '快找个地方躲躲雨。'], cold: ['好冷啊，手都冻红了。', '下雪路滑，慢点走。'], night: ['这么晚了，早点回家吧。', '路灯亮了，真好看。'],
  fast: ['慢点开呀！', '哇，这车好快！', '开车看着点路！', '吓我一跳！'], horn: ['听见啦，听见啦。', '别按了，这就让。', '按什么喇叭呀。'], jump: ['哎哟，小心点！', '看路呀！'], drift: ['哇，漂移！', '这车技可以啊！'],
};
export type Mood = { wet: boolean; cold: boolean; night: boolean };

export class Street {
  private walks: Walk[] = []; private list: Pass[] = []; private seen = new THREE.Frustum(); private m = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.5); private k = 0; private quiet = 6; private told = new WeakMap<Someone, number>(); private T = 0; private horn = 0;
  constructor(private people: People, grid: Grid, private bubbles: Bubbles) {
    const line = (at: (t: number) => [number, number], n: number, sides: number[], wide = 1.2) => { // only where there is room for two abreast, all the way
      let run: THREE.Vector3[] = []; const end = () => { if (run.length > 30) { const route = makeRoute(run, false); for (const side of sides) this.walks.push({ route, side }); } run = []; };
      for (let t = 0; t <= n; t++) { const [x, z] = at(t); let ok = true; for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, 0, 1]) if (grid.blocked(x + a * wide, z + b * wide)) ok = false; if (ok) run.push(new THREE.Vector3(x, people.ground(x, z), z)); else end(); } end(); };
    line(t => [wx(-4.4), wz(-120 + t)], 910, [0.45, 1.1]); line(t => [wx(31), wz(-120 + t)], 570, [0.45, 1.1]);
    const len = [0]; for (let i = 1; i < 5; i++) len.push(len[i - 1] + Math.hypot(EAST[i][0] - EAST[i - 1][0], EAST[i][1] - EAST[i - 1][1]));
    line(t => { const d = t + 255; let i = 1; while (i < 4 && len[i] < d) i++; const [a, b] = [EAST[i - 1], EAST[i]], l = len[i] - len[i - 1], f = Math.min(1, (d - len[i - 1]) / l), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; return [wx(a[0] + (b[0] - a[0]) * f - nx * 7.4), wz(a[1] + (b[1] - a[1]) * f - ny * 7.4)]; }, Math.floor(len[4] - 255), [0.1], 0.5);
    if (!this.walks.length) return;
    for (let i = 0; i < 24; i++) {
      const r = (k: number) => { const v = Math.sin(i * 53.7 + k * 19.1) * 24634.6; return v - Math.floor(v); }, two = r(1) < 0.42, grown = r(2) < 0.45, n = two ? 2 : 1, group: Someone[] = [], v = 1.0 + r(3) * 0.45;
      for (let j = 0; j < n; j++) { const body = grown ? (r(4 + j) < 0.5 ? 5 : 6) : r(4 + j) < 0.5 ? BOYS[Math.floor(r(6 + j) * 2)] : GIRLS[Math.floor(r(6 + j) * 4)], size = (pupil(body) ? 0.92 : 0.96) + r(8 + j) * 0.07, clip = r(10 + j) < 0.5 ? 'walk' : 'walk2', c = (people as unknown as { bodies: { clips: Record<string, { speed: number }> }[] }).bodies[body].clips, k = c[clip] ? clip : 'walk';
        const s = people.make(body, { pose: 'walk', clip: k, size, tint: r(12 + j), rate: v / (c[k].speed * size), phase: r(14 + j) }, 1200 + i * 2 + j); people.list.push(s); group.push(s); }
      if (two) { group[0].mate = group[1]; group[1].mate = group[0]; } this.list.push({ group, walk: 0 }); this.place(this.list[i], i % this.walks.length, r(16), r(17) < 0.5 ? 1 : -1);
    }
  }
  private place(p: Pass, w: number, f: number, dirn: number) { const { route, side } = this.walks[w]; p.walk = w; p.group.forEach((s, j) => { s.route = route; s.at = 1 + (route.total - 2) * f; s.dirn = dirn; s.side = side + j * 0.62 - (p.group.length - 1) * 0.2; s.stray = 0; const q = route.pts[Math.min(route.pts.length - 1, Math.round(s.at))]; s.pos.copy(q); s.yaw = Math.atan2(0, dirn); }); }
  private hidden(p: THREE.Vector3) { this.ball.center.copy(p).y += 1; return !this.seen.intersectsSphere(this.ball); }
  show(on: boolean) { for (const p of this.list) for (const s of p.group) s.unseen = !on; }
  /** a horn sounds at that place */
  honk() { this.horn = 1.2; }

  update(dt: number, me: THREE.Vector3, speed: number, ride: boolean, drift: boolean, cam: THREE.PerspectiveCamera, mood: Mood, others: readonly Someone[], storyDone = 0) {
    this.T += dt; this.horn -= dt; if (!this.list.length) return; this.seen.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // one group each picture: far behind? then on again somewhere ahead
    const p = this.list[this.k++ % this.list.length], far = Math.hypot(p.group[0].pos.x - me.x, p.group[0].pos.z - me.z);
    if (far > 150 && this.hidden(p.group[0].pos)) for (let i = 0; i < 6; i++) { const w = Math.floor(Math.random() * this.walks.length), r = this.walks[w].route, f = Math.random(), q = r.pts[Math.min(r.pts.length - 1, Math.round(1 + (r.total - 2) * f))], d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 45 || d > 140 || (d < 95 && !this.hidden(q))) continue; this.place(p, w, f, Math.random() < 0.5 ? 1 : -1); break; }
    // a word now and then
    if ((this.quiet -= dt) > 0) return; this.quiet = 0.25; let who: Someone | null = null, bd = ride ? 9 : 5; for (const s of others) { if (s.unseen || s.pose === 'sit' || Math.abs(s.pos.x - me.x) > 9 || Math.abs(s.pos.z - me.z) > 9 || Math.abs(s.pos.y - me.y) > 1.5) continue; const d = Math.hypot(s.pos.x - me.x, s.pos.z - me.z); if (d < bd && this.T - (this.told.get(s) ?? -99) > 25) { bd = d; who = s; } } if (!who) return;
    const gossip = storyDone >= 12 ? SAY.story3 : storyDone >= 7 ? SAY.story2 : storyDone >= 3 ? SAY.story1 : SAY.story0;
    const say = who.leap ? SAY.jump : this.horn > 0 ? SAY.horn : ride && drift ? SAY.drift : ride ? (speed > 11 ? SAY.fast : null) : mood.wet ? SAY.wet : mood.cold && Math.random() < 0.4 ? SAY.cold : mood.night && Math.random() < 0.4 ? SAY.night : Math.random() < 0.42 ? gossip : SAY.hello; if (!say || this.bubbles.busy(who)) return;
    if (this.bubbles.say(who, say[Math.floor(Math.random() * say.length)])) { this.told.set(who, this.T); this.quiet = ride ? 2.5 : 6 + Math.random() * 7; }
  }
}

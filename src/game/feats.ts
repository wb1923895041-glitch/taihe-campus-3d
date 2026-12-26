import { wx, wz } from '../world/layout';
import { MEGA, RAMPS } from './sandbox';

/* Challenges that stand about the place and can be tried again and again: how far off a ramp, how fast past a point, how long sideways, how many pins.
   Each keeps the best result and gives one to three stars; the stars open colours for the nitro flame and the light under the car. */
export type Feat = { id: string; kind: 'jump' | 'speed' | 'drift' | 'bowl' | /** these two are done from the air, wherever one jumps */ 'land' | 'glide'; name: string; unit: string; x: number; z: number; r: number; /** one, two, three stars */ goals: [number, number, number]; tip: string };
const at = (sx: number, sy: number) => ({ x: wx(sx), z: wz(sy) });
/** from the end of the lane, looking north, to the pins */
export const LANE = { sx: 326, from: 128, pins: 74 };
export const FEATS: Feat[] = [
  { id: 'mega', kind: 'jump', name: MEGA.name, unit: '米', ...at(MEGA.sx, MEGA.sy), r: 12, goals: [30, 48, 62], tip: '踩着加速带冲上去，从火圈中间穿过' },
  ...RAMPS.map((r, i): Feat => ({ id: 'jump' + i, kind: 'jump', name: r.name, unit: '米', ...at(r.sx, r.sy), r: 9, goals: r.name.startsWith('北操场') ? [15, 38, 62] : [10, 22, 36], tip: '看谁飞得远：助跑越长、氮气越足越远' })),
  { id: 'speed0', kind: 'speed', name: '国泰路南测速点', unit: 'km/h', ...at(14, 470), r: 12, goals: [85, 115, 150], tip: '全速冲过去' },
  { id: 'speed1', kind: 'speed', name: '国泰路北测速点', unit: 'km/h', ...at(14, 170), r: 12, goals: [85, 115, 150], tip: '全速冲过去' },
  { id: 'drift0', kind: 'drift', name: '操场漂移圈', unit: '米', ...at(366, 112), r: 17, goals: [20, 45, 80], tip: '进圈后点空格甩尾，松开后按住油门一直漂' },
  { id: 'drift1', kind: 'drift', name: '国泰路漂移段', unit: '米', ...at(14, 385), r: 24, goals: [15, 30, 50], tip: '看准车流空当再甩尾' },
  { id: 'bowl', kind: 'bowl', name: '巨型保龄球', unit: '个', ...at(LANE.sx, LANE.pins), r: 6, goals: [6, 9, 10], tip: '开车从南边冲过来，撞倒十个瓶子。越正中倒得越多' },
  { id: 'land', kind: 'land', name: '定点跳伞', unit: '分', ...at(0, 0), r: 0, goals: [40, 70, 92], tip: '从直升机上跳下来，落到红圈正中' },
  { id: 'glide', kind: 'glide', name: '贴地滑翔', unit: '米', ...at(0, 0), r: 0, goals: [60, 150, 300], tip: '展开滑翔翼，离地面或楼顶不到 15 米往前飞' },
];
/** those that have a place of their own */
export const PLACED = FEATS.filter(f => f.kind !== 'land' && f.kind !== 'glide');
export const starsFor = (f: Feat, v: number | undefined) => v === undefined ? 0 : f.goals.filter(g => v >= g - 1e-6).length;
export const starRow = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

/** what stars open. hue: 0 to 1 round the colour circle, 2 runs through all of them, -1 as it always was or none at all */
export type Flair = { flame: number; glow: number };
export const FLAMES: { name: string; hue: number; need: number }[] = [{ name: '原厂蓝焰', hue: -1, need: 0 }, { name: '翡翠绿焰', hue: 0.38, need: 3 }, { name: '霓虹紫焰', hue: 0.79, need: 7 }, { name: '流光彩焰', hue: 2, need: 15 }];
export const GLOWS: { name: string; hue: number; need: number }[] = [{ name: '不装', hue: -1, need: 0 }, { name: '冰蓝底灯', hue: 0.54, need: 2 }, { name: '樱粉底灯', hue: 0.92, need: 5 }, { name: '熔金底灯', hue: 0.11, need: 10 }, { name: '流光底灯', hue: 2, need: 18 }];
export const hueNow = (h: number, t: number) => h > 1.5 ? (t * 0.35) % 1 : h;

/** follows the player past the challenges that are measured on the road; ramps and pins report by themselves */
export class Watch {
  private top = 0; private in: Feat | null = null; private base = 0; private long = 0; private idle = 0;
  reset() { this.in = null; this.top = this.long = this.idle = 0; }
  /** the one the player is in */ get here() { return this.in; }
  /** metres slid or km/h reached there so far */ get now() { return this.in?.kind === 'drift' ? this.long : this.top; }
  /** slid: metres of the slide that goes on now */
  update(dt: number, x: number, z: number, v: number, slid: number): { feat: Feat; value: number } | null {
    const f = this.in; let out: { feat: Feat; value: number } | null = null;
    if (f) {
      const gone = Math.hypot(x - f.x, z - f.z) > f.r + 3; if (f.kind === 'speed') this.top = Math.max(this.top, Math.abs(v) * 3.6);
      else { if (slid < this.base) this.base = 0; const more = slid - this.base; this.long += more; this.base = slid; this.idle = more > 0 ? 0 : this.idle + dt; }
      if (gone || f.kind === 'drift' && this.idle > 4 && this.long > 0) { const value = f.kind === 'speed' ? Math.round(this.top) : Math.round(this.long); this.reset(); if (value >= (f.kind === 'speed' ? 45 : 8)) out = { feat: f, value }; }
      return out;
    }
    for (const q of FEATS) if ((q.kind === 'speed' || q.kind === 'drift') && Math.hypot(x - q.x, z - q.z) < q.r) { this.in = q; this.top = this.long = this.idle = 0; this.base = slid; }
    return null;
  }
}

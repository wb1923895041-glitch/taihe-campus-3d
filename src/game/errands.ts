import type { Bonus, Mission, Spot } from './missions';

/* Errands that are made up afresh every time: what is carried, from where to where, and what makes it awkward. Places are ones the other jobs use too. */
const DOORS: [string, Spot][] = [['综合楼', [197, 266]], ['新教学楼', [291, 356.5]], ['科技楼东门', [277, 299]], ['花戏楼', [299, 261.8]], ['公园喷泉', [206, 317.5]], ['状元湖石拱桥', [135.7, 319.7]], ['集会广场', [272, 344]], ['公园小路', [178, 291]], ['东大门', [378, 261.5]]];
type Load = { name: string; brief: string; bonus?: Bonus; /** stars once it is picked up */ stars?: number; /** share of the usual time */ rush?: number };
const LOADS: Load[] = [
  { name: '热豆浆', brief: '刚出锅，趁热送到。', rush: 0.88 },
  { name: '生日蛋糕', brief: '骑车可以，但小心别撞花了。', bonus: { kind: 'gentle', most: 0, text: '一次都不撞' } },
  { name: '期末试卷', brief: '要低调，路上别惊动保安。', bonus: { kind: 'calm', text: '全程不惊动保安' } },
  { name: '校外的麻辣烫', brief: '学校不让带进来，保安正在找拎袋子的人，甩开他们送到！', stars: 2 },
  { name: '运动会奖牌', brief: '颁奖马上开始，越快越好。', rush: 0.78 },
  { name: '忘带的课本', brief: '同学在等，路上小心。', bonus: { kind: 'calm', text: '全程不惊动保安' } },
  { name: '给流浪猫的猫粮', brief: '听说保安队长不许喂猫，悄悄送过去。', stars: 1 },
];
let before = '';
/** `far`: metres along the way through these places */
export function errand(base: Mission, streak: number, far: (stops: Spot[]) => number): Mission {
  const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)], load = pick(LOADS.filter(l => l.name !== before)); before = load.name;
  const from = pick(DOORS.filter(d => Math.hypot(d[1][0] - base.start[0], d[1][1] - base.start[1]) > 25)), to = pick(DOORS.filter(d => Math.hypot(d[1][0] - from[1][0], d[1][1] - from[1][1]) > 70)), way = far([base.start, from[1], to[1]]);
  const limit = Math.ceil((way / 4.2 * (load.rush ?? 1) + 12 + (load.stars ? 25 : 0)) / 5) * 5, credit = Math.round((14 + way / 22) * (1 + 0.2 * Math.min(5, streak)) * (load.rush || load.stars ? 1.25 : 1));
  return { ...base, made: true, name: `临时委托 · ${load.name}`, brief: `${load.brief}${streak ? `　连续完成 ${streak} 单，报酬 +${20 * Math.min(5, streak)}%` : ''}`, limit, credit, bonus: load.bonus, steps: [
    { do: 'go', to: from[1], say: `到${from[0]}取${load.name}` }, ...(load.stars ? [{ do: 'alarm', stars: load.stars, say: '保安注意到你手里的袋子了！' } as const] : []), { do: 'go', to: to[1], say: `把${load.name}送到${to[0]}` }] };
}

import type { Bonus, Mission, Spot } from './missions';
import type { Cargo } from './shift';

/* Errands that are made up afresh every time: what is carried, from where to where, and what makes it awkward. Places are ones the other jobs use too. */
const DOORS: [string, Spot][] = [['综合楼', [209, 266]], ['新教学楼', [291, 356.5]], ['科技楼东门', [277, 299]], ['花戏楼', [299, 261.8]], ['公园喷泉', [206, 317.5]], ['状元湖石拱桥', [135.7, 319.7]], ['集会广场', [272, 344]], ['公园小路', [178, 291]], ['东大门', [378, 261.5]]];
type Load = { name: string; brief: string; bonus?: Bonus; /** stars once it is picked up */ stars?: number; /** share of the usual time */ rush?: number; cargo?: Cargo };
const LOADS: Load[] = [
  { name: '热豆浆', brief: '刚出锅，趁热送到。骑车别急刹急转，会洒。', rush: 0.88, bonus: { kind: 'whole', text: '一杯都不洒' }, cargo: { name: '豆浆', n: 6, unit: '杯', bears: 5, from: 1, who: 'boss', ouch: ['哎，洒出来了！', '杯盖要掉了，稳一点！'], gone: '豆浆全洒了' } },
  { name: '生日蛋糕', brief: '骑车可以，但急刹、急转、磕碰都会把蛋糕弄花。', bonus: { kind: 'whole', text: '蛋糕一点没花' }, cargo: { name: '蛋糕', n: 5, unit: '层', bears: 4.5, from: 1, who: 'boss', ouch: ['奶油歪了！', '小心，蛋糕要倒了！'], gone: '蛋糕全花了' } },
  { name: '期末试卷', brief: '要低调，路上别惊动保安。', bonus: { kind: 'calm', text: '全程不惊动保安' } },
  { name: '校外的麻辣烫', brief: '学校不让带进来，保安正在找拎袋子的人，甩开他们送到！', stars: 2 },
  { name: '运动会奖牌', brief: '颁奖马上开始，越快越好。', rush: 0.78 },
  { name: '忘带的课本', brief: '同学在等，路上小心。', bonus: { kind: 'calm', text: '全程不惊动保安' } },
  { name: '给流浪猫的猫粮', brief: '听说保安队长不许喂猫，悄悄送过去。', stars: 1 },
  { name: '刚出炉的手抓饼', brief: '校门口刚加完里脊和生菜，凉了就不脆了，抓紧送！', rush: 0.82 },
  { name: '没盖紧的冰美式', brief: '学长点名要的提神神器，杯盖有点松，急转弯必洒！', bonus: { kind: 'whole', text: '一滴都不洒' }, cargo: { name: '冰美式', n: 4, unit: '杯', bears: 4.8, from: 1, who: 'boss', ouch: ['哎呀洒出来半杯！', '慢点慢点，冰块都要飞出来了！'], gone: '四杯冰美式全洒光了' } },
  { name: '实验用的小金鱼', brief: '生物社团买的小金鱼装在透明水袋里，开稳点，别把鱼晃晕了！', bonus: { kind: 'whole', text: '小金鱼安然无恙' }, cargo: { name: '水袋稳度', n: 6, unit: '', bears: 5.2, from: 1, who: 'boss', ouch: ['水花晃起来了！', '慢点拐弯，金鱼要晕车啦！'], gone: '水袋晃破了，赶紧重新装一袋' } },
  { name: '社团招新大喇叭', brief: '文艺部急用，顺路千万别不小心按响引来巡逻保安！', bonus: { kind: 'calm', text: '全程不惊动保安' } },
];
let before = '';
/** `far`: metres along the way through these places */
export function errand(base: Mission, streak: number, far: (stops: Spot[]) => number): Mission {
  const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)], load = pick(LOADS.filter(l => l.name !== before)); before = load.name;
  const from = pick(DOORS.filter(d => Math.hypot(d[1][0] - base.start[0], d[1][1] - base.start[1]) > 25)), to = pick(DOORS.filter(d => Math.hypot(d[1][0] - from[1][0], d[1][1] - from[1][1]) > 70)), there = far([base.start, from[1]]), way = there + far([from[1], to[1]]);
  const limit = Math.ceil((way / 4.3 * (load.rush ?? 1) + 10 + (load.stars ? 25 : 0)) / 5) * 5, half = Math.round(limit * (there + 20) / (way + 40)), credit = Math.round((14 + way / 22) * (1 + 0.2 * Math.min(5, streak)) * (load.rush || load.stars ? 1.25 : 1));
  return { ...base, made: true, name: `临时委托 · ${load.name}`, brief: `${load.brief}${streak ? `　连续完成 ${streak} 单，报酬 +${20 * Math.min(5, streak)}%` : ''}`, limit, legs: [half, limit - half], cargo: load.cargo, credit, bonus: load.bonus, steps: [
    { do: 'go', to: from[1], say: `到${from[0]}取${load.name}` }, ...(load.stars ? [{ do: 'alarm', stars: load.stars, say: '保安注意到你手里的袋子了！' } as const] : []), { do: 'go', to: to[1], say: `把${load.name}送到${to[0]}` }] };
}

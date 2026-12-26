import type { Kind as Room } from '../world/plan';
import type { Course } from './rivals';
import { STORY, type Tale } from './story';
import type { Line } from './talk';
import type { Trial } from './trial';

/* The jobs of the game. Places are survey metres of the real campus (see world/layout.ts); what happens there is made up.
   Facts in `fact` steps come from research/README.md and the descriptions in layout.ts, nothing else. */
export type Spot = [sx: number, sy: number];
export type Step = { /** only where the player decided so before, see 'choose' */ when?: [key: string, value: string] } & (
  | { do: 'go'; to: Spot; r?: number; say: string; ride?: boolean; lines?: Line[] }                 // ride: arrive in or on a vehicle
  | { do: 'ride'; what: 'bike' | 'car' | 'sport' | 'bus' | 'any'; say: string; lines?: Line[] }
  | { do: 'room'; id: string; kind: Room; f: number; say: string; /** the transmitter stands there */ rack?: boolean }
  | { do: 'collect'; at: Spot[]; say: string }
  | { do: 'show'; say: string }                                                         // tricks for points until the time is up, see trial.ts
  | { do: 'wreck'; count: number; say: string }
  | { do: 'escape'; say: string }                                                       // until no star is left; how many there are is the level of the drill
  | { do: 'alarm'; stars: number; say: string }                                       // from here on the guards are after him
  | { do: 'fact'; title: string; text: string }
  // those of the story, see life.ts; `lines` are said on the way there or, with 'talk', in a scene of their own
  | { do: 'talk'; to: Spot | 'van' | /** who was caught up with */ 'runner'; who: string; /** and who else stands there */ with?: string[]; say: string; lines: Line[] }
  | { do: 'pick'; to: Spot; foot: Spot; who: string[]; say: string; lines: Line[] }        // stop beside them, they get in
  | { do: 'drop'; to: Spot; r?: number; say: string; lines: Line[]; /** fireworks */ show?: boolean }
  | { do: 'lead'; to: Spot; from: Spot; who: string[]; say: string; lines: Line[] }        // they come along on foot
  | { do: 'tail'; far: number; say: string; lines: Line[] }
  | { do: 'hoops'; order: number[]; say: string }                                       // SKY_RINGS one after the other, flown or fallen through
  | { do: 'land'; to: Spot; say: string }                                              // on the target, however one comes down
  | { do: 'heli'; say: string }                                                         // at the controls of the helicopter
  | { do: 'rings'; count: number; say: string; lines?: Line[] }                                        // flown through, or fallen through
  | { do: 'race'; course: Course; n: number; pace: number[]; /** at least this place */ need: number; say: string }
  // those of the story that thrill, see plot.ts
  | { do: 'hear'; say: string; lines: Line[] }                                            // go on listening
  | { do: 'choose'; key: string; ask: string; sec: number; say: string; lines?: Line[]; /** the last one when the time runs out */ options: { text: string; value: string; lines: Line[] }[] }
  | { do: 'close'; ahead: number; far: number; pace: number; /** seconds right behind it */ hold: number; say: string; lines: Line[]; beats: { at: number; surge: number; lines: Line[] }[]; end: Line[] }
  | { do: 'shake'; /** seconds out of his sight */ hold: number; say: string; lines: Line[]; end: Line[] }                                 // a car that follows
  | { do: 'flee'; who: string; from?: Spot; ways: Spot[]; /** he starts to run when one is that near */ head: number; shout: string[]; goal: string; say: string; lines?: Line[] }
  | { do: 'rest'; say?: string });                                                               // teachers and guards go off their rounds
/** something extra to see to. calm: no star; gentle: at most so many knocks with a vehicle; ghost: never found out; quick: done in so many seconds */
export type Bonus = { kind: 'calm'; text: string } | { kind: 'ghost'; text: string } | { kind: 'gentle'; most: number; text: string } | { kind: 'quick'; sec: number; text: string };
export type Mission = { /** it is done at that hour, in that weather */ air?: { hour: number; weather: 'clear' | 'drizzle' | 'storm' | 'fog' }; id: string; name: string; brief: string; start: Spot; needs?: string; limit?: number; /** gold, silver, bronze in seconds */ medals?: [number, number, number]; steps: Step[]; credit: number; /** a contest with a start line, see trial.ts */ trial?: Trial; open?: boolean; /** teachers and guards are on their rounds */ sneak?: boolean; bonus?: Bonus; /** other steps for the same job: one of them is drawn each time */ vary?: { brief: string; steps: Step[] }[]; /** put together for this one time */ made?: boolean; /** part of the story: who gives it out and what is said */ tale?: Tale };

export const MISSIONS: Mission[] = [
  { id: 'first', name: '新生报到', brief: '第一天来太和中学。先认认路，再去综合楼报到。', start: [62, 335.5], credit: 20, steps: [
    { do: 'go', to: [206, 317.5], say: '沿着黄线走到公园的喷泉' },
    { do: 'go', to: [197, 266], say: '绕过树林，到综合楼门前' },
    { do: 'room', id: 'zonghe', kind: 'office', f: 1, say: '上二楼，找到办公室报到' }] },
  { id: 'stunt', name: '操场飞车秀', brief: '60 秒，在北运动场的飞坡之间飞跃、空翻、漂移，拿的分越多越好。', start: [332, 128], credit: 70, open: true,
    trial: { kind: 'show', rule: '60 秒内拿分。连着做分数翻倍，重复动作打折。', keys: '<kbd>空格</kbd> 甩尾　腾空后按住 <kbd>空格</kbd> 加 <kbd>W A S D</kbd> 翻转　<kbd>N</kbd> 氮气', ride: 5, at: [352.4, 137], yaw: 180, goals: [1800, 1000, 400], sec: 60 },
    steps: [{ do: 'show', say: '冲上飞坡，在空中翻起来' }] },
  { id: 'fly', name: '飞越太和', brief: '开直升机按顺序穿过六个光环，再跳伞落到西大门里的靶心。', start: [318, 126], credit: 90, open: true,
    trial: { kind: 'time', rule: '按顺序穿过六个光环，再跳伞落到靶心。正中靶心减 5 秒。', keys: '<kbd>W</kbd> 前进　<kbd>A D</kbd> 转弯　<kbd>空格 C</kbd> 升降　<kbd>Shift</kbd> 加速　<kbd>F</kbd> 跳伞', ride: 'heli', goals: [34, 46, 70] },
    steps: [{ do: 'hoops', order: [0, 3, 6, 5, 4, 10], say: '穿过光环' }, { do: 'land', to: [66, 335], say: '按 F 跳伞，落到靶心' }] },
  { id: 'cup1', name: '国泰路环道杯', brief: '国泰路上跑两圈，两头掉头，和三辆车比名次。', start: [50, 330], credit: 90, open: true,
    trial: { kind: 'place', rule: '两圈，四辆车，前三名有奖牌。跟在别人车尾，氮气回得更快。', keys: '<kbd>N</kbd> 氮气　<kbd>空格</kbd> 甩尾过弯', ride: 5, road: 'few', goals: [1, 2, 3] },
    steps: [{ do: 'race', course: 'road', n: 3, pace: [21.5, 20, 18.5], need: 3, say: '准备起跑' }] },
  { id: 'cup2', name: '运动场环形赛', brief: '北运动场的跑道上跑三圈，全程都在转弯，和三辆车比名次。', start: [322, 134], credit: 90, open: true,
    trial: { kind: 'place', rule: '三圈，四辆车，前三名有奖牌。弯道里别踩满油门，靠内圈超车。', keys: '<kbd>N</kbd> 氮气　<kbd>空格</kbd> 甩尾过弯', ride: 5, goals: [1, 2, 3] },
    steps: [{ do: 'race', course: 'track', n: 3, pace: [19.2, 17.6, 16], need: 3, say: '准备起跑' }] },
  { id: 'cup3', name: '雨夜长环赛', brief: '晚上，雷雨，路面湿滑。国泰路上跑两大圈，和三辆车比名次。', start: [50, 341], needs: 'cup1', credit: 130, open: true, air: { hour: 20.6, weather: 'storm' },
    trial: { kind: 'place', rule: '两大圈，四辆车，前三名有奖牌。路面打滑，掉头前早点刹车。', keys: '<kbd>N</kbd> 氮气　<kbd>S</kbd> 刹车　<kbd>L</kbd> 远光', ride: 5, road: 'few', goals: [1, 2, 3] },
    steps: [{ do: 'race', course: 'night', n: 3, pace: [20.2, 18.8, 17], need: 3, say: '准备起跑' }] },
  { id: 'wreck', name: '工地物理爆破', brief: '西门外空地有待拆除的违建脚手架与砖屋。用车撞击或按 2/3 用空气炮、弹力球拆毁 12 块构件！', start: [-4, 336], medals: [30, 50, 75], credit: 75, open: true, steps: [
    { do: 'wreck', count: 12, say: '拆毁西门空地的脚手架、车棚或砖屋' }] },
  { id: 'bus', name: '校园专线巴士', brief: '驾驶大型校园巴士沿校内主干道与国泰路停靠四站。车体很长，转弯提前打方向，注意礼让行人！', start: [264, 344], needs: 'first', limit: 210, credit: 80, open: true, bonus: { kind: 'gentle', most: 2, text: '全程磕碰不超过 2 次' }, steps: [
    { do: 'ride', what: 'bus', say: '登上旁边的黄色校巴（按 F）' },
    { do: 'go', to: [64, 337], r: 6, ride: true, say: '第一站：停靠西大门内广场' },
    { do: 'go', to: [14, 420], r: 7, ride: true, say: '第二站：驶出西门，沿国泰路南行' },
    { do: 'go', to: [19, 255], r: 7, ride: true, say: '第三站：掉头北行至国泰路北站' },
    { do: 'go', to: [270, 346], r: 7, ride: true, say: '终点站：平安驶回集会广场' }] },
  { id: 'bell', name: '上课铃响前', brief: '快迟到了！借一辆电动车，赶在上课铃响之前坐进教室。校内限速 23 公里，按住 Shift 会超速，保安看见了会来拦。', start: [70, 339], needs: 'first', limit: 170, credit: 40, bonus: { kind: 'calm', text: '全程不惊动保安' }, steps: [
    { do: 'ride', what: 'bike', say: '骑上旁边的电动车（按 F）' },
    { do: 'go', to: [279, 304], r: 4, ride: true, say: '骑到教学楼院子' },
    { do: 'room', id: 'wing', kind: 'class', f: 1, say: '停好车，跑上北翼二楼的教室' }] },
  { id: 'lost', name: '失物招领', brief: '有同学丢了八张校园卡，散落在校园各处。捡齐后送回综合楼。', start: [214, 333], needs: 'first', credit: 40, bonus: { kind: 'quick', sec: 300, text: '5 分钟内送回' }, steps: [
    { do: 'collect', at: [[178, 291], [135.7, 319.7], [91.5, 293], [236, 341], [293, 303], [300, 262.5], [211, 380], [172, 328]], say: '捡起校园卡' },
    { do: 'go', to: [197, 266], say: '把校园卡送回综合楼门前' }] },
  { id: 'post', name: '校园快递', brief: '四个包裹要送到四栋楼，两分半钟内送完。骑车会快很多，但校内别超速。', start: [198, 341], needs: 'first', limit: 150, credit: 50, bonus: { kind: 'calm', text: '全程不惊动保安' }, steps: [
    { do: 'go', to: [291, 356.5], say: '第一件：送到新教学楼' }, { do: 'go', to: [277, 299], say: '第二件：送到科技楼东门' },
    { do: 'go', to: [299, 261.8], say: '第三件：送到花戏楼' }, { do: 'go', to: [197, 266], say: '第四件：送到综合楼' }] },
  { id: 'race', name: '环校骑行赛', brief: '骑电动车按顺序穿过十道光门，比赛期间校内不限速。遇到同学车会自己刹住，绕着走更快。', start: [226, 346], needs: 'bell', medals: [56, 68, 88], credit: 60, open: true,
    trial: { kind: 'time', rule: '按顺序穿过十道光门，越快越好。漏一道加 2 秒，不用回头。', keys: '<kbd>W</kbd> 加速　<kbd>A D</kbd> 转弯　<kbd>N</kbd> 冲刺', ride: 4, at: [226, 344], yaw: 270, goals: [56, 68, 88] },
    steps: ([[212, 372], [210, 344], [208.3, 326], [193.5, 303], [187.7, 280], [176, 267.5], [152, 268], [113, 274.6], [91.5, 294], [88, 333]] as Spot[]).map((to, i, a): Step => ({ do: 'go', to, r: i === 3 ? 2.6 : 3.6, ride: true, say: `光门 ${i + 1} / ${a.length}` })) },
  { id: 'town', name: '城里兜一圈', brief: '开车从西大门出去，沿国泰路跑一趟，再平安回到校门口。路上车多，注意避让。', start: [58, 341], needs: 'bell', limit: 210, credit: 60, bonus: { kind: 'gentle', most: 0, text: '一次都不撞' }, steps: [
    { do: 'ride', what: 'car', say: '坐进门内停着的车（按 F）' }, { do: 'go', to: [9, 337], r: 5, ride: true, say: '从西大门开出去，到国泰路' },
    { do: 'go', to: [9, 520], r: 6, ride: true, say: '靠右行驶，往南开' }, { do: 'go', to: [19, 180], r: 6, ride: true, say: '掉头，往北开' }, { do: 'go', to: [31, 337], r: 5, ride: true, say: '回到西大门前' }] },
  { id: 'skip', name: '逃课大作战', brief: '最后一节自习，你想溜出去。躲开巡逻的老师和保安的视线（看小地图上的扇形），别在他们身边跑。人堆里不显眼，按 T 丢个纸团能把人引开。', start: [279, 304], needs: 'first', limit: 300, credit: 40, sneak: true, bonus: { kind: 'ghost', text: '一次都没被发现' }, steps: [
    { do: 'go', to: [178, 291], r: 2.5, say: '避开视线，溜到公园的小路上' }, { do: 'go', to: [92, 330], r: 2.5, say: '绕过状元湖，摸到西大门里面' }, { do: 'go', to: [31, 337], r: 4, say: '等保安转身，溜出西大门' }], vary: [
    { brief: '西大门今天查得严，改走东大门。沿校园北路过去，别在老师身边跑。人堆里不显眼，按 T 丢个纸团能把人引开。', steps: [
      { do: 'go', to: [299, 261.8], r: 2.5, say: '避开视线，溜到花戏楼' }, { do: 'go', to: [340, 263], r: 2.5, say: '沿校园北路往东走' }, { do: 'go', to: [378, 261.5], r: 3, say: '趁没人看，溜出东大门' }] },
    { brief: '先去综合楼前把手机拿回来，再从西大门溜出去。别在老师身边跑。人堆里不显眼，按 T 丢个纸团能把人引开。', steps: [
      { do: 'go', to: [197, 266], r: 2.5, say: '摸到综合楼门前，拿回手机' }, { do: 'go', to: [92, 330], r: 2.5, say: '绕过状元湖，摸到西大门里面' }, { do: 'go', to: [31, 337], r: 4, say: '等保安转身，溜出西大门' }] }] },
  { id: 'drill', name: '安保演练', brief: '保安队搞演练，请你扮演闯校园的人。甩开视线，躲到星星一颗颗熄灭。每过一关，来的保安就更多。', start: [240, 336], needs: 'first', credit: 30, steps: [
    { do: 'escape', say: '甩开保安，躲到星星全灭' }] },
  { id: 'errand', name: '临时委托', brief: '有人托你跑腿。每次东西、地点都不一样，连着完成报酬更高。', start: [262, 338], needs: 'first', credit: 25, steps: [] },
  { id: 'old', name: '寻访校史', brief: '学校 1938 年建校，校园里还有更老的东西。去看看吧，不限时间。', start: [282, 338], needs: 'first', credit: 50, steps: [
    { do: 'go', to: [299, 261.8], say: '去校园北路的花戏楼' }, { do: 'fact', title: '花戏楼', text: '太和山西会馆，清道光十六年（1836）由旅居太和的山西商人所建，是太和县县级文物保护单位。' },
    { do: 'go', to: [135.75, 319.7], say: '到状元湖的石拱桥上' }, { do: 'fact', title: '状元湖', text: '老城护城河留下的一段。三孔白石桥横跨湖面，北池里有一座绿瓦六角亭。' },
    { do: 'go', to: [279, 299], say: '去科技楼东门，抬头找圆顶' }, { do: 'fact', title: '科技楼', text: '屋顶东南角的银色圆顶是天文观测室。' },
    { do: 'go', to: [378, 261.5], say: '最后去东大门' }, { do: 'fact', title: '东大门', text: '面向观音堂街的传统牌楼式大门，匾额“太和中学”，两侧墙上写着“以人为本”“自主发展”。' }] },
  { id: 'sprint', name: '国泰路绕桩赛', brief: '开跑车在国泰路上左右穿过九道光门，再冲回校门。', start: [62, 328], needs: 'first', medals: [34, 42, 54], credit: 60, open: true,
    trial: { kind: 'time', rule: '左右穿过九道光门，再冲回校门。漏一道加 2 秒，不用回头。', keys: '<kbd>N</kbd> 氮气　<kbd>空格</kbd> 甩尾掉头', ride: 5, at: [9, 350], yaw: 0, road: 'empty', goals: [34, 42, 54] },
    steps: [...([[9, 380], [18, 430], [9, 480], [18, 530], [14, 575], [19, 510], [9, 455], [19, 400], [16, 350]] as Spot[]).map((to, i, a): Step => ({ do: 'go', to, r: i === 4 ? 6 : 4.5, ride: true, say: `光门 ${i + 1} / ${a.length}` })), { do: 'go', to: [31, 337], r: 6, ride: true, say: '冲回西大门' }] },
  { id: 'loop', name: '操场漂移赛', brief: '开跑车绕北操场跑两圈，弯道甩尾更快。', start: [322, 137], medals: [36, 43, 54], credit: 60, open: true,
    trial: { kind: 'time', rule: '绕操场两圈，越快越好。漏一道光门加 2 秒，不用回头。', keys: '弯前点 <kbd>空格</kbd> 甩尾，松开后按住油门漂过去　<kbd>N</kbd> 氮气', ride: 5, at: [322, 134], yaw: 180, goals: [36, 43, 54] },
    steps: [1, 2].flatMap(k => ([[312, 100], [317, 50], [345, 42], [376, 52], [379, 95], [362, 128], [330, 132]] as Spot[]).map((to, i): Step => ({ do: 'go', to, r: 5.5, ride: true, say: `第 ${k} 圈，光门 ${i + 1} / 7` }))) },
  ...STORY,
];
/** where vehicles stand ready: kind (4 e-bike, 1 suv, 0 sedan, 5 sport, 6 bus), place, heading in degrees (0 = south, 90 = east), colour */
export const READY: [4 | 1 | 0 | 5 | 6, number, number, number, string][] = [
  [4, 72, 336, 90, '#e9e9e6'], [4, 74, 337.5, 90, '#8e1b20'], [4, 216.5, 334.5, 90, '#2f4f7d'], [4, 208, 268, 90, '#d8d4c8'], [4, 284, 306, 270, '#17181b'], [4, 226, 341, 270, '#8e1b20'], [4, 228, 343, 270, '#e9e9e6'],
  [4, 372, 263, 270, '#2f4f7d'], [4, 205, 336, 90, '#e9e9e6'], [4, 296, 345, 270, '#d8d4c8'], [0, 62, 343, 270, '#eceeee'], [1, 256, 344, 90, '#1c2c4c'],
  [5, 65, 331, 90, '#c81d25'], [5, 326, 134, 180, '#e6b800'], [6, 268, 348, 270, '#d99b1e'],
];

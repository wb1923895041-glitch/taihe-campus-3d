import { PLAIN } from './plain';
import type { Kind as Room } from '../world/plan';
import type { Course } from './rivals';
import type { Cargo } from './shift';
import { STORY, type Tale } from './story';
import { SIDES } from './sides';
import type { Line } from './talk';
import type { Trial } from './trial';

/* The jobs of the game. Places are survey metres of the real campus (see world/layout.ts); what happens there is made up.
   Facts in `fact` steps come from research/README.md and the descriptions in layout.ts, nothing else. */
export type Spot = [sx: number, sy: number];
export type When = [key: string, value: string] | [key: string, value: string, invert: true];
export const matchesWhen = (plot: Record<string, string>, when?: When): boolean => !when || (when[2] ? plot[when[0]] !== when[1] : plot[when[0]] === when[1]);
export type Step = { /** only where the player decided so before, see 'choose' */ when?: When } & (
  | { do: 'go'; to: Spot; r?: number; say: string; ride?: boolean; lines?: Line[]; /** it has to stand still there */ halt?: boolean; /** people wait there */ wait?: Spot; /** no line and no light: he has to find it from these words */ riddle?: string }                 // ride: arrive in or on a vehicle
  | { do: 'ride'; what: 'bike' | 'car' | 'sport' | 'bus' | 'any'; say: string; lines?: Line[] }
  | { do: 'room'; id: string; kind: Room; f: number; say: string; lines?: Line[]; /** the transmitter stands there */ rack?: boolean }
  | { do: 'collect'; at: Spot[]; say: string; lines?: Line[]; /** what the places are called, when something is brought there rather than found */ names?: string[]; kind?: 'card' | 'mail' | 'paper' | 'tape'; r?: number; /** so many of the places, others every time */ pick?: number; /** so many of them are blown on when he nearly has them */ gust?: number; /** what is brought to the place named first is urgent: so many seconds more than the way there takes */ rush?: number }
  | { do: 'show'; say: string }                                                         // tricks for points until the time is up, see trial.ts
  | { do: 'wreck'; count: number; say: string }
  | { do: 'escape'; say: string }                                                       // until no star is left; how many there are is the level of the drill
  | { do: 'alarm'; stars: number; say: string }                                       // from here on the guards are after him
  | { do: 'fact'; title: string; text: string }
  | { do: 'clue'; id: string; title: string; text: string }                             // recorded into the Story Dossier & shown as a clue card
  // those of the story, see life.ts; `lines` are said on the way there or, with 'talk', in a scene of their own
  | { do: 'talk'; to: Spot | 'van' | /** who was caught up with */ 'runner'; who: string; /** and who else stands there */ with?: string[]; say: string; lines: Line[]; /** fireworks & drones */ show?: boolean }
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
  | { do: 'choose'; key: string; ask: string; note?: string; sec: number; say: string; lines?: Line[]; /** the last one when the time runs out */ options: { text: string; value: string; lines: Line[] }[] }
  | { do: 'close'; ahead: number; far: number; pace: number; /** seconds right behind it */ hold: number; say: string; lines: Line[]; beats: { at: number; surge: number; lines: Line[] }[]; end: Line[] }
  | { do: 'shake'; /** seconds out of his sight */ hold: number; say: string; lines: Line[]; end: Line[] }                                 // a car that follows
  | { do: 'flee'; who: string; from?: Spot; ways: Spot[]; /** he starts to run when one is that near */ head: number; shout: string[]; goal: string; say: string; lines?: Line[] }
  | { do: 'rest'; say?: string });                                                               // teachers and guards go off their rounds
/** something extra to see to. calm: no star; gentle: at most so many knocks with a vehicle; ghost: never found out; quick: done in so many seconds; whole: nothing of what is carried was lost */
export type Bonus = { kind: 'calm'; text: string } | { kind: 'ghost'; text: string } | { kind: 'gentle'; most: number; text: string } | { kind: 'quick'; sec: number; text: string } | { kind: 'whole'; text: string };
export type Mission = { /** it is done at that hour, in that weather */ air?: { hour: number; weather: 'clear' | 'drizzle' | 'storm' | 'fog' }; id: string; name: string; brief: string; start: Spot; needs?: string; limit?: number; /** seconds to start with, and what every place reached adds; together they are the limit */ legs?: number[]; cargo?: Cargo; /** somebody walks to the same place and is there when the time is up */ rival?: { who: string; from: Spot; to: Spot }; /** gold, silver, bronze in seconds */ medals?: [number, number, number]; steps: Step[]; credit: number; /** a contest with a start line, see trial.ts */ trial?: Trial; open?: boolean; /** teachers and guards are on their rounds */ sneak?: boolean; bonus?: Bonus; /** other steps for the same job: one of them is drawn each time */ vary?: { brief: string; steps: Step[] }[]; /** put together for this one time */ made?: boolean; /** part of the story: who gives it out and what is said */ tale?: Tale };

const ALL: Mission[] = [
  { id: 'first', name: '新生报到', brief: '第一天来太和中学，报到处马上要收摊了！沿黄线跑，每到一站加时间。按住 Shift 跑得更快。', start: [62, 335.5], credit: 20, legs: [60, 30, 45], steps: [
    { do: 'go', to: [206, 317.5], say: '按住 Shift，沿黄线跑到公园的喷泉', lines: [['desk', '同学，报到处快收摊了，就等你一个！', 1], ['me', '马上到，马上到！']] },
    { do: 'go', to: [197, 266], say: '绕过树林，跑到综合楼门前', lines: [['desk', '看见喷泉了？综合楼就在树林后面。', 1]] },
    { do: 'room', id: 'zonghe', kind: 'office', f: 1, say: '上二楼，找到办公室报到', lines: [['desk', '二楼办公室，我把门给你留着。', 1]] }] },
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
  { id: 'wreck', name: '工地物理爆破', brief: '西门外有一片要拆的脚手架、车棚和砖屋，拆掉 12 块。开车撞、空气炮（按 2）、弹力球（按 3）都行。一口气撞倒越多，时间减得越多！', start: [-4, 336], medals: [30, 50, 75], credit: 75, open: true, steps: [
    { do: 'wreck', count: 12, say: '拆毁西门空地的脚手架、车棚或砖屋' }] },
  { id: 'bus', name: '校园专线巴士', brief: '开校巴接四站人，每到一站加时间。进光圈停稳才能开门。车上的人怕颠：急刹、急转、磕碰都会掉满意度。', start: [264, 344], needs: 'first', legs: [70, 45, 55, 45], credit: 80, open: true, bonus: { kind: 'whole', text: '满意度一点不掉' },
    cargo: { name: '满意度', n: 10, unit: '', bears: 6.5, from: 1, who: 'seat', ouch: ['哎哟，师傅慢点！', '我的早饭都要洒了！', '扶好扶好！', '这是校巴还是过山车呀？'], gone: '乘客都嚷着要下车' }, steps: [
    { do: 'ride', what: 'bus', say: '登上旁边的黄色校巴（按 F）' },
    { do: 'go', to: [64, 337], r: 9, ride: true, halt: true, wait: [64, 331], say: '第一站：西大门内广场，进光圈停稳', lines: [['seat', '师傅，稳着点开，后面还站着人呢！']] },
    { do: 'go', to: [14, 420], r: 9, ride: true, halt: true, wait: [-1, 420], say: '第二站：国泰路南段，进光圈停稳' },
    { do: 'go', to: [19, 255], r: 9, ride: true, halt: true, wait: [29.5, 255], say: '第三站：掉头往北，国泰路北站' },
    { do: 'go', to: [270, 346], r: 9, ride: true, halt: true, say: '终点站：回到集会广场停稳', lines: [['seat', '快到了快到了，千万别急刹！']] }] },
  { id: 'bell', name: '上课铃响前', brief: '王老师已经端着茶杯往教室走了，你得比他先坐下！校内限速 23 公里，按住 Shift 会超速，超久了保安会来拦。', start: [70, 339], needs: 'first', legs: [95], credit: 40, bonus: { kind: 'calm', text: '全程不惊动保安' }, rival: { who: 'teach', from: [197, 268], to: [279, 304] }, steps: [
    { do: 'ride', what: 'bike', say: '骑上旁边的电动车（按 F）', lines: [['pal', '你人呢？王老师刚从综合楼出来，往教室走了！', 1]] },
    { do: 'go', to: [279, 304], r: 4, ride: true, say: '赶在王老师前面，骑到教学楼院子', lines: [['me', '帮我把书摆上，我马上到！']] },
    { do: 'room', id: 'wing', kind: 'class', f: 1, say: '停好车，跑上北翼二楼的教室', lines: [['pal', '快上楼！我听见他的脚步声了！', 1]] }] },
  { id: 'lost', name: '失物招领', brief: '风把同学的校园卡吹得到处都是，每次落的地方都不同。捡到一张加一次时间；有几张会被风再吹跑，追上去！', start: [214, 333], needs: 'first', credit: 40, legs: [30, 20, 20, 20, 20, 20, 25], steps: [
    { do: 'collect', pick: 6, gust: 3, at: [[178, 291], [135.7, 319.7], [236, 341], [293, 303], [300, 262.5], [172, 328], [206, 317.5], [262, 338], [208, 328], [250, 268], [236, 268], [211, 356]], say: '追上被风吹跑的校园卡', lines: [['pal', '风太大了，我一沓校园卡全飞了！快帮我追！', 1]] },
    { do: 'go', to: [197, 266], say: '卡齐了！最后一段，送回综合楼门前' }] },
  { id: 'post', name: '校园快递', brief: '四件包裹送四个地方，先送哪件你来定，送到一件加一次时间。加急件早到另有奖励。骑车快，但校内超速会引来保安。', start: [198, 341], needs: 'first', legs: [40, 27, 27, 27], credit: 50, bonus: { kind: 'calm', text: '全程不惊动保安' }, steps: [
    { do: 'collect', pick: 4, r: 2.6, rush: 12, at: [[291, 356.5], [277, 299], [299, 261.8], [197, 266], [178, 291], [272, 344], [92, 330]], names: ['新教学楼', '科技楼东门', '花戏楼', '综合楼', '公园小路', '集会广场', '状元湖西边'], say: '送快递', lines: [['boss', '四件都在这儿，顺序你自己排。加急那件可别忘了！']] }] },
  { id: 'race', name: '环校骑行赛', brief: '骑电动车按顺序穿过十道光门，比赛期间校内不限速。遇到同学车会自己刹住，绕着走更快。', start: [226, 346], needs: 'bell', medals: [56, 68, 88], credit: 60, open: true,
    trial: { kind: 'time', rule: '按顺序穿过十道光门，越快越好。漏一道加 2 秒，不用回头。', keys: '<kbd>W</kbd> 加速　<kbd>A D</kbd> 转弯　<kbd>N</kbd> 冲刺', ride: 4, at: [226, 344], yaw: 270, goals: [56, 68, 88] },
    steps: ([[212, 372], [210, 344], [208.3, 326], [193.5, 303], [187.7, 280], [176, 267.5], [152, 268], [113, 274.6], [91.5, 294], [88, 333]] as Spot[]).map((to, i, a): Step => ({ do: 'go', to, r: i === 3 ? 2.6 : 3.6, ride: true, say: `光门 ${i + 1} / ${a.length}` })) },
  { id: 'town', name: '城里兜一圈', brief: '食堂等着做饭！开车去国泰路南头拉一筐鸡蛋，再到北头接上师傅回校。鸡蛋怕急刹、急转和磕碰，开快还是开稳你来定。', start: [58, 341], needs: 'bell', legs: [42, 40, 42], credit: 60, bonus: { kind: 'whole', text: '一个鸡蛋都不碎' },
    cargo: { name: '鸡蛋', n: 12, unit: '个', bears: 6, from: 2, who: 'cook', ouch: ['哎，我听见响了！', '慢点慢点，那是全校的早饭！', '又碎一个，心疼死我了！', '转弯轻一点呀！'], gone: '一筐鸡蛋全碎了' }, steps: [
    { do: 'ride', what: 'car', say: '坐进门内停着的车（按 F）', lines: [['cook', '小同学，帮个忙！食堂的鸡蛋还在国泰路南头呢。', 1]] },
    { do: 'go', to: [9, 520], r: 7, ride: true, halt: true, wait: [-1, 520], say: '空车，放心开快点：到国泰路南头停稳装鸡蛋' },
    { do: 'go', to: [19, 180], r: 7, ride: true, halt: true, wait: [29.5, 180], say: '掉头往北，去接食堂师傅，停稳', lines: [['cook', '十二个鸡蛋，一个都不能少啊！', 1]] },
    { do: 'go', to: [31, 337], r: 6, ride: true, halt: true, say: '回到西大门前停稳', lines: [['cook', '锅都热好了，就等这筐蛋！']] }] },
  { id: 'skip', name: '逃课大作战', brief: '最后一节自习，你想溜出去。躲开巡逻的老师和保安的视线（看小地图上的扇形），别在他们身边跑。人堆里不显眼，按 T 丢个纸团能把人引开。', start: [279, 304], needs: 'first', limit: 300, credit: 40, sneak: true, bonus: { kind: 'ghost', text: '一次都没被发现' }, steps: [
    { do: 'go', to: [178, 291], r: 2.5, say: '避开视线，溜到公园的小路上' }, { do: 'go', to: [92, 330], r: 2.5, say: '绕过状元湖，摸到西大门里面' }, { do: 'go', to: [31, 337], r: 4, say: '等保安转身，溜出西大门' }], vary: [
    { brief: '西大门今天查得严，改走东大门。沿校园北路过去，别在老师身边跑。人堆里不显眼，按 T 丢个纸团能把人引开。', steps: [
      { do: 'go', to: [299, 261.8], r: 2.5, say: '避开视线，溜到花戏楼' }, { do: 'go', to: [340, 263], r: 2.5, say: '沿校园北路往东走' }, { do: 'go', to: [378, 261.5], r: 3, say: '趁没人看，溜出东大门' }] },
    { brief: '先去综合楼前把手机拿回来，再从西大门溜出去。别在老师身边跑。人堆里不显眼，按 T 丢个纸团能把人引开。', steps: [
      { do: 'go', to: [197, 266], r: 2.5, say: '摸到综合楼门前，拿回手机' }, { do: 'go', to: [92, 330], r: 2.5, say: '绕过状元湖，摸到西大门里面' }, { do: 'go', to: [31, 337], r: 4, say: '等保安转身，溜出西大门' }] }] },
  { id: 'drill', name: '安保演练', brief: '保安队搞演练，请你扮演闯校园的人。甩开视线躲到星星全灭，或者撑够时间，都算过关。每过一关，来的保安就更多。', start: [240, 336], needs: 'first', credit: 30, steps: [
    { do: 'escape', say: '甩开保安，躲到星星全灭' }] },
  { id: 'errand', name: '临时委托', brief: '有人托你跑腿。每次东西、地点都不一样，连着完成报酬更高。', start: [262, 338], needs: 'first', credit: 25, steps: [] },
  { id: 'old', name: '寻访校史', brief: '照着线索找校园里的老地方，没有黄线带路。走近了会提示“很近了”，实在想不出，黄线过一会儿会来帮你。', start: [282, 338], needs: 'first', credit: 50, steps: [
    { do: 'go', to: [299, 261.8], say: '去校园北路的花戏楼', riddle: '近两百年前山西商人建的戏楼，就在校园北边' }, { do: 'fact', title: '花戏楼', text: '太和山西会馆，清道光十六年（1836）由旅居太和的山西商人所建，是太和县县级文物保护单位。' },
    { do: 'go', to: [135.75, 319.7], say: '到状元湖的石拱桥上', riddle: '老城的护城河留下一段水，水上有三个白石桥洞' }, { do: 'fact', title: '状元湖', text: '老城护城河留下的一段。三孔白石桥横跨湖面，北池里有一座绿瓦六角亭。' },
    { do: 'go', to: [279, 299], say: '去科技楼东门，抬头找圆顶', riddle: '抬头能看见银色的圆顶，晚上从那里看星星' }, { do: 'fact', title: '科技楼', text: '屋顶东南角的银色圆顶是天文观测室。' },
    { do: 'go', to: [378, 261.5], say: '最后去东大门', riddle: '牌楼两侧的墙上写着“以人为本”“自主发展”，门外是观音堂街' }, { do: 'fact', title: '东大门', text: '面向观音堂街的传统牌楼式大门，匾额“太和中学”，两侧墙上写着“以人为本”“自主发展”。' }] },
  { id: 'sprint', name: '国泰路绕桩赛', brief: '开跑车在国泰路上左右穿过九道光门，再冲回校门。', start: [62, 328], needs: 'first', medals: [34, 42, 54], credit: 60, open: true,
    trial: { kind: 'time', rule: '左右穿过九道光门，再冲回校门。漏一道加 2 秒，不用回头。', keys: '<kbd>N</kbd> 氮气　<kbd>空格</kbd> 甩尾掉头', ride: 5, at: [9, 350], yaw: 0, road: 'empty', goals: [34, 42, 54] },
    steps: [...([[9, 380], [18, 430], [9, 480], [18, 530], [14, 575], [19, 510], [9, 455], [19, 400], [16, 350]] as Spot[]).map((to, i, a): Step => ({ do: 'go', to, r: i === 4 ? 6 : 4.5, ride: true, say: `光门 ${i + 1} / ${a.length}` })), { do: 'go', to: [31, 337], r: 6, ride: true, say: '冲回西大门' }] },
  { id: 'loop', name: '操场漂移赛', brief: '开跑车绕北操场跑两圈，弯道甩尾更快。', start: [322, 137], medals: [36, 43, 54], credit: 60, open: true,
    trial: { kind: 'time', rule: '绕操场两圈，越快越好。漏一道光门加 2 秒，不用回头。', keys: '弯前点 <kbd>空格</kbd> 甩尾，松开后按住油门漂过去　<kbd>N</kbd> 氮气', ride: 5, at: [322, 134], yaw: 180, goals: [36, 43, 54] },
    steps: [1, 2].flatMap(k => ([[312, 100], [317, 50], [345, 42], [376, 52], [379, 95], [362, 128], [330, 132]] as Spot[]).map((to, i): Step => ({ do: 'go', to, r: 5.5, ride: true, say: `第 ${k} 圈，光门 ${i + 1} / 7` }))) },
  ...STORY,
  ...SIDES,
];
/** the yard is not there in the plain game */ export const MISSIONS = PLAIN ? ALL.filter(m => m.id !== 'wreck') : ALL;
for (const m of MISSIONS) if (m.legs) m.limit = m.legs.reduce((a, b) => a + b, 0);
/** where vehicles stand ready: kind (4 e-bike, 1 suv, 0 sedan, 5 sport, 6 bus), place, heading in degrees (0 = south, 90 = east), colour */
export const READY: [4 | 1 | 0 | 5 | 6, number, number, number, string][] = [
  [4, 72, 336, 90, '#e9e9e6'], [4, 74, 337.5, 90, '#8e1b20'], [4, 216.5, 334.5, 90, '#2f4f7d'], [4, 208, 268, 90, '#d8d4c8'], [4, 284, 306, 270, '#17181b'], [4, 226, 341, 270, '#8e1b20'], [4, 228, 343, 270, '#e9e9e6'],
  [4, 372, 263, 270, '#2f4f7d'], [4, 205, 336, 90, '#e9e9e6'], [4, 296, 345, 270, '#d8d4c8'], [0, 62, 343, 270, '#eceeee'], [1, 256, 344, 90, '#1c2c4c'],
  [5, 65, 331, 90, '#c81d25'], [5, 326, 134, 180, '#e6b800'], [6, 268, 348, 270, '#d99b1e'],
];

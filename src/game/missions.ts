import type { Kind as Room } from '../world/plan';

/* The jobs of the game. Places are survey metres of the real campus (see world/layout.ts); what happens there is made up.
   Facts in `fact` steps come from research/README.md and the descriptions in layout.ts, nothing else. */
export type Spot = [sx: number, sy: number];
export type Step =
  | { do: 'go'; to: Spot; r?: number; say: string; ride?: boolean }                 // ride: arrive in or on a vehicle
  | { do: 'ride'; what: 'bike' | 'car' | 'sport' | 'bus' | 'any'; say: string }
  | { do: 'room'; id: string; kind: Room; f: number; say: string }
  | { do: 'collect'; at: Spot[]; say: string }
  | { do: 'stunt'; count: number; say: string }
  | { do: 'wreck'; count: number; say: string }
  | { do: 'race'; id: 'guotai' | 'track' | 'storm'; say: string }
  | { do: 'evade'; stars: number; say: string }
  | { do: 'flyring'; count: number; say: string }
  | { do: 'fact'; title: string; text: string };
export type Mission = { id: string; name: string; brief: string; start: Spot; needs?: string; limit?: number; /** gold, silver, bronze in seconds */ medals?: [number, number, number]; steps: Step[]; credit: number; open?: boolean; /** teachers and guards are on their rounds */ sneak?: boolean; campaign?: 1 | 2 | 3 | 4 };

export const MISSIONS: Mission[] = [
  { id: 'first', name: '新生报到', brief: '第一天来太和中学。先认认路，再去综合楼报到。', start: [62, 335.5], credit: 20, steps: [
    { do: 'go', to: [206, 317.5], say: '沿着黄线走到公园的喷泉' },
    { do: 'go', to: [197, 266], say: '绕过树林，到综合楼门前' },
    { do: 'room', id: 'zonghe', kind: 'office', f: 1, say: '上二楼，找到办公室报到' }] },
  { id: 'camp1', name: '【风暴第一章】极速入场', brief: '《太和风暴》史诗主线开启！在国泰路 600 米超级直道迎战三台 AI 跑车，夺取国泰极速环道杯！', start: [30, 336], credit: 150, open: true, campaign: 1, steps: [
    { do: 'race', id: 'guotai', say: '赢得「国泰极速环道杯」GT 竞速赛' }] },
  { id: 'camp2', name: '【风暴第二章】雷暴天网', brief: '深夜雷暴突袭，4★ 校园安保启动天网追捕——高空巡逻直升机与国泰路路障全面封锁！甩脱追捕！', start: [54, 336], needs: 'camp1', credit: 180, open: true, campaign: 2, steps: [
    { do: 'evade', stars: 4, say: '在雷暴夜冲破路障、摆脱高空探照灯追捕（通缉归零）' }] },
  { id: 'camp3', name: '【风暴第三章】引力奇观', brief: '前往西门巨型特技工地！按 7 装备「引力磁力枪」隔空抓起汽车或重块电磁抛射，触发 36 块多米诺与七层巨塔大坍塌！', start: [-14, 342], needs: 'camp2', credit: 180, open: true, campaign: 3, steps: [
    { do: 'wreck', count: 28, say: '拆毁西门巨型多米诺与七层钢构巨塔（28 块）' }] },
  { id: 'camp4', name: '【风暴终章】云端盛典', brief: '北运动场「太和号」直升机已就绪！起飞穿越 4 道金色空中飞环，跳伞降落状元湖畔，点亮 300 架无人机夜空盛典！', start: [340, 88], needs: 'camp3', credit: 250, open: true, campaign: 4, steps: [
    { do: 'flyring', count: 4, say: '驾驶太和号直升机或翼装穿越 4 道金色空中飞环' },
    { do: 'go', to: [138, 325], r: 16, say: '高空跳伞或降落至状元湖畔开启夜空盛典' }] },
  { id: 'stunt', name: '操场飞车秀', brief: '北运动场已架好飞坡与木箱阵！开跑车冲上飞坡完成 2 次特技飞跃或漂移，按 N 喷氮气、X 开慢动作更稳！', start: [332, 128], medals: [35, 55, 80], credit: 70, open: true, steps: [
    { do: 'ride', what: 'sport', say: '坐进旁边的黄色跑车（按 F）' },
    { do: 'go', to: [349, 108], r: 6, ride: true, say: '开进北运动场，对准跑道飞坡' },
    { do: 'stunt', count: 2, say: '利用飞坡或漂移完成特技' }] },
  { id: 'wreck', name: '工地物理爆破', brief: '西门外空地有待拆除的违建脚手架与砖屋。用车撞击或按 2/3/7 用空气炮、弹力球、引力枪拆毁 12 块构件！', start: [-4, 336], medals: [30, 50, 75], credit: 75, open: true, steps: [
    { do: 'wreck', count: 12, say: '拆毁西门空地的脚手架、车棚或巨塔' }] },
  { id: 'bus', name: '校园专线巴士', brief: '驾驶大型校园巴士沿校内主干道与国泰路停靠四站。车体很长，转弯提前打方向，注意礼让行人！', start: [264, 344], needs: 'first', limit: 210, credit: 80, open: true, steps: [
    { do: 'ride', what: 'bus', say: '登上旁边的黄色校巴（按 F）' },
    { do: 'go', to: [64, 337], r: 6, ride: true, say: '第一站：停靠西大门内广场' },
    { do: 'go', to: [14, 420], r: 7, ride: true, say: '第二站：驶出西门，沿国泰路南行' },
    { do: 'go', to: [19, 255], r: 7, ride: true, say: '第三站：掉头北行至国泰路北站' },
    { do: 'go', to: [270, 346], r: 7, ride: true, say: '终点站：平安驶回集会广场' }] },
  { id: 'bell', name: '上课铃响前', brief: '快迟到了！借一辆电动车，赶在上课铃响之前坐进教室。', start: [70, 339], needs: 'first', limit: 170, credit: 40, steps: [
    { do: 'ride', what: 'bike', say: '骑上旁边的电动车（按 F）' },
    { do: 'go', to: [279, 304], r: 4, ride: true, say: '骑到教学楼院子' },
    { do: 'room', id: 'wing', kind: 'class', f: 1, say: '停好车，跑上北翼二楼的教室' }] },
  { id: 'lost', name: '失物招领', brief: '有同学丢了八张校园卡，散落在校园各处。捡齐后送回综合楼。', start: [214, 333], needs: 'first', credit: 40, steps: [
    { do: 'collect', at: [[178, 291], [135.7, 319.7], [91.5, 293], [236, 341], [293, 303], [300, 262.5], [211, 380], [172, 328]], say: '捡起校园卡' },
    { do: 'go', to: [197, 266], say: '把校园卡送回综合楼门前' }] },
  { id: 'post', name: '校园快递', brief: '四个包裹要送到四栋楼，两分半钟内送完。骑车会快很多，但校内别超速。', start: [198, 341], needs: 'first', limit: 150, credit: 50, steps: [
    { do: 'go', to: [291, 356.5], say: '第一件：送到新教学楼' }, { do: 'go', to: [277, 299], say: '第二件：送到科技楼东门' },
    { do: 'go', to: [299, 261.8], say: '第三件：送到花戏楼' }, { do: 'go', to: [197, 266], say: '第四件：送到综合楼' }] },
  { id: 'race', name: '环校骑行赛', brief: '比赛期间校内不限速，按顺序穿过每一道光门。遇到同学车会自己刹住，绕着走更快。', start: [226, 346], needs: 'bell', medals: [62, 80, 110], credit: 60, open: true, steps: [
    { do: 'ride', what: 'bike', say: '骑上电动车，骑上去就开始计时' },
    ...([[212, 372], [210, 344], [208.3, 326], [193.5, 303], [187.7, 280], [176, 267.5], [152, 268], [113, 274.6], [91.5, 294], [88, 333]] as Spot[]).map((to, i, a): Step => ({ do: 'go', to, r: i === 3 ? 2.6 : 3.6, ride: true, say: `光门 ${i + 1} / ${a.length}` }))] },
  { id: 'town', name: '城里兜一圈', brief: '开车从西大门出去，沿国泰路跑一趟，再平安回到校门口。路上车多，注意避让。', start: [58, 341], needs: 'bell', limit: 210, credit: 60, steps: [
    { do: 'ride', what: 'car', say: '坐进门内停着的车（按 F）' }, { do: 'go', to: [9, 337], r: 5, ride: true, say: '从西大门开出去，到国泰路' },
    { do: 'go', to: [9, 520], r: 6, ride: true, say: '靠右行驶，往南开' }, { do: 'go', to: [19, 180], r: 6, ride: true, say: '掉头，往北开' }, { do: 'go', to: [31, 337], r: 5, ride: true, say: '回到西大门前' }] },
  { id: 'skip', name: '逃课大作战', brief: '最后一节自习，你想溜出去。躲开巡逻的老师和保安的视线（看小地图上的扇形），别在他们身边跑。被发现就甩掉他们！', start: [279, 304], needs: 'first', limit: 300, credit: 40, sneak: true, steps: [
    { do: 'go', to: [178, 291], r: 2.5, say: '避开视线，溜到公园的小路上' }, { do: 'go', to: [92, 330], r: 2.5, say: '绕过状元湖，摸到西大门里面' }, { do: 'go', to: [31, 337], r: 4, say: '等保安转身，溜出西大门' }] },
  { id: 'old', name: '寻访校史', brief: '学校 1938 年建校，校园里还有更老的东西。去看看吧，不限时间。', start: [282, 338], needs: 'first', credit: 50, steps: [
    { do: 'go', to: [299, 261.8], say: '去校园北路的花戏楼' }, { do: 'fact', title: '花戏楼', text: '太和山西会馆，清道光十六年（1836）由旅居太和的山西商人所建，是太和县县级文物保护单位。' },
    { do: 'go', to: [135.75, 319.7], say: '到状元湖的石拱桥上' }, { do: 'fact', title: '状元湖', text: '老城护城河留下的一段。三孔白石桥横跨湖面，北池里有一座绿瓦六角亭。' },
    { do: 'go', to: [279, 299], say: '去科技楼东门，抬头找圆顶' }, { do: 'fact', title: '科技楼', text: '屋顶东南角的银色圆顶是天文观测室。' },
    { do: 'go', to: [378, 261.5], say: '最后去东大门' }, { do: 'fact', title: '东大门', text: '面向观音堂街的传统牌楼式大门，匾额“太和中学”，两侧墙上写着“以人为本”“自主发展”。' }] },
];
/** where vehicles stand ready: kind (4 e-bike, 1 suv, 0 sedan, 5 sport, 6 bus), place, heading in degrees (0 = south, 90 = east), colour */
export const READY: [4 | 1 | 0 | 5 | 6, number, number, number, string][] = [
  [4, 72, 336, 90, '#e9e9e6'], [4, 74, 337.5, 90, '#8e1b20'], [4, 216.5, 334.5, 90, '#2f4f7d'], [4, 208, 268, 90, '#d8d4c8'], [4, 284, 306, 270, '#17181b'], [4, 226, 341, 270, '#8e1b20'], [4, 228, 343, 270, '#e9e9e6'],
  [4, 372, 263, 270, '#2f4f7d'], [4, 205, 336, 90, '#e9e9e6'], [4, 296, 345, 270, '#d8d4c8'], [0, 62, 343, 270, '#eceeee'], [1, 256, 344, 90, '#1c2c4c'],
  [5, 65, 331, 90, '#c81d25'], [5, 326, 134, 0, '#e6b800'], [6, 268, 348, 270, '#d99b1e'],
];

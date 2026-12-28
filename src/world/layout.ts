/**
 * Real plan of 安徽省太和中学 (太和县城关镇观音堂街97号), measured from a Google z20
 * satellite mosaic (0.125 m/px, WGS84) with the Baidu campus outline, and checked against
 * drone footage on 抖音 / B站 (see research/README.md).
 *
 * "Survey" coordinates (sx, sy) are metres in that image: sx east, sy south.
 * World coordinates: x = sx - OX (east), z = sy - OY (south), y up.
 */

export const OX = 215, OY = 330;
export const wx = (sx: number) => sx - OX;
export const wz = (sy: number) => sy - OY;
export const W = (sx: number, sy: number): [number, number] => [sx - OX, sy - OY];

/** Baidu AOI outline of the campus (survey metres, simplified). */
export const CAMPUS_POLY: [number, number][] = [
  [36, 262], [55, 262], [82, 268], [114, 268], [114, 253], [151, 253], [152, 236], [221, 236], [221, 262], [264, 262],
  [268, 247], [322, 247], [324, 246], [386, 246], [399, 243], [399, 324], [392, 332], [372, 327], [340, 332], [308, 347], [359, 354],
  [352, 436], [341, 437], [210, 426], [39, 405], [34, 396],
];

/**
 * New sports ground north of campus (2025). The satellite tile shows the poured slab: round at the north
 * end, square at the south, long grandstand on the west. Upright (7.4 degrees) it measures 139.5 m by 91 m, with the inner kerb
 * showing at a radius of 35 m and the outer one at 45 m: a 300 m lap with eight lanes. 400 m would need about 177 m by 93 m.
 */
export const TRACK = { sx: 349.3, sy: 74.9, straight: 39.1, r: 35, lanes: 8, laneW: 1.22, ry: Math.PI / 2 - 0.129 };

/** New teaching complex (2024–2026) sits on the old track, rotated with the south street. */
export const NEW_BLOCK = { sx: 292, sy: 391, ry: -0.112 };

export type POI = {
  id: string; name: string; sub?: string; desc: string;
  target: [number, number, number];   // look-at (world)
  cam: [number, number, number];      // camera position (world); the picture of the place was made from here, so it must stay
  /** where the visitor is put instead, when something has since been built in the way */
  view?: { cam: [number, number, number]; target: [number, number, number]; fov: number };
  label?: [number, number, number];   // floating label anchor (world)
  fov?: number;
};

const p = (sx: number, y: number, sy: number): [number, number, number] => [sx - OX, y, sy - OY];

export const POIS: POI[] = [
  {
    id: 'overview', name: '校园全景', sub: 'Panorama',
    desc: '安徽省太和中学，位于太和县城关镇观音堂街97号，1938年建校，校训“求真 务实 奋进”。校园西临国泰路，东接观音堂街，北面是2025年新建的运动场。',
    target: [10, 0, -10], cam: [-130, 170, 190],
  },
  {
    id: 'westgate', name: '西大门', sub: '2025年10月启用',
    desc: '面向国泰路的新校门：两座白色方塔，嵌黑色竖向格栅，顶上是带白色顶板的金属框架；白色横梁上立着红色校名“安徽省太和中学”。门前铺黄色网格线。',
    target: p(50, 8, 337), cam: p(-3, 8, 324), view: { cam: p(-5, 9, 331), target: p(49, 8, 342), fov: 46 }, label: p(48, 21, 342),
  },
  {
    id: 'zonghe', name: '综合楼', sub: '公园北侧',
    desc: '公园北面的灰色大楼，顶层南面是一整条通长的蓝色玻璃带，右上角有金色楼名。楼前是大片硬质场地，隔树林与公园相望。',
    target: p(196, 9, 256), cam: p(214, 23, 306), label: p(194, 28, 250),
  },
  {
    id: 'lake', name: '状元湖', sub: '老城护城河遗迹',
    desc: '太和老城护城河的一段遗迹。三孔白石拱桥由西向东横跨湖面，把水面分成南北两片；北池中有绿瓦六角亭，以曲折栈桥连到东北岸；南池东南岸是弧形的绿瓦红柱长廊，中段升起重檐亭。',
    target: p(138, 0, 325), cam: p(117, 29, 375), label: p(138, 9, 320),
  },
  {
    id: 'park', name: '公园 · 喷泉', sub: '湖东北侧',
    desc: '湖东北面的公园：密林、修剪过的绿篱和圆形喷泉。小径向北通往综合楼，向南通往集会广场，向西通往状元湖拱桥。',
    target: p(205.5, 3, 300), cam: p(208, 9, 331), label: p(206, 8, 303),
  },
  {
    id: 'dome', name: '科技楼', sub: '屋顶天文台',
    desc: '喷泉以东的五层楼，屋顶东南角是银色的天文观测圆顶。东面朝向教学楼院落，底层石材门厅上是金色“科技楼”三字；西面中段为白色墙面。',
    target: p(266, 8, 301), cam: p(325, 5.6, 299), fov: 52, label: p(254, 30, 311),
  },
  {
    id: 'teaching', name: '教学楼', sub: '主楼 · 北翼 · 南翼',
    desc: '主楼中央开有贯通的大门洞，两侧是玻璃幕墙，右侧是金色竖排“教学楼”三字；北翼六层，外廊朝向院落，挂着竖幅标语；南翼三层，檐口一圈红底标语。院中立着托金球的不锈钢雕塑。',
    target: p(328, 8.5, 298), cam: p(271, 2, 298.5), fov: 52, label: p(334, 28, 298),
  },
  {
    id: 'plaza', name: '集会广场', sub: '升旗 · 集会',
    desc: '教学楼南翼与科技楼南面的大片硬质广场，是升旗和年级集会的地方。南边是新教学楼。',
    target: p(290, 4, 336), cam: p(207, 20, 344), label: p(290, 6, 338),
  },
  {
    id: 'newblock', name: '新教学楼', sub: '2024–2026 建成',
    desc: '建在原老操场位置上的新教学楼：两组U形楼对合成回字形，五层，灰色仿石材立面，宽壁柱、阳台栏杆，连廊顶上有山花。',
    target: p(292, 10, 392), cam: p(214, 40, 452), label: p(292, 24, 392),
  },
  {
    id: 'eastgate', name: '东大门', sub: '观音堂街',
    desc: '校园北路东端的传统牌楼式大门，面向观音堂街：朱红柱，重檐橙色琉璃瓦，两层屋檐之间嵌着LED字幕屏，中间是蓝底金字“太和中学”匾额；两侧八字墙上写着“以人为本”“自主发展”。',
    target: p(389, 6, 256), cam: p(420, 11, 262), view: { cam: p(409.3, 7.5, 262), target: p(389, 7.6, 256.4), fov: 56 }, label: p(389, 17, 256),
  },
  {
    id: 'track', name: '新运动场', sub: '2025年暑期建设',
    desc: '校园北面的新运动场。场地轮廓、西侧看台、直跑道位置按卫星图量取：一圈300米、八条跑道。卫星图拍摄时面层尚未铺设，颜色、划线、座椅和雨棚是推测的。',
    target: p(343, 0, 80), cam: p(352, 78, 186), label: p(343, 6, 81),
  },
  {
    id: 'oldhall', name: '花戏楼', sub: '太和山西会馆 · 1836',
    desc: '清道光十六年（1836）旅居太和的山西商人所建，太和县县级文物保护单位，位于校园北路北侧。正中是橙色琉璃瓦硬山殿：青砖墙、圆窗、红门；东西两侧是平顶矮厅，檐口镶一圈橙瓦。',
    target: p(299, 3, 253), cam: p(262, 11, 262.5), label: p(299, 12, 252),
  },
];

/** shrubs in the bed before the middle part of the block south of the west gate: survey x, y, size */
export const GATE_BED: [number, number, number][] = [[62.2, 366.2, 0.62], [63.9, 365.4, 0.5], [65.8, 366, 0.7], [67.7, 365.2, 0.55], [69.4, 366.4, 0.66], [71.2, 367, 0.5], [70.8, 369.6, 0.62], [63, 377.2, 0.45], [69.5, 377, 0.5], [71, 372.4, 0.5], [80.3, 372.5, 0.6], [79.9, 370.9, 0.5], [84.9, 372.7, 0.6], [86, 372, 0.8], [87.9, 372.6, 0.6], [89.5, 371.8, 0.55], [80.3, 369.4, 0.45], [85, 369.3, 0.5], [89, 369.2, 0.45]];
/** Trees in the neighbours' yards north and west of the sports ground: dark crowns stand there on the satellite tile, the exact places are a guess. */
export const NEIGHBOUR_TREES: [number, number][] = [[341, -3.5], [349, -2.6], [357.5, -1.4], [366, -0.5], [374, 0.7], [382.5, 1.6], [390, 2.6], [378, -18.5], [386, -18], [393.5, -18.6], [283, 6], [282.6, 14], [282.2, 22.5], [281.8, 30], [262, 1], [270.5, 0.2], [258, 12]];
/** round-headed trees along the south yard's wall (satellite tile) */
export const YARD_TREES: [number, number][] = [123, 128.5, 133.5, 139, 144.5, 150, 155.5, 160.5].map((x, i) => [x, 402.4 + (x - 39) * 0.123 - (i % 3) * 0.35]);

/* The garden inside the west gate, from the drone film of October 2025: a slanting way of pale concrete runs from the forecourt to the south
   drive, the big garden lies on its north-east side and a three-cornered bed with palms on the other. Measured by laying the film stills over the satellite tile (about 1.5 m). */
/** the garden's edge along the slanting way, from the round bed to the drive */
export const WEST_LAWN: [number, number][] = [[81.2, 333.4], [87, 342.1], [96, 353.6], [105.6, 363.4]];
export const WEST_TRIANGLE: [number, number][] = [[81.9, 347.4], [80.8, 359.4], [93.2, 360.7]];
/** clipped balls in both: survey x, y, size */
export const WEST_BALLS: [number, number, number][] = [[87.6, 336.4, 1.15], [87.9, 339.9, 1.25], [91.4, 344.2, 1.45], [94.6, 347.6, 0.95], [100.4, 355.4, 1.05], [98.2, 350.4, 0.8], [92.2, 338.4, 0.75], [103.6, 360.2, 0.7], [83.6, 353.2, 0.55], [84.6, 355.9, 0.6], [87.2, 357.6, 0.5], [82.9, 357.2, 0.5]];
/** what stands there: kind, survey x, y, size */
export const WEST_TREES: ['cedar' | 'camphor' | 'ginkgo' | 'osmanthus' | 'palm', number, number, number][] = [['cedar', 97.2, 331.4, 0.72], ['cedar', 98.4, 326.8, 0.62], ['cedar', 97.8, 314.2, 0.8], ['camphor', 102.6, 346.4, 0.62], ['ginkgo', 104.2, 353, 0.6], ['camphor', 108.6, 358.4, 0.66], ['osmanthus', 100.4, 339.6, 0.75], ['osmanthus', 84.9, 335.2, 0.5], ['palm', 83.6, 349.6, 0.7], ['palm', 91.2, 359.6, 0.7], ['palm', 82.7, 358, 0.62]];

/** the closed row of trees before 综合楼, both sides of the way (satellite tile; photograph from the south): they hide its two lower storeys. Survey x, y, size */
export const PARK_ROW: ['cedar' | 'camphor' | 'osmanthus', number, number, number][] = [['camphor', 201.4, 275.8, 0.8], ['camphor', 197.2, 274.6, 0.76], ['camphor', 193.2, 275.4, 0.82], ['camphor', 189, 274.6, 0.58], ['camphor', 185, 275, 0.5], ['camphor', 178.5, 274.4, 0.66], ['camphor', 209.2, 275.6, 0.78], ['camphor', 213.2, 275, 0.88], ['cedar', 216.4, 281.2, 1.2],
  ['osmanthus', 200.2, 280.4, 0.7], ['osmanthus', 196.6, 281.8, 0.76], ['osmanthus', 193, 282.6, 0.7], ['osmanthus', 189.4, 281.6, 0.74], ['osmanthus', 209.8, 280, 0.7], ['osmanthus', 212.8, 283.4, 0.7], ['osmanthus', 186, 283, 0.66]];
/** trees of the north lane (drone picture, satellite tile): the row on the lane east of 花戏楼 with yellow-green crowns, darker ones behind it, and those in the strip between the hall and the flats. Survey x, y, size, how fresh the leaves are */
export const LANE_TREES: [number, number, number, number][] = [[325.6, 252.4, 0.66, 0.9], [331.6, 252.2, 0.74, 1], [337.6, 252.6, 0.7, 0.85], [344, 252.2, 0.76, 0.95], [351, 252.6, 0.7, 0.5], [358, 252.2, 0.74, 0.25],
  [327.4, 245.2, 0.62, 0], [334, 244.2, 0.7, 0], [342, 245, 0.62, 0], [350, 244.4, 0.66, 0], [271.6, 243, 0.5, 0.3], [276.8, 243.4, 0.44, 0.1], [282.4, 242.8, 0.52, 0], [288, 243.2, 0.46, 0.1], [293.6, 242.6, 0.5, 0], [300, 242.8, 0.4, 0], [308.6, 242.8, 0.44, 0.1], [316, 243, 0.5, 0], [264, 243.2, 0.56, 0]];
/** tall old willows behind the first row on the north bank: together they close the view from the bridge (photograph of the bridge from the south) */
export const NORTH_WILLOWS: [number, number, number][] = [[113.5, 281.4, 1.23], [119.6, 280.4, 1.34], [125.4, 280.8, 1.28], [131.4, 280.2, 1.39], [137.6, 280.6, 1.30], [143.6, 280, 1.36], [149.4, 280.6, 1.25]];

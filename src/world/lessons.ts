import * as THREE from 'three';

/* What is written on the blackboards: ten lessons, one picture for all. Above, in two columns of five, the chalk (the board is 5.46 m
   by 1.04 m, the screen covers the middle); below, in two rows of five, what the screen beside it shows. */
const W = 3072, CW = 1536, CH = 292, SW = 614, SH = 370, H = CH * 5 + SH * 2, CHALK = '"KaiTi", "STKaiti", "Kaiti SC", "FZKai-Z03", serif', SANS = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
type Lesson = { t: string; l: string[]; r: string[]; s: [string, string, string] };
const LESSONS: Lesson[] = [
  { t: '赤壁赋　苏轼', l: ['壬戌之秋，七月既望', '苏子与客泛舟游于', '赤壁之下'], r: ['1. 主客问答的作用', '2. 水与月的比喻', '作业：背诵第三段'], s: ['语文', '赤壁赋', '第二课时'] },
  { t: '函数的单调性', l: ['f′(x)>0 → 递增', 'f′(x)<0 → 递减', '例：f(x)=x³−3x'], r: ['f′(x)=3x²−3', '令 f′(x)=0，x=±1', '在(−1,1)上递减'], s: ['数学', '导数与单调性', 'f(x)=x³−3x'] },
  { t: 'Attributive Clauses', l: ['who / whom → 人', 'which → 物', 'that → 人或物'], r: ['The book which I', 'bought is useful.', 'HW: Exercise 2'], s: ['English', '定语从句', 'who · which · that'] },
  { t: '牛顿第二定律', l: ['F = ma', '方向：a 与 F 相同', '单位：1N=1kg·m/s²'], r: ['m=2kg，F=10N', '光滑水平面上', 'a=F/m=5m/s²'], s: ['物理', '牛顿第二定律', 'F = ma'] },
  { t: '氧化还原反应', l: ['升失氧，降得还', '氧化剂：得电子', '还原剂：失电子'], r: ['Zn+CuSO₄', '　=ZnSO₄+Cu', 'Zn 失 2e⁻'], s: ['化学', '氧化还原反应', '电子的转移'] },
  { t: '细胞呼吸', l: ['有氧呼吸三个阶段', '① 细胞质基质', '②③ 线粒体'], r: ['C₆H₁₂O₆+6O₂+6H₂O', '→6CO₂+12H₂O', '　+能量'], s: ['生物', '细胞呼吸', '有氧与无氧'] },
  { t: '辛亥革命', l: ['1911.10 武昌起义', '1912.1 中华民国成立', '1912.2 清帝退位'], r: ['意义：结束了两千', '多年的君主专制', '思考：局限在哪里？'], s: ['历史', '辛亥革命', '1911 — 1912'] },
  { t: '热力环流', l: ['受热→空气上升', '冷却→空气下沉', '水平气压差→风'], r: ['白天：海风', '夜晚：陆风', '画图：城市热岛'], s: ['地理', '热力环流', '海陆风'] },
  { t: '价值规律', l: ['商品的价值量由社会', '必要劳动时间决定', '实行等价交换'], r: ['价格围绕价值', '上下波动', '受供求关系影响'], s: ['政治', '价值规律', '价格与价值'] },
  { t: '主题班会', l: ['一寸光阴一寸金', '1. 上周小结', '2. 学习经验交流'], r: ['3. 值日安排', '4. 期末复习计划', '求真 务实 奋进'], s: ['班会', '珍惜时间', '期末复习动员'] },
];
/** corners of the first lesson in the picture: the chalk or the screen */
export const lessonUV = (screen: boolean): [number, number, number, number] => screen ? [0, 1 - (CH * 5 + SH) / H, SW / W, 1 - CH * 5 / H] : [0, 1 - CH / H, CW / W, 1];
/** moves vMapUv from the first lesson on to lesson k; vRm.x is 1 on the screen */
export const LESSON_STEP = `vMapUv += vRm.x > 0.5 ? vec2(mod(k, 5.0) * ${(SW / W).toFixed(6)}, -floor(k / 5.0) * ${(SH / H).toFixed(6)}) : vec2(mod(k, 2.0) * ${(CW / W).toFixed(6)}, -floor(k / 2.0) * ${(CH / H).toFixed(6)});`;

export function lessonSheet() {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.textBaseline = 'middle';
  LESSONS.forEach((q, k) => {
    const X = k % 2 * CW, Y = Math.floor(k / 2) * CH, put = (s: string, x: number, y: number, px: number, most: number, color: string) => { // chalk: every line a little askew
      g.save(); g.translate(X + x, Y + y); g.rotate(Math.sin(k * 7.3 + y) * 0.010); g.font = `${px}px ${CHALK}`; g.fillStyle = color; g.globalAlpha = 0.92; g.fillText(s, 0, 0, most); g.restore(); };
    put(q.t, 26, 40, 56, 500, '#f6e58a'); g.fillStyle = 'rgba(246,229,138,0.8)'; g.fillRect(X + 26, Y + 74, 380, 3);
    q.l.forEach((s, i) => put(s, 30, 110 + i * 62, 46, 500, '#f4f6f2')); q.r.forEach((s, i) => put(s, 950, 52 + i * 74, 48, 550, i === 2 ? '#f7c9cf' : '#f4f6f2'));
    // chalk dust: the strokes are not quite closed
    g.save(); g.beginPath(); g.rect(X, Y, CW, CH); g.clip(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 2600; i++) { const a = Math.sin(i * 12.9898 + k * 78.2) * 43758.5453, b = Math.sin(i * 39.346 + k * 11.1) * 24634.6345; g.globalAlpha = 0.35; g.fillRect(X + (a - Math.floor(a)) * CW, Y + (b - Math.floor(b)) * CH, 2, 2); } g.restore();
    const x = k % 5 * SW, y = CH * 5 + Math.floor(k / 5) * SH, mid = x + SW / 2; g.textAlign = 'center'; g.fillStyle = '#ffffff';
    g.font = `500 40px ${SANS}`; g.globalAlpha = 0.85; g.fillText(q.s[0], mid, y + 70, SW - 60); g.globalAlpha = 1; g.font = `700 74px ${SANS}`; g.fillText(q.s[1], mid, y + 180, SW - 50); g.font = `400 42px ${SANS}`; g.fillText(q.s[2], mid, y + 290, SW - 60); g.textAlign = 'left';
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

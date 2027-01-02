import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive, globalUniforms } from '../core/materials';
import { canvas, rand, rr, pick } from '../core/textures';
import { bmats } from './buildings';

/**
 * Street fronts of the town around the school: shops on the ground floor, and on the storeys above
 * window cages, air-conditioners and glazed balconies. Which shop stands where is invented; the names
 * are kinds of trade, never a real business. All of it goes into the city's merged batch: seven
 * materials and two picture sheets for the whole town.
 */
const HEI = '"Microsoft YaHei","PingFang SC","Noto Sans SC","SimHei",sans-serif';
// [name, sub-line, ground, letters, front]: fronts 0 shelves, 1 fruit, 2 shutter, 3 tables, 4 clothes, 5 half-open shutter, 6 posters on glass, 7 old shutter
const SIGNS: [string, string, string, string, number][] = [
  ['便民超市', '烟酒 · 饮料 · 日用百货', '#b3201a', '#fff4d6', 0], ['文具店', '学生用品 办公用品', '#1c56a0', '#ffffff', 0], ['早餐', '包子 豆浆 油条 胡辣汤', '#c9281c', '#ffe14a', 3], ['水果店', '时令鲜果', '#2c8a3c', '#fff6cf', 1],
  ['理发店', '洗 剪 吹 烫', '#26262a', '#f2f2f2', 6], ['五金日杂', '水暖 · 电料 · 灯具', '#e3dfd2', '#b01c18', 5], ['大药房', '中药 西药 保健', '#17804e', '#ffffff', 6], ['牛肉汤', '烧饼 粉丝 千张', '#a8181a', '#ffd83e', 3],
  ['太和板面', '手工面 · 卤蛋 · 青菜', '#d8a018', '#8c1210', 3], ['奶茶', '鲜茶 果汁 冰淇淋', '#f0ebe2', '#5a3a28', 6], ['书店', '教辅 · 图书 · 期刊', '#5a3524', '#f4e6c4', 0], ['打印复印', '照片冲印 标书装订', '#f2c21c', '#1c1c1c', 6],
  ['服装店', '四季新款', '#7c2448', '#ffffff', 4], ['鞋店', '运动鞋 皮鞋 布鞋', '#d6d3cc', '#1d1d1f', 4], ['眼镜店', '验光 配镜', '#1a4c86', '#ffffff', 6], ['面馆', '拉面 炒面 盖浇饭', '#b92a1a', '#ffffff', 3],
  ['麻辣烫', '荤素自选', '#c01c1c', '#ffdf60', 3], ['小吃部', '炸串 烤肠 关东煮', '#e06a18', '#ffffff', 3], ['宾馆', '住宿 · 热水 · 空调', '#8a1a1c', '#ffd97a', 6], ['手机维修', '配件 贴膜 充值', '#1f62b8', '#ffffff', 6],
  ['电动车行', '销售 维修 充电', '#1b7d4a', '#ffffff', 5], ['粮油店', '米 面 食用油', '#d9d4c4', '#1f6a34', 5], ['烟酒', '礼品', '#7a1416', '#f6cf6c', 0], ['母婴用品', '奶粉 尿裤 玩具', '#d85a86', '#ffffff', 0],
  ['蛋糕店', '生日蛋糕 面包', '#f1e4d0', '#8c3c22', 6], ['快餐', '米饭 炒菜 套餐', '#c8341a', '#ffffff', 3], ['卤菜', '猪蹄 牛肉 凉拌菜', '#96201a', '#ffe07a', 1], ['干洗店', '洗衣 熨烫 皮具护理', '#2a7aa6', '#ffffff', 6],
  ['门面出租', '', '#cfcac0', '#a81a18', 7], ['建材', '瓷砖 · 门窗 · 油漆', '#dedacb', '#20508c', 2], ['家电维修', '空调 冰箱 洗衣机', '#c9c5bb', '#1a4a8c', 7], ['棋牌室', '', '#3a5a3c', '#f4f0d8', 2],
];

function signSheet() { // 4 x 8 signs, awning cloth in the bottom strip
  const { c, g } = canvas(2048, 1152);
  SIGNS.forEach(([name, sub, bg, ink], i) => {
    const x = (i % 4) * 512, y = Math.floor(i / 4) * 128; g.save(); g.beginPath(); g.rect(x, y, 512, 128); g.clip();
    g.fillStyle = bg; g.fillRect(x, y, 512, 128);
    const sh = g.createLinearGradient(0, y, 0, y + 128); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(0,0,0,.20)'); g.fillStyle = sh; g.fillRect(x, y, 512, 128);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    const big = sub ? 66 : 78, sp = name.length < 4 ? 26 : 10; g.font = `bold ${big}px ${HEI}`; const cw = big + sp, x0 = x + 256 - (name.length - 1) * cw / 2; [...name].forEach((ch, k) => g.fillText(ch, x0 + k * cw, y + (sub ? 50 : 66)));
    if (sub) { g.font = `24px ${HEI}`; g.globalAlpha = 0.9; g.fillText(sub, x + 256, y + 105, 470); g.globalAlpha = 1; }
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(40,34,26,${0.03 + rand() * 0.07})`; g.fillRect(x + rand() * 512, y, 2 + rand() * 7, 30 + rand() * 98); } // rain runs
    g.strokeStyle = 'rgba(30,30,30,.55)'; g.lineWidth = 5; g.strokeRect(x + 2, y + 2, 508, 124); g.restore();
  });
  const cloth = [['#a02a22', '#d9d2c2'], ['#24507e', '#d6d6d0'], ['#2f6b42', '#2f6b42'], ['#9a8f7c', '#9a8f7c']];
  cloth.forEach(([a, b], i) => { for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? a : b; g.fillRect(i * 512 + k * 32, 1024, 32, 128); } const s = g.createLinearGradient(0, 1024, 0, 1152); s.addColorStop(0, 'rgba(20,18,14,.42)'); s.addColorStop(1, 'rgba(60,50,36,.12)'); g.fillStyle = s; g.fillRect(i * 512, 1024, 512, 128); });
  return c;
}

/** 4 x 2 fronts on two sheets: the rooms behind the glass, drawn from a fixed spot (the shader unfolds them into real depth), and what
    stands in the plane of the front: frames, glass, posters, shutters. */
const VP: [number, number] = [256, 216], BACK = 0.45; // the spot the rooms are drawn towards; size of the back wall against the opening
function frontSheet(): [HTMLCanvasElement, HTMLCanvasElement] {
  const { c, g: rooms } = canvas(2048, 1024), { c: c2, g: panes } = canvas(2048, 1024); let g = rooms; panes.clearRect(0, 0, 2048, 1024); const front = () => { g = panes; }, done = () => { rooms.restore(); panes.restore(); g = rooms; };
  const goods = ['#b8322a', '#d9a22c', '#2f6fa8', '#3a8a4c', '#e4ddcc', '#7c4a8c', '#d87a34', '#4a4a50', '#c8c4b8'];
  const room = (x: number, y: number, wall: string, floor: string) => { // a shop seen from the pavement: back wall, side walls, floor, ceiling lamps
    g.fillStyle = '#6f6a60'; g.fillRect(x, y, 512, 512); const q = (p: number[], f: string) => { g.fillStyle = f; g.beginPath(); g.moveTo(x + p[0], y + p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(x + p[i], y + p[i + 1]); g.fill(); };
    q([0, 0, 512, 0, 371, 119, 141, 119], '#a5a196'); q([0, 512, 512, 512, 371, 349, 141, 349], floor); q([0, 0, 141, 119, 141, 349, 0, 512], '#a39b8b'); q([512, 0, 371, 119, 371, 349, 512, 512], '#988f80'); g.fillStyle = wall; g.fillRect(x + 141, y + 119, 230, 230);
    for (let k = 1; k < 7; k++) { const e = 1 - (1 - BACK) * Math.pow(k / 7, 0.6), yy = y + VP[1] + (512 - VP[1]) * e; g.fillStyle = 'rgba(40,34,28,.28)'; g.fillRect(x + VP[0] * (1 - e), yy, 512 * e, 2); } // joints of the floor
    for (const [a, b] of [[60, 26], [100, 74], [122, 102]]) { g.fillStyle = '#fffbe8'; g.fillRect(x + 256 - a * 0.9, y + b, a * 1.8, 10 * a / 100); }
    return q;
  };
  const shelf = (x: number, y: number, w: number, h: number, rows: number, tall = 0.7) => { g.fillStyle = '#4c443a'; g.fillRect(x, y, w, h); const rh = h / rows; for (let r = 0; r < rows; r++) { for (let k = 0; k < w - 4;) { const bw = 5 + rand() * 9, bh = rh * (tall * (0.6 + rand() * 0.4)); g.fillStyle = pick(goods); g.fillRect(x + 2 + k, y + (r + 1) * rh - bh - 3, bw, bh); k += bw + 1.5; } g.fillStyle = '#d8d2c4'; g.fillRect(x, y + (r + 1) * rh - 3, w, 3); } };
  const frames = (x: number, y: number, at: number[], col: string, top = 96) => { front(); g.fillStyle = col; for (const v of at) g.fillRect(x + v - 6, y, 12, 512); g.fillRect(x, y, 512, 12); g.fillRect(x, y + top, 512, 10); g.fillRect(x, y + 496, 512, 16); g.fillStyle = 'rgba(0,0,0,.45)'; for (const v of at) g.fillRect(x + v + 6, y + 12, 3, 484); g.fillStyle = 'rgba(255,255,255,.35)'; for (const v of at) g.fillRect(x + v - 6, y, 2, 512);
    const mid = at.length > 4 ? at[2] : (at[1] + at[2]) / 2, pull = (px: number) => { g.fillStyle = '#26282a'; g.fillRect(x + px - 1, y + 250, 7, 104); g.fillStyle = '#d9dcdd'; g.fillRect(x + px, y + 246, 4, 104); }; pull(mid - 20); pull(mid + 14); // the two pulls of the door
    if (at.length < 5) { g.fillStyle = col; g.fillRect(x + mid - 4, y + top, 8, 400); } };
  const shutter = (x: number, y: number, h: number, col: string, old: number) => { front(); g.fillStyle = col; g.fillRect(x, y, 512, h); for (let k = 0; k < h; k += 14) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y + k, 512, 4); g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(x, y + k + 10, 512, 4); } for (let k = 0; k < 40 * old; k++) { g.fillStyle = `rgba(92,60,36,${0.04 + rand() * 0.13})`; const w = 3 + rand() * 26; g.fillRect(x + rand() * 500, y + h * (0.3 + rand() * 0.6), w, 10 + rand() * 90); } g.fillStyle = '#3a3a3a'; g.fillRect(x, y + h - 10, 512, 10); for (let k = 0; k < 5 * old; k++) { g.fillStyle = pick(['#e8e4d6', '#e6d25a', '#d8e0e6']); g.fillRect(x + 40 + rand() * 420, y + h * (0.4 + rand() * 0.35), 26, 18); } };
  let X = 0, Y = 0; const cell = (i: number) => { X = (i % 4) * 512; Y = i > 3 ? 512 : 0; for (const q of [rooms, panes]) { q.save(); q.beginPath(); q.rect(X, Y, 512, 512); q.clip(); } g = rooms; };
  cell(0); room(X, Y, '#c8c0ac', '#a39d92'); shelf(X + 150, Y + 140, 212, 170, 4); shelf(X + 10, Y + 150, 110, 320, 5); shelf(X + 392, Y + 150, 110, 320, 5); g.fillStyle = '#b9b4a8'; g.fillRect(X + 170, Y + 330, 90, 80); frames(X, Y, [6, 128, 256, 384, 506], '#c9cbc9'); done();
  cell(1); room(X, Y, '#d8d0bc', '#8c877c'); shelf(X + 150, Y + 150, 212, 110, 2); front(); // crates of fruit on a sloping stand
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { const s = 1 + r * 0.16, w = 78 * s, x = X + 256 + (k - 3) * w, y = Y + 270 + r * 56; g.fillStyle = '#6a4c2c'; g.fillRect(x, y, w - 4, 52); const f = pick(['#c8281e', '#e89a1c', '#7aa82c', '#e8c83a', '#5a2a5c', '#d8602a']); for (let n = 0; n < 34; n++) { g.fillStyle = f; g.globalAlpha = 0.65 + rand() * 0.35; g.beginPath(); g.arc(x + 8 + rand() * (w - 20), y + 6 + rand() * 32, 6, 0, 7); g.fill(); } g.globalAlpha = 1; }
  g.fillStyle = '#d6d2c6'; g.fillRect(X, Y, 512, 34); done();
  cell(2); shutter(X, Y, 512, '#9aa0a4', 0.5); done();
  cell(3); room(X, Y, '#d9d2c0', '#9c8a76'); g.fillStyle = '#b22a20'; g.fillRect(X + 160, Y + 140, 192, 46); g.fillStyle = '#f0d888'; for (let k = 0; k < 6; k++) g.fillRect(X + 170 + k * 30, Y + 150, 22, 26); for (const [x, y, s] of [[180, 330, 0.7], [320, 330, 0.7], [110, 400, 1.1], [390, 400, 1.1]]) { g.fillStyle = '#80603c'; g.fillRect(X + x - 56 * s, Y + y - 24 * s, 112 * s, 14 * s); g.fillStyle = '#3c2c20'; g.fillRect(X + x - 44 * s, Y + y - 10 * s, 7 * s, 70 * s); g.fillRect(X + x + 38 * s, Y + y - 10 * s, 7 * s, 70 * s); } frames(X, Y, [6, 170, 342, 506], '#6a4a38'); g.fillStyle = 'rgba(170,40,30,.8)'; g.fillRect(X + 12, Y + 310, 152, 14); g.fillRect(X + 348, Y + 310, 152, 14); done();
  cell(4); room(X, Y, '#e2dcd0', '#b4aa9a'); for (let k = 0; k < 30; k++) { g.fillStyle = pick(['#2c3440', '#8c3a44', '#c8b89c', '#4a6a7c', '#d8d4cc', '#6c5a48', '#b86a4a']); const side = k < 10 ? 150 + k * 21 : k < 20 ? 12 + (k - 10) * 11 : 388 + (k - 20) * 11; g.fillRect(X + side, Y + (k < 10 ? 170 : 190), k < 10 ? 18 : 10, (k < 10 ? 90 : 160) * (0.8 + rand() * 0.3)); } for (const x of [66, 440]) { g.fillStyle = '#d8c0a8'; g.beginPath(); g.arc(X + x, Y + 206, 13, 0, 7); g.fill(); g.fillStyle = pick(['#34507c', '#a83a3c']); g.fillRect(X + x - 24, Y + 224, 48, 100); g.fillStyle = '#2a2a30'; g.fillRect(X + x - 18, Y + 324, 36, 140); } frames(X, Y, [6, 166, 256, 346, 506], '#2c2c30', 70); done();
  cell(5); room(X, Y, '#6e685c', '#6c665c'); shelf(X + 150, Y + 190, 212, 150, 3); shelf(X + 6, Y + 190, 120, 290, 4); g.fillStyle = '#3a4a5a'; g.fillRect(X + 380, Y + 350, 90, 120); g.fillStyle = '#7a5a34'; g.fillRect(X + 300, Y + 400, 80, 76); { const s = g.createLinearGradient(0, Y, 0, Y + 512); s.addColorStop(0.3, 'rgba(10,10,10,.62)'); s.addColorStop(1, 'rgba(10,10,10,.12)'); g.fillStyle = s; g.fillRect(X, Y, 512, 512); } shutter(X, Y, 180, '#8a929a', 0.4); done();
  cell(6); room(X, Y, '#e6e2d8', '#a8a49a'); g.fillStyle = '#c8c2b4'; g.fillRect(X + 170, Y + 260, 172, 90); shelf(X + 156, Y + 140, 200, 90, 2); frames(X, Y, [6, 150, 256, 362, 506], '#e4e4e0'); for (const [x, f] of [[20, '#c8342a'], [376, '#2a6ab0']] as [number, string][]) { g.fillStyle = f; g.fillRect(X + x, Y + 130, 118, 190); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(X + x + 14, Y + 150, 90, 26); g.fillRect(X + x + 14, Y + 196, 60, 10); g.fillRect(X + x + 14, Y + 216, 76, 10); g.fillStyle = 'rgba(255,220,120,.8)'; g.beginPath(); g.arc(X + x + 60, Y + 272, 32, 0, 7); g.fill(); } done();
  cell(7); shutter(X, Y, 512, '#6f8078', 1.6); done();
  return [c, c2];
}

function cageSheet() { const { c, g } = canvas(128, 128); g.clearRect(0, 0, 128, 128); g.fillStyle = '#c4c8ca'; for (let k = 0; k < 8; k++) g.fillRect(k * 16 + 5, 0, 5, 128); for (const y of [0, 42, 84, 122]) g.fillRect(0, y, 128, 6); return c; }
const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/** The same pictures for the shops out in the county (facades.ts): signs, rooms, what stands in the plane of the front */
export const shopPictures = { tSigns: { value: null as THREE.Texture | null }, tRooms: { value: null as THREE.Texture | null }, tPanes: { value: null as THREE.Texture | null } };
/** which front goes with which sign, one digit each */
/** two letters for the sign across the pavement, in the order of SIGNS; '' has none */
const SHORT = ['超市', '文具', '早餐', '水果', '理发', '五金', '药房', '汤馆', '板面', '奶茶', '书店', '打印', '服装', '鞋店', '眼镜', '面馆', '烫菜', '小吃', '住宿', '手机', '车行', '粮油', '烟酒', '母婴', '蛋糕', '快餐', '卤菜', '干洗', '出租', '建材', '家电', '棋牌'];
export const BLADES = SIGNS.map((s, i) => [SHORT[i], s[2], s[3]] as const);
export const TRADES = SIGNS.map(s => s[4]), ROOM = { vp: 1 - VP[1] / 512, deep: 1 / BACK - 1 };

/** Behind the glass the ray goes on into the shop (3.8 x 2.8 m, 3.6 m deep) and picks its spot from the drawn room. */
function depth(m: THREE.MeshStandardMaterial, panes: THREE.Texture) {
  const a = m as any, prev = a.onBeforeCompile;
  a.onBeforeCompile = (sh: any, r: any) => {
    prev(sh, r); Object.assign(sh.uniforms, { tPanes: { value: panes }, uNight: globalUniforms.uNight });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tPanes; uniform float uNight; vec3 shopIn = vec3(0.0); float shopGlass = 0.0;')
      .replace('#include <map_fragment>', `
        vec2 cl = vMapUv * vec2(4.0, 2.0), ci = floor(cl), cp = fract(cl); vec4 pane = texture2D(tPanes, vMapUv);
        vec3 wN = normalize(vSnowN), wT = vec3(wN.z, 0.0, -wN.x), R = normalize(vSnowP - cameraPosition), S = vec3(3.8, 2.78, 3.6);
        vec3 d = vec3(dot(R, wT), R.y, max(-dot(R, wN), 0.03)); d += (step(0.0, d) * 2.0 - 1.0) * 1e-4; vec3 o = vec3(cp * S.xy, 0.0);
        vec3 t3 = vec3(((d.x > 0.0 ? S.x : 0.0) - o.x) / d.x, ((d.y > 0.0 ? S.y : 0.0) - o.y) / d.y, S.z / d.z); vec3 h = o + d * min(t3.x, min(t3.y, t3.z));
        vec2 vp = vec2(0.5, ${(1 - VP[1] / 512).toFixed(4)}), pu = clamp(vp + (h.xy / S.xy - vp) / (1.0 + h.z / S.z * ${(1 / BACK - 1).toFixed(4)}), 0.006, 0.994);
        vec3 room = textureGrad(map, (ci + pu) / vec2(4.0, 2.0), dFdx(vMapUv), dFdy(vMapUv)).rgb; float fall = mix(1.0, 0.5, h.z / S.z), at = snowHash(floor(vSnowP.xz * 0.23)), lamp = step(0.25, at);
        shopGlass = step(pane.a, 0.5); shopIn = room * mix(0.42 * fall + 0.12 * lamp, mix(0.10, 0.85, lamp), uNight) * mix(vec3(1.0), vec3(1.0, 0.88, 0.70), uNight) * (1.0 - pane.a);
        diffuseColor.rgb = mix(vec3(0.012), pane.rgb, pane.a);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.6, 0.06, shopGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shopIn + diffuseColor.rgb * uNight * 0.10;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (shopGlass > 0.5) gl_FragColor.a = 0.25;');
  };
  a.customProgramCacheKey = () => '|snow|shopdepth'; return m;
}

/** Chance for the goods alone: the shared numbers also lay out the town, and drawing from them here would move the houses. */
let lot = 20011;
const luck = () => (lot = (lot * 48271) % 2147483647) / 2147483647;

/** What stands before the shops: 4 x 4 pictures. 0–3 fruit, 4 crate side, 5 freezer, 6 carton, 7 bamboo, 8 water bottles, 9 red plastic, 10 blue plastic, 11 steel, 12 beer crate, 13 sack, 14 white, 15 dark */
function goodsSheet() {
  const { c, g } = canvas(512), S = 128, base = ['#c8281e', '#e89a1c', '#7aa82c', '#d8602a', '#7a5632', '#dfe6ea', '#a97f52', '#c39a5c', '#7fb0d0', '#b5211c', '#1f58a4', '#9aa0a3', '#1d6a3c', '#d8cfb8', '#e4e4e0', '#2c2a28'];
  base.forEach((col, i) => { const x = (i % 4) * S, y = Math.floor(i / 4) * S; g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip(); g.fillStyle = col; g.fillRect(x, y, S, S);
    if (i < 4) { g.fillStyle = '#3c2614'; g.fillRect(x, y, S, S); for (let r = 0; r < 7; r++) for (let k = 0; k < 7; k++) { const px = x + 10 + k * 18 + (r % 2) * 8 + (luck() * 4 - 2), py = y + 10 + r * 18 + (luck() * 4 - 2), q = g.createRadialGradient(px - 3, py - 4, 1, px, py, 11); q.addColorStop(0, '#fff2c8'); q.addColorStop(0.35, col); q.addColorStop(1, '#2a1408'); g.fillStyle = q; g.beginPath(); g.arc(px, py, 10.5, 0, 7); g.fill(); } }
    if (i === 4) for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(20,10,4,.75)'; g.fillRect(x, y + k * 32 + 26, S, 6); g.fillStyle = 'rgba(255,220,170,.12)'; g.fillRect(x, y + k * 32, S, 3); }
    if (i === 5) { g.fillStyle = '#c62a2a'; g.fillRect(x, y + 34, S, 40); g.fillStyle = '#fff'; g.font = `bold 30px ${HEI}`; g.textAlign = 'center'; g.fillText('冷饮', x + 64, y + 65); g.fillStyle = 'rgba(40,40,40,.6)'; for (let k = 0; k < 5; k++) g.fillRect(x + 12, y + 92 + k * 6, 104, 2); }
    if (i === 6) { g.fillStyle = 'rgba(230,210,160,.6)'; g.fillRect(x, y + 58, S, 12); g.fillStyle = 'rgba(60,34,16,.7)'; g.fillRect(x + 14, y + 84, 50, 6); g.fillRect(x + 14, y + 96, 34, 6); }
    if (i === 7) for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? 'rgba(80,50,20,.45)' : 'rgba(255,235,190,.2)'; g.fillRect(x, y + k * 8, S, 4); }
    if (i === 8) for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(230,245,255,.75)'; g.fillRect(x + k * 21 + 3, y + 26, 15, 96); g.fillStyle = '#2f7ac0'; g.fillRect(x + k * 21 + 3, y + 60, 15, 26); g.fillRect(x + k * 21 + 7, y + 16, 7, 10); }
    if (i === 12) for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x + 8 + j * 40, y + 10 + k * 40, 32, 26); }
    for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(50,40,28,${luck() * 0.13})`; g.fillRect(x + luck() * S, y + luck() * S, 3 + luck() * 18, 2 + luck() * 9); }
    g.restore(); }); return c;
}

export class StreetFronts {
  private M = bmats(); shops = 0;
  private signMat; private frontMat; private cageMat; private wares;
  private trim = std({ color: 0xb8b3a8, roughness: 0.85 }); private tile = std({ color: 0x8f8a82, roughness: 0.7 });
  private pvc = std({ color: 0xd6d8d6, roughness: 0.55, snow: 0 }); private pane = std({ color: 0x50626a, roughness: 0.18, metalness: 0.1, snow: 0 });
  constructor(private b: Batch) {
    const s = tex(signSheet()), [f, n] = frontSheet(), panes = tex(n), rooms = tex(f); shopPictures.tSigns.value = s; shopPictures.tRooms.value = rooms; shopPictures.tPanes.value = panes;
    this.signMat = withNightEmissive(std({ map: s, emissiveMap: s, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5, snow: 0 }), 0.75); this.signMat.name = 'shop_signs';
    this.frontMat = depth(std({ map: rooms, roughness: 0.2, snow: 0 }), panes); this.frontMat.name = 'shop_fronts'; const gs = tex(goodsSheet()); this.wares = std({ map: gs, roughness: 0.7, snow: 0 }); this.wares.name = 'shop_goods';
    this.cageMat = std({ map: tex(cageSheet()), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.3, snow: 0 }); this.cageMat.name = 'window_cages';
  }
  private last: number[] = [];
  /** a kind of shop that is not already next door */
  private trade() { let k = 0; do k = Math.floor(rand() * SIGNS.length); while (this.last.includes(k)); this.last.push(k); if (this.last.length > 12) this.last.shift(); return k; }
  private cell(g: THREE.BufferGeometry, u0: number, v0: number, u1: number, v1: number, frontOnly = false) {
    const uv = g.attributes.uv, nz = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const side = frontOnly && nz.getZ(i) < 0.5; uv.setXY(i, side ? u0 + 0.012 : u0 + (u1 - u0) * uv.getX(i), side ? v0 + (v1 - v0) * 0.12 : v0 + (v1 - v0) * uv.getY(i)); } return g;
  }
  /** One face of a house on the street: centre of its foot in the world, turn about Y (local +z looks at the street), length, storeys. */
  face(x: number, z: number, ry: number, len: number, floors: number, base: number) {
    const { b, M } = this, F = mat4(x, 0, z, ry), at = (u: number, y: number, o: number, rx = 0) => F.clone().multiply(mat4(u, y, o, 0, 1, 1, 1, rx));
    const n = Math.max(1, Math.round(len / 4.1)), bay = len / n, old = rand() < 0.3; this.shops += n;
    b.add(new THREE.BoxGeometry(len, base + 0.14, 1.0), this.tile, at(0, (base + 0.14) / 2, 0.5)); // step along the shops
    for (let i = 0; i <= n; i++) b.add(new THREE.BoxGeometry(0.36, 3.0, 0.42), old ? this.tile : this.trim, at(-len / 2 + Math.min(Math.max(i * bay, 0.18), len - 0.18), base + 1.5, 0.21));
    b.add(new THREE.BoxGeometry(len, 0.14, 0.62), this.trim, at(0, 4.16, 0.31)); // slab above the signs
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (i + 0.5) * bay, k = this.trade(), shut = rand() < 0.13, f = shut ? (rand() < 0.6 ? 2 : 7) : SIGNS[k][4], fx = (f % 4) / 4, fy = f > 3 ? 0 : 0.5, e = 0.002;
      b.add(this.cell(new THREE.PlaneGeometry(bay - 0.3, 2.78), fx + e, fy + e, fx + 0.25 - e, fy + 0.5 - e), this.frontMat, at(u, base + 0.14 + 1.39, 0.09), { cast: false });
      if (!shut && Math.abs(x) < 260 && Math.abs(z) < 230) this.outside(SIGNS[k][0], f, at, u, base + 0.14, bay);
      const sx = (k % 4) / 4, sy = 1 - (Math.floor(k / 4) + 1) / 9, proud = rr(0.3, 0.55);
      b.add(this.cell(new THREE.BoxGeometry(bay - rr(0.04, 0.3), 1.02, proud), sx + e, sy + e, sx + 0.25 - e, sy + 1 / 9 - e, true), this.signMat, at(u, 3.55 + rr(-0.03, 0.03), proud / 2 + 0.05), { cast: false });
      if (rand() < 0.3) { const a = Math.floor(rand() * 4) / 4, deep = rr(1.2, 1.7); b.add(this.cell(new THREE.BoxGeometry(bay - 0.2, 0.03, deep), a + e, e, a + 0.25 - e, 1 / 9 - e), this.signMat, at(u, 2.88, 0.45 + deep / 2, 0.26), { cast: false }); }
    }
    this.upstairs(x, z, ry, len, floors);
  }
  private ware(g: THREE.BufferGeometry, k: number, m: THREE.Matrix4, side = k) { // picture k on top (and all round), another on the sides if given
    const uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const q = n.getY(i) > 0.5 ? k : side; uv.setXY(i, (q % 4 + 0.03 + 0.94 * uv.getX(i)) / 4, 1 - (Math.floor(q / 4) + 0.97 - 0.94 * uv.getY(i)) / 4); } this.b.add(g, this.wares, m);
  }
  /** Goods and gear on the step, beside the door, so that nobody has to walk round them. */
  private outside(name: string, f: number, at: (u: number, y: number, o: number, rx?: number) => THREE.Matrix4, u: number, y: number, bay: number) {
    const box = (k: number, w: number, h: number, d: number, du: number, dy: number, o: number, side = k, rx = 0) => this.ware(new THREE.BoxGeometry(w, h, d), k, at(u + du, y + dy + h / 2, o, rx), side), s = luck() < 0.5 ? -1 : 1, e = bay / 2 - 0.85;
    if (f === 1) { for (const q of [-1, 0, 1]) for (const l of [0, 1]) box((q + 1 + l * 2) % 4, 0.66, 0.2, 0.44, q * 0.72, 0.62 - l * 0.24, 0.42 + l * 0.38, 4, 0.22); box(4, 2.2, 0.5, 0.3, 0, 0, 0.36); }
    else if (f === 3) { for (let k = 0; k < 3; k++) this.ware(new THREE.CylinderGeometry(0.3, 0.3, 0.13, 14), 14, at(u + s * e, y + 0.87 + k * 0.135, 0.6), 7); box(11, 0.7, 0.8, 0.6, s * e, 0, 0.6); for (const q of [0, 0.4]) this.ware(new THREE.CylinderGeometry(0.13, 0.17, 0.44, 8), 9, at(u - s * (e - q), y + 0.22, 0.62)); }
    else if (f === 0) { if (luck() < 0.6) { box(5, 1.15, 0.82, 0.6, s * (e - 0.1), 0, 0.6, 5); box(15, 1.0, 0.03, 0.46, s * (e - 0.1), 0.82, 0.6); } for (let k = 0; k < 2 + Math.floor(luck() * 2); k++) box(luck() < 0.5 ? 8 : 6, 0.46, 0.28, 0.34, -s * e, k * 0.285, 0.56); }
    else if (f === 5) { for (let k = 0; k < 3; k++) this.ware(new THREE.CylinderGeometry(0.17, 0.13, 0.3 + k * 0.05, 10), k % 2 ? 10 : 9, at(u + s * (e - k * 0.4), y + 0.16, 0.6)); box(name === '粮油店' ? 13 : 6, 0.6, 0.5, 0.45, -s * e, 0, 0.56); }
    else if (f === 4) { box(11, 1.3, 0.04, 0.04, s * (e - 0.2), 1.45, 0.62); for (const q of [-0.62, 0.62]) box(11, 0.04, 1.47, 0.04, s * (e - 0.2) + q, 0, 0.62); for (let k = 0; k < 7; k++) box([9, 10, 13, 15, 14, 3, 6][k], 0.05, 0.75 + (k % 3) * 0.08, 0.4, s * (e - 0.2) - 0.5 + k * 0.165, 0.62, 0.62); }
    else if (name === '卤菜' || luck() < 0.35) for (let k = 0; k < 2; k++) box(12, 0.44, 0.3, 0.34, s * e, k * 0.31, 0.56);
  }
  /** Above the shops: cages, air-conditioners and glazed balconies, set on the window grid of the painted wall (a whole number of bays of about 3.4 m on every face, 3 m storeys). */
  upstairs(x: number, z: number, ry: number, len: number, floors: number, f0 = 1) {
    const { b, M } = this, F = mat4(x, 0, z, ry), bays = Math.max(1, Math.floor(len / 3.4 + 0.5)), at = (u: number, y: number, o: number) => F.clone().multiply(mat4(u, y, o));
    const bal = rand() < 0.45 ? Math.floor(rr(2, 4)) : 0, off = Math.floor(rand() * 3), caged = rand() < 0.5 ? 0.45 : 0.1;
    for (let k = 0; k < bays; k++) {
      const u = ((k + 0.5) / bays - 0.5) * len;
      if (bal && (k + 300 + off) % bal === 0) { for (let f = 2; f < Math.min(floors, 9); f++) { const y = f * 3; b.add(new THREE.BoxGeometry(2.86, 1.0, 1.1), this.trim, at(u, y + 0.42, 0.55)); b.add(new THREE.BoxGeometry(2.74, 1.55, 1.02), this.pane, at(u, y + 1.69, 0.51)); b.add(new THREE.BoxGeometry(2.86, 0.16, 1.1), this.pvc, at(u, y + 2.54, 0.55)); for (const q of [-1.38, -0.46, 0.46, 1.38]) b.add(new THREE.BoxGeometry(0.07, 1.55, 0.06), this.pvc, at(u + q, y + 1.69, 1.03)); } if (floors > 1) this.unit(at, u, 3, 0.4); continue; }
      for (let f = f0; f < Math.min(floors, 9); f++) {
        if (rand() < caged && f < 6) { const low = f === 1; b.add(new THREE.BoxGeometry(2.3, low ? 1.4 : 1.9, 0.5), this.cageMat, at(u, f * 3 + (low ? 1.95 : 1.62), 0.25), { cast: false }); /* the lowest hang clear of the shop signs */ }
        else this.unit(at, u, f * 3, 0.32);
      }
    }
  }
  private unit(at: (u: number, y: number, o: number) => THREE.Matrix4, u: number, y: number, p: number) { if (rand() < p) this.b.add(new THREE.BoxGeometry(0.86, 0.58, 0.34), this.M.acUnit, at(u + (rand() < 0.5 ? -1.35 : 1.35), y + 1.35, 0.3), { cast: false }); }
}

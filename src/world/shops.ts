import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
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

function frontSheet(): [HTMLCanvasElement, HTMLCanvasElement] { // 4 x 2 fronts and what of them shines at night
  const { c, g } = canvas(2048, 1024), goods = ['#b8322a', '#d9a22c', '#2f6fa8', '#3a8a4c', '#e4ddcc', '#7c4a8c', '#d87a34', '#4a4a50', '#c8c4b8'];
  const room = (x: number, y: number, wall: string, floor: string) => { // a shop seen from the pavement: back wall, side walls, floor, ceiling lamps
    g.fillStyle = '#6f6a60'; g.fillRect(x, y, 512, 512); const q = (p: number[], f: string) => { g.fillStyle = f; g.beginPath(); g.moveTo(x + p[0], y + p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(x + p[i], y + p[i + 1]); g.fill(); };
    q([0, 0, 512, 0, 372, 120, 140, 120], '#8d897f'); q([0, 512, 512, 512, 372, 336, 140, 336], floor); q([0, 0, 140, 120, 140, 336, 0, 512], '#847d70'); q([512, 0, 372, 120, 372, 336, 512, 512], '#7a7468'); g.fillStyle = wall; g.fillRect(x + 140, y + 120, 232, 216);
    for (const [a, b] of [[60, 26], [100, 74], [122, 102]]) { g.fillStyle = '#fffbe8'; g.fillRect(x + 256 - a * 0.9, y + b, a * 1.8, 10 * a / 100); }
    return q;
  };
  const shelf = (x: number, y: number, w: number, h: number, rows: number, tall = 0.7) => { g.fillStyle = '#4c443a'; g.fillRect(x, y, w, h); const rh = h / rows; for (let r = 0; r < rows; r++) { for (let k = 0; k < w - 4;) { const bw = 5 + rand() * 9, bh = rh * (tall * (0.6 + rand() * 0.4)); g.fillStyle = pick(goods); g.fillRect(x + 2 + k, y + (r + 1) * rh - bh - 3, bw, bh); k += bw + 1.5; } g.fillStyle = '#d8d2c4'; g.fillRect(x, y + (r + 1) * rh - 3, w, 3); } };
  const frames = (x: number, y: number, at: number[], col: string, top = 96) => { g.fillStyle = 'rgba(18,20,22,.36)'; g.fillRect(x, y, 512, 512); g.fillStyle = col; for (const v of at) g.fillRect(x + v - 6, y, 12, 512); g.fillRect(x, y, 512, 12); g.fillRect(x, y + top, 512, 10); g.fillRect(x, y + 496, 512, 16); const s = g.createLinearGradient(x, y, x + 512, y + 512); s.addColorStop(0, 'rgba(190,210,225,.34)'); s.addColorStop(0.4, 'rgba(120,140,150,.12)'); s.addColorStop(0.55, 'rgba(200,215,225,.26)'); s.addColorStop(1, 'rgba(60,70,75,.10)'); g.fillStyle = s; g.fillRect(x, y, 512, 512); };
  const shutter = (x: number, y: number, h: number, col: string, old: number) => { g.fillStyle = col; g.fillRect(x, y, 512, h); for (let k = 0; k < h; k += 14) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y + k, 512, 4); g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(x, y + k + 10, 512, 4); } for (let k = 0; k < 40 * old; k++) { g.fillStyle = `rgba(92,60,36,${0.04 + rand() * 0.13})`; const w = 3 + rand() * 26; g.fillRect(x + rand() * 500, y + h * (0.3 + rand() * 0.6), w, 10 + rand() * 90); } g.fillStyle = '#3a3a3a'; g.fillRect(x, y + h - 10, 512, 10); for (let k = 0; k < 5 * old; k++) { g.fillStyle = pick(['#e8e4d6', '#e6d25a', '#d8e0e6']); g.fillRect(x + 40 + rand() * 420, y + h * (0.4 + rand() * 0.35), 26, 18); } };
  let X = 0, Y = 0; const cell = (i: number) => { X = (i % 4) * 512; Y = i > 3 ? 512 : 0; g.save(); g.beginPath(); g.rect(X, Y, 512, 512); g.clip(); };
  cell(0); room(X, Y, '#c8c0ac', '#a39d92'); shelf(X + 150, Y + 140, 212, 170, 4); shelf(X + 10, Y + 150, 110, 320, 5); shelf(X + 392, Y + 150, 110, 320, 5); g.fillStyle = '#b9b4a8'; g.fillRect(X + 170, Y + 330, 90, 80); frames(X, Y, [6, 128, 256, 384, 506], '#c9cbc9'); g.restore();
  cell(1); room(X, Y, '#d8d0bc', '#8c877c'); shelf(X + 150, Y + 150, 212, 110, 2); // crates of fruit on a sloping stand
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { const s = 1 + r * 0.16, w = 78 * s, x = X + 256 + (k - 3) * w, y = Y + 270 + r * 56; g.fillStyle = '#6a4c2c'; g.fillRect(x, y, w - 4, 52); const f = pick(['#c8281e', '#e89a1c', '#7aa82c', '#e8c83a', '#5a2a5c', '#d8602a']); for (let n = 0; n < 34; n++) { g.fillStyle = f; g.globalAlpha = 0.65 + rand() * 0.35; g.beginPath(); g.arc(x + 8 + rand() * (w - 20), y + 6 + rand() * 32, 6, 0, 7); g.fill(); } g.globalAlpha = 1; }
  g.fillStyle = '#d6d2c6'; g.fillRect(X, Y, 512, 34); g.restore();
  cell(2); shutter(X, Y, 512, '#9aa0a4', 0.5); g.restore();
  cell(3); room(X, Y, '#d9d2c0', '#9c8a76'); g.fillStyle = '#b22a20'; g.fillRect(X + 160, Y + 140, 192, 46); g.fillStyle = '#f0d888'; for (let k = 0; k < 6; k++) g.fillRect(X + 170 + k * 30, Y + 150, 22, 26); for (const [x, y, s] of [[180, 330, 0.7], [320, 330, 0.7], [110, 400, 1.1], [390, 400, 1.1]]) { g.fillStyle = '#80603c'; g.fillRect(X + x - 56 * s, Y + y - 24 * s, 112 * s, 14 * s); g.fillStyle = '#3c2c20'; g.fillRect(X + x - 44 * s, Y + y - 10 * s, 7 * s, 70 * s); g.fillRect(X + x + 38 * s, Y + y - 10 * s, 7 * s, 70 * s); } frames(X, Y, [6, 170, 342, 506], '#6a4a38'); g.fillStyle = 'rgba(170,40,30,.8)'; g.fillRect(X + 12, Y + 310, 152, 14); g.fillRect(X + 348, Y + 310, 152, 14); g.restore();
  cell(4); room(X, Y, '#e2dcd0', '#b4aa9a'); for (let k = 0; k < 30; k++) { g.fillStyle = pick(['#2c3440', '#8c3a44', '#c8b89c', '#4a6a7c', '#d8d4cc', '#6c5a48', '#b86a4a']); const side = k < 10 ? 150 + k * 21 : k < 20 ? 12 + (k - 10) * 11 : 388 + (k - 20) * 11; g.fillRect(X + side, Y + (k < 10 ? 170 : 190), k < 10 ? 18 : 10, (k < 10 ? 90 : 160) * (0.8 + rand() * 0.3)); } for (const x of [66, 440]) { g.fillStyle = '#d8c0a8'; g.beginPath(); g.arc(X + x, Y + 206, 13, 0, 7); g.fill(); g.fillStyle = pick(['#34507c', '#a83a3c']); g.fillRect(X + x - 24, Y + 224, 48, 100); g.fillStyle = '#2a2a30'; g.fillRect(X + x - 18, Y + 324, 36, 140); } frames(X, Y, [6, 166, 256, 346, 506], '#2c2c30', 70); g.restore();
  cell(5); room(X, Y, '#6e685c', '#6c665c'); shelf(X + 150, Y + 190, 212, 150, 3); shelf(X + 6, Y + 190, 120, 290, 4); g.fillStyle = '#3a4a5a'; g.fillRect(X + 380, Y + 350, 90, 120); g.fillStyle = '#7a5a34'; g.fillRect(X + 300, Y + 400, 80, 76); { const s = g.createLinearGradient(0, Y, 0, Y + 512); s.addColorStop(0.3, 'rgba(10,10,10,.62)'); s.addColorStop(1, 'rgba(10,10,10,.12)'); g.fillStyle = s; g.fillRect(X, Y, 512, 512); } shutter(X, Y, 180, '#8a929a', 0.4); g.restore();
  cell(6); room(X, Y, '#e6e2d8', '#a8a49a'); g.fillStyle = '#c8c2b4'; g.fillRect(X + 170, Y + 260, 172, 90); shelf(X + 156, Y + 140, 200, 90, 2); frames(X, Y, [6, 150, 256, 362, 506], '#e4e4e0'); for (const [x, f] of [[20, '#c8342a'], [376, '#2a6ab0']] as [number, string][]) { g.fillStyle = f; g.fillRect(X + x, Y + 130, 118, 190); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(X + x + 14, Y + 150, 90, 26); g.fillRect(X + x + 14, Y + 196, 60, 10); g.fillRect(X + x + 14, Y + 216, 76, 10); g.fillStyle = 'rgba(255,220,120,.8)'; g.beginPath(); g.arc(X + x + 60, Y + 272, 32, 0, 7); g.fill(); } g.restore();
  cell(7); shutter(X, Y, 512, '#6f8078', 1.6); g.restore();
  const { c: n, g: h } = canvas(1024, 512); h.drawImage(c, 0, 0, 1024, 512); h.fillStyle = '#000'; h.fillRect(512, 0, 256, 256); h.fillRect(768, 256, 256, 256); h.fillRect(256, 256, 256, 90); h.globalCompositeOperation = 'multiply'; h.fillStyle = '#ffe6c0'; h.fillRect(0, 0, 1024, 512);
  return [c, n];
}

function cageSheet() { const { c, g } = canvas(128, 128); g.clearRect(0, 0, 128, 128); g.fillStyle = '#c4c8ca'; for (let k = 0; k < 8; k++) g.fillRect(k * 16 + 5, 0, 5, 128); for (const y of [0, 42, 84, 122]) g.fillRect(0, y, 128, 6); return c; }
const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

export class StreetFronts {
  private M = bmats(); shops = 0;
  private signMat; private frontMat; private cageMat;
  private trim = std({ color: 0xb8b3a8, roughness: 0.85 }); private tile = std({ color: 0x8f8a82, roughness: 0.7 });
  private pvc = std({ color: 0xd6d8d6, roughness: 0.55, snow: 0 }); private pane = std({ color: 0x50626a, roughness: 0.18, metalness: 0.1, snow: 0 });
  constructor(private b: Batch) {
    const s = tex(signSheet()), [f, n] = frontSheet();
    this.signMat = withNightEmissive(std({ map: s, emissiveMap: s, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5, snow: 0 }), 0.75); this.signMat.name = 'shop_signs';
    this.frontMat = withNightEmissive(std({ map: tex(f), emissiveMap: tex(n), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.42, snow: 0 }), 1.15); this.frontMat.name = 'shop_fronts';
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
      const sx = (k % 4) / 4, sy = 1 - (Math.floor(k / 4) + 1) / 9, proud = rr(0.3, 0.55);
      b.add(this.cell(new THREE.BoxGeometry(bay - rr(0.04, 0.3), 1.02, proud), sx + e, sy + e, sx + 0.25 - e, sy + 1 / 9 - e, true), this.signMat, at(u, 3.55 + rr(-0.03, 0.03), proud / 2 + 0.05), { cast: false });
      if (rand() < 0.3) { const a = Math.floor(rand() * 4) / 4, deep = rr(1.2, 1.7); b.add(this.cell(new THREE.BoxGeometry(bay - 0.2, 0.03, deep), a + e, e, a + 0.25 - e, 1 / 9 - e), this.signMat, at(u, 2.88, 0.45 + deep / 2, 0.26), { cast: false }); }
    }
    this.upstairs(x, z, ry, len, floors);
  }
  /** Above the shops: cages, air-conditioners and glazed balconies, set on the window grid of the painted wall (3.3 m by 3 m, in world metres). */
  upstairs(x: number, z: number, ry: number, len: number, floors: number, f0 = 1) {
    const { b, M } = this, F = mat4(x, 0, z, ry), ax = Math.abs(Math.sin(ry)) > 0.5, c = ax ? z : x, sg = ax ? -Math.sign(Math.sin(ry)) : Math.sign(Math.cos(ry)), at = (u: number, y: number, o: number) => F.clone().multiply(mat4(u, y, o));
    const bal = rand() < 0.45 ? Math.floor(rr(2, 4)) : 0, off = Math.floor(rand() * 3), caged = rand() < 0.5 ? 0.45 : 0.1;
    for (let k = Math.ceil((c - len / 2 + 1.5) / 3.3 - 0.5); (k + 0.5) * 3.3 < c + len / 2 - 1.5; k++) {
      const u = ((k + 0.5) * 3.3 - c) * sg;
      if (bal && (k + 300 + off) % bal === 0) { for (let f = 2; f < Math.min(floors, 9); f++) { const y = f * 3; b.add(new THREE.BoxGeometry(2.86, 1.0, 1.1), this.trim, at(u, y + 0.42, 0.55)); b.add(new THREE.BoxGeometry(2.74, 1.55, 1.02), this.pane, at(u, y + 1.69, 0.51)); b.add(new THREE.BoxGeometry(2.86, 0.16, 1.1), this.pvc, at(u, y + 2.54, 0.55)); for (const q of [-1.38, -0.46, 0.46, 1.38]) b.add(new THREE.BoxGeometry(0.07, 1.55, 0.06), this.pvc, at(u + q, y + 1.69, 1.03)); } if (floors > 1) this.unit(at, u, 3, 0.4); continue; }
      for (let f = f0; f < Math.min(floors, 9); f++) {
        if (rand() < caged && f < 6) { const low = f === 1; b.add(new THREE.BoxGeometry(2.3, low ? 1.4 : 1.9, 0.5), this.cageMat, at(u, f * 3 + (low ? 1.95 : 1.62), 0.25), { cast: false }); /* the lowest hang clear of the shop signs */ }
        else this.unit(at, u, f * 3, 0.32);
      }
    }
  }
  private unit(at: (u: number, y: number, o: number) => THREE.Matrix4, u: number, y: number, p: number) { if (rand() < p) this.b.add(new THREE.BoxGeometry(0.86, 0.58, 0.34), this.M.acUnit, at(u + (rand() < 0.5 ? -1.35 : 1.35), y + 1.35, 0.3), { cast: false }); }
}

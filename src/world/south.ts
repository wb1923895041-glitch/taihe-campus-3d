import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std } from '../core/materials';
import { canvas, textTexture, toTex, KAI } from '../core/textures';
import { bmats, building, BuildingSpec, sheetRoof, STYLES, wallMat } from './buildings';
import { ROTUNDA, bent } from './annex';
import { rotundaWalls, stairTower } from './annexout';
import { pictured } from './fittings';
import { wx, wz } from './layout';

/* South strip, from the 2021 drone shot looking north across it to the lake. Widths agree with the satellite tile (the steps of the
   rotunda are 16 m across there), heights are counted in storeys of 3.3 m. What the shot does not show is the north side. */
const bannerMats = new Map<string, THREE.Material>();
export function banner(text: string, vertical: boolean, bg = '#c4180f', color = '#ffe9a8') {
  const key = text + color; let m = bannerMats.get(key);
  if (!m) {
    const tex = textTexture(text, vertical ? { w: 160, h: 1400, bg, color, vertical: true, font: KAI } : { w: 1600, h: 140, bg, color, font: KAI });
    m = std({ map: tex, roughness: 0.75, side: THREE.DoubleSide, snow: 0 }); bannerMats.set(key, m);
  }
  return m;
}
/** the board between the two lower storeys: a row of cards on red. The people on it are left as plain figures on purpose. */
function honours() {
  const { c, g } = canvas(1560, 128); g.fillStyle = '#b5170f'; g.fillRect(0, 0, 1560, 128);
  for (let i = 0; i < 13; i++) { const x = 12 + i * 113; g.fillStyle = '#efe9dc'; g.fillRect(x, 10, 101, 108); g.fillStyle = '#d9dee2'; g.fillRect(x + 24, 17, 53, 54); g.fillStyle = '#4d545c'; g.beginPath(); g.arc(x + 50.5, 38, 11, 0, 7); g.fill(); g.beginPath(); g.ellipse(x + 50.5, 71, 21, 20, 0, Math.PI, 0); g.fill(); g.fillStyle = '#a99f92'; g.fillRect(x + 22, 82, 57, 5); g.fillRect(x + 14, 94, 73, 4); g.fillRect(x + 14, 104, 60, 4); }
  g.fillStyle = '#f0b92c'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(1512, 26 + i * 38, 15, 0, 7); g.fill(); }
  return std({ map: toTex(c, { wrap: false }), roughness: 0.6, snow: 0 });
}
/** the two large boards before the west part: a view of the campus, and a sheet of text that cannot be read in the shot */
function boards() {
  const frame = (g: CanvasRenderingContext2D) => { g.strokeStyle = '#a3201b'; g.lineWidth = 16; g.strokeRect(8, 8, 1008, 424); };
  const a = canvas(1024, 440), b = canvas(1024, 440); let g = a.g; const sky = g.createLinearGradient(0, 0, 0, 250); sky.addColorStop(0, '#7fa9cf'); sky.addColorStop(1, '#dfe8ee'); g.fillStyle = sky; g.fillRect(0, 0, 1024, 440);
  for (let i = 0; i < 17; i++) { const h = 50 + (i * 53 % 90), x = 20 + i * 60; g.fillStyle = ['#8f9aa6', '#a9b2ba', '#76828f'][i % 3]; g.fillRect(x, 250 - h, 46, h); g.fillStyle = '#5b6672'; for (let y = 258 - h; y < 244; y += 14) g.fillRect(x + 6, y, 34, 5); }
  g.fillStyle = '#4d6b45'; g.fillRect(0, 246, 1024, 50); g.fillStyle = '#6f97ab'; g.fillRect(0, 292, 1024, 148); g.fillStyle = '#d9dcd8'; g.beginPath(); g.ellipse(560, 330, 260, 36, 0, Math.PI, 0); g.fill(); g.fillStyle = '#6f97ab'; for (const x of [440, 560, 680]) { g.beginPath(); g.ellipse(x, 332, 44, 20, 0, Math.PI, 0); g.fill(); } g.fillStyle = '#b9302a'; g.fillRect(70, 196, 210, 74); g.fillStyle = '#c87a2a'; g.beginPath(); g.moveTo(46, 200); g.lineTo(96, 150); g.lineTo(254, 150); g.lineTo(304, 200); g.fill(); frame(g);
  g = b.g; g.fillStyle = '#eee9e2'; g.fillRect(0, 0, 1024, 440); g.fillStyle = '#b02a22'; for (let i = 0; i < 18; i++) g.fillRect(110 + i * 45, 50, 34, 30); g.fillStyle = '#9c9791'; for (const x of [90, 540]) for (let i = 0; i < 9; i++) g.fillRect(x, 128 + i * 31, i % 4 === 3 ? 250 : 390, 7); frame(g);
  return [a, b].map(q => std({ map: toTex(q.c, { wrap: false }), roughness: 0.5, snow: 0 }));
}

const R = (sx0: number, sy0: number, sx1: number, sy1: number, rest: Omit<BuildingSpec, 'x' | 'z' | 'w' | 'd'>): BuildingSpec => ({ x: wx((sx0 + sx1) / 2), z: wz((sy0 + sy1) / 2), w: sx1 - sx0, d: sy1 - sy0, ...rest });

export function southStrip(b: Batch) {
  const M = bmats(), fh = STYLES.strip.floor, tile = { uv: 'box', uvScale: 6 } as const, white = wallMat('strip'), pane = std({ color: 0x24405f, roughness: 0.12, metalness: 0.35, envMapIntensity: 0.9, snow: 0 });
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: THREE.Material = white, o: object = tile) => b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), o);
  const sheet = (x: number, y: number, z: number, w: number, h: number, m: THREE.Material, ry = 0) => { b.add(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.04), M.darkRail, mat4(x, y, z - 0.03, ry), { cast: false }); b.add(new THREE.PlaneGeometry(w, h), m, mat4(x, y, z, ry), { cast: false }); };
  /** glass over the piers of the top storey: one band from end to end there */
  const joinPanes = (xs: number[], z: number, f: number) => { for (const x of xs) { const y = f * fh + fh * STYLES.strip.sill, h = fh * STYLES.strip.winH; box(x - 0.2, y + 0.03, z, x + 0.2, y + h - 0.03, z + 0.03, pane, { cast: false }); for (const k of [0.02, 0.72, 0.98]) box(x - 0.2, y + k * h - 0.03, z + 0.01, x + 0.2, y + k * h + 0.03, z + 0.05, M.rail, { cast: false }); box(x - 0.025, y, z + 0.01, x + 0.025, y + h, z + 0.05, M.rail, { cast: false }); } };
  const pier = (s: BuildingSpec, i: number) => { const len = s.w - 0.6, n = Math.round(len / STYLES.strip.bay); return s.x - len / 2 + i * len / n; };
  const cards = honours(), D = ROTUNDA.drum;

  /* west: four storeys, a light one set back on the roof under the rusted sheet */
  {
    const s = R(131, 379, 149, 392, { name: '南排楼（西）', floors: 4, style: 'strip', roof: 'own', blank: { side: 's', from: 4 }, id: 'southA', use: 'office', rooms: 's', doors: [{ side: 'n', i: 2 }] }); building(b, s);
    const x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, z1 = s.z + s.d / 2, z0 = s.z - s.d / 2, y = 4 * fh + 0.5, w = z1 - 1.35, top = y + 3.05, trim = { cast: false };
    box(x0, y, z0, x1, y + 0.04, z1, M.roofPale, { uv: 'box', uvScale: 4 }); box(x0 - 0.2, y, z1 - 0.05, x1, y + 0.55, z1 + 0.2);
    for (const k of [0.28, 0.6]) b.add(new THREE.CylinderGeometry(0.022, 0.022, s.w, 6).rotateZ(Math.PI / 2), M.steel, mat4(s.x, y + 0.55 + k, z1 + 0.08), trim);
    for (let x = x0 + 0.1; x < x1; x += 1.45) b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), M.steel, mat4(x, y + 0.85, z1 + 0.08), trim);
    const wall = std({ color: 0xdedfdc, roughness: 0.75 }); box(x0 + 0.15, y, z0 + 0.15, x1 - 0.1, top, w, wall, { uv: 'box', uvScale: 6 });
    for (const k of [0.34, 0.86]) { const x = x0 + s.w * k; box(x - 1.35, y + 0.95, w, x + 1.35, y + 2.45, w + 0.05, M.tileWhite, trim); for (let i = 0; i < 3; i++) for (const [a, c] of [[1.02, 1.88], [1.95, 2.38]]) box(x - 1.28 + i * 0.87, y + a, w + 0.03, x - 0.46 + i * 0.87, y + c, w + 0.065, pane, trim); }
    for (const [k, h] of [[0.6, 1.05], [0.14, 0.55]]) { const x = x0 + s.w * k; box(x - h - 0.06, y, w, x + h + 0.06, y + 2.5, w + 0.03, M.pipe, trim); box(x - h, y + 0.04, w, x + h, y + 2.43, w + 0.06, wall, trim); if (h > 1) box(x - 0.015, y + 0.04, w + 0.05, x + 0.015, y + 2.43, w + 0.065, M.darkRail, trim); }
    sheetRoof(b, M.rustRoof, s.x, top, (z0 + w) / 2 + 0.1, s.w + 0.7, w - z0 + 1.1, 1.35, false, 'gable');
    joinPanes([1, 2, 3].map(i => pier(s, i)), z1 + 0.005, 3);
    const mid = (pier(s, 0) + pier(s, 4)) / 2, L = 13.2; sheet(mid, 6.77, z1 + 0.2, 12.4, 1.2, banner('树凌云志卧薪尝胆决战高考', false, '#c4180f', '#fff6e6')); sheet(mid, 3.47, z1 + 0.2, L, 1.1, cards);
    boards().forEach((m, i) => sheet(mid + (i - 0.5) * 6.3, 1.72, z1 + 0.42, 6.1, 2.35, m)); for (const k of [-6.2, 0, 6.2]) box(mid + k - 0.05, 0, z1 + 0.3, mid + k + 0.05, 0.6, z1 + 0.38, M.steel, trim);
    pictured.push({ x: s.x, z: s.z + 0.2, w: s.w + 1, h: 18.6, d: s.d + 1.6 });
  }
  /* middle: four storeys behind a parapet, blue sheet almost flat on top, the glazed rotunda at its west end and a white panel with a round window at the east one */
  {
    const s = R(149, 381, 177, 394, { name: '南排楼（中）', floors: 4, style: 'strip', roof: 'own', blank: { side: 's', from: 7 }, id: 'southM', rooms: 's', doors: [{ side: 'n', i: 4 }], ways: [{ side: 's', i: 1, w: 1.918 }], halls: [{ side: 's', k: -8.56 }], grade: '高一' }); building(b, s);
    const H = 4 * fh, y = H + 0.5, x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, z0 = s.z - s.d / 2, fz = s.z + s.d / 2, cx = ROTUNDA.x, trim = { cast: false }, top = ROTUNDA.top;
    rotundaWalls(b);
    // the rotunda reaches past the end of the house: the corner behind it is closed up to the west part
    for (const [r, a, c] of [[ROTUNDA.low, 0, 3.15], [ROTUNDA.R, 3.15, ROTUNDA.brow], [D, ROTUNDA.brow, top]]) box(cx - r, a, wz(392), x0 + 0.02, c, fz + 0.02);
    // parapet, blue sheet
    const px = -39.9; box(cx + D - 0.15, y, fz - 0.1, px + 0.1, y + 0.62, fz + 0.16); box(x0, y, z0 - 0.15, x1 + 0.1, y + 0.75, z0 + 0.1); box(x1 - 0.15, y, z0, x1 + 0.1, y + 0.75, fz - 0.3); box(x0, y, z0, x0 + 0.25, y + 0.75, fz);
    const d = s.d + 0.1, L = s.w + 0.5, tilt = Math.atan2(0.3, d), P = mat4(s.x, top - 0.08, s.z - 0.1, 0, 1, 1, 1, tilt); b.add(new THREE.BoxGeometry(L, 0.07, d), M.blueRoof, P); for (let k = -L / 2 + 0.2; k < L / 2; k += 0.76) b.add(new THREE.BoxGeometry(0.06, 0.05, d), M.blueRoof, P.clone().multiply(mat4(k, 0.05)), trim);
    box(x0 + 0.3, y, fz - 0.75, px, top - 0.3, fz - 0.65, M.darkRail, trim); // the shadow gap under its edge
    b.add(new THREE.CylinderGeometry(D + 0.1, D + 0.1, 0.1, 56, 1, false, -Math.PI / 2, Math.PI), M.blueRoof, mat4(cx, top + 0.02, fz)); box(cx - D - 0.1, top - 0.03, wz(392) - 0.2, cx + D + 0.1, top + 0.07, fz, M.blueRoof, {});
    for (let k = -D + 0.3; k < D; k += 0.76) { const l = Math.sqrt(D * D - k * k); box(cx + k - 0.03, top + 0.06, fz - 0.3, cx + k + 0.03, top + 0.11, fz + l, M.blueRoof, trim); }
    box(-63.4, top - 0.1, z0 + 0.3, -58.2, top + 1.15, z0 + 2.7); box(-63.6, top + 1.15, z0 + 0.15, -58, top + 1.33, z0 + 2.9, M.roofMembrane, { uv: 'box', uvScale: 4 }); // stair head
    // platform and steps; the way in under the upper storeys is dark
    [[8.2, 0.15], [7.8, 0.3], [7.4, 0.45]].forEach(([r, h]) => b.add(new THREE.CylinderGeometry(r, r, 0.15, 56, 1, false, -Math.PI / 2, Math.PI), M.granite, mat4(cx, h - 0.075, fz), { uv: 'box', uvScale: 2.4 }));
    b.add(bent(ROTUNDA.R - 0.05, ROTUNDA.R + 0.1, -0.455, 0.455, 2.78, 3.62), std({ color: 0x55504f, roughness: 0.6 }), mat4(cx, 0, fz));
    joinPanes([4, 5, 6].map(i => pier(s, i)), fz + 0.005, 3);
    const mid = (pier(s, 3) + pier(s, 7)) / 2; sheet(mid, 6.77, fz + 0.2, 12.9, 1.2, banner('蓄建瓴势秣马厉兵折桂蟾宫', false, '#c4180f', '#fff6e6')); sheet(mid, 3.47, fz + 0.2, 13.2, 1.1, cards);
    sheet(-40.85, 5.35, fz + 0.2, 1.6, 6.4, banner('决胜高考是我不懈的追求', true, '#c4180f', '#fff6e6'));
    // white panel standing out over an open corner, on one pillar
    const q0 = px, q1 = -36.15, f0 = fz + 0.05, f1 = fz + 0.75, r = 0.78, mx = (q0 + q1) / 2 - 0.1, my = 10.45, g = new THREE.Shape(); g.moveTo(q0, 8.3); g.lineTo(q1, 8.3); g.lineTo(q1, top + 0.1); g.lineTo(q0 - 2.2, top + 0.1); g.quadraticCurveTo(q0 - 2.5, top - 0.55, q0 - 3.4, top - 0.6); g.lineTo(q0 - 3.4, 12.2); g.lineTo(q0, 12.2); g.closePath();
    const o = new THREE.Path(); o.absarc(mx, my, r, 0, Math.PI * 2, true); g.holes.push(o); b.add(new THREE.ExtrudeGeometry(g, { depth: f1 - f0, bevelEnabled: false, curveSegments: 28 }), white, mat4(0, 0, f0), tile);
    b.add(new THREE.CircleGeometry(r + 0.02, 32), pane, mat4(mx, my, f1 - 0.2), trim); b.add(new THREE.TorusGeometry(r, 0.05, 8, 40), M.rail, mat4(mx, my, f1 - 0.12), trim); for (const t of [0, Math.PI / 2]) b.add(new THREE.BoxGeometry(2 * r, 0.06, 0.06).rotateZ(t), M.rail, mat4(mx, my, f1 - 0.15), trim);
    box(-38.55, 0, fz + 0.05, -37.95, 8.3, fz + 0.7); box(x1, 8.3, fz - 4.2, q1, top, fz + 0.1);
    for (let f = 1; f < 3; f++) { box(x1, f * fh - 0.2, fz - 4.2, q1, f * fh, fz - 0.3); for (const h of [0.35, 0.7, 1.05]) b.add(new THREE.CylinderGeometry(0.022, 0.022, q1 - x1, 6).rotateZ(Math.PI / 2), M.rail, mat4((x1 + q1) / 2, f * fh + h, fz - 0.4), trim); }
    pictured.push({ x: s.x + 0.6, z: s.z + 0.4, w: s.w + 2.6, h: 16.4, d: s.d + 1.8 });
  }
  /* east: five storeys, slogans from the top windows down to the first floor, the open stair tower */
  {
    const s = R(179, 384, 207, 397, { name: '南排楼（东）', floors: 5, style: 'strip', plain: true, id: 'southE', rooms: 's', doors: [{ side: 'n', i: 4 }], ways: [{ side: 's', i: 4, w: 1.918 }], halls: [{ side: 's', k: 1.71 }], grade: '高一' }); building(b, s);
    const H = 5 * fh, fz = s.z + s.d / 2;
    ['誓圆人生梦想一载奋斗再创太中辉煌', '力向名校进军百炼成钢唱出青春无悔', '珍惜时间只争朝夕令成功迎面而来', '坚定信念不畏险阻为梦想全力以赴'].forEach((t, i) => sheet(pier(s, [1, 2, 6, 7][i]), 10.15, fz + 0.24, 1.35, 13.1, banner(t, true, '#c4180f', '#fff6e6')));
    stairTower(b, [0.612, 1, 2, 3, 4].map((v, f) => f ? f * fh + 0.03 : v), H); // same floors as in plan.ts
    for (const k of [-1.3, 1.9]) { const x = -20.32 + k, z = s.z + 1.6; b.add(new THREE.CylinderGeometry(0.95, 0.95, 2.3, 28), M.tank, mat4(x, H + 1.95, z)); for (const h of [-0.7, 0, 0.7]) b.add(new THREE.TorusGeometry(0.96, 0.025, 6, 28).rotateX(Math.PI / 2), M.steel, mat4(x, H + 1.95 + h, z), { cast: false }); b.add(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 16), M.darkRail, mat4(x, H + 3.18, z), { cast: false }); box(x - 0.8, H + 0.55, z - 0.8, x + 0.8, H + 0.8, z + 0.8, M.concrete, {}); }
    pictured.push({ x: s.x, z: fz + 0.4, w: s.w + 0.6, h: 18.4, d: 1.4 });
  }
}

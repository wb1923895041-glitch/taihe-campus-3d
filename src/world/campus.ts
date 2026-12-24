import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { T, textTexture, KAI } from '../core/textures';
import { building, BuildingSpec, bmats, PORT, wallMat, framed, STYLES, Frame } from './buildings';
import { roomMat } from './rooms';
import { CORRIDOR } from './lake';
import { eastGate, huaxilou } from './classical';
import { wx, wz, NEW_BLOCK } from './layout';
import { KEJI_LOW } from './teaching';
import { curtainGlass } from './teachmats';
import { pictured, raised } from './fittings';

/* Every campus building at its surveyed position (see layout.ts / research/README.md). */

type Rect = [number, number, number, number];
/** Building spec from a survey-coordinate rectangle. */
const R = (sx0: number, sy0: number, sx1: number, sy1: number, rest: Omit<BuildingSpec, 'x' | 'z' | 'w' | 'd'>): BuildingSpec =>
  ({ x: wx((sx0 + sx1) / 2), z: wz((sy0 + sy1) / 2), w: sx1 - sx0, d: sy1 - sy0, ...rest });

export const BUILDINGS: BuildingSpec[] = [
  // flanking the new west gate
  R(49, 265, 75, 315, { name: '食堂', floors: 4, style: 'mess', plain: true, capped: true, blank: { side: 'w', from: 11, last: 2 }, id: 'westN', rooms: 'w', doors: [{ side: 'e', i: 7 }], grade: '高一' }),
  R(47, 372, 116, 386, { name: '西侧楼（南）', floors: 5, style: 'blueGrey', id: 'westS', rooms: 's', doors: [{ side: 'n', i: 9 }], grade: '高一' }),
  // low red-trimmed range on the way from the west gate to 综合楼
  R(116, 257, 150, 267, { name: '北侧矮楼', floors: 2, style: 'white', plain: true, id: 'annex', use: 'office', rooms: 'n', doors: [{ side: 's', i: 5 }] }),
  // 科技楼: a ring of blocks round a narrow light well; west middle section is white
  R(225, 270, 254, 287, { name: '科技楼（北）', floors: 5, style: 'domeGrey', id: 'kejiN', use: 'lab', rooms: 'n', doors: [{ side: 'n', i: 4 }] }),
  R(223, 287, 237, 315, { name: '科技楼（西）', floors: 5, style: 'dWhite', plain: true, id: 'kejiW', use: 'lab', rooms: 'w', doors: [{ side: 'w', i: 4 }] }),
  R(224, 315, 250, 325, { name: '科技楼（南）', floors: 5, style: 'domeGrey', plain: true, id: 'kejiS', use: 'office', rooms: 'n', doors: [{ side: 's', i: 4 }], steps: false }),
  // 教学楼北翼: six storeys, open corridors toward the court; it runs on east behind the main block
  R(328, 267, 396, 282, { name: '教学楼 A 楼北楼', floors: 6, style: 'tGrey', id: 'jxNE', rooms: 'n', doors: [{ side: 's', i: 8 }], grade: '高二' }),
  // east part of the main building round the inner court
  R(339, 309, 378, 322, { name: '教学楼 A 楼南楼', floors: 6, style: 'tGrey', id: 'jxSE', rooms: 's', doors: [{ side: 'n', i: 5 }], grade: '高二' }),
  R(376, 285, 397, 305, { name: '报告厅', floors: 5, style: 'tGrey', roof: 'green', id: 'jxE', rooms: 'e', doors: [{ side: 'w', i: 2 }], grade: '高二' }),
  R(378, 305, 396, 321, { name: '东侧楼', floors: 4, style: 'grey', id: 'east', use: 'office', rooms: 's', doors: [{ side: 's', i: 2 }] }),
  // south strip, west end (rusted corrugated roof) and the L-shaped wing in front of it
  R(131, 379, 149, 392, { name: '南排楼（西）', floors: 4, style: 'white', roof: 'rust', pitch: 'gable', id: 'southA', use: 'office', rooms: 's', doors: [{ side: 'n', i: 2 }] }),
  R(120, 377, 131, 406, { name: '南排楼（侧翼）', floors: 3, style: 'white', roof: 'blue', id: 'southB', use: 'office', rooms: 'e', doors: [{ side: 'w', i: 4 }] }),
  // long low shed on the south yard
  R(166, 414, 206, 424, { name: '南院平房', floors: 1, style: 'old', roof: 'blue', id: 'shed', use: 'shed', rooms: 's', doors: [{ side: 'n', i: 6 }] }),
  // staff housing in the south-west corner
  R(50, 392, 112, 400, { name: '教职工楼', floors: 4, style: 'old', id: 'staff', use: 'dorm', rooms: 's', doors: [{ side: 'n', i: 9 }] }),
];

/** Glass without bays (bands, doors): rooms are laid out by position. */
/** curved glazing: `rooms` along the arc, the pane covering v0..v1 of a storey */
const roundGlass = (g: THREE.BufferGeometry, rooms: number, storey: number, v0: number, v1: number) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * rooms, storey + v0 + (v1 - v0) * u.getY(i)); return g; };
/** white frames in front of curved glazing */
function arcFrames(b: any, x: number, y: number, z: number, rad: number, h: number, gap: number, n: number) {
  const M = bmats(), { sx0, sy0, sx1, sy1 } = ZONGHE, wall = wallMat('zhGrey');
  for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + gap + (Math.PI - 2 * gap) * i / n; b.add(new THREE.BoxGeometry(0.07, h, 0.09), M.tileWhite, mat4(x + Math.sin(t) * (rad + 0.03), y, z + Math.cos(t) * (rad + 0.03), t), { cast: false }); }
  for (const k of [-0.5, 0.16, 0.5]) b.add(new THREE.CylinderGeometry(rad + 0.06, rad + 0.06, 0.07, 36, 1, true, -Math.PI / 2 + gap, Math.PI - 2 * gap), M.tileWhite, mat4(x, y + k * h, z), { cast: false });
}
const arcMat = (kind: 'office' | 'class', width: number, storey: number) => roomMat({ kind, from: 'uv', width, storey, bays: 4, share: 0.94, curtains: false, tint: 0x9fd4f4, round: true });
const openGlass = (kind: 'office' | 'class', storey: number, tint = 0xffffff) => roomMat({ kind, from: 'world', width: 9.6, storey, curtains: false, tint, keep: true });
/** panes beside a front door: the hall behind is real now, so nothing is painted on them */
const lobbyGlass = () => curtainGlass('plaza', 0x8fa6ad);
/** New teaching complex: two U-blocks closing into a 回 plan, in a frame rotated with the street. */
const NB: Frame = { x: wx(NEW_BLOCK.sx), z: wz(NEW_BLOCK.sy), ry: NEW_BLOCK.ry };
/** middle lines of the wings' corridors (north, south), where they open to the bridges */
const PORTS = [-20.95, 22.3];
const L = (x0: number, z0: number, x1: number, z1: number, id: string, rooms: 'n' | 's' | 'e' | 'w', door: 'n' | 's' | 'e' | 'w', i: number, grade: string): BuildingSpec =>
  ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, floors: 5, style: 'neo', pilasters: true, attic: true, blind: x1 === -4 ? ['e'] : x0 === 6 ? ['w'] : [], ports: x1 === -4 ? [{ side: 'e', at: PORTS[z0 < 0 ? 0 : 1] }] : x0 === 6 ? [{ side: 'w', at: PORTS[z0 < 0 ? 0 : 1] }] : [], parapet: undefined, name: '新教学楼', id, rooms, doors: [{ side: door, i }], grade });
export const NEW_WINGS: BuildingSpec[] = [
  L(-62, -31, -4, -18, 'new1', 'n', 's', 11, '高三'), L(-62, -18, -46, 17, 'new2', 'w', 'e', 5, '高三'), L(-62, 17, -4, 31, 'new3', 's', 'n', 4, '高三'),
  L(6, -31, 62, -18, 'new4', 'n', 's', 4, '高二'), L(46, -18, 62, 17, 'new5', 'e', 'w', 5, '高二'), L(6, 17, 62, 31, 'new6', 's', 'n', 10, '高二'),
];

/** the bridges between the two U-blocks, in the same frame: x0, x1, depth, middle lines */
const LINK = { x0: -4, x1: 6, d: 9, zs: [-23.5, 23.5] };
{ // where the wings and bridges stand against one another
  const all = [...NEW_WINGS.map(s => [s.x - s.w / 2, s.z - s.d / 2, s.x + s.w / 2, s.z + s.d / 2]), ...LINK.zs.map(z => [LINK.x0, z - LINK.d / 2, LINK.x1, z + LINK.d / 2])];
  NEW_WINGS.forEach((s, i) => {
    const [x0, z0, x1, z1] = all[i], near = (a: number, c: number) => Math.abs(a - c) < 0.05; s.joined = [];
    all.forEach((r, j) => {
      if (j === i) return; const a = Math.max(x0, r[0]), c = Math.min(x1, r[2]), e = Math.max(z0, r[1]), g = Math.min(z1, r[3]);
      if (c > a + 0.1) { if (near(r[3], z0)) s.joined!.push(['n', a, c]); if (near(r[1], z1)) s.joined!.push(['s', a, c]); }
      if (g > e + 0.1) { if (near(r[2], x0)) s.joined!.push(['w', e, g]); if (near(r[0], x1)) s.joined!.push(['e', e, g]); }
    });
  });
}

const PORTAL = { sx0: 328, sx1: 340, sy0: 283.4, sy1: 322, open0: 290.5, open1: 304.5 };
const SOUTH_HALL = { sx0: 274, sy0: 312, sx1: 328, sy1: 324.5 };
const ZONGHE = { sx0: 172, sy0: 241, sx1: 218, sy1: 260 };
const EAST_GATE = { sx: 389, sy: 256 };
const FOUNTAIN = { sx: 206, sy: 303 };

export function footprints(): Rect[] {
  const r: Rect[] = BUILDINGS.map(b => [b.x - b.w / 2 - 3, b.z - b.d / 2 - 3, b.x + b.w / 2 + 3, b.z + b.d / 2 + 3]);
  r.push([wx(247), wz(264), wx(331), wz(328)]); // teaching court (teaching.ts)
  const sv = (sx0: number, sy0: number, sx1: number, sy1: number): Rect => [wx(sx0), wz(sy0), wx(sx1), wz(sy1)];
  r.push(
    sv(222, 350, 364, 436),   // new block (conservative AABB)
    sv(PORTAL.sx0 - 3, PORTAL.sy0, PORTAL.sx1 + 2, PORTAL.sy1),
    sv(SOUTH_HALL.sx0 - 2, SOUTH_HALL.sy0 - 2, SOUTH_HALL.sx1, SOUTH_HALL.sy1 + 3),
    sv(148, 378, 210, 400),   // south strip
    sv(130, 392, 212, 414),   // south yard
    sv(152, 240, 222, 271),   // 综合楼 and its forecourt
    sv(268, 244, 323, 262),   // 花戏楼
    sv(222, 256, 400, 267),   // north lane
    sv(376, 240, 404, 270),   // east gate
    sv(24, 310, 84, 363),     // west gate, forecourt & entrance terrace
    sv(FOUNTAIN.sx - 16, FOUNTAIN.sy - 16, FOUNTAIN.sx + 16, FOUNTAIN.sy + 16),
    sv(200, 270, 208, 290), sv(204, 316, 212, 330), sv(158, 312, 192, 321), // park paths
    sv(104, 315, 162, 325),   // bridge
    sv(126, 287, 146, 303),   // hexagonal pavilion + walkway
    sv(-10, -400, 32, 800),   // 国泰路
    sv(202, 326, 372, 352),   // assembly plaza
    sv(254, 267, 340, 325),   // courtyard and the lane by 科技楼
    sv(56, 364, 214, 377),    // south road
    sv(278, 4, 402, 156),     // sports ground
  );
  // curved drive on the north side of the west garden and the corridor on the lake's south-east bank
  for (const [x, y] of [[84, 312], [86, 304], [90, 295], [95, 287], [101, 280], [110, 274], [120, 273], [130, 273], [140, 273], [148, 272]]) r.push(sv(x - 5, y - 4, x + 5, y + 4));
  for (let i = 0; i + 1 < CORRIDOR.length; i++) for (const t of [0, 0.5, 1]) { const x = CORRIDOR[i][0] + (CORRIDOR[i + 1][0] - CORRIDOR[i][0]) * t, y = CORRIDOR[i][1] + (CORRIDOR[i + 1][1] - CORRIDOR[i][1]) * t; r.push(sv(x - 3.5, y - 3.5, x + 3.5, y + 3.5)); }
  return r;
}

export function buildCampus(root: THREE.Group) {
  const b = new Batch();
  for (const s of BUILDINGS) building(b, s);
  for (const s of NEW_WINGS) building(b, s, NB);
  newConnectors(b);
  newCourtyards(b);
  canteen(b);
  zonghe(b);
  keji(b);
  southStrip(b);
  annex(b);
  eastGate(b, { x: wx(EAST_GATE.sx), z: wz(EAST_GATE.sy), ry: Math.PI / 2 });
  huaxilou(b, { x: wx(299), z: wz(253) });
  flag(root, b);
  root.add(b.build('campus'));
}

/* 食堂: what its facade grid does not give, after the 2026 footage and the satellite view: the south end of the street face and the roof. */
function canteen(b: Batch) {
  const M = bmats(), s = BUILDINGS.find(q => q.id === 'westN')!, st = STYLES.mess, wall = wallMat('mess'), fh = st.floor, H = s.floors * fh, x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, z0 = s.z - s.d / 2, z1 = s.z + s.d / 2, box = { uv: 'box', uvScale: 6 } as const;
  // two tall slits over the third storey, small lights beside them and a pair of low strips on the second
  const pane = (off: number, y: number, w: number, h: number) => { b.add(new THREE.BoxGeometry(0.05, h, w), M.darkGlass, mat4(x0 - 0.01, y, z1 - off), { cast: false }); for (const e of [-1, 1]) { b.add(new THREE.BoxGeometry(0.09, h + 0.1, 0.05), M.darkRail, mat4(x0 - 0.02, y, z1 - off + e * w / 2), { cast: false }); b.add(new THREE.BoxGeometry(0.09, 0.05, w), M.darkRail, mat4(x0 - 0.02, y + e * h / 2, z1 - off), { cast: false }); } };
  for (const o of [9.6, 4.6]) pane(o, 2.7 * fh, 0.95, 4.6);
  for (const o of [10, 7.7, 5, 3.4]) pane(o, 3.62 * fh, 1, 0.9);
  pane(7.6, 3.2 * fh, 0.95, 0.8); pane(2.4, 2.3 * fh, 1, 0.8);
  for (const y of [1.4, 1.62]) pane(7, y * fh, 3, 0.42);
  // pale screed laid in fields, two stair towers on the east side, slatted grilles in the south-west corner
  const top = H + 0.5, y = top + 0.12, slab = std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xe6e2d6, roughness: 0.92 });
  b.add(new THREE.BoxGeometry(s.w - 0.3, 0.1, s.d - 0.3), slab, mat4(s.x, y, s.z), { uv: 'box', uvScale: 5 });
  b.add(new THREE.BoxGeometry(0.22, 0.02, s.d - 0.4), M.roofMembrane, mat4(s.x - 1, y + 0.055, s.z));
  for (let z = z0 + 9; z < z1 - 2; z += 8.2) b.add(new THREE.BoxGeometry(s.w - 0.4, 0.02, 0.14), M.roofMembrane, mat4(s.x, y + 0.055, z));
  for (const zc of [z0 + 4.2, z1 - 4.2]) {
    const xc = x1 - 4.1, h = 3.6, inn = zc < s.z ? 1 : -1;
    b.add(new THREE.BoxGeometry(8.2, h, 8.2), wall, mat4(xc, top + h / 2, zc), box);
    b.add(new THREE.BoxGeometry(8, h - 0.1, 8), slab, mat4(xc, top + h / 2, zc)); // inside the walls: the painted walls cast no shadow of their own
    b.add(new THREE.BoxGeometry(7.7, 0.06, 7.7), slab, mat4(xc, top + h + 0.03, zc), { uv: 'box', uvScale: 5 });
    for (const e of [-1, 1]) { b.add(new THREE.BoxGeometry(8.4, 0.4, 0.2), wall, mat4(xc, top + h + 0.2, zc + e * 4.1), box); b.add(new THREE.BoxGeometry(0.2, 0.4, 8.4), wall, mat4(xc + e * 4.1, top + h + 0.2, zc), box); }
    b.add(new THREE.BoxGeometry(0.08, 2.1, 1), M.darkRail, mat4(xc - 4.12, top + 1.25, zc + 1.6 * inn), { cast: false });
    b.add(new THREE.BoxGeometry(0.08, 1.3, 1.5), M.darkGlass, mat4(xc - 4.12, top + 1.75, zc - 1.6 * inn), { cast: false });
  }
  for (const [gx, gz, gw, gd] of [[x0 + 4, z1 - 4.4, 6.6, 7.4], [x0 + 9.2, z1 - 10.4, 3.4, 4.2]]) for (let k = -gw / 2 + 0.2; k < gw / 2; k += 0.62) b.add(new THREE.BoxGeometry(0.3, 0.12, gd), M.concrete, mat4(gx + k, top + 1.02, gz), { uv: 'box', uvScale: 2 });
  for (const [gx, gz, gw, gd] of [[x0 + 4, z1 - 4.4, 6.6, 7.4], [x0 + 9.2, z1 - 10.4, 3.4, 4.2]]) for (const e of [-1, 1]) b.add(new THREE.BoxGeometry(gw, 0.8, 0.2), wall, mat4(gx, top + 0.55, gz + e * (gd / 2 - 0.4)), box);
  pictured.push({ x: (x0 - 3 + wx(85)) / 2, z: s.z, w: wx(85) - x0 + 3, h: top + 5.5, d: s.d + 6 }); // as far as the block in the pictures reached, 7 m further east
}

const goldText = (text: string, vertical: boolean) => {
  const n = text.length;
  const t = textTexture(text, vertical ? { w: 200, h: 213 * n, color: '#e8b84a', font: KAI, vertical: true, stroke: '#6a4a10' } : { w: 213 * n, h: 200, color: '#e8b84a', font: KAI, stroke: '#6a4a10' });
  return std({ map: t, transparent: true, alphaTest: 0.3, metalness: 0.35, roughness: 0.35, color: 0xffe0a0, snow: 0 });
};

/* 综合楼: grey slab north of the park; the whole top storey of the south face is one blue glass band. */
function zonghe(b: Batch) {
  const M = bmats(), { sx0, sy0, sx1, sy1 } = ZONGHE, wall = wallMat('zhGrey');
  const s = R(sx0, sy0, sx1, sy1, { name: '综合楼', floors: 5, style: 'zhGrey', plain: true, capped: true, blank: { side: 's', from: 12 }, id: 'zonghe', use: 'office', rooms: 's', doors: [{ side: 's', i: 6 }], steps: false });
  const w = R(154, 243, sx0, sy1 - 1.5, { name: '综合楼（西翼）', floors: 6, style: 'zhGrey', id: 'zongheW', use: 'office', rooms: 's', doors: [{ side: 's', i: 2 }] });
  const fh = STYLES.zhGrey.floor, H = 5 * fh, top = 5.4, fz = s.z + s.d / 2;
  // main body without a parapet at floor 5: the tall glazed storey sits straight on it
  building(b, s); building(b, w);
  b.add(new THREE.BoxGeometry(s.w, top + 1.7, s.d), wall, mat4(s.x, H + (top + 1.7) / 2, s.z), { uv: 'box', uvScale: 6 });
  b.add(new THREE.BoxGeometry(s.w + 0.7, 0.45, s.d + 0.7), wall, mat4(s.x, H + top + 1.85, s.z), { uv: 'box', uvScale: 6 });
  b.add(new THREE.BoxGeometry(s.w - 1, 0.1, s.d - 1), M.roofMembrane, mat4(s.x, H + top + 2.1, s.z), { uv: 'box', uvScale: 4 });
  const gx0 = s.x - s.w / 2 + 1.2, gx1 = s.x + s.w / 2 - 6.2, gw = gx1 - gx0, gh = 3.7, gy = H + 1.5 + gh / 2;
  b.add(new THREE.BoxGeometry(gw, gh, 0.16), openGlass('office', 4.7, 0x9fd0ee), mat4((gx0 + gx1) / 2, gy, fz + 0.06));
  const nv = Math.round(gw / 1.2);
  for (let i = 0; i <= nv; i++) b.add(new THREE.BoxGeometry(0.07, gh, 0.12), M.rail, mat4(gx0 + (gw * i) / nv, gy, fz + 0.16), { cast: false });
  for (let k = 0; k <= 3; k++) b.add(new THREE.BoxGeometry(gw, 0.07, 0.12), M.rail, mat4((gx0 + gx1) / 2, gy - gh / 2 + (gh * k) / 3, fz + 0.16), { cast: false });
  for (let i = 0; i < 5; i++) b.add(new THREE.BoxGeometry(0.34, gh, 0.12), M.blueGlass, mat4(gx1 + 1.4 + i * 0.85, gy, fz + 0.05));
  // the last bay has no windows: there hang the badge (small lozenges) and the gold name, as in the photograph from the park
  const nx = s.x + s.w / 2 - 1.75, ex0 = nx - 1.75;
  for (const [dx, dy] of [[0, 0.42], [-0.42, 0], [0.42, 0], [0, -0.42]]) b.add(new THREE.BoxGeometry(0.5, 0.5, 0.08), M.steel, mat4(ex0 + dx, H - 1.35 + dy, fz + 0.05, 0, 1, 1, 1, 0, Math.PI / 4), { cast: false });
  raised(b.add.bind(b), new THREE.PlaneGeometry(1.7, 5.4), goldText('综合楼', true), mat4(nx, H - 3.6, fz + 0.03), 0.09);
  pictured.push({ x: s.x, y: 4.6, z: fz + 1.1, w: s.w + 1, h: H + 2, d: 2.4 }); // the pictures show a white cornice and a separate name wall that are not there
  // entrance: canopy on two piers, red steps
  const ex = s.x;
  b.add(new THREE.BoxGeometry(11, 0.55, 4.2), wall, mat4(ex, 4.1, fz + 2.1), { uv: 'box', uvScale: 6 });
  for (let k = -4.2; k <= 4.21; k += 1.2) if (Math.abs(k) > 1) b.add(new THREE.BoxGeometry(0.07, 3.1, 0.08), M.steel, mat4(ex + k, 2.2, fz + 0.2), { cast: false });
  for (const k of [-4.8, 4.8]) b.add(new THREE.BoxGeometry(0.8, 4, 0.8), wall, mat4(ex + k, 2, fz + 3.6), { uv: 'box', uvScale: 6 });
  for (const k of [-1, 1]) b.add(new THREE.BoxGeometry(2.4, 3.1, 0.12), lobbyGlass(), mat4(ex + k * 3.0, 2.2, fz + 0.12)); b.add(new THREE.BoxGeometry(3.6, 0.7, 0.12), lobbyGlass(), mat4(ex, 3.4, fz + 0.12));
  for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(12 + i * 0.8, 0.15, 4.4 + i * 0.36), redStone(), mat4(ex, 0.6 - 0.075 - i * 0.15, fz + 2.2 + i * 0.18), { cast: false });
  // red dado strip low on the south face, as in the drone footage
  for (const [a, c] of [[s.x - s.w / 2 + 0.6, ex - 6.4], [ex + 6.4, s.x + s.w / 2 - 0.6]]) b.add(new THREE.BoxGeometry(c - a, 0.9, 0.1), M.redSign, mat4((a + c) / 2, 3.05, fz + 0.36), { cast: false });
}
let _redStone: THREE.Material | null = null;
const redStone = () => (_redStone ??= std({ color: 0x5c2018, roughness: 0.5 }));

/* 科技楼 details: stone-clad ground floor with the gold name facing the court, glazed stair bay and LED screen on the plaza side. */
function keji(b: Batch) {
  const M = bmats(), fh = STYLES.domeGrey.floor, H = 5 * fh;
  const ex = wx(266), cz = wz(303.5);
  const clad = (z0: number, z1: number, y0: number, y1: number) => b.add(new THREE.BoxGeometry(0.3, y1 - y0, z1 - z0), M.neoStoneDark, mat4(ex + 0.12, (y0 + y1) / 2, cz + (z0 + z1) / 2), { uv: 'box', uvScale: 1.2 });
  clad(-3.4, -1.3, 0, 0.44); clad(-3.4, -1.3, 2.7, 3.5);
  for (const [z0, z1] of [[-19.5, -3.4], [-1.3, 20.5]]) { let p = z0; clad(z0, z1, 0, 1); clad(z0, z1, 2.9, 3.5); for (const z of KEJI_LOW.map(k => 0.5 - k).sort((a, c) => a - c)) if (z > z0 && z < z1) { clad(p, z - 0.925, 1, 2.9); p = z + 0.925; } clad(p, z1, 1, 2.9); }
  for (const [y, h, z, d] of [[0.22, 0.44, 0, 14], [4.35, 1.7, 0, 14], [1.95, 3.1, -5.9, 2.2], [1.95, 3.1, 5.9, 2.2]]) b.add(new THREE.BoxGeometry(3.2, h, d), M.neoStoneDark, mat4(ex + 1.4, y, cz + z), { uv: 'box', uvScale: 1.2 }); // a hall to walk through
  b.add(new THREE.BoxGeometry(0.2, 3.0, 5.875), lobbyGlass(), mat4(ex + 3.0, 1.9, cz + 1.7625)); b.add(new THREE.BoxGeometry(0.2, 3.0, 1.175), lobbyGlass(), mat4(ex + 3.0, 1.9, cz - 4.1125));
  for (let k = -4.7; k <= 4.71; k += 1.175) if (Math.abs(k + 2.35) > 0.2) b.add(new THREE.BoxGeometry(0.08, 3.0, 0.07), M.steel, mat4(ex + 3.13, 1.9, cz + k), { cast: false });
  b.add(new THREE.BoxGeometry(0.08, 0.08, 9.4), M.steel, mat4(ex + 3.13, 2.7, cz), { cast: false });
  for (const k of [-4.9, 0, 4.9]) b.add(new THREE.BoxGeometry(0.5, 3.4, 0.7), M.neoStone, mat4(ex + 3.0, 1.9, cz + k), { uv: 'box', uvScale: 1.2 });
  for (let i = 0; i < 3; i++) b.add(new THREE.BoxGeometry(3.0 - i * 0.5, 0.15, 15 - i * 0.6), redStone(), mat4(ex + 4.2 - i * 0.25, 0.075 + i * 0.15, cz), { cast: false });
  ['科', '技', '楼'].forEach((c, i) => raised(b.add.bind(b), new THREE.PlaneGeometry(1.7, 1.6), goldText(c, false), mat4(ex + 3.02, 4.3, cz + 4 - i * 4, Math.PI / 2), 0.09));
  // south face: curved glazed stair bay, stone porch, LED screen near the east corner
  const fz = wz(325), bx = wx(252), rad = 3.6;
  b.add(new THREE.CylinderGeometry(rad, rad, H + 0.8, 36, 1, false, -Math.PI / 2, Math.PI), wallMat('domeGrey'), mat4(bx, (H + 0.8) / 2, fz), { uv: 'box', uvScale: 6 });
  for (let f = 1; f < 5; f++) { arcFrames(b, bx, f * fh + fh * 0.5, fz, rad + 0.05, fh * 0.72, 0.2, 8); b.add(roundGlass(new THREE.CylinderGeometry(rad + 0.05, rad + 0.05, fh * 0.72, 36, 1, true, -Math.PI / 2 + 0.2, Math.PI - 0.4), 1, f, 0.14, 0.86), arcMat('office', Math.round(rad * 27.4) / 10, 3.7), mat4(bx, f * fh + fh * 0.5, fz), { cast: false }); }
  const px = wx(240);
  for (const [y, h, x, w] of [[0.29, 0.58, 0, 14], [3.7, 0.8, 0, 14], [1.95, 2.7, -5.9, 2.2], [1.95, 2.7, 5.9, 2.2]]) b.add(new THREE.BoxGeometry(w, h, 3.4), M.neoStoneDark, mat4(px + x, y, fz + 1.6), { uv: 'box', uvScale: 1.2 });
  b.add(new THREE.BoxGeometry(3.7, 2.7, 0.2), lobbyGlass(), mat4(px - 2.9, 1.95, fz + 3.2)); b.add(new THREE.BoxGeometry(2.6, 2.7, 0.2), lobbyGlass(), mat4(px + 3.4, 1.95, fz + 3.2));
  for (let i = 0; i < 3; i++) b.add(new THREE.BoxGeometry(15 - i * 0.6, 0.15, 3 - i * 0.5), redStone(), mat4(px, 0.075 + i * 0.15, fz + 4.4 - i * 0.25), { cast: false });
  b.add(new THREE.PlaneGeometry(9.6, 1.5), banner('欢迎新同学', false), mat4(px, 3.45, fz + 3.42), { cast: false });
  b.add(new THREE.BoxGeometry(7.2, 4.4, 0.35), M.darkRail, mat4(wx(261), 9.2, fz + 0.5));
  const led = textTexture('求真 务实 奋进', { w: 1024, h: 600, bg: '#0a1a3a', color: '#ffd24a', font: KAI });
  const ledMat = std({ map: led, emissive: 0xffffff, emissiveMap: led, emissiveIntensity: 0.6, roughness: 0.3, snow: 0 }); withNightEmissive(ledMat, 1.6); ledMat.userData.minEmissive = 0.6; ledMat.name = 'campus_led';
  b.add(new THREE.PlaneGeometry(6.8, 4.0), ledMat, mat4(wx(261), 9.2, fz + 0.69), { cast: false });
}

/* Low two-storey range: red fascia and red window trims along the lane side. */
function annex(b: Batch) {
  const M = bmats(), z = wz(267), x = wx(133);
  b.add(new THREE.BoxGeometry(35, 0.9, 0.35), M.redSign, mat4(x, 6.9, z + 0.4));
  b.add(new THREE.BoxGeometry(35, 0.35, 0.3), M.redSign, mat4(x, 3.3, z + 0.35));
}

/* Links between the two U-blocks, after the 2026 photo: open galleries, nothing but floors with steel rails between the blank end walls, columns
   near the sides, and an open gable whose top is level with the eaves of the wings. Its ground storey and the north link are assumed to be alike. */
function newConnectors(b0: Batch) {
  const b = framed(b0, NB), M = bmats(), fh = STYLES.neo.floor, { x0, x1, d } = LINK, w = x1 - x0, cx = (x0 + x1) / 2, st = { uv: 'box', uvScale: 1.2 };
  const box = (m: THREE.Material, bw: number, bh: number, bd: number, x: number, y: number, z: number, o: any = st) => b.add(new THREE.BoxGeometry(bw, bh, bd), m, mat4(cx + x, y, z), o);
  const tie = 4 * fh + 2.85, rise = 1.9, tilt = Math.atan2(rise, w / 2), L = w / 2 / Math.cos(tilt);
  for (const zc of LINK.zs) {
    box(M.neoStoneDark, w + 0.2, 0.45, d, 0, -0.18, zc);
    for (let f = 1; f < 5; f++) box(M.neoStone, w, 0.16, d - 0.4, 0, f * fh - 0.06, zc);
    for (const sd of [-1, 1]) {
      const z = zc + sd * (d / 2 - 0.25);
      for (const e of [-1, 1]) { box(M.neoStone, 0.5, tie, 0.5, e * 3.3, tie / 2, z); box(M.neoStone, 0.3, tie, 0.5, e * (w / 2 - 0.15), tie / 2, z); }
      for (let f = 1; f < 5; f++) {
        const y = f * fh + 0.02; box(M.neoStone, w, 0.62, 0.36, 0, y - 0.31, z); box(M.neoStone, w, 0.1, 0.5, 0, y - 0.05, z);
        for (const q of [0.12, 1.08]) box(M.darkRail, w, 0.05, 0.05, 0, y + q, z, { cast: false });
        for (let k = -w / 2 + 0.1; k < w / 2; k += 0.14) box(M.darkRail, 0.02, 0.94, 0.02, k, y + 0.6, z, { cast: false });
      }
      box(M.neoStone, w, 0.45, 0.4, 0, tie - 0.05, z);
      for (const e of [-1, 1]) b.add(new THREE.BoxGeometry(L, 0.45, 0.4), M.neoStone, mat4(cx + e * w / 4, tie + 0.2 + rise / 2, z, 0, 1, 1, 1, 0, -e * tilt), st);
    }
    for (const e of [-1, 1]) for (const [m, th, up, dep] of [[M.neoStone, 0.16, 0.5, d + 1.4], [M.greyRoof, 0.08, 0.62, d + 1.5]] as [THREE.Material, number, number, number][])
      b.add(new THREE.BoxGeometry(L + 0.12, th, dep), m, mat4(cx + e * w / 4, tie + 0.02 + rise / 2 + up, zc, 0, 1, 1, 1, 0, -e * tilt), m === M.greyRoof ? { uv: 'box', uvScale: 1 } : st);
    box(M.greyRoof, 0.34, 0.16, d + 1.6, 0, tie + rise + 0.72, zc, { uv: 'box', uvScale: 1 });
    notPictured(cx, zc, w + 0.2, d + 5, 5 * fh + 4);
  }
  // closed door leaves in the wings' corridor openings; to be dropped once one can walk across
  for (const z of PORTS) for (const e of [-1, 1]) for (let f = 1; f < 5; f++) { box(M.darkRail, 0.06, PORT.h, PORT.w, e * (w / 2 + 0.16), f * fh + PORT.h / 2, z, { cast: false }); for (const k of [-1, 1]) box(M.darkGlass, 0.07, 1.9, 0.5, e * (w / 2 + 0.155), f * fh + 1.25, z + k * 0.36, { cast: false }); }
  for (const s of NEW_WINGS) for (const side of ['n', 's', 'e', 'w'] as const) { // the fronts and eaves too are only the model's own
    const along = side === 'n' || side === 's', mid = along ? s.x : s.z, half = (along ? s.w : s.d) / 2; let a = mid - half - 2.4, c = mid + half + 2.4;
    if (s.blind!.includes(side)) continue; for (const [q, u, v] of s.joined!) if (q === side) { if (u - 0.1 < mid - half) a = v; if (v + 0.1 > mid + half) c = u; } if (c - a < 1) continue;
    // no higher or further out at the eaves than needed: the aerial pictures see the plaza and the steps of 科技楼 just over them
    const sg = side === 's' || side === 'e' ? 1 : -1; for (const [reach, h] of [[2.5, 5 * fh], [1.65, 5 * fh + 1.9]]) {
      const out = (along ? s.d : s.w) / 2 - 0.8 + (reach + 0.8) / 2, th = reach + 0.8;
      along ? notPictured((a + c) / 2, s.z + sg * out, c - a, th, h) : notPictured(s.x + sg * out, (a + c) / 2, th, c - a, h);
    }
  }
}
/** a box of the new complex (in its own frame) that the pictures, made from an earlier model, are not to paint */
const notPictured = (x: number, z: number, w: number, d: number, h: number) => { const p = mat4(NB.x, 0, NB.z, NB.ry).multiply(mat4(x, 0, z)).elements; pictured.push({ x: p[12], z: p[14], w, h, d, ry: NB.ry }); };

function newCourtyards(b0: Batch) {
  const b = framed(b0, NB);
  const g = T.grass('summer');
  const lawn = std({ map: g.map, normalMap: g.normal, roughness: 0.95, envMapIntensity: 0.4 });
  const curb = std({ color: 0xc2beb4, roughness: 0.7 });
  for (const cx of [-25.5, 26.5]) {
    for (const cz of [-7, 7]) {
      b.add(new THREE.BoxGeometry(14, 0.3, 8), lawn, mat4(cx, 0.15, cz), { uv: 'box', uvScale: 6, cast: false });
      b.add(new THREE.BoxGeometry(14.4, 0.25, 8.4), curb, mat4(cx, 0.1, cz), { cast: false });
    }
  }
}

/* South strip, from the 2021 drone shot looking north across it to the lake. */
const bannerMats = new Map<string, THREE.Material>();
function banner(text: string, vertical: boolean, bg = '#c4180f', color = '#ffe9a8') {
  let m = bannerMats.get(text);
  if (!m) {
    const tex = textTexture(text, vertical ? { w: 160, h: 1400, bg, color, vertical: true, font: KAI } : { w: 1600, h: 140, bg, color, font: KAI });
    m = std({ map: tex, roughness: 0.75, side: THREE.DoubleSide, snow: 0 });
    bannerMats.set(text, m);
  }
  return m;
}
function southStrip(b: Batch) {
  const M = bmats();
  const fh = STYLES.white.floor;
  // middle: 3 storeys, blue roof, semicircular glass rotunda on the south face
  {
    const s = R(149, 381, 177, 394, { name: '南排楼（中）', floors: 4, style: 'white', roof: 'blue', pitch: 'south', id: 'southM', rooms: 's', doors: [{ side: 'n', i: 4 }], grade: '高一' });
    const r = building(b, s);
    const H = 4 * fh, cx = s.x - s.w * 0.36, fz = s.z + s.d / 2, rad = 4.6;
    const rot = new THREE.CylinderGeometry(rad, rad, H, 40, 1, false, -Math.PI / 2, Math.PI);
    b.add(rot, M.tileWhite, mat4(cx, H / 2, fz), { uv: 'box', uvScale: 1 });
    for (let f = 0; f < 4; f++) {
      const g = new THREE.CylinderGeometry(rad + 0.03, rad + 0.03, fh * 0.55, 40, 1, true, -Math.PI / 2 + 0.12, Math.PI - 0.24);
      arcFrames(b, cx, f * fh + fh * 0.55, fz, rad + 0.03, fh * 0.55, 0.12, 9);
      b.add(roundGlass(g, 1, f, 0.275, 0.825), arcMat('office', Math.round(rad * 29) / 10, 3.7), mat4(cx, f * fh + fh * 0.55, fz), { cast: false });
    }
    b.add(new THREE.CylinderGeometry(rad + 0.6, rad + 0.6, 0.35, 40, 1, false, -Math.PI / 2, Math.PI), M.blueRoof, mat4(cx, r.top - 0.6, fz));
    // entrance canopy on two columns, curved steps
    b.add(new THREE.CylinderGeometry(rad + 1.4, rad + 1.4, 0.3, 40, 1, false, -Math.PI / 2, Math.PI), M.tileWhite, mat4(cx, fh - 0.2, fz));
    for (const k of [-1, 1]) b.add(new THREE.CylinderGeometry(0.28, 0.28, fh - 0.3, 14), M.tileWhite, mat4(cx + k * 2.2, (fh - 0.3) / 2, fz + rad + 1.0));
    for (let i = 0; i < 3; i++) b.add(new THREE.CylinderGeometry(rad + 2.2 - i * 0.4, rad + 2.2 - i * 0.4, 0.15, 40, 1, false, -Math.PI / 2, Math.PI), M.granite, mat4(cx, 0.075 + i * 0.15, fz), { uv: 'box', uvScale: 2.4 });
    // red horizontal banners on the facade either side of the rotunda
    b.add(new THREE.PlaneGeometry(9.5, 0.9), banner('蓄建瓴势 秣马厉兵 折桂蟾宫', false), mat4(s.x + s.w * 0.22, fh * 1.95, fz + 0.42), { cast: false });
    b.add(new THREE.PlaneGeometry(9.5, 0.9), banner('树凌云志 卧薪尝胆 决战高考', false), mat4(s.x - s.w * 0.5 - 9.5, fh * 1.95, wz(392) + 0.42), { cast: false });
    // honour-roll board on the ground floor
    b.add(new THREE.BoxGeometry(7, 1.0, 0.1), std({ color: 0xb3140e, roughness: 0.6, snow: 0 }), mat4(s.x + s.w * 0.22, fh * 1.25, fz + 0.4));
  }
  // east: 4 storeys, red vertical slogans, external spiral stair tower, rooftop tanks
  {
    const sx0 = 179, sy0 = 384, sx1 = 207, sy1 = 397;
    const s = R(sx0, sy0, sx1, sy1, { name: '南排楼（东）', floors: 5, style: 'white', id: 'southE', rooms: 's', doors: [{ side: 'n', i: 4 }], grade: '高一' });
    const r = building(b, s);
    const H = 5 * fh, fz = s.z + s.d / 2;
    const slogans = ['誓圆人生梦想 载奋斗创太中辉煌', '力向名校进军 百炼成钢 唱出青春无悔', '珍惜时间只争朝夕 成功迎而来', '坚定信念不畏险阻 为梦想全力以赴'];
    const xs = [-0.38, -0.2, 0.22, 0.38];
    slogans.forEach((t, i) => b.add(new THREE.PlaneGeometry(1.3, H - 3), banner(t, true), mat4(s.x + xs[i] * s.w, H / 2 + 0.6, fz + 0.4), { cast: false }));
    // spiral stair tower: drum with stacked curved balustrades
    const tx = s.x + s.w * 0.06, tz = fz + 2.4, tr = 2.4;
    b.add(new THREE.CylinderGeometry(0.5, 0.5, H + 2, 16), M.tileWhite, mat4(tx, (H + 2) / 2, tz));
    for (let f = 0; f <= 5; f++) {
      b.add(new THREE.CylinderGeometry(tr, tr, 0.22, 32), M.tileWhite, mat4(tx, f * fh + 0.11, tz));
      if (f > 0) b.add(new THREE.CylinderGeometry(tr + 0.02, tr + 0.02, 1.05, 32, 1, true, 0.6, Math.PI * 1.5), M.tileWhite, mat4(tx, f * fh + 0.6, tz), { cast: false });
    }
    b.add(new THREE.CylinderGeometry(tr + 0.3, tr + 0.3, 0.35, 32), M.tileWhite, mat4(tx, H + 2, tz));
    b.add(new THREE.BoxGeometry(2.8, H + 2, 1.2), M.tileWhite, mat4(tx, (H + 2) / 2, fz + 0.6), { uv: 'box', uvScale: 1 });
    for (const k of [-1.5, 1.5]) b.add(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 18), M.tank, mat4(s.x + s.w * 0.15 + k, r.top + 0.5, s.z - 2));
  }
}

/* Flag platform on the assembly plaza with a gently waving national flag. */
function flag(root: THREE.Group, b: Batch) {
  const M = bmats();
  const fx = wx(300), fz = wz(334);
  b.add(new THREE.CylinderGeometry(3.4, 3.8, 0.9, 40), M.granite, mat4(fx, 0.45, fz), { uv: 'box', uvScale: 2.4 });
  for (let i = 0; i < 3; i++) b.add(new THREE.BoxGeometry(3, 0.15 * (3 - i), 0.4), M.granite, mat4(fx, 0.075 * (3 - i), fz + 3.8 + i * 0.4));
  b.add(new THREE.CylinderGeometry(0.08, 0.13, 16, 12), M.steel, mat4(fx, 8.9, fz));
  b.add(new THREE.SphereGeometry(0.18, 12, 8), std({ color: 0xd4af37, metalness: 1, roughness: 0.25 }), mat4(fx, 17, fz));
  const tex = (() => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 200;
    const g = c.getContext('2d')!;
    g.fillStyle = '#de2910'; g.fillRect(0, 0, 300, 200);
    const star = (x: number, y: number, r: number, rot: number) => {
      g.beginPath();
      for (let k = 0; k < 10; k++) { const a = rot - Math.PI / 2 + k * Math.PI / 5, rr2 = k % 2 ? r * 0.382 : r; g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
      g.closePath(); g.fillStyle = '#ffde00'; g.fill();
    };
    star(50, 50, 30, 0);
    for (const [x, y] of [[100, 20], [120, 40], [120, 70], [100, 90]]) star(x, y, 10, Math.atan2(50 - y, 50 - x) + Math.PI / 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const geo = new THREE.PlaneGeometry(4.8, 3.2, 24, 8);
  geo.translate(2.4, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.75 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(fx + 0.1, 15.2, fz); mesh.rotation.y = 0.6;
  mesh.castShadow = true; mesh.name = 'flag';
  mesh.userData.base = (geo.attributes.position.array as Float32Array).slice();
  root.add(mesh);
}

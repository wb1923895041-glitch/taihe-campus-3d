import { LESSON_STEP, lessonSheet, lessonUV } from './lessons';
import { softShade } from './softshade';
import * as THREE from 'three';
import { loadInterior } from './interior';
import { RoomLight, fitDepth, roomView, ROOM_SPEC, ROOM_D, ROOM_H, SQUASH, PIVOT, type Fit, type RoomSort } from '../core/roomlight';
import { isPlain, type RoomPhotos } from '../core/roomphotos';
import type { Environment } from '../core/environment';
import type { Cell } from './plan';
import { isFabric, fabric, type Fabric } from './suitelook';

/* The furniture kit. One Blender storey (interior.ts) is taken apart into a classroom, a laboratory and an office; walls, floor,
   ceiling, doors and windows are left out, because every real room gets its own shell from the building's true openings.
   What remains is merged per material, in kit coordinates, and drawn once per material for all rooms (InstancedMesh).
   Kit coordinates: x along the room from the blackboard, y up, z 0 at the windows .. −8 at the door side. */

export type { Fit, RoomSort };
export type Placement = {
  m: THREE.Matrix4; fit: Fit; lit: [day: number, sun: number, lamp: number]; flip: boolean;
  /** things that depend on where the real openings are, in the cell's own metres: x of gathered curtains on the bright side, x and height of flower pots
      in the windows, whether the notice board (poster in a laboratory) on the door side has a free wall */
  curtains?: number[]; pots?: [x: number, y: number][]; board?: boolean;
};
export type Surface = 'floor' | 'corridorFloor' | 'wall' | 'corridorWall' | 'ceiling' | 'door' | 'frame' | 'glass' | 'stair' | 'rail' | 'wc' | 'plain' | 'lamp' | 'mirror' | Fabric;

/* ---------------- kit point ⇄ point of the furnished cell (the shader's twin is FIT_GLSL) ---------------- */
const lengthOf = (kind: RoomSort, fit: Fit) => ROOM_SPEC[kind].L + PIVOT * (fit[0] - 1);
export function fitPoint(kind: RoomSort, fit: Fit, v: THREE.Vector3) {
  const { x0, L: K, p, t } = ROOM_SPEC[kind], L = lengthOf(kind, fit), q = Math.min(1, (L - t) / p), x = v.x - x0;
  return new THREE.Vector3(x <= p ? x * q : x >= K - t ? x + L - K : THREE.MathUtils.lerp(p * q, L - t, (x - p) / (K - t - p)), v.y <= SQUASH ? v.y : SQUASH + (v.y - SQUASH) * (fit[1] - SQUASH) / (ROOM_H - SQUASH), v.z * fit[2] + fit[3]);
}
export function unfitPoint(kind: RoomSort, fit: Fit, v: THREE.Vector3) {
  const { x0, L: K, p, t } = ROOM_SPEC[kind], L = lengthOf(kind, fit), q = Math.min(1, (L - t) / p), a = p * q, b = L - t;
  const x = v.x >= b ? v.x - L + K : v.x <= a ? v.x / q : p + (v.x - a) / (b - a) * (K - t - p);
  return new THREE.Vector3(x + x0, v.y <= SQUASH ? v.y : SQUASH + (v.y - SQUASH) * (ROOM_H - SQUASH) / (fit[1] - SQUASH), (v.z - fit[3]) / fit[2]);
}
/** unfitPoint bends at these places: faces of a shell need corners there (x in floor, ceiling and long walls, y in all walls), or pictures and light slip away from the furniture */
export function bendsOf(kind: RoomSort, fit: Fit) { const { p, t } = ROOM_SPEC[kind], b = lengthOf(kind, fit) - t; return { x: [p * Math.min(1, b / p), b], y: SQUASH }; }
/** The modelled classrooms stood in a row: what hangs on the far side of a side wall belongs to the room next door (its rear board came through into the staircases). */
const beyond = (kind: RoomSort, b: THREE.Box3) => { const { x0, L } = ROOM_SPEC[kind]; return b.max.x < x0 - 0.03 || b.min.x > x0 + L + 0.03; };
/** the fit for a real room of that length, depth and height */
export const fitOf = (kind: RoomSort, L: number, D: number, H: number): Fit => [1 + (L - ROOM_SPEC[kind].L) / PIVOT, H, D / ROOM_D, 0];

/** Everything place() wants to know about a cell of a floor plan. The bright side is the window side, or the corridor side when cell.flip. */
export function roomOf(kind: RoomSort, c: Cell): Placement {
  const bright = c.flip ? c.gaps.C : c.gaps.W, wins = bright.filter(g => g.k === 'win' && g.b - g.a > 0.9), doors = bright.filter(g => g.k !== 'win'), curtains: number[] = [];
  for (const g of wins) for (const x of [g.a - 0.02, g.b + 0.02]) if (x > 0.25 && x < c.L - 0.75 && !curtains.some(q => Math.abs(q - x) < 0.42) && !doors.some(d => x > d.a - 0.3 && x < d.b + 0.3)) curtains.push(x);
  const mid = kind === 'lab' ? [5.35, 7.8] : [4.55, 5.45];
  return { m: c.m, fit: fitOf(kind, c.L, c.D, c.H), lit: c.light, flip: c.flip, curtains, pots: kind === 'class' && !c.flip ? wins.filter((_, i) => i % 2 === 0).map(g => [(g.a + g.b) / 2 - 0.25, g.y0] as [number, number]) : [], board: kind !== 'office' && !c.gaps.C.some(g => g.b > mid[0] && g.a < mid[1]) };
}

/** metres: nearer than this, furniture and its shadows have to agree in every room */
const NEARBY = 16;
type Ball = { id: string; c: THREE.Vector3; r: number };

/* ---------------- taking the storey apart ---------------- */
type Tag = 'big' | 'fine' | 'small' | 'curtain' | 'pot' | 'board';
type Look = 'misc' | 'desk_top' | 'chair_seat' | 'podium' | 'chalkboard' | 'backboard' | 'floor_tile' | 'books' | 'vials' | 'glow' | 'text' | 'lesson';
const SHELL = /^(wall|corr_wall|ceiling|skirting|window_glass|corridor_tile|slab_edge|plate)$/, WOOD = /^(desk_top|chair_seat|podium|chalkboard|backboard|floor_tile)$/, VIAL = /^(beaker|brown_glass|liquid_|water|bottle)/;
const sortAt = (x: number): RoomSort | null => x > -0.35 && x < 10.02 ? 'class' : x > 20.3 && x < 32.55 ? 'lab' : x > 32.65 && x < 40.85 ? 'office' : null;
/** which part of a room a loose piece belongs to; null: the shell has its own */
function tagOf(kind: RoomSort, name: string, b: THREE.Box3): Tag | null {
  if (SHELL.test(name) || b.max.z < -8.05 || b.min.z < -8.3) return null;
  if (name === 'floor_tile') return b.max.y > 0.1 ? 'big' : null; // the teacher's platform
  if (name === 'door') return b.max.x - b.min.x < 0.3 && b.max.y < 1.6 ? 'big' : null; // brooms in the corner
  if (/^(alu_white|podium|steel)$/.test(name) && (b.max.z > -0.07 || b.min.z < -7.87)) return null; // window frames, sills, door handles
  if (name.startsWith('curtain')) { const x = b.min.x - ROOM_SPEC[kind].x0; return x > 2.3 && x < 3.4 && (kind !== 'class' || x < 3.0) && (kind !== 'lab' || x < 2.8) ? 'curtain' : null; }
  if (kind === 'class' && /^(pot|leaf)$/.test(name)) return b.min.x > 3.9 && b.max.x < 4.4 ? 'pot' : null;
  if (b.min.z < -7.93 && /^(cork|paper|pt_)/.test(name)) return 'board';
  if (/^(book|paper)/.test(name) || VIAL.test(name) || (kind === 'lab' && name === 'plastic_dark')) return 'small';
  if (/^(desk_frame|rubber|chalk|plate|star_yellow|pt_)/.test(name)) return 'fine'; // two thirds of the corners, nothing to see from afar
  return 'big';
}

/** geometry of one look, growing */
class Pile {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; rm: number[] = []; idx: number[] = [];
  build() {
    const g = new THREE.BufferGeometry(), A = (n: string, a: number[], s: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
    A('position', this.pos, 3); A('normal', this.nor, 3); A('uv', this.uv, 2); A('color', this.col, 3); A('aRm', this.rm, 2); g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); return g;
  }
}
type Part = { look: Look; geo: THREE.BufferGeometry };
type Module = { parts: Part[]; meshes: THREE.InstancedMesh[] };
type Spot = { m: THREE.Matrix4; fit: Fit; lit: number[] };
const BOOK_COLS = 5, BOOK_ROWS = 2, GLOW = { lamp: 1.8, screen: 0.42 }; // as bright as they look to an eye settled indoors

/** bytes for the graphics card in one picture while a house is being raised */
export const ENOUGH = 6e6;
const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.colorSpace = THREE.SRGBColorSpace; return t; };
export class Kit {
  readonly group = new THREE.Group(); readonly lights: RoomLight;
  private photos: RoomPhotos; private looks = new Map<Look, THREE.Material>(); private surfaces = new Map<Surface, THREE.Material>(); private lit: THREE.MeshStandardMaterial[] = [];
  private sets = new Map<string, Module>(); private rects: Record<RoomSort, number[][]> = { class: [], lab: [], office: [] };
  private rooms = new Map<RoomSort, { list: Placement[]; near: number; at: Ball[]; moreAt: Ball[]; /** per part of the kit: how many of its places are in the picture, and those of the other rooms round about, with the number of the room */ tail: Map<Tag, { from: number; spots: (Spot & { room: number })[] }> }>();
  private shade = fitDepth(); private env: Environment | null = null; private probe: THREE.WebGLRenderTarget | null = null; private pm: THREE.PMREMGenerator; private box = mirrorRoom();
  private pane = { low: { value: new THREE.Color() }, up: { value: new THREE.Color() }, own: { value: new THREE.Color() } };

  static async load(renderer: THREE.WebGLRenderer, onStep: (s: string) => void) { const it = await loadInterior(renderer, onStep); onStep('正在把桌椅搬进教室…'); await new Promise(r => setTimeout(r, 0)); return new Kit(renderer, it); }

  private constructor(private renderer: THREE.WebGLRenderer, it: Awaited<ReturnType<typeof loadInterior>>) {
    this.group.name = 'kit'; this.lights = it.light; this.photos = it.photos; this.pm = new THREE.PMREMGenerator(renderer);
    const piles = new Map<string, Pile>(), text = new Map<string, THREE.Mesh[]>(), maps = new Map<string, THREE.Texture | null>(), taken: Record<RoomSort, Set<number>> = { class: new Set(), lab: new Set(), office: new Set() };
    const books: (THREE.Texture | null)[] = Array(BOOK_COLS * BOOK_ROWS).fill(null), v = new THREE.Vector3(), nm = new THREE.Matrix3(), b = new THREE.Box3();
    for (const m of it.meshes) {
      const mt = m.material as THREE.MeshStandardMaterial, name = mt.name.replace(/\.\d+$/, ''), g = m.geometry, P = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal, U = g.attributes.uv, I = g.index!;
      b.setFromBufferAttribute(P).applyMatrix4(m.matrixWorld); const kind = sortAt((b.min.x + b.max.x) / 2); if (!kind || SHELL.test(name)) continue;
      if (/^txt/.test(m.name)) { if (b.max.z < -8.05) continue; const side = b.max.x - b.min.x < b.max.z - b.min.z, k = `${kind}|${side ? 'x' : 'z'}|${/^screen/.test(name) ? 's' : ''}|${Math.round((side ? b.max.x : b.max.z) * 25)}`; if (!text.has(k)) text.set(k, []); text.get(k)!.push(m); continue; }
      // loose pieces: corners at the same place belong together
      const n = P.count, W = new Float32Array(n * 3), at = new Map<string, number>(), up: number[] = [], id = new Int32Array(n), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).toArray(W, i * 3); const k = `${Math.round(W[i * 3] * 2000)},${Math.round(W[i * 3 + 1] * 2000)},${Math.round(W[i * 3 + 2] * 2000)}`; let j = at.get(k); if (j === undefined) { at.set(k, (j = up.length)); up.push(j); } id[i] = j; }
      for (let i = 0; i < I.count; i += 3) { const a = root(id[I.getX(i)]); up[root(id[I.getX(i + 1)])] = a; up[root(id[I.getX(i + 2)])] = a; }
      const boxes = new Map<number, THREE.Box3>(); for (let i = 0; i < n; i++) { const r = root(id[i]); let q = boxes.get(r); if (!q) boxes.set(r, (q = new THREE.Box3())); q.expandByPoint(v.fromArray(W, i * 3)); }
      const tags = new Map<number, Tag | null>(); boxes.forEach((q, r) => tags.set(r, beyond(kind, q) ? null : tagOf(kind, name, q)));
      const glow = name === 'lamp' ? GLOW.lamp : /^(screen|monitor)$/.test(name) ? GLOW.screen : 0, look: Look = glow ? 'glow' : WOOD.test(name) ? name as Look : /^book\d$/.test(name) ? 'books' : VIAL.test(name) ? 'vials' : 'misc', page = look === 'books' ? +name.slice(4) : 0;
      if (look === 'books') books[page] = mt.map; else if (WOOD.test(name)) maps.set(name, mt.map);
      const tint = look === 'misc' || look === 'books' ? it.photos.tints[name] ?? [1, 1, 1] : [1, 1, 1], base = look === 'books' ? new THREE.Color(1, 1, 1) : name === 'door' ? new THREE.Color(0.36, 0.22, 0.12) : glow ? mt.emissive : mt.color, col = [Math.min(base.r * tint[0], 1), Math.min(base.g * tint[1], 1), Math.min(base.b * tint[2], 1)], rm = glow ? [glow, 0] : look === 'vials' ? [mt.opacity, 0] : [mt.roughness + (look === 'misc' && isPlain(name) ? 2 : 0), mt.metalness]; if (look === 'vials' && mt.opacity < 0.2) col.forEach((c, i) => { col[i] = Math.min(1, c * 2.4); });
      nm.getNormalMatrix(m.matrixWorld); const seen = new Map<Tag, Map<number, number>>();
      for (let i = 0; i < I.count; i += 3) {
        const tag = tags.get(root(id[I.getX(i)])); if (!tag) continue; const key = `${kind}|${tag}|${look}`; if (!piles.has(key)) piles.set(key, new Pile()); if (!seen.has(tag)) seen.set(tag, new Map()); const pile = piles.get(key)!, own = seen.get(tag)!; b.makeEmpty();
        for (let j = 0; j < 3; j++) {
          const k = I.getX(i + j); let to = own.get(k); b.expandByPoint(v.fromArray(W, k * 3));
          if (to === undefined) {
            own.set(k, (to = pile.pos.length / 3)); pile.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); pile.nor.push(v.x, v.y, v.z); const u = U ? U.getX(k) : 0, w = U ? U.getY(k) : 0;
            if (look === 'books') pile.uv.push((page % BOOK_COLS + THREE.MathUtils.clamp(u, 0.02, 0.98)) / BOOK_COLS, (Math.floor(page / BOOK_COLS) + THREE.MathUtils.clamp(w, 0.02, 0.98)) / BOOK_ROWS); else pile.uv.push(u, w);
            pile.col.push(...col); pile.rm.push(...rm);
          }
          pile.idx.push(to);
        }
        if ((tag === 'big' || tag === 'fine') && b.max.y > 0.3 && b.min.y < 1.6 && b.max.y - b.min.y < 2.6) for (let a = Math.floor(b.min.x * 10 + 0.02); a <= Math.floor(b.max.x * 10 - 0.02); a++) for (let c = Math.floor(b.min.z * 10 + 0.02); c <= Math.floor(b.max.z * 10 - 0.02); c++) if (c <= 0) taken[kind].add(a * 1000 - c);
      }
    }
    for (const k of Object.keys(taken) as RoomSort[]) this.rects[k] = rectangles(taken[k]);
    this.letters(text, piles);
    piles.forEach((p, k) => { const [kind, tag, look] = k.split('|'), id = `${kind}|${tag}`; if (!p.idx.length) return; if (!this.sets.has(id)) this.sets.set(id, { parts: [], meshes: [] }); this.sets.get(id)!.parts.push({ look: look as Look, geo: p.build() }); });
    this.makeLooks(maps, books);
    it.group.traverse(o => (o as THREE.Mesh).geometry?.dispose());
  }

  /** Writing is modelled letter by letter (a million triangles). It is photographed once, straight on, and hung as a few panes. */
  private atlas!: THREE.WebGLRenderTarget;
  private letters(text: Map<string, THREE.Mesh[]>, piles: Map<string, Pile>) {
    const W = 4096, H = 3072, r = this.renderer, was = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ac = r.autoClear;
    this.atlas = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8 });
    const items = [...text].flatMap(([key, list]) => {
      const [kind, axis, s] = key.split('|'), b = new THREE.Box3(), q = new THREE.Box3(); let tall = 0; for (const m of list) { q.setFromObject(m, true); tall = Math.max(tall, q.max.y - q.min.y); b.union(q); } b.expandByScalar(0.012);
      const wide = axis === 'x' ? b.max.z - b.min.z : b.max.x - b.min.x, high = b.max.y - b.min.y, ppm = Math.min(tall < 0.05 ? 1500 : tall < 0.12 ? 1000 : 620, 4080 / wide); 
      // what stands on the blackboard of a classroom differs from room to room (lessons.ts)
      if (kind === 'class' && axis === 'x' && b.min.x > 0 && b.min.x < 1 && b.min.y < 1.5) { const k = 'class|big|lesson', p = piles.get(k) ?? new Pile(); piles.set(k, p); const n = p.pos.length / 3, [u0, v0, u1, v1] = lessonUV(s === 's');
        for (const [z, y, u, v] of [[b.max.z, b.min.y, u0, v0], [b.min.z, b.min.y, u1, v0], [b.min.z, b.max.y, u1, v1], [b.max.z, b.max.y, u0, v1]]) { p.pos.push(b.max.x - 0.012, y, z); p.nor.push(1, 0, 0); p.uv.push(u, v); p.col.push(1, 1, 1); p.rm.push(s === 's' ? 1 : 0, 0); } p.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); return []; }
      if (beyond(kind as RoomSort, b)) return [];
      return { kind: kind as RoomSort, axis, glow: s === 's', list, b, wide, high, w: Math.ceil(wide * ppm), h: Math.ceil(high * ppm), x: 0, y: 0 };
    }).sort((a, b) => b.h - a.h);
    let x = 0, y = 0, row = 0; for (const i of items) { if (x + i.w > W) { x = 0; y += row + 8; row = 0; } i.x = x; i.y = y; x += i.w + 8; row = Math.max(row, i.h); }
    if (y + row > H) console.warn('writing does not fit its picture', y + row);
    const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(), flat = new Map<THREE.Material, THREE.ShaderMaterial>(), paste = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = texture2D(t, u); }' }), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paste), cs = new THREE.Scene(); sheet.frustumCulled = false; cs.add(sheet);
    r.setClearColor(0, 0); r.autoClear = false; r.setRenderTarget(this.atlas); r.clear();
    for (const i of items) {
      const c = i.b.getCenter(new THREE.Vector3()), back = i.axis === 'x' && c.x - ROOM_SPEC[i.kind].x0 > 5, dir = i.axis === 'x' ? new THREE.Vector3(back ? -1 : 1, 0, 0) : new THREE.Vector3(0, 0, 1); // where the reader stands
      cam.left = -i.wide / 2; cam.right = i.wide / 2; cam.top = i.high / 2; cam.bottom = -i.high / 2; cam.near = 0.1; cam.far = 2; cam.position.copy(c).add(dir); cam.lookAt(c); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); s.clear();
      for (const m of i.list) {
        const k = m.material as THREE.MeshStandardMaterial; if (!flat.has(k)) flat.set(k, new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, uniforms: { c: { value: (k.color.r + k.color.g + k.color.b > 0.05 ? k.color : k.emissive).clone() } }, vertexShader: 'void main(){ gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(sqrt(c), 1.0); }' }));
        const o = new THREE.Mesh(m.geometry, flat.get(k)!); o.matrixAutoUpdate = false; o.matrix.copy(m.matrixWorld); o.frustumCulled = false; s.add(o);
      }
      const rt = new THREE.WebGLRenderTarget(i.w, i.h, { samples: 4, depthBuffer: false }); r.setRenderTarget(rt); r.clear(); r.render(s, cam);
      this.atlas.viewport.set(i.x, i.y, i.w, i.h); paste.uniforms.t.value = rt.texture; r.setRenderTarget(this.atlas); r.render(cs, cam); rt.dispose();
      const R = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir), key = `${i.kind}|${i.axis === 'z' && i.kind !== 'office' ? 'board' : 'big'}|text`, face = i.axis === 'x' ? (back ? i.b.min.x : i.b.max.x) - dir.x * 0.012 : i.b.max.z - 0.012; if (!piles.has(key)) piles.set(key, new Pile()); const p = piles.get(key)!, o = p.pos.length / 3;
      for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = c.clone().addScaledVector(R, a * i.wide / 2); q.y += d * i.high / 2; if (i.axis === 'x') q.x = face; else q.z = face; p.pos.push(q.x, q.y, q.z); p.nor.push(dir.x, dir.y, dir.z); p.uv.push((i.x + (a + 1) / 2 * i.w) / W, (i.y + (d + 1) / 2 * i.h) / H); p.col.push(1, 1, 1); p.rm.push(i.glow ? 1 : 0, 0); }
      p.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    this.atlas.viewport.set(0, 0, W, H); r.setRenderTarget(was); r.setClearColor(cc, ca); r.autoClear = ac; flat.forEach(m => m.dispose()); sheet.geometry.dispose(); paste.dispose();
  }

  private finish<T extends THREE.MeshStandardMaterial>(m: T, pictures: boolean) { this.lights.patch(m); if (pictures) this.photos.patch(m); this.lit.push(m); if (this.probe) m.envMap = this.probe.texture; return softShade(m); }
  private std(name: string, p: THREE.MeshStandardMaterialParameters) { const m = new THREE.MeshStandardMaterial({ envMapIntensity: 0.5, side: THREE.DoubleSide, ...p }); m.name = name; return m; }
  private makeLooks(maps: Map<string, THREE.Texture | null>, books: (THREE.Texture | null)[]) {
    /** roughness and metalness (or glow) come with the corners, so that all plain parts are one draw */
    const cornered = (m: THREE.MeshStandardMaterial, key: string, ...swap: [string, string][]) => {
      m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRm; varying vec2 vRm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = aRm;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRm;'); for (const [a, b] of swap) sh.fragmentShader = sh.fragmentShader.replace(a, b); };
      m.customProgramCacheKey = () => 'corner' + key; return m; };
    const L = this.looks, SHINE: Record<string, [number, number]> = { floor_tile: [0.2, 0.9], desk_top: [0.38, 0.5], chair_seat: [0.38, 0.5], podium: [0.3, 0.5], chalkboard: [0.9, 0.2], backboard: [0.9, 0.2] };
    L.set('misc', this.finish(cornered(this.std('misc', { vertexColors: true }), 'm', ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mod(vRm.x, 2.0); // 2 more: not in the pictures'], ['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vRm.y;']), true));
    maps.forEach((map, k) => L.set(k as Look, this.finish(this.std(k, { map, roughness: SHINE[k][0], envMapIntensity: SHINE[k][1] }), true)));
    const c = document.createElement('canvas'); c.width = BOOK_COLS * 256; c.height = BOOK_ROWS * 256; const g = c.getContext('2d')!; books.forEach((t, i) => t && g.drawImage(t.image as CanvasImageSource, i % BOOK_COLS * 256, (BOOK_ROWS - 1 - Math.floor(i / BOOK_COLS)) * 256, 256, 256)); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    L.set('books', this.finish(this.std('books', { map, vertexColors: true, roughness: 0.55 }), true));
    // bottles and beakers: clear face on, denser and shinier towards the rim
    L.set('vials', this.finish(cornered(this.std('beaker', { vertexColors: true, roughness: 0.06, transparent: true, envMapIntensity: 1 }), 'v', ['#include <opaque_fragment>', `{ float rim = 1.0 - abs(dot(normalize(vViewPosition), normal)); diffuseColor.a = clamp(vRm.x + 0.45 * pow(rim, 2.5) + dot(totalSpecular, vec3(0.6)) / max(1.0, dot(outgoingLight, vec3(0.6))), 0.0, 0.95); }\n#include <opaque_fragment>`]), false));
    L.set('glow', this.finish(cornered(this.std('screen', { color: 0x050505, vertexColors: true, emissive: 0xffffff, roughness: 0.3 }), 'g', ['#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb * vRm.x;\n#include <emissivemap_fragment>']), false));
    L.set('lesson', this.lessons());
    L.set('text', this.finish(cornered(this.std('screen_text', { map: this.atlas.texture, transparent: true, emissive: 0xffffff, roughness: 0.95, envMapIntensity: 0.1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 't',
      ['#include <map_fragment>', 'vec4 ink = texture2D(map, vMapUv); diffuseColor = vec4(ink.rgb / max(ink.a, 0.01), ink.a); diffuseColor.rgb *= diffuseColor.rgb;'], ['#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vRm.x; diffuseColor.rgb *= 1.0 - vRm.x;\n#include <emissivemap_fragment>']), false));
  }

  /** one of ten lessons, chosen by where the room is: neighbours next door and above have others */
  private lessons() {
    const m = this.std('screen_text', { map: lessonSheet(), transparent: true, emissive: 0xffffff, roughness: 0.95, envMapIntensity: 0.1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRm; varying vec2 vRm;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vRm = aRm; { vec3 at = instanceMatrix[3].xyz; float k = mod(floor(at.x / 9.9 + 0.5) + 3.0 * floor(at.y / 3.4 + 0.5) + 7.0 * floor(at.z / 7.9 + 0.5) + 1000.0, 10.0); ${LESSON_STEP} }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRm;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vRm.x * 0.42; diffuseColor.rgb *= 1.0 - vRm.x;\n#include <emissivemap_fragment>');
    };
    m.customProgramCacheKey = () => 'lesson'; return this.finish(m, false);
  }

  private dock = new THREE.Scene(); private berth = new THREE.WebGLRenderTarget(1, 1); private plain = new THREE.MeshBasicMaterial();
  /** Sends a finished shape to the graphics card without drawing anything, two megabytes or one list of numbers at a time (yields how many bytes went). The page's own copy is let go: nothing asks for it again. */
  *send(m: THREE.Mesh): Generator<number> {
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return; const r = this.renderer; let sum = 0; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); // cannot be worked out afterwards
    const flush = (g: THREE.BufferGeometry) => { const x = new THREE.Mesh(g, this.plain), was = r.getRenderTarget(); x.frustumCulled = false; g.boundingSphere = new THREE.Sphere(); g.setDrawRange(0, 0); this.dock.add(x); r.setRenderTarget(this.berth); r.render(this.dock, this.eye); r.setRenderTarget(was); this.dock.clear(); for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); /* the lists stay on the card for the real shape */ g.dispose(); };
    let g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(m.geometry.attributes) as [string, THREE.BufferAttribute][]) { sum += a.array.byteLength; a.onUpload(() => { a.array = new Float32Array(0); }); g.setAttribute(k, a); if (sum > 2e6) { flush(g); yield sum; g = new THREE.BufferGeometry(); sum = 0; } }
    if (sum) { flush(g); yield sum; } const map = (m.material as THREE.MeshStandardMaterial).map; if (map && !this.sent.has(map)) { this.sent.add(map); r.initTexture(map); yield ENOUGH; }
  }
  private sent = new WeakSet<THREE.Texture>();
  private eye = new THREE.PerspectiveCamera();

  /* ---------------- rooms ---------------- */
  /** Furnishes these rooms (replaces the ones placed before). The first `near` of them also get books, bottles and paper; sort them by distance.
      `more`: rooms round about that are out of view or one too many. They only go into the shadow map, so that it still holds when the visitor turns round. */
  place(kind: RoomSort, rooms: Placement[], near: number, more: Placement[] = []) {
    for (const [k, s] of this.sets) if (k.startsWith(kind + '|')) { for (const m of s.meshes) { this.group.remove(m); const g = m.geometry; for (const k of Object.keys(g.attributes)) if (k !== 'aFit' && k !== 'aLit') g.deleteAttribute(k); g.setIndex(null); /* the shapes are shared and stay on the graphics card: disposing of them here sent five megabytes there again at every change of rooms */ g.dispose(); m.dispose(); } s.meshes = []; }
    this.rooms.delete(kind); this.shown.delete(kind); if (!rooms.length && !more.length) return;
    const ball = (r: Placement): Ball => { const L = lengthOf(kind, r.fit), D = r.fit[2] * ROOM_D; return { c: new THREE.Vector3(L / 2, r.fit[1] / 2, -D / 2).applyMatrix4(r.m), r: Math.hypot(L, r.fit[1], D) / 2 + 0.3, id: [kind, r.flip, ...[12, 13, 14].map(i => r.m.elements[i].toFixed(1))].join(' ') }; };
    this.rooms.set(kind, { list: rooms, near: Math.min(near, rooms.length), at: rooms.map(ball), moreAt: more.map(ball), tail: new Map() }); const tail = this.rooms.get(kind)!.tail;
    const put = (tag: Tag, at: Spot[], shown = at.length) => { // `shown` of them are in the picture, the others behind them are only for the shadow map
      const s = this.sets.get(`${kind}|${tag}`), n = at.length; if (!s || !n) return; const [mats, fit, lit] = [16, 4, 4].map(w => new THREE.InstancedBufferAttribute(new Float32Array(n * w), w)); at.forEach((a, i) => { a.m.toArray(mats.array, i * 16); fit.set(a.fit, i * 4); lit.set(a.lit, i * 4); });
      for (const p of s.parts) {
        const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(p.geo.attributes)) g.setAttribute(k, a); g.setIndex(p.geo.index); if (!p.geo.boundingSphere) p.geo.computeBoundingSphere(); g.boundingSphere = p.geo.boundingSphere; /* or every change of rooms measured all the furniture again */ g.setAttribute('aFit', fit); g.setAttribute('aLit', lit);
        const mesh = new THREE.InstancedMesh(g, this.looks.get(p.look)!, 0); mesh.instanceMatrix = mats; mesh.count = shown; mesh.name = `kit_${kind}_${tag}_${p.look}`; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = tag !== 'small' && tag !== 'board' && tag !== 'pot' && p.look !== 'text' && p.look !== 'lesson' && p.look !== 'glow'; mesh.customDepthMaterial = this.shade; if (mesh.castShadow) { let kept = 0; mesh.onBeforeShadow = () => { kept = mesh.count; mesh.count = mesh.userData.cast ?? kept; }; mesh.onAfterShadow = () => { mesh.count = kept; }; } mesh.renderOrder = p.look === 'text' || p.look === 'lesson' ? 2 : p.look === 'vials' ? 3 : 1; /* after the facades: what they hide costs nothing */ s.meshes.push(mesh); this.group.add(mesh);
      }
    };
    const spot = (r: Placement): Spot => ({ m: r.m, fit: r.fit, lit: [...r.lit, r.flip ? 1 : 0] }), plain = rooms.map(spot), others = more.map((r, room) => ({ ...spot(r), room }));
    for (const tag of ['big', 'fine'] as Tag[]) { put(tag, [...plain, ...others], plain.length); tail.set(tag, { from: plain.length, spots: others }); }
    put('small', plain.slice(0, near)); put('board', plain.filter((_, i) => rooms[i].board));
    // curtains hang on the bright side, which is z = 0 in the kit: a flipped room gets them turned about its middle
    const curtains = (r: Placement): Spot[] => { const L = lengthOf(kind, r.fit), turned = r.m.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(L, 0, -r.fit[2] * ROOM_D)); return (r.curtains ?? []).map(x => ({ m: r.flip ? shift(turned, L - x - cx) : shift(r.m, x - cx), fit: [1, r.fit[1], 1, 0] as Fit, lit: [...r.lit, 0] })); };
    const pots: Spot[] = [], cx = this.middle(kind, 'curtain'), px = this.middle(kind, 'pot'), shift = (m: THREE.Matrix4, x: number, y = 0) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0));
    rooms.slice(0, near).forEach(r => { for (const [x, y] of r.pots ?? []) pots.push({ m: shift(r.m, x - px, y - 0.9), fit: [1, r.fit[1], 1, 0], lit: [...r.lit, 0] }); });
    const hang = rooms.flatMap(curtains), hidden = more.flatMap((r, room) => curtains(r).map(c => ({ ...c, room }))); tail.set('curtain', { from: hang.length, spots: hidden });
    put('curtain', [...hang, ...hidden], hang.length); put('pot', pots);
  }
  private middle(kind: RoomSort, tag: Tag) { const b = new THREE.Box3(); for (const p of this.sets.get(`${kind}|${tag}`)?.parts ?? []) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); } return b.isEmpty() ? 0 : (b.min.x + b.max.x) / 2 - ROOM_SPEC[kind].x0; }

  /** how far off table legs and the like are drawn, metres */
  reach = 45;
  /** the rooms whose furniture is in the shadow map as it was last drawn */
  private cast = new Map<string, Ball>();
  /** `rim`: metres a room has to reach into the picture. enter.ts judges by a slightly smaller ball: a room it leaves out at the very edge does not count as cleared */
  private sees(a: Ball, rim = 0) { return this.view.intersectsSphere(this.ball.set(a.c, a.r - rim)); }
  /** Turning round furnishes other rooms while the shadow map stays. It is drawn again only when a room in view is missing from it, or a near one in view
      has been cleared: doing so for every change of rooms would mean the whole campus many times in one turn of the head. Further off, where only so many
      rooms are furnished, the shadows of desks in an empty room are not noticed. */
  private stale(eye: THREE.Vector3) {
    const here = new Set<string>();
    for (const r of this.rooms.values()) for (const a of r.at) { here.add(a.id); if (!this.cast.has(a.id) && this.sees(a)) return true; }
    for (const [id, a] of this.cast) if (!here.has(id) && a.c.distanceTo(eye) < NEARBY && this.sees(a, 1)) return true;
    return false;
  }
  /** the shadow map is about to be drawn: every furnished room goes in, and those that turning round will bring into view */
  private gather(eye: THREE.Vector3) {
    this.cast.clear();
    for (const [kind, r] of this.rooms) {
      for (const a of r.at) this.cast.set(a.id, a); const out = r.moreAt.map(a => a.c.distanceTo(eye) >= NEARBY || !this.sees(a, 1)); r.moreAt.forEach((a, i) => { if (out[i]) this.cast.set(a.id, a); });
      for (const [tag, t] of r.tail) {
        const s = this.sets.get(`${kind}|${tag}`); if (!s?.meshes.length) continue; const M = s.meshes[0].instanceMatrix, { aFit, aLit } = s.meshes[0].geometry.attributes as Record<string, THREE.InstancedBufferAttribute>; let n = t.from;
        for (const p of t.spots) if (out[p.room]) { p.m.toArray(M.array, n * 16); aFit.set(p.fit, n * 4); aLit.set(p.lit, n * 4); n++; }
        M.needsUpdate = aFit.needsUpdate = aLit.needsUpdate = true; for (const m of s.meshes) m.userData.cast = n;
      }
    }
  }
  /** Call before every frame: only rooms in view are drawn. While a shadow map is due all of them are. */
  private view = new THREE.Frustum(); private pv = new THREE.Matrix4(); private ball = new THREE.Sphere(); private shown = new Map<string, string>();
  cull(cam: THREE.Camera) {
    cam.updateMatrixWorld(); this.view.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld); if (this.stale(eye)) this.renderer.shadowMap.needsUpdate = true;
    const all = this.renderer.shadowMap.needsUpdate; if (all) this.gather(eye);
    for (const [kind, r] of this.rooms) {
      const sees = r.at.map(a => all || this.sees(a)), close = r.at.map(a => all || a.c.distanceTo(eye) - a.r < this.reach), key = sees.map((s, i) => (s ? close[i] ? 2 : 1 : 0)).join('') + (all ? 'all' : ''); if (this.shown.get(kind) === key) continue; this.shown.set(kind, key);
      for (const tag of ['big', 'fine', 'small'] as Tag[]) {
        const s = this.sets.get(`${kind}|${tag}`); if (!s?.meshes.length) continue; const M = s.meshes[0].instanceMatrix, F = s.meshes[0].geometry.attributes.aFit as THREE.InstancedBufferAttribute, L = s.meshes[0].geometry.attributes.aLit as THREE.InstancedBufferAttribute; let n = 0;
        r.list.forEach((p, i) => { if (!sees[i] || (tag === 'small' && i >= r.near) || (tag !== 'big' && !close[i])) return; p.m.toArray(M.array, n * 16); F.set(p.fit, n * 4); L.set([...p.lit, p.flip ? 1 : 0], n * 4); n++; }); M.needsUpdate = F.needsUpdate = L.needsUpdate = true; for (const m of s.meshes) { m.count = n; m.visible = n > 0 || all; }
      }
    }
  }

  /* ---------------- light ---------------- */
  /** after a change of hour or season; the first call takes the environment, later ones may leave it out */
  light(env?: Environment) {
    if (env) this.env = env; const E = this.env; if (!E || !this.lights.ready) return; const p = E.painted, L = this.lights, dusk = THREE.MathUtils.smoothstep(E.night, 0, 0.6), lamp = new THREE.Color(0.97, 0.98, 0.95).multiplyScalar(5.5);
    L.set(E.hour, p.sky, p.sun, lamp, E.night > 0.5 ? 0.3 : 1); const e = roomView.e.value = THREE.MathUtils.lerp(0.30, 0.31, dusk) / L.mean;
    this.pane.low.value.copy(p.horizon); this.pane.up.value.copy(p.zenith); this.pane.own.value.copy(p.sky).multiplyScalar(0.12).add(lamp.multiplyScalar(0.03)).multiplyScalar(e);
    this.box.paint(L, p.sky, p.sun, e); const next = this.pm.fromScene(this.box.scene, 0.012, 0.05, 40); for (const m of this.lit) m.envMap = next.texture; this.probe?.dispose(); this.probe = next;
  }
  /** Light for somebody in a furnished room. point: unfitPoint() of the head or chest; col is the light, dir the way it comes from in the cell's frame. Feed both to
      glowOn() in core/live.ts (with a normal: the light on that face alone). */
  sample(point: THREE.Vector3, normal?: THREE.Vector3, lit?: [number, number, number], flip = false) { const s = this.lights.sample(point, lit, flip); if (normal) s.col.multiplyScalar(Math.max(1 + 2 * s.dir.dot(normal), 0.12)); return s; }
  /** the same for corridors, halls and stairs (mode 2 of the shell); point in the cell's own metres */
  hall(point: THREE.Vector3, lit: [number, number, number]) { return this.lights.hall(point, lit); }
  /** ground taken up by furniture, [x0, z0, x1, z1] in kit coordinates */
  solids(kind: RoomSort) { return this.rects[kind]; }

  /* ---------------- what the shells are made of ---------------- */
  surface(name: Surface): THREE.Material {
    let m = this.surfaces.get(name); if (m) return m; const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
    if (isFabric(name)) m = this.finish(fabric(name, p => this.std(name, p)), false);
    else if (name === 'floor') m = this.finish(this.std('floor_tile', { color: C(0.33, 0.32, 0.31), roughness: 0.2, envMapIntensity: 0.9 }), true);
    else if (name === 'corridorFloor') m = this.finish(this.std('corridor_tile', { color: C(0.29, 0.28, 0.26), roughness: 0.42, envMapIntensity: 0.6 }), true);
    else if (name === 'wall') m = this.finish(this.std('wall', { color: C(0.88, 0.88, 0.85), roughness: 0.85 }), true);
    else if (name === 'corridorWall') m = this.finish(this.std('corr_wall', { color: C(0.86, 0.86, 0.83), roughness: 0.85 }), true);
    else if (name === 'ceiling') m = this.finish(this.std('ceiling', { color: C(0.9, 0.9, 0.88), roughness: 0.9 }), true);
    else if (name === 'door') m = this.finish(this.std('door', { color: C(0.5, 0.32, 0.19), roughness: 0.35 }), true);
    else if (name === 'stair') m = this.finish(this.std('stair', { color: C(0.29, 0.28, 0.26), roughness: 0.5, envMapIntensity: 0.4 }), true);
    else if (name === 'frame') m = this.finish(this.std('frame', { color: C(0.66, 0.67, 0.67), roughness: 0.35, metalness: 0.1 }), false);
    else if (name === 'rail') m = this.finish(this.std('rail', { color: C(0.62, 0.63, 0.64), roughness: 0.28, metalness: 0.9, envMapIntensity: 1 }), false);
    else if (name === 'plain') m = this.finish(this.std('plain', { vertexColors: true, roughness: 0.55 }), false);
    else if (name === 'mirror') m = this.finish(this.std('mirror', { color: C(0.5, 0.56, 0.58), roughness: 0.42, metalness: 0.25, envMapIntensity: 0.45 }), false);
    else if (name === 'lamp') m = this.finish(this.std('lamp', { color: 0x0a0a0a, emissive: C(1, 0.97, 0.92), emissiveIntensity: GLOW.lamp }), false);
    else if (name === 'wc') {
      const w = this.std('wc', { color: C(0.72, 0.73, 0.72), roughness: 0.18, envMapIntensity: 0.8 });
      w.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 fn = abs(normalize(cross(dFdx(vRoomP), dFdy(vRoomP)) + vec3(0.0, 1e-12, 0.0))); bool low = fn.y > 0.5; vec2 q = (low ? vRoomP.xz : fn.x > 0.5 ? vRoomP.zy : vRoomP.xy) / 0.3, d = min(fract(q), 1.0 - fract(q)), w = fwidth(q), e = clamp((d - 0.006) / max(w, 1e-4), 0.0, 1.0);
          diffuseColor.rgb *= mix(0.62, 1.0, mix(min(e.x, e.y), 0.96, clamp(max(w.x, w.y) * 6.0, 0.0, 1.0))) * (0.96 + 0.06 * fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 43758.5)) * (low ? 0.62 : 1.0); }`); };
      w.customProgramCacheKey = () => 'wc'; m = this.finish(w, false);
    } else m = new THREE.ShaderMaterial({ // a pane: nearly clear, more of a mirror at a low angle; the campus and the room behind it keep their marks
      name: 'pane', uniforms: { ...this.pane, ex: roomView.exposure, within: roomView.inside }, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW, vN; uniform vec3 low, up, own; uniform float ex, within; void main(){ vec3 n = normalize(vN), r = normalize(vW - cameraPosition); if (dot(n, r) > 0.0) n = -n; float f = 0.05 + 0.80 * pow(1.0 - max(dot(-r, n), 0.0), 4.0); vec3 q = reflect(r, n);
        vec3 sky = mix(low, up, 1.0 - exp(-max(q.y, 0.0) * 3.2)) * (q.y > 0.0 ? 1.0 : 0.45) * 0.42 / max(ex, 0.05); gl_FragColor = vec4(mix(sky, own, within) * f, f * 0.9 + 0.02); }` });
    this.surfaces.set(name, m); return m;
  }
  /** One of everything the rooms are made of, a piece at a time, for `warm`: a shader that is only asked for when its room comes into sight stops the picture for some 90 ms on a real graphics card. */
  *samples(): Generator<THREE.Mesh> {
    const box = new THREE.BoxGeometry(), names: Record<Surface, 1> = { floor: 1, corridorFloor: 1, wall: 1, corridorWall: 1, ceiling: 1, door: 1, stair: 1, frame: 1, rail: 1, plain: 1, lamp: 1, mirror: 1, wc: 1, glass: 1, oak: 1, cloth: 1, steel: 1, stone: 1, glow: 1 };
    const one = (m: THREE.Mesh) => { m.receiveShadow = true; return m; };
    for (const n of Object.keys(names) as Surface[]) yield one(new THREE.Mesh(box, this.surface(n)));
    for (const m of this.looks.values()) yield one(new THREE.InstancedMesh(box, m, 1));
    yield one(new THREE.Mesh(box, this.plate ??= this.textured(blank())));
  }
  /** never shown; while it is there the shader of all plates and boards is kept */ private plate: THREE.Material | null = null;
  /** door plates and notice boards: a colour picture on plain uvs */
  textured(map: THREE.Texture, p: THREE.MeshStandardMaterialParameters = {}) { return this.finish(this.std('plate', { map, roughness: 0.5, ...p }), false); }
}

/** covers a set of 10 cm floor cells with few rectangles */
function rectangles(cells: Set<number>) {
  const out: number[][] = [], left = new Set(cells), has = (a: number, c: number) => left.has(a * 1000 - c), list = [...cells].map(k => { const a = Math.floor((k + 0.5) / 1000); return [a, a * 1000 - k]; }).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  for (const [a, c] of list) {
    if (!has(a, c)) continue; let c1 = c, a1 = a; while (has(a, c1 + 1)) c1++;
    grow: for (;;) { for (let k = c; k <= c1; k++) if (!has(a1 + 1, k)) break grow; a1++; }
    for (let i = a; i <= a1; i++) for (let k = c; k <= c1; k++) left.delete(i * 1000 - k); out.push([a / 10, c / 10, (a1 + 1) / 10, (c1 + 1) / 10]);
  }
  return out;
}

/** What shiny things indoors mirror: a plain model of the room, 10 × 3.5 × 8 m around its middle, painted with the light of the hour. */
type Paint = (c: THREE.Color, l: RoomLight, sky: THREE.Color, sun: THREE.Color, e: number) => void;
function mirrorRoom() {
  const scene = new THREE.Scene(), items: { m: THREE.MeshBasicMaterial; paint: Paint }[] = [];
  const pane = (w: number, h: number, x: number, y: number, z: number, face: 'x' | 'y' | 'z', paint: Paint) => { const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, fog: false }), q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(x - 5, y - 1.7, z + 4); if (face === 'x') q.rotation.y = Math.PI / 2; if (face === 'y') q.rotation.x = Math.PI / 2; scene.add(q); items.push({ m, paint }); };
  /** a surface of that colour under the traced light in front of it */
  const lit = (r: number, g: number, b: number, p: [number, number, number], n: [number, number, number]): Paint => (c, l) => { const s = l.sample(new THREE.Vector3(...p)), k = Math.max(1 + 2 * s.dir.dot(new THREE.Vector3(...n)), 0.12); c.setRGB(r * s.col.r * k, g * s.col.g * k, b * s.col.b * k); };
  const glow = (r: number, g: number, b: number, k: number): Paint => (c, _l, _s, _d, e) => { c.setRGB(r * k / e, g * k / e, b * k / e); }, out = (a: number, b: number): Paint => (c, _l, s, d) => { c.setRGB(s.r * a + d.r * b, s.g * a + d.g * b, s.b * a + d.b * b); };
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const x = 1 + i * 2, z = -1 - j * 2; pane(2, 2, x, 0, z, 'y', lit(0.3, 0.29, 0.28, [x, 0.3, z], [0, 1, 0])); pane(2, 2, x, 3.5, z, 'y', lit(0.74, 0.74, 0.72, [x, 3.2, z], [0, -1, 0])); }
  for (let i = 0; i < 5; i++) { const x = 1 + i * 2; pane(2, 1.2, x, 0.6, 0, 'z', lit(0.36, 0.52, 0.4, [x, 0.8, -0.3], [0, 0, -1])); pane(2, 2.3, x, 2.35, 0, 'z', lit(0.75, 0.76, 0.74, [x, 2.6, -0.3], [0, 0, -1])); pane(2, 1.2, x, 0.6, -8, 'z', lit(0.36, 0.52, 0.4, [x, 0.8, -7.7], [0, 0, 1])); pane(2, 2.3, x, 2.35, -8, 'z', lit(0.76, 0.77, 0.75, [x, 2.3, -7.7], [0, 0, 1])); }
  for (let j = 0; j < 4; j++) { const z = -1 - j * 2; for (const [x, n] of [[0, 1], [10, -1]]) { pane(2, 1.2, x, 0.6, z, 'x', lit(0.36, 0.52, 0.4, [x + n * 0.3, 0.8, z], [n, 0, 0])); pane(2, 2.3, x, 2.35, z, 'x', lit(0.76, 0.77, 0.75, [x + n * 0.3, 2.3, z], [n, 0, 0])); } }
  pane(5.9, 1.3, 0.06, 1.65, -4, 'x', lit(0.05, 0.12, 0.09, [0.4, 1.6, -4], [1, 0, 0])); pane(2, 1.2, 0.09, 1.62, -4, 'x', glow(0.18, 0.48, 0.99, 0.42)); pane(5.6, 1.3, 9.95, 2.1, -4, 'x', lit(0.05, 0.12, 0.09, [9.6, 2, -4], [-1, 0, 0])); pane(6.9, 1.1, 9.6, 0.6, -4, 'x', lit(0.3, 0.45, 0.65, [9.3, 0.8, -4], [-1, 0, 0]));
  for (let i = 0; i < 3; i++) { const x = 1.67 + i * 3.33; pane(2.4, 1, x, 2.4, -0.03, 'z', out(1.05, 0.1)); pane(2.4, 0.95, x, 1.42, -0.03, 'z', out(0.55, 0.16)); for (const z of [-1.33, -4, -6.67]) pane(1.2, 0.14, 2.5 + i * 3, 3.45, z, 'y', glow(1, 0.97, 0.92, 1.8)); }
  for (const x of [3.4, 6.6]) pane(2, 1.2, x, 1.95, -7.97, 'z', out(0.35, 0)); // panes to the corridor
  for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const x = 1.95 + i, z = [-1.4, -3.2, -4.9, -6.7][j]; pane(0.5, 1.2, x, 0.76, z, 'y', lit(0.6, 0.45, 0.26, [x, 1, z], [0, 1, 0])); }
  return { scene, paint(l: RoomLight, sky: THREE.Color, sun: THREE.Color, e: number) { for (const i of items) i.paint(i.m.color, l, sky, sun, e); } };
}

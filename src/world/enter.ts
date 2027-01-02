import * as THREE from 'three';
import { SIDES, cores, openHulls, storeyY, type Hull } from './hulls';
import { type Cell, type Gap, type Plan } from './plan';
import { Shell, isWay, spent, type Surf } from './shell';
import { boardSheet, boardUV } from './boards';
import { cardSheet, cardUV } from './suitelook';
import { byRange, joined } from '../core/ranges';
import { PHONE } from '../core/lite';
import { ENOUGH, roomOf, type Kit, type RoomSort } from './kit';

/* The buildings can be entered: the few nearest ones get their real rooms (shell.ts) and furniture (kit.ts), storey by storey so
   nothing stops while walking up to them. Inside, rooms are cells and doors and windows the portals between them: only what an opening
   lets the visitor see is furnished (the cell-and-portal scheme of Teller and Funkhouser's architectural walkthroughs). */
type Active = { plan: Plan; group: THREE.Group; /** what is left to build, step by step; null once the house stands */ work: Generator<number | void> | null; plate?: { tex: THREE.CanvasTexture; mat: THREE.Material }; at: number; /** walls and floors of the storeys so far, by material */ walls: Map<string, THREE.BufferGeometry[]> };
const PEOPLED = new Set(['class', 'lab', 'office', 'read', 'art', 'mess', 'bureau']);
const NEAR = 46, FAR = 62, AHEAD = 110, MOST = 4, KEPT = 8; // KEPT: houses left behind whose walls are kept for the way back
const _p = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3(), _s = new THREE.Sphere(), _f = new THREE.Frustum(), _m = new THREE.Matrix4();

/** windows with nothing but solid building behind them: a dark pane keeps the eye from looking through the house */
const DARK = new THREE.MeshBasicMaterial({ color: 0x15191d, side: THREE.DoubleSide, fog: false });
function blind(plan: Plan) {
  const h = plan.hull, g = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), DARK, plan.covered.length), base = new THREE.Matrix4().makeRotationY(h.ry).setPosition(h.x, 0, h.z), m = new THREE.Matrix4(); g.frustumCulled = false; g.name = 'blind';
  plan.covered.forEach((o, i) => { const s = SIDES.find(q => h.holes[q].includes(o))!, a = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 }[s], r = (s === 's' || s === 'n' ? h.d : h.w) / 2 - h.t + 0.02; m.makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(o.k, o.y + o.h / 2, r)).scale(new THREE.Vector3(o.w + 0.04, o.h + 0.04, 1)); g.setMatrixAt(i, m.premultiply(base)); });
  return g;
}

/** the ground a house and its round parts cover, in the turn of the house: middle and half size */
function ground(p: Plan) {
  const h = p.hull, c = Math.cos(h.ry), s = Math.sin(h.ry), b = [-h.w / 2, h.w / 2, -h.d / 2, h.d / 2];
  for (const a of p.annexes ?? []) for (const x of [-a.hx, a.hx]) for (const z of [-a.hz, a.hz]) { _p.set(x, 0, z).applyMatrix4(a.frame); const dx = _p.x - h.x, dz = _p.z - h.z, u = c * dx - s * dz, v = s * dx + c * dz; b[0] = Math.min(b[0], u); b[1] = Math.max(b[1], u); b[2] = Math.min(b[2], v); b[3] = Math.max(b[3], v); }
  const u = (b[0] + b[1]) / 2, v = (b[2] + b[3]) / 2; return [h.x + c * u + s * v, h.z - s * u + c * v, (b[1] - b[0]) / 2 + 0.3, (b[3] - b[2]) / 2 + 0.3];
}

export class Enter {
  readonly group = new THREE.Group(); readonly plans: Plan[]; private active: Active[] = []; private kept: Active[] = []; 
  /** the furnished rooms in view, nearest first */
  rooms: Cell[] = []; here: { plan: Plan; cell: Cell | null } | null = null; changed = true; /** the rooms to be furnished are others, the walls are the same */ refit = false;
  onRooms: ((rooms: Cell[]) => void) | null = null;
  private key = '';
  constructor(private kit: Kit, plans: Plan[]) { this.plans = plans; this.group.name = 'rooms'; this.group.add(kit.group); }

  static far(plan: Plan, p: THREE.Vector3) { _p.copy(p).applyMatrix4(plan.inv); return Math.hypot(Math.max(0, Math.abs(_p.x) - plan.hx), Math.max(0, Math.abs(_p.z) - plan.hz)); }
  /** in the passage through the 教学楼, lit like a room though no cell of a plan */
  under(p: THREE.Vector3) { return p.x > 328 - 215 && p.x < 340 - 215 && p.z > 295.4 - 330 && p.z < 299.2 - 330 && p.y < 3.4; }
  cellAt(p: THREE.Vector3): { plan: Plan; cell: Cell | null } | null {
    for (const a of this.active) for (const x of a.plan.annexes ?? []) { _q.copy(p).applyMatrix4(x.inv); if (Math.abs(_q.x) > x.hx || Math.abs(_q.z) > x.hz || p.y < x.levels[0] || !x.within(_q.x, _q.z, p.y)) continue; let f = x.floors.length - 1; while (f && p.y < x.levels[f] - 0.4) f--; return { plan: x, cell: x.floors[f][0] }; }
    for (const a of this.active) { if (Enter.far(a.plan, p) > 0) continue; const f = a.plan.floors.findIndex((_, i) => p.y >= a.plan.levels[i] - 0.4 && p.y < (a.plan.levels[i + 1] ?? 1e9) - 0.4 + (i === a.plan.floors.length - 1 ? 1 : 0)); if (f < 0) return null; _q.copy(p).applyMatrix4(a.plan.inv);
      const under = f ? a.plan.floors[f - 1].find(c => c.H > c.rise && _q.x > c.x0 && _q.x < c.x1 && _q.z > c.z0 && _q.z < c.z1) : null; if (under) return { plan: a.plan, cell: under }; // a hall two storeys high
      return { plan: a.plan, cell: a.plan.floors[f].find(c => _q.x > c.x0 - 0.11 && _q.x < c.x1 + 0.11 && _q.z > c.z0 - 0.11 && _q.z < c.z1 + 0.11) ?? null }; }
    return null;
  }

  /** call every frame; at most one storey is built per call. `all`: every house near by is finished at once, 'one': only the nearest */
  update(cam: THREE.PerspectiveCamera, all: boolean | 'one' = false) {
    if (cam.position.distanceTo(this.was) < 3) this.way.lerp(_w.copy(cam.position).sub(this.was), 0.05); else this.way.set(0, 0, 0); this.was.copy(cam.position);
    const p = cam.position, near = this.plans.map(plan => ({ plan, d: Math.hypot(Enter.far(plan, p), Math.max(0, p.y - storeyY(plan.hull, plan.hull.floors) - 2) * 1.5) })).sort((a, b) => a.d - b.d);
    const keep = near.filter((n, i) => i < MOST && n.d < (this.active.some(a => a.plan === n.plan) ? FAR : NEAR));
    for (const a of [...this.active]) if (!keep.some(k => k.plan === a.plan)) this.close(a);
    for (const k of keep) if (!this.active.some(a => a.plan === k.plan)) {
      const old = this.kept.findIndex(a => a.plan === k.plan); if (old >= 0) { const [a] = this.kept.splice(old, 1); this.group.add(a.group); this.active.push(a); if (!a.work) { a.group.visible = true; this.swap(); this.changed = true; } continue; }
      const a = this.begin(k.plan); this.group.add(a.group); this.active.push(a); }
    // the nearest house first, a few thousandths of a second in every picture, so that nothing stops on the way to it; nobody ever stands in a house without floors and stairs (the camera may be some way behind)
    let busy = false; for (const { plan, d } of all === 'one' ? keep.slice(0, 1) : keep) { const a = this.active.find(q => q.plan === plan)!; if (!a.work) continue; this.work(a, !!all || d < 6, d < 20 ? 4 : 3.5); busy = true; if (!all) break; }
    if (!busy && !all && !PHONE) this.ahead(p, near);
    this.look(cam);
  }

  private work(a: Active, now: boolean, ms: number) {
    const end = performance.now() + ms; let sent = 0; for (;;) { const step = a.work!.next(); if (step.done) break; sent += step.value ?? 0; if (!now && (sent >= ENOUGH || performance.now() >= end)) break; }
  }
  /** With nothing left to do near by, the next houses are raised out of sight, those on the way first: they stand when one comes to them. */
  private was = new THREE.Vector3(1e9, 0, 0); private way = new THREE.Vector3();
  private ahead(p: THREE.Vector3, near: { plan: Plan; d: number }[]) {
    const soon = _w.copy(this.way).multiplyScalar(150).clampLength(0, 60).add(p), list = near.filter(n => n.d < AHEAD && !this.active.some(a => a.plan === n.plan)).map(n => ({ ...n, d: Math.min(n.d, Enter.far(n.plan, soon) + 10) })).sort((a, b) => a.d - b.d).slice(0, KEPT - 3);
    for (const { plan } of list) {
      let a = this.kept.find(k => k.plan === plan); if (a && !a.work) continue;
      if (!a) {
        if (this.kept.length >= KEPT) this.forget(list);
        a = this.begin(plan); this.kept.push(a);
      }
      return this.work(a, false, 2);
    }
  }
  /** Raises the houses that will be up for somebody at `at`, and the nearest to each of the places `one`, for so many milliseconds and out of sight, so that they need not be waited for later; true: they stand. */
  stand(at: THREE.Vector3, one: THREE.Vector3[], ms: number) {
    const want: { plan: Plan; d: number }[] = []; for (const p of [at, ...one]) for (const n of this.plans.map(plan => ({ plan, d: Enter.far(plan, p) })).sort((a, b) => a.d - b.d).slice(0, p === at ? MOST : 1)) if (n.d < NEAR && want.length < KEPT && !want.some(w => w.plan === n.plan)) want.push(n);
    for (const { plan } of want) {
      let a = this.active.find(q => q.plan === plan) ?? this.kept.find(q => q.plan === plan); if (a && !a.work) continue;
      if (!a) { if (this.kept.length >= KEPT) this.forget(want); a = this.begin(plan); this.kept.push(a); }
      this.work(a, false, ms); return false;
    }
    return true;
  }
  private begin(plan: Plan) { const g = new THREE.Group(); g.name = 'rooms ' + plan.hull.id; g.visible = false; const a: Active = { plan, group: g, work: null, at: 0, walls: new Map() }; a.work = this.raise(a); return a; }

  /** builds a house, the ground floor first, then up; every `yield` is a place to stop until the next picture (a number: so many bytes went to the graphics card). The made-up window rooms make way when all storeys stand */
  private *raise(a: Active): Generator<number | void> {
    for (let f = 0; f < a.plan.floors.length; f++) {
      const sh = new Shell(a.plan); for (const c of a.plan.floors[f]) { yield* sh.add(c); yield; } for (const x of a.plan.annexes ?? []) { x.raise(sh, f); yield; }
      for (const [name, g] of sh.build()) { if (name === 'glass') { const m = new THREE.Mesh(g, this.kit.surface(name)); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 2; a.group.add(m); continue; /* see-through: sorted storey by storey */ } let l = a.walls.get(name); if (!l) a.walls.set(name, l = []); l.push(g); }
      yield; if (sh.plates.length) { if (!a.plate) { a.plate = this.signs(a.plan); yield ENOUGH; } this.hang(a, sh.plates.flatMap(p => { const i = this.slots.get(a.plan.hull.id + p.name); return i === undefined ? [] : [{ ...p, uv: [(i % 8) / 8, 1 - (Math.floor(i / 8) + 1) / 16, (i % 8 + 1) / 8, 1 - Math.floor(i / 8) / 16] }]; }), f, a.plate.mat); }
      if (sh.prints.length && !this.sheet) { this.sheet = this.kit.textured(boardSheet()); yield ENOUGH; } if (sh.prints.length) this.hang(a, sh.prints.map(p => ({ ...p, uv: boardUV(p.name) })), f, this.sheet!);
      if (sh.cards.length && !this.cards) { this.cards = this.kit.textured(cardSheet()); yield ENOUGH; } if (sh.cards.length) this.hang(a, sh.cards.map(p => ({ ...p, uv: cardUV(p.name) })), f, this.cards!);
      yield;
    }
    yield* this.wall(a); a.group.add(blind(a.plan));
    for (const m of a.group.children as THREE.Mesh[]) yield* this.kit.send(m); // onto the graphics card piece by piece, or the first picture of the house would take it all at once
    a.work = null; if (this.active.includes(a)) { a.group.visible = true; this.swap(); this.changed = true; }
  }
  /** the storeys of a house in one mesh per material (a second one where they have very many corners, which would hold up a picture on their way to the graphics card): a fifth of the draw calls; storeys out of view are left out when it is drawn */
  private *wall(a: Active): Generator<number | void> {
    for (const [name, all] of a.walls) {
      const lots: THREE.BufferGeometry[][] = [[]]; let n = 0; for (const g of all) { const c = g.attributes.position.count; if (n && n + c > 2e5) { lots.push([]); n = 0; } lots.at(-1)!.push(g); n += c; }
      for (const list of lots) { const { geo, parts } = yield* joined(list), m = new THREE.Mesh(geo, this.kit.surface(name as Exclude<Surf, 'plate'>)); m.name = name; m.castShadow = name !== 'lamp'; m.receiveShadow = true; m.matrixAutoUpdate = false; byRange(m, parts); a.group.add(m); yield; }
      spent(all);
    }
    a.walls.clear();
  }
  private close(a: Active) { this.active.splice(this.active.indexOf(a), 1); this.group.remove(a.group); const stood = a.group.visible; a.group.visible = false; this.kept.push(a); if (this.kept.length > KEPT) this.forget(); if (stood) this.swap(); /* its rooms may stay in the shadow map until that is drawn again: they lie within the walls */ }
  /** the farthest of the houses kept makes room */
  private forget(but: { plan: Plan }[] = []) { const d = this.kept.map(a => but.some(b => b.plan === a.plan) ? -1 : Enter.far(a.plan, this.was)), i = d.indexOf(Math.max(...d)); this.drop(this.kept.splice(i, 1)[0]); }
  private drop(a: Active) { a.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); a.plate?.tex.dispose(); a.plate?.mat.dispose(); }
  /** the graphics card was lost and is back: the page keeps no copy of finished houses, so they are raised anew */
  afresh() { for (const a of [...this.active, ...this.kept]) { this.group.remove(a.group); a.group.visible = false; this.drop(a); } this.active = []; this.kept = []; this.swap(); this.changed = true; }
  private swap() {
    const up = this.active.filter(a => a.group.visible); for (const c of cores) c.mesh.visible = !up.some(a => a.plan.hull.id === c.hull);
    for (let i = 0; i < 4; i++) { const h = up[i]?.plan.hull, [x, z, w, d] = up[i] ? ground(up[i].plan) : [0, 0, -1, -1]; openHulls.uOpen.value[i].set(x, z, w, d); openHulls.uOpenR.value[i].set(h ? Math.cos(h.ry) : 1, h ? Math.sin(h.ry) : 0); }
  }

  /* door plates: one picture per building */
  private slots = new Map<string, number>();
  private signs(plan: Plan) {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d')!; const names = [...new Set(plan.floors.flat().map(q => q.board).filter(Boolean))].slice(0, 128); g.textAlign = 'center'; g.textBaseline = 'middle';
    names.forEach((n, i) => { const x = (i % 8) * 256, y = Math.floor(i / 8) * 64; this.slots.set(plan.hull.id + n, i); g.fillStyle = '#e9ecec'; g.fillRect(x, y, 256, 64); g.fillStyle = '#1f4e8c'; g.fillRect(x + 3, y + 3, 250, 58); g.fillStyle = '#fff'; g.font = `600 ${n.length > 8 ? 25 : 30}px "Microsoft YaHei", "PingFang SC", sans-serif`; g.fillText(n, x + 128, y + 34, 236); });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return { tex, mat: this.kit.textured(tex) };
  }
  private sheet: THREE.Material | null = null; private cards: THREE.Material | null = null;
  private hang(a: Active, list: { at: THREE.Matrix4; w: number; h: number; uv: number[] }[], f: number, mat: THREE.Material) {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], kit: number[] = [], lit: number[] = [], turn: number[] = [], v = new THREE.Vector3();
    for (const p of list) { const n = new THREE.Vector3(0, 0, 1).transformDirection(p.at), e = p.at.elements;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { v.set(x * p.w / 2, y * p.h / 2 - 0.0, 0).applyMatrix4(p.at); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(x < 0 ? p.uv[0] : p.uv[2], y < 0 ? p.uv[1] : p.uv[3]); kit.push(1, 2.4, -1); lit.push(0.6, 0.2, 1, 2); turn.push(e[0], -e[2]); } }
    const g = new THREE.BufferGeometry(); for (const [k, l, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aKit', kit, 3], ['aLit', lit, 4], ['aTurn', turn, 2]] as [string, number[], number][]) g.setAttribute(k, new THREE.Float32BufferAttribute(l, s)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = 'plate'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.floor = f; a.group.add(m);
  }

  /** which rooms can be seen from here */
  private look(cam: THREE.PerspectiveCamera) {
    this.here = this.cellAt(cam.position); _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const seen = new Map<Cell, number>(), p = cam.position;
    const put = (c: Cell) => { if (!PEOPLED.has(c.kind)) return; const d = c.mid.distanceTo(p); if ((seen.get(c) ?? 1e9) > d) seen.set(c, d); };
    const inside = this.here?.cell; if (inside && this.here) {
      _q.copy(p).applyMatrix4(this.here.plan.inv); const eye = [_q.x, _q.z], cells = this.here.plan.floors[inside.f], walk = (c: Cell, a0: number, a1: number, depth: number, from: Cell | null) => { // the angle still open narrows at every opening
        put(c); if (depth > 7) return;
        for (const g of openings(c)) { const next = cells.find(q => q !== c && q !== from && g.x > q.x0 - 0.05 && g.x < q.x1 + 0.05 && g.z > q.z0 - 0.05 && g.z < q.z1 + 0.05); if (!next) continue; let b0 = Math.atan2(g.b[1] - eye[1], g.b[0] - eye[0]), b1 = Math.atan2(g.a[1] - eye[1], g.a[0] - eye[0]);
          if (Math.hypot(g.x - eye[0], g.z - eye[1]) < 0.9) { walk(next, a0, a1, depth + 1, c); continue; } let w = b1 - b0; w = Math.atan2(Math.sin(w), Math.cos(w)); if (w < 0) { b0 = b1; w = -w; } const mid = (a0 + a1) / 2; let s = b0 - mid; s = Math.atan2(Math.sin(s), Math.cos(s)) + mid; const n0 = Math.max(a0, s), n1 = Math.min(a1, s + w); if (n1 - n0 > 0.004) walk(next, n0, n1, depth + 1, c); }
      };
      walk(inside, -Math.PI, Math.PI, 0, null);
    }
    for (const a of this.active) { if (!a.group.visible) continue; const same = this.here?.plan === a.plan; // through the windows, from outside or across a court
      for (const c of a.plan.floors.flat()) { if (same && inside && inside.kind !== 'gallery') continue; if (!PEOPLED.has(c.kind)) continue; const d = c.mid.distanceTo(p); if (d > 48) continue; const face = _q.copy(p).sub(c.mid).dot(c.out) * (c.flip ? -1 : 1); if (face < 0 && d > 9 && !c.gaps.A.length && !c.gaps.B.length) continue; put(c); } }
    let list = [...seen].filter(([c]) => { _s.center.copy(c.mid); _s.radius = 6.6; return c === inside || _f.intersectsSphere(_s); }).sort((a, b) => a[1] - b[1]).map(e => e[0]); const cap: Record<string, number> = { class: 12, lab: 4, office: 5, read: 3, art: 2, mess: 1, bureau: 4 }; list = list.filter(c => cap[c.kind]-- > 0);
    const key = list.map(c => c.hull.id + c.f + '.' + c.x0.toFixed(1) + (c.turn ? 'b' : 'a')).join(' '); if (key === this.key) return; this.key = key; this.rooms = list;
    const around = [...seen].filter(([c]) => !list.includes(c)).sort((a, b) => a[1] - b[1]).map(e => e[0]); // behind the visitor or at the edge of the picture
    for (const kind of ['class', 'lab', 'office'] as const) { const l = list.filter(c => c.kind === kind); this.kit.place(kind, l.map(c => roomOf(kind as RoomSort, c)), l.filter(c => c.mid.distanceTo(p) < 16).length > 1 ? 2 : Math.min(1, l.length), around.filter(c => c.kind === kind).slice(0, 24).map(c => roomOf(kind as RoomSort, c))); }
    this.refit = true; this.onRooms?.(list);
  }
  /** rooms to jump to from the menu */
  plan(id: string) { return this.plans.find(p => p.hull.id === id); }
  stairs(id: string, f: number) { return this.plan(id)?.floors[f]?.filter(c => c.kind === 'stair') ?? []; }
  find(id: string, kind: Cell['kind'], f = 0) { return this.plans.find(p => p.hull.id === id)?.floors[f]?.find(c => c.kind === kind); }
}

type Open = { x: number; z: number; a: number[]; b: number[] };
const cache = new WeakMap<Cell, Open[]>();
/** the openings of a cell in plan coordinates, with the middle point just beyond the wall */
function openings(c: Cell): Open[] {
  let l = cache.get(c); if (l) return l; l = []; const P = (x: number, z: number) => c.turn ? [c.x1 - x, c.z0 - z] : [c.x0 + x, c.z1 + z];
  const add = (g: Gap, at: (s: number, o: number) => number[]) => { const m = at((g.a + g.b) / 2, 0.3); l!.push({ x: m[0], z: m[1], a: at(g.a, 0), b: at(g.b, 0) }); };
  for (const g of c.gaps.W) add(g, (s, o) => P(s, o)); for (const g of c.gaps.C) add(g, (s, o) => P(s, -c.D - o)); for (const g of c.gaps.A) add(g, (s, o) => P(-o, s)); for (const g of c.gaps.B) add(g, (s, o) => P(c.L + o, s));
  cache.set(c, l); return l;
}
export { isWay, SIDES }; export type { Hull, Surf };

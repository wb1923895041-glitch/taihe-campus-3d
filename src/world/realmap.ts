/* 太和 as the map has it: the streets, rivers, canals and blocks of the county town, and the main roads, rivers and built-up land of the
   county round it, traced from the standard map layer of OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0) on 2026-12-28; how, in
   research/osm/README.md. The data come in public/realmap.js. What the map does not say is made up: how tall each house is, the houses
   inside blocks the map shows without outlines, the villages of the open country, the airfield of the game.

   Two grids say what the land is (town: 10 m, county: 20 m), one number a cell: 0 open country, 1 houses, 2 shops and offices,
   3 works, 4 schools, 5 parks and woods, 7 no map. Two more give the distance to open water, in quarter metres from -32 m (inside)
   to +31.75 m. Roads and canals are lines with a half width, houses are boxes turned on the ground. */
import * as THREE from 'three';

type Grid = { x0: number; z0: number; cell: number; w: number; h: number; use: number[]; wsd: number[] };
type Raw = {
  v: number; source: string; houses: number[]; airfield: number[];
  town: Grid & { roads: number[][]; water: number[][]; canals: number[][] };
  county: Grid & { roads: number[][]; canals: number[][]; town: number[] };
};
declare global { interface Window { __REALMAP?: Raw } }

/** a line: half width in metres, then x, z of its corners */
export type Line = { hw: number; pts: Float32Array; kind: 'road' | 'canal' };
export class Raster {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly w: number; readonly h: number; readonly use: Uint8Array; readonly wsd: Uint8Array;
  constructor(g: Grid) {
    this.x0 = g.x0; this.z0 = g.z0; this.cell = g.cell; this.w = g.w; this.h = g.h;
    const unrun = (r: number[]) => { const a = new Uint8Array(g.w * g.h); let o = 0; for (let i = 0; i < r.length; i += 2) { a.fill(r[i], o, o + r[i + 1]); o += r[i + 1]; } return a; };
    this.use = unrun(g.use); this.wsd = unrun(g.wsd);
  }
  inside(x: number, z: number) { return x >= this.x0 && z >= this.z0 && x < this.x0 + this.w * this.cell && z < this.z0 + this.h * this.cell; }
  useAt(x: number, z: number) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.use[j * this.w + i]; }
  /** metres to open water, below 0 in it (as the graphics card reads it: between the middles of the cells) */
  waterAt(x: number, z: number) {
    const u = (x - this.x0) / this.cell - 0.5, v = (z - this.z0) / this.cell - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    const at = (a: number, b: number) => this.wsd[Math.min(this.h - 1, Math.max(0, b)) * this.w + Math.min(this.w - 1, Math.max(0, a))];
    const k = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; return k / 4 - 32;
  }
  texture(of: 'use' | 'wsd') {
    const t = new THREE.DataTexture(of === 'use' ? this.use : this.wsd, this.w, this.h, THREE.RedFormat, THREE.UnsignedByteType);
    t.unpackAlignment = 1; t.minFilter = t.magFilter = of === 'use' ? THREE.NearestFilter : THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
  }
}

/** a house: middle, half sizes along and across, turn (radians, about the up axis as three.js turns), storeys, kind (3 flats, 4 low houses, 5 works, 6 halls) */
export type RealHouse = { x: number; z: number; hw: number; hd: number; yaw: number; floors: number; kind: number };

class RealMap {
  ready = false; source = '';
  town!: Raster; county!: Raster; townBox: [number, number, number, number] = [0, 0, 0, 0];
  roads: Line[] = []; canals: Line[] = []; water: { hole: boolean; pts: Float32Array }[] = []; houses: RealHouse[] = [];
  /** lines near a place: cells of 100 m, which lines run through each */
  private cells = new Map<number, number[]>(); private all: Line[] = [];
  private homes = new Map<number, number[]>();

  take(): boolean {
    const r = typeof window !== 'undefined' ? window.__REALMAP : undefined; if (!r || this.ready) return this.ready;
    this.source = r.source; this.town = new Raster(r.town); this.county = new Raster(r.county); this.townBox = r.county.town as [number, number, number, number];
    const lines = (list: number[][], k: number, kind: Line['kind']) => list.map(l => ({ hw: l[0] / (kind === 'canal' && k === 10 ? 10 : 1), pts: Float32Array.from(l.slice(1), v => v / k), kind }));
    this.roads = [...lines(r.town.roads, 10, 'road'), ...lines(r.county.roads, 1, 'road')];
    this.canals = [...lines(r.town.canals, 10, 'canal'), ...lines(r.county.canals, 1, 'canal')];
    this.water = r.town.water.map(p => ({ hole: p[0] === 1, pts: Float32Array.from(p.slice(1)) }));
    for (let i = 0; i < r.houses.length; i += 7) { const [x, z, w, d, a, floors, kind] = r.houses.slice(i, i + 7); this.houses.push({ x: x / 10, z: z / 10, hw: w / 20, hd: d / 20, yaw: -a / 10 * Math.PI / 180, floors, kind }); }
    this.all = [...this.roads, ...this.canals];
    this.all.forEach((l, n) => { const p = l.pts; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 50)), seen = new Set<number>();
      for (let s = 0; s <= steps; s++) { const x = ax + (bx - ax) * s / steps, z = az + (bz - az) * s / steps, ci = Math.floor(x / 100), cj = Math.floor(z / 100);
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const k = (ci + di) * 4096 + cj + dj; if (seen.has(k)) continue; seen.add(k); const c = this.cells.get(k); if (!c) this.cells.set(k, [n]); else if (c[c.length - 1] !== n) c.push(n); } } } });
    this.houses.forEach((h, n) => { const r = Math.hypot(h.hw, h.hd); for (let i = Math.floor((h.x - r) / 50); i <= Math.floor((h.x + r) / 50); i++) for (let j = Math.floor((h.z - r) / 50); j <= Math.floor((h.z + r) / 50); j++) { const k = i * 4096 + j, c = this.homes.get(k); if (c) c.push(n); else this.homes.set(k, [n]); } });
    return (this.ready = true);
  }
  /** what the land is there (see the top of the file); 0 where neither map reaches */
  use(x: number, z: number) { if (!this.ready) return 0; return this.town.inside(x, z) ? this.town.useAt(x, z) : this.county.useAt(x, z); }
  /** metres to open water, below 0 in it; far from any water a large number */
  water_(x: number, z: number) { if (!this.ready) return 99; const g = this.town.inside(x, z) ? this.town : this.county; return g.inside(x, z) ? g.waterAt(x, z) : 99; }
  /** metres from the edge of the nearest road or canal (below 0 on it), and which */
  line(x: number, z: number, reach = 60): { d: number; l: Line | null } {
    let best = reach, which: Line | null = null; if (!this.ready) return { d: best, l: null };
    for (const n of this.cells.get(Math.floor(x / 100) * 4096 + Math.floor(z / 100)) ?? []) { const l = this.all[n], p = l.pts;
      for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(ax + dx * t - x, az + dz * t - z) - l.hw; if (d < best) { best = d; which = l; } } }
    return { d: best, l: which };
  }
  /** is that spot on a road, a canal or open water, with `room` metres round it? */
  taken(x: number, z: number, room = 0) { return this.ready && (this.water_(x, z) < room || this.line(x, z, room + 1).d < room); }
  /** height of the house of the map that stands there, 0 if none */
  house(x: number, z: number, pad = 0) {
    let h = 0; for (const n of this.homes.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) ?? []) { const o = this.houses[n], c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z, u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) < o.hw + pad && Math.abs(v) < o.hd + pad) h = Math.max(h, heightOf(o) + 1); }
    return h;
  }
  /** is the town of the map (its blocks, works, parks) there? The plain of plain.ts lies only where it is not */
  built(x: number, z: number) { const u = this.use(x, z); return u >= 1 && u <= 5; }
}
export const REAL = new RealMap();
/** how tall the walls of a house of the map are, metres */
export const heightOf = (h: RealHouse) => h.kind === 5 || h.kind === 6 ? 4.5 + 3.2 * (h.floors - 1) : h.floors * 3;

/* ---- the same in the shader ---- */
export const realUniforms = {
  /** 1 once the map is in */ uReal: { value: 0 },
  uTownUse: { value: null as THREE.Texture | null }, uTownWsd: { value: null as THREE.Texture | null }, uCountyUse: { value: null as THREE.Texture | null }, uCountyWsd: { value: null as THREE.Texture | null },
  /** x0, z0, width, depth in metres */
  uTownBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uCountyBox: { value: new THREE.Vector4(0, 0, 1, 1) },
};
export function realTextures() {
  if (!REAL.ready || realUniforms.uTownUse.value) return;
  const t = REAL.town, c = REAL.county; realUniforms.uTownUse.value = t.texture('use'); realUniforms.uTownWsd.value = t.texture('wsd'); realUniforms.uCountyUse.value = c.texture('use'); realUniforms.uCountyWsd.value = c.texture('wsd');
  realUniforms.uTownBox.value.set(t.x0, t.z0, t.w * t.cell, t.h * t.cell); realUniforms.uCountyBox.value.set(c.x0, c.z0, c.w * c.cell, c.h * c.cell); realUniforms.uReal.value = 1;
}
export const REAL_GLSL = /* glsl */ `
uniform sampler2D uTownUse, uTownWsd, uCountyUse, uCountyWsd; uniform vec4 uTownBox, uCountyBox;
bool inBox(vec2 t){ return t.x >= 0.0 && t.y >= 0.0 && t.x < 1.0 && t.y < 1.0; }
/* what the land is: as in realmap.ts */
int realUse(vec2 q){ vec2 t = (q - uTownBox.xy) / uTownBox.zw; if (inBox(t)) return int(texelFetch(uTownUse, ivec2(t * vec2(textureSize(uTownUse, 0))), 0).r * 255.0 + 0.5);
  t = (q - uCountyBox.xy) / uCountyBox.zw; if (inBox(t)) return int(texelFetch(uCountyUse, ivec2(t * vec2(textureSize(uCountyUse, 0))), 0).r * 255.0 + 0.5); return 0; }
float realWater(vec2 q){ vec2 t = (q - uTownBox.xy) / uTownBox.zw; if (inBox(t)) return texture(uTownWsd, t).r * 63.75 - 32.0;
  t = (q - uCountyBox.xy) / uCountyBox.zw; if (inBox(t)) return texture(uCountyWsd, t).r * 63.75 - 32.0; return 99.0; }
bool inTownMap(vec2 q){ return inBox((q - uTownBox.xy) / uTownBox.zw); }
`;

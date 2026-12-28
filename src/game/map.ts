import type { Roofs } from '../core/roofs';
import { LAKE } from '../world/lake';
import { CAMPUS_POLY, POIS, TRACK, wx, wz } from '../world/layout';
import { ROADS, type XZ } from './nav';
import { SIGHT } from './patrol';
import { farmed, leavesNear, unbend } from '../world/plain';
import { REAL } from '../world/realmap';
import { AIRBASE, HIGHWAY_SEGMENTS, shortWay } from '../world/roadplan';

/* The round-the-corner map and the big one (M). Drawn once from the real outlines of the model, then only turned and moved. */
const HALF = 470, K = 1.7, S = Math.round(HALF * 2 * K), px = (v: number) => (v + HALF) * K;
/** metres from the school beyond which the big map stays with the player */
const AWAY = 14000;
/** what the roads of the town do between the edge of the drawing and the ring road's own */
const TOWN_ROADS: { pts: XZ[]; w: number }[] = [{ pts: [[wx(14), -HALF], [wx(14), wz(-440)]], w: 22 }, { pts: [[wx(14), HALF], [wx(14), wz(900)]], w: 22 }, { pts: [[-HALF, wz(300)], [wx(-460), wz(300)]], w: 14 }, { pts: [[HALF, wz(200)], [wx(760), wz(200)]], w: 14 }];
export type Blip = { x: number; z: number; kind: 'friend' | 'goal' | 'start' | 'bike' | 'car' | 'sport' | 'bus' | 'ramp' | 'wreck' | 'item' | 'pin' | 'watch' | 'jump' | 'speed' | 'drift' | 'bowl' | 'rider' | 'search' | 'event' | 'rival' | 'heli' | 'ring' | 'jet' | 'spray' | 'interceptor'; yaw?: number; /** metres: a round to be searched */ r?: number };
const INK: Record<Blip['kind'], string> = { jet: '#f97316', spray: '#22d3ee', interceptor: '#3b82f6', friend: '#5dff9b', goal: '#ffcf3f', start: '#ffcf3f', bike: '#8fd3ff', car: '#8fd3ff', sport: '#ff4d4f', bus: '#f5b726', ramp: '#ff8a2a', wreck: '#d97706', item: '#8be08b', pin: '#ff6b5e', watch: '#ff5a4d', jump: '#ff8a2a', speed: '#4aa8ff', drift: '#ff5fa8', bowl: '#ffffff', rider: '#ff5a4d', search: '#ffcf3f', event: '#3fe0c5', rival: '#c58bff', heli: '#38bdf8', ring: '#fde047' };

export class CityMap {
  private base = document.createElement('canvas');
  constructor(roofs: Roofs) {
    this.base.width = this.base.height = S; const g = this.base.getContext('2d')!; g.fillStyle = '#3b4149'; g.fillRect(0, 0, S, S);
    const poly = (p: XZ[], fill: string) => { g.beginPath(); p.forEach(([x, z], i) => i ? g.lineTo(px(x), px(z)) : g.moveTo(px(x), px(z))); g.closePath(); g.fillStyle = fill; g.fill(); };
    poly(CAMPUS_POLY.map(([x, y]) => [wx(x), wz(y)]), '#4d5f52');
    g.lineCap = g.lineJoin = 'round'; for (const street of [true, false]) for (const r of ROADS) if (r.street === street) { g.beginPath(); r.pts.forEach(([x, z], i) => i ? g.lineTo(px(x), px(z)) : g.moveTo(px(x), px(z))); g.lineWidth = Math.max(r.w, 3) * K; g.strokeStyle = street ? '#8b9098' : '#a7aca2'; g.stroke(); }
    poly(LAKE.map(p => [p.x, p.y]), '#3f7f9e');
    g.save(); g.translate(px(wx(TRACK.sx)), px(wz(TRACK.sy))); g.rotate(-TRACK.ry); for (const [r, c] of [[TRACK.r + TRACK.lanes * TRACK.laneW, '#a8503f'], [TRACK.r, '#4f8a4a']] as const) { g.beginPath(); g.roundRect(-(TRACK.straight / 2 + r) * K, -r * K, (TRACK.straight + 2 * r) * K, 2 * r * K, r * K); g.fillStyle = c; g.fill(); } g.restore();
    // everything that stands higher than a man: seen from above, with a light and a dark edge
    const im = g.getImageData(0, 0, S, S), d = im.data, h = new Float32Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) h[j * S + i] = roofs.at(i / K - HALF, j / K - HALF);
    for (let j = 1; j < S - 1; j++) for (let i = 1; i < S - 1; i++) { const k = j * S + i, v = h[k]; if (v < 2.4) { if (h[k - S - 1] > 2.4) for (let c = 0; c < 3; c++) d[k * 4 + c] *= 0.72; continue; } const t = Math.min(1, v / 40), edge = h[k - S] < 2.4 || h[k - 1] < 2.4 ? 26 : 0; d[k * 4] = 196 + t * 34 + edge; d[k * 4 + 1] = 190 + t * 34 + edge; d[k * 4 + 2] = 176 + t * 34 + edge; }
    g.putImageData(im, 0, 0);
  }

  /** what somebody on patrol can see */
  private sight(g: CanvasRenderingContext2D, b: Blip, at: (x: number, z: number) => XZ) {
    if (b.kind === 'search') { const [x, y] = at(b.x, b.z), [u, v] = at(b.x + b.r!, b.z); g.beginPath(); g.arc(x, y, Math.hypot(u - x, v - y), 0, 7); g.fillStyle = 'rgba(255,207,63,.16)'; g.fill(); g.lineWidth = 2; g.setLineDash([6, 5]); g.strokeStyle = 'rgba(255,207,63,.9)'; g.stroke(); g.setLineDash([]); return; }
    if (b.kind !== 'watch' && b.kind !== 'rider') return; g.beginPath(); g.moveTo(...at(b.x, b.z)); for (let i = -4; i <= 4; i++) { const a = b.yaw! + SIGHT.half * i / 4; g.lineTo(...at(b.x + Math.sin(a) * SIGHT.far, b.z + Math.cos(a) * SIGHT.far)); } g.closePath(); g.fillStyle = 'rgba(255,90,77,.38)'; g.fill();
  }
  private pin(g: CanvasRenderingContext2D, x: number, y: number, b: Blip, r = 5) {
    if (b.kind === 'search') return;
    g.beginPath();
    if (b.kind === 'goal' || b.kind === 'start' || b.kind === 'event' || b.kind === 'spray') { g.arc(x, y, r + (b.kind === 'goal' ? 1.5 : 0), 0, 7); }
    else if (b.kind === 'car' || b.kind === 'sport' || b.kind === 'rival' || b.kind === 'interceptor') g.roundRect(x - r, y - r * 0.7, r * 2, r * 1.4, 2);
    else if (b.kind === 'bus') g.roundRect(x - r * 1.25, y - r * 0.72, r * 2.5, r * 1.44, 2);
    else if (b.kind === 'ramp') { g.moveTo(x, y - r * 1.15); g.lineTo(x + r * 1.05, y + r * 0.85); g.lineTo(x - r * 1.05, y + r * 0.85); g.closePath(); }
    else if (b.kind === 'heli') g.arc(x, y, r + 1, 0, 7);
    else if (b.kind === 'ring') { g.arc(x, y, r * 0.82, 0, 7); g.lineWidth = 2.2; g.strokeStyle = INK.ring; g.stroke(); return; }
    else if (b.kind === 'rider') g.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
    else if (b.kind === 'item' || b.kind === 'wreck') { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
    else g.arc(x, y, r * 0.72, 0, 7);
    g.fillStyle = INK[b.kind]; g.fill(); g.lineWidth = 1.6; g.strokeStyle = 'rgba(12,16,24,.9)'; g.stroke();
    if (b.kind === 'event') { g.fillStyle = '#0b2a26'; g.font = '700 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', x, y + 0.5); }
    if (b.kind === 'jet') { g.fillStyle = '#2a1204'; g.font = '700 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J', x, y + 0.5); }
    if (b.kind === 'heli') { g.fillStyle = '#0b2030'; g.font = '700 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', x, y + 0.5); }
    if (b.kind === 'start') { g.fillStyle = '#1a1d24'; g.font = '700 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', x, y + 0.5); }
    else if (b.kind === 'wreck') { g.fillStyle = '#fff'; g.font = '700 8px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✦', x, y + 0.5); }
  }
  private line(g: CanvasRenderingContext2D, way: XZ[], at: (x: number, z: number) => XZ, w: number) { if (way.length < 2) return; g.beginPath(); way.forEach(([x, z], i) => { const p = at(x, z); i ? g.lineTo(...p) : g.moveTo(...p); }); g.lineCap = g.lineJoin = 'round'; g.lineWidth = w; g.strokeStyle = '#ffcf3f'; g.stroke(); }
  private arrow(g: CanvasRenderingContext2D, x: number, y: number, a: number, r: number) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.72, r * 0.8); g.lineTo(0, r * 0.4); g.lineTo(-r * 0.72, r * 0.8); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#12161f'; g.stroke(); g.restore(); }

  /** the land round the school: the town and the county as the map has them (realmap.ts), and the villages of the plain where the map has none. Looked up anew only when one has come a good way */
  private land = { x: 1e9, z: 0, reach: 0, plots: [] as [XZ[], string][] };
  private country(g: CanvasRenderingContext2D, at: (x: number, z: number) => XZ, x: number, z: number, reach: number, k: number) {
    void k; const L = this.land; reach = Math.ceil(reach / 1500) * 1500; if (L.reach !== reach || Math.hypot(L.x - x, L.z - z) > 700) { L.x = x; L.z = z; L.reach = reach;
      L.plots = leavesNear(x, z, reach + 700).filter(l => l.use === 'village' || l.use === 'works' || l.use === 'wood' && reach < 9000).flatMap(l => { const [a, b, c, d] = l.r, m = unbend((a + c) / 2, (b + d) / 2); if (REAL.built(m[0], m[1]) || farmed(m[0], m[1]) < 0) return []; /* the town of the map is drawn below */ const i = l.use === 'village' ? 12 : 4, p = [[a + i, b + i], [c - i, b + i], [c - i, d - i], [a + i, d - i]].map(([u, v]) => unbend(u, v)); return [[p, l.use === 'village' ? '#857f74' : l.use === 'works' ? '#6f8299' : '#35492f'] as [XZ[], string]]; }); }
    const path = (p: XZ[], shut = false) => { g.beginPath(); p.forEach(([a, b], i) => { const q = at(a, b); i ? g.lineTo(...q) : g.moveTo(...q); }); if (shut) g.closePath(); }, R = reach + 700; g.save(); g.lineJoin = g.lineCap = 'round';
    g.beginPath(); for (const [a, b] of [[x - R, z - R], [x + R, z - R], [x + R, z + R], [x - R, z + R]]) g.lineTo(...at(a, b)); g.closePath(); g.fillStyle = '#4c5b3e'; g.fill();
    for (const [p, ink] of L.plots) { path(p, true); g.fillStyle = ink; g.fill(); }
    // the pictures of the map, laid on with the same turn and scale as the rest
    for (const p of this.realPictures()) { const [ox, oy] = at(p.x0, p.z0), [ax, ay] = at(p.x0 + 1, p.z0), [bx, by] = at(p.x0, p.z0 + 1); g.save(); g.transform((ax - ox) * p.m, (ay - oy) * p.m, (bx - ox) * p.m, (by - oy) * p.m, ox, oy); g.imageSmoothingEnabled = true; g.drawImage(p.c, 0, 0); g.restore(); }
    g.restore();
  }
  private real: { c: HTMLCanvasElement; x0: number; z0: number; m: number }[] | null = null;
  /** the town and the county drawn once: land, water, canals, roads, the town's houses */
  private realPictures() {
    if (this.real || !REAL.ready) return this.real ?? [];
    const INK = ['', '#6b6a66', '#77685f', '#6f8299', '#7c7253', '#35492f', '', ''];
    this.real = ([[REAL.county, 40], [REAL.town, 6]] as const).map(([grid, m]) => {
      const W = Math.ceil(grid.w * grid.cell / m), H = Math.ceil(grid.h * grid.cell / m), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, im = g.createImageData(W, H), d = im.data;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = grid.x0 + (i + 0.5) * m, z = grid.z0 + (j + 0.5) * m, w = grid.waterAt(x, z), u = grid.useAt(x, z), ink = w < 0 ? '#3f7f9e' : INK[u]; if (!ink) continue; const o = (j * W + i) * 4; d[o] = parseInt(ink.slice(1, 3), 16); d[o + 1] = parseInt(ink.slice(3, 5), 16); d[o + 2] = parseInt(ink.slice(5, 7), 16); d[o + 3] = 255; }
      g.putImageData(im, 0, 0); g.lineCap = g.lineJoin = 'round';
      const P = (x: number, z: number): XZ => [(x - grid.x0) / m, (z - grid.z0) / m], within = (l: { pts: Float32Array }) => { for (let i = 0; i < l.pts.length; i += 2) if (grid.inside(l.pts[i], l.pts[i + 1])) return true; return false; };
      for (const [list, ink] of [[REAL.canals, '#3f7f9e'], [REAL.roads, '']] as const) for (const l of list) { if (!within(l)) continue; g.beginPath(); for (let i = 0; i < l.pts.length; i += 2) { const q = P(l.pts[i], l.pts[i + 1]); i ? g.lineTo(...q) : g.moveTo(...q); } g.lineWidth = Math.max(m > 20 && l.hw < 7 ? 0.6 : 1, l.hw * 2 / m); g.strokeStyle = ink || (l.hw >= 11 ? '#c9a14a' : '#8b9098'); g.stroke(); }
      if (m < 20) { g.fillStyle = '#9a958b'; for (const h of REAL.houses) { const cs = Math.cos(h.yaw), sn = Math.sin(h.yaw); g.beginPath(); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const ux = u * h.hw, vz = v * h.hd; g.lineTo(...P(h.x + cs * ux + sn * vz, h.z - sn * ux + cs * vz)); } g.closePath(); g.fill(); } }
      return { c, x0: grid.x0, z0: grid.z0, m };
    });
    return this.real;
  }

  /** the ring road and the runway beyond the edge of the drawing */
  private roads(g: CanvasRenderingContext2D, at: (x: number, z: number) => XZ, k: number) {
    g.save(); g.lineJoin = 'round'; for (const [ink, thin] of [['#79828d', 1], ['#d9b84a', 0.08]] as const) { g.strokeStyle = ink; for (const s of [...HIGHWAY_SEGMENTS, ...(REAL.ready ? [] : TOWN_ROADS)]) { g.beginPath(); s.pts.forEach(([x, z], i) => { const p = at(x, z); i ? g.lineTo(...p) : g.moveTo(...p); }); g.lineWidth = Math.max(thin < 1 ? 0.6 : 2, s.w * k * thin); g.stroke(); } }
    g.beginPath(); g.moveTo(...at(AIRBASE.runwayX, AIRBASE.runwayZMin)); g.lineTo(...at(AIRBASE.runwayX, AIRBASE.runwayZMax)); g.lineWidth = Math.max(4, AIRBASE.runwayW * k); g.strokeStyle = '#23272e'; g.stroke(); g.setLineDash([Math.max(3, 22 * k), Math.max(3, 22 * k)]); g.lineWidth = Math.max(0.8, 1.6 * k); g.strokeStyle = '#eef1f4'; g.stroke(); g.restore();
  }

  /** the small map: up is where the camera looks; `heading`: where the figure or vehicle points; `scale`: screen pixels per metre */
  small(c: HTMLCanvasElement, x: number, z: number, look: number, heading: number, scale: number, way: XZ[], blips: Blip[]) {
    const dpr = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; if (!w) return; if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!, cx = w / 2, cy = h * 0.62, s = Math.sin(look), k = Math.cos(look), at = (X: number, Z: number): XZ => { const dx = (X - x) * scale, dz = (Z - z) * scale; return [cx + dx * k - dz * s, cy + dx * s + dz * k]; };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#3b4149'; g.fillRect(0, 0, w, h);
    this.country(g, at, x, z, Math.hypot(w, h) * 0.75 / scale, scale);
    g.save(); g.translate(cx, cy); g.rotate(look); g.scale(scale / K, scale / K); g.drawImage(this.base, -px(x), -px(z)); g.restore(); this.roads(g, at, scale);
    this.line(g, way, at, 4.5);
    for (const b of blips) this.sight(g, b, at);
    for (const b of blips) { let [bx, by] = at(b.x, b.z); const m = 9, out = bx < m || by < m || bx > w - m || by > h - m; if (out && b.kind !== 'goal' && b.kind !== 'pin' && b.kind !== 'event') continue; if (out) { const f = Math.min((bx > cx ? w - m - cx : cx - m) / Math.max(Math.abs(bx - cx), 1e-3), (by > cy ? h - m - cy : cy - m) / Math.max(Math.abs(by - cy), 1e-3)); bx = cx + (bx - cx) * f; by = cy + (by - cy) * f; } this.pin(g, bx, by, b); }
    this.arrow(g, cx, cy, look - heading, 8);
    const [nx, ny] = [cx - s * -200, cy - k * 200], f = Math.min((w / 2 - 11) / Math.max(Math.abs(nx - cx), 1e-3), (ny > cy ? h - 11 - cy : cy - 11) / Math.max(Math.abs(ny - cy), 1e-3)); g.font = '700 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(12,16,24,.85)'; g.fillStyle = '#fff'; g.strokeText('北', cx + (nx - cx) * f, cy + (ny - cy) * f); g.fillText('北', cx + (nx - cx) * f, cy + (ny - cy) * f);
  }

  /** from this far out the map shows the land round oneself, and only which way the school lies */
  private view = { x: 0, z: 0, k: 1, w: 1, h: 1 };
  big(c: HTMLCanvasElement, x: number, z: number, heading: number, way: XZ[], blips: Blip[]) {
    const dpr = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); const g = c.getContext('2d')!, afar = Math.max(Math.abs(x), Math.abs(z)) > HALF - 40, /* out there the whole of it, else only the school */ far = farmed(x, z) > 400, /* out on the plain: the town and oneself with the land between and round them */ gone = Math.max(Math.abs(x), Math.abs(z)) > AWAY, v = this.view = gone ? { x, z, k: Math.min(w, h) / 24000, w, h } : far ? { x: (x - 80) / 2, z: (z - 50) / 2, k: Math.min(w, h) / (Math.max(Math.abs(x), Math.abs(z)) * 1.25 + 5200), w, h } : afar ? { x: -80, z: -50, k: Math.min(w / 2900, h / 2650), w, h } : { x: 5, z: -95, k: Math.min(w / 470, h / 480), w, h }, at = (X: number, Z: number): XZ => [w / 2 + (X - v.x) * v.k, h / 2 + (Z - v.z) * v.k];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#3b4149'; g.fillRect(0, 0, w, h); if (afar) this.country(g, at, v.x, v.z, Math.hypot(w, h) / 2 / v.k, v.k); const [ox, oy] = at(-HALF, -HALF); g.imageSmoothingQuality = 'high'; g.drawImage(this.base, ox, oy, HALF * 2 * v.k, HALF * 2 * v.k); this.roads(g, at, v.k);
    this.line(g, way, at, 5); const size = Math.min(w, h) < 560 ? 12 : 14; g.font = `600 ${size}px "Microsoft YaHei", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    // names keep clear of each other, of the marks and of the button: above the place, else below, beside, or a little further off
    const taken: number[][] = [...[...c.parentElement!.children].filter(e => e !== c).map(e => { const b = e.getBoundingClientRect(), o = c.getBoundingClientRect(); return [b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top]; }), ...[...blips.filter(b => b.kind === 'start' || b.kind === 'goal' || b.kind === 'pin'), { x, z }].map(b => { const [a, c] = at(b.x, b.z); return [a - 6, c - 6, a + 6, c + 6]; })];
    if (afar) for (const [a, b, name] of far ? [[750, -310, '太和县城']] as [number, number, string][] : [[AIRBASE.runwayX, (AIRBASE.runwayZMin + AIRBASE.runwayZMax) / 2, '机场跑道（游戏里的）'], [750, -310, '城关镇'], [-1500, 1500, '沙颍河'], [0, -40, '太和中学']] as [number, number, string][]) { const [X, Y] = at(a, b); g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.85)'; g.strokeText(name, X, Y); g.fillStyle = '#fff'; g.fillText(name, X, Y); }
    if (!afar) for (const p of POIS) if (p.label) {
      const [a, b] = at(p.label[0], p.label[2]), W = g.measureText(p.name).width / 2 + 3, H = size / 2 + 3; let best: number[] | null = null, least = 1e9;
      for (const [i, [dx, dy]] of [[0, -14], [0, 14], [W + 6, 0], [-W - 6, 0], [W * 0.6, -14], [-W * 0.6, -14], [W * 0.6, 14], [-W * 0.6, 14], [0, -22], [0, 22]].entries()) {
        const X = Math.max(W + 4, Math.min(w - W - 4, a + dx)), Y = b + dy, box = [X - W, Y - H, X + W, Y + H], over = taken.reduce((n, t) => n + Math.max(0, Math.min(t[2], box[2]) - Math.max(t[0], box[0])) * Math.max(0, Math.min(t[3], box[3]) - Math.max(t[1], box[1])), 0); if (over * 10 + i < least) { least = over * 10 + i; best = [X, Y, ...box]; } if (!over) break; }
      if (!best || least > 400) continue; taken.push(best.slice(2)); g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.85)'; g.strokeText(p.name, best[0], best[1]); g.fillStyle = '#fff'; g.fillText(p.name, best[0], best[1]);
    }
    if (afar && REAL.ready) { g.font = '11px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'bottom'; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('地图数据 © OpenStreetMap 贡献者（ODbL）', 8, h - 6); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${size}px "Microsoft YaHei", sans-serif`; }
    for (const b of blips) this.sight(g, b, at);
    for (const b of blips) this.pin(g, ...at(b.x, b.z), b, 7); this.arrow(g, ...at(x, z), -heading, 11);
    if (gone && (() => { const [a, b] = at(0, 0); return a < 20 || b < 20 || a > w - 20 || b > h - 20; })()) { const dx = shortWay(-x), dz = shortWay(-z), d = Math.hypot(dx, dz), a = Math.atan2(dx, -dz), r = Math.min(w, h) / 2 - 46, X = w / 2 + dx / d * r, Y = h / 2 + dz / d * r; this.arrow(g, X, Y, a, 9); g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.85)'; g.fillStyle = '#ffcf3f'; const T = `太和中学　${Math.round(d / 1000)} 公里`, ty = Y + (dz > 0 ? -20 : 20), tx = Math.max(70, Math.min(w - 70, X)); g.strokeText(T, tx, ty); g.fillText(T, tx, ty); }
  }
  /** where a place lies on the big map */
  at([x, z]: XZ): XZ { const v = this.view; return [v.w / 2 + (x - v.x) * v.k, v.h / 2 + (z - v.z) * v.k]; }
  /** the spot under a point of the big map */
  spot(mx: number, my: number): XZ { const v = this.view; return [v.x + (mx - v.w / 2) / v.k, v.z + (my - v.h / 2) / v.k]; }
}

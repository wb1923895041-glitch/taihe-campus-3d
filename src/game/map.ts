import type { Roofs } from '../core/roofs';
import { LAKE } from '../world/lake';
import { CAMPUS_POLY, POIS, TRACK, wx, wz } from '../world/layout';
import { ROADS, type XZ } from './nav';
import { SIGHT } from './patrol';
import { farmed } from '../world/plain';
import { LINES, SHORE, type Place, builtPicture, cellAtPlace, land, linesNear, tile, CELL } from '../world/taihe';
import { AIRBASE, HIGHWAY_SEGMENTS, RING_BOUNDS, WORLD_SPAN, shortWay } from '../world/roadplan';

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

  /** the land outside the streets round the school, as it is: waters, roads, built-up places, within `reach` metres. Near by it is looked up anew only when one
      has come a good way; further off only the larger roads are drawn, from paths laid once */
  private near = { x: 1e9, z: 0, reach: 0, houses: new Path2D(), full: false, lines: LINES.map(() => new Path2D()) };
  private wide: { lines: Path2D[]; water: Path2D; county: Path2D; towns: Path2D; built: HTMLCanvasElement | null } | null = null;
  private lay() {
    const l = land!, lines = LINES.map(() => new Path2D()), water = new Path2D(), ring = (p: XZ[]) => { const q = new Path2D(); p.forEach(([x, z], i) => i ? q.lineTo(x, z) : q.moveTo(x, z)); q.closePath(); return q; }, towns = new Path2D();
    for (let i = 0; i < l.kind.length; i++) { const k = l.kind[i] & 15, p = lines[k]; if (k > 4 && k < 9 || k > 11) continue; p.moveTo(l.pts[l.from[i] * 2], l.pts[l.from[i] * 2 + 1]); for (let a = l.from[i] + 1; a < l.from[i + 1]; a++) p.lineTo(l.pts[a * 2], l.pts[a * 2 + 1]); }
    for (let i = 0; i < l.isle.length; i++) { for (let a = l.ring[i]; a < l.ring[i + 1]; a++) a === l.ring[i] ? water.moveTo(l.shore[a * 2], l.shore[a * 2 + 1]) : water.lineTo(l.shore[a * 2], l.shore[a * 2 + 1]); water.closePath(); }
    for (const [, p] of l.towns) towns.addPath(ring(p)); this.wide = { lines, water, county: ring(l.county), towns, built: null };
    const pic = new Image(); pic.onload = () => { const c = document.createElement('canvas'); c.width = c.height = pic.width; const g = c.getContext('2d')!; g.drawImage(pic, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), q = d.data; for (let i = 0; i < q.length; i += 4) { const v = q[i]; q[i] = 158; q[i + 1] = 148; q[i + 2] = 132; q[i + 3] = Math.max(0, Math.min(255, (v - 70) * 1.7)); } g.putImageData(d, 0, 0); this.wide!.built = c; }; pic.src = builtPicture();
  }
  private country(g: CanvasRenderingContext2D, at: (x: number, z: number) => XZ, x: number, z: number, reach: number, k: number) {
    if (farmed(x, z) < -reach) return; const path = (p: XZ[]) => { p.forEach(([a, b], i) => { const q = at(a, b); i ? g.lineTo(...q) : g.moveTo(...q); }); g.closePath(); }, R = reach + 700; g.save(); g.lineJoin = g.lineCap = 'round';
    g.beginPath(); path([[x - R, z - R], [x + R, z - R], [x + R, z + R], [x - R, z + R]]); g.fillStyle = '#4c5b3e'; g.fill(); if (!land) { g.restore(); return; } if (!this.wide) this.lay();
    const W = this.wide!, [ox, oy] = at(0, 0), [ax, ay] = at(1, 0), [bx, by] = at(0, 1), T = g.getTransform(), half = WORLD_SPAN / 2, each = (f: () => void) => { for (const u of [-WORLD_SPAN, 0, WORLD_SPAN]) for (const v of [-WORLD_SPAN, 0, WORLD_SPAN]) { if (Math.abs(x - u) > half + reach || Math.abs(z - v) > half + reach) continue; g.setTransform(T); g.transform(ax - ox, ay - oy, bx - ox, by - oy, ox, oy); g.translate(u, v); f(); } g.setTransform(T); }; // the land comes round to itself
    const fine = reach < 2600, N = this.near; if (reach < 9000 && (N.reach < reach || N.reach > reach * 3 + 900 || Math.hypot(N.x - x, N.z - z) > N.reach - reach || fine && !N.full)) {
      const r = reach * 1.35 + 260; N.x = x; N.z = z; N.reach = r; N.lines = LINES.map(() => new Path2D()); N.houses = new Path2D(); N.full = true;
      for (const [x0, z0, x1, z1, q] of linesNear(x, z, r)) { if (q === SHORE) continue; const p = N.lines[q & 15]; p.moveTo(x0, z0); p.lineTo(x1, z1); }
      if (fine) for (let c = Math.floor((z - r + half) / CELL); c <= (z + r + half) / CELL; c++) for (let b = Math.floor((x - r + half) / CELL); b <= (x + r + half) / CELL; b++) { const X = b * CELL - half + 1, Z = c * CELL - half + 1, q = cellAtPlace(X, Z), t = tile(q.i, q.j); if (!t) { N.full = false; continue; } const m = q.cz * 10 + q.cx;
        for (let i = t.from[m]; i < t.from[m + 1]; i++) { if (!t.h[i]) continue; const C = Math.cos(t.turn[i]), S = Math.sin(t.turn[i]), A = t.a[i], B = t.b[i], u = q.X + t.x[i], v = q.Z + t.z[i]; [[A, B], [-A, B], [-A, -B], [A, -B]].forEach(([a, b], n) => n ? N.houses.lineTo(u + C * a - S * b, v + S * a + C * b) : N.houses.moveTo(u + C * a - S * b, v + S * a + C * b)); } } } // not closed: filling does that, and closePath takes longer the longer the path is, 100 ms and more over a town
    each(() => { if (!fine && W.built) { g.imageSmoothingEnabled = true; g.globalAlpha = Math.min(1, 0.45 + reach / 30000); g.drawImage(W.built, -half, -half, WORLD_SPAN, WORLD_SPAN); g.globalAlpha = 1; } g.fillStyle = '#3f7f9e'; g.fill(W.water, 'evenodd'); });
    const stroke = (p: Path2D, ink: string, wide: number, least: number) => { g.strokeStyle = ink; g.lineWidth = Math.max(wide, least / k); g.stroke(p); }, local = (f: () => void) => { g.setTransform(T); g.transform(ax - ox, ay - oy, bx - ox, by - oy, ox, oy); f(); g.setTransform(T); };
    if (reach < 9000) local(() => { const L = N.lines; for (const q of [13, 12, 11]) stroke(L[q], '#3f7f9e', LINES[q][0] * 2, 1); if (fine) { g.fillStyle = '#857f74'; g.fill(N.houses); } for (const q of [8, 7, 6, 5]) if (q < 7 || fine) stroke(L[q], q > 6 ? '#6b6a52' : '#7d817d', LINES[q][0] * 2, q > 5 ? 0.6 : 0.9); stroke(L[9], '#2e333a', 4, 1.4); stroke(L[10], '#b9c4d6', 8, 1.6); for (const q of [4, 3, 2, 1, 0]) stroke(L[q], q < 1 ? '#c9a14a' : q < 3 ? '#a9adb3' : '#8b9098', LINES[q][0] * 2, [2, 2, 1.7, 1.5, 1.2][q]); });
    else each(() => { stroke(W.lines[11], '#3f7f9e', 22, 1.2); for (const q of [4, 3, 2, 1, 0]) if (q < 4 || reach < 30000) stroke(W.lines[q], q < 1 ? '#d9ae4e' : q < 3 ? '#a9adb3' : '#8b9098', 12, [1.8, 1.6, 1.2, 0.9, 0.6][q]); stroke(W.lines[10], '#b9c4d6', 12, 1.2); });
    if (reach > 3000) each(() => { g.setLineDash([6 / k, 5 / k]); stroke(W.towns, 'rgba(255,255,255,.28)', 0, 0.8); g.setLineDash([12 / k, 6 / k]); stroke(W.county, '#ffd98a', 0, 2); g.setLineDash([]); });
    g.restore();
  }
  /** names of towns and villages, the larger first, none over another */
  private naming(g: CanvasRenderingContext2D, at: (x: number, z: number) => XZ, w: number, h: number, k: number, taken: number[][]) {
    if (!land) return; this.order ??= [...land.names].sort((a, b) => a[3] - b[3] || Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2])); g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; const v = this.view;
    for (const [name, px, pz, size] of this.order) { if (size > 1 && k < 0.045 || size > 2 && k < 0.09) break; if (size === 1 && k < 0.0065) break; const X = px + WORLD_SPAN * Math.round((v.x - px) / WORLD_SPAN), Z = pz + WORLD_SPAN * Math.round((v.z - pz) / WORLD_SPAN), [a, b] = at(X, Z); if (a < 10 || b < 10 || a > w - 10 || b > h - 10 || farmed(X, Z) < 0) continue;
      const px_ = size < 1 ? 17 : size < 2 ? 13 : 11; g.font = `${size < 2 ? 700 : 500} ${px_}px "Microsoft YaHei", sans-serif`; const W = g.measureText(name).width / 2 + 3, box = [a - W, b - px_ / 2 - 2, a + W, b + px_ / 2 + 2]; if (taken.some(t => t[0] < box[2] && t[2] > box[0] && t[1] < box[3] && t[3] > box[1])) continue; taken.push(box);
      g.lineWidth = 3; g.strokeStyle = 'rgba(16,24,40,.8)'; g.strokeText(name, a, b); g.fillStyle = size < 1 ? '#ffe9b0' : size < 2 ? '#fff' : '#d5dccd'; g.fillText(name, a, b); }
    g.restore();
  }
  private order: Place[] | null = null;

  /** the ring road and the runway beyond the edge of the drawing */
  private roads(g: CanvasRenderingContext2D, at: (x: number, z: number) => XZ, k: number) {
    g.save(); g.lineJoin = 'round'; for (const [ink, thin] of [['#79828d', 1], ['#d9b84a', 0.08]] as const) { g.strokeStyle = ink; for (const s of [...HIGHWAY_SEGMENTS, ...TOWN_ROADS]) { g.beginPath(); s.pts.forEach(([x, z], i) => { const p = at(x, z); i ? g.lineTo(...p) : g.moveTo(...p); }); g.lineWidth = Math.max(thin < 1 ? 0.6 : 2, s.w * k * thin); g.stroke(); } }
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
  /** what the player has turned the wheel to: middle and scale; null: as it opens */
  private own: { x: number; z: number; k: number } | null = null;
  /** nearer or further about the spot under the pointer: from the school alone to the whole county and beyond */
  zoom(mx: number, my: number, by: number) { const v = this.view, [x, z] = this.spot(mx, my), k = Math.max(Math.min(v.w, v.h) / 118000, Math.min(3, v.k * by)); this.own = { k, x: x - (mx - v.w / 2) / k, z: z - (my - v.h / 2) / k }; }
  /** as it opens */
  plain() { this.own = null; }
  big(c: HTMLCanvasElement, x: number, z: number, heading: number, way: XZ[], blips: Blip[]) {
    const dpr = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); const g = c.getContext('2d')!, o = this.own, afar = o ? o.k < Math.min(w, h) / 1300 || Math.max(Math.abs(o.x), Math.abs(o.z)) > HALF - 40 : Math.max(Math.abs(x), Math.abs(z)) > HALF - 40, /* out there the whole of it, else only the school */ far = o ? o.k < Math.min(w, h) / 6000 || farmed(o.x, o.z) > 400 : farmed(x, z) > 400, /* out on the plain: the town and oneself with the land between and round them */ gone = Math.max(Math.abs(x), Math.abs(z)) > AWAY, v = this.view = o ? { ...o, w, h } : gone ? { x, z, k: Math.min(w, h) / 24000, w, h } : far ? { x: (x - 80) / 2, z: (z - 50) / 2, k: Math.min(w, h) / (Math.max(Math.abs(x), Math.abs(z)) * 1.25 + 5200), w, h } : afar ? { x: -80, z: -50, k: Math.min(w / 2900, h / 2650), w, h } : { x: 5, z: -95, k: Math.min(w / 470, h / 480), w, h }, at = (X: number, Z: number): XZ => [w / 2 + (X - v.x) * v.k, h / 2 + (Z - v.z) * v.k];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#3b4149'; g.fillRect(0, 0, w, h); if (afar) this.country(g, at, v.x, v.z, Math.hypot(w, h) / 2 / v.k, v.k); const [ox, oy] = at(-HALF, -HALF); g.imageSmoothingQuality = 'high'; g.drawImage(this.base, ox, oy, HALF * 2 * v.k, HALF * 2 * v.k); this.roads(g, at, v.k);
    this.line(g, way, at, 5); const size = Math.min(w, h) < 560 ? 12 : 14; g.font = `600 ${size}px "Microsoft YaHei", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    // names keep clear of each other, of the marks and of the button: above the place, else below, beside, or a little further off
    const taken: number[][] = [...[...c.parentElement!.children].filter(e => e !== c).map(e => { const b = e.getBoundingClientRect(), o = c.getBoundingClientRect(); return [b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top]; }), ...[...blips.filter(b => b.kind === 'start' || b.kind === 'goal' || b.kind === 'pin'), { x, z }].map(b => { const [a, c] = at(b.x, b.z); return [a - 6, c - 6, a + 6, c + 6]; })];
    if (afar) this.naming(g, at, w, h, v.k, taken); if (afar && !(far && land)) for (const [a, b, name] of far ? [[0, -40, '太和县城']] as [number, number, string][] : [[AIRBASE.runwayX, -150, '机场跑道'], [-60, RING_BOUNDS.north, '环城高速（北）'], [RING_BOUNDS.east, -100, '环城高速（东）'], [-80, RING_BOUNDS.south, '环城高速（南）'], [RING_BOUNDS.west, 700, '环城高速（西）'], [0, -40, '太和中学']] as [number, number, string][]) { const [X, Y] = at(a, b); g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.85)'; g.strokeText(name, X, Y); g.fillStyle = '#fff'; g.fillText(name, X, Y); }
    if (!afar) for (const p of POIS) if (p.label) {
      const [a, b] = at(p.label[0], p.label[2]), W = g.measureText(p.name).width / 2 + 3, H = size / 2 + 3; let best: number[] | null = null, least = 1e9;
      for (const [i, [dx, dy]] of [[0, -14], [0, 14], [W + 6, 0], [-W - 6, 0], [W * 0.6, -14], [-W * 0.6, -14], [W * 0.6, 14], [-W * 0.6, 14], [0, -22], [0, 22]].entries()) {
        const X = Math.max(W + 4, Math.min(w - W - 4, a + dx)), Y = b + dy, box = [X - W, Y - H, X + W, Y + H], over = taken.reduce((n, t) => n + Math.max(0, Math.min(t[2], box[2]) - Math.max(t[0], box[0])) * Math.max(0, Math.min(t[3], box[3]) - Math.max(t[1], box[1])), 0); if (over * 10 + i < least) { least = over * 10 + i; best = [X, Y, ...box]; } if (!over) break; }
      if (!best || least > 400) continue; taken.push(best.slice(2)); g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.85)'; g.strokeText(p.name, best[0], best[1]); g.fillStyle = '#fff'; g.fillText(p.name, best[0], best[1]);
    }
    for (const b of blips) this.sight(g, b, at);
    if (land && afar) { g.save(); g.font = '12px sans-serif'; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.lineWidth = 3; g.strokeStyle = 'rgba(16,24,40,.7)'; const t = '© OpenStreetMap contributors · Overture Maps · Shi et al. (CC BY 4.0)'; g.strokeText(t, w - 10, h - 8); g.fillStyle = '#e8ecef'; g.fillText(t, w - 10, h - 8); g.restore(); } // the licence of the map asks for it
    for (const b of blips) this.pin(g, ...at(b.x, b.z), b, 7); this.arrow(g, ...at(x, z), -heading, 11);
    if (gone && (() => { const [a, b] = at(0, 0); return a < 20 || b < 20 || a > w - 20 || b > h - 20; })()) { const dx = shortWay(-x), dz = shortWay(-z), d = Math.hypot(dx, dz), a = Math.atan2(dx, -dz), r = Math.min(w, h) / 2 - 46, X = w / 2 + dx / d * r, Y = h / 2 + dz / d * r; this.arrow(g, X, Y, a, 9); g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.85)'; g.fillStyle = '#ffcf3f'; const T = `太和中学　${Math.round(d / 1000)} 公里`, ty = Y + (dz > 0 ? -20 : 20), tx = Math.max(70, Math.min(w - 70, X)); g.strokeText(T, tx, ty); g.fillText(T, tx, ty); }
  }
  /** where a place lies on the big map */
  at([x, z]: XZ): XZ { const v = this.view; return [v.w / 2 + (x - v.x) * v.k, v.h / 2 + (z - v.z) * v.k]; }
  /** the spot under a point of the big map */
  spot(mx: number, my: number): XZ { const v = this.view; return [v.x + (mx - v.w / 2) / v.k, v.z + (my - v.h / 2) / v.k]; }
}

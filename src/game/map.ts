import type { Roofs } from '../core/roofs';
import { LAKE } from '../world/lake';
import { CAMPUS_POLY, POIS, TRACK, wx, wz } from '../world/layout';
import { ROADS, type XZ } from './nav';
import { SIGHT } from './patrol';
import { AIRBASE, HIGHWAY_SEGMENTS } from './world_ext';

/* The round-the-corner map and the big one (M). Drawn once from the real outlines of the model, then only turned and moved. */
const HALF = 470, K = 1.7, S = Math.round(HALF * 2 * K), px = (v: number) => (v + HALF) * K;
export type Blip = { x: number; z: number; kind: 'goal' | 'start' | 'bike' | 'car' | 'sport' | 'bus' | 'ramp' | 'wreck' | 'item' | 'pin' | 'watch' | 'heli' | 'chopper' | 'rival' | 'ring' | 'jump' | 'speed' | 'drift' | 'bowl' | 'rider' | 'search' | 'spray' | 'interceptor' | 'event' | 'jet' | 'airbase'; yaw?: number; /** metres: a round to be searched */ r?: number };
const INK: Record<Blip['kind'], string> = { goal: '#ffcf3f', start: '#ffcf3f', bike: '#8fd3ff', car: '#8fd3ff', sport: '#ff4d4f', bus: '#f5b726', ramp: '#ff8a2a', wreck: '#d97706', item: '#8be08b', pin: '#ff6b5e', watch: '#ff5a4d', heli: '#38bdf8', chopper: '#ef4444', rival: '#a855f7', ring: '#fde047', jump: '#ff8a2a', speed: '#4aa8ff', drift: '#ff5fa8', bowl: '#ffffff', rider: '#ff5a4d', search: '#ffcf3f', spray: '#22d3ee', interceptor: '#3b82f6', event: '#f43f5e', jet: '#f97316', airbase: '#38bdf8' };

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

  /** Draw the expanded 9.6km Grand Ring Highway & 1.6km Taihe Airbase Runway in current map transform */
  private drawExpansion(g: CanvasRenderingContext2D, at: (x: number, z: number) => XZ, scale: number) {
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const seg of HIGHWAY_SEGMENTS) {
      g.beginPath();
      seg.pts.forEach(([x, z], i) => {
        const p = at(x, z);
        if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
      });
      g.lineWidth = Math.max(2.5, seg.w * scale);
      g.strokeStyle = '#64748b';
      g.stroke();
      g.lineWidth = Math.max(1, seg.w * scale * 0.14);
      g.strokeStyle = '#facc15';
      g.stroke();
    }
    // 1.6 km Airbase Runway
    const r0 = at(AIRBASE.runwayX, AIRBASE.runwayZMin);
    const r1 = at(AIRBASE.runwayX, AIRBASE.runwayZMax);
    g.beginPath();
    g.moveTo(r0[0], r0[1]);
    g.lineTo(r1[0], r1[1]);
    g.lineWidth = Math.max(5, AIRBASE.runwayW * scale);
    g.strokeStyle = '#1e293b';
    g.stroke();
    g.setLineDash([Math.max(4, 24 * scale), Math.max(4, 20 * scale)]);
    g.lineWidth = Math.max(1.2, 2.2 * scale);
    g.strokeStyle = '#f8fafc';
    g.stroke();
    g.setLineDash([]);
    g.restore();
  }

  /** what somebody on patrol can see */
  private sight(g: CanvasRenderingContext2D, b: Blip, at: (x: number, z: number) => XZ) {
    if (b.kind === 'search') { const [x, y] = at(b.x, b.z), [u, v] = at(b.x + b.r!, b.z); g.beginPath(); g.arc(x, y, Math.hypot(u - x, v - y), 0, 7); g.fillStyle = 'rgba(255,207,63,.16)'; g.fill(); g.lineWidth = 2; g.setLineDash([6, 5]); g.strokeStyle = 'rgba(255,207,63,.9)'; g.stroke(); g.setLineDash([]); return; }
    if (b.kind !== 'watch' && b.kind !== 'rider') return; g.beginPath(); g.moveTo(...at(b.x, b.z)); for (let i = -4; i <= 4; i++) { const a = b.yaw! + SIGHT.half * i / 4; g.lineTo(...at(b.x + Math.sin(a) * SIGHT.far, b.z + Math.cos(a) * SIGHT.far)); } g.closePath(); g.fillStyle = 'rgba(255,90,77,.38)'; g.fill();
  }
  private pin(g: CanvasRenderingContext2D, x: number, y: number, b: Blip, r = 5) {
    if (b.kind === 'search') return;
    g.beginPath();
    if (b.kind === 'goal' || b.kind === 'start' || b.kind === 'heli' || b.kind === 'chopper' || b.kind === 'spray' || b.kind === 'event' || b.kind === 'jet' || b.kind === 'airbase') { g.arc(x, y, r + (b.kind === 'goal' || b.kind === 'chopper' || b.kind === 'event' || b.kind === 'jet' ? 2.2 : 1.2), 0, 7); }
    else if (b.kind === 'ring') { g.arc(x, y, r * 0.82, 0, 7); g.lineWidth = 2.2; g.strokeStyle = INK.ring; g.stroke(); return; }
    else if (b.kind === 'car' || b.kind === 'sport' || b.kind === 'rival' || b.kind === 'interceptor') g.roundRect(x - r, y - r * 0.7, r * 2, r * 1.4, 2);
    else if (b.kind === 'bus') g.roundRect(x - r * 1.25, y - r * 0.72, r * 2.5, r * 1.44, 2);
    else if (b.kind === 'ramp') { g.moveTo(x, y - r * 1.15); g.lineTo(x + r * 1.05, y + r * 0.85); g.lineTo(x - r * 1.05, y + r * 0.85); g.closePath(); }
    else if (b.kind === 'rider') g.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
    else if (b.kind === 'item' || b.kind === 'wreck') { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
    else g.arc(x, y, r * 0.72, 0, 7);
    const flash = b.kind === 'interceptor' ? (Math.floor(performance.now() / 180) % 2 ? '#ef4444' : '#3b82f6') : INK[b.kind];
    g.fillStyle = flash; g.fill(); g.lineWidth = 1.6; g.strokeStyle = 'rgba(12,16,24,.9)'; g.stroke();
    if (b.kind === 'start') { g.fillStyle = '#1a1d24'; g.font = '700 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', x, y + 0.5); }
    else if (b.kind === 'heli' || b.kind === 'chopper') { g.fillStyle = '#fff'; g.font = '700 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', x, y + 0.5); }
    else if (b.kind === 'jet') { g.fillStyle = '#fff'; g.font = '800 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✈', x, y + 0.5); }
    else if (b.kind === 'airbase') { g.fillStyle = '#082f49'; g.font = '800 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A', x, y + 0.5); }
    else if (b.kind === 'spray') { g.fillStyle = '#082f49'; g.font = '800 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', x, y + 0.5); }
    else if (b.kind === 'event') { g.fillStyle = '#fff'; g.font = '800 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★', x, y + 0.5); }
    else if (b.kind === 'wreck') { g.fillStyle = '#fff'; g.font = '700 8px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✦', x, y + 0.5); }
  }
  private line(g: CanvasRenderingContext2D, way: XZ[], at: (x: number, z: number) => XZ, w: number) { if (way.length < 2) return; g.beginPath(); way.forEach(([x, z], i) => { const p = at(x, z); i ? g.lineTo(...p) : g.moveTo(...p); }); g.lineCap = g.lineJoin = 'round'; g.lineWidth = w; g.strokeStyle = '#ffcf3f'; g.stroke(); }
  private arrow(g: CanvasRenderingContext2D, x: number, y: number, a: number, r: number) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.72, r * 0.8); g.lineTo(0, r * 0.4); g.lineTo(-r * 0.72, r * 0.8); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#12161f'; g.stroke(); g.restore(); }

  /** the small map: up is where the camera looks; `heading`: where the figure or vehicle points; `scale`: screen pixels per metre */
  small(c: HTMLCanvasElement, x: number, z: number, look: number, heading: number, scale: number, way: XZ[], blips: Blip[]) {
    const dpr = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; if (!w) return; if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!, cx = w / 2, cy = h * 0.62, s = Math.sin(look), k = Math.cos(look), at = (X: number, Z: number): XZ => { const dx = (X - x) * scale, dz = (Z - z) * scale; return [cx + dx * k - dz * s, cy + dx * s + dz * k]; };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#313740'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(cx, cy); g.rotate(look); g.scale(scale / K, scale / K); g.drawImage(this.base, -px(x), -px(z)); g.restore();
    this.drawExpansion(g, at, scale);
    this.line(g, way, at, 4.5);
    for (const b of blips) this.sight(g, b, at);
    for (const b of blips) { let [bx, by] = at(b.x, b.z); const m = 9, out = bx < m || by < m || bx > w - m || by > h - m; if (out && b.kind !== 'goal' && b.kind !== 'pin' && b.kind !== 'jet' && b.kind !== 'airbase') continue; if (out) { const f = Math.min((bx > cx ? w - m - cx : cx - m) / Math.max(Math.abs(bx - cx), 1e-3), (by > cy ? h - m - cy : cy - m) / Math.max(Math.abs(by - cy), 1e-3)); bx = cx + (bx - cx) * f; by = cy + (by - cy) * f; } this.pin(g, bx, by, b); }
    this.arrow(g, cx, cy, look - heading, 8);
    const [nx, ny] = [cx - s * -200, cy - k * 200], f = Math.min((w / 2 - 11) / Math.max(Math.abs(nx - cx), 1e-3), (ny > cy ? h - 11 - cy : cy - 11) / Math.max(Math.abs(ny - cy), 1e-3)); g.font = '700 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(12,16,24,.85)'; g.fillStyle = '#fff'; g.strokeText('北', cx + (nx - cx) * f, cy + (ny - cy) * f); g.fillText('北', cx + (nx - cx) * f, cy + (ny - cy) * f);
  }

  private view = { x: 0, z: 0, k: 1, w: 1, h: 1 };
  big(c: HTMLCanvasElement, x: number, z: number, heading: number, way: XZ[], blips: Blip[]) {
    const dpr = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d')!, v = this.view = { x: -80, z: -50, k: Math.min(w / 2920, h / 2720), w, h }, at = (X: number, Z: number): XZ => [w / 2 + (X - v.x) * v.k, h / 2 + (Z - v.z) * v.k];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#313740'; g.fillRect(0, 0, w, h); const [ox, oy] = at(-HALF, -HALF); g.imageSmoothingQuality = 'high'; g.drawImage(this.base, ox, oy, HALF * 2 * v.k, HALF * 2 * v.k);
    this.drawExpansion(g, at, v.k);
    this.line(g, way, at, 4); const size = Math.min(w, h) < 560 ? 11 : 13; g.font = `600 ${size}px "Microsoft YaHei", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    // Label the major expanded regions + core campus
    const macroLabels: [number, number, string][] = [
      [AIRBASE.runwayX, -150, '🛫 太和航空基地 · 1.6km跑道'],
      [-1380, -320, '🛣️ 西环超跑高速'],
      [-60, -1250, '🏎️ 北环极速高速'],
      [1220, -100, '🛣️ 东环高速'],
      [-80, 1150, '🏎️ 南环高速'],
      [0, -40, '🏫 安徽省太和中学'],
    ];
    for (const [lx, lz, name] of macroLabels) {
      const [a, b] = at(lx, lz);
      g.lineWidth = 4; g.strokeStyle = 'rgba(16,24,40,.9)'; g.strokeText(name, a, b); g.fillStyle = '#fef08a'; g.fillText(name, a, b);
    }
    const taken: number[][] = [...[...c.parentElement!.children].filter(e => e !== c).map(e => { const b = e.getBoundingClientRect(), o = c.getBoundingClientRect(); return [b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top]; }), ...[...blips.filter(b => b.kind === 'start' || b.kind === 'goal' || b.kind === 'pin'), { x, z }].map(b => { const [a, c] = at(b.x, b.z); return [a - 6, c - 6, a + 6, c + 6]; })];
    for (const p of POIS) if (p.label) {
      const [a, b] = at(p.label[0], p.label[2]), W = g.measureText(p.name).width / 2 + 3, H = size / 2 + 3; let best: number[] | null = null, least = 1e9;
      for (const [i, [dx, dy]] of [[0, -14], [0, 14], [W + 6, 0], [-W - 6, 0], [W * 0.6, -14], [-W * 0.6, -14], [W * 0.6, 14], [-W * 0.6, 14]].entries()) {
        const X = Math.max(W + 4, Math.min(w - W - 4, a + dx)), Y = b + dy, box = [X - W, Y - H, X + W, Y + H], over = taken.reduce((n, t) => n + Math.max(0, Math.min(t[2], box[2]) - Math.max(t[0], box[0])) * Math.max(0, Math.min(t[3], box[3]) - Math.max(t[1], box[1])), 0); if (over * 10 + i < least) { least = over * 10 + i; best = [X, Y, ...box]; } if (!over) break; }
      if (!best || least > 400) continue; taken.push(best.slice(2)); g.lineWidth = 3.5; g.strokeStyle = 'rgba(16,24,40,.85)'; g.strokeText(p.name, best[0], best[1]); g.fillStyle = '#fff'; g.fillText(p.name, best[0], best[1]);
    }
    for (const b of blips) this.sight(g, b, at);
    for (const b of blips) this.pin(g, ...at(b.x, b.z), b, 6.5); this.arrow(g, ...at(x, z), -heading, 11);
  }
  /** where a place lies on the big map */
  at([x, z]: XZ): XZ { const v = this.view; return [v.w / 2 + (x - v.x) * v.k, v.h / 2 + (z - v.z) * v.k]; }
  /** the spot under a point of the big map */
  spot(mx: number, my: number): XZ { const v = this.view; return [v.x + (mx - v.w / 2) / v.k, v.z + (my - v.h / 2) / v.k]; }
}

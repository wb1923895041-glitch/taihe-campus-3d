import { BRUSH } from './brush';
import ASPHALT_JPG from '../assets/asphalt.jpg?inline';
import ROOMS_JPG from '../assets/window_rooms.jpg?inline';
import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* Procedural texture kit: everything is painted on canvases at load. */
/* ------------------------------------------------------------------ */

let rngState = 1234567;
export function seed(s: number) { rngState = s >>> 0 || 1; }
export function rand() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 4294967296;
}
export const rr = (a: number, b: number) => a + (b - a) * rand();
export const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

export function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true /* painted in main memory: a canvas on the graphics card has been seen to lose its ground coat (black paving) */ })!;
  return { c, g };
}

let maxAniso = 8;
export function setMaxAnisotropy(n: number) { maxAniso = n; }

export function toTex(c: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: [number, number]; wrap?: boolean; aniso?: number } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.wrap !== false) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = opts.aniso ?? maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** One axis of tileable value noise: for every pixel the two grid lines beside it and the eased way between them. */
function axis(n: number, f: number, period: number, row: number) {
  const a = new Int32Array(n), b = new Int32Array(n), t = new Float64Array(n);
  for (let i = 0; i < n; i++) { const x = i / n * f, xi = Math.floor(x), fx = x - xi; a[i] = (xi % period) * row; b[i] = ((xi + 1) % period) * row; t[i] = fx * fx * (3 - 2 * fx); }
  return { a, b, t };
}

/** Fill an ImageData with fractal noise tinted between two colours. */
export function noiseFill(g: CanvasRenderingContext2D, w: number, h: number, c1: number[], c2: number[], scale = 8, octaves = 4, s = 7, contrast = 1) {
  const img = g.createImageData(w, h), px = img.data;
  const ns = Array.from({ length: octaves }, (_, o) => { const p = scale << o, v = new Float64Array(p * p); seed(s + o * 31); for (let i = 0; i < v.length; i++) v[i] = rand(); return { v, x: axis(w, p, p, 1), y: axis(h, p, p, p) }; });
  const sum = new Float64Array(w); let tot = 0; for (let o = 0, amp = 0.5; o < octaves; o++, amp *= 0.5) tot += amp;
  for (let y = 0; y < h; y++) {
    sum.fill(0); let amp = 0.5;
    for (const { v, x: X, y: Y } of ns) {
      const r0 = Y.a[y], r1 = Y.b[y], fy = Y.t[y], A = X.a, B = X.b, F = X.t;
      for (let x = 0; x < w; x++) { const fx = F[x], a = v[r0 + A[x]], b = v[r0 + B[x]], c = v[r1 + A[x]], d = v[r1 + B[x]]; sum[x] += (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * amp; }
      amp *= 0.5;
    }
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
      const v = Math.min(1, Math.max(0, (sum[x] / tot - 0.5) * contrast + 0.5));
      px[i] = c1[0] + (c2[0] - c1[0]) * v; px[i + 1] = c1[1] + (c2[1] - c1[1]) * v; px[i + 2] = c1[2] + (c2[2] - c1[2]) * v; px[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

/** Sprinkle small speckles (aggregate, dirt) over a canvas. */
export function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], rmin = 0.5, rmax = 1.6, alpha = 0.5) {
  g.save();
  for (let i = 0; i < n; i++) {
    g.globalAlpha = rand() * alpha;
    g.fillStyle = pick(colors);
    const r = rr(rmin, rmax);
    g.beginPath(); g.arc(rand() * w, rand() * h, r, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** Convert a grayscale height canvas to a tangent-space normal map canvas. */
export function heightToNormal(src: HTMLCanvasElement, strength = 2) {
  const w = src.width, h = src.height;
  const sg = src.getContext('2d')!;
  const sd = sg.getImageData(0, 0, w, h).data;
  const { c, g } = canvas(w, h);
  const out = g.createImageData(w, h);
  const H = new Float64Array(w * h), px = out.data; for (let i = 0; i < H.length; i++) H[i] = sd[i * 4] / 255;
  for (let y = 0; y < h; y++) {
    const row = y * w, up = (y ? y - 1 : h - 1) * w, down = (y + 1 < h ? y + 1 : 0) * w;
    for (let x = 0; x < w; x++) {
      const dx = (H[row + (x + 1 < w ? x + 1 : 0)] - H[row + (x ? x - 1 : w - 1)]) * strength, dy = (H[down + x] - H[up + x]) * strength;
      const l = Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
      px[i] = (-dx / l * 0.5 + 0.5) * 255; px[i + 1] = (dy / l * 0.5 + 0.5) * 255; px[i + 2] = (1 / l * 0.5 + 0.5) * 255; px[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

const cache = new Map<string, any>();
function memo<T>(key: string, fn: () => T): T {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

/* ---------------------------- surfaces ---------------------------- */

export const T = {
  /** Asphalt: dark aggregate with oil stains. 1 tile = 4 m */
  /** Scanned asphalt (CC0, Poly Haven), 4 m per repeat. */
  asphalt: () => memo('asphalt', () => scan(ASPHALT_JPG, 0.9)),

  /** Concrete: light grey with pores. */
  concrete: () => memo('concrete', () => {
    const { c, g } = canvas(512);
    noiseFill(g, 512, 512, [150, 148, 142], [190, 188, 182], 4, 5, 21, 1.2);
    seed(5); speckle(g, 512, 512, 4000, ['#8a8a86', '#d7d5cf'], 0.4, 1.0, 0.35);
    return { map: toTex(c), normal: toTex(heightToNormal(c, 0.8), { srgb: false }) };
  }),

  /** Granite paving slabs 60x60 cm with joints. Tile = 2.4 m (4x4 slabs). */
  paving: (tone: 'grey' | 'warm' = 'grey') => memo('paving' + tone, () => {
    const S = 1024, n = 4, cell = S / n;
    const { c, g } = canvas(S);
    const base = tone === 'grey' ? [[150, 150, 148], [182, 180, 176]] : [[168, 150, 128], [196, 178, 154]];
    noiseFill(g, S, S, base[0], base[1], 8, 4, 31, 1.1);
    seed(9);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '0,0,0'},${rr(0.02, 0.09)})`;
      g.fillRect(x * cell, y * cell, cell, cell);
    }
    speckle(g, S, S, 22000, ['#6d6d6b', '#e8e6e0', '#3d3d3d', '#a39e94'], 0.4, 1.2, 0.45);
    const h = canvas(S); h.g.fillStyle = '#fff'; h.g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(74,70,64,0.72)'; g.lineWidth = 3.4; h.g.strokeStyle = '#000'; h.g.lineWidth = 4;
    for (let i = 0; i <= n; i++) {
      for (const gg of [g, h.g]) {
        gg.beginPath(); gg.moveTo(i * cell, 0); gg.lineTo(i * cell, S); gg.stroke();
        gg.beginPath(); gg.moveTo(0, i * cell); gg.lineTo(S, i * cell); gg.stroke();
      }
    }
    return { map: toTex(c), normal: toTex(heightToNormal(h.c, 2.5), { srgb: false }) };
  }),

  /** Lawn grass, tile = 6 m */
  grass: (season: string) => memo('grass' + season, () => {
    const S = 512;
    const { c, g } = canvas(S);
    const cols: Record<string, number[][]> = {
      summer: [[46, 78, 30], [92, 124, 52]],
      autumn: [[78, 86, 40], [128, 122, 64]],
      winter: [[84, 88, 58], [124, 118, 84]],
    };
    const [a, b] = cols[season] ?? cols.summer;
    noiseFill(g, S, S, a, b, 5, 5, 41, 1.4);
    seed(13);
    // blades
    for (let i = 0; i < 26000; i++) {
      const x = rand() * S, y = rand() * S, l = rr(2, 6);
      const t = rand();
      g.strokeStyle = `rgba(${a[0] + (b[0] - a[0]) * t + 20},${a[1] + (b[1] - a[1]) * t + 25},${a[2] + (b[2] - a[2]) * t},${rr(0.25, 0.6)})`;
      g.lineWidth = rr(0.6, 1.2);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-1.5, 1.5), y - l); g.stroke();
    }
    return { map: toTex(c), normal: toTex(heightToNormal(c, 1.2), { srgb: false }) };
  }),

  /** Red plastic running track surface (granular). tile = 2 m */
  rubber: () => memo('rubber', () => {
    const { c, g } = canvas(256);
    noiseFill(g, 256, 256, [150, 52, 40], [178, 70, 52], 16, 3, 51, 1.2);
    seed(17); speckle(g, 256, 256, 9000, ['#7b231b', '#c8634d', '#9a3a2c'], 0.4, 0.9, 0.7);
    return { map: toTex(c), normal: toTex(heightToNormal(c, 1.0), { srgb: false }) };
  }),

  /** Ceramic facade tile (small 45x95 mm look) – detail tile = 1 m */
  facadeTile: (rgb: number[]) => memo('ftile' + rgb.join(), () => {
    const S = 256;
    const { c, g } = canvas(S);
    noiseFill(g, S, S, rgb.map(v => v - 14), rgb.map(v => v + 6), 8, 3, 61, 1.0);
    const h = canvas(S); h.g.fillStyle = '#fff'; h.g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(0,0,0,0.10)'; h.g.strokeStyle = '#000'; g.lineWidth = 1.2; h.g.lineWidth = 1.5;
    const rows = 10, cols = 5;
    for (let y = 0; y <= rows; y++) {
      for (const gg of [g, h.g]) { gg.beginPath(); gg.moveTo(0, y * S / rows); gg.lineTo(S, y * S / rows); gg.stroke(); }
      for (let x = 0; x <= cols; x++) {
        const ox = (y % 2) * (S / cols / 2);
        for (const gg of [g, h.g]) { gg.beginPath(); gg.moveTo(x * S / cols + ox, y * S / rows); gg.lineTo(x * S / cols + ox, (y + 1) * S / rows); gg.stroke(); }
      }
    }
    return { map: toTex(c), normal: toTex(heightToNormal(h.c, 1.2), { srgb: false }) };
  }),

  /** Grey fired brick (青砖) wall. tile = 1.2 m */
  greyBrick: () => memo('greyBrick', () => {
    const S = 512; const { c, g } = canvas(S);
    const h = canvas(S); h.g.fillStyle = '#000'; h.g.fillRect(0, 0, S, S);
    g.fillStyle = '#7d7f80'; g.fillRect(0, 0, S, S);
    seed(23);
    const rows = 20, bw = S / 4;
    for (let y = 0; y < rows; y++) {
      const off = (y % 2) * bw / 2;
      for (let x = -1; x < 5; x++) {
        const v = rr(92, 128);
        g.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        g.fillRect(x * bw + off + 2, y * S / rows + 2, bw - 4, S / rows - 4);
        h.g.fillStyle = '#fff'; h.g.fillRect(x * bw + off + 2, y * S / rows + 2, bw - 4, S / rows - 4);
      }
    }
    speckle(g, S, S, 3000, ['#555', '#aaa'], 0.4, 1, 0.3);
    return { map: toTex(c), normal: toTex(heightToNormal(h.c, 2), { srgb: false }) };
  }),

  /** Imperial red plaster wall (红墙). */
  redWall: () => memo('redWall', () => {
    const S = 256; const { c, g } = canvas(S);
    noiseFill(g, S, S, [128, 34, 26], [158, 52, 38], 4, 5, 71, 1.4);
    return { map: toTex(c) };
  }),

  /** Lacquered red timber (columns, frames). */
  redLacquer: () => memo('redLacquer', () => {
    const S = 256; const { c, g } = canvas(S);
    noiseFill(g, S, S, [120, 20, 16], [150, 30, 22], 3, 4, 81, 1.1);
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(60,0,0,${rr(0.03, 0.08)})`; g.beginPath(); const x = rand() * S; g.moveTo(x, 0); g.lineTo(x + rr(-4, 4), S); g.stroke(); }
    return { map: toTex(c) };
  }),

  /** Glazed tubular roof tiles (筒瓦). U across slope (1 tile = 1 m = 4 rolls), V down slope (1 = 1 m). */
  roofTiles: (kind: 'glazedGold' | 'glazedOrange' | 'glazedGreen' | 'grey') => memo('roof' + kind, () => {
    const W = 256, H = 256, rolls = 4, courses = 3;
    const { c, g } = canvas(W, H);
    const h = canvas(W, H);
    const pal: Record<string, number[]> = { glazedGold: [196, 142, 38], glazedOrange: [196, 100, 34], glazedGreen: [72, 116, 97], grey: [92, 96, 98] };
    const base = pal[kind];
    seed(kind.length * 7);
    for (let i = 0; i < rolls; i++) {
      const x0 = i * W / rolls;
      // valley (板瓦) then roll (筒瓦)
      for (let x = 0; x < W / rolls; x++) {
        const u = x / (W / rolls);
        // roll occupies middle 45%
        const inRoll = Math.abs(u - 0.5) < 0.22;
        let hgt: number, shade: number;
        if (inRoll) { const k = (u - 0.5) / 0.22; hgt = Math.sqrt(1 - k * k); shade = 0.75 + 0.35 * hgt - 0.25 * k; }
        else { const k = u < 0.5 ? u / 0.28 : (1 - u) / 0.28; hgt = 0.15 * (1 - k); shade = 0.62 + 0.1 * k; }
        const v = rr(0.96, 1.04);
        g.fillStyle = `rgb(${base[0] * shade * v | 0},${base[1] * shade * v | 0},${base[2] * shade * v | 0})`;
        g.fillRect(x0 + x, 0, 1, H);
        const hv = hgt * 255 | 0; h.g.fillStyle = `rgb(${hv},${hv},${hv})`; h.g.fillRect(x0 + x, 0, 1, H);
      }
    }
    // tile courses: overlapping ends
    for (let k = 0; k < courses; k++) {
      const y = k * H / courses;
      const grd = g.createLinearGradient(0, y, 0, y + 10);
      grd.addColorStop(0, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, y, W, 10);
      h.g.fillStyle = 'rgba(0,0,0,0.35)'; h.g.fillRect(0, y, W, 4);
    }
    if (kind !== 'grey') { // glaze highlights
      g.globalCompositeOperation = 'screen';
      for (let i = 0; i < rolls; i++) { g.fillStyle = 'rgba(255,240,200,0.18)'; g.fillRect(i * W / rolls + W / rolls * 0.42, 0, 3, H); }
      g.globalCompositeOperation = 'source-over';
    } else {
      speckle(g, W, H, 1500, ['#5d6062', '#7f8486', '#4a4c4d'], 0.5, 1.4, 0.5);
    }
    return { map: toTex(c), normal: toTex(heightToNormal(h.c, 4), { srgb: false }) };
  }),

  /** Painted beam band (旋子彩画) – blue/green with gold, horizontal repeat = 3 m */
  paintedBeam: () => memo('paintedBeam', () => {
    const W = 512, H = 128; const { c, g } = canvas(W, H);
    g.fillStyle = '#1f4f7a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2d7a5e'; g.fillRect(0, 0, W, H / 2);
    // gold outlines
    g.strokeStyle = '#d8b55a'; g.lineWidth = 3;
    g.strokeRect(2, 2, W - 4, H - 4);
    // 箍头 bands at ends
    for (const x of [0, W - 46]) {
      g.fillStyle = '#2d7a5e'; g.fillRect(x, 0, 46, H);
      g.fillStyle = '#1f4f7a'; g.fillRect(x + 12, 0, 22, H);
      g.strokeStyle = '#e6c56a'; g.strokeRect(x + 4, 4, 38, H - 8);
    }
    // central 旋子 rosettes
    const cx = W / 2, cy = H / 2;
    for (const [x, r] of [[cx, 46], [cx - 130, 34], [cx + 130, 34]] as [number, number][]) {
      for (let ring = 3; ring >= 1; ring--) {
        g.beginPath(); g.arc(x, cy, r * ring / 3, 0, Math.PI * 2);
        g.fillStyle = ring % 2 ? '#2d7a5e' : '#1f4f7a'; g.fill();
        g.strokeStyle = '#ecd07a'; g.lineWidth = 2.5; g.stroke();
      }
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2;
        g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.22, r * 0.1, a, 0, Math.PI * 2);
        g.fillStyle = '#f2f0e6'; g.fill(); g.strokeStyle = '#d4a944'; g.lineWidth = 1.5; g.stroke();
      }
      g.beginPath(); g.arc(x, cy, r * 0.18, 0, Math.PI * 2); g.fillStyle = '#d8382c'; g.fill();
    }
    // 卷草 scrolls
    g.strokeStyle = '#e3c063'; g.lineWidth = 2;
    for (let x = 60; x < W - 60; x += 24) { g.beginPath(); g.arc(x, 18, 8, 0, Math.PI); g.stroke(); g.beginPath(); g.arc(x + 12, H - 18, 8, Math.PI, 0); g.stroke(); }
    return { map: toTex(c) };
  }),

  /** Lattice door/window panel (格扇) – red frame with gilt lattice. 1 tile = 1 panel */
  latticeDoor: () => memo('latticeDoor', () => {
    const W = 128, H = 384; const { c, g } = canvas(W, H);
    g.fillStyle = '#7d1810'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2a1410'; g.fillRect(10, 14, W - 20, H * 0.55);
    g.strokeStyle = '#c4973f'; g.lineWidth = 3;
    for (let y = 22; y < H * 0.55 + 6; y += 18) { g.beginPath(); g.moveTo(10, y); g.lineTo(W - 10, y); g.stroke(); }
    for (let x = 18; x < W - 10; x += 18) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x, 14 + H * 0.55); g.stroke(); }
    g.fillStyle = '#902016'; g.fillRect(10, H * 0.62, W - 20, H * 0.12);
    g.strokeStyle = '#c4973f'; g.strokeRect(16, H * 0.64, W - 32, H * 0.08);
    g.fillStyle = '#902016'; g.fillRect(10, H * 0.8, W - 20, H * 0.17);
    g.strokeRect(16, H * 0.82, W - 32, H * 0.13);
    return { map: toTex(c) };
  }),

  /** Tree bark. */
  bark: (tone: 'dark' | 'light' | 'red' = 'dark') => memo('bark' + tone, () => {
    const S = 256; const { c, g } = canvas(S);
    const p: Record<string, number[][]> = { dark: [[52, 42, 34], [96, 82, 66]], light: [[110, 104, 96], [156, 150, 140]], red: [[92, 52, 36], [140, 92, 66]] };
    noiseFill(g, S, S, p[tone][0], p[tone][1], 6, 4, 91, 1.3);
    g.globalAlpha = 0.5;
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = rand() > 0.5 ? 'rgba(20,14,10,0.6)' : 'rgba(170,160,150,0.25)';
      g.lineWidth = rr(1, 3);
      const x = rand() * S; g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y < S; y += 16) g.lineTo(x + rr(-3, 3), y);
      g.stroke();
    }
    g.globalAlpha = 1;
    return { map: toTex(c), normal: toTex(heightToNormal(c, 3), { srgb: false }) };
  }),

  /** Leaf cluster card with alpha. Colours vary per species/season. */
  leaves: (key: string, palette: string[], shape: 'broad' | 'needle' | 'fan' | 'small' = 'broad', density = 1) => memo('leaves' + key, () => {
    const S = 256; const { c, g } = canvas(S);
    g.clearRect(0, 0, S, S);
    seed(key.length * 101 + palette.length);
    const n = (shape === 'needle' ? 900 : shape === 'small' ? 700 : 340) * density;
    for (let i = 0; i < n; i++) {
      // distribute in a soft disc
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * S * 0.46;
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      const shade = 0.55 + 0.45 * (1 - r / (S * 0.5)) * rr(0.6, 1.1);
      g.save(); g.translate(x, y); g.rotate(rand() * Math.PI * 2);
      const col = pick(palette);
      g.fillStyle = col; g.globalAlpha = 1;
      g.filter = `brightness(${shade.toFixed(2)})`;
      if (shape === 'needle') { g.fillRect(-0.7, -7, 1.4, 14); }
      else if (shape === 'fan') { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 9, -0.9, 0.9); g.closePath(); g.fill(); }
      else if (shape === 'small') { g.beginPath(); g.ellipse(0, 0, 3.2, 1.8, 0, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.ellipse(0, 0, 8, 3.6, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-7, 0); g.lineTo(7, 0); g.stroke(); }
      g.restore();
    }
    g.filter = 'none';
    return { map: toTex(c, { wrap: false }) };
  }),

  /** Football turf with mowing stripes: u along field length. 1 tile = 10 m */
  turf: () => memo('turf', () => {
    const S = 256; const { c, g } = canvas(S);
    noiseFill(g, S, S, [58, 92, 46], [78, 114, 58], 8, 3, 111, 1.0);
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, 0, S / 2, S);
    seed(29); speckle(g, S, S, 6000, ['#38592f', '#86a56c'], 0.4, 0.9, 0.5);
    return { map: toTex(c), normal: toTex(heightToNormal(c, 0.6), { srgb: false }) };
  }),

  water: () => memo('waterN', () => {
    const S = 256; const { c, g } = canvas(S);
    noiseFill(g, S, S, [0, 0, 0], [255, 255, 255], 8, 4, 131, 1.0);
    return toTex(heightToNormal(c, 3), { srgb: false });
  }),

  /** Soft radial light pool for lamps at night (additive decal). */
  glow: () => memo('glow', () => {
    const S = 128; const { c, g } = canvas(S);
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    return toTex(c, { wrap: false });
  }),

  /** Weeping willow strand card: thin hanging twigs with narrow leaves, alpha. */
  willow: (season: string) => memo('willow' + season, () => {
    const W = 128, H = 512; const { c, g } = canvas(W, H);
    g.clearRect(0, 0, W, H);
    const pal: Record<string, string[]> = {
      summer: ['#6f9a3a', '#86ad48', '#5b8a2e', '#9cc25a', '#4f7a28'],
      autumn: ['#a8a840', '#c0b850', '#8f9a36', '#d0c46a', '#7f8a30'],
      winter: ['#8a8a5a', '#9a9468', '#7a7a50'],
    };
    const cols = pal[season] ?? pal.summer;
    seed(season.length * 31 + 7);
    const strands = 9;
    for (let s = 0; s < strands; s++) {
      const x0 = 10 + (s / (strands - 1)) * (W - 20) + rr(-4, 4);
      const len = H * rr(0.7, 1);
      g.strokeStyle = 'rgba(70,60,40,0.9)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, 0);
      let x = x0;
      for (let y = 0; y < len; y += 8) { x += rr(-0.8, 0.8); g.lineTo(x, y); }
      g.stroke();
      x = x0;
      const dens = season === 'winter' ? 0.25 : 1;
      for (let y = 4; y < len; y += 3.2) {
        x += rr(-0.25, 0.25);
        if (rand() > dens) continue;
        const side = rand() < 0.5 ? -1 : 1;
        g.save(); g.translate(x, y); g.rotate(side * rr(0.15, 0.5));
        g.fillStyle = pick(cols);
        g.filter = `brightness(${rr(0.75, 1.15).toFixed(2)})`;
        g.beginPath(); g.ellipse(side * 3.2, 0, 4.2, 1.3, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }
    g.filter = 'none';
    return { map: toTex(c, { wrap: false }) };
  }),

  /** Palm frond: central rib with leaflets, alpha. u along frond. */
  frond: () => memo('frond', () => {
    const W = 512, H = 128; const { c, g } = canvas(W, H);
    g.clearRect(0, 0, W, H);
    seed(77);
    g.strokeStyle = '#6a6a30'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    for (let x = 6; x < W; x += 5) {
      const t = x / W, l = (H / 2 - 4) * Math.sin(Math.PI * Math.min(1, t * 1.15)) * rr(0.8, 1);
      for (const s of [-1, 1]) {
        g.strokeStyle = pick(['#3e6a26', '#4a7a2c', '#2f5a1e', '#5a8a34']); g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(x, H / 2); g.quadraticCurveTo(x + 8, H / 2 + s * l * 0.5, x + 14, H / 2 + s * l); g.stroke();
      }
    }
    return { map: toTex(c, { wrap: false }) };
  }),

  /** Dark-grey slate / stone cladding block pattern. tile = 1.2 m */
  stoneClad: (rgb: number[]) => memo('clad' + rgb.join(), () => {
    const S = 256; const { c, g } = canvas(S);
    noiseFill(g, S, S, rgb.map(v => v - 10), rgb.map(v => v + 8), 6, 4, 171, 1.1);
    const h = canvas(S); h.g.fillStyle = '#fff'; h.g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(0,0,0,0.18)'; h.g.strokeStyle = '#000'; g.lineWidth = 1.5; h.g.lineWidth = 2;
    for (let y = 0; y <= 4; y++) {
      for (const gg of [g, h.g]) { gg.beginPath(); gg.moveTo(0, y * S / 4); gg.lineTo(S, y * S / 4); gg.stroke(); }
      for (let x = 0; x <= 2; x++) { const ox = (y % 2) * S / 4; for (const gg of [g, h.g]) { gg.beginPath(); gg.moveTo(x * S / 2 + ox, y * S / 4); gg.lineTo(x * S / 2 + ox, (y + 1) * S / 4); gg.stroke(); } }
    }
    return { map: toTex(c), normal: toTex(heightToNormal(h.c, 1.5), { srgb: false }) };
  }),
};

/* --------------------------- facades ---------------------------- */

export type FacadeStyle = {
  wall: number[];           // base wall rgb
  band?: number[];          // horizontal spandrel band colour
  glass: number[];          // glass tint
  frame: string;            // window frame colour
  bay: number;              // metres per window column
  floor: number;            // metres per storey
  winW: number; winH: number; sill: number; // window size (fraction of bay / floor)
  mullions?: number;        // vertical mullions per window
  pier?: number[];          // optional vertical pilaster colour
  balcony?: boolean;
  ac?: boolean;             // air-conditioner boxes under windows
  curtain?: boolean;        // full glass curtain wall
};

/**
 * A facade atlas: COLS×ROWS window bays. Returns colour map, roughness/metal map and an
 * emissive map with a random pattern of lit rooms for night.
 */
export function facade(key: string, st: FacadeStyle) {
  return memo('facade' + key, () => {
    const COLS = 8, ROWS = 8, PX = 96; // px per bay
    const PY = Math.round(PX * st.floor / st.bay);
    const W = COLS * PX, H = ROWS * PY;
    const col = canvas(W, H), rough = canvas(W, H), emis = canvas(W, H), hgt = canvas(W, H);
    const g = col.g;
    seed(key.length * 977 + W);
    // wall base with grime streaks
    noiseFill(g, W, H, st.wall.map(v => v - 12), st.wall.map(v => v + 6), 6, 4, 141 + key.length, 1.1);
    for (let i = 0; i < 80; i++) {
      const x = rand() * W, y = rand() * H, l = rr(20, 120);
      const grd = g.createLinearGradient(0, y, 0, y + l);
      grd.addColorStop(0, 'rgba(60,55,50,0.10)'); grd.addColorStop(1, 'rgba(60,55,50,0)');
      g.fillStyle = grd; g.fillRect(x, y, rr(2, 8), l);
    }
    rough.g.fillStyle = 'rgb(0,210,0)'; rough.g.fillRect(0, 0, W, H);        // G = roughness, B = metalness
    emis.g.fillStyle = '#000'; emis.g.fillRect(0, 0, W, H);
    hgt.g.fillStyle = '#808080'; hgt.g.fillRect(0, 0, W, H);

    for (let r = 0; r < ROWS; r++) {
      const y0 = r * PY;
      if (st.band) { g.fillStyle = `rgb(${st.band})`; g.fillRect(0, y0 + PY - PY * 0.12, W, PY * 0.12); hgt.g.fillStyle = '#9a9a9a'; hgt.g.fillRect(0, y0 + PY - PY * 0.12, W, PY * 0.12); }
      for (let k = 0; k < COLS; k++) {
        const x0 = k * PX;
        if (st.pier) { g.fillStyle = `rgb(${st.pier})`; g.fillRect(x0, y0, PX * 0.08, PY); }
        const ww = PX * st.winW, wh = PY * st.winH;
        const wx = x0 + (PX - ww) / 2, wy = y0 + PY * (1 - st.sill) - wh;
        if (st.curtain) {
          // glass curtain: whole bay
          const gx = x0 + 2, gy = y0 + 2, gw = PX - 4, gh = PY - 4;
          const t = rr(-10, 10);
          const grd = g.createLinearGradient(gx, gy, gx + gw, gy + gh);
          grd.addColorStop(0, `rgb(${st.glass[0] + 30 + t},${st.glass[1] + 34 + t},${st.glass[2] + 36 + t})`);
          grd.addColorStop(1, `rgb(${st.glass[0] + t},${st.glass[1] + t},${st.glass[2] + t})`);
          g.fillStyle = grd; g.fillRect(gx, gy, gw, gh);
          g.fillStyle = st.frame; g.fillRect(x0, y0, PX, 3); g.fillRect(x0, y0, 3, PY); g.fillRect(x0 + PX / 2 - 1, y0, 2, PY);
          rough.g.fillStyle = 'rgb(0,18,40)'; rough.g.fillRect(gx, gy, gw, gh);
          hgt.g.fillStyle = '#606060'; hgt.g.fillRect(gx, gy, gw, gh);
        } else {
          // reveal shadow
          g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
          // glass with sky reflection gradient + interior hint
          const t = rr(-12, 12);
          const grd = g.createLinearGradient(wx, wy, wx, wy + wh);
          grd.addColorStop(0, `rgb(${st.glass[0] + 40 + t},${st.glass[1] + 46 + t},${st.glass[2] + 50 + t})`);
          grd.addColorStop(1, `rgb(${st.glass[0] + t},${st.glass[1] + t},${st.glass[2] + t})`);
          g.fillStyle = grd; g.fillRect(wx, wy, ww, wh);
          // curtains in some rooms
          if (rand() < 0.35) { g.fillStyle = `rgba(${pick(['230,226,214', '200,210,220', '214,196,170'])},0.55)`; g.fillRect(wx + (rand() < 0.5 ? 0 : ww * 0.6), wy, ww * 0.4, wh); }
          // frames & mullions
          g.strokeStyle = st.frame; g.lineWidth = 3; g.strokeRect(wx, wy, ww, wh);
          const m = st.mullions ?? 2;
          g.lineWidth = 2;
          for (let i = 1; i < m; i++) { g.beginPath(); g.moveTo(wx + ww * i / m, wy); g.lineTo(wx + ww * i / m, wy + wh); g.stroke(); }
          g.beginPath(); g.moveTo(wx, wy + wh * 0.28); g.lineTo(wx + ww, wy + wh * 0.28); g.stroke();
          // sill
          g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(wx - 4, wy + wh, ww + 8, 3);
          rough.g.fillStyle = 'rgb(0,14,30)'; rough.g.fillRect(wx, wy, ww, wh);
          hgt.g.fillStyle = '#505050'; hgt.g.fillRect(wx, wy, ww, wh);
          if (st.ac && rand() < 0.5) {
            g.fillStyle = '#e8e8e4'; g.fillRect(wx + ww * 0.65, wy + wh + 6, PX * 0.24, PY * 0.13);
            g.fillStyle = '#9a9a96'; for (let i = 0; i < 5; i++) g.fillRect(wx + ww * 0.65 + 2, wy + wh + 8 + i * 3, PX * 0.24 - 4, 1);
          }
        }
        // lit rooms at night: warm or cool, some off
        const lit = rand();
        if (lit < 0.62) {
          const warm = rand() < 0.65;
          const v = rr(0.55, 1);
          emis.g.fillStyle = warm ? `rgb(${255 * v | 0},${208 * v | 0},${150 * v | 0})` : `rgb(${215 * v | 0},${232 * v | 0},${255 * v | 0})`;
          if (st.curtain) emis.g.fillRect(x0 + 3, y0 + 3, PX - 6, PY - 6);
          else emis.g.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      }
    }
    const map = toTex(col.c), roughnessMap = toTex(rough.c, { srgb: false }), emissiveMap = toTex(emis.c), normalMap = toTex(heightToNormal(hgt.c, 3), { srgb: false });
    return { map, roughnessMap, metalnessMap: roughnessMap, emissiveMap, normalMap, tileW: st.bay * COLS, tileH: st.floor * ROWS };
  });
}


/* ---------------- realistic walls & window atlas (campus) ---------------- */

/** Weathered tiled wall, one tile = 6 m × 6 m: small ceramic tiles, rain streaks, grime. */
export function grimeWall(rgb: number[]) {
  return memo('grime' + rgb.join(), () => {
    const S = 1024;
    const { c, g } = canvas(S);
    seed(rgb[0] * 7 + rgb[1] * 3 + rgb[2]);
    noiseFill(g, S, S, rgb.map(v => v - 10), rgb.map(v => v + 5), 8, 4, 97, 1.0);
    // per-tile tint variation (tiles 0.24 m × 0.06 m ≈ 41×10 px)
    for (let y = 0; y < S; y += 10) for (let x = (y / 10) % 2 ? -20 : 0; x < S; x += 41) {
      const t = rr(-7, 7); g.fillStyle = t > 0 ? `rgba(255,255,255,${t / 160})` : `rgba(0,0,0,${-t / 160})`; g.fillRect(x, y, 41, 10);
    }
    const h = canvas(S); h.g.fillStyle = '#fff'; h.g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(0,0,0,0.13)'; h.g.strokeStyle = '#000'; g.lineWidth = 1; h.g.lineWidth = 1.4;
    for (let y = 0; y <= S; y += 10) for (const gg of [g, h.g]) { gg.beginPath(); gg.moveTo(0, y); gg.lineTo(S, y); gg.stroke(); }
    for (let y = 0; y < S; y += 10) for (let x = (y / 10) % 2 ? -20 : 0; x < S; x += 41) for (const gg of [g, h.g]) { gg.beginPath(); gg.moveTo(x, y); gg.lineTo(x, y + 10); gg.stroke(); }
    // rain streaks running down from ledges every ~ floor (3.6 m = 614 px), plus random runs
    for (let i = 0; i < 260; i++) {
      const x = rand() * S, y = (rand() < 0.6 ? Math.floor(rand() * 3) * S / 3 + rr(0, 20) : rand() * S), l = rr(40, 320), w = rr(1.5, 7);
      const grd = g.createLinearGradient(0, y, 0, y + l);
      const a = rr(0.05, 0.16);
      grd.addColorStop(0, `rgba(45,42,38,${a})`); grd.addColorStop(0.3, `rgba(45,42,38,${a * 0.7})`); grd.addColorStop(1, 'rgba(45,42,38,0)');
      g.fillStyle = grd; g.fillRect(x, y, w, l);
      if (y + l > S) { g.fillRect(x, y - S, w, l); }
    }
    // soft grime blotches
    for (let i = 0; i < 40; i++) {
      const x = rand() * S, y = rand() * S, r = rr(30, 140);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(50,48,40,${rr(0.03, 0.08)})`); grd.addColorStop(1, 'rgba(50,48,40,0)');
      g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return { map: toTex(c), normal: toTex(heightToNormal(h.c, 1.0), { srgb: false }) };
  });
}

/**
 * Window atlas, 4×4 variants. Each cell is one window opening: aluminium frame, mullions,
 * transom, glass with sky reflection and interior depth, curtains / blinds / open sashes.
 * rough map: G = roughness, B = metalness. emissive: lit rooms.
 */
export function windowAtlas(key: string, st: FacadeStyle, aspect: number) {
  return memo('win' + key, () => {
    const N = 4, PX = 192, PY = Math.round(PX / aspect);
    const W = N * PX, H = N * PY;
    const col = canvas(W, H), rough = canvas(W, H), emis = canvas(W, H);
    const g = col.g;
    const paint = (img?: HTMLImageElement) => {
    seed(key.length * 331 + 7);
    emis.g.fillStyle = '#000'; emis.g.fillRect(0, 0, W, H);
    const gl = st.glass;
    const m = st.mullions ?? 2;
    for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) {
      const x0 = k * PX, y0 = r * PY;
      // interior: dark room with ceiling light gradient
      const t = rr(-10, 10);
      const grd = g.createLinearGradient(x0, y0, x0, y0 + PY);
      grd.addColorStop(0, `rgb(${gl[0] + 70 + t},${gl[1] + 78 + t},${gl[2] + 82 + t})`);
      grd.addColorStop(0.45, `rgb(${gl[0] + 18 + t},${gl[1] + 22 + t},${gl[2] + 26 + t})`);
      grd.addColorStop(1, `rgb(${gl[0] - 14 + t},${gl[1] - 10 + t},${gl[2] - 6 + t})`);
      g.fillStyle = grd; g.fillRect(x0, y0, PX, PY);
      // rendered classroom behind the glass (Blender interiors, 4×4 views), dimmed by the glazing
      if (img) {
        const iw = img.width / N, ih = img.height / N;
        g.drawImage(img, k * iw, r * ih, iw, ih, x0, y0, PX, PY);
        g.fillStyle = `rgba(${gl[0] * 0.5 | 0},${gl[1] * 0.5 | 0},${gl[2] * 0.5 | 0},0.38)`; g.fillRect(x0, y0, PX, PY);
      }
      // diagonal sky reflection sheen
      g.save(); g.beginPath(); g.rect(x0, y0, PX, PY); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath(); const sx = x0 + rr(-PX, PX * 0.5); g.moveTo(sx, y0 + PY); g.lineTo(sx + PX * 0.45, y0 + PY); g.lineTo(sx + PX * 1.3, y0); g.lineTo(sx + PX * 0.85, y0); g.fill();
      g.restore();
      // furnishing
      const kind = rand();
      if (kind < 0.3) { // curtains drawn to one side
        g.fillStyle = pick(['rgba(226,222,208,0.85)', 'rgba(190,206,222,0.85)', 'rgba(214,190,160,0.85)', 'rgba(170,196,170,0.85)']);
        const cw = PX * rr(0.18, 0.4); g.fillRect(rand() < 0.5 ? x0 : x0 + PX - cw, y0 + PY * 0.08, cw, PY * 0.9);
        g.fillStyle = 'rgba(0,0,0,0.12)'; for (let q = 0; q < 6; q++) g.fillRect(x0 + rr(0, PX), y0 + PY * 0.08, 2, PY * 0.9);
      } else if (kind < 0.45) { // roller blind half down
        g.fillStyle = 'rgba(232,230,222,0.9)'; g.fillRect(x0, y0, PX, PY * rr(0.2, 0.55));
      } else if (kind < 0.55) { // open sash: darker pane
        g.fillStyle = 'rgba(10,14,18,0.55)'; g.fillRect(x0 + PX * (rand() < 0.5 ? 0 : 0.5), y0 + PY * 0.3, PX * 0.5, PY * 0.7);
      }
      if (rand() < 0.35) { g.fillStyle = 'rgba(30,30,30,0.35)'; g.fillRect(x0 + PX * 0.1, y0 + PY * 0.78, PX * 0.8, PY * 0.05); } // desks / rail
      // frames
      const fw = Math.max(5, PX * 0.045);
      g.fillStyle = st.frame;
      g.fillRect(x0, y0, PX, fw); g.fillRect(x0, y0 + PY - fw, PX, fw); g.fillRect(x0, y0, fw, PY); g.fillRect(x0 + PX - fw, y0, fw, PY);
      for (let i = 1; i < m; i++) g.fillRect(x0 + PX * i / m - fw * 0.4, y0, fw * 0.8, PY);
      g.fillRect(x0, y0 + PY * 0.26, PX, fw * 0.8);
      // frame bevel shading
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0 + fw, y0 + fw, PX - 2 * fw, 2); g.fillRect(x0 + fw, y0 + fw, 2, PY - 2 * fw);
      // roughness/metal: glass smooth + metallic-ish, frames satin
      rough.g.fillStyle = 'rgb(0,20,150)'; rough.g.fillRect(x0, y0, PX, PY);
      rough.g.fillStyle = 'rgb(0,120,60)';
      rough.g.fillRect(x0, y0, PX, fw); rough.g.fillRect(x0, y0 + PY - fw, PX, fw); rough.g.fillRect(x0, y0, fw, PY); rough.g.fillRect(x0 + PX - fw, y0, fw, PY);
      if (kind < 0.45) { rough.g.fillStyle = 'rgb(0,200,0)'; } // fabric isn't glossy behind glass, keep glass gloss though
      // night
      if (rand() < 0.66) {
        const warm = rand() < 0.6, v = rr(0.5, 1);
        emis.g.fillStyle = warm ? `rgb(${255 * v | 0},${214 * v | 0},${160 * v | 0})` : `rgb(${220 * v | 0},${236 * v | 0},${255 * v | 0})`;
        emis.g.fillRect(x0 + fw, y0 + fw, PX - 2 * fw, PY - 2 * fw);
        if (img) { // lit room: the classroom picture, tinted by the lamp colour
          const iw = img.width / N, ih = img.height / N;
          emis.g.globalCompositeOperation = 'multiply';
          emis.g.drawImage(img, k * iw, r * ih, iw, ih, x0 + fw, y0 + fw, PX - 2 * fw, PY - 2 * fw);
          emis.g.globalCompositeOperation = 'source-over';
        }
        emis.g.fillStyle = '#000';
        for (let i = 1; i < m; i++) emis.g.fillRect(x0 + PX * i / m - fw * 0.4, y0, fw * 0.8, PY);
      }
    }
    };
    paint();
    const out = { map: toTex(col.c, { wrap: false }), roughnessMap: toTex(rough.c, { srgb: false, wrap: false }), emissiveMap: toTex(emis.c, { wrap: false }) };
    roomsImage().then(img => { paint(img); out.map.needsUpdate = true; out.emissiveMap.needsUpdate = true; out.roughnessMap.needsUpdate = true; });
    return out;
  });
}
let roomsImg: Promise<HTMLImageElement> | null = null;
const roomsImage = () => (roomsImg ??= new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = ROOMS_JPG; }));

/* ---------------------------- text ---------------------------- */

/** 毛笔字：the site brings its own brush font, so that signs look the same on every computer and phone */
const CALLI = '"Campus Brush","STXingkai","华文行楷","STKaiti","KaiTi","楷体",serif';
export async function loadBrush() { try { const f = new FontFace('Campus Brush', `url(${BRUSH})`); await f.load(); document.fonts.add(f); } catch (e) { console.warn('brush font not available', e); } }
export const KAI = '"KaiTi","楷体","STKaiti","Campus Brush",serif';

/** Render a text plate (for signboards / plaques / banners). */
/** Embedded scan → colour map plus a height-derived normal map, both filled in once the JPEG has decoded. */
function scan(src: string, bump: number) {
  const { c, g } = canvas(1024); g.fillStyle = '#5a5a54'; g.fillRect(0, 0, 1024, 1024);
  const map = toTex(c), normal = toTex(heightToNormal(c, bump), { srgb: false });
  const im = new Image();
  im.onload = () => { g.drawImage(im, 0, 0, 1024, 1024); map.needsUpdate = true; normal.image = heightToNormal(c, bump); normal.needsUpdate = true; };
  im.src = src;
  return { map, normal };
}

export function textTexture(text: string, o: { w: number; h: number; bg?: string; color: string; font?: string; vertical?: boolean; border?: string; size?: number; stroke?: string; glow?: string }) {
  const { c, g } = canvas(o.w, o.h);
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, o.w, o.h); } else g.clearRect(0, 0, o.w, o.h);
  if (o.border) { g.strokeStyle = o.border; g.lineWidth = Math.max(4, o.h * 0.05); g.strokeRect(g.lineWidth, g.lineWidth, o.w - g.lineWidth * 2, o.h - g.lineWidth * 2); }
  g.fillStyle = o.color; g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = o.font ?? CALLI;
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = o.h * 0.08; }
  if (o.vertical) {
    const chars = [...text]; const step = o.h / (chars.length + 0.6);
    const size = o.size ?? Math.min(o.w * 0.78, step * 0.92);
    g.font = `${size}px ${font}`;
    chars.forEach((ch, i) => { if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = size * 0.06; g.strokeText(ch, o.w / 2, step * (i + 0.8)); } g.fillText(ch, o.w / 2, step * (i + 0.8)); });
  } else {
    const chars = [...text];
    const size = o.size ?? Math.min(o.h * 0.72, (o.w * 0.92) / chars.length);
    g.font = `${size}px ${font}`;
    const step = Math.min(size * 1.15, (o.w * 0.92) / chars.length);
    const x0 = o.w / 2 - step * (chars.length - 1) / 2;
    chars.forEach((ch, i) => { if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = size * 0.06; g.strokeText(ch, x0 + i * step, o.h / 2); } g.fillText(ch, x0 + i * step, o.h / 2); });
  }
  return toTex(c, { wrap: false });
}
export { CALLI };

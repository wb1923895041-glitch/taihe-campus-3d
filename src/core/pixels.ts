/* Textures worked out pixel by pixel, beside the page: while the campus is being put together a worker fills the canvases, and
   `painted` waits for the last of them before anything is drawn. Later on, or where a worker cannot start, it is done at once. */

/** Sent to the worker as text: it must not refer to anything outside itself. */
function painter() {
  const smooth = (x: number, a: number, b: number) => { if (x <= a) return 0; if (x >= b) return 1; x = (x - a) / (b - a); return x * x * (3 - 2 * x); };
  const hash = (x: number, y: number, k = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const wrap = (a: number, n: number) => ((a % n) + n) % n;
  /** tileable value noise, n cells across */
  const grids = new Map<number, Float64Array>(); // the random numbers at the corners of the cells, worked out once
  const grid = (n: number, k: number) => { const id = n * 1024 + k; let g = grids.get(id); if (!g) { grids.set(id, (g = new Float64Array(n * n))); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) g[b * n + a] = hash(a, b, k); } return g; };
  const vnoise = (u: number, v: number, n: number, k = 0) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), dx = x - i, dy = y - j, fx = dx * dx * (3 - 2 * dx), fy = dy * dy * (3 - 2 * dy), g = grid(n, k), a = wrap(i, n), b = wrap(i + 1, n), c = wrap(j, n) * n, d = wrap(j + 1, n) * n; return (g[c + a] * (1 - fx) + g[c + b] * fx) * (1 - fy) + (g[d + a] * (1 - fx) + g[d + b] * fx) * fy; };
  const fractal = (u: number, v: number, n: number, o: number, k = 0) => { let a = 0.5, s = 0, w = 0; for (let i = 0; i < o; i++) { s += a * vnoise(u, v, n << i, k + i); w += a; a *= 0.55; } return s / w; };

  /** a grey height picture → the slopes of its surface */
  function normal(sd: Uint8ClampedArray, w: number, h: number, strength: number) {
    const H = new Float64Array(w * h), px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < H.length; i++) H[i] = sd[i * 4] / 255;
    px[0] = px[1] = 127.5; px[2] = px[3] = 255; const all = new Uint32Array(px.buffer); all.fill(all[0]); // level ground, which is most of it where only joints are cut
    for (let y = 0; y < h; y++) {
      const row = y * w, up = (y ? y - 1 : h - 1) * w, down = (y + 1 < h ? y + 1 : 0) * w;
      for (let x = 0; x < w; x++) {
        const a = H[row + (x + 1 < w ? x + 1 : 0)], b = H[row + (x ? x - 1 : w - 1)], c = H[down + x], d = H[up + x]; if (a === b && c === d) continue;
        const dx = (a - b) * strength, dy = (c - d) * strength, l = Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
        px[i] = (-dx / l * 0.5 + 0.5) * 255; px[i + 1] = (dy / l * 0.5 + 0.5) * 255; px[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      }
    }
    return [px];
  }

  /** a stone surface: its colours, and the slopes of its heights */
  function surface(S: number, f: (u: number, v: number) => [number, number, number, number]) {
    const im = new Uint8ClampedArray(S * S * 4), hm = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const [r, gr, b, h] = f(x / S, y / S), o = (y * S + x) * 4; im[o] = r; im[o + 1] = gr; im[o + 2] = b; hm[o] = h * 255; im[o + 3] = 255; }
    return [im, normal(hm, S, S, 2.2)[0]];
  }
  /** irregular rubble with recessed mortar; one tile = 2 m */
  function rubble() {
    const N = 5; return surface(512, (u, v) => {
      let d1 = 9, d2 = 9, id = 0; const wu = u + (vnoise(u, v, 12, 3) - 0.5) * 0.02, wv = v + (vnoise(u, v, 12, 4) - 0.5) * 0.02, x = wu * N, y = wv * N * 1.5;
      for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) { const a = wrap(i, N), b = wrap(j, N * 1.5 | 0), px = i + 0.15 + 0.7 * hash(a, b, 1), py = j + 0.15 + 0.7 * hash(a, b, 2), d = Math.max(Math.abs(px - x), Math.abs(py - y)) * 0.6 + Math.hypot(px - x, py - y) * 0.4; if (d < d1) { d2 = d1; d1 = d; id = hash(a, b, 5); } else if (d < d2) d2 = d; }
      const e = smooth(d2 - d1, 0.03, 0.17), f = fractal(u, v, 10, 4, 9), l = (0.62 + 0.38 * id) * (0.72 + 0.5 * f), warm = hash(id * 91, 3), k = 0.28 + 0.72 * e; return [186 * l * k * (0.96 + 0.1 * warm), 178 * l * k, 163 * l * k * (1.05 - 0.14 * warm), e * 0.8 + f * 0.2];
    });
  }
  /** dressed granite, bush-hammered: salt and pepper with faint streaks; one tile = 1.2 m */
  function dressed(col: [number, number, number], grain: number, vein: number) {
    return surface(512, (u, v) => { const f = fractal(u, v, 6, 5, 21), p = hash(Math.floor(u * 512), Math.floor(v * 512), 7), q = vnoise(u, v, 128, 5), s = fractal(u, v * 0.999, 3, 5, 33), ve = vein * Math.pow(1 - Math.abs(2 * s - 1), 18), st = fractal(u, v, 4, 3, 51); const l = 0.86 + 0.20 * (f - 0.5) + grain * ((p - 0.5) * 0.7 + (q - 0.5)) - ve * 0.22 - Math.max(0, st - 0.62) * 0.45; return [col[0] * l, col[1] * l, col[2] * l * (1 - Math.max(0, st - 0.6) * 0.15), 0.5 + (q - 0.5) * 0.6]; });
  }
  /** Coursed ashlar: long blocks in 0.3 m courses, every one a different grey-brown, pale worn joints; one tile = 2.4 m */
  function ashlar() {
    const rows = 8; return surface(1024, (u, v) => {
      const y = v * rows + (vnoise(u, v, 24, 61) - 0.5) * 0.05, r = Math.floor(y), n = 3 + (hash(wrap(r, rows), 5, 9) > 0.5 ? 1 : 0), x = u * n + hash(wrap(r, rows), 1, 9) + (vnoise(u, v, 24, 62) - 0.5) * 0.03, i = wrap(Math.floor(x), n), fx = x - Math.floor(x), fy = y - r;
      const ex = Math.min(fx, 1 - fx) * 2.4 / n, ey = Math.min(fy, 1 - fy) * 2.4 / rows, e = smooth(Math.min(ex, ey), 0.004, 0.022), id = hash(i, wrap(r, rows), 71), warm = hash(i, wrap(r, rows), 72), f = fractal(u, v, 10, 5, 73), p = hash(Math.floor(u * 1024), Math.floor(v * 1024), 74);
      const l = (0.80 + 0.20 * id) * (0.66 + 0.66 * f) * (0.93 + 0.14 * p), j = 0.62 + 0.5 * vnoise(u, v, 40, 75), m = (a: number, k: number) => a * l * e + k * j * (1 - e); return [m(117 + 5 * warm, 98), m(115, 95), m(112 - 3 * warm, 90), e * 0.85 + f * 0.15];
    });
  }
  return { normal, rubble, dressed, ashlar } as Record<string, (...a: any[]) => Uint8ClampedArray[]>;
}

let here: ReturnType<typeof painter> | null = null, worker: Worker | null = null, building = false;
type Job = { what: string; args: unknown[]; into: HTMLCanvasElement[] };
const jobs = new Map<number, Job>(); let last = 0, idle: (() => void) | null = null;
const put = (into: HTMLCanvasElement[], px: Uint8ClampedArray[]) => into.forEach((c, i) => c.getContext('2d')!.putImageData(new ImageData(px[i] as Uint8ClampedArray<ArrayBuffer>, c.width, c.height), 0, 0));
const now = (j: Job) => put(j.into, (here ??= painter())[j.what](...j.args));
/** the worker is gone: what it still owed is done here */
const alone = () => { worker?.terminate(); worker = null; building = false; for (const j of jobs.values()) now(j); jobs.clear(); idle?.(); };

/** From now until `painted` the canvases may be filled later than they are asked for. */
export function paintBeside() {
  try {
    const url = URL.createObjectURL(new Blob([`const f=(${painter.toString()})();onmessage=e=>{const [id,what,args]=e.data,px=f[what](...args);postMessage([id,px],px.map(p=>p.buffer))}`], { type: 'text/javascript' }));
    worker = new Worker(url); building = true; worker.onerror = e => { e.preventDefault(); alone(); };
    worker.onmessage = e => { const [id, px] = e.data as [number, Uint8ClampedArray[]], j = jobs.get(id); if (!j) return; jobs.delete(id); put(j.into, px); if (!jobs.size) idle?.(); };
  } catch { worker = null; building = false; }
}
/** Nothing may be drawn before this: a canvas that is not filled yet would reach the graphics card empty. */
export async function painted() { building = false; if (jobs.size) await new Promise<void>(r => (idle = r)); worker?.terminate(); worker = null; }

/** Fills the canvases with what `painter` makes under that name. */
export function paintInto(into: HTMLCanvasElement[], what: string, ...args: unknown[]) {
  const j = { what, args, into }; if (!building || !worker) return now(j); jobs.set(++last, j); worker.postMessage([last, what, args]);
}

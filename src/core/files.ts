/* The data files beside the page (photos.js, light.js, people.js …). From disk (file://) they come in with a plain script tag, the only
   way browsers allow; from a web server they are fetched, so that the download can be shown and tried again when the line drops. */
declare const __FILE_SIZES__: Record<string, number>; // bytes once unpacked, see vite.config.ts

const got = new Map<string, number>(), asked = new Map<string, Promise<void>>();
const TRIES = 4, STALL = 30_000;

const run = (src: string) => new Promise<void>((ok, no) => {
  const s = document.createElement('script'); s.async = true; s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('script')); document.head.append(s);
});

async function download(name: string) {
  const stop = new AbortController(); let timer = 0;
  const alive = () => { clearTimeout(timer); timer = window.setTimeout(() => stop.abort(), STALL); };
  try {
    alive(); got.set(name, 0);
    const r = await fetch(`./${name}.js`, { signal: stop.signal }); if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`);
    const parts: BlobPart[] = [], reader = r.body.getReader(); let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; alive(); parts.push(value as BlobPart); got.set(name, n += value.length); }
    const url = URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }));
    try { await run(url); } finally { URL.revokeObjectURL(url); }
  } finally { clearTimeout(timer); }
}

async function fetched(name: string) {
  if (location.protocol === 'file:') return run(`./${name}.js`);
  for (let i = 1; ; i++) {
    try { return await download(name); }
    catch (e) { if (i >= TRIES) throw new Error(`${name}.js 下载失败`); console.warn('trying again', name, e); await new Promise(r => setTimeout(r, 1500 * i)); }
  }
}

/** asking twice waits for the same download */
export function file(name: string): Promise<void> {
  let p = asked.get(name);
  if (!p) { asked.set(name, p = fetched(name)); p.catch(() => asked.delete(name)); }
  return p;
}

/** how much of these files has arrived, 0–1 */
export function arrived(...names: string[]) {
  let have = 0, all = 0; for (const n of names) { const size = __FILE_SIZES__[n] ?? 0; all += size; have += Math.min(size, got.get(n) ?? 0); }
  return all ? have / all : 1;
}

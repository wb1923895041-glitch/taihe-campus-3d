/* The data files beside the page (photos.js, light.js, people.js …). From disk (file://) they come in with a plain script tag, the only
   way browsers allow; from a web server they are fetched, so that the download can be shown and tried again when the line drops. */
declare const __FILE_SIZES__: Record<string, number>; // bytes once unpacked, see vite.config.ts
declare const __FILE_MARKS__: Record<string, string>; // fingerprint of the content: the copy kept in the browser is used as long as it is the same

const got = new Map<string, number>(), asked = new Map<string, Promise<void>>(), coming = new Map<string, Promise<Blob>>();
const TRIES = 4, STALL = 30_000;

const run = (src: string) => new Promise<void>((ok, no) => {
  const s = document.createElement('script'); s.async = true; s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('script')); document.head.append(s);
});

/** files that have been here before are taken from the browser's own store, so a second visit downloads next to nothing */
const store = () => (typeof caches === 'undefined' ? Promise.resolve(null) : caches.open('taihe-files').catch(() => null));
const label = (name: string) => `./${name}.js?v=${__FILE_MARKS__[name] ?? ''}`;
async function keep(name: string, body: Blob) {
  try {
    const s = await store(); if (!s) return; const mine = new URL(label(name), location.href);
    for (const k of await s.keys()) { const u = new URL(k.url); if (u.pathname === mine.pathname && u.search !== mine.search) await s.delete(k); }
    await s.put(mine.href, new Response(body, { headers: { 'content-type': 'text/javascript' } }));
  } catch { /* no room or not allowed: it is downloaded again next time */ }
}

async function download(name: string): Promise<Blob> {
  const kept = await store().then(s => s?.match(new URL(label(name), location.href).href)).then(r => r?.blob()).catch(() => undefined);
  if (kept && kept.size === __FILE_SIZES__[name]) { got.set(name, kept.size); return new Blob([kept], { type: 'text/javascript' }); }
  const stop = new AbortController(); let timer = 0;
  const alive = () => { clearTimeout(timer); timer = window.setTimeout(() => stop.abort(), STALL); };
  try {
    alive(); got.set(name, 0);
    const r = await fetch(label(name), { signal: stop.signal }); if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`);
    const parts: BlobPart[] = [], reader = r.body.getReader(); let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; alive(); parts.push(value as BlobPart); got.set(name, n += value.length); }
    const body = new Blob(parts, { type: 'text/javascript' }); void keep(name, body); return body;
  } finally { clearTimeout(timer); }
}

async function fetched(name: string) {
  for (let i = 1; ; i++) {
    try { return await download(name); }
    catch (e) { if (i >= TRIES) throw new Error(`${name}.js 下载失败`); console.warn('trying again', name, e); await new Promise(r => setTimeout(r, 1500 * i)); }
  }
}

const bring = (name: string) => { let p = coming.get(name); if (!p) { coming.set(name, p = fetched(name)); p.catch(() => coming.delete(name)); } return p; };
async function open(name: string) {
  if (location.protocol === 'file:') return run(`./${name}.js`);
  const url = URL.createObjectURL(await bring(name)); try { await run(url); } finally { URL.revokeObjectURL(url); coming.delete(name); }
}
/** Downloads files that will be needed later, one after the other, while the page is still busy building. */
export async function ahead(...names: string[]) {
  if (location.protocol !== 'file:') for (const n of names) if (!asked.has(n)) await bring(n).catch(() => {});
}

/** asking twice waits for the same download */
export function file(name: string): Promise<void> {
  let p = asked.get(name);
  if (!p) { asked.set(name, p = open(name)); p.catch(() => asked.delete(name)); }
  return p;
}

/** how much of these files has arrived, 0–1 */
export function arrived(...names: string[]) {
  let have = 0, all = 0; for (const n of names) { const size = __FILE_SIZES__[n] ?? 0; all += size; have += Math.min(size, got.get(n) ?? 0); }
  return all ? have / all : 1;
}

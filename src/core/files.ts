/* The data files beside the page (photo_*.js, light.js, people.js …). From disk (file://) they come in with a plain script tag, the only
   way browsers allow; from a web server they are fetched, so that the download can be shown and tried again when the line drops. */
declare const __FILE_SIZES__: Record<string, number>; // bytes once unpacked, see vite.config.ts
declare const __FILE_MARKS__: Record<string, string>; // fingerprint of the content: the copy kept in the browser is used as long as it is the same

const got = new Map<string, number>(), asked = new Map<string, Promise<void>>(), coming = new Map<string, Promise<Blob>>();
export const ROOM_FILES = ['interior', 'room', 'room_2', 'roompics'];
/** some places have no picture */
export const exists = (name: string) => name in __FILE_SIZES__;

const run = (src: string) => new Promise<void>((ok, no) => {
  const s = document.createElement('script'); s.async = true; s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('script')); document.head.append(s);
});

type Wish = { name: string; now: boolean; /** asked for before: only to be moved up, if it has not begun: `now` to the very front, otherwise before the other pictures */ again?: boolean };
type News = { name: string; n?: number; body?: Blob; failed?: string };
/** Fetches files. Stands alone, so that its text can run in a worker: putting the campus together keeps the page busy for seconds on end,
    and the line would lie idle meanwhile. */
function fetcher(tell: (m: News) => void, base: string, sizes: Record<string, number>, marks: Record<string, string>, rooms: string[]) {
  const TRIES = 20, STALL = 30_000; // a line that is gone for a minute or two costs nothing but that time
  const pause = (ms: number) => new Promise(r => setTimeout(r, ms)), label = (name: string) => new URL(`./${name}.js?v=${marks[name] ?? ''}`, base).href;
  // files that have been here before are taken from the browser's own store, so a second visit downloads next to nothing
  const store = () => (typeof caches === 'undefined' ? Promise.resolve(null) : caches.open('taihe-files').catch(() => null));
  const keep = async (name: string, body: Blob) => {
    try {
      const s = await store(); if (!s) return; const now = new Set(Object.keys(marks).map(label)), dir = new URL('./', base).href;
      for (const k of await s.keys()) if (k.url.startsWith(dir) && !now.has(k.url)) await s.delete(k); // older editions, and files that no longer exist
      await s.put(label(name), new Response(body, { headers: { 'content-type': 'text/javascript' } }));
    } catch { /* no room or not allowed: it is downloaded again next time */ }
  };
  const download = async (name: string, credentials: RequestCredentials): Promise<Blob> => {
    const kept = await store().then(s => s?.match(label(name))).then(r => r?.blob()).catch(() => undefined);
    if (kept && kept.size === sizes[name]) { tell({ name, n: kept.size }); return new Blob([kept], { type: 'text/javascript' }); }
    const stop = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined, told = 0;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), STALL); };
    try {
      alive(); tell({ name, n: 0 });
      const r = await fetch(label(name), { signal: stop.signal, credentials }); if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`);
      const parts: BlobPart[] = [], reader = r.body.getReader(); let n = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; alive(); parts.push(value as BlobPart); n += value.length; if (Date.now() - told > 100) { told = Date.now(); tell({ name, n }); } }
      const body = new Blob(parts, { type: 'text/javascript' }); tell({ name, n }); void keep(name, body); return body;
    } finally { clearTimeout(timer); }
  };
  const bring = async (name: string, credentials: RequestCredentials) => {
    for (let i = 1; ; i++) {
      try { return tell({ name, body: await download(name, credentials) }); }
      catch (e) { if (i >= TRIES) return tell({ name, failed: String(e) }); console.warn('trying again', name, String(e)); await pause(Math.min(15_000, 1500 * i)); }
    }
  };
  /* Two downloads run at a time, each on a connection of its own (the browser keeps requests with and without credentials apart): over a
     long line one connection alone is slow. What is asked for goes to the front of the queue, the rest follows in the order given. While the
     rooms are on their way (they are most of the bytes), the second connection brings the pictures of what the visitor sees meanwhile. */
  const queue: string[] = [], lanes = [true, true];
  const pump = () => lanes.forEach((free, i) => {
    if (!free || !queue.length) return;
    const photo = i && rooms.includes(queue[0]) ? queue.findIndex(q => q.startsWith('photo_')) : 0, name = queue.splice(Math.max(0, photo), 1)[0];
    lanes[i] = false; void bring(name, i ? 'omit' : 'same-origin').then(() => { lanes[i] = true; pump(); });
  });
  return (wishes: Wish[]) => {
    for (const { name, now, again } of wishes) { const at = queue.indexOf(name); if (again && at < 0) continue; if (now) { if (at >= 0) queue.splice(at, 1); queue.unshift(name); } else if (at < 0) queue.push(name); else { const room = queue.findIndex(q => rooms.includes(q)), first = queue.findIndex((q, i) => i > room && q.startsWith('photo_')); if (first < at && first >= 0) { queue.splice(at, 1); queue.splice(first, 0, name); } } }
    pump();
  };
}

const waiting = new Map<string, { ok: (b: Blob) => void; no: (e: Error) => void }>();
const news = (m: News) => {
  if (m.n !== undefined) got.set(m.name, m.n); const w = waiting.get(m.name); if (!w) return;
  if (m.body) { waiting.delete(m.name); w.ok(m.body); } else if (m.failed) { waiting.delete(m.name); coming.delete(m.name); w.no(new Error(`${m.name}.js 下载失败 ${m.failed}`)); }
};
let send: ((w: Wish[]) => void) | null = null;
function wish(list: Wish[]) {
  if (send) return send(list);
  const args = [new URL('./', location.href).href, __FILE_SIZES__, __FILE_MARKS__, ROOM_FILES] as const, here = () => fetcher(news, ...args), asked: Wish[] = [];
  try {
    const url = URL.createObjectURL(new Blob([`const f=(${fetcher.toString()})(m=>postMessage(m),${args.map(a => JSON.stringify(a)).join()});onmessage=e=>f(e.data)`], { type: 'text/javascript' })), w = new Worker(url);
    w.onmessage = e => { URL.revokeObjectURL(url); news(e.data); };
    w.onerror = e => { e.preventDefault(); w.terminate(); console.warn('downloading without a worker', e.message); send = here(); send(asked.filter(a => !a.again && waiting.has(a.name))); };
    send = l => { asked.push(...l); w.postMessage(l); };
  } catch { send = here(); }
  send(list);
}
/** `now`: before everything else that is waiting; of several the first comes first */
function bring(names: string[], now = false) {
  const list: Wish[] = [];
  for (const name of now ? [...names].reverse() : names) {
    if (!coming.has(name)) { const p = new Promise<Blob>((ok, no) => waiting.set(name, { ok, no })); p.catch(() => {}); coming.set(name, p); list.push({ name, now }); }
    else if (waiting.has(name)) list.push({ name, now, again: true });
  }
  if (list.length) wish(list);
}
async function open(name: string) {
  if (location.protocol === 'file:') return run(`./${name}.js`);
  const url = URL.createObjectURL(await coming.get(name)!); try { await run(url); } finally { URL.revokeObjectURL(url); coming.delete(name); }
}
/** Downloads files that will be needed later, in this order, while the page is still busy building. */
export function ahead(...names: string[]) { if (location.protocol !== 'file:') bring(names.filter(n => !asked.has(n) && !coming.has(n))); }

const ask = (names: string[], now: boolean) => {
  if (location.protocol !== 'file:') bring(names.filter(n => !asked.has(n)), now);
  return names.map(n => { let p = asked.get(n); if (!p) { asked.set(n, p = open(n)); p.catch(() => asked.delete(n)); } return p; });
};
/** wanted at once: goes before everything else that is waiting. Asking twice waits for the same download. */
export const file = (...names: string[]): Promise<void> => Promise.all(ask(names, true)).then(() => {});
/** wanted when its turn comes, before other pictures */
export const later = (name: string) => ask([name], false)[0];

/** how much of these files has arrived, 0–1 */
export function arrived(...names: string[]) {
  let have = 0, all = 0; for (const n of names) { const size = __FILE_SIZES__[n] ?? 0; all += size; have += Math.min(size, got.get(n) ?? 0); }
  return all ? have / all : 1;
}

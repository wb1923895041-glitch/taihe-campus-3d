/* The pictures taken in photo mode, kept in this browser only (IndexedDB) so that the terminal can show them again. */
export type Shot = { id: number; at: number; place: string; w: number; h: number; full: Blob; small: Blob } & About;
/** when and under which sky it was taken, and what of the photo list is in it; older pictures have none of this */
export type About = { hour?: number; weather?: string; tags?: string[] };
const NAME = 'taihe-album', MOST = 48;

export class Album {
  private db: Promise<IDBDatabase | null> | null = null;
  /** without a store (private window) they last as long as the page */ private loose: Shot[] = []; private n = 0;
  /** a picture has been stored: encoding one takes longer than opening the terminal */ added: (() => void) | null = null;
  private open() {
    return this.db ??= new Promise(done => {
      try { const q = indexedDB.open(NAME, 1); q.onupgradeneeded = () => q.result.createObjectStore('shots', { keyPath: 'id', autoIncrement: true }); q.onsuccess = () => done(q.result); q.onerror = q.onblocked = () => done(null); } catch { done(null); }
    });
  }
  private async run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    const db = await this.open(); if (!db) return null;
    return new Promise(done => { try { const t = db.transaction('shots', mode), q = ask(t.objectStore('shots')); t.oncomplete = () => done(q.result); t.onerror = t.onabort = () => done(null); } catch { done(null); } });
  }
  /** newest first */
  async list(): Promise<Shot[]> { return [...this.loose, ...((await this.run('readonly', s => s.getAll() as IDBRequest<Shot[]>)) ?? [])].sort((a, b) => b.at - a.at); }
  async add(c: HTMLCanvasElement, place: string, about: About = {}) {
    const small = document.createElement('canvas'); small.width = 480; small.height = Math.round(480 * c.height / c.width); small.getContext('2d')!.drawImage(c, 0, 0, small.width, small.height);
    const blob = (e: HTMLCanvasElement, type: string) => new Promise<Blob | null>(r => e.toBlob(r, type, 0.88)), [full, less] = await Promise.all([blob(c, 'image/png'), blob(small, 'image/jpeg')]); if (!full || !less) return;
    const shot = { at: Date.now(), place, w: c.width, h: c.height, full, small: less, ...about };
    if (await this.run('readwrite', s => s.add(shot)) === null) this.loose.push({ id: -++this.n, ...shot });
    for (const old of (await this.list()).slice(MOST)) await this.remove(old.id);
    this.added?.();
  }
  async remove(id: number) { if (id < 0) this.loose = this.loose.filter(s => s.id !== id); else await this.run('readwrite', s => s.delete(id)); }
}

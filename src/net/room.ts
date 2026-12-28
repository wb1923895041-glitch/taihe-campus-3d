import { WORLD_LIMIT } from '../world/roadplan';
import { Mqtt, type Relay } from './mqtt';

/* A room for up to eight friends. All messages go through a relay (an MQTT broker), never from player to player, so nobody in the room learns another
   one's internet address. They are locked with a key made from the room code; the relay sees neither the code nor what is in them. No names are sent: a
   player is a number and two words from a list. */

/** Where rooms can be: the first letter of a code says which, so that friends always meet in the same place. Never put a password here that is worth anything: this file is public. */
export const RELAYS: Record<string, Relay> = { C: { url: 'wss://broker-cn.emqx.io:8084/mqtt' }, W: { url: 'wss://broker.emqx.io:8084/mqtt' } };
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', LENGTH = 7; export const MOST = 8;
const FIRST = ['晴天', '微风', '早读', '课间', '湖边', '柳叶', '操场', '月光', '细雨', '初雪', '晚霞', '满分', '银杏', '清晨', '拱桥', '星空'], SECOND = ['骑士', '小鹿', '飞鸟', '橡皮', '纸飞机', '云朵', '书签', '小猫', '铅笔', '风筝', '锦鲤', '松鼠', '篮球', '灯笼', '豆浆', '蜻蜓'];
export const NAMES = FIRST.length * SECOND.length, nameOf = (n: number) => { const k = ((Math.floor(n) % NAMES) + NAMES) % NAMES; return `${FIRST[k >> 4]}${SECOND[k & 15]}`; };
/** what was typed, as a code; null if it cannot be one */
export function codeOf(s: string): string | null { const m = /#?room=([\w-]+)/i.exec(s), c = (m ? m[1] : s).toUpperCase().replace(/[\s-]/g, ''); return c.length === LENGTH && c[0] in RELAYS && [...c.slice(1)].every(l => LETTERS.includes(l)) ? c : null; }
const pick = (n: number) => { const out: number[] = [], b = new Uint8Array(1); while (out.length < n) { crypto.getRandomValues(b); if (b[0] < 248) out.push(b[0] % 31); } return out; };

/** the aircraft by number; 0 is the helicopter */
export const CRAFT = ['', 'th20', 'j10', 'y20'];
/** one moment of a player. mode 0 on foot, 1 riding, 2 helicopter (sub 1 and up: a jet, see CRAFT), 3 in the air; sub: number of the motion or kind of the vehicle */
export type Snap = { t: number; x: number; y: number; z: number; yaw: number; v: number; mode: number; sub: number; body: number; pitch: number; roll: number; steer: number; flags: number; paint: [number, number, number]; /** metres along a race */ way: number };
/** what is told once a second and whenever it changes: name, host, points, busy, seconds of the finish, found, the game under way */
export type Info = { n: number; h: number; s: number; b: number; f: number; c: number; /** the game he is really in */ r: number; g: Round | null };
export type Round = { id: number; kind: 'race' | 'hide'; /** host's clock, ms */ t0: number; pick: number; who: number[]; seek: number };
export type Word = { say: number } | { found: number } | { hour: number };
export type Peer = { id: number; snaps: Snap[]; info: Info | null; /** their clock minus ours, ms, at the least delay so far */ off: number; /** ms by which the slowest of the last messages came later than the quickest */ late: number; seen: number };

const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
function roundOf(o: any): Round | null {
  if (!o || typeof o !== 'object' || (o.kind !== 'race' && o.kind !== 'hide') || !Array.isArray(o.who)) return null;
  return { id: Math.floor(num(o.id, 0, 1e9)), kind: o.kind, t0: num(o.t0, 0, 1e12), pick: Math.floor(num(o.pick, 0, 9)), who: o.who.slice(0, MOST).map((v: unknown) => Math.floor(num(v, 0, 2 ** 32 - 1))), seek: Math.floor(num(o.seek, 0, 2 ** 32 - 1)) };
}
const STATE = 1, INFO = 2, WORD = 3, BYE = 4, GONE = 5, SIZE = 46;
function write(s: Snap): Uint8Array {
  const d = new DataView(new ArrayBuffer(SIZE)), a = (v: number) => Math.round(Math.atan2(Math.sin(v), Math.cos(v)) * 10000); let i = 0; const f = (v: number) => { d.setFloat32(i, v); i += 4; }, h = (v: number) => { d.setInt16(i, Math.max(-32768, Math.min(32767, v))); i += 2; }, b = (v: number) => { d.setUint8(i++, Math.max(0, Math.min(255, Math.round(v)))); };
  d.setFloat64(i, s.t); i += 8; f(s.x); f(s.y); f(s.z); f(s.way); h(a(s.yaw)); h(Math.max(-32767, Math.min(32767, Math.round(s.v * 100)))); h(a(s.pitch)); h(a(s.roll)); h(a(s.steer)); b(s.mode); b(s.sub); b(s.body); b(s.flags); for (const c of s.paint) b(c * 255); return new Uint8Array(d.buffer, 0, i);
}
function read(b: Uint8Array): Snap | null {
  if (b.length < 41) return null; const d = new DataView(b.buffer, b.byteOffset, b.length); let i = 0; const f = () => { const v = d.getFloat32(i); i += 4; return v; }, h = () => { const v = d.getInt16(i); i += 2; return v; }, u = () => d.getUint8(i++), t = d.getFloat64(i); i = 8;
  const x = f(), y = f(), z = f(), way = f(), yaw = h() / 10000, v = h() / 100, pitch = h() / 10000, roll = h() / 10000, steer = h() / 10000, mode = u(), sub = u(), body = u(), flags = u(), paint: [number, number, number] = [u() / 255, u() / 255, u() / 255];
  if (![t, x, y, z, way].every(Number.isFinite) || Math.abs(x) > WORLD_LIMIT + 300 || Math.abs(z) > WORLD_LIMIT + 300 || y < -60 || y > 4600 || mode > 3 || body > 7) return null; return { t, x, y, z, way, yaw, v, pitch, roll, steer, mode, sub, body, flags, paint };
}

export type Status = 'off' | 'joining' | 'on' | 'lost' | 'full' | 'failed';
export class Room {
  readonly id = crypto.getRandomValues(new Uint32Array(1))[0] || 1; code = ''; status: Status = 'off'; readonly peers = new Map<number, Peer>(); host = 0; info: Info = { n: 0, h: 0, s: 0, b: 0, f: 0, c: 0, r: 0, g: null };
  onStatus = () => {}; onJoin = (_: Peer) => {}; onLeave = (_: Peer) => {}; onWord = (_: Peer, __: Word) => {}; onInfo = (_: Peer) => {};
  private line: Mqtt | null = null; private key: CryptoKey | null = null; private topic = ''; private run = 0; private tries = 0; private since = 0; private told = 0; private timer = 0; private made = false; private counting = false; /** attempts to connect that failed */ attempt = 0; private ticked = 0; private bye: Uint8Array | null = null; private quiet = new Map<number, number>();
  now() { return performance.now(); }
  /** the host's clock, on which games are timed */ get clock() { return this.now() + (this.host === this.id ? 0 : this.peers.get(this.host)?.off ?? 0); }
  get mine() { return this.status === 'on' && this.host === this.id; }
  private set(s: Status) { if (this.status === s) return; this.status = s; this.onStatus(); }

  /** a new room, at the first relay that answers */
  async create() { const tail = pick(LENGTH - 1).map(i => LETTERS[i]).join(''); this.made = true; await this.reach(Object.keys(RELAYS).flatMap(r => [r + tail, r + tail])); }
  async join(code: string) { this.made = false; await this.reach([code, code, code]); }
  /** one after the other until a relay answers: on a poor line every third attempt fails */
  private async reach(codes: string[]) {
    const run = ++this.run; this.attempt = 0; this.set('joining');
    for (const [i, c] of codes.entries()) {
      if (c !== this.code || !this.key) await this.keys(c); if (run !== this.run) return; if (await this.dial(run, i ? 12000 : 7000) || run !== this.run) return;
      if (i < codes.length - 1) { this.attempt = i + 1; this.onStatus(); await new Promise(r => setTimeout(r, 600)); if (run !== this.run) return; }
    }
    this.code = ''; this.set('failed');
  }
  leave() { if (this.line?.ready && this.bye) this.line.send(this.bye); this.shut(); this.run++; clearInterval(this.timer); this.timer = 0; this.code = ''; this.host = 0; this.info.g = null; this.quiet.clear(); this.set('off'); for (const p of [...this.peers.values()]) this.drop(p); }
  private shut() { const l = this.line; this.line = null; if (l) { l.onClose = () => {}; l.onMessage = () => {}; l.close(); } }

  /** topic and key from the code; made slow on purpose, so that nobody finds the code by trying them all */
  private async keys(code: string) {
    this.code = code; const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('taihe-campus/' + code), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('taihe-room-1'), iterations: 250000 }, base, 384));
    this.key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']); this.topic = 'thc/' + Array.from(bits.slice(32, 44), b => b.toString(16).padStart(2, '0')).join('');
  }
  private async seal(kind: number, body: Uint8Array) {
    const plain = new Uint8Array(5 + body.length), iv = crypto.getRandomValues(new Uint8Array(12)); plain[0] = kind; new DataView(plain.buffer).setUint32(1, this.id); plain.set(body, 5);
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key!, plain)), out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return out;
  }
  private async post(kind: number, body: Uint8Array) { const l = this.line; if (!l?.ready) return; const b = await this.seal(kind, body); l.send(b); }
  private json(kind: number, o: unknown) { return this.post(kind, new TextEncoder().encode(JSON.stringify(o))); }

  private async dial(run: number, patience?: number): Promise<boolean> {
    const will = await this.seal(GONE, new Uint8Array(0)); this.bye = await this.seal(BYE, new Uint8Array(0)); // sealed beforehand: a page that is being closed has no time for it
    if (run !== this.run) return false; this.shut();
    return new Promise(done => {
      const l = this.line = new Mqtt(RELAYS[this.code[0]], this.topic, will, patience); let up = false;
      l.onReady = () => { up = true; this.tries = 0; this.since = this.now(); if (this.made && !this.host) { this.host = this.id; this.set('on'); } else if (this.host) this.set('on'); if (!this.timer) this.timer = window.setInterval(() => this.tick(), 1000); this.tell(); done(true); };
      l.onMessage = b => void this.open(b, run); l.onClose = () => { if (this.line === l) this.line = null; if (!up) { done(false); return; } this.again(run); };
    });
  }
  /** the line broke: try again, waiting longer each time */
  private again(run: number) { if (run !== this.run) return; this.set('lost'); const wait = Math.min(15000, 1000 * 1.8 ** this.tries++); setTimeout(() => { if (run === this.run) void this.dial(run).then(ok => { if (!ok) this.again(run); }); }, wait); }

  private async open(b: Uint8Array, run: number) {
    if (b.length < 33 || b.length > 4096 || !this.key) return; let p: Uint8Array; try { p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, this.key, b.slice(12))); } catch { return; } if (run !== this.run) return;
    const id = new DataView(p.buffer).getUint32(1), body = p.subarray(5); if (id === this.id || !id) return; let q = this.peers.get(id);
    if (p[0] === GONE) { if (q) q.seen = Math.min(q.seen, this.now() - 8000); return; } // his line broke: he has a while to come back before he counts as gone
    if (p[0] === BYE) { this.quiet.set(id, this.now()); if (q) this.drop(q); return; }
    if ((this.quiet.get(id) ?? -1e9) > this.now() - 1500) return; // a last picture that arrives after the farewell
    let fresh = false; if (!q) { if (this.peers.size >= MOST + 4 || p[0] !== INFO) return; q = { id, snaps: [], info: null, off: -Infinity, late: 0, seen: 0 }; fresh = true; } q.seen = this.now();
    if (p[0] === STATE) { const s = read(body); if (!s) return; this.time(q, s.t); q.late = Math.max(q.off - s.t + this.now(), q.late * 0.985); const last = q.snaps[q.snaps.length - 1]; if (last && s.t <= last.t) return; q.snaps.push(s); if (q.snaps.length > 40) q.snaps.shift(); return; }
    let o: any; try { o = JSON.parse(new TextDecoder().decode(body)); } catch { return; } if (!o || typeof o !== 'object') return;
    if (p[0] === INFO) {
      q.info = { n: Math.floor(num(o.n, 0, NAMES - 1)), h: Math.floor(num(o.h, 0, 2 ** 32 - 1)), s: Math.floor(num(o.s, 0, 9999)), b: num(o.b, 0, 1), f: num(o.f, 0, 1e4), c: num(o.c, 0, 1), r: Math.floor(num(o.r, 0, 1e9)), g: roundOf(o.g) }; this.time(q, num(o.t, 0, 1e12));
      if (fresh) { this.peers.set(id, q); this.tell(); this.onJoin(q); } this.rule(q); this.onInfo(q); }
    else if (p[0] === WORD && q.info) { if (Number.isInteger(o.say)) this.onWord(q, { say: num(o.say, 0, 9) }); else if (Number.isInteger(o.found)) this.onWord(q, { found: o.found }); else if (typeof o.hour === 'number') this.onWord(q, { hour: num(o.hour, 0, 24) }); }
  }
  /** their clock against ours: the quickest message is the truest; it may drift a little */
  private time(q: Peer, t: number) { q.off = Math.max(q.off - 0.02, t - this.now()); }
  /** who is host: whoever the others say; of two the smaller number */
  private rule(q: Peer) {
    const h = q.info!.h; if (h === q.id) { if (!this.host || !(this.host === this.id || this.peers.has(this.host)) || q.id < this.host) this.host = q.id; }
    if (this.status === 'joining' && this.host && this.host !== this.id && !this.counting) { const run = this.run; this.counting = true; setTimeout(() => { this.counting = false; if (run === this.run) this.enter(); }, 700); } // the others answer within this time; then he knows how many they are
  }
  private enter() { if (this.status !== 'joining') return; if (this.peers.size >= MOST) { this.leave(); this.set('full'); return; } this.set('on'); this.tell(); }
  private drop(p: Peer) { this.peers.delete(p.id); if (this.host === p.id && this.run) this.heir(); this.onLeave(p); }
  private heir() { const all = [this.id, ...this.peers.keys()].sort((a, b) => a - b); this.host = this.status === 'on' || this.status === 'lost' ? all[0] : 0; if (this.host === this.id) this.tell(); }
  private tick() {
    const t = this.now(); if (t - this.ticked > 4000) this.since = Math.max(this.since, t - 1000); this.ticked = t; // he himself was away (a hitch, a tab in the background): what the others sent meanwhile is still to be read
    this.line?.check(); if (this.line?.ready) for (const p of [...this.peers.values()]) if (t - p.seen > 20000 && t - this.since > 20000) this.drop(p);
    if (this.status === 'joining' && this.line?.ready && t - this.since > 3500 && !this.host) { this.host = this.id; this.set('on'); } // nobody there yet: he opens the room and the others come later
    if (t - this.told > 900) this.tell();
  }
  /** the once-a-second message, at once */
  tell() { if (!this.line?.ready || (this.status !== 'on' && this.status !== 'joining' && this.status !== 'lost')) return; this.told = this.now(); void this.json(INFO, { ...this.info, h: this.host, g: this.mine ? this.info.g : null, t: this.now() }); }
  say(w: Word) { void this.json(WORD, w); }
  state(s: Snap) { if (this.status === 'on' && this.line && this.line.queue < 4000) void this.post(STATE, write(s)); }
}

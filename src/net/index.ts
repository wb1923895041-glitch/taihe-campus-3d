import type * as THREE from 'three';
import type { Noises } from '../game/fx';
import type { Blip } from '../game/map';
import type { World } from '../game/play';
import type { Ride } from '../game/ride';
import { CLIPS, Friends } from './friends';
import { Panel } from './panel';
import { Party } from './party';
import { codeOf, CRAFT, NAMES, Room, type Snap } from './room';
import type { Someone } from '../world/people';
import './net.css';

/* Playing together. play.ts hands over a Stage, what the room may see and do of the game, and asks back in a few places: is the player held, does a key
   belong to a game, may he start a job. Without a room nothing here costs anything, and if the relay cannot be reached the game goes on as ever. */
export type Stage = {
  w: World; noise: Noises; ui: HTMLElement; pos: THREE.Vector3; on: () => boolean; hero: () => Someone; ride: () => Ride | null; yaw: () => number; look: () => number; speed: () => number;
  /** 0 not, 1 helicopter, 2 out in the air, 3 jet */ air: () => number; /** which jet */ craft: () => string; tilt: () => [number, number]; /** paused, in the terminal, taking pictures */ away: () => boolean; /** in the middle of a job or a scene */ busy: () => boolean;
  toast: (t: string, s?: number) => void; title: (a: string, b: string) => void; /** big figures in the middle, list at the side */ panel: (mid: string, side: string) => void; ask: (t: string) => void; /** eyes shut */ shut: (on: boolean) => void; calm: () => void;
  /** out of vehicles, guards, menus and pictures */ free: () => void; /** back to what the campus offers */ resume: () => void; stand: (x: number, z: number, yaw: number) => void; board: (kind: 5, x: number, z: number, yaw: number, color: string) => void; right: (x: number, z: number, yaw: number) => void; unboard: () => void;
  /** another figure, null: his own */ dress: (body: number | null) => void; /** how he stands when he stands still */ pose: (clip: string | null) => void; /** another helicopter, or that jet */ chopper: (jet?: string) => THREE.Object3D | null; /** takes or gives back the mouse */ mouse: (free: boolean) => void;
};
export const SAYINGS = ['来这里！', '等等我', '跟我走', '来比一场', '厉害！', '哈哈哈'];

export class Together {
  readonly room = new Room(); readonly friends: Friends; readonly party: Party; private panel: Panel; private sentAt = 0; private still = ''; private host = 0; private off = 0; private wheel = 0; invite: string | null = null;
  constructor(readonly s: Stage) {
    this.friends = new Friends(s); this.party = new Party(s, this.room, this.friends); this.panel = new Panel(this); const R = this.room;
    try { R.info.n = Math.floor(+(localStorage.getItem('taihe.friend') ?? Math.random() * NAMES)) % NAMES || 0; } catch { R.info.n = Math.floor(Math.random() * NAMES); } this.rename(R.info.n);
    R.onStatus = () => { if (R.status === 'lost') s.toast('联机断了，正在重连。你可以继续玩', 4); if (R.status === 'off' || R.status === 'failed' || R.status === 'full') { this.party.clear(); } this.panel.draw(); };
    R.onJoin = p => { this.friends.add(p); s.toast(`<b>${this.friends.name(p)}</b>进来了`, 3); s.noise.ping(); this.panel.draw(); if (R.mine) R.say({ hour: s.w.hour() }); };
    R.onLeave = p => { this.friends.drop(p.id); if (R.status !== 'off') s.toast(`${this.friends.name(p)}离开了`, 2.5); this.panel.draw(); };
    R.onInfo = p => { this.party.news(p); this.panel.draw(); };
    R.onWord = (p, w) => { if ('say' in w && SAYINGS[w.say]) { this.friends.say(p.id, SAYINGS[w.say]); if (!this.party.secret) s.toast(`<b>${this.friends.name(p)}</b>：${SAYINGS[w.say]}`, 3); } if ('found' in w) this.party.found(p, w.found); if ('hour' in w && p.id === R.host && !s.busy()) s.w.setTime(w.hour); };
    setInterval(() => { if (document.hidden) this.send(true); }, 1000); addEventListener('pagehide', () => R.leave());
    this.invite = codeOf(location.hash.includes('room=') ? location.hash : '');
  }
  rename(n: number) { this.room.info.n = n; try { localStorage.setItem('taihe.friend', String(n)); } catch { /* private window */ } this.room.tell(); }
  get online() { return this.room.status === 'on' || this.room.status === 'lost'; }
  /** a game for the room is going on, with him in it */ get busy() { return this.party.on; } get racing() { return this.party.racing; } get held() { return this.party.held; } get stroll() { return this.party.stroll; } get open() { return this.panel.open; }
  show(on: boolean) { this.panel.show(on); }
  /** the player begins: whoever came by an invitation is asked in at once */
  begun() { if (this.invite) { const c = this.invite; this.invite = null; this.show(true); void this.room.join(c); } }
  leave() { this.show(false); this.party.clear(); this.room.leave(); this.say(false); }
  blips(): Blip[] { return this.online ? this.party.blips() : []; }
  say(on: boolean) { this.wheel = on ? 1 : 0; this.panel.words(on); }
  /** `live`: the game listens to keys. True: this one was meant for the room */
  key(e: KeyboardEvent, live: boolean): boolean {
    if (e.code === 'KeyJ' && (live || this.open)) { if (!e.repeat) this.show(!this.open); return true; }
    if (this.open) { if (e.code === 'Escape') this.show(false); return true; } if (!live || !this.online) return false;
    if (this.wheel) { const k = /^Digit([1-6])$/.exec(e.code); this.say(false); if (k) { const i = +k[1] - 1; this.room.say({ say: i }); this.s.toast(`你：${SAYINGS[i]}`, 2); return true; } if (e.code === 'KeyZ' || e.code === 'Escape') return true; }
    if (e.code === 'KeyZ' && !e.repeat && !this.party.secret) { this.say(true); return true; }
    return !/^(Arrow|Key[WASD]$|Space|Shift)/.test(e.code) && this.party.key(e.code);
  }
  private snap(): Snap {
    const s = this.s, r = s.ride(), h = s.hero(), a = s.air(), b = r?.body, [pitch, roll] = b?.lie ? [b.lie.x, b.lie.y] : a ? s.tilt() : [0, 0], on = r || a === 1 ? s.pos : h.pos;
    return { t: this.room.now(), x: on.x, y: r ? b!.pos.y : on.y, z: on.z, yaw: s.yaw(), v: r ? r.v : s.speed(), mode: r ? 1 : a === 1 || a === 3 ? 2 : a ? 3 : 0, sub: a === 3 ? Math.max(1, CRAFT.indexOf(s.craft())) : a === 1 ? 0 : b ? b.kind : Math.max(0, CLIPS.indexOf(h.clip)), body: h.body, pitch, roll, steer: b?.lie?.z ?? 0, flags: b ? (b.brake > 0.5 ? 1 : 0) | b.flags & 4 : 0, paint: b ? [b.paint.x, b.paint.y, b.paint.z] : [0, 0, 0], way: this.party.way };
  }
  /** eight times a second while something changes, else now and then */
  private send(slow = false) {
    if (this.room.status !== 'on' || !this.room.peers.size || !this.s.on()) return; const t = this.room.now(); if (t - this.sentAt < 122) return; const n = this.snap(); if (this.s.away() || slow) n.v = 0; if (n.v === 0 && n.mode === 0 && n.sub < 3 && (this.s.away() || slow)) n.sub = 0;
    const k = [n.x.toFixed(2), n.y.toFixed(2), n.z.toFixed(2), n.yaw.toFixed(2), n.mode, n.sub, n.flags, n.body, n.steer.toFixed(1)].join(); if (k === this.still && t - this.sentAt < 900) return; this.still = k; this.sentAt = t; this.room.state(n);
  }
  update(dt: number) {
    if (this.room.status === 'off') return; const R = this.room, busy = this.s.busy() || !this.s.on() ? 1 : 0; if (busy !== R.info.b) { R.info.b = busy; R.tell(); }
    if (R.host !== this.host) { if (this.host) { this.party.heir(R.now() + this.off); this.panel.draw(); } this.host = R.host; } this.off = R.clock - R.now();
    this.send(); if (this.s.on()) this.party.update(); this.friends.update(dt, this.s.on(), this.party.secret, id => this.party.known(id));
  }
}


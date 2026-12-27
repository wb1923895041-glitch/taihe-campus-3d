import * as THREE from 'three';
import type { People, Someone } from '../world/people';
import type { XZ } from './nav';

/* The people with a part to play: who gives out a job, who wants a lift, who follows along. They are taken from a small company that
   waits out of sight, so nobody is ever added to or taken from the list of people while the game runs. All of them are made up. */
export type Look = { name: string; /** 0, 1 boys; 2, 3, 4, 7 girls; 5 a man, 6 a woman */ body: number; tint: number; size: number; ink: string; /** of the murmur that goes with the words, Hz */ voice: number };
export const WHO: Record<string, Look> = {
  man: { name: '小满', body: 3, tint: 0.62, size: 0.95, ink: '#ffd36b', voice: 300 },
  shu: { name: '阿树', body: 1, tint: 0.18, size: 0.98, ink: '#8fe0a8', voice: 170 },
  tang: { name: '老唐', body: 5, tint: 0.32, size: 1.0, ink: '#ffb08a', voice: 120 },
  lin: { name: '林姐', body: 6, tint: 0.75, size: 0.98, ink: '#f7a8d0', voice: 245 },
  qi: { name: '小七', body: 0, tint: 0.85, size: 0.93, ink: '#9fc9ff', voice: 190 },
  nuo: { name: '诺诺', body: 4, tint: 0.4, size: 0.93, ink: '#d3b6ff', voice: 320 },
  chen: { name: '陈明远', body: 5, tint: 0.68, size: 1.01, ink: '#7dd3fc', voice: 112 },
  zhou: { name: '周予安', body: 1, tint: 0.72, size: 0.96, ink: '#a7f3d0', voice: 178 },
  tape: { name: '旧磁带', body: 5, tint: 0.3, size: 1, ink: '#fde047', voice: 155 },
  radio: { name: '98.7 频道', body: 6, tint: 0.5, size: 1, ink: '#fbbf24', voice: 230 },
  voice: { name: '陌生号码', body: 5, tint: 0.1, size: 1, ink: '#ff8d7a', voice: 92 },
  shade: { name: '黑影', body: 0, tint: 0.85, size: 0.93, ink: '#b9c2d0', voice: 190 },
  driver: { name: '司机师傅', body: 5, tint: 0.9, size: 0.99, ink: '#ffb08a', voice: 125 },
  lady: { name: '司机', body: 6, tint: 0.2, size: 0.98, ink: '#f7a8d0', voice: 235 },
  fare: { name: '乘客', body: 5, tint: 0.5, size: 0.98, ink: '#bfe3ff', voice: 180 },
  rider: { name: '外卖小哥', body: 1, tint: 0.5, size: 0.98, ink: '#ffe08a', voice: 160 },
  me: { name: '我', body: 0, tint: 0.5, size: 1, ink: '#ffffff', voice: 215 },
};
const AWAY = 4000, turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export type Extra = { s: Someone; who: string; /** where they still have to go, and how fast */ way: XZ[]; pace: number; v: number; then?: () => void; /** how many steps behind the player they walk; 0: not following */ after: number; on: boolean };
export class Cast {
  private all: Extra[] = []; private trail: XZ[] = [];
  constructor(private people: People, size = 16) {
    for (let i = 0; i < size; i++) { const s = people.make(0, { pose: 'idle', unseen: true, pos: new THREE.Vector3(AWAY, -9, AWAY + i * 9) }, 900 + i); people.list.push(s); this.all.push({ s, who: '', way: [], pace: 1.3, v: 0, after: 0, on: false }); }
  }
  private clip(e: Extra, name: string) { return (this.people as unknown as { bodies: { clips: Record<string, { speed: number; len: number }> }[] }).bodies[e.s.body].clips[name]; }
  get company() { return this.all.map(e => e.s); }
  /** somebody comes on; null when the whole company is out already */
  take(who: string, x: number, z: number, yaw: number, look: Look = WHO[who]): Extra | null {
    const e = this.all.find(q => !q.on); if (!e) return null; const s = e.s; e.on = true; e.who = who; e.way = []; e.v = 0; e.after = 0; e.then = undefined;
    s.body = look.body; s.tint = look.tint; s.size = look.size; s.unseen = false; s.leap = undefined; s.mate = undefined; s.stray = 0; s.face = undefined; s.tip = undefined; s.glasses = look.body === 5; s.pos.set(x, this.people.ground(x, z), z); s.yaw = yaw; this.pose(e, 'idle'); return e;
  }
  drop(e: Extra | null | undefined) { if (!e?.on) return; e.on = false; e.way = []; e.then = undefined; e.after = 0; e.s.unseen = true; e.s.leap = undefined; e.s.pos.set(AWAY, -9, AWAY + this.all.indexOf(e) * 9); }
  clear() { for (const e of this.all) this.drop(e); this.trail = []; }
  pose(e: Extra, pose: 'idle' | 'talk' | 'listen') { const s = e.s; if (s.pose === pose && s.rate) return; s.pose = pose; s.clip = pose; s.rate = 1; }
  /** goes there on foot, point by point */
  send(e: Extra, way: XZ[], pace = 1.35, then?: () => void) { e.way = way.map(p => [...p] as XZ); e.pace = pace; e.then = then; }
  face(e: Extra, x: number, z: number) { e.s.yaw = Math.atan2(x - e.s.pos.x, z - e.s.pos.z); }
  /** they come along behind the player, one after the other */
  follow(list: Extra[]) { this.trail = []; list.forEach((e, i) => { e.after = i + 1; }); }

  update(dt: number, me: THREE.Vector3) {
    const t = this.trail, l = t[t.length - 1]; if (this.all.some(e => e.after)) { if (!l || Math.hypot(l[0] - me.x, l[1] - me.z) > 0.45) { t.push([me.x, me.z]); if (t.length > 260) t.shift(); } }
    for (const e of this.all) {
      if (!e.on) continue; const s = e.s; if (s.leap) { e.v = 0; continue; }
      let to = e.way[0] as XZ | undefined, want = e.pace;
      if (e.after) { // the crumbs he left, up to where there is room behind him
        const d = Math.hypot(me.x - s.pos.x, me.z - s.pos.z), room = 1.1 + (e.after - 1) * 0.95; if (d > room) { let k = 0, bd = 1e9; for (let i = 0; i < t.length; i++) { const q = Math.hypot(t[i][0] - s.pos.x, t[i][1] - s.pos.z); if (q < bd) { bd = q; k = i; } } to = bd > 0.6 && t.length ? t[k] : t[Math.min(t.length - 1, k + 1)] ?? [me.x, me.z]; want = THREE.MathUtils.clamp((d - room) * 1.6 + 0.6, 0.9, 4.9); }
      }
      const d = to ? Math.hypot(to[0] - s.pos.x, to[1] - s.pos.z) : 0; if (to && d < 0.18 && !e.after) { e.way.shift(); if (!e.way.length) { const f = e.then; e.then = undefined; f?.(); } continue; }
      const go = to && d > 0.05 ? want : 0; e.v += THREE.MathUtils.clamp(go - e.v, -7 * dt, 4 * dt); if (e.v < 0.12 || !to) { e.v = 0; if (!s.rate) this.pose(e, 'idle'); continue; }
      const yaw = Math.atan2(to[0] - s.pos.x, to[1] - s.pos.z), step = Math.min(d, e.v * dt); s.yaw += turn(s.yaw, yaw) * (1 - Math.exp(-dt * 9)); s.pos.x += Math.sin(yaw) * step; s.pos.z += Math.cos(yaw) * step; const y = this.people.ground(s.pos.x, s.pos.z); s.pos.y += (y - s.pos.y) * Math.min(1, dt * 12);
      const name = e.v > 2.4 ? 'run' : 'walk', c = this.clip(e, name); if (s.clip !== name) { s.clip = name; s.phase = 0; } s.pose = 'walk'; s.rate = 0; s.phase = (s.phase + e.v * dt / (c.speed * s.size * c.len)) % 1;
    }
  }
}

/** short remarks over people's heads */
export class Bubbles {
  private box: { e: HTMLElement; s: Someone | null; t: number }[] = []; private p = new THREE.Vector3();
  constructor(ui: HTMLElement) { for (let i = 0; i < 3; i++) { const e = document.createElement('div'); e.className = 'c-bub'; ui.append(e); this.box.push({ e, s: null, t: 0 }); } }
  busy(s: Someone) { return this.box.some(b => b.s === s); }
  get free() { return this.box.some(b => !b.s); }
  say(s: Someone, text: string, sec = 1.4 + text.length * 0.14) { const b = this.box.find(b => b.s === s) ?? this.box.find(b => !b.s); if (!b) return false; b.s = s; b.t = sec; b.e.textContent = text; return true; }
  clear() { for (const b of this.box) { b.s = null; b.e.classList.remove('on'); } }
  /** `seen`: nothing stands between the camera and that point */
  update(dt: number, cam: THREE.PerspectiveCamera, seen: (p: THREE.Vector3) => boolean) {
    for (const b of this.box) {
      if (!b.s) continue; if ((b.t -= dt) <= 0 || b.s.unseen) { b.s = null; b.e.classList.remove('on'); continue; }
      const p = this.p.copy(b.s.pos); p.y += 1.92 * b.s.size; const d = p.distanceTo(cam.position), ok = d < 34 && seen(p); p.project(cam); const on = ok && p.z < 1 && Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.94; b.e.classList.toggle('on', on);
      if (on) b.e.style.transform = `translate(${((p.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - p.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${THREE.MathUtils.clamp(1.15 - d * 0.02, 0.6, 1).toFixed(2)})`;
    }
  }
}

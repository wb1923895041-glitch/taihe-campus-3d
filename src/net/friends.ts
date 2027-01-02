import * as THREE from 'three';
import type { Someone } from '../world/people';
import type { Vehicle } from '../world/traffic';
import { shortWay } from '../world/roadplan';
import { isCar } from '../world/vehicles';
import { AirGear } from '../game/airgear';
import { lieOn, newAir, type Air } from '../game/skydive';
import { CRAFT, nameOf, type Peer, type Snap } from './room';
import type { Stage } from './index';

/* The friends as this player sees them: figures and vehicles of the game's own kind, a fifth of a second in the past, so that there is nearly always a next
   picture to go on to. They take their place in people.list and traffic.all, which is why everybody walks and drives round them and nobody can be run over. */
export const CLIPS = ['idle', 'walk', 'run', 'idle2', 'talk', 'listen', 'fall', 'suit', 'steer', 'brake'], LAG = 220;
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), mix = (a: number, b: number, k: number) => a + (b - a) * k;
export type Friend = { peer: Peer; man: Someone; listed: boolean; car: Vehicle | null; heli: THREE.Object3D | null; /** which, see CRAFT */ craft: number; /** what he has on in the air */ kit: { gear: AirGear; air: Air } | null; tag: HTMLElement; word: string; until: number; at: THREE.Vector3; now: Snap | null; v: number; /** ms he is shown in the past */ lag: number; /** what is left of a jump, worked off bit by bit */ slip: THREE.Vector3 };

/** where he was at that moment (his clock); goes on a little past the last picture */
export function at(l: Snap[], t: number): Snap | null {
  const n = l.length; if (!n) return null; if (t <= l[0].t) return l[0]; let i = n - 1; while (i > 0 && l[i].t > t) i--; const a = l[i], b = l[i + 1];
  if (!b) { const s = Math.min(0.3, (t - a.t) / 1000), p = l[i - 1], d = p ? (a.t - p.t) / 1000 : 0; if (!p || d <= 0 || d > 0.6 || Math.hypot(a.x - p.x, a.z - p.z) > 25) return a; const k = s / d; return { ...a, x: a.x + (a.x - p.x) * k, y: a.mode > 1 ? a.y + (a.y - p.y) * k : a.y, z: a.z + (a.z - p.z) * k, yaw: a.yaw + turn(p.yaw, a.yaw) * k }; }
  if (a.mode !== b.mode || Math.hypot(b.x - a.x, b.z - a.z) > 25) return b; const k = (t - a.t) / (b.t - a.t), q = (key: 'x' | 'y' | 'z' | 'v' | 'pitch' | 'roll' | 'steer' | 'way') => mix(a[key], b[key], k);
  return { ...b, sub: a.mode === 0 && k < 0.5 ? a.sub : b.sub, x: q('x'), y: q('y'), z: q('z'), v: q('v'), pitch: q('pitch'), roll: q('roll'), steer: q('steer'), way: q('way'), yaw: a.yaw + turn(a.yaw, b.yaw) * k };
}

export class Friends {
  readonly all = new Map<number, Friend>(); private box = document.createElement('div'); private p = new THREE.Vector3(); private q = new THREE.Vector3(); private frame = 0;
  /** a friend's car, not to be taken */ owns(v: Vehicle) { return [...this.all.values()].some(f => f.car === v); }
  constructor(private s: Stage) { this.box.id = 'n-tags'; s.ui.prepend(this.box); }
  add(peer: Peer) {
    const tag = document.createElement('div'); tag.innerHTML = '<q></q><b></b>'; tag.lastElementChild!.textContent = nameOf(peer.info?.n ?? 0); tag.hidden = true; this.box.append(tag);
    const man = this.s.w.people.make(0, { pose: 'idle', clip: 'idle', size: 0.965, glasses: false, tint: 0.5 }, 700 + peer.id % 97); man.rate = 0; man.pos.y = -60; this.all.set(peer.id, { peer, man, listed: false, car: null, heli: null, craft: 0, kit: null, tag, word: '', until: 0, at: new THREE.Vector3(0, -99, 0), now: null, v: 0, lag: LAG, slip: new THREE.Vector3() });
  }
  name(p: Peer) { return nameOf(p.info?.n ?? 0); }
  drop(id: number) { const f = this.all.get(id); if (!f) return; this.list(f, false); this.park(f, null); if (f.heli) { this.s.w.live.scene.remove(f.heli); f.heli = null; } if (f.kit) { this.s.w.live.scene.remove(f.kit.gear.group); f.kit.gear.dispose(); f.kit = null; } f.tag.remove(); this.all.delete(id); }
  say(id: number, text: string) { const f = this.all.get(id); if (f) { f.word = text; f.until = performance.now() + 5000; } }
  private list(f: Friend, on: boolean) { if (f.listed === on) return; f.listed = on; const l = this.s.w.people.list; if (on) l.push(f.man); else { const i = l.indexOf(f.man); if (i >= 0) l.splice(i, 1); } }
  /** gives him a vehicle of that kind, or takes it away */
  private park(f: Friend, kind: number | null) {
    if (kind !== null && f.car?.kind === kind) return f.car; const T = this.s.w.traffic; if (f.car) { const i = T.all.indexOf(f.car); if (i >= 0) T.all.splice(i, 1); f.car = null; } if (kind === null) return null;
    f.car = T.park(kind as Vehicle['kind'], 0, 0, 0); f.car.flags |= 1; f.car.astray = true; f.car.lie = new THREE.Vector4(); f.car.sway = new THREE.Vector4(); return f.car; }
  /** hidden: no names over the heads (hide and seek), but for those `known` */
  update(dt: number, on: boolean, hidden: boolean, known: (id: number) => boolean) {
    const s = this.s, w = s.w, t = performance.now(), cam = w.camera, W = innerWidth, H = innerHeight; this.frame++;
    for (const f of this.all.values()) {
      // on an uneven line he is shown a little later, so that the next picture is mostly there in time; the way there and back is slow and not seen
      f.lag += THREE.MathUtils.clamp(THREE.MathUtils.clamp(f.peer.late + 140, LAG, 1100) - f.lag, -60 * dt, 400 * dt); const was = f.now, raw = on ? at(f.peer.snaps, t + f.peer.off - f.lag) : null, n = raw && { ...raw }; if (n) { n.x = s.pos.x + shortWay(n.x - s.pos.x); n.z = s.pos.z + shortWay(n.z - s.pos.z); }
      if (n && was && was.mode === n.mode) { const d = Math.hypot(n.x - f.at.x + f.slip.x, n.z - f.at.z + f.slip.z); if (d > 40) f.slip.set(0, 0, 0); else if (d > Math.abs(n.v) * dt * 2.5 + 0.3) f.slip.set(f.at.x - n.x, 0, f.at.z - n.z); } else f.slip.set(0, 0, 0);
      f.slip.multiplyScalar(Math.exp(-dt * 5)); if (n) { n.x += f.slip.x; n.z += f.slip.z; } f.now = n; if (!n) { this.list(f, false); this.park(f, null); if (f.heli) f.heli.visible = false; f.kit?.gear.off(); f.tag.hidden = true; continue; }
      f.at.set(n.x, n.y, n.z); f.v = n.v; const m = f.man; if (m.body !== n.body) { m.body = n.body; m.was = undefined; m.fade = 0; } m.leap = undefined; m.stray = 0; m.tip = undefined;
      const kind = n.mode === 1 && n.sub <= 6 && n.sub !== 3 ? n.sub : null, c = this.park(f, kind), seen = n.mode === 0 || n.mode === 3 || kind === 4;
      if (c) { c.pos.set(n.x, n.y, n.z); c.yaw = n.yaw; c.v = n.v; c.roll += n.v * dt; c.flags = 1 | n.flags & 4; c.brake = n.flags & 1; c.lie!.set(n.pitch, n.roll, n.steer, 0); c.paint.set(...n.paint, isCar(c.kind) ? c.kind === 5 ? 0.72 : 0.28 : 0); }
      m.pos.set(n.x, n.y, n.z); m.yaw = n.yaw; m.rate = 0;
      if (kind === 4) { m.clip = 'ride'; m.phase = 0; m.tip = c!.lie; }
      else if (n.mode === 3) this.aloft(f, n, dt);
      else { const clip = CLIPS[n.sub] ?? 'idle', q = (w.people as any).bodies[m.body]?.clips[clip]; if (m.clip !== clip) { m.clip = clip; m.phase = 0; } if (q) m.phase = (m.phase + (n.sub === 1 || n.sub === 2 ? Math.abs(n.v) * dt / (q.speed * m.size * q.len) : dt / q.len)) % 1; }
      if (n.mode !== 3) f.kit?.gear.off(); this.list(f, seen);
      if (n.mode === 2) { if (f.heli && f.craft !== n.sub) { w.live.scene.remove(f.heli); f.heli = null; } f.craft = n.sub; f.heli ??= s.chopper(CRAFT[n.sub] || undefined); if (f.heli) { if (!f.heli.parent) w.live.scene.add(f.heli); f.heli.visible = true; f.heli.position.set(n.x, n.y, n.z); f.heli.rotation.set(n.pitch, n.yaw, n.roll, 'YXZ'); for (const r of (f.heli.userData.rotors ?? []) as THREE.Object3D[]) r.rotation.y += dt * 26; } } else if (f.heli) f.heli.visible = false;
      // the name over his head
      const top = this.p.set(n.x, n.y + (n.mode === 2 ? 3.4 : c && isCar(c.kind) ? (c.kind === 6 ? 3.4 : 2) : 1.95), n.z), d = top.distanceTo(cam.position), say = t < f.until, show = (!hidden || known(f.peer.id)) && d < 160; let vis = false;
      if (show) { this.q.copy(top).project(cam); vis = this.q.z < 1 && Math.abs(this.q.x) < 1.05 && Math.abs(this.q.y) < 1.05; }
      if (vis && (this.frame + f.peer.id) % 8 === 0) f.tag.classList.toggle('far', !this.sees(top)); f.tag.hidden = !vis; if (!vis) continue;
      f.tag.style.transform = `translate(${((this.q.x + 1) / 2 * W).toFixed(1)}px,${((1 - this.q.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`; const q = f.tag.firstElementChild!; if (q.textContent !== (say ? f.word : '')) q.textContent = say ? f.word : ''; const b = f.tag.lastElementChild!, name = nameOf(f.peer.info?.n ?? 0) + (d > 12 ? ` ${Math.round(d)}米` : ''); if (b.textContent !== name) b.textContent = name;
    }
  }
  /** falling, gliding or under a canopy */
  private aloft(f: Friend, n: Snap, dt: number) {
    const m = f.man, w = this.s.w; m.clip = CLIPS[n.sub] ?? 'fall'; m.phase = 0; if (!f.kit) { f.kit = { gear: new AirGear(w.live), air: newAir() }; w.live.scene.add(f.kit.gear.group); } const a = f.kit.air, mode = m.clip === 'suit' ? 'wingsuit' : m.clip === 'steer' || m.clip === 'brake' ? 'chute' : 'freefall', turns = THREE.MathUtils.clamp(n.roll / 0.6, -1, 1);
    a.yaw = n.yaw; a.bank = n.roll; a.nose = 0.05; a.open = mode === 'chute' ? Math.min(1, a.open + dt * 0.6) : 0; a.spread = mode === 'wingsuit' ? Math.min(1, a.spread + dt * 1.5) : 0; a.vel.set(Math.sin(n.yaw) * n.v * 0.5, -n.v, Math.cos(n.yaw) * n.v * 0.5); a.right = Math.max(0, turns) * 0.62; a.left = Math.max(0, -turns) * 0.62; if (m.clip === 'brake') { a.left = a.right = 0.6; m.phase = 0.45; } else if (mode === 'chute') m.phase = (2 + 2 * (a.right - a.left)) * 0.1999;
    lieOn(m, n.yaw, n.pitch, n.roll); f.kit.gear.update(dt, mode, a, m, w.people);
  }
  /** nothing tall between him and the camera */
  private sees(p: THREE.Vector3) { const c = this.s.w.camera.position, n = Math.min(120, Math.ceil(c.distanceTo(p) / 1.2)); for (let i = 1; i < n; i++) { const x = c.x + (p.x - c.x) * i / n, y = c.y + (p.y - c.y) * i / n, z = c.z + (p.z - c.z) * i / n; if (this.s.w.grid.tall(x, z) && this.s.w.roofs.at(x, z) > y) return false; } return true; }
}

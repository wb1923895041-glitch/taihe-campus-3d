import type * as THREE from 'three';
import type { World } from './play';
import { CAR_TOOLS, ChaosSystem } from './chaos';
import { ChaseFleet, SPRAY_BAYS } from './chase';
import { Drive } from './drive';
import { WorldEvents } from './drops';
import type { Noises } from './fx';
import type { Gadgets } from './gadgets';
import { GrappleSystem } from './hook';
import type { Blip } from './map';
import type { Marks } from './marks';
import type { Physics } from './physics';
import type { Ride } from './ride';
import { PLAIN } from './plain';
import type { Sandbox } from './sandbox';
import { HIGHWAY_BOOSTS } from '../world/roadplan';

/* What there is to do at large, without a job: patrol cars from two stars on and the spray bays that shake them off, barrels of fireworks, things a car
   leaves behind it, the grappling hook and the jetpack, boost pads, and something new every now and then. All of it rests while a job, a contest or a
   game with friends is on (`quiet`), so that none of it gets in their way. Nobody is ever struck: cars stop in front of people. */
export type Host = {
  w: World; phys: Physics; marks: Marks; noise: Noises; sandbox: Sandbox; gadgets: Gadgets;
  /** where he stands; the feet when on foot */ pos: THREE.Vector3; feet: () => THREE.Vector3; heli: () => THREE.Vector3; velocity: () => { x: number; z: number }; speed: () => number;
  shake: (k: number) => void; toast: (t: string, s?: number) => void; title: (a: string, b: string) => void; stunt: (a: string, b: string, pay: number) => void; pay: (n: number) => void;
  /** guards are called */ wanted: (points: number, note: string, most: number) => void; /** he is let off */ free: () => void; /** a patrol car has him boxed in */ caught: () => void;
};
export type Now = { quiet: boolean; stars: number; ride: Ride | null; /** in the helicopter or out in the air */ sky: boolean; air: boolean; inside: boolean; thrust: boolean; busy: boolean };

export class Thrills {
  readonly chase: ChaseFleet; readonly chaos: ChaosSystem; readonly hook: GrappleSystem; readonly drops: WorldEvents; banner = '';
  private padCd = 0; private on = false; private lull = false; private held = 0;
  constructor(private h: Host) {
    const { w, phys, marks, noise, sandbox, gadgets } = h;
    this.chase = new ChaseFleet(w.live, phys, w.grid, w.people, w.traffic, marks, noise, w.levels); this.chaos = new ChaosSystem(w.live, phys, marks, noise);
    this.hook = new GrappleSystem(w.live, phys, w.grid, w.roofs, marks, noise); this.drops = new WorldEvents(w.live, phys, w.people, marks, noise);
    gadgets.extraBodies = () => [...this.chase.getBodies(), ...this.chaos.getBodies()]; gadgets.onBlast = (x, y, z, r) => { this.chaos.igniteNear(x, y, z, r, false); };
    gadgets.onHook = (mode, origin, dir) => { if (mode === 'zip') return this.zip(origin, dir); if (this.lull) return { ok: false, note: '做任务时用不了牵引索' }; return this.hook.fireTether(origin, dir, [...[...phys.loose.values()].map(l => l.body), ...this.chase.getBodies(), ...sandbox.getBodies()]); };
    this.chaos.extraBodies = () => [...this.chase.getBodies(), ...sandbox.getBodies()];
  }
  zip(origin: THREE.Vector3, dir: THREE.Vector3) { if (PLAIN) return { ok: false, note: '' }; if (this.lull) return { ok: false, note: '做任务时用不了钩索' }; return this.hook.fireZip(origin, dir, this.h.heli()); }
  show(on: boolean) { this.on = on; this.lull = false; this.chaos.tidy(); for (const s of PLAIN ? [this.chase] : [this.chase, this.chaos, this.hook, this.drops]) s.show(on); this.h.sandbox.pads(on); this.banner = ''; }
  tidy() { this.chaos.tidy(); }
  clear() { this.chase.clearInterceptors(); }
  /** he is out of whatever carried him */ let() { this.hook.cancelZip(); }
  react(kind: 'stunt' | 'boom' | 'siren' | 'fly') { if (!this.lull && !PLAIN) this.drops.react(kind, this.h.pos.x, this.h.pos.z); }
  /** patrol cars, and the cars of friends and rivals, are not for him to take */ owns(v: object) { return this.chase.interceptors.some(i => i.v === v); }

  /** a job begins or is over: everything steps back, or returns */
  private hush(on: boolean) { this.lull = on; this.chaos.tidy(); this.hook.clear(); this.drops.clear(); this.banner = ''; for (const s of PLAIN ? [this.chase] : [this.chase, this.chaos, this.drops]) s.show(!on); this.h.sandbox.pads(!on); }

  /** what pulls him along, if anything does */
  update(dt: number, n: Now): { pull: THREE.Vector3 | null; lift: boolean } {
    const h = this.h, p = h.pos; if (!this.on) return { pull: null, lift: false }; if (n.quiet !== this.lull) this.hush(n.quiet); if (n.quiet) return { pull: null, lift: false };
    const d = n.ride instanceof Drive ? n.ride : null, foot = !n.ride && !n.sky, v = h.velocity(), bodies = this.chase.getBodies();
    if (d?.backfired) { const b = d.body, s = Math.sin(b.yaw), c = Math.cos(b.yaw), r = d.half + 0.15; h.marks.puff(5, b.pos.x - s * r, b.pos.y + 0.36, b.pos.z - c * r, 5, 3.2, 0.18, 0.42, -s * 3, -c * 3); h.noise.backfire(); }
    this.padCd = Math.max(0, this.padCd - dt);
    if (d && !this.padCd) { const q = [...h.sandbox.strips, ...HIGHWAY_BOOSTS].find(q => { const x = p.x - q.x, z = p.z - q.z, s = Math.sin(q.yaw), c = Math.cos(q.yaw); return Math.abs(x * s + z * c) < q.l / 2 + 0.5 && Math.abs(x * c - z * s) < q.w / 2 - 0.4; }); if (q) { d.surge(q.yaw, q.boost); this.padCd = 1.35; h.noise.boostPad(); h.shake(0.3); h.marks.puff(5, p.x, p.y + 0.35, p.z, 18, 6.5, 0.32, 0.72); h.stunt('⚡ 极速加速带！', `${q.name}　氮气全满`, 4); } }
    const c = this.chase.update(dt, n.stars, p.x, p.y, p.z, v.x, v.z, n.ride?.car ? n.ride.body : null, h.speed(), h.w.camera);
    if (c.resprayed) { const had = n.stars; h.free(); if (n.ride) { n.ride.repair(); n.ride.nitro = 1; } if (had) h.title('喷漆换色，甩掉了！', `${c.resprayed.bay.name}　巡逻车认不出你了`); else h.toast(`${c.resprayed.bay.name}：换了新颜色，氮气加满`, 2.5); }
    this.held = c.pinned && n.stars >= 2 && !n.sky && !n.inside ? this.held + dt : 0; if (this.held > 1.2) { this.held = 0; h.caught(); }
    if (PLAIN) return { pull: null, lift: false };
    const x = this.chaos.update(dt, p.x, p.z, d, (a, b, r) => this.chase.spinOut(a, b, r), bodies); if (x.shake) h.shake(x.shake * 0.6);
    // a car of the town that runs into one is not his doing
    if (x.blasts && Math.hypot(x.blastPos!.x - p.x, x.blastPos!.z - p.z) < 60 && (n.ride ? Math.abs(n.ride.v) > 1 : n.sky || h.gadgets.active !== 'none')) { h.stunt('🎆 连环礼花！', `点响 ${x.blasts} 个烟花桶`, Math.min(40, 5 * x.blasts)); this.drops.recordFrenzyHit(x.blasts); this.react('boom'); if (this.drops.current?.kind !== 'frenzy') h.wanted(x.blasts * 3, '烟花动静太大，保安过来看看！', 2); }
    if (x.spunCars) h.stunt('🫧 泡沫打滑！', `${x.spunCars} 辆巡逻车原地转圈`, 10 * x.spunCars); if (x.mineHits) h.stunt('🏀 弹起来了！', '巡逻车被弹力垫顶上了天', 10 * x.mineHits);
    const e = this.drops.update(dt, p.x, n.ride ? p.y : h.feet().y, p.z, h.w.camera, n.busy, !!n.ride); if (e.banner !== undefined) this.banner = e.banner; if (e.toast) h.toast(e.toast, 4.2); if (e.credit) h.pay(e.credit); if (e.refillNitro && n.ride) n.ride.nitro = 1; if (e.respawnBarrelsAt) this.chaos.spawnTemporaryCluster(...e.respawnBarrelsAt);
    const k = this.hook.update(dt, foot ? h.feet() : p, !foot || !n.air, foot && n.thrust && (n.air || this.hook.jetActive) && !n.inside); if (!foot) { this.hook.cancelZip(); return { pull: null, lift: false }; }
    if (k.arrived) h.stunt('🪝 飞索到位！', '再瞄一处接着飞', 3); if (this.hook.jetActive) this.react('fly'); return { pull: k.zipPull, lift: this.hook.jetActive };
  }
  /** driving, with nothing in his hand: what the car leaves behind it. True: that is what the button was for */
  tool(how: 1 | 0 | -1 | 2, d: Drive): boolean {
    if (PLAIN || this.lull || !this.on) return false; if (how === 1) { const r = this.chaos.fireCarTool(d); if (r.fired) { this.h.shake(r.shake * 0.6); if (r.note) this.h.toast(r.note, 2.2); } }
    if (how === 2) { const t = this.chaos.cycleCarTool(); this.h.noise.ping(); this.h.toast(`${t.icon} 车尾道具：<b>${t.name}</b>　${t.desc}`, 3); } return true;
  }
  /** the line beside the speedometer */
  pill(r: Ride | null, sky: boolean, surfing: boolean): string {
    if (PLAIN || this.lull || !this.on || sky) return ''; if (r instanceof Drive) { if (!r.car) return ''; const t = CAR_TOOLS.find(t => t.id === this.chaos.carTool)!; return `<span class="on">${t.icon} ${t.name}<small>Q 用　右键换</small></span><span>Y 弹跳　F 跳车</span>`; }
    const fuel = Math.round(this.hook.jetFuel * 20) * 5; return fuel < 100 || this.hook.jetActive || surfing ? `<span class="${this.hook.jetActive ? 'on' : ''}">${surfing ? '🏄 站在车顶上' : '🚀 喷气背包'}<i><u style="width:${fuel}%"></u></i></span>` : '';
  }
  blips(): Blip[] {
    if (this.lull || !this.on) return []; const e = PLAIN ? null : this.drops.current, run = e?.state === 'running' && e.finishX !== undefined;
    return [...SPRAY_BAYS.map((b): Blip => ({ x: b.x, z: b.z, kind: 'spray' })), ...this.chase.interceptors.map((i): Blip => ({ x: i.v.pos.x, z: i.v.pos.z, kind: 'interceptor', yaw: i.v.yaw })), ...(e ? [{ x: run ? e.finishX! : e.x, z: run ? e.finishZ! : e.z, kind: 'event' } as Blip] : [])];
  }
}

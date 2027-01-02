import * as THREE from 'three';
import { wx, wz } from '../world/layout';
import type { Someone } from '../world/people';
import { PatrolChopper } from './chopper';
import { Beacon } from './fx';
import { Festival } from './festival';
import { FighterJet, IMPACT, JET_RINGS } from './jet';
import { AIRCRAFT } from './flight_fdm';
import { Flight, HELIPAD, SKY_RINGS } from './flight';
import { AirGear } from './airgear';
import { enter, lastChance, lieOn, newAir, pullAt, stepSky, type SkyMode } from './skydive';
import type { Noises } from './fx';
import { jetHud } from './jethud';
import type { Blip } from './map';
import type { Marks } from './marks';
import type { XZ } from './nav';
import type { World } from './play';

/* Up in the air: the helicopter with whoever flies it, jumping out of it with a parachute or a wingsuit, the rings, the drones over the lake and the
   guards' helicopter. The machines themselves come from flight.ts, festival.ts and chopper.ts; here is what the player does with them, and the camera. */
export type SkyHost = {
  w: World; noise: Noises; marks: Marks | null; pos: THREE.Vector3; hero: () => Someone;
  toast: (t: string, s?: number) => void; /** he stands there again, on his own feet */ land: (x: number, z: number, yaw: number, /** m/s that he still runs on with */ run?: number) => void;
  /** flown through a ring, or past it on a course; all twelve of them */ ring: (name: string, all: boolean, missed: boolean) => void;
  /** down again: metres beside the middle of the target, metres flown low over the ground with the wingsuit */ landed: (how: 'chute' | 'wingsuit', miss: number, low: number) => void; /** something done with the jet */ feat: (title: string, text: string, pay: number) => void; /** height of what stands beyond the campus */ beyond: (x: number, z: number) => number; /** for the middle of the screen */ live: (t: string) => void;
  /** by how much the view goes round towards something, never fast, see play.ts */ round: (to: number, dt: number) => number; steady: () => boolean;
};
export type Stick = { go: number; side: number; yaw: number; lift: number; fast: boolean; /** space bar against Ctrl: the stick of the jet */ pull: number };
const NOTHING: Stick = { go: 0, side: 0, yaw: 0, lift: 0, fast: false, pull: 0 }, turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** where a target to land on may lie: open ground without trees */
const FIELDS: [number, number][] = [[349, 88], [349, 40], [284, 344], [172, 330], [60, 330], [-20, 330], [349, 180]];
/** lower than that over ground and roofs counts as flying low */
const LOW = 15, /** he turns about this height in himself, metres above his feet */ PIVOT = 1.2;
/** nearest that is drawn when walking, driving and in a cockpit, metres */
const CLOSE = 0.06;

export class Sky {
  /** the target on the ground */ target: THREE.Vector3 | null = null; private rim: Beacon; private eye: Beacon; private low = 0; private lowT = 0; private from: { p: THREE.Vector3; v: THREE.Vector3; yaw: number } | null = null;
  readonly flight: Flight; readonly show: Festival; private guard: PatrolChopper;
  readonly jet: FighterJet; /** at the controls of the jet */ jetting = false; /** at the controls */ flying = false; /** out in the air */ mode: SkyMode = null; yaw = 0; speed = 0;
  /** how he lies in the air, and what he has on */ readonly air = newAir(); readonly kit: AirGear; private vel = this.air.vel; private was: SkyMode = null; private tall = 1.5; private hang = 0; private turnQ = new THREE.Quaternion(); private bumped = 0; private wheel = 0; private eyeYaw = 0; private eyePitch = 0; private eyeQ = new THREE.Quaternion(); private T = 0; private lit = 0; private y = 0; private arm = 0; private _p = new THREE.Vector3();
  constructor(private h: SkyHost) { const w = h.w; this.kit = new AirGear(w.live); w.live.scene.add(this.kit.group); w.live.casters.push(this.kit.group); this.flight = new Flight(w.live, w.roofs, h.marks, h.noise); this.jet = new FighterJet(w.live, w.roofs, h.marks, h.noise, h.beyond); this.show = new Festival(w.live, h.noise); this.guard = new PatrolChopper(w.live, null); this.rim = new Beacon(w.live); this.eye = new Beacon(w.live); }
  /** a target there, or none */
  aimAt(p: THREE.Vector3 | null) { this.target = p; if (!p) { this.rim.off(); this.eye.off(); return; } this.rim.at(p.x, p.y, p.z, 7, 1.2, '#ff5a4d'); this.eye.at(p.x, p.y, p.z, 2.2, 26, '#ffcf3f'); }
  /** one that can be reached from here, rather ahead than behind */
  private choose() {
    const p = this.h.pos, high = this.high; let best: THREE.Vector3 | null = null, bd = 1e9;
    for (const [a, b] of FIELDS) { const [x, z] = this.h.w.levels.nearestFree(wx(a), 0, wz(b), 0.3), d = Math.hypot(x - p.x, z - p.z), off = Math.abs(turn(this.yaw, Math.atan2(x - p.x, z - p.z))), k = Math.abs(d - high * 1.8) + off * high * 0.5 + (d > high * 4 ? 1e3 : 0); if (k < bd) { bd = k; best = new THREE.Vector3(x, this.h.w.people.ground(x, z, 0.4), z); } }
    return best;
  }
  /** jumps once more from where he jumped */
  again() { const f = this.from; if (!f || this.on) return false; this.mode = 'freefall'; this.h.pos.copy(f.p); this.vel.copy(f.v); this.yaw = f.yaw; this.y = f.p.y; this.low = 0; if (this.kept) this.aimAt(this.kept); this.h.noise.chute(); return true; } private kept: THREE.Vector3 | null = null;
  /** neither on foot nor in a vehicle */ get on() { return this.flying || this.jetting || !!this.mode; }
  /** above the ground, metres */ get high() { return Math.max(0, this.h.pos.y - this.floor(this.h.pos.x, this.h.pos.z)); }
  get nearJet() { return !this.on && this.jet.nearJet(this.h.pos.x, this.h.hero().pos.y, this.h.pos.z); }
  get near() { return !this.on && this.flight.nearChopper(this.h.pos.x, this.h.hero().pos.y, this.h.pos.z); }

  open(on: boolean) { this.reset(); this.flight.resetPad(); this.flight.show(on); this.jet.resetRunway(); this.jet.ringsHit.clear(); this.jet.show(on); if (!on) { this.show.setActive(false); this.guard.update(0, 0, this.h.pos, true); } }
  /** out of the air at once: a job is taken up again, somebody goes elsewhere, the game ends */
  reset() { if (this.jetting) { this.h.noise.jetEngine(0); if (!this.jet.state.grounded) this.jet.resetRunway(); } this.flying = this.jetting = false; this.mode = null; this.kit.off(); this.aimAt(null); this.h.live(''); this.h.noise.rotor(0); this.h.noise.wind(0); const hero = this.h.hero(); if (hero) hero.tip = undefined; }
  /** it comes and stands in front of him; false: no room */
  summon(yaw: number): boolean {
    const p = this.h.pos; for (let i = 0; i < 240; i++) { const a = i * 2.39996, d = Math.sqrt(i) * 1.6, x = p.x + Math.sin(yaw) * 11 + Math.cos(a) * d, z = p.z + Math.cos(yaw) * 11 + Math.sin(a) * d; if (Math.hypot(x - p.x, z - p.z) < 7 || !this.room(x, z)) continue; this.flight.summon(x, z, yaw + Math.PI / 2); this.h.marks?.puff(2, x, 1, z, 18, 3.8, 0.025, 0.55); return true; } return false;
  }
  /** level ground all round, no trees, nobody and nothing on it */
  private room(x: number, z: number) {
    const w = this.h.w; for (const r of [0, 2.6, 5.2]) for (let k = 0; k < (r ? 10 : 1); k++) { const X = x + Math.cos(k * 0.6283) * r, Z = z + Math.sin(k * 0.6283) * r; if (w.roofs.at(X, Z) > 0.4 || w.grid.tall(X, Z) || !w.levels.free(X, 0, Z, 0.3)) return false; }
    return w.traffic.all.every(v => Math.hypot(v.pos.x - x, v.pos.z - z) > 6.5) && w.people.list.every(s => Math.hypot(s.pos.x - x, s.pos.z - z) > 5.5);
  }

  /** seconds it has been kept up by who or what is below; then he may hop off from there */ private hung = 0;
  board(quiet = false) { this.flying = true; this.mode = null; const s = this.flight.state; this.yaw = s.yaw; this.y = s.pos.y; this.arm = 6; if (quiet) return; this.h.noise.ping(); this.h.toast('<b>空格</b> 上升　<b>C</b> 下降　<b>W S</b> 前后　<b>A D</b> 转弯　<b>Q E</b> 原地转　<b>Shift</b> 加速　高处按 <b>F</b> 跳伞', 8); }
  /** F: down on the ground he gets out, high up he jumps */
  leave() {
    if (this.jetting) { this.leaveJet(); return; }
    const st = this.flight.state, high = this.flight.state.agl; const hop = high < 3.2 && this.hung > 0.8; if (high > 1.2 && high < 14 && !hop) { this.h.toast('降到地面才能下机，升到 14 米以上可以跳伞', 2.6); return; } const x = st.pos.x + Math.cos(st.yaw) * 2.8, z = st.pos.z - Math.sin(st.yaw) * 2.8;
    if (high <= 1.2 || hop) { if (this.floor(st.pos.x, st.pos.z) > 0.6) { this.h.toast('楼顶没有出口，换一块平地再下机', 2.6); return; } const at = this.beside(x, z, 7); if (!at) { this.h.toast('这里站不住人，换个地方降落', 2.6); return; } this.flying = false; this.h.noise.rotor(0); this.h.noise.wind(0); this.h.land(at[0], at[1], st.yaw); return; }
    this.flying = false; this.mode = 'freefall'; this.h.pos.set(x, st.pos.y - 0.6, z); this.vel.copy(st.vel).multiplyScalar(0.6); this.vel.y = Math.min(-2, this.vel.y); this.yaw = st.yaw; this.y = this.h.pos.y; this.low = 0; this.from = { p: this.h.pos.clone(), v: this.vel.clone(), yaw: this.yaw }; this.kept = this.target; if (!this.target) { this.aimAt(this.choose()); this.kept = this.target; } this.h.noise.chute(); this.h.toast('落到<b>红圈</b>里，越靠近金色中心分越高　<b>空格</b> 张开翼装滑翔，再按一次开伞', 5);
  }
  /** space bar in the air */
  press() { if (!this.mode) return; const to = this.does; if (to) this.deploy(to); else if (this.high > 6) this.h.toast('离地太近，不能割伞了，跟着伞落下去', 1.8); }
  private get does(): 'wingsuit' | 'chute' | null { const high = this.high; return this.mode === 'chute' ? high > 45 ? 'wingsuit' : null : this.mode === 'freefall' && high > Math.max(24, lastChance(-this.vel.y) + 12) ? 'wingsuit' : 'chute'; }
  /** in words, for the line at the bottom */ get next() { const to = this.does; return !to ? '' : to === 'chute' ? '打开降落伞' : this.mode === 'chute' ? '割断伞绳，张开翼装' : '张开翼装滑翔'; }
  private deploy(to: 'wingsuit' | 'chute') { if (this.mode === 'chute') this.kit.letGo(null, this.air); this.mode = to; this.h.noise.chute(); this.h.toast(to === 'chute' ? '开伞！<b>A D</b> 拉左右操纵绳转弯　<b>W</b> 俯冲加速　<b>S</b> 刹慢，快落地时按住更稳' : '翼装滑翔：<b>W</b> 俯冲攒速度，<b>S</b> 拉起来把速度换成高度。贴着楼顶飞能得分', 3.6); }
  /** into the jet, which waits at the end of the runway */
  boardJet() { const s = this.jet.state; this.jetting = true; this.mode = null; this.yaw = s.yaw; this.y = s.pos.y; this.arm = 12; this.jet.syncMouseAim(); this.eyeYaw = s.instructor.yaw; this.eyePitch = s.instructor.pitch; this.h.pos.copy(s.pos); this.h.noise.ping(); this.h.toast('鼠标指哪飞哪　<b>W S</b> 或滚轮 油门　<b>Shift</b> 加力　过 240 km/h 抬起鼠标起飞　<b>R</b> 回机场　<b>G</b> 起落架　<b>H</b> 换键盘操纵　<b>F</b> 跳伞　<b>J</b> 换飞机', 11); }
  private leaveJet() {
    const st = this.jet.state; if (st.agl > 1 && st.agl < 14) { this.h.toast('再飞高一点才能跳伞，或者落到跑道上停稳', 2.6); return; }
    if (st.agl <= 1) { if (Math.abs(st.speed) > 4) { this.h.toast('按 <b>S</b> 刹车，停稳再下', 2.2); return; } const at = this.beside(st.pos.x + Math.sin(st.yaw) * 5 + Math.cos(st.yaw) * 9.5, st.pos.z + Math.cos(st.yaw) * 5 - Math.sin(st.yaw) * 9.5, 9); if (!at) { this.h.toast('这里站不住人，换个地方停', 2.6); return; } this.jetting = false; this.h.noise.jetEngine(0); this.h.noise.wind(0); this.h.land(at[0], at[1], st.yaw); return; }
    this.jetting = false; this.h.noise.jetEngine(0); this.mode = 'freefall'; this.h.pos.set(st.pos.x, st.pos.y + 3, st.pos.z); this.vel.copy(st.vel).multiplyScalar(0.3); this.vel.y = 6; this.yaw = st.yaw; this.y = this.h.pos.y; this.low = 0; this.from = { p: this.h.pos.clone(), v: this.vel.clone(), yaw: this.yaw }; this.kept = null; /* R after the landing jumps again from here, as from the helicopter */ this.jet.resetRunway(); this.h.noise.chute(); this.h.toast('弹射跳伞！<b>空格</b> 张开翼装滑翔，再按一次开伞', 4);
  }
  /** back to the airport from wherever it is: on the way in, lined up with the runway */
  headHome() { if (!this.jetting) return; this.jet.toApproach(); const s = this.jet.state; this.h.pos.copy(s.pos); this.yaw = s.yaw; this.wheel = 0; this.eyeYaw = s.instructor.yaw; this.eyePitch = s.instructor.pitch; this.eyeQ.setFromEuler(this._e.set(this.eyePitch - 0.07, this.eyeYaw, 0, 'YXZ')); this.h.toast('跑道就在正前方，起落架已放下　快着地时轻轻抬头，落地后按 <b>S</b> 刹车', 6); }
  /** the mouse moves the ring that the jet flies to. False: it turns the view as elsewhere */
  aim(dx: number, dy: number, free: boolean) { if (!this.jetting || free || this.jet.state.controlMode !== 'mouse') return false; this.jet.moveMouseAim(-dx * 1.15, -dy * 1.15); return true; }
  /** the wheel of the mouse: throttle */ notch(n: number) { this.wheel += n; }
  /** H: flown by the mouse, or by the keys as a stick */
  hands() { const m = this.jet.toggleControlMode(); this.h.toast(m === 'mouse' ? '鼠标指哪飞哪，按住 <b>Alt</b> 四处看' : '键盘操纵：<b>空格 C</b> 抬头低头　<b>A D</b> 横滚　<b>Q E</b> 方向舵', 3); }
  gear() { if (this.jet.state.grounded) return; this.h.toast(this.jet.toggleGear() ? '起落架放下' : '起落架收起', 1.6); }
  private fly(dt: number, q: Stick, gale: number) {
    const h = this.h, r = this.jet.update(dt, this.jetting, { throttle: q.go, pitch: q.pull, roll: q.side, yaw: -q.yaw, afterburner: q.fast, wheelDelta: this.wheel }, gale); this.wheel = 0; if (!this.jetting) { this.jet.inside(false); return; } const st = this.jet.state, round = this.jet.comeRound(); if (round) h.w.shifted?.(...round);
    h.pos.copy(st.pos); this.yaw = st.yaw; this.speed = Math.abs(st.speed); h.hero().pos.set(st.pos.x, -50, st.pos.z); h.noise.jetEngine(0.2 + st.coreRpm * 0.8, st.reheat); h.noise.wind(THREE.MathUtils.clamp((st.speed - 45) / 180, 0, 0.8));
    if (r.brokeMach) h.feat('突破音速', `${Math.round(st.speed * 3.6)} km/h`, 10); if (r.hitRing) h.feat('穿过高空光环', r.hitRing, 12); if (r.allCleared) { this.jet.ringsHit.clear(); h.feat('八个高空光环全部穿过', '王牌飞行员', 80); } if (r.wallHit > 4 && performance.now() < this.bumped) { /* the same knock, heard once */ } else if (r.wallHit > IMPACT.hard) { this.bumped = performance.now() + 1500; h.noise.crash('metal', 0.85); h.toast('撞上建筑，飞机停住了', 2.2); } else if (r.wallHit > 4) { this.bumped = performance.now() + 600; h.noise.crash('metal', Math.min(0.6, r.wallHit / 40)); h.toast('擦到建筑了，拉高一点', 1.6); }
  }
  private floor(x: number, z: number) { return Math.max(this.flight.floorAt(x, z), this.h.beyond(x, z)); }
  /** open ground near there where somebody can stand, never in a house */
  private beside(x: number, z: number, far: number): XZ | null {
    const w = this.h.w; for (let i = 0; i < 1600; i++) { const a = i * 2.39996, d = Math.sqrt(i) * 0.7; if (d > far) return null; const X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (w.roofs.at(X, Z) < 0.4 && !w.levels.where(X, 0.1, Z) && w.levels.free(X, w.levels.ground(X, Z, 1), Z, 0.35) && Math.hypot(X - this.flight.state.pos.x, Z - this.flight.state.pos.z) > 2.2) return [X, Z]; } return null;
  }

  /** each picture; `stars`: the guards' helicopter comes from three on. True: he is in its light */
  update(dt: number, q: Stick, stars: number, indoors: boolean): boolean {
    const h = this.h, w = h.w, st = this.flight.state, was = st.pos.y, up = st.agl > 0.3; this.T += dt; const gale = w.live.uniforms.winter.value > 0 ? 0.1 : h.w.night() * 0.05 + 0.06, k = this.flying ? q : NOTHING;
    const hit = this.flight.update(dt, this.flying, { lift: k.lift, pitch: k.go, strafe: k.side, yaw: k.yaw, boost: k.fast }, h.pos, this.mode, gale);
    const over = this.hung; this.hung = Math.max(0, over - dt);
    if (up && st.agl < 2.6) { // it never comes down on anybody: it stays above their heads until they are out from under it
      let under = false; for (const s of w.people.list) { const dx = s.pos.x - st.pos.x, dz = s.pos.z - st.pos.z, d = Math.hypot(dx, dz); if (d > 6 || s === h.hero()) continue; under ||= d < 5; w.people.startle(s, Math.sign(dx * Math.cos(st.yaw) - dz * Math.sin(st.yaw)) || 1, st.yaw, (x, z) => w.levels.free(x, w.levels.ground(x, z, s.pos.y), z, 0.25)); }
      for (const v of w.traffic.all) under ||= Math.hypot(v.pos.x - st.pos.x, v.pos.z - st.pos.z) < 5.4;
      if (under) { st.pos.y = Math.max(st.pos.y, Math.min(was, st.pos.y + 2.6 - st.agl), st.pos.y + Math.min(2.6 - st.agl, 3 * dt)); st.vel.y = Math.max(0, st.vel.y); st.landed = false; this.hung = Math.min(1.5, over + dt); if (this.flying && over <= 0.8 && this.hung > 0.8) h.toast('下面有人或有车，挪几米再降，或者按 <b>F</b> 从这里跳下去', 4); }
    }
    if (this.flying) { h.pos.copy(st.pos); this.yaw = st.yaw; this.speed = st.speed; const hero = h.hero(); hero.pos.set(st.pos.x, -50, st.pos.z); h.noise.rotor(0.35 + st.rpm * 0.65, st.rpm * (st.boosting ? 1 : 0.72)); h.noise.wind(THREE.MathUtils.clamp((st.speed - 14) / 36, 0, 0.85)); }
    this.fly(dt, this.jetting ? q : NOTHING, gale); if (this.mode) this.fall(dt, q, gale); else this.was = null; this.kit.update(dt, this.mode, this.air, h.hero(), w.people);
    if (hit.hitRing) h.ring(hit.hitRing, hit.allCleared, hit.missed);
    this.show.update(dt); const g = this.guard.update(dt, this.on ? 0 : stars, h.pos, indoors); if (g.active) h.noise.rotor(THREE.MathUtils.clamp(0.45 - g.dist * 0.004, 0.1, 0.35), 0.85); else if (!this.on && this.lit >= 0) h.noise.rotor(st.rpm > 0.1 ? st.rpm * 0.3 * THREE.MathUtils.clamp(1 - st.pos.distanceTo(h.pos) / 60, 0, 1) : 0, st.rpm);
    this.lit = g.illuminated ? this.lit + dt : 0; return this.lit > 1.2;
  }
  private fall(dt: number, q: Stick, gale: number) {
    const h = this.h, p = h.pos, x = p.x, z = p.z, a = this.air; if (this.mode !== this.was) { if (!this.was) { a.nose = 0.3; a.bank = a.spread = 0; } enter(a, this.mode!, this.high); this.was = this.mode; } a.yaw = this.yaw; stepSky(this.mode!, p, a, q.go, q.side, this.high, dt, gale, this.T); this.yaw = a.yaw;
    if (this.floor(p.x, p.z) > p.y + 0.6) { const fx = this.floor(p.x, z) > p.y + 0.6, fz = this.floor(x, p.z) > p.y + 0.6; if (fx || !fz) { p.x = x; this.vel.x *= -0.3; } if (fz || !fx) { p.z = z; this.vel.z *= -0.3; } } // a wall
    const ground = Math.max(this.floor(p.x, p.z), h.w.people.ground(p.x, p.z, 0.4)), high = p.y - ground; if ((this.mode === 'freefall' && high < pullAt(-this.vel.y)) || (this.mode === 'wingsuit' && high < lastChance(-this.vel.y))) this.deploy('chute');
    if (this.mode === 'wingsuit' && high < LOW) { this.low += this.vel.length() * dt; this.lowT = 1.2; } else this.lowT -= dt; h.live(this.lowT > 0 && this.low > 5 ? `贴地滑翔 ${Math.round(this.low)} 米` : '');
    const hero = h.hero(); this.speed = this.vel.length(); this.lie(dt, hero, q.go < 0 && !q.side); h.noise.rotor(0); h.noise.wind(THREE.MathUtils.clamp(this.speed / 52, 0.14, 1));
    if (high > 0.12) return; const how = this.mode === 'wingsuit' ? 'wingsuit' : 'chute', roof = this.floor(p.x, p.z) > 0.6, miss = this.target ? Math.hypot(this.target.x - p.x, this.target.z - p.z) : 99, low = Math.round(this.low), at = this.beside(p.x, p.z, 60) ?? [wx(HELIPAD[0]), wz(HELIPAD[1])]; const here = !roof && Math.hypot(at[0] - p.x, at[1] - p.z) < 2; this.mode = null; if (here) this.kit.letGo(ground, a); else this.kit.off(); this.aimAt(null); h.live(''); hero.tip = undefined; h.noise.wind(0); h.land(at[0], at[1], this.yaw, here ? Math.min(4, Math.hypot(this.vel.x, this.vel.z)) : 0); h.landed(how, miss, low); if (roof || Math.hypot(at[0] - p.x, at[1] - p.z) > 6) h.toast('那里站不住人，已把你送到旁边的平地上', 3);
  }

  /** puts his body where it belongs: belly down while he falls or glides, upright in the harness under the canopy */
  private lie(dt: number, hero: Someone, both: boolean) {
    const a = this.air, under = this.mode === 'chute', q = this.turnQ, p = this.h.pos, s = PIVOT * hero.size, was = hero.clip; this.hang += ((under ? a.nose * 0.55 : a.nose) - this.hang) * (1 - Math.exp(-dt * (under ? 3.4 : 9))); if (this.was !== 'chute' && a.t < dt * 1.5) this.hang = a.nose;
    if (this.mode === 'freefall' || (under && a.open < 0.3)) { hero.clip = 'fall'; hero.rate = 1; } else if (this.mode === 'wingsuit') { hero.clip = 'suit'; hero.rate = 0; hero.phase = 0; }
    else if (a.flare || both) { hero.clip = 'brake'; hero.rate = 0; hero.phase = Math.min(a.left, a.right) * 0.749; } else { hero.clip = 'steer'; hero.rate = 0; hero.phase = (2 + 2 * THREE.MathUtils.clamp(a.right - a.left, -1, 1)) * 0.1999; }
    if (was !== hero.clip && hero.face) hero.face.ease = under ? 2.6 : 3.5;
    lieOn(hero, this.yaw, this.hang, a.bank * (under ? 0.9 : 1), q);
    hero.pos.set(0, -s, 0).applyQuaternion(q).add(p); hero.pos.y += s;
  } /** for friends who watch: how far forward he lies, his bank */ get tilt(): [number, number] { return [this.hang, this.air.bank * (this.mode === 'chute' ? 0.9 : 1)]; }

  /** the camera behind the machine or behind him. It keeps the horizon level, does not zoom and does not shake; `look` is where the mouse has turned it */
  camera(dt: number, look: number, tilt: number, idle: number, away: number, free = false): number {
    if (this.jetting) return this.chase(dt, look, tilt, away, free); this.lens();
    const h = this.h, cam = h.w.camera, p = h.pos, first = !away && this.flying; if (idle > 1.2) look += h.round(turn(look, this.yaw + Math.PI), dt);
    const tall = this.flying ? first ? 1.75 : 2.6 : this.tall, canopy = this.mode === 'chute' ? THREE.MathUtils.smoothstep(this.air.open, 0.1, 1) : 0; this.tall += (1.5 + 1.9 * canopy - this.tall) * (1 - Math.exp(-dt * 1.6)); if (Math.abs(p.y - this.y) > 12) this.y = p.y; this.y += (p.y - this.y) * (1 - Math.exp(-dt * (first ? 20 : 9 + Math.max(0, Math.abs(this.vel.y) - 8) * 0.5 * (this.mode ? 1 : 0))));
    const e = new THREE.Euler(tilt, look, 0, 'YXZ'), back = this._p.set(0, 0, 1).applyEuler(e), from = new THREE.Vector3(p.x, this.y + tall, p.z), reach = first ? 0 : (this.flying ? 13 : 6.6 + 5.2 * canopy * (0.3 + 0.7 * THREE.MathUtils.smoothstep(this.high, 2, 16))) * (away === 2 ? 1.45 : 1); let far = 0; if (first) { const nose = 1.5; from.x += Math.sin(this.yaw) * nose; from.z += Math.cos(this.yaw) * nose; }
    const clear = (ahead: number) => { let n = 0; while (n < reach) { const d = n + 0.6, X = from.x + back.x * d + this.vel.x * ahead, Y = from.y + back.y * d, Z = from.z + back.z * d + this.vel.z * ahead; if (Y < Math.max(0.35, this.floor(X, Z) + 0.35)) break; n += 0.4; } return n; };
    far = clear(0); if (this.mode) for (const t of [0.25, 0.5]) far = Math.min(far, Math.max(3, clear(t))); // drawn in before a house comes between them, not at the moment it does
    this.arm += (Math.min(far, reach) - this.arm) * (1 - Math.exp(-dt * (far < this.arm ? 7 : 1.8))); if (first) this.arm = 0; else if (this.arm > far && this.floor(from.x + back.x * this.arm, from.z + back.z * this.arm) > from.y + back.y * this.arm + 1) this.arm = far; // a house between them: closer to him, not up onto its roof
    cam.position.copy(from).addScaledVector(back, this.arm); cam.position.y = Math.max(cam.position.y, this.floor(cam.position.x, cam.position.z) + 0.35); cam.quaternion.setFromEuler(e); const fov = 58; if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); h.w.people.hero = this.mode ? h.hero() : null; return look;
  }

  /** behind the jet. The horizon stays level, except in the cockpit and, for whoever has the calm view off, when it is flown by the keys */
  /** the lens as it is on the ground again */ lens() { const c = this.h.w.camera; if (c.near !== CLOSE) { c.near = CLOSE; c.updateProjectionMatrix(); } }
  private chase(dt: number, look: number, tilt: number, away: number, free: boolean): number {
    const h = this.h, cam = h.w.camera, st = this.jet.state, e = this._e; const v = this.jet.view; let q = this.eyeQ, tall = v.tall, reach = away === 2 ? v.reach * 1.4 : v.reach; this.jet.inside(!away);
    if (!away) { cam.position.set(v.eye[0], v.eye[1], v.eye[2]).applyQuaternion(st.quaternion).add(st.pos); cam.quaternion.copy(st.quaternion); look = st.yaw + Math.PI; }
    else {
      const mouse = st.controlMode === 'mouse', k = 1 - Math.exp(-dt * 8.5);
      if (free) q.setFromEuler(e.set(tilt, look, 0, 'YXZ'));
      else if (!mouse && !h.steady()) { q.slerp(st.quaternion, k); look = st.yaw + Math.PI; }
      else {
        // upside down the nose tells another heading: over the top of a loop the view waits
        const to = mouse ? st.instructor.yaw : st.yaw + Math.PI, up = mouse ? st.instructor.pitch : st.pitch; if (mouse || Math.abs(st.roll) < 1.7) this.eyeYaw += turn(this.eyeYaw, to) * k; this.eyePitch += (THREE.MathUtils.clamp(up, -1.35, 1.35) - this.eyePitch) * k;
        q.setFromEuler(e.set(this.eyePitch - 0.07, this.eyeYaw, 0, 'YXZ')); look = this.eyeYaw;
      }
      cam.position.set(0, tall, reach).applyQuaternion(q).add(st.pos); cam.position.y = Math.max(cam.position.y, this.floor(cam.position.x, cam.position.z) + 0.6); cam.quaternion.copy(q);
    }
    // from outside nothing is close to the lens; a nearer clipping plane would leave no depth for land ten kilometres off
    const near = !away ? CLOSE : st.agl > 60 ? 1 : 0.5; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
    if (Math.abs(cam.fov - 62) > 0.05) { cam.fov += (62 - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); h.w.people.hero = null; return look;
  } private _e = new THREE.Euler();

  /** the next aircraft, on the ground only: TH-20, J-10 class, Y-20 class */
  cycleAircraft() {
    if (!this.jetting) return; const order = ['th20', 'j10', 'y20'], next = order[(order.indexOf(this.jet.type) + 1) % order.length], st = this.jet.state;
    if (!st.grounded || Math.abs(st.speed) > 3) { this.h.toast('停稳在地面上才能换飞机', 1.8); return; }
    if (this.jet.setType(next)) { const a = AIRCRAFT[next]; this.h.noise.ping(); this.h.toast(`换成 <b>${a.name}</b>：${a.note}（按 J 再换）`, 4.5); }
  }
  /** on the glass of the jet */ hud() { return this.jetting ? jetHud(this.jet.state, `${this.jet.ringsHit.size} / ${JET_RINGS.length}`, this.h.w.camera) : ''; }
  /** the card at the lower right */
  card(): string {
    if (this.jetting) return ''; // it has a glass of its own
    const st = this.flight.state, v = Math.round(this.speed * 3.6), y = Math.round(this.high), climb = this.flying ? st.vel.y : this.vel.y, chip = this.flying ? st.agl < 0.3 ? '停在地面' : climb > 1 ? '上升' : climb < -1 ? '下降' : '平飞' : this.mode === 'chute' ? this.air.open < 1 ? '正在开伞' : this.air.flare ? '拉伞着陆' : '降落伞' : this.mode === 'wingsuit' ? '翼装滑翔' : '自由下落';
    return `<div class="v-head"><span class="v-gear">${this.flying ? '直升机' : '空中'}</span><span><span class="v-num">${y}</span><span class="v-unit">米高</span></span></div><div class="v-bars"><div class="v-bar v-rpm"><i style="width:${Math.min(100, Math.round(y / 6))}%"></i></div></div><div class="v-meta"><span class="v-chip on">${chip}</span><span class="v-chip">${v} km/h</span></div>`;
  }
  blips(): Blip[] { const out: Blip[] = [], s = this.flight.state.pos; if (!this.flying) out.push({ x: s.x, z: s.z, kind: 'heli' }); const j = this.jet.state.pos; if (!this.jetting) out.push({ x: j.x, z: j.z, kind: 'jet' }); else { JET_RINGS.forEach((r, i) => { if (!this.jet.ringsHit.has(i)) out.push({ x: r.x, z: r.z, kind: 'ring' }); }); return out; } if (this.on) SKY_RINGS.forEach((r, i) => { if (!this.flight.ringsHit.has(i)) out.push({ x: wx(r.sx), z: wz(r.sy), kind: 'ring' }); }); return out; }
}

/** From one place to another without rushing through the air: a picture from above here, one from above there, each of them still, with the light going
    down between them. (The zoom in PR 53 shot up and down in jumps, which made people dizzy.) */
export class Hop {
  private t = -1; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private then: (() => void) | null = null; private still = false; private veil = document.createElement('div');
  constructor(ui: HTMLElement, private noise: Noises) { this.veil.id = 'c-veil'; ui.append(this.veil); }
  get on() { return this.t >= 0; }
  go(a: THREE.Vector3, b: THREE.Vector3, then: () => void) { this.a.copy(a); this.b.copy(b); this.then = then; this.t = 0; this.still = false; this.noise.thump(); }
  /** only the light goes down and comes up again, the picture stays where it is */ dip(then: () => void) { this.then = then; this.t = 1.6; this.still = true; }
  /** at once, for whoever does not want to wait */ skip() { if (this.on) this.t = Math.max(this.t, 1.75); }
  /** true while the camera is its own */
  frame(dt: number, cam: THREE.PerspectiveCamera): boolean {
    if (this.t < 0) return false; const was = this.t; this.t += Math.min(dt, 0.06); if (was < 0.95 && this.t >= 0.95) this.noise.thump(); if (this.then && this.t > 1.75) { const f = this.then; this.then = null; f(); } const cuts = [0.12, 0.95, 1.8]; let dark = 0; for (const c of cuts) dark = Math.max(dark, 1 - Math.abs(this.t - c) / 0.2); this.veil.style.opacity = String(Math.max(0, Math.min(1, dark * 1.6)));
    if (this.t > 2.05) { this.t = -1; this.veil.style.opacity = '0'; return false; } if (this.still || this.t < 0.12 || this.t >= 1.8) return false; const p = this.t < 0.95 ? this.a : this.b, high = this.t < 0.95 ? 70 : 62;
    cam.position.set(p.x, high, p.z + high * 0.34); cam.lookAt(p.x, 0, p.z); if (Math.abs(cam.fov - 56) > 0.05) { cam.fov = 56; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); return true;
  }
}

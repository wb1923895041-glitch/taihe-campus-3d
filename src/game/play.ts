import * as THREE from 'three';
import type { FocusPass } from '../core/focus';
import type { LivePass } from '../core/live';
import type { Levels } from '../core/levels';
import type { PlayLook } from '../core/renderer';
import type { Roofs } from '../core/roofs';
import { PHONE } from '../core/lite';
import { mouseFeel, steadyView, stepOn, type Grid } from '../core/walk';
import { CAMPUS_POLY, POIS, wx, wz } from '../world/layout';
import type { Enter } from '../world/enter';
import type { People, Someone } from '../world/people';
import type { Traffic, Vehicle } from '../world/traffic';
import { carSpec, isCar } from '../world/vehicles';
import { Beacon, Noises, RADIO_NAMES, Things } from './fx';
import { celebrateAchievement, celebrateGrandFinale, celebrateRaceWin } from './celebrate';
import { Cinema, type CutShot } from './cinema';
import { PatrolChopper } from './chopper';
import { ChaseFleet, SPRAY_BAYS } from './chase';
import { CAR_TOOLS, ChaosSystem } from './chaos';
import { WorldEvents } from './events';
import { Festival } from './festival';
import { Flight, SKY_RINGS, stepSkydive, type SkyMode } from './flight';
import { GADGETS, Gadgets, type GadgetId } from './gadgets';
import { GrappleSystem } from './hook';
import { GADGET_ICON_MAP, ICON, svgIcon } from './icons';
import { Indoors } from './indoors';
import { CityMap, type Blip } from './map';
import { errand } from './errands';
import { MISSIONS, READY, type Mission, type Spot, type Step } from './missions';
import { Nav, type XZ } from './nav';
import { sampleCameraShake } from './noise_field';
import { Patrol } from './patrol';
import { Album } from './album';
import { ACHIEVEMENTS, CampusPhone, DEFAULT_STATS, DEFAULT_UPGRADES, earned, rankFor, scoreOf, UPGRADE_SPECS, type CareerStats, type JobLine, type Upgrades } from './phone';
import { Showroom } from './showroom';
import { Arena } from './arena';
import { Drive } from './drive';
import { FEATS, FLAMES, GLOWS, Watch, starsFor, type Feat, type Flair } from './feats';
import { Ghost } from './ghost';
import { G, type Engine, Physics } from './physics';
import { Pursuit, type Runner } from './pursuit';
import { QUIZ } from './quiz';
import { RACES, RaceLeague, type RaceId, type RaceStatus } from './race';
import { Ride, type AssistMode } from './ride';
import { BOOST_PADS, RAMPS, Sandbox, YARD, rampAt } from './sandbox';
import { TitanStudio, type StudioPhysicsParams, type VisualParams } from './studio';
import { Toys } from './toys';
import { Fair } from './fair';
import { PhotoMode } from './photo';
import { Tricks } from './tricks';
import { UiMotion } from './ui_motion';
import { WEATHERS, Weather, type Air, type WeatherId } from './weather';
import { AIRBASE, HIGHWAY_BOOSTS, HIGHWAY_RAMPS, WorldExpansion } from './world_ext';
import { FighterJet, JET_RINGS } from './jet';
import { Wreck } from './wreck';

/* The campus as an open world (Project TITAN + Project GTA): ground vehicles, hijacking & high-speed bailout,
   2-5 star red/blue patrol interceptors & Pay 'n' Spray garages, 44 chain-reaction festive barrels & car countermeasures,
   Just-Cause grappling hook/dual-tether & jetpack, Mega Ramp & 360° vertical loop, living open-world events & NPC reactions.
   Strict safety invariant: zero violence, pedestrians are never struck, real school buildings stay intact. */
export type World = {
  camera: THREE.PerspectiveCamera; gl: THREE.WebGLRenderer; dom: HTMLElement; live: LivePass; people: People; traffic: Traffic; levels: Levels; grid: Grid; roofs: Roofs;
  /** the rooms as planned; `coming` is how much of them has arrived, null once they stand */ enter: Pick<Enter, 'find'> & { coming(): number | null };
  hour: () => number; setTime: (h: number) => void;
  getSeason: () => 'summer' | 'autumn' | 'winter'; season: (s: 'summer' | 'autumn' | 'winter') => void;
  /** the lens of photo mode */ focus: FocusPass; /** clouds, lightning and snow, see weather.ts */ air: (a: Air) => void; sun: THREE.Vector3; night: () => number;
  capture: () => HTMLCanvasElement;
  sound: (on?: boolean) => boolean; leave: () => void;
  /** weight and collisions; without them driving falls back to the simple model in ride.ts */ engine: Engine | null;
  /** all that stands on the campus, and what to do when some of it was broken off */ scene: THREE.Object3D; changed: () => void;
  /** how the picture is drawn: asks, or sets it */ look: (p?: PlayLook) => PlayLook;
  /** optional rain getter/setter kept for backwards compatibility */ rain?: (on?: boolean) => boolean;
  /** live HDR bloom & film grade controls for TITAN PRO Studio (Tweakpane) */
  getVisuals?: () => VisualParams;
  setVisuals?: (v: Partial<VisualParams>) => void;
};
type Saved = { credit: number; done: Record<string, number>; who: number; up: Upgrades; paint: string; assist: AssistMode; stats: CareerStats; achs: string[]; /** highest score so far, see scoreOf */ top: number; /** best results of the challenges, see feats.ts */ feats: Record<string, number>; flair: Flair; /** extras seen to, level reached in the drill, errands in a row */ extra: string[]; drill: number; streak: number };
const el = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const BOY = 0, GIRL = 2, SIZE = 0.965, KEY = 'taihe-game', FLOORS = ['一', '二', '三', '四', '五', '六'];
const kept = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
const RING = 54; // how far the stick on the screen goes, in CSS pixels
const LIMIT = 6.4; // m/s inside the campus before the guards take notice (23 km/h)
const vehicleLabel = (kind: number) => kind === 5 ? '跑车' : kind === 6 ? '校巴' : kind === 1 ? '越野车' : kind === 2 ? '面包车' : isCar(kind) ? '轿车' : '电动车';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Euler();
export class Play {
  on = false; paused = false; photoMode = false;
  /** global simulation time dilation (1 normal, 0.38 focus slow-mo, 0.18 micro hit-stop) */
  timeScale = 1;
  /** feet of the figure; floorY and side as for the walker */
  readonly pos = new THREE.Vector3(); floorY = 0; side = 1; walked = 0;
  ride: Ride | null = null; job: Mission | null = null; step = 0; time = 0;
  /** Project TITAN airspace & events state */
  flying = false; jetFlying = false; skyMode: SkyMode = null; private skyVel = new THREE.Vector3();
  private jetCamQuat = new THREE.Quaternion(); private jetCamYaw = 0; private jetCamPitch = 0; private jetWheelDelta = 0;
  private raceStatus: RaceStatus | null = null; private dispatchT = 0; private lastRaceWin: RaceId | null = null;
  private yaw = 0; private look = 0; private tilt = -0.16; private away = 1; private arm = 3.4; private idleLook = 9; private hero!: Someone; private head = new THREE.Vector3(); private speed = 0;
  /** on foot: speed over the ground, height of the feet, how fast they rise */ private vx = 0; private vz = 0; private vy = 0; private air = false; private dip = 0; /** seconds: a jump asked for just before landing; feet sliding along something */ private hop = 0; private rub = 0;
  readonly phys: Physics | null = null; readonly toys: Toys | null = null; readonly wreck: Wreck | null = null;
  readonly sandbox: Sandbox | null = null; readonly gadgets: Gadgets | null = null; readonly weather: Weather;
  readonly chase: ChaseFleet | null = null; readonly chaos: ChaosSystem | null = null; readonly hook: GrappleSystem | null = null; readonly events: WorldEvents | null = null;
  readonly worldExt: WorldExpansion | null = null; readonly jet: FighterJet;
  readonly flight: Flight; readonly race: RaceLeague; readonly chopper: PatrolChopper; readonly cinema: Cinema; readonly festival: Festival;
  private bustedT = 0; private slideT = 0; private boostPadCd = 0; private surfCar: Vehicle | null = null; private eventBanner = '';
  private motion = new UiMotion();
  private studio!: TitanStudio;
  private shake = 0;
  /** how far the view turns with the mouse or a finger */
  private feel = mouseFeel();
  /** the camera keeps calm (see `steer`); the small map keeps north up; how fast the view swings round behind a vehicle, and how long it still waits before it draws back */
  private steady = steadyView(); private north = kept('taihe.north') === '1'; private swing = 0; private hold = 0.7; private seat: Ride | null = null; private nose = 0; private wait4 = 0; private was = new THREE.Vector3();
  private keys = new Set<string>(); private touch = new Map<number, { x: number; y: number; dx: number; dy: number; walk: boolean }>(); private drag = false; private locked = false;
  private fingers = false; private rush = false; private brake = false; private beside = 0; private lift = 0; private gone = false;
  private ui: HTMLElement; private $ = <T extends HTMLElement>(s: string) => this.ui.querySelector(s) as T; private text = new Map<string, string>();
  readonly noise = new Noises(); private beacon: Beacon; private starts: Beacon[]; private things: Things; private map: CityMap; readonly nav: Nav; readonly patrol: Patrol;
  private phone!: CampusPhone; private album = new Album(); private stand: Showroom | null = null; private relock = false; private frogs: [number, number] = [0, 0]; private family: [number, number] = [0, 0];
  private way: XZ[] = []; private wayAt = 0; private goal: { x: number; z: number; y: number; r: number } | null = null; private pin: XZ | null = null; private inner: Indoors | null = null; private innerAt = 0; private within = false; private left: { x: number; z: number; mesh: THREE.Mesh }[] = [];
  /** 1-5 star open-world security chase state */
  get stars() { return this.hunt.stars; } readonly hunt: Pursuit; private whistleCd = 0; private beat = 0; private crowd = false; /** after a talk with the guards they leave him alone for a moment */ private pardon = 0; private escapedAt = -999;
  /** what happened during the job, for its extra; `asked`: the question a guard has put */ private slips = { stars: 0, knocks: 0, knockAt: -9 }; private asked: { right: number; left: number; fine: number; then: (ok: boolean) => void } | null = null;
  private pellets = 3; private pellet: { x: number; z: number; t: number } | null = null; private landed: Beacon; private landT = 0;
  /** focus slow-motion, hit-stop, stunt combo & near-miss tracking */
  private focus = 1; private slowMoOn = false; private hitStopT = 0;
  private combo = 0; private comboT = 0; private nearMissed = new WeakMap<Vehicle, number>(); private simTime = 0;
  private missionProg = 0; private wreckedAt = -99;
  /** flips, slides and the challenges about the place */
  private tricks = new Tricks(); private watch = new Watch(); private arena: Arena | null = null; private ghost: Ghost;
  private stuntT = 0; private stuntsDone = 0;
  /** gadget wheel */
  private wheelOpen = false;
  /** photo mode state */
  private photo!: PhotoMode; private fair: Fair | null = null;
  private free = new Map<string, XZ>(); private mapOpen = false; private saved: Saved; private homes: { v: Vehicle; x: number; z: number; yaw: number }[] = []; private next: Mission | null = null;
  private again: Mission | null = null; /** slipping out is taken up again at the last place he got to */ private from: { step: number; time: number } | null = null; private againT = 0; private ready: XZ | null = null; private toastT = 0; private bigT = 0; private frame = 0; private running = false;

  constructor(private w: World) {
    let raw: Partial<Saved> = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* private window */ }
    this.saved = {
      credit: raw.credit ?? 0,
      done: raw.done ?? {},
      who: raw.who ?? BOY,
      up: { ...DEFAULT_UPGRADES(), ...(raw.up ?? {}) },
      paint: raw.paint ?? '#c81d25',
      assist: raw.assist === 'comfort' ? 'comfort' : 'sim',
      stats: { ...DEFAULT_STATS(), ...(raw.stats ?? {}) },
      achs: Array.isArray(raw.achs) ? raw.achs : [],
      feats: { ...(raw.feats ?? {}) }, flair: { flame: 0, glow: 0, ...(raw.flair ?? {}) },
      top: raw.top ?? 0,
      extra: Array.isArray(raw.extra) ? raw.extra : [], drill: raw.drill ?? 0, streak: raw.streak ?? 0,
    };
    this.nav = new Nav(w.grid, (x, z) => !!w.engine && rampAt(x, z, 0.3) !== null); this.patrol = new Patrol(w.people, w.levels, w.grid, this.nav, w.live); this.hunt = new Pursuit(w.live, w.people, w.levels, w.grid, w.traffic); this.landed = new Beacon(w.live); this.map = new CityMap(w.roofs); this.beacon = new Beacon(w.live); this.starts = MISSIONS.map(() => new Beacon(w.live)); this.things = new Things(w.live);
    this.weather = new Weather(w.live, w.roofs, (x, z) => w.people.ground(x, z, 0.4), this.noise, w.air);
    if (w.engine) {
      this.phys = new Physics(w.engine, w.grid, w.levels, w.people, w.traffic);
      this.toys = new Toys(w.live, this.phys, w.levels, w.people);
      this.wreck = new Wreck(w.live, this.phys, w.grid, w.levels, w.people, w.traffic, w.scene, this.noise, w.changed);
      this.sandbox = new Sandbox(w.live, this.phys, this.wreck.marks, this.noise);
      this.gadgets = new Gadgets(w.live, this.phys, this.wreck, this.sandbox, w.people, w.levels, this.wreck.marks, this.noise, w.roofs);
      this.chase = new ChaseFleet(w.live, this.phys, w.grid, w.people, w.traffic, this.wreck.marks, this.noise);
      this.chaos = new ChaosSystem(w.live, this.phys, this.wreck.marks, this.noise);
      this.hook = new GrappleSystem(w.live, this.phys, w.grid, w.roofs, this.wreck.marks, this.noise);
      this.events = new WorldEvents(w.live, this.phys, w.people, this.wreck.marks, this.noise);
      this.worldExt = new WorldExpansion(w.live, this.phys);
      w.grid.outerBlocked = (x, z) => this.worldExt!.isBlocked(x, z);
      this.fair = new Fair(w.live, this.sandbox, this.gadgets, this.wreck.marks, this.noise, (x, z) => this.phys!.floor(x, z), {
        pay: (n, text) => { this.saved.credit += n; this.save(); this.phone.tell(`${text}，学分 +${n}`); this.checkAchievements(); }, say: (t, s) => this.toast(t, s), title: (a, b) => this.title(a, b), select: id => { this.gadgets!.select(id); this.syncGadgetUI(); },
        face: (x, z) => { this.look = Math.atan2(this.pos.x - x, this.pos.z - z); this.tilt = -0.05; this.idleLook = 0; }, put: (x, z) => { const [a, b] = this.w.levels.nearestFree(x, 0, z, 0.3); this.pos.set(a, 0, b); this.floorY = 0; this.halt(); },
      });
      this.arena = new Arena(w.live, this.phys, this.wreck.marks, this.noise); this.arena.onBowl = n => this.bowled(n);
      this.wreck.onBreak = (kind, weight) => this.onVandal(kind, weight, true);
      this.sandbox.onBreak = (name, weight) => this.onVandal(name, weight, false);
      this.sandbox.onMore = pieces => { if (this.job?.steps[this.step]?.do === 'wreck') { this.missionProg += pieces; this.say(); } };
    }
    this.flight = new Flight(w.live, w.roofs, this.wreck?.marks ?? null, this.noise);
    this.flight.setPaint(this.saved.paint);
    this.jet = new FighterJet(w.live, w.roofs, this.wreck?.marks ?? null, this.noise, (x, z) => this.worldExt?.heightAt(x, z) ?? 0);
    this.jet.setPaint(this.saved.paint);
    this.race = new RaceLeague(w.live, w.traffic, w.people, this.wreck?.marks ?? null, this.noise);
    this.chopper = new PatrolChopper(w.live, this.phys);
    if (this.gadgets) {
      this.gadgets.extraBodies = () => [...this.chopper.getRoadblockBodies(), ...(this.chase?.getBodies() ?? []), ...(this.chaos?.getBodies() ?? [])];
      this.gadgets.onBlast = (x, y, z, r) => { this.chaos?.igniteNear(x, y, z, r, false); };
      this.gadgets.onHook = (mode, origin, dir) => {
        if (!this.hook) return { ok: false, note: '' };
        if (mode === 'zip') return this.hook.fireZip(origin, dir, this.flight.state.pos);
        const pool = [...(this.phys?.getLooseBodies() ?? []), ...(this.chase?.getBodies() ?? []), ...(this.sandbox?.getBodies() ?? []), ...this.chopper.getRoadblockBodies()];
        return this.hook.fireTether(origin, dir, pool);
      };
    }
    if (this.chaos) {
      this.chaos.extraBodies = () => [...this.chopper.getRoadblockBodies(), ...(this.chase?.getBodies() ?? []), ...(this.sandbox?.getBodies() ?? [])];
    }
    this.cinema = new Cinema(this.noise);
    this.festival = new Festival(w.live, this.wreck?.marks ?? null, this.noise);
    this.ghost = new Ghost(w.live, w.traffic);
    this.ui = this.build();
    this.studio = new TitanStudio({
      getHour: () => this.w.hour(),
      setHour: h => this.w.setTime(h),
      getVisuals: () => this.w.getVisuals?.() ?? { bloomStrength: 0.22, bloomThreshold: 3.2, contrast: 1.14, saturation: 1.12, vignette: 0.32, warmth: 0, exposure: 1 },
      setVisuals: v => this.w.setVisuals?.(v),
      applyPhysics: (p: StudioPhysicsParams) => this.applyStudioPhysics(p),
      onPresetToast: msg => this.toast(msg, 3.2),
    });
    this.ui.append(this.studio.root);
    this.phone = new CampusPhone({
      credit: () => this.saved.credit, score: () => this.score(), doneCount: () => this.doneCount(), upgrades: () => this.saved.up, stats: () => this.saved.stats, paint: () => this.saved.paint, stars: () => this.stars,
      clock: () => this.clockText(), where: () => this.where(),
      jobs: () => this.jobLines(), now: () => { if (!this.job) return null; this.say(); return { name: this.job.name, text: this.text.get('#g-task') ?? '' }; },
      track: id => { const m = MISSIONS.find(m => m.id === id); if (m && this.open(m)) this.guide(this.place(m.start), m.name, m); }, drop: () => { this.cancel(); this.lead(); },
      map: c => { this.map.big(c, this.pos.x, this.pos.z, this.yaw + Math.PI, this.way, this.blips()); return { at: p => this.map.at(p), spot: (x, y) => this.map.spot(x, y) }; },
      place: s => this.place(s), me: () => [this.pos.x, this.pos.z], away: p => Math.hypot(p[0] - this.pos.x, p[1] - this.pos.z), guide: (p, name) => this.guide(p, name), teleport: (s, name) => this.teleportTo(s, name),
      riding: () => this.ride?.body.kind ?? null, summon: (kind, cost) => this.summonCar(kind, cost), summonHeli: () => this.summonHeli(), summonJet: () => this.summonJet(), setPaint: hex => this.applyPaint(hex),
      preview: (c, kind, paint, yaw) => (this.stand ??= new Showroom(this.w.gl, this.w.live, this.w.traffic)).draw(c, kind, paint, yaw),
      buyUpgrade: (key, cost) => this.buyUpgrade(key, cost),
      assistMode: () => this.saved.assist,
      toggleAssist: () => {
        this.saved.assist = this.saved.assist === 'sim' ? 'comfort' : 'sim';
        this.save(); this.applyUpgrades(); this.noise.ping();
        this.toast(this.saved.assist === 'sim' ? '🏎️ 已切换至拟真赛道模式（强重心转移 + 后驱甩尾）' : '🛡️ 已切换至辅助舒适模式（强力 ABS + TCS）', 2.6);
      },
      openStudio: () => { this.setPhone(false); this.setStudio(!this.studio.open); },
      festivalOn: () => this.festival.active,
      toggleFestival: () => this.toggleFestival(),
      raceActive: () => this.race.active,
      startRace: id => this.launchRace(id),
      stopRace: () => { this.race.stop(); this.raceStatus = null; this.phys?.syncRivals([]); this.noise.ping(); this.toast('🏁 已退出当前 GT 赛事', 2.2); },
      startCampaign: () => this.launchCampaign(),
      onTabRender: root => this.motion.cascadePhoneCards(root),
      hour: () => this.w.hour(), setHour: h => this.w.setTime(h), season: () => this.w.getSeason(), setSeason: s => this.w.season(s), weathers: () => WEATHERS(this.w.getSeason() === 'winter'), weather: id => { if (id) this.setWeather(id as WeatherId); return this.weather.kind; },
      radio: n => n === undefined ? this.noise.radio : this.noise.setRadio(n), sound: on => { if (on !== undefined) { this.noise.on = on; this.w.sound(on); } return this.noise.on && this.w.sound(); },
      repair: () => { this.wreck?.tidy(); this.sandbox?.tidy(); this.chaos?.tidy(); this.gadgets?.clear(); this.noise.repair(); this.toast('🔧 巨型多米诺、七层巨塔、烟花油桶与校园设施已全部复原！', 2.8); },
      photo: () => { this.setPhone(false); this.setPhotoMode(true); }, apologize: () => this.apologizeClear(), close: () => this.closePhone(),
      met: () => ({ frogs: this.frogs, family: this.family }), album: this.album,
      feats: () => this.saved.feats, flair: () => this.saved.flair, setFlair: (part, i) => this.setFlair(part, i),
    });
    this.ui.append(this.phone.root);
    this.photo = new PhotoMode({
      camera: w.camera, focus: w.focus, roofs: w.roofs, noise: this.noise, capture: w.capture, hour: w.hour, setHour: w.setTime, weathers: () => WEATHERS(w.getSeason() === 'winter'), weather: id => { if (id) this.weather.set(id as WeatherId); return this.weather.kind; },
      sky: () => ({ ...this.weather.shows, fire: this.gadgets?.sky.glow ?? 0, kind: this.weather.kind, winter: w.getSeason() === 'winter', night: w.night() }), hero: () => this.hero, riding: () => !!this.ride, feet: () => this.ride ? this.pos : this.hero.pos, exit: () => this.setPhotoMode(false),
      taken: (c, tags, fresh) => { const at = this.where(); void this.album.add(c, at, { hour: w.hour(), weather: WEATHERS(w.getSeason() === 'winter').find(k => k.id === this.weather.kind)!.name, tags }); this.saved.stats.photos++; if (fresh.length) { this.saved.credit += fresh.length * 10; this.phone.tell(`摄影清单：拍到${fresh.join('、')}，学分 +${fresh.length * 10}`); this.noise.unlock(); } else this.phone.tell(`在${at}拍了一张照片`); this.save(); this.checkAchievements(); },
    });
    this.ui.append(this.photo.root);
    this.applyUpgrades();
    this.listen();
    for (const [kind, sx, sy, deg, color] of READY) this.park(kind, sx, sy, deg / 180 * Math.PI, color);
  }

  /* ---- vehicles standing ready ---- */
  private park(kind: 4 | 1 | 0 | 5 | 6, sx: number, sy: number, yaw: number, color: string) {
    const v = this.w.traffic.park(kind, wx(sx), wz(sy), yaw, color), r = new Ride(v, this.w.grid, this.w.levels, this.w.people, this.w.traffic), others = this.w.traffic.all.filter(o => o !== v);
    const minDist = kind === 6 ? 5.2 : isCar(kind) ? 3.2 : 0.8;
    for (let k = 0; k < 400; k++) { const a = k * 2.39996, d = Math.sqrt(k) * 0.4, x = wx(sx) + Math.cos(a) * d, z = wz(sy) + Math.sin(a) * d; if (!r.fits(x, z, yaw) || others.some(o => Math.hypot(o.pos.x - x, o.pos.z - z) < minDist)) continue; v.pos.set(x, Math.max(0.012, this.w.people.ground(x, z, 0.4)), z); break; }
    this.homes.push({ v, x: v.pos.x, z: v.pos.z, yaw });
  }
  private nearest(reach = 3.2): Vehicle | null {
    let best: Vehicle | null = null, bd = reach;
    const chaseSet = new Set(this.chase?.interceptors.map(ic => ic.v) ?? []);
    for (const v of this.w.traffic.all) {
      // Project GTA: allow hijacking ANY street car (even moving traffic cars!), excluding AI bikes/interceptors/own ride
      if (v.kind === 3 || v === this.ride?.body || chaseSet.has(v)) continue;
      if ((v.flags & 1) && !v.lane) continue;
      const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      const wide = isCar(v.kind) ? carSpec(v.kind).W / 2 : 0.3;
      const a = Math.max(0, Math.abs(dx * s + dz * c) - v.half), b = Math.max(0, Math.abs(dx * c - dz * s) - wide), d = Math.hypot(a, b);
      if (d < bd) { bd = d; best = v; }
    }
    return this.floorY < 2.2 ? best : null;
  }
  /** whatever stood by a starting ring and was ridden off is put back when the job is taken up again */
  private restock(m: Mission) { const [x, z] = this.place(m.start); for (const h of this.homes) if (!(h.v.flags & 1) && Math.hypot(h.x - x, h.z - z) < 16 && Math.hypot(h.v.pos.x - x, h.v.pos.z - z) > 16) { h.v.pos.set(h.x, Math.max(0.012, this.w.people.ground(h.x, h.z, 0.4)), h.z); h.v.yaw = h.yaw; h.v.v = 0; h.v.lie?.set(0, 0, 0, 0); h.v.hurt = undefined; h.v.astray = false; this.phys?.moved(h.v); } }
  private mount() {
    if (this.skyMode) return;
    this.hook?.cancelZip();
    this.surfCar = null;
    if (this.jet.nearJet(this.pos.x, this.hero.pos.y, this.pos.z)) {
      if (this.job?.sneak) { this.toast('开战斗机太显眼了，走着溜出去', 2.5); return; }
      this.jetFlying = true; this.skyMode = null; this.halt(); this.away = Math.max(this.away, 1); this.idleLook = 9;
      this.jet.syncMouseAim();
      this.jetCamQuat.copy(this.jet.state.quaternion);
      this.jetCamYaw = this.jet.state.instructor.yaw;
      this.jetCamPitch = this.jet.state.instructor.pitch;
      this.look = this.jet.state.yaw + Math.PI;
      this.noise.ping();
      this.toast('✈️ 「太和苍穹号」6-DOF 飞控已启动：<b>鼠标指哪飞哪</b> · <b>W/滚轮/Shift</b> 油门加力 · <b>H</b> 切键盘直控 · <b>Z</b> 减速板 · <b>V</b> 驾驶舱视角！', 6);
      return;
    }
    if (this.flight.nearChopper(this.pos.x, this.hero.pos.y, this.pos.z)) {
      if (this.job?.sneak) { this.toast('开直升机太显眼了，走着溜出去', 2.5); return; }
      this.flying = true; this.skyMode = null; this.halt(); this.away = Math.max(this.away, 1); this.idleLook = 9;
      this.look = this.flight.state.yaw + Math.PI;
      this.noise.ping();
      this.toast('🚁 「太和号」起飞：<b>空格</b> 爬升 · <b>C</b> 下降 · <b>Shift</b> 加力 · 高空 <b>F</b> 跳伞！', 5);
      return;
    }
    const v = this.nearest(); if (!v) return; if (this.job?.sneak) { this.toast('骑车太显眼了，走着溜出去', 2.5); return; }
    const hijacked = !!v.lane;
    if (hijacked) { this.w.traffic.knock(v); v.v = 0; }
    v.astray = false;
    this.ride = this.phys ? new Drive(v, this.w.grid, this.w.levels, this.w.people, this.w.traffic, this.phys) : new Ride(v, this.w.grid, this.w.levels, this.w.people, this.w.traffic);
    this.applyUpgrades();
    v.flags |= 1; this.rush = this.brake = false; this.away = Math.max(this.away, 1); this.idleLook = 9; this.tricks.reset(); this.watch.reset(); this.noise.ping(); this.route();
    if (hijacked) {
      this.shake = Math.max(this.shake, 0.28);
      this.addWanted(12, '🚨 当街拦车狂飙！巡逻拦截车已出动！', 2);
      this.events?.react('siren', this.pos.x, this.pos.z);
      this.toast(`🚗 <b>已当街接管${vehicleLabel(v.kind)}！</b> <b>J</b> 液压弹跳 · <b>Q/左键</b> 车载反制 · <b>F</b> 高速跳车！`, 4.5);
    } else {
      this.toast(this.fingers ? '摇杆前进 · 点<b>氮气</b>狂飙 · <b>发射</b>车载反制' : this.ride.car ? '<b>N</b> 氮气 · <b>J</b> 液压弹跳 · <b>Q/左键</b> 泡沫油膜/弹力雷/烟花（右键切换）· 高速按 <b>F</b> 翻滚跳车！' : '<b>W S</b> 加速 · <b>N</b> 氮气 · <b>F</b> 跳车', 4.8);
    }
  }
  private exitJet() {
    if (!this.jetFlying) return;
    const st = this.jet.state;
    const groundY = this.jet.floorAt(st.pos.x, st.pos.z);
    const alt = st.pos.y - groundY;
    this.jetFlying = false;
    this.noise.jetEngine(0, 0);
    if (alt >= 6.0) {
      // Supersonic Rocket Ejection Seat -> Wingsuit skydiving!
      this.pos.set(st.pos.x, st.pos.y + 4.5, st.pos.z);
      this.hero.pos.copy(this.pos);
      this.floorY = 0;
      this.skyMode = 'wingsuit';
      this.skyVel.copy(st.vel).multiplyScalar(0.35);
      this.skyVel.y = Math.max(12, this.skyVel.y + 12);
      this.yaw = st.yaw;
      this.shake = Math.max(this.shake, 0.6);
      this.wreck?.marks.puff(5, st.pos.x, st.pos.y + 2, st.pos.z, 22, 6.5, 0.35, 0.75);
      this.noise.chuteOpen();
      this.awardStunt('🪂 战机火箭弹射！', '高空弹射切入翼装滑翔', 20, false);
      this.toast('🪂 已火箭弹射！按 <b>空格</b> 切换降落伞 / 翼装滑翔！', 4);
    } else {
      const [x, z] = this.w.levels.nearestFree(st.pos.x + Math.cos(st.yaw) * 7.5, groundY, st.pos.z - Math.sin(st.yaw) * 7.5, 0.35);
      const y = Math.max(groundY, this.w.levels.ground(x, z, groundY));
      this.pos.set(x, y, z); this.hero.pos.set(x, y, z); this.floorY = y; this.halt();
      this.toast('✈️ 已离开「太和苍穹号」战斗机', 2);
    }
  }
  private exitChopper() {
    if (!this.flying) return;
    const st = this.flight.state;
    const groundY = this.flight.floorAt(st.pos.x, st.pos.z);
    const alt = st.pos.y - groundY;
    this.flying = false;
    this.noise.rotor(0);
    if (alt >= 5.0) {
      // High-altitude bailout -> skydiving!
      this.pos.set(st.pos.x + Math.cos(st.yaw) * 2.2, st.pos.y - 0.6, st.pos.z - Math.sin(st.yaw) * 2.2);
      this.hero.pos.copy(this.pos);
      this.floorY = 0;
      this.skyMode = 'freefall';
      this.skyVel.copy(st.vel).multiplyScalar(0.6);
      this.skyVel.y = Math.min(-2, this.skyVel.y);
      this.yaw = st.yaw;
      this.noise.chuteOpen();
      this.toast('🪂 高空跳伞！按 <b>空格</b> 切换翼装滑翔 / 开降落伞！', 4.5);
    } else {
      const [x, z] = this.w.levels.nearestFree(st.pos.x + Math.cos(st.yaw) * 3.0, groundY, st.pos.z - Math.sin(st.yaw) * 3.0, 0.35);
      const y = Math.max(groundY, this.w.levels.ground(x, z, groundY));
      this.pos.set(x, y, z); this.hero.pos.set(x, y, z); this.floorY = y; this.halt();
      this.toast('🚁 已离开直升机', 1.8);
    }
  }
  private dismount(force = false) {
    if (this.jetFlying) { this.exitJet(); return true; }
    if (this.flying) { this.exitChopper(); return true; }
    const r = this.ride; if (!r) return false;
    const b = r.body, L = this.w.levels, s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    const fastBail = !force && Math.abs(r.v) > 3.2;
    for (const [a, f] of [[r.wide + 0.65, 0], [-r.wide - 0.65, 0], [r.wide + 1.0, -1], [-r.wide - 1.0, -1], [0, -r.half - 0.75], [0, r.half + 0.75]]) {
      const x = b.pos.x + c * a + s * f, z = b.pos.z - s * a + c * f;
      const y = L.ground(x, z, Math.max(0, b.pos.y));
      if (!L.free(x, y, z, 0.24)) continue;
      this.pos.set(x, y, z); this.floorY = y;
      this.leaveRide(r, fastBail);
      if (fastBail) {
        // GTA High-Speed Tactical Bailout: tuck-and-roll sideways while driverless car rockets forward!
        const rollDir = Math.sign(a) || 1;
        this.vx = c * rollDir * 5.2 + s * Math.min(8, r.v * 0.35);
        this.vz = -s * rollDir * 5.2 + c * Math.min(8, r.v * 0.35);
        this.slideT = 0.72;
        this.hitStopT = 0.14;
        this.shake = Math.max(this.shake, 0.45);
        this.wreck?.marks.puff(1, x, y + 0.3, z, 14, 3.8, 0.45, 0.85);
        this.noise.bump(5);
        this.awardStunt('💥 高速跳车翻滚！', '无人汽车导弹继续狂飙！', 25, false);
      }
      return true;
    }
    this.toast('两侧太窄，换个位置跳车', 1.8); return false;
  }
  private leaveRide(r: Ride, keepVel = false) {
    if (!keepVel) { r.v = r.body.v = r.body.brake = 0; }
    r.body.flags &= ~1;
    r.end(keepVel);
    this.hero.tip = undefined;
    this.halt();
    this.ride = null;
    this.rush = this.brake = false;
    this.yaw = r.body.yaw;
    this.noise.drive(null, 0, 0);
    this.noise.nitro(false);
    this.setRush('0');
    if (this.on) this.route();
  }

  /** standing still, both feet on the ground */
  private halt() { this.vx = this.vz = this.vy = this.speed = this.dip = this.hop = this.rub = 0; this.air = false; }

  /* ---- starting and stopping ---- */
  start(at: Spot = [58, 335.5], who = this.saved.who) {
    this.saved.who = who; this.save(); this.on = true; this.paused = false; this.flying = false; this.jetFlying = false; this.skyMode = null;
    this.setPhotoMode(false); this.setPhone(false); this.setSlowMo(false, true); this.cinema.clear(); this.race.stop(); this.raceStatus = null;
    this.bustedT = 0; this.slideT = 0; this.boostPadCd = 0; this.surfCar = null; this.eventBanner = '';
    document.body.classList.remove('busted'); this.$('#g-busted')?.classList.remove('on');
    this.focus = 1; this.combo = 0; this.comboT = 0; this.hitStopT = 0; this.timeScale = 1; this.calm(); if (PHONE) this.touching(); document.body.classList.add('playing'); this.ui.hidden = false; this.noise.start();
    if (!this.hero || this.hero.body !== who) this.hero = this.w.people.make(who, { pose: 'idle', clip: 'idle', size: SIZE, glasses: false, tint: 0.5 }, 77); this.w.people.hero = this.hero;
    const [x, z] = this.w.levels.nearestFree(wx(at[0]), 0, wz(at[1]), 0.3); this.pos.set(x, 0, z); this.floorY = 0; this.halt();
    this.clearWanted(); this.pardon = 0; this.applyUpgrades();
    this.phys?.settle(x, z); this.phys?.tidy(); this.toys?.show(true); this.wreck?.tidy(); this.wreck?.show(true); this.sandbox?.tidy(); this.sandbox?.show(true); this.arena?.tidy(); this.arena?.show(true); this.gadgets?.clear(); this.gadgets?.show(true); this.fair?.show(true);
    this.chase?.show(true); this.chaos?.tidy(); this.chaos?.show(true); this.hook?.show(true); this.events?.show(true); this.worldExt?.show(true);
    this.flight.resetPad(); this.flight.show(true);
    this.jet.resetRunway(); this.jet.show(true);
    this.yaw = -Math.PI / 2; this.look = Math.PI / 2; this.tilt = -0.10; this.idleLook = 0; this.head.set(0, 0, 0); this.marks(); this.syncGadgetUI(); this.steer(0.001); this.lead(8);
    this.motion.setCredit(this.$('#g-credit'), this.saved.credit);
    this.setStudio(false);
    this.title('太和自由城 · 4.4km 环城高速 & 战机基地', '9.6km 环城超跑高速 · 1.6km 航空跑道 · 超音速隐身战斗机！');
    this.bigT = 3.6;
    this.toast('✈️ 按 <b>B</b> 一键直飞「太和苍穹号」隐身战斗机，或驾车冲上 9.6km 环城高速飙车！', 6);
  }
  stop() {
    this.weather.stop();
    if (this.ride) this.leaveRide(this.ride);
    this.flying = false; this.jetFlying = false; this.skyMode = null; this.race.stop(); this.raceStatus = null; this.phys?.syncRivals([]); this.cinema.clear(); this.festival.setActive(false); this.chopper.clearRoadblocks();
    this.chase?.show(false); this.chaos?.show(false); this.hook?.show(false); this.events?.show(false); this.worldExt?.show(false);
    this.bustedT = 0; this.surfCar = null; document.body.classList.remove('busted'); this.$('#g-busted')?.classList.remove('on');
    this.setPhotoMode(false); this.setPhone(false); this.setStudio(false); this.setSlowMo(false, true); this.timeScale = 1; this.cancel(); this.clearWanted(); this.asked = null; this.$('#g-held').hidden = true; this.landed.off(); this.pellet = null; this.on = false;
    this.toys?.show(false); this.wreck?.tidy(); this.wreck?.show(false); this.sandbox?.tidy(); this.sandbox?.show(false); this.arena?.show(false); this.gadgets?.clear(); this.gadgets?.show(false); this.fair?.show(false); this.flight.show(false); this.jet.show(false);
    this.w.people.hero = null; this.w.people.keep.r = 0; this.beacon.off(); this.starts.forEach(b => b.off()); this.showMap(false); this.menu(false); this.setWheel(false);
    this.ui.hidden = true; document.body.classList.remove('playing', 'slowmo', 'cinema'); this.noise.stop(); if (document.pointerLockElement) document.exitPointerLock();
  }
  private save() { this.saved.top = this.score(); try { localStorage.setItem(KEY, JSON.stringify(this.saved)); } catch { /* private window */ } }

  /* ---- Campus Phone, TITAN PRO Studio & Progression ---- */
  private setStudio(on: boolean) {
    this.studio.show(on);
    if (on && document.pointerLockElement) { this.locked = false; document.exitPointerLock(); }
  }
  private applyStudioPhysics(p: StudioPhysicsParams) {
    this.phys?.setGravity(p.gravity);
    if (this.ride instanceof Drive) {
      this.ride.gripScale = p.gripScale;
      this.ride.downforceScale = p.downforceScale;
    }
  }
  private doneCount() { return Object.keys(this.saved.done).length; }
  private score() { return scoreOf(this.saved.credit, this.doneCount(), this.saved.up, this.saved.top); }
  private rank() { return rankFor(this.saved.credit, this.doneCount(), this.saved.up, this.saved.top); }
  private clockText() { const m = Math.round(this.w.hour() * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  private jobLines(): JobLine[] {
    // the one under way is a copy with its own steps (made)
    return MISSIONS.map(q => { const on = this.job?.id === q.id, m = on ? this.job! : q, at = this.place(m.start), best = this.saved.done[m.id];
      return { id: m.id, name: m.name, brief: m.brief, credit: m.credit, limit: m.limit, medals: m.medals, steps: !m.steps.length ? ['接下来才知道去哪里，每次都不一样'] : m.steps.map(s => s.do === 'fact' ? `读一读${s.title}的来历` : s.say), state: on ? 'on' : best !== undefined ? 'done' : this.open(m) ? 'open' : 'shut', best: best ?? 0, first: MISSIONS.find(q => q.id === m.needs)?.name, away: Math.hypot(at[0] - this.pos.x, at[1] - this.pos.z), at, spot: m.start }; });
  }
  /** the yellow line leads there */
  private guide(to: XZ, name: string, m: Mission | null = null) { if (this.job) return; this.next = m; this.pin = to; this.closePhone(); this.route(); this.toast(this.way.length > 1 ? `黄线已指向 <b>${name}</b>` : `这里找不到去 <b>${name}</b> 的路，换个地方试试`, 3); }
  /** back into the game, and the mouse looks round again if it did before */
  private closePhone() { this.setPhone(false); if (this.relock) { this.relock = false; void (this.w.dom.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } }
  private applyUpgrades() {
    if (this.ride) {
      this.ride.tuning = { turbo: this.saved.up.turbo, tires: this.saved.up.tires, drift: this.saved.up.drift, air: this.saved.up.air };
      this.ride.assistMode = this.saved.assist;
      if (this.ride instanceof Drive && this.studio) {
        this.ride.gripScale = this.studio.physics.gripScale;
        this.ride.downforceScale = this.studio.physics.downforceScale;
      }
    }
    if (this.wreck) this.wreck.flame = FLAMES[this.saved.flair.flame]?.hue ?? -1;
    if (this.gadgets) { this.gadgets.cannonLv = this.saved.up.cannon; this.gadgets.padLv = this.saved.up.pad; }
  }
  private checkAchievements() {
    let newly = false;
    for (const a of ACHIEVEMENTS) {
      if (this.saved.achs.includes(a.id)) continue;
      if (earned(a, this.saved.stats, this.saved.up)) {
        this.saved.achs.push(a.id);
        this.saved.credit += 25;
        newly = true;
        this.noise.unlock();
        celebrateAchievement();
        this.toast(`🏆 获得徽章：<b>${a.name}</b>（奖励 +25 学分）`, 4.5); this.phone.tell(`获得徽章“${a.name}”，学分 +25`);
      }
    }
    if (newly) this.save();
  }
  private setPhone(on: boolean) {
    if (on === this.phone.open) return;
    if (on && (!this.on || this.photoMode || this.cinema.active || this.asked)) return;
    if (on) { this.menu(false); this.showMap(false); this.setWheel(false); this.calm(); this.relock = !!document.pointerLockElement; if (this.relock) { this.locked = false; document.exitPointerLock(); } }
    this.phone.show(on);
    if (on) this.motion.openPhone(this.phone.root);
    this.syncGadgetUI();
  }
  private setSlowMo(on: boolean, silent = false) {
    if (on && this.focus < 0.12) on = false;
    if (on === this.slowMoOn) return;
    this.slowMoOn = on;
    document.body.classList.toggle('slowmo', on);
    if (!silent) this.noise.slowMo(on);
  }
  private summonHeli() {
    if (this.flying) { this.toast('你已经在驾驶「太和号」直升机了！', 2); return; }
    if (this.jetFlying) { this.jetFlying = false; this.noise.jetEngine(0, 0); }
    if (this.ride && !this.dismount(true)) return;
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
    const hx = this.pos.x + sx * 9.5, hz = this.pos.z + cz * 9.5;
    this.flight.summon(hx, hz, this.yaw);
    this.noise.repair();
    this.wreck?.marks.puff(2, hx, this.flight.state.pos.y + 1.2, hz, 22, 5.5, 0.04, 0.7);
    this.closePhone();
    this.toast('🚁 「太和号」涡轴直升机已空降至前方空地（靠近按 <b>F</b> 登机起飞！）', 4);
  }
  private summonJet() {
    if (this.job?.sneak) { this.toast('开战斗机太显眼了，走着溜出去', 2.5); return; }
    if (this.flying) { this.flying = false; this.noise.rotor(0); }
    if (this.ride) this.leaveRide(this.ride);
    this.skyMode = null;
    this.jet.resetRunway();
    const st = this.jet.state;
    this.jetFlying = true;
    this.jetCamQuat.copy(st.quaternion);
    this.jetCamYaw = st.instructor.yaw;
    this.jetCamPitch = st.instructor.pitch;
    this.pos.copy(st.pos); this.floorY = st.pos.y; this.yaw = st.yaw;
    this.look = st.yaw + Math.PI; this.tilt = -0.07; this.away = Math.max(this.away, 1); this.idleLook = 9;
    this.head.set(0, 0, 0);
    this.phys?.settle(st.pos.x, st.pos.z);
    this.noise.repair();
    this.closePhone();
    this.title('✈️ 「太和苍穹号」TH-20 跑道就绪！', 'OpenSkyFlight 240Hz 6-DOF 拟真飞控 · 鼠标指哪飞哪 · W/Shift 推满加力拉杆升空！');
    this.toast('✈️ <b>鼠标</b>瞄准引导（<b>H</b> 切 6-DOF 直控）· <b>W/滚轮/Shift</b> 加力 · <b>Z</b> 减速板 · <b>G</b> 起落架 · <b>V</b> 驾驶舱', 6);
  }
  /** ahead of the player, a place where a vehicle of that kind fits: clear of walls, of other vehicles, of people and of himself */
  private standing(kind: Vehicle['kind'], spare?: Vehicle): XZ | null {
    const probe = new Ride(spare ?? { kind, pos: new THREE.Vector3(), yaw: 0 } as Vehicle, this.w.grid, this.w.levels, this.w.people, this.w.traffic), yaw = this.yaw, s = Math.sin(yaw), c = Math.cos(yaw), { x: px, z: pz } = this.pos;
    const size = (v: Vehicle) => [v.half, isCar(v.kind) ? carSpec(v.kind).W / 2 : 0.35], near = this.w.traffic.all.filter(v => v !== spare && Math.hypot(v.pos.x - px, v.pos.z - pz) < 34), folk = [...this.w.people.list, ...this.w.people.guests].filter(q => q !== this.hero && Math.hypot(q.pos.x - px, q.pos.z - pz) < 30);
    /** two boxes keep apart along one of their four sides */
    const apart = (x: number, z: number, v: Vehicle) => { const [h, w] = size(v), S = Math.sin(v.yaw), C = Math.cos(v.yaw), dx = v.pos.x - x, dz = v.pos.z - z, p = Math.abs(s * S + c * C), q = Math.abs(s * C - c * S), gap = 0.5;
      return Math.abs(dx * s + dz * c) > probe.half + h * p + w * q + gap || Math.abs(dx * c - dz * s) > probe.wide + h * q + w * p + gap || Math.abs(dx * S + dz * C) > h + probe.half * p + probe.wide * q + gap || Math.abs(dx * C - dz * S) > w + probe.half * q + probe.wide * p + gap; };
    const clear = (x: number, z: number, X: number, Z: number, room: number) => { const dx = X - x, dz = Z - z; return Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - probe.half), Math.max(0, Math.abs(dx * c - dz * s) - probe.wide)) > room; };
    for (let k = 0; k < 420; k++) {
      const a = k * 2.39996, d = Math.sqrt(k) * 0.55, on = probe.half + 2.2, x = px + s * on + Math.cos(a) * d, z = pz + c * on + Math.sin(a) * d;
      if (clear(x, z, px, pz, 1) && near.every(v => apart(x, z, v)) && folk.every(q => clear(x, z, q.pos.x, q.pos.z, 0.6)) && probe.fits(x, z, yaw)) return [x, z];
    }
    return null;
  }
  private summonCar(kind: 5 | 6 | 1 | 0 | 4, cost: number) {
    if (this.saved.credit < cost) { this.toast('学分不足，多做任务或特技赚学分吧', 2.5); return; }
    if (this.flying) this.exitChopper();
    if (this.jetFlying) this.exitJet();
    // one of the kind that stands unused comes along, else there is a new one; nothing is touched before a free place is found and he is out of the old one
    const spare = this.w.traffic.all.find(v => !(v.flags & 1) && !v.lane && v.kind === kind), at = this.standing(kind, spare);
    if (!at) { this.toast('附近空间太窄，走到宽一点的路上再叫车', 2.6); return; }
    if (this.ride && !this.dismount(true)) return;
    const yaw = this.yaw, v = spare ?? this.w.traffic.park(kind, at[0], at[1], yaw, this.saved.paint), c = new THREE.Color(this.saved.paint).convertLinearToSRGB();
    v.pos.set(at[0], Math.max(0.012, this.w.people.ground(at[0], at[1], 0.4)), at[1]); v.yaw = yaw; v.v = 0; v.lie?.set(0, 0, 0, 0); v.hurt = undefined; v.astray = false;
    v.paint.set(c.r, c.g, c.b, v.kind === 5 ? 0.72 : 0.28); this.phys?.moved(v);
    if (cost > 0) { this.saved.credit -= cost; this.save(); }
    this.noise.repair();
    this.wreck?.marks.puff(2, v.pos.x, v.pos.y + 1, v.pos.z, 18, 3.8, 0.025, 0.55);
    this.closePhone();
    this.toast(`<b>${vehicleLabel(kind)}</b>已停在前方（走近按 F 上车）`, 3.2);
  }
  private applyPaint(hex: string) {
    this.saved.paint = hex; this.save();
    this.flight.setPaint(hex);
    this.jet.setPaint(hex);
    if (this.ride) {
      const c = new THREE.Color(hex).convertLinearToSRGB();
      this.ride.body.paint.set(c.r, c.g, c.b, this.ride.body.kind === 5 ? 0.72 : 0.28);
      this.wreck?.marks.puff(2, this.pos.x, this.pos.y + 1, this.pos.z, 12, 3, 0.02, 0.4);
    }
    this.noise.ping();
    this.toast(this.ride ? '🎨 新车漆已喷上并同步至战机与直升机！' : '🎨 已选好专属涂装，车库/直升机/战斗机同步生效', 2);
  }
  private buyUpgrade(key: keyof Upgrades, cost: number) {
    if (this.saved.up[key] >= 2 || this.saved.credit < cost) return;
    this.saved.credit -= cost;
    this.saved.up[key]++;
    this.save();
    this.applyUpgrades();
    this.noise.unlock();
    this.checkAchievements();
    const name = UPGRADE_SPECS.find(u => u.key === key)!.name; this.phone.tell(`${name}升到 ${this.saved.up[key]} 级`); this.toast(`${name}已升到 ${this.saved.up[key]} 级`, 3);
  }
  private teleportTo(spot: Spot, name: string, after?: () => void, force = false) {
    if (!force && (this.stars || this.job?.sneak || this.job?.limit || this.job?.medals)) { this.toast(this.stars ? '保安正在找你，甩掉他们才能传送' : '这件任务要靠自己跑，做完或放弃后才能传送', 3); return; }
    const [tx, tz] = this.w.levels.nearestFree(wx(spot[0]), 0, wz(spot[1]), 0.35);
    const ty = this.w.levels.ground(tx, tz, 3);
    const from = this.pos.clone();
    this.closePhone();
    this.cinema.cloudZoom(from, new THREE.Vector3(tx, ty, tz), () => {
      if (this.flying) { this.flying = false; this.noise.rotor(0); }
      if (this.jetFlying) { this.jetFlying = false; this.noise.jetEngine(0, 0); }
      this.skyMode = null;
      if (this.ride) this.leaveRide(this.ride);
      this.pos.set(tx, ty, tz); this.hero.pos.set(tx, ty, tz); this.floorY = ty; this.halt(); this.head.set(0, 0, 0);
      this.phys?.settle(tx, tz);
      this.route();
    }, () => {
      this.noise.ping();
      this.toast(`☁️ 已高空俯冲抵达 <b>${name}</b>`, 2.6);
      after?.();
    });
  }
  private launchRace(id: RaceId) {
    this.closePhone();
    if (this.flying) { this.flying = false; this.noise.rotor(0); }
    this.skyMode = null;
    if (this.ride) this.leaveRide(this.ride);
    this.clearWanted();
    const spec = RACES.find(r => r.id === id) ?? RACES[0];
    if (spec.night) this.w.setTime(21.2);
    if (spec.storm) this.weather.set('storm');
    const startGrid = this.race.start(id);
    const from = this.pos.clone();
    this.cinema.cloudZoom(from, new THREE.Vector3(startGrid.x, 0.4, startGrid.z), () => {
      const car = this.w.traffic.all.find(v => !(v.flags & 1) && !v.lane && v.kind === 5)
        ?? this.w.traffic.park(5, startGrid.x, startGrid.z, startGrid.yaw, this.saved.paint);
      car.pos.set(startGrid.x, Math.max(0.02, this.w.people.ground(startGrid.x, startGrid.z, 0.4)), startGrid.z);
      car.yaw = startGrid.yaw; car.v = 0; car.lie?.set(0, 0, 0, 0); car.hurt = undefined;
      const c = new THREE.Color(this.saved.paint).convertLinearToSRGB();
      car.paint.set(c.r, c.g, c.b, 0.76);
      if (spec.night) car.flags |= 4;
      this.phys?.moved(car);
      this.pos.copy(car.pos); this.floorY = 0; this.yaw = startGrid.yaw; this.look = startGrid.yaw + Math.PI;
      this.ride = this.phys ? new Drive(car, this.w.grid, this.w.levels, this.w.people, this.w.traffic, this.phys) : new Ride(car, this.w.grid, this.w.levels, this.w.people, this.w.traffic);
      this.applyUpgrades();
      car.flags |= 1;
      this.phys?.settle(car.pos.x, car.pos.z);
    }, () => {
      this.title(spec.name, `${spec.desc} · 贴近前车可触发尾流加速！`);
    });
  }
  private launchCampaign() {
    this.closePhone();
    this.clearWanted();
    const chapters = ['camp1', 'camp2', 'camp3', 'camp4'];
    const nextId = chapters.find(id => !(id in this.saved.done)) ?? 'camp1';
    const m = MISSIONS.find(q => q.id === nextId)!;
    // Allow launching chapter directly from TITAN terminal
    this.teleportTo(m.start, m.name, () => this.begin(m), true);
  }
  private toggleFestival() {
    const next = !this.festival.active;
    this.festival.setActive(next);
    if (next) {
      if (this.w.hour() > 6.5 && this.w.hour() < 18.5) this.w.setTime(20.6);
      this.noise.unlock();
      this.toast('🎆 状元湖 300 架无人机夜空盛典已开启！抬头仰望湖面上空！', 4.5);
    } else {
      this.toast('无人机编队已安全返航', 2.4);
    }
  }
  private showDispatch(msg: string) {
    const el = this.$('#g-dispatch');
    el.textContent = `📡 校园安保调度：${msg}`;
    el.classList.add('on');
    this.dispatchT = 4.6;
  }
  private apologizeClear() {
    if (this.stars <= 0 || this.saved.credit < 20) return; if (this.hunt.kept) { this.toast('演练中不能认错，靠自己甩掉他们', 3); return; }
    this.saved.credit -= 20; this.save();
    this.clearWanted();
    this.noise.pass();
    this.toast('🙏 保安接受了你的道歉，通缉与路障已全部解除', 3); this.phone.tell('向保安认错，学分 −20');
  }

  /* ---- jobs ---- */
  private open(m: Mission) { return !m.needs || m.needs in this.saved.done; }
  private place(s: Spot): XZ { const k = s.join(); let p = this.free.get(k); if (!p) this.free.set(k, p = this.w.levels.nearestFree(wx(s[0]), this.w.levels.ground(wx(s[0]), wz(s[1]), 3), wz(s[1]), 0.3)); return p; }
  private marks() { MISSIONS.forEach((m, i) => { const [x, z] = this.place(m.start); if (this.job || !this.open(m)) this.starts[i].off(); else this.starts[i].at(x, this.w.people.ground(x, z), z, 1.3, 1.7, m.id in this.saved.done ? '#8fd3ff' : '#ffcf3f'); }); }
  private near(): Mission | null { if (this.job) return null; for (const m of MISSIONS) if (this.open(m)) { const [x, z] = this.place(m.start); if (Math.hypot(x - this.pos.x, z - this.pos.z) < 1.8 && this.floorY < 1) return m; } return null; }
  /** the yellow line leads to the nearest job not done yet, unless it is nearer than that */
  private lead(least = 0) {
    this.next = null; if (this.job) return; let bd = 1e9; for (const m of MISSIONS) if (this.open(m) && !(m.id in this.saved.done)) { const [x, z] = this.place(m.start), d = Math.hypot(x - this.pos.x, z - this.pos.z); if (d < bd) { bd = d; this.next = m; } }
    if (this.next && bd < least) this.next = null; this.pin = this.next ? this.place(this.next.start) : null; this.route();
  }
  /** not done in time, or caught */
  private failed(a: string, b: string) { const m = this.job; if (m) this.phone.tell(`“${m.name}”没完成：${a}`); this.from = m?.sneak && this.step ? { step: this.step, time: this.time } : null; if (m?.made) { this.saved.streak = 0; this.save(); } this.title(a, b); this.cancel(); this.again = m; this.againT = 20; }
  private retry() { const m = this.again; if (!m || this.job) return; if (this.ride) this.leaveRide(this.ride); const from = this.from, last = from && m.steps[from.step - 1], [x, z] = this.place(last && last.do === 'go' ? last.to : m.start), y = this.w.levels.ground(x, z, 3); this.pos.set(x, y, z); this.floorY = y; this.halt(); this.head.set(0, 0, 0); this.begin(m, from?.step ?? 0); if (from && this.job) this.time = Math.min(from.time, (m.limit ?? 1e9) - 60); }
  /** the rooms are there now: places in them are looked up again among the real furniture */
  opened() { const s = this.job?.steps[this.step]; if (s?.do === 'room') this.aim(this.step); if (this.on) this.toast('教室都布置好了，可以进楼了', 3); }
  private wait(): string { return `教室还在布置（${Math.floor((this.w.enter.coming() ?? 1) * 100)}%），稍等一下再进`; }
  /** the job as it goes this time: some are different every time */
  private made(m: Mission): Mission {
    if (m.made) return m;
    if (m.id === 'errand') return errand(m, this.saved.streak, stops => { let d = 0; for (let i = 1; i < stops.length; i++) { const w = this.nav.route(...this.place(stops[i - 1]), ...this.place(stops[i])); for (let k = 1; k < w.length; k++) d += Math.hypot(w[k][0] - w[k - 1][0], w[k][1] - w[k - 1][1]); } return d; });
    if (m.id === 'drill') { const n = this.drillLevel(); return { ...m, name: `安保演练 第 ${n} 关`, brief: `你扮演闯校园的人，${['两名保安', '三名保安', '三名保安和一名骑车的', '四名保安和一名骑车的', '五名保安和两名骑车的'][n - 1]}来找你。甩开视线，躲到星星全灭，不能出校门。`, credit: 20 + n * 15 }; }
    const v = m.vary && m.id in this.saved.done ? [m as { brief: string; steps: Step[] }, ...m.vary] : null; return v ? { ...m, ...v[Math.floor(Math.random() * v.length)], vary: undefined } : m;
  }
  private drillLevel() { return Math.min(5, this.saved.drill + 1); }
  begin(from: Mission, step = 0) {
    if (from.limit && this.w.enter.coming() !== null && from.steps.some(s => s.do === 'room')) { this.toast(`这件事要赶时间，而${this.wait()}`, 3); return; }
    if (this.stars && !from.campaign) { this.toast('保安还在找你，先甩掉他们再接任务', 3); return; }
    if (from.campaign) this.clearWanted();
    const m = this.made(from); this.slips = { stars: 0, knocks: 0, knockAt: -9 }; this.pellets = 3; this.lastRaceWin = null;
    if (m.id === 'wreck' || m.id === 'camp3') { this.sandbox?.tidy(); this.wreck?.tidy(); }
    if (m.id === 'camp3') { this.selectGadget('gravity'); }
    if (m.id === 'camp4') { this.flight.resetPad(); }
    this.job = m; this.time = 0; if (m.medals && m.steps.some(s => s.do === 'ride')) this.ghost.begin(m.id); else this.ghost.stop(); this.running = !!(m.limit || m.medals || m.bonus?.kind === 'quick'); this.pin = this.next = this.again = null; this.ready = [this.pos.x, this.pos.z]; this.restock(m); this.marks(); this.title(m.name, m.brief + (m.bonus ? `　附加目标：${m.bonus.text}` : '')); this.noise.ping(); if (m.sneak) { this.clearWanted(); this.patrol.begin([this.pos.x, this.pos.z], this.plan(m)); this.noise.bell(); if (step) this.patrol.spots = 1; } this.aim(step);
  }
  /** the way through all the places of a job, one point every few metres */
  private plan(m: Mission): XZ[] { const out: XZ[] = []; let [x, z] = this.place(m.start); for (const s of m.steps) if (s.do === 'go') { const [u, v] = this.place(s.to); out.push(...this.nav.route(x, z, u, v).filter((_, i) => i % 5 === 0)); x = u; z = v; } return out; }
  /** the extra of the job: is it still to be had */
  private kept(m: Mission): boolean { const b = m.bonus; if (!b) return false; return b.kind === 'calm' ? !this.slips.stars : b.kind === 'ghost' ? !this.patrol.spots : b.kind === 'gentle' ? this.slips.knocks <= b.most : this.time <= b.sec; }
  private matchRide(what: 'bike' | 'car' | 'sport' | 'bus' | 'any', kind: number) {
    if (what === 'any') return true;
    if (what === 'sport') return kind === 5;
    if (what === 'bus') return kind === 6;
    if (what === 'car') return isCar(kind);
    return !isCar(kind);
  }
  private aim(i: number) {
    this.step = i; this.missionProg = 0; this.things.clear(); this.left = []; this.goal = null; this.inner = null; this.beacon.off(); const s = this.job!.steps[i]; if (!s) return this.finish();
    if (s.do === 'fact') { this.fact(s.title, s.text); return this.aim(i + 1); }
    if (s.do === 'alarm') { this.wanted(s.stars, s.say); return this.aim(i + 1); }
    if (s.do === 'go') { const [x, z] = this.place(s.to), y = this.w.levels.ground(x, z, 3); this.goal = { x, z, y, r: s.r ?? 1.5 }; const race = !!this.job!.medals; this.beacon.at(x, Math.max(y, this.w.people.ground(x, z)), z, this.goal.r, race ? 5 : 2.4); }
    if (s.do === 'ride') { let bd = 1e9; for (const v of this.w.traffic.all) if (!(v.flags & 1) && v.kind !== 3 && this.matchRide(s.what, v.kind)) { const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z); if (d < bd) { bd = d; this.goal = { x: v.pos.x, z: v.pos.z, y: 0, r: 1.3 }; } } if (this.goal) this.beacon.at(this.goal.x, this.w.people.ground(this.goal.x, this.goal.z), this.goal.z, 1.3, 2); }
    if (s.do === 'room') { const c = this.w.enter.find(s.id, s.kind, s.f); if (c) { const p = new THREE.Vector3(c.L - 1.0, 0, -c.D + 1.0).applyMatrix4(c.m), [x, z] = this.w.levels.nearestFree(p.x, c.y, p.z, 0.26); this.goal = { x, z, y: c.y, r: 1.0 }; this.inner = new Indoors(this.w.levels, this.goal); this.beacon.at(x, c.y, z, 1.0, 1.9); } }
    if (s.do === 'collect') for (const at of s.at) { const [x, z] = this.place(at), y = Math.max(this.w.levels.ground(x, z, 3), this.w.people.ground(x, z)); this.left.push({ x, z, mesh: this.things.put(x, y, z) }); }
    if (s.do === 'stunt') { const x = wx(352.4), z = wz(96); this.goal = { x, z: wz(103), y: 0, r: 0 }; /* the line leads to the foot of it */ this.beacon.at(x, this.w.people.ground(x, z), z, 4.5, 4.5, '#ff8a2a'); }
    if (s.do === 'wreck') { const x = wx(this.job?.id === 'camp3' ? -28 : YARD[0]), z = wz(this.job?.id === 'camp3' ? 340 : YARD[1]); this.goal = { x, z, y: 0, r: 0 }; this.beacon.at(x, this.w.people.ground(x, z), z, 6, 4.5, '#ff6b35'); }
    if (s.do === 'race') { this.launchRace(s.id); }
    if (s.do === 'evade') {
      this.w.setTime(21.4); this.weather.set('storm');
      this.wanted(s.stars, '雷暴天网行动启动！冲破路障、摆脱巡逻直升机探照灯！');
    }
    if (s.do === 'flyring') {
      const p = this.flight.state.pos;
      this.beacon.at(p.x, p.y, p.z, 5.5, 5, '#38bdf8');
    }
    this.route(); this.say();
  }
  private say() {
    const s = this.job?.steps[this.step], t = this.target(), up = this.inner && this.goal ? this.goal.y - this.floorY : 0, stairs = Math.abs(up) > 1.6 && this.indoors(), d = t && !stairs ? Math.hypot(t[0] - this.pos.x, t[1] - this.pos.z) : 0, far = d > 6 ? `　<small>${Math.round(d)} 米</small>` : ''; if (!this.job) { this.put('#g-task', this.next ? `下一件：${this.next.name}${far}` : ''); return; }
    const body = !s || s.do === 'fact' ? ''
      : stairs && s.do === 'room' ? `${s.say}　<b>沿黄线${up > 0 ? '上' : '下'}楼</b>`
      : s.do === 'collect' ? `${s.say}　${s.at.length - this.left.length} / ${s.at.length}`
      : s.do === 'stunt' || s.do === 'wreck' || s.do === 'flyring' ? `${s.say}${d > 18 ? far : ''}　<b>${Math.min(s.count, this.missionProg)} / ${s.count}</b>`
      : s.do === 'evade' ? `${s.say}　<b>${this.stars > 0 ? `${this.stars}★ 追捕中` : '即将脱险'}</b>`
      : (this.fingers ? s.say.replace('按 F', '点“上车”') : s.say) + far;
    this.put('#g-task', body);
  }
  private jobUpdate(dt: number) {
    const m = this.job; if (!m) return; const s = m.steps[this.step]; if (this.ready && (this.bigT <= 0 || Math.hypot(this.pos.x - this.ready[0], this.pos.z - this.ready[1]) > 1)) this.ready = null; if (!this.ready && (this.running || m.limit)) this.time += dt; if (this.ghost.running && this.running && s.do !== 'ride') this.ghost.update(this.time, this.ride?.body ?? null);
    if (m.limit && this.time > m.limit) { this.noise.fail(); if (m.id === 'bell') this.noise.bell(); this.failed('时间到', `“${m.name}”没有完成，可以马上重来`); return; }
    if (s.do === 'ride') { if (this.ride && this.matchRide(s.what, this.ride.body.kind)) { if (m.medals) { this.running = true; this.time = 0; } this.aim(this.step + 1); } else if (this.ride && this.toastT <= 0) this.toast(s.what === 'sport' ? '这一件要开跑车' : s.what === 'bus' ? '这一件要开校园巴士' : s.what === 'car' ? '这一件要开车' : '这一件要骑电动车', 2); return; }
    if (s.do === 'collect') { for (const c of [...this.left]) if (Math.hypot(c.x - this.pos.x, c.z - this.pos.z) < 1.3) { this.things.take(c.mesh); this.left.splice(this.left.indexOf(c), 1); this.noise.ping(); this.route(); this.say(); } if (!this.left.length) this.aim(this.step + 1); return; }
    if (s.do === 'escape') { if (!this.ready && !this.stars && !this.hunt.kept) { this.hunt.kept = true; this.wanted(this.drillLevel(), '演练开始，快跑！'); } return; }
    if (s.do === 'stunt' || s.do === 'wreck' || s.do === 'flyring') { if (this.missionProg >= s.count) { this.noise.ping(); this.aim(this.step + 1); } return; }
    if (s.do === 'race') { if (this.lastRaceWin === s.id) { this.lastRaceWin = null; this.aim(this.step + 1); } return; }
    if (s.do === 'evade') { if (this.stars === 0 && !this.ready) { this.noise.pass(); this.aim(this.step + 1); } return; }
    const g = this.goal; if (!g || Math.hypot(g.x - this.pos.x, g.z - this.pos.z) > g.r || Math.abs(g.y - this.floorY) > (this.flying || this.skyMode ? 12 : 1.6)) return;
    if (s.do === 'go' && s.ride && !this.ride) { this.toast('要骑车或开车过来', 2); return; } this.noise.ping(); this.aim(this.step + 1);
  }
  private finish() {
    const m = this.job!, t = this.time, best = this.saved.done[m.id], first = best === undefined; let medal = '', pay = first || m.made || (m.id === 'drill' && this.saved.drill < 5) ? m.credit : Math.round(m.credit / 4), more = ''; const record = !first && !!(m.medals || m.limit) && !m.made && t < best;
    if (m.medals) { const k = m.medals.findIndex(q => t <= q); medal = k < 0 ? '跑完全程' : ['金牌', '银牌', '铜牌'][k]; if (k >= 0) pay += [30, 15, 5][k]; }
    if (m.bonus && this.kept(m)) { const had = !m.made && this.saved.extra.includes(m.id), k = had ? 5 : 15; pay += k; if (!had && !m.made) this.saved.extra.push(m.id); if (m.bonus.kind === 'ghost') this.saved.stats.ghost++; more = `　附加目标达成 +${k}`; } else if (m.bonus) more = `　附加目标没达成：${m.bonus.text}`;
    if (m.id === 'errand') { this.saved.streak++; more += `　已连续完成 ${this.saved.streak} 单`; } if (m.id === 'drill') { this.saved.drill = Math.min(5, this.saved.drill + 1); more += this.saved.drill < 5 ? `　下次是第 ${this.saved.drill + 1} 关` : '　五关全部通过'; }
    const quicker = this.ghost.finish(t) && !first || record; this.saved.done[m.id] = first ? t : Math.min(best, t); this.saved.credit += pay; this.save(); this.noise.pass(); const timed = m.medals || m.limit;
    this.title('任务完成', `${medal ? medal + '　' : ''}${timed ? '用时 ' + clock(t) + '　' : ''}${quicker ? '新纪录　' : ''}学分 +${pay}${more}`); this.job = null; this.hunt.kept = false; this.goal = null; this.inner = this.ready = null; this.way = []; this.beacon.off(); this.put('#g-task', ''); this.patrol.end(); this.marks(); this.lead();
    this.phone.tell(`完成“${m.name}”${medal && medal !== '跑完全程' ? '，' + medal : ''}，学分 +${pay}`); if (m.id === 'wreck') this.wreckedAt = this.simTime; this.checkAchievements();
    if (m.id === 'camp4') {
      // Grand Finale: Night sky 300-Drone Light Show + 3-shot Letterbox Cinema Flyby + Confetti Salvos!
      this.w.setTime(20.8); this.weather.set('clear');
      this.festival.setActive(true);
      celebrateGrandFinale();
      const shots: CutShot[] = [
        { from: [wx(100), 16, wz(375)], to: [wx(145), 34, wz(345)], look: [wx(185), 62, wz(315)], dur: 4.5, caption: '《太和风暴》终章 · 状元湖 300 架无人机夜空盛典点亮太和中学！' },
        { from: [wx(260), 42, wz(370)], to: [wx(220), 68, wz(265)], look: [wx(185), 68, wz(315)], dur: 4.5, caption: '从 1938 到今天 —— 求真 · 务实 · 奋进，太和传奇由你书写！' },
        { from: [wx(130), 82, wz(225)], to: [wx(185), 48, wz(375)], look: [wx(185), 55, wz(315)], dur: 4.0, caption: '按空格可随时跳过过场 · 终端可随时重温无人机灯光秀与全部挑战' },
      ];
      this.cinema.playCutscene(shots, () => this.toast('👑 恭喜通关《太和风暴》全四章！你已成为真正的「太和传奇」！', 7));
      return;
    }
    celebrateAchievement();
    const fresh = MISSIONS.filter(q => q.needs === m.id); if (first && fresh.length) setTimeout(() => this.on && !this.job && this.toast(`新章节/任务：${fresh.map(q => q.name).join('、')}　${this.fingers ? '点小地图' : '按 <b>B</b> 终端或 <b>M</b> '}看地图`, 6), 4200); else if (first && MISSIONS.every(q => q.id in this.saved.done)) setTimeout(() => this.on && !this.job && this.toast('所有任务都完成了！蓝色光圈可以再做一次，也可以按 B 改装满配载具', 8), 4200);
  }
  cancel() { this.ghost.stop(); this.job = this.next = this.again = null; this.goal = this.pin = null; this.inner = this.ready = null; this.way = []; this.running = false; this.missionProg = 0; this.things.clear(); this.left = []; this.beacon.off(); this.put('#g-task', ''); this.patrol.end(); if (this.hunt.kept) { this.hunt.kept = false; this.clearWanted(); } if (this.race.active) { this.race.stop(); this.raceStatus = null; this.phys?.syncRivals([]); } if (this.on) this.marks(); }
  private target(): XZ | null { if (this.goal) return [this.goal.x, this.goal.z]; if (this.left.length) { const c = this.left.reduce((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) < Math.hypot(b.x - this.pos.x, b.z - this.pos.z) ? a : b); return [c.x, c.z]; } return this.pin; }
  /** in the house of the room one is sent to, or on the steps of its door */
  private inside() { return !!this.inner && (this.indoors() || (!this.ride && !this.flying && !this.skyMode && this.inner.knows(this.pos.x, this.pos.z, this.floorY))); }
  private indoors() { return !this.ride && !this.flying && !this.skyMode && !!this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z); }
  private route() {
    const t = this.inner?.door ?? this.target(); this.wayAt = 0; if (this.inner && this.inside()) { this.way = this.inner.way(this.pos.x, this.pos.z, this.floorY) ?? []; return; }
    this.way = t ? this.nav.route(this.pos.x, this.pos.z, t[0], t[1], !!this.ride, this.ride?.car ? this.ride.wide : 0) : [];
    if (this.inner?.door && t && !this.ride) this.way.push(...(this.inner.way(t[0], t[1], 0) ?? []).slice(1, 12)); // on through the door, not only up to it
  }
  /** what has been walked already goes from the line; far off it a new one is looked for */
  private follow(dt: number) {
    if (this.inner && (this.innerAt += dt) > 0.4) { this.innerAt = 0; const was = this.within; this.within = this.inside(); if (this.within || was) { this.route(); return; } } if (this.way.length < 2) return; let k = 0, bd = 1e9; for (let i = 0; i < Math.min(this.way.length, 60); i++) { const d = Math.hypot(this.way[i][0] - this.pos.x, this.way[i][1] - this.pos.z); if (d < bd) { bd = d; k = i; } } if (k) this.way.splice(0, k);
    this.wayAt += dt; if (bd > 14 && this.wayAt > 1.5 && this.floorY < 1) this.route(); if (this.pin && !this.job && Math.hypot(this.pin[0] - this.pos.x, this.pin[1] - this.pos.z) < 5) { if (!this.next) this.toast('到了', 2); this.pin = this.next = null; this.way = []; }
  }

  /* ---- 1-5 star campus security chase (ground + 3-5 star searchlight chopper & roadblocks) ---- */
  private onVandal(label: string, weight: number, campusProp: boolean) {
    if (!this.on || this.job?.sneak) return;
    this.saved.stats.destroyed += weight; if (this.fair?.now) return; // a contest: that is what it is there for
    this.focus = Math.min(1, this.focus + 0.08 * weight);
    if (weight >= 3) {
      this.hitStopT = 0.11;
      this.shake = Math.max(this.shake, 0.75);
      this.awardStunt('建筑轰塌！', label, 15, false);
    }
    const s = this.job?.steps[this.step];
    if (s?.do === 'wreck') {
      this.missionProg += weight;
      this.say();
    }
    this.save();
    this.checkAchievements();
    if (this.job?.id === 'wreck' || this.job?.id === 'camp3') return; // demolition missions are officially authorized!
    const gain = (campusProp ? 14 : 5) * weight;
    if (!campusProp && !this.onCampus() && this.pos.z < wz(150)) return; // crates and dominoes between the ramps on the north field are there to be hit: no guard breaks off a challenge for them
    if (!campusProp && this.simTime - this.wreckedAt < 12) return; // what the demolition job left still comes down
    this.addWanted(gain, campusProp ? '破坏校园设施引起保安注意！' : `${label} 坍塌！`);
  }
  private addWanted(points: number, note?: string, most = 5) {
    if (this.job?.sneak || this.pardon > 0) return; // while he slips out others are about, see patrol.ts
    if (this.hunt.raise(points, most)) this.alarm(note ?? '校园安保警觉升级');
  }
  /** so many stars at once */
  private wanted(n: number, note: string) { this.pardon = 0; if (n > this.stars) { this.hunt.set(n); this.alarm(note); } }
  private alarm(note: string) {
    if (!this.hunt.kept) this.slips.stars = Math.max(this.slips.stars, this.stars); if (this.whistleCd <= 0) { this.noise.whistle(); this.whistleCd = 3; }
    if (this.stars >= 5) this.showDispatch('五星最高警戒！全城路障合围 + 高空探照机全速锁控！');
    else if (this.stars === 4) this.showDispatch('四星封锁：国泰路与东西大门已部署物理防撞路障！');
    else if (this.stars === 3) this.showDispatch('三星空域支援：安保巡逻直升机已升空开启高空探照灯！');
    this.toast(`${note}（${this.stars}★，跑出他们的视线，再躲一会儿）`, 4);
  }
  private clearWanted() {
    this.hunt.over();
    this.chopper.clearRoadblocks();
    this.chase?.clearInterceptors();
    this.$('#g-siren')?.classList.remove('on');
  }
  /** a guard has stopped him: one question, and the fine is halved for the right answer */
  private ask(fine: number, then: (ok: boolean) => void) {
    const q = QUIZ[Math.floor(Math.random() * QUIZ.length)], order = [0, 1, 2].sort(() => Math.random() - 0.5); this.calm(); this.setSlowMo(false, true); this.setWheel(false);
    this.asked = { right: order.indexOf(0), left: 14, fine, then }; const box = this.$('#g-held'); box.hidden = false; box.querySelector('p')!.textContent = q.q; box.querySelectorAll<HTMLElement>('button').forEach((b, i) => { b.className = ''; b.innerHTML = `<kbd>${i + 1}</kbd> ${q.a[order[i]]}`; });
    box.querySelector('small')!.textContent = fine ? `答对罚 ${Math.floor(fine / 2)} 学分，答错罚 ${fine} 学分` : '你没有学分可扣，答完就让你走'; if (document.pointerLockElement) { this.locked = false; document.exitPointerLock(); }
  }
  private answer(i: number) {
    const a = this.asked; if (!a) return; this.asked = null; const ok = i === a.right, b = [...this.$('#g-held').querySelectorAll('button')]; b[a.right].className = 'right'; if (!ok && i >= 0) b[i].className = 'wrong'; if (ok) this.noise.ping(); else this.noise.fail();
    setTimeout(() => { this.$('#g-held').hidden = true; }, ok ? 700 : 1700); a.then(ok);
  }
  /** T: a ball of paper, thrown where he looks; whoever is searching near where it lands goes to see */
  private throwPaper() {
    const busy = !!this.job?.sneak || this.stars > 0; if (this.ride || this.flying || this.pellet || !busy) { if (!busy && !this.ride && !this.flying) this.toast('纸团只在溜出去或躲保安时用得上', 2); return; } if (!this.pellets) { this.toast('纸团用完了', 1.6); return; }
    this.pellets--; const far = THREE.MathUtils.clamp(11 + this.tilt * 14, 5, 15), dx = -Math.sin(this.look), dz = -Math.cos(this.look); let d = 0; while (d < far && !this.w.grid.tall(this.pos.x + dx * (d + 0.4), this.pos.z + dz * (d + 0.4))) d += 0.4;
    const x = this.pos.x + dx * d, z = this.pos.z + dz * d; this.pellet = { x, z, t: 0.35 + d * 0.035 }; this.wreck?.marks.puff(3, this.pos.x, this.hero.pos.y + 1.4, this.pos.z, 1, d * 1.4, 0.05, 0.9, dx * d * 1.3, dz * d * 1.3); this.toast(`丢出纸团，还剩 ${this.pellets} 个`, 1.6);
  }
  private paper(dt: number) {
    if (this.landT > 0 && (this.landT -= dt) <= 0) this.landed.off(); const f = this.pellet; if (!f || (f.t -= dt) > 0) return; this.pellet = null; const y = this.w.people.ground(f.x, f.z, 0.4); this.noise.paper(); this.wreck?.marks.puff(3, f.x, y + 0.15, f.z, 5, 0.9, 0.05, 1.6); this.landed.at(f.x, y, f.z, 0.7, 0.5, '#ffffff'); this.landT = 3;
    const n = this.job?.sneak ? this.patrol.lure(f.x, f.z) : this.hunt.lure(f.x, f.z); if (n) this.toast('有人过去看了，趁现在走', 2.2);
  }

  /* ---- tricks and the challenges about the place ---- */
  private stunts(dt: number, d: Drive) {
    const t = this.tricks.update(dt, d);
    if (t) {
      const st = this.saved.stats; if (t.kind === 'jump') st.bestJump = Math.max(st.bestJump, t.peak); else st.bestDrift = Math.max(st.bestDrift, t.far);
      this.awardStunt(t.label, t.detail, t.pay); if (t.flips) { this.focus = Math.min(1, this.focus + 0.2); d.nitro = Math.min(1, d.nitro + 0.35); }
      if (t.kind === 'jump') { const o = this.tricks.off, f = FEATS.find(f => f.kind === 'jump' && Math.hypot(f.x - o.x, f.z - o.z) < f.r); if (f) this.result(f, Math.round(t.far)); }
    }
    const r = this.watch.update(dt, d.body.pos.x, d.body.pos.z, d.v, d.driftDist); if (r) this.result(r.feat, r.value);
    const f = this.watch.here; this.put('#g-trick', this.tricks.live || this.ghost.told || (f?.kind === 'speed' ? `${f.name}　最快 ${Math.round(this.watch.now)} km/h` : f?.kind === 'drift' ? `${f.name}　${Math.round(this.watch.now)} 米` : ''));
  }
  private bowled(n: number) { const f = FEATS.find(f => f.kind === 'bowl')!; if (this.ride || Math.hypot(this.pos.x - f.x, this.pos.z - f.z) < 60) { if (n === 10) this.awardStunt('🎳 全中！', '十个瓶子一次撞倒', 25, false); this.result(f, n); } }
  /** a challenge was tried: better than before it is kept, new stars pay and may open something */
  private result(f: Feat, value: number) {
    const was = this.saved.feats[f.id], a = starsFor(f, was), b = starsFor(f, value), all = this.stars3();
    if (was !== undefined && value <= was) { this.toast(`${f.name}：${value} ${f.unit}　最好 ${was} ${f.unit}`, 3.2); return; }
    this.saved.feats[f.id] = value; if (b > a) { this.saved.credit += (b - a) * 15; this.noise.unlock(); } this.save(); const next = f.goals[b];
    const text = `${f.name}新纪录：<b>${value} ${f.unit}</b>${b > a ? `　${b} 星，学分 +${(b - a) * 15}` : next ? `　再到 ${next} ${f.unit} 得 ${b + 1} 星` : ''}`; this.phone.tell(text);
    const now = this.stars3(), got = [...FLAMES, ...GLOWS].filter(q => q.need > all && q.need <= now).map(q => q.name); this.toast(text + (got.length ? `<br>解锁：${got.join('、')}，按 <b>B</b> 到车库里装上` : ''), got.length ? 6 : 4);
  }
  /** stars of all challenges together */
  private stars3() { return FEATS.reduce((n, f) => n + starsFor(f, this.saved.feats[f.id]), 0); }
  private setFlair(part: keyof Flair, i: number) { const q = (part === 'flame' ? FLAMES : GLOWS)[i]; if (!q || q.need > this.stars3()) return; this.saved.flair[part] = i; this.save(); this.applyUpgrades(); this.noise.ping(); }

  /* ---- gadgets, combos & stunts ---- */
  private awardStunt(label: string, detail: string, basePay: number, countForJob = true) {
    this.combo = Math.min(10, this.combo + 1);
    this.comboT = 6.5;
    this.saved.stats.maxCombo = Math.max(this.saved.stats.maxCombo, this.combo);
    const pay = Math.round(basePay * (1 + (this.combo - 1) * 0.35));
    this.saved.credit += pay; this.save(); this.stuntsDone++;
    this.focus = Math.min(1, this.focus + 0.22);
    this.noise.combo(this.combo);
    this.events?.react('stunt', this.pos.x, this.pos.z);
    const box = this.$('#g-stunt');
    box.innerHTML = `${label} +${pay} 学分<small>${detail}</small>`;
    box.classList.add('on');
    this.motion.popStunt(box);
    this.stuntT = 2.6;
    if (this.combo >= 2) {
      const c = this.$('#g-combo');
      c.textContent = `🔥 x${this.combo} 连击加成 (+${Math.round((this.combo - 1) * 35)}%)`;
      c.classList.add('on');
      this.motion.popCombo(c);
    }
    if (countForJob && this.job?.steps[this.step]?.do === 'stunt') {
      this.missionProg++;
      this.say();
    }
    this.checkAchievements();
  }
  private nearMissCheck(r: Ride) {
    if (Math.abs(r.v) < 12.5) return; // > 45 km/h
    const p = r.body.pos;
    for (const v of this.w.traffic.all) {
      if (v === r.body || !v.lane) continue;
      const last = this.nearMissed.get(v) ?? -99;
      if (this.simTime - last < 3.5) continue;
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      const thresh = r.wide + (isCar(v.kind) ? 1.05 : 0.45) + 1.55;
      if (d < thresh && d > r.wide + 0.3) {
        this.nearMissed.set(v, this.simTime);
        this.saved.stats.nearMiss++;
        r.nitro = Math.min(1, r.nitro + 0.16);
        this.focus = Math.min(1, this.focus + 0.18);
        this.noise.nearMiss();
        this.awardStunt('⚡ 极限擦车！', `${Math.round(Math.abs(r.v) * 3.6)} km/h 擦肩而过 · 氮气与专注充能`, 6, false);
        break;
      }
    }
  }
  private _aimO = new THREE.Vector3(); private _aimD = new THREE.Vector3();
  private lastFlash = '0'; private lastRush = '0'; private lastCap = '';
  private setFlash(v: string) { if (v !== this.lastFlash) { this.lastFlash = v; this.$('#g-flash').style.opacity = v; } }
  private setRush(v: string) { if (v !== this.lastRush) { this.lastRush = v; this.$('#g-rush').style.opacity = v; } }
  private aimOriginDir() {
    const cam = this.w.camera;
    const dir = this._aimD.set(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const origin = this.ride
      ? this._aimO.set(this.pos.x, this.pos.y + 1.55, this.pos.z).addScaledVector(dir, 0.8)
      : this._aimO.set(this.pos.x, this.hero.pos.y + 1.42, this.pos.z).addScaledVector(dir, 0.4);
    return { origin, dir };
  }
  private recoverRaceCar() {
    if (!this.race.active || !this.ride) return false;
    const spot = this.race.recoverySpot();
    if (!spot) return false;
    const b = this.ride.body;
    b.pos.set(spot.x, Math.max(0.03, this.w.people.ground(spot.x, spot.z, 0.4)), spot.z);
    b.yaw = spot.yaw; b.v = 0; b.lie?.set(0, 0, 0, 0); b.hurt = undefined;
    this.ride.halt();
    this.ride.repair();
    this.phys?.moved(b);
    this.pos.copy(b.pos); this.yaw = spot.yaw; this.look = spot.yaw + Math.PI;
    this.noise.repair();
    this.toast('🏁 已快速复位回赛道！', 2);
    return true;
  }
  /** the button of the gadget: down (1), held (0), up (-1); the right one (2) */
  private trigger(how: 1 | 0 | -1 | 2) {
    if (this.flying) return;
    if (this.jetFlying) {
      if (how === 1) { if (this.jet.fireSalvo()) this.shake = Math.max(this.shake, 0.25); }
      else if (how === 2) { if (this.jet.fireFlares()) this.toast('✨ 已释放热诱干扰弹！', 1.8); }
      return;
    }
    const g = this.gadgets;
    if (this.ride instanceof Drive && this.chaos && (!g || g.active === 'none' || g.active === 'hook')) {
      if (how === 1) {
        const res = this.chaos.fireCarTool(this.ride);
        if (res.fired) {
          this.shake = Math.max(this.shake, res.shake);
          if (res.note) this.toast(res.note, 2.6);
        }
      } else if (how === 2) {
        const next = this.chaos.cycleCarTool();
        this.noise.ping();
        this.toast(`${next.icon} 车载反制：<b>${next.name}</b> — ${next.desc}`, 3);
      }
      return;
    }
    if (!g || g.active === 'none') return; const { origin, dir } = this.aimOriginDir(), winter = this.w.getSeason() === 'winter';
    if (how === 2 ? !!this.fair?.now : how >= 0 && g.ready >= 1 && g.active !== 'cannon' && (how || g.repeats) && this.fair && !this.fair.shot(g.active)) return;
    const res = how === 1 ? g.press(origin, dir, winter) : how === 0 ? g.hold(origin, dir, winter) : how === 2 ? g.alt(origin, dir) : g.release(origin, dir, winter); if (!res) return;
    if (res.fired) this.shake = Math.max(this.shake, res.kick * 0.65); if (res.note) this.toast(res.note, 2.5);
    if (res.hop && !this.ride && this.hero.pos.y - this.floorY < 2.2 && !this.indoors()) { this.air = true; this.vy = Math.max(this.vy, res.hop); this.hop = 0; }
  }
  private selectGadget(id: GadgetId) {
    if (!this.gadgets) return;
    this.gadgets.select(id);
    this.syncGadgetUI();
    const spec = GADGETS.find(g => g.id === id);
    if (spec && id !== 'none') this.toast(`${spec.icon} <b>${spec.name}</b>：${spec.desc}<br><small>左键或 <b>Q</b> 使用　右键 ${spec.alt}</small>`, 4);
  }
  private syncGadgetUI() {
    const cur = this.gadgets?.active ?? 'none';
    this.ui.querySelectorAll<HTMLElement>('#g-bar button, #g-wheel .w-item').forEach(b => b.classList.toggle('on', b.dataset.g === cur));
    const spec = GADGETS.find(g => g.id === cur) ?? GADGETS[0];
    const mid = this.$('#g-wheel .w-mid');
    if (mid) mid.innerHTML = `<b>${spec.icon} ${spec.name}</b><span>${spec.desc}</span>`;
    this.$('#g-dot').hidden = !this.on || this.paused || this.photoMode || this.wheelOpen || this.phone.open || cur === 'none';
    const fire = this.$('#g-fire');
    if (fire) fire.hidden = cur === 'none';
  }
  private setWheel(on: boolean) {
    if (on && (!this.gadgets || this.paused || this.mapOpen || this.photoMode || this.phone.open)) return;
    this.wheelOpen = on;
    const wheel = this.$('#g-wheel');
    wheel.hidden = !on;
    if (on) {
      if (document.pointerLockElement) { this.locked = false; document.exitPointerLock(); }
      this.motion.openWheel(wheel);
    }
    this.syncGadgetUI();
  }

  private setWeather(id: WeatherId) { this.weather.set(id); const w = WEATHERS(this.w.getSeason() === 'winter').find(w => w.id === id)!; this.toast(`${w.icon} <b>${w.name}</b>　${w.desc}`, 3); }

  /* ---- freeze-time photo mode, see photo.ts ---- */
  private setPhotoMode(on: boolean) {
    if (on === this.photoMode) return; if (on && this.fair?.now) { this.toast('先把这个挑战做完', 2); return; }
    this.photoMode = on; document.body.classList.toggle('photo-mode', on);
    if (!on) { this.photo.leave(); this.keys.clear(); this.syncGadgetUI(); if (this.relock) { this.relock = false; void (this.w.dom.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } return; }
    this.menu(false); this.showMap(false); this.setWheel(false); this.setPhone(false); this.setSlowMo(false, true); this.calm(); this.gadgets?.aimPreview(this.pos, this.pos, false);
    this.noise.drive(null, 0, 0); this.noise.nitro(false); this.noise.skid(0); this.relock = !!document.pointerLockElement; if (this.relock) { this.locked = false; document.exitPointerLock(); }
    this.photo.enter(); this.syncGadgetUI();
  }

  /* ---- each picture ---- */
  update(dt: number, t: number) {
    if (!this.on) return;
    dt = Math.min(dt, 0.1); this.frame++;
    if (this.photoMode) { this.photo.update(dt, (...c) => c.some(x => this.keys.has(x))); this.weather.update(dt, this.w.camera, this.w.getSeason() === 'winter', this.w.sun, this.w.night(), this.steady, true); return; }
    // Focus Slow-Motion & Hit-Stop timeScale calculation (real-time dt)
    if (this.hitStopT > 0) this.hitStopT = Math.max(0, this.hitStopT - dt);
    if (this.slowMoOn) {
      this.focus = Math.max(0, this.focus - dt * 0.22);
      if (this.focus <= 0.02) this.setSlowMo(false);
    } else if (!this.paused && !this.phone.open && !this.cinema.active) {
      this.focus = Math.min(1, this.focus + dt * 0.065);
    }
    const baseScale = this.studio?.physics.timeScaleOverride ?? 1;
    const wantScale = this.paused || this.phone.open || this.asked ? 0 : this.bustedT > 0 ? 0.14 : this.hitStopT > 0 ? 0.18 : this.slowMoOn ? 0.38 : baseScale;
    this.timeScale += (wantScale - this.timeScale) * (1 - Math.exp(-dt * 14));
    const simDt = dt * this.timeScale;
    this.simTime += simDt;

    this.things.update(t);
    this.weather.update(this.paused || this.phone.open ? dt : simDt, this.w.camera, this.w.getSeason() === 'winter', this.w.sun, this.w.night(), this.steady);
    this.setFlash(this.weather.flash > 0.02 && !this.indoors() ? (this.weather.flash * 0.45).toFixed(2) : '0');
    this.festival.update(simDt || dt * 0.3);

    // Cinema director (GTA 3-step cloud-zoom or letterbox cutscene) owns camera while active
    if (this.cinema.update(dt, this.w.camera)) {
      this.gadgets?.aimPreview(this.pos, this.pos, false);
      if (this.cinema.caption !== this.lastCap) {
        this.lastCap = this.cinema.caption;
        this.$('#g-cin-bot').innerHTML = this.lastCap ? `${this.lastCap}<small>按 空格 / Esc 跳过</small>` : '';
      }
      return;
    }

    if (this.bustedT > 0 && !this.paused) {
      this.bustedT -= dt;
      this.gadgets?.aimPreview(this.pos, this.pos, false);
      this.steer(dt);
      if (this.bustedT <= 0) {
        this.bustedT = 0;
        document.body.classList.remove('busted');
        this.$('#g-busted')?.classList.remove('on');
        const [rx, rz] = this.w.levels.nearestFree(wx(58), 0, wz(335.5), 0.3);
        this.pos.set(rx, 0, rz); this.hero.pos.set(rx, 0, rz); this.floorY = 0; this.halt();
        this.pardon = 8;
        this.toast('🚓 已保释回到西大门！整装再出发', 3.2);
      }
      return;
    }

    if (this.asked && !this.paused && (this.asked.left -= dt) <= 0) this.answer(-1);
    if (this.paused || this.phone.open || this.asked) { this.gadgets?.aimPreview(this.pos, this.pos, false); this.steer(dt); return; }

    // Combo & dispatch decay
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) { this.combo = 0; this.$('#g-combo').classList.remove('on'); }
    }
    if (this.dispatchT > 0 && (this.dispatchT -= dt) <= 0) this.$('#g-dispatch').classList.remove('on');

    const k = this.keys, has = (...c: string[]) => c.some(x => k.has(x));
    let f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), s = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), fast = has('ShiftLeft', 'ShiftRight') || this.rush, gain = 1;
    const boost = has('KeyN') || (fast && (this.rush || !this.onCampus() || !!this.job?.open || this.race.active));
    for (const q of this.touch.values()) if (q.walk) { const l = Math.hypot(q.dx, q.dy); if (l > 7) { const k = Math.min(1, l / RING) / l; if (this.ride || this.flying) { const w = q.dx * k; s += Math.sign(w) * Math.max(0, Math.abs(w) - 0.12) / 0.88; f += q.dy > l * 0.5 ? -q.dy * k : l * k; } else { f -= q.dy * k; s += q.dx * k; gain = Math.min(1, l / RING); } fast ||= l > RING * 1.7; } }
    if (this.phys) { this.phys.slippery = this.w.live.uniforms.winter.value > 0; this.phys.wetRoad = this.weather.slick; }
    const x0 = this.pos.x, z0 = this.pos.z;

    // Step GT Racing League (if active) before driving so countdown can hold the grid
    let holdStart = false;
    if (this.race.active) {
      const rr = this.race.update(simDt, this.pos, this.yaw, this.ride ? Math.abs(this.ride.v) : 0);
      this.phys?.syncRivals(this.race.getActiveRivals());
      this.raceStatus = rr.status;
      holdStart = rr.countdownHold;
      if (rr.status.slipstream > 0.08 && this.ride) {
        this.ride.nitro = Math.min(1, this.ride.nitro + simDt * 0.18 * rr.status.slipstream);
        if (this.ride instanceof Drive) this.ride.v += rr.status.slipstream * 3.8 * simDt;
      }
      if (rr.event?.type === 'lap') this.toast(`🏁 进入第 <b>${rr.event.lap} / ${rr.status.laps}</b> 圈！`, 2.5);
      if (rr.event?.type === 'finish') {
        const sp = rr.status.spec!;
        const rank = rr.event.rank;
        const pay = rank === 1 ? sp.credit : rank === 2 ? Math.round(sp.credit * 0.6) : rank === 3 ? Math.round(sp.credit * 0.35) : 25;
        this.saved.credit += pay;
        if (rank === 1) { this.saved.stats.racesWon++; this.lastRaceWin = sp.id; }
        this.save(); this.checkAchievements();
        this.noise.pass();
        celebrateRaceWin(rank === 1);
        this.title(rank === 1 ? '🏆 GT 联赛夺冠！' : `🏁 完赛 · 第 ${rank} 名`, `${sp.name} 用时 ${clock(rr.event.time)} · 学分 +${pay}`);
        setTimeout(() => { if (this.race.phase === 'done') { this.race.stop(); this.raceStatus = null; this.phys?.syncRivals([]); } }, 4500);
      }
    } else {
      if (this.raceStatus) this.phys?.syncRivals([]);
      this.raceStatus = null;
    }

    // Step player movement: Supersonic Fighter Jet / Helicopter / Skydiving / Driving / On Foot
    const baseWind = this.weather.isStorm ? 1 : this.weather.falls > 0.1 ? 0.35 : 0.08;
    const wind = baseWind * (this.studio?.physics.windScale ?? 1);
    this.worldExt?.update(simDt);
    const chopperInp = {
      lift: (has('Space') ? 1 : 0) - (has('KeyC', 'ControlLeft', 'ControlRight') ? 1 : 0),
      pitch: THREE.MathUtils.clamp(f, -1, 1),
      strafe: THREE.MathUtils.clamp(s, -1, 1),
      yaw: (has('KeyQ') ? 1 : 0) - (has('KeyE') ? 1 : 0),
      boost: fast || has('KeyN'),
    };
    const fl = this.flight.update(simDt, this.flying, chopperInp, this.hero.pos, this.yaw, this.skyMode, wind);
    if (fl.wallHit > 1.8 && this.flying) this.shake = Math.max(this.shake, Math.min(0.85, fl.wallHit / 14));
    if (fl.hitRing) {
      this.saved.stats.skyRings++;
      const st = this.job?.steps[this.step];
      if (st?.do === 'flyring') { this.missionProg++; this.say(); }
      this.awardStunt('✨ 穿越空中飞环！', fl.hitRing, 15, false);
      if (fl.allCleared) {
        this.saved.credit += 120; this.save();
        this.noise.unlock();
        celebrateGrandFinale();
        this.title('👑 空域大满贯！', '穿越全部 12 道校园金色飞环 · 巨额奖励 +120 学分！');
      }
    }

    const jetInp = {
      throttle: (has('KeyW') ? 1 : 0) - (has('KeyS') ? 1 : 0),
      pitch: (has('Space', 'ArrowUp') ? 1 : 0) - (has('ControlLeft', 'ControlRight', 'ArrowDown') ? 1 : 0),
      roll: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0),
      yaw: (has('KeyE') ? 1 : 0) - (has('KeyQ') ? 1 : 0),
      afterburner: fast || has('KeyN'),
      airbrake: has('KeyZ'),
      wheelDelta: this.jetWheelDelta,
    };
    this.jetWheelDelta = 0;
    const jr = this.jet.update(simDt, this.jetFlying, jetInp, wind, (bx, by, bz, r) => { this.chaos?.igniteNear(bx, by, bz, r, true); });
    if (this.jetFlying) {
      if (jr.brokeMach) {
        this.shake = Math.max(this.shake, 0.72);
        this.awardStunt('💥 突破音障 · MACH 1.0！', '超音速激波锥震撼绽放！', 35, false);
      }
      if (jr.wallHit > 1) this.shake = Math.max(this.shake, 0.65);
      if (jr.hitRing) {
        this.saved.stats.skyRings++;
        this.awardStunt('✈️ 战机超音速穿环！', jr.hitRing, 25, false);
        if (jr.allCleared) {
          this.saved.credit += 200; this.save();
          this.noise.unlock();
          celebrateGrandFinale();
          this.title('👑 王牌飞行员大满贯！', '穿越全部 8 道高空超音速飞环 · 巨额奖励 +200 学分！');
        }
      }
    }

    if (this.jetFlying) {
      const st = this.jet.state;
      this.pos.copy(st.pos); this.floorY = st.pos.y; this.yaw = st.yaw; this.speed = st.speed;
      this.hero.pos.set(st.pos.x, -50, st.pos.z);
      this.phys?.step(simDt, st.pos.x, st.pos.z, this.hero.pos);
      this.noise.rotor(0);
      this.noise.jetEngine(0.2 + st.coreRpm * 0.8, st.reheat);
      this.noise.wind(THREE.MathUtils.clamp((st.speed - 45) / 180, 0, 0.95));
      const rushA = THREE.MathUtils.clamp((st.mach - 0.65) * 1.15 + st.reheat * 0.3, 0, 0.92);
      this.setRush(rushA > 0.02 ? rushA.toFixed(2) : '0');
    } else if (this.flying) {
      const st = this.flight.state;
      this.pos.copy(st.pos); this.floorY = st.pos.y; this.yaw = st.yaw; this.speed = st.speed;
      this.hero.pos.set(st.pos.x, -50, st.pos.z);
      this.phys?.step(simDt, st.pos.x, st.pos.z, this.hero.pos);
      this.noise.jetEngine(0, 0);
      this.noise.rotor(0.35 + st.rpm * 0.65, st.rpm * (st.boosting ? 1 : 0.72));
      this.noise.wind(THREE.MathUtils.clamp((st.speed - 14) / 36, 0, 0.85));
      const rushA = THREE.MathUtils.clamp((st.speed * 3.6 - 90) / 70 + (st.boosting ? 0.3 : 0), 0, 0.8);
      this.setRush(rushA > 0.02 ? rushA.toFixed(2) : '0');
    } else if (this.skyMode) {
      const turnYaw = Math.atan2(-Math.sin(this.look), -Math.cos(this.look));
      this.yaw += turnTo(this.yaw, turnYaw) * (1 - Math.exp(-simDt * 6));
      stepSkydive(this.skyMode, this.pos, this.skyVel, this.yaw, f, s, simDt, wind, this.simTime);
      const groundY = Math.max(this.flight.floorAt(this.pos.x, this.pos.z), this.worldExt?.heightAt(this.pos.x, this.pos.z) ?? 0, this.w.people.ground(this.pos.x, this.pos.z, 0.4));
      this.hero.pos.copy(this.pos); this.hero.yaw = this.yaw; this.hero.clip = 'run'; this.hero.phase = 0.35;
      this.floorY = this.pos.y; this.speed = this.skyVel.length();
      this.noise.rotor(0); this.noise.jetEngine(0, 0);
      this.noise.wind(this.skyMode === 'freefall' ? 1 : this.skyMode === 'wingsuit' ? 0.78 : 0.3);
      const rushA = this.skyMode === 'freefall' ? 0.78 : this.skyMode === 'wingsuit' ? 0.55 : 0;
      this.setRush(rushA > 0.02 ? rushA.toFixed(2) : '0');
      if (this.pos.y <= groundY + 0.12) {
        const landedMode = this.skyMode;
        this.pos.y = groundY; this.hero.pos.y = groundY; this.floorY = groundY > 0.3 ? groundY : 0;
        this.skyMode = null; this.halt(); this.dip = 0.22;
        this.noise.wind(0); this.noise.bump(4);
        this.setRush('0');
        this.awardStunt('🪂 精准空降！', landedMode === 'chute' ? '完美开伞着陆' : '极限翼装着陆', 12, false);
      }
      this.phys?.step(simDt, this.pos.x, this.pos.z, this.hero.pos);
    } else if (this.ride) {
      this.noise.rotor(0); this.noise.jetEngine(0, 0); this.noise.wind(0);
      this.drive(simDt, holdStart ? 0 : THREE.MathUtils.clamp(f, -1, 1), holdStart ? 0 : THREE.MathUtils.clamp(s, -1, 1), holdStart || has('Space') || this.brake, fast, !holdStart && boost);
      this.nearMissCheck(this.ride);
      if (this.wreck && this.weather.spray(simDt, this.ride.v)) { const b = this.ride.body, back = -this.ride.half * Math.sign(this.ride.v) * 0.8, sn = Math.sin(b.yaw), c = Math.cos(b.yaw); this.wreck.marks.puff(0, b.pos.x + sn * back, b.pos.y + 0.25, b.pos.z + c * back, this.ride.car ? 2 : 1, 1.1, 0.4, 0.7); }
    } else {
      this.noise.rotor(0); this.noise.jetEngine(0, 0); this.noise.wind(0);
      this.run(simDt, f, s, fast, gain);
    }

    const activeDrive = this.ride instanceof Drive ? this.ride : null;
    this.wreck?.update(simDt, this.pos.x, this.pos.z, activeDrive);
    this.sandbox?.update(simDt, this.pos.x, this.pos.z, activeDrive, !this.ride && !this.flying && !this.jetFlying && !this.skyMode);
    this.arena?.update(simDt, this.pos.x, this.pos.z, this.saved.feats, this.ride?.body ?? null, GLOWS[this.saved.flair.glow]?.hue ?? -1, activeDrive, !!this.job);

    // Project GTA: Campus & Ring Highway Hyper-Boost pads + exhaust backfire flames
    if (this.boostPadCd > 0) this.boostPadCd = Math.max(0, this.boostPadCd - simDt);
    if (activeDrive) {
      if (activeDrive.backfired) {
        const b = activeDrive.body, sn = Math.sin(b.yaw), cn = Math.cos(b.yaw);
        this.wreck?.marks.puff(5, b.pos.x - sn * (activeDrive.half + 0.15), b.pos.y + 0.36, b.pos.z - cn * (activeDrive.half + 0.15), 5, 3.2, 0.18, 0.42, -sn * 3, -cn * 3);
        this.noise.backfire();
      }
      if (this.boostPadCd <= 0) {
        for (const pad of [...BOOST_PADS, ...HIGHWAY_BOOSTS]) {
          if (Math.hypot(this.pos.x - pad.x, this.pos.z - pad.z) < Math.max(pad.w, pad.l) * 0.56) {
            activeDrive.applyBoostPad(pad.yaw, pad.boost);
            this.boostPadCd = 1.35;
            this.noise.boostPad();
            this.shake = Math.max(this.shake, 0.55);
            this.wreck?.marks.puff(5, this.pos.x, this.pos.y + 0.35, this.pos.z, 18, 6.5, 0.32, 0.72);
            this.awardStunt('⚡ 极速加速带！', `${pad.name} · 氮气全满！`, 10, false);
            break;
          }
        }
      }
    }

    // Project GTA: Patrol Interceptors & Pay 'n' Spray
    if (this.chase) {
      const pvx = activeDrive ? Math.sin(this.yaw) * activeDrive.v : this.vx;
      const pvz = activeDrive ? Math.cos(this.yaw) * activeDrive.v : this.vz;
      const chRes = this.chase.update(simDt, this.stars, this.pos.x, this.pos.y, this.pos.z, pvx, pvz, this.ride?.car ? this.ride.body : null, this.speed, this.w.camera);
      if (chRes.resprayed) {
        this.clearWanted();
        if (this.ride) { this.ride.repair(); this.ride.nitro = 1; }
        this.saved.credit += 15; this.save();
        this.title('🎨 喷漆消星成功！', `${chRes.resprayed.bay.name} · 焕然一新，通缉全清！`);
      }
      if (chRes.sirenLevel > 0.05 && this.stars >= 2) {
        this.$('#g-siren').classList.add('on');
        this.noise.sirenPulse(this.stars, chRes.sirenLevel);
      }
      if (chRes.pinned && this.stars >= 2 && !this.flying && !this.jetFlying && !this.skyMode && this.bustedT <= 0) {
        this.caught(this.hunt.peak || this.stars);
      }
    }

    // Project GTA: Explosive Fireworks Barrels & Vehicle Countermeasures
    if (this.chaos) {
      const cRes = this.chaos.update(simDt, this.pos.x, this.pos.z, activeDrive, (x, z, r) => this.chase?.spinOut(x, z, r) ?? 0, this.chase?.getBodies() ?? []);
      if (cRes.shake > 0) this.shake = Math.max(this.shake, cRes.shake);
      if (cRes.blasts > 0) {
        this.awardStunt('💥 连环礼花爆破！', `${cRes.blasts} 个烟花油桶连环引爆`, 12 * cRes.blasts, false);
        this.events?.recordFrenzyHit(cRes.blasts);
        if (cRes.blastPos) this.events?.react('boom', cRes.blastPos.x, cRes.blastPos.z);
        this.addWanted(cRes.blasts * 4, '💥 校园连环爆破引来巡逻车队！', 2);
      }
      if (cRes.spunCars > 0) this.awardStunt('🫧 泡沫油膜反杀！', `${cRes.spunCars} 辆巡逻拦截车原地甩尾！`, 18 * cRes.spunCars, false);
      if (cRes.mineHits > 0) this.awardStunt('🏀 弹力雷神击！', '追击车辆被弹飞至高空！', 22 * cRes.mineHits, false);
    }

    // Project GTA: Grapple Hook Zip-line, Dual-Tether & Personal Jetpack
    if (this.hook) {
      const onFoot = !this.ride && !this.flying && !this.jetFlying && !this.skyMode;
      const jetHold = onFoot && has('Space') && (this.air || this.hook.jetActive) && !this.indoors();
      const hres = this.hook.update(simDt, onFoot ? this.hero.pos : this.pos, !onFoot || !this.air, jetHold);
      if (onFoot) {
        if (hres.zipPull) {
          this.vx = hres.zipPull.x; this.vy = hres.zipPull.y; this.vz = hres.zipPull.z;
          this.air = true; this.surfCar = null;
        } else if (this.hook.jetActive) {
          this.air = true; this.surfCar = null;
          this.vy = Math.min(8.5, this.vy + 22 * simDt);
          this.events?.react('fly', this.pos.x, this.pos.z);
        }
        if (hres.arrived) this.awardStunt('🪝 飞索登顶！', '精准钩索滑翔抵达', 10, false);
      }
    }

    // Project GTA: Dynamic Open-World Events & Ambient NPC Speech Bubbles
    if (this.events) {
      const evRes = this.events.update(simDt, this.pos.x, this.ride ? this.pos.y : this.hero.pos.y, this.pos.z, this.w.camera, !!this.job || this.race.active, !!this.ride);
      if (evRes.banner !== undefined) this.eventBanner = evRes.banner;
      if (evRes.toast) this.toast(evRes.toast, 4.2);
      if (evRes.credit) { this.saved.credit += evRes.credit; this.save(); this.checkAchievements(); }
      if (evRes.refillNitro && this.ride) this.ride.nitro = 1;
      if (evRes.respawnBarrelsAt) this.chaos?.spawnTemporaryCluster(evRes.respawnBarrelsAt[0], evRes.respawnBarrelsAt[1]);
      if (evRes.celebrate) celebrateAchievement();
    }

    if (this.gadgets) {
      const gres = this.gadgets.update(simDt, this.ride ? this.pos : this.hero.pos, activeDrive); this.trigger(0); this.skyGlow(); this.fair?.quiet(!!this.job); this.fair?.update(simDt, t, this.pos); this.aimRing();
      if (gres.jumpVy > 0 && !this.ride && !this.flying && !this.jetFlying && !this.skyMode) { this.air = true; this.vy = gres.jumpVy; }
    }
    this.noise.slow = this.timeScale; this.noise.updateRadio(dt * (0.45 + 0.55 * this.timeScale), !!this.ride?.car || this.flying || this.jetFlying);
    this.walked += this.ride || this.flying || this.jetFlying || this.skyMode ? 0 : Math.hypot(this.pos.x - x0, this.pos.z - z0);
    if (this.toys) {
      this.toys.update(simDt, this.pos.x, this.pos.z);
      if (this.toys.scored) {
        this.toys.scored = false;
        this.saved.stats.goals++;
        this.awardStunt('⚽ 精彩进球！', '精准破门！', 15, false);
      }
    }
    this.guards(simDt);
    if (this.job?.sneak) this.sneak(simDt);
    this.jobUpdate(simDt); this.follow(simDt);
    this.steer(dt);
    // Live 3D aim trajectory / jump-pad ring / Gravity Beam tractor preview
    if (this.gadgets) {
      const { origin, dir } = this.aimOriginDir();
      this.gadgets.aimPreview(origin, dir, !this.wheelOpen && !this.mapOpen && !this.flying && !this.jetFlying && !this.skyMode);
    }
    this.draw(dt);
  }
  /** fireworks throw their light on the campus at night */
  private skyGlow() { const s = this.gadgets!.sky, k = s.glow * 0.16 * Math.min(1, this.w.night() * 1.5) * (this.steady ? 0.6 : 1); if (this.weather.shows.bolt || (!k && !this.glowed)) return; this.glowed = k > 0; this.w.air({ flash: k, tint: s.tint }); } private glowed = false;
  /** the ring round the mark in the middle: how full the cannon is, or how soon the next shot is ready */
  private aimRing() { const g = this.gadgets!, d = this.$('#g-dot'); if (d.hidden) return; const c = g.charge, k = c >= 0.05 ? c : g.ready, show = c >= 0.05 ? 1 : g.ready < 1 ? 0.6 : 0, q = `${k.toFixed(2)}|${show}|${c >= 1}`; if (q === this.ringWas) return; this.ringWas = q; d.style.setProperty('--k', String(k)); d.style.setProperty('--show', String(show)); d.style.setProperty('--ink', c >= 1 ? '#ffcf3f' : c >= 0.05 ? '#7fe3ff' : '#fff'); } private ringWas = '';
  private run(dt: number, f: number, s: number, fast: boolean, gain: number) {
    const inside = !!this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z), l = Math.hypot(f, s), want = this.slideT > 0 ? 0 : l > 0.05 ? (inside ? (fast ? 3.3 : 1.75) : fast ? 5.0 : 3.1) * gain : 0, a = Math.atan2(-Math.sin(this.look) * f + Math.cos(this.look) * s, -Math.cos(this.look) * f - Math.sin(this.look) * s);
    if (this.slideT > 0) {
      this.slideT = Math.max(0, this.slideT - dt);
      const drag = Math.exp(-dt * 2.2);
      this.vx *= drag; this.vz *= drag;
      this.dip = Math.max(this.dip, 0.28);
    } else if (!this.hook?.zipTarget) {
      const dx = Math.sin(a) * want - this.vx, dz = Math.cos(a) * want - this.vz, d = Math.hypot(dx, dz), against = want && this.rub <= 0 ? Math.min(1, Math.max(0, 1 - (Math.sin(a) * this.vx + Math.cos(a) * this.vz) / (this.speed || 1)) * 1.4) * Math.min(1, this.speed) : 0, /* turning about one digs one's feet in, but not against a wall */ most = (this.air ? 2.5 : (want ? 13 + 11 * against : 16) * (!inside && this.phys?.slippery ? 0.55 : 1)) * dt, k = d > most ? most / d : 1; this.vx += dx * k; this.vz += dz * k;
    }
    this.speed = Math.hypot(this.vx, this.vz);
    if (l > 0.05 && this.slideT <= 0) this.yaw += turnTo(this.yaw, this.speed > 1.2 ? Math.atan2(this.vx, this.vz) : a) * (1 - Math.exp(-dt * (this.rub > 0 ? 4 : 12))); this.rub -= dt; this.hop -= dt;
    if (this.w.levels.knocked) { this.w.levels.knocked = false; this.toast(this.wait(), 2); }
    const x0 = this.pos.x, z0 = this.pos.z;
    // Project GTA: Car-roof surfing — ride atop moving traffic cars!
    let surfRoofY = -1;
    let nextSurf: Vehicle | null = null;
    if (this.floorY < 1 && !this.hook?.zipTarget) {
      for (const v of this.w.traffic.all) {
        if (!isCar(v.kind)) continue;
        const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z;
        if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
        const sn = Math.sin(v.yaw), cn = Math.cos(v.yaw);
        const along = Math.abs(dx * sn + dz * cn), side = Math.abs(dx * cn - dz * sn);
        const roofH = v.pos.y + (v.kind === 6 ? 2.65 : v.kind === 5 ? 1.32 : 1.56);
        if (along < v.half + 0.18 && side < carSpec(v.kind).W / 2 + 0.18 && this.hero.pos.y >= roofH - 0.55 && this.hero.pos.y <= roofH + 1.1) {
          surfRoofY = Math.max(surfRoofY, roofH);
          nextSurf = v;
        }
      }
    }
    if (nextSurf) {
      if (!this.surfCar && Math.abs(nextSurf.v) > 2.5) this.awardStunt('🏄 车顶冲浪！', '站上疾驰车顶自由滑行！', 14, false);
      this.surfCar = nextSurf;
      this.pos.x += Math.sin(nextSurf.yaw) * nextSurf.v * dt;
      this.pos.z += Math.cos(nextSurf.yaw) * nextSurf.v * dt;
    } else {
      this.surfCar = null;
    }
    if (this.speed > 0.05) { const way = this.speed * dt, n = Math.max(1, Math.ceil(way / 0.08)); for (let i = 0; i < n; i++) if (!stepOn(this.w.levels, this, this.vx * dt / n, this.vz * dt / n, [0.24, 0.2])) break; }
    const L = this.w.levels, slip = Math.hypot(this.pos.x - x0, this.pos.z - z0) * 0.8, shove = (dx: number, dz: number) => { const x = this.pos.x + dx, z = this.pos.z + dz; if (L.free(x, this.floorY, z, 0.2)) { this.pos.x = x; this.pos.z = z; this.floorY = L.ground(x, z, this.floorY); } };
    for (const g of [this.w.people.list, this.w.people.guests]) for (const q of g) { const dx = this.pos.x - q.pos.x, dz = this.pos.z - q.pos.z, d = Math.hypot(dx, dz); if (d < 0.46 && d > 1e-3 && Math.abs(q.pos.y - this.floorY) < 1 && q.pose !== 'sit') { const u = dx / d, v = dz / d, into = -(u * Math.sin(this.yaw) + v * Math.cos(this.yaw)), k = into > 0.85 ? slip : 0; if (into > 0.3 && slip > 0) this.w.people.aside(q, Math.sign(v * Math.sin(this.yaw) - u * Math.cos(this.yaw)) || 1, this.yaw, dt); if (into > 0.7 && this.speed > 4) this.w.people.startle(q, Math.sign(v * Math.sin(this.yaw) - u * Math.cos(this.yaw)) || 1, this.yaw, (x, z) => L.free(x, L.ground(x, z, q.pos.y), z, 0.25), 0.55); shove(u * (0.46 - d) - v * k, v * (0.46 - d) + u * k); } }
    if (this.floorY < 1) for (const v of this.w.traffic.all) { if (v === this.surfCar || this.hero.pos.y > v.pos.y + 1.15) continue; const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z; if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue; const sn = Math.sin(v.yaw), c = Math.cos(v.yaw), a = dx * sn + dz * c, b = dx * c - dz * sn, A = v.half + 0.22 - Math.abs(a), B = (isCar(v.kind) ? carSpec(v.kind).W / 2 : Math.abs(v.lie?.y ?? 0) > 0.6 ? 0.5 : 0.28) + 0.22 - Math.abs(b); if (A <= 0 || B <= 0) continue; if (A < B) { const m = Math.sign(a) * A, k = (b < 0 ? -1 : 1) * slip; shove(sn * m + c * k, c * m - sn * k); } else { const m = Math.sign(b) * B, k = (a < 0 ? -1 : 1) * slip * (Math.abs(Math.sin(this.yaw) * c - Math.cos(this.yaw) * sn) > 0.8 ? 1 : 0); shove(c * m + sn * k, -sn * m + c * k); } }
    if (this.phys && this.floorY < 0.05) { // a ramp is walked up from its foot; its sides and its high end are in the way
      const foot = this.hero.pos.y + 0.45, high = (x: number, z: number) => (rampAt(x, z, 0.2) ?? 0) > foot;
      if (high(this.pos.x, this.pos.z) && !high(x0, z0)) { if (!high(this.pos.x, z0)) this.pos.z = z0; else if (!high(x0, this.pos.z)) this.pos.x = x0; else { this.pos.x = x0; this.pos.z = z0; } }
    }
    const real = Math.hypot(this.pos.x - x0, this.pos.z - z0) / Math.max(dt, 1e-3); if (!this.surfCar && !this.hook?.zipTarget && real < this.speed * 0.98) { this.rub = 0.25; this.vx = (this.pos.x - x0) / Math.max(dt, 1e-3); this.vz = (this.pos.z - z0) / Math.max(dt, 1e-3); }
    const h = this.hero, clips = (this.w.people as any).bodies[h.body].clips, clip = this.air ? 'run' : real < 0.25 ? 'idle' : real < 2.3 ? 'walk' : 'run';
    if (h.clip !== clip) { h.clip = clip; h.phase = 0; } h.rate = 0; h.phase = this.air ? 0.3 : (h.phase + (clip === 'idle' ? dt / clips.idle.len : real * dt / (clips[clip].speed * h.size * clips[clip].len))) % 1; h.yaw = this.yaw;
    const paving = Math.max(surfRoofY, this.floorY < 0.05 ? Math.max(this.w.people.ground(this.pos.x, this.pos.z, 0.4), this.phys ? rampAt(this.pos.x, this.pos.z) ?? 0 : 0) : this.floorY); let y = h.pos.y; h.pos.set(this.pos.x, y, this.pos.z); this.dip *= Math.exp(-dt * 9);
    if (!this.air && !this.surfCar && (Math.abs(y - paving) > 2.5 || Math.hypot(x0 - this.pos.x, z0 - this.pos.z) > 2)) { y = paving; this.air = false; }
    else if (this.air || y > paving + 0.3) { if (!this.air) { this.air = true; this.vy = 0; } if (!this.hook?.zipTarget) this.vy -= G * dt; y += this.vy * dt; if (y <= paving && this.vy < 0) { y = paving; this.air = false; this.dip = Math.min(0.18, -this.vy * 0.028); if (this.hop > 0) this.jump(); } }
    else y += (paving - y) * (1 - Math.exp(-dt * 14));
    h.pos.y = y; this.phys?.step(dt, this.pos.x, this.pos.z, h.pos);
    const kp = this.w.people.keep; kp.x = this.pos.x; kp.z = this.pos.z; kp.r = 0.35;
  }
  /** the first look at one of the frogs, see world/naiwa.ts */
  meet(n: number, all: number) { this.frogs = [n, all]; if (this.on) this.toast(n === 1 ? `遇到奶蛙了！校园里一共 ${all} 只　${n} / ${all}<br><small>网友二创形象，非商业使用，与奶龙官方和学校无关。模型：lanlanyangyang，CC BY-NC 4.0，有简化</small>` : n < all ? `又遇到一只奶蛙　${n} / ${all}` : `${all} 只奶蛙全都找到了！`, n === 1 ? 7 : 3); }
  /** one of the family of 奶蛙 (naifamily.ts), the first time */
  greet(name: string, about: string, n: number, all: number) { this.family = [n, all]; if (this.on) this.toast(`遇到${name}了！${about}<br><small>奶家人 ${n} / ${all}${n === 1 ? '　网友二创形象，非商业使用，与奶龙官方和学校无关。模型：sheepbooy，CC BY-NC 4.0，有简化' : n === all ? '　全都找到了！' : ''}</small>`, n === 1 ? 7 : 4); }
  private jump() {
    if (this.flying) return;
    if (this.skyMode) {
      this.skyMode = this.skyMode === 'freefall' ? 'wingsuit' : this.skyMode === 'wingsuit' ? 'chute' : 'wingsuit';
      this.noise.chuteOpen();
      this.toast(this.skyMode === 'chute' ? '🪂 降落伞已展开！精准控向着陆' : '🦅 翼装滑翔模式！高速俯冲穿梭校园', 2.4);
      return;
    }
    if (this.ride) return;
    if (this.air && this.hero.pos.y - this.w.people.ground(this.pos.x, this.pos.z, 0.4) > 5.5) {
      this.skyMode = 'chute'; this.skyVel.set(this.vx, this.vy, this.vz); this.pos.y = this.hero.pos.y; this.air = false;
      this.noise.chuteOpen(); this.toast('🪂 紧急开伞！', 2);
      return;
    }
    if (this.air) { this.hop = 0.15; return; }
    this.air = true; this.vy = 3.2; this.hop = 0;
  }
  /** a ball at his feet goes where he looks */
  private kick() { const t = this.ride || this.flying || this.skyMode ? null : this.toys?.near(this.hero.pos); if (!t) return false; const v = this.toys!.kick(t, -Math.sin(this.look), -Math.cos(this.look), this.speed); this.noise.bump(v * 0.12); return true; }
  /** inside the school it keeps to the limit by itself unless Shift/N is held */
  private drive(dt: number, go: number, turn: number, stop: boolean, fast: boolean, boost: boolean) {
    const r = this.ride!, d = r instanceof Drive ? r : null;
    if (d) this.wreck?.ahead(dt, d);
    r.update(dt, { go, steer: -turn, stop, boost, most: fast || boost || this.job?.open || this.race.active || !this.onCampus() ? undefined : LIMIT - 0.5 });
    if (r.bump > 1.5) this.noise.bump(r.bump);
    if (d) {
      this.shake = Math.max(this.shake, d.jolt, d.boosting ? 0.14 : 0);
      d.jolt = 0;
      this.stunts(dt, d);
    }
    if (r.yielding && r.v < 1 && this.toastT <= 0) this.toast('前面有人，等一等或者绕过去', 1.5);
    this.pos.copy(r.body.pos); this.floorY = r.body.pos.y > 0.3 ? r.body.pos.y : 0; this.yaw = r.body.yaw; this.speed = Math.abs(r.v);
    const kmh = Math.abs(r.v) * 3.6;
    const rushAlpha = THREE.MathUtils.clamp((kmh - 82) / 68 + (r.boosting ? 0.32 : 0) + (this.raceStatus?.slipstream ?? 0) * 0.35, 0, 0.88);
    this.setRush(rushAlpha > 0.02 ? rushAlpha.toFixed(2) : '0');
    const h = this.hero; h.clip = 'ride'; h.rate = 0; h.phase = 0; h.yaw = r.body.yaw; h.pos.copy(r.body.pos); h.tip = r.body.lie; if (r.car) h.pos.y = -50;
    const kp = this.w.people.keep; kp.x = this.pos.x; kp.z = this.pos.z; kp.r = r.car ? Math.max(2.5, r.half + 0.5) : 1;
    this.noise.drive(r.car ? 'car' : 'bike', r.v, Math.max(0, go) + (r.boosting ? 0.5 : 0), r.body.kind === 5, r.body.kind === 6);
    this.noise.nitro(r.boosting);
  }
  /** slipping out: what the people on patrol make of it */
  private sneak(dt: number) {
    if (this.ready) return;
    const n = this.patrol.update(dt, this.pos, this.floorY, this.speed, this.crowd); this.patrol.show(this.w.camera); if (n === 'spotted') { this.noise.bump(6); this.toast('被发现了！快跑，躲到他们看不见的地方', 3); } else if (n === 'shaken') this.toast('甩掉了，继续溜', 2.5);
    else if (n === 'caught') { const cost = Math.min(this.saved.credit, 15); this.saved.credit -= cost; this.save(); this.noise.fail(); this.failed('被抓到了', `逃课未遂，学分 −${cost}。${this.step ? '可以从上一个地点接着来' : '可以马上重来'}`); }
  }
  private onCampus() {
    const x = this.pos.x + 215, y = this.pos.z + 330; let c = false; for (let i = 0, j = CAMPUS_POLY.length - 1; i < CAMPUS_POLY.length; j = i++) { const [xi, yi] = CAMPUS_POLY[i], [xj, yj] = CAMPUS_POLY[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c;
  }
  private guards(dt: number) {
    this.whistleCd = Math.max(0, this.whistleCd - dt); this.pardon = Math.max(0, this.pardon - dt); this.paper(dt); const h = this.hunt, r = this.ride, inside = this.indoors(), here = this.onCampus();
    if (this.frame % 10 === 0) { let n = 0; if (!r && !this.flying && !this.skyMode) for (const q of this.w.people.list) if (q.pose !== 'sit' && Math.abs(q.pos.x - this.pos.x) < 3.2 && Math.abs(q.pos.z - this.pos.z) < 3.2 && !h.list.some(g => g.body === q) && !this.patrol.list.some(g => g.body === q)) n++; this.crowd = n >= 2 && this.speed < 3.5; }
    if (r && r.bump > 2 && this.simTime - this.slips.knockAt > 1) { this.slips.knocks++; this.slips.knockAt = this.simTime; }
    if (this.job?.sneak || this.race.active) { this.chopper.update(dt, 0, this.pos, true); this.$('#g-siren').classList.remove('on'); return; }
    const quick = !!r && here && !this.job?.open && Math.abs(r.v) > LIMIT;
    if (quick) { if (!this.stars && h.score < 1 && !this.pardon && this.toastT <= 0) this.toast('校内限速 23 公里，松开 Shift 就不会引来保安', 2.5); this.addWanted(dt * 4, '校内超速，保安正在赶来！', 2); } else if (!this.stars) h.score = Math.max(0, h.score - dt * 3);
    const ch = this.chopper.update(dt, this.stars, this.pos, inside);
    this.$('#g-siren').classList.toggle('on', ch.illuminated);
    if (ch.active && !this.flying) this.noise.rotor(THREE.MathUtils.clamp(0.45 - ch.dist * 0.004, 0.1, 0.35), 0.85);
    const me: Runner = { pos: this.pos, floorY: this.floorY, speed: this.speed, indoors: inside, crowd: this.crowd, onCampus: here, ride: r }, peak = h.peak;
    for (const e of h.update(dt, me, this.w.camera)) {
      if (e.k === 'lost') this.toast('他们跟丢了！躲好，别进黄圈里的视线', 3);
      if (e.k === 'found') { this.noise.bump(6); this.toast('又被看见了，快跑！', 2.4); }
      if (e.k === 'bikes') this.toast('骑车的保安也来了，走小路、进楼能甩掉他', 3.5);
      if (e.k === 'dodged') { this.focus = Math.min(1, this.focus + 0.15); this.noise.nearMiss(); this.toast('漂亮，晃过去了！专注 +15%', 1.8); }
      if (e.k === 'fewer') { this.noise.ping(); this.toast(`搜寻的人少了，还剩 ${e.stars}★`, 2.4); }
      if (e.k === 'escaped') { this.chopper.clearRoadblocks(); this.chase?.clearInterceptors(); this.$('#g-siren').classList.remove('on'); this.escaped(e.peak, e.time, e.earnest); }
      if (e.k === 'caught' && !this.flying && !this.jetFlying && !this.skyMode) { this.caught(peak); break; }
    }
    h.after(this.pos); if (!h.stars) h.learn(this.pos.x, this.pos.z);
    const near = h.stars && !h.searching ? h.list.reduce((m, g) => g.sees ? Math.min(m, g.near) : m, 99) : 99; if (near < 9 && (this.beat -= dt) <= 0) { const k = 1 - near / 9; this.beat = 0.95 - 0.45 * k; this.noise.heart(k); }
  }
  /** nobody is after him any more */
  private escaped(peak: number, time: number, earnest: boolean) {
    this.saved.stats.escaped = Math.max(this.saved.stats.escaped, earnest ? peak : 0); this.noise.pass();
    if (this.job?.steps[this.step]?.do === 'escape') { this.save(); this.aim(this.step + 1); return; }
    this.phone.tell(`甩掉了保安，最高 ${peak} 星`); const pay = !earnest || this.simTime - this.escapedAt < 90 ? 0 : [0, 4, 8, 15, 24, 36][peak]; if (pay) { this.escapedAt = this.simTime; this.saved.credit += pay; } this.save(); this.checkAchievements();
    if (pay) this.title('成功脱身', `最高 ${peak}★，周旋了 ${clock(time)}　学分 +${pay}`); else this.toast('保安都回去了', 3);
  }
  private caught(peak: number) {
    if (this.bustedT > 0) return;
    const r = this.ride, job = this.job, s = job?.steps[this.step], drill = s?.do === 'escape', lost = drill || !!job?.made && job.steps.some(q => q.do === 'alarm'), fine = drill ? 0 : Math.min(this.saved.credit, 10 + peak * 5);
    this.clearWanted(); this.pardon = 8; if (r) { r.halt(); this.dismount(true); } this.halt();
    if (drill) { this.noise.fail(); this.failed('演练结束', `坚持了 ${clock(this.hunt.time)}，被保安拦下。可以马上重来`); return; }
    this.saved.credit -= fine; this.save();
    this.phone.tell(`被巡逻队拦下${fine ? `，保释金 −${fine} 学分` : ''}`);
    if (lost && this.job === job) this.failed('被拦下了', `东西被没收了，保释金 −${fine} 学分。可以马上重来`);
    this.calm(); this.setSlowMo(false, true); this.setWheel(false);
    this.noise.busted();
    this.bustedT = 2.4;
    document.body.classList.add('busted');
    const bEl = this.$('#g-busted');
    bEl.querySelector('span')!.textContent = fine ? `安保拦截 · 保释金 −${fine} 学分 · 即将送回西大门` : '安保拦截 · 即将送回西大门';
    bEl.classList.add('on');
  }

  /* ---- camera ---- */
  private steer(dt: number) {
    const cam = this.w.camera, r = this.ride, fl = this.flying, jf = this.jetFlying, sky = !!this.skyMode, first = !this.away, inside = !r && !fl && !jf && !sky && !!this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z), calm = this.steady; this.idleLook += dt;
    if (jf) {
      // Dedicated OpenSkyFlight-style 6-DOF Fighter Jet Camera (Zero Gimbal Lock!)
      const st = this.jet.state;
      const freeLook = this.keys.has('AltLeft') || this.keys.has('AltRight');
      if (first) {
        // First-Person Pilot Eye inside sculpted golden bubble canopy (-Z forward body frame)
        const gSag = THREE.MathUtils.clamp(-(st.gLoad - 1) * 0.014, -0.1, 0.05);
        const eyeOff = new THREE.Vector3(0, 1.12 + gSag, -3.55).applyQuaternion(st.quaternion);
        cam.position.copy(st.pos).add(eyeOff);
        cam.quaternion.copy(st.quaternion);
      } else if (freeLook) {
        const q = new THREE.Euler(this.tilt, this.look, 0, 'YXZ');
        const reach = this.away === 2 ? 28 : 19.5;
        const back = new THREE.Vector3(0, 0, 1).applyEuler(q);
        cam.position.copy(st.pos).addScaledVector(back, reach);
        cam.position.y += 2.6;
        cam.quaternion.setFromEuler(q);
      } else if (st.controlMode === 'mouse') {
        // War Thunder / OpenSkyFlight Mouse-Aim horizon-leveled spring chase camera looking along aim circle
        const inst = st.instructor;
        const dYaw = Math.atan2(Math.sin(inst.yaw - this.jetCamYaw), Math.cos(inst.yaw - this.jetCamYaw));
        this.jetCamYaw += dYaw * (1 - Math.exp(-dt * 8.5));
        this.jetCamPitch += (inst.pitch - this.jetCamPitch) * (1 - Math.exp(-dt * 8.5));
        const boomQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.jetCamPitch - 0.07, this.jetCamYaw, 0, 'YXZ'));
        const dist = (this.away === 2 ? 27 : 19.5) + st.reheat * 3.2;
        const offset = new THREE.Vector3(0, 3.2, dist).applyQuaternion(boomQ);
        cam.position.copy(st.pos).add(offset);
        cam.quaternion.copy(boomQ);
        this.look = this.jetCamYaw;
        this.tilt = this.jetCamPitch - 0.07;
      } else {
        // Direct 6-DOF Stick mode: full quaternion-attached spring chase (follows airframe through 360° loops & rolls!)
        this.jetCamQuat.slerp(st.quaternion, 1 - Math.exp(-dt * 8.2));
        const dist = (this.away === 2 ? 27 : 19.5) + st.reheat * 3.2;
        const offset = new THREE.Vector3(0, 3.2, dist).applyQuaternion(this.jetCamQuat);
        cam.position.copy(st.pos).add(offset);
        cam.quaternion.copy(this.jetCamQuat);
      }
      if (!calm && this.shake > 0.01) {
        const sh = sampleCameraShake(this.shake, this.simTime || this.frame * 0.016);
        cam.rotateX(sh.pitch); cam.rotateY(sh.yaw); cam.rotateZ(sh.roll);
        this.shake *= Math.exp(-dt * 5.2);
      }
      // Subtle high-G / transonic buffet vibration
      if (!calm && !st.grounded && (Math.abs(st.gLoad) > 6.5 || (st.mach > 0.94 && st.mach < 1.06))) {
        const buf = Math.max(0, Math.abs(st.gLoad) - 6.5) * 0.0012 + (st.mach > 0.94 && st.mach < 1.06 ? 0.0022 : 0);
        cam.rotateX((Math.random() - 0.5) * buf);
        cam.rotateZ((Math.random() - 0.5) * buf);
      }
      let fov = (first ? 68 : 62) + Math.min(18, st.mach * 14) + st.reheat * 7;
      if (cam.aspect < 1) fov = Math.max(fov, Math.min(86, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov * 0.4)) / cam.aspect))));
      if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
      this.w.people.hero = null;
      return;
    }
    if (this.bustedT > 0) this.look += dt * 0.48;
    if (r && this.idleLook <= dt) this.hold = Math.abs(turnTo(this.look, r.body.yaw + Math.PI)) > 0.6 ? 1.8 : 0.7; // a real look aside is left alone for longer than a nudge of the mouse
    const behind = !!r && this.idleLook > this.hold && Math.abs(r.v) > 0.8; if (!behind) this.swing = 0;
    if (r && first && !behind && this.seat === r) this.look += turnTo(this.nose, r.body.yaw); // whoever looks out of the side window goes round with the car
    this.seat = r; this.nose = r?.body.yaw ?? 0;
    if (jf && (first || this.idleLook > 0.9)) {
      this.look += turnTo(this.look, this.jet.state.yaw + Math.PI) * (1 - Math.exp(-dt * 4.5));
      const wantTilt = THREE.MathUtils.clamp(this.jet.state.pitch * 0.65 - (first ? 0.02 : 0.12), -0.95, 0.95);
      this.tilt += (wantTilt - this.tilt) * (1 - Math.exp(-dt * 4.2));
    } else if (fl && (first || this.idleLook > 1.2)) this.look += turnTo(this.look, this.flight.state.yaw + Math.PI) * (1 - Math.exp(-dt * 2.8));
    else if (behind && calm) this.look += this.round(turnTo(this.look, r!.body.yaw + Math.PI), dt, first); // backing out does not turn the whole view about
    else if (r && behind) this.look += turnTo(this.look, r.body.yaw + (r.v < -0.8 && r.car ? 0 : Math.PI)) * (1 - Math.exp(-dt * (first ? 6.5 : 3.4)));
    const base = jf ? this.jet.state.pos.y : fl ? this.flight.state.pos.y : sky ? this.pos.y : r && !r.car ? this.hero.pos.y : r ? r.body.pos.y : this.floorY < 0.05 ? this.hero.pos.y : this.floorY;
    const up = !r && !fl && !jf && !sky && this.air ? Math.max(0, this.hero.pos.y - (this.floorY < 0.05 ? this.w.people.ground(this.pos.x, this.pos.z, 0.4) : this.floorY)) : 0;
    const carSeatY = r?.car ? (r.body.kind === 6 ? 2.18 : r.body.kind === 5 ? 1.06 : 1.28) : 1.5;
    const tall = (jf ? (first ? 1.05 : 2.6) : fl ? (first ? 1.55 : 2.2) : sky ? 1.5 : r ? (first ? carSeatY : r.car ? (r.body.kind === 6 ? 2.35 : 1.55) : 1.5) : first ? 1.6 : 1.48) - (calm ? 0 : this.dip);
    const goal = new THREE.Vector3(this.pos.x, Math.max(base, 0) + (this.floorY < 0.05 ? 0 : up) + tall - (calm ? Math.min(up * 0.6, 0.35) : 0), this.pos.z);
    if (first && jf) {
      goal.x += Math.sin(this.jet.state.yaw) * 3.1;
      goal.z += Math.cos(this.jet.state.yaw) * 3.1;
    } else if (first && fl) {
      goal.x += Math.sin(this.flight.state.yaw) * 1.45;
      goal.z += Math.cos(this.flight.state.yaw) * 1.45;
    } else if (first && r?.car) {
      const foff = r.body.kind === 6 ? r.half * 0.72 : r.half * 0.12;
      goal.x += Math.sin(r.body.yaw) * foff;
      goal.z += Math.cos(r.body.yaw) * foff;
    }
    const jumped = this.head.distanceToSquared(goal) > (jf ? 900 : 49); if (jumped) this.head.copy(goal); this.head.x = goal.x; this.head.z = goal.z; this.head.y += (goal.y - this.head.y) * (1 - Math.exp(-dt * (first || jf ? 20 : calm ? 8 : 12)));
    const q = new THREE.Euler(this.tilt, this.look, 0, 'YXZ'), back = new THREE.Vector3(0, 0, 1).applyEuler(q), right = new THREE.Vector3(1, 0, 0).applyEuler(q);
    let reach = jf ? 18.5 : fl ? 12.5 : sky ? 6.2 : r ? (r.car ? (r.body.kind === 6 ? 9.2 : 6.4) : 3.9) : inside ? 2.3 : 3.2; if (this.away === 2) reach *= 1.55; if (r instanceof Drive && r.airborne && Math.hypot(r.turned.x, r.turned.z) > 0.4) reach += 3.6; /* room to see a flip */ if (first) reach = 0;
    const from = this.head.clone(); if (!r && !fl && !jf && !sky && !first) { const o = inside ? 0.22 : 0.34, p = new THREE.Vector3(); let w = 0; while (w < o && this.clear(p.copy(from).addScaledVector(right, w + 0.2))) w += 0.04; w = Math.min(w, o); this.beside = w < this.beside && !calm ? w : calm && w < this.beside ? Math.max(w, Math.min(w + 0.12, this.beside + (w - this.beside) * (1 - Math.exp(-dt * 7)))) : this.beside + (w - this.beside) * (1 - Math.exp(-dt * 5)); from.addScaledVector(right, this.beside); }
    let far = 0; const p = new THREE.Vector3();
    if (jf || fl || sky) far = reach;
    else if (calm) far = this.room(from, back, reach);
    else { while (far < reach) { p.copy(from).addScaledVector(back, far + 0.12 + 0.2); if (!this.clear(p)) break; far += 0.12; } far = Math.min(far, reach); }
    if (r && !first) { const up2 = Math.max(0, 0.75 - far / reach) * (r.car ? 2.4 : 1.1); this.lift += (up2 - this.lift) * (1 - Math.exp(-dt * 6)); if (this.lift > 0.02 && this.clear(p.copy(from).setY(from.y + this.lift + 0.2))) from.y += this.lift; } else this.lift = 0;
    if (calm && !jf && !fl && !sky) this.draw3(dt, far, from, reach, jumped, inside); else this.arm = far < this.arm ? far : /* never through a wall, not even for a moment */ this.arm + (far - this.arm) * (1 - Math.exp(-dt * 4)); if (first) this.arm = 0;
    cam.position.copy(from).addScaledVector(back, this.arm); if (first && !r?.car && !fl && !jf) cam.position.add(new THREE.Vector3(-Math.sin(this.look), 0, -Math.cos(this.look)).multiplyScalar(0.12)); cam.quaternion.setFromEuler(q);
    if (calm) this.shake = 0;
    if (this.shake > 0.01) {
      const sh = sampleCameraShake(this.shake, this.simTime || this.frame * 0.016);
      cam.rotateX(sh.pitch); cam.rotateY(sh.yaw); cam.rotateZ(sh.roll); cam.position.y += sh.dy;
      this.shake *= Math.exp(-dt * 5.2);
    }
    const kmh = r ? Math.abs(r.v) * 3.6 : 0;
    const speedFov = kmh > 60 ? 6 + Math.min(20, (kmh - 60) / 6) : Math.min(6, kmh * 0.1);
    let fov = jf ? 64 + Math.min(22, this.jet.state.speed * 0.14) + (this.jet.state.afterburner ? 8 : 0)
      : fl ? 62 + Math.min(14, this.flight.state.speed * 0.25) + (this.flight.state.boosting ? 6 : 0)
      : sky ? (this.skyMode === 'chute' ? 58 : 70)
      : calm ? (r && first ? 62 : 56) : (r ? (first ? 62 : 56) + speedFov + (r.boosting ? 7 : 0) : 54) + (!r && (this.speed > 4 || this.hook?.zipTarget) ? 5 : 0);
    if (cam.aspect < 1) fov = Math.max(fov, Math.min(84, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov * 0.4)) / cam.aspect))));
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    this.gone = this.arm < (this.gone ? 0.85 : 0.7); this.w.people.hero = first || (this.gone && !r && !sky) || r?.car || fl || jf ? null : this.hero;
  }
  /** steady view: the angle to turn by in this picture. It starts and ends softly and never goes round faster than 50° a second, however the vehicle jerks about */
  private round(to: number, dt: number, seat = false) { const w = seat ? 8 : 5, most = seat ? 1.6 : 0.87, /* from the driver's seat it has to keep up with the car */ off = THREE.MathUtils.clamp(to, -most / w * 2, most / w * 2); this.swing += (w * w * off - 2 * w * this.swing) * dt; return this.swing * dt; }
  /** steady view: how far the camera can stand back that way. A trunk or a lamp post is no wall: the camera stays behind it instead of jumping in front and back again */
  private room(from: THREE.Vector3, back: THREE.Vector3, reach: number) {
    const p = _p, at = (d: number) => this.clear(p.copy(from).addScaledVector(back, d + 0.2)), step = 0.15, n = Math.max(1e-3, Math.hypot(back.x, back.z)), sx = back.z / n * 0.45, sz = -back.x / n * 0.45;
    let d = 0; while (d < reach) {
      const e = Math.min(reach, d + step); if (at(e)) { d = e; continue; }
      if (this.floorY < 0.6 && e + 0.6 < reach && at(e + 0.6)) { p.copy(from).addScaledVector(back, e + 0.3); const x = p.x, z = p.z; if (this.clear(p.set(x + sx, p.y, z + sz)) && this.clear(p.set(x - sx, p.y, z - sz)) && !this.w.levels.where(x, 0.1, z)) { d = e + 0.6; continue; } }
      let a = d, b = e; for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (at(m)) a = m; else b = m; } return a; // to the centimetre, so that it does not go in steps along a wall
    } return reach;
  }
  /** steady view: the camera comes closer in good time, because it also looks to where it will be in a moment and, indoors, to both sides; it draws back late and slowly */
  private draw3(dt: number, far: number, from: THREE.Vector3, reach: number, jumped: boolean, inside: boolean) {
    let to = far; if (inside && reach > 0) for (const [a, more] of [[0.2, 0.15], [0.45, 0.5]]) for (const s of [-a, a]) to = Math.min(to, this.room(from, _b.set(0, 0, 1).applyEuler(_e.set(this.tilt, this.look + s, 0, 'YXZ')), reach) + more);
    if (jumped || !reach) { this.arm = to; this.wait4 = 0; this.was.copy(this.pos); return; }
    const p = _b.copy(from).addScaledVector(_v.set(this.pos.x - this.was.x, 0, this.pos.z - this.was.z), 0.35 / Math.max(dt, 1e-3)); this.was.copy(this.pos); if (this.clear(p)) to = Math.min(to, this.room(p.clone(), _v.set(0, 0, 1).applyEuler(_e.set(this.tilt, this.look, 0, 'YXZ')).clone(), reach) + 0.1); // and to where it will be in a moment
    if (to < this.arm - 0.02) { this.wait4 = 0.7; this.arm = Math.min(far + 0.12, this.arm - Math.min(4 * dt, (this.arm - to) * (1 - Math.exp(-dt * 5)))); } else if ((this.wait4 -= dt) <= 0) this.arm += (to - this.arm) * (1 - Math.exp(-dt * 1.6));
  }
  private clear(p: THREE.Vector3) {
    if (p.y < 0.25) return false; const o = this.w.levels.open(p.x, this.floorY, p.z); if (!o) return false; if (o === 'in') return this.w.levels.view(p.x, this.floorY, p.z, p.y - this.floorY);
    if (this.floorY > 1.2 && p.y > this.floorY + 2.6 && this.w.roofs.at(p.x, p.z) > p.y) return false;
    return !(this.w.grid.tall(p.x, p.z) && (p.y < 2.5 || this.w.roofs.at(p.x, p.z) > p.y));
  }
  /** a point ahead of the figure: shadows are drawn finest there */
  ahead(d: number) { return new THREE.Vector3(this.pos.x - Math.sin(this.look) * d, 0, this.pos.z - Math.cos(this.look) * d); }

  /* ---- screen ---- */
  private put(sel: string, html: string) { if (this.text.get(sel) === html) return; this.text.set(sel, html); const e = this.$(sel); e.innerHTML = html; e.classList.toggle('empty', !html); }
  private toast(html: string, sec = 3) { if (this.phone.open) { this.phone.say(html); return; } this.put('#g-toast', html); this.toastT = sec; }
  private title(a: string, b: string) { const big = this.$('#g-big'); big.querySelector('b')!.textContent = a; big.querySelector('span')!.textContent = b; big.classList.add('on'); this.motion.popTitle(big); this.ui.classList.add('titled'); this.bigT = Math.max(4.6, 2 + b.length * 0.13); }
  private fact(a: string, b: string) { this.$('#g-fact b').textContent = a; this.$('#g-fact span').textContent = b; const f = this.$('#g-fact'); f.classList.add('on'); clearTimeout(+(f.dataset.t ?? 0)); f.dataset.t = String(setTimeout(() => f.classList.remove('on'), 11000)); }
  private where(): string {
    const w = this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z); if (w) return `${w.plan.hull.name}　${FLOORS[w.cell.f]}楼${w.cell.name || w.cell.board ? '　' + (w.cell.name || w.cell.board) : ''}`;
    const x = this.pos.x, z = this.pos.z;
    if (x > AIRBASE.runwayX - 95 && x < AIRBASE.runwayX + 140 && z > AIRBASE.runwayZMin - 80 && z < AIRBASE.runwayZMax + 80) return '🛫 太和航空基地 · 1.6km 跑道';
    if (Math.abs(x) > 540 || Math.abs(z) > 540) return '🛣️ 太和环城超跑高速';
    let best = '', bd = 62; if (x > wx(-3) && x < wx(27)) return '国泰路'; for (const p of POIS) if (p.label) { const d = Math.hypot(p.label[0] - x, p.label[2] - z); if (d < bd) { bd = d; best = p.name; } } return best || (x > wx(345) ? '观音堂街' : '太和县城');
  }
  private blips(): Blip[] {
    const out: Blip[] = this.w.traffic.all.filter(v => !(v.flags & 1) && v !== this.ride?.body).slice(-READY.length - 4).map(v => ({
      x: v.pos.x, z: v.pos.z,
      kind: v.kind === 5 ? 'sport' : v.kind === 6 ? 'bus' : isCar(v.kind) ? 'car' : 'bike',
    }));
    if (!this.flying) out.push({ x: this.flight.state.pos.x, z: this.flight.state.pos.z, kind: 'heli' });
    if (!this.jetFlying) out.push({ x: this.jet.state.pos.x, z: this.jet.state.pos.z, kind: 'jet' });
    out.push({ x: AIRBASE.runwayX, z: AIRBASE.jetSpawn.z, kind: 'airbase' });
    if (this.chopper.active) out.push({ x: this.chopper.pos.x, z: this.chopper.pos.z, kind: 'chopper' });
    if (this.flying || this.skyMode) for (const r of SKY_RINGS) out.push({ x: wx(r.sx), z: wz(r.sy), kind: 'ring' });
    if (this.jetFlying) for (const r of JET_RINGS) out.push({ x: r.x, z: r.z, kind: 'ring' });
    if (this.raceStatus?.active) {
      for (const rv of this.raceStatus.rivals) out.push({ x: rv.x, z: rv.z, kind: 'rival' });
      if (this.raceStatus.nextGate) out.push({ x: this.raceStatus.nextGate[0], z: this.raceStatus.nextGate[1], kind: 'goal' });
    }
    for (const r of RAMPS) out.push({ x: wx(r.sx), z: wz(r.sy), kind: 'ramp' });
    for (const r of HIGHWAY_RAMPS) out.push({ x: r.x, z: r.z, kind: 'ramp' });
    for (const f of FEATS) if (f.kind !== 'jump') out.push({ x: f.x, z: f.z, kind: f.kind });
    if (!this.job) for (const f of this.fair?.spots() ?? []) out.push({ x: f.x, z: f.z, kind: 'bowl' });
    out.push({ x: wx(-28), z: wz(340), kind: 'wreck' }, { x: wx(YARD[0]), z: wz(YARD[1]), kind: 'wreck' }, { x: wx(349), z: wz(75), kind: 'wreck' });
    if (!this.job) for (const m of MISSIONS) if (this.open(m) && !(m.id in this.saved.done)) { const [x, z] = this.place(m.start); out.push({ x, z, kind: 'start' }); }
    for (const c of this.left) out.push({ x: c.x, z: c.z, kind: 'item' });
    for (const w of this.patrol.list) out.push({ x: w.pos.x, z: w.pos.z, kind: 'watch', yaw: w.body.yaw });
    for (const g of this.hunt.list) if (g.mode !== 'leave') out.push({ x: g.pos.x, z: g.pos.z, kind: g.bike ? 'rider' : 'watch', yaw: g.body.yaw });
    if (this.hunt.searching) out.unshift({ x: this.hunt.last[0], z: this.hunt.last[1], kind: 'search', r: this.hunt.round });
    for (const bay of SPRAY_BAYS) out.push({ x: bay.x, z: bay.z, kind: 'spray' });
    for (const ic of this.chase?.interceptors ?? []) out.push({ x: ic.v.pos.x, z: ic.v.pos.z, kind: 'interceptor', yaw: ic.v.yaw });
    if (this.events?.current) {
      const ev = this.events.current;
      const ex = ev.state === 'running' && ev.finishX !== undefined ? ev.finishX : ev.x;
      const ez = ev.state === 'running' && ev.finishZ !== undefined ? ev.finishZ : ev.z;
      out.push({ x: ex, z: ez, kind: 'event' });
    }
    if (this.pin) out.push({ x: this.pin[0], z: this.pin[1], kind: 'pin' });
    if (this.goal) out.push({ x: this.goal.x, z: this.goal.z, kind: 'goal' });
    return out;
  }
  private draw(dt: number) {
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.put('#g-toast', '');
    if (this.bigT > 0 && (this.bigT -= dt) <= 0) { this.$('#g-big').classList.remove('on'); this.ui.classList.remove('titled'); }
    if (this.stuntT > 0 && (this.stuntT -= dt) <= 0) this.$('#g-stunt').classList.remove('on');
    if (this.again && (this.againT -= dt) <= 0) this.again = null;
    const farOut = Math.abs(this.pos.x) > 480 || Math.abs(this.pos.z) > 480;
    const mapScale = this.jetFlying ? 0.22 : this.flying ? 0.48 : this.ride?.car ? (farOut ? 0.45 : 1.0) : this.ride ? 1.35 : this.inner && this.indoors() ? 5 : farOut ? 0.85 : 1.8;
    if (this.frame % 2) this.map.small(this.$('#g-map canvas') as HTMLCanvasElement, this.pos.x, this.pos.z, this.north ? 0 : this.look, this.yaw + Math.PI, mapScale, this.way, this.blips());
    // Smooth Focus bar update
    const fw = this.$('#g-focus-wrap');
    fw.classList.toggle('on', this.slowMoOn);
    (this.$('#g-focus-bar i') as HTMLElement).style.width = `${Math.round(this.focus * 100)}%`;
    // 30Hz Aerospace 6-DOF Holographic Fighter Jet HUD (Projected FPM, Nose Cross, Mouse-Aim Reticle, AoA & 3° ILS)
    if (this.frame % 2 === 0) {
      const jhud = this.$('#g-jet-hud');
      if (this.jetFlying) {
        const st = this.jet.state;
        const kmh = Math.round(st.iasKmh);
        const agl = Math.max(0, Math.round(st.agl));
        const vsi = Math.round(st.vsiMs);
        const hdg = Math.round(st.headingDeg) % 360;
        const rollDeg = ((-st.roll * 180) / Math.PI).toFixed(1);
        const pitchDeg = (st.pitch * 180) / Math.PI;
        const pitchPx = (pitchDeg * 3.4).toFixed(1);
        const thrPct = Math.round(THREE.MathUtils.clamp(st.throttle, 0, 1) * 100);
        const pullUp = !st.grounded && agl < 28 && st.vsiMs < -12;
        const sup = st.mach >= 1.0;

        // Project 3D world directions into HUD SVG coordinates (620×390 centered at 310,192)
        const cam = this.w.camera;
        const projDir = (d: THREE.Vector3): [number, number] | null => {
          const p = _p.copy(cam.position).addScaledVector(d, 600).project(cam);
          if (p.z > 1) return null;
          return [THREE.MathUtils.clamp(310 + p.x * 310, 178, 442), THREE.MathUtils.clamp(192 - p.y * 195, 82, 302)];
        };
        const noseDir = _v.set(0, 0, -1).applyQuaternion(st.quaternion);
        const nosePt = projDir(noseDir) ?? [310, 192];
        const velDir = st.speed > 5 ? _b.copy(st.vel).divideScalar(st.speed) : noseDir;
        const fpmPt = projDir(velDir) ?? nosePt;
        const aimPt = st.controlMode === 'mouse' ? (projDir(st.aimDir) ?? [310, 192]) : null;

        // Magnetic compass ticks centered on true heading (000° = N / Runway 36)
        const cBase = Math.floor(hdg / 10) * 10;
        let ticks = '';
        for (let off = -40; off <= 40; off += 10) {
          const deg = ((cBase + off) % 360 + 360) % 360;
          const x = 310 + ((cBase + off - hdg) * 3.4);
          if (x < 170 || x > 450) continue;
          const lbl = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
          ticks += `<line x1="${x.toFixed(1)}" y1="42" x2="${x.toFixed(1)}" y2="${deg % 30 === 0 ? 52 : 48}" stroke="#4ade80" stroke-width="1.4"/>`;
          if (deg % 30 === 0) ticks += `<text x="${x.toFixed(1)}" y="36" fill="#4ade80" font-size="11" text-anchor="middle" font-weight="700">${lbl}</text>`;
        }

        // Pitch ladder rungs (-40..+40 deg)
        let rungs = `<line x1="-118" y1="0" x2="-22" y2="0" stroke="#4ade80" stroke-width="1.8"/><line x1="22" y1="0" x2="118" y2="0" stroke="#4ade80" stroke-width="1.8"/>`;
        for (const deg of [-40, -30, -20, -10, 10, 20, 30, 40]) {
          const y = (-deg * 3.4).toFixed(1);
          const dash = deg < 0 ? ' stroke-dasharray="6 4"' : '';
          const tip = deg > 0 ? 7 : -7;
          rungs += `<path d="M-64 ${y}h34v${tip} M64 ${y}h-34v${tip}" fill="none" stroke="#4ade80" stroke-width="1.35"${dash}/><text x="-70" y="${Number(y) + 4}" fill="#4ade80" font-size="10" text-anchor="end">${Math.abs(deg)}</text><text x="70" y="${Number(y) + 4}" fill="#4ade80" font-size="10" text-anchor="start">${Math.abs(deg)}</text>`;
        }

        // Virtual 3° ILS Approach Guidance & 4-Light PAPI when aligned with Runway 36 / 18
        let ilsSvg = '';
        if (st.approach.active && !st.grounded) {
          const ap = st.approach;
          const dx = (-ap.locDev * 44).toFixed(1);
          const dy = (ap.glideDev * 34).toFixed(1);
          const papiDots = [0, 1, 2, 3].map(i => `<circle cx="${292 + i * 12}" cy="332" r="3.6" fill="${i < ap.papiRed ? '#ef4444' : '#f8fafc'}" stroke="#052e16" stroke-width="0.8"/>`).join('');
          ilsSvg = `<g opacity="0.9">
            <line x1="264" y1="316" x2="356" y2="316" stroke="#38bdf8" stroke-width="1" stroke-dasharray="3 3"/>
            <line x1="310" y1="292" x2="310" y2="326" stroke="#38bdf8" stroke-width="1" stroke-dasharray="3 3"/>
            <polygon points="${310 + Number(dx)},${312 + Number(dy) * 0.35} ${315 + Number(dx)},${316 + Number(dy) * 0.35} ${310 + Number(dx)},${320 + Number(dy) * 0.35} ${305 + Number(dx)},${316 + Number(dy) * 0.35}" fill="#38bdf8"/>
            ${papiDots}
            <text x="310" y="347" fill="#38bdf8" font-size="9.5" font-weight="800" text-anchor="middle">ILS RWY ${ap.runway} · ${Math.round(ap.distM)}m · PAPI</text>
          </g>`;
        }

        const warnSvg = pullUp
          ? `<g class="jh-warn"><rect x="236" y="278" width="148" height="24" rx="3" fill="rgba(220,38,38,0.28)" stroke="#ef4444" stroke-width="1.6"/><text x="310" y="295" fill="#fca5a5" font-size="13" font-weight="900" text-anchor="middle">PULL UP · 拉起!</text></g>`
          : sup
            ? `<text x="310" y="295" fill="#facc15" font-size="13" font-weight="900" text-anchor="middle" letter-spacing="2">⚡ SUPERSONIC MACH ${st.mach.toFixed(2)}</text>`
            : '';

        const aimSvg = aimPt
          ? `<g transform="translate(${aimPt[0].toFixed(1)} ${aimPt[1].toFixed(1)})" stroke="#38bdf8" fill="none" stroke-width="1.6">
              <circle r="15" stroke-dasharray="5 4" stroke-opacity="0.9"/>
              <circle r="1.8" fill="#38bdf8"/>
            </g>`
          : '';

        const gearLbl = st.gearPos > 0.96 ? 'GEAR DN' : st.gearPos < 0.04 ? 'GEAR UP' : 'GEAR MOV';
        const thrLbl = st.airbrake > 0.1 ? 'AIRBRAKE' : st.afterburner ? `AB ${Math.round(st.reheat * 100)}%` : `THR ${thrPct}%`;

        jhud.innerHTML = `<svg viewBox="0 0 620 390">
          <defs><clipPath id="jh-clip"><rect x="170" y="74" width="280" height="220"/></clipPath></defs>
          <line x1="170" y1="52" x2="450" y2="52" stroke="#4ade80" stroke-width="1" stroke-opacity="0.55"/>
          ${ticks}
          <polygon points="310,53 305,61 315,61" fill="#4ade80"/>
          <rect x="286" y="62" width="48" height="17" rx="2" fill="rgba(6,24,14,0.45)" stroke="#4ade80" stroke-width="1.2"/>
          <text x="310" y="74" fill="#86efac" font-size="11" font-weight="800" text-anchor="middle">${String(hdg).padStart(3, '0')}°</text>
          <g clip-path="url(#jh-clip)"><g transform="translate(310 192) rotate(${rollDeg}) translate(0 ${pitchPx})">${rungs}</g></g>
          <!-- Projected Airframe Nose Waterline Cross -->
          <g transform="translate(${nosePt[0].toFixed(1)} ${nosePt[1].toFixed(1)})" stroke="#86efac" fill="none" stroke-width="1.4" stroke-opacity="0.72">
            <path d="M-12 0h7l5 4l5-4h7"/>
          </g>
          <!-- Projected True Velocity Vector / Flight Path Marker (-o-) -->
          <g transform="translate(${fpmPt[0].toFixed(1)} ${fpmPt[1].toFixed(1)})" stroke="#4ade80" fill="none" stroke-width="1.9" stroke-linecap="round">
            <circle r="5.5"/>
            <line x1="-17" y1="0" x2="-5.5" y2="0"/><line x1="5.5" y1="0" x2="17" y2="0"/><line x1="0" y1="-11" x2="0" y2="-5.5"/>
          </g>
          ${aimSvg}
          <g fill="#4ade80" font-weight="700">
            <path d="M138 106h12v176h-12" fill="none" stroke="#4ade80" stroke-width="1.5" stroke-opacity="0.75"/>
            <rect x="40" y="174" width="100" height="32" rx="3" fill="rgba(6,24,14,0.48)" stroke="#4ade80" stroke-width="1.5"/>
            <text x="48" y="185" font-size="9" fill="#86efac">IAS KM/H</text>
            <text x="132" y="201" font-size="18" text-anchor="end">${kmh}</text>
            <text x="136" y="224" font-size="11" text-anchor="end" fill="${sup ? '#facc15' : '#4ade80'}">M ${st.mach.toFixed(2)}</text>
            <text x="136" y="241" font-size="11" text-anchor="end" fill="${Math.abs(st.alphaDeg) > 20 ? '#fb923c' : '#4ade80'}">α ${st.alphaDeg.toFixed(1)}°</text>
            <text x="136" y="258" font-size="11" text-anchor="end" fill="${st.gLoad > 6 ? '#ef4444' : st.gLoad > 4 ? '#facc15' : '#4ade80'}">${st.gLoad.toFixed(1)} G</text>
            <text x="136" y="275" font-size="11" text-anchor="end" fill="${st.airbrake > 0.1 ? '#f87171' : st.afterburner ? '#facc15' : '#86efac'}">${thrLbl}</text>
          </g>
          <g fill="#4ade80" font-weight="700">
            <path d="M482 106h-12v176h12" fill="none" stroke="#4ade80" stroke-width="1.5" stroke-opacity="0.75"/>
            <rect x="480" y="174" width="100" height="32" rx="3" fill="rgba(6,24,14,0.48)" stroke="#4ade80" stroke-width="1.5"/>
            <text x="488" y="185" font-size="9" fill="#86efac">ALT AGL</text>
            <text x="572" y="201" font-size="18" text-anchor="end">${agl}m</text>
            <text x="484" y="224" font-size="11">VSI ${vsi >= 0 ? '+' : ''}${vsi}</text>
            <text x="484" y="241" font-size="11" fill="${st.gearPos > 0.04 ? '#facc15' : '#86efac'}">${gearLbl}</text>
            <text x="484" y="258" font-size="11" fill="#38bdf8">${st.controlMode === 'mouse' ? 'MOUSE AIM' : '6DOF STICK'}</text>
            <text x="484" y="275" font-size="11" fill="${st.smokeOn ? '#38bdf8' : '#86efac'}">SMK ${st.smokeOn ? 'ON' : 'OFF'}</text>
          </g>
          ${ilsSvg}
          <text x="310" y="366" fill="#86efac" font-size="10" text-anchor="middle" opacity="0.78">TH-20 6-DOF FBW  ·  RINGS ${this.jet.ringsHit.size}/${JET_RINGS.length}</text>
          ${warnSvg}
        </svg>`;
        jhud.classList.add('on');
      } else if (jhud.classList.contains('on')) {
        jhud.classList.remove('on');
        jhud.innerHTML = '';
      }
    }
    if (this.frame % 4) return;
    this.say(); const r = this.ride, fl = this.flying, jf = this.jetFlying, sky = this.skyMode, a = this.again, m = this.near(), nearJet = !r && !fl && !jf && !sky && this.jet.nearJet(this.pos.x, this.hero.pos.y, this.pos.z), nearHeli = !r && !fl && !jf && !sky && !nearJet && this.flight.nearChopper(this.pos.x, this.hero.pos.y, this.pos.z), v = r || fl || jf || sky || nearJet || nearHeli ? null : this.nearest(), game = !r && !fl && !jf && !sky && !nearJet && !nearHeli && !m && !this.job ? this.fair?.near(this.pos) ?? null : null, ball = !r && !fl && !jf && !sky && !nearJet && !nearHeli && !v && !m && !game ? this.toys?.near(this.hero.pos) : null;
    this.put('#g-place', this.festival.active && !this.indoors() ? `${this.where()} · 🎆 ${this.festival.currentLabel}` : this.where());
    this.motion.rollCredit(this.$('#g-credit'), this.saved.credit);
    if (this.studio.open) {
      const kmh = jf ? this.jet.state.speed * 3.6 : fl ? this.flight.state.speed * 3.6 : r ? Math.abs(r.v) * 3.6 : this.speed * 3.6;
      const dfKg = r ? r.downforceN / 9.81 : 0;
      const gTot = jf ? Math.abs(this.jet.state.gLoad) : r ? Math.hypot(r.gLat, r.gLong) : 0;
      const altM = jf ? this.jet.state.agl : fl ? this.flight.state.agl : this.pos.y;
      this.studio.updateTelemetry(kmh, dfKg, gTot, altM);
    }
    this.put('#g-rank-tag', this.rank().name);
    this.put('#g-clock', this.clockText());
    // GT Racing League HUD
    const rs = this.raceStatus;
    if (rs?.active && rs.spec) {
      const slip = rs.slipstream > 0.12 ? '<span class="r-slip">💨 尾流加速</span>' : '';
      const gateDist = rs.nextGate ? `<span>距下门 ${Math.round(Math.hypot(rs.nextGate[0] - this.pos.x, rs.nextGate[1] - this.pos.z))}m</span>` : '';
      const countHtml = rs.phase === 'count' ? `<div class="r-count">${rs.countNum > 0 ? rs.countNum : 'GO!'}</div>` : '';
      this.put('#g-race', `<div class="r-bar"><span class="r-rank">#${rs.rank}/${rs.total}</span><span>${rs.spec.name}</span><span>第 ${rs.lap}/${rs.laps} 圈</span>${gateDist}<span>${clock(rs.time)}</span>${slip}</div>${countHtml}`);
    } else {
      this.put('#g-race', '');
    }
    // 1-5 star wanted or sneak alert display
    const starEl = this.$('#g-stars');
    if (this.job?.sneak) {
      const heat = this.patrol.alert * 3;
      this.put('#g-stars', heat > 0.02 ? [0, 1, 2].map(i => `<i class="${heat > i ? 'on' : ''}"></i>`).join('') : '');
      starEl.className = heat > 0.02 ? '' : 'empty';
    } else if (this.stars > 0) {
      this.put('#g-stars', [0, 1, 2, 3, 4].map(i => `<i class="${this.stars > i ? 'on' : ''}"></i>`).join(''));
      starEl.classList.toggle('chase', !this.hunt.searching);
      starEl.classList.toggle('evade', this.hunt.searching);
    } else {
      this.put('#g-stars', '');
      starEl.classList.remove('chase', 'evade');
    }
    { const h = this.hunt, hot = h.hold > 0.05, on = h.stars > 0, pct = Math.round((hot ? h.hold : h.searching ? h.cool : 0) * 20) * 5; this.put('#g-chase', on ? `<b>${hot ? '快被拦住了，跑开！' : h.searching ? '搜寻中，躲好' : h.coming && !h.list.some(g => g.sees) ? '保安正在赶来，快离开这里' : '追赶中，甩开视线'}</b>${hot || h.searching ? `<i class="${hot ? 'hot' : ''}"><u style="width:${pct}%"></u></i>` : ''}${h.searching ? h.help.map(t => `<span>${t}</span>`).join('') : ''}${this.fingers || r ? '' : `<span>T 纸团 ${this.pellets}</span>`}` : this.job?.sneak ? `${this.patrol.hold > 0.05 ? `<b>快被拦住了，跑开！</b><i class="hot"><u style="width:${Math.round(this.patrol.hold * 20) * 5}%"></u></i>` : this.patrol.chased ? '<b>被追赶，甩开视线</b>' : ''}${this.crowd ? '<span>混在同学中间</span>' : ''}<span>T 纸团 ${this.pellets}</span>` : ''); }
    { const m = this.job, k = !!m?.bonus && this.kept(m); this.put('#g-extra', m?.bonus ? `<s class="${k ? '' : 'lost'}">${k ? '附加目标' : '附加目标已错过'}：${m.bonus.text}</s>` : ''); }
    this.put('#g-time', this.job && (this.job.limit || (this.job.medals && this.running)) ? clock(this.job.limit ? this.job.limit - this.time : this.time) : '');
    this.$('#g-time').classList.toggle('late', !!this.job?.limit && this.job.limit - this.time < 20);
    // AAA Cockpit Telemetry HUD: Supersonic Fighter Jet / Helicopter Avionics / Skydiving / 120Hz Vehicle Dynamics
    if (jf) {
      const st = this.jet.state;
      const kmh = Math.round(st.iasKmh);
      const agl = Math.max(0, Math.round(st.agl));
      const hdg = Math.round(st.headingDeg) % 360;
      const thrPct = Math.round(THREE.MathUtils.clamp(st.throttle, 0, 1) * 100);
      const rollDeg = Math.round((-st.roll * 180) / Math.PI);
      const pitchPx = Math.round(THREE.MathUtils.clamp(st.pitch * 26, -16, 16));
      this.put('#g-speed', `<div class="v-tach"><div class="v-adi"><svg viewBox="0 0 54 54"><g transform="translate(27 27) rotate(${rollDeg}) translate(0 ${pitchPx})"><rect x="-40" y="-40" width="80" height="40" fill="#0c4a6e"/><rect x="-40" y="0" width="80" height="40" fill="#3f2e1d"/><line x1="-30" y1="0" x2="30" y2="0" stroke="#4ade80" stroke-width="1.5"/></g><path d="M13 27h9l5 4 5-4h9" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round"/></svg></div><div class="v-read"><span class="v-num">${kmh}</span><span class="v-unit">km/h</span><div class="v-flags"><span class="v-flag ${st.mach >= 1 ? 'hot' : 'on'}">M ${st.mach.toFixed(2)}</span><span class="v-flag ice">α ${st.alphaDeg.toFixed(0)}°</span><span class="v-flag ${st.gLoad > 5.5 ? 'hot' : ''}">${st.gLoad.toFixed(1)}G</span><span class="v-flag">HDG ${String(hdg).padStart(3, '0')}°</span></div></div></div><div class="v-bars"><div class="v-bar ${st.afterburner ? 'v-nos' : 'v-rpm'}"><i style="width:${thrPct}%"></i></div></div><div class="v-meta"><span class="v-chip on">✈️ ${st.controlMode === 'mouse' ? '鼠标瞄准教官' : '6-DOF 直控'}</span><span class="v-chip ${st.afterburner ? 'on' : ''}">${st.airbrake > 0.1 ? '🛑 减速板' : st.afterburner ? '🔥 加力全开' : st.grounded ? `推力 ${thrPct}%` : `ALT ${agl}m`}</span><span class="v-chip ${st.gearDown ? 'on' : ''}">${st.gearDown ? '🛞 起落架下' : '起落架收'}</span></div>`);
    } else if (fl) {
      const st = this.flight.state;
      const kmh = Math.round(st.speed * 3.6);
      const agl = Math.max(0, Math.round(st.agl));
      const vsi = st.vel.y;
      const hdg = ((Math.round((-st.yaw * 180) / Math.PI) % 360) + 360) % 360;
      const rpmPct = Math.round(THREE.MathUtils.clamp(st.rpm, 0, 1) * 100);
      const rollDeg = Math.round((st.roll * 180) / Math.PI);
      const pitchPx = Math.round(THREE.MathUtils.clamp(st.pitch * 32, -14, 14));
      this.put('#g-speed', `<div class="v-tach"><div class="v-adi"><svg viewBox="0 0 54 54"><g transform="translate(27 27) rotate(${rollDeg}) translate(0 ${pitchPx})"><rect x="-40" y="-40" width="80" height="40" fill="#1d4ed8"/><rect x="-40" y="0" width="80" height="40" fill="#7c4a21"/><line x1="-30" y1="0" x2="30" y2="0" stroke="#fff" stroke-width="1.5"/></g><path d="M14 27h8l5 4 5-4h8" fill="none" stroke="#ffcf3f" stroke-width="2" stroke-linecap="round"/></svg></div><div class="v-read"><span class="v-num">${kmh}</span><span class="v-unit">km/h</span><div class="v-flags"><span class="v-flag ice">AGL ${agl}m</span><span class="v-flag ${vsi > 1 ? 'on' : vsi < -2 ? 'hot' : ''}">VSI ${vsi >= 0 ? '+' : ''}${vsi.toFixed(1)}</span><span class="v-flag">HDG ${String(hdg).padStart(3, '0')}°</span></div></div></div><div class="v-bars"><div class="v-bar v-rpm"><i style="width:${rpmPct}%"></i></div></div><div class="v-meta"><span class="v-chip on">🚁 太和号</span><span class="v-chip ${st.boosting ? 'on' : ''}">${agl > 5 ? 'F 高空跳伞' : '空格 起飞'}</span></div>`);
    } else if (sky) {
      const kmh = Math.round(this.speed * 3.6);
      const alt = Math.max(0, Math.round(this.pos.y));
      const vsi = this.skyVel.y.toFixed(1);
      const modeName = sky === 'chute' ? '🪂 7气室冲压伞' : sky === 'wingsuit' ? '🦅 3D 翼装滑翔' : '⚡ 自由落体';
      this.put('#g-speed', `<div class="v-head"><span class="v-gear">${sky === 'chute' ? 'P' : 'W'}</span><span><span class="v-num">${kmh}</span><span class="v-unit">km/h</span></span></div><div class="v-meta"><span class="v-chip on">${modeName}</span><span class="v-chip">ALT ${alt}m · ${vsi} m/s</span></div>`);
    } else if (r) {
      const kmh = Math.round(Math.abs(r.v) * 3.6);
      const beam = !!(r.body.flags & 4);
      const rpm = THREE.MathUtils.clamp(r.rpm, 0, 1);
      const nosPct = Math.round(THREE.MathUtils.clamp(r.nitro, 0, 1) * 100);
      const arcLen = 122.5; // 270 deg of r=26 circle
      const dash = (rpm * arcLen).toFixed(1);
      const rpmCol = rpm > 0.86 ? '#ef4444' : rpm > 0.65 ? '#facc15' : '#4ade80';
      const gx = Math.round(THREE.MathUtils.clamp(r.gLat * 8, -12, 12));
      const gy = Math.round(THREE.MathUtils.clamp(r.gLong * 8, -12, 12));
      const sl = r.suspLoad.map(v => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 100));
      const drifting = r instanceof Drive && r.slide[1] > 1.2 && !r.airborne;
      const aeroKg = Math.round(r.downforceN / 9.81);
      const rad = r.car ? `<span class="v-chip ${this.noise.radio > 0 ? 'on' : ''}">📻 ${this.noise.radioName}</span>` : '';
      const telem = r.car ? `<div class="v-telem"><div class="v-gbox" title="实时 G 值"><i class="v-gdot" style="transform:translate(${gx}px,${gy}px)"></i></div><div class="v-susp"><span>FL<div class="v-wbar"><i style="width:${sl[0]}%"></i></div></span><span>FR<div class="v-wbar"><i style="width:${sl[1]}%"></i></div></span><span>RL<div class="v-wbar"><i style="width:${sl[2]}%"></i></div></span><span>RR<div class="v-wbar"><i style="width:${sl[3]}%"></i></div></span></div></div><div class="v-flags"><span class="v-flag on">${r.drivetrain}</span><span class="v-flag ${r.absActive ? 'hot' : ''}">ABS</span><span class="v-flag ${r.tcsActive ? 'on' : ''}">TCS</span>${drifting ? '<span class="v-flag hot">DRIFT</span>' : ''}${r.airborne ? '<span class="v-flag ice">AIR GYRO</span>' : ''}${aeroKg >= 25 ? `<span class="v-flag ice">下压 ${aeroKg}kg</span>` : ''}</div>` : '';
      this.put('#g-speed', `<div class="v-tach"><div class="v-dial"><svg viewBox="0 0 62 62"><circle cx="31" cy="31" r="26" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="5.5" stroke-dasharray="${arcLen} 200" stroke-linecap="round"/><circle cx="31" cy="31" r="26" fill="none" stroke="${rpmCol}" stroke-width="5.5" stroke-dasharray="${dash} 200" stroke-linecap="round"/></svg><span class="v-gear">${r.gear}</span></div><div class="v-read"><span class="v-num">${kmh}</span><span class="v-unit">km/h</span><div class="v-bars"><div class="v-bar v-nos"><i style="width:${nosPct}%"></i></div></div></div></div>${telem}<div class="v-meta"><span class="v-chip ${beam ? 'on' : ''}">💡 ${beam ? '远光' : '车灯'}</span>${rad}</div>`);
    } else {
      this.put('#g-speed', '');
    }
    this.put('#g-event', this.eventBanner);
    this.$('#g-event').classList.toggle('empty', !this.eventBanner);
    if (jf) {
      const m = this.jet.state.controlMode === 'mouse';
      this.put('#g-gta-pill', `<div class="gta-chip hot">✈️ ${m ? '鼠标指哪飞哪 (Alt 自由看)' : '6-DOF 全姿态直控 (空格/Ctrl 俯仰 · A/D 滚转)'} · <b>H</b> 切换模式</div><div class="gta-chip">🔥 W/S/滚轮 油门 · Shift 加力 · Z 减速板 · Q/E 方向舵 · G 起落架 · V 驾驶舱 · C 彩烟 · F 弹射</div>`);
    } else if (r instanceof Drive && this.chaos) {
      const ct = CAR_TOOLS.find(t => t.id === this.chaos!.carTool) ?? CAR_TOOLS[0];
      this.put('#g-gta-pill', `<div class="gta-chip hot">${ct.icon} ${ct.name} <small>Q/左键 · 右键切换</small></div><div class="gta-chip">🦘 J 液压跳车 · F 高速跳车</div>`);
    } else if (!r && !fl && !sky && this.hook) {
      const fuel = Math.round(this.hook.jetFuel * 100);
      this.put('#g-gta-pill', `<div class="gta-chip ${this.hook.jetActive ? 'hot' : ''}">🚀 喷气背包 <span class="gta-fuel"><i style="width:${fuel}%"></i></span></div><div class="gta-chip">${this.surfCar ? '🏄 车顶冲浪中！' : '🪝 C 飞索 · 空中空格 喷气 · Ctrl 滑铲'}</div>`);
    } else {
      this.put('#g-gta-pill', '');
    }
    this.put('#g-ask', a ? `<kbd>R</kbd> ${this.from ? '从上一个地点接着来' : '马上重来'}：${a.name}` : m && !r && !fl && !jf ? `<kbd>E</kbd> ${m.id in this.saved.done && m.id !== 'errand' && m.id !== 'drill' ? '再做一次' : '开始任务'}：${m.id === 'drill' ? `安保演练 第 ${this.drillLevel()} 关` : m.name}${(m.medals || m.limit) && m.id in this.saved.done && m.id !== 'errand' ? `　<small>最好 ${clock(this.saved.done[m.id])}</small>` : ''}` : m ? `<kbd>F</kbd> 下车后可接任务：${m.name}` : nearJet ? '<kbd>F</kbd> 驾驶「太和苍穹号」隐身战斗机' : nearHeli ? '<kbd>F</kbd> 驾驶「太和号」直升机' : game ? `<kbd>E</kbd> ${this.fair!.label(game)}` : v ? `<kbd>F</kbd> ${v.lane ? '拦车接管' : '驾驶'}${vehicleLabel(v.kind)}` : ball ? '<kbd>E</kbd> 踢球' : '');
    this.$('#g-use').textContent = a ? '重来' : jf ? (this.jet.state.agl > 6 ? '弹射' : '离机') : fl ? (this.flight.state.pos.y > 5 ? '跳伞' : '离机') : r ? '下车' : nearJet || nearHeli ? '登机' : m ? '接任务' : game ? '挑战' : v ? '上车' : ball ? '踢球' : '';
    if (this.fingers) { this.$('#g-run').textContent = jf || fl ? '加力' : r ? '氮气' : '冲刺'; this.$('#g-run').classList.toggle('on', this.rush); this.$('#g-stop').hidden = this.$('#g-horn').hidden = !r; this.$('#g-jump').hidden = !!r && !sky; }
  }
  private build() {
    const barBtns = GADGETS.map(g => `<button type="button" data-g="${g.id}" title="${g.desc}"><kbd>${g.key}</kbd>${svgIcon(GADGET_ICON_MAP[g.id] ?? 'hand', 14)}<span>${g.name}</span></button>`).join('');
    const wheelBtns = GADGETS.map((g, i) => {
      const a = (i / GADGETS.length) * Math.PI * 2 - Math.PI / 2, rx = Math.round(Math.cos(a) * 114), ry = Math.round(Math.sin(a) * 114);
      return `<button type="button" class="w-item" data-g="${g.id}" style="transform:translate(${rx}px,${ry}px)"><i>${svgIcon(GADGET_ICON_MAP[g.id] ?? 'hand', 24)}</i><span>${g.name}</span></button>`;
    }).join('');
    const radioBtns = RADIO_NAMES.map((n, i) => `<button data-rad="${i}">${n.replace('电台', '')}</button>`).join('');
    const u = el(`<div id="game" hidden>
      <div id="g-rush"></div>
      <div id="g-focus-fx"></div>
      <div id="g-flash"></div>
      <div id="g-siren"></div>
      <div id="g-cin-top"></div><div id="g-cin-bot"></div>
      <div id="g-jet-hud"></div>
      <div id="g-busted"><b>BUSTED</b><span></span></div>
      <div id="g-event" class="empty"></div>
      <div id="g-gta-pill"></div>
      <div id="g-race" class="empty"></div>
      <div id="g-dispatch"></div>
      <div id="g-map"><canvas></canvas><p id="g-place"></p></div>
      <div id="g-top"><div class="g-row"><span id="g-stars"></span><span id="g-clock"></span></div><div class="g-credit"><span id="g-rank-tag"></span>学分 <b id="g-credit">0</b></div><div><span id="g-focus-wrap" title="按 X 开启焦点慢动作">⏱ 专注 <span id="g-focus-bar"><i style="width:100%"></i></span></span></div><div id="g-under"><div id="g-time"></div><div id="g-chase"></div><div id="g-extra"></div></div></div>
      <button id="g-call" type="button" title="打开太和校园终端 · TITAN (B)">${ICON.home}<span>终端</span><kbd class="keys">B</kbd></button>
      <div id="g-bar">${barBtns}</div>
      <div id="g-dot" hidden></div><div id="g-fair" hidden></div>
      <div id="g-combo"></div>
      <div id="g-stunt"></div>
      <div id="g-trick"></div>
      <div id="g-big"><b></b><span></span></div><div id="g-fact"><b></b><span></span></div>
      <div id="g-low"><p id="g-ask"></p><p id="g-task"></p><p id="g-toast"></p></div><div id="g-speed"></div>
      <button id="g-use" type="button"></button><button id="g-more" type="button">菜单</button><button id="g-run" type="button">冲刺</button><button id="g-stop" type="button" hidden>刹车</button><button id="g-jump" type="button">跳</button><button id="g-horn" type="button" hidden>喇叭</button><button id="g-eye" type="button">远近</button><button id="g-fire" type="button" hidden>发射</button>
      <div id="g-stick"><i></i></div>
      <div id="g-wheel" hidden><div class="w-ring"><div class="w-mid"></div>${wheelBtns}</div></div>
      <div id="g-held" hidden><section><h2>保安把你拦下了</h2><p></p><button type="button"></button><button type="button"></button><button type="button"></button><small></small></section></div>
      <div id="g-chart" hidden><canvas></canvas><p>点地图定目的地，黄线会带你过去（蓝H=直升机，橙三角=飞坡，粉圆=漂移区，蓝圆=测速点，白圆=保龄球/挑战，红车=跑车，金车=校巴，菱形=巨塔/多米诺爆破场）<span class="keys">。按 M 关闭</span></p><button id="g-shut" type="button">关闭地图</button></div>
      <div id="g-menu" hidden><section><h2>暂停</h2><div id="g-now"></div>
        <button data-a="go" class="main">继续</button><button data-a="phone">📱 太和校园终端 · TITAN (B)</button><button data-a="map">地图</button><button data-a="photo">📸 拍照模式 (K)</button><button data-a="repair">🔧 复原巨塔、多米诺与校园</button><button data-a="drop">放弃当前任务/赛事</button><button data-a="gate">回到西大门</button><button data-a="quit">退出游戏</button>
        <div class="g-set"><span>时辰</span><button data-t="6.4">清晨</button><button data-t="14">下午</button><button data-t="17.2">黄昏</button><button data-t="20.2">夜晚</button></div>
        <div class="g-set"><span>时节</span><button data-s="summer">盛夏</button><button data-s="autumn">金秋</button><button data-s="winter">瑞雪</button></div>
        <div class="g-set"><span>天气</span>${WEATHERS(false).map(w => `<button data-r="${w.id}">${w.name}</button>`).join('')}</div>
        <div class="g-set"><span>电台</span>${radioBtns}</div>
        <div class="g-set"><span>人物</span><button data-w="${BOY}">男生</button><button data-w="${GIRL}">女生</button></div>
        <div class="g-set"><span>画质</span><button data-q="auto">自动</button><button data-q="smooth">流畅</button><button data-q="fine">精细</button></div>
        <div class="g-set"><span>灵敏度</span><input id="g-feel" type="range" min="0.2" max="2" step="0.1" aria-label="视角灵敏度"><output></output></div>
        <div class="g-set"><span>镜头</span><button data-c="1">平稳</button><button data-c="0">动感</button><small>容易头晕选平稳</small></div>
        <div class="g-set"><span>小地图</span><button data-n="0">跟着转</button><button data-n="1">固定朝北</button></div>
        <div class="g-set"><span>声音</span><button data-a="mute">开</button>${document.documentElement.requestFullscreen ? '<button data-a="full">全屏</button>' : ''}</div>
        <dl class="touch"><dt>终端</dt><dd>右上角打开：地图传送、呼叫直升机、GT竞速、叫车改装、无人机秀与相册</dd><dt>专注</dt><dd>点击专注条开启焦点慢动作</dd><dt>道具栏</dt><dd>含第 7 槽位引力磁力枪，点选后按黄色“发射”</dd><dt>小地图</dt><dd>点开大地图定位停机坪、飞坡与挑战</dd></dl>
        <dl class="keys"><dt>W A S D</dt><dd>移动 / 驾驶 / 直升机飞行</dd><dt>B / F9</dt><dd>校园终端(地图/车库/GT赛/直升机) / PRO 物理画质调校台</dd><dt>X / N / Shift</dt><dd>焦点慢动作 / 氮气加速 / 冲刺</dd><dt>空格</dt><dd>跳跃 / 甩尾漂移 / 空中按住翻滚 / 直升机爬升与开伞</dd><dt>1-7 / Tab</dt><dd>7 槽物理道具(7=引力磁力枪) / 轮盘</dd><dt>左键 / Q / 右键</dt><dd>使用道具(空气炮蓄力) / 第二用法与引力枪轻放</dd><dt>T</dt><dd>丢纸团引开保安</dd><dt>F / G / L</dt><dd>上下车与登机跳伞 / 瞬修 / 远光灯</dd><dt>C / H / V</dt><dd>电台 / 喇叭 / 视角(含车内驾驶舱)</dd><dt>K / U / M</dt><dd>拍照模式 / 切换天气 / 地图</dd></dl>
        </section></div></div>`);
    for (const id of ['stars', 'chase', 'extra', 'time', 'ask', 'task', 'toast', 'speed', 'trick', 'race']) u.querySelector('#g-' + id)!.classList.add('empty');
    document.body.append(u); return u;
  }
  private looks() {
    const now = this.w.look(), h = this.w.hour(), s = this.w.getSeason(), sky = WEATHERS(s === 'winter');
    this.ui.querySelectorAll<HTMLElement>('[data-q]').forEach(b => b.classList.toggle('on', b.dataset.q === now));
    this.ui.querySelectorAll<HTMLElement>('[data-t]').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.t! - h) < 0.35));
    this.ui.querySelectorAll<HTMLElement>('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === s));
    this.ui.querySelectorAll<HTMLElement>('[data-r]').forEach(b => { b.classList.toggle('on', b.dataset.r === this.weather.kind); b.textContent = sky.find(w => w.id === b.dataset.r)!.name; });
    this.ui.querySelectorAll<HTMLElement>('[data-rad]').forEach(b => b.classList.toggle('on', +b.dataset.rad! === this.noise.radio));
    this.ui.querySelectorAll<HTMLElement>('[data-w]').forEach(b => b.classList.toggle('on', +b.dataset.w! === this.saved.who));
    this.ui.querySelectorAll<HTMLElement>('[data-c]').forEach(b => b.classList.toggle('on', (b.dataset.c === '1') === this.steady)); this.ui.querySelectorAll<HTMLElement>('[data-n]').forEach(b => b.classList.toggle('on', (b.dataset.n === '1') === this.north));
    const m = this.$('[data-a=mute]'); if (m) { const on = this.noise.on && this.w.sound(); m.textContent = on ? '开' : '关'; m.classList.toggle('on', on); }
    const f = this.$('#g-feel') as HTMLInputElement; f.value = String(this.feel); f.nextElementSibling!.textContent = this.feel.toFixed(1);
  }
  private menu(on: boolean) {
    if (!this.on) return;
    if (on) { this.setWheel(false); this.setPhone(false); this.setSlowMo(false, true); this.looks(); }
    this.paused = on; this.calm(); this.$('#g-menu').hidden = !on;
    if (on) {
      this.showMap(false); this.noise.drive(null, 0, 0); this.noise.nitro(false); this.noise.rotor(0); this.noise.wind(0);
      if (document.pointerLockElement) document.exitPointerLock();
      const n = this.doneCount();
      this.$('#g-now').textContent = `${this.rank().name}　${this.job ? '任务：' + this.job.name : this.race.active ? 'GT 竞速中' : '自由探索'}　${n}/${MISSIONS.length}　破坏 ${this.saved.stats.destroyed}　特技 ${this.stuntsDone}　飞环 ${this.saved.stats.skyRings}`;
      (this.$('[data-a=drop]') as HTMLButtonElement).disabled = !this.job && !this.race.active;
    }
    this.syncGadgetUI();
  }
  private showMap(on: boolean) { this.mapOpen = on; this.calm(); this.$('#g-chart').hidden = !on; if (on) { this.setWheel(false); this.setPhone(false); if (document.pointerLockElement) { this.locked = false; document.exitPointerLock(); } this.map.big(this.$('#g-chart canvas') as HTMLCanvasElement, this.pos.x, this.pos.z, this.yaw + Math.PI, this.way, this.blips()); } }
  /** nothing pressed, no finger down */
  private calm() { this.keys.clear(); this.touch.clear(); this.drag = this.brake = false; this.gadgets?.letGo(); this.knob(); }
  private touching() { if (this.fingers) return; this.fingers = true; document.body.classList.add('fingers'); }
  /** the stick appears under the thumb; at rest it waits in its corner */
  private knob() { const e = this.$('#g-stick'); if (!e) return; const q = [...this.touch.values()].find(q => q.walk); e.classList.toggle('held', !!q); if (!q) { e.style.cssText = ''; (e.firstElementChild as HTMLElement).style.transform = ''; return; } const l = Math.hypot(q.dx, q.dy), k = Math.min(1, RING / (l || 1)); e.style.cssText = `left:${q.x}px;top:${q.y}px`; e.classList.toggle('far', l > RING * 1.7); (e.firstElementChild as HTMLElement).style.transform = `translate(${q.dx * k}px, ${q.dy * k}px)`; }
  private use() { if (this.jetFlying) this.exitJet(); else if (this.flying) this.exitChopper(); else if (this.ride) this.dismount(); else this.mount(); }

  private listen() {
    const d = this.w.dom, live = () => this.on && !this.paused && !this.asked && !this.mapOpen && !this.wheelOpen && !this.photoMode && !this.phone.open && !this.cinema.active;
    addEventListener('keydown', e => {
      if (this.on && e.code === 'F9' && !e.repeat) { e.preventDefault(); this.setStudio(!this.studio.open); return; }
      if (this.on && this.phone.open) { this.phone.key(e); return; }
      if (!this.on || ((e.target as HTMLElement).tagName === 'INPUT' && !/^(KeyP|Escape|F9)$/.test(e.code))) return;
      // Allow skipping cinema cutscene or cloud-zoom anytime
      if (this.cinema.active) {
        if (!e.repeat && (e.code === 'Space' || e.code === 'Escape')) { e.preventDefault(); this.cinema.skip(); }
        return;
      }
      // Photo mode controls
      if (this.photoMode) {
        if (e.code === 'KeyK' || e.code === 'Escape') { e.preventDefault(); this.setPhotoMode(false); return; }
        this.keys.add(e.code); if (/^Arrow|Space/.test(e.code)) e.preventDefault(); if (!e.repeat) this.photo.key(e.code);
        return;
      }
      if (this.asked && !this.paused) { const k = /^(?:Digit|Numpad)([123])$/.exec(e.code); if (k) { e.preventDefault(); this.answer(+k[1] - 1); return; } if (e.code !== 'Escape' && e.code !== 'KeyP') return; }
      if (e.code === 'KeyB' && !this.paused && !this.mapOpen && !e.repeat) { this.setPhone(!this.phone.open); return; }
      if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat && !this.paused && !this.mapOpen && !this.phone.open) this.setWheel(true); return; }
      if (e.code === 'KeyP' || (e.code === 'Escape' && !e.repeat && (this.paused || this.mapOpen || this.wheelOpen || this.phone.open))) {
        if (this.phone.open) this.setPhone(false);
        else if (this.wheelOpen) this.setWheel(false);
        else if (this.mapOpen) this.showMap(false);
        else this.menu(!this.paused);
        return;
      }
      if (e.code === 'KeyM' && !this.paused && !this.phone.open && !e.repeat) { this.showMap(!this.mapOpen); return; }
      if (e.code === 'KeyK' && !this.paused && !this.mapOpen && !this.phone.open && !e.repeat) { this.setPhotoMode(true); return; }
      if (!live()) return;
      this.keys.add(e.code); if (/^Arrow|Space/.test(e.code)) e.preventDefault(); if (e.repeat) return;
      if (e.code === 'KeyX') this.setSlowMo(!this.slowMoOn);
      if (e.code === 'KeyF') this.use();
      if (e.code === 'KeyR') { if (!this.recoverRaceCar()) this.retry(); }
      if (e.code === 'KeyE' && !this.flying && !this.jetFlying) { const m = this.near(); const g = !m && !this.ride && !this.job ? this.fair?.near(this.pos) : null; if (m && !this.ride) this.begin(m); else if (g) this.fair!.begin(g, this.$('#g-fair')); else this.kick(); }
      if (e.code === 'KeyQ' && !this.flying && !this.jetFlying) this.trigger(1);
      if (e.code === 'KeyT' && !this.flying && !this.jetFlying) this.throwPaper();
      if (e.code === 'Space' && !this.jetFlying) this.jump();
      if (e.code === 'KeyV') { this.away = (this.away + 1) % 3; this.toast(['视角：第一人称/驾驶舱', '视角：近距第三人称', '视角：广角第三人称'][this.away], 1.6); }
      if (e.code === 'KeyH' && this.jetFlying) {
        const mode = this.jet.toggleControlMode();
        this.jetCamQuat.copy(this.jet.state.quaternion);
        this.jetCamYaw = this.jet.state.instructor.yaw;
        this.jetCamPitch = this.jet.state.instructor.pitch;
        this.toast(mode === 'mouse'
          ? '🎯 飞控模式：<b>鼠标瞄准教官</b>（鼠标指哪飞哪，Alt 自由视角）'
          : '🕹️ 飞控模式：<b>6-DOF 全姿态键盘直控</b>（零万向锁，支持 360° 筋斗与桶滚！）', 2.8);
      } else if (e.code === 'KeyH' && this.ride) { this.noise.horn(this.ride.car, this.ride.body.kind === 6); this.w.traffic.honk(this.ride.body.pos.x, this.ride.body.pos.z, this.ride.body.yaw); }
      if (e.code === 'KeyL' && this.ride) { this.ride.body.flags ^= 4; this.noise.ping(); this.toast(this.ride.body.flags & 4 ? '💡 车灯：远光已开启' : '💡 车灯：自动模式', 1.8); }
      if (e.code === 'KeyG' && this.jetFlying) { const dn = this.jet.toggleGear(); this.toast(dn ? '🛞 起落架已放下（可降落跑道/高速）' : '✈️ 起落架已收起（气动减阻）', 2); }
      else if (e.code === 'KeyG' && this.ride) { this.ride.repair(); this.noise.repair(); this.wreck?.marks.puff(2, this.pos.x, this.pos.y + 1, this.pos.z, 16, 3.5, 0.02, 0.5); this.toast('🔧 车辆已修复，氮气补充！', 2); }
      if (e.code === 'KeyC' && this.jetFlying) { const sm = this.jet.toggleSmoke(); this.toast(sm.on ? '🌈 飞行表演彩烟已开启（再按 C 换色/关闭）' : '✈️ 表演彩烟已关闭', 2); }
      else if (e.code === 'KeyC' && this.ride?.car && !this.flying) { this.noise.cycleRadio(); this.noise.ping(); this.toast(`📻 车载电台：<b>${this.noise.radioName}</b>`, 2.4); }
      else if (e.code === 'KeyC' && !this.ride && !this.flying && !this.skyMode && this.hook) { const { origin, dir } = this.aimOriginDir(); const res = this.hook.fireZip(origin, dir, this.flight.state.pos); if (res.note) this.toast(res.note, 2); }
      if (e.code === 'KeyJ' && this.ride instanceof Drive) { if (this.ride.carJump()) { this.noise.bump(5); this.awardStunt('🦘 液压跳车！', '底盘液压瞬间弹射', 3, false); } }
      if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && !this.ride && !this.flying && !this.jetFlying && !this.skyMode && !this.air && this.speed > 3.6 && this.slideT <= 0) { this.slideT = 0.75; const k = 7.2 / Math.max(this.speed, 0.1); this.vx *= k; this.vz *= k; this.dip = 0.35; this.noise.bump(2); this.toast('🛝 滑铲！', 0.9); }
      if (e.code === 'KeyU') { this.setWeather(this.weather.cycle()); }
      if (/^Digit[1-8]$/.test(e.code)) { const idx = +e.code[5] - 1; if (GADGETS[idx]) this.selectGadget(GADGETS[idx].id); }
    });
    addEventListener('keyup', e => {
      this.keys.delete(e.code); if (e.code === 'KeyQ') this.trigger(-1);
      if (e.code === 'Tab' && this.wheelOpen) this.setWheel(false);
    });
    addEventListener('wheel', e => {
      if (!this.on || this.paused || this.mapOpen || this.phone.open) return;
      if (this.photoMode) {
        if (!(e.target as HTMLElement).closest?.('.pm-side')) this.photo.zoom(Math.sign(e.deltaY));
        return;
      }
      if (!live()) return;
      if (this.jetFlying) {
        this.jetWheelDelta += e.deltaY < 0 ? 1 : -1;
        return;
      }
      if (!this.gadgets) return;
      if (this.gadgets.isHolding) {
        this.gadgets.adjustHoldDist(-Math.sign(e.deltaY) * 1.15);
        return;
      }
      const next = this.gadgets.cycle(e.deltaY > 0 ? 1 : -1);
      this.syncGadgetUI();
      const spec = GADGETS.find(g => g.id === next);
      if (spec) this.toast(`${spec.icon} ${spec.name}`, 1.2);
    }, { passive: true });
    addEventListener('blur', () => { if (this.on) this.calm(); });
    addEventListener('resize', () => { if (this.on) { this.calm(); if (this.mapOpen) this.showMap(true); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden && live()) this.menu(true); });
    d.addEventListener('click', e => {
      if (this.photoMode) return;
      if (!live() || (e as PointerEvent).pointerType === 'touch') return;
      if (document.pointerLockElement !== d) void (d.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {});
    });
    addEventListener('mousedown', e => { if (live() && document.pointerLockElement === d && (e.button === 0 || e.button === 2)) this.trigger(e.button ? 2 : 1); }); addEventListener('mouseup', e => { if (!e.button) { if (live()) this.trigger(-1); else this.gadgets?.letGo(); } }); d.addEventListener('contextmenu', e => { if (this.on) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === d; if (!on && this.locked && live()) this.menu(true); this.locked = on; });
    const turn = (dx: number, dy: number, k: number) => {
      if (this.photoMode) { this.photo.look(dx * k, dy * k); return; }
      if (this.jetFlying && this.jet.state.controlMode === 'mouse' && !this.keys.has('AltLeft') && !this.keys.has('AltRight')) {
        this.jet.moveMouseAim(-dx * k * 1.15, -dy * k * 1.15);
        this.idleLook = 0;
        return;
      }
      this.look -= dx * k; this.tilt = THREE.MathUtils.clamp(this.tilt - dy * k, -1.15, 0.75); this.idleLook = 0;
    };
    addEventListener('mousemove', e => { if (!live() && !this.photoMode) return; const l = document.pointerLockElement === d; if (l || this.drag) { const c = (v: number) => THREE.MathUtils.clamp(v, -160, 160); turn(c(e.movementX), c(e.movementY), (l ? 0.0012 : 0.0028) * this.feel); } });
    d.addEventListener('pointerdown', e => {
      if (this.photoMode) { if (e.pointerType !== 'touch') this.drag = true; return; }
      if (!live()) return;
      if (e.pointerType !== 'touch') { this.drag = true; return; }
      this.touching();
      this.touch.set(e.pointerId, { x: e.clientX, y: e.clientY, dx: 0, dy: 0, walk: e.clientX < innerWidth * 0.45 && ![...this.touch.values()].some(q => q.walk) });
      this.knob();
    });
    addEventListener('pointermove', e => { const q = this.touch.get(e.pointerId); if (!q || !live()) return; if (q.walk) { q.dx = e.clientX - q.x; q.dy = e.clientY - q.y; const l = Math.hypot(q.dx, q.dy), m = RING * 2.2; if (l > m) { const k = 1 - m / l; q.x += q.dx * k; q.y += q.dy * k; q.dx -= q.dx * k; q.dy -= q.dy * k; } this.knob(); } else { turn(e.clientX - q.x, e.clientY - q.y, 0.0042 * this.feel); q.x = e.clientX; q.y = e.clientY; } });
    const up = (e: PointerEvent) => { this.drag = false; this.touch.delete(e.pointerId); this.knob(); }; addEventListener('pointerup', up); addEventListener('pointercancel', up);

    // Hotbar, radial wheel, phone button & focus pill clicks
    this.$('#g-call').onclick = () => { if (this.on && !this.paused && !this.photoMode) this.setPhone(true); };
    this.$('#g-focus-wrap').onclick = () => { if (live()) this.setSlowMo(!this.slowMoOn); };
    this.$('#g-bar').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-g]');
      if (b?.dataset.g) this.selectGadget(b.dataset.g as GadgetId);
    });
    this.$('#g-wheel').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-g]');
      if (b?.dataset.g) { this.selectGadget(b.dataset.g as GadgetId); this.setWheel(false); }
      else if (e.target === this.$('#g-wheel')) this.setWheel(false);
    });
    this.$('#g-wheel').addEventListener('pointerover', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-g]');
      if (b?.dataset.g) {
        const spec = GADGETS.find(g => g.id === b.dataset.g);
        if (spec) this.$('#g-wheel .w-mid').innerHTML = `<b>${spec.icon} ${spec.name}</b><span>${spec.desc}</span>`;
      }
    });
    this.$('#g-held').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b && this.asked) this.answer([...this.$('#g-held').querySelectorAll('button')].indexOf(b)); });
    this.$('#g-use').onclick = () => { const m = this.near(); if (this.again) this.retry(); else if (m && !this.ride) this.begin(m); else if (this.ride || this.nearest() || !this.kick()) this.use(); };
    this.$('#g-jump').onclick = () => { if (live()) this.jump(); };
    this.$('#g-fire').onclick = () => { if (live()) { this.trigger(1); this.trigger(-1); } };
    this.$('#g-more').onclick = () => this.menu(true);
    this.$('#g-map').onclick = () => { if (live()) this.showMap(true); };
    this.$('#g-shut').onclick = () => this.showMap(false);
    this.$('#g-run').onclick = () => { this.rush = !this.rush; };
    this.$('#g-eye').onclick = () => { this.away = (this.away + 1) % 3; };
    this.$('#g-horn').onclick = () => { if (this.ride) { this.noise.horn(this.ride.car, this.ride.body.kind === 6); this.w.traffic.honk(this.ride.body.pos.x, this.ride.body.pos.z, this.ride.body.yaw); } };
    const stop = this.$('#g-stop'), hold = (on: boolean) => () => { this.brake = on; }; stop.addEventListener('pointerdown', hold(true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) stop.addEventListener(n, hold(false)); this.ui.addEventListener('contextmenu', e => e.preventDefault());
    const feel = this.$('#g-feel') as HTMLInputElement; feel.oninput = () => { this.feel = +feel.value; try { localStorage.setItem('taihe.mouse', feel.value); } catch { /* not kept */ } this.looks(); };
    this.$('#g-chart canvas').onclick = e => { const b = (e.target as HTMLElement).getBoundingClientRect(); if (this.job) { this.toast('做任务时，黄线只指向任务地点', 3); this.showMap(false); return; } this.next = null; this.pin = this.map.spot(e.clientX - b.left, e.clientY - b.top); this.route(); this.showMap(true); };
    this.$('#g-menu').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return; const { a, t, s, w, q, r, rad, c, n } = b.dataset;
      if (c) { this.steady = c === '1'; keep('taihe.steady', c); this.swing = 0; this.looks(); }
      if (n) { this.north = n === '1'; keep('taihe.north', n); this.looks(); }
      if (q) { this.w.look(q as PlayLook); this.looks(); }
      if (t) { this.w.setTime(+t); this.looks(); }
      if (s) { this.w.season(s as 'summer'); this.looks(); }
      if (r !== undefined) { this.setWeather(r as WeatherId); this.looks(); }
      if (rad !== undefined) { this.noise.setRadio(+rad); this.looks(); }
      if (w && +w !== this.saved.who) { this.saved.who = +w; this.save(); this.hero = this.w.people.make(+w, { pose: 'idle', clip: 'idle', size: SIZE, glasses: false, tint: 0.5 }, 77); this.hero.pos.copy(this.pos); this.hero.yaw = this.yaw; if (this.ride) this.hero.clip = 'ride'; if (this.w.people.hero) this.w.people.hero = this.hero; this.looks(); }
      if (a === 'mute') { const on = !(this.noise.on && this.w.sound()); this.noise.on = on; this.w.sound(on); this.looks(); }
      if (a === 'full') { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); else void document.documentElement.requestFullscreen().then(() => (screen.orientation as any)?.lock?.('landscape')).catch(() => {}); }
      if (a === 'go') this.menu(false);
      if (a === 'phone') { this.menu(false); this.setPhone(true); }
      if (a === 'map') { this.menu(false); this.showMap(true); }
      if (a === 'photo') { this.setPhotoMode(true); }
      if (a === 'repair') { this.wreck?.tidy(); this.sandbox?.tidy(); this.chaos?.tidy(); this.gadgets?.clear(); this.noise.repair(); this.menu(false); this.toast('🔧 校园、沙盒与烟花油桶已全部复原！', 3); }
      if (a === 'drop') { this.cancel(); this.lead(); this.menu(false); }
      if (a === 'gate') { if (this.ride) this.leaveRide(this.ride); this.cancel(); this.menu(false); this.start(); }
      if (a === 'quit') this.w.leave();
    });
  }
}
export type { Step };

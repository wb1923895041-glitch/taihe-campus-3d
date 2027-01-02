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
import { Beacon, Noises, RADIO_NAMES, ScanWave, Things } from './fx';
import { Guide, onWay } from './guide';
import { WHO } from './cast';
import { STORY_CAST, STORY_CHOICES } from './story';
import { SIDE_CHOICES } from './sides';
import { GADGETS, Gadgets, type GadgetId } from './gadgets';
import { shortWay } from '../world/roadplan';
import { farmed } from '../world/plain';
import { came, land, placeAt } from '../world/taihe';
import { PLAIN } from './plain';
import { ICON } from './icons';
import { Indoors } from './indoors';
import { Life, owns, type Town } from './life';
import { CityMap, type Blip } from './map';
import { errand } from './errands';
import { draw, marksOf, Shift } from './shift';
import { matchesWhen, MISSIONS, READY, type Mission, type Spot, type Step } from './missions';
import { Nav, type XZ } from './nav';
import { Patrol } from './patrol';
import { Album } from './album';
import { ACHIEVEMENTS, CampusPhone, DEFAULT_STATS, DEFAULT_UPGRADES, earned, rankFor, scoreOf, UPGRADE_SPECS, type CareerStats, type JobLine, type Upgrades } from './phone';
import { Showroom } from './showroom';
import { Arena } from './arena';
import { Drive } from './drive';
import { FEATS, FLAMES, GLOWS, PLACED, Watch, starsFor, type Feat, type Flair } from './feats';
import { Ghost } from './ghost';
import { G, type Engine, Physics } from './physics';
import { Pursuit, type Runner } from './pursuit';
import { QUIZ } from './quiz';
import { Ride } from './ride';
import { RAMPS, Sandbox, YARD, rampAt } from './sandbox';
import { Thrills } from './thrills';
import { Toys } from './toys';
import { Fair } from './fair';
import { PhotoMode } from './photo';
import { Pops } from './pops';
import { Tally } from './tally';
import { Track, Trials, WIDE } from './trial';
import { Tricks } from './tricks';
import { WEATHERS, Weather, type Air, type WeatherId } from './weather';
import { Hop, Sky } from './sky';
import { HELIPAD, SKY_RINGS } from './flight';
import { WorldExpansion } from './world_ext';
import { Wreck } from './wreck';
import { GVision } from './gvision';
import { redraw } from './jethud';
import { Together, type Stage } from '../net';

/* The campus as an open world: a pupil seen from behind, e-bikes, sedans, sports cars and a campus bus to drive,
   destructible sandbox structures, stunt ramps, physics gadgets, dynamic rain weather, 1-5 star security chases,
   focus slow-motion, near-miss combos, in-game Campus Smartphone progression, freeze-time photo mode, and jobs to do.
   There is no fighting in it and nobody can be run over: people jump aside. */
/** where the game begins */
export const START: Spot = [58, 335.5];
export type World = {
  camera: THREE.PerspectiveCamera; gl: THREE.WebGLRenderer; dom: HTMLElement; live: LivePass; people: People; traffic: Traffic; levels: Levels; grid: Grid; /** the ways through the grounds, perhaps not quite worked out yet */ nav: Nav; roofs: Roofs;
  /** the rooms as planned; `coming` is how much of them has arrived, null once they stand */ enter: Pick<Enter, 'find'> & { coming(): number | null };
  hour: () => number; setTime: (h: number) => void;
  getSeason: () => 'summer' | 'autumn' | 'winter'; season: (s: 'summer' | 'autumn' | 'winter') => void;
  /** the lens of photo mode */ focus: FocusPass; /** clouds, lightning and snow, see weather.ts */ air: (a: Air) => void; sun: THREE.Vector3; night: () => number;
  capture: () => HTMLCanvasElement;
  sound: (on?: boolean) => boolean; leave: () => void;
  /** weight and collisions; without them driving falls back to the simple model in ride.ts */ engine: Engine | null;
  /** all that stands on the campus, and what to do when some of it was broken off */ scene: THREE.Object3D; changed: () => void;
  /** how the picture is drawn: asks, or sets it */ look: (p?: PlayLook) => PlayLook;
  /** the jet has come round the world (roadplan.ts): everything near it moves by so much, and with it what goes by the place of the eye */ shifted?: (dx: number, dz: number) => void;
  /** Detroit cinematic color grade preset */ detroit?: (on?: boolean) => boolean;
};
type Mark = { step: number; time: number; at?: XZ; y?: number; look?: number; ride?: { v: Vehicle; x: number; z: number; yaw: number } };
type Saved = { credit: number; done: Record<string, number>; who: number; up: Upgrades; paint: string; stats: CareerStats; achs: string[]; /** highest score so far, see scoreOf */ top: number; /** best results of the challenges, see feats.ts */ feats: Record<string, number>; flair: Flair; /** extras seen to, level reached in the drill, errands in a row */ extra: string[]; drill: number; streak: number; /** best medal of a job: 3 gold, 2 silver, 1 bronze */ grade: Record<string, number>; /** lifts given, people helped, street races won, see life.ts */ town: Town; /** what was decided in the story, see plot.ts */ plot: Record<string, string>; /** story clues unlocked, see story.ts */ clues: string[] };
const el = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const BOY = 0, GIRL = 2, SIZE = 0.965, KEY = 'taihe-game', FLOORS = ['一', '二', '三', '四', '五', '六'];
const kept = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
const LAMP = new THREE.Color(1, 0.86, 0.68);
const RING = 54; // how far the stick on the screen goes, in CSS pixels
const LIMIT = 6.4; // m/s inside the campus before the guards take notice (23 km/h)
const vehicleLabel = (kind: number) => kind === 5 ? '跑车' : kind === 6 ? '校巴' : kind === 1 ? '越野车' : kind === 2 ? '面包车' : isCar(kind) ? '轿车' : '电动车';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Euler();
/** how far beside him the camera stands while he aims, metres */
const OUTER = 0.8;
export class Play {
  on = false; paused = false; photoMode = false;
  /** global simulation time dilation (1 normal, 0.38 focus slow-mo, 0.18 micro hit-stop) */
  timeScale = 1;
  /** feet of the figure; floorY and side as for the walker */
  readonly pos = new THREE.Vector3(); floorY = 0; side = 1; walked = 0;
  ride: Ride | null = null; job: Mission | null = null; step = 0; time = 0;
  private yaw = 0; private look = 0; private tilt = -0.16; private away = 1; private arm = 3.4; private idleLook = 9; private hero!: Someone; private head = new THREE.Vector3(); private speed = 0;
  /** on foot: speed over the ground, height of the feet, how fast they rise */ private vx = 0; private vz = 0; private vy = 0; private air = false; private dip = 0; /** seconds: a jump asked for just before landing; feet sliding along something */ private hop = 0; private rub = 0;
  readonly phys: Physics | null = null; readonly toys: Toys | null = null; readonly wreck: Wreck | null = null;
  readonly thrills: Thrills | null = null; /** s: on the ground after a roll or a slide */ private slideT = 0; /** the car on whose roof he stands */ private surf: Vehicle | null = null; private pulled = false;
  readonly sandbox: Sandbox | null = null; readonly gadgets: Gadgets | null = null; readonly weather: Weather;
  private shake = 0;
  /** how far the view turns with the mouse or a finger */
  private feel = mouseFeel();
  /** the camera keeps calm (see `steer`); the small map keeps north up; how fast the view swings round behind a vehicle, and how long it still waits before it draws back */
  private steady = steadyView(); private north = kept('taihe.north') === '1'; private swing = 0; private hold = 0.7; private seat: Ride | null = null; private nose = 0; private wait4 = 0; private was = new THREE.Vector3();
  private keys = new Set<string>(); private touch = new Map<number, { x: number; y: number; dx: number; dy: number; walk: boolean }>(); private drag = false; private locked = false;
  private fingers = false; private rush = false; private brake = false; private beside = 0; private lift = 0; private gone = false; private pull = 0; private pace = 0;
  /** grey or red edges of the view under high G */ private gvision!: GVision;
  private ui: HTMLElement; private $ = <T extends HTMLElement>(s: string) => this.ui.querySelector(s) as T; private text = new Map<string, string>();
  readonly noise = new Noises(); private beacon: Beacon; private starts: Beacon[]; private things: Things; private map: CityMap; readonly nav: Nav; readonly patrol: Patrol;
  private phone!: CampusPhone; private album = new Album(); private stand: Showroom | null = null; private relock = false; private frogs: [number, number] = [0, 0]; private family: [number, number] = [0, 0];
  private way: XZ[] = []; private wayAt = 0; private goal: { x: number; z: number; y: number; r: number } | null = null; private pin: XZ | null = null; private inner: Indoors | null = null; private innerAt = 0; private within = false; private left: { x: number; z: number; mesh: THREE.Mesh; /** where something is brought */ name?: string; /** how often it is still blown on, and where it is just flying to */ gust?: number; fly?: { x: number; z: number; t: number } }[] = [];
  /** 1-5 star open-world security chase state */
  get stars() { return this.hunt.stars; } readonly hunt: Pursuit; private whistleCd = 0; private beat = 0; private crowd = false; /** after a talk with the guards they leave him alone for a moment */ private pardon = 0; private escapedAt = -999;
  /** what happened during the job, for its extra; `asked`: the question a guard has put */ private slips = { stars: 0, knocks: 0, knockAt: -9, dodges: 0 }; private asked: { right: number; left: number; fine: number; then: (ok: boolean) => void } | null = null;
  private pellets = 3; private flying: { x: number; z: number; t: number } | null = null; private landed: Beacon; private landT = 0;
  /** focus slow-motion, hit-stop, stunt combo & near-miss tracking */
  private focus = 1; private slowMoOn = false; private hitStopT = 0;
  private combo = 0; private comboT = 0; private nearMissed = new WeakMap<Vehicle, number>(); private simTime = 0;
  private missionProg = 0; private wreckedAt = -99;
  /** flips, slides and the challenges about the place */
  private tricks = new Tricks(); private watch = new Watch(); private arena: Arena | null = null; private ghost: Ghost;
  private stuntT = 0; private stuntsDone = 0;
  /** contests with a start line, see trial.ts; seconds off for a good landing; where the last gate was */ readonly trial: Trials; private take = 0; private gateWas: XZ = [0, 0];
  /** a challenge may be tried again from where the run-up began, for a moment after it */ private track = new Track(); private redo: { name: string; left: number; feat: Feat | null } | null = null;
  /** gadget wheel */
  private wheelOpen = false;
  /** photo mode state */
  private photo!: PhotoMode; private fair: Fair | null = null; /** words that rise where something happened; what comes down in one go */ private pops!: Pops; private tally: Tally | null = null; /** how far the leg is drawn back for a kick, -1 when E is not held */ private wind = -1; private ruin: { id: string; name: string } | null = null; private ruinAt = 0;
  /** helicopter, parachute, drones, see sky.ts; the way to another place, seen from above */ readonly sky: Sky; /** ring road and airfield, a kilometre out */ readonly land: WorldExpansion; private trip: Hop; private before: WeatherId | null = null; private litAt = -99;
  /** people with a story, street life, things that happen on the way */ readonly life: Life; /** seconds won on the way, what is carried, who is quicker, see shift.ts */ private shift!: Shift; /** a riddle: seconds until the line helps after all, how warm it was */ private veil = 0; private warm = 0; private colder = 0; private urgent = ''; /** the scene before this job has been shown */ private told = false; private led: XZ = [1e9, 0];
  private skyLive = '';
  /** friends in the same campus, see src/net */ readonly net: Together; private stance: string | null = null; private loan: Vehicle | null = null;
  private free = new Map<string, XZ>(); private mapOpen = false; private saved: Saved; private homes: { v: Vehicle; x: number; z: number; yaw: number }[] = []; private next: Mission | null = null;
  private again: Mission | null = null; /** slipping out is taken up again at the last place he got to */ private from: Mark | null = null; /** where the present step of a chapter began */ private mark: Mark | null = null; private rack: THREE.Mesh | null = null; private againT = 0; private ready: XZ | null = null; private toastT = 0; private bigT = 0; private frame = 0; private running = false;
  private filmDof = false; private scanWave!: ScanWave; private scanT = 0; private scanTags!: HTMLElement; private impactEl!: HTMLElement; private impactT = 0;

  constructor(private w: World) {
    let raw: Partial<Saved> = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* private window */ }
    this.saved = {
      credit: raw.credit ?? 0,
      done: raw.done ?? {},
      who: raw.who ?? BOY,
      up: { ...DEFAULT_UPGRADES(), ...(raw.up ?? {}) },
      paint: raw.paint ?? '#c81d25',
      stats: { ...DEFAULT_STATS(), ...(raw.stats ?? {}) },
      achs: Array.isArray(raw.achs) ? raw.achs : [],
      feats: { ...(raw.feats ?? {}) }, flair: { flame: 0, glow: 0, ...(raw.flair ?? {}) },
      top: raw.top ?? 0,
      extra: Array.isArray(raw.extra) ? raw.extra : [], drill: raw.drill ?? 0, streak: raw.streak ?? 0, grade: { ...(raw.grade ?? {}) }, town: { fares: 0, helped: 0, races: 0, ...(raw.town ?? {}) }, plot: { ...(raw.plot ?? {}) }, clues: Array.isArray(raw.clues) ? raw.clues : [],
    };
    this.nav = w.nav; this.nav.ready(); this.patrol = new Patrol(w.people, w.levels, w.grid, this.nav, w.live); this.hunt = new Pursuit(w.live, w.people, w.levels, w.grid, w.traffic); this.landed = new Beacon(w.live); this.map = new CityMap(w.roofs); this.beacon = new Beacon(w.live); this.starts = MISSIONS.map(() => new Beacon(w.live)); this.things = new Things(w.live); this.scanWave = new ScanWave(w.live);
    this.weather = new Weather(w.live, w.roofs, (x, z) => w.people.ground(x, z, 0.4), this.noise, w.air);
    if (w.engine) {
      this.phys = new Physics(w.engine, w.grid, w.levels, w.people, w.traffic);
      this.toys = new Toys(w.live, this.phys, w.levels, w.people);
      this.wreck = new Wreck(w.live, this.phys, w.grid, w.levels, w.people, w.traffic, w.scene, this.noise, w.changed);
      this.sandbox = new Sandbox(w.live, this.phys, this.wreck.marks, this.noise, PLAIN);
      this.gadgets = new Gadgets(w.live, this.phys, this.wreck, this.sandbox, w.people, w.levels, this.wreck.marks, this.noise, w.roofs);
      this.thrills = new Thrills({
        w, phys: this.phys, marks: this.wreck.marks, noise: this.noise, sandbox: this.sandbox, gadgets: this.gadgets, pos: this.pos, feet: () => this.hero.pos, heli: () => this.sky.flight.state.pos, speed: () => this.speed,
        velocity: () => this.ride ? { x: Math.sin(this.yaw) * this.ride.v, z: Math.cos(this.yaw) * this.ride.v } : { x: this.vx, z: this.vz }, shake: k => { this.shake = Math.max(this.shake, k); }, toast: (t, s) => this.toast(t, s), title: (a, b) => this.title(a, b),
        stunt: (a, b, pay) => { this.awardStunt(a, b, pay, false); this.thrills?.react('stunt'); }, pay: n => { this.saved.credit += n; this.save(); this.noise.unlock(); this.checkAchievements(); }, wanted: (n, note, most) => this.addWanted(n, note, most), free: () => { if (this.stars) { this.hunt.over(); this.pardon = 6; } }, caught: () => { this.title('BUSTED', '巡逻车把你堵住了'); this.caught(this.hunt.peak || this.stars); },
      });
      if (!PLAIN) this.fair = new Fair(w.live, this.sandbox, this.gadgets, this.wreck.marks, this.noise, (x, z) => this.phys!.floor(x, z), {
        pay: (n, text) => { this.saved.credit += n; this.save(); this.phone.tell(`${text}，学分 +${n}`); this.checkAchievements(); }, say: (t, s) => this.toast(t, s), title: (a, b) => this.title(a, b), select: id => { this.gadgets!.select(id); this.syncGadgetUI(); },
        face: (x, z) => { const d = Math.hypot(this.pos.x - x, this.pos.z - z); this.look = Math.atan2(this.pos.x - x, this.pos.z - z) + (this.away ? Math.asin(Math.min(0.2, OUTER / d)) : 0); this.tilt = -0.05; this.idleLook = 0; }, put: (x, z) => { const [a, b] = this.w.levels.nearestFree(x, 0, z, 0.3); this.pos.set(a, 0, b); this.floorY = 0; this.halt(); },
        pop: (text, at, size, ink, key) => this.pops.say(text, at, size, ink, key), beat: q => { this.hitStopT = Math.max(this.hitStopT, q); },
      });
      this.arena = new Arena(w.live, this.phys, this.wreck.marks, this.noise); this.arena.onBowl = n => this.bowled(n);
      this.wreck.onBreak = (kind, weight) => this.onVandal(kind, weight, true);
      this.sandbox.onBreak = (name, weight) => this.onVandal(name, weight, false);
      this.sandbox.onMore = pieces => { if (this.job?.steps[this.step]?.do === 'wreck') { this.missionProg += pieces; this.say(); } };
    }
    this.ghost = new Ghost(w.live, w.traffic);
    this.ui = this.build(); this.scanTags = this.$('#d-scan'); this.impactEl = this.$('#c-impact'); this.pops = new Pops(this.ui, w.camera); this.pointer = new Guide(this.ui, w.live); this.gvision = new GVision(this.ui);
    if (this.sandbox) this.tally = new Tally(this.sandbox, this.pops, this.noise, n => { const pay = Math.min(40, n); this.saved.credit += pay; this.save(); this.noise.ring(); this.toast(`一口气推倒 <b>${n}</b> 块，新纪录！学分 +${pay}`, 3.5); }); this.net = new Together(this.stage());
    this.land = new WorldExpansion(w.live, this.phys); this.trip = new Hop(this.ui, this.noise); this.trial = new Trials(w.live, this.ui, this.noise);
    this.sky = new Sky({ w, noise: this.noise, marks: this.wreck?.marks ?? null, pos: this.pos, hero: () => this.hero, toast: (t, q) => this.toast(t, q), round: (to, dt) => this.steady ? this.round(to, dt) : to * (1 - Math.exp(-dt * 2.8)), steady: () => this.steady,
      land: (x, z, yaw, run = 0) => { const y = this.w.levels.ground(x, z, 1); this.pos.set(x, y, z); this.floorY = y; this.halt(); this.vx = Math.sin(yaw) * run; this.vz = Math.cos(yaw) * run; this.trot = run ? 1.2 : 0; this.hero.pos.set(x, Math.max(y, y < 0.05 ? this.w.people.ground(x, z, 0.4) : y), z); this.hero.yaw = this.yaw = yaw; this.head.set(0, 0, 0); this.phys?.settle(x, z); this.route(); },
      live: t => { this.skyLive = t; }, beyond: (x, z) => this.land.heightAt(x, z), feat: (a, b, pay) => { this.awardStunt(a, b, pay, false); this.noise.unlock(); },
      ring: (name, all, missed) => { const at = this.job?.steps[this.step]?.do; if (at === 'hoops') { this.trial.gate(this.missionProg++, missed); this.nextRing(); return; } this.awardStunt('穿过空中光环', name, 15, false); if (at === 'rings') { this.missionProg++; this.nextRing(); } if (all) { this.saved.credit += 120; this.save(); this.noise.unlock(); this.title('十二个光环全部穿过', '学分 +120'); } },
      landed: (how, miss, low) => this.touched(how, miss, low) });
    this.phone = new CampusPhone({
      heli: () => this.summonHeli(), jet: () => this.toJet(), drones: on => { if (on !== undefined) this.drones(on); return this.sky.show.active; },
      credit: () => this.saved.credit, score: () => this.score(), doneCount: () => this.doneCount(), upgrades: () => this.saved.up, stats: () => this.saved.stats, paint: () => this.saved.paint, stars: () => this.stars,
      clock: () => this.clockText(), where: () => this.where(),
      jobs: () => this.jobLines(), now: () => { if (!this.job) return null; this.say(); return { name: this.job.name, text: this.text.get('#g-task') ?? '' }; },
      track: id => { const m = MISSIONS.find(m => m.id === id); if (m && this.open(m)) this.guide(this.place(m.start), m.name, m); }, drop: () => { this.cancel(); this.lead(); },
      map: c => { this.map.big(c, this.pos.x, this.pos.z, this.yaw + Math.PI, this.way, this.blips()); return { at: p => this.map.at(p), spot: (x, y) => this.map.spot(x, y) }; },
      place: s => this.place(s), me: () => [this.pos.x, this.pos.z], away: p => Math.hypot(p[0] - this.pos.x, p[1] - this.pos.z), guide: (p, name) => this.guide(p, name), teleport: (s, name) => this.teleportTo(s, name),
      riding: () => this.ride?.body.kind ?? null, summon: (kind, cost) => this.summonCar(kind, cost), setPaint: hex => this.applyPaint(hex),
      preview: (c, kind, paint, yaw) => (this.stand ??= new Showroom(this.w.gl, this.w.live, this.w.traffic)).draw(c, kind, paint, yaw),
      buyUpgrade: (key, cost) => this.buyUpgrade(key, cost),
      hour: () => this.w.hour(), setHour: h => this.w.setTime(h), season: () => this.w.getSeason(), setSeason: s => this.w.season(s), weathers: () => WEATHERS(this.w.getSeason() === 'winter'), weather: id => { if (id) this.setWeather(id as WeatherId); return this.weather.kind; },
      radio: n => n === undefined ? this.noise.radio : this.noise.setRadio(n), sound: on => { if (on !== undefined) { this.noise.on = on; this.w.sound(on); } return this.noise.on && this.w.sound(); },
      detroit: on => this.w.detroit ? this.w.detroit(on) : true,
      repair: () => { this.wreck?.tidy(); this.sandbox?.tidy(); this.thrills?.tidy(); this.gadgets?.clear(); this.noise.repair(); this.toast('撞坏的东西都复原了', 2.6); },
      photo: () => { this.setPhone(false); this.setPhotoMode(true); }, apologize: () => this.apologizeClear(), close: () => this.closePhone(),
      met: () => ({ frogs: this.frogs, family: this.family }), album: this.album,
      feats: () => this.saved.feats, flair: () => this.saved.flair, setFlair: (part, i) => this.setFlair(part, i),
      story: () => ({ done: this.saved.done, plot: this.saved.plot, clues: this.saved.clues }),
    });
    this.ui.append(this.phone.root);
    this.photo = new PhotoMode({
      camera: w.camera, focus: w.focus, roofs: w.roofs, noise: this.noise, capture: w.capture, hour: w.hour, setHour: w.setTime, weathers: () => WEATHERS(w.getSeason() === 'winter'), weather: id => { if (id) this.weather.set(id as WeatherId); return this.weather.kind; },
      sky: () => ({ ...this.weather.shows, fire: this.gadgets?.sky.glow ?? 0, kind: this.weather.kind, winter: w.getSeason() === 'winter', night: w.night() }), hero: () => this.hero, riding: () => !!this.ride, feet: () => this.ride ? this.pos : this.hero.pos, exit: () => this.setPhotoMode(false),
      taken: (c, tags, fresh) => { const at = this.where(); void this.album.add(c, at, { hour: w.hour(), weather: WEATHERS(w.getSeason() === 'winter').find(k => k.id === this.weather.kind)!.name, tags }); this.saved.stats.photos++; if (fresh.length) { this.saved.credit += fresh.length * 10; this.phone.tell(`摄影清单：拍到${fresh.join('、')}，学分 +${fresh.length * 10}`); this.noise.unlock(); } else this.phone.tell(`在${at}拍了一张照片`); this.save(); this.checkAchievements(); },
    });
    this.ui.append(this.photo.root);
    this.weather.onSight = what => { if (this.on && !this.job && this.photo.needs(what)) this.toast(what === '彩虹' ? '出彩虹了，在背对太阳那一边　按 <b>K</b> 拍下来' : '打闪了　看准下一道，马上按 <b>K</b> 就能拍到', 4); };
    if (this.gadgets) { const S = this.gadgets.sky; S.onBurst = c => this.sky.show.cheer(c); this.sky.show.fire = (x, y, z, n, last) => S.burst(x, y, z, 1, last ? (Math.random() < 0.4 ? 'willow' : 'double') : 'peony', n + (Math.random() < 0.5 ? 1 : 0), last ? 0.8 : 0.6); }
    this.sky.show.onEnd = () => { if (this.on) this.toast('表演结束，在终端里可以再放一场', 4); };
    this.life = new Life({
      w, noise: this.noise, ui: this.ui, phys: this.phys, clear: p => this.clear(p), pos: this.pos, hero: () => this.hero, ride: () => this.ride, job: () => this.job, done: () => this.saved.done, open: m => this.open(m),
      campus: () => this.onCampus(), inside: () => this.indoors(), speed: () => Math.abs(this.speed), idle: () => !this.net.busy && !this.sky.on && !this.trip.on && !this.stars && !this.fair?.now && !this.again && !this.asked, drift: () => this.ride instanceof Drive && this.ride.driftDist > 4, mood: () => ({ wet: this.weather.falls > 0.2, cold: w.getSeason() === 'winter', night: w.night() > 0.6 }),
      place: q => this.place(q), goal: (x, z, r, tall = 2.4) => { const y = this.w.levels.ground(x, z, 3), far = !this.goal || Math.hypot(this.led[0] - x, this.led[1] - z) > (r ? 3 : this.ride ? 40 : 12); /* what moves is not looked for anew at every step */ if (far) this.led = [x, z]; this.goal = { x, z, y, r }; this.beacon.at(x, Math.max(y, this.w.people.ground(x, z)), z, r || 4, tall); if (far) this.route(); },
      guide: (to, name, m) => this.guide(to, name, m), pin: to => { if (this.job) return; this.next = null; this.pin = to; this.route(); if (!to) this.lead(); }, route: (a, b, ride, within) => { const l = this.nav.route(a[0], a[1], b[0], b[1], ride, 0, within); let d = l.length < 2 ? 999 : 0; for (let i = 1; i < l.length; i++) d += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return d; },
      pay: (n, what, kind) => { this.saved.credit += n; this.saved.town[kind]++; this.save(); this.noise.pass(); this.phone.tell(`${what}，学分 +${n}`); this.toast(`${what}　学分 <b>+${n}</b>`, 4); this.checkAchievements(); }, toast: (t, q) => this.toast(t, q), tell: t => this.phone.tell(t), failed: (a, b) => this.failed(a, b),
      stand: (x, z, yaw) => { const y = this.w.levels.ground(x, z, 3); this.pos.set(x, y, z); this.floorY = y; this.halt(); this.hero.pos.set(x, Math.max(y, y < 0.05 ? this.w.people.ground(x, z, 0.4) : y), z); this.hero.yaw = this.yaw = yaw; this.look = yaw + Math.PI + 0.35; this.tilt = -0.12; this.head.set(0, 0, 0); }, fireworks: (x, z) => { this.gadgets?.sky.battery(x + 6, 0.2, z - 6, 0); this.hunt.over(); this.drones(true); },
      begin: m => { if (!this.job && this.grounded()) this.begin(m); }, keep: (k, v) => { this.saved.plot[k] = v; this.save(); this.onChoiceImpact(k, v); }, way: (a, b) => this.nav.route(a[0], a[1], b[0], b[1]),
    });
    this.shift = new Shift({ cast: this.life.cast, talk: this.life.talk, place: q => this.place(q), route: (a, b, within) => this.nav.route(a[0], a[1], b[0], b[1], false, 0, within), put: (x, z) => w.levels.nearestFree(x, w.levels.ground(x, z, 3), z, 0.3), ground: (x, z) => w.people.ground(x, z), ping: () => this.noise.ping(), bump: () => this.noise.bump(3), tick: k => this.noise.heart(k), paper: () => this.noise.paper(), toast: (t, q) => this.toast(t, q) });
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
  /** cars in the traffic can be stopped and taken over too, unless there is something else to do */
  private stops(v: Vehicle) { return !!v.lane && isCar(v.kind) && !this.job && !this.net.busy && !this.life.rivals.cars.includes(v) && !this.net.friends.owns(v); }
  private nearest(reach = 2.6): Vehicle | null {
    let best: Vehicle | null = null, bd = reach;
    for (const v of this.w.traffic.all) {
      if ((v.flags & 1 && !this.stops(v)) || v.kind === 3 || this.thrills?.owns(v)) continue;
      const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      const wide = isCar(v.kind) ? carSpec(v.kind).W / 2 : 0.3;
      const a = Math.max(0, Math.abs(dx * s + dz * c) - v.half), b = Math.max(0, Math.abs(dx * c - dz * s) - wide), d = Math.hypot(a, b);
      if (d < bd) { bd = d; best = v; }
    }
    return this.floorY < 0.6 ? best : null;
  }
  /** whatever stood by a starting ring and was ridden off is put back when the job is taken up again */
  private restock(m: Mission) { const [x, z] = this.place(m.start); for (const h of this.homes) if (!(h.v.flags & 1) && Math.hypot(h.x - x, h.z - z) < 16 && Math.hypot(h.v.pos.x - x, h.v.pos.z - z) > 16) this.rehome(h); }
  private rehome(h: { v: Vehicle; x: number; z: number; yaw: number }) { h.v.pos.set(h.x, Math.max(0.012, this.w.people.ground(h.x, h.z, 0.4)), h.z); h.v.yaw = h.yaw; h.v.v = 0; h.v.lie?.set(0, 0, 0, 0); h.v.hurt = undefined; h.v.astray = false; h.v.holds = 0; this.phys?.moved(h.v); }
  /** what was left in the road and has kept the traffic standing is taken home once nobody is near to see it */
  private tow() { for (const h of this.homes) if ((h.v.holds ?? 0) > 15 && h.v !== this.ride?.body && Math.hypot(h.v.pos.x - this.pos.x, h.v.pos.z - this.pos.z) > 85 && Math.hypot(h.x - this.pos.x, h.z - this.pos.z) > 40) this.rehome(h); }
  /** he sits in one of that kind, and it stands there */
  private sitIn(kind: 4 | 5, x: number, z: number, yaw: number) {
    const own = this.ride?.body; if (this.ride) this.leaveRide(this.ride); const spare = this.homes.map(h => h.v).filter(v => v.kind === kind && !v.lane && !(v.flags & 1)).sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z))[0];
    const v = own?.kind === kind && !own.lane ? own : spare ?? this.w.traffic.park(kind, x, z, yaw, this.saved.paint), r = new Ride(v, this.w.grid, this.w.levels, this.w.people, this.w.traffic), near = this.w.traffic.all.filter(o => o !== v && Math.hypot(o.pos.x - x, o.pos.z - z) < 16);
    for (let k = 0; k < 300; k++) { const a = k * 2.39996, d = Math.sqrt(k) * 0.35, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (!r.fits(X, Z, yaw) || near.some(o => Math.hypot(o.pos.x - X, o.pos.z - Z) < (kind === 5 ? 4.6 : 2.6))) continue; x = X; z = Z; break; }
    v.pos.set(x, Math.max(0.012, this.w.people.ground(x, z, 0.4)), z); v.yaw = yaw; v.v = 0; v.lie?.set(0, 0, 0, 0); v.sway = v.hurt = undefined; v.astray = false; this.phys?.moved(v); this.pos.set(x, 0, z); this.floorY = 0; this.phys?.settle(x, z); this.mount(v, true); if (this.ride) (this.ride as Ride).nitro = 1; this.look = yaw + Math.PI; this.tilt = -0.14; this.head.set(0, 0, 0);
  }
  private mount(v = this.nearest(), quiet = false) {
    if (!v) return; if (this.job?.sneak) { this.toast('骑车太显眼了，走着溜出去', 2.5); return; } const taken = !!v.lane; if (taken) { this.w.traffic.knock(v); v.v = 0; } v.astray = false; this.slideT = 0; this.surf = null; this.thrills?.let();
    this.ride = this.phys ? new Drive(v, this.w.grid, this.w.levels, this.w.people, this.w.traffic, this.phys) : new Ride(v, this.w.grid, this.w.levels, this.w.people, this.w.traffic);
    this.applyUpgrades();
    v.flags |= 1; this.rush = this.brake = false; this.away = Math.max(this.away, 1); this.idleLook = 9; this.tricks.reset(); this.watch.reset(); this.track.reset(); if (quiet) return; this.noise.ping(); this.route();
    if (taken) { this.addWanted(26, '有人在路上拦车，巡逻车出动了！', 2); this.thrills?.react('siren'); this.toast(`<b>接管了这辆${this.ride.body.kind === 6 ? '巴士' : '车'}</b>　${PLAIN ? '' : '<b>Y</b> 弹跳　<b>Q</b> 车尾道具　'}开快了按 <b>F</b> 跳车　开进喷漆坊换色就能甩掉巡逻车`, 5.5); return; }
    this.toast(this.fingers ? '摇杆<b>向上</b>前进　点<b>氮气</b>极速冲刺　点右上角<b>专注</b>慢动作' : this.ride.car ? '<b>W S</b> 油门刹车　<b>N</b> 氮气　<b>X</b> 焦点慢动作　<b>空格</b> 漂移，腾空时按住它加 <b>W A S D</b> 翻转　<b>L</b> 远光　<b>G</b> 瞬修　<b>C</b> 电台　<b>B</b> 终端' : '<b>W S</b> 加速刹车　<b>A D</b> 转向　<b>N / Shift</b> 加速　<b>X</b> 慢动作　<b>F</b> 下车', 6.5);
  }
  private dismount(force = false) {
    const r = this.ride, roll = !!r && !force && r.car && Math.abs(r.v) > 5 && !r.airborne && !this.job && !this.net.busy; if (!r || (!force && !roll && (Math.abs(r.v) > 2.2 || r.airborne))) { if (r) this.toast(r.airborne ? '落地停稳再下车' : '先停稳再下车', 2); return false; } const b = r.body, L = this.w.levels, s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    for (const [a, f] of [[r.wide + 0.55, 0], [-r.wide - 0.55, 0], [r.wide + 0.9, -1], [-r.wide - 0.9, -1], [0, -r.half - 0.7], [0, r.half + 0.7]]) { const x = b.pos.x + c * a + s * f, z = b.pos.z - s * a + c * f; const y = L.ground(x, z, Math.max(0, b.pos.y)); if (!L.free(x, y, z, 0.24)) continue; this.pos.set(x, y, z); this.floorY = y; const v = r.v; this.leaveRide(r, roll);
      if (roll) { const k = Math.sign(a) || 1, e = Math.min(8, v * 0.35); this.vx = c * k * 4.6 + s * e; this.vz = -s * k * 4.6 + c * e; this.slideT = 0.72; this.shake = Math.max(this.shake, 0.25); this.wreck?.marks.puff(1, x, y + 0.3, z, 14, 3.8, 0.45, 0.85); this.noise.bump(5); this.awardStunt('💥 翻滚跳车！', '车自己接着往前滑', 6, false); }
      return true; }
    this.toast('这里太窄，下不了车', 2); return false;
  }
  private leaveRide(r: Ride, roll = false) { { const b = r.body, y = this.phys?.floor(b.pos.x, b.pos.z) ?? b.pos.y; if (b.pos.y > y + 0.5) { b.pos.y = y; b.lie?.set(0, 0, 0, 0); } } /* never left hanging in the air */ this.hero.pos.set(this.pos.x, this.floorY < 0.05 ? this.w.people.ground(this.pos.x, this.pos.z, 0.4) : this.floorY, this.pos.z); r.v = r.body.v = r.body.brake = 0; r.body.flags &= ~1; r.end(roll); this.hero.tip = undefined; this.halt(); this.ride = null; this.rush = this.brake = false; this.yaw = r.body.yaw; this.noise.drive(null, 0, 0); this.noise.nitro(false); this.$('#g-rush').style.opacity = '0'; if (this.on) this.route(); }

  /** standing still, both feet on the ground */
  /** seconds: running out the speed of a landing */ private trot = 0; private halt() { this.vx = this.vz = this.vy = this.speed = this.dip = this.hop = this.rub = 0; this.air = false; }

  /* ---- starting and stopping ---- */
  start(at: Spot = START, who = this.saved.who) {
    this.saved.who = who; this.save(); this.on = true; this.paused = false; this.setPhotoMode(false); this.setPhone(false); this.setSlowMo(false, true); this.focus = 1; this.combo = 0; this.comboT = 0; this.hitStopT = 0; this.timeScale = 1; this.calm(); if (PHONE) this.touching(); document.body.classList.add('playing'); this.ui.hidden = false; this.noise.start();
    if (!this.hero || this.hero.body !== who) this.hero = this.w.people.make(who, { pose: 'idle', clip: 'idle', size: SIZE, glasses: false, tint: 0.5 }, 77); this.w.people.hero = this.hero;
    this.land.show(true); this.w.grid.outer = (x, z) => this.land.isBlocked(x, z);
    const [x, z] = this.w.levels.nearestFree(wx(at[0]), 0, wz(at[1]), 0.3); this.pos.set(x, 0, z); this.floorY = 0; this.halt();
    this.hunt.drop(); this.pardon = 0; this.applyUpgrades();
    this.phys?.settle(x, z); this.phys?.tidy(); this.toys?.show(true); this.wreck?.tidy(); this.wreck?.show(true); this.sandbox?.tidy(); this.sandbox?.show(true); this.thrills?.show(true); this.arena?.tidy(); this.arena?.show(true); this.gadgets?.clear(); this.gadgets?.show(true); this.fair?.show(true); this.life.show(true); this.sky.open(true);
    this.yaw = Math.PI / 2; this.look = -Math.PI / 2; this.tilt = -0.14; this.idleLook = 0; this.head.set(0, 0, 0); this.marks(); this.syncGadgetUI(); this.steer(0.001); this.lead(8);
    this.title('太和中学', !this.saved.done.first ? '按 B 打开校园终端叫车改装；北操场有飞车挑战，机场有战斗机！' : this.next ? '跟着黄线去下一件事，按 B 打开校园终端改装与传送' : '任务都做完了！试试焦点慢动作 (X)、极限擦车连击与满级改装');
    this.toast(this.fingers ? '点右上角<b>终端</b>叫车/改装/传送　点<b>专注</b>开慢动作' : `<b>B</b> 校园终端(叫车/改装/传送)　<b>X</b> 焦点慢动作　${PLAIN ? '' : '<b>1-7/Tab</b> 物理道具　'}<b>F</b> 上车　<b>K</b> 拍照`, 9);
  }
  stop() {
    this.net.leave(); this.weather.stop();
    if (this.ride) this.leaveRide(this.ride);
    this.setPhotoMode(false); this.setPhone(false); this.setSlowMo(false, true); this.timeScale = 1; this.cancel(); this.hunt.drop(); this.asked = null; this.$('#g-held').hidden = true; this.landed.off(); this.flying = null; this.on = false;
    this.toys?.show(false); this.wreck?.tidy(); this.wreck?.show(false); this.sandbox?.tidy(); this.sandbox?.show(false); this.thrills?.show(false); this.arena?.show(false); this.pops.clear(); this.ruin = null; this.gadgets?.clear(); this.gadgets?.show(false); this.fair?.show(false); this.life.show(false); this.sky.open(false); this.land.show(false); this.w.grid.outer = null;
    this.w.people.hero = null; this.w.people.keep.r = 0; this.w.live.cinema = 0; if (this.filmDof) { this.w.focus.enabled = false; this.filmDof = false; } this.scanWave.off(); this.scanT = 0; this.scanTags.innerHTML = ''; this.ui.classList.remove('scan'); this.impactT = 0; this.impactEl.classList.remove('on'); this.beacon.off(); this.pointer.off(); this.starts.forEach(b => b.off()); this.showMap(false); this.menu(false); this.setWheel(false);
    this.gvision.update(99, 1, false); this.ui.hidden = true; document.body.classList.remove('playing', 'slowmo'); this.noise.stop(); if (document.pointerLockElement) document.exitPointerLock();
  }
  private save() { this.saved.top = this.score(); try { localStorage.setItem(KEY, JSON.stringify(this.saved)); } catch { /* private window */ } }

  /* ---- Campus Phone & Progression ---- */
  private doneCount() { return Object.keys(this.saved.done).length; }
  private score() { return scoreOf(this.saved.credit, this.doneCount(), this.saved.up, this.saved.top); }
  private rank() { return rankFor(this.saved.credit, this.doneCount(), this.saved.up, this.saved.top); }
  private clockText() { const m = Math.round(this.w.hour() * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  private jobLines(): JobLine[] {
    // the one under way is a copy with its own steps (made)
    return MISSIONS.map(q => { const on = this.job?.id === q.id, m = on ? this.job! : q, at = this.place(m.start), best = this.saved.done[m.id];
      return { id: m.id, name: m.name, brief: m.brief, credit: m.credit, limit: m.limit, medals: m.made ? undefined : marksOf(m), grade: this.saved.grade[m.id], steps: !m.steps.length ? ['接下来才知道去哪里，每次都不一样'] : m.tale ? ['跟着故事走，下一步会有人告诉你'] : m.steps.map(s => s.do === 'fact' ? `读一读${s.title}的来历` : s.do === 'clue' ? `记录线索：${s.title}` : s.do === 'go' && s.riddle && !(m.id in this.saved.done) ? `线索：${s.riddle}` : s.say ?? ''), state: on ? 'on' : best !== undefined ? 'done' : this.open(m) ? 'open' : 'shut', best: best ?? 0, trial: this.trial?.about(q), first: MISSIONS.find(q => q.id === m.needs)?.name, away: Math.hypot(at[0] - this.pos.x, at[1] - this.pos.z), at, spot: m.start }; });
  }
  /** the yellow line leads there */
  private guide(to: XZ, name: string, m: Mission | null = null) { if (this.job) return; this.next = m; this.pin = to; this.closePhone(); this.route(); this.toast(this.way.length > 1 ? `黄线已指向 <b>${name}</b>` : `这里找不到去 <b>${name}</b> 的路，换个地方试试`, 3); }
  /** back into the game, and the mouse looks round again if it did before */
  private closePhone() { this.setPhone(false); if (this.relock) { this.relock = false; void (this.w.dom.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } }
  private applyUpgrades() {
    if (this.ride && this.net.racing) this.ride.tuning = { turbo: 0, tires: 0, drift: 0, air: 0 }; // everybody's car alike
    else if (this.ride) this.ride.tuning = { turbo: this.saved.up.turbo, tires: this.saved.up.tires, drift: this.saved.up.drift, air: this.saved.up.air };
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
        this.toast(`获得徽章：<b>${a.name}</b>（奖励 +25 学分）`, 4.5); this.phone.tell(`获得徽章“${a.name}”，学分 +25`);
      }
    }
    if (newly) this.save();
  }
  private setPhone(on: boolean) {
    if (on === this.phone.open) return;
    if (on && (!this.on || this.photoMode || this.asked)) return;
    if (on) { this.menu(false); this.showMap(false); this.setWheel(false); this.calm(); this.relock = !!document.pointerLockElement; if (this.relock) { this.locked = false; document.exitPointerLock(); } }
    this.phone.show(on);
    this.syncGadgetUI();
  }
  private setSlowMo(on: boolean, silent = false) {
    if (on && this.focus < 0.12) on = false;
    if (on === this.slowMoOn) return;
    this.slowMoOn = on;
    document.body.classList.toggle('slowmo', on);
    if (!silent) this.noise.slowMo(on);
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
  private grounded() { if (this.net.busy) { this.toast('这一局结束后再用', 2); return false; } if (this.sky.on) this.toast('先落到地面', 2); return !this.sky.on; }
  private summonHeli() {
    if (!this.grounded()) return; if (this.ride && !this.dismount(true)) return; this.closePhone(); if (this.sky.summon(this.yaw)) { this.noise.repair(); this.toast('<b>直升机</b>停在前方，走近按 F 坐进去', 3.2); } else this.toast('附近没有够大的空地，去运动场或广场上再叫', 3);
  }
  private drones(on: boolean) {
    const c = this.sky.show.center; this.sky.show.setActive(on, this.pos.x, this.pos.z); if (!on) return; if (this.w.hour() < 19.2) this.w.setTime(20.2); if (this.weather.kind !== 'clear') this.weather.set('clear');
    const far = Math.hypot(c.x - this.pos.x, c.z - this.pos.z); if (!this.sky.on && !this.life.film) { this.look = Math.atan2(this.pos.x - c.x, this.pos.z - c.z); this.tilt = Math.min(0.75, Math.atan2(c.y - 8, far)); this.idleLook = 0; }
    let shut = far > 190; for (let k = 4; k < far - 30 && !shut; k += 3) shut = this.w.roofs.at(this.pos.x + (c.x - this.pos.x) * k / far, this.pos.z + (c.z - this.pos.z) * k / far) > this.pos.y + 2 + (c.y - 14) * k / far;
    if (shut && !this.job && !this.sky.on) this.guide(this.place([185, 366]), '湖边'); // houses stand in between: the way to where one sees it
    this.toast(`${shut ? '无人机从状元湖上升起来了，这里看不全，跟着黄线到湖边看' : '无人机从状元湖上升起来了'}<br><small>放一枚烟花，它们会跟着变成烟花的颜色</small>`, 5);
  }
  /** of a course the next one, else the nearest not flown through yet */
  private nextRing() {
    const f = this.sky.flight; let p = f.nextRing, bd = 1e9; if (!p) SKY_RINGS.forEach((_, i) => { if (f.ringsHit.has(i)) return; const q = f.ringAt(i), d = Math.hypot(q.x - this.pos.x, q.z - this.pos.z); if (d < bd) { bd = d; p = q; } });
    this.ringTo = p; if (p) this.goal = { x: p.x, z: p.z, y: p.y, r: 0 }; this.route(); this.say();
  } private ringTo: THREE.Vector3 | null = null;
  private summonCar(kind: 5 | 6 | 1 | 0 | 4, cost: number) {
    if (!this.grounded()) return;
    if (this.saved.credit < cost) { this.toast('学分不足，多做任务或特技赚学分吧', 2.5); return; }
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
    if (this.ride) {
      const c = new THREE.Color(hex).convertLinearToSRGB();
      this.ride.body.paint.set(c.r, c.g, c.b, this.ride.body.kind === 5 ? 0.72 : 0.28);
      this.wreck?.marks.puff(2, this.pos.x, this.pos.y + 1, this.pos.z, 12, 3, 0.02, 0.4);
    }
    this.noise.ping();
    this.toast(this.ride ? '新车漆已经喷上' : '已选好，下次叫车就是这个颜色', 2);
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
  /** out of the air anywhere to the way in towards the runway */
  private jetHome() { if (this.trip.on) return; this.trip.dip(() => { this.sky.headHome(); this.halt(); this.idleLook = 9; }); }
  /** to the jet at the end of its runway, and into it */
  private toJet() {
    if (this.stars || this.job) { this.toast(this.stars ? '保安正在找你，甩掉他们才能去' : '先做完手上的任务，或者放弃它', 3); return; } if (!this.grounded() || this.trip.on) return; if (this.ride) this.leaveRide(this.ride);
    this.closePhone(); this.calm(); this.sky.jet.resetRunway(); this.trip.go(this.pos, this.sky.jet.state.pos, () => { this.halt(); this.head.set(0, 0, 0); this.sky.boardJet(); this.look = this.sky.yaw + Math.PI; this.tilt = -0.1; this.idleLook = 9; this.phys?.settle(this.pos.x, this.pos.z); });
  }
  /** houses of the county have arrived (taihe.ts): the ground was laid without them, and somebody on foot may now stand in one */
  private housesCame() {
    for (const [x, z, r] of came) this.phys?.relay(x, z, r); came.length = 0; const p = this.pos; if (this.ride || this.sky.on || farmed(p.x, p.z) < 30 || this.w.levels.free(p.x, this.floorY, p.z, 0.2)) return;
    const [x, z] = this.w.levels.nearestFree(p.x, this.floorY, p.z, 0.35); p.set(x, this.floorY, z); this.phys?.settle(x, z);
  }
  private teleportTo(spot: Spot, name: string) {
    if (this.stars || this.job?.tale || this.job?.sneak || this.job?.limit || this.job?.medals || this.job?.trial) { this.toast(this.stars ? '保安正在找你，甩掉他们才能传送' : '这件任务要靠自己跑，做完或放弃后才能传送', 3); return; }
    if (!this.grounded() || this.trip.on) return; if (this.ride) this.leaveRide(this.ride);
    const [x, z] = this.w.levels.nearestFree(wx(spot[0]), 0, wz(spot[1]), 0.35);
    const y = this.w.levels.ground(x, z, 3);
    this.closePhone(); this.calm(); this.trip.go(this.pos, new THREE.Vector3(x, y, z), () => { this.pos.set(x, y, z); this.floorY = y; this.halt(); this.head.set(0, 0, 0); this.phys?.settle(x, z); this.route(); this.toast(`到了 <b>${name}</b>`, 2.4); });
  }
  private apologizeClear() {
    if (this.job?.steps.some(s => s.do === 'escape' || s.do === 'alarm')) { this.toast('这件任务要靠自己甩掉保安，道歉没有用', 3); return; } // else the pursuit that makes the job could be bought off
    if (this.stars <= 0 || this.saved.credit < 20) return; if (this.hunt.kept) { this.toast('演练中不能认错，靠自己甩掉他们', 3); return; }
    this.saved.credit -= 20; this.save();
    this.clearWanted();
    this.noise.pass();
    this.toast('保安接受了你的道歉，不再追你', 3); this.phone.tell('向保安认错，学分 −20');
  }

  /* ---- jobs ---- */
  private open(m: Mission) { return !m.needs || m.needs in this.saved.done; }
  private place(s: Spot): XZ { const k = s.join(); let p = this.free.get(k); if (!p) this.free.set(k, p = this.w.levels.nearestFree(wx(s[0]), this.w.levels.ground(wx(s[0]), wz(s[1]), 3), wz(s[1]), 0.3)); return p; }
  private marks() { MISSIONS.forEach((m, i) => { const [x, z] = this.place(m.start); if (this.job || this.net?.busy || !this.open(m)) this.starts[i].off(); else this.starts[i].at(x, this.w.people.ground(x, z), z, 1.3, 1.7, m.id in this.saved.done ? '#8fd3ff' : m.tale?.side ? '#3fe0c5' : '#ffcf3f'); }); }
  private near(): Mission | null { if (this.job || this.sky.on || this.net.busy) return null; for (const m of MISSIONS) if (this.open(m)) { const [x, z] = this.place(m.start); if (Math.hypot(x - this.pos.x, z - this.pos.z) < (this.ride && m.trial ? 4.5 : 1.8) && this.floorY < 1) return m; } return null; }
  /** the yellow line leads to the nearest job not done yet, unless it is nearer than that */
  private lead(least = 0) {
    this.next = null; if (this.job || this.net?.busy) return; let bd = 1e9; const plot = MISSIONS.find(m => m.tale && !m.tale.side && this.open(m) && !(m.id in this.saved.done)); /* the main story first */ for (const m of plot ? [plot] : MISSIONS) if (this.open(m) && !(m.id in this.saved.done)) { const [x, z] = this.place(m.start), d = Math.hypot(x - this.pos.x, z - this.pos.z); if (d < bd) { bd = d; this.next = m; } }
    if (this.next && bd < least) this.next = null; this.pin = this.next ? this.place(this.next.start) : null; this.route();
  }
  /** not done in time, or caught */
  private failed(a: string, b: string) { const m = this.job; if (m) this.phone.tell(`“${m.name}”没完成：${a}`); this.from = m?.tale ? this.mark : m?.sneak && this.step ? { step: this.step, time: this.time } : null; if (m?.made) { this.saved.streak = 0; this.save(); } this.title(a, b); this.cancel(); this.again = m; this.againT = 20; }
  private retry() {
    const c = this.job?.trial && !this.trial.waiting ? this.job : this.job ? null : this.again; if (c?.trial) { this.cancel(); this.sky.reset(); this.begin(c, 0, true); return; }
    if (!this.job && !this.again) { this.rerun(); return; }
    this.takeUp();
  }
  /** the last challenge once more, from where the run-up began */
  private rerun() {
    const q = this.redo; if (!q || this.stars) return; this.redo = null; if (!q.feat) { if (!this.ride && this.sky.again()) this.look = this.sky.yaw + Math.PI; return; }
    const f = q.feat, d = this.ride; if (!(d instanceof Drive)) return; const at = this.track.back(f.x, f.z, { jump: 75, speed: 140, drift: 45, bowl: 60, land: 0, glide: 0 }[f.kind], (x, z, yaw) => d.fits(x, z, yaw) && this.w.traffic.all.every(v => v === d.body || Math.hypot(v.pos.x - x, v.pos.z - z) > 6)); if (!at) return;
    if (f.kind === 'bowl') this.arena?.tidy(); this.sitIn(d.body.kind as 4 | 5, at.x, at.z, at.yaw);
  }
  private takeUp() { const m = this.again; if (!m || this.job) return; this.sky.reset(); if (this.ride) this.leaveRide(this.ride); const from = this.from, last = from && m.steps[from.step - 1], [x, z] = from?.at ?? this.place(last && last.do === 'go' ? last.to : m.start), y = from?.y ?? this.w.levels.ground(x, z, 3); this.pos.set(x, y, z); this.floorY = y; this.hunt.over(); this.pardon = 0; this.look = from?.look ?? this.look; this.halt(); this.head.set(0, 0, 0); this.told = true; const car = from?.ride; if (car) { const b = car.v; if (b.lane) this.w.traffic.knock(b); b.astray = false; b.hurt = b.lie = b.sway = undefined; b.pos.set(car.x, 0.02, car.z); b.yaw = car.yaw; b.v = 0; this.phys?.moved(b); this.pos.set(car.x, 0, car.z); this.mount(b); } this.begin(m, from?.step ?? 0); this.told = false; if (from && this.job) this.time = Math.min(from.time, (m.limit ?? 1e9) - 60); }
  /** the rooms are there now: places in them are looked up again among the real furniture */
  opened() { const s = this.job?.steps[this.step]; if (s?.do === 'room') this.aim(this.step); if (this.on) this.toast('教室都布置好了，可以进楼了', 3); }
  private wait(): string { return `教室还在布置（${Math.floor((this.w.enter.coming() ?? 1) * 100)}%），稍等一下再进`; }
  /** the job as it goes this time: some are different every time */
  private made(m: Mission): Mission {
    if (m.made) return m;
    const far = (stops: Spot[]) => { let d = 0; for (let i = 1; i < stops.length; i++) { const w = this.nav.route(...this.place(stops[i - 1]), ...this.place(stops[i])); for (let k = 1; k < w.length; k++) d += Math.hypot(w[k][0] - w[k - 1][0], w[k][1] - w[k - 1][1]); } return d; };
    if (m.id === 'errand') return errand(m, this.saved.streak, far);
    if (m.id === 'drill') { const n = this.drillLevel(); return { ...m, name: `安保演练 第 ${n} 关`, brief: `你扮演闯校园的人，${['两名保安', '三名保安', '三名保安和一名骑车的', '四名保安和一名骑车的', '五名保安和两名骑车的'][n - 1]}来找你。躲到星星全灭，或者撑过 ${50 + n * 10} 秒，都算过关。不能出校门。`, credit: 20 + n * 15 }; }
    const v = m.vary && m.id in this.saved.done ? [m as { brief: string; steps: Step[] }, ...m.vary] : null; return v ? { ...m, ...v[Math.floor(Math.random() * v.length)], vary: undefined } : draw(m, far);
  }
  /** the drill is also won by not being stopped for so long */
  private holdOut() { return 50 + this.drillLevel() * 10; }
  private drillLevel() { return Math.min(5, this.saved.drill + 1); }
  begin(from: Mission, step = 0, quick = false) {
    if (from.limit && this.w.enter.coming() !== null && from.steps.some(s => s.do === 'room')) { this.toast(`这件事要赶时间，而${this.wait()}`, 3); return; }
    if (this.job) return; // one at a time: a new one never does away with what the other asks for
    if (this.stars) { this.toast('保安还在找你，先甩掉他们再接任务', 3); return; }
    if (from.tale?.open && !step && !this.told) { if (from.air) { this.before ??= this.weather.kind; this.w.setTime(from.air.hour); this.weather.set(from.air.weather); } this.beacon.off(); this.starts.forEach(b => b.off()); this.life.open(from, () => { this.told = true; this.begin(from); }); return; } this.told = false; this.life.events.clear(); if (from.tale && !step) { this.mark = null; if (from.tale.hour !== undefined) this.w.setTime(from.tale.hour); }
    if (this.sky.on) return; const m = this.made(from); if (m.air) { this.before ??= this.weather.kind; this.w.setTime(m.air.hour); this.weather.set(m.air.weather); } this.slips = { stars: 0, knocks: 0, knockAt: -9, dodges: 0 }; this.pellets = 3;
    if (m.id === 'wreck') { this.sandbox?.tidy(); this.thrills?.tidy(); this.wreck?.tidy(); }
    if (m.tale?.alone) this.life.empty(true); this.job = m; this.time = 0; if (m.trial?.kind === 'time' && m.trial.ride !== 'heli') this.ghost.begin(m.id); else this.ghost.stop(); this.shift.begin(m); this.running = !!(m.limit || m.medals || m.bonus?.kind === 'quick'); this.pin = this.next = this.again = null; this.ready = [this.pos.x, this.pos.z]; this.restock(m); this.marks(); this.redo = null; if (m.trial) { this.bigT = 0; this.$('#g-big').classList.remove('on'); this.ui.classList.remove('titled'); this.put('#g-toast', ''); } else if (m.tale && step) this.toast('从刚才那里接着来', 2); else this.title(m.name, m.brief + (m.legs && !m.made ? `　金牌：${clock(marksOf(m)![0])} 内` : '') + (m.bonus ? `　附加目标：${m.bonus.text}` : '')); this.noise.ping(); if (m.sneak) { this.hunt.drop(); this.patrol.quiet = !!m.tale?.alone; this.patrol.begin([this.pos.x, this.pos.z], this.plan(m), m.tale ? 5 : !(m.id in this.saved.done) ? 4 : 6, m.tale ? 20 : 90); this.noise.bell(); if (step) this.patrol.spots = 1; if (m.steps.slice(0, step).some(s => s.do === 'rest')) this.patrol.end(); } this.aim(step); if (m.trial) this.line(m, quick);
  }
  /** to the start line of a contest, in what it is done with */
  private line(m: Mission, quick: boolean) {
    const t = m.trial!; this.ready = null; this.take = 0;
    if (t.ride === 'heli') { if (this.ride) this.leaveRide(this.ride); const f = this.sky.flight; f.resetPad(); const p = f.nextRing!; f.state.yaw = Math.atan2(p.x - f.state.pos.x, p.z - f.state.pos.z); f.state.rpm = 0.8; this.pos.copy(f.state.pos); this.sky.board(true); this.look = f.state.yaw + Math.PI; this.tilt = -0.16; }
    else if (t.at) this.sitIn(t.ride, ...this.place(t.at), t.yaw! / 180 * Math.PI); else { const R = this.life.rivals, yaw = R.heading, g = R.grid; this.sitIn(t.ride, g.x, g.z, yaw); }
    if (t.road) this.w.traffic.close(t.road === 'few', v => this.phys?.moved(v));
    const far: number[] = []; let [x, z] = [this.pos.x, this.pos.z], d = 0; this.gateWas = [x, z]; for (const s of m.steps) for (const to of s.do === 'hoops' ? s.order.map((i): XZ => [wx(SKY_RINGS[i].sx), wz(SKY_RINGS[i].sy)]) : s.do === 'go' || s.do === 'land' ? [this.place(s.to)] : []) { d += Math.hypot(to[0] - x, to[1] - z); [x, z] = to; far.push(d); }
    this.trial.begin(m, far, quick); this.route(); this.say();
  }
  /** a contest: where to go next is marked on the screen */
  private marked(): THREE.Vector3 | null {
    const s = this.job && (this.job.trial || this.job.steps[this.step]?.do === 'rings' && this.sky.on) ? this.job.steps[this.step] : null; if (!s) return this.sky.mode ? this.sky.target : null; if (s.do === 'hoops' || s.do === 'rings') return this.ringTo;
    if (s.do === 'show') { let best: THREE.Vector3 | null = null, bd = 1e9; for (const r of RAMPS) { const x = wx(r.sx), z = wz(r.sy), dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz) + (dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw) > 12 ? 0 : 90); if (d < bd) { bd = d; best = _v.set(x, 2.6, z); } } return best; }
    return this.goal ? _v.set(this.goal.x, this.goal.y + 3, this.goal.z) : null;
  }
  /** down from the air */
  private touched(how: 'chute' | 'wingsuit', miss: number, low: number) {
    this.dip = 0.18; this.noise.bump(4); if (this.job?.steps[this.step]?.do === 'land') { this.take = miss < 2.2 ? 5 : miss < 4.5 ? 3 : 0; return; }
    const score = Math.max(0, Math.round(100 - Math.max(0, miss - 0.5) * 6)), f = FEATS.find(f => f.kind === 'land')!, g = FEATS.find(f => f.kind === 'glide')!; this.awardStunt(miss < 2.2 ? '🎯 正中靶心！' : miss < 7 ? '🎯 落进红圈' : '平稳落地', miss < 60 ? `离靶心 ${miss.toFixed(1)} 米` : how === 'chute' ? '降落伞着陆' : '翼装着陆', miss < 2.2 ? 40 : miss < 7 ? 22 : 8, false);
    if (low >= 30) this.result(g, low); if (score) this.result(f, score); this.redo = { name: '回到空中再跳一次', left: 14, feat: null };
    const far = this.fromSchool(); if (far > 2500) this.toast(`落地了，这里离学校 <b>${(far / 1000).toFixed(0)} 公里</b>　按 <b>B</b> 打开终端，可以叫车，也可以传送回去`, 7);
  }
  /** the way through all the places of a job, one point every few metres */
  private plan(m: Mission): XZ[] { const out: XZ[] = []; let [x, z] = this.place(m.start); for (const s of m.steps) if (s.do === 'go') { const [u, v] = this.place(s.to); out.push(...this.nav.route(x, z, u, v).filter((_, i) => i % 5 === 0)); x = u; z = v; } return out; }
  /** the extra of the job: is it still to be had */
  private kept(m: Mission): boolean { const b = m.bonus; if (!b) return false; return b.kind === 'calm' ? !this.slips.stars : b.kind === 'ghost' ? !this.patrol.spots : b.kind === 'whole' ? this.shift.whole : b.kind === 'gentle' ? this.slips.knocks <= b.most : this.time <= b.sec; }
  private matchRide(what: 'bike' | 'car' | 'sport' | 'bus' | 'any', kind: number) {
    if (what === 'any') return true;
    if (what === 'sport') return kind === 5;
    if (what === 'bus') return kind === 6;
    if (what === 'car') return isCar(kind);
    return !isCar(kind);
  }
  /** the transmitter with its back to the wall nearest to that place */
  private backed(x: number, y: number, z: number) {
    const L = this.w.levels; let best = [1e9, 0]; for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * Math.PI; for (let d = 0.6; d < 2.4; d += 0.1) if (!L.free(x + Math.sin(a) * d, y, z + Math.cos(a) * d, 0.05)) { if (d < best[0]) best = [d, a]; break; } }
    const [d, a] = best[0] < 9 ? best : [1, 0], k = Math.max(0.75, d - 0.24); this.rack = this.things.rack(x + Math.sin(a) * k, y, z + Math.cos(a) * k, a + Math.PI);
  }
  private aim(i: number) {
    this.step = i; this.missionProg = 0; const rack = this.rack; this.rack = null; this.things.clear(); if (rack && i > 0) this.rack = this.things.rack(rack.position.x, rack.position.y, rack.position.z, rack.rotation.y); this.left = []; this.goal = null; this.inner = null; this.within = false; this.houses.clear(); this.beacon.off(); const s = this.job!.steps[i]; if (!s) return this.finish(); if (!matchesWhen(this.saved.plot, s.when)) return this.aim(i + 1);
    if (this.job!.tale && s.do !== 'escape' && s.do !== 'choose' && s.do !== 'clue' && this.floorY > -0.5) { const b = this.ride?.body; this.mark = { step: i, time: this.time, at: [this.pos.x, this.pos.z], y: this.floorY, look: this.look, ride: b ? { v: b, x: b.pos.x, z: b.pos.z, yaw: b.yaw } : undefined }; }
    if (s.do === 'rest') { this.patrol.end(); return this.aim(i + 1); }
    if (s.do === 'fact') { this.fact(s.title, s.text); return this.aim(i + 1); }
    if (s.do === 'clue') { if (!this.saved.clues.includes(s.id)) { this.saved.clues.push(s.id); this.save(); } this.noise.paper(); this.fact(s.title, s.text); this.impact('◇ 线索已写入流程图', s.title.replace(/^线索记录：/, ''), 'clue'); this.phone.tell(`记入剧情档案：${s.title.replace(/^线索记录：/, '')}`); return this.aim(i + 1); }
    if (s.do === 'alarm') { this.wanted(s.stars, s.say); return this.aim(i + 1); }
    if (s.do === 'go') { const [x, z] = this.place(s.to), y = this.w.levels.ground(x, z, 3); this.goal = { x, z, y, r: s.r ?? 1.5 }; const race = !!this.job!.trial; this.beacon.at(x, Math.max(y, this.w.people.ground(x, z)), z, this.goal.r, race ? 5 : 2.4); const n = race ? this.job!.steps[i + 1] : null; if (n?.do === 'go') { const [a, b] = this.place(n.to); this.trial.ahead(a, this.w.people.ground(a, b), b, n.r ?? 4); } else this.trial.alone(); }
    if (s.do === 'ride') { let bd = 1e9; for (const v of this.w.traffic.all) if (!(v.flags & 1) && v.kind !== 3 && this.matchRide(s.what, v.kind)) { const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) - (this.job!.tale && v.kind === 5 ? 25 : 0); /* the story talks of the sports car */ if (d < bd) { bd = d; this.goal = { x: v.pos.x, z: v.pos.z, y: 0, r: 1.3 }; } } if (this.goal) this.beacon.at(this.goal.x, this.w.people.ground(this.goal.x, this.goal.z), this.goal.z, 1.3, 2); }
    if (s.do === 'room') { const c = this.w.enter.find(s.id, s.kind, s.f); if (c) { const p = new THREE.Vector3(c.L - 1.0, 0, -c.D + 1.0).applyMatrix4(c.m), [x, z] = this.w.levels.nearestFree(p.x, c.y, p.z, 0.26); this.goal = { x, z, y: c.y, r: 1.0 }; this.inner = new Indoors(this.w.levels, this.goal); this.beacon.at(x, c.y, z, 1.0, 1.9); if (s.rack) this.backed(x, c.y, z); } }
    this.shift.aim(s); this.veil = s.do === 'go' && s.riddle ? 75 : 0; this.warm = 0; if (this.veil) this.beacon.off();
    if (s.do === 'collect') for (const [i, at] of s.at.entries()) { const [x, z] = this.place(at), y = Math.max(this.w.levels.ground(x, z, 3), this.w.people.ground(x, z)); this.left.push({ x, z, mesh: this.things.put(x, y, z, s.kind ?? (s.names ? 'mail' : 'card')), name: s.names?.[i], gust: i < (s.gust ?? 0) ? 1 : 0 }); if (!i) this.urgent = s.rush ? s.names![0] : ''; }
    if (s.do === 'land') { const [x, z] = this.place(s.to), y = this.w.people.ground(x, z, 0.4); this.goal = { x, z, y: this.w.levels.ground(x, z, 3), r: 7 }; this.sky.aimAt(new THREE.Vector3(x, y, z)); }
    if (s.do === 'wreck') { const x = wx(YARD[0]), z = wz(YARD[1]); this.goal = { x, z, y: 0, r: 0 }; this.beacon.at(x, this.w.people.ground(x, z), z, 6, 4, '#ff6b35'); }
    if (s.do === 'hoops') { this.sky.flight.setCourse(s.order, new THREE.Vector3(wx(HELIPAD[0]), 0, wz(HELIPAD[1]))); this.nextRing(); }
    if (s.do === 'heli') { const f = this.sky.flight; if (!this.sky.flying && f.state.pos.distanceTo(this.pos) > 24) f.resetPad(); const { x, z } = f.state.pos; this.goal = { x, z, y: 0, r: 0 }; this.beacon.at(x, this.w.people.ground(x, z), z, 5, 5); }
    if (s.do === 'rings') { if (this.job!.steps[i - 1]?.do !== 'rings') this.sky.flight.ringsHit.clear(); this.nextRing(); }
    if (owns(s)) this.life.aim(s); else if ('lines' in s && s.lines) this.life.talk.say(s.lines);
    this.route(); this.say();
  }
  private say() {
    const s = this.job?.steps[this.step], t = this.target(), up = this.inner && this.goal ? this.goal.y - this.floorY : 0, stairs = Math.abs(up) > 1.6 && this.within && this.indoors(), d = t && !stairs ? this.within ? this.wayLeft() : Math.hypot(t[0] - this.pos.x, t[1] - this.pos.z) : 0, far = d > 6 ? `　<small>${Math.round(d)} 米</small>` : ''; if (!this.job) { this.put('#g-task', this.sky.jetting ? '' : this.life.task || (this.next ? `下一件：${this.next.name}${far}` : '')); return; }
    const body = !s || s.do === 'fact' || s.do === 'clue' || s.do === 'rest' ? ''
      : stairs && s.do === 'room' ? `${s.say}　<b>沿地上的箭头${up > 0 ? '上' : '下'}楼</b>`
      : s.do === 'go' && this.veil > 0 ? `线索：${s.riddle}　<b>${this.warm < 28 ? '很近了' : this.warm < 65 ? '有点近' : '还远'}${this.colder > 0.4 ? '，走远了' : this.colder < -0.4 ? '，方向对了' : ''}</b>`
      : s.do === 'collect' && s.names ? `${s.say}　${s.at.length - this.left.length} / ${s.at.length}　最近的是 <b>${this.left.find(c => t && c.x === t[0] && c.z === t[1])?.name ?? ''}</b>${far}`
      : s.do === 'collect' ? `${s.say}　${s.at.length - this.left.length} / ${s.at.length}`
      : this.job.trial ? this.trial.waiting ? '' : `${s.do === 'hoops' ? `光环 ${Math.min(s.order.length, this.missionProg + 1)} / ${s.order.length}` : this.life.now || s.say}　<small>R 重来</small>`
      : s.do === 'rings' && !this.sky.on ? '回到直升机上（按 F）' : s.do === 'wreck' || s.do === 'rings' ? `${s.say}${d > 18 ? far : ''}${s.do === 'rings' && this.goal && Math.abs(this.goal.y - this.pos.y) > 5 ? `　<b>${this.goal.y > this.pos.y ? '再升高' : '再降低'} ${Math.round(Math.abs(this.goal.y - this.pos.y) / 5) * 5} 米</b>` : ''}　<b>${Math.min(s.count, this.missionProg)} / ${s.count}</b>`
      : s.do === 'escape' && this.job.id === 'drill' && this.stars ? `${s.say}　<b>再撑 ${Math.max(0, Math.ceil(this.holdOut() - this.hunt.time))} 秒也行</b>`
      : this.life.now ? this.life.now + far
      : this.leaving && !(s.do === 'go' && this.veil > 0) ? `${s.say}　<small>沿地上的箭头先出楼</small>`
      : s.do === 'room' && this.inner?.door && !this.within ? `${s.say}　<small>楼门在 ${Math.round(Math.hypot(this.inner.door[0] - this.pos.x, this.inner.door[1] - this.pos.z))} 米外的黄圈</small>`
      : (this.fingers ? s.say.replace('按 F', '点“上车”') : s.say) + far;
    this.put('#g-task', body);
  }
  /** he has parked a few steps off or walked: that does as well where the chapter goes on without a car */
  private onFoot(m: Mission, s: Step) {
    if (!m.tale || m.cargo || (s.do === 'go' && s.halt)) return false; const n = m.steps.slice(this.step + 1).find(k => matchesWhen(this.saved.plot, k.when) && k.do !== 'clue' && k.do !== 'alarm' && k.do !== 'hear');
    return !!n && (n.do === 'talk' || n.do === 'escape' || n.do === 'room' || (n.do === 'go' && !n.ride));
  }
  private jobUpdate(dt: number) {
    const m = this.job; if (!m) return; const s = m.steps[this.step]; if (m.trial) { this.contest(m, s, dt); return; } if (this.ready && (this.bigT <= 0 || Math.hypot(this.pos.x - this.ready[0], this.pos.z - this.ready[1]) > 1)) this.ready = null; if (!this.ready && (this.running || m.limit)) this.time += dt;
    if (this.shift.update(dt, this.step, this.time, !this.ready && this.running, this.ride)) { this.noise.fail(); this.failed(m.cargo!.gone, '开稳一点就行，可以马上重来'); return; }
    if (this.veil > 0 && this.goal && s.do === 'go') this.seek(dt, s);
    if (m.limit && this.time > (this.shift.limit || m.limit)) { this.noise.fail(); if (m.id === 'bell') this.noise.bell(); const t = this.target(), d = t && !this.inner ? Math.round(Math.hypot(t[0] - this.pos.x, t[1] - this.pos.z)) : 0; this.failed(m.rival ? '王老师先到了' : '时间到', d > 3 && d < 60 && this.step === m.steps.length - 1 ? `只差 ${d} 米！可以马上重来` : `“${m.name}”没有完成，可以马上重来`); return; }
    if (s.do === 'ride') { if (this.ride && this.matchRide(s.what, this.ride.body.kind)) { if (m.medals) { this.running = true; this.time = 0; } this.aim(this.step + 1); } else if (this.ride && this.toastT <= 0) this.toast(s.what === 'sport' ? '这一件要开跑车' : s.what === 'bus' ? '这一件要开校园巴士' : s.what === 'car' ? '这一件要开车' : '这一件要骑电动车', 2); return; }
    if (s.do === 'talk' && this.sky.on && !this.life.film) { if (this.toastT <= 0 && this.goal && Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) < 8) this.toast(this.sky.flying ? '先降落，按 F 下来再说' : '先落地', 2); return; }
    if (owns(s)) { if (this.life.step(s, dt) && this.job === m) { this.noise.ping(); this.aim(this.step + 1); } return; }
    if (s.do === 'collect' && this.ride && !s.names) { if (this.left.some(c => Math.hypot(c.x - this.pos.x, c.z - this.pos.z) < 3) && this.toastT <= 0) this.toast('下车（按 F）才捡得到', 1.6); return; }
    if (s.do === 'collect') { for (const c of [...this.left]) if (this.blown(c, dt)) continue; else if (Math.hypot(c.x - this.pos.x, c.z - this.pos.z) < (s.r ?? 1.3)) { this.shift.next(); if (c.name) this.brought(c.name, s.rush ?? 0); this.things.take(c.mesh); this.left.splice(this.left.indexOf(c), 1); this.noise.ping(); this.route(); this.say(); } if (!this.left.length) this.aim(this.step + 1); return; }
    if (s.do === 'escape') { if (!this.ready && !this.stars && !this.hunt.kept) { this.hunt.kept = true; this.wanted(this.drillLevel(), '演练开始，快跑！'); } else if (m.id === 'drill' && this.hunt.kept && this.stars && this.hunt.time >= this.holdOut()) { this.hunt.over(); this.noise.pass(); this.aim(this.step + 1); } return; }
    if (s.do === 'heli') { if (this.sky.flying) { this.noise.ping(); this.aim(this.step + 1); } return; }
    if (s.do === 'wreck' || s.do === 'rings') { if (this.missionProg >= s.count) { this.noise.ping(); this.aim(this.step + 1); } return; }
    const g = this.goal; if (!g || Math.hypot(g.x - this.pos.x, g.z - this.pos.z) > g.r || Math.abs(g.y - this.floorY) > 1.6) return;
    if (m.sneak && s.do !== 'room' && this.patrol.chased && m.tale) { if (this.toastT <= 0) this.toast('先甩掉追你的保安', 2); return; }
    if (s.do === 'go' && s.ride && !this.ride && !this.onFoot(m, s)) { this.toast('要骑车或开车过来', 2); return; } if (s.do === 'go' && s.halt && this.speed > 1.2) { if (this.toastT <= 0) this.toast('停稳', 0.6); return; } if (s.do === 'go' && s.riddle && this.veil > 0) { this.saved.credit += 5; this.toast('自己找到的！学分 <b>+5</b>', 3); this.veil = 0; } this.shift.next(); this.noise.ping(); this.aim(this.step + 1);
  }
  /** a riddle: warmer or colder, the light shows from near by, and the line helps those who have looked long enough */
  private seek(dt: number, s: Step & { do: 'go' }) {
    const g = this.goal!, d = Math.hypot(g.x - this.pos.x, g.z - this.pos.z); if (!this.warm) this.warm = d; this.colder += ((d - this.warm) / Math.max(dt, 0.001) - this.colder) * Math.min(1, dt * 2); this.warm = d; if (d < 14 && !this.beacon.group.visible) this.beacon.at(g.x, Math.max(g.y, this.w.people.ground(g.x, g.z)), g.z, g.r, 2.4);
    if (this.ready || (this.veil -= dt) > 0) return; this.veil = 0; this.beacon.at(g.x, Math.max(g.y, this.w.people.ground(g.x, g.z)), g.z, g.r, 2.4); this.route(); this.toast(`想不出来也没关系，${s.say}，跟着黄线走`, 4);
  }
  /** a card on its way through the air, or blown on just before he has it */
  private blown(c: Play['left'][number], dt: number): boolean {
    const f = c.fly; if (f) { const k = Math.min(1, dt / f.t); c.x += (f.x - c.x) * k; c.z += (f.z - c.z) * k; f.t -= dt; const y = this.w.people.ground(c.x, c.z) + 1.05; c.mesh.position.x = c.x; c.mesh.position.z = c.z; c.mesh.userData.y = y + Math.max(0, f.t) * 1.4 * Math.min(1, (1.1 - f.t) * 3); if (f.t <= 0) { c.fly = undefined; c.mesh.userData.y = y; this.route(); } return true; }
    if (!c.gust || Math.hypot(c.x - this.pos.x, c.z - this.pos.z) > 3.4) return false; c.gust--; const to = this.shift.gust(c.x, c.z, this.pos); if (!to) return false; c.fly = { x: to[0], z: to[1], t: 1.1 }; this.toast('又被风吹跑了，追！', 1.6); return true;
  }
  private brought(name: string, rush: number) {
    if (name !== this.urgent) { this.toast(`${name}签收了`, 1.6); return; } const soon = this.time <= rush; if (soon) { this.saved.credit += 12; this.noise.unlock(); } this.toast(soon ? `加急件准时送到${name}，学分 <b>+12</b>` : `${name}签收了，加急件晚了一点`, 2.6); this.urgent = '';
  }
  /** one picture of a contest */
  private contest(m: Mission, s: Step, dt: number) {
    const T = this.trial; if (T.held) return; this.time = T.time; if (this.ghost.running) this.ghost.update(this.time, this.ride?.body ?? null);
    if (owns(s)) { if (this.life.step(s, dt) && this.job === m) { T.place = this.life.rivals.place; this.aim(this.step + 1); } return; }
    if (s.do === 'show') { const d = this.ride instanceof Drive ? this.ride : null; if (T.out && (T.time > m.trial!.sec! + 5 || !d || (!d.airborne && !this.tricks.live))) this.aim(this.step + 1); return; }
    if (s.do === 'hoops') { if (this.missionProg >= s.order.length) this.aim(this.step + 1); else if (!this.sky.on) this.failed('没飞完光环', '按 R 马上重来'); return; }
    const g = this.goal; if (!g) return; const dx = this.pos.x - g.x, dz = this.pos.z - g.z, d = Math.hypot(dx, dz);
    if (s.do === 'land') { if (this.sky.mode || d > g.r || (this.sky.flying && this.sky.flight.state.agl > 0.3) || this.floorY > g.y + 1.6) return; T.gate(m.steps.reduce((n, q) => n + (q.do === 'hoops' ? q.order.length : 0), 0), false); this.aim(this.step + 1); return; }
    if (s.do !== 'go') return; const last = this.step === m.steps.length - 1, ax = g.x - this.gateWas[0], az = g.z - this.gateWas[1], l = Math.hypot(ax, az) || 1, on = (dx * ax + dz * az) / l, off = Math.abs(dx * az - dz * ax) / l, by = !last && on > 2 && on < 22 && off < WIDE;
    if (d > g.r && !by) return; if (!this.ride) { if (this.toastT <= 0) this.toast('回到车上再过光门，或者按 R 重来', 2); return; } this.gateWas = [g.x, g.z]; T.gate(this.step, d > g.r); this.aim(this.step + 1);
  }
  /** a contest is over: medal, what it pays, and at once again if he likes */
  private prize(m: Mission) {
    const T = this.trial, r = T.finish(this.take), t = T.time, was = this.saved.done[m.id]; const pay = (r.first || was === undefined ? m.credit : Math.round(m.credit / 4)) + (r.better ? [0, 40, 25, 10][r.medal] : 0);
    this.w.traffic.open(); this.ghost.finish(t); this.saved.done[m.id] = Math.min(was ?? t, t); this.saved.credit += pay; this.save(); if (r.medal) this.noise.pass(); else this.noise.ping(); this.job = null; this.life.quit(m); this.calmer(); this.sky.flight.setCourse(null); this.sky.aimAt(null); T.quit(); T.result(pay);
    this.goal = null; this.way = []; this.running = false; this.beacon.off(); this.put('#g-task', ''); this.marks(); this.lead(); this.from = null; this.again = m; this.againT = 25; this.phone.tell(`完成“${m.name}”${r.medal ? '，' + ['', '金牌', '银牌', '铜牌'][r.medal] : ''}，学分 +${pay}`); this.checkAchievements(); if (m.id === 'fly' && was === undefined) this.drones(true);
  }
  /** the weather there was before the job */
  private calmer() { if (this.before) { this.weather.set(this.before); this.before = null; } }
  private finish() {
    if (this.job!.trial) { this.prize(this.job!); return; } const m = this.job!, t = this.time, best = this.saved.done[m.id], first = best === undefined; let medal = '', pay = first || m.made || (m.id === 'drill' && this.saved.drill < 5) ? m.credit : Math.round(m.credit / 4), more = ''; const record = !first && !!(m.medals || m.limit) && !m.made && t < best;
    const goals = m.made ? undefined : marksOf(m); if (goals) { const q = m.cargo ? this.shift.left / m.cargo.n : 1, by = goals.findIndex(q => t <= q), k = by < 0 ? by : Math.max(by, q >= 0.8 ? 0 : q >= 0.5 ? 1 : 2); medal = k < 0 ? '跑完全程' : ['金牌', '银牌', '铜牌'][k]; if (k >= 0) pay += [30, 15, 5][k];
      if (m.legs && k >= 0) { const g = 3 - k, had = this.saved.grade[m.id] ?? 0; if (g < 3) more += k > by ? `　${m.cargo!.name}多留一些就是${['', '银牌', '金牌'][g]}` : `　离${['', '银牌', '金牌'][g]}还差 ${Math.ceil(t - goals[k - 1])} 秒`; if (g > had) { if (had) pay += (g - had) * 10; this.saved.grade[m.id] = g; } } }
    if (m.cargo) { const k = this.shift.left / m.cargo.n; pay += Math.round(k * 10); more += `　${m.cargo.name}剩 ${this.shift.left} / ${m.cargo.n}`; } if (m.made && m.legs) { const k = Math.min(20, Math.floor((m.limit! - t) / 2)); if (k > 0) { pay += k; more += `　提前 ${Math.floor(m.limit! - t)} 秒 +${k}`; } }
    if (m.sneak && !m.tale) { const k = Math.min(2, this.patrol.spots); medal = ['金牌', '银牌', '铜牌'][k]; pay += [20, 10, 0][k]; more += k ? `　被发现 ${this.patrol.spots} 次` : ''; } if (m.id === 'drill' && this.slips.dodges) { const k = Math.min(15, this.slips.dodges * 3); pay += k; more += `　晃过保安 ${this.slips.dodges} 次 +${k}`; }
    if (m.bonus && this.kept(m)) { const had = !m.made && this.saved.extra.includes(m.id), k = had ? 5 : 15; pay += k; if (!had && !m.made) this.saved.extra.push(m.id); if (m.bonus.kind === 'ghost') this.saved.stats.ghost++; more += `　附加目标达成 +${k}`; } else if (m.bonus) more += `　附加目标没达成：${m.bonus.text}`;
    if (m.id === 'errand') { this.saved.streak++; more += `　已连续完成 ${this.saved.streak} 单`; } if (m.id === 'drill') { this.saved.drill = Math.min(5, this.saved.drill + 1); more += this.saved.drill < 5 ? `　下次是第 ${this.saved.drill + 1} 关` : '　五关全部通过'; }
    const quicker = this.ghost.finish(t) && !first || record; this.saved.done[m.id] = first ? t : Math.min(best, t); this.saved.credit += pay; this.save(); this.noise.pass(); const timed = m.medals || m.limit;
    this.title(m.tale ? (m.tale.side ? `支线完成 · ${m.name.replace(/^支线　/, '')}` : `${m.name}　完`) : '任务完成', `${medal ? medal + '　' : ''}${timed ? '用时 ' + clock(t) + '　' : ''}${quicker ? '新纪录　' : ''}学分 +${pay}${more}`); this.job = null; this.shift.end(); this.life.quit(m); this.calmer(); this.hunt.kept = false; this.goal = null; this.inner = this.ready = null; this.way = []; this.beacon.off(); this.put('#g-task', ''); this.patrol.end(); this.marks(); this.lead();
    if (m.tale) this.impact(m.tale.side ? '◈ 支线节点已解锁' : '◆ 主线流程图已更新', m.name.replace(/^支线　/, ''), 'node');
    this.phone.tell(`完成“${m.name}”${medal && medal !== '跑完全程' ? '，' + medal : ''}，学分 +${pay}`); if (m.id === 'wreck') this.wreckedAt = this.simTime; this.checkAchievements();
    const fresh = MISSIONS.filter(q => q.needs === m.id), sides = fresh.filter(q => q.tale?.side); if (first && m.tale && !m.tale.side && sides.length) setTimeout(() => this.on && !this.job && this.toast(`新支线解锁：<b>${sides.map(q => q.name).join('、')}</b>　按 <b>B</b> 到“剧情 → 支线奇遇”查看`, 6.5), 4200); else if (m.tale) { /* main story rings by itself */ } else if (first && fresh.length) setTimeout(() => this.on && !this.job && this.toast(`新任务：${fresh.map(q => q.name).join('、')}　${this.fingers ? '点小地图' : '按 <b>M</b> '}看地图`, 6), 4200); else if (first && MISSIONS.every(q => q.id in this.saved.done)) setTimeout(() => this.on && !this.job && this.toast('所有任务都完成了！蓝色光圈可以再做一次，也可以按 B 改装满配载具', 8), 4200);
  }
  cancel() { this.ghost.stop(); this.shift.end(); this.veil = 0; if (this.job?.trial) { this.w.traffic.open(); this.trial.quit(); this.sky.flight.setCourse(null); this.sky.aimAt(null); } if (this.job) { this.life.quit(); this.calmer(); } this.job = this.next = this.again = null; this.goal = this.pin = null; this.inner = this.ready = null; this.way = []; this.running = false; this.missionProg = 0; this.things.clear(); this.left = []; this.beacon.off(); this.put('#g-task', ''); this.patrol.end(); if (this.hunt.kept) { this.hunt.kept = false; this.hunt.over(); } if (this.on) this.marks(); }
  private target(): XZ | null { if (this.goal && this.veil > 0) return null; if (this.goal) return [this.goal.x, this.goal.z]; if (this.left.length) { const c = this.left.reduce((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) < Math.hypot(b.x - this.pos.x, b.z - this.pos.z) ? a : b); return [c.x, c.z]; } return this.pin; }
  /** in the house of the room one is sent to, or on the steps of its door */
  private inside() { return !!this.inner && !this.ride && (this.inner.knows(this.pos.x, this.pos.z, this.floorY) || (this.indoors() && this.joined(this.goal!))); }
  /** can that spot be reached from here without going outdoors? Two wings may share a corridor, another house does not */
  private joined(g: { x: number; z: number; y: number }) {
    const a = this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z)?.plan, b = this.w.levels.where(g.x, g.y + 0.1, g.z)?.plan; if (!a || !b) return false; if (a === b) return true; if (!this.inner) return false;
    let k = this.houses.get(a); if (k === undefined) this.houses.set(a, k = !!this.inner.way(this.pos.x, this.pos.z, this.floorY)); return k;
  }
  private houses = new Map<unknown, boolean>(); /** the way out of the house he is in, when he has to go elsewhere */ private leaving = false;
  private wayOut(): XZ[] | null {
    const [x, z] = this.w.levels.nearestFree(this.pos.x, this.floorY, this.pos.z, 0.25); // shoulder to the wall he has no room to every side
    for (const net of [0.3, 0.12]) { const out = new Indoors(this.w.levels, { x, z, y: this.floorY }, net), l = out.door && out.way(out.door[0], out.door[1], 0); if (l && l.length > 1) return l.reverse(); } return null;
  }
  private indoors() { return !this.ride && !this.sky?.on && !!this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z); }
  /** on the porch or the steps of a house: the map of the grounds ends below them */
  private onSteps() { return !this.ride && !this.sky.on && this.floorY > 0.1 && this.w.levels.ground(this.pos.x, this.pos.z, this.floorY) > 0.1; }
  private route() {
    const t = this.inner?.door ?? this.target(); this.wayAt = 0; this.leaving = false; this.nav.drop(); if (this.inner && this.inside()) { this.way = this.inner.way(this.pos.x, this.pos.z, this.floorY) ?? []; return; }
    if (t && (this.indoors() || this.onSteps()) && !(this.goal && !this.inner && this.joined(this.goal))) { const l = this.wayOut(); if (l) { this.way = l; this.leaving = true; return; } }
    this.way = t ? this.nav.route(this.pos.x, this.pos.z, t[0], t[1], !!this.ride, this.ride?.car ? this.ride.wide : 0) : [];
    this.onward(t);
  }
  private onward(t: XZ | null) { if (this.inner?.door && t && !this.ride) this.way.push(...(this.inner.way(t[0], t[1], 0) ?? []).slice(1, 12)); } // on through the door, not only up to it
  /** the same for one who has strayed from the line: the old one stays until the new one is found, a few pictures later */
  private stray() {
    const t = this.inner?.door ?? this.target(), ride = this.ride; if (!t || this.indoors() || (this.inner && this.inside())) { this.route(); return; }
    this.wayAt = 0; if (!this.nav.busy) this.nav.soon(this.pos.x, this.pos.z, t[0], t[1], !!ride, ride?.car ? ride.wide : 0, way => { const now = this.inner?.door ?? this.target(); if (this.ride !== ride || !now || Math.hypot(now[0] - t[0], now[1] - t[1]) > 12) return; this.way = way; this.onward(t); });
  }
  /** what has been walked already goes from the line; far off it a new one is looked for */
  private wayLeft() { let l = 0; for (let i = 1; i < this.way.length; i++) l += Math.hypot(this.way[i][0] - this.way[i - 1][0], this.way[i][1] - this.way[i - 1][1]); return l; }
  private follow(dt: number) {
    this.wayAt += dt;
    if (this.inner && (this.innerAt += dt) > 0.4) { this.innerAt = 0; const was = this.within; this.within = this.inside(); if (this.within || was) { this.route(); return; } }
    const t = this.target(); // down the steps before the door it goes on by the paths; into a house he has no business in, and out again
    if (t && this.wayAt > 0.5 && !this.ride) { if (this.leaving ? !this.indoors() && this.floorY < 0.1 : !this.within && this.wayAt > 3 && this.indoors() && !(this.goal && this.joined(this.goal))) { this.route(); return; } }
    if (this.way.length < 2) return; const [k, bd] = onWay(this.way, this.pos.x, this.pos.z, this.leaving ? 3 : 90); if (k) this.way.splice(0, k);
    if (this.wayAt > 1.5 && (this.leaving ? bd > 2.5 : bd > 14 && this.floorY < 1)) { if (this.leaving) this.route(); else this.stray(); } if (this.pin && !this.job && Math.hypot(this.pin[0] - this.pos.x, this.pin[1] - this.pos.z) < 5) { if (!this.next) this.toast('到了', 2); this.pin = this.next = null; this.way = []; }
  }

  /* ---- 1-5 star campus security chase ---- */
  private onVandal(label: string, weight: number, campusProp: boolean) {
    if (!this.on || this.job?.sneak) return;
    this.saved.stats.destroyed += weight; if (this.fair?.now) return; // a contest: that is what it is there for
    this.focus = Math.min(1, this.focus + 0.08 * weight);
    if (weight >= 3 && (!this.job?.trial || this.job.id === 'stunt')) { // no pause and no banner against the clock
      this.hitStopT = 0.11;
      this.shake = Math.max(this.shake, 0.75);
      this.awardStunt('建筑轰塌！', label, 15, false);
    }
    const s = this.job?.steps[this.step];
    if (s?.do === 'wreck') {
      this.missionProg += weight; this.time = Math.max(0, this.time - this.shift.smash(weight, this.simTime));
      this.say();
    }
    this.save();
    this.checkAchievements();
    if (this.job?.id === 'wreck') return; // demolition mission is officially authorized!
    const gain = (campusProp ? 14 : 5) * weight;
    if (!campusProp && !this.onCampus() && this.pos.z < wz(150)) return; // crates and dominoes between the ramps on the north field are there to be hit: no guard breaks off a challenge for them
    if (!campusProp && this.simTime - this.wreckedAt < 12) return; // what the demolition job left still comes down
    this.addWanted(gain, campusProp ? '破坏校园设施引起保安注意！' : `${label} 坍塌！`);
  }
  private addWanted(points: number, note?: string, most = 5) {
    if (this.job?.sneak || this.job?.trial || this.pardon > 0) return; // while he slips out others are about, see patrol.ts; and nobody blows the whistle on a contest
    if (this.hunt.raise(points, most)) this.alarm(note ?? '校园安保警觉升级');
  }
  /** so many stars at once */
  private wanted(n: number, note: string) { this.pardon = 0; if (n > this.stars) { this.hunt.set(n); this.alarm(note); } }
  private alarm(note: string) {
    if (!this.hunt.kept) this.slips.stars = Math.max(this.slips.stars, this.stars); if (this.whistleCd <= 0) { this.noise.whistle(); this.whistleCd = 3; }
    this.toast(`${note}（${this.stars}★，跑出他们的视线，再躲一会儿）`, 4);
  }
  private clearWanted() { this.hunt.over(); }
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
    const busy = !!this.job?.sneak || this.stars > 0; if (this.sky.on) return; if (this.ride || this.flying || !busy) { if (!busy && !this.ride) this.toast('纸团只在溜出去或躲保安时用得上', 2); return; } if (!this.pellets) { this.toast('纸团用完了', 1.6); return; }
    this.pellets--; const far = THREE.MathUtils.clamp(11 + this.tilt * 14, 5, 15), dx = -Math.sin(this.look), dz = -Math.cos(this.look); let d = 0; while (d < far && !this.w.grid.tall(this.pos.x + dx * (d + 0.4), this.pos.z + dz * (d + 0.4))) d += 0.4;
    const x = this.pos.x + dx * d, z = this.pos.z + dz * d; this.flying = { x, z, t: 0.35 + d * 0.035 }; this.wreck?.marks.puff(3, this.pos.x, this.hero.pos.y + 1.4, this.pos.z, 1, d * 1.4, 0.05, 0.9, dx * d * 1.3, dz * d * 1.3); this.toast(`丢出纸团，还剩 ${this.pellets} 个`, 1.6);
  }
  private paper(dt: number) {
    if (this.landT > 0 && (this.landT -= dt) <= 0) this.landed.off(); const f = this.flying; if (!f || (f.t -= dt) > 0) return; this.flying = null; const y = this.w.people.ground(f.x, f.z, 0.4); this.noise.paper(); this.wreck?.marks.puff(3, f.x, y + 0.15, f.z, 5, 0.9, 0.05, 1.6); this.landed.at(f.x, y, f.z, 0.7, 0.5, '#ffffff'); this.landT = 3;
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
    this.track.note(dt, d.body.pos.x, d.body.pos.z, d.body.yaw, !d.airborne && d.v > -0.5);
    const r = this.watch.update(dt, d.body.pos.x, d.body.pos.z, d.v, d.driftDist); if (r) this.result(r.feat, r.value);
    const f = this.watch.here; this.put('#g-trick', this.tricks.live || this.ghost.told || (f?.kind === 'speed' ? `${f.name}　最快 ${Math.round(this.watch.now)} km/h` : f?.kind === 'drift' ? `${f.name}　${Math.round(this.watch.now)} 米` : ''));
  }
  private bowled(n: number) { const f = FEATS.find(f => f.kind === 'bowl')!; if (this.ride || Math.hypot(this.pos.x - f.x, this.pos.z - f.z) < 60) { if (n === 10) this.awardStunt('🎳 全中！', '十个瓶子一次撞倒', 25, false); this.result(f, n); } }
  /** a challenge was tried: better than before it is kept, new stars pay and may open something */
  private result(f: Feat, value: number) {
    if (this.job?.trial) return; if (this.ride && f.kind !== 'land' && f.kind !== 'glide') this.redo = { name: `再试一次：${f.name}`, left: 12, feat: f };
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
  private awardStunt(label: string, detail: string, basePay: number, _countForJob = true) {
    this.combo = Math.min(5, this.combo + 1);
    this.comboT = 6.2;
    this.saved.stats.maxCombo = Math.max(this.saved.stats.maxCombo, this.combo);
    const pay = Math.round(basePay * (1 + (this.combo - 1) * 0.35));
    this.saved.credit += pay; this.save(); this.stuntsDone++;
    this.focus = Math.min(1, this.focus + 0.22);
    this.noise.combo(this.combo);
    const box = this.$('#g-stunt'), points = this.trial.trick(label, basePay);
    box.innerHTML = `${label} ${points || `+${pay} 学分`}<small>${detail}</small>`;
    box.classList.add('on');
    this.stuntT = 2.6;
    if (this.combo >= 2 && !points) {
      const c = this.$('#g-combo');
      c.textContent = `🔥 x${this.combo} 连击加成 (+${Math.round((this.combo - 1) * 35)}%)`;
      c.classList.add('on');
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
  private aimOriginDir() {
    const cam = this.w.camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const origin = this.ride
      ? new THREE.Vector3(this.pos.x, this.pos.y + 1.55, this.pos.z).addScaledVector(dir, 0.8)
      : new THREE.Vector3(this.pos.x, this.hero.pos.y + 1.42, this.pos.z).addScaledVector(dir, 0.4);
    if (!this.ride && this.away) dir.multiplyScalar(18 + this.arm).add(cam.position).sub(origin).normalize(); // what leaves his hand meets the mark in the middle some way off
    return { origin, dir };
  }
  /** the button of the gadget: down (1), held (0), up (-1); the right one (2) */
  private trigger(how: 1 | 0 | -1 | 2) {
    if (this.sky.jetting) return;
    const g = this.gadgets; if (this.ride instanceof Drive && this.ride.car && !this.sky.on && g?.active === 'none' && this.thrills?.tool(how, this.ride)) return;
    if (!g || g.active === 'none' || this.sky.on) return; const { origin, dir } = this.aimOriginDir(), winter = this.w.getSeason() === 'winter';
    if (how === 2 ? !!this.fair?.now : how >= 0 && g.ready >= 1 && g.active !== 'cannon' && (how || g.repeats) && this.fair && !this.fair.shot(g.active)) return;
    const res = how === 1 ? g.press(origin, dir, winter) : how === 0 ? g.hold(origin, dir, winter) : how === 2 ? g.alt(origin, dir) : g.release(origin, dir, winter); if (!res) return;
    if (res.fired) this.shake = Math.max(this.shake, res.kick * 0.65); if (res.note) this.toast(res.note, 2.5);
    if (res.hop && !this.ride && this.hero.pos.y - this.floorY < 2.2 && !this.indoors()) { this.air = true; this.vy = Math.max(this.vy, res.hop); this.hop = 0; }
  }
  private selectGadget(id: GadgetId) {
    if (!this.gadgets || PLAIN) return;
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
    if (on && (PLAIN || !this.gadgets || this.paused || this.mapOpen || this.photoMode || this.phone.open)) return;
    this.wheelOpen = on;
    this.$('#g-wheel').hidden = !on;
    if (on && document.pointerLockElement) { this.locked = false; document.exitPointerLock(); }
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
    if (this.trip.on) { this.weather.update(dt, this.w.camera, this.w.getSeason() === 'winter', this.w.sun, this.w.night(), this.steady); if (this.trip.frame(dt, this.w.camera)) { this.w.people.hero = this.hero; this.draw(dt); return; } }
    // Focus Slow-Motion & Hit-Stop timeScale calculation (real-time dt)
    if (this.hitStopT > 0) this.hitStopT = Math.max(0, this.hitStopT - dt);
    if (this.slowMoOn) {
      this.focus = Math.max(0, this.focus - dt * 0.22);
      if (this.focus <= 0.02) this.setSlowMo(false);
    } else if (!this.paused && !this.phone.open) {
      this.focus = Math.min(1, this.focus + dt * 0.065);
    }
    const wantScale = this.paused || this.phone.open || this.asked ? 0 : this.hitStopT > 0 ? 0.18 : this.slowMoOn ? 0.38 : 1;
    this.timeScale += (wantScale - this.timeScale) * (1 - Math.exp(-dt * 14));
    const simDt = dt * this.timeScale;
    this.simTime += simDt;
    if (came.length) this.housesCame();

    this.things.update(t);
    this.weather.update(this.paused || this.phone.open ? dt : simDt, this.w.camera, this.w.getSeason() === 'winter', this.w.sun, this.w.night(), this.steady);
    if (this.asked && !this.paused && (this.asked.left -= dt) <= 0) this.answer(-1);
    if (this.paused || this.phone.open || this.asked) { this.gadgets?.aimPreview(this.pos, this.pos, false); this.steer(dt); return; }

    // Combo decay
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) { this.combo = 0; this.$('#g-combo').classList.remove('on'); }
    }

    this.life.update(simDt);
    if (this.impactT > 0 && (this.impactT -= dt) <= 0) this.impactEl.classList.remove('on');
    if (this.life.film) {
      this.beacon.off(); if (!this.glowed && this.w.night() > 0.4) { this.glowed = true; this.w.air({ flash: 0.3, tint: LAMP }); }
      this.w.live.cinema = 1;
      this.phys?.step(simDt, this.pos.x, this.pos.z, this.hero.pos); this.noise.drive(null, 0, 0); this.steer(dt); this.w.people.hero = this.hero;
      const dof = this.life.talk.frame(this.w.camera, dt, this.steady);
      if (!this.photoMode && !this.steady && !PHONE && dof.open > 0.05) { this.w.focus.enabled = true; this.w.focus.taps = 36; this.w.focus.at = dof.focus; this.w.focus.open = dof.open; this.filmDof = true; }
      this.draw(dt); return;
    }
    this.w.live.cinema = 0;
    if (this.filmDof && !this.photoMode) { this.w.focus.enabled = false; this.filmDof = false; }

    const k = this.keys, has = (...c: string[]) => c.some(x => k.has(x));
    let f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), s = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), fast = has('ShiftLeft', 'ShiftRight') || this.rush, gain = 1;
    const boost = has('KeyN') || (fast && (this.rush || !this.onCampus() || !!this.job?.open || this.net.racing));
    for (const q of this.touch.values()) if (q.walk) { const l = Math.hypot(q.dx, q.dy); if (l > 7) { const k = Math.min(1, l / RING) / l; if (this.ride) { const w = q.dx * k; s += Math.sign(w) * Math.max(0, Math.abs(w) - 0.12) / 0.88; f += q.dy > l * 0.5 ? -q.dy * k : l * k; } else { f -= q.dy * k; s += q.dx * k; gain = Math.min(1, l / RING); } fast ||= l > RING * 1.7; } }
    if (this.phys) { this.phys.slippery = this.w.live.uniforms.winter.value > 0; this.phys.wetRoad = this.weather.slick; }
    const x0 = this.pos.x, z0 = this.pos.z;
    const lit = this.sky.update(simDt, this.trial.held ? { go: 0, side: 0, yaw: 0, lift: 0, fast: false, pull: 0 } : { go: this.sky.jetting ? (has('KeyW') ? 1 : 0) - (has('KeyS') ? 1 : 0) : THREE.MathUtils.clamp(f, -1, 1), side: THREE.MathUtils.clamp(s, -1, 1), yaw: (has('KeyQ') ? 1 : 0) - (has('KeyE') ? 1 : 0), lift: (has('Space') ? 1 : 0) - (has('KeyC', 'ControlLeft', 'ControlRight') ? 1 : 0), fast: fast || has('KeyN') && this.sky.jetting, pull: (has('Space', 'ArrowUp') ? 1 : 0) - (has('KeyC', 'ControlLeft', 'ControlRight', 'ArrowDown') ? 1 : 0) }, this.stars, this.indoors());
    if (lit && this.hunt.searching) { this.hunt.lure(this.pos.x, this.pos.z); if (this.simTime - this.litAt > 9) { this.litAt = this.simTime; this.toast('探照灯照到你了，进楼里躲一躲', 2.6); } }
    if (this.sky.on) {
      this.floorY = this.pos.y; this.yaw = this.sky.yaw; this.speed = this.sky.speed; this.phys?.step(simDt, this.pos.x, this.pos.z, this.hero.pos, this.sky.jetting || this.airHeight() > 60); const kp = this.w.people.keep; kp.x = this.pos.x; kp.z = this.pos.z; kp.r = this.pos.y < 4 ? 5 : 0;
    } else if (this.ride) {
      this.drive(simDt, this.net.held ? 0 : THREE.MathUtils.clamp(f, -1, 1), THREE.MathUtils.clamp(s, -1, 1), has('Space') || this.brake || this.life.held || this.trial.held || this.net.held, fast, boost && !this.life.held && !this.trial.held && !this.net.held);
      this.nearMissCheck(this.ride);
      if (this.wreck && this.weather.spray(simDt, this.ride.v)) { const b = this.ride.body, back = -this.ride.half * Math.sign(this.ride.v) * 0.8, sn = Math.sin(b.yaw), c = Math.cos(b.yaw); this.wreck.marks.puff(0, b.pos.x + sn * back, b.pos.y + 0.25, b.pos.z + c * back, this.ride.car ? 2 : 1, 1.1, 0.4, 0.7); }
    } else this.run(simDt, this.net.held ? 0 : f, this.net.held ? 0 : s, fast, gain);

    const activeDrive = this.ride instanceof Drive ? this.ride : null;
    this.tow();
    this.nav.work(2.5); this.wreck?.update(simDt, this.pos.x, this.pos.z, activeDrive);
    this.sandbox?.update(simDt, this.pos.x, this.pos.z, activeDrive, !this.ride);
    if (this.thrills) {
      const q = this.thrills.update(simDt, { quiet: !!this.job || !!this.fair?.now || this.net.busy, busy: !!this.life.ask || this.stars > 0, stars: this.stars, ride: this.ride, sky: this.sky.on, air: this.air, inside: this.indoors(), thrust: has('Space') });
      if (q.pull) { this.vx = q.pull.x; this.vy = q.pull.y; this.vz = q.pull.z; this.air = true; this.surf = null; } else if (q.lift) { this.air = true; this.surf = null; this.vy = Math.min(7, this.vy + 24 * simDt); } this.pulled = !!q.pull;
    }
    this.land.update(simDt);
    this.arena?.update(simDt, this.pos.x, this.pos.z, this.saved.feats, this.ride?.body ?? null, GLOWS[this.saved.flair.glow]?.hue ?? -1, activeDrive, !!this.job || !!this.fair?.now || this.net.busy);
    if (this.gadgets) {
      const gres = this.gadgets.update(simDt, this.ride || this.sky.on ? this.pos : this.hero.pos, activeDrive); this.trigger(0); this.skyGlow(); this.fair?.quiet(!!this.job); this.fair?.update(simDt, t, this.pos); this.tally?.update(simDt, !!this.fair?.now || !!this.fair?.over); this.aimRing();
      if (gres.jumpVy > 0 && !this.ride && !this.sky.on && !(this.air && this.vy > 0)) { this.air = true; this.vy = gres.jumpVy; } // never again on the way up: that would add up without end
    }
    this.noise.slow = this.timeScale; this.noise.updateRadio(dt * (0.45 + 0.55 * this.timeScale), !!this.ride?.car);
    this.walked += this.ride || this.sky.on ? 0 : Math.hypot(this.pos.x - x0, this.pos.z - z0);
    if (this.toys) {
      this.toys.update(simDt, this.pos.x, this.pos.z);
      if (this.toys.scored) {
        const g = this.toys.scored; this.toys.scored = null; this.saved.stats.goals++; const far = Math.round(g.far), v = g.at.clone(); v.y += 1.2;
        this.pops.say(g.corner ? '死角！' : '进球！', v, 3, '#ffd84a'); this.wreck?.marks.puff(6, g.at.x, g.at.y + 0.6, g.at.z, 24, 6, 0.13, 1, 0, 0, 0.13, 2.5); this.noise.unlock(); this.hitStopT = Math.max(this.hitStopT, 0.3);
        this.awardStunt(g.row > 1 ? `⚽ 连进 ${g.row} 个！` : g.corner ? '⚽ 死角破门！' : '⚽ 进球！', `${far >= 3 ? `${far} 米外` : '推进空门'}${g.corner ? '，打进死角' : ''}　球会回到原处，再来一脚`, 8 + Math.min(24, Math.round(far * 0.7)) + (g.corner ? 8 : 0) + Math.min(5, g.row - 1) * 3, false);
      }
    }
    this.guards(simDt);
    if (this.job?.sneak) this.sneak(simDt);
    this.trial.update(simDt, f > 0); this.jobUpdate(simDt); this.follow(simDt); if (this.redo && ((this.redo.left -= dt) <= 0 || !this.redo.feat && (this.ride || this.sky.on))) this.redo = null; if (!this.ride) this.put('#g-trick', this.sky.on ? this.skyLive : '');
    if (this.wind >= 0) this.wind = Math.min(1, this.wind + simDt / 0.8); this.ruins(dt);
    this.steer(dt);
    // Live 3D aim trajectory / jump-pad ring preview
    if (this.gadgets) {
      const { origin, dir } = this.aimOriginDir();
      this.gadgets.aimPreview(origin, dir, !this.wheelOpen && !this.mapOpen && !this.sky.on);
    }
    this.trial.mark(this.w.camera, this.marked(), this.pos, this.sky.on); this.draw(dt); this.updateScan(dt); this.pops.update(dt);
  }
  /** Detroit-style Mind Palace / 3D Investigation Scan (Z key) */
  private triggerScan() {
    this.scanWave.pulse(this.pos.x, this.floorY, this.pos.z);
    this.scanT = 5.6;
    this.noise.scan();
    this.ui.classList.add('scan');
    this.$('#g-scan')?.classList.add('on');
  }
  private bondOf(who: string): string {
    const done = this.saved.done;
    let pts = 0;
    for (const m of MISSIONS) if (m.tale && m.id in done && (m.tale.who === who || m.tale.open?.some(l => l[0] === who))) pts += m.tale.side ? 2 : 1;
    if (pts >= 4) return '挚友';
    if (pts >= 2) return '信任';
    if (pts >= 1) return '熟识';
    return '初遇';
  }
  private impact(head: string, sub: string, kind: 'trust' | 'clue' | 'node' = 'trust') {
    this.impactEl.className = `on ${kind}`;
    this.impactEl.innerHTML = `<i></i><div><b>${head}</b><span>${sub}</span></div>`;
    this.impactT = 4.6;
    this.noise.impact(true);
  }
  private onChoiceImpact(key: string, val: string) {
    const sc = STORY_CHOICES.find(c => c.key === key) ?? Object.values(SIDE_CHOICES).find(c => c.key === key);
    const who = this.job?.tale?.who;
    const person = who && WHO[who] ? WHO[who].name : '';
    const picked = sc?.values[val] ?? val;
    this.impact(person ? `▲ ${person} · 羁绊提升` : '⚡ 蝴蝶效应 · 剧情分叉', `已记录「${picked}」`, 'trust');
  }
  private updateScan(dt: number) {
    this.scanWave.update(dt);
    if (this.scanT <= 0) return;
    this.scanT -= dt;
    if (this.scanT <= 0 || this.life.film || this.photoMode) {
      this.scanT = 0; this.scanTags.innerHTML = ''; this.ui.classList.remove('scan'); this.$('#g-scan')?.classList.remove('on'); return;
    }
    const cam = this.w.camera, W = innerWidth, H = innerHeight, out: string[] = [];
    const proj = (x: number, y: number, z: number, cls: string, title: string, sub: string, dist: number) => {
      const v = new THREE.Vector3(x, y, z).project(cam);
      if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 0.94 || Math.abs(v.y) > 0.90) return;
      const sx = Math.round((v.x * 0.5 + 0.5) * W), sy = Math.round((-v.y * 0.5 + 0.5) * H);
      out.push(`<div class="d-tag ${cls}" style="transform:translate(${sx}px,${sy}px)"><i></i><div><b>${title}</b><span>${sub} · ${dist.toFixed(1)}m</span></div></div>`);
    };
    const seen = new Set<string>(), seenJob = new Set<string>();
    for (const { who, s } of this.life.castList()) {
      const d = s.pos.distanceTo(this.pos); if (d > 78 || seen.has(who)) continue; seen.add(who);
      const w = WHO[who], cast = STORY_CAST.find(c => c.who === who);
      const m = MISSIONS.find(q => q.tale?.who === who && !(q.id in this.saved.done) && this.open(q));
      if (m) seenJob.add(m.id);
      const tag = m ? (m.tale?.side ? '◇ 支线奇遇' : '◆ 主线章节') : (cast?.role ?? '校园人物');
      proj(s.pos.x, s.pos.y + 1.85 * s.size, s.pos.z, m?.tale?.side ? 'side' : m ? 'story' : 'npc', `${w?.name ?? who} · ${this.bondOf(who)}`, tag, d);
    }
    if (!this.job) {
      let extraJobs = 0;
      for (const m of MISSIONS) {
        if (m.id in this.saved.done || !this.open(m) || seenJob.has(m.id)) continue;
        const [x, z] = this.place(m.start), d = Math.hypot(x - this.pos.x, z - this.pos.z);
        if (d > 82) continue;
        const y = Math.max(this.w.levels.ground(x, z, 3), this.w.people.ground(x, z));
        const cls = m.tale?.side ? 'side' : m.tale ? 'story' : 'npc';
        const sub = m.tale?.side ? '◇ 支线奇遇' : m.tale ? '◆ 主线剧情' : '◈ 校园任务';
        proj(x, y + 1.9, z, cls, m.name.replace(/^支线　/, ''), sub, d);
        if (++extraJobs >= 5) break;
      }
    }
    if (this.goal && this.veil <= 0) {
      const d = Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z);
      if (d < 140) proj(this.goal.x, this.goal.y + 1.9, this.goal.z, 'goal', '▶ 当前任务目标', this.job?.name.replace(/^支线　/, '') ?? '导航点', d);
    }
    for (const c of this.left.slice(0, 6)) {
      const d = Math.hypot(c.x - this.pos.x, c.z - this.pos.z);
      if (d < 85) proj(c.x, c.mesh.position.y + 0.55, c.z, 'clue', c.name ? `◇ ${c.name}` : '◇ 可调查物证', '线索对象', d);
    }
    let vehs = 0;
    for (const v of this.w.traffic.all) {
      if ((v.flags & 1) || v.kind === 3 || v === this.ride?.body) continue;
      const d = v.pos.distanceTo(this.pos); if (d > 38) continue;
      proj(v.pos.x, v.pos.y + 1.7, v.pos.z, 'veh', `◈ ${vehicleLabel(v.kind)}`, '可驾驶载具', d);
      if (++vehs >= 2) break;
    }
    this.scanTags.innerHTML = out.join('');
  }
  /** fireworks throw their light on the campus at night */
  private skyGlow() { const s = this.gadgets!.sky; const k = s.glow * 0.15 * Math.min(1, this.w.night() * 1.5) * (this.steady ? 0.6 : 1); if (this.weather.shows.bolt || (!k && !this.glowed)) return; this.glowed = k > 0; this.w.air({ flash: k, tint: s.tint }); } private glowed = false;
  /** the ring round the mark in the middle: how full the cannon is, or how soon the next shot is ready */
  private aimRing() { const g = this.gadgets!, d = this.$('#g-dot'); if (this.wind > 0.1) d.hidden = false; if (d.hidden) return; const c = this.wind >= 0 ? this.wind : g.charge, k = c >= 0.05 ? c : g.ready, show = c >= 0.05 ? 1 : g.ready < 1 ? 0.6 : 0, q = `${k.toFixed(2)}|${show}|${c >= 1}`; if (q === this.ringWas) return; this.ringWas = q; d.style.setProperty('--k', String(k)); d.style.setProperty('--show', String(show)); d.style.setProperty('--ink', c >= 1 ? '#ffcf3f' : c >= 0.05 ? '#7fe3ff' : '#fff'); } private ringWas = '';
  private run(dt: number, f: number, s: number, fast: boolean, gain: number) {
    const inside = !!this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z), l = Math.hypot(f, s), sliding = this.slideT > 0, want = l > 0.05 && !sliding ? (this.net.stroll && !fast ? 1.25 : inside ? (fast ? 3.3 : 1.75) : fast ? 5.0 : 3.1) * gain : 0, a = Math.atan2(-Math.sin(this.look) * f + Math.cos(this.look) * s, -Math.cos(this.look) * f - Math.sin(this.look) * s);
    if (sliding) { this.slideT -= dt; const k = Math.exp(-dt * 2.2); this.vx *= k; this.vz *= k; this.dip = Math.max(this.dip, 0.28); } else if (!this.pulled) { const dx = Math.sin(a) * want - this.vx, dz = Math.cos(a) * want - this.vz, d = Math.hypot(dx, dz), against = want && this.rub <= 0 ? Math.min(1, Math.max(0, 1 - (Math.sin(a) * this.vx + Math.cos(a) * this.vz) / (this.speed || 1)) * 1.4) * Math.min(1, this.speed) : 0, /* turning about one digs one's feet in, but not against a wall */ most = (this.air ? 2.5 : (this.trot -= dt) > 0 && !want ? 3 : (want ? 13 + 11 * against : 16) * (!inside && this.phys?.slippery ? 0.55 : 1)) * dt, k = d > most ? most / d : 1; this.vx += dx * k; this.vz += dz * k; } this.speed = Math.hypot(this.vx, this.vz);
    if (l > 0.05 && !sliding) this.yaw += turnTo(this.yaw, this.speed > 1.2 ? Math.atan2(this.vx, this.vz) : a) * (1 - Math.exp(-dt * (this.rub > 0 ? 4 : 12))); else if (this.armed || this.wind >= 0) this.yaw += turnTo(this.yaw, this.look + Math.PI) * (1 - Math.exp(-dt * 7)); /* he faces what he aims at */ this.rub -= dt; this.hop -= dt;
    if (this.w.levels.knocked) { this.w.levels.knocked = false; this.toast(this.wait(), 2); }
    const x0 = this.pos.x, z0 = this.pos.z;
    // on the roof of a car that drives he is carried along
    let roof = -1, on: Vehicle | null = null; const feet = this.hero.pos.y; if (feet > 0.9 && this.floorY < 1 && !this.pulled) for (const v of this.w.traffic.all) {
      if (!isCar(v.kind)) continue; const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z; if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue; const sn = Math.sin(v.yaw), c = Math.cos(v.yaw), top = v.pos.y + (v.kind === 6 ? 2.65 : v.kind === 5 ? 1.2 : 1.5);
      if (Math.abs(dx * sn + dz * c) < v.half + 0.18 && Math.abs(dx * c - dz * sn) < carSpec(v.kind).W / 2 + 0.18 && feet >= top - 0.4 && feet <= top + 1.1 && top > roof) { roof = top; on = v; }
    }
    if (on) { if (!PLAIN && !this.surf && Math.abs(on.v) > 2.5 && !this.job) this.awardStunt('🏄 车顶冲浪！', '站稳了，别掉下来', 6, false); this.pos.x += Math.sin(on.yaw) * on.v * dt; this.pos.z += Math.cos(on.yaw) * on.v * dt; } this.surf = on;
    if (this.speed > 0.05) { const way = this.speed * dt, n = Math.max(1, Math.ceil(way / 0.08)); for (let i = 0; i < n; i++) if (!stepOn(this.w.levels, this, this.vx * dt / n, this.vz * dt / n, [0.24, 0.2])) break; }
    const L = this.w.levels, slip = Math.hypot(this.pos.x - x0, this.pos.z - z0) * 0.8, shove = (dx: number, dz: number) => { const x = this.pos.x + dx, z = this.pos.z + dz; if (L.free(x, this.floorY, z, 0.2)) { this.pos.x = x; this.pos.z = z; this.floorY = L.ground(x, z, this.floorY); } };
    for (const g of [this.w.people.list, this.w.people.guests]) for (const q of g) { const dx = this.pos.x - q.pos.x, dz = this.pos.z - q.pos.z, d = Math.hypot(dx, dz); if (d < 0.46 && d > 1e-3 && Math.abs(q.pos.y - this.floorY) < 1 && q.pose !== 'sit') { const u = dx / d, v = dz / d, into = -(u * Math.sin(this.yaw) + v * Math.cos(this.yaw)), k = into > 0.85 ? slip : 0; if (into > 0.3 && slip > 0) this.w.people.aside(q, Math.sign(v * Math.sin(this.yaw) - u * Math.cos(this.yaw)) || 1, this.yaw, dt); if (into > 0.7 && this.speed > 4) this.w.people.startle(q, Math.sign(v * Math.sin(this.yaw) - u * Math.cos(this.yaw)) || 1, this.yaw, (x, z) => L.free(x, L.ground(x, z, q.pos.y), z, 0.25), 0.55); shove(u * (0.46 - d) - v * k, v * (0.46 - d) + u * k); } }
    if (this.floorY < 1) for (const v of this.w.traffic.all) { if (v === this.surf || feet > v.pos.y + 1.15) continue; const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z; if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue; const sn = Math.sin(v.yaw), c = Math.cos(v.yaw), a = dx * sn + dz * c, b = dx * c - dz * sn, A = v.half + 0.22 - Math.abs(a), B = (isCar(v.kind) ? carSpec(v.kind).W / 2 : Math.abs(v.lie?.y ?? 0) > 0.6 ? 0.5 : 0.28) + 0.22 - Math.abs(b); if (A <= 0 || B <= 0) continue; if (A < B) { const m = Math.sign(a) * A, k = (b < 0 ? -1 : 1) * slip; shove(sn * m + c * k, c * m - sn * k); } else { const m = Math.sign(b) * B, k = (a < 0 ? -1 : 1) * slip * (Math.abs(Math.sin(this.yaw) * c - Math.cos(this.yaw) * sn) > 0.8 ? 1 : 0); shove(c * m + sn * k, -sn * m + c * k); } }
    if (this.phys && this.floorY < 0.05) { // a ramp is walked up from its foot; its sides and its high end are in the way
      const foot = this.hero.pos.y + 0.45, high = (x: number, z: number) => (rampAt(x, z, 0.2) ?? 0) > foot;
      if (high(this.pos.x, this.pos.z) && !high(x0, z0)) { if (!high(this.pos.x, z0)) this.pos.z = z0; else if (!high(x0, this.pos.z)) this.pos.x = x0; else { this.pos.x = x0; this.pos.z = z0; } }
    }
    const real = Math.hypot(this.pos.x - x0, this.pos.z - z0) / Math.max(dt, 1e-3); if (!on && !this.pulled && real < this.speed * 0.98) { this.rub = 0.25; this.vx = (this.pos.x - x0) / Math.max(dt, 1e-3); this.vz = (this.pos.z - z0) / Math.max(dt, 1e-3); }
    const h = this.hero, clips = (this.w.people as any).bodies[h.body].clips, clip = this.air ? 'run' : real < 0.25 ? this.stance ?? 'idle' : real < 2.3 ? 'walk' : 'run';
    if (h.clip !== clip) { h.clip = clip; h.phase = 0; } h.rate = 0; h.phase = this.air ? 0.3 : (h.phase + (real < 0.25 ? dt / clips[clip].len : real * dt / (clips[clip].speed * h.size * clips[clip].len))) % 1; h.yaw = this.yaw;
    const paving = Math.max(roof, this.floorY < 0.05 ? Math.max(this.w.people.ground(this.pos.x, this.pos.z, 0.4), this.phys ? rampAt(this.pos.x, this.pos.z) ?? 0 : 0) : this.floorY); let y = h.pos.y; h.pos.set(this.pos.x, y, this.pos.z); this.dip *= Math.exp(-dt * 9);
    if (!this.air && !on && (Math.abs(y - paving) > 2.5 || Math.hypot(x0 - this.pos.x, z0 - this.pos.z) > 2)) { y = paving; this.air = false; }
    else if (this.air || y > paving + 0.3) { if (!this.air) { this.air = true; this.vy = 0; } if (!this.pulled) this.vy -= G * dt; y += this.vy * dt; if (y <= paving && this.vy < 0) { y = paving; this.air = false; this.dip = Math.min(0.18, -this.vy * 0.028); if (this.hop > 0) this.jump(); } }
    else y += (paving - y) * (1 - Math.exp(-dt * 14));
    h.pos.y = y; this.phys?.step(dt, this.pos.x, this.pos.z, h.pos);
    const kp = this.w.people.keep; kp.x = this.pos.x; kp.z = this.pos.z; kp.r = 0.35;
  }
  /** the first look at one of the frogs, see world/naiwa.ts */
  meet(n: number, all: number) { this.frogs = [n, all]; if (this.on) this.toast(n === 1 ? `遇到奶蛙了！校园里一共 ${all} 只　${n} / ${all}<br><small>网友二创形象，非商业使用，与奶龙官方和学校无关。模型：lanlanyangyang，CC BY-NC 4.0，有简化</small>` : n < all ? `又遇到一只奶蛙　${n} / ${all}` : `${all} 只奶蛙全都找到了！`, n === 1 ? 7 : 3); }
  /** one of the family of 奶蛙 (naifamily.ts), the first time */
  greet(name: string, about: string, n: number, all: number) { this.family = [n, all]; if (this.on) this.toast(`遇到${name}了！${about}<br><small>奶家人 ${n} / ${all}${n === 1 ? '　网友二创形象，非商业使用，与奶龙官方和学校无关。模型：sheepbooy，CC BY-NC 4.0，有简化' : n === all ? '　全都找到了！' : ''}</small>`, n === 1 ? 7 : 4); }
  private jump() { if (this.sky.on) { this.sky.press(); return; } if (this.ride) return; if (this.air) { this.hop = 0.15; return; } this.air = true; this.vy = 3.2; this.hop = 0; }
  /** a ball at his feet goes where he looks: a tap passes it on, E held down draws the leg back for a shot, and looking up lifts it */
  private kick() { if (this.ride || this.sky.on || !this.toys?.near(this.hero.pos)) return false; this.wind = 0; return true; }
  private shoot() {
    const k = this.wind; this.wind = -1; this.syncGadgetUI(); if (k < 0 || this.ride || this.sky.on) return; const t = this.toys?.near(this.hero.pos, 1.7); if (!t) { if (k > 0.2) this.toast('球滚远了，靠近再踢', 1.6); return; }
    const p = k < 0.18 ? 0 : k, q = this.toys!.kick(t, -Math.sin(this.look), -Math.cos(this.look), this.speed, p, this.tilt + 0.06), at = t.body.translation(); this.noise.bump(q.v * 0.12 + p * 3); if (q.gentle && p) this.toast('前面有人，只轻轻传了过去', 1.8); else if (p > 0.5) this.wreck?.marks.puff(1, at.x, at.y, at.z, 8, 2.2, 0.16, 0.5);
  }
  /** R when no job is waiting: the contest again, the ball back, or what lies in ruins up again */
  private anew() {
    if (this.job || this.stars || this.asked) return; if (this.fair?.retry()) return; if (this.ride || this.sky.on) return;
    if (this.toys?.away(this.pos)) { this.toys.recall(this.pos, this.look, (x, z) => this.w.levels.free(x, this.floorY, z, 0.2)); this.noise.ping(); return; }
    if (this.ruin) { this.sandbox!.raise(this.ruin.id); this.gadgets?.wipe(); this.noise.repair(); this.toast(`${this.ruin.name}又立起来了`, 1.8); this.ruin = null; }
  }
  /** what lies in ruins near him, looked for now and then */
  private ruins(dt: number) {
    if ((this.ruinAt -= dt) > 0) return; this.ruinAt = 0.4; if (this.job || this.stars || this.ride || this.sky.on || this.floorY > 1) { this.ruin = null; return; } const L = this.w.people.list, V = this.w.traffic.all;
    this.ruin = this.sandbox?.ruin(this.pos.x, this.pos.z, (x, z, r) => Math.hypot(this.pos.x - x, this.pos.z - z) < r + 0.3 || V.some(v => Math.hypot(v.pos.x - x, v.pos.z - z) < r + v.half) || L.some(q => Math.hypot(q.pos.x - x, q.pos.z - z) < r)) ?? null;
  }
  /** inside the school it keeps to the limit by itself unless Shift/N is held */
  private drive(dt: number, go: number, turn: number, stop: boolean, fast: boolean, boost: boolean) {
    const r = this.ride!, d = r instanceof Drive ? r : null;
    if (d) this.wreck?.ahead(dt, d);
    r.update(dt, { go, steer: -turn, stop, boost, most: fast || boost || this.job?.open || this.net.racing || !this.onCampus() ? undefined : LIMIT - 0.5 });
    if (r.bump > 1.5) this.noise.bump(r.bump);
    if (d) {
      this.shake = Math.max(this.shake, d.jolt, d.boosting ? 0.14 : 0);
      d.jolt = 0;
      this.stunts(dt, d);
    }
    if (d?.sunk) { d.sunk = false; this.noise.bump(9); this.toast('车掉进湖里了，已经拖回岸上', 3); }
    if (r.yielding && r.v < 1 && this.toastT <= 0) this.toast('前面有人，等一等或者绕过去', 1.5);
    this.pos.copy(r.body.pos); this.floorY = r.body.pos.y > 0.3 ? r.body.pos.y : 0; this.yaw = r.body.yaw; this.speed = Math.abs(r.v);
    const kmh = Math.abs(r.v) * 3.6;
    const rushAlpha = THREE.MathUtils.clamp((kmh - 82) / 68 + (r.boosting ? 0.32 : 0), 0, 0.85);
    this.$('#g-rush').style.opacity = rushAlpha > 0.02 ? rushAlpha.toFixed(2) : '0';
    const h = this.hero; h.clip = 'ride'; h.rate = 0; h.phase = 0; h.yaw = r.body.yaw; h.pos.copy(r.body.pos); h.tip = r.body.lie; if (r.car) h.pos.y = -50;
    const kp = this.w.people.keep; kp.x = this.pos.x; kp.z = this.pos.z; kp.r = r.car ? Math.max(2.5, r.half + 0.5) : 1;
    this.noise.drive(r.car ? 'car' : 'bike', r.v, Math.max(0, go) + (r.boosting ? 0.5 : 0), r.body.kind === 5, r.body.kind === 6);
    this.noise.nitro(r.boosting);
  }
  /** slipping out: what the people on patrol make of it */
  private sneak(dt: number) {
    if (this.ready) return;
    if (!this.patrol.list.length) return; const n = this.patrol.update(dt, this.pos, this.floorY, this.speed, this.crowd); this.patrol.show(this.w.camera); if (n === 'spotted') { this.noise.bump(6); this.toast('被发现了！快跑，躲到他们看不见的地方', 3); } else if (n === 'shaken') this.toast('甩掉了，继续溜', 2.5);
    else if (n === 'caught' && this.job?.tale) { this.noise.fail(); this.failed('被保安拦下了', '按 R 从上一个地点接着来'); } else if (n === 'caught') { const cost = Math.min(this.saved.credit, 15); this.saved.credit -= cost; this.save(); this.noise.fail(); this.failed('被抓到了', `逃课未遂，学分 −${cost}。${this.step ? '可以从上一个地点接着来' : '可以马上重来'}`); }
  }
  private onCampus() {
    const x = this.pos.x + 215, y = this.pos.z + 330; let c = false; for (let i = 0, j = CAMPUS_POLY.length - 1; i < CAMPUS_POLY.length; j = i++) { const [xi, yi] = CAMPUS_POLY[i], [xj, yj] = CAMPUS_POLY[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c;
  }
  private guards(dt: number) {
    this.whistleCd = Math.max(0, this.whistleCd - dt); this.pardon = Math.max(0, this.pardon - dt); this.paper(dt); const h = this.hunt, r = this.ride, inside = this.indoors(), here = this.onCampus();
    if (this.frame % 10 === 0) { let n = 0; if (!r) for (const q of this.w.people.list) if (q.pose !== 'sit' && Math.abs(q.pos.x - this.pos.x) < 3.2 && Math.abs(q.pos.z - this.pos.z) < 3.2 && !h.list.some(g => g.body === q) && !this.patrol.list.some(g => g.body === q)) n++; this.crowd = n >= 2 && this.speed < 3.5; }
    if (r && r.bump > 2 && this.simTime - this.slips.knockAt > 1) { this.slips.knocks++; this.slips.knockAt = this.simTime; }
    if (this.job?.sneak || this.net.busy) return;
    if (Math.max(Math.abs(this.pos.x), Math.abs(this.pos.z)) > 455) { if (this.stars) { this.hunt.over(); this.thrills?.clear(); this.toast('出了县城，保安不追了', 3); } return; } // their map ends there
    const quick = !!r && here && !this.job?.open && Math.abs(r.v) > LIMIT;
    if (quick) { if (!this.stars && h.score < 1 && !this.pardon && this.toastT <= 0) this.toast('校内限速 23 公里，松开 Shift 就不会引来保安', 2.5); this.addWanted(dt * 4, '校内超速，保安正在赶来！', 2); } else if (!this.stars) h.score = Math.max(0, h.score - dt * 3);
    const me: Runner = { pos: this.pos, floorY: this.air && !r ? Math.max(this.floorY, this.hero.pos.y) : this.floorY, speed: this.speed, indoors: inside, crowd: this.crowd, onCampus: here, watched: !!this.stars && !!this.thrills?.chase.sees(this.pos.x, this.pos.z), ride: r }, peak = h.peak;
    for (const e of h.update(dt, me, this.w.camera)) {
      if (e.k === 'lost') this.toast('他们跟丢了！躲好，别进黄圈里的视线', 3);
      if (e.k === 'found') { this.noise.bump(6); this.toast('又被看见了，快跑！', 2.4); }
      if (e.k === 'bikes') this.toast('骑车的保安也来了，走小路、进楼能甩掉他', 3.5);
      if (e.k === 'dodged') { this.slips.dodges++; this.focus = Math.min(1, this.focus + 0.15); this.noise.nearMiss(); this.toast('漂亮，晃过去了！专注 +15%', 1.8); }
      if (e.k === 'fewer') { this.noise.ping(); this.toast(`搜寻的人少了，还剩 ${e.stars}★`, 2.4); }
      if (e.k === 'escaped') this.escaped(e.peak, e.time, e.earnest);
      if (e.k === 'caught') { this.caught(peak); break; }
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
    const r = this.ride, job = this.job, s = job?.steps[this.step], drill = s?.do === 'escape', lost = drill || !!job?.made && job.steps.some(q => q.do === 'alarm'), fine = drill ? 0 : Math.min(this.saved.credit, 10 + peak * 5);
    this.hunt.over(); this.pardon = 8; if (r) { r.halt(); this.dismount(true); } this.halt();
    if (job?.tale) { this.noise.fail(); this.pardon = 0; this.failed('被保安拦下了', '按 R 从刚才那里接着来'); return; }
    if (drill) { this.noise.fail(); this.failed('演练结束', `坚持了 ${clock(this.hunt.time)}，被保安拦下。可以马上重来`); return; }
    this.noise.fail(); this.ask(fine, ok => { const cost = ok ? Math.floor(fine / 2) : fine; this.phone.tell(`被保安拦下${cost ? `，学分 −${cost}` : ''}`); this.saved.credit -= cost; this.save(); if (lost && this.job === job) this.failed('被保安拦下', `东西被没收了，学分 −${cost}。可以马上重来`); else this.toast(`${ok ? '答对了，保安让你走了' : '答错了，记住正确答案'}${cost ? `　学分 −${cost}` : ''}`, 4); });
  }

  /* ---- camera ---- */
  /** something to aim with in his hand: the camera looks past him instead of over his shoulder, or he would stand before what he aims at */
  private get armed() { const g = this.gadgets?.active; return !this.ride && (this.wind > 0.1 || this.sky.show.active || g === 'cannon' || g === 'bouncy' || g === 'paint' || g === 'firework'); }
  private steer(dt: number) {
    const cam = this.w.camera, r = this.ride, first = !this.away, inside = !r && !!this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z), calm = this.steady; this.idleLook += dt; if (this.sky.on) { this.look = this.sky.camera(dt, this.look, this.tilt, this.idleLook, this.away, this.keys.has('AltLeft') || this.keys.has('AltRight')); return; } this.sky.lens();
    if (r && this.idleLook <= dt) this.hold = Math.abs(turnTo(this.look, r.body.yaw + Math.PI)) > 0.6 ? 1.8 : 0.7; // a real look aside is left alone for longer than a nudge of the mouse
    const behind = !!r && this.idleLook > this.hold && Math.abs(r.v) > 0.8; if (!behind) this.swing = 0;
    if (r && first && !behind && this.seat === r) this.look += turnTo(this.nose, r.body.yaw); // whoever looks out of the side window goes round with the car
    this.seat = r; this.nose = r?.body.yaw ?? 0;
    if (behind && calm) this.look += this.round(turnTo(this.look, r!.body.yaw + Math.PI), dt, first); // backing out does not turn the whole view about
    else if (r && behind) this.look += turnTo(this.look, r.body.yaw + (r.v < -0.8 && r.car ? 0 : Math.PI)) * (1 - Math.exp(-dt * (first ? 6.5 : 3.4)));
    const base = r && !r.car ? this.hero.pos.y : r ? r.body.pos.y : this.floorY < 0.05 ? this.hero.pos.y : this.floorY;
    const up = !r && this.air ? Math.max(0, this.hero.pos.y - (this.floorY < 0.05 ? this.w.people.ground(this.pos.x, this.pos.z, 0.4) : this.floorY)) : 0;
    const carSeatY = r?.car ? (r.body.kind === 6 ? 2.18 : r.body.kind === 5 ? 1.06 : 1.28) : 1.5;
    const tall = (r ? (first ? carSeatY : r.car ? (r.body.kind === 6 ? 2.35 : 1.55) : 1.5) : first ? 1.6 : 1.48) - (calm ? 0 : this.dip);
    const goal = new THREE.Vector3(this.pos.x, Math.max(base, 0) + (this.floorY < 0.05 ? 0 : up) + tall - (calm ? Math.min(up * 0.6, 0.35) : 0), this.pos.z);
    if (first && r?.car) {
      const foff = r.body.kind === 6 ? r.half * 0.72 : r.half * 0.12;
      goal.x += Math.sin(r.body.yaw) * foff;
      goal.z += Math.cos(r.body.yaw) * foff;
    }
    const jumped = this.head.distanceToSquared(goal) > 25; if (jumped) this.head.copy(goal); this.head.x = goal.x; this.head.z = goal.z; this.head.y += (goal.y - this.head.y) * (1 - Math.exp(-dt * (first ? 20 : calm ? 8 : 12)));
    const q = new THREE.Euler(this.tilt, this.look, 0, 'YXZ'), back = new THREE.Vector3(0, 0, 1).applyEuler(q), right = new THREE.Vector3(1, 0, 0).applyEuler(q);
    let reach = r ? (r.car ? (r.body.kind === 6 ? 9.2 : 6.4) : 3.9) : inside ? 2.3 : 3.2; if (this.away === 2) reach *= 1.55; if (r instanceof Drive && r.airborne && Math.hypot(r.turned.x, r.turned.z) > 0.4) reach += 3.6; /* room to see a flip */ if (first) reach = 0;
    // with the calm view off, a car's camera falls back a little under acceleration and closes in under braking, so the push and the stop can be felt
    const v = r instanceof Drive ? r.body.v : 0, push = r instanceof Drive && r === this.seat && dt > 0 ? THREE.MathUtils.clamp((v - this.pace) / dt / 9.81, -1, 1) : 0; this.pace = v;
    this.pull += ((calm || first ? 0 : push * (push > 0 ? 0.7 : 0.5)) - this.pull) * (1 - Math.exp(-dt * 3)); if (!first) reach = Math.max(0.5, reach + this.pull);
    const from = this.head.clone(); if (!r && !first) { const o = inside ? 0.22 : this.armed ? OUTER : 0.34, p = new THREE.Vector3(); let w = 0; while (w < o && this.clear(p.copy(from).addScaledVector(right, w + 0.2))) w += 0.04; w = Math.min(w, o); this.beside = w < this.beside && !calm ? w : calm && w < this.beside ? Math.max(w, Math.min(w + 0.12, this.beside + (w - this.beside) * (1 - Math.exp(-dt * 7)))) : this.beside + (w - this.beside) * (1 - Math.exp(-dt * 5)); from.addScaledVector(right, this.beside); }
    let far = 0; const p = new THREE.Vector3(); if (calm) far = this.room(from, back, reach); else { while (far < reach) { p.copy(from).addScaledVector(back, far + 0.12 + 0.2); if (!this.clear(p)) break; far += 0.12; } far = Math.min(far, reach); }
    if (r && !first) { const up2 = Math.max(0, 0.75 - far / reach) * (r.car ? 2.4 : 1.1); this.lift += (up2 - this.lift) * (1 - Math.exp(-dt * 6)); if (this.lift > 0.02 && this.clear(p.copy(from).setY(from.y + this.lift + 0.2))) from.y += this.lift; } else this.lift = 0;
    if (calm) this.draw3(dt, far, from, reach, jumped, inside); else this.arm = far < this.arm ? far : /* never through a wall, not even for a moment */ this.arm + (far - this.arm) * (1 - Math.exp(-dt * 4)); if (first) this.arm = 0;
    cam.position.copy(from).addScaledVector(back, this.arm); if (first && !r?.car) cam.position.add(new THREE.Vector3(-Math.sin(this.look), 0, -Math.cos(this.look)).multiplyScalar(0.12)); cam.quaternion.setFromEuler(q);
    if (calm) this.shake = 0; if (this.shake > 0.01) { const k = this.shake, n = (f: number) => Math.sin(this.frame * f) * Math.cos(this.frame * f * 0.37 + 1); cam.rotateX(n(1.9) * 0.022 * k); cam.rotateZ(n(2.3) * 0.028 * k); cam.position.y += n(2.9) * 0.05 * k; this.shake *= Math.exp(-dt * 6); }
    let fov = calm ? (r && first ? 62 : 56) : (r ? (first ? 62 : 56) + Math.min(15, Math.abs(r.v) * 0.55) + (r.boosting ? 7 : 0) : 54) + (!r && this.speed > 4 ? 3 : 0);
    if (cam.aspect < 1) fov = Math.max(fov, Math.min(84, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov * 0.4)) / cam.aspect))));
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    this.gone = this.arm < (this.gone ? 0.85 : 0.7); this.w.people.hero = first || (this.gone && !r) || r?.car ? null : this.hero;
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
  /** metres above the ground in the jet, the helicopter or under the glider; 0 otherwise */
  airHeight() { return this.sky.jetting ? Math.max(0, this.sky.jet.state.agl) : this.sky.on ? this.sky.high : 0; }
  /** a point ahead of the figure: shadows are drawn finest there */
  ahead(d: number) { return new THREE.Vector3(this.pos.x - Math.sin(this.look) * d, 0, this.pos.z - Math.cos(this.look) * d); }

  /* ---- screen ---- */
  private put(sel: string, html: string) { if (this.text.get(sel) === html) return; this.text.set(sel, html); const e = this.$(sel); e.innerHTML = html; e.classList.toggle('empty', !html); }
  private toast(html: string, sec = 3) { if (this.phone.open) { this.phone.say(html); return; } this.put('#g-toast', html); this.toastT = sec; }
  private title(a: string, b: string) { this.$('#g-big b').textContent = a; (this.$('#g-big b') as HTMLElement).style.fontSize = a.length > 11 ? `min(6vw, ${(68 / a.length / 1.12).toFixed(2)}vw)` : ''; /* a long name stays clear of the clock */ this.$('#g-big span').textContent = b; this.$('#g-big').classList.add('on'); this.ui.classList.add('titled'); this.bigT = Math.max(4.6, 2 + b.length * 0.13); }
  private fact(a: string, b: string) { this.$('#g-fact b').textContent = a; this.$('#g-fact span').textContent = b; const f = this.$('#g-fact'); f.classList.add('on'); clearTimeout(+(f.dataset.t ?? 0)); f.dataset.t = String(setTimeout(() => f.classList.remove('on'), 11000)); }
  /** metres from the campus, the short way round the world */
  private fromSchool() { return Math.hypot(shortWay(this.pos.x), shortWay(this.pos.z)); }
  /** the township one was last in */ private town: string | null = null;
  private where(): string {
    const w = this.w.levels.where(this.pos.x, this.floorY + 0.1, this.pos.z); if (w) return `${w.plan.hull.name}　${FLOORS[w.cell.f]}楼${w.cell.name || w.cell.board ? '　' + (w.cell.name || w.cell.board) : ''}`;
    let best = '', bd = 62; const x = this.pos.x, z = this.pos.z; { const far = this.fromSchool(); const at = farmed(x, z) > 30 ? placeAt(x, z) : null; if (at?.town || far > 2500) return [at?.town || (land ? '太和县外' : '城外'), at?.village, far > 2500 ? `离学校 ${(far / 1000).toFixed(0)} 公里` : ''].filter(Boolean).join('　'); } if (x > wx(-3) && x < wx(27)) return '国泰路'; for (const p of POIS) if (p.label) { const d = Math.hypot(p.label[0] - x, p.label[2] - z); if (d < bd) { bd = d; best = p.name; } } return best || (x > wx(345) ? '观音堂街' : '太和县城');
  }
  private blips(): Blip[] {
    const out: Blip[] = this.w.traffic.all.filter(v => !(v.flags & 1) && v !== this.ride?.body).slice(-READY.length - 4).map(v => ({
      x: v.pos.x, z: v.pos.z,
      kind: v.kind === 5 ? 'sport' : v.kind === 6 ? 'bus' : isCar(v.kind) ? 'car' : 'bike',
    }));
    if (this.thrills) out.push(...this.thrills.blips()); for (const r of RAMPS) out.push({ x: wx(r.sx), z: wz(r.sy), kind: 'ramp' });
    for (const f of PLACED) if (f.kind !== 'jump') out.push({ x: f.x, z: f.z, kind: f.kind as 'speed' | 'drift' | 'bowl' });
    if (!this.job) for (const f of this.fair?.spots() ?? []) out.push({ x: f.x, z: f.z, kind: 'bowl' });
    out.push({ x: wx(YARD[0]), z: wz(YARD[1]), kind: 'wreck' }, { x: wx(349), z: wz(75), kind: 'wreck' });
    if (!this.job) for (const m of MISSIONS) if (this.open(m) && !(m.id in this.saved.done)) { const [x, z] = this.place(m.start); out.push({ x, z, kind: 'start' }); }
    out.push(...this.life.blips(), ...this.sky.blips()); out.unshift(...this.net.blips());
    for (const c of this.left) out.push({ x: c.x, z: c.z, kind: 'item' });
    for (const w of this.patrol.list) out.push({ x: w.pos.x, z: w.pos.z, kind: 'watch', yaw: w.body.yaw });
    for (const g of this.hunt.list) if (g.mode !== 'leave') out.push({ x: g.pos.x, z: g.pos.z, kind: g.bike ? 'rider' : 'watch', yaw: g.body.yaw });
    if (this.hunt.searching) out.unshift({ x: this.hunt.last[0], z: this.hunt.last[1], kind: 'search', r: this.hunt.round });
    if (this.pin) out.push({ x: this.pin[0], z: this.pin[1], kind: 'pin' });
    if (this.goal && this.veil <= 0) out.push({ x: this.goal.x, z: this.goal.z, kind: 'goal' });
    { const q = this.shift.other; if (q) out.push({ x: q[0], z: q[1], kind: 'rival' }); }
    return out;
  }
  private pointer!: Guide;
  /** the mark over the place to go to, the ring at the door of its house and the arrows on the floor */
  private showWay(dt: number) {
    const t = this.target(), sky = this.sky.on; if (!t || this.life.film || this.photoMode || this.mapOpen || this.phone.open || this.paused || this.trip.on || (sky && this.job?.steps[this.step]?.do !== 'go')) { this.pointer.off(); return; }
    const s = this.job?.steps[this.step], inn = this.inner, within = !!inn && this.inside(), leaving = this.leaving, door = inn && !within && !leaving ? inn.door : null, g = this.goal, y = g?.y ?? this.w.people.ground(t[0], t[1]);
    const long = within || leaving ? this.wayLeft() : 0;
    const x = door ? door[0] : t[0], z = door ? door[1] : t[1], other = (within && Math.abs(y - this.floorY) > 1.6) || leaving; // on another floor the arrows lead, a mark behind the ceiling would mislead
    this.pointer.update(dt, this.w.camera, { at: other || this.marked() ? null : { x, y: (door ? this.w.people.ground(x, z) : y) + (this.ride || sky ? 3.4 : 2.7), z }, name: door ? '从这里进楼' : '', far: within ? long : Math.hypot(x - this.pos.x, z - this.pos.z), door,
      way: !this.ride && !sky && (within || leaving || (!!door && Math.hypot(door[0] - this.pos.x, door[1] - this.pos.z) < 14)) && s?.do !== 'flee' ? this.way : null, me: this.pos, floor: (a, b, h) => { const k = this.w.levels.ground(a, b, h); return k < 0.05 ? this.w.people.ground(a, b, 0.4) : k; } });
  }
  private draw(dt: number) {
    this.showWay(dt);
    this.gvision.update(dt, this.sky.jetting ? this.sky.jet.state.gLoad : 1, this.sky.jetting && !this.sky.jet.state.grounded);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.put('#g-toast', '');
    if (this.bigT > 0 && (this.bigT -= dt) <= 0) { this.$('#g-big').classList.remove('on'); this.ui.classList.remove('titled'); }
    if (this.stuntT > 0 && (this.stuntT -= dt) <= 0) this.$('#g-stunt').classList.remove('on');
    if (this.again && (this.againT -= dt) <= 0) this.again = null;
    if (this.frame % 2) redraw(this.$('#g-jet'), this.sky.hud()); else this.map.small(this.$('#g-map canvas') as HTMLCanvasElement, this.pos.x, this.pos.z, this.north ? 0 : this.look, this.yaw + Math.PI, this.sky.jetting ? 0.2 / (1 + this.airHeight() / 900) : this.sky.on ? 0.62 : this.ride?.car ? 1.0 : this.ride ? 1.35 : this.inner && this.indoors() ? 5 : 1.8, this.way, this.blips());
    // Smooth Focus bar update
    const fw = this.$('#g-focus-wrap');
    fw.classList.toggle('on', this.slowMoOn);
    (this.$('#g-focus-bar i') as HTMLElement).style.width = `${Math.round(this.focus * 100)}%`;
    if (this.frame % 4) return;
    this.say(); const r = this.ride, a = this.again, m = this.stars || this.asked ? null : this.near(), v = r || this.asked ? null : this.nearest(), game = !r && !m && !this.job ? this.fair?.near(this.pos) ?? null : null, ball = !r && !v && !m && !game ? this.toys?.near(this.hero.pos) : null;
    this.put('#g-place', this.where()); { const t = this.pos.y < 400 && farmed(this.pos.x, this.pos.z) > 30 ? placeAt(this.pos.x, this.pos.z).town : ''; if (t && t !== this.town) { if (this.town !== null && !this.job && this.toastT <= 0) this.toast(`进入 <b>${t}</b>`, 3); this.town = t; } } this.put('#g-credit', String(this.saved.credit));
    this.put('#g-rank-tag', this.rank().name); this.put('#g-clock', this.clockText());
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
    { const m = this.job, k = !!m?.bonus && this.kept(m); this.put('#g-extra', (m ? this.shift.line(this.step, this.time) + (this.urgent && this.left.length ? `<s class="medal">加急件：${this.urgent}</s>` : '') : '') + (m?.bonus ? `<s class="${k ? '' : 'lost'}">${k ? '附加目标' : '附加目标已错过'}：${m.bonus.text}</s>` : '')); }
    this.put('#g-time', this.job && !this.job.trial && (this.job.limit || (this.job.medals && this.running)) ? this.job.limit ? this.shift.clock(clock((this.shift.limit || this.job.limit) - this.time)) : clock(this.time) : '');
    this.$('#g-time').classList.toggle('late', !!this.job?.limit && (this.shift.limit || this.job.limit) - this.time < (this.job.legs ? 10 : 20));
    // AAA Vehicle telemetry card
    if (r) {
      const kmh = Math.round(Math.abs(r.v) * 3.6);
      const beam = !!(r.body.flags & 4);
      const rpmPct = Math.round(THREE.MathUtils.clamp(r.rpm, 0, 1) * 100);
      const nosPct = Math.round(THREE.MathUtils.clamp(r.nitro, 0, 1) * 100);
      const rad = r.car ? `<span class="v-chip ${this.noise.radio > 0 ? 'on' : ''}">📻 ${this.noise.radioName}</span>` : '';
      this.put('#g-speed', `<div class="v-head"><span class="v-gear">${r.gear}</span><span><span class="v-num">${kmh}</span><span class="v-unit">km/h</span></span></div><div class="v-bars"><div class="v-bar v-rpm"><i style="width:${rpmPct}%"></i></div><div class="v-bar v-nos"><i style="width:${nosPct}%"></i></div></div><div class="v-meta"><span class="v-chip ${beam ? 'on' : ''}">💡 ${beam ? '远光' : '车灯'}</span>${rad}</div>`);
    } else {
      this.put('#g-speed', this.sky.on ? this.sky.card() : '');
    }
    this.put('#g-event', this.thrills && !this.job && !this.net.busy && !this.sky.jetting ? this.thrills.banner : ''); this.put('#g-pill', this.thrills?.pill(r, this.sky.on, !!this.surf) ?? '');
    this.put('#g-ask', this.net.busy ? '' : this.sky.flying ? this.sky.flight.state.agl < 1.2 ? '<kbd>F</kbd> 下直升机' : this.sky.high >= 14 ? '<kbd>F</kbd> 跳伞' : '' : this.sky.jetting ? this.sky.jet.state.grounded ? Math.abs(this.sky.speed) < 4 ? '<kbd>F</kbd> 下飞机' : '' : this.sky.jet.state.agl >= 14 ? `${this.fromSchool() > 6000 ? '<kbd>R</kbd> 马上回机场　' : ''}<kbd>F</kbd> 弹射跳伞` : '' : this.sky.mode ? this.sky.next && `<kbd>空格</kbd> ${this.sky.next}` : this.sky.nearJet && !m ? '<kbd>F</kbd> 驾驶战斗机' : this.sky.near && !m ? '<kbd>F</kbd> 驾驶直升机' : !this.job && !m && this.life.ask ? this.life.ask : this.job?.trial ? '' : a ? `<kbd>R</kbd> ${this.from ? '从上一个地点接着来' : '马上重来'}：${a.name}` : m && !r ? `<kbd>E</kbd> ${m.id in this.saved.done && m.id !== 'errand' && m.id !== 'drill' ? '再做一次' : '开始任务'}：${m.id === 'drill' ? `安保演练 第 ${this.drillLevel()} 关` : m.name}${m.trial ? this.trial.about(m)!.best && `　<small>最好 ${this.trial.about(m)!.best}</small>` : (m.medals || m.limit) && m.id in this.saved.done && m.id !== 'errand' ? `　<small>最好 ${clock(this.saved.done[m.id])}${['', '，铜牌', '，银牌', '，金牌'][this.saved.grade[m.id] ?? 0]}</small>` : ''}` : m?.trial ? `<kbd>E</kbd> 开始：${m.name}` : m ? `<kbd>F</kbd> 下车后可接任务：${m.name}` : this.redo && !this.job ? `<kbd>R</kbd> ${this.redo.name}` : game ? `<kbd>E</kbd> ${this.fair!.label(game)}` : v ? `<kbd>F</kbd> 驾驶${vehicleLabel(v.kind)}` : ball ? '<kbd>E</kbd> 踢球　按住蓄力射门，往上看踢得更高' : !r && !this.job && !this.stars && !this.fair?.now && !this.fair?.over && this.toys?.away(this.pos) ? '<kbd>R</kbd> 把球拿回来' : this.ruin && !this.fair?.now && !this.fair?.over ? `<kbd>R</kbd> 把${this.ruin.name}重新立起来` : !r && this.life.asked() ? '<kbd>F</kbd> 向司机借车' : '');
    this.$('#g-use').textContent = a ? '重来' : r ? '下车' : m ? '接任务' : v ? '上车' : ball ? '踢球' : '';
    if (this.fingers) { this.$('#g-run').textContent = r ? '氮气' : '冲刺'; this.$('#g-run').classList.toggle('on', this.rush); this.$('#g-stop').hidden = this.$('#g-horn').hidden = !r; this.$('#g-jump').hidden = !!r; }
  }
  private build() {
    const barBtns = GADGETS.map(g => `<button type="button" data-g="${g.id}" title="${g.desc}"><kbd>${g.key}</kbd>${g.icon}<span>${g.name}</span></button>`).join('');
    const wheelBtns = GADGETS.map((g, i) => {
      const a = (i / GADGETS.length) * Math.PI * 2 - Math.PI / 2, rx = Math.round(Math.cos(a) * 114), ry = Math.round(Math.sin(a) * 114);
      return `<button type="button" class="w-item" data-g="${g.id}" style="transform:translate(${rx}px,${ry}px)"><i>${g.icon}</i><span>${g.name}</span></button>`;
    }).join('');
    const radioBtns = RADIO_NAMES.map((n, i) => `<button data-rad="${i}">${n.replace('电台', '')}</button>`).join('');
    const u = el(`<div id="game" hidden>
      <div id="g-rush"></div>
      <div id="g-focus-fx"></div>
      <div id="d-scan"></div>
      <div id="c-impact"></div>
      <div id="g-map"><canvas></canvas><p id="g-place"></p></div>
      <div id="g-top"><div class="g-row"><span id="g-stars"></span><span id="g-clock"></span></div><div class="g-credit"><span id="g-rank-tag"></span>学分 <b id="g-credit">0</b></div><div><span id="g-focus-wrap" title="按 X 开启焦点慢动作">⏱ 专注 <span id="g-focus-bar"><i style="width:100%"></i></span></span><button id="g-scan" type="button" title="底特律式 3D 侦查扫描 (Z)">◈ 扫描 <kbd class="keys">Z</kbd></button></div><div id="g-under"><div id="g-time"></div><div id="g-chase"></div><div id="g-extra"></div></div></div>
      <button id="g-call" type="button" title="打开校园终端 (B)">${ICON.home}<span>终端</span><kbd class="keys">B</kbd></button>
      <div id="g-bar">${barBtns}</div>
      <div id="g-dot" hidden></div><div id="g-fair" hidden></div>
      <div id="g-combo"></div>
      <div id="g-stunt"></div>
      <div id="g-trick"></div><div id="g-jet" class="empty"></div><div id="g-event" class="empty"></div><div id="g-pill" class="empty"></div>
      <div id="g-big"><b></b><span></span></div><div id="g-fact"><b></b><span></span></div>
      <div id="g-low"><p id="g-ask"></p><p id="g-task"></p><p id="g-toast"></p></div><div id="g-speed"></div>
      <button id="g-use" type="button"></button><button id="g-more" type="button">菜单</button><button id="g-run" type="button">冲刺</button><button id="g-stop" type="button" hidden>刹车</button><button id="g-jump" type="button">跳</button><button id="g-horn" type="button" hidden>喇叭</button><button id="g-eye" type="button">远近</button><button id="g-fire" type="button" hidden>发射</button>
      <div id="g-stick"><i></i></div>
      <div id="g-wheel" hidden><div class="w-ring"><div class="w-mid"></div>${wheelBtns}</div></div>
      <div id="g-held" hidden><section><h2>保安把你拦下了</h2><p></p><button type="button"></button><button type="button"></button><button type="button"></button><small></small></section></div>
      <div id="g-chart" hidden><canvas></canvas><p>点地图定一个目的地，黄线会带你过去（绿问号=路上的事，橙三角=飞坡，粉圆=漂移区，蓝圆=测速点，白圆=保龄球${PLAIN ? '' : '和道具挑战'}，红车=跑车，金车=校巴${PLAIN ? '' : '，菱形=爆破场'}）<span class="keys">。滚轮缩放，能看到整个太和县。按 M 关闭</span></p><button id="g-shut" type="button">关闭地图</button></div>
      <div id="g-menu" hidden><section><h2>暂停</h2><div id="g-now"></div>
        <button data-a="go" class="main">继续</button><button data-a="phone">校园终端 (B)</button><button data-a="net">和朋友联机 (J)</button><button data-a="map">地图</button><button data-a="photo">📸 拍照模式 (K)</button><button data-a="repair">🔧 复原破坏场景与建筑</button><button data-a="drop">放弃当前任务</button><button data-a="gate">回到西大门</button><button data-a="quit">退出游戏</button>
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
        <dl class="touch"><dt>终端</dt><dd>右上角打开：地图传送、任务、剧情流程图、叫车改装</dd><dt>扫描</dt><dd>点右上角“扫描”释放 3D 全息侦查脉冲</dd><dt>专注</dt><dd>点击专注条开启焦点慢动作</dd>${PLAIN ? '' : '<dt>道具栏</dt><dd>点选趣味道具，按黄色“发射”使用</dd>'}<dt>小地图</dt><dd>点开大地图定位飞坡与挑战</dd></dl>
        <dl class="keys"><dt>W A S D</dt><dd>移动、驾驶</dd><dt>B / Z / X</dt><dd>校园终端(流程图/支线/车库) / 3D 侦查扫描 / 焦点慢动作</dd>${PLAIN ? '' : '<dt>C / Y</dt><dd>空手飞索，空中按住空格喷气 / 跑动时滑铲，开车时弹跳</dd>'}<dt>N / Shift</dt><dd>氮气加速 / 冲刺</dd><dt>空格</dt><dd>跳跃 / 甩尾，松开后按住油门一直漂</dd><dt>空中按住空格</dt><dd>W S 前后空翻，A D 侧滚，松开自动摆正</dd>${PLAIN ? '' : '<dt>1-7 / Tab</dt><dd>切换趣味道具 / 轮盘</dd><dt>左键 / Q</dt><dd>使用道具（空气炮可按住蓄力）</dd><dt>右键</dt><dd>道具的第二种用法</dd>'}<dt>T</dt><dd>丢纸团引开保安</dd><dt>F / G / L</dt><dd>上下车、向停下的司机借车 / 瞬修 / 远光灯</dd><dt>E / Y</dt><dd>接任务、答应路上的事 / 接电话</dd><dt>直升机</dt><dd>空格 / C 升降，W S 前后，A D 转弯，F 上下机、高处跳伞，再按空格张开翼装、再按一次开降落伞</dd><dt>C / H / V</dt><dd>电台 / 喇叭 / 视角(含车内)</dd><dt>K / U / M</dt><dd>拍照模式 / 换天气 / 地图</dd></dl>
        </section></div></div>`);
    for (const id of ['stars', 'chase', 'extra', 'time', 'ask', 'task', 'toast', 'speed', 'trick']) u.querySelector('#g-' + id)!.classList.add('empty');
    u.classList.toggle('plain', PLAIN); document.body.append(u); return u;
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
      this.showMap(false); this.noise.drive(null, 0, 0); this.noise.nitro(false);
      if (document.pointerLockElement) document.exitPointerLock();
      const n = this.doneCount();
      this.$('#g-now').textContent = `${this.rank().name}　${this.job ? '任务：' + this.job.name : '自由探索'}　${n}/${MISSIONS.length}　破坏 ${this.saved.stats.destroyed}　特技 ${this.stuntsDone}`;
      (this.$('[data-a=drop]') as HTMLButtonElement).disabled = !this.job;
    }
    this.syncGadgetUI();
  }
  private showMap(on: boolean) { this.mapOpen = on; if (!on) this.map.plain(); this.calm(); this.$('#g-chart').hidden = !on; if (on) { this.setWheel(false); this.setPhone(false); if (document.pointerLockElement) { this.locked = false; document.exitPointerLock(); } this.map.big(this.$('#g-chart canvas') as HTMLCanvasElement, this.pos.x, this.pos.z, this.yaw + Math.PI, this.way, this.blips()); } }
  /** nothing pressed, no finger down */
  private calm() { this.keys.clear(); this.touch.clear(); this.drag = this.brake = false; this.gadgets?.letGo(); this.wind = -1; this.knob(); }
  private touching() { if (this.fingers) return; this.fingers = true; document.body.classList.add('fingers'); }
  /** the stick appears under the thumb; at rest it waits in its corner */
  private knob() { const e = this.$('#g-stick'); if (!e) return; const q = [...this.touch.values()].find(q => q.walk); e.classList.toggle('held', !!q); if (!q) { e.style.cssText = ''; (e.firstElementChild as HTMLElement).style.transform = ''; return; } const l = Math.hypot(q.dx, q.dy), k = Math.min(1, RING / (l || 1)); e.style.cssText = `left:${q.x}px;top:${q.y}px`; e.classList.toggle('far', l > RING * 1.7); (e.firstElementChild as HTMLElement).style.transform = `translate(${q.dx * k}px, ${q.dy * k}px)`; }
  private use() {
    if (this.net.busy) return;
    if (this.sky.on) { if (this.sky.flying || this.sky.jetting) this.sky.leave(); return; }
    if (!this.ride && this.sky.nearJet) { if (this.stars || this.job) this.toast(this.stars ? '保安正盯着你，先甩掉他们再起飞' : '做任务时不能开战斗机', 2.6); else this.sky.boardJet(); return; }
    if (!this.ride && this.sky.near) { if (this.stars) this.toast('保安正盯着你，先甩掉他们再起飞', 2.6); else if (this.job && !this.job.steps.some(s => s.do === 'heli')) this.toast('这件任务不能开直升机', 2.4); else this.sky.board(); return; }
    if (this.ride) { this.dismount(); return; } const v = this.nearest() ? null : this.life.asked(); if (v) { this.life.borrow(v); this.mount(v); } else this.mount(); }

  /** what a room of friends (src/net) may see and do */
  private stage(): Stage {
    const w = this.w, put = (id: string) => { const e = document.createElement('div'); e.id = 'n-' + id; this.ui.append(e); let was = ''; return (h: string) => { if (h !== was) e.innerHTML = was = h; }; }, veil = document.createElement('div'); veil.id = 'n-shut'; this.ui.prepend(veil); const mid = put('mid'), side = put('side'), ask = put('ask');
    const off = () => { if (this.ride) { const r = this.ride; this.leaveRide(r); this.phys?.moved(r.body); } }, place = (x: number, y: number, z: number) => { this.pos.set(x, y, z); this.floorY = y > 0.3 ? y : 0; this.hero.pos.copy(this.pos); this.halt(); this.head.set(0, 0, 0); this.phys?.settle(x, z); };
    const lay = (v: Vehicle, x: number, z: number, yaw: number) => { v.pos.set(x, Math.max(0.012, w.people.ground(x, z, 0.4)), z); v.yaw = yaw; v.v = 0; v.lie?.set(0, 0, 0, 0); v.sway = v.hurt = undefined; v.astray = false; place(x, v.pos.y, z); this.phys?.moved(v); this.mount(v); this.applyUpgrades(); this.yaw = yaw; this.look = yaw + Math.PI; this.tilt = -0.14; this.toastT = 0.01; };
    return {
      w, noise: this.noise, ui: this.ui, pos: this.pos, on: () => this.on, hero: () => this.hero, ride: () => this.ride, yaw: () => this.yaw, look: () => this.look, speed: () => this.speed, air: () => this.sky.jetting ? 3 : this.sky.flying ? 1 : this.sky.mode ? 2 : 0,
      tilt: () => this.sky.jetting ? [-this.sky.jet.state.pitch, this.sky.jet.state.roll] : this.sky.flying ? [this.sky.flight.state.pitch, this.sky.flight.state.roll] : this.sky.mode ? this.sky.tilt : [0, 0], away: () => this.paused || this.phone.open || this.photoMode || !!this.asked, busy: () => !!this.job || this.life.film || this.trip.on || !!this.fair?.now,
      toast: (t, sec) => this.toast(t, sec), title: (a, b) => this.title(a, b), panel: (a, b) => { mid(a); side(b); }, ask, shut: on => veil.classList.toggle('on', on), calm: () => this.calm(),
      free: () => { this.setPhone(false); this.setPhotoMode(false); this.showMap(false); this.setWheel(false); this.menu(false); this.setSlowMo(false, true); this.net.show(false); this.sky.reset(); this.hunt.drop(); this.again = this.next = null; this.pin = null; this.life.events.clear(); this.life.talk.hush(); this.calm(); this.marks(); this.route(); }, resume: () => { if (this.on && !this.job) { this.marks(); this.lead(); } },
      stand: (x, z, yaw) => { off(); const [a, b] = w.levels.nearestFree(x, w.levels.ground(x, z, 3), z, 0.35); place(a, w.levels.ground(a, b, 3), b); this.yaw = yaw; this.look = yaw + Math.PI; },
      board: (kind, x, z, yaw, color) => { off(); const v = this.loan ??= w.traffic.park(kind, x, z, yaw, color), c = new THREE.Color(color).convertLinearToSRGB(); v.paint.set(c.r, c.g, c.b, 0.72); lay(v, x, z, yaw); }, right: (x, z, yaw) => { const v = this.ride?.body; if (!v) return; off(); lay(v, x, z, yaw); },
      unboard: () => { this.applyUpgrades(); }, dress: body => { const b = body ?? this.saved.who; if (this.hero.body === b) return; const h = w.people.make(b, { pose: 'idle', clip: this.hero.clip, size: SIZE, glasses: false, tint: 0.5 }, 77); h.pos.copy(this.hero.pos); h.yaw = this.yaw; if (w.people.hero === this.hero) w.people.hero = h; this.hero = h; },
      pose: c => { this.stance = c; }, craft: () => this.sky.jet.type, chopper: jet => jet ? this.sky.jet.twin(jet) : this.sky.flight.twin(), mouse: free => { if (free) { this.locked = false; if (document.pointerLockElement) document.exitPointerLock(); } else void (w.dom.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); },
    };
  }

  private listen() {
    const d = this.w.dom, live = () => this.on && !this.trip.on && !this.paused && !this.asked && !this.mapOpen && !this.wheelOpen && !this.photoMode && !this.phone.open && !this.net.open;
    addEventListener('keydown', e => {
      if (this.on && !this.life.film && this.net.key(e, live())) { e.preventDefault(); return; }
      if (this.on && this.phone.open) { this.phone.key(e); return; }
      if (!this.on || ((e.target as HTMLElement).tagName === 'INPUT' && !/^(KeyP|Escape)$/.test(e.code))) return;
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
      if (this.trip.on && e.code === 'Space') { e.preventDefault(); this.trip.skip(); return; }
      if (!live()) return;
      if (this.life.film) { e.preventDefault(); if (!e.repeat) this.life.key(e.code); return; }
      this.keys.add(e.code); if (/^Arrow|Space/.test(e.code) || this.sky.jetting && /^Alt/.test(e.code)) e.preventDefault(); if (e.repeat) return;
      if (!(e.code === 'KeyE' && (this.near()?.trial || this.near() && !this.ride)) && this.life.key(e.code)) return;
      if (e.code === 'KeyX') this.setSlowMo(!this.slowMoOn);
      if (e.code === 'KeyZ') this.triggerScan();
      if (e.code === 'KeyF') this.use();
      if (e.code === 'KeyR') { if (this.sky.jetting) { if (!this.sky.jet.state.grounded) this.jetHome(); } else if (!this.fair?.now && (this.job || this.again || this.redo)) this.retry(); else this.anew(); }
      if (e.code === 'KeyE') { const m = this.near(); const g = !m && !this.ride && !this.job && !this.sky.on ? this.fair?.near(this.pos) : null; if (m && (!this.ride || m.trial)) this.begin(m); else if (g) this.fair!.begin(g, this.$('#g-fair')); else this.kick(); }
      if (e.code === 'KeyQ') this.trigger(1);
      if (e.code === 'KeyT') this.throwPaper();
      if (e.code === 'Space') this.jump();
      if (e.code === 'KeyV') { this.away = (this.away + 1) % 3; this.toast(['视角：第一人称', '视角：近距第三人称', '视角：广角第三人称'][this.away], 1.6); }
      if (e.code === 'KeyH' && this.ride) { this.noise.horn(this.ride.car, this.ride.body.kind === 6); this.w.traffic.honk(this.ride.body.pos.x, this.ride.body.pos.z, this.ride.body.yaw); this.life.honk(); }
      if (e.code === 'KeyL' && this.ride) { this.ride.body.flags ^= 4; this.noise.ping(); this.toast(this.ride.body.flags & 4 ? '💡 车灯：远光已开启' : '💡 车灯：自动模式', 1.8); }
      if (e.code === 'KeyG' && this.ride) { this.ride.repair(); this.noise.repair(); this.wreck?.marks.puff(2, this.pos.x, this.pos.y + 1, this.pos.z, 16, 3.5, 0.02, 0.5); this.toast('🔧 车辆已修复，氮气补充！', 2); }
      if (this.sky.jetting) { if (e.code === 'KeyH') this.sky.hands(); if (e.code === 'KeyG') this.sky.gear(); if (e.code === 'KeyJ') this.sky.cycleAircraft(); }
      if (e.code === 'KeyC' && this.ride?.car) { this.noise.cycleRadio(); this.noise.ping(); this.toast(`📻 车载电台：<b>${this.noise.radioName}</b>`, 2.4); }
      if (e.code === 'KeyC' && !this.ride && !this.sky.on && this.thrills) { const { origin, dir } = this.aimOriginDir(), q = this.thrills.zip(origin, dir); if (q.note) this.toast(q.note, 2); }
      if (e.code === 'KeyY' && !PLAIN) { if (this.ride instanceof Drive) { if (this.ride.car && !this.trial.on && !this.net.busy && this.ride.bounce()) { this.noise.bump(5); this.awardStunt('🦘 弹跳！', '悬挂把车顶了起来', 1, false); } } else if (!this.sky.on && !this.air && this.speed > 3.6 && this.slideT <= 0 && !this.indoors()) { this.slideT = 0.75; const k = 7.2 / this.speed; this.vx *= k; this.vz *= k; this.noise.bump(2); } }
      if (e.code === 'KeyU') { this.setWeather(this.weather.cycle()); }
      if (/^Digit[1-7]$/.test(e.code)) { const idx = +e.code[5] - 1; if (GADGETS[idx]) this.selectGadget(GADGETS[idx].id); }
    });
    addEventListener('keyup', e => {
      this.keys.delete(e.code); if (e.code === 'KeyQ') this.trigger(-1); if (e.code === 'KeyE') this.shoot();
      if (e.code === 'Tab' && this.wheelOpen) this.setWheel(false);
    });
    addEventListener('wheel', e => {
      if (!this.on || this.paused || this.mapOpen || this.phone.open) return;
      if (this.photoMode) {
        if (!(e.target as HTMLElement).closest?.('.pm-side')) this.photo.zoom(Math.sign(e.deltaY));
        return;
      }
      if (live() && this.sky.jetting) { this.sky.notch(e.deltaY < 0 ? 1 : -1); return; }
      if (!live() || !this.gadgets || PLAIN) return;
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
      if (this.sky.aim(dx * k, dy * k, this.keys.has('AltLeft') || this.keys.has('AltRight'))) { this.idleLook = 0; return; }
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
    this.$('#g-scan').onclick = () => { if (live() && !this.life.film) this.triggerScan(); };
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
    this.$('#g-horn').onclick = () => { if (this.ride) { this.noise.horn(this.ride.car, this.ride.body.kind === 6); this.w.traffic.honk(this.ride.body.pos.x, this.ride.body.pos.z, this.ride.body.yaw); this.life.honk(); } };
    const stop = this.$('#g-stop'), hold = (on: boolean) => () => { this.brake = on; }; stop.addEventListener('pointerdown', hold(true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) stop.addEventListener(n, hold(false)); this.ui.addEventListener('contextmenu', e => e.preventDefault());
    const feel = this.$('#g-feel') as HTMLInputElement; feel.oninput = () => { this.feel = +feel.value; try { localStorage.setItem('taihe.mouse', feel.value); } catch { /* not kept */ } this.looks(); };
    this.$('#g-chart canvas').addEventListener('wheel', ev => { const e = ev as WheelEvent, b = (e.target as HTMLElement).getBoundingClientRect(); e.preventDefault(); this.map.zoom(e.clientX - b.left, e.clientY - b.top, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022)); this.showMap(true); }, { passive: false });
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
      if (a === 'net') { this.menu(false); this.net.show(true); }
      if (a === 'map') { this.menu(false); this.showMap(true); }
      if (a === 'photo') { this.setPhotoMode(true); }
      if (a === 'repair') { this.wreck?.tidy(); this.sandbox?.tidy(); this.thrills?.tidy(); this.gadgets?.clear(); this.noise.repair(); this.menu(false); this.toast('撞坏的东西都复原了', 3); }
      if (a === 'drop') { this.cancel(); this.lead(); this.menu(false); }
      if (a === 'gate') { if (this.ride) this.leaveRide(this.ride); this.cancel(); this.menu(false); this.start(); }
      if (a === 'quit') this.w.leave();
    });
  }
}
export type { Step };

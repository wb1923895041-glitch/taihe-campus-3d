import { ROOM_FILES, ahead, arrived, exists, file, later } from './core/files';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Renderer } from './core/renderer';
import { Environment } from './core/environment';
import { globalUniforms } from './core/materials';
import { setMaxAnisotropy, T } from './core/textures';
import { buildSite, buildSports } from './world/site';
import { buildCampus, footprints } from './world/campus';
import { buildTeaching, SHRUBS } from './world/teaching';
import { Probes } from './world/teachmats';
import { buildCity } from './world/city';
import { loadBrush } from './core/textures';
import { buildProps, buildGlowPools } from './world/props';
import { buildWestGate } from './world/westgate';
import { Trees, growBeside, leafSun, leafSnow } from './world/trees';
import { Country, plainUniforms } from './world/farmland';
import { LandPaint } from './world/landpaint';
import { NearPictures } from './world/neartex';
import { groundPictures } from './world/taihe';
import { pictureBlocks, rebuilt } from './world/fittings';
import { GhostTrees, campusTreePlacements, cityTreePlacements, windUniform, Season, type Placement } from './world/vegetation';
import { POIS, POI, OX, OY } from './world/layout';
import { buildSpray } from './world/fountain';
import { People } from './world/people';
import { Naiwa, SHOW as FROGS } from './world/naiwa';
import { NaiFamily, SHOW as FAMILY } from './world/naifamily';
import { Traffic } from './world/traffic';
import { populate } from './world/crowd';
import { LAKE, buildLake, reflection, shorePoints } from './world/lake';
import { type PhotoView, sharpArea } from './core/photoproject';
import { exportGLB } from './core/exportglb';
import { Sound } from './core/sound';
import { warm, begin, beginPasses } from './core/warm';
import { paintBeside, painted } from './core/pixels';
import { Roofs } from './core/roofs';
import { pieces } from './core/batch';
import { Grid, Walker } from './core/walk';
import { Levels } from './core/levels';
import { Enter } from './world/enter';
import { makePlan, type Plan } from './world/plan';
import { annexes } from './world/annex';
import { Kit } from './world/kit';
import { near } from './world/closeup';
import { still } from './core/ranges';
import { fill } from './world/pupils';
import { cores, HULLS } from './world/hulls';
import { PHONE, lighten, slim } from './core/lite';
import type { Cell } from './world/plan';
import { furnish } from './world/furn';
import { KIT } from './world/shell';
import { Play, START } from './game/play';
import type { Air } from './game/weather';
import { waterUniforms } from './core/water';
import { loadEngine, type Engine } from './game/physics';
import { Nav } from './game/nav';
import { rampAt } from './game/sandbox';
import { MISSIONS } from './game/missions';
import './game/game.css';
import './game/tools.css';
import './game/city.css';

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const app = $('#app');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, app.clientWidth / app.clientHeight, 0.5, 180000);
camera.position.set(-112, 150, 158);
const R = new Renderer(app, scene, camera);
setMaxAnisotropy(R.renderer.capabilities.getMaxAnisotropy());
/** Shadows while flying (jet, helicopter, glider): the shadowed square grows by `perMetre` metres for every metre above the ground, up to `max`
    (half its width, in metres; the shadow map has no more texels, so it gets coarser as it grows); its middle lies `ahead` of its half width in
    front, where the camera looks; it is drawn again once the target has moved `slack` of its half width. On the ground nothing changes.
    The square itself jumps, and grows in `steps`, or every shadow would be drawn on another grid in every picture. So nobody may see its rim: what is
    seen of it is a round patch within (`round` of the wanted half width) which goes along smoothly, and from `gone[0]` to `gone[1]` metres up fades out
    altogether: from there the map of the whole town and the shadows the fields draw themselves are as fine as the picture. */
const AIR_SHADOWS = { perMetre: 0.8, max: 320, ahead: 0.5, slack: 0.2, steps: [90, 125, 175, 240, 320], round: 0.76, gone: [140, 300] };
let airStep = 0;
const env = new Environment(R.renderer, scene, R.quality === 'high' ? 4096 : 2048);
// bloom only for lamps, windows and the low sun: in daylight the bright sky would veil the whole frame
env.onChange.push(() => {
  const k = THREE.MathUtils.clamp(env.night * 1.4 + Math.max(0, 1 - Math.abs(env.hour - 18) / 1.6) * 0.5, 0, 1);
  R.bloom.threshold = THREE.MathUtils.lerp(40, 1.4, k);
  R.bloom.strength = THREE.MathUtils.lerp(0.04, 0.32, k);
  R.bloom.enabled = k > 0.02; // even at 0.04 the sun disc veiled whole streets: the painted pass takes the bloomed picture for the colour of the walls
});

// the painted campus is lit by the same sun; the town-wide shadow map follows a moment after the slider rests
R.photo.sun = env.sun;
let wideDue = 0;
const fogLook = () => (waterUniforms.fogC.value as THREE.Color).copy(R.photo.light.horizon).lerp(R.photo.light.sky, 0.45);
const country = new Country(), landPaint = new LandPaint(), nearPictures = new NearPictures(); const paintLight = () => { const l = R.photo.light, p = env.painted; l.dir.copy(p.dir); leafSun.value.copy(p.dir); l.sun.copy(p.sun); l.sky.copy(p.sky); l.horizon.copy(p.horizon); l.zenith.copy(p.zenith); l.lamps = p.lamps; fogLook(); l.dim = p.dim; };
env.onChange.push(() => { paintLight(); R.photo.light.lift = R.renderer.toneMappingExposure; R.flakes.bright = THREE.MathUtils.lerp(1, 0.4, env.night); R.photo.bounce.setHour(env.hour); wideDue = performance.now() + 150; });
const bakeWide = () => { wideDue = 0; R.photo.bakeShadows(R.renderer, scene, enter ? [env.sky, enter.group] : [env.sky]); R.settle.still = 0; };

// architectural floodlights that come on after sunset (survey x, y, height, reach, strength, colour)
const accents = ([[409, 256, 5, 34, 420, 0xffc98a], [26, 337, 6, 40, 460, 0xffe2b8], [206, 303, 5, 30, 320, 0xffe0b0], [131, 311, 5, 34, 300, 0xffc27a], [299, 266, 5, 30, 300, 0xffc27a], [300, 298, 7, 44, 520, 0xffe6c4]] as number[][]).map(([sx, sy, h, d, k, c]) => {
  const l = new THREE.PointLight(c, 0, d, 1.8); l.position.set(sx - OX, h, sy - OY); l.userData.k = k; l.visible = false; scene.add(l); return l;
});

const controls = new OrbitControls(camera, R.renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 6;
controls.maxDistance = 1500;
controls.target.set(0, 0, 0);
controls.screenSpacePanning = false;
controls.zoomToCursor = true;

const world = new THREE.Group();
scene.add(world, country.group);

/* ------------------------------ walking & interiors ------------------------------ */
const walker = new Walker(camera, R.renderer.domElement);
type Mode = 'orbit' | 'walk';
let mode: Mode = 'orbit';
let campusGrid: Grid | null = null, levels: Levels | null = null, furnished = false, enter: Enter | null = null, kit: Kit | null = null, plans: Plan[] | null = null, roomsFailed = false;
/** the inside of every building on paper: known long before the rooms themselves arrive */
const housePlans = () => { if (!plans) { plans = HULLS.map(h => makePlan(h)); annexes(plans); } return plans; }, findCell: Enter['find'] = (id, kind, f = 0) => housePlans().find(p => p.hull.id === id)?.floors[f]?.find(c => c.kind === kind);
let busy = false, shutAt = -9;
const fadeEl = () => $('#fade');
const fade = (on: boolean, msg = '') => new Promise<void>(r => { $('#fade-msg').textContent = msg; fadeEl().classList.toggle('on', on); setTimeout(r, on ? 480 : 0); });
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function setMode(m: Mode) {
  mode = m; const walk = m === 'walk';
  document.body.classList.toggle('walking', walk);
  $('#walk-hud').classList.toggle('hidden', !walk); $('#crosshair').classList.toggle('hidden', !walk); $('#rooms').classList.toggle('hidden', !walk);
  $('#walk').textContent = walk ? '空中视角' : '步行游览';
  controls.enabled = !walk; camera.near = walk ? 0.06 : 0.5; camera.updateProjectionMatrix();
  env.sun.shadow.normalBias = walk ? 0.05 : 0.6;
}
walker.onLockChange = l => $('#walk-hud').classList.toggle('locked', l);

/** the ground outside (made from what stands there) and the storeys inside every building */
function ground() { laying ??= lay(); while (!campusGrid) laying.next(); return campusGrid; }
let laying: Generator<void> | null = null;
function* lay(): Generator<void> {
  const g = new Grid(-470, -470, 470, 470, 0.25); // from 0.38 up: kerbs and the 0.35 m platforms of gate and corridor are stepped onto; leaves and corner flags are gone through, trunks not
  yield* g.adding(world, 0.38, 1.9, m => m.name === 'lake', m => m.name === 'grass' || m.name === 'closeup' || m.name === 'core' || /^(leaf|bendy)_/.test((m.material as THREE.Material).name ?? '')); for (const p of pieces) g.piece(p); g.fill(LAKE); campusGrid = g;
}
function walkLevels() {
  ground();
  if (!levels) { for (const p of housePlans()) for (const c of p.floors.flat()) if (!c.solid && !KIT[c.kind]) furnish(c); levels = new Levels(campusGrid, housePlans()); }
  levels.shut = !enter;
  if (kit && !furnished) { furnished = true; for (const k of ['class', 'lab', 'office'] as const) levels.furniture(k, kit.solids(k)); }
  return levels;
}
async function startWalk(at?: Cell) {
  if (busy || mode !== 'orbit' && !at) return;
  busy = true; setTour(false); flight = null; dodge.set(0, 0, 0);
  await fade(true, levels ? '' : '正在打开各栋楼的门…'); while (at && !enter && !roomsFailed) { $('#fade-msg').textContent = `正在布置教室… ${Math.floor(arrived(...ROOM_FILES) * 100)}%`; await nextFrame(); }
  if (at && !enter) { busy = false; await fade(false); return; }
  await nextFrame();
  walkLevels();
  const t = controls.target.clone(), d = t.clone().sub(camera.position);
  setMode('walk');
  if (at) goTo(at); else walker.start(t.x, t.z, t.x + d.x, t.z + d.z, levels);
  busy = false; await fade(false);
}
function orbitFromWalker() {
  const look = walker.lookPoint(30);
  controls.target.set(look.x, 0, look.z);
  const back = new THREE.Vector3(Math.sin(walker.yaw), 0, Math.cos(walker.yaw)).multiplyScalar(90);
  camera.position.copy(controls.target).add(back).setY(70);
}
async function stopWalk() {
  if (busy || mode !== 'walk') return;
  walker.stop(); setMode('orbit'); orbitFromWalker(); controls.update();
}

/* ------------------------------ the game ------------------------------ */
let play: Play | null = null;
let warmed = false;
/** a room of every sort near a place, seen from its middle and in through its windows: where from, and what is looked at */
function looks(at: THREE.Vector3) {
  const out: [THREE.Vector3, THREE.Vector3][] = [], from = housePlans().map(p => ({ p, d: Math.hypot(p.hull.x - at.x, p.hull.z - at.z) })).sort((a, b) => a.d - b.d);
  for (const kind of ['class', 'lab', 'office'] as const) {
    const cell = from.map(({ p }) => p.floors[0]?.find(c => c.kind === kind)).find(Boolean); if (!cell) continue;
    for (const [off, way] of [[0, 1], [9, -1]]) out.push([cell.mid.clone().addScaledVector(cell.out, off * (cell.flip ? -1 : 1)).setY(cell.mid.y), cell.mid.clone().addScaledVector(cell.out, (off + way * 5) * (cell.flip ? -1 : 1))]);
  }
  return out;
}
/** Behind the black curtain every sort of room is drawn once: the first look into a classroom would otherwise halt the game while its shaders are made. */
function warmRooms() {
  if (warmed || !enter) return; warmed = true; const at = camera.position.clone(), turn = camera.quaternion.clone();
  for (const [from, to] of looks(at)) { camera.position.copy(from); camera.lookAt(to); camera.updateMatrixWorld(); enter.update(camera, 'one'); env.redrawShadows(); kit?.cull(camera); R.render(0.016); }
  camera.position.copy(at); camera.quaternion.copy(turn); camera.updateMatrixWorld();
}
/** While the campus is still being looked at from the air, what the game begins with is got ready a few milliseconds a picture: where one can walk, the ways, the houses round the
    start and those of `warmRooms`. Two seconds of black curtain less for whoever has looked about first; who does not wait for it gets it behind the curtain as before. */
let nav: Nav | null = null, ramped = false, readying: Generator<void> | null = null;
const ways = (engine: Engine | null) => { if (!nav || ramped !== !!engine) { ramped = !!engine; nav = new Nav(ground(), (x, z) => ramped && rampAt(x, z, 0.3) !== null, true); } return nav; };
function* readies(engine: Engine | null): Generator<void> {
  laying ??= lay(); while (!campusGrid) { laying.next(); yield; }
  walkLevels(); yield; const n = ways(engine); while (!n.ready(1)) yield;
  const [x, z] = levels!.nearestFree(START[0] - OX, 0, START[1] - OY, 0.3), at = new THREE.Vector3(x, 1.6, z); const seen = looks(at).map(l => l[0]); while (enter && !enter.stand(at, seen, 2)) yield;
  if (!roofs) return; opened(engine); yield; begin(R);
}
function getReady(ms: number) { const t0 = performance.now(); while (readying && performance.now() - t0 < ms) if (readying.next().done) readying = null; }
/** The physics engine, or null when it does not come in time: a line that drops must not keep anybody from playing, driving works in the simple way without it. */
const engineWithin = (ms: number) => Promise.race([loadEngine().catch(e => { console.warn('physics not available', e); return null; }), new Promise<null>(r => setTimeout(r, ms, null))]);
/** the clouds of the game's weather, a stroke of lightning, how thick the snow falls */
let roomsDue = 0;
function skyDoes({ gloom, flash, tint, snow }: Air) {
  if (gloom !== undefined) { env.clouds(gloom); paintLight(); clearTimeout(roomsDue); roomsDue = window.setTimeout(() => kit?.light(), 400); /* the rooms follow once the sky has settled */ }
  if (flash !== undefined) { const l = R.photo.light, p = env.painted; for (const [c, was, k] of [[l.sky, p.sky, 1], [l.horizon, p.horizon, 0.7], [l.zenith, p.zenith, 0.7]] as const) c.setRGB(was.r + flash * k * (tint?.r ?? 0.85), was.g + flash * k * (tint?.g ?? 0.9), was.b + flash * k * (tint?.b ?? 1)); fogLook(); }
  if (snow !== undefined) { R.flakes.much = snow; R.flakes.enabled = season === 'winter' && snow > 0; }
  R.settle.still = 0;
}
/** the game itself, made once; until `start` nothing of it is seen or heard */
const opened = (engine: Engine | null) => play ??= new Play({ camera, gl: R.renderer, dom: R.renderer.domElement, live: R.live, people, traffic: traffic!, levels: walkLevels(), grid: ground(), nav: ways(engine), roofs: roofs!, enter: { find: findCell, coming: () => enter ? null : arrived(...ROOM_FILES) }, hour: () => env.hour, setTime: h => { timeAnim = null; setTime(h); }, getSeason: () => season, season: s => { applySeason(s); env.setTime(env.hour); }, air: skyDoes, shifted: (dx, dz) => { camera.position.x += dx; camera.position.z += dz; country.shifted(camera.position); camera.position.x -= dx; camera.position.z -= dz; R.photo.round.x -= dx; R.photo.round.y -= dz; R.settle.moved(dx, dz); }, sun: env.sunDir, night: () => env.night, focus: R.focus, capture: () => { R.render(0.016); return R.renderer.domElement; }, sound: on => { if (on !== undefined) $('#sound').classList.toggle('on', sound.set(on)); return sound.on; }, leave: stopPlay, engine, scene: world, changed: () => { env.redrawShadows(); R.settle.still = 0; }, look: p => { if (p) R.setPlay(p); return R.play; }, detroit: on => { if (on !== undefined) R.setDetroit(on); return R.detroit; } });
async function startPlay() {
  if (busy || play?.on || !people.ready || !roofs) return;
  busy = true; setTour(false); flight = null; dodge.set(0, 0, 0); await fade(true, '正在进入校园…'); await nextFrame();
  const engine = play ? null : await engineWithin(2000);
  readying = null; walkLevels(); if (mode === 'walk') walker.stop(); setMode('walk');
  opened(engine);
  begin(R); if (PHONE) setTimeout(() => lighten(world), 2500); R.setBrisk(true); reflection.every = 3;
  naiwa.met = (n, all) => play!.meet(n, all); family.met = (...a) => play!.greet(...a); naiwa.laughs = () => { if (play!.on) play!.noise.giggle(); }; play.start(); play.net.begun(); warmRooms(); camera.updateMatrixWorld(); enter?.update(camera, true); if (play.noise.on && !sound.on) $('#sound').classList.toggle('on', sound.set(true)); busy = false; await fade(false);
}
function stopPlay() {
  if (!play?.on) return; const p = play.pos.clone(); play.stop(); R.setBrisk(false); reflection.every = 1; setMode('orbit'); camera.fov = 42; camera.near = 0.5; camera.updateProjectionMatrix(); controls.target.set(p.x, 0, p.z); camera.position.set(p.x + 40, 70, p.z + 80); controls.update();
}

/* the menu jumps to a room in its real building; walking there works just as well */
const roomsNav = $('#rooms'), JUMPS: [string, string, Cell['kind'], number][] = [['教室', 'wing', 'class', 1], ['实验室', 'kejiE', 'lab', 1], ['办公室', 'zonghe', 'office', 1], ['走廊', 'new1', 'corr', 2], ['楼梯间', 'new1', 'stair', 1]];
for (const [name, id, kind, f] of JUMPS) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => { const c = findCell(id, kind, f); if (c) startWalk(c); }; roomsNav.appendChild(b); }
function goTo(c: Cell) { // just inside the back door, looking across the room
  const way = c.kind === 'corr' || c.kind === 'stair', from = new THREE.Vector3(way && c.kind === 'corr' ? 1.2 : c.L - 0.9, 0, way ? (c.kind === 'corr' ? -c.D / 2 : -c.D + 0.7) : -c.D + 0.9).applyMatrix4(c.m), to = new THREE.Vector3(c.kind === 'corr' ? c.L : 0.6, 0, c.kind === 'corr' ? -c.D / 2 : -c.D * 0.45).applyMatrix4(c.m);
  walker.start(from.x, from.z, to.x, to.z, walkLevels(), c.y); camera.updateMatrixWorld(); enter?.update(camera, true);
}

let probes: Probes | null = null, probeDue = 0;
let season: Season = 'summer';
let townGreen: Placement[] = [];
let trees: Trees, ghosts: GhostTrees | null = null;
let site: ReturnType<typeof buildSite>;
let props: ReturnType<typeof buildProps>;
let spray: ReturnType<typeof buildSpray> | null = null;
const people = new People(), naiwa = new Naiwa(), family = new NaiFamily();
let traffic: Traffic | null = null;
let lake: ReturnType<typeof buildLake>;
let flagMesh: THREE.Mesh | undefined;
let setGlow: (n: number) => void = () => {};

/* ------------------------------ build ------------------------------ */
const steps: [string, () => void][] = [
  ['正在铺设校园地面…', () => { site = buildSite(world, () => season); }],
  ['正在开挖状元湖、架设拱桥与长廊…', () => { lake = buildLake(world); }],
  ['正在建造新运动场…', () => buildSports(world)],
  ['正在营造教学楼、科技楼与东大门…', () => { buildCampus(world); buildTeaching(world); for (const c of cores) world.add(c.mesh); flagMesh = world.getObjectByName('flag') as THREE.Mesh; }],
  ['正在修建西大门…', () => buildWestGate(world)],
  ['正在布置广场、喷泉与灯具…', () => { props = buildProps(world); spray = buildSpray(R.live, ...props.fountain); traffic = new Traffic(R.live, R.photo.light); }],
  ['正在勾勒县城天际线…', () => { townGreen = buildCity(world); }],
  ['正在种植垂柳、香樟与银杏…', () => {
    const O = { ox: OX, oy: OY };
    const plan = [...campusTreePlacements(footprints(), shorePoints(6.5, 2.6), O), ...cityTreePlacements(O), ...SHRUBS.map(([x, y, s]) => ({ sp: 'osmanthus' as const, x: x - OX, z: y - OY, s }))];
    site.pits(plan); trees = new Trees([...plan, ...townGreen]); country.grown = trees; ghosts = new GhostTrees(plan); ghosts.group.visible = false; trees.update(camera, true, null, true); trees.mirror = (lake.mirror as any).getReflectionCamera(camera);
    world.add(still(trees.group), ghosts.group);
  }],
  ['正在刻画近处的细节…', () => { world.add(still(near.build())); }],
  ['正在点亮灯火…', () => { setGlow = buildGlowPools(world); }],
  ['正在计算天光与阴影…', () => { applySeason(season); env.setTime(+($('#time') as HTMLInputElement).value); env.resetShadows(); }],
  ['正在映照玻璃与不锈钢…', () => { probes = new Probes(R.renderer, scene, { court: [292 - OX, 5, 303.5 - OY], plaza: [270 - OX, 6, 342 - OY] }); env.followTarget(new THREE.Vector3(300 - OX, 0, 305 - OY), 120); env.onChange.push(() => { probeDue = performance.now() + 350; }); }],
];

const AERIALS: Record<string, [number, number, number]> = { aerial_sw: [-130, 170, 190], aerial_se: [190, 170, 185], aerial_ne: [205, 170, -205], aerial_nw: [-140, 170, -205] };
/** the picture of what is seen first; the game begins at the west gate */
const opening = () => { const id = location.hash.slice(1); return exists('photo_' + id) ? id : 'aerial_sw'; };
async function build() {
  growBeside();
  ahead('trees', 'trees_2', 'light', 'light_2', 'photo_' + opening(), 'people', 'people_2', 'physics', 'photo_westgate', ...ROOM_FILES, ...[...POIS.map(p => p.id), ...Object.keys(AERIALS)].map(id => 'photo_' + id).filter(exists)); // fetched while the campus is being put together, in the order it is needed
  const fill = $('#ld-fill'), label = $('#ld-step'); await loadBrush();
  // the browser translates shaders beside the page: those of the passes from the start, those of the campus as soon as a part of it stands
  env.setTime(+($('#time') as HTMLInputElement).value); R.photo.prepare(pictureViews(), rebuilt); beginPasses(R); paintBeside();
  for (let i = 0; i < steps.length; i++) {
    label.textContent = steps[i][0];
    fill.style.width = `${(i / steps.length) * 100}%`;
    await new Promise(r => setTimeout(r, 12));
    steps[i][1](); begin(R);
  }
  await painted(); slim(scene, 1024, true); label.textContent = '正在把实景图铺到校园上…'; await new Promise(r => setTimeout(r, 30));
  const t0 = performance.now(), took = (n: string) => ((window as any).__load ??= []).push([n, Math.round(performance.now() - t0), (R.renderer.info.programs ?? []).length]);
  const web = location.protocol !== 'file:', tell = (say: (k: number) => void, ...names: string[]) => { if (!web) return () => {}; const f = () => say(arrived(...names)), t = setInterval(f, 200); f(); return () => clearInterval(t); }; // from the web things take a while: say how far they are
  const told = tell(k => { label.textContent = `正在下载花草树木… ${Math.floor(k * 100)}%`; fill.style.width = `${k * 100}%`; }, 'trees', 'trees_2'); await trees.ready; told(); took('trees'); R.photo.fallen = trees.fallen();
  roofs = new Roofs(R.renderer, scene, [trees.group, env.sky]);
  took('roofs'); label.textContent = '正在准备画面…'; await warm(R); took('scene shaders');
  label.textContent = '正在把实景图铺到校园上…'; await loadPhotos(); took('photos'); const light = loadLight(); if (!web) await light; R.photo.fade(9);
  fill.style.width = '100%';
  label.textContent = '正在准备画面…'; await warm(R); took('shaders'); probes!.update(); probeDue = 0; if (wideDue) bakeWide(); took('reflections'); await warm(R, scene, false); drawing = true; await nextFrame(); await nextFrame(); took('first picture');
  $('#loader').classList.add('done');
  document.querySelectorAll('.ui').forEach(e => e.classList.remove('hidden'));
  const first = POIS.find(p => '#' + p.id === location.hash) ?? POIS[0]; // the website links straight to a place
  if (first !== POIS[0]) { const v = first.view ?? first; camera.position.set(...v.cam); if (!first.view) camera.position.multiplyScalar(1.15); controls.target.set(...v.target); }
  flyTo(first, first === POIS[0] ? 5.5 : 2.5); took('shown'); void landPaint.load().then(() => { took('land'); if (location.protocol !== 'file:') return nearPictures.load(groundPictures()).then(() => took('ground')); }).catch(e => console.warn('the near ground did not come', e));
  // the campus can already be looked at; its people and the insides of its buildings follow
  const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
  let open: ReturnType<typeof populate> | null = null;
  await pause(400); const b = $('#play') as HTMLButtonElement, seen = tell(k => { b.textContent = k < 1 ? `正在请同学们就位… ${Math.floor(k * 100)}%` : '同学们马上就位…'; }, 'light', 'light_2', 'people', 'people_2', 'physics');
  await people.load(R.live).then(() => { slim(people.group); open = populate(people, world); return warm(R, people.group, false); }).catch(e => console.warn('people not available', e)); took('people'); await light; took('light'); await engineWithin(10_000); took('physics'); seen();
  if (people.ready) { b.disabled = false; b.textContent = '开始游戏'; if (location.hash === '#play') void startPlay(); } else b.remove();
  // the game can begin; the insides of the buildings and the rest of the pictures follow
  await pause(200); await loadRooms().catch(e => { roomsFailed = true; console.warn('rooms not available', e); }); took('rooms');
  const eb = $('#enter') as HTMLButtonElement; if (enter) eb.disabled = false; else eb.remove();
  if (FROGS && open) await naiwa.load(R.live, people, open).catch(e => console.warn('naiwa not available', e));
  if (FAMILY && open) await family.load(R.live, people, open).catch(e => console.warn('family not available', e));
  if (people.ready && !PHONE) { const engine = await engineWithin(2000); if (!play) readying = readies(engine); }
}
async function loadRooms() {
  await file(...ROOM_FILES); // all of them or none: a room without its light would stay like that
  const k = await Kit.load(R.renderer, () => {}), e = new Enter(k, housePlans()), seat = () => { if (people.ready) fill(people, e.rooms, k); };
  // the shaders of walls, floors and furniture are made beside the page before anything of it is shown
  const g = new THREE.Group(), box = new THREE.BoxGeometry(); for (const n of ['floor', 'corridorFloor', 'wall', 'corridorWall', 'ceiling', 'door', 'stair', 'frame', 'rail', 'plain', 'lamp', 'wc', 'glass'] as const) { const m = new THREE.Mesh(box, k.surface(n)); m.receiveShadow = true; g.add(m); } e.group.add(g); k.light(env); await warm(R, e.group, false); e.group.remove(g); box.dispose();
  kit = k; env.onChange.push(() => { k.light(); seat(); }); e.onRooms = seat; scene.add(e.group); enter = e; if (levels) { walkLevels(); play?.opened(); }
}
const indoors = () => { const c = enter?.here?.cell; return !!c && c.kind !== 'gallery'; };

/* ------------------------------ pictures painted onto the model ------------------------------ */
let roofs: Roofs | null = null;
async function loadLight() {
  const w = window as any;
  try {
    await file('light', 'light_2'); const q0 = performance.now();
    await R.photo.bounce.load(w.__LIGHT); const q1 = performance.now(); R.photo.bounce.setHour(env.hour); (window as any).__q = [q1 - q0, performance.now() - q1];
  } catch (e) { console.warn('traced light not available', e); }
  delete w.__LIGHT;
}
let photoLook = false;
const PHOTO_EXTRAS: Record<string, PhotoView['mask']> = { westgate: [[0.51, 0.89, 0.1, 0.085]], teaching: [[0.605, 0.69, 0.045, 0.06]], park: [[0.51, 0.47, 0.2, 0.14]] };
const pictureViews = () => {
  const views: PhotoView[] = POIS.filter(p => exists('photo_' + p.id)).map(p => ({ id: p.id, pos: orbitClamp(p.cam, p.target), target: new THREE.Vector3(...p.target), fov: p.fov ?? 42, mask: PHOTO_EXTRAS[p.id] }));
  for (const [id, cam] of Object.entries(AERIALS)) views.push({ id, pos: orbitClamp(cam, [10, 0, -10]), target: new THREE.Vector3(10, 0, -10), fov: 42 });
  return views;
};
async function loadPhotos() {
  trees.group.visible = false; ghosts!.group.visible = true; const blocks = pictureBlocks(); scene.add(blocks);
  await R.photo.load(R.renderer, scene);
  scene.remove(blocks); trees.group.visible = true; world.remove(ghosts!.group); ghosts!.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); ghosts = null;
  setPhotoLook(true);
  // the pictures arrive one after the other, those around the visitor first, and fade in
  const begun = new Set<string>(), w = window as any, one = async (id: string) => { begun.add(id); const n = 'photo_' + id; try { await later(n); await R.photo.add(R.renderer, id, w.__PHOTOS[id]); } catch (e) { console.warn('picture not available', id, e); } if (w.__PHOTOS) delete w.__PHOTOS[id]; };
  const more = async (id: string | null) => { while (id) { await one(id); id = R.photo.nearest(play?.on ? play.pos : camera.position, q => !begun.has(q)); } }; const all = Promise.all([more(opening()), more(opening() === 'westgate' ? 'plaza' : 'westgate')]).then(() => { w.__photos = begun.size; }); if (location.protocol === 'file:') await all;
}
/** The orbit controls never look up from below the target; the pictures were taken with that limit applied. */
function orbitClamp(cam: [number, number, number], target: [number, number, number]) {
  const t = new THREE.Vector3(...target), s = new THREE.Spherical().setFromVector3(new THREE.Vector3(...cam).sub(t));
  s.phi = Math.min(s.phi, controls.maxPolarAngle); return new THREE.Vector3().setFromSpherical(s).add(t);
}
function lakeTint(on: boolean) { ((lake.mirror.material as THREE.ShaderMaterial).uniforms.color.value as THREE.Color).set(on ? 0x5e5c3a : 0x2f4a30); }
function setPhotoLook(on: boolean) {
  if (!R.photo.ready) return;
  world.traverse(o => { if (o.userData.sunlit ??= o.receiveShadow) o.receiveShadow = !on; }); // the base picture under the relighting has no sun to speak of (0.0001): looking up its shadow for every pixel changed nothing
  photoLook = on; env.overcast = on; lakeTint(on); R.photo.enabled = on;
  applySeason(season);
  env.setTime(env.hour); env.resetShadows();
  $('#photo')?.classList.toggle('on', on);
}

/* ------------------------------ season ------------------------------ */
function applySeason(s: Season) {
  const p = photoLook; // the relit pictures turn their own surfaces to autumn or snow; only the leaves on the trees change here
  season = s; env.season = R.photo.season = s; plainUniforms.uAutumn.value = s === 'autumn' ? 1 : 0; plainUniforms.uSnowed.value = s === 'winter' ? 1 : 0;
  trees?.setSeason(s); leafSnow.value = s === 'winter' ? 1 : 0;
  if (site) {
    const g = T.grass(p ? 'summer' : s);
    site.lawnMat.map = g.map; site.lawnMat.needsUpdate = true;
    site.grass.visible = s !== 'winter';
    site.grass.blades.color.set(s === 'autumn' && !p ? 0xf0d27a : 0xffffff);
  }
  globalUniforms.uSnow.value = s === 'winter' && !p ? 1 : 0;
  if (spray) spray.on = s !== 'winter'; // the fountain is off in the frost
  R.flakes.enabled = s === 'winter';
  env.resetShadows(); R.settle.still = 0;
  document.querySelectorAll('#season button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.s === s));
}

/* ------------------------------ camera flights ------------------------------ */
let flight: { t: number; dur: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; lift: number; f0: number; f1: number } | null = null;
let current: POI = POIS[0];

function flyTo(poi: POI, dur = 3.2) {
  current = poi; dodge.set(0, 0, 0);
  const v = poi.view ?? poi, p1 = orbitClamp(v.cam, v.target), t1 = new THREE.Vector3(...v.target);
  const d = camera.position.distanceTo(p1);
  flight = { t: 0, dur: dur * THREE.MathUtils.clamp(d / 250, 0.7, 1.4), p0: camera.position.clone(), p1, t0: controls.target.clone(), t1, lift: Math.min(90, d * 0.25), f0: camera.fov, f1: v.fov ?? 42 };
  document.querySelectorAll('#spots button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.id === poi.id));
  showCard(poi);
}
const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const aimed = new THREE.Vector3(); let spanned = 0, cover = 0;
function updateFlight(dt: number) {
  if (!flight) return;
  flight.t += dt / flight.dur;
  const k = ease(Math.min(1, flight.t));
  camera.position.lerpVectors(flight.p0, flight.p1, k);
  camera.position.y += Math.sin(Math.PI * k) * flight.lift;
  controls.target.lerpVectors(flight.t0, flight.t1, k);
  camera.fov = THREE.MathUtils.lerp(flight.f0, flight.f1, k); camera.updateProjectionMatrix();
  if (flight.t >= 1) flight = null;
}

function showCard(p: POI) {
  $('#card-sub').textContent = p.sub ?? '';
  $('#card-title').textContent = p.name;
  $('#card-desc').textContent = p.desc;
}

/* ------------------------------ tour ------------------------------ */
let touring = false, tourTimer = 0, tourIdx = 0;
function setTour(on: boolean) {
  touring = on;
  document.body.classList.toggle('touring', on);
  $('#tour').textContent = on ? '■ 停止漫游' : '▶ 自动漫游';
  $('#tour').classList.toggle('on', on);
  if (on) { tourIdx = Math.max(0, POIS.indexOf(current)); tourTimer = 0; }
}

/* ------------------------------ UI ------------------------------ */
const spots = $('#spots');
for (const p of POIS) {
  const b = document.createElement('button');
  b.textContent = p.name; b.dataset.id = p.id;
  b.onclick = () => { setTour(false); flyTo(p); };
  spots.appendChild(b);
}
const timeInput = $('#time') as HTMLInputElement;
const fmt = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60).toString().padStart(2, '0')}:${(m % 60).toString().padStart(2, '0')}`; };
let timeAnim: { from: number; to: number; t: number } | null = null;
timeInput.oninput = () => { timeAnim = null; setTime(+timeInput.value); };
function setTime(h: number) {
  timeInput.value = String(h);
  $('#time-out').textContent = fmt(h);
  env.setTime(h);
  document.querySelectorAll('#time-presets button').forEach(b => b.classList.toggle('on', Math.abs(+(b as HTMLElement).dataset.t! - h) < 0.3));
}
document.querySelectorAll<HTMLElement>('#time-presets button').forEach(b => b.onclick = () => { timeAnim = { from: +timeInput.value, to: +b.dataset.t!, t: 0 }; });
document.querySelectorAll<HTMLElement>('#season button').forEach(b => b.onclick = () => { applySeason(b.dataset.s as Season); env.setTime(env.hour); });
$('#photo').onclick = () => setPhotoLook(!photoLook);
$('#tour').onclick = () => setTour(!touring);
$('#play').onclick = () => void startPlay();
$('#walk').onclick = () => (mode === 'walk' ? stopWalk() : startWalk());
$('#enter').onclick = () => { const c = findCell('wing', 'class', 1); if (c) startWalk(c); };
$('#walk-exit').onclick = () => stopWalk();
R.renderer.domElement.addEventListener('webglcontextrestored', () => { if (PHONE) location.reload(); else enter?.afresh(); }); // shapes and pictures are no longer kept twice there (lite.ts)
if (PHONE) $('#walk-lock').textContent = '左半边按住走路，右半边滑动转头';
const sound = new Sound(); let walked = 0; const lastStep = new THREE.Vector3(), spring = new THREE.Vector3(206 - OX, 1, 303 - OY);
$('#sound').onclick = () => $('#sound').classList.toggle('on', sound.toggle());
let showLabels = true;
$('#labels').onclick = () => { showLabels = !showLabels; $('#labels').classList.toggle('on', showLabels); };
const qBtn = $('#quality');
const qLabel = () => { qBtn.textContent = R.quality === 'high' ? '画质：极致' : '画质：流畅'; };
qLabel();
qBtn.onclick = () => { R.quality = R.quality === 'high' ? 'medium' : 'high'; R.applyQuality(); qLabel(); };
const fsBtn = $('#fs');
if (!document.documentElement.requestFullscreen) fsBtn.remove();
else {
  fsBtn.onclick = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  document.addEventListener('fullscreenchange', () => fsBtn.classList.toggle('on', !!document.fullscreenElement));
}
$('#shot').onclick = () => {
  R.render(0);
  const a = document.createElement('a');
  a.download = `太和中学-${fmt(env.hour).replace(':', '')}.png`;
  a.href = R.renderer.domElement.toDataURL('image/png');
  a.click();
};
// manual interaction cancels tour/flight
R.renderer.domElement.addEventListener('pointerdown', () => { flight = null; if (touring) setTour(false); idle = 0; });
R.renderer.domElement.addEventListener('wheel', () => { flight = null; idle = 0; }, { passive: true });

/* floating labels */
const tagsEl = $('#tags');
const tags = POIS.filter(p => p.label).map(p => {
  const el = document.createElement('div');
  el.className = 'tag'; el.textContent = p.name;
  el.onclick = () => { setTour(false); flyTo(p); };
  tagsEl.appendChild(el);
  return { p, el, v: new THREE.Vector3(...p.label!) };
});
const _v = new THREE.Vector3();
function updateTags() {
  const w = innerWidth, h = innerHeight;
  for (const t of tags) {
    _v.copy(t.v).project(camera);
    const dist = camera.position.distanceTo(t.v);
    // names belong to the aerial view; down among the buildings they would float through walls
    const px = (_v.x * 0.5 + 0.5) * w, py = (-_v.y * 0.5 + 0.5) * h;
    const underUi = py < 90 || (px > w - 340 && py < 290) || (px < 430 && py > h - 330) || py > h - 90;
    const visible = mode === 'orbit' && showLabels && camera.position.y > 60 && !underUi && _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1 && dist < 900 && dist > 20 && t.p !== current;
    t.el.style.opacity = visible ? String(THREE.MathUtils.clamp((900 - dist) / 200, 0, 1)) : '0';
    t.el.style.pointerEvents = visible ? 'auto' : 'none';
    if (visible) t.el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * w}px, ${(-_v.y * 0.5 + 0.5) * h - 18}px) translate(-50%, -100%)`;
  }
}
for (const t of tags) { t.el.style.left = '0'; t.el.style.top = '0'; }

addEventListener('resize', () => R.resize(app.clientWidth, app.clientHeight));
addEventListener('keydown', e => {
  if (mode !== 'orbit') return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'BUTTON' && e.key === ' ')) return;
  if (e.key === ' ') { setTour(!touring); e.preventDefault(); }
  const n = parseInt(e.key); if (n >= 1 && n <= POIS.length) { setTour(false); flyTo(POIS[n - 1]); }
});

/* ------------------------------ loop ------------------------------ */
let held = 0; // the time people move by
const homes = POIS.map(p => { const v = p.view ?? p; return orbitClamp(v.cam, v.target); }); // chosen viewpoints stay as they are
const dodge = new THREE.Vector3(); // how far the camera currently stands aside for a building
const clock = new THREE.Clock();
let idle = 0, drawing = false; // nothing is drawn behind the loading screen
/* On fast screens (120, 144, 165 Hz) every second or third refresh is drawn: 55 to 72 pictures a second look just as smooth and leave the graphics card cool. */
let drawnAt = 0, shownAt = 0;
const beat = { last: 0, gaps: [] as number[], skip: 1, n: 0 };
function due(now: number) {
  if (beat.last) { beat.gaps.push(now - beat.last); if (beat.gaps.length >= 90) { const q = beat.gaps.sort((a, b) => a - b)[9]; beat.skip = Math.max(1, Math.floor(1000 / Math.max(q, 2) / 54)); beat.gaps = []; } }
  beat.last = now; return ++beat.n % beat.skip === 0;
}
function frame(now = 0) {
  requestAnimationFrame(frame); if (!due(now)) return;
  // the time of the screen's refresh, not of this call: called a little late or early, everything would move in uneven steps
  const real = clock.getDelta(), dt = Math.min(shownAt && now > shownAt ? (now - shownAt) / 1000 : real, 0.1); shownAt = now;
  const t = clock.elapsedTime;
  globalUniforms.uTime.value = t;
  windUniform.value = t;
  idle += dt;

  if (timeAnim) {
    timeAnim.t = Math.min(1, timeAnim.t + dt / 2.2);
    setTime(THREE.MathUtils.lerp(timeAnim.from, timeAnim.to, ease(timeAnim.t)));
    if (timeAnim.t >= 1) timeAnim = null;
  }
  if (touring) {
    tourTimer += dt;
    if (!flight && tourTimer > 10) { tourTimer = 0; tourIdx = (tourIdx + 1) % POIS.length; flyTo(POIS[tourIdx]); }
  }
  updateFlight(dt);
  if (play?.on) play.update(dt, t); else { walker.update(dt); if (levels?.knocked) { levels.knocked = false; shutAt = t; } const say = levels?.shut && t - shutAt < 2 ? `教室还在布置（${Math.floor(arrived(...ROOM_FILES) * 100)}%），稍等一下再进` : ''; if ($('#walk-wait').textContent !== say) $('#walk-wait').textContent = say; }
  play?.net.update(dt);
  // slow cinematic drift when idle or touring
  if (mode === 'orbit' && !flight && (touring || idle > 25)) {
    const off = camera.position.clone().sub(controls.target);
    off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, dt * (current.id === 'overview' ? 0.035 : 0.02));
    camera.position.copy(controls.target).add(off);
  }
  sharpArea.at.value.set(0, 0, 1e9, 1);
  if (mode === 'orbit') {
    camera.position.sub(dodge); // the controls keep working from where the visitor put the camera
    controls.update();
    const want = camera.position.clone();
    if (roofs && !flight && !homes.some(h => h.distanceToSquared(want) < 4)) roofs.free(camera.position, controls.target);
    dodge.lerp(camera.position.sub(want), 1 - Math.exp(-dt * 7)); if (dodge.lengthSq() < 1e-6) dodge.set(0, 0, 0);
    camera.position.copy(want).add(dodge); if (dodge.lengthSq()) camera.lookAt(controls.target);
    // shadows follow the view for crisp detail close up
    const span = Math.ceil((camera.position.distanceTo(controls.target) * 0.9 + 40) / 12) * 12;
    // (while the view is under way the map stays as long as it covers what is seen: drawing the whole campus into it again for every step was the heaviest part of a flight; at rest it is exact)
    const under = !!flight || controls.target.distanceToSquared(aimed) > 1e-6 || span !== spanned; aimed.copy(controls.target); spanned = span;
    if (!under) env.followTarget(controls.target, cover = span); else { if (span > cover || span < cover * 0.6) cover = Math.ceil(span * 1.2 / 12) * 12; env.followTarget(controls.target, cover, Math.min(cover, 320) * 0.12); }
  } else {
    // in the air the shadows reach further, so the ground below is not bare: see AIR_SHADOWS
    const up = play?.on ? play.airHeight() : 0, span = up > 0 ? Math.min(AIR_SHADOWS.max, 90 + up * AIR_SHADOWS.perMetre) : 90;
    if (up > 0) {
      const A = AIR_SHADOWS, mid = play!.ahead(span * A.ahead); while (A.steps[airStep] < span) airStep++; while (airStep && span < A.steps[airStep - 1] * 0.85) airStep--;
      env.followTarget(mid, A.steps[airStep], span * A.slack); sharpArea.at.value.set(mid.x, mid.z, span * A.round + 60 * (1 - THREE.MathUtils.smoothstep(up, 0, 25)), 1 - THREE.MathUtils.smoothstep(up, A.gone[0], A.gone[1]));
    }
    else env.followTarget(play?.on ? play.ahead(enter?.here?.cell ? 4 : 8) : walker.lookPoint(enter?.here?.cell ? 6 : 8), 90, enter?.here?.cell ? 6 : 18);
  }

  if (readying && mode === 'orbit' && !flight && !timeAnim && !busy) getReady(4);
  if (enter && !flight) { enter.update(camera); if (enter.changed || enter.refit) { if (PHONE) slim(enter.group); if (enter.changed) env.redrawShadows(); /* other furniture: kit.cull() sees to it */ enter.changed = enter.refit = false; R.settle.still = 0; } }
  const frozen = !!play?.photoMode; R.live.hold = R.flakes.hold = frozen;
  if (!frozen) held = t;
  const simDt = frozen ? 0 : dt * (play?.on ? play.timeScale : 1);
  if (props && !frozen) {
    const wn = (props.water.material as THREE.MeshPhysicalMaterial).normalMap!;
    wn.offset.x += simDt * 0.02; wn.offset.y += simDt * 0.013;
  }
  if (lake && !frozen) { const ln = (lake.water.material as THREE.MeshPhysicalMaterial).normalMap!; ln.offset.x += simDt * 0.004; ln.offset.y += simDt * 0.0027; }
  if (flagMesh && !frozen) {
    const pos = flagMesh.geometry.attributes.position as THREE.BufferAttribute, b0 = flagMesh.userData.base as Float32Array;
    for (let i = 0; i < pos.count; i++) { const x = b0[i * 3]; pos.setZ(i, Math.sin(x * 1.3 - t * 3.2) * 0.12 * x + Math.sin(x * 2.7 - t * 4.1) * 0.04 * x); }
    pos.needsUpdate = true; flagMesh.geometry.computeVertexNormals();
  }
  for (const l of accents) l.visible = drawing && !photoLook, l.intensity = l.userData.k * Math.pow(globalUniforms.uNight.value, 1.6);
  setGlow(photoLook ? 0 : env.night * 0.9 + Math.max(0, globalUniforms.uNight.value - env.night) * 0.4);
  updateTags();
  if (trees) trees.update(camera, !R.plain, drawing ? env.sun : null);
  if (drawing) near.update(camera.position, mode === 'walk');
  if (drawing) { landPaint.update(R.renderer, camera.position); if (landPaint.changed) { landPaint.changed = false; R.settle.still = 0; } nearPictures.update(R.renderer); if (nearPictures.changed) { nearPictures.changed = false; R.settle.still = 0; } country.update(camera.position); if (country.changed) { country.changed = false; R.settle.still = 0; } const c = env.sun.shadow.camera as THREE.OrthographicCamera, at = env.sun.target.position; plainUniforms.uShadeBox.value.set(at.x, 0, at.z, c.right); } env.follow(camera.position);
  if (site) site.grass.update(camera.position), props?.hedge.update(camera.position);
  { // time stands still in photo mode, but whoever comes into view as the camera flies about is still shown
    people.update(simDt, held, camera); const guest = play?.on ? play.pos : mode === 'walk' ? camera.position : null; naiwa.update(simDt, camera, guest); family.update(simDt, camera, guest);
    traffic?.update(simDt, camera, env.night, guest, play?.ride ?? null);
  }
  if (mode === 'walk' && !frozen) { const d = Math.hypot(camera.position.x - lastStep.x, camera.position.z - lastStep.z); if (d < 1) walked += d; lastStep.copy(camera.position); }
  sound.update(dt, camera, { fountain: spring, hour: env.hour, season, inside: indoors(), walked: play?.on ? play.walked : walked, floor: enter?.here?.cell ? 'tile' : 'stone', rain: play?.on ? play.weather.falls : 0 });
  if (drawing) kit?.cull(camera); // before the reflections: they draw a shadow map that is due, and it needs the furniture of every room
  // reflections catch up once the light has settled
  if (drawing && probes && probeDue && performance.now() > probeDue) { probeDue = 0; probes.update(); }
  if (drawing && wideDue && photoLook && performance.now() > wideDue) bakeWide();
  if (timeAnim) R.settle.still = 0;
  if (!drawing) return; if (R.photo.fade(dt)) R.settle.still = 0; const was = R.photo.room.inside; R.photo.look(indoors() || !!enter?.under(camera.position), dt); if (Math.abs(was - R.photo.room.inside) > 0.002) R.settle.still = 0;
  if (enter) R.pace(performance.now() - drawnAt); drawnAt = performance.now();
  R.render(dt);
}

build().catch(err => {
  console.error(err);
  $('#ld-step').textContent = '加载失败：' + (err?.message ?? err);
});
frame();
setTime(+timeInput.value);

// debugging / scripted screenshots
if (import.meta.env.DEV) (window as any).__bake = async (n?: number) => { const h0 = env.hour; const r = await (await import('./dev/bakelight')).bakeLight(R.renderer, scene, h => { env.setTime(h); return env.sunDir.clone(); }, n); env.setTime(h0); return r; };
if (import.meta.env.DEV) (window as any).__bakeRoom = async (n?: number) => { const h0 = env.hour, sun = [6, 8, 10, 12, 14, 16, 18].map(h => { env.setTime(h); return env.sunDir.clone(); }); env.setTime(h0); return (await import('./dev/bakeroom')).bakeRoom(R.renderer, kit!.group, h => sun[(h - 6) / 2], n); };
(window as any).__taihe = { camera, controls, env, R, scene, exportGLB: (n?: string) => exportGLB(scene, n), flyTo: (id: string, d = 0.01) => flyTo(POIS.find(p => p.id === id)!, d),
  shot: (id: string, cam?: [number, number, number], tgt?: [number, number, number], free = false) => { const poi = POIS.find(p => p.id === id) ?? POIS[0]; flight = null as any; dodge.set(0, 0, 0); current = poi; showCard(poi); camera.position.set(...(cam ?? poi.cam)); controls.target.set(...(tgt ?? poi.target)); controls.update(); if (free) { roofs?.free(camera.position, controls.target); camera.lookAt(controls.target); } camera.updateMatrixWorld(); env.followTarget(controls.target, camera.position.distanceTo(controls.target) * 0.9 + 40); site.grass.update(camera.position), props?.hedge.update(camera.position); people.update(0.016, clock.elapsedTime, camera); if (wideDue && photoLook) bakeWide(); for (let i = 0; i < 26; i++) R.render(1 / 60); return fetch('/__shot?name=' + id, { method: 'POST', body: R.renderer.domElement.toDataURL('image/jpeg', 0.9) }).then(r => r.text()); },
  get roofs() { return roofs; }, get traffic() { return traffic; }, get enter() { return enter; }, people, naiwa, family, sound, get play() { return play; }, MISSIONS, startPlay, setTime, applySeason, setPhotoLook, POIS, walker, world, HULLS, get levels() { return walkLevels(); }, get campusGrid() { return ground(); }, startWalk, goTo, get mode() { return mode; } };

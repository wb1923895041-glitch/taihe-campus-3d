import { wx, wz } from './layout';

/* Where the ring road and the airfield of the game lie, a kilometre and more outside the campus. They are made up: there is nothing like it in 太和. */
export const WORLD_LIMIT = 65400; // how far from the middle one can walk, drive, land and take the helicopter: past the jet's furthest (jet.ts, ROUND.past), short of 65536 where places get too rough for the graphics card

/** The world has no edge: like a globe it comes round to itself. Whoever flies this far in a straight line, metres, is back where they were.
    A whole number of the pattern's cells in plain.ts (85 rows of 1500, 75 columns of 1700), and half of it below 65536: past that the
    graphics card knows a place only to the nearest 8 mm, and whoever stands on the ground sees it (stripes on the soil, a face through the hair). */
export const WORLD_SPAN = 127500;
/** how high the jet may climb, metres */
export const FLY_CEILING = 12000;
/** the short way round from one place to another, along x or z */
export const shortWay = (d: number) => d - WORLD_SPAN * Math.round(d / WORLD_SPAN);

export const AIRBASE = {
  runwayX: -1050,
  runwayZMin: -950,
  runwayZMax: 650,
  runwayW: 46,
  /** South threshold facing North (yaw = Math.PI -> -Z direction down 1,600m runway) */
  jetSpawn: { x: -1050, z: 540, yaw: Math.PI },
  /** Apron beside hangars for quick teleport */
  apron: { x: -1004, z: 300 },
  /** Solid structures (world x0, z0, x1, z1, height) */
  buildings: [
    { x0: -985, z0: 195, x1: -935, z1: 245, h: 15, name: '1号战机机库' },
    { x0: -985, z0: 355, x1: -935, z1: 405, h: 15, name: '2号战机机库' },
    { x0: -974, z0: 46, x1: -946, z1: 74, h: 36, name: '太和空管塔台' },
  ],
};

/** What stands at a point of an airfield building: in a hangar the floor inside and under the open door is 0.15 m, its walls and the
    door leaves stand full height, and its roof (from roofFrom up) covers all of it. Its door faces west (towards the runway). */
export function airbaseAt(x: number, z: number): { floor: number; roofFrom?: number; top: number } | null {
  for (const b of AIRBASE.buildings) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    if (!b.name.includes('机库')) return { floor: b.h, top: b.h };
    const lx = x - (b.x0 + b.x1) / 2, lz = z - (b.z0 + b.z1) / 2;
    const wall = Math.abs(lz) > HANGAR.side || lx > HANGAR.back || (lx < HANGAR.front && Math.abs(lz) > HANGAR.door);
    return wall ? { floor: b.h, top: b.h } : { floor: HANGAR.floor, roofFrom: HANGAR.roofFrom, top: b.h };
  }
  return null;
}
/** the hangar as built in world_ext.ts, from its middle: walls at the sides and back, door leaves either side of a 20.8 m opening */
export const HANGAR = { side: 22.7, back: 23.7, front: -24.2, door: 10.4, floor: 0.15, roofFrom: 9.2 };

export const RING_BOUNDS = { west: -1380, east: 1220, north: -1250, south: 1150, width: 28, cornerR: 260 };
/** how far a point lies outside the town (the ring road with some room), in metres; less than 0 inside. Beyond it lie the fields (farmland.ts) */
export const pastTown = (x: number, z: number) => { const ox = Math.abs(x + 80) - 1110, oz = Math.abs(z + 50) - 1010; return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0) - 300; };

/** Generate smooth filleted rounded-rectangle loop points (R = 260m sweeping corners) */
function buildRingLoopPoints(): [number, number][] {
  const { west: x0, east: x1, north: z0, south: z1, cornerR: R } = RING_BOUNDS;
  const pts: [number, number][] = [];
  const addArc = (cx: number, cz: number, a0: number, a1: number, steps = 12) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * (i / steps);
      pts.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]);
    }
  };
  // Clockwise loop: NW -> NE -> SE -> SW -> close back to NW
  addArc(x0 + R, z0 + R, Math.PI, Math.PI * 1.5);         // NW corner (west -> north)
  addArc(x1 - R, z0 + R, -Math.PI * 0.5, 0);               // NE corner (north -> east)
  addArc(x1 - R, z1 - R, 0, Math.PI * 0.5);                // SE corner (east -> south)
  addArc(x0 + R, z1 - R, Math.PI * 0.5, Math.PI);          // SW corner (south -> west)
  pts.push(pts[0]);                                         // close loop smoothly
  return pts;
}

const RING_LOOP_PTS = buildRingLoopPoints();

/** Road polylines (world x, z) rendered on both 3D world and radar/full map */
export const HIGHWAY_SEGMENTS: { pts: [number, number][]; w: number; closed?: boolean }[] = [
  // Grand Ring Loop with sweeping 260m corners
  { pts: RING_LOOP_PTS, w: RING_BOUNDS.width, closed: true },
  // West Connector (extends sy=300 road past Airbase to West Ring)
  { pts: [[wx(-460), wz(300)], [RING_BOUNDS.west, wz(300)]], w: 18 },
  // North Connector (extends 国泰路 x=wx(14)=-201 north to North Ring)
  { pts: [[wx(14), wz(-440)], [wx(14), RING_BOUNDS.north]], w: 22 },
  // South Connector (extends 国泰路 south to South Ring)
  { pts: [[wx(14), wz(900)], [wx(14), RING_BOUNDS.south]], w: 22 },
  // East Connector (extends sy=200 east road to East Ring)
  { pts: [[wx(760), wz(200)], [RING_BOUNDS.east, wz(200)]], w: 18 },
  // Airbase Taxiway Connector (links West Connector smoothly onto Runway apron)
  { pts: [[AIRBASE.runwayX + 23, wz(300)], [AIRBASE.runwayX + 54, wz(300)], [AIRBASE.runwayX + 54, 540], [AIRBASE.runwayX + 20, 540]], w: 16 },
];

export type HighwayBoost = { x: number; z: number; yaw: number; w: number; l: number; boost: number; name: string };
export const HIGHWAY_BOOSTS: HighwayBoost[] = [
  { x: RING_BOUNDS.west, z: 320, yaw: Math.PI, w: 10, l: 16, boost: 56, name: '西环高速极速带' },
  { x: RING_BOUNDS.west, z: -560, yaw: Math.PI, w: 10, l: 16, boost: 60, name: '西环超跑冲刺带' },
  { x: -120, z: RING_BOUNDS.north, yaw: Math.PI / 2, w: 10, l: 16, boost: 62, name: '北环天际极速带' },
  { x: 640, z: RING_BOUNDS.north, yaw: Math.PI / 2, w: 10, l: 16, boost: 64, name: '北环超音速加速带' },
  { x: RING_BOUNDS.east, z: -380, yaw: 0, w: 10, l: 16, boost: 62, name: '东环高速超跑带' },
  { x: RING_BOUNDS.east, z: 540, yaw: 0, w: 10, l: 16, boost: 60, name: '东环南行极速带' },
  { x: 320, z: RING_BOUNDS.south, yaw: -Math.PI / 2, w: 10, l: 16, boost: 62, name: '南环直线极速带' },
  { x: -740, z: RING_BOUNDS.south, yaw: -Math.PI / 2, w: 10, l: 16, boost: 64, name: '南环冲线加速带' },
];

export const HIGHWAY_RAMPS: { x: number; z: number; yaw: number; w: number; h: number; l: number; name: string }[] = [
  { x: RING_BOUNDS.west - 4, z: -180, yaw: Math.PI, w: 7.5, h: 4.8, l: 18, name: '西环高速大飞坡' },
  { x: 260, z: RING_BOUNDS.north - 4, yaw: Math.PI / 2, w: 7.5, h: 5.2, l: 20, name: '北环超跑飞天坡' },
  { x: RING_BOUNDS.east + 4, z: 120, yaw: 0, w: 7.5, h: 4.8, l: 18, name: '东环天际大跳台' },
  { x: -260, z: RING_BOUNDS.south + 4, yaw: -Math.PI / 2, w: 7.5, h: 5.2, l: 20, name: '南环极速飞跃坡' },
];

export const WORLD_EXPANSION_SPOTS = {
  airbase: { x: AIRBASE.runwayX + 18, z: AIRBASE.jetSpawn.z - 8, name: '🛫 太和航空基地 · 1.6km 战机跑道' },
  ringWest: { x: RING_BOUNDS.west, z: 560, name: '🛣️ 太和环城超跑高速（西环直线）' },
  ringNorth: { x: -200, z: RING_BOUNDS.north, name: '🏎️ 太和环城超跑高速（北环极速段）' },
};

/** The rails of the ring road, metres from its middle. */
export const RAIL = RING_BOUNDS.width / 2 + 1.55;
/** a road from the town, or the way to the airfield, meets the ring road here */
/** where real streets of the town cross the ring road (read off the map data): the middle, and how wide the rail stands open to either side. Along the north and
    south sides by x, along the east and west sides by z */
const CROSSINGS: [side: 'n' | 's' | 'e' | 'w', at: number, half: number][] = [['s', 46, 13], ['s', 505, 26], ['s', 779, 12], ['s', -322, 17], ['s', -815, 20], ['s', -1169, 12], ['e', 411, 20], ['e', 181, 13], ['e', -143, 20], ['e', -902, 20], ['e', 746, 20], ['n', 584, 21], ['n', 782, 20], ['n', -144, 19], ['n', -718, 19], ['n', -1014, 13], ['w', -168, 30], ['w', 484, 19], ['w', -1043, 16]];
const crossing = (x: number, z: number) => { const { west, east, north, south } = RING_BOUNDS, t = 24; return CROSSINGS.some(([s, at, half]) => s === 'n' || s === 's' ? Math.abs(z - (s === 'n' ? north : south)) < t && Math.abs(x - at) < half : Math.abs(x - (s === 'e' ? east : west)) < t && Math.abs(z - at) < half); };
export function junction(x: number, z: number) { return crossing(x, z) || HIGHWAY_SEGMENTS.some(({ pts: [[ax, az], [bx, bz]], w, closed }) => { if (closed) return false; const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), t = ((x - ax) * dx + (z - az) * dz) / l; return t > 0 && t < l + 20 && Math.abs((x - ax) * dz - (z - az) * dx) / l < w / 2 + 7; }); }
/** where its rails stand in the way */
export function railAt(x: number, z: number) {
  const { west, east, north, south, cornerR: r } = RING_BOUNDS, u = Math.abs(x - (west + east) / 2) - (east - west) / 2 + r, v = Math.abs(z - (north + south) / 2) - (south - north) / 2 + r;
  const d = Math.min(Math.max(u, v), 0) + Math.hypot(Math.max(u, 0), Math.max(v, 0)) - r; return Math.abs(Math.abs(d) - RAIL) < 0.2 && !junction(x, z);
}
/** Would something that big stand on a road out there, or on the airfield and the way in to it? */
export function inTheWay(x: number, z: number, room = 45) {
  if (x > AIRBASE.runwayX - 90 - room && x < -900 + room && z > AIRBASE.runwayZMin - 220 - room && z < AIRBASE.runwayZMax + 220 + room) return true;
  return HIGHWAY_SEGMENTS.some(({ pts, w }) => pts.some(([ax, az], i) => { const e = pts[i + 1]; if (!e) return false; const dx = e[0] - ax, dz = e[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(ax + dx * t - x, az + dz * t - z) < w / 2 + room; }));
}

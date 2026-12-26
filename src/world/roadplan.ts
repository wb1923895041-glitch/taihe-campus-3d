import { wx, wz } from './layout';

/* Where the ring road and the airfield of the game lie, a kilometre and more outside the campus. They are made up: there is nothing like it in 太和. */
export const WORLD_LIMIT = 2200;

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

export const RING_BOUNDS = { west: -1380, east: 1220, north: -1250, south: 1150, width: 28 };

/** Road polylines (world x, z) rendered on both 3D world and radar/full map */
export const HIGHWAY_SEGMENTS: { pts: [number, number][]; w: number }[] = [
  // Grand Ring Loop (closed)
  {
    pts: [
      [RING_BOUNDS.west, RING_BOUNDS.north],
      [RING_BOUNDS.east, RING_BOUNDS.north],
      [RING_BOUNDS.east, RING_BOUNDS.south],
      [RING_BOUNDS.west, RING_BOUNDS.south],
      [RING_BOUNDS.west, RING_BOUNDS.north],
    ],
    w: RING_BOUNDS.width,
  },
  // West Connector (extends sy=300 road past Airbase to West Ring)
  { pts: [[wx(-460), wz(300)], [RING_BOUNDS.west, wz(300)]], w: 18 },
  // North Connector (extends 国泰路 x=wx(14)=-201 north to North Ring)
  { pts: [[wx(14), wz(-440)], [wx(14), RING_BOUNDS.north]], w: 22 },
  // South Connector (extends 国泰路 south to South Ring)
  { pts: [[wx(14), wz(900)], [wx(14), RING_BOUNDS.south]], w: 22 },
  // East Connector (extends sy=200 east road to East Ring)
  { pts: [[wx(760), wz(200)], [RING_BOUNDS.east, wz(200)]], w: 18 },
  // Airbase Taxiway Connector (links West Connector directly onto Runway apron)
  { pts: [[AIRBASE.runwayX + 22, wz(300)], [AIRBASE.runwayX + 55, wz(300)], [AIRBASE.runwayX + 55, 540], [AIRBASE.runwayX + 20, 540]], w: 16 },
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

/** Would something that big stand on a road out there, or on the airfield and the way in to it? */
export function inTheWay(x: number, z: number, room = 45) {
  if (x > AIRBASE.runwayX - 90 - room && x < -900 + room && z > AIRBASE.runwayZMin - 220 - room && z < AIRBASE.runwayZMax + 220 + room) return true;
  return HIGHWAY_SEGMENTS.some(({ pts, w }) => pts.some(([ax, az], i) => { const e = pts[i + 1]; if (!e) return false; const dx = e[0] - ax, dz = e[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(ax + dx * t - x, az + dz * t - z) < w / 2 + room; }));
}

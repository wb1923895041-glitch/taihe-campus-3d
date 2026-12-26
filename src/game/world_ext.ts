import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { T } from '../core/textures';
import { wx, wz } from '../world/layout';
import type { Physics } from './physics';

/* Project GTA Expansion — Museum-Grade Edition:
   - 9.6 km Taihe Grand Ring Super-Highway with smooth R=260m sweeping corners, seamless ribbon geometry,
     real scanned asphalt & concrete PBR textures, W-beam steel guardrails, curved double-arm LED streetlamps,
     and authentic Chinese green expressway overhead truss gantries
   - 1.6 km Taihe Airbase Runway (Runway 36/18) with rubber touchdown skid marks, painted "36"/"18" numerals,
     aiming blocks, 4-light PAPI boxes, ALSF-2 approach light bars, corrugated ribbed hangars with half-open
     blast doors & warm lit bays, sculpted 36m ATC tower with panoramic cab & animated windsock
   - 8 Highway Hyper-Boost Strips & 4 steel-trussed Highway Mega Stunt Ramps */

const BLEND = { transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const VERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const IVERT = /* glsl */ `varying vec3 vN, vW, vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; mat4 M = modelMatrix * instanceMatrix; vN = mat3(M) * normal; vec4 w = M * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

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

export const RING_BOUNDS = { west: -1380, east: 1220, north: -1250, south: 1150, width: 28, cornerR: 260 };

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

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

/** Build a seamless mitered horizontal ribbon along a polyline with arc-length UVs (zero corner Z-fighting!) */
function buildRibbonGeo(
  pts: [number, number][],
  leftOff: number,
  rightOff: number,
  y: number,
  uvTileU = 4,
  uvTileV = 4,
  closed = false,
): THREE.BufferGeometry {
  const n = pts.length;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let dist = 0;
  const uSpan = (rightOff - leftOff) / uvTileU;

  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    if (i > 0) dist += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);

    // Compute smooth miter normal perpendicular to road tangent
    let t0x = 0, t0z = 0, t1x = 0, t1z = 0;
    if (i > 0) {
      const dx = x - pts[i - 1][0], dz = z - pts[i - 1][1], l = Math.hypot(dx, dz) || 1;
      t0x = dx / l; t0z = dz / l;
    } else if (closed && n > 2) {
      const dx = x - pts[n - 2][0], dz = z - pts[n - 2][1], l = Math.hypot(dx, dz) || 1;
      t0x = dx / l; t0z = dz / l;
    }
    if (i < n - 1) {
      const dx = pts[i + 1][0] - x, dz = pts[i + 1][1] - z, l = Math.hypot(dx, dz) || 1;
      t1x = dx / l; t1z = dz / l;
    } else if (closed && n > 2) {
      const dx = pts[1][0] - x, dz = pts[1][1] - z, l = Math.hypot(dx, dz) || 1;
      t1x = dx / l; t1z = dz / l;
    }
    if (t0x === 0 && t0z === 0) { t0x = t1x; t0z = t1z; }
    if (t1x === 0 && t1z === 0) { t1x = t0x; t1z = t0z; }

    // Right-hand perpendiculars (-tz, tx)
    const n0x = -t0z, n0z = t0x;
    const n1x = -t1z, n1z = t1x;
    let mx = n0x + n1x, mz = n0z + n1z;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const dot = Math.max(0.45, mx * n0x + mz * n0z);
    const miter = 1 / dot;

    pos.push(x + mx * leftOff * miter, y, z + mz * leftOff * miter);
    pos.push(x + mx * rightOff * miter, y, z + mz * rightOff * miter);
    norm.push(0, 1, 0, 0, 1, 0);
    uv.push(0, dist / uvTileV, uSpan, dist / uvTileV);

    if (i < n - 1) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Build a continuous vertical W-beam guardrail ribbon along a polyline at lateral offset `off` */
function buildRailRibbonGeo(pts: [number, number][], off: number, yBot: number, yTop: number, closed = false): THREE.BufferGeometry {
  const n = pts.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let dist = 0;

  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    if (i > 0) dist += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    let tx = 0, tz = 0;
    if (i < n - 1) { tx += pts[i + 1][0] - x; tz += pts[i + 1][1] - z; }
    else if (closed && n > 2) { tx += pts[1][0] - x; tz += pts[1][1] - z; }
    if (i > 0) { tx += x - pts[i - 1][0]; tz += z - pts[i - 1][1]; }
    else if (closed && n > 2) { tx += x - pts[n - 2][0]; tz += z - pts[n - 2][1]; }
    const l = Math.hypot(tx, tz) || 1;
    const nx = -tz / l, nz = tx / l;
    const rx = x + nx * off, rz = z + nz * off;
    pos.push(rx, yBot, rz, rx, yTop, rz);
    uv.push(dist * 0.25, 0, dist * 0.25, 1);
    if (i < n - 1) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** High-resolution Chinese Expressway overhead green gantry sign texture */
function makeHighwaySignTex(code: string, title: string, sub: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d')!;
  // Authentic Chinese expressway deep emerald green (#006b3f)
  g.fillStyle = '#00683c';
  g.fillRect(0, 0, 1024, 256);
  // Crisp reflective white inner border
  g.strokeStyle = '#f8fafc';
  g.lineWidth = 10;
  g.strokeRect(14, 14, 996, 228);

  // Yellow-capped national expressway route shield badge
  g.fillStyle = '#facc15';
  g.fillRect(42, 42, 166, 36);
  g.fillStyle = '#064e3b';
  g.font = '900 22px "Microsoft YaHei", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('太和高速', 125, 60);
  g.fillStyle = '#00522f';
  g.fillRect(42, 78, 166, 98);
  g.strokeStyle = '#ffffff'; g.lineWidth = 4;
  g.strokeRect(42, 42, 166, 134);
  g.fillStyle = '#ffffff';
  g.font = '900 58px monospace';
  g.fillText(code, 125, 130);

  // Main Chinese destination title + English/distance subtitle
  g.textAlign = 'left';
  g.fillStyle = '#ffffff';
  g.font = '900 66px "Microsoft YaHei", sans-serif';
  g.fillText(title, 240, 102);
  g.fillStyle = '#d1fae5';
  g.font = '700 32px "Microsoft YaHei", sans-serif';
  g.fillText(sub, 242, 174);

  // Lane downward guidance arrows on right
  g.fillStyle = '#ffffff';
  for (const ax of [840, 930]) {
    g.fillRect(ax - 7, 68, 14, 84);
    g.beginPath();
    g.moveTo(ax - 24, 144);
    g.lineTo(ax + 24, 144);
    g.lineTo(ax, 186);
    g.closePath();
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Crisp painted runway threshold designation numeral ("36" or "18") + weathered skid marks */
function makeRunwayNumberTex(num: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 512);
  g.fillStyle = 'rgba(244, 247, 250, 0.92)';
  g.font = '900 310px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save();
  g.scale(0.82, 1.38);
  g.fillText(num, 256 / 0.82, 256 / 1.38);
  g.restore();
  // Subtle rubber tire scuffing over painted numbers
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 45; i++) {
    g.fillStyle = `rgba(0,0,0,${0.05 + (i % 5) * 0.03})`;
    g.fillRect(60 + ((i * 73) % 390), 20 + ((i * 41) % 440), 6 + (i % 10), 40 + (i % 90));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Weathered dark rubber touchdown skid-zone decal texture */
function makeRubberSkidTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 72; i++) {
    const x = 140 + (((i * 97) % 232) - 116) + 116;
    const y = (i * 53) % 160;
    const h = 160 + (i * 37) % 280;
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(8,10,14,0)');
    grad.addColorStop(0.25, 'rgba(8,10,14,0.22)');
    grad.addColorStop(0.75, 'rgba(8,10,14,0.16)');
    grad.addColorStop(1, 'rgba(8,10,14,0)');
    g.fillStyle = grad;
    g.fillRect(x, y, 5 + (i % 6), h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** High-resolution corrugated metal sheet texture for hangars */
function makeCorrugatedTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#9aa6b4';
  g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 16) {
    const gr = g.createLinearGradient(x, 0, x + 16, 0);
    gr.addColorStop(0, '#6e7b8b');
    gr.addColorStop(0.35, '#cbd5e1');
    gr.addColorStop(0.7, '#8795a6');
    gr.addColorStop(1, '#586474');
    g.fillStyle = gr;
    g.fillRect(x, 0, 16, 512);
  }
  // Horizontal panel seams & rivet bolts
  g.fillStyle = 'rgba(15,23,42,0.32)';
  for (let y = 128; y < 512; y += 128) g.fillRect(0, y, 512, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Hangar facade signboard ("太和航空基地 · TH-AFB 01号机库") */
function makeHangarSignTex(label: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0f172a';
  g.fillRect(0, 0, 1024, 192);
  g.fillStyle = '#facc15';
  g.fillRect(0, 0, 1024, 14);
  g.fillRect(0, 178, 1024, 14);
  // Diagonal hazard stripes on left/right ends
  g.fillStyle = '#facc15';
  for (let i = -2; i < 6; i++) {
    g.beginPath();
    g.moveTo(i * 28, 14); g.lineTo(i * 28 + 14, 14);
    g.lineTo(i * 28 - 22, 178); g.lineTo(i * 28 - 36, 178);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(910 + i * 28, 14); g.lineTo(924 + i * 28, 14);
    g.lineTo(888 + i * 28, 178); g.lineTo(874 + i * 28, 178);
    g.closePath(); g.fill();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f8fafc';
  g.font = '900 60px "Microsoft YaHei", sans-serif';
  g.fillText(label, 512, 82);
  g.fillStyle = '#38bdf8';
  g.font = '700 28px monospace';
  g.fillText('TAIHE AIR FORCE BASE  //  TH-20 STEALTH SQUADRON', 512, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Yellow/black hazard chevron texture for mega ramp side trusses */
function makeChevronTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#facc15';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#111827';
  for (let x = -128; x < 384; x += 64) {
    g.beginPath();
    g.moveTo(x, 0); g.lineTo(x + 32, 0);
    g.lineTo(x + 96, 128); g.lineTo(x + 64, 128);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export class WorldExpansion {
  readonly group = new THREE.Group();
  private radarDish = new THREE.Group();
  private windsock = new THREE.Group();
  private animT = 0;

  private asphaltTex: THREE.Texture | null = null;
  private concreteTex: THREE.Texture | null = null;
  private corrugTex: THREE.Texture | null = null;

  constructor(private live: LivePass, private ph: Physics) {
    if (typeof document !== 'undefined') {
      this.asphaltTex = T.asphalt().map;
      this.concreteTex = T.concrete().map;
      this.corrugTex = makeCorrugatedTex();
    }
    this.buildHighways();
    this.buildAirbase();
    this.buildHighwayFeatures();
    this.group.visible = false;
    live.scene.add(this.group);
  }

  show(on: boolean) {
    this.group.visible = on;
  }

  /** Obstacle check for walking/driving Grid outside ±470m */
  isBlocked(x: number, z: number): boolean {
    for (const b of AIRBASE.buildings) {
      if (x >= b.x0 - 0.5 && x <= b.x1 + 0.5 && z >= b.z0 - 0.5 && z <= b.z1 + 0.5) return true;
    }
    return false;
  }

  /** Roof/structure height check for aircraft outside ±512m */
  heightAt(x: number, z: number): number {
    for (const b of AIRBASE.buildings) {
      if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.h;
    }
    return 0;
  }

  /** Full LIVE_LIGHT PBR material with real textures, sunny3 shadows, bounce GI, night streetlamps & specular */
  private pbrMat(
    color: string,
    opts: {
      map?: THREE.Texture | null;
      metal?: number;
      rough?: number;
      emissive?: number;
      nightEmissive?: number;
      alpha?: number;
      uvScale?: [number, number];
      doubleSide?: boolean;
      depthWrite?: boolean;
    } = {},
  ) {
    const col = new THREE.Color(color);
    const hasMap = !!opts.map;
    const uvS = opts.uvScale ?? [1, 1];
    return new THREE.ShaderMaterial({
      uniforms: {
        ...this.live.uniforms,
        uCol: { value: col },
        uMap: { value: opts.map ?? null },
        uHasMap: { value: hasMap ? 1 : 0 },
        uUvScale: { value: new THREE.Vector2(uvS[0], uvS[1]) },
        uMet: { value: opts.metal ?? 0.12 },
        uRough: { value: opts.rough ?? 0.72 },
        uEm: { value: opts.emissive ?? 0 },
        uNightEm: { value: opts.nightEmissive ?? 0 },
        uAlpha: { value: opts.alpha ?? 1 },
      },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW; varying vec2 vUv;
        uniform vec3 uCol; uniform sampler2D uMap; uniform vec2 uUvScale;
        uniform float uHasMap, uMet, uRough, uEm, uNightEm, uAlpha;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          vec3 n = normalize(vN);
          vec3 v = normalize(eye - vW);
          vec4 tex = uHasMap > 0.5 ? texture2D(uMap, vUv * uUvScale) : vec4(1.0);
          float a = tex.a * uAlpha * g;
          if (a <= 0.015) discard;
          vec3 base = uCol * tex.rgb;
          float sunVis = sunny3(vW, n);
          float nl = max(dot(n, dir), 0.0) * sunVis;
          vec3 hVec = normalize(dir + v);
          float shin = mix(84.0, 10.0, clamp(uRough, 0.06, 1.0));
          float spec = pow(max(dot(n, hVec), 0.0), shin) * sunVis * (0.14 + uMet * 0.95);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.4);
          vec3 rVec = reflect(-v, n);
          vec3 bSky, bSun;
          float bk = bounce(vW, n, 0.0, bSky, bSun);
          vec3 amb = mix(skyC * (0.48 + 0.14 * clamp(n.y, 0.0, 1.0)), skyC * skyShare(bSky) + bSun * BACK, bk);
          vec3 lampL = lampLight(vW, n, 0.0) * lamps;
          vec3 envSky = mix(vec3(0.16, 0.2, 0.25), skyC * 1.1, clamp(rVec.y * 0.5 + 0.5, 0.0, 1.0));
          vec3 diff = base * (1.0 - uMet * 0.4) * (amb + lampL + sunC * nl * 1.02);
          vec3 refl = mix(vec3(0.03), base, uMet) * envSky * (0.22 + fres * 1.1) + sunC * spec;
          float em = uEm + uNightEm * clamp(lamps, 0.0, 1.0);
          vec3 lit = diff + refl + base * em;
          gl_FragColor = vec4(film(lit) * a, a);
        }`,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: opts.depthWrite ?? ((opts.alpha ?? 1) >= 0.99),
      ...BLEND,
    });
  }

  /** Instanced LIVE_LIGHT PBR material for guardrails, lamp posts, runway lights & approach strobes */
  private instMat(color: string, pulseFreq = 0, emissive = 0.2, nightEmissive = 0, metal = 0.35) {
    const col = new THREE.Color(color);
    return new THREE.ShaderMaterial({
      uniforms: {
        ...this.live.uniforms,
        uCol: { value: col },
        uPulse: { value: pulseFreq },
        uEm: { value: emissive },
        uNightEm: { value: nightEmissive },
        uMet: { value: metal },
      },
      vertexShader: IVERT,
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vW;
        uniform vec3 uCol; uniform float uPulse, uEm, uNightEm, uMet;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float p = uPulse > 0.0 ? (0.42 + 0.58 * sin(time * uPulse + vW.z * 0.045 + vW.x * 0.045)) : 1.0;
          vec3 n = normalize(vN);
          vec3 v = normalize(eye - vW);
          float sunVis = sunny3(vW, n);
          float nl = max(dot(n, dir), 0.0) * sunVis;
          vec3 hVec = normalize(dir + v);
          float spec = pow(max(dot(n, hVec), 0.0), 32.0) * sunVis * (0.18 + uMet * 0.75);
          float em = (uEm + uNightEm * clamp(lamps, 0.0, 1.0)) * p;
          vec3 lit = uCol * (skyC * 0.56 + sunC * nl * 0.88 + em) + sunC * spec;
          gl_FragColor = vec4(film(lit) * g, g);
        }`,
      ...BLEND,
    });
  }

  private buildHighways() {
    const asphaltMat = this.pbrMat('#9fa6b0', { map: this.asphaltTex, rough: 0.82, metal: 0.06, doubleSide: true });
    const shoulderMat = this.pbrMat('#b8bec7', { map: this.concreteTex, rough: 0.86, metal: 0.05, doubleSide: true });
    const yellowMat = this.pbrMat('#facc15', { rough: 0.48, metal: 0.05, emissive: 0.08, nightEmissive: 0.14, doubleSide: true });
    const whiteMat = this.pbrMat('#f1f5f9', { rough: 0.5, metal: 0.04, emissive: 0.06, nightEmissive: 0.1, doubleSide: true });
    const steelRailMat = this.pbrMat('#b0bac6', { metal: 0.78, rough: 0.34, doubleSide: true });

    const dashMats: THREE.Matrix4[] = [];
    const railPostMats: THREE.Matrix4[] = [];
    const reflectorMats: THREE.Matrix4[] = [];
    const lampPoleMats: THREE.Matrix4[] = [];
    const lampHeadMats: THREE.Matrix4[] = [];

    for (const seg of HIGHWAY_SEGMENTS) {
      const hw = seg.w * 0.5;
      const closed = !!seg.closed;

      // 1. Seamless mitered asphalt roadbed ribbon (zero corner Z-fighting!)
      const roadMesh = new THREE.Mesh(buildRibbonGeo(seg.pts, -hw, hw, 0.042, 4.5, 4.5, closed), asphaltMat);
      this.group.add(roadMesh);

      // 2. Textured concrete shoulders along both outer edges
      const shL = new THREE.Mesh(buildRibbonGeo(seg.pts, -hw - 1.85, -hw + 0.05, 0.052, 3.0, 3.0, closed), shoulderMat);
      const shR = new THREE.Mesh(buildRibbonGeo(seg.pts, hw - 0.05, hw + 1.85, 0.052, 3.0, 3.0, closed), shoulderMat);
      this.group.add(shL, shR);

      // 3. Crisp double-yellow median lines + solid white outer edge lines
      for (const off of [-0.34, 0.34]) {
        this.group.add(new THREE.Mesh(buildRibbonGeo(seg.pts, off - 0.11, off + 0.11, 0.064, 1, 8, closed), yellowMat));
      }
      for (const side of [-1, 1]) {
        const eo = side * (hw - 0.65);
        this.group.add(new THREE.Mesh(buildRibbonGeo(seg.pts, eo - 0.12, eo + 0.12, 0.062, 1, 8, closed), whiteMat));
      }

      // 4. Continuous W-beam galvanized steel highway guardrails on Grand Ring
      if (closed) {
        this.group.add(
          new THREE.Mesh(buildRailRibbonGeo(seg.pts, -(hw + 1.55), 0.56, 0.92, true), steelRailMat),
          new THREE.Mesh(buildRailRibbonGeo(seg.pts, hw + 1.55, 0.56, 0.92, true), steelRailMat),
        );
      }

      // 5. Sample along polyline arc-length for dashed lane dividers, guardrail posts, cat's-eye reflectors & double-arm LED lamps
      let accum = 0;
      let nextDash = 10;
      let nextPost = 6;
      let nextLamp = 40;
      for (let i = 0; i < seg.pts.length - 1; i++) {
        const [x0, z0] = seg.pts[i], [x1, z1] = seg.pts[i + 1];
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        if (segLen < 0.01) continue;
        const dirX = (x1 - x0) / segLen, dirZ = (z1 - z0) / segLen;
        const yaw = Math.atan2(dirX, dirZ);
        const sx = Math.cos(yaw), sz = -Math.sin(yaw);

        const placeAt = (sDist: number, lat: number, y: number, extraYaw = 0) => {
          const t = (sDist - accum) / segLen;
          const px = x0 + (x1 - x0) * t + sx * lat;
          const pz = z0 + (z1 - z0) * t + sz * lat;
          _q.setFromEuler(_e.set(0, yaw + extraYaw, 0));
          return _m.compose(_p.set(px, y, pz), _q, _s.set(1, 1, 1)).clone();
        };

        while (nextDash < accum + segLen - 4) {
          for (const laneOff of [-hw * 0.5, hw * 0.5]) {
            dashMats.push(placeAt(nextDash, laneOff, 0.064));
          }
          nextDash += 22;
        }

        if (closed) {
          while (nextPost < accum + segLen) {
            for (const side of [-1, 1]) {
              railPostMats.push(placeAt(nextPost, side * (hw + 1.62), 0.48));
              if (Math.round(nextPost) % 24 < 12) {
                reflectorMats.push(placeAt(nextPost, side * (hw + 1.48), 0.84));
              }
            }
            nextPost += 12;
          }
          while (nextLamp < accum + segLen) {
            lampPoleMats.push(placeAt(nextLamp, 0, 0));
            lampHeadMats.push(placeAt(nextLamp, -2.6, 10.15));
            lampHeadMats.push(placeAt(nextLamp, 2.6, 10.15));
            nextLamp += 88;
          }
        }
        accum += segLen;
      }
    }

    // Instanced dashed lane markings
    if (dashMats.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.018, 7.2), this.instMat('#f1f5f9', 0, 0.08, 0.14, 0.05), dashMats.length);
      dashMats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    }

    // Instanced steel guardrail I-beam posts
    if (railPostMats.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.96, 0.14), this.instMat('#64748b', 0, 0.02, 0, 0.72), railPostMats.length);
      railPostMats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    }

    // Instanced amber/cyan roadside delineator reflectors (glow brightly at night)
    if (reflectorMats.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.22, 0.08), this.instMat('#38bdf8', 2.2, 0.45, 1.85, 0.2), reflectorMats.length);
      reflectorMats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    }

    // Instanced modern double-arm median highway streetlamps (pole + cross-arm + warm LED heads)
    if (lampPoleMats.length) {
      const poleMat = this.instMat('#94a3b8', 0, 0.02, 0, 0.82);
      const headMat = this.instMat('#fef3c7', 0, 0.35, 3.2, 0.2);
      const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.22, 10.4, 8), poleMat, lampPoleMats.length);
      const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(5.6, 0.14, 0.16), poleMat, lampPoleMats.length);
      const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.16, 0.42), headMat, lampHeadMats.length);
      const loc = new THREE.Matrix4();
      lampPoleMats.forEach((m, i) => {
        poles.setMatrixAt(i, m.clone().multiply(loc.makeTranslation(0, 5.2, 0)));
        arms.setMatrixAt(i, m.clone().multiply(loc.makeTranslation(0, 10.28, 0)));
      });
      lampHeadMats.forEach((m, i) => heads.setMatrixAt(i, m));
      poles.instanceMatrix.needsUpdate = true;
      arms.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      this.group.add(poles, arms, heads);
    }

    // 6. Authentic Chinese Expressway Steel Truss Overhead Gantries with High-Res Green Signboards
    const gantries: { x: number; z: number; yaw: number; code: string; title: string; sub: string }[] = [
      { x: RING_BOUNDS.west, z: 620, yaw: 0, code: 'G36', title: '太和航空基地 1km', sub: 'TAIHE AIRBASE  ·  RUNWAY 36/18' },
      { x: RING_BOUNDS.west, z: -260, yaw: 0, code: 'G36', title: '北环超跑极速段', sub: 'NORTH RING EXPRESSWAY  ·  NO LIMIT' },
      { x: -160, z: RING_BOUNDS.north, yaw: Math.PI / 2, code: 'G36', title: '太和中学主校区', sub: 'TAIHE CAMPUS  ·  GUOTAI RD EXIT' },
      { x: 540, z: RING_BOUNDS.north, yaw: Math.PI / 2, code: 'G36', title: '东环天际高速', sub: 'EAST RING LOOP  ·  MEGA RAMP AHEAD' },
      { x: RING_BOUNDS.east, z: -200, yaw: Math.PI, code: 'G36', title: '东校区 / 湖滨大道', sub: 'EAST CAMPUS CONNECTOR  ·  2km' },
      { x: RING_BOUNDS.east, z: 500, yaw: Math.PI, code: 'G36', title: '南环极速冲刺线', sub: 'SOUTH RING STRAIGHT  ·  BOOST PAD' },
      { x: 180, z: RING_BOUNDS.south, yaw: -Math.PI / 2, code: 'G36', title: '南门 / 国泰路出口', sub: 'SOUTH GATE  ·  PAY N SPRAY' },
      { x: -580, z: RING_BOUNDS.south, yaw: -Math.PI / 2, code: 'G36', title: '西环 / 战机起降区', sub: 'WEST RING  ·  TH-20 FIGHTER BASE' },
    ];
    const trussSteel = this.pbrMat('#cbd5e1', { metal: 0.78, rough: 0.32 });
    const darkBase = this.pbrMat('#334155', { metal: 0.4, rough: 0.65 });
    const span = RING_BOUNDS.width + 4.4;

    for (const gt of gantries) {
      const gg = new THREE.Group();
      gg.position.set(gt.x, 0, gt.z);
      gg.rotation.y = gt.yaw;

      // Twin steel lattice columns + concrete footings
      for (const sx of [-span * 0.5, span * 0.5]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), darkBase);
        foot.position.set(sx, 0.55, 0);
        const colA = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 11.4, 8), trussSteel);
        colA.position.set(sx, 5.7, -0.35);
        const colB = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 11.4, 8), trussSteel);
        colB.position.set(sx, 5.7, 0.35);
        gg.add(foot, colA, colB);
      }

      // Upper & lower horizontal space-frame truss chords + cross-struts
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.32, 0.85), trussSteel);
      topChord.position.set(0, 11.2, 0);
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.32, 0.85), trussSteel);
      botChord.position.set(0, 9.75, 0);
      gg.add(topChord, botChord);

      for (let x = -span * 0.45; x <= span * 0.45; x += 3.2) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), trussSteel);
        strut.position.set(x, 10.48, 0);
        strut.rotation.z = (Math.round(x) % 2 === 0 ? 0.32 : -0.32);
        gg.add(strut);
      }

      // High-res double-sided green Chinese expressway signboard
      const signTex = makeHighwaySignTex(gt.code, gt.title, gt.sub);
      const signMat = this.pbrMat('#ffffff', { map: signTex, rough: 0.42, metal: 0.12, emissive: 0.12, nightEmissive: 0.55, doubleSide: true });
      const signBox = new THREE.Mesh(new THREE.BoxGeometry(14.5, 3.6, 0.22), darkBase);
      signBox.position.set(0, 10.45, 0);
      const faceF = new THREE.Mesh(new THREE.PlaneGeometry(14.3, 3.45), signMat);
      faceF.position.set(0, 10.45, 0.13);
      const faceB = new THREE.Mesh(new THREE.PlaneGeometry(14.3, 3.45), signMat);
      faceB.position.set(0, 10.45, -0.13);
      faceB.rotation.y = Math.PI;
      gg.add(signBox, faceF, faceB);

      this.group.add(gg);
    }
  }

  private buildAirbase() {
    const rx = AIRBASE.runwayX, z0 = AIRBASE.runwayZMin, z1 = AIRBASE.runwayZMax;
    const rLen = z1 - z0, rMid = (z0 + z1) * 0.5, rw = AIRBASE.runwayW;

    const tarmac = this.pbrMat('#8f97a3', { map: this.asphaltTex, rough: 0.84, metal: 0.06, uvScale: [rw / 6, rLen / 6] });
    const concrete = this.pbrMat('#c2c7ce', { map: this.concreteTex, rough: 0.86, metal: 0.04, uvScale: [16, 72] });
    const bldgConcrete = this.pbrMat('#d2d6dc', { map: this.concreteTex, rough: 0.82, metal: 0.05, uvScale: [2.5, 6] });
    const corrugWall = this.pbrMat('#b4c0cf', { map: this.corrugTex, rough: 0.44, metal: 0.65, uvScale: [8, 2] });
    const corrugRoof = this.pbrMat('#344e73', { map: this.corrugTex, rough: 0.36, metal: 0.72, uvScale: [10, 4] });
    const darkSteel = this.pbrMat('#1e293b', { metal: 0.82, rough: 0.28 });
    const brightSteel = this.pbrMat('#cbd5e1', { metal: 0.88, rough: 0.22 });
    const whitePaint = this.pbrMat('#f8fafc', { rough: 0.52, metal: 0.04, emissive: 0.08, nightEmissive: 0.12 });
    const yellowPaint = this.pbrMat('#facc15', { rough: 0.45, metal: 0.08, emissive: 0.1, nightEmissive: 0.18 });
    const hangarGlow = this.pbrMat('#fef3c7', { rough: 0.3, emissive: 0.75, nightEmissive: 1.4 });
    const atcGlass = this.pbrMat('#34d399', { metal: 0.92, rough: 0.08, alpha: 0.58, emissive: 0.12, nightEmissive: 0.45, doubleSide: true });
    const redLight = this.pbrMat('#ef4444', { emissive: 2.2, nightEmissive: 1.4 });

    // 1. Textured 1,600m × 46m Asphalt Runway + Concrete Blast Pads at both ends
    const rwy = new THREE.Mesh(new THREE.PlaneGeometry(rw, rLen).rotateX(-Math.PI / 2), tarmac);
    rwy.position.set(rx, 0.045, rMid);
    this.group.add(rwy);

    const blastMat = this.pbrMat('#9ca3af', { map: this.concreteTex, rough: 0.88, uvScale: [8, 8] });
    for (const bz of [z0 - 22, z1 + 22]) {
      const bp = new THREE.Mesh(new THREE.PlaneGeometry(rw, 44).rotateX(-Math.PI / 2), blastMat);
      bp.position.set(rx, 0.04, bz);
      this.group.add(bp);
    }

    // 2. Military Concrete Apron east of runway + Taxiway Yellow Guidelines & Hold-Short Bars
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(114, 510).rotateX(-Math.PI / 2), concrete);
    apron.position.set(rx + rw * 0.5 + 57, 0.042, 260);
    this.group.add(apron);

    // Yellow taxiway guideline from hangar apron out to south threshold
    const taxiLinePts: [number, number][] = [
      [rx + rw * 0.5 + 32, 220],
      [rx + rw * 0.5 + 32, 540],
      [rx + rw * 0.5 + 4, 540],
    ];
    this.group.add(new THREE.Mesh(buildRibbonGeo(taxiLinePts, -0.22, 0.22, 0.062, 1, 8), yellowPaint));
    // Hold-short double yellow bars at runway entry
    for (const dx of [0, 0.9]) {
      const hs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 14), yellowPaint);
      hs.position.set(rx + rw * 0.5 + 4 + dx, 0.064, 540);
      this.group.add(hs);
    }

    // 3. Weathered Dark Tire-Rubber Touchdown Skid Zones (both ends)
    const skidTex = makeRubberSkidTex();
    if (skidTex) {
      const skidMat = this.pbrMat('#ffffff', { map: skidTex, rough: 0.92, alpha: 0.82, depthWrite: false });
      for (const sz of [z0 + 220, z1 - 220]) {
        const skid = new THREE.Mesh(new THREE.PlaneGeometry(24, 150).rotateX(-Math.PI / 2), skidMat);
        skid.position.set(rx, 0.056, sz);
        this.group.add(skid);
      }
    }

    // 4. Crisp Painted Runway Threshold Numerals ("36" facing North at south end, "18" facing South at north end)
    const tex36 = makeRunwayNumberTex('36');
    const tex18 = makeRunwayNumberTex('18');
    if (tex36 && tex18) {
      const n36 = new THREE.Mesh(
        new THREE.PlaneGeometry(15, 22).rotateX(-Math.PI / 2),
        this.pbrMat('#ffffff', { map: tex36, rough: 0.55, alpha: 0.95, emissive: 0.08, depthWrite: false }),
      );
      n36.position.set(rx, 0.064, z1 - 62);
      const n18 = new THREE.Mesh(
        new THREE.PlaneGeometry(15, 22).rotateX(-Math.PI / 2),
        this.pbrMat('#ffffff', { map: tex18, rough: 0.55, alpha: 0.95, emissive: 0.08, depthWrite: false }),
      );
      n18.position.set(rx, 0.064, z0 + 62);
      n18.rotation.y = Math.PI;
      this.group.add(n36, n18);
    }

    // 5. ICAO Runway Markings: Side Edge Stripes, Piano Keys, Aiming Point Blocks & Dashed Centerline
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, rLen - 8), whitePaint);
      edge.position.set(rx + side * (rw * 0.5 - 1.8), 0.06, rMid);
      this.group.add(edge);
      // Bold Aiming Point Blocks (6m × 45m) at both touchdown zones
      for (const az of [z0 + 185, z1 - 185]) {
        const aim = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.02, 44), whitePaint);
        aim.position.set(rx + side * 11.2, 0.062, az);
        this.group.add(aim);
      }
    }

    const keys: THREE.Matrix4[] = [];
    for (const tz of [z0 + 24, z1 - 24]) {
      for (let k = -5; k <= 5; k++) {
        if (k === 0) continue;
        _m.makeTranslation(rx + k * 3.4, 0.062, tz);
        keys.push(_m.clone());
      }
    }
    const keyIm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.02, 28), this.instMat('#f8fafc', 0, 0.1, 0.14, 0.04), keys.length);
    keys.forEach((m, i) => keyIm.setMatrixAt(i, m));
    keyIm.instanceMatrix.needsUpdate = true;
    this.group.add(keyIm);

    const cl: THREE.Matrix4[] = [];
    for (let z = z0 + 96; z <= z1 - 96; z += 44) {
      _m.makeTranslation(rx, 0.062, z);
      cl.push(_m.clone());
    }
    const clIm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.02, 22), this.instMat('#f8fafc', 0, 0.1, 0.14, 0.04), cl.length);
    cl.forEach((m, i) => clIm.setMatrixAt(i, m));
    clIm.instanceMatrix.needsUpdate = true;
    this.group.add(clIm);

    // 6. Runway Edge Lights (mounted on dark fixture housings) + ALSF-2 Approach Crossbars + 4-Light PAPI Systems
    const edgeLights: THREE.Matrix4[] = [];
    const edgeBases: THREE.Matrix4[] = [];
    for (let z = z0; z <= z1; z += 40) {
      for (const side of [-1, 1]) {
        const ex = rx + side * (rw * 0.5 + 1.35);
        edgeBases.push(_m.makeTranslation(ex, 0.25, z).clone());
        edgeLights.push(_m.makeTranslation(ex, 0.62, z).clone());
      }
    }
    const ebIm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 6), this.instMat('#334155', 0, 0, 0, 0.6), edgeBases.length);
    const elIm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 8, 6), this.instMat('#fef08a', 2.6, 1.4, 2.2, 0.1), edgeLights.length);
    edgeBases.forEach((m, i) => ebIm.setMatrixAt(i, m));
    edgeLights.forEach((m, i) => elIm.setMatrixAt(i, m));
    ebIm.instanceMatrix.needsUpdate = true;
    elIm.instanceMatrix.needsUpdate = true;
    this.group.add(ebIm, elIm);

    // ALSF-2 sequenced approach strobes & light crossbars beyond both ends
    const strobes: THREE.Matrix4[] = [];
    for (let i = 1; i <= 7; i++) {
      strobes.push(_m.makeTranslation(rx, 0.85, z1 + 36 + i * 26).clone());
      strobes.push(_m.makeTranslation(rx, 0.85, z0 - 36 - i * 26).clone());
    }
    const stIm = new THREE.InstancedMesh(new THREE.BoxGeometry(5.6, 0.42, 0.72), this.instMat('#ffffff', 9.5, 2.2, 2.2, 0.2), strobes.length);
    strobes.forEach((m, i) => stIm.setMatrixAt(i, m));
    stIm.instanceMatrix.needsUpdate = true;
    this.group.add(stIm);

    // 4-Light PAPI Precision Approach Path Indicator boxes on left side of both approaches
    const papiRed = this.pbrMat('#ef4444', { emissive: 2.6 });
    const papiWhite = this.pbrMat('#f8fafc', { emissive: 2.6 });
    for (const [pz, sign] of [[z1 - 150, -1], [z0 + 150, 1]] as const) {
      for (let i = 0; i < 4; i++) {
        const px = rx + sign * (rw * 0.5 + 8 + i * 3.2);
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 1.1), darkSteel);
        box.position.set(px, 0.45, pz);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, 0.2), i < 2 ? papiWhite : papiRed);
        lens.position.set(px, 0.5, pz + (sign < 0 ? 0.58 : -0.58));
        this.group.add(box, lens);
      }
    }

    // 7. Twin Detailed Corrugated-Steel Arched Fighter Hangars (Half-Open Blast Doors + Lit Interior + Ribs + Signage)
    const hangarSpecs = [
      { z: 220, label: '太和航空基地 · TH-AFB 01号战机机库' },
      { z: 380, label: '太和航空基地 · TH-AFB 02号战机机库' },
    ];
    for (const hs of hangarSpecs) {
      const hGrp = new THREE.Group();
      hGrp.position.set(-960, 0, hs.z);

      // Concrete foundation plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(50.8, 1.0, 48.8), bldgConcrete);
      plinth.position.y = 0.5;

      // Side & rear corrugated walls (leaving front west face open for sliding blast doors + glowing bay)
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 10.6, 48), corrugWall);
      backWall.position.set(24.4, 5.8, 0);
      const sideN = new THREE.Mesh(new THREE.BoxGeometry(50, 10.6, 1.2), corrugWall);
      sideN.position.set(0, 5.8, -23.4);
      const sideS = new THREE.Mesh(new THREE.BoxGeometry(50, 10.6, 1.2), corrugWall);
      sideS.position.set(0, 5.8, 23.4);

      // Warm illuminated interior hangar bay floor & glowing back bay panel
      const bayBack = new THREE.Mesh(new THREE.PlaneGeometry(46, 9.6), hangarGlow);
      bayBack.position.set(23.5, 5.4, 0);
      bayBack.rotation.y = -Math.PI / 2;
      const bayCeilLight = new THREE.Mesh(new THREE.BoxGeometry(36, 0.35, 22), hangarGlow);
      bayCeilLight.position.set(2, 10.2, 0);

      // Half-open heavy sliding steel blast doors (left & right leaves parted 26m wide!)
      for (const side of [-1, 1]) {
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.95, 9.8, 13.5), darkSteel);
        leaf.position.set(-24.8, 5.4, side * 17.2);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(1.05, 9.8, 0.7), yellowPaint);
        trim.position.set(-24.8, 5.4, side * 10.6);
        hGrp.add(leaf, trim);
      }
      // Front header beam above blast doors
      const header = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 48.2), corrugWall);
      header.position.set(-24.6, 10.2, 0);

      // Curved corrugated arched roof barrel + 7 protruding structural steel arch ribs
      const archGeo = new THREE.CylinderGeometry(24.2, 24.2, 50.6, 20, 1, false, 0, Math.PI);
      archGeo.rotateZ(Math.PI / 2);
      const arch = new THREE.Mesh(archGeo, corrugRoof);
      arch.scale.set(1, 0.26, 1);
      arch.position.y = 11.0;

      const ribGeo = new THREE.CylinderGeometry(24.55, 24.55, 0.65, 20, 1, false, 0, Math.PI);
      ribGeo.rotateZ(Math.PI / 2);
      for (let rxOff = -24; rxOff <= 24; rxOff += 8) {
        const rib = new THREE.Mesh(ribGeo, brightSteel);
        rib.scale.set(1, 0.265, 1);
        rib.position.set(rxOff, 11.0, 0);
        hGrp.add(rib);
      }

      // Rooftop ventilation stacks & red aviation obstruction beacons
      for (const vz of [-10, 10]) {
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.3, 10), brightSteel);
        vent.position.set(0, 17.5, vz);
        hGrp.add(vent);
      }
      const obLight = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), redLight);
      obLight.position.set(-24.5, 17.6, 0);

      // Crisp Hangar Facade Signboard facing the runway
      const hSignTex = makeHangarSignTex(hs.label);
      const hSign = new THREE.Mesh(
        new THREE.PlaneGeometry(28, 4.8),
        this.pbrMat('#ffffff', { map: hSignTex, rough: 0.4, emissive: 0.14, nightEmissive: 0.6 }),
      );
      hSign.position.set(-25.35, 12.6, 0);
      hSign.rotation.y = -Math.PI / 2;

      hGrp.add(plinth, backWall, sideN, sideS, bayBack, bayCeilLight, header, arch, obLight, hSign);
      this.group.add(hGrp);
    }

    // 8. Sculpted 36m Air Traffic Control Tower (Cantilevered Catwalk + Angled Glass Cab + Antennas + Radar)
    const atc = new THREE.Group();
    atc.position.set(-960, 0, 60);

    // Architectural concrete base podium + fluted tower shaft
    const podium = new THREE.Mesh(new THREE.BoxGeometry(16, 4.5, 16), bldgConcrete);
    podium.position.y = 2.25;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.8, 22, 8), bldgConcrete);
    shaft.position.y = 15.2;
    // Vertical architectural concrete buttress ribs around tower shaft
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.75, 22, 0.9), darkSteel);
      rib.position.set(Math.cos(a) * 6.0, 15.2, Math.sin(a) * 6.0);
      rib.rotation.y = -a;
      atc.add(rib);
    }

    // Cantilevered octagonal observation catwalk + safety handrail ring
    const catwalk = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 6.4, 1.3, 8), bldgConcrete);
    catwalk.position.y = 26.2;
    const railRing = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.09, 6, 8).rotateX(Math.PI / 2), brightSteel);
    railRing.position.y = 27.85;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 6), brightSteel);
      p.position.set(Math.cos(a) * 9.0, 27.3, Math.sin(a) * 9.0);
      atc.add(p);
    }

    // Glowing interior ATC radar console ring inside the panoramic glass cab
    const consoleDesk = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.0, 1.4, 8), darkSteel);
    consoleDesk.position.y = 27.5;
    const radarScreen = new THREE.Mesh(new THREE.CylinderGeometry(6.1, 6.1, 0.65, 8), this.pbrMat('#38bdf8', { emissive: 1.4, nightEmissive: 1.6 }));
    radarScreen.position.y = 28.5;

    // Outward-angled panoramic green-tinted ATC glass cab + dark mullions
    const glassCab = new THREE.Mesh(new THREE.CylinderGeometry(8.9, 7.2, 4.8, 8, 1, true), atcGlass);
    glassCab.position.y = 29.2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.1, 0.28), darkSteel);
      mul.position.set(Math.cos(a) * 7.85, 29.2, Math.sin(a) * 7.85);
      mul.rotation.y = -a;
      mul.rotation.z = -0.32; // outward cant matching glass slope
      atc.add(mul);
    }

    // Overhanging sun-visor roof canopy + communication radomes & whip antennas
    const roofCap = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 9.2, 1.5, 8), darkSteel);
    roofCap.position.y = 32.2;
    const roofTrim = new THREE.Mesh(new THREE.CylinderGeometry(10.95, 10.95, 0.28, 8), yellowPaint);
    roofTrim.position.y = 32.65;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 4.6, 8), brightSteel);
    mast.position.y = 35.1;

    for (const [ax, az] of [[-4.8, 3.2], [4.8, -3.2]]) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), whitePaint);
      dome.position.set(ax, 33.4, az);
      const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 4.5, 6), brightSteel);
      whip.position.set(-ax, 35.0, az);
      atc.add(dome, whip);
    }

    atc.add(podium, shaft, catwalk, railRing, consoleDesk, radarScreen, glassCab, roofCap, roofTrim, mast);

    // Rotating lattice surveillance radar dish + pulsing red aviation beacon
    this.radarDish.position.set(-960, 37.5, 60);
    const dishFrame = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.75, 0.35), yellowPaint);
    const dishBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.1, 0.55), darkSteel);
    dishBack.position.z = -0.35;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), redLight);
    beacon.position.y = 1.65;
    this.radarDish.add(dishFrame, dishBack, beacon);
    this.group.add(atc, this.radarDish);

    // 9. Animated Red-and-White Striped Aviation Windsock beside South Apron
    const sockMast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 9.5, 8), whitePaint);
    sockMast.position.set(rx + rw * 0.5 + 16, 4.75, 455);
    this.group.add(sockMast);

    this.windsock.position.set(rx + rw * 0.5 + 16, 9.2, 455);
    const sockRed = this.pbrMat('#ef4444', { rough: 0.6, doubleSide: true });
    const sockWht = this.pbrMat('#f8fafc', { rough: 0.6, doubleSide: true });
    for (let s = 0; s < 5; s++) {
      const r0 = 0.68 - s * 0.09, r1 = 0.59 - s * 0.09;
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(r1, r0, 0.85, 10, 1, true).rotateX(Math.PI / 2),
        s % 2 === 0 ? sockRed : sockWht,
      );
      seg.position.z = 0.45 + s * 0.84;
      this.windsock.add(seg);
    }
    this.group.add(this.windsock);
  }

  private buildHighwayFeatures() {
    // Glowing Neon Hyper-Boost Strips on the Grand Ring Expressway
    const padMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: VERT,
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float chev = abs(vUv.x - 0.5) * 2.2;
          float wave = fract(vUv.y * 4.0 - time * 5.2 - chev * 0.75);
          float band = smoothstep(0.18, 0.34, wave) * (1.0 - smoothstep(0.55, 0.72, wave));
          vec3 col = mix(vec3(0.05, 0.55, 1.35), vec3(2.8, 1.9, 0.25), band);
          float edge = smoothstep(0.42, 0.5, abs(vUv.x - 0.5));
          col += vec3(0.2, 1.9, 2.8) * edge * 0.9;
          gl_FragColor = vec4(film(col) * g, g * 0.92);
        }`,
      side: THREE.DoubleSide,
      ...BLEND,
    });
    for (const bp of HIGHWAY_BOOSTS) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bp.w, bp.l).rotateX(-Math.PI / 2), padMat);
      m.position.set(bp.x, 0.088, bp.z);
      m.rotation.y = bp.yaw;
      this.group.add(m);
    }

    // 4 Steel-Trussed Physical Highway Mega Stunt Ramps
    const deckMat = this.pbrMat('#9ca3af', { map: this.asphaltTex, rough: 0.76, metal: 0.15, uvScale: [0.35, 0.35] });
    const chevronTex = makeChevronTex();
    const sideMat = this.pbrMat('#ffffff', { map: chevronTex, rough: 0.5, metal: 0.2, uvScale: [0.18, 0.22] });
    const trussMat = this.pbrMat('#334155', { metal: 0.78, rough: 0.34 });
    const railGlow = this.pbrMat('#38bdf8', { emissive: 1.6, nightEmissive: 1.8 });

    for (const r of HIGHWAY_RAMPS) {
      this.ph.ramp(r.x, 0.03, r.z, r.yaw, r.w, r.h, r.l);
      const rg = new THREE.Group();
      rg.position.set(r.x, 0.03, r.z);
      rg.rotation.y = r.yaw;

      // Extruded wedge body with hazard chevron side skirts
      const shape = new THREE.Shape();
      shape.moveTo(-r.l / 2, 0);
      shape.lineTo(r.l / 2, 0);
      shape.lineTo(r.l / 2, r.h);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: r.w, bevelEnabled: false });
      geo.translate(0, 0, -r.w / 2);
      geo.rotateY(-Math.PI / 2);
      const body = new THREE.Mesh(geo, sideMat);
      rg.add(body);

      // Sloped asphalt/steel-plate launch deck + side steel curbs + glowing launch rails
      const slopeLen = Math.hypot(r.l, r.h);
      const slopeAng = Math.atan2(r.h, r.l);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(r.w - 0.2, 0.14, slopeLen), deckMat);
      deck.position.set(0, r.h * 0.5 + 0.04, 0);
      deck.rotation.x = -slopeAng;
      rg.add(deck);

      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, slopeLen), trussMat);
        curb.position.set(side * (r.w * 0.5 + 0.08), r.h * 0.5 + 0.18, 0);
        curb.rotation.x = -slopeAng;
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, slopeLen * 0.96), railGlow);
        glow.position.set(side * (r.w * 0.5 + 0.08), r.h * 0.5 + 0.44, 0);
        glow.rotation.x = -slopeAng;
        rg.add(curb, glow);
      }

      // Rear steel support columns under the launch lip
      for (const sx of [-r.w * 0.42, 0, r.w * 0.42]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, r.h, 8), trussMat);
        col.position.set(sx, r.h * 0.5, r.l * 0.46);
        rg.add(col);
      }

      this.group.add(rg);
    }
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.animT += dt;
    this.radarDish.rotation.y += dt * 1.45;
    // Gentle realistic windsock flutter in breeze
    this.windsock.rotation.y = 0.35 + Math.sin(this.animT * 1.9) * 0.22;
    this.windsock.rotation.x = 0.08 + Math.sin(this.animT * 4.8) * 0.06;
  }
}

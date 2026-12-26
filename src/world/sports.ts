import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { std, withNightEmissive } from '../core/materials';
import { T, canvas, noiseFill, seed, speckle, toTex } from '../core/textures';
import { TRACK, wx, wz } from './layout';
import { bmats, wallMat } from './buildings';
import { patch, plaster, weatherFloor } from './teachmats';
import { pictured } from './fittings';

/* The new sports ground north of the campus (2025), measured on the satellite tile after turning it upright by 7.4 degrees.
   Measured: the poured slab (round at the north end, square at the south, a run-up strip at its north-west corner), the faint line
   of the inner kerb, the stand (108 x 12 m with two passages cut into it), the walls, and the two glazed ramp roofs.
   Not known, so made up in the usual way: colours, football pitch, lane markings, seats, canopy, lamps, planting.

   Local frame: x to the north, z to the east, origin in the middle of the oval. */

const { straight: L, r: R, lanes, laneW } = TRACK, W = lanes * laneW + 0.5, OUT = R + W;
/** edges of the slab: west (sprint straight), east, south, and how far the run-up strip reaches north */
const WEST = -46, EAST = OUT + 0.3, SOUTH = -75, RUN = 47.5;
const STAND = { x0: -75.5, x1: 32.5, z0: -60, z1: -48, gaps: [-45, 1], gap: 2.15 };

/* Everything painted on the ground is drawn into the pictures of the ground. A picture keeps its lines whole from far away and lets snow
   cover them; thin strips of geometry broke up into dashes and stood out black in the snow. */
type Pen = CanvasRenderingContext2D;
const LINE = '#e6e3da', lane = (i: number) => 0.25 + i * laneW;
/** where the 100 m starts; it is run southwards from the strip in the north-west corner */
const START = -L / 2 + 60;

/** A picture of the rectangle x0..x1, z0..z1 (local metres): `ground` fills it, `marks` draws in metres. The mesh carries it 1 : 1. */
function sheet(x0: number, z0: number, x1: number, z1: number, px: number, ground: (g: Pen, w: number, h: number) => void, marks: (g: Pen) => void) {
  const k = px / (x1 - x0), { c, g } = canvas(px, Math.round((z1 - z0) * k)); ground(g, c.width, c.height); g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); marks(g);
  const map = toTex(c, { wrap: false }); return { map, uv: (geo: THREE.BufferGeometry) => { const p = geo.attributes.position, u = geo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) - x0) / (x1 - x0), 1 - (p.getZ(i) - z0) / (z1 - z0)); return geo; } };
}
/** the grain of a small tile, laid finely over a big picture */
const grain = (n: THREE.Texture, rx: number, ry: number) => { const t = n.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; return t; };

/** Rubber bleached evenly by a few summers; `m` metres of it across a picture w wide. */
const bleached = (m: number) => (g: Pen, w: number, h: number) => { const img = T.rubber().map.image as HTMLCanvasElement, t = w / m * 2; for (let x = 0; x < w; x += t) for (let y = 0; y < h; y += t) g.drawImage(img, x, y, t + 1, t + 1); g.fillStyle = 'rgba(122,92,82,0.45)'; g.fillRect(0, 0, w, h); };
/** a faint unevenness of tone over tens of metres, no spots */
const worn = (m: THREE.MeshStandardMaterial) => patch(m, 'worn', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n    diffuseColor.rgb *= 0.95 + 0.1 * (snowNoise(vSnowP.xz * 0.05) * 0.6 + snowNoise(vSnowP.xz * 0.21 + 9.0) * 0.4);'); });
const rubber = (map: THREE.Texture, normalMap: THREE.Texture) => worn(std({ map, normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.88 }));

/** All lines of the track, in metres. */
function trackMarks(g: Pen) {
  g.strokeStyle = g.fillStyle = LINE; g.lineWidth = 0.055; const h = L / 2, seg = (x0: number, z0: number, x1: number, z1: number) => { g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke(); };
  for (let i = 0; i <= lanes; i++) { const r = R + lane(i); g.beginPath(); g.moveTo(-h, -r); g.lineTo(h, -r); g.arc(h, 0, r, -Math.PI / 2, Math.PI / 2); g.lineTo(-h, r); g.arc(-h, 0, r, Math.PI / 2, Math.PI * 1.5); g.stroke(); seg(SOUTH + 4, -r, RUN - 1, -r); }
  const across = (s: number, i: number, n = 1) => { const [x0, z0] = onTrack(s, lane(i)), [x1, z1] = onTrack(s, lane(i + n)); seg(x0, z0, x1, z1); };
  across(0, 0, lanes); for (let i = 1; i < lanes; i++) across(2 * Math.PI * (i * laneW + 0.05), i); // finish, and the staggered starts of one lap
  g.lineWidth = 0.1; for (const x of [START, START - 100]) seg(x, -R - lane(0), x, -R - lane(lanes));
  g.font = 'bold 1px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < lanes; i++) for (const x of [START - 1, -h + 1]) { g.save(); g.translate(x, -R - lane(i) - laneW / 2); g.rotate(-Math.PI / 2); g.scale(0.8, 0.8); g.fillText(String(i + 1), 0, 0); g.restore(); }
}
const PL = 84, PW = 48; // the pitch
/** Lines of the football pitch, in metres. */
function pitchMarks(g: Pen) {
  g.strokeStyle = g.fillStyle = '#eeeee6'; g.lineWidth = 0.13; const arc = (x: number, z: number, r: number, a0: number, a1: number) => { g.beginPath(); g.arc(x, z, r, a0, a1); g.stroke(); }, dot = (x: number, z: number) => { g.beginPath(); g.arc(x, z, 0.14, 0, 7); g.fill(); };
  g.strokeRect(-PL / 2, -PW / 2, PL, PW); g.beginPath(); g.moveTo(0, -PW / 2); g.lineTo(0, PW / 2); g.stroke(); arc(0, 0, 7, 0, 2 * Math.PI); dot(0, 0);
  for (const s of [-1, 1]) { const x = s * PL / 2, a = Math.acos(3 / 7), m = s > 0 ? Math.PI : 0; for (const [d, w] of [[12, 28], [4.5, 13]]) g.strokeRect(Math.min(x, x - s * d), -w / 2, d, w); dot(x - s * 9, 0); arc(x - s * 9, 0, 7, m - a, m + a);
    for (const e of [-1, 1]) { const q = s > 0 ? (e > 0 ? Math.PI : Math.PI / 2) : (e > 0 ? -Math.PI / 2 : 0); arc(x, e * PW / 2, 0.8, q, q + Math.PI / 2); } }
}

/** distance along the inner kerb (0 at the south end of the west straight, running anticlockwise) and across the lanes → place */
function onTrack(s: number, off: number): [number, number, number] {
  const h = L / 2, arc = Math.PI * R, r = R + off, all = 2 * L + 2 * arc; s = ((s % all) + all) % all;
  // the west straight is run southwards, then round the south bend, up the east side and round the north bend
  if (s < arc) { const a = s / R; return [-h - Math.sin(a) * r, -Math.cos(a) * r, -a]; }
  if (s < arc + L) return [-h + (s - arc), r, Math.PI];
  if (s < 2 * arc + L) { const a = (s - arc - L) / R; return [h + Math.sin(a) * r, Math.cos(a) * r, Math.PI - a]; }
  return [h - (s - 2 * arc - L), -r, 0];
}
const LAP = 2 * L + 2 * Math.PI * R;

export function buildSports(root: THREE.Group) {
  const b = new Batch(), M = bmats();
  const flat = { cast: false }, box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, uv = 0, o: object = {}) => b.add(new THREE.BoxGeometry(w, h, d), m, mat4(x, y, z), uv ? { uv: 'box', uvScale: uv, ...o } : o);
  const plain = canvas(512), red = (bleached(2)(plain.g, 512, 512), rubber(toTex(plain.c), T.rubber().normal)), post = std({ color: 0xe9e8e2, roughness: 0.6, snow: 0.6 });

  /* ---- ground ---- */
  const cement = patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xb9b5ab, roughness: 0.9 }), 'floor', weatherFloor), g0 = T.grass('summer'), dull = canvas(1024), lawn = (() => { // rough grass, olive rather than emerald
    dull.g.drawImage(g0.map.image as HTMLCanvasElement, 0, 0, 1024, 1024); dull.g.fillStyle = 'rgba(112,104,74,0.5)'; dull.g.fillRect(0, 0, 1024, 1024); return std({ map: toTex(dull.c), normalMap: g0.normal, roughness: 0.95, envMapIntensity: 0.4 }); })();
  box(156, 0.1, 112, cement, -6.5, -0.02, -6.5, 3, flat);
  const slabShape = new THREE.Shape(); { const c = Math.asin(Math.min(1, 36 / EAST)); // shape y is minus z
    slabShape.moveTo(SOUTH, -EAST); slabShape.lineTo(L / 2, -EAST); slabShape.absarc(L / 2, 0, EAST, -Math.PI / 2, c, false); slabShape.lineTo(RUN, 36); slabShape.lineTo(RUN, -WEST); slabShape.lineTo(SOUTH, -WEST); slabShape.closePath(); }
  b.add(new THREE.ExtrudeGeometry(slabShape, { depth: 0.07, bevelEnabled: false, curveSegments: 64 }).rotateX(-Math.PI / 2), red, mat4(0, 0.02, 0), { uv: 'box', uvScale: 2, cast: false });
  // corners the slab leaves free in the north: bare earth on the satellite tile, grassed over here
  for (const e of [-1, 1]) { const s = new THREE.Shape(), x1 = 63, z = e < 0 ? 46 : 47.5; s.moveTo(e < 0 ? RUN + 1 : L / 2 + 6, -e * z); s.lineTo(x1, -e * z); s.lineTo(x1, -e * 16); s.absarc(L / 2, 0, EAST + 1, -e * Math.asin(16 / (EAST + 1)), -e * (e < 0 ? Math.asin(35 / (EAST + 1)) : Math.acos(6 / (EAST + 1))), e > 0); s.closePath();
    b.add(new THREE.ShapeGeometry(s, 32).rotateX(-Math.PI / 2), lawn, mat4(0, 0.1, 0), { uv: 'box', uvScale: 6, cast: false }); }

  /* ---- track: a ring that carries its lanes along, and at both ends of the sprint straight a sheet on which its lines cross those of the bend ---- */
  { const N = 256, pos: number[] = [], uv: number[] = [], idx: number[] = []; // the lap itself
    for (let i = 0; i <= N; i++) { for (const e of [0, 1]) { const [x, z] = onTrack(Math.min(i / N * LAP, LAP - 1e-6), e * W); pos.push(x, 0, z); uv.push(i / N * Math.round(LAP / 8), e); } if (i < N && (i + 1) / N * LAP > Math.PI * R) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { g.index!.array.reverse(); g.computeVertexNormals(); } const { c, g: q } = canvas(1024, 2048); bleached(8)(q, 1024, 2048); q.fillStyle = LINE; for (let i = 0; i <= lanes; i++) q.fillRect(0, (1 - lane(i) / W) * 2048 - 5.5, 1024, 11);
    b.add(g, rubber(toTex(c), grain(T.rubber().normal, 4, 5)), mat4(0, 0.1, 0), flat); }
  for (const [x0, z0, x1, z1, px] of [[SOUTH, WEST, -L / 2 + 2, EAST, 2560], [L / 2 - 2, WEST, RUN, -R + 0.05, 2048]]) {
    const w = x1 - x0, d = z1 - z0, S = sheet(x0, z0, x1, z1, px, bleached(w), trackMarks); b.add(S.uv(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)), rubber(S.map, grain(T.rubber().normal, w / 2, d / 2)), mat4(0, 0.112, 0), flat);
  }

  /* ---- football pitch: artificial turf, mown look in bands of six metres ---- */
  { const ri = R - 0.05, hx = L / 2 + ri, oval = new THREE.Shape(); oval.moveTo(-L / 2, -ri); oval.lineTo(L / 2, -ri); oval.absarc(L / 2, 0, ri, -Math.PI / 2, Math.PI / 2, false); oval.lineTo(-L / 2, ri); oval.absarc(-L / 2, 0, ri, Math.PI / 2, Math.PI * 1.5, false);
    const S = sheet(-hx, -ri, hx, ri, 4096, (g, w, h) => {
      const t = canvas(512); noiseFill(t.g, 512, 512, [82, 101, 63], [92, 112, 70], 16, 4, 111, 1); seed(29); speckle(t.g, 512, 512, 14000, ['#44623a', '#7f9a66'], 0.5, 1.1, 0.4); for (let x = 0; x < w; x += 512) for (let y = 0; y < h; y += 512) g.drawImage(t.c, x, y);
      const k = w / (2 * hx); g.fillStyle = 'rgba(18,40,16,0.13)'; for (let i = -9; i < 9; i += 2) g.fillRect((hx + i * 6) * k, 0, 6 * k, h);
    }, g => { pitchMarks(g); g.strokeStyle = '#c2beb4'; g.lineWidth = 0.16; g.beginPath(); g.moveTo(-L / 2, -ri); g.lineTo(L / 2, -ri); g.arc(L / 2, 0, ri, -Math.PI / 2, Math.PI / 2); g.lineTo(-L / 2, ri); g.arc(-L / 2, 0, ri, Math.PI / 2, Math.PI * 1.5); g.stroke(); });
    b.add(S.uv(new THREE.ShapeGeometry(oval, 64).rotateX(-Math.PI / 2)), std({ map: S.map, normalMap: grain(T.turf().normal, hx / 5, ri / 5), roughness: 0.95 }), mat4(0, 0.118, 0), flat); }
  const net = (() => { const { c, g } = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64); return std({ map: toTex(c), transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.8, snow: 0 }); })();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rod = (A: THREE.Vector3, B: THREE.Vector3, r: number, m: THREE.Material) => b.add(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), m, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize()), V(1, 1, 1)));
  const flagStaff = std({ color: 0xe8c22a, roughness: 0.5 }), flagCloth = std({ color: 0xd8281e, roughness: 0.8, side: THREE.DoubleSide, snow: 0 }); flagStaff.name = 'bendy_staff'; flagCloth.name = 'bendy_cloth'; // main.ts: nothing one stops at
  for (const s of [-1, 1]) {
    const x = s * PL / 2;
    for (const e of [-1, 1]) { rod(V(x, 0.11, e * PW / 2), V(x, 1.6, e * PW / 2), 0.018, flagStaff); b.add(new THREE.PlaneGeometry(0.42, 0.3), flagCloth, mat4(x + 0.21, 1.44, e * PW / 2), flat); }
    // goal: posts, bar, stays and a net of one sheet over the back
    const G = 3.66, X = (d: number) => x + s * (0.06 + d); for (const e of [-G, G]) { rod(V(X(0), 0.11, e), V(X(0), 2.55, e), 0.06, post); rod(V(X(0), 2.5, e), V(X(0.85), 2.45, e), 0.028, post); rod(V(X(0.85), 2.45, e), V(X(2), 0.13, e), 0.028, post); rod(V(X(0), 0.13, e), V(X(2), 0.13, e), 0.028, post); }
    rod(V(X(0), 2.5, -G - 0.05), V(X(0), 2.5, G + 0.05), 0.06, post); rod(V(X(2), 0.13, -G), V(X(2), 0.13, G), 0.028, post);
    const p: number[] = [], uv: number[] = [], quad = (q: number[][], w: number, h: number) => { const U = [[0, 0], [w, 0], [w, h], [0, h]]; for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...q[i]); uv.push(U[i][0] / 0.12, U[i][1] / 0.12); } };
    quad([[X(0), 2.5, -G], [X(0), 2.5, G], [X(0.85), 2.45, G], [X(0.85), 2.45, -G]], 7.3, 0.85); quad([[X(0.85), 2.45, -G], [X(0.85), 2.45, G], [X(2), 0.13, G], [X(2), 0.13, -G]], 7.3, 2.6); for (const e of [-G, G]) { quad([[X(0), 0.13, e], [X(0.85), 0.13, e], [X(0.85), 2.45, e], [X(0), 2.5, e]], 0.85, 2.35); quad([[X(0.85), 0.13, e], [X(2), 0.13, e], [X(2), 0.13, e], [X(0.85), 2.45, e]], 1.15, 2.35); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); b.add(g, net, undefined, flat);
  }

  stand(b);
  surroundings(b);
  yards(root);

  const g = b.build('sports'); g.position.set(wx(TRACK.sx), 0, wz(TRACK.sy)); g.rotation.y = TRACK.ry; g.traverse(o => { o.matrixAutoUpdate = true; }); root.add(g);
  // The pictures were made from the earlier model of the ground (another turn, a deeper stand). What they show of it must not be painted
  // onto this one or onto the houses behind it, so while they are laid out the old shapes stand in: ground, stand, canopy, fences.
  const here = mat4(wx(TRACK.sx), 0, wz(TRACK.sy), TRACK.ry);
  const F0 = mat4(wx(345.5), 0, wz(81), Math.PI / 2 - 0.08), old = (F: THREE.Matrix4, ry: number, x0: number, z0: number, x1: number, z1: number, h: number, y = 0) => { const e = F.clone().multiply(mat4((x0 + x1) / 2, 0, (z0 + z1) / 2)).elements; pictured.push({ x: e[12], z: e[14], w: x1 - x0, h, d: z1 - z0, y, ry }); }, r0 = Math.PI / 2 - 0.08;
  old(here, TRACK.ry, -84, -62, 71, 49, 2.2); old(here, TRACK.ry, STAND.x0 - 0.5, STAND.z0 - 0.4, STAND.x1 + 0.5, STAND.z1 + 1.5, 9); old(F0, r0, -62.5, -64.5, 46.5, -43.2, 7.8); old(F0, r0, -34.5, -55.8, 18.5, -43.8, 4.2, 7.4);
  old(here, TRACK.ry, 34.5, -60, 61, -47, 7.5); old(here, TRACK.ry, -59, 47.5, -24, 60, 7.5); old(here, TRACK.ry, -50, -63.5, 6, -44, 8, 6.4); // the ramp roofs and the new canopy
  for (const s of [-1, 1]) { const a = s * (PL / 2 - 0.8), z = s * (PL / 2 + 3.2); old(here, TRACK.ry, Math.min(a, z), -5.2, Math.max(a, z), 5.2, 5); } // the goals: painted over with turf they went dark and darkened the grass around
  old(F0, r0, 69.8, -65.5, 70.2, 44.5, 3.6); old(F0, r0, -70.2, -65.5, -69.8, 44.5, 3.6); old(F0, r0, -70, 44.3, 70, 44.7, 3.6);
}

/** The stand: eleven rows on a concrete frame, two passages at ground level (as on the satellite tile), rooms underneath facing west. */
function stand(b: Batch) {
  const M = bmats(), { x0, x1, z0, z1, gaps, gap } = STAND, len = x1 - x0, mid = (x0 + x1) / 2, N = 11, TR = 0.8, UP = 0.4, F = 1.0, walk = 1.3; // tread, rise, height of the front wall, walkway behind it
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, uv = 0, o: object = {}) => b.add(new THREE.BoxGeometry(w, h, d), m, mat4(x, y, z), uv ? { uv: 'box', uvScale: uv, ...o } : o);
  const wall = wallMat('white'), seat = std({ color: 0x8c3a34, roughness: 0.5, snow: 0.8 }), rail = M.steel, top = F + N * UP, back = z1 - walk - N * TR; // back: where the rear walkway starts
  /** stretches of a row: the lower eight stop at the passages */
  const runs = (i: number) => { const r: [number, number][] = []; let p = x0; if (i < 8) for (const g of gaps) { r.push([p, g - gap - 0.2]); p = g + gap + 0.2; } r.push([p, x1]); return r; };
  const slab = (a: number, c: number, y0: number, y1: number, zf: number, zb: number) => box(c - a, y1 - y0, zf - zb, M.concrete, (a + c) / 2, (y0 + y1) / 2, (zf + zb) / 2, 2);
  for (const [a, c] of runs(0)) { slab(a, c, 0, F, z1, z1 - walk); for (let x = a + 0.05; x <= c; x += Math.max(1, (c - a - 0.1) / Math.max(1, Math.round((c - a) / 1.8)))) box(0.045, 1.0, 0.045, rail, x, F + 0.5, z1 - 0.08); for (const y of [0.5, 1.0]) box(c - a, 0.045, 0.045, rail, (a + c) / 2, F + y, z1 - 0.08, 0, { cast: false }); }
  // seat: a shell of two boards, one mould for all
  const shell = (() => { const q = new THREE.BoxGeometry(0.42, 0.05, 0.36), r = new THREE.BoxGeometry(0.42, 0.3, 0.04); r.rotateX(-0.2); r.translate(0, 0.18, -0.19); return [q, r]; })();
  const stairs: number[] = []; for (const [a, c] of [[x0, gaps[0]], [gaps[0], gaps[1]], [gaps[1], x1]]) { const n = Math.round((c - a) / 11); for (let k = 0; k <= n; k++) stairs.push(a + (c - a) * k / n + (k === 0 && a === x0 ? 0.7 : k === n && c === x1 ? -0.7 : 0)); }
  const ROST = 5.2, rostrum = (gaps[0] + gaps[1]) / 2; // the platform in the middle takes the place of five rows
  for (let i = 0; i < N; i++) {
    const zf = z1 - walk - i * TR, h = F + (i + 1) * UP;
    for (const [a, c] of runs(i)) slab(a, c, i < 8 ? 0 : h - 0.9, h, zf, zf - TR);
    for (let x = x0 + 0.4; x < x1 - 0.2; x += 0.5) {
      if (stairs.some(s => Math.abs(s - x) < 0.85) || (i < 8 && gaps.some(g => Math.abs(g - x) < gap + 0.45)) || (i < 5 && Math.abs(x - rostrum) < ROST + 0.35)) continue;
      for (const s of shell) b.add(s, seat, mat4(x, h + 0.33, zf - 0.5), { cast: false }); b.add(new THREE.BoxGeometry(0.05, 0.31, 0.2), M.darkRail, mat4(x, h + 0.15, zf - 0.55), { cast: false });
    }
    // half steps in the gangways
    for (const s of stairs) if (!(i < 8 && gaps.some(g => Math.abs(g - s) < gap + 0.9)) && !(i < 5 && Math.abs(s - rostrum) < ROST)) box(1.2, UP / 2, 0.34, M.tileWhite, s, h - UP / 2 - UP / 4, zf + 0.17, 1, { cast: false });
  }
  { const zb = z1 - walk - 5 * TR, h = F + 5 * UP + 0.1; box(ROST * 2, h, z1 - walk - zb + 0.4, wall, rostrum, h / 2, (z1 - walk + 0.4 + zb) / 2, 6); box(ROST * 2 + 0.2, 0.1, z1 - walk - zb + 0.6, M.granite, rostrum, h + 0.05, (z1 - walk + 0.5 + zb) / 2, 2.4); box(ROST * 2, 0.95, 0.12, wall, rostrum, h + 0.55, z1 - walk + 0.3, 6); box(7, 0.76, 0.6, std({ color: 0x8a1c16, roughness: 0.8 }), rostrum, h + 0.48, z1 - walk - 1.6); }
  // rear walkway over the rooms, its parapet, the end walls that step with the rows
  slab(x0, x1, top - 0.9, top, back, z0); box(len, 1.1, 0.2, wall, mid, top + 0.55, z0 + 0.1, 6); box(len + 0.2, 0.08, 0.32, M.granite, mid, top + 1.14, z0 + 0.1, 2.4);
  for (const x of [x0 - 0.12, x1 + 0.12]) { const s = new THREE.Shape(); s.moveTo(-z1, 0); s.lineTo(-z1, F + 1); s.lineTo(-z1 + walk, F + 1); s.lineTo(-back, top + 1.1); s.lineTo(-z0, top + 1.1); s.lineTo(-z0, 0); s.closePath(); b.add(new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false }).rotateY(Math.PI / 2), wall, mat4(x - 0.12, 0, 0), { uv: 'box', uvScale: 6 }); }
  // passages: white cheeks above the rows, a dark throat behind
  for (const g of gaps) {
    for (const e of [-1, 1]) { const s = new THREE.Shape(), zb = z1 - walk - 8 * TR; s.moveTo(-z1, 0); s.lineTo(-z1, F + 1.0); s.lineTo(-z1 + walk, F + 1.0); s.lineTo(-zb, F + 8 * UP + 1.0); s.lineTo(-zb, 0); s.closePath(); b.add(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }).rotateY(Math.PI / 2), wall, mat4(g + e * (gap + 0.1) - 0.1, 0, 0), { uv: 'box', uvScale: 6 }); }
    const zb = z1 - walk - 8 * TR, h = F + 8 * UP; box(gap * 2, h - 2.5, 0.25, wall, g, 2.5 + (h - 2.5) / 2 + 0.02, zb - 0.1, 6); box(gap * 2, 2.5, 0.1, M.darkRail, g, 1.25, z0 + 3.2); for (const y of [0.55, 1.05]) box(gap * 2, 0.045, 0.045, rail, g, h + y, zb + 0.05, 0, { cast: false }); box(gap * 2, 0.04, z1 - zb, M.granite, g, 0.06, (z1 + zb) / 2, 2.4, { cast: false });
  }
  // west side: a plain rendered wall with the windows and doors of the rooms under the rows
  box(len, top, 0.3, wall, mid, top / 2, z0 - 0.02, 6); box(len + 0.2, 0.5, 0.36, M.granite, mid, 0.25, z0 - 0.02, 2.4); box(len + 0.1, 0.22, 0.42, M.tileWhite, mid, 3.5, z0 - 0.04, 1);
  for (let i = 0; i < 27; i++) { const x = x0 + 2 + i * 4, door = i % 4 === 1; if (door) { box(1.7, 2.4, 0.08, M.darkRail, x, 1.25, z0 - 0.2, 0, { cast: false }); box(2.1, 0.12, 0.9, M.tileWhite, x, 2.72, z0 - 0.5, 1); } else { box(2, 1.5, 0.06, M.darkGlass, x, 1.85, z0 - 0.19, 0, { cast: false }); for (const k of [-1, 0, 1]) box(0.06, 1.5, 0.08, M.rail, x + k * 0.98, 1.85, z0 - 0.21, 0, { cast: false }); for (const k of [-0.74, 0.74]) box(2.1, 0.06, 0.12, M.tileWhite, x, 1.85 + k, z0 - 0.21, 1, { cast: false }); } }

  // canopy over the middle third: columns on the rear walkway, tapering arms, white sheet with ribs
  const a = gaps[0], c = gaps[1], sheet = std({ color: 0xe6e8e6, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide }), steel = std({ color: 0xdcdfe0, roughness: 0.45, metalness: 0.35, snow: 0.3 }), PITCH = 0.09, zc = (z0 + z1) / 2 + 0.1, depth = 12.4, ry = (z: number) => 10.1 + (z - zc) * PITCH;
  b.add(new THREE.BoxGeometry(c - a + 2, 0.07, depth), sheet, mat4((a + c) / 2, 10.1, zc, 0, 1, 1, 1, -Math.atan(PITCH)));
  for (let x = a - 0.9; x <= c + 0.95; x += 0.45) b.add(new THREE.BoxGeometry(0.04, 0.05, depth), sheet, mat4(x, 10.155, zc, 0, 1, 1, 1, -Math.atan(PITCH)), { cast: false });
  for (const z of [z0 - 0.05, z1 + 0.25]) box(c - a + 2.1, 0.34, 0.1, steel, (a + c) / 2, ry(z) - 0.06, z);
  for (let k = 0; k <= 6; k++) { const x = a + (c - a) * k / 6, zp = z0 + 0.9; b.add(new THREE.CylinderGeometry(0.16, 0.2, ry(zp) - top, 16), steel, mat4(x, (ry(zp) + top) / 2, zp)); box(0.5, 0.05, 0.5, steel, x, top + 0.03, zp);
    const s = new THREE.Shape(); s.moveTo(-(z0 + 0.1), ry(z0) - 0.1); s.lineTo(-zp, ry(zp) - 0.9); s.lineTo(-(z1 + 0.1), ry(z1) - 0.28); s.lineTo(-(z1 + 0.1), ry(z1) - 0.05); s.closePath(); b.add(new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false }).rotateY(Math.PI / 2), steel, mat4(x - 0.07, 0, 0)); }
  for (let i = 1; i < 7; i++) { const z = z0 + i * 1.75; box(c - a + 1.8, 0.12, 0.08, steel, (a + c) / 2, ry(z) - 0.1, z, 0, { cast: false }); }
}

/** Open ground of the neighbours north and west of the wall. The pictures only graze it and smeared house fronts across it, so it gets
    plain concrete slabs of its own (made up: the satellite tile ends at the wall) and the pictures are kept off. */
function yards(root: THREE.Group) {
  const { c, g } = canvas(1024), b = new Batch(), k = 1024 / 10; g.drawImage(T.concrete().map.image as HTMLCanvasElement, 0, 0, 1024, 1024); g.fillStyle = 'rgba(158,155,147,0.55)'; g.fillRect(0, 0, 1024, 1024);
  for (const [x, y, d] of [[0, 0, 0.02], [5, 0, -0.015], [0, 5, -0.01], [5, 5, 0.01]]) { g.fillStyle = d > 0 ? `rgba(255,255,255,${d})` : `rgba(0,0,0,${-d})`; g.fillRect(x * k, y * k, 5 * k, 5 * k); }
  g.strokeStyle = 'rgba(70,68,62,0.55)'; g.lineWidth = 2; for (const v of [0, 5, 10]) { g.beginPath(); g.moveTo(v * k, 0); g.lineTo(v * k, 1024); g.moveTo(0, v * k); g.lineTo(1024, v * k); g.stroke(); }
  const slabs = std({ map: toTex(c), normalMap: T.concrete().normal, normalScale: new THREE.Vector2(0.4, 0.4), color: 0xb4b1a9, roughness: 0.92 }), road = std({ map: T.asphalt().map, normalMap: T.asphalt().normal, roughness: 0.95 });
  for (const [x0, y0, x1, y1] of [[332, -21.5, 398, 5], [250, -7, 287, 41]]) {
    const w = x1 - x0, d = y1 - y0, x = wx((x0 + x1) / 2), z = wz((y0 + y1) / 2); b.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), slabs, mat4(x, -0.025, z), { uv: 'box', uvScale: 10, cast: false }); pictured.push({ x, z, w, h: 1.5, d });
  }
  // the lane along the outside of the north wall, dark on the satellite tile
  { const m = mat4(wx(TRACK.sx), 0, wz(TRACK.sy), TRACK.ry).multiply(mat4(69.5, 0, 0)), e = m.elements; b.add(new THREE.PlaneGeometry(7, 104).rotateX(-Math.PI / 2), road, m.clone().multiply(mat4(0, 0.005, 0)), { uv: 'box', uvScale: 4, cast: false }); pictured.push({ x: e[12], z: e[14], w: 7, h: 1.5, d: 104, ry: TRACK.ry }); }
  root.add(b.build('sports_yards'));
}

/** Walls, fence, planting, ramp roofs and lamps. */
function surroundings(b: Batch) {
  const M = bmats(), render = plaster(0xdcdad3), brick = std({ map: T.greyBrick().map, normalMap: T.greyBrick().normal, color: 0xd8d4cc, roughness: 0.9 });
  const run = (x0: number, za: number, x1: number, zb: number, h: number, mat: THREE.Material, uv: number, piers = 0, side = 1) => {
    const len = Math.hypot(x1 - x0, zb - za), F = mat4((x0 + x1) / 2, 0, (za + zb) / 2, -Math.atan2(zb - za, x1 - x0)); // along local x
    b.add(new THREE.BoxGeometry(len, h, 0.24), mat, F.clone().multiply(mat4(0, h / 2, 0)), { uv: 'box', uvScale: uv }); b.add(new THREE.BoxGeometry(len + 0.1, 0.1, 0.36), M.granite, F.clone().multiply(mat4(0, h + 0.05, 0)), { uv: 'box', uvScale: 2.4 });
    if (piers) for (let k = -len / 2 + piers / 2; k < len / 2; k += piers) b.add(new THREE.BoxGeometry(0.3, h * 0.8, 0.9), mat, F.clone().multiply(mat4(k, h * 0.4, side * 0.5)), { uv: 'box', uvScale: uv });
  };
  run(65.5, -52, 69.6, 48, 2.6, render, 6, 3.5, 1);               // white wall with buttresses along the north
  run(SOUTH - 1.2, -40, SOUTH - 1.2, 31, 2.4, render, 6); run(SOUTH - 1.2, 37, SOUTH - 1.2, 47, 2.4, render, 6); run(SOUTH - 8.7, -45, SOUTH - 1.2, -40, 2.4, render, 6); // south, with the opening near its east end and the splay at the way in
  run(STAND.x0 - 1, STAND.z0 - 1.6, 62, STAND.z0 - 1.6, 2.4, brick, 1.2);   // boundary behind the stand
  // green framed mesh on the east edge, as the old sports ground had
  const mesh = (() => { const { c, g } = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = '#2c5a45'; g.lineWidth = 7; g.strokeRect(0, 0, 64, 64); return std({ map: toTex(c), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, snow: 0 }); })(), post = std({ color: 0x24503d, roughness: 0.5, metalness: 0.3, snow: 0.2 });
  const fence = (x0: number, za: number, x1: number, zb: number) => { const len = Math.hypot(x1 - x0, zb - za), F = mat4((x0 + x1) / 2, 0, (za + zb) / 2, -Math.atan2(zb - za, x1 - x0)), n = Math.round(len / 3); b.add(new THREE.PlaneGeometry(len, 2.9), mesh, F.clone().multiply(mat4(0, 1.6, 0)), { uvScale: [len / 0.06, 2.9 / 0.06], cast: false });
    for (let i = 0; i <= n; i++) b.add(new THREE.BoxGeometry(0.07, 3.1, 0.07), post, F.clone().multiply(mat4(-len / 2 + len * i / n, 1.55, 0))); for (const y of [0.16, 1.6, 3.05]) b.add(new THREE.BoxGeometry(len, 0.05, 0.05), post, F.clone().multiply(mat4(0, y, 0)), { cast: false }); };
  const ez = EAST + 0.5; fence(SOUTH - 1, ez, 62.5, ez + 1.6);
  // drain and planted strip outside it
  b.add(new THREE.BoxGeometry(137, 0.06, 0.35), M.darkRail, mat4(SOUTH + 68, 0.03, EAST + 0.18), { cast: false });

  // two ramp roofs of greenish polycarbonate on steel hoops (north-west and south-east); what they cover is a guess
  const poly = std({ color: 0x86aba6, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.72, side: THREE.DoubleSide, snow: 0.6 }), hoop = std({ color: 0x9aa6a6, roughness: 0.4, metalness: 0.7, snow: 0.2 });
  for (const [x0, x1, z, w] of [[37.5, 58.5, -53.7, 7], [-55, -27.5, 53.4, 6]]) {
    const len = x1 - x0, x = (x0 + x1) / 2, ang = 1.05, r = w / 2 / Math.sin(ang), top = 2.7 - r * Math.cos(ang);
    // the cylinder lies along x, its open arc upwards
    { const p: number[] = []; for (let i = 0; i < 20; i++) { const a0 = -ang + 2 * ang * i / 20, a1 = -ang + 2 * ang * (i + 1) / 20, P = (a: number, xx: number) => [xx, top + r * Math.cos(a), z + r * Math.sin(a)]; for (const q of [P(a0, x0), P(a1, x0), P(a1, x1), P(a0, x0), P(a1, x1), P(a0, x1)]) p.push(...q); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); b.add(g, poly); }
    const n = Math.round(len / 2.1); for (let i = 0; i <= n; i++) { const xx = x0 + len * i / n; b.add(new THREE.TorusGeometry(r, 0.045, 6, 20, 2 * ang).rotateZ(Math.PI / 2 - ang).rotateY(Math.PI / 2), hoop, mat4(xx, top, z)); for (const e of [-1, 1]) if (i % 2 === 0) b.add(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 10), hoop, mat4(xx, 1.7, z + e * w / 2)); }
    for (const e of [-1, 1]) { b.add(new THREE.BoxGeometry(len, 0.75, 0.24), render, mat4(x, 0.38, z + e * w / 2), { uv: 'box', uvScale: 6 }); b.add(new THREE.BoxGeometry(len, 0.08, 0.08), hoop, mat4(x, 2.7, z + e * w / 2)); }
    b.add(new THREE.BoxGeometry(0.24, 2.6, w), render, mat4(x < 0 ? x0 : x1, 1.3, z), { uv: 'box', uvScale: 6 });
  }

  // lamp masts: ladder, platform and a frame of six lamps
  const lamp = std({ color: 0xf4f6f6, emissive: 0xfff4dd, emissiveIntensity: 0, roughness: 0.3 }); withNightEmissive(lamp, 6);
  for (const [x, z, s] of [[-52, STAND.z0 - 0.75, 1], [40, STAND.z0 + 13.2, 1], [-52, EAST + 1.6, -1], [26, EAST + 2.2, -1]]) {
    b.add(new THREE.CylinderGeometry(0.16, 0.32, 21, 14), M.steel, mat4(x, 10.5, z)); b.add(new THREE.BoxGeometry(0.9, 0.5, 0.9), M.concrete, mat4(x, 0.2, z), { uv: 'box', uvScale: 2 }); for (const dy of [0, 1.0]) b.add(new THREE.BoxGeometry(3.4, 0.09, 0.09), M.steel, mat4(x, 20.4 + dy, z + s * 0.2));
    for (const dy of [0, 1.0]) for (const k of [-1.2, 0, 1.2]) { const F = mat4(x + k, 20.4 + dy, z + s * 0.42, s > 0 ? 0 : Math.PI, 1, 1, 1, 0.6); b.add(new THREE.BoxGeometry(0.72, 0.56, 0.2), M.darkRail, F); b.add(new THREE.BoxGeometry(0.64, 0.48, 0.03), lamp, F.clone().multiply(mat4(0, 0, 0.11)), { cast: false }); }
  }
}

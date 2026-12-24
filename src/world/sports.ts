import * as THREE from 'three';
import { Batch, mat4 } from '../core/batch';
import { globalUniforms, std, withNightEmissive } from '../core/materials';
import { T, canvas, toTex } from '../core/textures';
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

/** Rubber bleached by a few summers. With `lines` the picture runs across all lanes (v) and 8 m along them (u): painted lines in a
    texture stay whole from far away, thin strips of geometry would break up. */
function rubber(lines: boolean) {
  const S = lines ? 2048 : 512, { c, g } = canvas(lines ? 1024 : 512, S), n = lines ? [4, 5] : [1, 1], img = T.rubber().map.image as HTMLCanvasElement;
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) g.drawImage(img, i * c.width / n[0], j * S / n[1], c.width / n[0] + 1, S / n[1] + 1);
  g.fillStyle = 'rgba(122,92,82,0.45)'; g.fillRect(0, 0, c.width, S);
  if (lines) { g.fillStyle = '#e6e3da'; for (let i = 0; i <= lanes; i++) g.fillRect(0, (1 - (0.25 + i * laneW) / W) * S - 6, c.width, 12); }
  const m = std({ map: toTex(c), roughness: 0.88 }); if (!lines) { m.normalMap = T.rubber().normal; m.normalScale.set(0.6, 0.6); }
  return patch(m, 'floor', weatherFloor);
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

/** painted lines lie a hair above the ground; the offset keeps them whole from far away */
const line = () => { const m = std({ color: 0xe4e2da, roughness: 0.75 }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -24;
  return patch(m, 'line', sh => { sh.uniforms.uSnowy = globalUniforms.uSnow; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSnowy;').replace('#include <begin_vertex>', '#include <begin_vertex>\n    transformed.y -= 0.2 * step(0.35, uSnowy); // buried when snow lies'); }); };

export function buildSports(root: THREE.Group) {
  const b = new Batch(), M = bmats();
  const flat = { cast: false }, box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, uv = 0, o: object = {}) => b.add(new THREE.BoxGeometry(w, h, d), m, mat4(x, y, z), uv ? { uv: 'box', uvScale: uv, ...o } : o);
  const red = rubber(false), white = line(), post = std({ color: 0xe9e8e2, roughness: 0.6, snow: 0.6 }), curb = std({ color: 0xc9c6be, roughness: 0.75, map: T.concrete().map });

  /* ---- ground ---- */
  const cement = patch(std({ map: T.concrete().map, normalMap: T.concrete().normal, color: 0xb9b5ab, roughness: 0.9 }), 'floor', weatherFloor), g0 = T.grass('summer'), lawn = std({ map: g0.map, normalMap: g0.normal, roughness: 0.95, envMapIntensity: 0.4 });
  box(156, 0.1, 112, cement, -6.5, -0.02, -6.5, 3, flat);
  const slabShape = new THREE.Shape(); { const c = Math.asin(Math.min(1, 36 / EAST)); // shape y is minus z
    slabShape.moveTo(SOUTH, -EAST); slabShape.lineTo(L / 2, -EAST); slabShape.absarc(L / 2, 0, EAST, -Math.PI / 2, c, false); slabShape.lineTo(RUN, 36); slabShape.lineTo(RUN, -WEST); slabShape.lineTo(SOUTH, -WEST); slabShape.closePath(); }
  b.add(new THREE.ExtrudeGeometry(slabShape, { depth: 0.07, bevelEnabled: false, curveSegments: 64 }).rotateX(-Math.PI / 2), red, mat4(0, 0.02, 0), { uv: 'box', uvScale: 2, cast: false });
  // corners the slab leaves free in the north: bare earth on the satellite tile, grassed over here
  for (const e of [-1, 1]) { const s = new THREE.Shape(), x1 = 63, z = e < 0 ? 46 : 47.5; s.moveTo(e < 0 ? RUN + 1 : L / 2 + 6, -e * z); s.lineTo(x1, -e * z); s.lineTo(x1, -e * 16); s.absarc(L / 2, 0, EAST + 1, -e * Math.asin(16 / (EAST + 1)), -e * (e < 0 ? Math.asin(35 / (EAST + 1)) : Math.acos(6 / (EAST + 1))), e > 0); s.closePath();
    b.add(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 32 }).rotateX(-Math.PI / 2), lawn, mat4(0, 0.02, 0), { uv: 'box', uvScale: 6, cast: false }); }

  /* ---- markings: every line is a thin strip that follows the track ---- */
  const strip = (pts: [number, number][], w: number, m: THREE.Material, y: number) => {
    const p: number[] = []; for (let i = 0; i + 1 < pts.length; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], q = (k: number) => { const a = pts[Math.max(0, k - 1)], c = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [-(c[1] - a[1]) / l * w / 2, (c[0] - a[0]) / l * w / 2]; }, [ax, az] = q(i), [cx, cz] = q(i + 1);
      p.push(x0 + ax, y, z0 + az, x1 + cx, y, z1 + cz, x0 - ax, y, z0 - az, x1 + cx, y, z1 + cz, x1 - cx, y, z1 - cz, x0 - ax, y, z0 - az); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); b.add(g, m, undefined, flat);
  };
  const lap = (off: number) => Array.from({ length: 193 }, (_, i): [number, number] => { const [x, z] = onTrack(i / 192 * LAP, off); return [x, z]; });
  { const N = 256, pos: number[] = [], uv: number[] = [], idx: number[] = []; // the lap itself
    for (let i = 0; i <= N; i++) { for (const e of [0, 1]) { const [x, z] = onTrack(Math.min(i / N * LAP, LAP - 1e-6), e * W); pos.push(x, 0, z); uv.push(i / N * Math.round(LAP / 8), e); } if (i < N) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { g.index!.array.reverse(); g.computeVertexNormals(); } b.add(g, rubber(true), mat4(0, 0.1, 0), flat); }
  const lane = (i: number) => 0.25 + i * laneW;
  for (let i = 0; i <= lanes; i++) { strip([[SOUTH + 4, -R - lane(i)], [-L / 2, -R - lane(i)]], 0.1, white, 0.125); strip([[L / 2, -R - lane(i)], [RUN - 1, -R - lane(i)]], 0.1, white, 0.125); }
  const across = (s: number, i: number, n = 1, w = 0.075) => { const [x0, z0] = onTrack(s, lane(i)), [x1, z1] = onTrack(s, lane(i + n)); strip([[x0, z0], [x1, z1]], w, white, 0.127); };
  across(0, 0, lanes, 0.08); // finish: the south end of the west straight
  for (let i = 1; i < lanes; i++) across(2 * Math.PI * (i * laneW + 0.05), i); // staggered starts of one lap
  const START = -L / 2 + 60; for (const x of [START, START - 100]) strip([[x, -R - lane(0)], [x, -R - lane(lanes)]], 0.1, white, 0.128); // 100 m, run southwards from the strip in the north-west corner
  for (let i = 0; i < lanes; i++) { const { c, g } = canvas(64, 96); g.clearRect(0, 0, 64, 96); g.fillStyle = '#f2f1ea'; g.font = 'bold 92px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 32, 52);
    const m = std({ map: toTex(c), transparent: true, alphaTest: 0.4, roughness: 0.75 }), n = new THREE.PlaneGeometry(0.5, 0.75).rotateX(-Math.PI / 2); for (const x of [START - 1, -L / 2 + 1]) b.add(n, m, mat4(x, 0.13, -R - lane(i) - laneW / 2, Math.PI / 2), flat); }
  strip(lap(0), 0.09, curb, 0.15);

  /* ---- football pitch ---- */
  const turf = std({ map: T.turf().map, normalMap: T.turf().normal, roughness: 0.95, color: 0xf0f0e6 }), PL = 84, PW = 48, y = 0.15;
  const oval = new THREE.Shape(), ri = R - 0.05; oval.moveTo(-L / 2, -ri); oval.lineTo(L / 2, -ri); oval.absarc(L / 2, 0, ri, -Math.PI / 2, Math.PI / 2, false); oval.lineTo(-L / 2, ri); oval.absarc(-L / 2, 0, ri, Math.PI / 2, Math.PI * 1.5, false);
  b.add(new THREE.ShapeGeometry(oval, 64).rotateX(-Math.PI / 2), turf, mat4(0, 0.11, 0), { uv: 'box', uvScale: [10, 10], cast: false });
  // mown in stripes of five metres, in step with those of the texture
  { const dark = std({ map: T.turf().map, normalMap: T.turf().normal, roughness: 0.95, color: 0xc4ceb4 }), reach = (x: number) => Math.sqrt(ri * ri - Math.max(0, Math.abs(x) - L / 2) ** 2) - 0.02;
    for (let k = -6; k <= 4; k++) { const x0 = Math.max(k * 10 + 5, 0.6 - L / 2 - ri), x1 = Math.min(k * 10 + 10, L / 2 + ri - 0.6), n = 12, p: number[] = []; for (let i = 0; i < n; i++) { const a = x0 + (x1 - x0) * i / n, c = x0 + (x1 - x0) * (i + 1) / n, A = reach(a), C = reach(c); p.push(a, 0, A, c, 0, C, c, 0, -C, a, 0, A, c, 0, -C, a, 0, -A); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); b.add(g, dark, mat4(0, 0.122, 0), { uv: 'box', uvScale: [10, 10], cast: false }); } }
  const ln = (...p: [number, number][]) => strip(p, 0.2, white, y), arc = (cx: number, cz: number, r: number, a0: number, a1: number, n = 40) => ln(...Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; })), dot = (x: number, z: number) => b.add(new THREE.CircleGeometry(0.12, 16).rotateX(-Math.PI / 2), white, mat4(x, y, z), flat);
  for (const e of [-1, 1]) { ln([-PL / 2, e * PW / 2], [PL / 2, e * PW / 2]); ln([e * PL / 2, -PW / 2], [e * PL / 2, PW / 2]); }
  ln([0, -PW / 2], [0, PW / 2]); arc(0, 0, 7, 0, 2 * Math.PI, 64); dot(0, 0);
  const net = (() => { const { c, g } = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64); return std({ map: toTex(c), transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.8, snow: 0 }); })();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rod = (A: THREE.Vector3, B: THREE.Vector3, r: number, m: THREE.Material) => b.add(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), m, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize()), V(1, 1, 1)));
  const flagStaff = std({ color: 0xe8c22a, roughness: 0.5 }), flagCloth = std({ color: 0xd8281e, roughness: 0.8, side: THREE.DoubleSide, snow: 0 });
  for (const s of [-1, 1]) {
    const x = s * PL / 2; for (const [d, w] of [[12, 28], [4.5, 13]]) { ln([x, -w / 2], [x - s * d, -w / 2], [x - s * d, w / 2], [x, w / 2]); } dot(x - s * 9, 0);
    { const a = Math.acos(3 / 7), m = s > 0 ? Math.PI : 0; arc(x - s * 9, 0, 7, m - a, m + a, 24); }
    for (const e of [-1, 1]) { const c = s > 0 ? Math.PI : 0, q = -s * e * Math.PI / 2; arc(x, e * PW / 2, 0.8, c, c + (q > 0 === s > 0 ? 1 : -1) * Math.PI / 2 * 1, 10); rod(V(x, 0.11, e * PW / 2), V(x, 1.6, e * PW / 2), 0.018, flagStaff); b.add(new THREE.PlaneGeometry(0.42, 0.3), flagCloth, mat4(x + 0.21, 1.44, e * PW / 2), flat); }
    // goal: posts, bar, stays and a net of one sheet over the back
    const G = 3.66, X = (d: number) => x + s * (0.06 + d); for (const e of [-G, G]) { rod(V(X(0), 0.11, e), V(X(0), 2.55, e), 0.06, post); rod(V(X(0), 2.5, e), V(X(0.85), 2.45, e), 0.028, post); rod(V(X(0.85), 2.45, e), V(X(2), 0.13, e), 0.028, post); rod(V(X(0), 0.13, e), V(X(2), 0.13, e), 0.028, post); }
    rod(V(X(0), 2.5, -G - 0.05), V(X(0), 2.5, G + 0.05), 0.06, post); rod(V(X(2), 0.13, -G), V(X(2), 0.13, G), 0.028, post);
    const p: number[] = [], uv: number[] = [], quad = (q: number[][], w: number, h: number) => { const U = [[0, 0], [w, 0], [w, h], [0, h]]; for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...q[i]); uv.push(U[i][0] / 0.12, U[i][1] / 0.12); } };
    quad([[X(0), 2.5, -G], [X(0), 2.5, G], [X(0.85), 2.45, G], [X(0.85), 2.45, -G]], 7.3, 0.85); quad([[X(0.85), 2.45, -G], [X(0.85), 2.45, G], [X(2), 0.13, G], [X(2), 0.13, -G]], 7.3, 2.6); for (const e of [-G, G]) { quad([[X(0), 0.13, e], [X(0.85), 0.13, e], [X(0.85), 2.45, e], [X(0), 2.5, e]], 0.85, 2.35); quad([[X(0.85), 0.13, e], [X(2), 0.13, e], [X(2), 0.13, e], [X(0.85), 2.45, e]], 1.15, 2.35); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); b.add(g, net, undefined, flat);
  }

  stand(b);
  surroundings(b);

  const g = b.build('sports'); g.position.set(wx(TRACK.sx), 0, wz(TRACK.sy)); g.rotation.y = TRACK.ry; g.traverse(o => { o.matrixAutoUpdate = true; }); root.add(g);
  // The pictures were made from the earlier model of the ground (another turn, a deeper stand). What they show of it must not be painted
  // onto this one or onto the houses behind it, so while they are laid out the old shapes stand in: ground, stand, canopy, fences.
  const here = mat4(wx(TRACK.sx), 0, wz(TRACK.sy), TRACK.ry);
  const F0 = mat4(wx(345.5), 0, wz(81), Math.PI / 2 - 0.08), old = (F: THREE.Matrix4, ry: number, x0: number, z0: number, x1: number, z1: number, h: number, y = 0) => { const e = F.clone().multiply(mat4((x0 + x1) / 2, 0, (z0 + z1) / 2)).elements; pictured.push({ x: e[12], z: e[14], w: x1 - x0, h, d: z1 - z0, y, ry }); }, r0 = Math.PI / 2 - 0.08;
  old(here, TRACK.ry, -84, -62, 71, 49, 2.2); old(here, TRACK.ry, STAND.x0 - 0.5, STAND.z0 - 0.4, STAND.x1 + 0.5, STAND.z1 + 1.5, 9); old(F0, r0, -62.5, -64.5, 46.5, -43.2, 7.8); old(F0, r0, -34.5, -55.8, 18.5, -43.8, 4.2, 7.4);
  old(here, TRACK.ry, 34.5, -60, 61, -47, 7.5); old(here, TRACK.ry, -59, 47.5, -24, 60, 7.5); old(here, TRACK.ry, -50, -63.5, 6, -44, 8, 6.4); // the ramp roofs and the new canopy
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

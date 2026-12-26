import * as THREE from 'three';

/* One mesh per material keeps the number of draw calls low, but such a mesh spans the whole campus and used to be drawn whole, also for the
   parts behind the camera or outside the shadow map. Here a merged shape remembers which stretch of it lies where; each time it is drawn only
   the stretches in view are sent, still in one call (WEBGL_multi_draw). What is left out would have been clipped away: the picture is the same. */

/** a stretch of vertices and the box around it, in the mesh's own space */
export type Stretch = { start: number; count: number; box: THREE.Box3 };
const PAD = 0.5; // metres, for parts a shader moves a little

let first: Int32Array = new Int32Array(64), many: Int32Array = new Int32Array(64), ready = -1; // ready: how many stretches the next draw sends; -1: all of it
type Seen = { lens: THREE.Matrix4; at: THREE.Matrix4; f: THREE.Frustum };
const _m = new THREE.Matrix4(), seen = new WeakMap<THREE.Camera, Seen>();
/** what a camera sees now; worked out again only when it has moved */
function view(cam: THREE.Camera) {
  const lens = cam.projectionMatrix, at = cam.matrixWorldInverse; let s = seen.get(cam); if (!s) seen.set(cam, s = { lens: new THREE.Matrix4().makeScale(0, 0, 0), at: new THREE.Matrix4(), f: new THREE.Frustum() });
  if (!s.at.equals(at) || !s.lens.equals(lens)) { s.at.copy(at); s.lens.copy(lens); s.f.setFromProjectionMatrix(_m.multiplyMatrices(lens, at)); } return s.f;
}

/** Teaches the graphics context to send several stretches where one was asked for. Call once, before anything is drawn. */
export function allowRanges(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext, whole = gl.drawArrays.bind(gl), ext = r.extensions.get('WEBGL_multi_draw') as any;
  gl.drawArrays = (mode, start, count) => {
    if (ready < 0) return whole(mode, start, count);
    if (!ready) return; if (ready === 1) return whole(mode, first[0], many[0]);
    if (ext) ext.multiDrawArraysWEBGL(mode, first, 0, many, 0, ready); else for (let i = 0; i < ready; i++) whole(mode, first[i], many[i]);
  };
}

/** From now on `mesh` (without an index) is drawn by the stretches a camera sees. The mesh must not move afterwards. */
export function byRange(mesh: THREE.Mesh, parts: Stretch[]) {
  if (parts.length < 2) return; let world: THREE.Box3[] | null = null; if (parts.length > first.length) { first = new Int32Array(parts.length * 2); many = new Int32Array(parts.length * 2); }
  const pick = (cam: THREE.Camera) => {
    world ??= parts.map(p => p.box.clone().expandByScalar(PAD).applyMatrix4(mesh.matrixWorld)); const f = view(cam); let n = 0, end = -1, all = true;
    for (let i = 0; i < parts.length; i++) { if (!f.intersectsBox(world[i])) { all = false; continue; } const p = parts[i]; if (end === p.start) many[n - 1] += p.count; else { first[n] = p.start; many[n++] = p.count; } end = p.start + p.count; }
    ready = all ? -1 : n;
  }, done = () => { ready = -1; };
  mesh.onBeforeRender = (_r, _s, cam) => pick(cam); mesh.onAfterRender = done;
  mesh.onBeforeShadow = (_r, _o, _c, shadowCam) => pick(shadowCam); mesh.onAfterShadow = done;
}

/** Orders shapes that are about to be merged by where they stand, `cell` metres a side; the order within a cell stays. Returns the stretches. */
export function byPlace(geos: THREE.BufferGeometry[], cell: number): Stretch[] {
  const at = new Map<string, THREE.BufferGeometry[]>();
  for (const g of geos) {
    g.computeBoundingBox(); const b = g.boundingBox!, big = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > cell * 1.5;
    const key = big ? 'big' : Math.floor((b.min.x + b.max.x) / 2 / cell) + ',' + Math.floor((b.min.z + b.max.z) / 2 / cell); let l = at.get(key); if (!l) at.set(key, l = []); l.push(g);
  }
  const out: Stretch[] = []; let n = 0; geos.length = 0;
  for (const l of at.values()) { const box = new THREE.Box3(), start = n; for (const g of l) { box.union(g.boundingBox!); n += g.attributes.position.count; geos.push(g); } out.push({ start, count: n - start, box }); }
  return out;
}

/** Several shapes with the same material (the storeys of a house) as one mesh, drawn by the ones in view. */
export function* joined(list: THREE.BufferGeometry[]): Generator<void, { geo: THREE.BufferGeometry; parts: Stretch[] }> {
  const geo = new THREE.BufferGeometry(), parts: Stretch[] = [], all = new THREE.Box3(); let n = 0;
  for (const g of list) { g.computeBoundingBox(); const count = g.attributes.position.count; parts.push({ start: n, count, box: g.boundingBox! }); all.union(g.boundingBox!); n += count; yield; }
  for (const k of Object.keys(list[0].attributes)) { const size = list[0].attributes[k].itemSize, to = new Float32Array(n * size); list.forEach((g, i) => to.set(g.attributes[k].array as Float32Array, parts[i].start * size)); geo.setAttribute(k, new THREE.BufferAttribute(to, size)); yield; }
  geo.boundingBox = all; geo.boundingSphere = all.getBoundingSphere(new THREE.Sphere()); return { geo, parts };
}

/** For a group whose parts never move once it stands: their places are worked out the first time only, not looked through again each frame. */
export function still<T extends THREE.Object3D>(group: T): T {
  const walk = group.updateMatrixWorld, under = new THREE.Matrix4(); let done = false; // under: where the parent stood; three passes `force` every frame, so it says nothing
  group.updateMatrixWorld = function (force) { const at = group.parent?.matrixWorld; if (done && at && under.equals(at)) return; walk.call(this, force); if (at) { under.copy(at); done = true; } }; return group;
}

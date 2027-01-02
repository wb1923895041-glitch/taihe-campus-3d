import * as THREE from 'three';

/* What every building tells about itself so that it can be entered: where it stands, its storeys, and each opening in its
   outer walls. The rooms (enter.ts) are laid out from these numbers, so a window seen outside is the same window inside. */
export type Side = 'n' | 's' | 'e' | 'w';
export type Hole = { k: number; y: number; w: number; h: number; door?: boolean; /** leads into a round or bridging part (annex.ts), not outdoors */ way?: boolean };
export type Use = 'class' | 'lab' | 'office' | 'dorm' | 'shed' | 'small' | 'wing' | 'main';
export type Hull = {
  id: string; name: string; use: Use;
  /** centre, turn, outer size (w along the building's own x, d along its z), storeys, storey height, ground floor level, wall thickness */
  x: number; z: number; ry: number; w: number; d: number; floors: number; fh: number; g: number; t: number;
  /** how much higher the ground storey is than the others */
  lift?: number;
  /** openings per side; k runs left to right as seen from outside, from the middle of the side */
  holes: Record<Side, Hole[]>;
  /** the side the big rooms look out of */
  rooms?: Side;
  /** the window bay with the stairs, where it is known (otherwise they are at an end of the row) */
  stairAt?: number;
  /** outer steps are made with the door (false where the building has its own porch) */
  steps?: boolean; porch?: number;
  grade?: string;
  /** bays that must be a hall because a way leads out of them: middle of the bay on that side, one storey or all */
  halls?: { side: Side; k: number; f?: number }[];
};
/** 科技楼: the ground storey is some 5 m high (windows and string courses in the photograph of the court, at 15 pixels to the metre) */
export const KEJI_LIFT = 1.5;
export const HULLS: Hull[] = [];
/** height of a storey's floor, and the storey a height lies in */
export const storeyY = (h: Pick<Hull, 'fh' | 'lift'>, f: number) => f > 0 ? f * h.fh + (h.lift ?? 0) : 0;
export const storeyOf = (h: Pick<Hull, 'fh' | 'lift'>, y: number) => Math.max(0, Math.floor((y - (h.lift ?? 0)) / h.fh));
export const SIDES: Side[] = ['s', 'e', 'n', 'w'];
export const noHoles = (): Record<Side, Hole[]> => ({ n: [], s: [], e: [], w: [] });
export const addHull = (h: Hull) => { HULLS.push(h); return h; };

/** Solid cores keep sunlight from falling through a building nobody is near; they are only seen by the sun. */
export const cores: { hull: string; mesh: THREE.Mesh }[] = [];
const coreMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); coreMat.name = 'core';
export function core(hull: string, w: number, h: number, d: number, m: THREE.Matrix4) {
  const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), coreMat); k.name = 'core'; k.castShadow = true; k.applyMatrix4(m); k.matrixAutoUpdate = false; k.updateMatrix(); cores.push({ hull, mesh: k });
}
/** glass that shows made-up rooms is taken away where the real rooms are up: centre, half size and turn of up to four buildings */
export const openHulls = { uOpen: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -1, -1)) }, uOpenR: { value: Array.from({ length: 4 }, () => new THREE.Vector2(1, 0)) } };
export const OPEN_GLSL = /* glsl */ `
  uniform vec4 uOpen[4]; uniform vec2 uOpenR[4];
  bool opened(vec3 p){ for (int i = 0; i < 4; i++) { vec2 q = p.xz - uOpen[i].xy; q = vec2(q.x * uOpenR[i].x - q.y * uOpenR[i].y, q.x * uOpenR[i].y + q.y * uOpenR[i].x); if (abs(q.x) < uOpen[i].z && abs(q.y) < uOpen[i].w) return true; } return false; }`;

import * as THREE from 'three';
import { buildAirfoilSurface, buildBubbleCanopy, buildStealthFuselage } from './jet';

/* The other aircraft, built in the same frame as the TH-20's airframe: nose towards +z, +y up, before the 180° turn that points it
   along the flight model's -z. Shapes after published drawings, in round numbers; their flight is in flight_fdm.ts (AIRCRAFT). */

export type Mat = (color: string, o?: { metal?: number; rough?: number; emissive?: number; alpha?: number; doubleSide?: boolean }) => THREE.Material;
export type Nozzle = (x: number, parent: THREE.Object3D, y: number, z: number, size: number) => THREE.Group;
export type Built = { group: THREE.Group; flames: THREE.Group[]; wheels: THREE.Object3D[] };

const wheel = (r: number, w: number, m: THREE.Material) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16).rotateZ(Math.PI / 2), m);

/** A single-engine delta with canards, a chin intake and one fin: the J-10 class, 16.9 m long, 9.75 m span */
export function buildJ10(hull: THREE.Material, mat: Mat, nozzle: Nozzle): Built {
  const g = new THREE.Group(), dark = mat('#20262e', { metal: 0.7, rough: 0.35 }), tyre = mat('#111419', { metal: 0.05, rough: 0.9 }), glass = mat('#7d6d4e', { metal: 0.9, rough: 0.06, alpha: 0.42, doubleSide: true });
  g.add(new THREE.Mesh(buildStealthFuselage([
    { z: 9.5, hw: 0.02, topH: 0.02, botH: -0.02, chineY: 0 }, { z: 8.6, hw: 0.3, topH: 0.27, botH: -0.22, chineY: 0 }, { z: 7.2, hw: 0.55, topH: 0.47, botH: -0.4, chineY: 0.01 },
    { z: 5.6, hw: 0.72, topH: 0.64, botH: -0.55, chineY: 0.02 }, { z: 4.0, hw: 0.86, topH: 0.8, botH: -0.62, chineY: 0.02 }, { z: 2.0, hw: 0.96, topH: 0.86, botH: -0.7, chineY: 0.02 },
    { z: 0.0, hw: 0.98, topH: 0.82, botH: -0.68, chineY: 0.02 }, { z: -2.5, hw: 0.94, topH: 0.76, botH: -0.62, chineY: 0.02 }, { z: -5.0, hw: 0.8, topH: 0.66, botH: -0.56, chineY: 0.02 },
    { z: -6.75, hw: 0.62, topH: 0.56, botH: -0.5, chineY: 0.02 },
  ]), hull));
  // the chin intake: a box under the cockpit with a dark mouth, running back into the belly
  const duct = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 5.6), hull); duct.position.set(0, -0.95, 1.6); g.add(duct);
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.82), dark); mouth.position.set(0, -0.95, 4.41); g.add(mouth);
  const canopy = new THREE.Mesh(buildBubbleCanopy(), glass); canopy.scale.set(0.82, 0.82, 0.78); canopy.position.set(0, 0.12, 2.4); canopy.name = 'canopy'; g.add(canopy);
  for (const side of [-1, 1]) {
    g.add(new THREE.Mesh(buildAirfoilSurface(side * 0.9, side * 4.87, 1.2, -5.6, -4.3, -6.0, 0.36, 0.09, 0.0, -0.08), hull)); // the delta
    g.add(new THREE.Mesh(buildAirfoilSurface(side * 0.85, side * 2.55, 3.9, 2.5, 2.6, 2.05, 0.12, 0.05, 0.32, 0.36), hull)); // canard
    const ventral = new THREE.Mesh(buildAirfoilSurface(0, 0.85, -3.6, -5.6, -4.6, -5.9, 0.1, 0.04), dark); ventral.rotation.z = -Math.PI / 2 + side * 0.35; ventral.position.set(side * 0.55, -0.55, 0); g.add(ventral);
  }
  const fin = new THREE.Mesh(buildAirfoilSurface(0, 3.7, -2.6, -6.6, -5.5, -7.3, 0.26, 0.08), hull); fin.rotation.z = Math.PI / 2; fin.position.set(0, 0.62, 0); g.add(fin);
  const flames = [nozzle(0, g, 0.03, -6.75, 0.86)];
  const wheels: THREE.Object3D[] = [];
  for (const [x, y, z, r] of [[0, -1.55 + 0.22, 4.6, 0.22], [-1.32, -1.55 + 0.25, -0.45, 0.25], [1.32, -1.55 + 0.25, -0.45, 0.25]]) { const w = wheel(r, 0.2, tyre); w.position.set(x, y, z); const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 8), dark); leg.position.set(x, y + 0.6, z); g.add(w, leg); wheels.push(w, leg); }
  return { group: g, flames, wheels };
}

/** A section of a round fuselage at z: centre height y, radius r (a little taller than wide, as a transport's is) */
function roundLoft(st: [number, number, number][], segs = 28) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  st.forEach(([z, r, y], s) => { for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI * 2; pos.push(Math.cos(a) * r, y + Math.sin(a) * r * 1.04, z); uv.push(i / segs * 4, s / (st.length - 1) * 6); } });
  for (let s = 0; s < st.length - 1; s++) for (let i = 0; i < segs; i++) { const a = s * (segs + 1) + i, b = a + 1, c = a + segs + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** A four-engined high-wing transport with a T-tail and gear in side sponsons: the Y-20 class, 47 m long, 50 m span */
export function buildY20(mat: Mat): Built {
  const g = new THREE.Group(), skin = mat('#8a929a', { metal: 0.35, rough: 0.5 }), under = mat('#7b838b', { metal: 0.3, rough: 0.55 }), dark = mat('#1c2127', { metal: 0.6, rough: 0.4 });
  const glass = mat('#14181d', { metal: 0.9, rough: 0.08 }), tyre = mat('#111419', { metal: 0.05, rough: 0.9 });
  g.add(new THREE.Mesh(roundLoft([[23.2, 0.25, -0.7], [22.4, 1.5, -0.55], [20.6, 2.45, -0.3], [17.5, 3.0, 0], [-9, 3.0, 0], [-14, 2.6, 0.5], [-18.5, 1.9, 1.3], [-22, 1.1, 2.0], [-24, 0.45, 2.4]]), skin));
  const windows = new THREE.Mesh(roundLoft([[21.9, 1.75, -0.2], [20.4, 2.5, 0.05]], 28), glass); windows.scale.set(1.01, 1.01, 1); g.add(windows); // the flight deck's glazing, as a dark band
  const wingY = 2.65, leadAt = (x: number) => THREE.MathUtils.lerp(3, -6.5, (Math.abs(x) - 2.5) / 22.5);
  for (const side of [-1, 1]) {
    g.add(new THREE.Mesh(buildAirfoilSurface(side * 2.5, side * 25, 3, -4.6, -6.5, -9.3, 0.95, 0.3, wingY, wingY - 0.9), skin)); // anhedral, as on high-winged transports
    const sponson = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 8.5), under); sponson.position.set(side * 3.0, -2.15, -1.2); g.add(sponson);
    for (const x of [7.6, 13.6]) { // the engines under the wing, on pylons, a little ahead of it
      const lead = leadAt(x), y = wingY - (x - 2.5) / 22.5 * 0.9 - 1.9;
      const pod = new THREE.Mesh(roundLoft([[lead + 3.2, 1.15, 0], [lead + 2.6, 1.3, 0], [lead - 0.8, 1.25, 0], [lead - 2.3, 0.85, 0]], 20), skin); pod.position.set(side * x, y, 0); g.add(pod);
      const fan = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), dark); fan.position.set(side * x, y, lead + 3.15); g.add(fan);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.3, 3.6), skin); pylon.position.set(side * x, y + 1.1, lead - 0.6); g.add(pylon);
    }
    g.add(new THREE.Mesh(buildAirfoilSurface(side * 0.3, side * 9, -19.4, -24, -22.6, -25.2, 0.32, 0.14, 11.2, 11.2), skin)); // the T-tail's tailplane
  }
  const fin = new THREE.Mesh(buildAirfoilSurface(0, 8.6, -13.8, -22.6, -20.2, -24.6, 0.6, 0.32), skin); fin.rotation.z = Math.PI / 2; fin.position.set(0, 2.6, 0); g.add(fin);
  const wheels: THREE.Object3D[] = [];
  for (const [x, z, r] of [[0, 15.5, 0.55], [-2.9, -1.2, 0.65], [2.9, -1.2, 0.65], [-2.9, 1.2, 0.65], [2.9, 1.2, 0.65], [-2.9, -3.6, 0.65], [2.9, -3.6, 0.65]]) { const w = wheel(r, 0.45, tyre); w.position.set(x, -3.05 + r, z); g.add(w); wheels.push(w); }
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.0, 8), dark); strut.position.set(0, -1.85, 15.5); g.add(strut); wheels.push(strut);
  return { group: g, flames: [], wheels };
}

import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { EM, NAME } from '../core/brush';

/** Solid brush letters for a sign: one geometry per character, `size` metres high, `step` apart, centred on the origin, backs on z = 0. */
export function letters(text: string, size: number, step: number, depth: number) {
  const chars = [...text], k = size / EM;
  return chars.map((ch, i) => {
    const shapes = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${NAME[ch]}"/></svg>`).paths.flatMap(p => p.toShapes());
    const g = new THREE.ExtrudeGeometry(shapes, { depth: depth / k, curveSegments: 5, bevelEnabled: true, bevelThickness: 0.012 / k, bevelSize: 0.008 / k, bevelSegments: 1 });
    g.computeBoundingBox(); const b = g.boundingBox!;
    // every character sits in the middle of its square, the way a sign maker sets them out
    return g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, 0).scale(k, k, k).translate((i - (chars.length - 1) / 2) * step, 0, 0.012);
  });
}

// Reads an FBX file with three's own loader outside the browser (textures are dealt with separately).
import fs from 'node:fs'; import * as THREE from 'three';
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_) {} }), createElement: () => ({ getContext: () => null }) }; globalThis.window ??= globalThis; globalThis.self ??= globalThis;
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
export function readFbx(p) { const b = fs.readFileSync(p); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); }
export { THREE };

// Puts the physics engine (Rapier, Apache-2.0) into public/physics.js, one plain script like the other data files, so that it also loads from disk.
//   node scripts/physics/pack.mjs        after a change of the version in package.json
import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { build } from 'vite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
await build({ root, configFile: false, publicDir: false, logLevel: 'warn', build: { lib: { entry: root + '/scripts/physics/entry.js', name: '__PHYSICS', formats: ['iife'], fileName: () => 'physics.js' }, outDir: root + '/public', emptyOutDir: false, target: 'es2020' } });

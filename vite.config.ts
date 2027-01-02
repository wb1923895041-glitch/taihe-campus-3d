import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// The build is a single classic script so index.html opens straight from disk (file://),
// where browsers refuse ES-module scripts.
const classicScript = (): Plugin => ({
  name: 'classic-script',
  enforce: 'post',
  transformIndexHtml(html) {
    return html
      .replace(/<script type="module" crossorigin/g, '<script defer')
      .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"');
  },
});

// Dev-only: POST /__shot?name=x with a JPEG data URL body writes shots/x.jpg (for render review).
const shotSaver = (): Plugin => ({
  name: 'shot-saver',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', async () => {
        const fs = await import('node:fs');
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name')?.replace(/[^\w-]/g, '') || 'shot';
        fs.mkdirSync('shots', { recursive: true });
        fs.writeFileSync(`shots/${name}.jpg`, Buffer.from(body.split(',')[1] ?? '', 'base64'));
        res.end('ok');
      });
    });
    // Dev-only: POST /__save?name=x.glb with a raw body writes blender/export/x.glb (scene export for Blender).
    server.middlewares.use('/__save', (req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        const fs = await import('node:fs');
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name')?.replace(/[^\w.-]/g, '') || 'scene.glb';
        fs.mkdirSync('blender/export', { recursive: true });
        fs.writeFileSync(`blender/export/${name}`, Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

// The leaf and bark pictures inside EZ-Tree (2.6 MB) come as files of their own (public/trees.js, trees_2.js, written by
// scripts/pack_fast.py), so that the program itself is here sooner; src/world/trees.ts puts them back.
const treePictures = (): Plugin => ({
  name: 'tree-pictures',
  apply: 'build',
  transform(code, id) {
    if (!id.includes('ez-tree.es.js')) return;
    let n = 0; const out = code.replace(/"(data:image\/[^"]+)"/g, (_, uri) => { n++; return `"tree:${createHash('sha256').update(uri).digest('hex').slice(0, 10)}"`; })
      .replace(/const (\w+) = \w+\.load\((\w+)\);/, (_, t, src) => `const ${t} = new ${/extends (\w+)\.Group/.exec(code)![1]}.Texture(); (globalThis.__treeWaits ??= []).push([${t}, ${src}]);`);
    if (!n || !out.includes('__treeWaits')) throw new Error('ez-tree has changed: its pictures were not found');
    return { code: out, map: null };
  },
});

const data = readdirSync('public').filter(f => f.endsWith('.js'));

export default defineConfig({
  base: './',
  define: {
    __TAIHE_MARK__: JSON.stringify(createHash('sha256').update(readFileSync('public/taihe/map.bin')).update(readFileSync('public/taihe/built.webp')).update(readFileSync('public/taihe/ground.webp')).digest('hex').slice(0, 12)), // the land round the school, see scripts/taihe
    __FILE_SIZES__: JSON.stringify(Object.fromEntries(data.map(f => [f.slice(0, -3), statSync(`public/${f}`).size]))), // for the download display
    __FILE_MARKS__: JSON.stringify(Object.fromEntries(data.map(f => [f.slice(0, -3), createHash('sha256').update(readFileSync(`public/${f}`)).digest('hex').slice(0, 12)]))), // for the copy kept in the browser
  },
  plugins: [treePictures(), classicScript(), shotSaver()],
  worker: { format: 'iife', plugins: () => [treePictures()] }, // the trees are grown in one, see src/world/treeworker.ts
  build: {
    target: 'es2020',
    modulePreload: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: { format: 'iife', entryFileNames: 'assets/campus.js', assetFileNames: 'assets/[name][extname]' },
    },
  },
  server: { port: 5199, host: '127.0.0.1' },
});

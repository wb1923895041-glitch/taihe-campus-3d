import * as THREE from 'three';
import { cut as half } from './lite';

/* The rooms wear Google Flow pictures: each was made from one fixed view of these rooms (flow/参考室内) and is laid back
   onto the model from the same place. scripts/room_albedo.py has taken the pictures' own light out, so the traced light of
   the hour (roomlight.ts) falls on real plaster, wood, paper and paint. Where no picture sees a surface, the model's own
   material shows, tinted like the same material in the pictures. */
export type RoomView = { id: string; p: [number, number, number]; t: [number, number, number]; fov: number };
export const ROOM_VIEWS: RoomView[] = [
  { id: 'c8', p: [9.2, 1.62, -7.3], t: [0, 1.25, -3.4], fov: 64 },
  { id: 'c8f', p: [0.9, 1.62, -1.0], t: [8.6, 1.15, -5.0], fov: 64 },
  { id: 'c8up', p: [9.55, 2.75, -0.6], t: [1.5, 0.4, -6.4], fov: 68 },
  { id: 'lab', p: [31.78, 1.62, -7.3], t: [21.5, 1.1, -2.6], fov: 64 },
  { id: 'labup', p: [21.1, 2.7, -0.7], t: [30.5, 0.5, -6.2], fov: 68 },
  { id: 'office', p: [40.0, 1.62, -7.4], t: [34.0, 1.15, -1.6], fov: 66 },
  { id: 'officeup', p: [33.2, 2.7, -0.7], t: [39.6, 0.4, -6.8], fov: 68 },
  { id: 'corr', p: [-9.5, 1.62, -9.0], t: [8, 1.4, -9.5], fov: 62 },
  { id: 'corrback', p: [24, 1.62, -10.3], t: [8, 1.4, -9.3], fov: 62 },
  // second round, across the rooms
  { id: 'cwin', p: [5.3, 2.35, -7.7], t: [4.7, 0.45, -0.6], fov: 74 },
  { id: 'cdoor', p: [4.7, 2.35, -0.4], t: [5.3, 0.45, -7.6], fov: 74 },
  { id: 'lwin', p: [26.8, 2.4, -7.7], t: [26.2, 0.45, -0.6], fov: 76 },
  { id: 'ldoor', p: [26.2, 2.4, -0.4], t: [26.8, 0.45, -7.6], fov: 76 },
  { id: 'owin', p: [37.0, 2.4, -7.7], t: [36.4, 0.45, -0.6], fov: 72 },
  { id: 'odoor', p: [36.4, 2.4, -0.4], t: [37.0, 0.45, -7.6], fov: 72 },
  { id: 'corrmid', p: [9.0, 1.62, -9.0], t: [26, 1.35, -9.6], fov: 62 },
  { id: 'correast', p: [41.0, 1.62, -10.2], t: [24, 1.35, -9.4], fov: 62 },
];
/** which views look into which room: classrooms, laboratory, office, corridor */
const SEEN = [['c8', 'c8f', 'c8up', 'cwin', 'cdoor'], ['lab', 'labup', 'lwin', 'ldoor'], ['office', 'officeup', 'owin', 'odoor'], ['corr', 'corrback', 'corrmid', 'correast']];
const N = ROOM_VIEWS.length, W = half(2048), H = half(1152);
/** these keep the model's own look: glass, light and moving pictures */
export const isPlain = (name: string) => /^(lamp|screen|window_glass|beaker|brown_glass|liquid|water|bottle)/.test(name);
const camOf = (v: RoomView) => { const c = new THREE.PerspectiveCamera(v.fov, 16 / 9, 0.05, 80); c.position.set(...v.p); c.lookAt(...v.t); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c; };

const VERT = /* glsl */`varying vec2 vU; varying vec3 vN; varying float vD;
  #ifdef USE_MAP
    uniform mat3 mapTransform;
  #endif
  void main(){ vec4 p = vec4(position, 1.0); vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  vec4 v = viewMatrix * modelMatrix * p; vN = normalize(mat3(modelMatrix) * n); vD = -v.z;
  #ifdef USE_MAP
    vU = (mapTransform * vec3(uv, 1.0)).xy;
  #endif
  gl_Position = projectionMatrix * v; }`;

export class RoomPhotos {
  uniforms = {
    fOn: { value: 0 }, fTex: { value: null as THREE.Texture | null }, fTile: { value: null as THREE.Texture | null }, fDep: { value: null as THREE.Texture | null },
    fVP: { value: ROOM_VIEWS.map(() => new THREE.Matrix4()) }, fPos: { value: ROOM_VIEWS.map(v => new THREE.Vector3(...v.p)) }, fDir: { value: ROOM_VIEWS.map(() => new THREE.Vector3()) },
  };
  tints: Record<string, [number, number, number]> = {};
  constructor() { ROOM_VIEWS.forEach((v, i) => { const c = camOf(v); this.uniforms.fVP.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); c.getWorldDirection(this.uniforms.fDir.value[i]); }); }

  /** draws every view with a plain shader; kind 0: distance only, 1: colour + material number, 2: normal + distance */
  private draw(r: THREE.WebGLRenderer, meshes: THREE.Mesh[], kind: number, w: number, h: number, type: THREE.TextureDataType, each: (rt: THREE.WebGLRenderTarget, i: number) => void) {
    const rt = new THREE.WebGLRenderTarget(w, h, { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const s = new THREE.Scene(), was = meshes.map(m => m.material), par = meshes.map(m => m.parent), names: string[] = [], made = new Map<THREE.Material, THREE.Material>();
    for (const m of meshes) {
      const src = [m.material].flat()[0] as THREE.MeshStandardMaterial, name = src.name.replace(/\.\d+$/, '');
      if (!made.has(src)) {
        if (!names.includes(name)) names.push(name); const map = kind === 1 ? src.map : null; map?.updateMatrix();
        made.set(src, new THREE.ShaderMaterial({ vertexShader: VERT, side: src.side, defines: map ? { USE_MAP: '' } : {}, uniforms: { map: { value: map }, mapTransform: { value: map?.matrix ?? new THREE.Matrix3() }, col: { value: src.color ?? new THREE.Color(1, 1, 1) }, num: { value: names.indexOf(name) } },
          fragmentShader: `varying vec2 vU; varying vec3 vN; varying float vD; uniform vec3 col; uniform float num; uniform sampler2D map; void main(){ ${kind === 0 ? 'gl_FragColor = vec4(vD);' : kind === 1 ? `vec3 c = col; ${map ? 'c *= texture2D(map, vU).rgb;' : ''} gl_FragColor = vec4(c, num);` : 'gl_FragColor = vec4(normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), vD);'} }` }));
      }
    }
    const show = meshes.map(m => m.visible), old = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ac = r.autoClear;
    meshes.forEach(m => { const n = [m.material].flat()[0]; m.updateWorldMatrix(true, false); m.material = made.get(n)!; m.visible = !/window_glass/.test(n.name); });
    const top = meshes[0]; let root: THREE.Object3D = top; while (root.parent && root.parent.type !== 'Scene') root = root.parent; const home = root.parent, vis = root.visible; root.visible = true; s.add(root);
    r.setClearColor(0x000000, 0); r.autoClear = true;
    ROOM_VIEWS.forEach((v, i) => { r.setRenderTarget(rt); r.clear(); r.render(s, camOf(v)); each(rt, i); });
    home?.add(root); root.visible = vis; r.setRenderTarget(old); r.setClearColor(clear, ca); r.autoClear = ac;
    meshes.forEach((m, i) => { m.material = was[i]; m.visible = show[i]; }); void par; made.forEach(m => m.dispose()); rt.dispose(); return names;
  }

  async load(r: THREE.WebGLRenderer, meshes: THREE.Mesh[], data: { pics: Record<string, string>; tints: Record<string, [number, number, number]>; tiles: (string | null)[] }) {
    this.tints = data.tints;
    // distance seen by each view, and how far a point is from an outline (there the picture bleeds)
    const dep = new THREE.WebGLArrayRenderTarget(W, H, N, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false });
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), edge = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D t; void main(){ ivec2 c = ivec2(gl_FragCoord.xy), m = ivec2(${W - 1}, ${H - 1}); float d = texelFetch(t, c, 0).r, k = 1.0;
        for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996, s = 0.8 + 3.4 * sqrt(float(i) / 16.0); ivec2 o = ivec2(round(vec2(cos(a), sin(a)) * s * ${(W / 2048).toFixed(1)})); float e = texelFetch(t, clamp(c + o, ivec2(0), m), 0).r, f = texelFetch(t, clamp(c - o, ivec2(0), m), 0).r;
          float bend = abs(e + f - 2.0 * d) / max(d, 0.1); if (e == 0.0 || f == 0.0) bend = 1.0; k = min(k, 1.0 - smoothstep(0.012, 0.05, bend) * (1.0 - s / 6.0)); }
        gl_FragColor = vec4(d, k, 0.0, 1.0); }` });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edge); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad);
    this.draw(r, meshes, 0, W, H, THREE.FloatType, (rt, i) => { if (!data.pics[ROOM_VIEWS[i].id]) { r.setRenderTarget(dep, i); r.setClearColor(0, 0); r.clear(); return; } edge.uniforms.t.value = rt.texture; r.setRenderTarget(dep, i); r.render(qs, cam); });
    edge.dispose(); quad.geometry.dispose(); this.uniforms.fDep.value = dep.texture;
    // all pictures are unpacked side by side, away from the page's own thread
    const open = (src: string) => { const im = new Image(), there = new Promise<void>((a, b) => { im.onload = () => a(); im.onerror = b; }); im.src = src; const p = there.then(() => Promise.race([im.decode(), new Promise<void>(r => setTimeout(r, 2500))])).then(() => im); p.catch(() => {}); return p; };
    const pics = ROOM_VIEWS.map(v => data.pics[v.id] ? open(data.pics[v.id]) : null), tiles = data.tiles.map(t => t ? open(t) : null);
    const px = new Uint8Array(W * H * 4 * N), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true })!;
    /** A browser short of memory may refuse to unpack a picture, or paint nothing at all and say nothing: the floor of the rooms then stood there black. Look at what was painted and try again. */
    const paint = async (first: Promise<HTMLImageElement> | null, src: string, on: CanvasRenderingContext2D, w: number, h: number) => {
      let last: Uint8ClampedArray | null = null; for (let k = 0; k < 4; k++) {
        const im = await (k ? open(src) : first)?.catch(() => null); if (im && im.naturalWidth) { on.drawImage(im, 0, 0, w, h); last = on.getImageData(0, 0, w, h).data; let sum = 0, n = 0; for (let i = 0; i < last.length; i += 4 * 997) { sum += last[i] + last[i + 1] + last[i + 2]; n++; } if (sum / n > 12) return last; }
        await new Promise(r => setTimeout(r, 150 * (k + 1))); }
      return last; };
    for (let i = 0; i < N; i++) {
      if (!pics[i]) continue; await new Promise(r => setTimeout(r, 0)); /* the campus is on show meanwhile */ g.setTransform(1, 0, 0, -1, 0, H); const a = await paint(pics[i], data.pics[ROOM_VIEWS[i].id], g, W, H); if (a) px.set(a, i * W * H * 4);
    }
    const Q = 512, tp = new Uint8Array(Q * Q * 4 * data.tiles.length), tc = document.createElement('canvas'); tc.width = tc.height = Q; const tg = tc.getContext('2d', { willReadFrequently: true })!;
    for (let i = 0; i < data.tiles.length; i++) { if (!tiles[i]) continue; const a = await paint(tiles[i], data.tiles[i]!, tg, Q, Q); if (a) tp.set(a, i * Q * Q * 4); else tp.fill(150, i * Q * Q * 4, (i + 1) * Q * Q * 4); }
    const tt = new THREE.DataArrayTexture(tp, Q, Q, data.tiles.length); tt.colorSpace = THREE.SRGBColorSpace; tt.wrapS = tt.wrapT = THREE.RepeatWrapping; tt.generateMipmaps = true; tt.minFilter = THREE.LinearMipmapLinearFilter; tt.magFilter = THREE.LinearFilter; tt.anisotropy = 8; tt.needsUpdate = true; this.uniforms.fTile.value = tt;
    const t = new THREE.DataArrayTexture(px, W, H, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    t.onUpdate = () => { (t.image as any).data = null; t.onUpdate = null as any; }; // 160 MB the page need not keep
    this.uniforms.fTex.value = t; this.uniforms.fOn.value = 1;
  }

  /** call after RoomLight.patch: the picture becomes the surface colour. A material with vertex colours carries its own tint in them. */
  patch(mat: THREE.Material) {
    const m = mat as any, name = m.name.replace(/\.\d+$/, ''), painted = !!m.vertexColors; if (m.userData.pics || !m.isMeshStandardMaterial || isPlain(name)) return; m.userData.pics = true;
    const prev = m.onBeforeCompile?.bind(m), key = m.customProgramCacheKey?.bind(m), tint = { value: new THREE.Vector3(1, 1, 1) }; if (this.tints[name]) tint.value.set(...this.tints[name]);
    // where no picture reaches: floor, paint and wood cut from the pictures
    const cut = (layer: string, size: string, up: boolean) => `texture(fTile, vec3(${up ? 'vRoomP.xz' : '(abs(fn.x) > 0.5 ? vec2(vRoomP.z, -vRoomP.y) : vec2(vRoomP.x, -vRoomP.y))'} / ${size}, ${layer})).rgb`, own = 'vec3 bare = diffuseColor.rgb * fTint;';
    /* the paint was cut out of one picture: used as it is, every wall of the school shows the same chips once a metre. Mostly its plain colour, the chips
       only in patches that lie elsewhere on each wall; a little grime above the skirting and slow changes of tone */
    const walls = name === 'wall' || name === 'corr_wall', aged = (layer: string, size: string) => `agedPaint(${layer}, (abs(fn.x) > 0.5 ? vec2(vRoomP.z, -vRoomP.y) : vec2(vRoomP.x, -vRoomP.y)) / ${size}, (abs(fn.x) > 0.5 ? vec2(vCampus.z + floor(vCampus.x) * 7.3, vCampus.y) : vec2(vCampus.x + floor(vCampus.z) * 7.3, vCampus.y)), vRoomP.y)`;
    const bare = name === 'floor_tile' ? `vec3 bare = ${cut('0.0', '1.2', true)};` : name === 'corridor_tile' ? `vec3 bare = ${cut('1.0', '1.2', true)};` : name === 'wall' || name === 'corr_wall' ? `vec3 bare = abs(fn.y) > 0.5 ? diffuseColor.rgb * fTint : vRoomP.y > 1.2 ? ${aged('2.0', '1.0')} : ${aged('3.0', '0.9')};`
      : name === 'stair' ? `vec3 bare = abs(fn.y) > 0.5 ? ${cut('1.0', '1.2', true)} : ${cut('1.0', '1.2', false)} * 0.86;`
      : name === 'desk_top' ? `${own} if (abs(fn.y) > 0.5) bare = ${cut('4.0', '0.5', true)};` : name === 'door' ? `${own} if (abs(fn.y) < 0.5) bare = ${cut('5.0', '0.5', false)};` : own;
    m.onBeforeCompile = (sh: any, r: any) => {
      prev?.(sh, r); Object.assign(sh.uniforms, this.uniforms, { fTint: tint });
      if (walls) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCampus;').replace('#include <project_vertex>', '#include <project_vertex>\nvCampus = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        precision highp sampler2DArray; uniform float fOn; uniform vec3 fTint; uniform sampler2DArray fTex, fTile, fDep; uniform mat4 fVP[${N}]; uniform vec3 fPos[${N}], fDir[${N}];
        ${walls ? `varying vec3 vCampus;
        float paintNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(12.99, 78.23)), dot(i + vec2(1.0, 0.0), vec2(12.99, 78.23)), dot(i + vec2(0.0, 1.0), vec2(12.99, 78.23)), dot(i + 1.0, vec2(12.99, 78.23)))) * 4375.85); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        vec3 agedPaint(float layer, vec2 uv, vec2 w, float y){
          vec3 mean = textureLod(fTile, vec3(0.5, 0.5, layer), 9.0).rgb, t = texture(fTile, vec3(uv + floor(w.x / 40.0) * 0.37, layer)).rgb; float n = paintNoise(w * 0.42) * 0.65 + paintNoise(w * 1.3 + 9.1) * 0.35;
          vec3 c = mix(mean, t, 0.22 + 0.6 * smoothstep(0.6, 0.78, n)); c *= 0.965 + 0.07 * paintNoise(w * vec2(0.9, 0.35) + 31.0);
          return c * (1.0 - 0.16 * exp(-max(y - 0.1, 0.0) * 7.0) * (0.5 + paintNoise(w * vec2(3.1, 1.0)))); }` : ''}
        vec4 roomPicture(vec3 p, vec3 n, vec3 dx, vec3 dy){ // what the pictures show at a point of the rooms, and how well
          const int V[20] = int[20](${SEEN.flatMap(l => [0, 1, 2, 3, 4].map(k => ROOM_VIEWS.findIndex(v => v.id === l[k]))).join(', ')});
          int a = 15; if (p.z > -8.06) { if (p.x < 20.36) { a = 0; p.x -= floor(p.x / 10.24) * 10.24; } else a = p.x < 32.6 ? 5 : 10; }
          vec3 sum = vec3(0.0); float ws = 0.0, best = 0.0;
          for (int j = 0; j < 5; j++) { int i = V[a + j]; if (i < 0) break;
            vec3 v = p - fPos[i]; float d = dot(v, fDir[i]); if (d < 0.1) continue;
            vec4 q = fVP[i] * vec4(p, 1.0); vec2 u = q.xy / q.w * 0.5 + 0.5; vec2 e = min(u, 1.0 - u); if (min(e.x, e.y) < 0.002) continue;
            float cs = abs(dot(normalize(v), n)); vec2 k = texelFetch(fDep, ivec3(ivec2(u * vec2(${W}.0, ${H}.0)), i), 0).rg;
            float tol = 0.02 + d * 0.0022 / max(cs, 0.12), ok = 1.0 - smoothstep(tol, tol * 1.6, abs(k.r - d)); if (ok <= 0.0) continue;
            float c = ok * k.g * smoothstep(0.03, 0.16, cs) * smoothstep(0.002, 0.03, min(e.x, e.y)), w = pow(cs / d * 3.0, 2.0) * c * c + 1e-4; if (c <= 0.0) continue;
            vec4 qx = fVP[i] * vec4(p + dx, 1.0), qy = fVP[i] * vec4(p + dy, 1.0); vec2 gx = qx.xy / qx.w * 0.5 + 0.5 - u, gy = qy.xy / qy.w * 0.5 + 0.5 - u;
            vec2 tx = gx * vec2(2048.0, 1152.0), ty = gy * vec2(2048.0, 1152.0); float fine = abs(tx.x * ty.y - tx.y * ty.x) / max(max(length(tx), length(ty)), 1e-6); // picture dots per screen dot in the worst direction
            c *= smoothstep(0.09, 0.24, fine); if (c <= 0.0) continue; w *= min(1.0, fine * fine * 4.0) + 0.02;
            w *= w; w *= w; sum += textureGrad(fTex, vec3(u, float(i)), gx, gy).rgb * w; ws += w; best = max(best, c);
          }
          return ws > 0.0 ? vec4(sum / ws, best) : vec4(0.0);
        }`).replace(painted ? '#include <color_fragment>' : '#include <map_fragment>', `${painted ? '#include <color_fragment>' : '#include <map_fragment>'}
        if (fOn > 0.5) { vec3 dx = dFdx(vRoomP), dy = dFdy(vRoomP), fn = normalize(cross(dx, dy) + vec3(0.0, 1e-12, 0.0)); vec4 s = vLit.w > 1.5 || dot(dx, dx) + dot(dy, dy) > 0.02${name === 'misc' ? ' || vRm.x > 1.5' : ''}${name === 'wall' ? ' || abs(fn.z) > 0.5' : ''} ? vec4(0.0) : roomPicture(vRoomP, fn, dx, dy); // corridors and stairs were not photographed${name === 'wall' ? '; windows and doors in the long walls sit elsewhere than in the pictures' : ''}
          ${bare} diffuseColor.rgb = mix(bare, s.rgb, smoothstep(0.0, 0.7, s.a)); }`);
    };
    m.customProgramCacheKey = () => (key ? key() : '') + '|pics' + (painted ? 'v' : '') + (bare === own ? '' : name); m.needsUpdate = true;
  }

  /** dev: raw buffers for scripts/room_albedo.py */
  async dump(r: THREE.WebGLRenderer, meshes: THREE.Mesh[]) {
    const w = 1920, h = 1080; let names: string[] = [];
    for (const kind of [1, 2]) { const out: Float32Array[] = []; names = this.draw(r, meshes, kind, w, h, THREE.FloatType, rt => { const b = new Float32Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, b); out.push(b); });
      for (let i = 0; i < N; i++) await fetch(`/__save?name=roomview_${ROOM_VIEWS[i].id}_${kind}.bin`, { method: 'POST', body: out[i] as any }); }
    const cams = ROOM_VIEWS.map(v => { const c = camOf(v); return { id: v.id, inv: c.projectionMatrixInverse.toArray(), world: c.matrixWorld.toArray(), pinv: 0 }; });
    await fetch('/__save?name=roomview.json', { method: 'POST', body: JSON.stringify({ w, h, names, cams }) }); return names.length;
  }
}

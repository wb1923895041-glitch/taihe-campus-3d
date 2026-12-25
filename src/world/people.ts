import { file } from '../core/files';
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { LIVE_LIGHT, LivePass } from '../core/live';

/* People: bodies, faces and motion-captured movement from the Microsoft Rocketbox avatar library (MIT licence, see
   scripts/people/build.mjs), dressed in an invented navy and white uniform. Nobody here is a real pupil or teacher. */

type Raw = { name: string; sex: 'm' | 'f'; nv: number; H: number; hip: number; hairAt: number; hairN: number; p: string; n: string; u: string; bi: string; bw: string; f: string; rest: string; inv: string; img: string; nm: string; hair: string };
type ClipRaw = { n: number; len: number; speed: number; dq: string; dp: string };
type Clip = { at: number; n: number; len: number; speed: number };
type Body = { raw: { name: string; H: number; sex: 'm' | 'f' }; clips: Record<string, Clip>; lods: Lod[] };
/** near people keep every triangle; from a few metres on a fifth of them does */
type Lod = { data: THREE.InstancedBufferAttribute[]; meshes: THREE.Mesh[]; count: number };
const CLOSE = 7;
export type Pose = 'walk' | 'idle' | 'talk' | 'listen' | 'sit' | 'chair' | 'teach' | 'lean';
const VARIANTS: Record<Pose, string[]> = { walk: ['walk', 'walk2'], idle: ['idle', 'idle2'], talk: ['talk', 'talk2'], listen: ['listen', 'listen2'], sit: ['sit', 'sit2', 'think', 'sit3', 'look'], chair: ['chair'], teach: ['teach', 'talk'], lean: ['idle'] };
export type Someone = { body: number; pose: Pose; clip: string; pos: THREE.Vector3; yaw: number; size: number; tint: number; phase: number; rate: number; route?: Route; at: number; dirn: number; side: number; seed: number; glasses: boolean; seat: number; /** takes up room but is drawn elsewhere (naiwa.ts) */ unseen?: boolean; /** somebody indoors: the light where they are and the way it comes from (world), see Kit.sample */ glow?: THREE.Color; way?: THREE.Vector3; /** fades from the frame shown last into a new motion */ fade?: number; row?: number; was?: string; /** how far they have stepped aside for somebody driving */ stray?: number; /** jumping out of the way of a vehicle: seconds since, side and heading */ leap?: { t: number; sgn: number; yaw: number; far: number }; /** pitch and roll of what they ride */ tip?: { x: number; y: number } };
export type Route = { pts: THREE.Vector3[]; len: number[]; total: number; closed: boolean };
const MAX = 420, bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
/** motions are stored as differences from one picture to the next, the bytes of one weight together (scripts/pack_fast.py) */
async function runs(s: string, width: 2 | 4, items: number) {
  const b = new Uint8Array(await new Response(new Blob([bytes(s)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = b.length / width, rows = n / items, o = width === 2 ? new Uint16Array(n) : new Uint32Array(n);
  for (let c = 0; c < items; c++) for (let r = 0, i = c * rows, last = 0; r < rows; r++, i++) { const z = (width === 2 ? b[i] | b[i + n] << 8 : b[i] | b[i + n] << 8 | b[i + 2 * n] << 16 | b[i + 3 * n] << 24) >>> 0; last = last + ((z >>> 1) ^ -(z & 1)) | 0; o[r * items + c] = last; }
  return o.buffer;
}

export class People {
  readonly group = new THREE.Group(); readonly list: Someone[] = []; /** people in the rooms near the visitor, see pupils.ts */ guests: Someone[] = []; private bodies: Body[] = []; private feet!: THREE.InstancedMesh; reach = 260;
  get ready() { return !!this.feet; }

  async load(live: LivePass) {
    await MeshoptSimplifier.ready; const w = window as any; await file('people', 'people_2');
    const D = w.__PEOPLE as { bones: string[]; parents: number[]; bodies: Raw[]; clips: Record<'m' | 'f', Record<string, ClipRaw>> }; D.bodies.push(...w.__PEOPLE2); delete w.__PEOPLE; delete w.__PEOPLE2; const nb = D.bones.length, clips = { m: {}, f: {} } as Record<'m' | 'f', Record<string, { q: Int16Array; p: Float32Array; raw: ClipRaw }>>;
    for (const s of ['m', 'f'] as const) await Promise.all(Object.entries(D.clips[s]).map(async ([k, c]) => { const [q, p] = await Promise.all([runs(c.dq, 2, nb * 4), runs(c.dp, 4, 3)]); clips[s][k] = { q: new Int16Array(q), p: new Float32Array(p), raw: c }; }));
    const pic = async (b: string, type: string, color: boolean) => { const im = new Image(); im.src = `data:image/${type};base64,` + b; await im.decode().catch(() => new Promise(r => (im.onload = r))); const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.anisotropy = color ? 8 : 2; t.premultiplyAlpha = false; t.needsUpdate = true; return t; };
    for (const r of D.bodies) {
      // every frame of every motion becomes one line of a picture: the finished bone matrices, ready for the graphics card
      const own = clips[r.sex], names = Object.keys(own), frames = names.reduce((s, k) => s + own[k].raw.n, 0) + 2, data = new Uint16Array(frames * nb * 3 * 4), rest = new Float32Array(bytes(r.rest)), inv = new Float32Array(bytes(r.inv)), table: Record<string, Clip> = {}; let row = 0;
      const W = Array.from({ length: nb }, () => new THREE.Matrix4()), L = new THREE.Matrix4(), I = Array.from({ length: nb }, (_, i) => new THREE.Matrix4().fromArray(inv, i * 16)), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), H16 = THREE.DataUtils.toHalfFloat, S = new THREE.Matrix4(), base = own.idle.p[1], k = r.hip / base; let seat: THREE.Matrix4[] | null = null;
      const write = () => { for (let i = 0; i < nb; i++) { const e = S.multiplyMatrices(W[i], I[i]).elements, d = (row * nb + i) * 12; for (let a = 0; a < 3; a++) { data[d + a * 4] = H16(e[a]); data[d + a * 4 + 1] = H16(e[4 + a]); data[d + a * 4 + 2] = H16(e[8 + a]); data[d + a * 4 + 3] = H16(e[12 + a] * 0.01); } } row++; };
      for (const name of names) {
        const c = own[name]; table[name] = { at: row, n: c.raw.n, len: c.raw.len, speed: c.raw.speed * k };
        for (let f = 0; f < c.raw.n; f++) { for (let i = 0; i < nb; i++) {
          const o = (f * nb + i) * 4; q.set(c.q[o], c.q[o + 1], c.q[o + 2], c.q[o + 3]).normalize(); if (i === 0) p.fromArray(c.p, f * 3).multiplyScalar(k); else p.fromArray(rest, i * 7);
          L.compose(p, q, one); if (D.parents[i] < 0) W[i].copy(L); else W[i].multiplyMatrices(W[D.parents[i]], L);
        } if (name === 'chair' && !f) seat = W.map(m => m.clone()); write(); }
      }
      if (seat) { mount(seat, D.bones, D.parents); W.forEach((m, i) => m.copy(seat![i])); } table.ride = { at: row, n: 2, len: 2, speed: 0 }; write(); write();
      const bones = new THREE.DataTexture(data, nb * 3, frames, THREE.RGBAFormat, THREE.HalfFloatType); bones.needsUpdate = true;
      const [map, nm, hair] = await Promise.all([pic(r.img, 'jpeg', true), pic(r.nm, 'jpeg', false), pic(r.hair, 'webp', true)]);
      const shape: Record<string, THREE.BufferAttribute> = {}, A = (n: string, a: any, s: number, norm = false) => { shape[n] = new THREE.BufferAttribute(a, s, norm); }; A('position', new Int16Array(bytes(r.p)), 3); A('nk', new Int8Array(bytes(r.n)), 4); A('uv', new Uint16Array(bytes(r.u)), 2, true); A('bi', new Uint8Array(bytes(r.bi)), 4); A('bw', new Uint8Array(bytes(r.bw)), 4, true);
      const vertexShader = /* glsl */ `precision highp float; precision highp int; uniform highp sampler2D bones; attribute vec4 nk, bi, bw, place, anim, look, glow, way; varying vec3 vN, vW, vL, vWay; varying vec4 vGlow; varying vec2 vUv; varying float vK, vT;
        mat3x4 bone(int b, int f){ b *= 3; return mat3x4(texelFetch(bones, ivec2(b, f), 0), texelFetch(bones, ivec2(b + 1, f), 0), texelFetch(bones, ivec2(b + 2, f), 0)); }
        void main(){ vec4 p = vec4(position / 160.0, 1.0); int a = int(anim.x + 0.5), b = int(anim.y + 0.5); mat3x4 m = mat3x4(0.0);
          for (int i = 0; i < 4; i++) { if (bw[i] <= 0.0) continue; int k = int(bi[i] + 0.5); mat3x4 s = bone(k, a) * (1.0 - anim.z) + bone(k, b) * anim.z; m += s * bw[i]; }
          vec3 w = vec3(dot(m[0].xyz, p.xyz), dot(m[1].xyz, p.xyz), dot(m[2].xyz, p.xyz)) * 0.01 + vec3(m[0].w, m[1].w, m[2].w), n = nk.xyz / 127.0; n = vec3(dot(m[0].xyz, n), dot(m[1].xyz, n), dot(m[2].xyz, n));
          float c = cos(place.w), s = sin(place.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c) * mat3(1.0, 0.0, 0.0, 0.0, cos(look.z), sin(look.z), 0.0, -sin(look.z), cos(look.z)) * mat3(cos(look.w), sin(look.w), 0.0, -sin(look.w), cos(look.w), 0.0, 0.0, 0.0, 1.0); /* look.zw: leaning with an e-bike */ vK = floor(nk.w / 20.0 + 0.5); vT = look.x; if (vK > 3.5 && look.y < 0.5) w = vec3(0.0); vL = w; w = R * w * anim.w + place.xyz; vN = R * n; vUv = uv; vW = w; vGlow = glow; vWay = way.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
      const make = (pass: 0 | 1) => {
        const m = new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, map: { value: map }, nm: { value: nm }, hair: { value: hair }, bones: { value: bones } }, toneMapped: false, side: THREE.DoubleSide, vertexShader,
          fragmentShader: /* glsl */ `#define HAIR ${pass}
          ${LIVE_LIGHT} uniform sampler2D map, nm, hair; varying vec3 vN, vW, vL, vWay; varying vec4 vGlow; varying vec2 vUv; varying float vK, vT;
          void main(){
            float gone = hidden(0.03); if (gone <= 0.01) discard; vec3 n = normalize(vN), ray = normalize(vW - eye), c; float a = 1.0; bool face = vK > 1.5 && vK < 2.5, strand = vK > 2.5 && vK < 3.5, skin = vK > 0.5 && vK < 1.5; float away = dot(n, ray); if (away > 0.0) n = strand || !gl_FrontFacing ? -n : normalize(n - ray * away * 1.02); // at the rim of a cheek the normal only just turns away: bent back, not flipped into the light
            if (strand) { vec4 h = texture2D(hair, vUv); c = h.rgb; a = h.a; } else if (vK > 3.5) c = vec3(0.10); else { vec2 q = vec2(clamp(vUv.x, 0.002, 0.998) * 0.5 + (face ? 0.5 : 0.0), vUv.y); c = texture2D(map, q).rgb;
              vec3 t = texture2D(nm, q).xyz * 2.0 - 1.0, dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 T = dx * uy.y - dy * ux.y, B = dy * ux.x - dx * uy.x; float det = ux.x * uy.y - ux.y * uy.x, s = det < 0.0 ? -1.0 : 1.0, len = max(dot(T, T), dot(B, B)); if (len > 0.0) { float k = s / sqrt(len); n = normalize(n * max(t.z, 0.2) + T * k * t.x * 0.9 + B * k * t.y * 0.9); } }
            if (HAIR == 0) { if (strand && a < 0.62) discard; a = 1.0; } else { if (a < 0.03) discard; a = smoothstep(0.03, 0.62, a); }
            float warm = c.r - c.b; bool flesh = skin || (face && warm > 0.13 && c.r > 0.32); vec3 alb = pow(clamp(c, 0.0, 1.0), vec3(2.2)); if (flesh) alb *= mix(vec3(0.96, 0.96, 0.96), vec3(1.08, 1.11, 1.17), vT); else if (face || strand) alb *= mix(0.8, 1.35, fract(vT * 7.3)); else alb *= mix(0.92, 1.06, fract(vT * 3.7));
            float wrap = flesh ? 0.28 : strand ? 0.30 : 0.10, ndl = dot(n, dir), nl = max((ndl + wrap) / (1.0 + wrap), 0.0), gk = 0.0, sh = 0.0; vec3 gs, gb, amb, sun = sunC;
            if (vGlow.w > 0.5) { if (flesh) alb *= 1.28; amb = glowOn(vGlow.rgb, vWay, n); sh = nl > 0.0 ? sunny3(vW, normalize(vN)) : 0.0; } else { sh = nl > 0.0 ? sunny3(vW, normalize(vN)) : 0.0; amb = skyC * mix(0.58, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y); gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk); if (lamps > 0.0) amb += lamps * (lampLight(vW, n, 0.15) + vec3(0.9, 0.76, 0.58) * 0.045); amb *= mix(0.62, 1.0, smoothstep(-0.05, 0.8, vL.y)); }
            float under = face || strand ? mix(0.62, 1.0, smoothstep(-0.75, 0.15, n.y)) : 1.0; amb *= under; // chin and brow shade themselves
            vec3 lit = alb * (amb + sun * nl * sh); if (flesh) lit += alb * vec3(0.32, 0.07, 0.03) * sun * sh * smoothstep(0.35, 0.0, abs(ndl - 0.08)) * 0.55;
            vec3 h = normalize(dir - ray); float gloss = flesh ? 26.0 : strand || face ? 22.0 : 7.0, amt = flesh ? 0.05 : strand || face ? 0.012 : 0.006, fr = pow(1.0 - max(dot(-ray, n), 0.0), 4.0); lit += sun * sh * pow(max(dot(n, h), 0.0), gloss) * amt * max(ndl, 0.0) * 3.0 + amb * fr * 0.05;
            a *= gone; gl_FragColor = vec4((vGlow.w > 0.5 ? roomFinish(lit) : film(lit)) * a, a); }` });
        m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.transparent = pass === 1; m.depthWrite = pass === 0; return m;
      };
      const full = new Uint16Array(bytes(r.f)), at3 = Float32Array.from(shape.position.array as Int16Array), less = (from: number, n: number, share: number) => MeshoptSimplifier.simplify(Uint32Array.from(full.subarray(from, from + n)), at3, 3, Math.floor(n * share / 3) * 3, 0.03, ['LockBorder'])[0];
      const cut = [less(0, r.hairAt, 0.2), less(r.hairAt, r.hairN, 0.5)], far = new Uint16Array(cut[0].length + cut[1].length); far.set(cut[0]); far.set(cut[1], cut[0].length);
      const lods = [{ f: full, at: r.hairAt, n: r.hairN }, { f: far, at: cut[0].length, n: cut[1].length }].map((L): Lod => {
        const data = ['place', 'anim', 'look', 'glow', 'way'].map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; }), idx = new THREE.BufferAttribute(L.f, 1);
        const geo = () => { const g = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(shape)) g.setAttribute(k, a); ['place', 'anim', 'look', 'glow', 'way'].forEach((k, i) => g.setAttribute(k, data[i])); g.setIndex(idx); g.instanceCount = 0; return g; };
        const solid = new THREE.Mesh(geo(), make(0)), soft = geo(); soft.setDrawRange(L.at, L.n); const wisp = new THREE.Mesh(soft, make(1)); solid.frustumCulled = wisp.frustumCulled = false; solid.renderOrder = 1; wisp.renderOrder = 2; wisp.name = 'wisps'; this.group.add(solid, wisp); return { data, meshes: [solid, wisp], count: 0 };
      });
      this.bodies.push({ raw: { name: r.name, H: r.H, sex: r.sex }, clips: table, lods });
    }
    const blob = new THREE.ShaderMaterial({ uniforms: live.uniforms, transparent: true, depthWrite: false, toneMapped: false, vertexShader: `varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${LIVE_LIGHT} varying vec2 q; void main(){ float k = max(0.0, 1.0 - dot(q, q)); if (hidden(0.02) <= 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * 0.55); }`, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.feet = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blob, MAX); this.feet.frustumCulled = false; this.feet.renderOrder = 0;
    live.scene.add(this.group, this.feet); live.casters.push(this.group);
  }

  /** somebody on a way stops for what stands in front of him */
  /** steps out of the way of a vehicle that waits in front: sgn says to which side of its heading */
  aside(s: Someone, sgn: number, yaw: number, dt: number) {
    if (s.pose === 'sit' || Math.abs(s.stray ?? 0) > 1.3) return; const d = dt * 0.9 * sgn, e = -Math.cos(s.yaw - yaw) * d;
    s.pos.x += Math.cos(yaw) * d; s.pos.z -= Math.sin(yaw) * d; s.side += e; s.stray = (s.stray ?? 0) + (Math.abs(e) > Math.abs(d) * 0.3 ? e : d);
  }
  /** jumps clear of something fast: sgn says to which side of its heading. `free`: is there room at a place */
  startle(s: Someone, sgn: number, yaw: number, free: (x: number, z: number) => boolean, far = 1.7) {
    if (s.leap || s.pose === 'sit' || s.pose === 'chair') return false; const c = Math.cos(yaw), n = Math.sin(yaw), ok = (k: number) => [0.5, 1].every(q => free(s.pos.x + c * far * q * k, s.pos.z - n * far * q * k)); if (!ok(sgn)) { if (!ok(-sgn)) return false; sgn = -sgn; } s.leap = { t: 0, sgn, yaw, far }; return true;
  }
  /** one moment of such a jump: off the ground, sideways, then two unsteady steps */
  private leaping(s: Someone, dt: number) {
    const l = s.leap!, T = 0.42, was = Math.min(1, l.t / T); l.t += dt; const now = Math.min(1, l.t / T), d = (now * (2 - now) - was * (2 - was)) * l.far * l.sgn, dx = Math.cos(l.yaw) * d, dz = -Math.sin(l.yaw) * d;
    if (s.route) { const e = -(dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)); s.side += e; s.stray = (s.stray ?? 0) + e; } else { s.pos.x += dx; s.pos.z += dz; }
    if (l.t > 1.5) { s.leap = undefined; s.tip = undefined; return; } const k = l.t < T ? Math.sin(now * Math.PI * 0.75) : Math.exp(-(l.t - T) * 4) * Math.cos((l.t - T) * 7) * 0.7, a = l.yaw - s.yaw; s.tip = { x: -Math.sin(a) * l.sgn * 0.42 * k, y: -Math.cos(a) * l.sgn * 0.42 * k };
  }
  private waits(s: Someone) { const k = this.keep; if (!k.r) return false; const dx = k.x - s.pos.x, dz = k.z - s.pos.z, d = Math.hypot(dx, dz); return d < k.r + 0.9 && dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw) > 0.25 * d; }
  add(body: number, o: Partial<Someone> & { pose: Pose }) { if (this.list.length < MAX) this.list.push(this.make(body, o, this.list.length)); }
  make(body: number, o: Partial<Someone> & { pose: Pose }, i: number): Someone {
    const r = (k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, set = VARIANTS[o.pose];
    return { body, clip: set[Math.floor(r(1) * set.length)], pos: new THREE.Vector3(), yaw: 0, size: (body < 5 ? 0.925 : 0.95) + r(2) * 0.05, tint: r(3), phase: r(5), rate: 0.94 + r(6) * 0.12, at: 0, dirn: 1, side: 0, seed: r(7) * 100, glasses: body < 5 && r(8) < 0.42, seat: 0, ...o };
  }

  /** the figure the player steers, drawn in full; `ground`: height of paving, lawn or bridge at a point (set by populate) */
  hero: Someone | null = null; private one: Someone[] = []; ground: (x: number, z: number, max?: number) => number = () => 0.03;
  /** nobody walks into this place (a vehicle or the player); radius 0: off */
  readonly keep = { x: 0, z: 0, r: 0 };

  private seen = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.4); private m = new THREE.Matrix4();
  update(dt: number, time: number, cam: THREE.PerspectiveCamera) {
    if (!this.ready) return; dt = Math.min(dt, 0.1); for (const b of this.bodies) for (const l of b.lods) l.count = 0; let blobs = 0; this.seen.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.one.length = 0; if (this.hero) this.one.push(this.hero);
    for (const l of [this.list, this.guests, this.one]) for (const s of l) {
      if (s.unseen) { if (s.leap) this.leaping(s, dt); continue; } const b = this.bodies[s.body]; let c = b.clips[s.clip];
      if (s.route && this.waits(s)) c = b.clips.idle; else if (s.route) {
        const L = s.route, v = c.speed * s.size * s.rate; s.at += v * dt * s.dirn; if (L.closed) s.at = (s.at + L.total) % L.total; else if (s.at > L.total - 0.3) s.dirn = -1; else if (s.at < 0.3) s.dirn = 1;
        const p = along(L, s.at), q = along(L, s.at + s.dirn * 0.7), dx = q.x - p.x, dz = q.z - p.z, want = Math.atan2(dx, dz); let turn = want - s.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); if (dx * dx + dz * dz > 0.01) s.yaw += turn * Math.min(1, dt * 4);
        if (s.stray && !s.leap) { const k = s.stray * Math.min(1, dt * 0.5); s.side -= k; s.stray -= k; }
        s.pos.set(p.x - Math.cos(want) * s.side, p.y, p.z + Math.sin(want) * s.side);
      }
      if (s.leap) this.leaping(s, dt); const hop = s.leap && s.leap.t < 0.42 ? Math.sin(s.leap.t / 0.42 * Math.PI) * 0.26 : 0;
      const d = s.pos.distanceTo(cam.position); const b2 = b.lods[d < CLOSE ? 0 : 1]; if (d > this.reach || b2.count >= MAX) continue; this.ball.center.copy(s.pos).y += 0.9; this.ball.radius = d < 60 ? 8 : 1.6; if (!this.seen.intersectsSphere(this.ball)) continue; // near ones may still throw a shadow into view
      const f = ((time * s.rate / c.len + s.phase) % 1) * c.n, f0 = Math.floor(f) % c.n, i = b2.count++, now = c === b.clips.idle ? 'idle' : s.clip;
      let r0 = c.at + f0, r1 = c.at + (f0 + 1) % c.n, mix = f - Math.floor(f); if (s.was && s.was !== now) { s.fade = 1; } s.was = now; if (s.fade) { s.fade = Math.max(0, s.fade - dt * 5.5); r1 = r0; r0 = s.row!; mix = 1 - s.fade; } else s.row = r0;
      const [place, anim, look, glow, way] = b2.data; if (s.glow) { glow.setXYZW(i, s.glow.r, s.glow.g, s.glow.b, 1); way.setXYZW(i, s.way!.x, s.way!.y, s.way!.z, 0); } else glow.setW(i, 0); place.setXYZW(i, s.pos.x, s.pos.y + hop, s.pos.z, s.yaw); anim.setXYZW(i, r0, r1, mix, s.size); look.setXYZW(i, s.tint, s.glasses ? 1 : 0, s.tip?.x ?? 0, s.tip?.y ?? 0);
      if (d < 70 && s.pose !== 'sit' && s.pose !== 'chair') this.feet.setMatrixAt(blobs++, this.m.makeRotationY(s.yaw).scale(new THREE.Vector3(0.27, 1, s.route ? 0.34 : 0.22)).setPosition(s.pos.x, s.pos.y + 0.014, s.pos.z));
    }
    for (const b of this.bodies) for (const l of b.lods) { for (const m of l.meshes) { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = l.count; m.visible = l.count > 0; } for (const a of l.data) { a.clearUpdateRanges(); a.addUpdateRange(0, l.count * 4); a.needsUpdate = true; } }
    this.feet.count = blobs; this.feet.instanceMatrix.needsUpdate = true; this.feet.visible = blobs > 0;
  }
}
/** Turns the seated posture into somebody riding an e-bike (vehicles.ts): hands on the grips, feet on the footboard. In centimetres, +z ahead. */
function mount(W: THREE.Matrix4[], names: string[], parents: number[]) {
  const V = THREE.Vector3, k = 1 / 0.965, id = (n: string) => names.indexOf('Bip01_' + n), at = (i: number) => new V().setFromMatrixPosition(W[i]), below = (i: number) => { const r = [i]; for (let j = i + 1; j < W.length; j++) if (r.includes(parents[j])) r.push(j); return r; };
  const turn = (i: number, q: THREE.Quaternion) => { const p = at(i), m = new THREE.Matrix4().makeTranslation(p).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(p.negate())); for (const j of below(i)) W[j].premultiply(m); };
  const spin = (i: number) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(W[i])), from = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(a.normalize(), b.normalize());
  const shift = new V(0, 87 * k, -30 * k).sub(at(id('Pelvis'))); for (const m of W) m.premultiply(new THREE.Matrix4().makeTranslation(shift));
  turn(id('Spine'), new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), 0.10));
  const reach = (a: number, b: number, c: number, goal: THREE.Vector3, pole: THREE.Vector3) => { // two bones: a → b → c, the joint b bends towards the pole
    const keep = spin(c), A = at(a), l1 = A.distanceTo(at(b)), l2 = at(b).distanceTo(at(c)), way = goal.clone().sub(A), d = Math.min(way.length(), (l1 + l2) * 0.995), dir = way.normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(), joint = A.clone().addScaledVector(dir, x).addScaledVector(side, h), end = A.clone().addScaledVector(dir, d);
    turn(a, from(at(b).sub(A), joint.clone().sub(A))); turn(b, from(at(c).sub(at(b)), end.clone().sub(at(b)))); turn(c, keep.multiply(spin(c).invert()));
  };
  for (const s of ['L', 'R']) { const e = Math.sign(at(id(s + '_Thigh')).x); reach(id(s + '_Thigh'), id(s + '_Calf'), id(s + '_Foot'), new V(e * 11.5 * k, 41 * k, 9 * k), new V(e * 0.25, 0.5, 1)); reach(id(s + '_UpperArm'), id(s + '_Forearm'), id(s + '_Hand'), new V(e * 29.5 * k, 107 * k, 21 * k), new V(e * 0.8, -0.8, -0.4)); }
}
function along(r: Route, at: number) { const s = r.closed ? (at + r.total) % r.total : THREE.MathUtils.clamp(at, 0, r.total); let i = 1; while (i < r.len.length - 1 && r.len[i] < s) i++; const a = r.pts[i - 1], b = r.pts[i], k = (s - r.len[i - 1]) / Math.max(r.len[i] - r.len[i - 1], 1e-5); return a.clone().lerp(b, k); }
export function makeRoute(pts: THREE.Vector3[], closed: boolean): Route { const p = closed ? [...pts, pts[0].clone()] : pts, len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + p[i].distanceTo(p[i - 1])); return { pts: p, len, total: len[len.length - 1], closed }; }

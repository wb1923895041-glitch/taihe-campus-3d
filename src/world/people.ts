import { file } from '../core/files';
import * as THREE from 'three';
import { fill } from '../core/picture';
import { LIVE_LIGHT, LivePass } from '../core/live';

/* People: heads and hair of the VRoid sample characters (CC0) on bodies and motion-captured movement from the Microsoft Rocketbox avatar
   library (MIT licence), dressed in an invented navy and white uniform; put together by scripts/people/anime.py. On top of the captured motion
   everybody blinks, speaks, looks round and has hair that swings (see `lively`). Nobody here is a real pupil or teacher. */

type Raw = { name: string; sex: 'm' | 'f'; cloth: string; nv: number; H: number; hip: number; skin: number[]; head: number[]; p: string; n: string; u: string; bi: string; bw: string; m: string[]; lods: { f: string; at: number; n: number }[]; rest: string; inv: string; img: string };
type ClipRaw = { n: number; len: number; speed: number; dq: string; dp: string };
type Clip = { at: number; n: number; len: number; speed: number };
type Body = { raw: { name: string; H: number; sex: 'm' | 'f' }; clips: Record<string, Clip>; lods: Lod[]; /** where the bones in KEPT are, by line of the picture: metres, standing at the origin. Only for what somebody with a parachute does */ joints: Map<number, Float32Array> };
/** three grades of detail, made beforehand by scripts/people/lods.mjs: every lash close by, about 4000 triangles across a room, 1700 further off */
type Lod = { data: THREE.InstancedBufferAttribute[]; meshes: THREE.Mesh[]; count: number };
const GRADES = [9.5, 24], DATA = ['place', 'anim', 'look', 'glow', 'way', 'act', 'gaze'];
/** numbers of the bodies: two boys, four girls, a teacher and his colleague */
export const BOYS = [0, 1], GIRLS = [2, 3, 4, 7], pupil = (body: number) => body < 5 || body === 7;
export type Pose = 'walk' | 'idle' | 'talk' | 'listen' | 'sit' | 'chair' | 'teach' | 'lean';
const VARIANTS: Record<Pose, string[]> = { walk: ['walk', 'walk2'], idle: ['idle', 'idle2'], talk: ['talk', 'talk2'], listen: ['listen', 'listen2'], sit: ['sit', 'sit2', 'think', 'sit3', 'look'], chair: ['chair'], teach: ['teach', 'talk'], lean: ['idle'] };
export type Someone = { body: number; pose: Pose; clip: string; pos: THREE.Vector3; yaw: number; size: number; tint: number; phase: number; rate: number; route?: Route; at: number; dirn: number; side: number; seed: number; glasses: boolean; seat: number; /** takes up room but is drawn elsewhere (naiwa.ts) */ unseen?: boolean; /** somebody indoors: the light where they are and the way it comes from (world), see Kit.sample */ glow?: THREE.Color; way?: THREE.Vector3; /** fades from the frame shown last into a new motion */ fade?: number; row?: number; was?: string; /** the two lines shown at the moment and how far between them */ rows?: [number, number, number]; /** how far they have stepped aside for somebody driving */ stray?: number; /** jumping out of the way of a vehicle: seconds since, side and heading */ leap?: { t: number; sgn: number; yaw: number; far: number }; /** pitch and roll of what they ride */ tip?: { x: number; y: number }; /** walks or stands with this person and talks with them */ mate?: Someone; /** face and head at the moment, see People.lively */ face?: Face };
/** lids, mouth and smile 0..1; turn and nod of the head in radians; eyes -1..1; `next`: when they do something else, `ease`: how fast the coming motion takes over */
type Face = { yaw: number; nod: number; gx: number; gy: number; smile: number; to: number; dip: number; look: number; until: number; next: number; ease: number; sway: number };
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
  /** where a bone (one of KEPT) of somebody is, in metres from his origin, before he is turned and sized. False: not known for what he does */
  joint(s: Someone, bone: string, out: THREE.Vector3): boolean {
    const b = this.bodies[s.body], i = KEPT.indexOf(bone) * 3, c = b?.clips[s.clip]; if (!c || i < 0) return false; const f = (s.phase % 1) * c.n, r = s.rows ?? [c.at + Math.floor(f), c.at + (Math.floor(f) + 1) % c.n, f % 1], q = b.joints.get(r[1]), p = b.joints.get(r[0]) ?? q; if (!q || !p) return false;
    out.set(p[i], p[i + 1], p[i + 2]).lerp(this.j.set(q[i], q[i + 1], q[i + 2]), r[2]); return true;
  } private j = new THREE.Vector3();

  async load(live: LivePass) {
    const w = window as any; await file('people', 'people_2');
    const D = w.__PEOPLE as { bones: string[]; parents: number[]; bodies: Raw[]; cloth: Record<string, { img: string; nm: string }>; clips: Record<'m' | 'f', Record<string, ClipRaw>> }; D.bodies.push(...w.__PEOPLE2); delete w.__PEOPLE; delete w.__PEOPLE2; const nb = D.bones.length, clips = { m: {}, f: {} } as Record<'m' | 'f', Record<string, { q: Int16Array; p: Float32Array; raw: ClipRaw }>>;
    for (const s of ['m', 'f'] as const) await Promise.all(Object.entries(D.clips[s]).map(async ([k, c]) => { const [q, p] = await Promise.all([runs(c.dq, 2, nb * 4), runs(c.dp, 4, 3)]); clips[s][k] = { q: new Int16Array(q), p: new Float32Array(p), raw: c }; }));
    const pic = (b: string, type: string, color: boolean) => { const t = new THREE.Texture(); t.colorSpace = THREE.NoColorSpace; t.anisotropy = color ? 8 : 2; t.premultiplyAlpha = false; return fill(t, `data:image/${type};base64,` + b); };
    const cloth = Object.fromEntries(await Promise.all(Object.entries(D.cloth).map(async ([k, c]) => [k, await Promise.all([pic(c.img, 'jpeg', true), pic(c.nm, 'jpeg', false)])]))) as Record<string, [THREE.Texture, THREE.Texture]>;
    for (const r of D.bodies) {
      // every frame of every motion becomes one line of a picture: the finished bone matrices, ready for the graphics card
      const own = clips[r.sex], names = Object.keys(own), frames = names.reduce((s, k) => s + own[k].raw.n, 0) + 2 + AIR_ROWS, data = new Uint16Array(frames * nb * 3 * 4), rest = new Float32Array(bytes(r.rest)), inv = new Float32Array(bytes(r.inv)), table: Record<string, Clip> = {}; let row = 0;
      const W = Array.from({ length: nb }, () => new THREE.Matrix4()), L = new THREE.Matrix4(), I = Array.from({ length: nb }, (_, i) => new THREE.Matrix4().fromArray(inv, i * 16)), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), H16 = THREE.DataUtils.toHalfFloat, S = new THREE.Matrix4(), base = own.idle.p[1], k = r.hip / base; let seat: THREE.Matrix4[] | null = null, stand: THREE.Matrix4[] | null = null; const joints = new Map<number, Float32Array>();
      const write = () => { for (let i = 0; i < nb; i++) { const e = S.multiplyMatrices(W[i], I[i]).elements, d = (row * nb + i) * 12; for (let a = 0; a < 3; a++) { data[d + a * 4] = H16(e[a]); data[d + a * 4 + 1] = H16(e[4 + a]); data[d + a * 4 + 2] = H16(e[8 + a]); data[d + a * 4 + 3] = H16(e[12 + a] * 0.01); } } row++; };
      const kept = KEPT.map(n => D.bones.indexOf('Bip01_' + n)), note = () => { joints.set(row, new Float32Array(kept.flatMap(i => [W[i].elements[12] * 0.01, W[i].elements[13] * 0.01, W[i].elements[14] * 0.01]))); };
      for (const name of names) {
        const c = own[name]; table[name] = { at: row, n: c.raw.n, len: c.raw.len, speed: c.raw.speed * k };
        for (let f = 0; f < c.raw.n; f++) { for (let i = 0; i < nb; i++) {
          const o = (f * nb + i) * 4; q.set(c.q[o], c.q[o + 1], c.q[o + 2], c.q[o + 3]).normalize(); if (i === 0) p.fromArray(c.p, f * 3).multiplyScalar(k); else p.fromArray(rest, i * 7);
          L.compose(p, q, one); if (D.parents[i] < 0) W[i].copy(L); else W[i].multiplyMatrices(W[D.parents[i]], L);
        } if (name === 'chair' && !f) seat = W.map(m => m.clone()); if (name === 'idle' && !f) stand = W.map(m => m.clone()); if (name === 'idle' || name === 'walk' || name === 'run') note(); write(); }
      }
      if (seat) { mount(seat, D.bones, D.parents); W.forEach((m, i) => m.copy(seat![i])); } table.ride = { at: row, n: 2, len: 2, speed: 0 }; write(); write();
      for (const [name, c] of Object.entries(AIR)) { table[name] = { at: row, n: c.n, len: c.len, speed: 0 }; for (let f = 0; f < c.n; f++) { const P = stand!.map(m => m.clone()); aloft(P, D.bones, D.parents, name, f); W.forEach((m, i) => m.copy(P[i])); note(); write(); } }
      const bones = new THREE.DataTexture(data, nb * 3, frames, THREE.RGBAFormat, THREE.HalfFloatType); bones.needsUpdate = true;
      const head = await pic(r.img, 'webp', true), [map, nm] = cloth[r.cloth];
      const shape: Record<string, THREE.BufferAttribute> = {}, A = (n: string, a: any, s: number, norm = false) => { shape[n] = new THREE.BufferAttribute(a, s, norm); }; A('position', new Int16Array(bytes(r.p)), 3); A('nk', new Int8Array(bytes(r.n)), 4); A('uv', new Uint16Array(bytes(r.u)), 2, true); A('bi', new Uint8Array(bytes(r.bi)), 4); A('bw', new Uint8Array(bytes(r.bw)), 4, true); r.m.forEach((m, i) => A('m' + i, new Int8Array(bytes(m)), 4));
      const vertexShader = (grade: number) => /* glsl */ `precision highp float; precision highp int; uniform highp sampler2D bones; uniform vec3 pivot; attribute vec4 nk, bi, bw, place, anim, look, glow, way, act, gaze; ${grade < 2 ? 'attribute vec4 m0, m1, m2;' : ''} varying vec3 vN, vW, vL, vWay, vUp; varying vec4 vGlow; varying vec2 vUv; varying float vK, vT;
        mat3x4 bone(int b, int f){ b *= 3; return mat3x4(texelFetch(bones, ivec2(b, f), 0), texelFetch(bones, ivec2(b + 1, f), 0), texelFetch(bones, ivec2(b + 2, f), 0)); }
        vec3 put(mat3x4 m, vec3 p){ return vec3(dot(m[0].xyz, p), dot(m[1].xyz, p), dot(m[2].xyz, p)) * 0.01 + vec3(m[0].w, m[1].w, m[2].w); }
        void main(){ vec4 p = vec4(position / 160.0, 1.0); int a = int(anim.x + 0.5), b = int(anim.y + 0.5); mat3x4 m = mat3x4(0.0); vK = floor(nk.w / 20.0 + 0.5); float turns = 0.0;
          ${grade < 2 ? `p.xyz += (m0.xyz * act.x + m1.xyz * act.y + m2.xyz * act.z) / 55.0; // lids, mouth, smile
          p.xy += gaze.yz * vec2(0.34, 0.2) * m0.w / 127.0; float loose = m1.w / 127.0; p.x += gaze.w * loose * 1.6; p.z -= way.w * loose * 3.0; // eyes; hair that swings` : ''}
          for (int i = 0; i < 4; i++) { if (bw[i] <= 0.0) continue; int k = int(bi[i] + 0.5); mat3x4 s = bone(k, a) * (1.0 - anim.z) + bone(k, b) * anim.z; m += s * bw[i]; turns += k == ${D.bones.indexOf('Bip01_Head')} ? bw[i] : k == ${D.bones.indexOf('Bip01_Neck')} ? bw[i] * 0.4 : 0.0; }
          vec3 w = put(m, p.xyz), n = nk.xyz / 127.0, up = vec3(m[0].z, m[1].z, m[2].z); n = vec3(dot(m[0].xyz, n), dot(m[1].xyz, n), dot(m[2].xyz, n));
          ${grade < 2 ? `if (turns > 0.0) { int h = ${D.bones.indexOf('Bip01_Head')}; vec3 at = put(bone(h, a) * (1.0 - anim.z) + bone(h, b) * anim.z, pivot); float y = act.w * turns, x = gaze.x * turns, cy = cos(y), sy = sin(y), cx = cos(x), sx = sin(x);
            mat3 T = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx); w = at + T * (w - at); n = T * n; up = T * up; }` : ''}
          float c = cos(place.w), s = sin(place.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c) * mat3(1.0, 0.0, 0.0, 0.0, cos(look.z), sin(look.z), 0.0, -sin(look.z), cos(look.z)) * mat3(cos(look.w), sin(look.w), 0.0, -sin(look.w), cos(look.w), 0.0, 0.0, 0.0, 1.0); /* look.zw: leaning with an e-bike, jumping aside */ vT = look.x; if (vK > 3.5 && vK < 4.5 && look.y < 0.5) w = vec3(0.0); vL = w; w = R * w * anim.w + place.xyz; vN = R * n; vUp = R * up; vUv = uv; vW = w; vGlow = glow; vWay = way.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
      const make = (pass: 0 | 1, grade: number) => {
        const m = new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, map: { value: map }, nm: { value: nm }, head: { value: head }, bones: { value: bones }, pivot: { value: new THREE.Vector3().fromArray(r.head) }, tone: { value: new THREE.Vector3().fromArray(r.skin) } }, toneMapped: false, side: THREE.DoubleSide, vertexShader: vertexShader(grade),
          fragmentShader: /* glsl */ `#define HAIR ${pass}
          ${LIVE_LIGHT} uniform sampler2D map, nm, head; uniform vec3 tone; varying vec3 vN, vW, vL, vWay, vUp; varying vec4 vGlow; varying vec2 vUv; varying float vK, vT;
          void main(){
            float gone = hidden(0.03); if (gone <= 0.01) discard; vec3 n = normalize(vN), ray = normalize(vW - eye), c; float a = 1.0;
            bool cloth = vK < 0.5, hand = vK > 0.5 && vK < 1.5, face = vK > 1.5 && vK < 2.5, strand = vK > 2.5 && vK < 3.5, glass = vK > 3.5 && vK < 4.5, ball = vK > 4.5 && vK < 5.5, line = vK > 5.5, flesh = hand || face; float away = dot(n, ray);
            if (away > 0.0) n = strand || !gl_FrontFacing ? -n : normalize(n - ray * away * 1.02); // at the rim of a cheek the normal only just turns away: bent back, not flipped into the light
            if (glass) c = vec3(0.10); else if (cloth || hand) { c = texture2D(map, vUv).rgb; if (hand) c = tone * c.g * 1.16;
              vec3 t = texture2D(nm, vUv).xyz * 2.0 - 1.0, dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 T = dx * uy.y - dy * ux.y, B = dy * ux.x - dx * uy.x; float det = ux.x * uy.y - ux.y * uy.x, s = det < 0.0 ? -1.0 : 1.0, len = max(dot(T, T), dot(B, B)); if (hand) t.xy *= 0.25; if (len > 0.0) { float k = s / sqrt(len); n = normalize(n * max(t.z, 0.2) + T * k * t.x * 0.9 + B * k * t.y * 0.9); }
            } else { vec4 h = texture2D(head, vUv); c = h.rgb; a = face ? 1.0 : h.a; }
            if (HAIR == 0) { if ((strand || line || ball) && a < 0.55) discard; a = 1.0; } else { if (a < 0.03) discard; a = smoothstep(0.03, 0.6, a); }
            vec3 alb = pow(clamp(c, 0.0, 1.0), vec3(2.2)); if (flesh) alb *= mix(vec3(0.58, 0.55, 0.53), vec3(0.70, 0.69, 0.69), vT); else if (strand) alb *= mix(vec3(0.62, 0.62, 0.66), vec3(1.25, 1.12, 1.02), fract(vT * 7.3)); else if (ball || line) alb *= 0.88; else alb *= mix(0.92, 1.06, fract(vT * 3.7));
            float wetOut = vGlow.w > 0.5 ? 0.0 : wet; if (cloth) alb *= mix(1.0, 0.72, wetOut * 0.85);
            float raw = dot(n, dir), wrap = flesh ? 0.34 : strand ? 0.32 : 0.12, nl = max((raw + wrap) / (1.0 + wrap), 0.0), gk = 0.0, sh = 0.0; if (flesh) nl = mix(nl, smoothstep(0.03, 0.58, nl) * 0.90, 0.52); if (ball || line) nl = 0.64 * smoothstep(-0.5, 0.3, dot(normalize(vN), dir)) + 0.14;
            vec3 gs, gb, amb, sun = sunC; if (nl > 0.0) sh = sunny3(vW, normalize(vN));
            if (vGlow.w > 0.5) { if (flesh) alb *= 1.5; else if (ball || line) alb *= 1.2; amb = glowOn(vGlow.rgb, vWay, ball || line ? normalize(n + vec3(0.0, 0.3, 0.0)) : n); } else { amb = skyC * mix(0.58, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y); gk = bounce(vW + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk); if (lamps > 0.0) amb += lamps * (lampLight(vW, n, 0.15) + vec3(0.9, 0.76, 0.58) * 0.045); amb *= mix(0.62, 1.0, smoothstep(-0.05, 0.8, vL.y)); }
            float under = face || strand ? mix(0.64, 1.0, smoothstep(-0.75, 0.18, n.y)) : 1.0; if (strand) under *= mix(0.76, 1.0, smoothstep(0.0, 0.7, -dot(n, ray))); if (ball) under *= mix(0.72, 1.0, smoothstep(0.45, -0.15, n.y)); amb *= under;
            vec3 viewD = -ray; float nv = max(dot(viewD, n), 0.0), fr = pow(1.0 - nv, 4.0), fr3 = pow(1.0 - nv, 3.0);
            // AAA Detroit-style 3-point portrait studio fill & cool-steel rim separation
            vec3 camRight = normalize(vec3(-ray.z, 0.0, ray.x)), keyDir = normalize(viewD * 0.72 + camRight * 0.45 + vec3(0.0, 0.48, 0.0));
            vec3 rimDir = normalize(-viewD * 0.55 - camRight * 0.65 + vec3(0.0, 0.52, 0.0));
            float cinK = 0.22 + cinema * 0.78, keyN = max(dot(n, keyDir), 0.0), rimMask = smoothstep(0.05, 0.85, max(dot(n, rimDir), 0.0)) * fr3;
            vec3 lit = alb * (amb + sun * nl * sh + vec3(1.0, 0.91, 0.82) * keyN * cinema * 0.24);
            // Dual-lobe skin subsurface scattering (warm hemoglobin terminator bleed + backlit ear/cheek glow)
            if (flesh) {
              float sss = smoothstep(0.42, 0.0, abs(raw - 0.06)) * (0.48 + cinema * 0.25);
              float backSss = pow(max(dot(ray, dir), 0.0), 3.0) * fr3 * 0.35;
              lit += alb * vec3(0.42, 0.11, 0.06) * (sun * sh * (sss + backSss) + vec3(0.35, 0.24, 0.18) * keyN * cinema * 0.14);
            }
            vec3 h = normalize(dir + viewD), hKey = normalize(keyDir + viewD);
            if (strand) {
              // Dual-lobe Kajiya-Kay anisotropic hair sheen
              vec3 lock = normalize(vUp - n * dot(vUp, n));
              float g1 = dot(lock, normalize(h + n * 0.14)), g2 = dot(lock, normalize(h - n * 0.22)), gSky = dot(lock, normalize(normalize(vec3(0.0, 1.0, 0.0) + viewD) + n * 0.12));
              float vis = smoothstep(-0.2, 0.5, nv);
              lit += (vec3(0.85, 0.88, 0.95) * pow(max(1.0 - g1 * g1, 0.0), 84.0) * 0.42 + (alb * 1.1 + 0.02) * pow(max(1.0 - g2 * g2, 0.0), 28.0) * 0.48) * sun * sh * vis;
              lit += (alb * 0.95 + 0.02) * amb * pow(max(1.0 - gSky * gSky, 0.0), 22.0) * 0.65 * vis;
              lit += vec3(0.55, 0.82, 1.0) * rimMask * (0.18 + cinema * 0.38);
            } else if (ball) {
              // Wet corneal dual catchlights (key/sun glint + soft studio sky reflection + wet glaze)
              float cSun = pow(max(dot(n, h), 0.0), 190.0) * (0.85 + sh * 0.65);
              float cKey = pow(max(dot(n, hKey), 0.0), 140.0) * (0.55 + cinema * 0.55);
              float cSky = pow(max(dot(n, normalize(vec3(0.0, 0.85, 0.0) + viewD)), 0.0), 42.0) * 0.18;
              lit += (sun * cSun + vec3(0.95, 0.98, 1.0) * (cKey + cSky)) * 1.35 + skyC * fr * 0.28;
            } else if (flesh) {
              // Dual-lobe skin specular (broad velvet oil + tight micro-pore sheen) + rain gloss
              float fSkin = 0.028 + 0.972 * fr;
              float spBroad = pow(max(dot(n, h), 0.0), 18.0) * 0.045 + pow(max(dot(n, hKey), 0.0), 20.0) * 0.032 * cinK;
              float spTight = pow(max(dot(n, h), 0.0), 76.0) * (0.095 + wetOut * 0.28) + pow(max(dot(n, hKey), 0.0), 86.0) * (0.055 + wetOut * 0.16) * cinK;
              lit += (sun * sh * max(raw, 0.0) * (spBroad + spTight) * 2.8 + vec3(1.0, 0.96, 0.92) * (spBroad + spTight) * 0.75) * (0.55 + fSkin * 3.5);
              lit += (amb * 0.07 + vec3(0.45, 0.80, 1.0) * rimMask * (0.14 + cinema * 0.34)) * (1.0 + wetOut * 0.6);
            } else if (!line) {
              // Woven cloth Charlie grazing sheen + wet clearcoat + Detroit cool rim backlight
              float clothSp = pow(max(dot(n, h), 0.0), mix(12.0, 64.0, wetOut)) * mix(0.024, 0.22, wetOut) * max(raw, 0.0) * 2.6;
              float sheen = fr3 * (0.08 + wetOut * 0.12);
              lit += sun * sh * clothSp + (alb * 0.45 + vec3(0.18)) * amb * sheen + vec3(0.45, 0.78, 1.0) * rimMask * (0.12 + cinema * 0.34);
            }
            a *= gone; gl_FragColor = vec4((vGlow.w > 0.5 ? roomFinish(lit) : film(lit)) * a, a); }` });
        m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.transparent = pass === 1; m.depthWrite = pass === 0; return m;
      };
      const lods = r.lods.map((L, grade): Lod => {
        const data = DATA.map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; }), idx = new THREE.BufferAttribute(new Uint16Array(bytes(L.f)), 1);
        const geo = () => { const g = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(shape)) g.setAttribute(k, a); DATA.forEach((k, i) => g.setAttribute(k, data[i])); g.setIndex(idx); g.instanceCount = 0; return g; };
        const solid = new THREE.Mesh(geo(), make(0, grade)), soft = geo(); soft.setDrawRange(L.at, L.n); const wisp = new THREE.Mesh(soft, make(1, grade)); solid.frustumCulled = wisp.frustumCulled = false; solid.renderOrder = 1; wisp.renderOrder = 2; wisp.name = 'wisps'; this.group.add(solid); if (grade < 2) this.group.add(wisp); return { data, meshes: grade < 2 ? [solid, wisp] : [solid], count: 0 };
      });
      this.bodies.push({ raw: { name: r.name, H: r.H, sex: r.sex }, clips: table, lods, joints });
    }
    const blob = new THREE.ShaderMaterial({ uniforms: live.uniforms, transparent: true, depthWrite: false, toneMapped: false, vertexShader: `varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${LIVE_LIGHT} varying vec2 q; void main(){ float k = max(0.0, 1.0 - dot(q, q)); if (hidden(0.02) <= 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * 0.55); }`, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.feet = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blob, MAX); this.feet.frustumCulled = false; this.feet.renderOrder = 0;
    live.scene.add(this.group, this.feet); live.casters.push(this.group);
  }

  /** somebody on a way stops for what stands in front of him */
  /** steps out of the way of a vehicle that waits in front: sgn says to which side of its heading, far how many metres at most */
  aside(s: Someone, sgn: number, yaw: number, dt: number, far = 1.3) {
    if (s.pose === 'sit' || Math.abs(s.stray ?? 0) > far) return; const d = dt * 0.9 * sgn, e = -Math.cos(s.yaw - yaw) * d;
    s.pos.x += Math.cos(yaw) * d; s.pos.z -= Math.sin(yaw) * d; s.side += e; s.stray = (s.stray ?? 0) + (Math.abs(e) > Math.abs(d) * 0.3 ? e : d);
  }
  /** jumps clear of something fast: sgn says to which side of its heading. `free`: is there room at a place */
  startle(s: Someone, sgn: number, yaw: number, free: (x: number, z: number) => boolean, far = 1.7) {
    if (s.unseen || s.leap || s.pose === 'sit' || s.pose === 'chair') return false; const c = Math.cos(yaw), n = Math.sin(yaw), ok = (k: number) => [0.5, 1].every(q => free(s.pos.x + c * far * q * k, s.pos.z - n * far * q * k)); if (!ok(sgn)) { if (!ok(-sgn)) return false; sgn = -sgn; } s.leap = { t: 0, sgn, yaw, far }; return true;
  }
  /** one moment of such a jump: off the ground, sideways, then two unsteady steps */
  private leaping(s: Someone, dt: number) {
    const l = s.leap!, T = 0.42, was = Math.min(1, l.t / T); l.t += dt; const now = Math.min(1, l.t / T), d = (now * (2 - now) - was * (2 - was)) * l.far * l.sgn, dx = Math.cos(l.yaw) * d, dz = -Math.sin(l.yaw) * d;
    if (s.route) { const e = -(dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)); s.side += e; s.stray = (s.stray ?? 0) + e; } else { s.pos.x += dx; s.pos.z += dz; }
    if (l.t > 1.5) { s.leap = undefined; s.tip = undefined; return; } const k = l.t < T ? Math.sin(now * Math.PI * 0.75) : Math.exp(-(l.t - T) * 4) * Math.cos((l.t - T) * 7) * 0.7, a = l.yaw - s.yaw; s.tip = { x: -Math.sin(a) * l.sgn * 0.42 * k, y: -Math.cos(a) * l.sgn * 0.42 * k };
  }
  /** What the captured motion lacks: blinking, speech, a look round or at whoever comes near, now and then another way of standing. Nothing here changes where somebody is. */
  private lively(s: Someone, dt: number, time: number, cam: THREE.Vector3, d: number, moving: boolean) {
    const f = s.face ??= { yaw: 0, nod: 0, gx: 0, gy: 0, smile: 0, to: 0, dip: 0, look: 0, until: 0, next: time + 4 + (s.seed % 9), ease: 5.5, sway: 0 }, still = s.pose === 'sit' || s.pose === 'chair', hero = s === this.hero;
    if (!hero && !s.leap && s.rate > 0 && !s.route && time > f.next && VARIANTS[s.pose].includes(s.clip)) { // another posture, or the other one speaks
      const m = s.mate, swap = m && !m.route && (s.pose === 'talk' || s.pose === 'listen') && (m.pose === 'talk' || m.pose === 'listen') && s.pose !== m.pose; for (const o of swap ? [s, m] : [s]) { if (swap) o.pose = o.pose === 'talk' ? 'listen' : 'talk'; const set = VARIANTS[o.pose].filter(c => c !== o.clip && this.bodies[o.body].clips[c]); if (set.length) o.clip = set[Math.floor(Math.random() * set.length)]; if (o.face) { o.face.next = time + 9 + Math.random() * 14; o.face.ease = 1.5; } } }
    const talks = (s.pose === 'talk' || s.pose === 'teach' ? true : !hero && s.route && s.mate ? Math.sin(time * 0.42 + Math.min(s.seed, s.mate.seed)) * (s.seed < s.mate.seed ? 1 : -1) > 0.25 : false);
    if (time > f.until) { // somewhere else to look at
      f.until = time + 1.4 + Math.random() * (still ? 6 : 3.5); const k = Math.random(); f.look = 0; f.to = (Math.random() - 0.5) * (still ? 0.5 : 0.9) * (k < 0.4 ? 0.3 : 1); f.dip = still && s.pose !== 'chair' ? (k < 0.6 ? 0.16 : -0.06) : (Math.random() - 0.4) * 0.16;
      if (s.mate && k < (s.route ? 0.6 : 0.85)) f.look = 1; else if (!hero && d < 5.5 && k > 0.25) f.look = 2; }
    let yaw = f.to, nod = f.dip, warm = talks ? 0.42 : 0.14; const at = f.look === 1 && s.mate ? s.mate.pos : f.look === 2 && d < 6.0 ? cam : null;
    if (at) { const dx = at.x - s.pos.x, dz = at.z - s.pos.z, l = Math.hypot(dx, dz), t = Math.atan2(dx, dz) - s.yaw, turn = Math.atan2(Math.sin(t), Math.cos(t)); if (Math.abs(turn) < 1.5) { yaw = turn; nod = f.look === 2 ? -Math.atan2(cam.y - s.pos.y - (still ? 1.12 : 1.5) * s.size, Math.max(l, 0.6)) : 0; warm = 0.78; } }
    if (talks && d < 6.5) { nod += Math.sin(time * 3.8 + s.seed) * 0.065; yaw += Math.sin(time * 1.45 + s.seed * 1.7) * 0.055; }
    if (hero) { yaw *= moving ? 0.3 : talks ? 0.55 : 0.7; nod *= 0.55; } yaw = THREE.MathUtils.clamp(yaw, -0.95, 0.95); nod = THREE.MathUtils.clamp(nod, -0.35, 0.4); const e = 1 - Math.exp(-dt * 4.6), q = 1 - Math.exp(-dt * 16), clamp = THREE.MathUtils.clamp;
    f.gx += (clamp((yaw - f.yaw) * 2.2, -1, 1) - f.gx) * q; f.gy += (clamp((f.nod - nod) * 2.5, -1, 1) - f.gy) * q; f.yaw += (yaw - f.yaw) * e; f.nod += (nod - f.nod) * e; f.smile += (warm - f.smile) * e * 0.5; f.sway += ((moving ? 1 : 0) - f.sway) * e;
    const every = 2.6 + (s.seed % 3.1), beat = time / every + s.seed, n = Math.floor(beat), odd = Math.sin(n * 91.7 + s.seed) * 0.5 + 0.5, t = (beat - n - odd * 0.6) * every, lid = (x: number) => clamp(1 - Math.abs(x - 0.09) / 0.09, 0, 1), blink = Math.min(1, 1.25 * Math.max(lid(t), odd > 0.75 ? lid(t - 0.3) : 0));
    const word = talks && Math.sin(time * 1.1 + s.seed * 3) > -0.62 ? Math.abs(Math.sin(time * 8.3 + s.seed) * Math.sin(time * 5.1 + s.seed * 2)) * 0.68 : 0;
    return { blink, word, swing: Math.sin(time * (moving ? 5.2 : 1.3) + s.seed) * (moving ? 0.55 : 0.22), lag: f.sway * 0.5, f };
  }
  private waits(s: Someone) { const k = this.keep; if (!k.r) return false; const dx = k.x - s.pos.x, dz = k.z - s.pos.z, d = Math.hypot(dx, dz); return d < k.r + 0.9 && dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw) > 0.25 * d; }
  add(body: number, o: Partial<Someone> & { pose: Pose }) { if (this.list.length < MAX) this.list.push(this.make(body, o, this.list.length)); }
  make(body: number, o: Partial<Someone> & { pose: Pose }, i: number): Someone {
    const r = (k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, set = VARIANTS[o.pose];
    return { body, clip: set[Math.floor(r(1) * set.length)], pos: new THREE.Vector3(), yaw: 0, size: (pupil(body) ? 0.925 : 0.95) + r(2) * 0.05, tint: r(3), phase: r(5), rate: 0.94 + r(6) * 0.12, at: 0, dirn: 1, side: 0, seed: r(7) * 100, glasses: body === 5 || (pupil(body) && r(8) < 0.3), seat: 0, ...o };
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
      s.rows = undefined; const d = s.pos.distanceTo(cam.position); const grade = d < GRADES[0] ? 0 : d < GRADES[1] ? 1 : 2, b2 = b.lods[grade]; if (d > this.reach || b2.count >= MAX) continue; this.ball.center.copy(s.pos).y += 0.9; this.ball.radius = d < 60 ? 8 : 1.6; if (!this.seen.intersectsSphere(this.ball)) continue; // near ones may still throw a shadow into view
      const f = ((time * s.rate / c.len + s.phase) % 1) * c.n, f0 = Math.floor(f) % c.n, i = b2.count++, now = c === b.clips.idle ? 'idle' : s.clip;
      let r0 = c.at + f0, r1 = c.at + (f0 + 1) % c.n, mix = f - Math.floor(f); if (s.was && s.was !== now) { s.fade = 1; } s.was = now; if (s.fade) { s.fade = Math.max(0, s.fade - dt * (s.face?.ease ?? 5.5)); if (!s.fade && s.face) s.face.ease = 5.5; r1 = r0; r0 = s.row!; mix = 1 - s.fade; } else s.row = r0; s.rows = [r0, r1, mix];
      const [place, anim, look, glow, way, act, gaze] = b2.data; if (s.glow) { glow.setXYZW(i, s.glow.r, s.glow.g, s.glow.b, 1); way.setXYZW(i, s.way!.x, s.way!.y, s.way!.z, 0); } else glow.setW(i, 0); if (grade < 2) { const v = this.lively(s, dt, time, cam.position, d, now === 'walk' || now === 'walk2' || now === 'run' || now === 'ride'); act.setXYZW(i, v.blink, v.word, v.f.smile * (1 - v.word), v.f.yaw); gaze.setXYZW(i, v.f.nod, v.f.gx, v.f.gy, v.swing); way.setW(i, v.lag); } place.setXYZW(i, s.pos.x, s.pos.y + hop, s.pos.z, s.yaw); anim.setXYZW(i, r0, r1, mix, s.size); look.setXYZW(i, s.tint, s.glasses ? 1 : 0, s.tip?.x ?? 0, s.tip?.y ?? 0);
      if (d < 70 && s.pose !== 'sit' && s.pose !== 'chair' && !(s.clip in AIR)) this.feet.setMatrixAt(blobs++, this.m.makeRotationY(s.yaw).scale(new THREE.Vector3(0.27, 1, s.route ? 0.34 : 0.22)).setPosition(s.pos.x, s.pos.y + 0.014, s.pos.z));
    }
    for (const b of this.bodies) for (const l of b.lods) { for (const m of l.meshes) { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = l.count; m.visible = l.count > 0; } for (const a of l.data) { a.clearUpdateRanges(); a.addUpdateRange(0, l.count * 4); a.needsUpdate = true; } }
    this.feet.count = blobs; this.feet.instanceMatrix.needsUpdate = true; this.feet.visible = blobs > 0;
  }
}
/** bones that are moved by hand, in centimetres, +z ahead */
function rig(W: THREE.Matrix4[], names: string[], parents: number[]) {
  const V = THREE.Vector3, id = (n: string) => names.indexOf('Bip01_' + n), at = (i: number) => new V().setFromMatrixPosition(W[i]), below = (i: number) => { const r = [i]; for (let j = i + 1; j < W.length; j++) if (r.includes(parents[j])) r.push(j); return r; };
  const turn = (i: number, q: THREE.Quaternion) => { const p = at(i), m = new THREE.Matrix4().makeTranslation(p).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(p.negate())); for (const j of below(i)) W[j].premultiply(m); };
  const about = (i: number, x: number, y: number, z: number, a: number) => turn(i, new THREE.Quaternion().setFromAxisAngle(new V(x, y, z).normalize(), a));
  const spin = (i: number) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(W[i])), from = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(a.normalize(), b.normalize());
  const reach = (a: number, b: number, c: number, goal: THREE.Vector3, pole: THREE.Vector3, /** the hand goes with the arm */ loose = false) => { // two bones: a → b → c, the joint b bends towards the pole
    const keep = spin(c), A = at(a), l1 = A.distanceTo(at(b)), l2 = at(b).distanceTo(at(c)), way = goal.clone().sub(A), d = Math.min(way.length(), (l1 + l2) * 0.995), dir = way.normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(), joint = A.clone().addScaledVector(dir, x).addScaledVector(side, h), end = A.clone().addScaledVector(dir, d);
    turn(a, from(at(b).sub(A), joint.clone().sub(A))); turn(b, from(at(c).sub(at(b)), end.clone().sub(at(b)))); if (!loose) turn(c, keep.multiply(spin(c).invert()));
  };
  return { V, id, at, turn, about, reach };
}
/** Turns the seated posture into somebody riding an e-bike (vehicles.ts): hands on the grips, feet on the footboard. */
function mount(W: THREE.Matrix4[], names: string[], parents: number[]) {
  const { V, id, at, turn, reach } = rig(W, names, parents), k = 1 / 0.965;
  const shift = new V(0, 87 * k, -30 * k).sub(at(id('Pelvis'))); for (const m of W) m.premultiply(new THREE.Matrix4().makeTranslation(shift));
  turn(id('Spine'), new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), 0.10));
  for (const s of ['L', 'R']) { const e = Math.sign(at(id(s + '_Thigh')).x); reach(id(s + '_Thigh'), id(s + '_Calf'), id(s + '_Foot'), new V(e * 11.5 * k, 41 * k, 9 * k), new V(e * 0.25, 0.5, 1)); reach(id(s + '_UpperArm'), id(s + '_Forearm'), id(s + '_Hand'), new V(e * 29.5 * k, 107 * k, 21 * k), new V(e * 0.8, -0.8, -0.4)); }
}
/** Postures in the air (src/game/sky.ts), all of them upright; whoever falls is then tipped forward. `steer`: under a canopy, from the left toggle right
    down over both of them up to the right one down; `brake`: both, from up to right down */
const AIR: Record<string, { n: number; len: number }> = { fall: { n: 4, len: 2.2 }, suit: { n: 2, len: 2 }, steer: { n: 5, len: 1 }, brake: { n: 4, len: 1 } }, AIR_ROWS = 15, KEPT = ['L_UpperArm', 'R_UpperArm', 'L_Forearm', 'R_Forearm', 'L_Hand', 'R_Hand', 'L_Thigh', 'R_Thigh', 'L_Calf', 'R_Calf', 'L_Foot', 'R_Foot', 'Neck'];
function aloft(W: THREE.Matrix4[], names: string[], parents: number[], name: string, f: number) {
  const { V, id, at, about, reach } = rig(W, names, parents), prone = name === 'fall' || name === 'suit', lay = (i: number, x: number, y: number, z: number) => at(i).add(new V(x, y, z));
  for (const n of ['Spine', 'Spine1', 'Spine2']) about(id(n), 1, 0, 0, prone ? name === 'suit' ? -0.05 : -0.11 : -0.01); about(id('Neck'), 1, 0, 0, prone ? -0.3 : -0.04); about(id('Head'), 1, 0, 0, prone ? -0.38 : 0.02);
  for (const s of ['L', 'R']) {
    const hip = id(s + '_Thigh'), knee = id(s + '_Calf'), foot = id(s + '_Foot'), arm = id(s + '_UpperArm'), elbow = id(s + '_Forearm'), hand = id(s + '_Hand'), e = Math.sign(at(hip).x), leg = at(hip).distanceTo(at(knee)) + at(knee).distanceTo(at(foot)), long = at(arm).distanceTo(at(elbow)) + at(elbow).distanceTo(at(hand));
    if (name === 'fall') {
      const w = Math.sin(f / 4 * Math.PI * 2 + (e > 0 ? 0 : 1.2)) * 0.035; reach(hip, knee, foot, lay(hip, e * leg * 0.3, -leg * 0.72, -leg * (0.42 + w)), new V(e * 0.35, 0, 1), true); about(foot, 1, 0, 0, 0.5);
      about(id(s + '_Clavicle'), 0, 0, 1, e * 0.12); about(arm, 0, 0, 1, e * 1.35); reach(arm, elbow, hand, lay(arm, e * long * 0.62, long * (0.46 + w), -long * (0.2 - w)), new V(e, -0.9, -0.1), true);
    } else if (name === 'suit') {
      reach(hip, knee, foot, lay(hip, e * leg * 0.3, -leg * 0.945, -leg * 0.06), new V(e * 0.2, 0, 1), true); about(foot, 1, 0, 0, 0.95); about(arm, 0, 0, 1, e * 0.7); reach(arm, elbow, hand, lay(arm, e * long * 0.81, -long * 0.56, -long * 0.06), new V(0, 0.2, -1), true);
    } else {
      // toggles: 0 up beside the risers, 1 down at the hips
      const pull = name === 'brake' ? f / 3 : Math.max(0, (f - 2) / 2 * -e), up = 1 - pull, land = name === 'brake' ? pull : 0;
      reach(hip, knee, foot, lay(hip, e * leg * 0.02, -leg * (0.95 - 0.02 * land), leg * (0.13 + 0.14 * land)), new V(e * 0.15, 0, 1), true); about(foot, 1, 0, 0, 0.5 - 0.55 * land);
      about(id(s + '_Clavicle'), 0, 0, 1, e * (0.34 * up)); about(arm, 0, 0, 1, e * (0.5 + 1.9 * up)); const mid = pull * up * 4; // on the way down the hand passes in front of the shoulder
      reach(arm, elbow, hand, lay(arm, e * long * (0.06 + 0.16 * pull + 0.1 * mid), long * (0.93 - 1.72 * pull), long * (0.14 + 0.1 * pull + 0.22 * mid)), new V(e, -0.25 - pull * 0.6, 0.25 - pull * 0.9), true);
    }
    // a hand that holds something: every joint of the fingers bends
    if (name !== 'suit') { const tips = names.map((n, i) => ({ n, i })).filter(q => q.n.startsWith(`Bip01_${s}_Finger`) && !q.n.startsWith(`Bip01_${s}_Finger0`)).sort((a, b) => a.n < b.n ? -1 : 1), first = tips[0], last = tips[tips.length - 1]; if (first && last) { const over = at(last.i).sub(at(first.i)); for (const q of tips) { const o = over.clone().normalize(); about(q.i, o.x, o.y, o.z, (prone ? 0.12 : 0.75) * e); } } }
  }
}
function along(r: Route, at: number) { const s = r.closed ? (at + r.total) % r.total : THREE.MathUtils.clamp(at, 0, r.total); let i = 1; while (i < r.len.length - 1 && r.len[i] < s) i++; const a = r.pts[i - 1], b = r.pts[i], k = (s - r.len[i - 1]) / Math.max(r.len[i] - r.len[i - 1], 1e-5); return a.clone().lerp(b, k); }
export function makeRoute(pts: THREE.Vector3[], closed: boolean): Route { const p = closed ? [...pts, pts[0].clone()] : pts, len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + p[i].distanceTo(p[i - 1])); return { pts: p, len, total: len[len.length - 1], closed }; }

import * as THREE from 'three';
import { later } from '../core/files';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import type { People, Someone } from './people';
import { wx, wz } from './layout';

/* 奶蛙: a few of the yellow frogs known from the net wander about the campus and laugh at whoever comes near.
   The figure and its movements are “奶蛙 · 第九版” by lanlanyangyang, CC BY-NC 4.0, made smaller by scripts/naiwa/build.mjs (see THIRD_PARTY.md).
   It is fan art that goes back to 奶龙, not for sale and not by its owners. To take it off the site: set SHOW to false and delete public/naiwa.js;
   nothing else depends on it. Where they stand is made up. */
export const SHOW = true;
const HOMES: [number, number][] = [[197, 314], [222, 296], [184, 296], [168, 322], [236, 343.5], [296, 333], [100, 300], [75, 325]]; // survey metres
const SIZE = 0.94, SEEN = 170, LIVELY = 75, FINE = [5, 16]; // metres: drawn, moving; drawn with every triangle, with less than half of them, with few
const GREET = ['laugh', 'stifle', 'palm_fist'];

type Morph = { size: number; big: number; i: string; p: string; n: string };
type Track = { bone?: number; path?: 't' | 'r' | 's'; size: number; v: string };
type Raw = { top: number; nv: number; p: string; n: string; c: string; j: string; w: string; i: string; levels: number[]; morphs: Morph[]; bones: { name: string; up: number; t: number[]; r: number[]; s: number[] }[]; inv: string; clips: { name: string; len: number; times: string; tracks: Track[] }[] };
type Frog = { root: THREE.Group; mesh: THREE.SkinnedMesh; dark: THREE.Mesh; mixer: THREE.AnimationMixer; acts: Record<string, THREE.AnimationAction>; now: string; me: Someone; home: THREE.Vector3; to: THREE.Vector3 | null; wait: number; busy: number; rest: number; level: number; met: boolean; greeted: number };
export const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, bend = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** where nobody walks and nothing stands: shared by the frogs and the rest of the family (naifamily.ts) */
export type Room = { free: (x: number, z: number, r: number) => boolean; ways: THREE.Vector3[] };
export function openGround(people: People, room: Room) {
  const open = (x: number, z: number, me: Someone | null) => room.free(x, z, 0.6) && !room.ways.some(p => Math.hypot(p.x - x, p.z - z) < 1.7) && !people.list.some(q => q !== me && !q.route && Math.hypot(q.pos.x - x, q.pos.z - z) < 1.4);
  /** open ground near a place, off the ways people take */
  const spot = (x: number, z: number, reach = 9) => { for (let q = 0; q < 300; q++) { const a = q * 2.39996, d = Math.sqrt(q) * reach / 17.3, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (open(X, Z, null)) return new THREE.Vector3(X, people.ground(X, Z), Z); } return null; };
  /** a new place a few steps from home that can be reached in a straight line, or null */
  const stroll = (p: THREE.Vector3, home: THREE.Vector3, me: Someone) => { const a = Math.random() * 6.283, r = 1 + Math.random() * 3, X = home.x + Math.cos(a) * r, Z = home.z + Math.sin(a) * r, d = Math.hypot(X - p.x, Z - p.z), n = Math.ceil(d / 0.3); let ok = d > 1; for (let k = 1; ok && k <= n; k++) ok = open(p.x + (X - p.x) * k / n, p.z + (Z - p.z) * k / n, me); return ok ? new THREE.Vector3(X, 0, Z) : null; };
  return { open, spot, stroll };
}
/** soft skin in the light of the campus: `high` is the height above the ground, 0 to 1 */
export const SKIN_LIGHT = /* glsl */ `${LIVE_LIGHT}
      vec3 soft(vec3 alb, vec3 w, vec3 face, float high){ vec3 n = normalize(face), ray = normalize(w - eye), gs, gb; if (dot(n, ray) > 0.0) n = gl_FrontFacing ? normalize(n - ray * dot(n, ray) * 1.02) : -n;
        float ndl = dot(n, dir), nl = max((ndl + 0.2) / 1.2, 0.0), sh = nl > 0.0 ? sunny3(w, n) : 0.0;
        vec3 amb = skyC * mix(0.55, 1.0, n.y * 0.5 + 0.5) + sunC * 0.09 * (0.5 - 0.5 * n.y); float gk = bounce(w + vec3(0.0, 0.3, 0.0), n, 0.0, gs, gb); if (gk > 0.0) amb = mix(amb, skyC * skyShare(gs) + sunC * gb * BACK, gk); if (lamps > 0.0) amb += lamps * (lampLight(w, n, 0.15) + vec3(0.9, 0.76, 0.58) * 0.045); amb *= mix(0.62, 1.0, smoothstep(-0.05, 0.8, high));
        vec3 lit = alb * (amb + sunC * nl * sh); lit += alb * vec3(0.30, 0.12, 0.02) * sunC * sh * smoothstep(0.4, 0.0, abs(ndl - 0.08)) * 0.5; // light creeps round the soft skin
        float fr = pow(1.0 - max(dot(-ray, n), 0.0), 4.0); lit += sunC * sh * pow(max(dot(n, normalize(dir - ray)), 0.0), 30.0) * 0.05 * max(ndl, 0.0) + amb * fr * 0.05; return film(lit); }`;
/** the dark patch under a figure */
export const blobs = (live: LivePass) => ({ mat: new THREE.ShaderMaterial({ uniforms: live.uniforms, transparent: true, depthWrite: false, toneMapped: false, vertexShader: `varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `${LIVE_LIGHT} varying vec2 q; void main(){ float k = max(0.0, 1.0 - dot(q, q)); if (hidden(0.02) <= 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * 0.6); }`, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), disc: new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2) });

export class Naiwa {
  readonly list: Frog[] = []; /** somebody met one for the first time: how many so far, out of how many */ met: ((n: number, all: number) => void) | null = null; /** one starts to laugh at the visitor */ laughs: (() => void) | null = null;
  private pace = 0.6; private t = 0; private room!: ReturnType<typeof openGround>;

  private people!: People;
  async load(live: LivePass, people: People, room: Room) {
    await later('naiwa'); this.people = people; const w = window as any, D = w.__NAIWA as Raw; delete w.__NAIWA; this.room = openGround(people, room);
    const geo = new THREE.BufferGeometry(), N = D.nv, spread = (s: string, k: number) => Float32Array.from(new Int16Array(bytes(s)), v => v / 32767 * k);
    geo.setAttribute('position', new THREE.BufferAttribute(spread(D.p, D.top), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(D.n)), 3, true)); geo.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(bytes(D.c)), 4, true)); geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(D.j)), 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(D.w)), 4, true));
    const index = new Uint16Array(bytes(D.i)); geo.setIndex(new THREE.BufferAttribute(index, 1)); geo.morphTargetsRelative = true; const mp: THREE.BufferAttribute[] = [], mn: THREE.BufferAttribute[] = [];
    for (const m of D.morphs) { const who = new Uint16Array(bytes(m.i)), p = new Int16Array(bytes(m.p)), n = new Int8Array(bytes(m.n)), P = new Float32Array(N * 3), M = new Float32Array(N * 3); who.forEach((v, i) => { for (let c = 0; c < 3; c++) { P[v * 3 + c] = p[i * 3 + c] / 32767 * m.size; M[v * 3 + c] = n[i * 3 + c] / 127 * m.big; } }); mp.push(new THREE.BufferAttribute(P, 3)); mn.push(new THREE.BufferAttribute(M, 3)); }
    geo.morphAttributes.position = mp; geo.morphAttributes.normal = mn; const inv = new Float32Array(bytes(D.inv)), key = { t: 'position', r: 'quaternion', s: 'scale' } as const;
    const clips = D.clips.map(c => { const times = new Float32Array(bytes(c.times)); return new THREE.AnimationClip(c.name, c.len, c.tracks.map(t => { const v = spread(t.v, t.size); return t.bone === undefined ? new THREE.NumberKeyframeTrack('body.morphTargetInfluences', times as any, v as any) : t.path === 'r' ? new THREE.QuaternionKeyframeTrack(`b${t.bone}.quaternion`, times as any, v as any) : new THREE.VectorKeyframeTrack(`b${t.bone}.${key[t.path!]}`, times as any, v as any); })); });
    const mat = new THREE.ShaderMaterial({ uniforms: live.uniforms, toneMapped: false, side: THREE.DoubleSide, vertexShader: /* glsl */ `#include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      attribute vec4 paint; varying vec3 vN, vW, vC; varying float vH;
      void main(){
        #include <beginnormal_vertex>
        #include <morphinstance_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz; vH = transformed.y; vN = mat3(modelMatrix) * objectNormal; vC = paint.rgb; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `${SKIN_LIGHT} varying vec3 vN, vW, vC; varying float vH;
      void main(){ float gone = hidden(0.03); if (gone <= 0.01) discard;
        vec3 alb = pow(vC, vec3(2.2)); alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.86) * vec3(0.72, 0.64, 0.70); gl_FragColor = vec4(soft(alb, vW, vN, vH) * gone, gone); }` });
    const { mat: blob, disc } = blobs(live);
    const all = new THREE.Group(), under = new THREE.Group();
    for (const [sx, sy] of HOMES) {
      const at = this.room.spot(wx(sx), wz(sy)); if (!at) continue; const i = this.list.length, root = new THREE.Group(), bones = D.bones.map((b, k) => { const o = new THREE.Bone(); o.name = 'b' + k; o.position.fromArray(b.t); o.quaternion.fromArray(b.r as any); o.scale.fromArray(b.s); return o; }); D.bones.forEach((b, k) => (b.up < 0 ? root : bones[b.up]).add(bones[k]));
      const mesh = new THREE.SkinnedMesh(geo, mat), f = {} as Frog; mesh.name = 'body'; mesh.bind(new THREE.Skeleton(bones, bones.map((_, k) => new THREE.Matrix4().fromArray(inv, k * 16))), new THREE.Matrix4()); mesh.frustumCulled = false; mesh.renderOrder = 1; root.add(mesh);
      mesh.onBeforeRender = () => geo.setDrawRange(D.levels.slice(0, f.level).reduce((a, b) => a + b, 0), D.levels[f.level]);
      const mixer = new THREE.AnimationMixer(root), acts = Object.fromEntries(clips.map(c => { const a = mixer.clipAction(c); if (!['idle', 'walk'].includes(c.name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } return [c.name, a]; })); acts.idle.play(); mixer.update(i * 0.37);
      const dark = new THREE.Mesh(disc, blob); dark.scale.setScalar(0.42); under.add(dark); all.add(root); root.scale.setScalar(SIZE * (0.93 + (i * 0.618 % 1) * 0.12));
      // vehicles stop for it and people walk round it as for anybody else; people.ts does not draw it
      const me = people.make(0, { pose: 'idle', clip: 'idle', pos: at.clone(), yaw: i * 2.4 }, 900 + i); me.unseen = true; people.list.push(me);
      this.list.push(Object.assign(f, { root, mesh, dark, mixer, acts, now: 'idle', me, home: at, to: null, wait: 2 + i * 1.7, busy: 0, rest: 0, level: 2, met: false, greeted: 0 }));
    }
    live.scene.add(under, all); live.casters.push(all);
    const walk = clips.find(c => c.name === 'walk'); if (walk && this.list[0]) { const own = this.list[0].mesh.skeleton.bones; this.pace = this.stride(this.list[0], walk.duration, D.bones.flatMap((b, k) => (/^foot/.test(b.name) ? [own[k]] : []))); }
    this.update(0, new THREE.PerspectiveCamera(), null);
  }
  /** how fast it has to move so that the foot on the ground stands still, metres a second at size 1 */
  private stride(f: Frog, len: number, feet: THREE.Object3D[]) {
    const mix = new THREE.AnimationMixer(f.root), n = 48, k = f.root.scale.x, was = feet.map(() => new THREE.Vector3()), now = feet.map(() => new THREE.Vector3()), back: number[] = []; mix.clipAction(f.acts.walk.getClip().clone()).play();
    for (let i = 0; i <= n; i++) { mix.setTime(i / n * len * 0.999); f.root.updateMatrixWorld(true); feet.forEach((b, j) => { was[j].copy(now[j]); b.getWorldPosition(now[j]); }); const j = now[0].y < now[1].y ? 0 : 1; if (i && now[j].z < was[j].z) back.push(was[j].z - now[j].z); }
    mix.stopAllAction(); return back.length ? back.reduce((a, b) => a + b) / back.length / (len / n) / k : 0.6;
  }
  private act(f: Frog, name: string) { if (f.now === name) return; const a = f.acts[f.now], b = f.acts[name]; b.reset().play(); a.crossFadeTo(b, 0.35, false); f.now = name; }

  /** who: where the visitor stands, null while looking from above */
  update(dt: number, cam: THREE.Camera, who: THREE.Vector3 | null) {
    dt = Math.min(dt, 0.1); this.t += dt;
    for (const f of this.list) {
      const p = f.me.pos, far = p.distanceTo(cam.position), near = who && Math.abs(who.y - p.y) < 3 ? Math.hypot(who.x - p.x, who.z - p.z) : 1e9; f.root.visible = f.dark.visible = far < SEEN; f.level = far < FINE[0] ? 0 : far < FINE[1] ? 1 : 2; if (far > LIVELY) continue;
      f.busy -= dt; f.rest -= dt; f.wait -= dt; let turn: number | null = null; if (f.me.leap) f.to = null; // jumping out of the way of a vehicle, see people.ts
      if (f.busy <= 0 && near < 5 && f.rest <= 0) { const g = GREET[(f.greeted++ + this.list.indexOf(f)) % GREET.length]; f.to = null; this.act(f, g); f.busy = f.acts[g].getClip().duration; f.rest = f.busy + 12; if (g === 'laugh') this.laughs?.(); if (!f.met) { f.met = true; this.met?.(this.list.filter(q => q.met).length, this.list.length); } }
      if (f.busy > 0) { if (near < 9) turn = Math.atan2(who!.x - p.x, who!.z - p.z); }
      else if (f.to) {
        const dx = f.to.x - p.x, dz = f.to.z - p.z, d = Math.hypot(dx, dz), v = this.pace * f.root.scale.x; turn = Math.atan2(dx, dz);
        const x = p.x + Math.sin(f.me.yaw) * v * dt, z = p.z + Math.cos(f.me.yaw) * v * dt; if (d < 0.25 || near < 1.1 || !this.room.open(x, z, f.me)) { f.to = null; f.wait = 3 + (Math.sin(this.t * 7.3) + 1) * 4; } else if (Math.abs(bend(f.me.yaw, turn)) < 0.5) { p.x = x; p.z = z; }
      } else {
        this.act(f, 'idle'); if (near < 9) turn = Math.atan2(who!.x - p.x, who!.z - p.z);
        else if (f.wait <= 0) { f.wait = 4; f.to = this.room.stroll(p, f.home, f.me); if (f.to) this.act(f, 'walk'); }
      }
      if (turn !== null) f.me.yaw += THREE.MathUtils.clamp(bend(f.me.yaw, turn), -dt * 2.4, dt * 2.4);
      const y = this.people.ground(p.x, p.z); p.y += (y - p.y) * (1 - Math.exp(-dt * 12)); f.mixer.update(dt);
    }
    for (const f of this.list) { const l = f.me.leap; f.root.position.copy(f.me.pos); if (l && l.t < 0.42) f.root.position.y += Math.sin(l.t / 0.42 * Math.PI) * 0.26; f.root.rotation.y = f.me.yaw; f.dark.position.copy(f.me.pos).y += 0.015; }
  }
}

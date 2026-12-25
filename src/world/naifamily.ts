import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { later } from '../core/files';
import { PHONE } from '../core/lite';
import type { LivePass } from '../core/live';
import { LAKE, WATER_Y } from './lake';
import { wx, wz } from './layout';
import { bend, blobs, bytes, openGround, SKIN_LIGHT, type Room } from './naiwa';
import type { People, Someone } from './people';

/* 奶家人: 奶蛋, 奶鼠, 奶粉 and the rest of the family of 奶蛙, one here and one there about the campus; they hop or waddle and greet whoever comes near.
   The figures are the light versions of “奶蛙 3D 模型库” by sheepbooy, CC BY-NC 4.0, packed by scripts/naiwa/family.mjs (see THIRD_PARTY.md). They come as
   stiff figurines: every movement is made here, by bending them in the shader. Fan art, not for sale. To take them off the site: set SHOW to false and
   delete public/naifamily.js; nothing else depends on them. Where they stand is made up. */
export const SHOW = true;
const SEEN = 150, LIVELY = 70, FINE = [7, 22]; // metres for a figure one metre tall: drawn, moving; drawn with every triangle, with fewer
const TALL = 2.15; // height of every figure in the file

type Gait = 'hop' | 'waddle' | 'rock'; type Greet = 'jump' | 'wave' | 'tumble' | 'wag' | 'shake';
type Kind = { name: string; about: string; /** metres */ tall: number; gait: Gait; greet: Greet; /** hips: height in the file, half the gap between the legs */ legs?: [number, number]; four?: boolean; /** from this height up the ears lag behind */ ears?: number; homes: [number, number][] };
/** homes in survey metres */
const KINDS: Record<string, Kind> = {
  little: { name: '小奶蛙', about: '张着手，一刻也停不下来', tall: 0.7, gait: 'hop', greet: 'jump', homes: [[205, 336]] },
  egg: { name: '奶蛋', about: '像个不倒翁，怎么晃都会自己站稳', tall: 0.62, gait: 'rock', greet: 'tumble', homes: [[176, 304], [178, 306]] },
  mouse: { name: '奶鼠', about: '贪吃，和奶粉是一对欢喜冤家', tall: 0.85, gait: 'waddle', greet: 'wave', legs: [0.3, 0.12], ears: 1.35, homes: [[226, 338]] },
  bean: { name: '奶豆', about: '个头最小，圆得能滚起来', tall: 0.42, gait: 'hop', greet: 'jump', homes: [[210, 326]] },
  dog: { name: '奶狗', about: '总在笑，看到谁都摇尾巴', tall: 0.68, gait: 'waddle', greet: 'wag', legs: [0.72, 0.1], four: true, ears: 1.6, homes: [[262, 338]] },
  pink: { name: '奶粉', about: '抱着肚子，和奶鼠是一对欢喜冤家', tall: 0.98, gait: 'waddle', greet: 'shake', legs: [0.62, 0.08], homes: [[230, 341]] },
  hen: { name: '奶鸡', about: '据说奶蛋就是它生的', tall: 0.78, gait: 'waddle', greet: 'wag', legs: [0.22, 0.12], homes: [[173, 307]] },
  cat: { name: '奶猫', about: '懒得动，像化在地上一样', tall: 0.5, gait: 'hop', greet: 'shake', ears: 1.75, homes: [[190, 285]] },
  rabbit: { name: '奶兔', about: '耳朵比脑袋还长', tall: 0.95, gait: 'hop', greet: 'jump', ears: 1.5, homes: [[112, 312]] },
  fish: { name: '奶鱼', about: '住在状元湖里，过一会儿就跳出来透口气', tall: 1.25, gait: 'hop', greet: 'jump', homes: [[136, 343]] },
  tea: { name: '奶茶', about: '满满一杯，走路从来不洒', tall: 0.66, gait: 'waddle', greet: 'shake', legs: [0.42, 0.12], homes: [[88, 318]] },
  bottle: { name: '奶瓶', about: '上窄下宽，推一下就晃半天', tall: 0.8, gait: 'rock', greet: 'tumble', homes: [[287, 326]] },
};
type Raw = Record<string, { top: number; nv: number; v: string; i: string; levels: number[]; pic: string }>;
type One = { key: string; kind: Kind; root: THREE.Group; mesh: THREE.Mesh; dark: THREE.Mesh; pose: { legs: THREE.Vector4; swing: THREE.Vector2; ears: THREE.Vector2; lean: THREE.Vector2; arm: { value: number } }; levels: number[]; size: number; me: Someone; home: THREE.Vector3; to: THREE.Vector3 | null; wait: number; busy: number; rest: number; beat: number; spin: number; level: number };
const unpack = (s: string, n: number, k: number, how: 'decodeVertexBuffer' | 'decodeIndexBuffer') => { const out = new Uint8Array(n * k); MeshoptDecoder[how](out, n, k, new Uint8Array(bytes(s))); return out.buffer; };
const HOP = 0.62, STEP = 0.5; // seconds: one hop, one pair of steps
const picture = async (jpeg: string) => { const b = new Blob([bytes(jpeg)], { type: 'image/jpeg' }), size = PHONE ? { resizeWidth: 512, resizeHeight: 512 } : {}; return createImageBitmap(b, { colorSpaceConversion: 'none', ...size }); };

export class NaiFamily {
  readonly list: One[] = []; /** a kind is met for the first time: which, how many so far, out of how many */ met: ((name: string, about: string, n: number, all: number) => void) | null = null;
  private seen = new Set<string>(); private t = 0; private people!: People; private room!: ReturnType<typeof openGround>; private rings: THREE.Mesh[] = []; private ring = 0; private far = new THREE.Vector3();

  async load(live: LivePass, people: People, room: Room) {
    await later('naifamily'); await MeshoptDecoder.ready; const w = window as any, D = w.__NAIFAMILY as Raw; delete w.__NAIFAMILY; this.people = people; this.room = openGround(people, room);
    const all = new THREE.Group(), under = new THREE.Group(), dark = blobs(live), made: One[] = []; let no = 0;
    for (const [key, kind] of Object.entries(KINDS)) {
      const d = D[key], raw = unpack(d.v, d.nv, 16, 'decodeVertexBuffer'), i16 = new Int16Array(raw), i8 = new Int8Array(raw), u16 = new Uint16Array(raw), pos = new Int16Array(d.nv * 4), nor = new Int8Array(d.nv * 4), uv = new Uint16Array(d.nv * 2), geo = new THREE.BufferGeometry(), n = d.levels.reduce((a, c) => a + c, 0);
      for (let i = 0; i < d.nv; i++) { for (let c = 0; c < 3; c++) { pos[i * 4 + c] = i16[i * 8 + c]; nor[i * 4 + c] = i8[i * 16 + 8 + c]; } uv[i * 2] = u16[i * 8 + 6]; uv[i * 2 + 1] = u16[i * 8 + 7]; }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 4, true)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true)); geo.setIndex(new THREE.BufferAttribute(new Uint16Array(unpack(d.i, n, 2, 'decodeIndexBuffer')), 1));
      const map = new THREE.Texture(await picture(d.pic)); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.needsUpdate = true;
      for (const [sx, sy] of kind.homes) {
        const x = wx(sx), z = wz(sy), at = key === 'fish' ? new THREE.Vector3(x, WATER_Y - 3, z) : this.room.spot(x, z); if (!at) continue; const i = made.length;
        const pose = { legs: new THREE.Vector4(kind.legs?.[0] ?? 0, kind.legs?.[1] ?? 1, kind.four ? 1 : 0, kind.ears ?? 9), swing: new THREE.Vector2(), ears: new THREE.Vector2(), lean: new THREE.Vector2(), arm: { value: 0 } };
        const mat = new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, map: { value: map }, top: { value: d.top }, legs: { value: pose.legs }, swing: { value: pose.swing }, ears: { value: pose.ears }, lean: { value: pose.lean }, arm: pose.arm }, toneMapped: false, side: THREE.DoubleSide, vertexShader: BEND, fragmentShader: SKIN });
        const mesh = new THREE.Mesh(geo, mat), root = new THREE.Group(), size = kind.tall / TALL * (kind.homes.length > 1 ? 0.92 + (i % 2) * 0.16 : 1), one = {} as One; mesh.frustumCulled = false; mesh.renderOrder = 1; root.add(mesh); all.add(root);
        mesh.onBeforeRender = () => geo.setDrawRange(d.levels.slice(0, one.level).reduce((a, c) => a + c, 0), d.levels[one.level]);
        const spot = new THREE.Mesh(dark.disc, dark.mat); spot.scale.setScalar(kind.tall * 0.55); under.add(spot);
        // vehicles stop for it and people walk round it as for anybody else; people.ts does not draw it
        const me = people.make(0, { pose: 'idle', clip: 'idle', pos: at.clone(), yaw: i * 2.4 }, 950 + no++); me.unseen = true; if (key !== 'fish') people.list.push(me);
        made.push(Object.assign(one, { key, kind, root, mesh, dark: spot, pose, levels: d.levels, size, me, home: at, to: null, wait: 2 + i * 1.3, busy: 0, rest: 0, beat: 0, spin: 0, level: 2 }));
      }
    }
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(dark.disc, new THREE.ShaderMaterial({ uniforms: { ...live.uniforms, age: { value: 9 } }, transparent: true, depthWrite: false, toneMapped: false, vertexShader: `varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: RIPPLE, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.visible = false; this.rings.push(m); under.add(m); }
    this.list.push(...made); live.scene.add(under, all); live.casters.push(all); this.update(0, new THREE.PerspectiveCamera(), null);
  }

  /** who: where the visitor stands, null while looking from above */
  update(dt: number, cam: THREE.Camera, who: THREE.Vector3 | null) {
    dt = Math.min(dt, 0.1); this.t += dt;
    for (const m of this.rings) if (m.visible) { const a = ((m.material as THREE.ShaderMaterial).uniforms.age.value += dt); m.scale.setScalar(0.35 + a * 0.9); m.visible = a < 2; }
    for (const f of this.list) {
      const p = f.me.pos, far = (f.key === 'fish' ? f.home : p).distanceTo(cam.position), show = far < SEEN * Math.max(0.6, f.kind.tall); f.root.visible = f.dark.visible = show; if (!show) continue;
      const near = far / f.kind.tall; f.level = near < FINE[0] ? 0 : near < FINE[1] ? 1 : 2; if (far > LIVELY) { if (f.key === 'fish') f.root.visible = f.dark.visible = false; continue; }
      if (f.key === 'fish') this.swim(f, dt, who); else this.walk(f, dt, who);
    }
  }
  private greet(f: One) { if (this.seen.has(f.key)) return; this.seen.add(f.key); this.met?.(f.kind.name, f.kind.about, this.seen.size, Object.keys(KINDS).length); }

  private walk(f: One, dt: number, who: THREE.Vector3 | null) {
    const p = f.me.pos, k = f.kind, near = who && Math.abs(who.y - p.y) < 3 ? Math.hypot(who.x - p.x, who.z - p.z) : 1e9, slow = k.gait === 'hop' ? HOP * (0.75 + k.tall * 0.35) : STEP * (0.7 + k.tall * 0.5); let turn: number | null = null, go = 0;
    f.busy -= dt; f.rest -= dt; f.wait -= dt; if (f.me.leap) f.to = null;
    if (f.busy <= 0 && near < 4.5 && f.rest <= 0) { f.to = null; f.busy = 3.2; f.rest = 10; f.spin = 0; this.greet(f); }
    if (f.busy > 0) { if (near < 9) turn = Math.atan2(who!.x - p.x, who!.z - p.z); }
    else if (f.to) {
      const dx = f.to.x - p.x, dz = f.to.z - p.z, v = k.gait === 'rock' ? 0.16 : k.gait === 'hop' ? k.tall * 0.95 : k.tall * 0.62, ph = f.beat % 1; turn = Math.atan2(dx, dz);
      // a hopper only moves while it is in the air
      go = k.gait === 'hop' ? (ph > 0.25 && ph < 0.8 ? v / 0.55 : 0) : v; const x = p.x + Math.sin(f.me.yaw) * go * dt, z = p.z + Math.cos(f.me.yaw) * go * dt;
      if (Math.hypot(dx, dz) < 0.25 || near < 1.1 || !this.room.open(x, z, f.me)) { f.to = null; f.wait = 3 + (Math.sin(this.t * 7.3) + 1) * 4; } else if (Math.abs(bend(f.me.yaw, turn)) < 0.5) { p.x = x; p.z = z; }
    } else if (near < 9) turn = Math.atan2(who!.x - p.x, who!.z - p.z);
    else if (f.wait <= 0) { f.wait = 4; f.to = this.room.stroll(p, f.home, f.me); }
    if (turn !== null) f.me.yaw += THREE.MathUtils.clamp(bend(f.me.yaw, turn), -dt * 2.6, dt * 2.6);
    const y = this.people.ground(p.x, p.z); p.y += (y - p.y) * (1 - Math.exp(-dt * 12));

    // the pose: how high it is, how much it is squashed, how far it leans over, what legs and ears do
    const moving = !!f.to, hi = f.busy > 0; f.beat = moving || (hi && f.busy < 2.9) || f.beat % 1 > 0.04 ? f.beat + dt / slow : 0; if (!moving && !hi && f.beat % 1 < dt / slow) f.beat = 0;
    let up = 0, flat = Math.sin(this.t * 1.9 + f.home.x) * 0.008, roll = 0, tip = 0, swing = 0, ears = Math.sin(this.t * 1.3 + f.home.z) * 0.04, lean = 0, nod = 0, arm = 0; const h = f.beat % 1, s = Math.sin(f.beat * Math.PI * 2), e = hi ? Math.min(1, f.busy * 2.5, (3.2 - f.busy) * 4) : 0;
    const hop = (high: number) => { if (h > 0.25 && h < 0.8) { const q = (h - 0.25) / 0.55; up = 4 * q * (1 - q) * high * k.tall; flat += 0.07 * Math.sin(q * Math.PI); ears += (q - 0.4) * 0.9; } else { const q = h <= 0.25 ? h / 0.25 : (h - 0.8) / 0.2; flat -= Math.sin(q * Math.PI) * 0.15; ears -= Math.sin(q * Math.PI) * 0.25; } };
    if (hi && f.beat > 0) switch (k.greet) {
      case 'jump': hop(0.42); break;
      case 'wave': roll = s * 0.05 * e; arm = Math.sin(this.t * 11) * 0.45 * e; ears += Math.sin(this.t * 11) * 0.12 * e; break;
      case 'tumble': { const a = 0.42 * Math.exp(-(3.2 - f.busy) * 0.75) * e; roll = Math.sin((3.2 - f.busy) * 7) * a; tip = Math.cos((3.2 - f.busy) * 7) * a * 0.6; break; }
      case 'wag': lean = Math.sin(this.t * 14) * 0.09 * e; ears += Math.sin(this.t * 14 + 1) * 0.2 * e; up = Math.abs(Math.sin(this.t * 7)) * 0.07 * k.tall * e; flat += Math.sin(this.t * 14) * 0.03 * e; break;
      case 'shake': nod = (0.10 + Math.sin(this.t * 17) * 0.05) * e; flat += Math.sin(this.t * 17) * 0.035 * e; ears += Math.sin(this.t * 17) * 0.1 * e; break;
    } else if (f.beat > 0) switch (k.gait) {
      case 'hop': hop(0.24); break;
      case 'rock': roll = s * 0.16; break;
      case 'waddle': swing = s * (k.four ? 0.42 : 0.5); roll = s * (k.four ? 0.03 : 0.085); up = Math.abs(Math.cos(f.beat * Math.PI * 2)) * 0.03 * k.tall; ears += Math.sin(f.beat * Math.PI * 4) * 0.08; break;
    }
    const l = f.me.leap; if (l && l.t < 0.42) up += Math.sin(l.t / 0.42 * Math.PI) * 0.26; const wide = 0.36 * k.tall; // it tips over the edge of its base, not through the ground
    f.root.position.set(p.x, p.y + up + (Math.abs(Math.sin(roll)) + Math.abs(Math.sin(tip))) * wide * (k.gait === 'rock' ? 0.35 : k.legs ? 0.45 : 0.8), p.z); f.root.rotation.set(tip, f.me.yaw, roll, 'YXZ');
    f.mesh.scale.set(f.size * (1 - flat * 0.5), f.size * (1 + flat), f.size * (1 - flat * 0.5)); f.pose.swing.set(swing, Math.cos(f.beat * Math.PI * 2) * (swing ? 0.1 : 0)); f.pose.ears.set(ears, 0); f.pose.lean.set(lean, nod); f.pose.arm.value = arm;
    f.dark.position.set(p.x, p.y + 0.015, p.z); f.dark.scale.setScalar(k.tall * 0.55 * (1 - Math.min(0.5, up)));
  }

  /** 奶鱼 leaps out of the lake now and then, more often with somebody at the shore */
  private swim(f: One, dt: number, who: THREE.Vector3 | null) {
    const T = 1.25, near = who ? this.shore(who) : 1e9; f.wait -= dt; f.dark.visible = false;
    if (f.busy <= 0) { f.root.visible = false; if (f.wait > 0) return; f.busy = T; f.wait = near < 25 ? 4.5 : 9; const a = this.t * 2.4; f.to = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); f.me.pos.set(f.home.x + Math.sin(a * 1.7) * 3, WATER_Y, f.home.z + Math.cos(a * 2.3) * 5); f.me.yaw = a; this.splash(f, -1.0); if (near < 12) this.greet(f); }
    const was = f.busy; f.busy -= dt; const q = 1 - f.busy / T, d = (q - 0.5) * 2.3, y = 1.75 * (4 * q * (1 - q)) - 0.75; if (was > T * 0.17 && f.busy <= T * 0.17) this.splash(f, 0.8);
    f.root.visible = f.busy > 0; const pitch = 0.35 + q * 2.4; f.root.rotation.set(pitch, f.me.yaw, 0, 'YXZ'); f.mesh.position.y = -f.kind.tall / 2; f.root.position.set(f.me.pos.x + f.to!.x * d, WATER_Y + y, f.me.pos.z + f.to!.z * d); f.mesh.scale.setScalar(f.size);
    f.pose.lean.set(Math.sin(this.t * 13) * 0.1, 0.12); f.level = Math.min(f.level, 1);
  }
  private splash(f: One, d: number) { const m = this.rings[this.ring++ % this.rings.length]; m.position.set(f.me.pos.x + f.to!.x * d, WATER_Y + 0.02, f.me.pos.z + f.to!.z * d); (m.material as THREE.ShaderMaterial).uniforms.age.value = 0; m.visible = true; m.scale.setScalar(0.35); }
  private shore(who: THREE.Vector3) { let d = 1e9; for (const p of LAKE) d = Math.min(d, Math.hypot(p.x - who.x, p.y - who.z)); return d; }
}

const BEND = /* glsl */ `uniform float top, arm; uniform vec4 legs; uniform vec2 swing, ears, lean; varying vec3 vN, vW; varying vec2 vUv; varying float vH;
  void spin(inout vec2 p, inout vec2 n, vec2 o, float a){ float s = sin(a), c = cos(a); p = o + mat2(c, s, -s, c) * (p - o); n = mat2(c, s, -s, c) * n; }
  void main(){ vec3 p = position * top, n = normal; vUv = uv; float side = smoothstep(-legs.y, legs.y, p.x) * 2.0 - 1.0;
    if (legs.x > 0.0) { float k = 1.0 - smoothstep(legs.x * 0.55, legs.x * 1.1, p.y), back = legs.z > 0.0 ? smoothstep(-0.12, 0.12, p.z) * 2.0 - 1.0 : 1.0, w = side * back; spin(p.yz, n.yz, vec2(legs.x, legs.z > 0.0 ? back * 0.5 : 0.0), swing.x * w * k); p.y += max(0.0, swing.y * w) * k; }
    float e = smoothstep(legs.w, legs.w + 0.7, p.y); if (e > 0.0) spin(p.yz, n.yz, vec2(legs.w, 0.0), -ears.x * e);
    if (arm != 0.0) { float k = smoothstep(-0.5, -0.72, p.x) * smoothstep(0.55, 0.75, p.y) * (1.0 - smoothstep(1.3, 1.45, p.y)); spin(p.xy, n.xy, vec2(-0.5, 0.95), arm * k); }
    float h = p.y / ${TALL.toFixed(2)}; p.x += lean.x * h * h * ${TALL.toFixed(2)}; p.z += lean.y * h * h * ${TALL.toFixed(2)};
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vH = h; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SKIN = /* glsl */ `${SKIN_LIGHT} uniform sampler2D map; varying vec3 vN, vW; varying vec2 vUv; varying float vH;
  void main(){ float gone = hidden(0.03); if (gone <= 0.01) discard; vec3 alb = texture2D(map, vUv).rgb; alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.88) * vec3(0.60, 0.57, 0.62); gl_FragColor = vec4(soft(alb, vW, vN, vH) * gone, gone); }`;
const RIPPLE = /* glsl */ `${SKIN_LIGHT} uniform float age; varying vec2 q;
  void main(){ if (hidden(0.02) <= 0.0) discard; float r = length(q), k = 0.0; for (int i = 0; i < 3; i++) k += smoothstep(0.07, 0.0, abs(r - 0.92 + float(i) * 0.24)) * (1.0 - float(i) * 0.28); k += smoothstep(0.5, 0.0, r) * smoothstep(0.35, 0.0, age); k *= smoothstep(2.0, 0.3, age) * 0.5; gl_FragColor = vec4(film(skyC * 0.8 + sunC * 0.25) * k, k); }`;

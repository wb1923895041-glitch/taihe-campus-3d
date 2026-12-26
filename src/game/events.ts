import * as THREE from 'three';
import { LIVE_LIGHT, type LivePass } from '../core/live';
import { wx, wz } from '../world/layout';
import type { People, Someone } from '../world/people';
import { Beacon, type Noises } from './fx';
import type { Marks } from './marks';
import type { Physics } from './physics';

/* Project GTA Pillar 5:
   - Living Open-World Dynamic Events (every ~38s, first event spawns 12s after start so the world is instantly alive!):
     1. Golden Airdrop Supply Crate (descending parachute + sky beacon + +150 credit + full nitro)
     2. Street Racer 1v1 Sprint Challenge (revving neon rival on Guotai Rd / Track — drive up or press H/E to start!)
     3. 45s Chaos Frenzy Zone (respawns barrels + 2x combo + +180 credit target)
   - Dynamic NPC Reaction Speech Bubbles (crowd cheers stunts/drifts/jetpack/heli or reacts excitedly to sirens & fireworks!) */

const BLEND = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export type EventKind = 'airdrop' | 'frenzy' | 'duel';
export type ActiveWorldEvent = {
  kind: EventKind;
  name: string;
  x: number;
  z: number;
  finishX?: number;
  finishZ?: number;
  state: 'waiting' | 'running';
  timer: number;
  score: number;
  goal: number;
};

export type WorldEventSignal = {
  banner?: string;
  toast?: string;
  credit?: number;
  refillNitro?: boolean;
  respawnBarrelsAt?: [number, number];
  celebrate?: boolean;
};

type Bubble = {
  mesh: THREE.Mesh;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  who: Someone | null;
  age: number;
  life: number;
};

const AIRDROP_SPOTS: { name: string; sx: number; sy: number }[] = [
  { name: '西门广场空投点', sx: 56, sy: 318 },
  { name: '国泰路中段空投点', sx: 26, sy: 368 },
  { name: '北操场中圈空投点', sx: 348, sy: 84 },
  { name: '集会广场空投点', sx: 274, sy: 342 },
  { name: '西门爆破场空投点', sx: -16, sy: 330 },
];

const DUEL_ROUTES: { name: string; from: [number, number]; to: [number, number] }[] = [
  { name: '国泰路极速 1v1 冲刺', from: [16, 336], to: [16, 545] },
  { name: '国泰北段午夜飙车', from: [18, 360], to: [18, 175] },
  { name: '操场大直道闪电对决', from: [324, 134], to: [352, 46] },
];

const FRENZY_SPOTS: { name: string; sx: number; sy: number }[] = [
  { name: '西门爆破场狂暴秀', sx: -18, sy: 336 },
  { name: '北操场礼花狂暴秀', sx: 344, sy: 102 },
];

const REACTIONS: Record<'stunt' | 'boom' | 'siren' | 'fly', string[]> = {
  stunt: ['卧槽这漂移太帅了！', '秋名山车神来太中了！', '快录像！这飞车绝了！', '轮胎冒烟太拉风啦！'],
  boom: ['哇塞！礼花连环大爆炸！', '这也太炸裂了哈哈！', '漫天烟花太爽啦！', '小心余波，牛啊！'],
  siren: ['警灯拦截车来了快溜！', '五星通缉大片现场？！', '保安直升机都出动了！', '快冲喷漆车库消星！'],
  fly: ['飞人来了？！喷气背包？', '钩索直接上房顶太酷了！', '太和号直升机帅炸了！', '空中跳伞大佬！'],
};

export class WorldEvents {
  readonly group = new THREE.Group();
  current: ActiveWorldEvent | null = null;
  private beacon: Beacon;
  private finishBeacon: Beacon;
  private crate = new THREE.Group();
  private chute!: THREE.Mesh;
  private crateY = 0;
  private cooldown = 11; // First event pops quickly so the world feels alive!
  private seq = 0;
  private active = false;
  private bubbles: Bubble[] = [];
  private chatCd = 0;

  constructor(
    private live: LivePass,
    private ph: Physics,
    private people: People,
    private marks: Marks,
    private noise: Noises,
  ) {
    this.beacon = new Beacon(live);
    this.finishBeacon = new Beacon(live);
    this.buildCrate();
    this.buildBubbles();
    this.group.visible = false;
    live.scene.add(this.group);
  }

  show(on: boolean) {
    this.active = on;
    this.group.visible = on;
    if (!on) {
      this.clear();
    } else {
      this.cooldown = 10;
    }
  }

  clear() {
    this.current = null;
    this.beacon.off();
    this.finishBeacon.off();
    this.crate.visible = false;
    for (const b of this.bubbles) { b.who = null; b.mesh.visible = false; }
  }

  private buildCrate() {
    const goldMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: 'varying vec3 vN, vL; void main(){ vL = position; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIVE_LIGHT} varying vec3 vN, vL;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float edge = step(0.42, max(abs(vL.x), max(abs(vL.y), abs(vL.z))));
          float pulse = 0.8 + 0.25 * sin(time * 6.0);
          vec3 c = mix(vec3(1.15, 0.82, 0.14), vec3(0.22, 0.18, 0.10), edge) * pulse;
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const chuteMat = new THREE.ShaderMaterial({
      uniforms: { ...this.live.uniforms },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIVE_LIGHT} varying vec2 vUv;
        void main(){
          float g = hidden(0.04); if (g <= 0.01) discard;
          float stripe = step(0.5, fract(vUv.x * 6.0));
          vec3 c = mix(vec3(1.1, 0.25, 0.2), vec3(1.1, 0.88, 0.2), stripe);
          gl_FragColor = vec4(film(c) * g, g);
        }`,
      transparent: true, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), goldMat);
    box.position.y = 0.55;
    this.chute = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), chuteMat);
    this.chute.position.y = 3.2;
    this.crate.add(box, this.chute);
    this.crate.visible = false;
    this.group.add(this.crate);
  }

  private buildBubbles() {
    for (let i = 0; i < 4; i++) {
      const c = document.createElement('canvas');
      c.width = 384; c.height = 96;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.NoColorSpace;
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...this.live.uniforms, face: { value: tex } },
        vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `${LIVE_LIGHT} uniform sampler2D face; varying vec2 q; void main(){ vec4 c = texture2D(face, q); float g = hidden(0.05) * c.a; if (g < 0.01) discard; gl_FragColor = vec4(c.rgb * g, g); }`,
        ...BLEND,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.7), mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.bubbles.push({ mesh, ctx: c.getContext('2d')!, tex, who: null, age: 0, life: 3.2 });
    }
  }

  /** Trigger lively crowd speech bubbles above nearby pedestrians when cool stuff happens */
  react(kind: 'stunt' | 'boom' | 'siren' | 'fly', x: number, z: number) {
    if (!this.active || this.chatCd > 0) return;
    const pool = this.people.list.filter(p => Math.hypot(p.pos.x - x, p.pos.z - z) < 26 && Math.hypot(p.pos.x - x, p.pos.z - z) > 2.2);
    if (!pool.length) return;
    const slot = this.bubbles.find(b => !b.who) ?? this.bubbles[0];
    const who = pool[Math.floor(Math.random() * pool.length)];
    const lines = REACTIONS[kind];
    const text = lines[Math.floor(Math.random() * lines.length)];
    const g = slot.ctx;
    g.clearRect(0, 0, 384, 96);
    g.fillStyle = kind === 'siren' ? 'rgba(185, 28, 28, 0.92)' : kind === 'boom' ? 'rgba(180, 83, 9, 0.92)' : 'rgba(15, 23, 42, 0.90)';
    g.beginPath(); g.roundRect(8, 8, 368, 68, 20); g.fill();
    g.lineWidth = 3; g.strokeStyle = kind === 'stunt' ? '#38bdf8' : '#facc15'; g.stroke();
    // Little pointer triangle
    g.beginPath(); g.moveTo(182, 76); g.lineTo(192, 92); g.lineTo(202, 76); g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.font = '700 26px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 192, 43, 344);
    slot.tex.needsUpdate = true;
    slot.who = who;
    slot.age = 0;
    slot.life = 3.2;
    slot.mesh.visible = true;
    // Turn NPC toward the spectacle
    who.yaw = Math.atan2(x - who.pos.x, z - who.pos.z);
    this.chatCd = 2.6;
  }

  /** Record a barrel explosion or wreck hit during an active Chaos Frenzy */
  recordFrenzyHit(n = 1) {
    if (this.current?.kind === 'frenzy' && this.current.state === 'running') {
      this.current.score += n;
    }
  }

  private spawnNext(px: number, pz: number): WorldEventSignal {
    const order: EventKind[] = ['airdrop', 'duel', 'frenzy'];
    const kind = order[this.seq++ % order.length];

    if (kind === 'airdrop') {
      const pick = [...AIRDROP_SPOTS].sort((a, b) => Math.hypot(wx(a.sx) - px, wz(a.sy) - pz) - Math.hypot(wx(b.sx) - px, wz(b.sy) - pz))[0];
      const x = wx(pick.sx), z = wz(pick.sy);
      this.crateY = 44;
      this.crate.position.set(x, this.crateY, z);
      this.crate.visible = true;
      this.chute.visible = true;
      this.beacon.at(x, this.ph.floor(x, z), z, 3.5, 22, '#facc15');
      this.current = { kind: 'airdrop', name: `📦 黄金空投：${pick.name}`, x, z, state: 'running', timer: 75, score: 0, goal: 1 };
      return { toast: `📦 <b>黄金空投补给箱</b> 正空降至 <b>${pick.name}</b>（撞开赢 +150 学分 + 满氮气）！` };
    }

    if (kind === 'duel') {
      const route = DUEL_ROUTES[this.seq % DUEL_ROUTES.length];
      const x = wx(route.from[0]), z = wz(route.from[1]);
      const fx = wx(route.to[0]), fz = wz(route.to[1]);
      this.crate.visible = false;
      this.beacon.at(x, this.ph.floor(x, z), z, 4.5, 16, '#38bdf8');
      this.finishBeacon.off();
      this.current = { kind: 'duel', name: `🏁 ${route.name}`, x, z, finishX: fx, finishZ: fz, state: 'waiting', timer: 65, score: 0, goal: 1 };
      return { toast: `🏁 街头事件：<b>${route.name}</b> 已在地图亮起蓝光柱，开车冲过去立刻开飙（赢 +200 学分）！` };
    }

    const spot = FRENZY_SPOTS[this.seq % FRENZY_SPOTS.length];
    const x = wx(spot.sx), z = wz(spot.sy);
    this.crate.visible = false;
    this.beacon.at(x, this.ph.floor(x, z), z, 6.0, 18, '#f43f5e');
    this.current = { kind: 'frenzy', name: `💥 ${spot.name}`, x, z, state: 'waiting', timer: 70, score: 0, goal: 8 };
    return {
      toast: `💥 街头狂暴秀：<b>${spot.name}</b> 已就绪！靠近触发 45 秒引爆 8 次赢 +180 学分！`,
      respawnBarrelsAt: [x, z],
    };
  }

  update(dt: number, px: number, py: number, pz: number, cam: THREE.Camera, busy: boolean, inCar: boolean): WorldEventSignal {
    const sig: WorldEventSignal = {};
    if (!this.active) return sig;
    if (this.chatCd > 0) this.chatCd -= dt;

    // Update NPC floating speech bubbles
    for (const b of this.bubbles) {
      if (!b.who) continue;
      b.age += dt;
      if (b.age >= b.life) { b.who = null; b.mesh.visible = false; continue; }
      b.mesh.position.set(b.who.pos.x, b.who.pos.y + 2.35 + Math.sin(b.age * 4) * 0.06, b.who.pos.z);
      b.mesh.quaternion.copy(cam.quaternion);
    }

    if (busy) return sig; // Don't clutter active missions or GT races

    if (!this.current) {
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        return this.spawnNext(px, pz);
      }
      return sig;
    }

    const ev = this.current;
    ev.timer -= dt;
    const dist = Math.hypot(px - ev.x, pz - ev.z);

    if (ev.kind === 'airdrop') {
      const groundY = this.ph.floor(ev.x, ev.z);
      if (this.crateY > groundY) {
        this.crateY = Math.max(groundY, this.crateY - 6.8 * dt);
        this.crate.position.set(ev.x, this.crateY, ev.z);
        this.crate.rotation.y += dt * 1.1;
        if (Math.random() < dt * 8) this.marks.puff(6, ev.x, this.crateY + 1.5, ev.z, 2, 1.5, 0.28, 0.9, 0, 0, 0.13, 1.5);
      } else {
        this.chute.visible = false;
        this.crate.rotation.y += dt * 1.8;
      }
      sig.banner = `${ev.name} · 距空投 ${Math.round(dist)}m · ${Math.ceil(ev.timer)}s`;
      if (dist < 4.4 && Math.abs(py - this.crateY) < 4.0) {
        this.marks.puff(6, ev.x, this.crateY + 1.2, ev.z, 36, 9.5, 0.35, 1.4, 0, 0, 0.14, 5.0);
        this.noise.unlock();
        this.clear();
        this.cooldown = 32;
        return {
          banner: '',
          toast: '📦 <b>黄金空投已开启！</b> 获得 <b>+150 学分</b> + 氮气瞬间补满！',
          credit: 150,
          refillNitro: true,
          celebrate: true,
        };
      }
    } else if (ev.kind === 'duel') {
      if (ev.state === 'waiting') {
        sig.banner = `${ev.name} · 驾车前往起点 ${Math.round(dist)}m`;
        if (dist < 9.5 && inCar) {
          ev.state = 'running';
          ev.timer = 26;
          this.beacon.off();
          this.finishBeacon.at(ev.finishX!, this.ph.floor(ev.finishX!, ev.finishZ!), ev.finishZ!, 6.5, 26, '#22c55e');
          this.noise.raceBeep(true);
          sig.toast = '🏁 <b>1v1 街头狂飙开始！</b> 26 秒内全速冲向绿色终点光柱！';
        }
      } else {
        const fdist = Math.hypot(px - ev.finishX!, pz - ev.finishZ!);
        sig.banner = `${ev.name} · 距终点 ${Math.round(fdist)}m · ${ev.timer.toFixed(1)}s`;
        if (fdist < 9.5) {
          this.marks.puff(6, ev.finishX!, py + 1.8, ev.finishZ!, 32, 9.0, 0.35, 1.4, 0, 0, 0.35, 4.5);
          this.noise.unlock();
          this.clear();
          this.cooldown = 36;
          return {
            banner: '',
            toast: `🏆 <b>街头冲刺完胜！</b> 奖励 <b>+200 学分</b> + 满氮气！`,
            credit: 200,
            refillNitro: true,
            celebrate: true,
          };
        }
      }
    } else if (ev.kind === 'frenzy') {
      if (ev.state === 'waiting') {
        sig.banner = `${ev.name} · 前往爆破区 ${Math.round(dist)}m`;
        if (dist < 14) {
          ev.state = 'running';
          ev.timer = 45;
          ev.score = 0;
          this.noise.raceBeep(true);
          sig.toast = '💥 <b>街头狂暴秀开启！</b> 45 秒内撞爆或炸毁 8 次赢 +180 学分！';
          sig.respawnBarrelsAt = [ev.x, ev.z];
        }
      } else {
        sig.banner = `${ev.name} · 破坏 ${ev.score}/${ev.goal} · ${ev.timer.toFixed(1)}s`;
        if (ev.score >= ev.goal) {
          this.noise.unlock();
          this.clear();
          this.cooldown = 36;
          return {
            banner: '',
            toast: '💥 <b>狂暴拆迁达标！</b> 奖励 <b>+180 学分</b> + 满氮气！',
            credit: 180,
            refillNitro: true,
            celebrate: true,
          };
        }
      }
    }

    if (ev.timer <= 0) {
      const wasRunning = ev.state === 'running';
      this.clear();
      this.cooldown = 28;
      sig.banner = '';
      if (wasRunning) sig.toast = '⏱ 街头动态事件已结束，下个事件即将刷新…';
    }
    return sig;
  }
}

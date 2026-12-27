import * as THREE from 'three';
import type { FocusPass } from '../core/focus';
import type { Roofs } from '../core/roofs';
import type { Someone } from '../world/people';
import { POIS } from '../world/layout';
import type { Noises } from './fx';
import type { WeatherId } from './weather';

/* Photo mode: the moment stands still, the camera flies freely, and hour, weather, lens and the player's own pose can still be changed.
   The first good picture of each place on the list, and of some rare moments, earns credit. */
export const FILTERS: [string, string][] = [['原色', ''], ['暖胶片', 'contrast(1.08) saturate(1.22) sepia(.18) brightness(1.03)'], ['青橙电影', 'contrast(1.18) saturate(1.45) hue-rotate(-14deg) brightness(.98)'], ['清透夏日', 'contrast(.96) saturate(1.25) brightness(1.09)'], ['冷雨天', 'contrast(1.08) saturate(.72) hue-rotate(10deg) brightness(.97)'], ['老照片', 'sepia(.62) contrast(1.05) brightness(1.04) saturate(.85)'], ['经典黑白', 'grayscale(1) contrast(1.22) brightness(1.02)'], ['淡褪色', 'contrast(.84) saturate(.80) brightness(1.08)']];
const FRAMES: [string, number][] = [['满幅', 0], ['3:2', 1.5], ['4:3', 4 / 3], ['方形', 1], ['竖幅', 3 / 4], ['宽银幕', 2.39]];
const POSES: [string, string, number, number][] = [['站着', 'idle', 0, 0], ['走路', 'walk', 0.12, 0], ['奔跑', 'run', 0.22, 0], ['跳起来', 'run', 0.30, 0.55], ['聊天', 'talk', 0.35, 0], ['讲解', 'teach', 0.4, 0]];
/** what the list asks for: places, with how near one has to be, and moments */
const PLACES: [string, number][] = [['westgate', 95], ['zonghe', 120], ['lake', 90], ['park', 70], ['dome', 110], ['teaching', 110], ['newblock', 130], ['eastgate', 75], ['track', 150], ['oldhall', 75]];
const MOMENTS = ['彩虹', '闪电', '烟花', '雾中校园', '雪景', '夜景'] as const;
/** how one comes by the moments; a place is found by its name */
const HOW: Record<string, string> = { 彩虹: '下过雨再放晴，背对太阳找', 闪电: '雷阵雨里等天边一亮，马上按 K', 烟花: '夜里放一枚，炸开时按 K', 雾中校园: '把天气调成起雾', 雪景: '在终端里把季节换成冬天', 夜景: '把时辰拖到晚上八点以后' };
export type Sky = { bow: number; bolt: number; fire: number; kind: WeatherId; winter: boolean; night: number };
export type PhotoHost = {
  camera: THREE.PerspectiveCamera; focus: FocusPass; roofs: Roofs; noise: Noises; /** draws one picture and hands it over */ capture: () => HTMLCanvasElement;
  hour(): number; setHour(h: number): void; weathers(): { id: string; name: string }[]; weather(id?: string): string; sky(): Sky; hero(): Someone | null; /** he sits in or on something */ riding(): boolean; feet(): THREE.Vector3;
  /** a picture was taken; tags: what of the list is in it, fresh: for the first time */ taken(c: HTMLCanvasElement, tags: string[], fresh: string[]): void; exit(): void;
};
const KEY = 'taihe.photos', TOP = 'taihe.photos.top', _v = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Euler(), $h = (s: string) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild as HTMLElement; };

export class PhotoMode {
  on = false; readonly root: HTMLElement; private pos = new THREE.Vector3(); private yaw = 0; private pitch = 0; private roll = 0; private fov = 50; private fov0 = 54;
  private filter = 0; private frame = 0; private grid = false; private dark = false; private bare = false; private lens = 0; private onMe = true; private pose = -1; private turn = 0; private gone = false; private was: { clip: string; phase: number; rate: number; yaw: number; y: number } | null = null;
  private done: string[]; private busy = false; private due = 0; private live = ''; /** where in the picture the chief thing stands */ private spot: [number, number] | null = null; private top = 0;
  constructor(private h: PhotoHost) {
    try { this.done = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { this.done = []; } try { this.top = +(localStorage.getItem(TOP) ?? 0) || 0; } catch { /* private window */ }
    const pick = (k: string, l: string[]) => `<div class="pm-pick" data-k="${k}">${l.map((n, i) => `<button type="button" data-i="${i}">${n}</button>`).join('')}</div>`, slide = (k: string, a: number, b: number, s: number) => `<input type="range" data-s="${k}" min="${a}" max="${b}" step="${s}">`;
    this.root = $h(`<div id="g-photo" hidden><div class="pm-dark"></div><div class="pm-bars"><i></i><i></i></div><div class="pm-grid"></div><div class="pm-aim"></div><div class="pm-flash"></div><div class="pm-last" hidden><img alt=""><b></b><span></span></div><p class="pm-live"></p>
      <aside class="pm-side"><h3>拍照模式<small>时间停住了</small></h3>
        <section><h4>时辰 <output data-o="hour"></output></h4>${slide('hour', 5, 22, 0.1)}<h4>天气</h4><div class="pm-pick" data-k="weather"></div></section>
        <section><h4>背景虚化 <output data-o="lens"></output></h4>${slide('lens', 0, 1, 0.05)}<div class="pm-pick" data-k="onMe"><button type="button" data-i="1">对焦自己</button><button type="button" data-i="0">对焦画面中心</button></div><h4>镜头 <output data-o="fov"></output></h4>${slide('fov', 14, 95, 1)}<h4>倾斜 <output data-o="roll"></output></h4>${slide('roll', -30, 30, 1)}</section>
        <section class="pm-me"><h4>我的姿势</h4>${pick('pose', POSES.map(p => p[0]))}<h4>朝向</h4>${slide('turn', -180, 180, 5)}<div class="pm-pick"><button type="button" data-a="face">看镜头</button><button type="button" data-a="gone">不出镜</button></div></section>
        <section><h4>滤镜</h4>${pick('filter', FILTERS.map(f => f[0]))}<h4>画幅</h4>${pick('frame', FRAMES.map(f => f[0]))}<div class="pm-pick"><button type="button" data-a="grid">三分线 (G)</button><button type="button" data-a="dark">暗角</button></div></section>
        <section><h4>摄影清单 <output data-o="list"></output></h4><p class="pm-list"></p><p class="pm-how"></p></section></aside>
      <footer class="pm-foot"><span><kbd>W A S D</kbd> 飞　<kbd>Q E</kbd> 升降　<kbd>Z X</kbd> 倾斜　滚轮 变焦　按住拖动 转镜头</span><button type="button" data-a="bare">隐藏界面 (H)</button><button type="button" class="main" data-a="snap">拍照 (空格)</button><button type="button" data-a="exit">退出 (K)</button></footer></div>`);
    this.root.addEventListener('input', e => { const i = e.target as HTMLInputElement, v = +i.value; switch (i.dataset.s) { case 'hour': this.h.setHour(v); break; case 'lens': this.lens = v; break; case 'fov': this.fov = v; break; case 'roll': this.roll = v; break; case 'turn': this.turn = v; if (this.pose < 0) this.pose = 0; this.stand(); break; } this.show(); });
    this.root.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; b.blur(); const k = b.parentElement!.dataset.k, i = +(b.dataset.i ?? 0);
      if (k === 'weather') this.h.weather(b.dataset.w); else if (k === 'onMe') this.onMe = i === 1; else if (k === 'pose') { this.pose = i; this.stand(); } else if (k === 'filter') this.filter = i; else if (k === 'frame') this.frame = i; else this.act(b.dataset.a!); this.show();
    });
  }
  private act(a: string) {
    if (a === 'grid') this.grid = !this.grid; if (a === 'dark') this.dark = !this.dark; if (a === 'bare') this.bare = !this.bare; if (a === 'snap') void this.snap(); if (a === 'exit') this.h.exit();
    if (a === 'gone') { this.gone = !this.gone; this.stand(); } if (a === 'face') { const f = this.h.feet(), c = this.h.camera.position; if (this.pose < 0) this.pose = 0; this.turn = Math.round(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(Math.atan2(c.x - f.x, c.z - f.z) - this.was!.yaw), Math.cos(Math.atan2(c.x - f.x, c.z - f.z) - this.was!.yaw)))); this.stand(); }
  }
  enter() {
    const c = this.h.camera, q = this.h.hero(); this.on = true; this.fov0 = this.fov = c.fov; this.pos.copy(c.position); _e.setFromQuaternion(c.quaternion, 'YXZ'); this.yaw = _e.y; this.pitch = _e.x; this.roll = 0; this.pose = -1; this.turn = 0; this.gone = this.bare = false; this.was = q && { clip: q.clip, phase: q.phase, rate: q.rate, yaw: q.yaw, y: q.pos.y };
    if (this.pos.distanceTo(this.h.feet()) < 1.9) { const y = this.yaw; this.pos.copy(this.h.feet()).add(_v.set(Math.sin(y) * 3, 1.7, Math.cos(y) * 3)); } // out of his head
    this.root.hidden = false; this.show();
  }
  leave() {
    const c = this.h.camera; this.on = false; this.restore(); this.h.focus.enabled = false; c.fov = this.fov0; c.updateProjectionMatrix(); this.root.hidden = true; const app = document.querySelector<HTMLElement>('#app canvas'); if (app) app.style.filter = ''; document.body.classList.remove('photo-clean');
  }
  private restore() { const q = this.h.hero(); if (!q || !this.was) return; q.clip = this.was.clip; q.phase = this.was.phase; q.rate = this.was.rate; q.yaw = this.was.yaw; q.pos.y = this.was.y; q.unseen = false; }
  /** the player's own figure takes the pose chosen */
  private stand() {
    const q = this.h.hero(); if (!q || !this.was) return; this.restore(); q.unseen = this.gone;
    if (this.pose >= 0 && !this.h.riding()) { const [, clip, phase, up] = POSES[this.pose]; q.clip = clip; q.phase = phase; q.rate = 0; q.pos.y += up; q.yaw = this.was.yaw + THREE.MathUtils.degToRad(this.turn); }
  }
  private show() {
    const R = this.root, set = (k: string, v: number) => { const i = R.querySelector<HTMLInputElement>(`[data-s=${k}]`)!; if (document.activeElement !== i || +i.value !== v) i.value = String(v); }, say = (k: string, t: string) => { R.querySelector(`[data-o=${k}]`)!.textContent = t; }, lit = (k: string, n: number) => R.querySelectorAll<HTMLElement>(`[data-k=${k}] button`).forEach(b => b.classList.toggle('on', +b.dataset.i! === n));
    const hr = this.h.hour(), m = Math.round(hr * 60); set('hour', hr); say('hour', `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); set('lens', this.lens); say('lens', this.lens ? `f/${(1.2 / Math.max(0.05, this.lens)).toFixed(1)}` : '关'); set('fov', this.fov); say('fov', `${Math.round(18 / Math.tan(this.fov * Math.PI / 360) * 0.667)} mm`); set('roll', this.roll); say('roll', `${this.roll}°`); set('turn', this.turn);
    lit('onMe', this.onMe ? 1 : 0); lit('pose', this.pose); lit('filter', this.filter); lit('frame', this.frame); const now = this.h.weather(); R.querySelector('[data-k=weather]')!.innerHTML = this.h.weathers().map(w => `<button type="button" data-w="${w.id}" class="${w.id === now ? 'on' : ''}">${w.name}</button>`).join('');
    for (const [a, on] of [['grid', this.grid], ['dark', this.dark], ['gone', this.gone]] as const) R.querySelector(`[data-a=${a}]`)!.classList.toggle('on', on); R.querySelector<HTMLElement>('.pm-me')!.hidden = this.h.riding();
    R.classList.toggle('grid', this.grid); R.classList.toggle('dark', this.dark); R.classList.toggle('aim', this.lens > 0 && !this.onMe); document.body.classList.toggle('photo-clean', this.bare); const app = document.querySelector<HTMLElement>('#app canvas'); if (app) app.style.filter = FILTERS[this.filter][1];
    const all = [...PLACES.map(p => POIS.find(q => q.id === p[0])!.name.replace(' · 喷泉', '')), ...MOMENTS]; say('list', `${this.done.length} / ${all.length}`); R.querySelector('.pm-list')!.innerHTML = all.map(n => `<span class="${this.done.includes(n) ? 'on' : ''}">${n}</span>`).join(''); const next = MOMENTS.find(n => !this.done.includes(n)); R.querySelector('.pm-how')!.textContent = this.done.length >= all.length ? '清单全拍到了，再试试能不能拍出更高的分数' : next ? `${next}：${HOW[next]}` : '剩下的地点走近一点，把它放进画面里'; this.due = 0;
    const f = FRAMES[this.frame][1], W = innerWidth, H = innerHeight, bars = R.querySelector<HTMLElement>('.pm-bars')!, tall = f && f < W / H, d = !f ? 0 : tall ? (W - H * f) / 2 : (H - W / f) / 2; bars.className = `pm-bars ${tall ? 'side' : ''}`; bars.style.setProperty('--d', `${Math.max(0, d)}px`);
  }
  /** not yet on the list of what was taken */ needs(name: string) { return !this.done.includes(name); }
  /** a key was pressed (not held); true: it was for this */
  key(code: string) {
    if (code === 'Space') void this.snap(); else if (code === 'KeyC') this.filter = (this.filter + 1) % FILTERS.length; else if (code === 'KeyH') this.act('bare'); else if (code === 'KeyG') this.act('grid'); else if (code === 'KeyF') this.onMe = !this.onMe; else return; this.show();
  }
  look(dx: number, dy: number) { const k = Math.min(1, this.fov / 54); this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.45, 1.45); }
  zoom(way: number) { this.fov = THREE.MathUtils.clamp(Math.round(this.fov * (1 + way * 0.06)), 14, 95); this.show(); }
  update(dt: number, has: (...c: string[]) => boolean) {
    if ((this.due -= dt) <= 0) { this.due = 0.3; const l = this.seen(), t = l.length ? l.map(n => this.done.includes(n) ? n : `<b>${n}（还没拍过）</b>`).join('　') : '清单上的东西不在画面里'; if (t !== this.live) this.root.querySelector('.pm-live')!.innerHTML = this.live = t; }
    const z = (has('KeyZ') ? 1 : 0) - (has('KeyX') ? 1 : 0); if (z) { this.roll = THREE.MathUtils.clamp(Math.round((this.roll + z * dt * 30) * 10) / 10, -30, 30); this.show(); }
    const f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), s = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), u = (has('KeyE') ? 1 : 0) - (has('KeyQ') ? 1 : 0), spd = (has('ShiftLeft', 'ShiftRight') ? 18 : 6) * dt, c = this.h.camera;
    _e.set(this.pitch, this.yaw, THREE.MathUtils.degToRad(this.roll), 'YXZ'); this.pos.addScaledVector(_v.set(0, 0, -1).applyEuler(_e), f * spd).addScaledVector(_v.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), s * spd); this.pos.y += u * spd;
    const home = this.h.feet(), off = _v.copy(this.pos).sub(home); if (off.length() > 95) this.pos.copy(home).add(off.setLength(95)); this.pos.y = Math.max(0.25, Math.min(110, this.pos.y));
    c.position.copy(this.pos); c.quaternion.setFromEuler(_e); if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
    const F = this.h.focus; F.taps = 150; F.enabled = this.lens > 0; F.open = this.lens * Math.min(2.2, 54 / this.fov); F.at = this.onMe ? Math.max(0.5, _v.copy(home).setY(home.y + 1.3).sub(this.pos).dot(_w.set(0, 0, -1).applyEuler(_e))) : 0;
  }
  /** what of the list can be seen: the place lies well inside the picture, near enough, with nothing big in between */
  private seen(): string[] {
    const c = this.h.camera, out: string[] = [], s = this.h.sky(); this.spot = null; for (const [id, far] of PLACES) {
      const p = POIS.find(q => q.id === id)!, t = _v.set(...p.target), d = t.distanceTo(c.position); if (d > far || d < 6) continue; const v = t.clone().project(c); if (v.z > 1 || Math.abs(v.x) > 0.62 || Math.abs(v.y) > 0.72) continue;
      let clear = true; const r = id === 'lake' || id === 'track' || id === 'plaza' ? 4 : 28; for (let k = 2; k < d - r && clear; k += 2) { const q = k / d, y = c.position.y + (t.y - c.position.y) * q; if (this.h.roofs.at(c.position.x + (t.x - c.position.x) * q, c.position.z + (t.z - c.position.z) * q) > y + 5) clear = false; } if (clear) { out.push(p.name.replace(' · 喷泉', '')); this.spot ??= [v.x, v.y]; }
    }
    const up = c.getWorldDirection(new THREE.Vector3()).y; if (s.bow > 0.12) out.push('彩虹'); if (s.bolt > 0.15) out.push('闪电'); if (s.fire > 0.25 && up > -0.1) out.push('烟花'); if (s.kind === 'fog') out.push('雾中校园'); if (s.winter) out.push('雪景'); if (s.night > 0.6) out.push('夜景'); return out;
  }
  /** marks out of a hundred, and what they were given for */
  private judge(tags: string[]): [number, string[]] {
    const c = this.h.camera, why: string[] = []; let n = 45; const add = (k: number, t: string) => { n += k; why.push(t); }, third = (v: number) => Math.abs(Math.abs(v) - 1 / 3) < 0.13;
    const rare = tags.filter(t => t in HOW).length; if (tags.length > rare) add(12, '主体清楚'); if (rare) add(Math.min(20, rare * 10), rare > 1 ? '难得的时刻' : tags.find(t => t in HOW)!);
    const me = this.h.hero(), f = _w.copy(this.h.feet()); f.y += 1.2; const far = f.distanceTo(c.position), q = f.project(c), inside = !!me && !this.gone && !this.h.riding() && q.z < 1 && Math.abs(q.x) < 0.85 && Math.abs(q.y) < 0.8 && far < 14; if (inside) add(8, '人在画面里');
    if ((this.spot && (third(this.spot[0]) || Math.abs(this.spot[0]) < 0.06)) || (inside && third(q.x))) add(12, this.spot && Math.abs(this.spot[0]) < 0.06 ? '对称构图' : '三分构图'); const h = this.h.hour(); if ((h > 5.6 && h < 7.6) || (h > 16.6 && h < 18.9)) add(10, '光线好'); if (this.lens > 0 && this.onMe && inside) add(6, '背景虚化');
    if (Math.abs(this.roll) > 6 && Math.abs(this.roll) < 25) n -= 8; return [Math.min(100, n), why];
  }
  async snap() {
    if (this.busy) return; this.busy = true;
    try {
      const src = this.h.capture(), f = FRAMES[this.frame][1], W = src.width, H = src.height, w = !f ? W : Math.round(Math.min(W, H * f)), h = !f ? H : Math.round(Math.min(H, W / f)), out = document.createElement('canvas'); out.width = w; out.height = h; const g = out.getContext('2d')!;
      g.filter = FILTERS[this.filter][1] || 'none'; g.drawImage(src, (W - w) / 2, (H - h) / 2, w, h, 0, 0, w, h); g.filter = 'none';
      if (this.dark) { const r = Math.hypot(w, h) / 2, q = g.createRadialGradient(w / 2, h / 2, r * 0.45, w / 2, h / 2, r); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.62)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
      const a = document.createElement('a'), blob = await new Promise<Blob | null>(r => out.toBlob(r, 'image/png')); if (!blob) return; const url = a.href = URL.createObjectURL(blob); a.download = `taihe-campus-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      const tags = this.seen(), fresh = tags.filter(t => !this.done.includes(t)); if (fresh.length) { this.done.push(...fresh); try { localStorage.setItem(KEY, JSON.stringify(this.done)); } catch { /* private window */ } }
      this.h.noise.shutter(); const fl = this.root.querySelector<HTMLElement>('.pm-flash')!, im = this.root.querySelector<HTMLElement>('.pm-last')!, [mark, why] = this.judge(tags), best = mark > this.top; if (best) { this.top = mark; try { localStorage.setItem(TOP, String(mark)); } catch { /* private window */ } } fl.getAnimations().forEach(x => x.cancel()); fl.animate([{ opacity: 0.45 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' }); im.querySelector('img')!.src = url; im.querySelector('b')!.textContent = `${mark} 分${best ? '　最高分' : ''}`; im.querySelector('span')!.textContent = why.join(' · ') || '走近一点，或者换个时辰'; im.hidden = false; im.getAnimations().forEach(x => x.cancel()); im.animate([{ transform: 'scale(1.9) translate(-20%, -30%)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.16 }, { transform: 'none', opacity: 1, offset: 0.9 }, { opacity: 0 }], { duration: 4600, easing: 'ease-out' }).onfinish = () => { im.hidden = true; };
      this.h.taken(out, tags, fresh); this.show();
    } finally { this.busy = false; }
  }
}

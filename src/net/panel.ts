import { SAYINGS, type Together } from './index';
import { PLACES, TRACKS } from './party';
import { codeOf, MOST, NAMES, nameOf } from './room';

/* The plate for playing together (J): open a room or go to one, who is there, and what to play. Everything written here is our own text or a number of ours; nothing a friend sends is put into the page as text. */
export class Panel {
  open = false; private e = document.createElement('div'); private w = document.createElement('div'); private was = ''; private typed = ''; private note = ''; private track = 0; private place = 0; private free = false;
  constructor(private n: Together) {
    this.e.id = 'n-panel'; this.e.hidden = true; this.w.id = 'n-words'; this.w.hidden = true; this.w.innerHTML = SAYINGS.map((s, i) => `<span><kbd>${i + 1}</kbd>${s}</span>`).join(''); n.s.ui.append(this.e, this.w);
    this.e.addEventListener('keydown', e => { if (e.code === 'Escape' || (e.code === 'KeyJ' && (e.target as HTMLElement).tagName !== 'INPUT')) { e.preventDefault(); this.show(false); } else if (e.code === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') this.go('join'); e.stopPropagation(); });
    this.e.addEventListener('input', e => { this.typed = (e.target as HTMLInputElement).value; }); this.e.addEventListener('click', e => { if (e.target === this.e) { this.show(false); return; } const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'); if (b) this.go(b.dataset.n!, +(b.dataset.i ?? 0)); });
  }
  words(on: boolean) { this.w.hidden = !on; }
  show(on: boolean) { if (on === this.open) return; if (on && !this.n.s.on()) return; this.open = on; this.note = ''; this.was = ''; if (on) { this.n.s.calm(); this.free = !!document.pointerLockElement; this.n.s.mouse(true); } this.e.hidden = !on; this.draw(); if (on) (this.e.querySelector('.go') as HTMLElement | null)?.focus(); else if (this.free) { this.free = false; this.n.s.mouse(false); } }
  private go(a: string, i = 0) {
    const n = this.n, R = n.room; this.note = '';
    if (a === 'close') { this.show(false); return; } if (a === 'name') n.rename(Math.floor(Math.random() * NAMES)); if (a === 'make') void R.create(); if (a === 'leave') { n.party.clear(); R.leave(); };
    if (a === 'join') { const c = codeOf(this.typed); if (c) void R.join(c); else this.note = '房间码是 7 位字母和数字，照朋友发的填'; }
    if (a === 'code' || a === 'link') { const t = a === 'code' ? R.code : location.href.split('#')[0] + '#room=' + R.code; const done = (ok: boolean) => { this.note = ok ? (a === 'code' ? '房间码已复制' : '邀请链接已复制，发给朋友打开就能进来') : '没能复制，请照着念给朋友'; this.draw(); }; if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => done(true), () => done(false)); else done(false); }
    if (a === 'track') this.track = i; if (a === 'place') this.place = i; if (a === 'race' || a === 'hide') { this.note = n.party.begin(a, a === 'race' ? this.track : this.place); if (!this.note) this.show(false); } if (a === 'stop') n.party.stop();
    this.draw();
  }
  draw() {
    if (!this.open) return; const n = this.n, R = n.room, st = R.status, me = R.info, list = [{ id: R.id, i: me }, ...[...R.peers.values()].filter(p => p.info).map(p => ({ id: p.id, i: p.info! }))];
    const pick = (what: string, all: { name: string }[], now: number) => `<div class="pick">${all.map((q, i) => `<button type="button" data-n="${what}" data-i="${i}" class="${i === now ? 'on' : ''}">${q.name}</button>`).join('')}</div>`;
    const note = this.note ? `<p class="note">${this.note}</p>` : '', who = `<div class="who"><span>你在朋友那里叫 <b>${nameOf(me.n)}</b></span><button type="button" data-n="name">换一个</button></div>`; let h: string;
    if (st === 'on' || st === 'lost') {
      const g = n.party.round; h = `<h2>和朋友联机</h2><div class="code"><small>房间码</small><b>${R.code}</b><button type="button" data-n="link" class="go">复制邀请链接</button><button type="button" data-n="code">复制房间码</button></div>${st === 'lost' ? '<p class="note">断线了，正在重连</p>' : ''}${note}
      <ul>${list.map(p => `<li class="${p.id === R.id ? 'me' : ''}"><b>${nameOf(p.i.n)}</b>${p.id === R.id ? '<i>你</i>' : ''}${p.id === R.host ? '<i>房主</i>' : ''}<span>${p.i.b ? '在做任务' : ''}</span><em>${p.i.s} 分</em></li>`).join('')}</ul>${list.length < 2 ? '<p>房间里只有你。把链接发给朋友，对方打开后点“开始游戏”就会进来。</p>' : ''}
      ${g ? `<p>正在玩：${g.kind === 'race' ? '一起飙车' : '校园捉迷藏'}</p>${R.mine ? '<button type="button" data-n="stop">结束这一局</button>' : ''}` : R.mine ? `<div class="two"><section><h3>一起飙车</h3><p>${TRACKS[this.track].about}。跑车性能一样。</p>${pick('track', TRACKS, this.track)}<button type="button" data-n="race" class="play">开始飙车</button></section><section><h3>校园捉迷藏</h3><p>藏进同学堆里别被认出来，找到后一起找。</p>${pick('place', PLACES, this.place)}<button type="button" data-n="hide" class="play">开始捉迷藏</button></section></div>` : '<p>飙车和捉迷藏由房主开局。</p>'}
      ${who}<p class="fine"><kbd>Z</kbd> 快捷喊话　<kbd>J</kbd> 开关这个窗口　朋友的位置在小地图上是绿点</p><div class="foot"><button type="button" data-n="leave">离开房间</button><button type="button" data-n="close">回到游戏</button></div>`;
    } else {
      const wait = st === 'joining'; h = `<h2>和朋友联机</h2><p>最多 ${MOST} 个人进同一个校园，互相看得见走路、骑车和开车，还能一起飙车、捉迷藏。</p>${who}
      <div class="two"><section><h3>我来开房间</h3><p>开好后把链接或房间码发给朋友。</p><button type="button" data-n="make" class="play go" ${wait ? 'disabled' : ''}>${wait ? R.attempt ? '没连上，再试…' : '正在连接…' : '开房间'}</button></section><section><h3>朋友已经开了</h3><p>填朋友发来的房间码或链接。</p><input type="text" maxlength="200" spellcheck="false" autocomplete="off" aria-label="房间码" placeholder="7 位房间码"><button type="button" data-n="join" class="play" ${wait ? 'disabled' : ''}>进房间</button></section></div>
      ${note}${st === 'failed' ? '<p class="note">连不上联机服务器，过一会儿再试。单人游戏不受影响。</p>' : st === 'full' ? '<p class="note">这个房间已经满了</p>' : ''}<p class="fine">消息由中转服务器传递，朋友之间看不到彼此的 IP。只传位置和动作，用房间码加密，不要真实姓名，也不能打字聊天。房间码只发给认识的人。</p><div class="foot"><button type="button" data-n="close">回到游戏</button></div>`;
    }
    if (h === this.was) return; const a = document.activeElement as HTMLElement | null, back = a && this.e.contains(a) ? a.tagName === 'INPUT' ? 'input' : `[data-n="${a.dataset.n}"]${a.dataset.i ? `[data-i="${a.dataset.i}"]` : ''}` : ''; this.was = h; this.e.innerHTML = `<article>${h}</article>`; const input = this.e.querySelector('input'); if (input) input.value = this.typed; if (back) (this.e.querySelector(back) as HTMLElement | null)?.focus();
  }
}

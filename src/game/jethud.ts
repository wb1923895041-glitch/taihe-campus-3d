import * as THREE from 'three';
import { AIRBASE } from '../world/roadplan';
import type { JetState } from './jet';

/* What stands on the glass before the pilot of the jet: speed on the left, height on the right, where it points above, the ladder of the horizon in the middle,
   with a small mark where it really flies to and a ring where the mouse points. A gold mark on the compass shows the way back to the runway. */
const G = '#4ade80', PALE = '#86efac', GOLD = '#facc15', RED = '#f87171', DEG = 180 / Math.PI;
const NAMES: Record<number, string> = { 0: '北', 90: '东', 180: '南', 270: '西' };

/** when the angle of attack (degrees) turns gold, then red, near the 29° the fly-by-wire allows; and the climb or sink rate red: below `lowAgl` metres, sinking faster than `hardSink` m/s, a hard landing */
const LIMITS = { alphaAmber: 18, alphaRed: 25, lowAgl: 60, hardSink: 6 };

/** Puts a picture into `el` by changing only what differs from the one that stands there: no new layout for all of it, and the blinking of a warning carries on. */
export function redraw(el: HTMLElement, html: string) {
  el.classList.toggle('empty', !html); if (!html) { if (el.firstChild) el.replaceChildren(); return; }
  const t = document.createElement('template'); t.innerHTML = html; same(el, t.content);
}
function same(a: Node, b: Node) {
  const was = [...a.childNodes], now = [...b.childNodes];
  now.forEach((n, i) => {
    const w = was[i]; if (!w) { a.appendChild(n); return; }
    if (w.nodeName !== n.nodeName || (w instanceof Element && w.getAttribute('class') !== (n as Element).getAttribute('class'))) { a.replaceChild(n, w); return; }
    if (w instanceof Element) { const e = n as Element; for (const k of [...w.attributes]) if (!e.hasAttribute(k.name)) w.removeAttribute(k.name); for (const k of [...e.attributes]) if (w.getAttribute(k.name) !== k.value) w.setAttribute(k.name, k.value); same(w, n); } else if (w.nodeValue !== n.nodeValue) w.nodeValue = n.nodeValue;
  });
  for (let i = now.length; i < was.length; i++) was[i].remove();
}

const _p = new THREE.Vector3(), _d = new THREE.Vector3();
export function jetHud(st: JetState, rings: string, cam: THREE.Camera): string {
  /** where a direction lies on the glass */ const on = (d: THREE.Vector3): [number, number] | null => { _p.copy(cam.position).addScaledVector(d, 600).project(cam); return _p.z > 1 ? null : [THREE.MathUtils.clamp(310 + _p.x * 310, 176, 444), THREE.MathUtils.clamp(192 - _p.y * 195, 88, 304)]; };
  const path = st.speed > 12 ? on(_d.copy(st.vel).normalize()) : null, aim = st.controlMode === 'mouse' ? on(st.aimDir) : null, at = (p: [number, number]) => `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})`;
  const kmh = Math.round(Math.abs(st.speed) * 3.6), agl = Math.max(0, Math.round(st.agl)), climb = Math.round(st.vel.y), fast = st.mach >= 1, low = !st.grounded && climb < -12 && agl < Math.max(28, -climb * 2.5);
  const heading = ((Math.round(180 - st.yaw * DEG) % 360) + 360) % 360; // yaw 0 looks south (+z) and turns towards the east
  const lift = st.grounded ? 0 : Math.round(st.alphaDeg * 2) / 2; let ticks = '', rungs = `<path d="M-115 0h93M22 0h93" stroke="${G}" stroke-width="1.8"/>`; const from = Math.floor(heading / 10) * 10;
  for (let off = -40; off <= 40; off += 10) {
    const deg = ((from + off) % 360 + 360) % 360, x = 310 + (from + off - heading) * 3.4; if (x < 170 || x > 450) continue;
    ticks += `<path d="M${x.toFixed(1)} 42v${deg % 30 ? 6 : 10}" stroke="${G}" stroke-width="1.4"/>`; if (deg % 30 === 0) ticks += `<text x="${x.toFixed(1)}" y="36" font-size="12" text-anchor="middle">${NAMES[deg] ?? deg}</text>`;
  }
  for (const deg of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) { const y = -deg * 3.4, tip = deg > 0 ? 7 : -7; rungs += `<path d="M-64 ${y}h34v${tip}M64 ${y}h-34v${tip}" fill="none" stroke="${G}" stroke-width="1.35"${deg < 0 ? ' stroke-dasharray="6 4"' : ''}/><text x="-70" y="${y + 4}" font-size="10" text-anchor="end">${Math.abs(deg)}</text><text x="70" y="${y + 4}" font-size="10">${Math.abs(deg)}</text>`; }
  const hx = AIRBASE.runwayX - st.pos.x, hz = (AIRBASE.runwayZMin + AIRBASE.runwayZMax) / 2 - st.pos.z, home = Math.hypot(hx, hz) / 1000, off = ((180 - Math.atan2(hx, hz) * DEG - heading) % 360 + 540) % 360 - 180, hm = 310 + THREE.MathUtils.clamp(off * 3.4, -140, 140), far = home > 1.5;
  const box = (x: number, name: string, value: string) => `<rect x="${x}" y="172" width="96" height="38" rx="3" fill="rgba(6,24,14,.5)" stroke="${G}" stroke-width="1.5"/><text x="${x + 8}" y="185" font-size="10" fill="${PALE}">${name}</text><text x="${x + 88}" y="204" font-size="19" text-anchor="end">${value}</text>`;
  const line = (x: number, y: number, end: boolean, t: string, ink = G) => `<text x="${x}" y="${y}" font-size="12" fill="${ink}"${end ? ' text-anchor="end"' : ''}>${t}</text>`;
  return `<svg viewBox="0 0 620 390" fill="${G}" font-weight="700"><defs><clipPath id="jh-clip"><rect x="170" y="80" width="280" height="230"/></clipPath></defs>
    <path d="M170 52h280" stroke="${G}" stroke-opacity=".55"/>${ticks}<path d="M310 53l-5 8h10z"/>${far ? `<path d="M${hm.toFixed(1)} 50l-6 -9h12z" fill="${GOLD}"/>` : ''}<rect x="286" y="62" width="48" height="17" rx="2" fill="rgba(6,24,14,.5)" stroke="${G}" stroke-width="1.2"/><text x="310" y="75" font-size="12" text-anchor="middle" fill="${PALE}">${heading}°</text>
    <g clip-path="url(#jh-clip)"><g transform="translate(310 192) rotate(${(-st.roll * DEG).toFixed(1)}) translate(0 ${(st.pitch * DEG * 3.4).toFixed(1)})">${rungs}</g></g>
    ${path ? `<g transform="${at(path)}" stroke="${G}" fill="none" stroke-width="1.8" stroke-linecap="round"><circle r="5"/><path d="M-15 0h10M5 0h10M0 -10v5"/></g>` : ''}${aim ? `<g transform="${at(aim)}" stroke="#7dd3fc" fill="none" stroke-width="1.6"><circle r="13"/><circle r="1.6" fill="#7dd3fc"/></g>` : ''}<g stroke="${G}" fill="none" stroke-width="1.8"><path d="M144 112h8v180h-8M476 112h-8v180h8" stroke-width="1.5" stroke-opacity=".75"/></g>
    ${box(44, '时速 km/h', String(kmh))}${line(140, 230, true, `${st.mach.toFixed(2)} 倍音速`, fast ? GOLD : G)}${line(140, 249, true, `${st.gLoad.toFixed(1)} G`)}${line(140, 268, true, st.airbrake > 0.1 ? '刹车' : st.afterburner ? '加力' : `油门 ${Math.round(st.throttle * 100)}%`, st.afterburner ? GOLD : PALE)}${line(140, 287, true, `迎角 ${lift.toFixed(1)}°`, lift > LIMITS.alphaRed ? RED : lift > LIMITS.alphaAmber ? GOLD : G)}
    ${box(480, '离地 米', String(agl))}${line(480, 230, false, `升降 ${climb >= 0 ? '+' : ''}${climb} 米/秒`, !st.grounded && agl < LIMITS.lowAgl && climb < -LIMITS.hardSink ? RED : G)}${line(480, 249, false, st.gearDown ? '起落架放下' : '起落架收起', st.gearDown ? GOLD : PALE)}${line(480, 268, false, `光环 ${rings}`, PALE)}${far ? line(480, 287, false, `机场 ${home.toFixed(1)} 公里`, GOLD) : ''}
    ${low ? '<g class="jh-warn"><rect x="260" y="292" width="100" height="26" rx="3" fill="rgba(220,38,38,.3)" stroke="#ef4444" stroke-width="1.6"/><text x="310" y="310" fill="#fecaca" font-size="15" text-anchor="middle">拉起！</text></g>' : st.turning ? `<text x="310" y="312" font-size="14" text-anchor="middle" fill="${GOLD}">到边界了，飞机正在自动掉头</text>` : st.approach.active && !st.grounded ? `<g>${[0, 1, 2, 3].map(i => `<circle cx="${288 + i * 15}" cy="312" r="4.5" fill="${i < st.approach.papiRed ? '#ef4444' : '#f8fafc'}"/>`).join('')}<text x="310" y="332" font-size="11" text-anchor="middle" fill="${PALE}">离跑道 ${Math.round(st.approach.distM)} 米　两红两白最好</text></g>` : st.grounded && kmh > 235 ? `<text x="310" y="312" font-size="15" text-anchor="middle" fill="${GOLD}">鼠标往上抬，拉起来</text>` : ''}</svg>`;
}

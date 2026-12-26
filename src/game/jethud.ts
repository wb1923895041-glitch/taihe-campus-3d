import type { JetState } from './jet';

/* What stands on the glass before the pilot of the jet: speed on the left, height on the right, where it points above, the ladder of the horizon in the middle. */
const G = '#4ade80', PALE = '#86efac', GOLD = '#facc15', DEG = 180 / Math.PI;
const NAMES: Record<number, string> = { 0: '北', 90: '东', 180: '南', 270: '西' };

export function jetHud(st: JetState, rings: string): string {
  const kmh = Math.round(Math.abs(st.speed) * 3.6), agl = Math.max(0, Math.round(st.agl)), climb = Math.round(st.vel.y), fast = st.mach >= 1, low = !st.grounded && agl < 22 && st.pitch < -0.16;
  const heading = ((Math.round(180 - st.yaw * DEG) % 360) + 360) % 360; // yaw 0 looks south (+z) and turns towards the east
  let ticks = '', rungs = `<path d="M-115 0h93M22 0h93" stroke="${G}" stroke-width="1.8"/>`; const from = Math.floor(heading / 10) * 10;
  for (let off = -40; off <= 40; off += 10) {
    const deg = ((from + off) % 360 + 360) % 360, x = 310 + (from + off - heading) * 3.4; if (x < 170 || x > 450) continue;
    ticks += `<path d="M${x.toFixed(1)} 42v${deg % 30 ? 6 : 10}" stroke="${G}" stroke-width="1.4"/>`; if (deg % 30 === 0) ticks += `<text x="${x.toFixed(1)}" y="36" font-size="12" text-anchor="middle">${NAMES[deg] ?? deg}</text>`;
  }
  for (const deg of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) { const y = -deg * 3.4, tip = deg > 0 ? 7 : -7; rungs += `<path d="M-64 ${y}h34v${tip}M64 ${y}h-34v${tip}" fill="none" stroke="${G}" stroke-width="1.35"${deg < 0 ? ' stroke-dasharray="6 4"' : ''}/><text x="-70" y="${y + 4}" font-size="10" text-anchor="end">${Math.abs(deg)}</text><text x="70" y="${y + 4}" font-size="10">${Math.abs(deg)}</text>`; }
  const box = (x: number, name: string, value: string) => `<rect x="${x}" y="172" width="96" height="38" rx="3" fill="rgba(6,24,14,.5)" stroke="${G}" stroke-width="1.5"/><text x="${x + 8}" y="185" font-size="10" fill="${PALE}">${name}</text><text x="${x + 88}" y="204" font-size="19" text-anchor="end">${value}</text>`;
  const line = (x: number, y: number, end: boolean, t: string, ink = G) => `<text x="${x}" y="${y}" font-size="12" fill="${ink}"${end ? ' text-anchor="end"' : ''}>${t}</text>`;
  return `<svg viewBox="0 0 620 390" fill="${G}" font-weight="700"><defs><clipPath id="jh-clip"><rect x="170" y="80" width="280" height="230"/></clipPath></defs>
    <path d="M170 52h280" stroke="${G}" stroke-opacity=".55"/>${ticks}<path d="M310 53l-5 8h10z"/><rect x="286" y="62" width="48" height="17" rx="2" fill="rgba(6,24,14,.5)" stroke="${G}" stroke-width="1.2"/><text x="310" y="75" font-size="12" text-anchor="middle" fill="${PALE}">${heading}°</text>
    <g clip-path="url(#jh-clip)"><g transform="translate(310 192) rotate(${(-st.roll * DEG).toFixed(1)}) translate(0 ${(st.pitch * DEG * 3.4).toFixed(1)})">${rungs}</g></g>
    <g stroke="${G}" fill="none" stroke-width="1.8" stroke-linecap="round"><circle cx="310" cy="192" r="5"/><path d="M284 192h21M315 192h21M310 181v6"/><path d="M144 112h8v160h-8M476 112h-8v160h8" stroke-width="1.5" stroke-opacity=".75"/></g>
    ${box(44, '时速 km/h', String(kmh))}${line(140, 230, true, `${st.mach.toFixed(2)} 倍音速`, fast ? GOLD : G)}${line(140, 249, true, `${st.gLoad.toFixed(1)} G`)}${line(140, 268, true, st.afterburner ? '加力' : `油门 ${Math.round(st.throttle * 100)}%`, st.afterburner ? GOLD : PALE)}
    ${box(480, '离地 米', String(agl))}${line(480, 230, false, `升降 ${climb >= 0 ? '+' : ''}${climb}`)}${line(480, 249, false, st.gearDown ? '起落架放下' : '起落架收起', st.gearDown ? GOLD : PALE)}${line(480, 268, false, `光环 ${rings}`, PALE)}
    ${low ? '<g class="jh-warn"><rect x="260" y="292" width="100" height="26" rx="3" fill="rgba(220,38,38,.3)" stroke="#ef4444" stroke-width="1.6"/><text x="310" y="310" fill="#fecaca" font-size="15" text-anchor="middle">拉起！</text></g>' : st.grounded && kmh > 125 ? `<text x="310" y="312" font-size="15" text-anchor="middle" fill="${GOLD}">按空格拉起</text>` : ''}</svg>`;
}

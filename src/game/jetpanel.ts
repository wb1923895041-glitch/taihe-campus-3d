/* The TH-20's flight instruments. The picture is put together once; each frame only the numbers and positions that changed are written.
   Rebuilding the whole picture every other frame cost a style and layout pass each time, and it restarted the PULL UP warning's
   blinking before it could ever be seen. */

export type JetHudView = {
  /** degrees, 0–359 */ hdg: number;
  /** degrees, as text */ rollDeg: string;
  /** pixels the ladder moves, as text */ pitchPx: string;
  /** where the flight path marker sits */ fpm: [number, number];
  /** the mouse-aim circle, when the stick is the mouse */ aim: [number, number] | null;
  kmh: number; mach: number; gLoad: number;
  thrLbl: string; thrFill: string;
  agl: number; gearLbl: string; gearFill: string;
  /** angle of attack in degrees, and the climb or sink rate in m/s (both as fighter HUDs show them) */ alphaDeg: number; vsiMs: number;
  /** the four approach lights, when lined up on final */ papi: { red: number; runway: string | number; distM: number } | null;
  pullUp: boolean;
};

const GREEN = '#4ade80';
/** When the new readouts change colour: angle of attack (degrees) turns amber, then red, near the 29° the fly-by-wire allows;
    the climb/sink rate turns red below `lowAgl` metres when sinking faster than `hardSink` m/s, a landing that would be hard */
export const HUD_LIMITS = { alphaAmber: 18, alphaRed: 25, lowAgl: 60, hardSink: 6 };

let rungs = `<line x1="-96" y1="0" x2="-22" y2="0" stroke="${GREEN}" stroke-width="1.5" stroke-opacity="0.75"/><line x1="22" y1="0" x2="96" y2="0" stroke="${GREEN}" stroke-width="1.5" stroke-opacity="0.75"/>`;
for (const deg of [-20, -10, 10, 20]) {
  const y = (-deg * 3.2).toFixed(1), dash = deg < 0 ? ' stroke-dasharray="5 4"' : '', tip = deg > 0 ? 6 : -6;
  rungs += `<path d="M-50 ${y}h26v${tip} M50 ${y}h-26v${tip}" fill="none" stroke="${GREEN}" stroke-width="1.2" stroke-opacity="0.72"${dash}/>`;
}

const SKELETON = `<svg viewBox="0 0 620 390">
  <defs><clipPath id="jh-clip"><rect x="184" y="84" width="252" height="206"/></clipPath></defs>
  <g data-k="ticks"></g>
  <polygon points="310,53 306,59 314,59" fill="${GREEN}"/>
  <text data-k="hdg" x="310" y="72" fill="#86efac" font-size="11" font-weight="800" text-anchor="middle"></text>
  <g clip-path="url(#jh-clip)"><g data-k="ladder">${rungs}</g></g>
  <g data-k="fpm" stroke="${GREEN}" fill="none" stroke-width="1.75" stroke-linecap="round">
    <circle r="5"/>
    <line x1="-15" y1="0" x2="-5" y2="0"/><line x1="5" y1="0" x2="15" y2="0"/><line x1="0" y1="-10" x2="0" y2="-5"/>
  </g>
  <g data-k="aim" stroke="#38bdf8" fill="none" stroke-width="1.5"><circle r="13" stroke-opacity="0.85"/><circle r="1.5" fill="#38bdf8"/></g>
  <g fill="${GREEN}" font-weight="700">
    <rect x="64" y="176" width="84" height="30" rx="3" fill="rgba(6,24,14,0.42)" stroke="${GREEN}" stroke-width="1.2"/>
    <text data-k="kmh" x="142" y="197" font-size="17" text-anchor="end"></text>
    <text x="70" y="197" font-size="9" fill="#86efac">KM/H</text>
    <text data-k="mach" x="144" y="222" font-size="11" text-anchor="end"></text>
    <text data-k="g" x="144" y="238" font-size="11" text-anchor="end"></text>
    <text data-k="thr" x="144" y="254" font-size="11" text-anchor="end"></text>
    <text data-k="aoa" x="144" y="270" font-size="11" text-anchor="end"></text>
  </g>
  <g fill="${GREEN}" font-weight="700">
    <rect x="472" y="176" width="84" height="30" rx="3" fill="rgba(6,24,14,0.42)" stroke="${GREEN}" stroke-width="1.2"/>
    <text data-k="agl" x="550" y="197" font-size="17" text-anchor="end"></text>
    <text x="478" y="197" font-size="9" fill="#86efac">ALT</text>
    <text data-k="gear" x="476" y="222" font-size="11"></text>
    <text data-k="vsi" x="476" y="238" font-size="11"></text>
  </g>
  <g data-k="papi" opacity="0.9"></g>
  <g data-k="warn" class="jh-warn"><rect x="248" y="274" width="124" height="22" rx="3" fill="rgba(220,38,38,0.28)" stroke="#ef4444" stroke-width="1.4"/><text x="310" y="289" fill="#fca5a5" font-size="12" font-weight="800" text-anchor="middle">PULL UP</text></g>
</svg>`;

/** the compass tape: a line every 10°, a letter or number every 30° */
function tape(hdg: number) {
  const cBase = Math.floor(hdg / 10) * 10; let ticks = '';
  for (let off = -30; off <= 30; off += 10) {
    const deg = ((cBase + off) % 360 + 360) % 360, x = 310 + (cBase + off - hdg) * 3.2;
    if (x < 196 || x > 424) continue;
    const lbl = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
    ticks += `<line x1="${x.toFixed(1)}" y1="44" x2="${x.toFixed(1)}" y2="${deg % 30 === 0 ? 52 : 49}" stroke="${GREEN}" stroke-width="1.2"/>`;
    if (deg % 30 === 0) ticks += `<text x="${x.toFixed(1)}" y="39" fill="${GREEN}" font-size="10.5" text-anchor="middle" font-weight="700">${lbl}</text>`;
  }
  return ticks;
}

function lights(p: NonNullable<JetHudView['papi']>) {
  const dots = [0, 1, 2, 3].map(i => `<circle cx="${292 + i * 12}" cy="318" r="3.5" fill="${i < p.red ? '#ef4444' : '#f8fafc'}" stroke="#052e16" stroke-width="0.8"/>`).join('');
  return `${dots}<text x="310" y="333" fill="#38bdf8" font-size="9.5" font-weight="700" text-anchor="middle">RWY ${p.runway} · ${Math.round(p.distM)}m</text>`;
}

const at = (p: [number, number]) => `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})`;

export class JetHud {
  private el: Record<string, SVGElement> | null = null;
  /** what each part shows now, so that only changes reach the page */
  private was = new Map<string, string>();
  constructor(private root: HTMLElement) {}

  private part(k: string) {
    if (!this.el) {
      this.root.innerHTML = SKELETON; this.el = {}; this.was.clear();
      this.root.querySelectorAll<SVGElement>('[data-k]').forEach(e => { this.el![e.dataset.k!] = e; });
    }
    return this.el[k];
  }
  private attr(k: string, name: string, v: string) {
    const key = `${k}@${name}`; if (this.was.get(key) === v) return; this.was.set(key, v);
    if (name === 'text') this.part(k).textContent = v; else if (name === 'html') this.part(k).innerHTML = v; else this.part(k).setAttribute(name, v);
  }

  draw(v: JetHudView) {
    this.attr('ticks', 'html', tape(v.hdg));
    this.attr('hdg', 'text', `${String(v.hdg).padStart(3, '0')}°`);
    this.attr('ladder', 'transform', `translate(310 192) rotate(${v.rollDeg}) translate(0 ${v.pitchPx})`);
    this.attr('fpm', 'transform', at(v.fpm));
    this.attr('aim', 'display', v.aim ? 'inline' : 'none'); if (v.aim) this.attr('aim', 'transform', at(v.aim));
    this.attr('kmh', 'text', String(v.kmh));
    this.attr('mach', 'text', `M ${v.mach.toFixed(2)}`); this.attr('mach', 'fill', v.mach >= 1 ? '#facc15' : GREEN);
    this.attr('g', 'text', `${v.gLoad.toFixed(1)} G`); this.attr('g', 'fill', v.gLoad > 6 ? '#ef4444' : v.gLoad > 4 ? '#facc15' : GREEN);
    this.attr('thr', 'text', v.thrLbl); this.attr('thr', 'fill', v.thrFill);
    this.attr('agl', 'text', `${v.agl}m`);
    this.attr('gear', 'text', v.gearLbl); this.attr('gear', 'fill', v.gearFill);
    const a = Math.round(v.alphaDeg * 2) / 2; this.attr('aoa', 'text', `α ${a.toFixed(1)}°`); this.attr('aoa', 'fill', a > HUD_LIMITS.alphaRed ? '#ef4444' : a > HUD_LIMITS.alphaAmber ? '#facc15' : GREEN);
    const vs = Math.round(v.vsiMs); this.attr('vsi', 'text', `${vs > 0 ? '▲' : vs < 0 ? '▼' : '·'} ${Math.abs(vs)} m/s`); this.attr('vsi', 'fill', v.agl < HUD_LIMITS.lowAgl && vs < -HUD_LIMITS.hardSink ? '#ef4444' : '#86efac');
    this.attr('papi', 'html', v.papi ? lights(v.papi) : '');
    this.attr('warn', 'display', v.pullUp ? 'inline' : 'none'); // the element stays, so its blinking carries on
    this.root.classList.add('on');
  }
  /** fades out with the last picture still in it */
  hide() { this.root.classList.remove('on'); }
}

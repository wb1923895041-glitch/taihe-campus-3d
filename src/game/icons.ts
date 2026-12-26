import {
  Camera,
  Car,
  CircleDot,
  CloudLightning,
  Droplets,
  Flag,
  Flame,
  Gauge,
  Hand,
  Magnet,
  Navigation,
  Plane,
  Radio,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Trophy,
  Wind,
  Wrench,
  X,
  Zap,
  type IconNode,
} from 'lucide';

/* Tree-shaken AAA Vector SVG Icon Kit (powered by lucide-icons/lucide, ISC).
   Imports ONLY the exact ~24 icons used in HUD / Gadget Bar / Radial Wheel / TITAN Phone
   and caches rendered SVG strings for zero-allocation hot-loop UI updates. */

const ICONS = {
  hand: Hand,
  wind: Wind,
  ball: CircleDot,
  zap: Zap,
  drop: Droplets,
  sparkles: Sparkles,
  magnet: Magnet,
  car: Car,
  heli: Plane,
  sliders: Sliders,
  trophy: Trophy,
  flag: Flag,
  storm: CloudLightning,
  camera: Camera,
  wrench: Wrench,
  phone: Smartphone,
  gauge: Gauge,
  radio: Radio,
  sun: Sun,
  shield: Shield,
  flame: Flame,
  nav: Navigation,
  close: X,
  reset: RotateCcw,
} as const satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

const cache = new Map<string, string>();

/** Render a crisp, cached inline SVG icon from Lucide icon definitions */
export function svgIcon(name: IconName, size = 16, cls = 'g-ico'): string {
  const key = `${name}:${size}:${cls}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const nodes = ICONS[name];
  const inner = nodes
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(' ');
      return `<${tag} ${a}/>`;
    })
    .join('');
  const out = `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  cache.set(key, out);
  return out;
}

/** Map 7 gadget IDs to their crisp vector Lucide icon names */
export const GADGET_ICON_MAP: Record<string, IconName> = {
  none: 'hand',
  cannon: 'wind',
  ball: 'ball',
  pad: 'zap',
  paint: 'drop',
  firework: 'sparkles',
  gravity: 'magnet',
};

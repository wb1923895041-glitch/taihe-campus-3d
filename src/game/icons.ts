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

/* Tree-shaken AAA Vector SVG Icon Kit (powered by lucide-icons/lucide, ISC)
   + origin/main campus terminal glyphs (`ICON`). */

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

export type LucideIconName = keyof typeof ICONS;

const cache = new Map<string, string>();

/** Render a crisp, cached inline SVG icon from Lucide icon definitions */
export function svgIcon(name: LucideIconName, size = 16, cls = 'g-ico'): string {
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

/** Map 8 gadget IDs to their crisp vector Lucide icon names */
export const GADGET_ICON_MAP: Record<string, LucideIconName> = {
  none: 'hand',
  cannon: 'wind',
  bouncy: 'ball',
  ball: 'ball',
  pad: 'zap',
  paint: 'drop',
  firework: 'sparkles',
  gravity: 'magnet',
  hook: 'nav',
};

/* The signs of the terminal: one pen, 24 by 24. */
const draw = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  home: draw('<path d="M4 11.2 12 4.5l8 6.7M6.2 9.8V19.5h11.6V9.8M10 19.5v-5.2h4v5.2"/>'),
  map: draw('<path d="m3.5 6.2 5.6-2 5.8 2 5.6-2v13.6l-5.6 2-5.8-2-5.6 2zM9.1 4.2v13.6M14.9 6.2v13.6"/>'),
  flag: draw('<path d="M6 21V4M6 5c4-2.4 7 2 12 0v8.5c-5 2-8-2.4-12 0"/>'),
  car: draw('<path d="M3.5 16.5v-4l2-.9 2.2-4.2c.3-.6.8-.9 1.5-.9h5c.6 0 1.1.2 1.5.7l3 4.2 1.8.8v4.3h-2M8.6 16.500h6.6M3.500 16.500h1"/><circle cx="6.600" cy="16.800" r="2"/><circle cx="17.200" cy="16.800" r="2"/><path d="M6.500 11.500h11.500M11.800 6.600v4.900"/>'),
  wrench: draw('<path d="M14.200 9.800a4.600 4.600 0 0 1 5.900-5.600l-2.800 2.800.5 2.300 2.300.5 2.200-2.200a4.600 4.600 0 0 1-6 5.100l-7.700 7.700a2.100 2.100 0 0 1-3-3z" transform="translate(-1 0)"/>'),
  sun: draw('<circle cx="12" cy="12" r="4"/><path d="M12 3v2.200M12 18.800V21M3 12h2.200M18.800 12H21M5.600 5.600l1.600 1.600M16.800 16.800l1.600 1.600M18.400 5.600l-1.600 1.600M7.200 16.800l-1.600 1.600"/>'),
  camera: draw('<path d="M4 8.200h3.600L9.200 5.600h5.600l1.600 2.600H20v10.600H4z"/><circle cx="12" cy="13.200" r="3.300"/>'),
  medal: draw('<circle cx="12" cy="14.800" r="5.200"/><path d="M8.600 10.700 5.800 3.500h4l2.200 5.600 2.200-5.600h4l-2.800 7.200M12 12.600l.8 1.500 1.600.2-1.200 1.200.3 1.600-1.500-.8-1.500.8.3-1.600-1.200-1.200 1.600-.2z"/>'),
  close: draw('<path d="m6 6 12 12M18 6 6 18"/>'),
  pin: draw('<path d="M12 21s6.500-6 6.500-11a6.500 6.500 0 0 0-13 0c0 5 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>'),
  lock: draw('<path d="M6 11h12v8.500H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>'),
  check: draw('<path d="m5 12.500 4.600 4.600L19 7.500"/>'),
  broom: draw('<path d="M19.500 4.500 12 12M9.300 10.300l4.400 4.400M9.300 10.300C7 11 5 12.500 3.500 15.500l5 5c3-1.500 4.500-3.500 5.200-5.800M6.800 17.200l2.400-1.800"/>'),
  guard: draw('<path d="M12 3.200 19 6v5.200c0 4.400-2.900 7.800-7 9.600-4.100-1.800-7-5.200-7-9.600V6zM12 8.200v4.600M12 15.800v.1"/>'),
  turbo: draw('<path d="M12 21c3.700 0 6-2.500 6-5.800 0-4.700-4.600-6.200-4.300-11.700-3.600 1.700-5.200 4.900-4.700 8.100-1-.5-1.500-1.500-1.600-2.600C6.300 10.700 6 12.800 6 15.200 6 18.500 8.300 21 12 21z"/>'),
  tyre: draw('<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4"/><path d="M12 3.500V8M12 16v4.500M3.500 12H8M16 12h4.500"/>'),
  cannon: draw('<path d="M3 8.500h10.500a2.500 2.500 0 1 0-2.400-3.200M3 12.500h15.500a2.500 2.500 0 1 1-2.400 3.200M3 16.500h8a2 2 0 1 1-1.900 2.600"/>'),
  pad: draw('<path d="M4 20h16M6 20l3-2.800h6L12 14.500h-1M7 14.500h10M12 11V3.500M8.500 7 12 3.500 15.500 7"/>'),
  jump: draw('<path d="M3 20h6l5-6M12.500 8.500 20 4M20 4l-4.500.3M20 4l-1.800 4.200M9.500 12.500l3-1.800"/>'),
  drift: draw('<path d="M4 19c8 0 5-8 9-11 2-1.500 4.500-1.500 7-1M8 20.500c8-.5 5-8 8.500-10.500 1-.7 2.300-.8 3.500-.7"/>'),
  miss: draw('<path d="M12.800 3 6 13.500h5L10.500 21 18 10h-5.500z"/>'),
  wreck: draw('<path d="M4 19.500h16M5 19.500v-5h6v5M8 14.500v-5h6v5M14 19.500v-3.500h5v3.500M15.500 9.500l3.500-4M17.500 10.500l3-1M13.500 7.500l.5-3"/>'),
} as const;
export type IconName = keyof typeof ICON;

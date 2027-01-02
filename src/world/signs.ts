/* Blue boards by the larger roads where one comes into a township, as they stand in the country: 旧县镇界. */
import * as THREE from 'three';
import { std } from '../core/materials';
import { bordersOf, land } from './taihe';
import { WORLD_SPAN } from './roadplan';

const FAR = 900, W = 3.2, H = 1.5;
function board(name: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 240; const g = c.getContext('2d')!; g.fillStyle = '#1c4f9c'; g.fillRect(0, 0, 512, 240); g.strokeStyle = '#f2f4f6'; g.lineWidth = 7; g.strokeRect(13, 13, 486, 214);
  const text = name + '界'; let px = 124; do g.font = `700 ${px -= 4}px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`; while (g.measureText(text).width > 440); g.fillStyle = '#f2f4f6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 126); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export class Signs {
  readonly group = new THREE.Group(); changed = false; private up = new Map<number, THREE.Group>(); private at = new THREE.Vector3(1e9, 0, 0); private faces = new Map<string, THREE.Material>();
  private steel = Object.assign(std({ color: 0x8d9296, roughness: 0.5, metalness: 0.3 }), { fog: false }); private face = new THREE.PlaneGeometry(W, H); private back = new THREE.BoxGeometry(W, H, 0.05); private post = new THREE.CylinderGeometry(0.055, 0.055, 3.6, 8).translate(0, 1.8, 0);
  constructor() { this.group.name = 'signs'; }
  /** what boards and posts are made of, to have the shaders ready before the first one is seen */
  materials() { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.colorSpace = THREE.SRGBColorSpace; return [this.steel, this.paint(t)]; }
  private paint(map: THREE.Texture) { return Object.assign(std({ map, roughness: 0.55 }), { fog: false }); }
  update(eye: THREE.Vector3, all: boolean) {
    if (!land || !all && Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < 60) return; this.at.copy(eye); const low = eye.y < 500;
    bordersOf().forEach((b, i) => { const x = b.x + WORLD_SPAN * Math.round((eye.x - b.x) / WORLD_SPAN), z = b.z + WORLD_SPAN * Math.round((eye.z - b.z) / WORLD_SPAN), near = low && Math.hypot(x - eye.x, z - eye.z) < FAR, is = this.up.get(i);
      if (is && (!near || Math.abs(is.position.x - x) > 1)) { this.group.remove(is); this.up.delete(i); this.changed = true; } if (!near || this.up.has(i)) return;
      let m = this.faces.get(b.name); if (!m) this.faces.set(b.name, m = this.paint(board(b.name))); const g = new THREE.Group(), add = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number) => { const o = new THREE.Mesh(geo, mat); o.position.set(px, py, pz); o.castShadow = true; g.add(o); };
      add(this.face, m, 0, 2.9, 0.085); add(this.back, this.steel, 0, 2.9, 0.055); for (const s of [-1, 1]) add(this.post, this.steel, s * 0.95, 0, 0); g.position.set(x, 0, z); g.rotation.y = Math.atan2(-b.dx, -b.dz); g.updateMatrixWorld(true); this.group.add(g); this.up.set(i, g); this.changed = true; });
  }
}

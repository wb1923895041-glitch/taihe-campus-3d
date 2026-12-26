import { Pane } from 'tweakpane';

/* Customized TITAN PRO Real-Time Physics & Post-Processing Studio Deck
   (powered by cocopon/tweakpane, MIT, custom-themed with Taihe Glassmorphic Enamel UI).
   Toggled via F9 or from the TITAN Smartphone: live-tunes Rapier gravity (incl. Moon Gravity!),
   vehicle suspension/downforce/grip, time scale, HDR UnrealBloom, film color grading, and wind. */

export type VisualParams = {
  bloomStrength: number;
  bloomThreshold: number;
  contrast: number;
  saturation: number;
  vignette: number;
  warmth: number;
  exposure: number;
};

export type StudioPhysicsParams = {
  gravity: number;         // -1.62 (Moon) .. -9.81 (Earth) .. -18 (Heavy)
  downforceScale: number;  // 0.5 .. 3.0
  gripScale: number;       // 0.4 .. 2.0
  windScale: number;       // 0 .. 3.0
  timeScaleOverride: number; // 0.25 .. 1.75
};

export type StudioHost = {
  getHour: () => number;
  setHour: (h: number) => void;
  getVisuals: () => VisualParams;
  setVisuals: (v: Partial<VisualParams>) => void;
  applyPhysics: (p: StudioPhysicsParams) => void;
  onPresetToast: (msg: string) => void;
};

export const DEFAULT_STUDIO_PHYSICS = (): StudioPhysicsParams => ({
  gravity: 9.81,
  downforceScale: 1.0,
  gripScale: 1.0,
  windScale: 1.0,
  timeScaleOverride: 1.0,
});

export class TitanStudio {
  readonly root: HTMLElement;
  private pane: Pane;
  open = false;
  readonly physics: StudioPhysicsParams = DEFAULT_STUDIO_PHYSICS();
  private visuals: VisualParams;
  private env = { hour: 15.0 };
  readonly telemetry = { speed: '0 km/h', downforce: '0 kg', gForce: '0.00 G', alt: '0 m' };

  constructor(private host: StudioHost) {
    this.root = document.createElement('div');
    this.root.id = 'g-studio';
    this.root.hidden = true;
    this.visuals = { ...host.getVisuals() };
    this.env.hour = host.getHour();

    this.pane = new Pane({ title: '🎛️ TITAN PRO 物理与画质调校台 (F9)', container: this.root });

    // 1. One-Click AAA Presets
    const fPreset = this.pane.addFolder({ title: '⚡ 一键大师预设', expanded: true });
    fPreset.addButton({ title: '🔄 恢复默认拟真 (Earth + Film)' }).on('click', () => {
      Object.assign(this.physics, DEFAULT_STUDIO_PHYSICS());
      Object.assign(this.visuals, { bloomStrength: 0.22, bloomThreshold: 3.2, contrast: 1.14, saturation: 1.12, vignette: 0.32, warmth: 0.0, exposure: 1.0 });
      this.syncAll('🔄 已恢复默认地球重力与电影色彩');
    });
    fPreset.addButton({ title: '🌙 月球低重力飞车 (1.62 m/s²)' }).on('click', () => {
      this.physics.gravity = 2.4;
      this.physics.downforceScale = 0.6;
      this.physics.gripScale = 1.25;
      this.syncAll('🌙 月球低重力已激活！冲上飞坡起飞吧！');
    });
    fPreset.addButton({ title: '🌃 赛博霓虹夜景 (High Bloom)' }).on('click', () => {
      this.env.hour = 21.4;
      this.host.setHour(21.4);
      Object.assign(this.visuals, { bloomStrength: 0.58, bloomThreshold: 1.15, contrast: 1.24, saturation: 1.38, vignette: 0.44, warmth: -0.04, exposure: 1.08 });
      this.syncAll('🌃 赛博霓虹夜景 HDR 辉光已激活！');
    });
    fPreset.addButton({ title: '🎬 黄金日落胶片 (Golden Hour)' }).on('click', () => {
      this.env.hour = 17.35;
      this.host.setHour(17.35);
      Object.assign(this.visuals, { bloomStrength: 0.36, bloomThreshold: 2.1, contrast: 1.18, saturation: 1.24, vignette: 0.38, warmth: 0.14, exposure: 1.04 });
      this.syncAll('🎬 黄金日落胶片调色已应用！');
    });

    // 2. Real-Time Rapier Physics Tuning
    const fPhys = this.pane.addFolder({ title: '⚙️ Rapier 120Hz 物理实验室', expanded: true });
    fPhys.addBinding(this.physics, 'gravity', { label: '重力 m/s²', min: 1.62, max: 18.0, step: 0.1 }).on('change', () => this.host.applyPhysics(this.physics));
    fPhys.addBinding(this.physics, 'gripScale', { label: '轮胎抓地', min: 0.4, max: 2.0, step: 0.05 }).on('change', () => this.host.applyPhysics(this.physics));
    fPhys.addBinding(this.physics, 'downforceScale', { label: '气动下压', min: 0.5, max: 3.0, step: 0.1 }).on('change', () => this.host.applyPhysics(this.physics));
    fPhys.addBinding(this.physics, 'windScale', { label: 'Simplex风场', min: 0, max: 3.0, step: 0.1 }).on('change', () => this.host.applyPhysics(this.physics));
    fPhys.addBinding(this.physics, 'timeScaleOverride', { label: '时间流速', min: 0.25, max: 1.75, step: 0.05 }).on('change', () => this.host.applyPhysics(this.physics));

    // 3. Real-Time HDR Post-Processing Studio
    const fPost = this.pane.addFolder({ title: '🎨 HDR 后期与光影调色', expanded: false });
    fPost.addBinding(this.env, 'hour', { label: '太阳时辰', min: 0, max: 24, step: 0.1 }).on('change', e => this.host.setHour(e.value));
    fPost.addBinding(this.visuals, 'bloomStrength', { label: '辉光强度', min: 0, max: 1.1, step: 0.02 }).on('change', () => this.host.setVisuals(this.visuals));
    fPost.addBinding(this.visuals, 'bloomThreshold', { label: '辉光阈值', min: 0.6, max: 4.0, step: 0.05 }).on('change', () => this.host.setVisuals(this.visuals));
    fPost.addBinding(this.visuals, 'contrast', { label: '对比度', min: 0.85, max: 1.45, step: 0.02 }).on('change', () => this.host.setVisuals(this.visuals));
    fPost.addBinding(this.visuals, 'saturation', { label: '饱和度', min: 0.4, max: 1.7, step: 0.02 }).on('change', () => this.host.setVisuals(this.visuals));
    fPost.addBinding(this.visuals, 'warmth', { label: '冷暖色温', min: -0.18, max: 0.24, step: 0.01 }).on('change', () => this.host.setVisuals(this.visuals));
    fPost.addBinding(this.visuals, 'vignette', { label: '暗角', min: 0, max: 0.75, step: 0.02 }).on('change', () => this.host.setVisuals(this.visuals));
    fPost.addBinding(this.visuals, 'exposure', { label: '曝光', min: 0.65, max: 1.45, step: 0.02 }).on('change', () => this.host.setVisuals(this.visuals));

    // 4. Live Read-Only Telemetry Monitor
    const fTel = this.pane.addFolder({ title: '📊 实时动力学监测', expanded: false });
    fTel.addBinding(this.telemetry, 'speed', { label: '速度', readonly: true });
    fTel.addBinding(this.telemetry, 'downforce', { label: '下压力', readonly: true });
    fTel.addBinding(this.telemetry, 'gForce', { label: '合成G值', readonly: true });
    fTel.addBinding(this.telemetry, 'alt', { label: '高度', readonly: true });
  }

  private syncAll(msg: string) {
    this.host.applyPhysics(this.physics);
    this.host.setVisuals(this.visuals);
    this.pane.refresh();
    this.host.onPresetToast(msg);
  }

  show(on: boolean) {
    this.open = on;
    this.root.hidden = !on;
    if (on) {
      this.env.hour = this.host.getHour();
      Object.assign(this.visuals, this.host.getVisuals());
      this.pane.refresh();
    }
  }

  updateTelemetry(kmh: number, downforceKg: number, gTotal: number, altM: number) {
    if (!this.open) return;
    this.telemetry.speed = `${Math.round(kmh)} km/h`;
    this.telemetry.downforce = `${Math.round(downforceKg)} kg`;
    this.telemetry.gForce = `${gTotal.toFixed(2)} G`;
    this.telemetry.alt = `${Math.max(0, altM).toFixed(1)} m`;
  }
}

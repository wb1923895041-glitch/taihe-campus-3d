import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { globalUniforms, nightMaterials } from './materials';

/**
 * Physical-ish daylight: Preetham sky dome + matching sun, image-based lighting baked
 * from the same sky through PMREM, and aerial-perspective fog tinted by the horizon.
 * `setTime(h)` takes a local hour (5..21) and keeps everything consistent.
 */
export class Environment {
  sky = new Sky();
  sun = new THREE.DirectionalLight(0xffffff, 3);
  hemi = new THREE.HemisphereLight(0xfff1dc, 0x8a7a62, 0.5);
  fog = new THREE.FogExp2(0xc8d4e0, 0.0016);
  sunDir = new THREE.Vector3();
  hour = 15.5;
  night = 0;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private skyScene = new THREE.Scene();
  stars: THREE.Points;
  moon: THREE.Mesh;
  onChange: (() => void)[] = [];
  /** inside the building the walls block most of the sky fill */
  indoor = false;
  /** flat grey light, as in the pictures painted onto the campus */
  overcast = false;
  private shadowKey = '';

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, shadowSize: number) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    renderer.shadowMap.autoUpdate = false;
    this.sky.scale.setScalar(100000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4.2;
    u.rayleigh.value = 1.35;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
    this.sky.renderOrder = 10; scene.add(this.sky); // last of the solid things: only where nothing stands in front of it

    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(shadowSize, shadowSize);
    const cam = s.shadow.camera as THREE.OrthographicCamera;
    cam.left = -260; cam.right = 260; cam.top = 260; cam.bottom = -260; cam.near = 10; cam.far = 1400;
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.6;
    s.shadow.radius = 2.5;
    s.target.position.set(0, 0, 0);
    scene.add(s, s.target, this.hemi);
    scene.fog = this.fog;

    // night sky: stars + moon
    const sg = new THREE.BufferGeometry();
    const sp: number[] = [], sc: number[] = [];
    for (let i = 0; i < 2600; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.95);
      const r = 8000;
      sp.push(Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r);
      const b = 0.5 + Math.random() * 0.5; sc.push(b, b, b * (0.9 + Math.random() * 0.2));
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.renderOrder = -1;
    scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff6e0, fog: false, transparent: true, opacity: 0, depthWrite: false }));
    this.moon.visible = false;
    scene.add(this.moon);
  }

  /** hour: 5 = dawn, 12 = noon, 18.3 = sunset, 21 = night */
  setTime(hour: number) {
    this.hour = hour;
    // Taihe ~33°N, approximate solar path: high in summer (at noon a wall throws a shadow a quarter of its height, as on the photograph of the north lane), lower in autumn, low in winter.
    const dayFrac = (hour - 6) / 12; // 0 at 6:00, 1 at 18:00
    const elevDeg = Math.sin(Math.PI * THREE.MathUtils.clamp(dayFrac, -0.25, 1.25)) * ({ summer: 78, autumn: 50, winter: 38 })[this.season] - 2;
    const azDeg = -90 + dayFrac * 180; // east → south → west
    const elev = THREE.MathUtils.degToRad(elevDeg);
    const az = THREE.MathUtils.degToRad(azDeg);
    // x east, z south, -z north. Sun at south when az=0.
    this.sunDir.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev)).normalize();
    // Correct: az=-90 → east (+x)
    this.sunDir.x = -this.sunDir.x;

    const sunUp = THREE.MathUtils.clamp(elevDeg / 10, 0, 1);
    const golden = THREE.MathUtils.clamp(1 - Math.abs(elevDeg - 4) / 14, 0, 1);
    this.night = THREE.MathUtils.clamp((-elevDeg + 1) / 9, 0, 1);

    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.rayleigh.value = THREE.MathUtils.lerp(1.2, 2.6, golden);
    u.turbidity.value = THREE.MathUtils.lerp(4.0, 7.5, golden);
    this.sky.visible = this.night < 0.98;

    // sun light colour from warm (low) to neutral (high)
    const warm = new THREE.Color(1.0, 0.52, 0.24);
    const day = new THREE.Color(1.0, 0.94, 0.85);
    this.sun.color.copy(day).lerp(warm, golden * 0.9);
    this.sun.intensity = 5.3 * sunUp * (1 - this.night);
    this.sun.position.copy(this.sunDir).multiplyScalar(600);
    this.sun.visible = this.sun.intensity > 0.01;

    if (this.overcast) { this.sun.intensity = 1e-4; this.sun.visible = true; if (this.sunDir.y < 0.12) this.sun.position.setY(72); }

    // moon light at night
    if (this.night > 0.5) {
      this.sun.visible = true;
      this.sun.color.set(0x9db4ff);
      this.sun.intensity = this.overcast ? 1e-4 : 0.8 * this.night;
      const md = new THREE.Vector3(-0.4, 0.75, -0.35).normalize();
      this.sun.position.copy(md).multiplyScalar(600);
      this.moonAt.copy(md).multiplyScalar(7000); this.moon.position.copy(this.moonAt).add(this.sky.position);
    }
    this.sun.position.add(this.sun.target.position); // followTarget() reads the direction off these two: from the origin, shadows leaned up to 20° away from the sun once the time was changed
    (this.moon.material as THREE.MeshBasicMaterial).opacity = this.night; this.moon.visible = this.night > 0.5;
    (this.stars.material as THREE.PointsMaterial).opacity = this.night;

    this.light();
    this.hemi.intensity = this.indoor ? 0.02 : THREE.MathUtils.lerp(0.62, 0.42, this.night);
    const flat = this.overcast, dim = (this.painted.dim = flat ? Math.pow(1 / 12, THREE.MathUtils.smoothstep(this.night, 0, 0.9)) : 1); // the base picture stays evenly lit at night, only fainter: the relighting needs the colour of things, not their darkness
    if (flat) this.hemi.intensity = 2.6 * dim;
    this.hemi.groundColor.set(flat ? 0xd2d2ce : 0x8a7a62); // the base picture stands for the colour of things: light nearly even from all sides, or what faces down is darkened twice
    this.hemi.color.set(flat ? 0xeef2f7 : this.night > 0.5 ? 0x5a6c9c : 0xffe9cc);

    // fog = horizon colour
    const fogDay = new THREE.Color(0.76, 0.82, 0.88);
    const fogGold = new THREE.Color(0.93, 0.68, 0.5);
    const fogNight = new THREE.Color(0.04, 0.05, 0.09);
    this.fog.color.copy(fogDay).lerp(fogGold, golden * 0.85).lerp(fogNight, this.night);
    if (flat && this.night < 0.5) this.fog.color.set(0xc6ccd3);
    this.fog.density = THREE.MathUtils.lerp(0.0003, 0.00052, golden) * (1 + this.night * 0.4) * (this.rain && this.season !== 'winter' ? 1.85 : 1);

    globalUniforms.uNight.value = THREE.MathUtils.clamp((this.night + golden * 0.25), 0, 1);
    for (const m of nightMaterials) m.emissiveIntensity = Math.max(m.userData.minEmissive ?? 0, (m.userData.nightStrength ?? 1) * Math.pow(globalUniforms.uNight.value, 1.5));

    this.renderer.toneMappingExposure = this.indoor ? 0.86 : (flat ? 0.9 : THREE.MathUtils.lerp(0.88, 1.3, golden)) * THREE.MathUtils.lerp(1, 1.55, this.night);
    this.bakeEnv();
    this.onChange.forEach(f => f());
  }

  /** sunlight for the painted campus: what the relighting in PhotoPass works with */
  season: 'summer' | 'autumn' | 'winter' = 'summer';
  /** dynamic rain weather (overcast clouds, wet roads) */
  rain = false; /** how dark the clouds are, 0…1 */ gloom = 1;
  painted = { dir: new THREE.Vector3(0, 1, 0), sun: new THREE.Color(), sky: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color(), lamps: 0, dim: 1 };
  /** the clouds draw over or open: only the colours of the light change, nothing is baked anew, so it may run in every frame */
  clouds(gloom: number) { this.gloom = gloom; this.rain = gloom > 0; this.light(); }
  private light() {
    const p = this.painted, n = this.night, y = this.sunDir.y, low = THREE.MathUtils.clamp(1 - (y - 0.03) / 0.42, 0, 1), up = THREE.MathUtils.smoothstep(y, -0.05, 0.12);
    p.dir.copy(this.sun.position).sub(this.sun.target.position).normalize();
    const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
    p.sun.copy(C(1.84, 1.67, 1.40)).lerp(C(2.1, 1.0, 0.42), Math.pow(low, 1.3)).multiplyScalar(up);
    p.sky.copy(C(0.80, 0.84, 0.90)).lerp(C(0.50, 0.49, 0.57), low); // the air over the plain is hazy: shade is a neutral grey about a third as bright as the sun, not a dark blue (measured on the photographs)
    p.horizon.copy(C(0.78, 0.83, 0.87)).lerp(C(0.92, 0.66, 0.47), low); p.zenith.copy(C(0.20, 0.34, 0.58)).lerp(C(0.13, 0.20, 0.40), low);
    if (this.season === 'autumn') { p.sun.multiply(C(1.08, 0.98, 0.84)); p.horizon.lerp(C(0.80, 0.80, 0.78), 0.3); p.zenith.multiply(C(0.85, 0.95, 1.08)); } // clear, golden
    if (this.season === 'winter') { p.sun.multiplyScalar(0.42).lerp(C(0.62, 0.62, 0.62).multiplyScalar(up), 0.35); p.sky.copy(C(0.60, 0.645, 0.72)).lerp(C(0.46, 0.45, 0.54), low); p.horizon.lerp(C(0.70, 0.74, 0.79), 0.75 * up); p.zenith.lerp(C(0.42, 0.49, 0.58), 0.7 * up); } // snow clouds, thin sun
    if (this.rain && this.season !== 'winter') {
      const g = this.gloom, deep = 1 - 1.1 * Math.max(0, g - 1), k = (v: number) => Math.min(1, v * g); /* above 1: a thunderstorm */ p.sun.multiplyScalar(Math.max(0.05, THREE.MathUtils.lerp(1, 0.28, g)));
      p.sky.lerp(C(0.44, 0.49, 0.56).multiplyScalar(deep), k(0.68));
      p.horizon.lerp(C(0.50, 0.55, 0.62).multiplyScalar(deep), k(0.78) * up);
      p.zenith.lerp(C(0.24, 0.30, 0.38).multiplyScalar(deep), k(0.72) * up);
    }
    if (n > 0) {
      const k = THREE.MathUtils.smoothstep(n, 0.05, 0.9);
      p.sun.lerp(C(0.074, 0.092, 0.132), n > 0.5 ? 1 : k); p.sky.lerp(C(0.054, 0.073, 0.118), k); p.horizon.lerp(C(0.060, 0.063, 0.080), k); p.zenith.lerp(C(0.007, 0.012, 0.032), k); // thin moon; the town's lamps tint the air near the ground
    }
    p.lamps = Math.pow(n, 1.5) * 1.0;
    if (this.rain && this.season !== 'winter') p.lamps = Math.max(p.lamps, 0.25 * this.gloom);
  }

  private moonAt = new THREE.Vector3();
  /** sky, stars and moon go along with the eye: one flies further than they are away */
  follow(eye: THREE.Vector3) { this.sky.position.copy(eye); this.stars.position.copy(eye); this.moon.position.copy(this.moonAt).add(eye); }

  /** Re-bake image-based lighting from the current sky. */
  bakeEnv() {
    const sky2 = this.sky.clone();
    sky2.material = this.sky.material; sky2.position.set(0, 0, 0); sky2.scale.setScalar(9000);
    this.skyScene.clear();
    this.skyScene.add(sky2);
    if (this.night > 0.5 && !this.overcast) {
      this.skyScene.background = new THREE.Color(0x1a2442);
      sky2.visible = false;
    } else if (this.overcast) { this.skyScene.background = new THREE.Color(0xc9d0d8); sky2.visible = false; }
    else this.skyScene.background = null;
    const old = this.envRT;
    const disc = this.sky.material.uniforms.showSunDisc;
    if (disc) disc.value = 0; // the disc would turn IBL into a second, shadowless sun
    this.envRT = this.pmrem.fromScene(this.skyScene as any, 0, 1, 12000);
    if (disc) disc.value = 1;
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = (this.indoor ? 0.13 : this.overcast ? 0.23 * this.painted.dim : THREE.MathUtils.lerp(0.23, 0.5, this.night));
    old?.dispose();
  }

  /** Drop the shadow map so it is re-allocated with the final light setup (fixes all-dark first frames). */
  resetShadows() {
    const sh = this.sun.shadow;
    sh.map?.dispose(); (sh as any).map = null;
    (sh.camera as THREE.OrthographicCamera).updateProjectionMatrix();
    sh.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** The casters have changed: draw the map anew, but keep its memory. */
  redrawShadows() { this.renderer.shadowMap.needsUpdate = true; }

  /** Keep the shadow frustum centred where the camera looks (sharper shadows). */
  private held = new THREE.Vector3(1e9, 0, 0);
  /** `slack`: how far the target may stray before the whole campus is drawn into the shadow map again */
  followTarget(target: THREE.Vector3, span: number, slack = 0) {
    if (slack && Math.hypot(target.x - this.held.x, target.z - this.held.z) < slack) target = this.held; else this.held.copy(target);
    const s = THREE.MathUtils.clamp(span, this.indoor ? 24 : 70, 320);
    const cam = this.sun.shadow.camera as THREE.OrthographicCamera;
    if (Math.abs(cam.right - s) > 1) { cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s; cam.updateProjectionMatrix(); }
    // moved by whole texels of the map itself, which is turned towards the sun: along x and z of the world every step drew all edges anew, a little differently
    const texel = (2 * s) / this.sun.shadow.mapSize.x, dir = this.sun.position.clone().sub(this.sun.target.position).normalize(), flat = Math.hypot(dir.x, dir.z);
    const fx = flat > 1e-4 ? dir.x / flat : 0, fz = flat > 1e-4 ? dir.z / flat : 1, deep = texel / Math.max(dir.y, 0.05);
    const a = Math.round((target.x * fz - target.z * fx) / texel) * texel, b = Math.round((target.x * fx + target.z * fz) / deep) * deep, tx = a * fz + b * fx, tz = b * fz - a * fx;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 600);
    this.sun.target.updateMatrixWorld();
    const key = `${s.toFixed(0)}|${tx}|${tz}|${dir.x.toFixed(4)}|${dir.z.toFixed(4)}|${this.sun.visible}`;
    if (key !== this.shadowKey) { this.shadowKey = key; this.renderer.shadowMap.needsUpdate = true; }
  }
}

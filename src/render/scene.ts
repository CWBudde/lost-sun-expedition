import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  PCFShadowMap,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  type Texture,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Quality } from './index';
import { GLASS_H, type MachineLayout, tableToWorld } from './layout';

const KEY_INTENSITY = 1.1;
const HEMI_INTENSITY = 0.25;
const ENV_INTENSITY = 0.4;

export function pixelRatioFor(q: Quality, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, q === 'high' ? 2 : 1.5);
}

/** WebGL renderer, environment map and the static lights. */
export class SceneSetup {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly key: DirectionalLight;
  readonly hemi: HemisphereLight;
  private readonly envMap: Texture;

  constructor(quality: Quality, layout: MachineLayout) {
    this.renderer = new WebGLRenderer({ antialias: quality === 'high', powerPreference: 'high-performance' });
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    // Lights stay dim enough that only lamps and highlights pass the bloom threshold;
    // exposure (applied after bloom) restores the overall brightness.
    r.toneMappingExposure = 1.15;
    r.shadowMap.enabled = quality === 'high';
    r.shadowMap.type = PCFShadowMap;
    // The scene that casts shadows is static, so the shadow map is drawn once.
    r.shadowMap.autoUpdate = false;
    r.info.autoReset = false;
    // Near-black warm brown, the dark beyond the temple chamber's torchlight.
    this.scene.background = new Color(0x0a0705);

    const pmrem = new PMREMGenerator(r);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = ENV_INTENSITY;

    this.hemi = new HemisphereLight(0xfff2e0, 0x201810, HEMI_INTENSITY);
    this.scene.add(this.hemi);

    const W = layout.width;
    const H = layout.height;
    this.key = new DirectionalLight(0xfff4e6, KEY_INTENSITY);
    const center = tableToWorld(layout, W / 2, H / 2, 0, this.key.target.position);
    // Upper left, slightly toward the player, so posts throw shadows up-table and right.
    this.key.position.set(center.x - W * 0.9, center.y + Math.max(W, H) * 1.3, center.z + H * 0.35);
    this.key.castShadow = true;
    const sc = this.key.shadow.camera;
    const half = Math.max(W, H) * 0.62;
    sc.left = -half;
    sc.right = half;
    sc.top = half;
    sc.bottom = -half;
    sc.near = 10;
    sc.far = Math.max(W, H) * 4 + GLASS_H;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.6;
    this.key.shadow.radius = 3;
    this.scene.add(this.key, this.key.target);
  }

  /** Scale key, fill and environment light by the general illumination level (0.3..1). */
  setGi(level: number): void {
    this.key.intensity = KEY_INTENSITY * level;
    this.hemi.intensity = HEMI_INTENSITY * level;
    this.scene.environmentIntensity = ENV_INTENSITY * (0.4 + 0.6 * level);
  }

  setShadows(on: boolean): void {
    const r = this.renderer;
    if (r.shadowMap.enabled === on) return;
    r.shadowMap.enabled = on;
    r.shadowMap.needsUpdate = on;
    // Materials compile shadow sampling in or out, so they need a rebuild.
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mats: Material[] = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.needsUpdate = true;
    });
  }

  dispose(): void {
    this.envMap.dispose();
    this.renderer.dispose();
  }
}

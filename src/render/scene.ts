import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  type Texture,
  type Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Quality } from './index';
import { GLASS_H, type MachineLayout, tableToWorld } from './layout';

const KEY_INTENSITY = 1.1;
const HEMI_INTENSITY = 0.25;
const ENV_INTENSITY = 0.4;
/** Fill light in the room-reflection capture only. */
const ROOM_FILL = 0.8;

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
  private roomEnv: Texture | null = null;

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
    // Ball, flippers and targets cast shadows, so the map is redrawn every frame (one depth pass).
    r.shadowMap.autoUpdate = quality === 'high';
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
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.6;
    this.key.shadow.radius = 4;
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
    r.shadowMap.autoUpdate = on;
    // Materials compile shadow sampling in or out, so they need a rebuild.
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mats: Material[] = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.needsUpdate = true;
    });
  }

  /**
   * Reflections of the actual chamber for the glossy materials: a cube capture of `room` from above the
   * table, once. Chrome, the ball and the glass then mirror torches and stone instead of the neutral studio
   * that keeps lighting everything else. `room` is put back where it was.
   */
  reflectRoom(room: Object3D, from: Vector3, mats: readonly MeshStandardMaterial[]): void {
    const parent = room.parent;
    const tmp = new Scene();
    tmp.background = this.scene.background;
    tmp.add(room);
    // The torches alone leave metal nearly black. A dim warm ceiling and one brighter panel above the player
    // end (where an arcade's lights hang) stand in for the light around the machine, and give rails and
    // the ball a soft highlight along their tops.
    const fill = new HemisphereLight(0xfff2e0, 0x201810, ROOM_FILL);
    const ceiling = new Mesh(new PlaneGeometry(6000, 6000), new MeshBasicMaterial({ side: DoubleSide }));
    (ceiling.material as MeshBasicMaterial).color.setRGB(0.32, 0.27, 0.21);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(from.x, from.y + 1600, from.z);
    const panel = new Mesh(new PlaneGeometry(1400, 500), new MeshBasicMaterial({ side: DoubleSide }));
    (panel.material as MeshBasicMaterial).color.setRGB(2.2, 2.0, 1.75);
    panel.rotation.x = Math.PI / 2;
    panel.position.set(from.x, from.y + 1500, from.z + 900);
    tmp.add(fill, ceiling, panel);
    const pmrem = new PMREMGenerator(this.renderer);
    this.roomEnv?.dispose();
    this.roomEnv = pmrem.fromScene(tmp, 0.01, 10, 40_000, { position: from }).texture;
    pmrem.dispose();
    for (const o of [ceiling, panel]) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
    parent?.add(room);
    for (const m of mats) m.envMap = this.roomEnv;
  }

  dispose(): void {
    this.roomEnv?.dispose();
    this.envMap.dispose();
    this.renderer.dispose();
  }
}

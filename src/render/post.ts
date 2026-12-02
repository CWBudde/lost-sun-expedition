import {
  type Camera,
  HalfFloatType,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
  type Sprite,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from './index';

/**
 * Linear luminance above which pixels bloom. Above 1 so brightly lit playfield art (pale parchment
 * under the key light reaches about 1) does not veil the whole table; lit lamps go well beyond.
 */
const BLOOM_THRESHOLD = 1.0;

/**
 * Ambient occlusion reach in mm: enough to darken the playfield where posts, rails and rubbers stand on it
 * and the corners of the cabinet, without the broad dark halos a larger radius draws around everything.
 */
const AO_RADIUS = 14;
const AO_THICKNESS = 6;
const AO_STRENGTH = 0.85;

/**
 * GTAO that sees only opaque surfaces. The stock pass draws its depth and normals from everything but points
 * and lines, so the playfield glass would hide the table from it and flame sprites would leave dark squares.
 */
class OpaqueGtaoPass extends GTAOPass {
  private readonly hidden: Object3D[] = [];

  override render(...args: Parameters<GTAOPass['render']>): void {
    this.scene.traverse((o) => {
      if (!o.visible) return;
      const mat = (o as Mesh).material as Material | Material[] | undefined;
      const transparent = Array.isArray(mat) ? mat.some((m) => m.transparent) : mat?.transparent;
      if ((o as Sprite).isSprite || transparent) {
        o.visible = false;
        this.hidden.push(o);
      }
    });
    super.render(...args);
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }
}

/**
 * `high`: multisampled render, ambient occlusion and bloom through an EffectComposer (the bloom pass works at
 * half resolution); `low`: direct.
 */
export class PostChain {
  private composer: EffectComposer | null = null;
  private readonly size = new Vector2();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
    quality: Quality,
  ) {
    this.setQuality(quality);
  }

  setQuality(q: Quality): void {
    if (q === 'high' && !this.composer) {
      this.renderer.getSize(this.size);
      // The renderer's own antialias flag does not reach an offscreen target: multisample the composer's.
      const target = new WebGLRenderTarget(this.size.x, this.size.y, { type: HalfFloatType, samples: 4 });
      const c = new EffectComposer(this.renderer, target);
      c.addPass(new RenderPass(this.scene, this.camera));
      const ao = new OpaqueGtaoPass(this.scene, this.camera, this.size.x, this.size.y);
      ao.updateGtaoMaterial({ radius: AO_RADIUS, thickness: AO_THICKNESS, distanceFallOff: 1, scale: 1 });
      ao.blendIntensity = AO_STRENGTH;
      c.addPass(ao);
      c.addPass(new UnrealBloomPass(this.size.clone(), 0.5, 0.4, BLOOM_THRESHOLD));
      c.addPass(new OutputPass());
      this.composer = c;
      this.resize();
    } else if (q === 'low' && this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }

  resize(): void {
    if (!this.composer) return;
    this.renderer.getSize(this.size);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(this.size.x, this.size.y);
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.composer?.dispose();
  }
}

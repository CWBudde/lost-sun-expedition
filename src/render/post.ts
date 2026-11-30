import { type Camera, type Scene, Vector2, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from './index';

/**
 * Linear luminance above which pixels bloom. Above 1 so brightly lit playfield art (pale parchment
 * under the key light reaches about 1) does not veil the whole table; lit lamps go well beyond.
 */
const BLOOM_THRESHOLD = 1.0;

/** `high`: bloom through an EffectComposer (the bloom pass works at half resolution); `low`: direct. */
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
      const c = new EffectComposer(this.renderer);
      c.addPass(new RenderPass(this.scene, this.camera));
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

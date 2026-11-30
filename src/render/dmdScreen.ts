import { CanvasTexture, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Rect3 } from './layout';

/** Plane on the backbox that shows the DMD canvas; black while no canvas is set. */
export class DmdScreen {
  readonly mesh: Mesh;
  private readonly mat = new MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  private texture: CanvasTexture | null = null;

  constructor(rect: Rect3) {
    const g = new PlaneGeometry(rect.w, rect.h);
    g.translate(rect.cx, rect.cy, rect.cz + 0.2);
    this.mesh = new Mesh(g, this.mat);
    this.mesh.userData.kinds = ['backbox'];
  }

  setCanvas(canvas: HTMLCanvasElement | null): void {
    this.texture?.dispose();
    this.texture = null;
    if (canvas) {
      const t = new CanvasTexture(canvas);
      t.magFilter = NearestFilter;
      t.minFilter = NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = SRGBColorSpace;
      this.texture = t;
    }
    this.mat.map = this.texture;
    this.mat.color.set(canvas ? 0xffffff : 0x000000);
    this.mat.needsUpdate = true;
  }

  update(): void {
    if (this.texture) this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture?.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

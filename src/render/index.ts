import { Mesh, Vector3 } from 'three';
import type { GameView } from '../core/events';
import type { LampId } from '../core/ids';
import type { WorldSnapshot } from '../core/types';
import type { TableDef } from '../table/schema';
import { buildTableScene } from './build';
import { type CameraMode, CameraRig } from './camera';
import { DmdScreen } from './dmdScreen';
import { machineLayout, tableToWorld } from './layout';
import { browserTextures, createMaterials, setMaterialQuality } from './materials';
import { PostChain } from './post';
import { buildRoom } from './room';
import { pixelRatioFor, SceneSetup } from './scene';

export type Quality = 'high' | 'low';
export type { CameraMode } from './camera';

export interface RendererOptions {
  /** Default: 'low' when the UA looks mobile or the viewport is narrower than 700 px, else 'high'. */
  quality?: Quality;
  /** Default 'assets/'. */
  assetBase?: string;
  /** Default 'fixed'. */
  camera?: CameraMode;
}

export interface TableRenderer {
  /** Draw one frame. `view` may be null (no game running: all lamps off, GI on). */
  render(snap: WorldSnapshot, view: GameView | null, timeMs: number): void;
  resize(): void;
  setQuality(q: Quality): void;
  /** 'follow' moves in on the part of the table the ball is in; 'fixed' shows the whole machine. */
  setCameraMode(mode: CameraMode): void;
  /** False while the camera is so close to the table that the backbox display is off screen. */
  readonly displayInView: boolean;
  /** Canvas whose content is shown on the backbox display (updated each frame while set). */
  setDmdCanvas(canvas: HTMLCanvasElement | null): void;
  /** Camera shake impulse, amount 0..1 (decays in about 250 ms). */
  shake(amount: number): void;
  /** Light a flasher lamp id for `ms`. */
  flash(lamp: LampId, ms: number): void;
  readonly domElement: HTMLCanvasElement;
  dispose(): void;
}

export interface RenderStats {
  calls: number;
  triangles: number;
}

const statsOf = new WeakMap<TableRenderer, () => RenderStats>();

/** Draw calls and triangles of the last frame, including post-processing passes (for tooling). */
export function rendererStats(r: TableRenderer): RenderStats | null {
  return statsOf.get(r)?.() ?? null;
}

function defaultQuality(): Quality {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return mobile || window.innerWidth < 700 ? 'low' : 'high';
}

export function createRenderer(
  container: HTMLElement,
  def: TableDef,
  opts: RendererOptions = {},
): TableRenderer {
  let quality = opts.quality ?? defaultQuality();
  const layout = machineLayout(def.width, def.height, def.inclineDeg);
  const setup = new SceneSetup(quality, layout);
  const { renderer, scene } = setup;
  const mats = createMaterials(def, browserTextures(opts.assetBase ?? 'assets/'));
  const built = buildTableScene(def, layout, mats, (l) => setup.setGi(l));
  scene.add(built.root);
  const dmd = new DmdScreen(layout.display);
  scene.add(dmd.mesh);
  const room = buildRoom(layout, mats);
  scene.add(room.group);
  // Seen from where the ball runs: the lower middle of the playfield, a little above it.
  const eye = tableToWorld(layout, def.width / 2, def.height * 0.35, 80, new Vector3());
  // Steel guides stay on the neutral studio: vertical faces would mirror the dark walls and turn black.
  // The clear-coated playfield and wood take the dim room, so their gloss does not veil the art grey.
  setup.reflectRoom(room.group, eye, [
    mats.ball,
    mats.chrome,
    mats.lockdown,
    mats.glass,
    mats.playfield,
    mats.wood,
    mats.cabinet,
  ]);
  built.statics.glass.visible = quality === 'high';
  setMaterialQuality(mats, quality === 'high');

  const rig = new CameraRig(def.width, def.height, def.inclineDeg);
  rig.setMode(opts.camera ?? 'fixed');
  const focus: Array<{ y: number; vy: number; held: boolean }> = [];
  const post = new PostChain(renderer, scene, rig.camera, quality);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  container.appendChild(canvas);

  let displayInView = true;
  const displayTop = new Vector3();
  let lastMs = 0;
  let started = false;

  const resize = (): void => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(pixelRatioFor(quality, window.devicePixelRatio || 1));
    renderer.setSize(w, h);
    rig.setAspect(w / h);
    post.resize();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const api: TableRenderer = {
    domElement: canvas,
    render(snap, view, timeMs) {
      const dt = started ? Math.min(100, Math.max(0, timeMs - lastMs)) : 0;
      started = true;
      lastMs = timeMs;
      renderer.info.reset();
      built.dyn.update(snap, dt);
      built.lamps.update(view, timeMs);
      room.update(timeMs);
      dmd.update();
      focus.length = 0;
      for (const b of snap.balls) focus.push({ y: b.y, vy: b.vy, held: b.heldBy !== null });
      rig.update(timeMs, focus);
      post.render();
      // After the draw, so the camera matrices are those of this frame.
      displayTop
        .set(layout.display.cx, layout.display.cy + layout.display.h / 2, layout.display.cz)
        .project(rig.camera);
      displayInView = displayTop.y < 1;
    },
    resize,
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      built.statics.glass.visible = q === 'high';
      setMaterialQuality(mats, q === 'high');
      setup.setShadows(q === 'high');
      post.setQuality(q);
      resize();
    },
    get displayInView() {
      return displayInView;
    },
    setCameraMode(mode) {
      rig.setMode(mode);
    },
    setDmdCanvas(c) {
      dmd.setCanvas(c);
    },
    shake(amount) {
      rig.shake(amount, lastMs);
    },
    flash(lamp, ms) {
      built.lamps.flash(lamp, lastMs + ms, lastMs);
    },
    dispose() {
      observer.disconnect();
      post.dispose();
      dmd.dispose();
      built.dyn.dispose();
      built.lamps.dispose();
      room.dispose();
      built.root.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      for (const t of mats.textures()) t.dispose();
      for (const m of mats.all()) m.dispose();
      setup.dispose();
      canvas.remove();
    },
  };
  statsOf.set(api, () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }));
  return api;
}

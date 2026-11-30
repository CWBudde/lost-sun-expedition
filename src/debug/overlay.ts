import type { PhysEvent } from '../core/events';
import type { WorldSnapshot } from '../core/types';
import type { TableDef } from '../table/schema';
import { drawLive, LiveState } from './drawLive';
import { drawTable } from './drawTable';
import { fitView, toCanvas, toTable, type ViewTransform } from './view';

export interface OverlayHooks {
  /** Called when the user drags on the table: spawn a ball at (x, y) mm with velocity (vx, vy) mm/s. */
  spawnBall(x: number, y: number, vx: number, vy: number): void;
  /** Called when the user toggles pause / asks for a single step. */
  setPaused(paused: boolean): void;
  stepOnce(): void;
}

export interface Overlay {
  /** Call once per rendered frame. */
  draw(snap: WorldSnapshot, events: readonly PhysEvent[], nowMs: number): void;
  resize(): void;
  setVisible(v: boolean): void;
  dispose(): void;
}

/** Drag vector (mm) to launch velocity (mm/s). */
const DRAG_TO_SPEED = 10;
const BACKGROUND = 'rgba(8, 10, 14, 0.82)';

export function createOverlay(container: HTMLElement, def: TableDef, hooks: OverlayHooks): Overlay {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;z-index:10;';
  container.appendChild(canvas);
  const ctxOrNull = canvas.getContext('2d');
  if (!ctxOrNull) throw new Error('debug overlay: 2D canvas context unavailable');
  const ctx = ctxOrNull;
  const staticCanvas = document.createElement('canvas');

  const live = new LiveState();
  let view: ViewTransform = fitView(def.width, def.height, 1, 1);
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  let showIds = false;
  let layerFilter: number | null = null;
  let paused = false;
  let staticDirty = true;
  let cursor: [number, number] | null = null;
  let dragStart: [number, number] | null = null;
  let dragNow: [number, number] | null = null;

  function resize(): void {
    const rect = container.getBoundingClientRect();
    cssW = Math.max(1, rect.width);
    cssH = Math.max(1, rect.height);
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    staticCanvas.width = canvas.width;
    staticCanvas.height = canvas.height;
    view = fitView(def.width, def.height, cssW, cssH);
    staticDirty = true;
  }

  function redrawStatic(): void {
    const sctx = staticCanvas.getContext('2d');
    if (!sctx) return;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, staticCanvas.width, staticCanvas.height);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.fillStyle = BACKGROUND;
    sctx.fillRect(0, 0, cssW, cssH);
    const [x0, y0] = toCanvas(view, 0, def.height);
    sctx.strokeStyle = '#3a3f4a';
    sctx.lineWidth = 1;
    sctx.strokeRect(x0, y0, def.width * view.scale, def.height * view.scale);
    drawTable(sctx, def, view, { layerFilter, showIds });
    staticDirty = false;
  }

  function eventPos(e: PointerEvent): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return toTable(view, e.clientX - rect.left, e.clientY - rect.top);
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    dragStart = eventPos(e);
    dragNow = dragStart;
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e: PointerEvent): void {
    cursor = eventPos(e);
    if (dragStart) dragNow = cursor;
  }

  function onPointerUp(e: PointerEvent): void {
    if (!dragStart) return;
    const end = eventPos(e);
    const [x, y] = dragStart;
    hooks.spawnBall(x, y, (end[0] - x) * DRAG_TO_SPEED, (end[1] - y) * DRAG_TO_SPEED);
    dragStart = null;
    dragNow = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  }

  function onPointerCancel(): void {
    dragStart = null;
    dragNow = null;
  }

  function onPointerLeave(): void {
    cursor = null;
  }

  function onKey(e: KeyboardEvent): void {
    if (canvas.style.display === 'none' || e.repeat) return;
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
    switch (e.code) {
      case 'KeyI':
        showIds = !showIds;
        staticDirty = true;
        break;
      case 'Digit0':
        layerFilter = null;
        staticDirty = true;
        break;
      case 'Digit1':
        layerFilter = 1;
        staticDirty = true;
        break;
      case 'Digit2':
        layerFilter = 2;
        staticDirty = true;
        break;
      case 'KeyB':
        paused = !paused;
        hooks.setPaused(paused);
        break;
      case 'KeyN':
        if (paused) hooks.stepOnce();
        break;
      case 'KeyC':
        live.clear();
        break;
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('keydown', onKey);
  resize();

  function draw(snap: WorldSnapshot, events: readonly PhysEvent[], nowMs: number): void {
    live.pushEvents(events, nowMs);
    live.pushSnapshot(snap);
    if (canvas.style.display === 'none') return;
    if (staticDirty) redrawStatic();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(staticCanvas, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawLive(ctx, def, snap, view, live);

    if (dragStart && dragNow) {
      const [ax, ay] = toCanvas(view, dragStart[0], dragStart[1]);
      const [bx, by] = toCanvas(view, dragNow[0], dragNow[1]);
      ctx.strokeStyle = '#ffd60a';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      const speed = Math.hypot(dragNow[0] - dragStart[0], dragNow[1] - dragStart[1]) * DRAG_TO_SPEED;
      ctx.font = '10px monospace';
      ctx.fillStyle = '#ffd60a';
      ctx.fillText(`${(speed / 1000).toFixed(2)} m/s`, bx + 6, by - 6);
    }

    ctx.font = '11px monospace';
    ctx.fillStyle = '#e8e8e8';
    ctx.textBaseline = 'bottom';
    const layer = layerFilter === null ? 'all' : String(layerFilter);
    const status = `${paused ? 'PAUSED  ' : ''}layer ${layer}  [I]ds [0-2] layer [B] pause [N] step [C] clear`;
    ctx.fillText(status, 8, cssH - 22);
    if (cursor) ctx.fillText(`x ${cursor[0].toFixed(1)}  y ${cursor[1].toFixed(1)} mm`, 8, cssH - 8);
  }

  return {
    draw,
    resize,
    setVisible(v: boolean): void {
      canvas.style.display = v ? '' : 'none';
    },
    dispose(): void {
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.remove();
    },
  };
}

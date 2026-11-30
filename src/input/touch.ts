import type { InputSource } from '../core/types';
import { ActionState } from './actions';

/** Upward travel in px that counts as a nudge swipe. */
export const SWIPE_MIN_PX = 60;
/** The swipe must cover that distance within this many ms of the pointer going down. */
export const SWIPE_MAX_MS = 250;
/** Pause corner: top 12% of the height, right 20% of the width. */
const PAUSE_TOP = 0.12;
const PAUSE_RIGHT = 0.2;

const POINTER_TYPES = new Set(['touch', 'pen', 'mouse']);

type PointerFields = Partial<
  Pick<PointerEvent, 'pointerId' | 'pointerType' | 'clientX' | 'clientY' | 'button'>
>;

interface Tracked {
  startY: number;
  startMs: number;
  swiped: boolean;
}

interface Rect {
  left: number;
  top: number;
}

function hasRect(t: EventTarget): t is EventTarget & { getBoundingClientRect(): Rect } {
  return typeof (t as { getBoundingClientRect?: unknown }).getBoundingClientRect === 'function';
}

export function createTouchInput(
  target: EventTarget,
  getSize: () => { width: number; height: number },
  now: () => number = () => performance.now(),
): InputSource {
  const state = new ActionState();
  const pointers = new Map<number, Tracked>();

  /** Pointer position relative to the target, or undefined for an event we do not handle. */
  const read = (e: Event): { id: number; x: number; y: number } | undefined => {
    const { pointerId, pointerType, clientX, clientY } = e as Event & PointerFields;
    if (typeof pointerId !== 'number' || typeof pointerType !== 'string') return undefined;
    if (!POINTER_TYPES.has(pointerType)) return undefined;
    // Client coordinates are viewport-based; the area may not start at the viewport origin.
    const origin = hasRect(target) ? target.getBoundingClientRect() : { left: 0, top: 0 };
    return { id: pointerId, x: (clientX ?? 0) - origin.left, y: (clientY ?? 0) - origin.top };
  };

  const onDown = (e: Event): void => {
    const p = read(e);
    if (!p) return;
    const { pointerType, button } = e as Event & PointerFields;
    // Only the primary mouse button; right-click opens menus and should not flip.
    if (pointerType === 'mouse' && (button ?? 0) !== 0) return;
    e.preventDefault();
    if (pointers.has(p.id)) return;
    const { width, height } = getSize();
    const control = `ptr:${p.id}`;

    if (p.y < height * PAUSE_TOP && p.x >= width * (1 - PAUSE_RIGHT)) {
      state.press('pause', control);
      state.release('pause', control);
      return;
    }

    pointers.set(p.id, { startY: p.y, startMs: now(), swiped: false });
    if (p.x < width / 2) {
      state.press('flipL', control);
    } else {
      state.press('flipR', control);
      state.press('plunge', control);
    }
    state.press('start', control);
  };

  const onMove = (e: Event): void => {
    const p = read(e);
    if (!p) return;
    const t = pointers.get(p.id);
    if (!t) return;
    e.preventDefault();
    if (t.swiped || now() - t.startMs > SWIPE_MAX_MS) return;
    if (t.startY - p.y > SWIPE_MIN_PX) {
      t.swiped = true;
      const control = `swipe:${p.id}`;
      state.press('nudgeUp', control);
      state.release('nudgeUp', control);
    }
  };

  const onUp = (e: Event): void => {
    const p = read(e);
    if (!p) return;
    e.preventDefault();
    if (!pointers.delete(p.id)) return;
    const control = `ptr:${p.id}`;
    state.release('flipL', control);
    state.release('flipR', control);
    state.release('plunge', control);
    state.release('start', control);
  };

  const onLostFocus = (): void => {
    pointers.clear();
    state.releaseAll();
  };

  const listeners: [string, (e: Event) => void][] = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', onUp],
    ['pointerleave', onUp],
    ['blur', onLostFocus],
    ['visibilitychange', onLostFocus],
  ];
  for (const [type, fn] of listeners) target.addEventListener(type, fn);

  return {
    poll: () => state.drain(),
    dispose: () => {
      for (const [type, fn] of listeners) target.removeEventListener(type, fn);
      onLostFocus();
    },
  };
}

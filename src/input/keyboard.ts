import type { Action } from '../core/ids';
import type { InputSource } from '../core/types';
import { ActionState } from './actions';

/** Keyed by `KeyboardEvent.code`, so the layout (QWERTZ, AZERTY) does not move the controls. */
export const KEY_MAP: Readonly<Record<string, readonly Action[]>> = {
  ShiftLeft: ['flipL'],
  ControlLeft: ['flipL'],
  ArrowLeft: ['flipL'],
  KeyZ: ['flipL'],
  KeyA: ['flipL'],
  ShiftRight: ['flipR'],
  ControlRight: ['flipR'],
  ArrowRight: ['flipR'],
  Slash: ['flipR'],
  KeyL: ['flipR'],
  Space: ['plunge'],
  ArrowDown: ['plunge'],
  Enter: ['plunge', 'start'],
  Digit1: ['start'],
  KeyS: ['start'],
  KeyX: ['nudgeL'],
  Period: ['nudgeR'],
  ArrowUp: ['nudgeUp'],
  KeyP: ['pause'],
  Escape: ['pause'],
};

type KeyFields = Partial<Pick<KeyboardEvent, 'code' | 'repeat'>>;

export function createKeyboardInput(target: EventTarget): InputSource {
  const state = new ActionState();

  const mapped = (e: Event): readonly Action[] | undefined => {
    const code = (e as Event & KeyFields).code;
    return typeof code === 'string' && Object.hasOwn(KEY_MAP, code) ? KEY_MAP[code] : undefined;
  };

  const onDown = (e: Event): void => {
    const actions = mapped(e);
    if (!actions) return;
    // Also for repeats: an auto-repeating Space would otherwise scroll the page.
    e.preventDefault();
    const { code, repeat } = e as Event & KeyFields;
    if (repeat === true || code === undefined) return;
    for (const a of actions) state.press(a, code);
  };

  const onUp = (e: Event): void => {
    const actions = mapped(e);
    if (!actions) return;
    e.preventDefault();
    const code = (e as Event & KeyFields).code;
    if (code === undefined) return;
    for (const a of actions) state.release(a, code);
  };

  // Keyups that happen while the page is unfocused never arrive, so drop everything instead.
  const onLostFocus = (): void => state.releaseAll();

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onLostFocus);
  target.addEventListener('visibilitychange', onLostFocus);

  return {
    poll: () => state.drain(),
    dispose: () => {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onLostFocus);
      target.removeEventListener('visibilitychange', onLostFocus);
      state.releaseAll();
    },
  };
}

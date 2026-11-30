import type { Action } from '../core/ids';
import type { InputSource } from '../core/types';
import { ActionState } from './actions';

/** The parts of the browser `Gamepad` this source reads, so tests can pass plain objects. */
export interface GamepadLike {
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
  connected: boolean;
}

/** Analog triggers (and bumpers, which share the rule) count as pressed above this value. */
export const TRIGGER_THRESHOLD = 0.3;
/** Right stick pulled down past this value works the plunger. */
export const STICK_PLUNGE_THRESHOLD = 0.6;

const ANALOG_BUTTONS = new Set([4, 5, 6, 7]);
const RIGHT_STICK_Y = 3;

/** Standard-mapping button index to the actions it drives. */
const BUTTON_MAP: ReadonlyMap<number, readonly Action[]> = new Map<number, readonly Action[]>([
  [0, ['plunge', 'start']],
  [1, ['nudgeR']],
  [2, ['nudgeL']],
  [3, ['nudgeUp']],
  [4, ['flipL']],
  [5, ['flipR']],
  [6, ['flipL']],
  [7, ['flipR']],
  [8, ['pause']],
  [9, ['start']],
  [12, ['nudgeUp']],
  [14, ['flipL']],
  [15, ['flipR']],
]);

export function createGamepadInput(getGamepads: () => readonly (GamepadLike | null)[]): InputSource {
  const state = new ActionState();
  /** Currently held (action, control) pairs, keyed by `${action}|${control}`. */
  let held = new Map<string, [Action, string]>();
  let disposed = false;

  const readPads = (): readonly (GamepadLike | null)[] => {
    try {
      return getGamepads();
    } catch {
      // Some browsers throw when the Gamepad API is blocked by permissions policy.
      return [];
    }
  };

  const sample = (): Map<string, [Action, string]> => {
    const next = new Map<string, [Action, string]>();
    const hold = (action: Action, control: string): void => {
      next.set(`${action}|${control}`, [action, control]);
    };
    readPads().forEach((pad, i) => {
      if (!pad?.connected) return;
      pad.buttons.forEach((b, n) => {
        const actions = BUTTON_MAP.get(n);
        if (!actions) return;
        const down = ANALOG_BUTTONS.has(n) ? b.value > TRIGGER_THRESHOLD : b.pressed;
        if (!down) return;
        for (const a of actions) hold(a, `pad${i}:b${n}`);
      });
      if ((pad.axes[RIGHT_STICK_Y] ?? 0) > STICK_PLUNGE_THRESHOLD)
        hold('plunge', `pad${i}:a${RIGHT_STICK_Y}`);
    });
    return next;
  };

  return {
    poll: () => {
      if (!disposed) {
        const next = sample();
        // A pad that vanished or disconnected simply has no entries in `next`, so it releases here.
        for (const [key, [a, c]] of held) if (!next.has(key)) state.release(a, c);
        for (const [key, [a, c]] of next) if (!held.has(key)) state.press(a, c);
        held = next;
      }
      return state.drain();
    },
    dispose: () => {
      disposed = true;
      held.clear();
      state.releaseAll();
    },
  };
}

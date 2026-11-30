import type { ActionEvent } from '../../src/core/events';
import type { Action } from '../../src/core/ids';

export function key(type: 'keydown' | 'keyup', code: string, repeat = false): Event {
  return Object.assign(new Event(type, { cancelable: true }), { code, repeat });
}

export function pointer(
  type: string,
  pointerId: number,
  clientX: number,
  clientY: number,
  pointerType = 'touch',
): Event {
  return Object.assign(new Event(type, { cancelable: true }), { pointerId, pointerType, clientX, clientY });
}

export const down = (action: Action): ActionEvent => ({ type: 'action', action, pressed: true });
export const up = (action: Action): ActionEvent => ({ type: 'action', action, pressed: false });

import type { ActionEvent } from '../core/events';
import type { Action } from '../core/ids';

/**
 * Reference-counts the physical controls holding each action, so that two keys (or a key and a
 * stick) mapped to one action produce a single press and a single release.
 */
export class ActionState {
  private readonly held = new Map<Action, Set<string>>();
  private queue: ActionEvent[] = [];

  press(action: Action, controlId: string): void {
    let controls = this.held.get(action);
    if (!controls) {
      controls = new Set();
      this.held.set(action, controls);
    }
    if (controls.has(controlId)) return;
    controls.add(controlId);
    if (controls.size === 1) this.queue.push({ type: 'action', action, pressed: true });
  }

  release(action: Action, controlId: string): void {
    const controls = this.held.get(action);
    if (!controls?.delete(controlId)) return;
    if (controls.size === 0) this.queue.push({ type: 'action', action, pressed: false });
  }

  releaseAll(): void {
    for (const [action, controls] of this.held) {
      if (controls.size === 0) continue;
      controls.clear();
      this.queue.push({ type: 'action', action, pressed: false });
    }
  }

  isHeld(action: Action): boolean {
    return (this.held.get(action)?.size ?? 0) > 0;
  }

  drain(): ActionEvent[] {
    const out = this.queue;
    this.queue = [];
    return out;
  }
}

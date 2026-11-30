import type { ActionEvent } from '../core/events';
import type { InputSource } from '../core/types';

/**
 * Merges several sources. Each source keeps its own pressed state, so holding a key and a touch
 * for the same action yields two presses; consumers must tolerate a press for an action already held.
 */
export function combineInputs(...sources: InputSource[]): InputSource {
  return {
    poll: (): ActionEvent[] => sources.flatMap((s) => s.poll()),
    dispose: () => {
      for (const s of sources) s.dispose();
    },
  };
}

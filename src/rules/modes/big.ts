import type { Mode } from '../mode';
import { createMultiball } from './multiball';
import { createWizard } from './wizard';

/**
 * Wizard first: registration order is start priority at the Map Room, so it wins over any mission.
 * Sharing these instances between machines is safe: their mode-local state is keyed by GameState.
 */
export const BIG_MODES: Mode[] = [createWizard(), createMultiball()];

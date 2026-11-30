import type { Mode } from '../mode';
import { BIG_MODES } from './big';
import { MISSIONS } from './missions';

/** Every mode of the table in start priority order: wizard, multiball, then missions 1-4. */
export const ALL_MODES: Mode[] = [...BIG_MODES, ...MISSIONS];

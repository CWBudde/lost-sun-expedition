import type { Mode } from '../mode';
import { createBiplane } from './biplane';
import { createDig } from './dig';
import { createIdol } from './idol';
import { createJungle } from './jungle';

/** Fresh mission modes in order 1..4. */
export function createMissions(): Mode[] {
  return [createJungle(), createDig(), createBiplane(), createIdol()];
}

/**
 * The four missions in order 1..4. Safe to hand to several rules machines: each mission keeps its
 * progress per machine (keyed by the machine's GameState), never in module state.
 */
export const MISSIONS: Mode[] = createMissions();

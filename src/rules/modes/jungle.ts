import type { Mode } from '../mode';
import { LAMP, SW } from '../tableIds';
import { closed, createMission } from './missionBase';

const AWARDS = [50_000, 75_000, 100_000] as const;

/** Mission 1: three ramps in 40 s. Ramps are not consumed, so base ramp scoring and combos apply. */
export function createJungle(): Mode {
  return createMission<null>({
    id: 'mission.jungle',
    n: 1,
    name: 'JUNGLE CROSSING',
    timeMs: 40_000,
    shots: AWARDS.length,
    completion: 150_000,
    local: () => null,
    event(ctx, e, run) {
      if (closed(e, SW.rampMade)) {
        run.shot(ctx, `RAMP ${run.count + 1}`, AWARDS[run.count] ?? 0, SW.rampMade);
      }
      return false;
    },
    shotLamps: () => [LAMP.ramp],
  });
}

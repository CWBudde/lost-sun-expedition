import type { Mode } from '../mode';
import { LAMP, SW, SWITCH_X } from '../tableIds';
import { createMission } from './missionBase';

const ORBIT_POINTS = 60_000;
const SPIN_POINTS = 5_000;

/** Mission 3: four orbits on either side in 30 s; the spinner scores 5,000 per spin meanwhile. */
export function createBiplane(): Mode {
  return createMission<null>({
    id: 'mission.biplane',
    n: 3,
    name: 'BIPLANE RUN',
    timeMs: 30_000,
    shots: 4,
    completion: 200_000,
    local: () => null,
    event(ctx, e, run) {
      if (e.type === 'spinner') {
        ctx.score(SPIN_POINTS);
        ctx.sound('sfx.spinner', SWITCH_X[SW.spinner]);
        return true;
      }
      if (e.type !== 'switch' || !e.closed) return false;
      if ((e.id === SW.orbitL || e.id === SW.orbitR) && ctx.isOrbitShot(e.id)) {
        run.shot(ctx, `ORBIT ${run.count + 1}`, ORBIT_POINTS, e.id);
      }
      return false;
    },
    shotLamps: () => [LAMP.orbitL, LAMP.orbitR, LAMP.spinner],
  });
}

import type { Mode } from '../mode';
import type { Triple } from '../state';
import { EL, LAMP, SW, SWITCH_X } from '../tableIds';
import { closed, createMission } from './missionBase';

const LETTER_POINTS = 40_000;
const LETTERS = ['D', 'I', 'G'] as const;
const KICK_MS = 1500;

/**
 * Mission 2: D, I, G in any order, then the Map Room. The standups are consumed so the base rules
 * neither score them nor re-light the Map Room mid-mission; the letters live here, not in
 * `state.dig`.
 */
export function createDig(): Mode {
  return createMission<{ got: Triple<boolean> }>({
    id: 'mission.dig',
    n: 2,
    name: 'DESERT DIG',
    timeMs: 40_000,
    shots: 4,
    completion: 150_000,
    local: () => ({ got: [false, false, false] }),
    event(ctx, e, run, local) {
      if (e.type !== 'switch' || !e.closed) return false;
      const i = SW.standups.indexOf(e.id);
      if (i >= 0) {
        ctx.sound('sfx.standup', SWITCH_X[e.id]);
        if (local.got[i]) return true;
        local.got[i] = true;
        ctx.state.targetsThisBall++;
        run.shot(ctx, `LETTER ${LETTERS[i] ?? ''}`, LETTER_POINTS, e.id);
        return true;
      }
      if (closed(e, SW.saucerMap) && local.got.every(Boolean)) {
        ctx.sound('sfx.saucer.in', SWITCH_X[SW.saucerMap]);
        ctx.kickSaucer(EL.saucerMap, KICK_MS);
        run.shot(ctx, 'MAP ROOM', 0, SW.saucerMap);
        return true;
      }
      return false;
    },
    shotLamps(_s, local) {
      const needed = LAMP.dig.filter((_, i) => !local.got[i]);
      return needed.length > 0 ? needed : [LAMP.mapReady];
    },
  });
}

import type { Mode } from '../mode';
import { EL, LAMP, SW, SWITCH_X } from '../tableIds';
import { closed, createMission } from './missionBase';

const DROP_POINTS = 50_000;
const KICK_MS = 1500;

/**
 * Mission 4: the three drop targets, then the Vault. Drops are consumed so the base rules neither
 * light the lock nor auto-reset the bank; the bank is reset on enter and on every exit.
 */
export function createIdol(): Mode {
  return createMission<null>({
    id: 'mission.idol',
    n: 4,
    name: 'IDOL CHAMBER',
    timeMs: 45_000,
    shots: 4,
    completion: 250_000,
    local: () => null,
    enter(ctx) {
      ctx.resetDrops();
    },
    event(ctx, e, run) {
      if (e.type !== 'switch' || !e.closed) return false;
      const s = ctx.state;
      const i = SW.drops.indexOf(e.id);
      if (i >= 0) {
        if (s.dropsDown[i]) return true;
        s.dropsDown[i] = true;
        s.targetsThisBall++;
        ctx.sound('sfx.drop.down', SWITCH_X[e.id]);
        run.shot(ctx, `DROP ${i + 1}`, DROP_POINTS, e.id);
        return true;
      }
      if (closed(e, SW.saucerVault) && s.dropsDown.every(Boolean)) {
        ctx.sound('sfx.saucer.in', SWITCH_X[SW.saucerVault]);
        ctx.kickSaucer(EL.saucerVault, KICK_MS);
        run.shot(ctx, 'VAULT', 0, SW.saucerVault);
        return true;
      }
      return false;
    },
    exit(ctx) {
      ctx.resetDrops();
    },
    shotLamps(s) {
      const up = LAMP.drops.filter((_, i) => !s.dropsDown[i]);
      return up.length > 0 ? up : [LAMP.vault];
    },
  });
}

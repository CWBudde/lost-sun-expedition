import { describe, expect, test } from 'vitest';
import type { DmdArgs } from '../../src/core/events';
import type { DmdSceneId } from '../../src/core/ids';
import { DMD_H, DMD_W } from '../../src/core/types';
import { DmdDirector, type DmdRequest } from '../../src/ui/dmd';
import { SCENES } from '../../src/ui/dmdScenes';
import { allInRange, dump, litCount, makeView, newBuf } from './dmdHelpers';

function req(scene: DmdSceneId, priority: number, ms: number, args?: DmdArgs): DmdRequest {
  return args ? { type: 'dmd', scene, priority, ms, args } : { type: 'dmd', scene, priority, ms };
}

describe('DmdDirector', () => {
  test('starts on the score scene', () => {
    const d = new DmdDirector();
    expect(d.current().scene).toBe('score');
  });

  test('a request of equal or higher priority replaces the current scene', () => {
    const d = new DmdDirector();
    d.handle(req('message', 1, 2000, { text: 'A' }), 0);
    expect(d.current()).toEqual({ scene: 'message', args: { text: 'A' } });
    d.handle(req('message', 1, 2000, { text: 'B' }), 10);
    expect(d.current().args).toEqual({ text: 'B' });
    d.handle(req('jackpot', 2, 2000, { points: 5 }), 20);
    expect(d.current().scene).toBe('jackpot');
  });

  test('a timed scene expires back to the remembered base scene', () => {
    const d = new DmdDirector();
    d.handle(req('missionStatus', 0, 0, { name: 'DESERT DIG' }), 0);
    d.handle(req('jackpot', 2, 1500), 100);
    d.render(makeView(), 1599);
    expect(d.current().scene).toBe('jackpot');
    d.render(makeView(), 1600);
    expect(d.current()).toEqual({ scene: 'missionStatus', args: { name: 'DESERT DIG' } });
  });

  test('a timed scene falls back to score when no base scene is remembered', () => {
    const d = new DmdDirector();
    d.handle(req('kickback', 3, 1000), 0);
    expect(d.current().scene).toBe('kickback');
    d.render(makeView(), 1000);
    expect(d.current().scene).toBe('score');
  });

  test('expiry is also applied when a request arrives later', () => {
    const d = new DmdDirector();
    d.handle(req('tilt', 3, 500), 0);
    // The tilt has ended by t = 600, so a low-priority request is shown.
    d.handle(req('message', 1, 1000, { text: 'LATE' }), 600);
    expect(d.current().scene).toBe('message');
  });

  test('a lower-priority timed request is dropped while a higher-priority scene shows', () => {
    const d = new DmdDirector();
    d.handle(req('jackpot', 2, 2000), 0);
    d.handle(req('message', 1, 3000, { text: 'LANE' }), 100);
    expect(d.current().scene).toBe('jackpot');
    d.render(makeView(), 2000);
    // The dropped message does not come back; score is the default.
    expect(d.current().scene).toBe('score');
  });

  test('a lower-priority base scene is remembered under a timed scene and shown afterwards', () => {
    const d = new DmdDirector();
    d.handle(req('ballSaved', 3, 1000), 0);
    d.handle(req('missionStatus', 0, 0, { name: 'IDOL CHAMBER', secs: 30 }), 200);
    expect(d.current().scene).toBe('ballSaved');
    d.render(makeView(), 1000);
    expect(d.current()).toEqual({ scene: 'missionStatus', args: { name: 'IDOL CHAMBER', secs: 30 } });
  });

  test('the newest base scene wins', () => {
    const d = new DmdDirector();
    d.handle(req('missionStatus', 0, 0), 0);
    d.handle(req('score', 0, 0), 10);
    d.handle(req('jackpot', 2, 100), 20);
    d.render(makeView(), 200);
    expect(d.current().scene).toBe('score');
  });

  test('a base scene restarts its animation time when shown again', () => {
    const d = new DmdDirector();
    const view = makeView();
    d.handle(req('attractStart', 0, 0), 0);
    d.handle(req('message', 1, 1000, { text: 'HI' }), 100);
    // At t = 1350 attractStart has been back for 250 ms: in the blink's off phase.
    const buf = d.render(view, 1350);
    const ref = newBuf();
    SCENES.attractStart(ref, {}, view, 250);
    expect(dump(buf)).toBe(dump(ref));
  });

  test('render returns the internal buffer with the current scene drawn', () => {
    const d = new DmdDirector();
    const view = makeView();
    const a = d.render(view, 0);
    expect(a).toHaveLength(DMD_W * DMD_H);
    expect(litCount(a)).toBeGreaterThan(20);
    expect(allInRange(a)).toBe(true);
    const ref = newBuf();
    SCENES.score(ref, {}, view, 0);
    expect(dump(a)).toBe(dump(ref));
    d.handle(req('tilt', 3, 0), 5);
    const b = d.render(view, 10);
    expect(b).toBe(a);
    const tilt = newBuf();
    SCENES.tilt(tilt, {}, view, 5);
    expect(dump(b)).toBe(dump(tilt));
  });

  test('reset returns to score and forgets the base scene', () => {
    const d = new DmdDirector();
    d.handle(req('missionStatus', 0, 0), 0);
    d.handle(req('tilt', 3, 0), 10);
    d.reset();
    expect(d.current()).toEqual({ scene: 'score', args: {} });
    d.handle(req('kickback', 3, 100), 20);
    d.render(makeView(), 200);
    expect(d.current().scene).toBe('score');
    // After a reset any priority may show again.
    d.handle(req('message', 1, 100, { text: 'X' }), 210);
    expect(d.current().scene).toBe('message');
  });
});

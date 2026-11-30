import { describe, expect, test } from 'vitest';
import type { DmdArgs } from '../../src/core/events';
import type { DmdSceneId } from '../../src/core/ids';
import { SCENES } from '../../src/ui/dmdScenes';
import { allInRange, dump, litCount, makeView, newBuf } from './dmdHelpers';

/** Representative args per scene, following docs/dmd-scenes.md. */
const ARGS: Record<DmdSceneId, DmdArgs> = {
  score: {},
  plunge: { lane: 2 },
  skillShot: { points: 75000 },
  message: { text: 'MAP ROOM OPEN', sub: 'SHOOT THE SAUCER' },
  missionStart: { n: 3, name: 'BIPLANE RUN' },
  missionStatus: { name: 'DESERT DIG', secs: 22, shots: 2 },
  missionDone: { name: 'IDOL CHAMBER', points: 250000 },
  missionFail: { name: 'JUNGLE CROSSING' },
  lock: { n: 2 },
  multiball: { name: 'SUN VAULT MULTIBALL' },
  jackpot: { points: 1000000 },
  superJackpot: { points: 5000000 },
  ballSaved: {},
  kickback: {},
  extraBall: {},
  danger: { n: 2 },
  tilt: {},
  bonus: { label: 'RAMPS 4 X', value: 20000, total: 145000 },
  hiscoreEntry: { initials: 'AB_', pos: 2, score: 4321000 },
  attractTitle: {},
  attractScores: { rank: 1, name: 'MQX', score: 9876543 },
  attractStart: {},
  gameOver: { score: 1234567 },
};

const TIMES = [0, 100, 250, 1000, 5000];
const IDS = Object.keys(SCENES) as DmdSceneId[];

function render(id: DmdSceneId, args: DmdArgs, tMs: number, view = makeView()): Uint8Array {
  const buf = newBuf();
  SCENES[id](buf, args, view, tMs);
  return buf;
}

describe('scenes', () => {
  test('every scene id has a draw function', () => {
    expect(IDS.sort()).toEqual((Object.keys(ARGS) as DmdSceneId[]).sort());
  });

  for (const id of IDS) {
    test(`${id} renders with representative and with empty args`, () => {
      for (const args of [ARGS[id], {}]) {
        for (const t of TIMES) {
          const buf = render(id, args, t);
          expect(allInRange(buf), `${id} @${t}`).toBe(true);
          expect(litCount(buf), `${id} @${t} ${JSON.stringify(args)}`).toBeGreaterThanOrEqual(20);
        }
      }
    });
  }

  test('scenes cope with an attract-mode view and odd arg types', () => {
    const view = makeView({ phase: 'attract', ballNo: 0, score: 0 });
    for (const id of IDS) {
      const buf = render(id, { n: 'x', points: 'abc', secs: -5, pos: 9, lane: 7, text: '' }, 300, view);
      expect(allInRange(buf)).toBe(true);
      expect(litCount(buf), id).toBeGreaterThanOrEqual(20);
    }
  });

  test('scenes are pure functions of their inputs and time', () => {
    for (const id of IDS) expect(dump(render(id, ARGS[id], 777))).toBe(dump(render(id, ARGS[id], 777)));
  });

  test('attractStart blinks at 2 Hz', () => {
    const on = litCount(render('attractStart', {}, 0));
    const off = litCount(render('attractStart', {}, 250));
    expect(on).toBeGreaterThan(off);
    expect(litCount(render('attractStart', {}, 500))).toBe(on);
  });

  test('jackpot wipes in over 300 ms', () => {
    const early = litCount(render('jackpot', ARGS.jackpot, 100));
    const mid = litCount(render('jackpot', ARGS.jackpot, 200));
    const done = render('jackpot', ARGS.jackpot, 300);
    expect(early).toBeLessThan(mid);
    expect(dump(done)).toBe(dump(render('jackpot', ARGS.jackpot, 5000)));
  });

  test('mission icons alternate between two frames at 4 Hz', () => {
    const a = dump(render('missionStart', ARGS.missionStart, 0));
    const b = dump(render('missionStart', ARGS.missionStart, 250));
    expect(a).not.toBe(b);
    expect(dump(render('missionStart', ARGS.missionStart, 500))).toBe(a);
  });

  test('the multiball sun rotates', () => {
    const a = dump(render('multiball', { name: 'MULTIBALL' }, 0));
    const b = dump(render('multiball', { name: 'MULTIBALL' }, 100));
    expect(a).not.toBe(b);
  });

  test('over-long text scrolls at 40 px/s', () => {
    const text = 'THIS MESSAGE IS FAR TOO LONG FOR ONE LINE OF THE DISPLAY';
    const a = render('message', { text }, 0);
    const b = render('message', { text }, 1000);
    expect(dump(a)).not.toBe(dump(b));
    // After one second the text has moved 40 columns left.
    const shifted = newBuf();
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 128 - 40; x++) shifted[y * 128 + x] = a[y * 128 + x + 40] ?? 0;
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 80; x++) expect(b[y * 128 + x], `${x},${y}`).toBe(shifted[y * 128 + x]);
  });

  test('tilt dump', () => {
    expect(dump(render('tilt', {}, 0))).toBe(TILT);
  });
});

const TILT = [
  '################################################################################################################################',
  '#..............................................................................................................................#',
  '#.----------------------------------------------------------------------------------------------------------------------------.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-...........................................#########.######.##........#########...........................................-.#',
  '#.-...........................................#########.######.##........#########...........................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###......##...##...........###..............................................-.#',
  '#.-..............................................###....######.#########....###..............................................-.#',
  '#.-..............................................###....######.#########....###..............................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.-..........................................................................................................................-.#',
  '#.----------------------------------------------------------------------------------------------------------------------------.#',
  '#..............................................................................................................................#',
  '################################################################################################################################',
].join('\n');

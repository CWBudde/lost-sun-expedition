import { describe, expect, test } from 'vitest';
import type { GameEffect } from '../../src/core';
import { EL, type Mode, SW } from '../../src/rules';
import { dmds, lastPlungeLane, physCmds, RulesHarness, sounds } from './harness';

/** Lose the current ball (after the ball save) and let the bonus count finish. */
function loseBall(h: RulesHarness, ball = 1): void {
  h.advance(12_100);
  h.drain(ball);
  h.advance(4_100);
}

test('attract cycles its pages and plays the attract music', () => {
  const h = new RulesHarness();
  const first = h.effects();
  expect(first).toContainEqual({ type: 'music', track: 'attract' });
  expect(dmds(first).map((d) => d.scene)).toEqual(['attractTitle']);
  h.advance(3000 * 7);
  expect(dmds(h.effects()).map((d) => d.scene)).toEqual([
    'attractScores',
    'attractScores',
    'attractScores',
    'attractScores',
    'attractScores',
    'attractStart',
    'attractTitle',
  ]);
  expect(h.view().phase).toBe('attract');
});

test('starting a game serves a ball and ends in ready', () => {
  const h = new RulesHarness();
  h.effects();
  h.tap('start');
  const fx = h.effects();
  const cmds = physCmds(fx);
  expect(cmds).toContainEqual({ type: 'spawnBall', at: 'spawn.plunger' });
  expect(cmds).toContainEqual({ type: 'setKickback', id: EL.kickback, armed: true });
  expect(fx).toContainEqual({ type: 'music', track: 'normal' });
  expect(sounds(fx)).toContain('sfx.trough');
  expect(dmds(fx).some((d) => d.scene === 'plunge')).toBe(true);
  const v = h.view();
  expect(v).toMatchObject({ phase: 'ready', ballNo: 1, score: 0, ballsInPlay: 1, bonusX: 1 });
  // start during a game is ignored
  h.tap('start');
  expect(physCmds(h.effects())).toEqual([]);
});

test('manual plunge charges and releases only with a ball in the shooter lane', () => {
  const h = new RulesHarness();
  h.tap('start');
  h.effects();
  h.press('plunge');
  expect(physCmds(h.effects())).toEqual([]);
  h.release('plunge');
  h.sw(SW.shooter);
  h.press('plunge');
  h.release('plunge');
  expect(physCmds(h.effects())).toEqual([
    { type: 'plungerCharge', on: true },
    { type: 'plungerCharge', on: false },
  ]);
});

describe('skill shot', () => {
  test('flippers move the lane before the plunge; hitting it scores 75,000 and bonus X', () => {
    const h = new RulesHarness({ seed: 3 });
    h.startGame();
    const lane0 = lastPlungeLane(h.effects());
    h.tap('flipR');
    const lane = lastPlungeLane(h.effects());
    expect(lane).toBe((lane0 % 3) + 1);
    h.plunge();
    h.advance(2000);
    expect(h.view().phase).toBe('ready');
    const d = h.delta(() => h.sw(SW.top[lane - 1] ?? SW.top[0]));
    expect(d).toBe(3_000 + 75_000);
    expect(h.view().bonusX).toBe(2);
    const fx = h.effects();
    expect(sounds(fx)).toContain('sting.skill');
    expect(dmds(fx).some((x) => x.scene === 'skillShot' && x.args?.points === 75_000)).toBe(true);
    expect(h.view().phase).toBe('play');
  });

  test('a different first top lane misses, and so does a late one', () => {
    const h = new RulesHarness({ seed: 3 });
    h.startGame();
    const lane = lastPlungeLane(h.effects());
    h.plunge();
    h.advance(500);
    expect(h.delta(() => h.sw(SW.top[lane % 3] ?? SW.top[0]))).toBe(3_000);
    expect(h.delta(() => h.sw(SW.top[lane - 1] ?? SW.top[0]))).toBe(3_000);

    const late = new RulesHarness({ seed: 3 });
    late.startGame();
    late.plunge();
    late.advance(5100);
    expect(late.delta(() => late.sw(SW.top[lane - 1] ?? SW.top[0]))).toBe(3_000);
  });

  test('the second skill shot of a game is worth 100,000', () => {
    const h = new RulesHarness({ seed: 3 });
    h.startGame();
    let lane = lastPlungeLane(h.effects());
    h.plunge();
    h.sw(SW.top[lane - 1] ?? SW.top[0]);
    loseBall(h);
    h.sw(SW.shooter);
    lane = lastPlungeLane(h.effects());
    h.plunge();
    expect(h.delta(() => h.sw(SW.top[lane - 1] ?? SW.top[0]))).toBe(3_000 + 100_000);
  });
});

describe('ball save', () => {
  test.each([
    [9_000, true],
    [11_900, true],
    [12_100, false],
  ])('drain %i ms after the first switch saved: %s', (ms, saved) => {
    const h = new RulesHarness();
    h.startPlaying();
    h.effects();
    h.advance(ms);
    h.drain();
    const fx = h.effects();
    if (saved) {
      expect(physCmds(fx)).toContainEqual({ type: 'spawnBall', at: 'spawn.plunger' });
      expect(dmds(fx).some((d) => d.scene === 'ballSaved')).toBe(true);
      expect(h.view()).toMatchObject({ phase: 'play', ballsInPlay: 1, ballNo: 1 });
      // the saved ball is auto-plunged 400 ms after it reaches the shooter lane
      h.sw(SW.shooter, 2);
      h.advance(390);
      expect(physCmds(h.effects())).toEqual([]);
      h.advance(20);
      expect(physCmds(h.effects())).toEqual([{ type: 'launch', power: 0.9 }]);
    } else {
      expect(sounds(fx)).toContain('sfx.drain');
      expect(h.view()).toMatchObject({ phase: 'bonus', ballsInPlay: 0 });
    }
  });

  test('ball save lamp blinks and the view counts it down', () => {
    const h = new RulesHarness();
    h.startPlaying();
    h.steps(1);
    expect(h.view().lamps.get('lamp.shootagain')?.mode).toBe('blink');
    expect(h.view().ballSaveMs).toBeGreaterThan(9_900);
    h.advance(10_000);
    expect(h.view().ballSaveMs).toBe(0);
    expect(h.view().lamps.get('lamp.shootagain')?.mode).toBe('off');
  });
});

test('three balls then game over and back to attract', () => {
  const h = new RulesHarness();
  h.startPlaying();
  loseBall(h);
  expect(h.view()).toMatchObject({ phase: 'ready', ballNo: 2 });
  h.sw(SW.shooter);
  h.plunge();
  h.hit(SW.slingR);
  loseBall(h);
  expect(h.view()).toMatchObject({ phase: 'ready', ballNo: 3 });
  h.sw(SW.shooter);
  h.plunge();
  h.hit(SW.slingR);
  h.effects();
  loseBall(h);
  expect(h.view().phase).toBe('gameOver');
  const fx = h.effects();
  expect(sounds(fx)).toContain('sting.gameover');
  expect(dmds(fx).some((d) => d.scene === 'gameOver' && d.args?.score === 330)).toBe(true);
  h.advance(5_000);
  expect(h.view().phase).toBe('attract');
  expect(h.effects()).toContainEqual({ type: 'music', track: 'attract' });
});

const extraBallMode: Mode = {
  id: 'mission.jungle',
  canStart: () => false,
  onEnter: () => {},
  onEvent: () => false,
  onTick: () => {},
  onExit: () => {},
  onIdleEvent: (ctx) => {
    ctx.lightExtraBall();
    return false;
  },
};

test('extra ball replays the same ball number', () => {
  const h = new RulesHarness({ modes: [extraBallMode] });
  h.startPlaying();
  h.steps(1);
  expect(h.view().lamps.get('lamp.map.extraball')?.mode).toBe('on');
  h.effects();
  h.sw(SW.saucerMap);
  const fx = h.effects();
  expect(sounds(fx)).toEqual(expect.arrayContaining(['sfx.knocker', 'sting.extraball']));
  expect(h.view().extraBalls).toBe(1);
  h.advance(12_100);
  expect(h.view().lamps.get('lamp.shootagain')?.mode).toBe('on');
  // once per game: the idle hook keeps asking but the lamp stays unlit
  expect(h.view().lamps.get('lamp.map.extraball')?.mode).toBe('off');
  h.hit(SW.slingL);
  h.steps(1);
  expect(h.view().lamps.get('lamp.map.extraball')?.mode).toBe('off');
  h.drain();
  h.advance(4_100);
  expect(h.view()).toMatchObject({ phase: 'ready', ballNo: 1, extraBalls: 0 });
  loseBallAfterServe(h);
  expect(h.view()).toMatchObject({ phase: 'ready', ballNo: 2 });
});

function loseBallAfterServe(h: RulesHarness): void {
  h.sw(SW.shooter);
  h.plunge();
  h.hit(SW.slingL);
  loseBall(h);
}

describe('bonus', () => {
  function scriptedBall(h: RulesHarness): void {
    h.startPlaying();
    h.sw(SW.rampMade);
    h.advance(7_000);
    h.sw(SW.rampMade);
    h.advance(7_000);
    h.sw(SW.orbitL);
    h.sw(SW.standups[0]);
    h.sw(SW.standups[1]);
    h.sw(SW.drops[0]);
    for (const id of SW.top) h.sw(id);
    expect(h.view().bonusX).toBe(2);
    h.advance(12_100);
  }
  const expected = (2 * 5_000 + 3_000 + 3 * 1_000) * 2;

  test('counts ramps, orbits and targets times bonus X within 4 s', () => {
    const h = new RulesHarness();
    scriptedBall(h);
    h.effects();
    h.drain();
    const before = h.view().score;
    h.advance(3_990);
    expect(h.view().phase).toBe('bonus');
    h.advance(20);
    expect(h.view().score - before).toBe(expected);
    expect(h.view()).toMatchObject({ phase: 'ready', ballNo: 2, bonusX: 1 });
    const fx = h.effects();
    const lines = dmds(fx).filter((d) => d.scene === 'bonus');
    expect(lines.map((d) => d.args?.label)).toEqual([
      '2 RAMPS',
      '1 ORBITS',
      '3 TARGETS',
      '0 MISSIONS',
      'BONUS X',
    ]);
    expect(lines.reduce((t, d) => t + d.ms, 0)).toBeLessThanOrEqual(4_000);
    expect(lines.at(-1)?.args?.total).toBe(expected);
    expect(sounds(fx).filter((c) => c === 'sfx.bonus.tick')).toHaveLength(5);
  });

  test('a flipper press skips the count', () => {
    const h = new RulesHarness();
    scriptedBall(h);
    h.drain();
    h.advance(500);
    const before = h.view().score;
    h.press('flipL');
    expect(h.view().score - before).toBe(expected);
    expect(h.view().phase).toBe('ready');
    // no flipper command during the bonus (no ball in play), but the release is still forwarded
    h.release('flipL');
    expect(physCmds(h.effects()).filter((c) => c.type === 'flipper')).toEqual([
      { type: 'flipper', id: EL.flipperL, on: false },
    ]);
  });
});

test('high-score entry produces a hiscore effect with three initials', () => {
  const low = [10, 20, 30, 40, 50].map((score) => ({ name: 'LOW', score }));
  const h = new RulesHarness({ highScores: low });
  h.startPlaying();
  loseBall(h);
  loseBallAfterServe(h);
  loseBallAfterServe(h);
  expect(h.view().phase).toBe('hiscore');
  expect(sounds(h.effects())).toContain('sting.hiscore');
  h.tap('flipR');
  h.tap('flipR'); // C
  h.tap('plunge');
  h.tap('flipL'); // Z
  h.tap('plunge');
  h.tap('plunge'); // A
  const fx = h.effects();
  const entry = dmds(fx).filter((d) => d.scene === 'hiscoreEntry');
  expect(entry.map((d) => d.args?.initials)).toEqual(['B__', 'C__', 'CA_', 'CZ_', 'CZA']);
  expect(fx).toContainEqual({ type: 'hiscore', name: 'CZA', score: 330 });
  expect(h.view().phase).toBe('gameOver');
  h.advance(5_000);
  h.effects();
  h.advance(3_000);
  expect(dmds(h.effects())).toContainEqual(
    expect.objectContaining({ scene: 'attractScores', args: { rank: 1, name: 'CZA', score: 330 } }),
  );
});

test('determinism: the same scripted input gives identical effects', () => {
  const run = (): GameEffect[] => {
    const h = new RulesHarness({ seed: 42 });
    h.startPlaying();
    for (let i = 0; i < 20; i++) {
      h.sw(SW.bumpers[i % 3] ?? SW.bumpers[0]);
      h.tap(i % 2 ? 'flipL' : 'flipR');
      h.spin(3);
      h.advance(250);
    }
    h.sw(SW.rampMade);
    h.tap('nudgeL');
    loseBall(h);
    return h.effects();
  };
  const a = run();
  expect(a.length).toBeGreaterThan(50);
  expect(run()).toEqual(a);
});

import { describe, expect, test } from 'vitest';
import type { SwitchId } from '../../src/core';
import { EL, SW } from '../../src/rules';
import { dmds, lampEffects, physCmds, RulesHarness, sounds } from './harness';

function playing(): RulesHarness {
  const h = new RulesHarness({ seed: 7 });
  h.startPlaying();
  h.effects();
  return h;
}

describe('scoring table', () => {
  const rows: [string, (h: RulesHarness) => void, number][] = [
    ['left slingshot', (h) => h.sw(SW.slingL), 110],
    ['right slingshot', (h) => h.sw(SW.slingR), 110],
    ...SW.bumpers.map((id): [string, (h: RulesHarness) => void, number] => [id, (h) => h.sw(id), 1_000]),
    ['spinner, per spin', (h) => h.spin(), 500],
    ['left inlane', (h) => h.sw(SW.inlaneL), 2_000],
    ['right inlane', (h) => h.sw(SW.inlaneR), 2_000],
    ['left outlane', (h) => h.sw(SW.outlaneL), 10_000],
    ['right outlane', (h) => h.sw(SW.outlaneR), 10_000],
    ...SW.top.map((id): [string, (h: RulesHarness) => void, number] => [id, (h) => h.sw(id), 3_000]),
    ...SW.standups.map((id): [string, (h: RulesHarness) => void, number] => [id, (h) => h.sw(id), 5_000]),
    ...SW.drops.map((id): [string, (h: RulesHarness) => void, number] => [id, (h) => h.sw(id), 7_500]),
    ['left orbit', (h) => h.sw(SW.orbitL), 15_000],
    ['right orbit', (h) => h.sw(SW.orbitR), 15_000],
    ['ramp entrance', (h) => h.sw(SW.rampEnter), 0],
    ['ramp made', (h) => h.sw(SW.rampMade), 20_000],
    ['Map Room saucer', (h) => h.sw(SW.saucerMap), 10_000],
    ['Vault saucer', (h) => h.sw(SW.saucerVault), 10_000],
    [
      'S-U-N complete',
      (h) => {
        for (const id of SW.top) h.sw(id);
      },
      3 * 3_000 + 25_000,
    ],
    [
      'DIG complete',
      (h) => {
        for (const id of SW.standups) h.sw(id);
      },
      3 * 5_000 + 30_000,
    ],
    [
      'Sun Gate bank complete',
      (h) => {
        for (const id of SW.drops) h.sw(id);
      },
      3 * 7_500 + 40_000,
    ],
    [
      'combo ramp then orbit',
      (h) => {
        h.sw(SW.rampMade);
        h.advance(2000);
        h.sw(SW.orbitR);
      },
      20_000 + 15_000 + 5_000,
    ],
  ];

  test.each(rows)('%s scores %i', (_name, act, points) => {
    const h = playing();
    expect(h.delta(() => act(h))).toBe(points);
  });

  test('scores only on switch close', () => {
    const h = playing();
    h.sw(SW.slingL);
    expect(h.delta(() => h.swOpen(SW.slingL))).toBe(0);
  });

  test('every scoring switch emits its sound with a stereo position', () => {
    const h = playing();
    h.sw(SW.bumpers[1]);
    const snd = h.effects().find((e) => e.type === 'sound');
    expect(snd).toEqual({ type: 'sound', cue: 'sfx.bumper', x: 382 });
  });
});

test('bumpers level up every 30 hits up to 3,000', () => {
  const h = playing();
  const values: number[] = [];
  for (let i = 0; i < 150; i++) values.push(h.delta(() => h.sw(SW.bumpers[i % 3] as SwitchId)));
  expect(values[29]).toBe(1_000);
  expect(values[30]).toBe(1_500);
  expect(values[60]).toBe(2_000);
  expect(values[90]).toBe(2_500);
  expect(values[120]).toBe(3_000);
  expect(values[149]).toBe(3_000);
});

test('spinner scores 2,500 for 20 s after the left inlane', () => {
  const h = playing();
  expect(h.delta(() => h.spin())).toBe(500);
  h.sw(SW.inlaneL);
  h.advance(19_900);
  expect(h.delta(() => h.spin())).toBe(2_500);
  h.advance(200);
  expect(h.delta(() => h.spin())).toBe(500);
});

test('combo chain adds 5,000 per step and caps at 30,000', () => {
  const h = playing();
  const deltas: number[] = [];
  for (let i = 0; i < 8; i++) {
    deltas.push(h.delta(() => h.sw(SW.rampMade)));
    h.advance(5000);
  }
  expect(deltas).toEqual([20_000, 25_000, 30_000, 35_000, 40_000, 45_000, 50_000, 50_000]);
  h.advance(2000);
  expect(h.delta(() => h.sw(SW.rampMade))).toBe(20_000);
});

test('an orbit counts once when the other orbit switch closed within 3 s', () => {
  const h = playing();
  expect(h.delta(() => h.sw(SW.orbitL))).toBe(15_000);
  h.advance(1000);
  expect(h.delta(() => h.sw(SW.orbitR))).toBe(0);
  h.advance(3100);
  // 4.1 s after the right switch: counts, and is a combo (within 6 s of the left orbit shot).
  expect(h.delta(() => h.sw(SW.orbitL))).toBe(15_000 + 5_000);
});

describe('top lanes', () => {
  test('light, rotate with flipper presses and complete S-U-N', () => {
    const h = playing();
    h.sw(SW.top[0]);
    h.steps(1);
    expect(h.view().lamps.get('lamp.top.1')?.mode).toBe('on');
    h.press('flipR');
    h.steps(1);
    expect(h.view().lamps.get('lamp.top.1')?.mode).toBe('off');
    expect(h.view().lamps.get('lamp.top.2')?.mode).toBe('on');
    h.press('flipL');
    h.press('flipL');
    h.steps(1);
    expect(h.view().lamps.get('lamp.top.3')?.mode).toBe('on');
    h.sw(SW.top[0]);
    const d = h.delta(() => h.sw(SW.top[1]));
    expect(d).toBe(3_000 + 25_000);
    expect(h.view().bonusX).toBe(2);
    h.steps(1);
    expect(SW.top.map((_, i) => h.view().lamps.get(`lamp.top.${i + 1}`)?.mode)).toEqual([
      'off',
      'off',
      'off',
    ]);
  });

  test('bonus X caps at 6', () => {
    const h = playing();
    for (let n = 0; n < 7; n++) for (const id of SW.top) h.sw(id);
    expect(h.view().bonusX).toBe(6);
    h.steps(1);
    expect(h.view().lamps.get('lamp.bonusx.6')?.mode).toBe('on');
  });
});

test('DIG lights the Map Room and resets the letters', () => {
  const h = playing();
  h.sw(SW.standups[0]);
  h.sw(SW.standups[1]);
  h.steps(1);
  expect(h.view().lamps.get('lamp.dig.i')?.mode).toBe('on');
  h.sw(SW.standups[2]);
  h.steps(1);
  const lamps = h.view().lamps;
  expect(lamps.get('lamp.map.ready')?.mode).toBe('blink');
  expect(lamps.get('lamp.dig.d')?.mode).toBe('off');
  expect(dmds(h.effects()).some((d) => d.args?.text === 'MAP ROOM OPEN')).toBe(true);
});

test('saucers eject after 0.5 s', () => {
  const h = playing();
  h.capture(EL.saucerVault);
  h.sw(SW.saucerVault);
  h.advance(490);
  expect(physCmds(h.effects()).filter((c) => c.type === 'kick')).toEqual([]);
  h.advance(20);
  const fx = h.effects();
  expect(physCmds(fx)).toContainEqual({ type: 'kick', device: EL.saucerVault });
  expect(sounds(fx)).toContain('sfx.saucer.kick');
});

test('completed bank lights the lock and resets after 1 s without a multiball mode', () => {
  const h = playing();
  for (const id of SW.drops) h.sw(id);
  h.steps(1);
  expect(h.view().lamps.get('lamp.vault')?.mode).toBe('blink');
  expect(lampEffects(h.effects()).some((l) => l.id === 'lamp.drop.3' && l.mode === 'on')).toBe(true);
  h.advance(1000);
  const ups = physCmds(h.effects()).filter((c) => c.type === 'setDropTarget' && c.up);
  expect(ups).toHaveLength(3);
});

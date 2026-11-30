import { describe, expect, test } from 'vitest';
import type { InputSource } from '../../src/core/types';
import { combineInputs } from '../../src/input/combined';
import { createGamepadInput, type GamepadLike } from '../../src/input/gamepad';
import { down, up } from './helpers';

function pad(pressed: Record<number, number> = {}, axes: number[] = [0, 0, 0, 0]): GamepadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = pressed[i] ?? 0;
    return { pressed: value > 0, value };
  });
  return { buttons, axes, connected: true };
}

describe('gamepad', () => {
  test('digital buttons press once and release', () => {
    let pads: (GamepadLike | null)[] = [pad({ 14: 1 })];
    const src = createGamepadInput(() => pads);
    expect(src.poll()).toEqual([down('flipL')]);
    expect(src.poll()).toEqual([]);
    pads = [pad()];
    expect(src.poll()).toEqual([up('flipL')]);
  });

  test('triggers need a value above 0.3', () => {
    let pads = [pad({ 7: 0.2 })];
    const src = createGamepadInput(() => pads);
    expect(src.poll()).toEqual([]);
    pads = [pad({ 7: 0.5 })];
    expect(src.poll()).toEqual([down('flipR')]);
    pads = [pad({ 7: 0.5, 15: 1 })];
    expect(src.poll()).toEqual([]);
    pads = [pad({ 15: 1 })];
    expect(src.poll()).toEqual([]);
    pads = [pad()];
    expect(src.poll()).toEqual([up('flipR')]);
  });

  test('button 0 drives plunge and start', () => {
    const src = createGamepadInput(() => [pad({ 0: 1 })]);
    expect(src.poll()).toEqual([down('plunge'), down('start')]);
  });

  test('right stick down past 0.6 plunges', () => {
    let pads = [pad({}, [0, 0, 0, 0.5])];
    const src = createGamepadInput(() => pads);
    expect(src.poll()).toEqual([]);
    pads = [pad({}, [0, 0, 0, 0.9])];
    expect(src.poll()).toEqual([down('plunge')]);
    pads = [pad({}, [0, 0, 0, -0.9])];
    expect(src.poll()).toEqual([up('plunge')]);
  });

  test('remaining buttons map as listed', () => {
    const src = createGamepadInput(() => [pad({ 1: 1, 2: 1, 3: 1, 8: 1 })]);
    expect(src.poll()).toEqual([down('nudgeR'), down('nudgeL'), down('nudgeUp'), down('pause')]);
  });

  test('disconnect releases what the pad held', () => {
    const p = pad({ 4: 1, 9: 1 });
    let pads: (GamepadLike | null)[] = [p];
    const src = createGamepadInput(() => pads);
    expect(src.poll()).toEqual([down('flipL'), down('start')]);
    pads = [{ ...p, connected: false }];
    expect(src.poll()).toEqual([up('flipL'), up('start')]);
    pads = [pad({ 4: 1 })];
    src.poll();
    pads = [null];
    expect(src.poll()).toEqual([up('flipL')]);
  });

  test('two pads holding the same action release only when both let go', () => {
    let pads = [pad({ 5: 1 }), pad({ 5: 1 })];
    const src = createGamepadInput(() => pads);
    expect(src.poll()).toEqual([down('flipR')]);
    pads = [pad(), pad({ 5: 1 })];
    expect(src.poll()).toEqual([]);
    pads = [pad(), pad()];
    expect(src.poll()).toEqual([up('flipR')]);
  });

  test('absent or throwing API yields nothing', () => {
    expect(createGamepadInput(() => []).poll()).toEqual([]);
    const src = createGamepadInput(() => {
      throw new Error('blocked');
    });
    expect(src.poll()).toEqual([]);
  });

  test('dispose releases and stops reading pads', () => {
    let reads = 0;
    const src = createGamepadInput(() => {
      reads++;
      return [pad({ 8: 1 })];
    });
    src.poll();
    src.dispose();
    expect(src.poll()).toEqual([up('pause')]);
    expect(reads).toBe(1);
  });
});

describe('combineInputs', () => {
  function fake(events: ReturnType<InputSource['poll']>) {
    const s = { disposed: 0, poll: () => events, dispose: () => void s.disposed++ };
    return s;
  }

  test('concatenates polls in order', () => {
    const a = fake([down('flipL')]);
    const b = fake([down('flipL'), up('pause')]);
    expect(combineInputs(a, b).poll()).toEqual([down('flipL'), down('flipL'), up('pause')]);
  });

  test('dispose fans out to every source', () => {
    const a = fake([]);
    const b = fake([]);
    combineInputs(a, b).dispose();
    expect([a.disposed, b.disposed]).toEqual([1, 1]);
  });
});

import { describe, expect, test } from 'vitest';
import { createTouchInput } from '../../src/input/touch';
import { down, pointer, up } from './helpers';

const size = () => ({ width: 400, height: 800 });

function setup() {
  const t = new EventTarget();
  let ms = 1000;
  const clock = {
    advance: (d: number) => {
      ms += d;
    },
  };
  const src = createTouchInput(t, size, () => ms);
  return { t, src, clock };
}

describe('touch', () => {
  test('left half holds flipL and start until the pointer goes up', () => {
    const { t, src } = setup();
    const e = pointer('pointerdown', 1, 50, 600);
    t.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(src.poll()).toEqual([down('flipL'), down('start')]);
    t.dispatchEvent(pointer('pointerup', 1, 50, 600));
    expect(src.poll()).toEqual([up('flipL'), up('start')]);
  });

  test('right half holds flipR, plunge and start', () => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 300, 600));
    expect(src.poll()).toEqual([down('flipR'), down('plunge'), down('start')]);
    t.dispatchEvent(pointer('pointerup', 1, 300, 600));
    expect(src.poll()).toEqual([up('flipR'), up('plunge'), up('start')]);
  });

  test('two simultaneous pointers are tracked separately', () => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 50, 600));
    t.dispatchEvent(pointer('pointerdown', 2, 350, 600));
    expect(src.poll()).toEqual([down('flipL'), down('start'), down('flipR'), down('plunge')]);
    t.dispatchEvent(pointer('pointerup', 1, 50, 600));
    expect(src.poll()).toEqual([up('flipL')]);
    t.dispatchEvent(pointer('pointerup', 2, 350, 600));
    expect(src.poll()).toEqual([up('flipR'), up('plunge'), up('start')]);
  });

  test.each(['pointercancel', 'pointerleave'])('%s releases the pointer', (type) => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 7, 50, 600, 'pen'));
    src.poll();
    t.dispatchEvent(pointer(type, 7, 50, 600, 'pen'));
    expect(src.poll()).toEqual([up('flipL'), up('start')]);
  });

  test('a quick upward swipe nudges once', () => {
    const { t, src, clock } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 50, 600));
    src.poll();
    clock.advance(100);
    t.dispatchEvent(pointer('pointermove', 1, 50, 560));
    expect(src.poll()).toEqual([]);
    t.dispatchEvent(pointer('pointermove', 1, 50, 530));
    t.dispatchEvent(pointer('pointermove', 1, 50, 400));
    expect(src.poll()).toEqual([down('nudgeUp'), up('nudgeUp')]);
    t.dispatchEvent(pointer('pointermove', 1, 50, 300));
    expect(src.poll()).toEqual([]);
  });

  test('a slow upward drag does not nudge', () => {
    const { t, src, clock } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 50, 600));
    src.poll();
    clock.advance(300);
    t.dispatchEvent(pointer('pointermove', 1, 50, 400));
    expect(src.poll()).toEqual([]);
  });

  test('pause corner emits only pause press and release', () => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 380, 50));
    expect(src.poll()).toEqual([down('pause'), up('pause')]);
    t.dispatchEvent(pointer('pointerup', 1, 380, 50));
    expect(src.poll()).toEqual([]);
  });

  test('mouse is accepted, unknown pointer types are ignored', () => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 50, 600, 'mouse'));
    t.dispatchEvent(pointer('pointerdown', 2, 350, 600, 'gaze'));
    expect(src.poll()).toEqual([down('flipL'), down('start')]);
  });

  test('blur releases all pointers', () => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 50, 600));
    src.poll();
    t.dispatchEvent(new Event('blur'));
    expect(src.poll()).toEqual([up('flipL'), up('start')]);
  });

  test('dispose releases and removes listeners', () => {
    const { t, src } = setup();
    t.dispatchEvent(pointer('pointerdown', 1, 50, 600));
    src.poll();
    src.dispose();
    expect(src.poll()).toEqual([up('flipL'), up('start')]);
    t.dispatchEvent(pointer('pointerdown', 2, 350, 600));
    expect(src.poll()).toEqual([]);
  });
});

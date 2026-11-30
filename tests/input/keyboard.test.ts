import { describe, expect, test } from 'vitest';
import { ActionState } from '../../src/input/actions';
import { createKeyboardInput } from '../../src/input/keyboard';
import { down, key, up } from './helpers';

describe('ActionState', () => {
  test('counts controls per action', () => {
    const s = new ActionState();
    s.press('flipL', 'a');
    s.press('flipL', 'a');
    s.press('flipL', 'b');
    s.release('flipL', 'a');
    expect(s.drain()).toEqual([down('flipL')]);
    s.release('flipL', 'b');
    s.release('flipL', 'b');
    expect(s.drain()).toEqual([up('flipL')]);
    expect(s.drain()).toEqual([]);
  });

  test('releaseAll releases only held actions', () => {
    const s = new ActionState();
    s.press('flipL', 'a');
    s.press('start', 'a');
    s.release('start', 'a');
    s.drain();
    s.releaseAll();
    expect(s.drain()).toEqual([up('flipL')]);
    expect(s.isHeld('flipL')).toBe(false);
  });
});

describe('keyboard', () => {
  test('one press and one release per hold, ignoring key repeat', () => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    t.dispatchEvent(key('keydown', 'ShiftLeft'));
    t.dispatchEvent(key('keydown', 'ShiftLeft', true));
    t.dispatchEvent(key('keydown', 'ShiftLeft', true));
    expect(kb.poll()).toEqual([down('flipL')]);
    t.dispatchEvent(key('keydown', 'ShiftLeft', true));
    expect(kb.poll()).toEqual([]);
    t.dispatchEvent(key('keyup', 'ShiftLeft'));
    expect(kb.poll()).toEqual([up('flipL')]);
  });

  test('two keys for one action release only when both are up', () => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    t.dispatchEvent(key('keydown', 'ShiftRight'));
    t.dispatchEvent(key('keydown', 'ArrowRight'));
    t.dispatchEvent(key('keyup', 'ShiftRight'));
    expect(kb.poll()).toEqual([down('flipR')]);
    t.dispatchEvent(key('keyup', 'ArrowRight'));
    expect(kb.poll()).toEqual([up('flipR')]);
  });

  test('Enter emits plunge and start', () => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    t.dispatchEvent(key('keydown', 'Enter'));
    expect(kb.poll()).toEqual([down('plunge'), down('start')]);
    t.dispatchEvent(key('keyup', 'Enter'));
    expect(kb.poll()).toEqual([up('plunge'), up('start')]);
  });

  test('prevents default only for mapped codes, including repeats', () => {
    const t = new EventTarget();
    createKeyboardInput(t);
    const space = key('keydown', 'Space', true);
    const tab = key('keydown', 'Tab');
    t.dispatchEvent(space);
    t.dispatchEvent(tab);
    expect(space.defaultPrevented).toBe(true);
    expect(tab.defaultPrevented).toBe(false);
  });

  test('unmapped keys and a keyup without keydown produce nothing', () => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    t.dispatchEvent(key('keydown', 'KeyQ'));
    t.dispatchEvent(key('keyup', 'KeyZ'));
    expect(kb.poll()).toEqual([]);
  });

  test.each(['blur', 'visibilitychange'])('%s releases everything', (type) => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    t.dispatchEvent(key('keydown', 'KeyA'));
    t.dispatchEvent(key('keydown', 'KeyL'));
    kb.poll();
    t.dispatchEvent(new Event(type));
    expect(kb.poll()).toEqual([up('flipL'), up('flipR')]);
    t.dispatchEvent(key('keyup', 'KeyA'));
    expect(kb.poll()).toEqual([]);
  });

  test('dispose releases held actions and removes listeners', () => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    t.dispatchEvent(key('keydown', 'Space'));
    kb.poll();
    kb.dispose();
    expect(kb.poll()).toEqual([up('plunge')]);
    const e = key('keydown', 'KeyP');
    t.dispatchEvent(e);
    t.dispatchEvent(new Event('blur'));
    expect(kb.poll()).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
  });

  test('all listed actions are reachable', () => {
    const t = new EventTarget();
    const kb = createKeyboardInput(t);
    for (const code of ['KeyX', 'Period', 'ArrowUp', 'Escape', 'Digit1'])
      t.dispatchEvent(key('keydown', code));
    expect(kb.poll()).toEqual([
      down('nudgeL'),
      down('nudgeR'),
      down('nudgeUp'),
      down('pause'),
      down('start'),
    ]);
  });
});

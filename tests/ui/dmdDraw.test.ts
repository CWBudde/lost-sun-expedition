import { describe, expect, test } from 'vitest';
import { DMD_H, DMD_W } from '../../src/core/types';
import {
  circle,
  clear,
  drawSprite,
  drawTextCentered,
  fillCircle,
  fillRect,
  formatScore,
  hline,
  line,
  rect,
  setDot,
  vline,
} from '../../src/ui/dmdDraw';
import { FONT_SMALL } from '../../src/ui/dmdFont';
import { ICON_SIZE, MISSION_ICONS } from '../../src/ui/dmdIcons';
import { allInRange, at, litCount, newBuf } from './dmdHelpers';

describe('draw primitives', () => {
  test('setDot clips and clamps', () => {
    const buf = newBuf();
    setDot(buf, -1, 0, 3);
    setDot(buf, DMD_W, 0, 3);
    setDot(buf, 0, DMD_H, 3);
    expect(litCount(buf)).toBe(0);
    setDot(buf, 5, 6, 7);
    expect(at(buf, 5, 6)).toBe(3);
    clear(buf);
    expect(litCount(buf)).toBe(0);
  });

  test('fillRect sets exactly its dots', () => {
    const buf = newBuf();
    fillRect(buf, 10, 5, 4, 3, 2);
    expect(litCount(buf)).toBe(12);
    expect(at(buf, 10, 5)).toBe(2);
    expect(at(buf, 13, 7)).toBe(2);
    expect(at(buf, 14, 7)).toBe(0);
    expect(at(buf, 13, 8)).toBe(0);
    expect(at(buf, 9, 5)).toBe(0);
  });

  test('hline and vline clip at the edges', () => {
    const buf = newBuf();
    hline(buf, -5, 0, 10, 3);
    expect(litCount(buf)).toBe(5);
    expect(at(buf, 4, 0)).toBe(3);
    hline(buf, 120, 31, 50, 1);
    expect(at(buf, 127, 31)).toBe(1);
    expect(litCount(buf)).toBe(13);
    hline(buf, 0, 40, 10, 3);
    vline(buf, 3, 28, 10, 2);
    expect(litCount(buf)).toBe(13 + 4);
    expect(at(buf, 3, 31)).toBe(2);
  });

  test('rect outlines', () => {
    const buf = newBuf();
    rect(buf, 0, 0, 5, 4, 3);
    expect(litCount(buf)).toBe(14);
    expect(at(buf, 2, 2)).toBe(0);
  });

  test('circle, fillCircle and line', () => {
    const buf = newBuf();
    circle(buf, 64, 16, 5, 3);
    expect(at(buf, 69, 16)).toBe(3);
    expect(at(buf, 64, 11)).toBe(3);
    expect(at(buf, 64, 16)).toBe(0);
    clear(buf);
    fillCircle(buf, 64, 16, 3, 2);
    expect(at(buf, 64, 16)).toBe(2);
    expect(at(buf, 67, 16)).toBe(2);
    expect(at(buf, 68, 16)).toBe(0);
    clear(buf);
    line(buf, 0, 0, 7, 7, 3);
    expect(litCount(buf)).toBe(8);
    expect(at(buf, 7, 7)).toBe(3);
    line(buf, -10, 5, 200, 5, 1);
    expect(allInRange(buf)).toBe(true);
  });

  test('drawTextCentered centres on the column', () => {
    const buf = newBuf();
    drawTextCentered(buf, FONT_SMALL, 'HH', 64, 0, 3);
    // "HH" is 11 wide: columns 59..69.
    expect(at(buf, 59, 0)).toBe(3);
    expect(at(buf, 69, 0)).toBe(3);
    expect(at(buf, 58, 0)).toBe(0);
    expect(at(buf, 70, 0)).toBe(0);
  });

  test('drawSprite treats . as transparent', () => {
    const buf = newBuf();
    fillRect(buf, 0, 0, 3, 2, 1);
    drawSprite(buf, ['.3.', '2.0'], 0, 0);
    expect([at(buf, 0, 0), at(buf, 1, 0), at(buf, 2, 0)]).toEqual([1, 3, 1]);
    expect([at(buf, 0, 1), at(buf, 1, 1), at(buf, 2, 1)]).toEqual([2, 1, 0]);
    expect(() => drawSprite(buf, ['333'], 126, 31)).not.toThrow();
  });

  test('mission icons are 24 x 24 with frame parts inside the icon', () => {
    expect(MISSION_ICONS).toHaveLength(4);
    for (const icon of MISSION_ICONS) {
      expect(icon.base).toHaveLength(ICON_SIZE);
      for (const r of icon.base) expect(r).toMatch(/^[.0-3]{24}$/);
      for (const frame of icon.frames) {
        for (const o of frame) {
          expect(o.y + o.rows.length).toBeLessThanOrEqual(ICON_SIZE);
          for (const r of o.rows) {
            expect(r).toMatch(/^[.0-3]+$/);
            expect(o.x + r.length).toBeLessThanOrEqual(ICON_SIZE);
          }
        }
      }
    }
  });

  test('formatScore inserts thousands separators', () => {
    expect(formatScore(1234567)).toBe('1,234,567');
    expect(formatScore(0)).toBe('0');
    expect(formatScore(999)).toBe('999');
    expect(formatScore(1000)).toBe('1,000');
    expect(formatScore(100000)).toBe('100,000');
    expect(formatScore(-2500)).toBe('-2,500');
    expect(formatScore(12.9)).toBe('12');
    expect(formatScore(Number.NaN)).toBe('0');
  });
});

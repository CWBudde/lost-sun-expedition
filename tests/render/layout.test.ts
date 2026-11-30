import { describe, expect, test } from 'vitest';
import { BACKGLASS_ASPECT, LOGO_ASPECT, machineLayout, SKY_BAND } from '../../src/render/layout';
import { expedition } from '../../src/table/tables/expedition';
import { testbench } from '../../src/table/tables/testbench';

describe.each([
  ['testbench', testbench],
  ['expedition', expedition],
])('machine layout for %s', (_name, def) => {
  const l = machineLayout(def.width, def.height, def.inclineDeg);
  const g = l.backglass;
  const d = l.display;
  const lg = l.logo;

  test('backglass keeps the aspect of its art', () => {
    expect(g.w / g.h).toBeCloseTo(BACKGLASS_ASPECT, 6);
  });

  test('display sits below the backglass and both fit inside the backbox', () => {
    expect(d.cy + d.h / 2).toBeLessThan(g.cy - g.h / 2);
    expect(d.cy - d.h / 2).toBeGreaterThan(l.backboxBottom);
    expect(g.cy + g.h / 2).toBeLessThan(l.backboxBottom + l.backboxH);
    expect(g.w).toBeLessThanOrEqual(l.backboxW);
  });

  test('logo keeps its aspect, is centred and stays in the sky band in front of the glass', () => {
    expect(lg.w / lg.h).toBeCloseTo(LOGO_ASPECT, 6);
    expect(lg.cx).toBeCloseTo(g.cx, 6);
    const glassTop = g.cy + g.h / 2;
    expect(lg.cy + lg.h / 2).toBeLessThan(glassTop);
    expect(lg.cy - lg.h / 2).toBeGreaterThanOrEqual(glassTop - SKY_BAND * g.h);
    expect(lg.cz).toBeGreaterThan(g.cz);
  });
});

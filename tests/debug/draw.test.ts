import { describe, expect, test } from 'vitest';
import type { PhysEvent } from '../../src/core/events';
import type { WorldSnapshot } from '../../src/core/types';
import { DEG } from '../../src/core/units';
import { drawLive, LiveState } from '../../src/debug/drawLive';
import { drawTable } from '../../src/debug/drawTable';
import { fitView } from '../../src/debug/view';
import type { TableDef } from '../../src/table/schema';
import { testbench } from '../../src/table/tables/testbench';

interface Recorder {
  ctx: CanvasRenderingContext2D;
  calls: Map<string, number>;
  props: Map<string | symbol, unknown>;
  count(name: string): number;
}

/** Fake 2D context: every method is a counting no-op, property writes are stored. */
function recorder(): Recorder {
  const calls = new Map<string, number>();
  const props = new Map<string | symbol, unknown>();
  const fns = new Map<string, () => void>();
  const target = {};
  const proxy = new Proxy(target, {
    get(_t, key) {
      if (props.has(key)) return props.get(key);
      if (typeof key !== 'string') return undefined;
      let fn = fns.get(key);
      if (!fn) {
        fn = () => {
          calls.set(key, (calls.get(key) ?? 0) + 1);
        };
        fns.set(key, fn);
      }
      return fn;
    },
    set(_t, key, value) {
      props.set(key, value);
      return true;
    },
  });
  return {
    ctx: proxy as CanvasRenderingContext2D,
    calls,
    props,
    count: (name) => calls.get(name) ?? 0,
  };
}

const view = fitView(testbench.width, testbench.height, 500, 800);

function pathCalls(r: Recorder): number {
  return r.count('beginPath') + r.count('stroke') + r.count('fill');
}

describe('drawTable', () => {
  test('draws testbench without throwing, with arcs for round things and lineTo per wall segment', () => {
    const r = recorder();
    drawTable(r.ctx, testbench, view, { layerFilter: null, showIds: false });
    const round = testbench.elements.filter(
      (e) => e.kind === 'post' || e.kind === 'bumper' || e.kind === 'rollover' || e.kind === 'saucer',
    ).length;
    expect(round).toBeGreaterThan(0);
    expect(r.count('arc')).toBeGreaterThanOrEqual(round);
    let segments = 0;
    for (const e of testbench.elements) {
      if (e.kind === 'wall') segments += e.pts.length - 1 + (e.closed ? 1 : 0);
    }
    expect(r.count('lineTo')).toBeGreaterThanOrEqual(segments);
  });

  test('showIds adds fillText calls', () => {
    const plain = recorder();
    drawTable(plain.ctx, testbench, view, { layerFilter: null, showIds: false });
    const ids = recorder();
    drawTable(ids.ctx, testbench, view, { layerFilter: null, showIds: true });
    expect(ids.count('fillText')).toBeGreaterThan(plain.count('fillText'));
  });

  test('layer filter drops other layers', () => {
    const all = recorder();
    drawTable(all.ctx, testbench, view, { layerFilter: null, showIds: false });
    const l1 = recorder();
    drawTable(l1.ctx, testbench, view, { layerFilter: 1, showIds: false });
    expect(pathCalls(l1)).toBeLessThan(pathCalls(all));
  });

  test('every element kind draws without throwing', () => {
    const def: TableDef = {
      ...testbench,
      elements: [
        ...testbench.elements,
        {
          id: 'el.ramp',
          kind: 'rampSurface',
          layer: 1,
          path: [
            [50, 300],
            [100, 400],
            [150, 450],
          ],
          heights: [0, 30, 50],
          halfWidth: 20,
        },
        {
          id: 'el.rail',
          kind: 'wireRail',
          layer: 1,
          path: [
            [150, 450],
            [250, 500],
          ],
          heights: [50, 40],
          captureRadius: 20,
          exitLayer: 0,
        },
        { id: 'el.portal', kind: 'portal', a: [40, 300], b: [60, 300], from: 0, to: 1 },
        {
          id: 'el.rampwall',
          kind: 'wall',
          layer: 1,
          material: 'plastic',
          pts: [
            [30, 300],
            [80, 400],
          ],
        },
        {
          id: 'el.insert.star',
          kind: 'insert',
          center: [100, 100],
          shape: 'star',
          size: [20, 20],
          color: '#fff',
          lamp: 'lamp.s',
        },
        {
          id: 'el.insert.rect',
          kind: 'insert',
          center: [120, 100],
          shape: 'rect',
          size: [10, 20],
          rotDeg: 30,
          color: '#fff',
          lamp: 'lamp.r',
        },
        {
          id: 'el.plastic',
          kind: 'plastic',
          outline: [
            [0, 0],
            [10, 0],
            [10, 10],
          ],
          z: 30,
          artCell: 0,
        },
        { id: 'el.flasher', kind: 'flasher', center: [50, 50], lamp: 'flash.a', color: '#f00' },
      ],
    };
    const r = recorder();
    expect(() => drawTable(r.ctx, def, view, { layerFilter: null, showIds: true })).not.toThrow();
    const l1 = recorder();
    drawTable(l1.ctx, def, view, { layerFilter: 1, showIds: false });
    expect(pathCalls(l1)).toBeGreaterThan(0);
  });
});

function snapshot(): WorldSnapshot {
  return {
    step: 1234,
    balls: [
      { id: 1, x: 180, y: 400, z: 0, vx: 500, vy: -1200, spin: 0, layer: 0, heldBy: null },
      { id: 2, x: 300, y: 200, z: 0, vx: -3000, vy: 4000, spin: 0, layer: 1, heldBy: null },
    ],
    flippers: [
      { id: 'el.flipper.l', angle: -30 * DEG, omega: 0 },
      { id: 'el.flipper.r', angle: 153 * DEG, omega: 0 },
    ],
    drops: { 'el.drop.1': true, 'el.drop.2': false },
    spinners: {},
    plunger: 0,
  };
}

describe('drawLive', () => {
  test('one capsule per flipper and one circle per ball', () => {
    const snap = snapshot();
    const r = recorder();
    drawLive(r.ctx, testbench, snap, view, new LiveState());
    // A capsule is two arcs (base and tip); a ball is one full circle.
    expect(r.count('arc')).toBe(2 * snap.flippers.length + snap.balls.length);
    expect(r.count('closePath')).toBe(snap.flippers.length);
    expect(r.count('fillText')).toBe(2 + snap.balls.length);
  });

  test('trails, flashes and hit rings are drawn and expire', () => {
    const state = new LiveState();
    const snap = snapshot();
    for (let i = 0; i < 700; i++) {
      snap.step = i;
      for (const b of snap.balls) {
        b.x += 0.1;
        b.vy = i * 10;
      }
      state.pushSnapshot(snap);
    }
    expect(state.trailList.map((t) => t.count)).toEqual([600, 600]);
    const events: PhysEvent[] = [
      { type: 'switch', step: 1, id: 'sw.bumper.1', closed: true, ball: 1 },
      { type: 'switch', step: 1, id: 'sw.drop.1', closed: false, ball: 1 },
      { type: 'hit', step: 1, element: null, kind: 'wall', speed: 900, x: 100, y: 100 },
    ];
    state.pushEvents(events, 1000);
    const r = recorder();
    drawLive(r.ctx, testbench, snap, view, state);
    // flippers + balls + one flash + one hit ring
    expect(r.count('arc')).toBe(2 * 2 + 2 + 1 + 1);
    expect(r.count('lineTo')).toBeGreaterThanOrEqual(2 * 599);

    state.pushEvents([], 1500);
    const later = recorder();
    drawLive(later.ctx, testbench, snap, view, state);
    expect(later.count('arc')).toBe(2 * 2 + 2);

    // A ball that leaves the world loses its trail; clear() drops everything.
    snap.step++;
    snap.balls.pop();
    state.pushSnapshot(snap);
    expect(state.trailList.length).toBe(1);
    state.clear();
    expect(state.trailList.length).toBe(0);
  });
});

import { describe, expect, test } from 'vitest';
import type { PhysCommand, PhysEvent } from '../../src/core/events';
import { createRng } from '../../src/core/rng';
import { STEP_HZ } from '../../src/core/units';
import { createWorld, type World } from '../../src/physics/world';
import { testbench } from '../../src/table/tables/testbench';

function run(w: World, seconds: number, cmds: (step: number) => PhysCommand[] = () => []): PhysEvent[] {
  const out: PhysEvent[] = [];
  const n = Math.round(seconds * STEP_HZ);
  for (let i = 0; i < n; i++) {
    w.step(cmds(i));
    out.push(...w.drainEvents());
  }
  return out;
}

const NO: PhysCommand[] = [];
const ball = (w: World) => w.snapshot().balls[0];

describe('world', () => {
  test('is deterministic', () => {
    const play = (): number => {
      const w = createWorld(testbench);
      const rng = createRng(7);
      w.addBall(200, 400, 900, 1500);
      w.addBall(120, 300, -700, 2000);
      run(w, 6, (i) =>
        i % 400 === 0
          ? [
              { type: 'flipper', id: 'el.flipper.l', on: rng.next() > 0.5 },
              { type: 'flipper', id: 'el.flipper.r', on: rng.next() > 0.5 },
            ]
          : NO,
      );
      return w.hash();
    };
    expect(play()).toBe(play());
  });

  test('random play never loses a ball outside the table', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = createWorld(testbench);
      const rng = createRng(seed);
      w.addBall(rng.range(60, 340), rng.range(250, 550), rng.range(-3000, 3000), rng.range(-3000, 3000));
      for (let i = 0; i < 8 * STEP_HZ; i++) {
        w.step(
          i % 300 === 0
            ? [
                { type: 'flipper', id: 'el.flipper.l', on: rng.next() > 0.5 },
                { type: 'flipper', id: 'el.flipper.r', on: rng.next() > 0.5 },
              ]
            : NO,
        );
        const b = ball(w);
        if (!b) break;
        expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
        expect(b.x).toBeGreaterThan(0);
        expect(b.x).toBeLessThan(400);
        expect(b.y).toBeLessThan(800);
      }
    }
  });

  test('plunger launches the ball out of the shooter lane', () => {
    const w = createWorld(testbench);
    const ev = run(w, 0.5, (i) => (i === 0 ? [{ type: 'spawnBall', at: 'spawn.plunger' }] : NO));
    expect(ev.some((e) => e.type === 'switch' && e.id === 'sw.shooter' && e.closed)).toBe(true);
    const ev2 = run(w, 3, (i) => (i === 0 ? [{ type: 'launch', power: 1 }] : NO));
    expect(ev2.some((e) => e.type === 'launched')).toBe(true);
    expect(ev2.some((e) => e.type === 'switch' && e.id === 'sw.shooter' && !e.closed)).toBe(true);
    const b = ball(w);
    // It went round the top arch and is now in the main field (or already drained).
    if (b) expect(b.x).toBeLessThan(366);
  });

  test('a ball dropped down the middle drains', () => {
    const w = createWorld(testbench);
    w.addBall(180, 200, 0, 0);
    const ev = run(w, 3);
    expect(ev.some((e) => e.type === 'drained')).toBe(true);
    expect(w.ballCount()).toBe(0);
  });

  test('bumper kicks and reports', () => {
    const w = createWorld(testbench);
    w.addBall(200, 440, 0, 800);
    let vyAfter = 0;
    for (let i = 0; i < 400 && vyAfter === 0; i++) {
      w.step(NO);
      if (w.drainEvents().some((e) => e.type === 'switch' && e.id === 'sw.bumper.1' && e.closed))
        vyAfter = ball(w)?.vy ?? 0;
    }
    expect(vyAfter).toBeLessThan(-1000);
  });

  test('drop target falls once and can be reset', () => {
    const w = createWorld(testbench);
    w.addBall(150, 380, 0, 1500);
    const ev = run(w, 0.3);
    expect(ev.filter((e) => e.type === 'switch' && e.id === 'sw.drop.1' && e.closed)).toHaveLength(1);
    expect(w.snapshot().drops['el.drop.1']).toBe(false);
    const ev2 = run(w, 0.01, (i) => (i === 0 ? [{ type: 'setDropTarget', id: 'el.drop.1', up: true }] : NO));
    expect(ev2.some((e) => e.type === 'switch' && e.id === 'sw.drop.1' && !e.closed)).toBe(true);
    expect(w.snapshot().drops['el.drop.1']).toBe(true);
  });

  test('saucer captures, holds and ejects', () => {
    const w = createWorld(testbench);
    w.addBall(260, 500, 0, 700);
    const ev = run(w, 0.5);
    expect(ev.some((e) => e.type === 'captured' && e.device === 'el.saucer.1')).toBe(true);
    expect(ball(w)?.heldBy).toBe('el.saucer.1');
    run(w, 1);
    expect(ball(w)?.y).toBe(540);
    const ev2 = run(w, 0.3, (i) => (i === 0 ? [{ type: 'kick', device: 'el.saucer.1' }] : NO));
    expect(ev2.some((e) => e.type === 'switch' && e.id === 'sw.saucer.1' && !e.closed)).toBe(true);
    expect(ball(w)?.heldBy).toBeNull();
    expect(ball(w)?.y).toBeLessThan(520);
  });

  test('spinner spins and counts', () => {
    const w = createWorld(testbench);
    w.addBall(32, 380, 0, 2500);
    const ev = run(w, 2);
    expect(ev.filter((e) => e.type === 'spinner').length).toBeGreaterThanOrEqual(3);
  });

  test('rollover closes and opens', () => {
    const w = createWorld(testbench);
    w.addBall(100, 520, 0, 900);
    const ev = run(w, 1).filter((e) => e.type === 'switch' && e.id === 'sw.top.1');
    expect(ev.length).toBeGreaterThanOrEqual(2);
    expect(ev[0]).toMatchObject({ closed: true });
    expect(ev[1]).toMatchObject({ closed: false });
  });

  test('armed kickback returns the ball, unarmed does not', () => {
    const armed = createWorld(testbench);
    armed.addBall(26, 260, 0, -300);
    const ev = run(armed, 1, (i) =>
      i === 0 ? [{ type: 'setKickback', id: 'el.kickback', armed: true }] : NO,
    );
    expect(ev.some((e) => e.type === 'hit' && e.kind === 'kickback')).toBe(true);
    const plain = createWorld(testbench);
    plain.addBall(26, 260, 0, -300);
    expect(run(plain, 1).some((e) => e.type === 'hit' && e.kind === 'kickback')).toBe(false);
  });
});

describe('flipper', () => {
  const UP: PhysCommand[] = [{ type: 'flipper', id: 'el.flipper.l', on: true }];

  test('stroke takes 20-45 ms and returns', () => {
    const w = createWorld(testbench);
    let steps = 0;
    w.step(UP);
    while ((w.snapshot().flippers[0]?.angle ?? 0) < (27 * Math.PI) / 180 - 1e-3 && steps < 1000) {
      w.step(NO);
      steps++;
    }
    const ms = (steps * 1000) / STEP_HZ;
    expect(ms).toBeGreaterThan(20);
    expect(ms).toBeLessThan(45);
    run(w, 0.5, (i) => (i === 0 ? [{ type: 'flipper', id: 'el.flipper.l', on: false }] : NO));
    expect(w.snapshot().flippers[0]?.angle).toBeCloseTo((-30 * Math.PI) / 180, 3);
  });

  test('a ball rolling down the resting flipper is shot up the table at 2.5-6 m/s', () => {
    const speeds: number[] = [];
    // Release the flip when the ball is at different places along the flipper.
    for (const at of [120, 130, 140, 150]) {
      const w = createWorld(testbench);
      w.addBall(96, 135, 0, 0);
      let fired = false;
      let peak = 0;
      for (let i = 0; i < 3 * STEP_HZ; i++) {
        const b = ball(w);
        if (!b) break;
        const go = !fired && b.x >= at;
        if (go) fired = true;
        w.step(go ? UP : NO);
        if (fired && b.vy > 0) peak = Math.max(peak, Math.hypot(b.vx, b.vy));
      }
      expect(fired).toBe(true);
      speeds.push(peak);
    }
    for (const s of speeds) {
      expect(s).toBeGreaterThan(2500);
      expect(s).toBeLessThan(6000);
    }
  });

  test('shot direction moves from left to right as the flip comes later', () => {
    const angles: number[] = [];
    for (const at of [116, 124, 132, 140, 148, 154]) {
      const w = createWorld(testbench);
      w.addBall(96, 135, 0, 0);
      let fired = false;
      for (let i = 0; i < 3 * STEP_HZ; i++) {
        const b = ball(w);
        if (!b) break;
        const go = !fired && b.x >= at;
        if (go) fired = true;
        w.step(go ? UP : NO);
        if (fired && b.y > 230) {
          angles.push((Math.atan2(b.vy, b.vx) * 180) / Math.PI);
          break;
        }
      }
    }
    expect(angles).toHaveLength(6);
    // A late flip (ball near the tip) leaves early in the stroke and crosses to the right; an early
    // flip carries the ball further round and sends it up or to the left.
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeLessThan((angles[i - 1] as number) + 4);
    expect((angles[0] as number) - (angles[5] as number)).toBeGreaterThan(18);
  });

  test('a held flipper cradles the ball', () => {
    const w = createWorld(testbench);
    w.step(UP);
    run(w, 0.2);
    w.addBall(100, 160, 0, 0);
    run(w, 5);
    const b = ball(w);
    expect(b).toBeDefined();
    expect(Math.hypot(b?.vx ?? 9, b?.vy ?? 9)).toBeLessThan(30);
    expect(b?.y).toBeGreaterThan(100);
  });

  test('a ball dropping on a held flipper loses most of its speed', () => {
    const w = createWorld(testbench);
    w.step(UP);
    run(w, 0.2);
    w.addBall(120, 330, 0, -1500);
    let rebound = 0;
    for (let i = 0; i < STEP_HZ; i++) {
      w.step(NO);
      const b = ball(w);
      if (b && b.vy > 0) rebound = Math.max(rebound, Math.hypot(b.vx, b.vy));
    }
    expect(rebound).toBeLessThan(1500 * 0.75);
  });
});

import { describe, expect, test } from 'vitest';
import type { LampId, LampSetting, PhysEvent } from '../../src/core';
import { EL, type GameState, type Mode, type ModeExitReason, type RulesContext, SW } from '../../src/rules';
import { physCmds, RulesHarness } from './harness';

class FakeMission implements Mode {
  readonly id = 'mission.jungle' as const;
  readonly calls: string[] = [];
  ticks = 0;
  timerFired = false;

  constructor(private readonly timeMs = 10_000) {}

  canStart(s: Readonly<GameState>): boolean {
    return s.mapReady;
  }

  onEnter(ctx: RulesContext): void {
    this.calls.push('enter');
    ctx.state.mapReady = false;
    ctx.state.modeShotsLeft = 2;
    ctx.setModeTimer(this.timeMs);
    ctx.after(this.timeMs + 5_000, () => {
      this.timerFired = true;
    });
  }

  onEvent(ctx: RulesContext, e: PhysEvent): boolean {
    if (e.type !== 'switch' || !e.closed || e.id !== SW.rampMade) return false;
    this.calls.push('ramp');
    ctx.score(50_000);
    ctx.state.modeShotsLeft--;
    if (ctx.state.modeShotsLeft === 0) ctx.endMode('complete');
    return true;
  }

  onTick(): void {
    this.ticks++;
  }

  onExit(_ctx: RulesContext, reason: ModeExitReason): void {
    this.calls.push(`exit:${reason}`);
  }

  lamps(_s: Readonly<GameState>, out: Map<LampId, LampSetting>): void {
    out.set('lamp.ramp', { mode: 'blink', hz: 8 });
  }
}

/** Play, complete DIG and shoot the Map Room; the saucer captures the ball. */
function startMission(mode: FakeMission): RulesHarness {
  const h = new RulesHarness({ modes: [mode] });
  h.startPlaying();
  for (const id of SW.standups) h.sw(id);
  h.capture(EL.saucerMap);
  h.sw(SW.saucerMap);
  return h;
}

describe('mode interface', () => {
  test('Map Room with DIG complete starts the mode; its timer pauses while the saucer holds', () => {
    const mode = new FakeMission();
    const h = startMission(mode);
    expect(mode.calls).toEqual(['enter']);
    expect(h.view()).toMatchObject({ mode: 'mission.jungle', modeMs: 10_000, modeShotsLeft: 2 });
    h.effects();
    h.advance(1_900);
    expect(physCmds(h.effects()).filter((c) => c.type === 'kick')).toEqual([]);
    expect(h.view().modeMs).toBe(10_000);
    h.advance(200); // held 2 s for the title card, then kicked
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerMap });
    h.advance(1_000);
    // 100 ms ran after the kick in the previous advance
    expect(Math.abs(h.view().modeMs - 8_900)).toBeLessThanOrEqual(1);
    expect(mode.ticks).toBeGreaterThan(6_000);
  });

  test('a consumed event skips base scoring; lamps override; endMode completes', () => {
    const mode = new FakeMission();
    const h = startMission(mode);
    h.advance(2_100);
    h.steps(1);
    expect(h.view().lamps.get('lamp.ramp')).toEqual({ mode: 'blink', hz: 8 });
    // 50,000 from the mode instead of the base 20,000 and no combo
    expect(h.delta(() => h.sw(SW.rampMade))).toBe(50_000);
    // unconsumed events still score normally
    expect(h.delta(() => h.sw(SW.slingL))).toBe(110);
    h.sw(SW.rampMade);
    expect(mode.calls).toEqual(['enter', 'ramp', 'ramp', 'exit:complete']);
    expect(h.view()).toMatchObject({ mode: null, modeMs: 0, modeShotsLeft: 0 });
    h.steps(1);
    expect(h.view().lamps.get('lamp.ramp')?.mode).not.toBe('blink');
    // the mode's own timers die with it
    h.advance(20_000);
    expect(mode.timerFired).toBe(false);
  });

  test('times out after its timer (plus the held time)', () => {
    const mode = new FakeMission();
    const h = startMission(mode);
    h.advance(2_000 + 9_900);
    expect(mode.calls).toEqual(['enter']);
    h.advance(200);
    expect(mode.calls).toEqual(['enter', 'exit:timeout']);
    expect(h.view().mode).toBeNull();
  });

  test('exits with drain when the ball ends', () => {
    const mode = new FakeMission(60_000);
    const h = startMission(mode);
    h.advance(13_000);
    h.drain();
    expect(mode.calls).toEqual(['enter', 'exit:drain']);
    expect(h.view().phase).toBe('bonus');
  });

  test('exits with tilt on a tilt', () => {
    const mode = new FakeMission(60_000);
    const h = startMission(mode);
    h.advance(2_100);
    for (let i = 0; i < 5; i++) h.tap('nudgeL');
    expect(mode.calls).toEqual(['enter', 'exit:tilt']);
    expect(h.view()).toMatchObject({ mode: null, tilted: true });
  });

  test('without DIG the Map Room does not start the mode and ejects after 0.5 s', () => {
    const mode = new FakeMission();
    const h = new RulesHarness({ modes: [mode] });
    h.startPlaying();
    h.capture(EL.saucerMap);
    h.sw(SW.saucerMap);
    expect(mode.calls).toEqual([]);
    h.advance(510);
    expect(physCmds(h.effects())).toContainEqual({ type: 'kick', device: EL.saucerMap });
  });

  test('a registered multiball mode takes over the drop bank reset', () => {
    const multiball: Mode = {
      id: 'multiball',
      canStart: () => false,
      onEnter: () => {},
      onEvent: () => false,
      onTick: () => {},
      onExit: () => {},
    };
    const h = new RulesHarness({ modes: [multiball] });
    h.startPlaying();
    for (const id of SW.drops) h.sw(id);
    h.effects();
    h.advance(2_000);
    expect(physCmds(h.effects()).filter((c) => c.type === 'setDropTarget')).toEqual([]);
  });
});

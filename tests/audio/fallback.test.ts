import { describe, expect, test } from 'vitest';
import { ALL_CUES } from '../../src/audio/cues';
import { synthCue } from '../../src/audio/fallback';
import { asContext, FakeAudioContext } from './fakeContext';

describe('synthCue', () => {
  test.each(ALL_CUES)('%s is finite, audible, within range and deterministic', (cue) => {
    const ctx = asContext(new FakeAudioContext());
    const a = synthCue(ctx, cue).getChannelData(0);
    const b = synthCue(ctx, cue).getChannelData(0);
    let peak = 0;
    let energy = 0;
    for (const v of a) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
    }
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.1);
    expect(energy).toBeGreaterThan(0);
    expect(Array.from(b)).toEqual(Array.from(a));
  });

  test('durations: sfx 60-200 ms, stingers 0.6-1.5 s', () => {
    const ctx = asContext(new FakeAudioContext());
    for (const cue of ALL_CUES) {
      const d = synthCue(ctx, cue).duration;
      if (cue.startsWith('sting.')) {
        expect(d).toBeGreaterThanOrEqual(0.6);
        expect(d).toBeLessThanOrEqual(1.5);
      } else {
        expect(d).toBeGreaterThanOrEqual(0.06);
        expect(d).toBeLessThanOrEqual(0.2);
      }
    }
  });

  test('different cues sound different', () => {
    const ctx = asContext(new FakeAudioContext());
    const bumper = Array.from(synthCue(ctx, 'sfx.bumper').getChannelData(0).slice(0, 2000));
    const sling = Array.from(synthCue(ctx, 'sfx.sling').getChannelData(0).slice(0, 2000));
    expect(bumper).not.toEqual(sling);
  });
});

import { describe, expect, test } from 'vitest';
import {
  arrangement,
  BASE_BPM,
  FAST_BPM,
  LEAD,
  LOOP_STEPS,
  STEPS_PER_BAR,
  TRACK_NAMES,
} from '../../src/audio/musicData';
import type { MusicTrack } from '../../src/core/ids';

const TRACKS: MusicTrack[] = ['none', 'attract', 'normal', 'mission', 'multiball', 'wizard'];
const PHRYGIAN_DOMINANT_D = new Set([2, 3, 6, 7, 9, 10, 0]);

describe('musicData', () => {
  test('every variation except none has notes', () => {
    for (const t of TRACKS) {
      const n = TRACK_NAMES.reduce((sum, k) => sum + arrangement(t).tracks[k].length, 0);
      if (t === 'none') expect(n).toBe(0);
      else expect(n).toBeGreaterThan(0);
    }
  });

  test('all notes are in MIDI 28..96 and inside the loop', () => {
    for (const t of TRACKS) {
      for (const k of TRACK_NAMES) {
        for (const e of arrangement(t).tracks[k]) {
          expect(Number.isInteger(e.step)).toBe(true);
          expect(e.step).toBeGreaterThanOrEqual(0);
          expect(e.len).toBeGreaterThan(0);
          expect(e.step + e.len).toBeLessThanOrEqual(LOOP_STEPS);
          expect(e.vel).toBeGreaterThan(0);
          expect(e.vel).toBeLessThanOrEqual(1);
          if (typeof e.note === 'number') {
            expect(e.note).toBeGreaterThanOrEqual(28);
            expect(e.note).toBeLessThanOrEqual(96);
          } else {
            expect(k).toBe('drums');
          }
        }
      }
    }
  });

  test('base tune stays in D Phrygian dominant', () => {
    for (const k of TRACK_NAMES) {
      for (const e of arrangement('normal').tracks[k]) {
        if (typeof e.note === 'number') expect(PHRYGIAN_DOMINANT_D.has(e.note % 12)).toBe(true);
      }
    }
  });

  test('variations', () => {
    expect(arrangement('normal').bpm).toBe(BASE_BPM);
    expect(arrangement('multiball').bpm).toBe(FAST_BPM);
    expect(arrangement('wizard').bpm).toBe(FAST_BPM);
    const attract = arrangement('attract').tracks;
    expect(attract.bass).toHaveLength(0);
    expect(attract.drums).toHaveLength(0);
    expect(attract.lead[0]?.vel).toBeCloseTo((LEAD[0]?.vel ?? 0) / 2, 9);
    const mission = arrangement('mission').tracks;
    expect(mission.lead[0]?.note).toBe((LEAD[0]?.note as number) + 5);
    expect(mission.drums.length).toBeGreaterThan(arrangement('normal').tracks.drums.length);
    expect(arrangement('wizard').tracks.bass[0]?.note).toBe(
      (arrangement('normal').tracks.bass[0]?.note as number) + 2,
    );
    const hatsPerBar = (t: MusicTrack) =>
      arrangement(t).tracks.drums.filter((e) => e.note === 'hat' && e.step < STEPS_PER_BAR).length;
    expect(hatsPerBar('multiball')).toBe(2 * hatsPerBar('normal'));
  });

  test('every bar has a lead, a bass line and a pad chord', () => {
    const t = arrangement('normal').tracks;
    for (let bar = 0; bar < LOOP_STEPS / STEPS_PER_BAR; bar++) {
      const inBar = (step: number) => Math.floor(step / STEPS_PER_BAR) === bar;
      expect(t.lead.some((e) => inBar(e.step))).toBe(true);
      expect(t.bass.filter((e) => inBar(e.step))).toHaveLength(4);
      expect(t.pad.some((e) => inBar(e.step))).toBe(true);
    }
  });
});

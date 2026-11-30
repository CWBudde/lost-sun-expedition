import { describe, expect, test } from 'vitest';
import {
  arrangement,
  BASE_BPM,
  CHORDS,
  chordTones,
  FAST_BPM,
  LEAD,
  LOOP_BARS,
  LOOP_STEPS,
  type NoteEvent,
  STEPS_PER_BAR,
  TRACK_NAMES,
} from '../../src/audio/musicData';
import type { MusicTrack } from '../../src/core/ids';

const TRACKS: MusicTrack[] = ['none', 'attract', 'normal', 'mission', 'multiball', 'wizard'];
const barOf = (e: NoteEvent): number => Math.floor(e.step / STEPS_PER_BAR);
const inBar = (events: readonly NoteEvent[], bar: number): NoteEvent[] =>
  events.filter((e) => barOf(e) === bar);
/** Notes of one bar as "step:note:len", for comparing bars. */
const shape = (events: readonly NoteEvent[], bar: number): string[] =>
  inBar(events, bar).map((e) => `${e.step % STEPS_PER_BAR}:${e.note}:${e.len}`);

describe('musicData', () => {
  test('every variation except none has notes', () => {
    for (const t of TRACKS) {
      const n = TRACK_NAMES.reduce((sum, k) => sum + arrangement(t).tracks[k].length, 0);
      if (t === 'none') expect(n).toBe(0);
      else expect(n).toBeGreaterThan(0);
    }
  });

  test('all notes are in MIDI 28..96 and inside the loop', () => {
    expect(CHORDS).toHaveLength(LOOP_BARS);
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

  test('no note is held across a bar line, where the chord changes', () => {
    for (const k of TRACK_NAMES) {
      for (const e of arrangement('normal').tracks[k]) {
        expect((e.step % STEPS_PER_BAR) + e.len).toBeLessThanOrEqual(STEPS_PER_BAR);
      }
    }
  });

  // Mission, multiball and wizard reuse these tracks (wizard a tone up), so this covers them too.
  test('harmony: every held or accompanying note belongs to the chord of its bar', () => {
    const t = arrangement('normal').tracks;
    for (let bar = 0; bar < LOOP_BARS; bar++) {
      const tones = chordTones(bar);
      const held = [...inBar(t.lead, bar), ...inBar(t.harmony, bar)].filter((e) => e.len >= 4);
      const backing = [...inBar(t.pad, bar), ...inBar(t.stab, bar), ...inBar(t.bass, bar)];
      // The temple ostinato leans on the flat second on purpose.
      if (CHORDS[bar] !== 'D') backing.push(...inBar(t.ostinato, bar));
      for (const e of [...held, ...backing]) {
        expect(tones.has((e.note as number) % 12), `bar ${bar + 1} ${e.note}`).toBe(true);
      }
    }
  });

  test('form: the hook returns in bars 9 and 25, and the middle section differs', () => {
    for (let i = 0; i < 5; i++) {
      expect(shape(LEAD, 8 + i)).toEqual(shape(LEAD, i));
      expect(shape(LEAD, 24 + i)).toEqual(shape(LEAD, i));
    }
    expect(shape(LEAD, 16)).not.toEqual(shape(LEAD, 0));
    // The hook itself is sequenced: bar 3 has the rhythm of bar 1 at another pitch.
    const rhythm = (bar: number) => inBar(LEAD, bar).map((e) => `${e.step % STEPS_PER_BAR}:${e.len}`);
    expect(rhythm(2)).toEqual(rhythm(0));
    expect(shape(LEAD, 2)).not.toEqual(shape(LEAD, 0));
    // Second voice enters with the reprise only.
    const harmony = arrangement('normal').tracks.harmony;
    expect(harmony.every((e) => barOf(e) >= 24)).toBe(true);
    expect(harmony.length).toBeGreaterThan(0);
  });

  test('variations', () => {
    const normal = arrangement('normal').tracks;
    expect(arrangement('normal').bpm).toBe(BASE_BPM);
    expect(arrangement('mission').bpm).toBe(BASE_BPM);
    expect(arrangement('multiball').bpm).toBe(FAST_BPM);
    expect(arrangement('wizard').bpm).toBe(FAST_BPM);
    const attract = arrangement('attract').tracks;
    expect(attract.bass).toHaveLength(0);
    expect(attract.drums).toHaveLength(0);
    expect(attract.lead[0]?.vel).toBeLessThan(LEAD[0]?.vel ?? 0);
    const mission = arrangement('mission').tracks;
    // Same key and melody as normal play, so a switch mid-phrase stays consonant.
    expect(mission.lead).toEqual(normal.lead);
    expect(mission.bass).toEqual(normal.bass);
    expect(mission.drums.length).toBeGreaterThan(normal.drums.length);
    expect(mission.ostinato.length).toBe(2 * normal.ostinato.length);
    const wizard = arrangement('wizard').tracks;
    for (const k of ['bass', 'lead', 'pad', 'stab', 'ostinato'] as const) {
      expect(wizard[k][0]?.note).toBe((normal[k][0]?.note as number) + 2);
    }
    const hatsPerBar = (t: MusicTrack) =>
      inBar(arrangement(t).tracks.drums, 1).filter((e) => e.note === 'hat').length;
    expect(hatsPerBar('multiball')).toBeGreaterThan(hatsPerBar('normal'));
    expect(arrangement('multiball').tracks.harmony.length).toBeGreaterThan(normal.harmony.length);
  });

  test('every bar has a lead, a bass line on its root and a pad triad', () => {
    const t = arrangement('normal').tracks;
    for (let bar = 0; bar < LOOP_BARS; bar++) {
      expect(inBar(t.lead, bar).length).toBeGreaterThan(0);
      const bass = inBar(t.bass, bar);
      expect(bass.length).toBeGreaterThanOrEqual(4);
      expect(bass[0]?.step).toBe(bar * STEPS_PER_BAR);
      expect(inBar(t.pad, bar)).toHaveLength(3);
    }
  });
});

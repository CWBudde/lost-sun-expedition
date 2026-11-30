import { describe, expect, test } from 'vitest';
import {
  arrangement,
  BASE_BPM,
  type DrumName,
  STEPS_PER_BAR,
  TRACK_NAMES,
  type TrackName,
} from '../../src/audio/musicData';
import { Sequencer } from '../../src/audio/sequencer';
import { playNote } from '../../src/audio/synth';
import type { MusicTrack } from '../../src/core/ids';
import { asContext, asGain, asNode, FakeAudioContext, FakeGain, FakeNode } from './fakeContext';

interface Played {
  track: TrackName;
  note: number | DrumName;
  time: number;
  len: number;
  /** Context time when it was scheduled. */
  at: number;
  /** Index of the update() call that scheduled it. */
  call: number;
}

function setup() {
  const fake = new FakeAudioContext();
  const fade = new FakeGain();
  const played: Played[] = [];
  let call = 0;
  const seq = new Sequencer(asContext(fake), asGain(fade), (track, note, time, len) => {
    played.push({ track, note, time, len, at: fake.currentTime, call });
  });
  const run = (seconds: number, dt = 0.016) => {
    const end = fake.currentTime + seconds;
    while (fake.currentTime < end) {
      fake.currentTime += dt;
      call++;
      seq.update();
    }
  };
  return { fake, fade, seq, played, run };
}

const BAR_S = (STEPS_PER_BAR * 60) / BASE_BPM / 4;
const notesInBar = (t: MusicTrack, bar: number) =>
  TRACK_NAMES.reduce(
    (sum, k) =>
      sum + arrangement(t).tracks[k].filter((e) => Math.floor(e.step / STEPS_PER_BAR) === bar).length,
    0,
  );

describe('sequencer', () => {
  test('10 s of updates: nothing twice, nothing in the past, per-bar counts match the data', () => {
    const { fake, seq, played, run } = setup();
    seq.music('normal');
    const t0 = fake.currentTime + 0.05;
    run(10);
    const keys = played.map((p) => `${p.track}|${p.note}|${p.time.toFixed(9)}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of played) {
      expect(p.time).toBeGreaterThanOrEqual(p.at);
      expect(p.time).toBeLessThanOrEqual(p.at + 0.12 + 1e-9);
    }
    const lastFull = Math.floor((fake.currentTime - t0) / BAR_S) - 1;
    expect(lastFull).toBeGreaterThanOrEqual(3);
    for (let bar = 0; bar <= lastFull; bar++) {
      const count = played.filter((p) => Math.floor((p.time - t0) / BAR_S + 1e-6) === bar).length;
      expect(count).toBe(notesInBar('normal', bar));
    }
  });

  test('a 2 s gap does not cause a burst', () => {
    const { fake, seq, played, run } = setup();
    seq.music('normal');
    run(3);
    const before = played.length;
    fake.currentTime += 2;
    seq.update();
    const burst = played.length - before;
    expect(burst).toBeLessThan(2 * notesInBar('normal', 0));
    for (const p of played.slice(before)) expect(p.time).toBeGreaterThanOrEqual(fake.currentTime);
    // Scheduling continues normally afterwards.
    run(1);
    expect(played.length).toBeGreaterThan(before + burst);
  });

  test('normal -> mission keeps the bar position', () => {
    const { seq, played, run } = setup();
    seq.music('normal');
    run(5);
    const stepBefore = seq.position().step;
    expect(stepBefore).toBeGreaterThan(2 * STEPS_PER_BAR);
    seq.music('mission');
    run(1);
    const pos = seq.position();
    expect(pos.track).toBe('mission');
    const elapsedSteps = Math.round((1 / BAR_S) * STEPS_PER_BAR);
    expect(pos.step).toBeGreaterThan(stepBefore);
    expect(Math.abs(pos.step - stepBefore - elapsedSteps)).toBeLessThanOrEqual(2);
    // Mission lead is a fourth higher: the highest lead note now exceeds the normal maximum.
    const maxNormal = Math.max(...arrangement('normal').tracks.lead.map((e) => e.note as number));
    run(BAR_S * 16);
    const leads = played.filter((p) => p.track === 'lead').map((p) => p.note as number);
    expect(Math.max(...leads)).toBe(maxNormal + 5);
  });

  test('coming from attract restarts at bar 1', () => {
    const { seq, run } = setup();
    seq.music('attract');
    run(5);
    expect(seq.position().step).toBeGreaterThan(STEPS_PER_BAR);
    seq.music('normal');
    run(0.25);
    expect(seq.position().track).toBe('normal');
    expect(seq.position().step).toBeLessThan(4);
  });

  test('changing track cross-fades the music bus', () => {
    const { fake, fade, seq, run } = setup();
    seq.music('normal', 400);
    expect(fade.gain.last('linear')?.value).toBe(1);
    run(2);
    const now = fake.currentTime;
    seq.music('mission', 400);
    const ramps = fade.gain.events.filter((e) => e.kind === 'linear').slice(-2);
    expect(ramps[0]).toMatchObject({ value: 0 });
    expect(ramps[0]?.time).toBeCloseTo(now + 0.2, 9);
    expect(ramps[1]).toMatchObject({ value: 1 });
    expect(ramps[1]?.time).toBeCloseTo(now + 0.4, 9);
  });

  test('none schedules nothing, and switching to none stops after the fade', () => {
    const a = setup();
    a.run(3);
    expect(a.played).toHaveLength(0);
    a.seq.music('none');
    a.run(3);
    expect(a.played).toHaveLength(0);

    const b = setup();
    b.seq.music('normal');
    b.run(2);
    b.seq.music('none', 400);
    b.run(1);
    const count = b.played.length;
    b.run(3);
    expect(b.played.length).toBe(count);
    expect(b.seq.position().track).toBe('none');
  });

  test('multiball runs faster', () => {
    const { seq, played, run } = setup();
    seq.music('multiball');
    run(4);
    const kicks = played.filter((p) => p.note === 'kick');
    const gap = (kicks[1]?.time ?? 0) - (kicks[0]?.time ?? 0);
    expect(gap).toBeCloseTo(60 / 132, 6);
  });
});

describe('synth', () => {
  test('every note stops and disconnects; node budget stays small', () => {
    const fake = new FakeAudioContext();
    const dest = asNode(new FakeNode());
    const a = arrangement('normal');
    let nodes = 0;
    let nodeSeconds = 0;
    const stepS = 60 / a.bpm / 4;
    for (const k of TRACK_NAMES) {
      for (const e of a.tracks[k]) {
        const before = fake.oscillators.length + fake.sources.length;
        const n = playNote(asContext(fake), dest, k, e.note, e.step * stepS, e.len * stepS, e.vel);
        nodes += n;
        const srcs = [...fake.oscillators, ...fake.sources].slice(before);
        expect(srcs.length).toBeGreaterThan(0);
        for (const s of srcs) {
          expect(s.startedAt).not.toBeNull();
          expect(s.stoppedAt).not.toBeNull();
          nodeSeconds += (n / srcs.length) * ((s.stoppedAt ?? 0) - (s.startedAt ?? 0));
        }
      }
    }
    expect(nodes).toBeGreaterThan(0);
    // Average number of nodes alive at once over the loop.
    const loopS = 256 * stepS;
    expect(nodeSeconds / loopS).toBeLessThan(12);
    const all = [...fake.oscillators, ...fake.sources];
    for (const s of all) s.end();
    const live = [...fake.oscillators, ...fake.sources, ...fake.gains, ...fake.filters].filter(
      (n) => !n.disconnected,
    );
    expect(live).toHaveLength(0);
  });
});

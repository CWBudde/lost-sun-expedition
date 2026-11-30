import type { MusicTrack } from '../core/ids';

/**
 * "Lost Sun March": an original 32-bar tune in D minor, form A A' B A'.
 *
 * A  (bars 1-8)   states the hook (a falling fourth that springs back up through the triad) over
 *                 Dm Dm Bb C, lifts it to the top of the range and stops on the dominant.
 * A' (bars 9-16)  repeats the hook and closes it with the bVI - bVII - i cadence.
 * B  (bars 17-24) is the temple: D Phrygian dominant (D Eb D Eb | Gm Gm Eb A7), low melody, toms
 *                 instead of the march, and a snare roll back into the hook.
 * A' (bars 25-32) brings the hook back with a second voice and fuller brass.
 *
 * Every game mode plays the same harmony, so switching mode mid-phrase never clashes.
 */

export type DrumName = 'kick' | 'snare' | 'hat' | 'tom' | 'crash';
export type TrackName = 'bass' | 'drums' | 'ostinato' | 'lead' | 'harmony' | 'stab' | 'pad';
export const TRACK_NAMES: readonly TrackName[] = [
  'bass',
  'drums',
  'ostinato',
  'lead',
  'harmony',
  'stab',
  'pad',
];

export interface NoteEvent {
  /** Step within the loop, 0 .. LOOP_STEPS - 1. */
  readonly step: number;
  readonly note: number | DrumName;
  /** Length in steps. */
  readonly len: number;
  /** Velocity 0..1. */
  readonly vel: number;
}

export interface Arrangement {
  readonly bpm: number;
  readonly tracks: Readonly<Record<TrackName, readonly NoteEvent[]>>;
}

export const STEPS_PER_BAR = 16;
export const LOOP_BARS = 32;
export const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;
export const BASE_BPM = 116;
export const FAST_BPM = 136;

/** [step in bar, note, len, vel?] */
type Cell = readonly [number, number | DrumName, number, number?];

function flatten(bars: readonly (readonly Cell[])[], defaultVel: number): NoteEvent[] {
  return bars.flatMap((cells, bar) =>
    cells.map(([step, note, len, vel]) => ({
      step: bar * STEPS_PER_BAR + step,
      note,
      len,
      vel: vel ?? defaultVel,
    })),
  );
}

export type Chord = 'Dm' | 'Bb' | 'C' | 'Gm' | 'A' | 'A7' | 'Eb' | 'D';

/** Bass root and a close-position voicing around middle C that moves by step between chords. */
const CHORD_DEF: Record<Chord, { root: number; tones: readonly [number, number, number] }> = {
  Dm: { root: 38, tones: [57, 62, 65] },
  Bb: { root: 34, tones: [58, 62, 65] },
  C: { root: 36, tones: [55, 60, 64] },
  Gm: { root: 43, tones: [55, 58, 62] },
  A: { root: 45, tones: [57, 61, 64] },
  A7: { root: 45, tones: [55, 61, 64] },
  Eb: { root: 39, tones: [55, 58, 63] },
  D: { root: 38, tones: [57, 62, 66] },
};

// biome-ignore format: one row per four bars
export const CHORDS: readonly Chord[] = [
  'Dm', 'Dm', 'Bb', 'C',
  'Dm', 'Gm', 'A', 'A',
  'Dm', 'Dm', 'Bb', 'C',
  'Dm', 'Bb', 'C', 'Dm',
  'D', 'Eb', 'D', 'Eb',
  'Gm', 'Gm', 'Eb', 'A7',
  'Dm', 'Dm', 'Bb', 'C',
  'Dm', 'Bb', 'C', 'Dm',
];

const chordAt = (bar: number): Chord => CHORDS[((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS] as Chord;

/** Pitch classes of the chord sounding in `bar`. */
export function chordTones(bar: number): ReadonlySet<number> {
  const c = CHORD_DEF[chordAt(bar)];
  return new Set([c.root, ...c.tones].map((n) => n % 12));
}

const isTemple = (bar: number): boolean => bar >= 16 && bar < 24;
const isReprise = (bar: number): boolean => bar >= 24;
/** Last bar of each eight-bar section. */
const isSectionEnd = (bar: number): boolean => bar % 8 === 7;

// The hook: "D, down to A, back up D-F, E-D", answered by a long D; then the same shape a third up.
// biome-ignore format: one row per note group
const HOOK: readonly (readonly Cell[])[] = [
  [[0, 74, 4, 0.9], [4, 69, 3], [7, 74, 1], [8, 77, 3, 0.9], [11, 76, 1], [12, 74, 4]],
  [[0, 72, 2, 0.8], [2, 74, 8, 0.9], [12, 69, 2], [14, 74, 2]],
  [[0, 77, 4, 0.9], [4, 74, 3], [7, 77, 1], [8, 82, 3, 0.95], [11, 81, 1], [12, 77, 4]],
  [[0, 76, 2, 0.8], [2, 79, 8, 0.9], [12, 76, 2], [14, 79, 2]],
  [[0, 81, 4, 0.95], [4, 77, 3], [7, 81, 1], [8, 86, 4, 1], [12, 84, 2], [14, 81, 2]],
];
// biome-ignore format: one row per bar
const HALF_CLOSE: readonly (readonly Cell[])[] = [
  [[0, 82, 3, 0.9], [3, 81, 1], [4, 79, 4], [8, 74, 4, 0.85], [12, 79, 4]],
  [[0, 81, 3, 0.9], [3, 79, 1], [4, 76, 4], [8, 73, 4, 0.85], [12, 76, 4]],
  [[0, 69, 8, 0.9], [10, 69, 2, 0.7], [12, 71, 2, 0.8], [14, 73, 2, 0.9]],
];
// biome-ignore format: one row per bar
const FULL_CLOSE: readonly (readonly Cell[])[] = [
  [[0, 82, 3, 0.9], [3, 81, 1], [4, 77, 4], [8, 74, 4, 0.85], [12, 77, 4]],
  [[0, 76, 4, 0.9], [4, 79, 4], [8, 84, 8, 0.95]],
  [[0, 86, 12, 1]],
];
// biome-ignore format: one row per bar
const TEMPLE: readonly (readonly Cell[])[] = [
  [[0, 66, 6, 0.75], [6, 67, 2], [8, 69, 8, 0.75]],
  [[0, 70, 6, 0.75], [6, 69, 2], [8, 67, 4], [12, 63, 4]],
  [[0, 66, 6, 0.75], [6, 67, 2], [8, 69, 4, 0.75], [12, 72, 2], [14, 70, 2]],
  [[0, 70, 4, 0.75], [4, 67, 4], [8, 75, 8, 0.8]],
  [[0, 74, 6, 0.8], [6, 72, 2], [8, 70, 4], [12, 67, 4]],
  [[0, 70, 2, 0.75], [2, 72, 2], [4, 74, 4], [8, 79, 8, 0.85]],
  [[0, 79, 4, 0.85], [4, 75, 4], [8, 70, 4], [12, 75, 4]],
  [[0, 76, 6, 0.9], [6, 73, 2], [8, 69, 2], [10, 71, 2], [12, 73, 4, 0.95]],
];
const LEAD_BARS = [...HOOK, ...HALF_CLOSE, ...HOOK, ...FULL_CLOSE, ...TEMPLE, ...HOOK, ...FULL_CLOSE];

/** Second voice: the chord tone at least a minor third under each melody note. */
function harmonise(bar: number, cells: readonly Cell[]): Cell[] {
  const tones = chordTones(bar);
  return cells.map(([step, note, len, vel]): Cell => {
    let n = (note as number) - 3;
    while (!tones.has(n % 12)) n--;
    return [step, n, len, (vel ?? 0.75) * 0.8];
  });
}

/** The step into the next bar: the chord tone closest to the next root, or the low fifth. */
function approach(bar: number): number {
  const cur = CHORD_DEF[chordAt(bar)];
  const next = CHORD_DEF[chordAt(bar + 1)];
  if (chordAt(bar) === chordAt(bar + 1)) return cur.root - 5 >= 28 ? cur.root - 5 : cur.root + 7;
  const tones = chordTones(bar);
  let best = cur.root;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let n = 28; n <= 52; n++) {
    if (!tones.has(n % 12) || n % 12 === next.root % 12) continue;
    const d = Math.abs(n - next.root);
    if (d < bestDist) {
      best = n;
      bestDist = d;
    }
  }
  return best;
}

// Bass: a galloping root-fifth-octave figure under the hook, a slow pedal in the temple.
function bassBar(bar: number): Cell[] {
  const r = CHORD_DEF[chordAt(bar)].root;
  if (isTemple(bar)) {
    return [
      [0, r, 7, 0.9],
      [8, r, 3, 0.75],
      [11, r, 1, 0.55],
      bar === 23 ? [12, approach(bar), 4, 0.8] : [12, r + 7, 4, 0.7],
    ];
  }
  return [
    [0, r, 3, 0.95],
    [3, r, 1, 0.6],
    [4, r + 7, 2, 0.75],
    [6, r + 12, 2, 0.7],
    [8, r, 3, 0.9],
    [11, r, 1, 0.6],
    [12, r + 7, 2, 0.75],
    [14, approach(bar), 2, 0.8],
  ];
}

// Ostinato: plucked eighths up and down the triad; in the temple it keeps touching the flat second.
const TEMPLE_SHAPE: readonly number[] = [74, 81, 75, 81, 78, 81, 75, 81];
function ostinatoBar(bar: number): Cell[] {
  const chord = chordAt(bar);
  const [a, b, c] = CHORD_DEF[chord].tones;
  const up = [a + 12, b + 12, c + 12, a + 24, c + 12, b + 12, c + 12, b + 12];
  const shape = chord === 'D' ? TEMPLE_SHAPE : up;
  return shape.map((n, i): Cell => [i * 2, n, 1, i % 2 === 0 ? 0.8 : 0.55]);
}

// Brass stabs on the off-beats between the melody's accents; the reprise adds the downbeat.
function stabBar(bar: number): Cell[] {
  if (isTemple(bar)) return [];
  const hits: [number, number, number][] = [
    [6, 2, 0.7],
    [10, 2, 0.6],
  ];
  if (isReprise(bar)) hits.unshift([0, 3, 0.8]);
  return hits.flatMap(([step, len, vel]) =>
    CHORD_DEF[chordAt(bar)].tones.map((n): Cell => [step, n, len, vel]),
  );
}

function padBar(bar: number): Cell[] {
  const vel = isTemple(bar) ? 0.9 : 0.55;
  return CHORD_DEF[chordAt(bar)].tones.map((n): Cell => [0, n, 16, vel]);
}

const TOM_FILL: Cell[] = [
  [12, 'tom', 1, 0.7],
  [13, 'tom', 1, 0.75],
  [14, 'tom', 1, 0.8],
  [15, 'tom', 1, 0.9],
];
/** Crescendo over the second half of the bar that leads out of the temple. */
const SNARE_ROLL: Cell[] = Array.from({ length: 8 }, (_, i): Cell => [8 + i, 'snare', 1, 0.3 + i * 0.09]);
const crash = (bar: number): Cell[] => (bar % 8 === 0 ? [[0, 'crash', 4, bar === 16 ? 0.5 : 0.8]] : []);

function templeBar(bar: number): Cell[] {
  const cells: Cell[] = [...crash(bar), [0, 'kick', 1, 0.9]];
  if (bar === 23) return [...cells, [3, 'tom', 1, 0.5], [6, 'tom', 1, 0.5], ...SNARE_ROLL];
  cells.push([3, 'tom', 1, 0.5], [6, 'tom', 1, 0.45], [10, 'tom', 1, 0.55], [12, 'tom', 1, 0.45]);
  cells.push([14, 'tom', 1, 0.5], [4, 'hat', 1, 0.3], [8, 'hat', 1, 0.3]);
  return cells;
}

function marchBar(bar: number): Cell[] {
  if (isTemple(bar)) return templeBar(bar);
  const cells: Cell[] = [
    ...crash(bar),
    [0, 'kick', 1, 1],
    [8, 'kick', 1, 0.85],
    [4, 'snare', 1, 0.9],
    [2, 'hat', 1, 0.5],
    [6, 'hat', 1, 0.45],
    [10, 'kick', 1, 0.55],
  ];
  if (isSectionEnd(bar)) return [...cells, ...TOM_FILL];
  cells.push([12, 'snare', 1, 0.9], [14, 'hat', 1, 0.45]);
  // Snare drag into every odd bar line, the march's forward lean.
  if (bar % 2 === 1) cells.push([14, 'snare', 1, 0.35], [15, 'snare', 1, 0.4]);
  return cells;
}

function doubleTimeBar(bar: number): Cell[] {
  const fill = isSectionEnd(bar);
  const cells: Cell[] = crash(bar);
  for (let beat = 0; beat < 4; beat++) {
    if (fill && beat === 3) break;
    cells.push([beat * 4, 'kick', 1, beat === 0 ? 1 : 0.8], [beat * 4 + 2, 'snare', 1, 0.75]);
    cells.push([beat * 4 + 1, 'hat', 1, 0.35], [beat * 4 + 3, 'hat', 1, 0.35]);
  }
  return fill ? [...cells, ...TOM_FILL] : cells;
}

/** Mission and wizard: a jungle-drum tom figure on top of the march. */
function percBar(bar: number): Cell[] {
  if (isTemple(bar)) return [];
  const cells: Cell[] = [
    [3, 'tom', 1, 0.45],
    [7, 'tom', 1, 0.4],
    [11, 'tom', 1, 0.5],
  ];
  if (!isSectionEnd(bar)) cells.push([13, 'tom', 1, 0.4]);
  return cells;
}

const bars = Array.from({ length: LOOP_BARS }, (_, i) => i);

export const LEAD = flatten(LEAD_BARS, 0.75);
/** Second voice for the reprise only. */
export const HARMONY = flatten(
  LEAD_BARS.map((cells, bar) => (isReprise(bar) ? harmonise(bar, cells) : [])),
  0.6,
);
/** Second voice under the whole tune, for the modes that should sound bigger. */
export const HARMONY_FULL = flatten(
  LEAD_BARS.map((cells, bar) => harmonise(bar, cells)),
  0.6,
);
export const BASS = flatten(bars.map(bassBar), 0.8);
export const OSTINATO = flatten(bars.map(ostinatoBar), 0.7);
export const STAB = flatten(bars.map(stabBar), 0.7);
export const PAD = flatten(bars.map(padBar), 0.6);
export const DRUMS_MARCH = flatten(bars.map(marchBar), 0.6);
export const DRUMS_DOUBLE = flatten(bars.map(doubleTimeBar), 0.6);
export const PERC = flatten(bars.map(percBar), 0.5);

function transpose(events: readonly NoteEvent[], semis: number): NoteEvent[] {
  return events.map((e) => (typeof e.note === 'number' ? { ...e, note: e.note + semis } : e));
}

function scaleVel(events: readonly NoteEvent[], k: number): NoteEvent[] {
  return events.map((e) => ({ ...e, vel: Math.min(1, e.vel * k) }));
}

const byStep = (a: NoteEvent, b: NoteEvent): number => a.step - b.step;

/** Sixteenths: every plucked eighth is answered an octave up. */
const OSTINATO_16 = OSTINATO.flatMap((e) => [
  e,
  { ...e, step: e.step + 1, note: (e.note as number) + 12, vel: e.vel * 0.6 },
]);

const EMPTY: Record<TrackName, readonly NoteEvent[]> = {
  bass: [],
  drums: [],
  ostinato: [],
  lead: [],
  harmony: [],
  stab: [],
  pad: [],
};

const NORMAL: Record<TrackName, readonly NoteEvent[]> = {
  bass: BASS,
  drums: DRUMS_MARCH,
  ostinato: OSTINATO,
  lead: LEAD,
  harmony: HARMONY,
  stab: STAB,
  pad: PAD,
};

function build(track: MusicTrack): Arrangement {
  switch (track) {
    case 'none':
      return { bpm: BASE_BPM, tracks: EMPTY };
    case 'attract':
      // The tune alone over the pad and the plucks: no rhythm section until a game starts.
      return {
        bpm: BASE_BPM,
        tracks: { ...EMPTY, pad: PAD, ostinato: scaleVel(OSTINATO, 0.6), lead: scaleVel(LEAD, 0.55) },
      };
    case 'normal':
      return { bpm: BASE_BPM, tracks: NORMAL };
    case 'mission':
      // Same tune and tempo, so it can take over mid-phrase; busier plucks and jungle toms.
      return {
        bpm: BASE_BPM,
        tracks: { ...NORMAL, drums: [...DRUMS_MARCH, ...PERC].sort(byStep), ostinato: OSTINATO_16 },
      };
    case 'multiball':
      return {
        bpm: FAST_BPM,
        tracks: { ...NORMAL, drums: DRUMS_DOUBLE, ostinato: OSTINATO_16, harmony: HARMONY_FULL },
      };
    case 'wizard': {
      // Everything a tone higher, in E minor.
      const up = (e: readonly NoteEvent[]): NoteEvent[] => transpose(e, 2);
      return {
        bpm: FAST_BPM,
        tracks: {
          bass: up(BASS),
          drums: [...DRUMS_MARCH, ...PERC].sort(byStep),
          ostinato: up(OSTINATO_16),
          lead: up(LEAD),
          harmony: up(HARMONY_FULL),
          stab: up(STAB),
          pad: up(PAD),
        },
      };
    }
  }
}

const cache = new Map<MusicTrack, Arrangement>();

/** The arrangement played for a music track (`none` has no notes). */
export function arrangement(track: MusicTrack): Arrangement {
  let a = cache.get(track);
  if (!a) {
    a = build(track);
    cache.set(track, a);
  }
  return a;
}

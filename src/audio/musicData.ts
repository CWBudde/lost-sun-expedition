import type { MusicTrack } from '../core/ids';

/**
 * "Lost Sun March": an original 16-bar loop in D Phrygian dominant (D Eb F# G A Bb C).
 * A section (bars 1-8) states the motif over D - D - Eb - D | Gm - Eb - Cm - D and repeats it a
 * fourth higher in bar 5; the B section (bars 9-16) drops into a lower, longer-breathed answer over
 * Gm - Gm - D - D | Eb - Cm - Eb - D and climbs back to the top for the turnaround.
 */

export type DrumName = 'kick' | 'snare' | 'hat' | 'tom';
export type TrackName = 'bass' | 'drums' | 'ostinato' | 'lead' | 'pad';
export const TRACK_NAMES: readonly TrackName[] = ['bass', 'drums', 'ostinato', 'lead', 'pad'];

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
export const LOOP_BARS = 16;
export const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;
export const BASE_BPM = 112;
export const FAST_BPM = 132;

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

type Chord = 'D' | 'Eb' | 'Gm' | 'Cm';
// biome-ignore format: one row per section
const CHORDS: readonly Chord[] = [
  'D', 'D', 'Eb', 'D', 'Gm', 'Eb', 'Cm', 'D',
  'Gm', 'Gm', 'D', 'D', 'Eb', 'Cm', 'Eb', 'D',
];

// Lead: the motif is "A up to D, lean on Eb, step down the scale" (bar 1), sequenced up a
// fourth in bar 5. Accents fall on beats 1 and 3.
const LEAD_BARS: readonly (readonly Cell[])[] = [
  [
    [0, 69, 2, 0.9],
    [2, 74, 4],
    [6, 75, 2],
    [8, 74, 2, 0.9],
    [10, 72, 2],
    [12, 70, 4],
  ],
  [
    [0, 69, 6, 0.9],
    [10, 66, 2],
    [12, 67, 2],
    [14, 69, 2],
  ],
  [
    [0, 70, 4, 0.9],
    [4, 67, 2],
    [6, 70, 2],
    [8, 75, 6, 0.9],
    [14, 74, 2],
  ],
  [
    [0, 72, 2, 0.9],
    [2, 70, 2],
    [4, 69, 8],
  ],
  [
    [0, 74, 2, 0.9],
    [2, 79, 4],
    [6, 78, 2],
    [8, 79, 2, 0.9],
    [10, 82, 2],
    [12, 81, 4],
  ],
  [
    [0, 79, 4, 0.9],
    [4, 75, 4],
    [8, 70, 4, 0.9],
    [12, 75, 4],
  ],
  [
    [0, 72, 2, 0.9],
    [2, 75, 2],
    [4, 79, 4],
    [8, 75, 2, 0.9],
    [10, 72, 2],
    [12, 70, 2],
    [14, 69, 2],
  ],
  [
    [0, 74, 8, 0.95],
    [8, 69, 2],
    [10, 66, 2],
    [12, 62, 4],
  ],
  [
    [0, 67, 6, 0.85],
    [6, 70, 2],
    [8, 69, 4, 0.85],
    [12, 67, 4],
  ],
  [
    [0, 66, 4, 0.85],
    [4, 67, 4],
    [8, 63, 8, 0.85],
  ],
  [
    [0, 62, 2, 0.85],
    [2, 66, 2],
    [4, 69, 2],
    [6, 74, 6, 0.9],
    [12, 72, 4],
  ],
  [
    [0, 70, 4, 0.85],
    [4, 69, 4],
    [8, 66, 8, 0.85],
  ],
  [
    [0, 75, 3, 0.9],
    [3, 74, 1],
    [4, 75, 4],
    [8, 79, 4, 0.9],
    [12, 75, 4],
  ],
  [
    [0, 72, 3, 0.9],
    [3, 70, 1],
    [4, 72, 4],
    [8, 75, 4, 0.9],
    [12, 72, 4],
  ],
  [
    [0, 70, 2, 0.9],
    [2, 75, 2],
    [4, 79, 2],
    [6, 82, 6, 0.95],
    [12, 81, 2],
    [14, 79, 2],
  ],
  [
    [0, 78, 4, 0.95],
    [4, 74, 4],
    [8, 69, 6, 0.9],
  ],
];

// Bass: march quarters, mostly root-fifth with passing tones that walk into the next chord.
const BASS_NOTES: readonly (readonly number[])[] = [
  [38, 45, 42, 45],
  [38, 42, 45, 38],
  [39, 46, 43, 46],
  [38, 45, 42, 36],
  [43, 38, 46, 43],
  [39, 43, 46, 43],
  [36, 43, 39, 45],
  [38, 45, 38, 42],
  [43, 46, 50, 46],
  [43, 42, 39, 42],
  [38, 45, 42, 45],
  [38, 45, 50, 46],
  [39, 46, 43, 46],
  [36, 43, 39, 43],
  [39, 43, 46, 45],
  [38, 42, 45, 33],
];
const BASS_BARS: Cell[][] = BASS_NOTES.map((notes) =>
  notes.map((n, beat): Cell => [beat * 4, n, 3, beat % 2 === 0 ? 0.9 : 0.7]),
);

// Ostinato: plucked eighths that keep touching the flat second for the exotic colour.
const OSTINATO_SHAPES: Record<Chord, readonly number[]> = {
  D: [62, 69, 63, 69, 66, 69, 63, 69],
  Eb: [63, 70, 62, 70, 67, 70, 62, 70],
  Gm: [62, 67, 70, 67, 63, 67, 70, 67],
  Cm: [60, 67, 63, 67, 62, 67, 63, 67],
};
const OSTINATO_BARS: Cell[][] = CHORDS.map((c) =>
  OSTINATO_SHAPES[c].map((n, i): Cell => [i * 2, n, 1, i % 2 === 0 ? 0.8 : 0.55]),
);

// Pad: one sustained root per bar; the synth adds the fifth above.
const PAD_ROOTS: Record<Chord, number> = { D: 50, Eb: 51, Gm: 55, Cm: 48 };
const PAD_BARS: Cell[][] = CHORDS.map((c) => [[0, PAD_ROOTS[c], 16, 0.6]]);

const FILL_BARS = new Set([7, 15]);
const TOM_FILL: Cell[] = [
  [12, 'tom', 1, 0.7],
  [13, 'tom', 1, 0.75],
  [14, 'tom', 1, 0.8],
  [15, 'tom', 1, 0.9],
];

function marchBar(bar: number): Cell[] {
  const fill = FILL_BARS.has(bar);
  const cells: Cell[] = [
    [0, 'kick', 1, 1],
    [8, 'kick', 1, 0.85],
    [4, 'snare', 1, 0.9],
    [2, 'hat', 1, 0.5],
    [6, 'hat', 1, 0.45],
    [10, 'hat', 1, 0.5],
  ];
  if (fill) return [...cells, ...TOM_FILL];
  cells.push([12, 'snare', 1, 0.9], [14, 'hat', 1, 0.45]);
  // Snare drag into every odd bar line, the march's forward lean.
  if (bar % 2 === 1) cells.push([14, 'snare', 1, 0.35], [15, 'snare', 1, 0.4]);
  return cells;
}

function doubleTimeBar(bar: number): Cell[] {
  const fill = FILL_BARS.has(bar);
  const cells: Cell[] = [];
  for (let beat = 0; beat < 4; beat++) {
    if (fill && beat === 3) break;
    cells.push([beat * 4, 'kick', 1, beat === 0 ? 1 : 0.8], [beat * 4 + 2, 'snare', 1, 0.75]);
    cells.push([beat * 4 + 1, 'hat', 1, 0.35], [beat * 4 + 3, 'hat', 1, 0.35]);
  }
  return fill ? [...cells, ...TOM_FILL] : cells;
}

/** Mission only: a jungle-drum tom figure on top of the march. */
function missionPercBar(bar: number): Cell[] {
  const cells: Cell[] = [
    [3, 'tom', 1, 0.45],
    [7, 'tom', 1, 0.4],
    [11, 'tom', 1, 0.5],
  ];
  if (!FILL_BARS.has(bar)) cells.push([13, 'tom', 1, 0.4]);
  return cells;
}

const range16 = Array.from({ length: LOOP_BARS }, (_, i) => i);

export const LEAD = flatten(LEAD_BARS, 0.75);
export const BASS = flatten(BASS_BARS, 0.8);
export const OSTINATO = flatten(OSTINATO_BARS, 0.7);
export const PAD = flatten(PAD_BARS, 0.6);
export const DRUMS_MARCH = flatten(range16.map(marchBar), 0.6);
export const DRUMS_DOUBLE = flatten(range16.map(doubleTimeBar), 0.6);
export const PERC_MISSION = flatten(range16.map(missionPercBar), 0.5);

function transpose(events: readonly NoteEvent[], semis: number): NoteEvent[] {
  return events.map((e) => (typeof e.note === 'number' ? { ...e, note: e.note + semis } : e));
}

function scaleVel(events: readonly NoteEvent[], k: number): NoteEvent[] {
  return events.map((e) => ({ ...e, vel: e.vel * k }));
}

const byStep = (a: NoteEvent, b: NoteEvent): number => a.step - b.step;

const EMPTY: Record<TrackName, readonly NoteEvent[]> = {
  bass: [],
  drums: [],
  ostinato: [],
  lead: [],
  pad: [],
};

function build(track: MusicTrack): Arrangement {
  switch (track) {
    case 'none':
      return { bpm: BASE_BPM, tracks: EMPTY };
    case 'attract':
      return { bpm: BASE_BPM, tracks: { ...EMPTY, pad: scaleVel(PAD, 0.5), lead: scaleVel(LEAD, 0.5) } };
    case 'normal':
      return {
        bpm: BASE_BPM,
        tracks: { bass: BASS, drums: DRUMS_MARCH, ostinato: OSTINATO, lead: LEAD, pad: PAD },
      };
    case 'mission':
      return {
        bpm: BASE_BPM,
        tracks: {
          bass: BASS,
          drums: [...DRUMS_MARCH, ...PERC_MISSION].sort(byStep),
          ostinato: OSTINATO,
          lead: transpose(LEAD, 5),
          pad: PAD,
        },
      };
    case 'multiball':
      return {
        bpm: FAST_BPM,
        tracks: { bass: BASS, drums: DRUMS_DOUBLE, ostinato: OSTINATO, lead: LEAD, pad: PAD },
      };
    case 'wizard':
      return {
        bpm: FAST_BPM,
        tracks: {
          bass: transpose(BASS, 2),
          drums: DRUMS_MARCH,
          ostinato: transpose(OSTINATO, 2),
          lead: transpose(LEAD, 2),
          pad: transpose(PAD, 2),
        },
      };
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

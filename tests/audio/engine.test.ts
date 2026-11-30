import { describe, expect, test } from 'vitest';
import { DUCK_GAIN } from '../../src/audio/engine';
import { createAudio, WebGameAudio } from '../../src/audio/index';
import { MAX_VOICES } from '../../src/audio/voices';
import type { CueId } from '../../src/core/ids';
import { asContext, FakeAudioContext, type FakeGain } from './fakeContext';

interface Setup {
  fake: FakeAudioContext;
  audio: WebGameAudio;
  created: () => number;
  urls: string[];
}

function setup(fetchOk = true): Setup {
  const fake = new FakeAudioContext();
  let created = 0;
  const urls: string[] = [];
  const audio = new WebGameAudio({
    createContext: () => {
      created++;
      return asContext(fake);
    },
    fetchArrayBuffer: (url) => {
      urls.push(url);
      return fetchOk ? Promise.resolve(new ArrayBuffer(16)) : Promise.reject(new Error('404'));
    },
  });
  return { fake, audio, created: () => created, urls };
}

async function ready(fetchOk = true): Promise<Setup> {
  const s = setup(fetchOk);
  await s.audio.preload();
  await s.audio.unlock();
  return s;
}

/** The engine's nodes are fakes in these tests; this exposes their recording API. */
function fakeGain(g: GainNode | undefined): FakeGain {
  if (!g) throw new Error('graph not built');
  return g as unknown as FakeGain;
}

describe('engine lifecycle', () => {
  test('createAudio returns an engine without touching any audio API', () => {
    const a = createAudio({ createContext: () => asContext(new FakeAudioContext()) });
    a.play('sfx.bumper');
    a.setRoll(1, 1000, 100);
    a.music('normal');
    a.update(16);
    a.dispose();
  });

  test('nothing plays before unlock(), and nothing is queued', async () => {
    const { fake, audio, created } = setup();
    await audio.preload();
    audio.play('sfx.bumper');
    audio.handlePhys({ type: 'hit', step: 0, element: null, kind: 'wall', speed: 2000, x: 10, y: 10 });
    audio.setRoll(1, 2000, 100);
    expect(created()).toBe(0);
    await audio.unlock();
    expect(created()).toBe(1);
    expect(fake.playedSources()).toHaveLength(0);
    expect(fake.state).toBe('running');
  });

  test('unlock plays a one-sample silent buffer and builds the bus graph', async () => {
    const { fake, audio } = await ready();
    const silent = fake.sources.find((s) => s.buffer?.length === 1);
    expect(silent?.startedAt).toBe(0);
    expect(fake.compressors).toHaveLength(1);
    expect(fake.compressors[0]?.threshold.value).toBe(-10);
    expect(fake.compressors[0]?.ratio.value).toBe(4);
    expect(fake.compressors[0]?.connections).toContain(fake.destination);
    const g = audio.engine.graph;
    expect(fakeGain(g?.master).connections).toContain(fake.compressors[0]);
    for (const bus of [g?.mech, g?.sfx, g?.music]) expect(fakeGain(bus).connections).toContain(g?.master);
    await audio.unlock();
    expect(fake.compressors).toHaveLength(1);
  });

  test('cue files are fetched from assetBase/audio/<cue>.wav', async () => {
    const { urls, audio } = await ready();
    expect(urls).toContain('assets/audio/sfx.bumper.wav');
    expect(audio.cueSource('sfx.bumper')).toBe('file');
  });

  test('a missing file falls back to synthCue and still plays', async () => {
    const { fake, audio } = await ready(false);
    expect(audio.cueSource('sfx.bumper')).toBe('fallback');
    audio.play('sfx.bumper');
    const played = fake.playedSources();
    expect(played).toHaveLength(1);
    // Fallback length is 160 ms; decoded fakes are 1 s.
    expect(played[0]?.buffer?.duration).toBeCloseTo(0.16, 3);
  });

  test('an undecodable file falls back as well', async () => {
    const s = setup();
    s.fake.failDecode = true;
    await s.audio.preload();
    await s.audio.unlock();
    expect(s.audio.cueSource('sfx.knocker')).toBe('fallback');
    s.audio.play('sfx.knocker');
    expect(s.fake.playedSources()).toHaveLength(1);
  });

  test('a file fetched after unlock is decoded and used', async () => {
    const s = setup();
    await s.audio.unlock();
    s.audio.play('sfx.gate');
    await s.audio.preload();
    s.fake.currentTime = 1;
    s.audio.play('sfx.gate');
    const [first, second] = s.fake.playedSources();
    expect(first?.buffer?.duration).toBeCloseTo(0.07, 3);
    expect(second?.buffer?.duration).toBe(1);
  });
});

describe('voices', () => {
  test('pan follows x', async () => {
    const { fake, audio } = await ready();
    const cases: [number, number][] = [
      [0, -0.7],
      [514, 0.7],
      [257, 0],
      [-200, -0.7],
      [900, 0.7],
      [128.5, -0.35],
    ];
    cases.forEach(([x, pan], i) => {
      fake.currentTime = i;
      audio.play('sfx.ball.wall', { x });
      expect(fake.panners.at(-1)?.pan.value).toBeCloseTo(pan, 9);
    });
    fake.currentTime = 99;
    audio.play('sfx.ball.wall');
    expect(fake.panners.at(-1)?.pan.value).toBe(0);
  });

  test('rate and gain are varied slightly per trigger', async () => {
    const { fake, audio } = await ready();
    for (let i = 0; i < 20; i++) {
      fake.currentTime = i;
      audio.play('sfx.sling', { gain: 0.5, rate: 2 });
    }
    const rates = fake.playedSources().map((s) => s.playbackRate.value);
    const gains = fake.gains.slice(-20).map((g) => g.gain.value);
    for (const r of rates) expect(Math.abs(r / 2 - 1)).toBeLessThanOrEqual(0.04);
    for (const g of gains) {
      const db = 20 * Math.log10(g / 0.5);
      expect(Math.abs(db)).toBeLessThanOrEqual(1.5 + 1e-9);
    }
    expect(new Set(rates).size).toBeGreaterThan(10);
  });

  test('30 ms retrigger guard per cue', async () => {
    const { fake, audio } = await ready();
    audio.play('sfx.bumper');
    fake.currentTime = 0.02;
    audio.play('sfx.bumper');
    audio.play('sfx.sling');
    expect(fake.playedSources()).toHaveLength(2);
    fake.currentTime = 0.031;
    audio.play('sfx.bumper');
    expect(fake.playedSources()).toHaveLength(3);
  });

  test('at most 3 voices per cue; the oldest is faded out over 10 ms', async () => {
    const { fake, audio } = await ready();
    for (let i = 0; i < 4; i++) {
      fake.currentTime = i * 0.04;
      audio.play('sfx.bumper');
    }
    const played = fake.playedSources();
    expect(played).toHaveLength(4);
    expect(audio.engine.voices?.activeCount('sfx.bumper')).toBe(3);
    expect(played[0]?.stoppedAt).toBeCloseTo(0.12 + 0.01, 9);
    expect(played[1]?.stoppedAt).toBeNull();
  });

  test('at most 24 voices in total; the oldest is stolen', async () => {
    const { fake, audio } = await ready();
    const cues: CueId[] = [
      'sfx.bumper',
      'sfx.sling',
      'sfx.standup',
      'sfx.rollover',
      'sfx.spinner',
      'sfx.gate',
      'sfx.drop.down',
      'sfx.trough',
    ];
    for (let round = 0; round < 3; round++) {
      fake.currentTime = round * 0.05;
      for (const cue of cues) audio.play(cue);
    }
    expect(audio.engine.voices?.activeCount()).toBe(MAX_VOICES);
    fake.currentTime = 0.2;
    audio.play('sfx.knocker');
    expect(audio.engine.voices?.activeCount()).toBe(MAX_VOICES);
    const played = fake.playedSources();
    expect(played).toHaveLength(25);
    expect(played[0]?.stoppedAt).toBeCloseTo(0.21, 9);
    expect(played.slice(1).every((s) => s.stoppedAt === null)).toBe(true);
  });

  test('finished voices disconnect their nodes', async () => {
    const { fake, audio } = await ready();
    audio.play('sfx.bumper');
    const src = fake.playedSources()[0];
    src?.end();
    expect(src?.disconnected).toBe(true);
  });
});

describe('buses', () => {
  test('mechanical cues go to mech, others to sfx', async () => {
    const { fake, audio } = await ready();
    const g = audio.engine.graph;
    audio.play('sfx.ball.wall');
    expect(fake.panners.at(-1)?.connections).toContain(g?.mech);
    audio.play('sfx.bumper');
    expect(fake.panners.at(-1)?.connections).toContain(g?.sfx);
  });

  test('setVolume: sfx controls mech and sfx, values set before unlock apply', async () => {
    const s = setup();
    s.audio.setVolume('music', 0.3);
    await s.audio.unlock();
    const g = s.audio.engine.graph;
    expect(fakeGain(g?.music).gain.value).toBe(0.3);
    s.audio.setVolume('sfx', 0.5);
    s.audio.setVolume('master', 0.8);
    expect(fakeGain(g?.mech).gain.value).toBe(0.5);
    expect(fakeGain(g?.sfx).gain.value).toBe(0.5);
    expect(fakeGain(g?.master).gain.value).toBe(0.8);
  });

  test('stingers duck the music by 8 dB for their duration', async () => {
    const { fake, audio } = await ready();
    fake.currentTime = 2;
    audio.play('sting.jackpot');
    const duck = fakeGain(audio.engine.graph?.duck).gain;
    const dur = 1 / (fake.playedSources()[0]?.playbackRate.value ?? 1);
    const ramps = duck.events.filter((e) => e.kind === 'linear');
    expect(ramps[0]?.value).toBeCloseTo(DUCK_GAIN, 9);
    expect(DUCK_GAIN).toBeCloseTo(0.398, 3);
    expect(ramps[0]?.time).toBeCloseTo(2.05, 9);
    expect(ramps[1]?.value).toBe(1);
    expect(ramps[1]?.time).toBeCloseTo(2 + dur + 0.3, 9);
    // A mechanical cue does not duck.
    const before = duck.events.length;
    audio.play('sfx.bumper');
    expect(duck.events.length).toBe(before);
  });
});

describe('handlePhys', () => {
  test('a wall hit plays sfx.ball.wall panned by x with the speed gain', async () => {
    const { fake, audio } = await ready();
    audio.handlePhys({ type: 'hit', step: 0, element: null, kind: 'wall', speed: 3000, x: 514, y: 10 });
    expect(fake.playedSources()).toHaveLength(1);
    expect(fake.panners.at(-1)?.pan.value).toBeCloseTo(0.7, 9);
    const g = fake.gains.at(-1)?.gain.value ?? 0;
    expect(g).toBeGreaterThan(10 ** (-1.5 / 20) - 1e-9);
    audio.handlePhys({ type: 'hit', step: 0, element: null, kind: 'bumper', speed: 3000, x: 10, y: 10 });
    expect(fake.playedSources()).toHaveLength(1);
  });
});

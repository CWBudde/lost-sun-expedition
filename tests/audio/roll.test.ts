import { describe, expect, test } from 'vitest';
import { MAX_ROLL_VOICES, RollVoices } from '../../src/audio/roll';
import { asContext, asNode, FakeAudioContext, FakeNode } from './fakeContext';

function setup() {
  const fake = new FakeAudioContext();
  const roll = new RollVoices(asContext(fake), asNode(new FakeNode()));
  return { fake, roll };
}

describe('roll', () => {
  test('filter and gain targets follow speed, smoothed with a 40 ms time constant', () => {
    const { fake, roll } = setup();
    roll.setRoll(1, 2000, 257);
    const filter = fake.filters[0];
    const gain = fake.gains[0];
    const src = fake.sources[0];
    expect(filter?.type).toBe('bandpass');
    expect(src?.loop).toBe(true);
    expect(src?.buffer?.duration).toBeCloseTo(2, 5);
    const f = filter?.frequency.last('target');
    expect(f?.value).toBeCloseTo(300 + 2200 * 0.5, 6);
    expect(f?.timeConstant).toBe(0.04);
    const g = gain?.gain.last('target');
    expect(g?.value).toBeCloseTo(0.25 * (2000 / 3000) ** 2, 9);
    expect(g?.timeConstant).toBe(0.04);
    expect(fake.panners[0]?.pan.last('target')?.value).toBeCloseTo(0, 9);

    roll.setRoll(1, 9000, 0);
    expect(filter?.frequency.last('target')?.value).toBe(2500);
    expect(gain?.gain.last('target')?.value).toBe(0.25);
    expect(fake.sources).toHaveLength(1);
  });

  test('speed 0 fades out and the voice is released after 1 s of silence', () => {
    const { fake, roll } = setup();
    roll.setRoll(1, 1500, 100);
    fake.currentTime = 1;
    roll.setRoll(1, 0, 100);
    expect(fake.gains[0]?.gain.last('target')?.value).toBe(0);
    fake.currentTime = 1.5;
    roll.tick();
    expect(roll.count()).toBe(1);
    fake.currentTime = 2.01;
    roll.tick();
    expect(roll.count()).toBe(0);
    expect(fake.sources[0]?.stoppedAt).not.toBeNull();
    expect(fake.sources[0]?.disconnected).toBe(true);
  });

  test('rolling again cancels the release', () => {
    const { fake, roll } = setup();
    roll.setRoll(1, 1500, 100);
    roll.setRoll(1, 0, 100);
    fake.currentTime = 0.5;
    roll.setRoll(1, 800, 100);
    fake.currentTime = 3;
    roll.tick();
    expect(roll.count()).toBe(1);
  });

  test('at most four voices; a silent one is reused for a new ball', () => {
    const { roll } = setup();
    for (let b = 1; b <= 6; b++) roll.setRoll(b, 1000, 200);
    expect(roll.count()).toBe(MAX_ROLL_VOICES);
    roll.setRoll(2, 0, 200);
    roll.setRoll(7, 1000, 200);
    expect(roll.count()).toBe(MAX_ROLL_VOICES);
  });

  test('speed 0 for an unknown ball creates nothing', () => {
    const { fake, roll } = setup();
    roll.setRoll(3, 0, 100);
    expect(fake.sources).toHaveLength(0);
  });
});

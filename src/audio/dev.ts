// Manual listening page (audio-dev.html); not part of the game bundle.
import type { MusicTrack } from '../core/ids';
import { ALL_CUES, WebGameAudio } from './index';

const audio = new WebGameAudio();
const TRACKS: MusicTrack[] = ['none', 'attract', 'normal', 'mission', 'multiball', 'wizard'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (e instanceof HTMLButtonElement) e.type = 'button';
  e.textContent = text;
  return e;
}

function byId(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing`);
  return e;
}

const cueButtons = ALL_CUES.map((cue) => {
  const b = el('button', cue);
  b.addEventListener('click', () => {
    audio.play(cue, { x: 257 });
    refresh();
  });
  byId('cues').append(b);
  return { cue, b };
});

function refresh(): void {
  for (const { cue, b } of cueButtons) {
    const src = audio.cueSource(cue);
    b.className = src === 'pending' ? '' : src;
    b.title = src;
  }
}

const trackButtons = TRACKS.map((track) => {
  const b = el('button', track);
  b.addEventListener('click', () => {
    audio.music(track);
    for (const t of trackButtons) t.classList.toggle('active', t === b);
  });
  byId('music').append(b);
  return b;
});

function slider(name: string, min: number, max: number, value: number, on: (v: number) => void): void {
  const label = el('label', `${name} `);
  const input = el('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String((max - min) / 100);
  input.value = String(value);
  const out = el('span', String(value));
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = String(Math.round(v * 100) / 100);
    on(v);
  });
  label.append(input, out);
  byId('sliders').append(label);
}

slider('master', 0, 1, 1, (v) => audio.setVolume('master', v));
slider('sfx', 0, 1, 1, (v) => audio.setVolume('sfx', v));
slider('music', 0, 1, 1, (v) => audio.setVolume('music', v));
slider('roll (mm/s)', 0, 5000, 0, (v) => audio.setRoll(1, v, 257));

void audio.preload().then(refresh);

byId('unlock').addEventListener('click', async () => {
  await audio.unlock();
  byId('status').textContent = 'unlocked';
  refresh();
});

const frame = (now: number): void => {
  audio.update(now);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

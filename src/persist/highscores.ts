import { loadJson, saveJson } from './storage';

export interface ScoreEntry {
  name: string;
  score: number;
}

const KEY = 'highscores';
const MAX = 5;

function clean(list: unknown): ScoreEntry[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((e): e is ScoreEntry => typeof e?.name === 'string' && Number.isFinite(e?.score))
    .map((e) => ({ name: e.name.slice(0, 3).toUpperCase(), score: Math.floor(e.score) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX);
}

/** Stored high scores, or undefined when none were saved yet (the rules then use their defaults). */
export function loadHighScores(): ScoreEntry[] | undefined {
  const list = clean(loadJson<unknown>(KEY, null));
  return list.length > 0 ? list : undefined;
}

export function addHighScore(current: readonly ScoreEntry[], entry: ScoreEntry): ScoreEntry[] {
  const next = clean([...current, entry]);
  saveJson(KEY, next);
  return next;
}

import { msToSteps } from '../core/units';
import type { RulesCore } from './context';
import { sortScores } from './state';

export const GAME_OVER_MS = 5_000;
export const ATTRACT_PAGE_MS = 3_000;
/** High-score entry confirms by itself after this long without input. */
export const ENTRY_TIMEOUT_MS = 60_000;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Rank 0..4 the score would take in the table, or -1 if it does not qualify. */
export function qualifyingRank(scores: readonly { score: number }[], score: number): number {
  const i = scores.findIndex((h) => score > h.score);
  if (i >= 0) return i;
  return scores.length < 5 && score > 0 ? scores.length : -1;
}

/** After the last ball: HISCORE_ENTRY if the score qualifies, else GAME_OVER. */
export function endGame(core: RulesCore): void {
  const rank = qualifyingRank(core.state.highScores, core.state.score);
  if (rank < 0) {
    enterGameOver(core);
    return;
  }
  core.setFlow('hiscore');
  core.state.entry = {
    letters: [],
    current: 'A',
    rank,
    timeoutStep: core.step + msToSteps(ENTRY_TIMEOUT_MS),
  };
  core.sound('sting.hiscore');
  showEntry(core);
}

function showEntry(core: RulesCore): void {
  const e = core.state.entry;
  if (!e) return;
  const initials = `${e.letters.join('')}${e.current}`.padEnd(3, '_');
  // Timed rather than ms 0 so the critical-priority scene cannot outlive the entry.
  core.dmd('hiscoreEntry', { initials, pos: e.letters.length, score: core.state.score }, 3, ENTRY_TIMEOUT_MS);
}

/** Flipper presses change the letter under the cursor. */
export function entryLetter(core: RulesCore, dir: -1 | 1): void {
  const e = core.state.entry;
  if (!e) return;
  const i = LETTERS.indexOf(e.current);
  e.current = LETTERS[(i + dir + LETTERS.length) % LETTERS.length] ?? 'A';
  e.timeoutStep = core.step + msToSteps(ENTRY_TIMEOUT_MS);
  showEntry(core);
}

/** The plunge button confirms the letter; the third one finishes the entry. */
export function entryConfirm(core: RulesCore): void {
  const e = core.state.entry;
  if (!e) return;
  e.letters.push(e.current);
  e.timeoutStep = core.step + msToSteps(ENTRY_TIMEOUT_MS);
  if (e.letters.length >= 3) {
    finishEntry(core);
    return;
  }
  e.current = 'A';
  showEntry(core);
}

function finishEntry(core: RulesCore): void {
  const s = core.state;
  const e = s.entry;
  if (!e) return;
  const name = e.letters.join('').slice(0, 3);
  core.effect({ type: 'hiscore', name, score: s.score });
  s.highScores = sortScores([...s.highScores, { name, score: s.score }]);
  s.entry = null;
  enterGameOver(core);
}

function enterGameOver(core: RulesCore): void {
  core.setFlow('gameOver');
  core.dmd('gameOver', { score: core.state.score }, 3, GAME_OVER_MS);
  core.sound('sting.gameover');
  core.music('none');
}

export function enterAttract(core: RulesCore): void {
  core.setFlow('attract');
  core.state.ballNo = 0;
  core.state.attractPage = 0;
  core.music('attract');
  showAttractPage(core);
}

function showAttractPage(core: RulesCore): void {
  const s = core.state;
  const pages = s.highScores.length + 2;
  const page = s.attractPage % pages;
  const hs = s.highScores[page - 1];
  if (page === 0) core.dmd('attractTitle', {}, 0, 0);
  else if (hs) core.dmd('attractScores', { rank: page, name: hs.name, score: hs.score }, 0, 0);
  else core.dmd('attractStart', {}, 0, 0);
  s.attractNextStep = core.step + msToSteps(ATTRACT_PAGE_MS);
}

export function tickEndgame(core: RulesCore): void {
  const s = core.state;
  if (s.flow === 'attract' && core.step >= s.attractNextStep) {
    s.attractPage = (s.attractPage + 1) % (s.highScores.length + 2);
    showAttractPage(core);
  } else if (s.flow === 'gameOver' && core.step >= s.flowStep + msToSteps(GAME_OVER_MS)) {
    enterAttract(core);
  } else if (s.flow === 'hiscore' && s.entry && core.step >= s.entry.timeoutStep) {
    while (s.entry && s.entry.letters.length < 3) entryConfirm(core);
  }
}

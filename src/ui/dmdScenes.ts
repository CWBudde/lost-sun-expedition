import type { DmdArgs, GameView } from '../core/events';
import type { DmdSceneId, ModeId } from '../core/ids';
import { DMD_H, DMD_W, type DmdBuffer } from '../core/types';
import { drawTextCentered, fillCircle, fillRect, formatScore, hline, line, rect, vline } from './dmdDraw';
import { drawTextClipped, FONT_BIG, FONT_SMALL, type Font, measureText } from './dmdFont';
import { drawMissionIcon, MISSION_ICONS } from './dmdIcons';

export type SceneDraw = (buf: DmdBuffer, args: DmdArgs, view: GameView, tMs: number) => void;

/** Widest line that is drawn centred; anything wider falls back to the small font, then scrolls. */
const FIT_W = 124;
const SCROLL_PX_PER_MS = 40 / 1000;
const SCROLL_GAP = 24;
const WIPE_MS = 300;

const MISSION_NAMES: readonly string[] = ['JUNGLE CROSSING', 'DESERT DIG', 'BIPLANE RUN', 'IDOL CHAMBER'];
const MISSION_MODES: readonly ModeId[] = ['mission.jungle', 'mission.dig', 'mission.biplane', 'mission.idol'];
/** Mission durations in seconds, from docs/table-design.md, for the timer bar's full length. */
const MISSION_SECS = [40, 40, 30, 45] as const;

/** Wider letter spacing for the subtitle on the title page. */
const FONT_SMALL_WIDE: Font = { ...FONT_SMALL, spacing: 3 };

function str(args: DmdArgs, key: string, fallback: string): string {
  const v = args[key];
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'string' && v.trim() !== '') return v;
  return fallback;
}

function num(args: DmdArgs, key: string): number | undefined {
  const v = args[key];
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** 2 Hz blink: on for 250 ms, off for 250 ms, starting on. */
function blinkOn(tMs: number): boolean {
  return Math.floor(tMs / 250) % 2 === 0;
}

/**
 * Draws one line centred on `cx` with its top at `top`. Uses `prefer` if the text fits in `maxW`,
 * otherwise the small font (vertically centred in the big font's slot), and if that is still too
 * wide, a marquee scrolling left at 40 px/s inside the line's slot.
 */
function fitLine(
  buf: DmdBuffer,
  text: string,
  cx: number,
  top: number,
  tMs: number,
  prefer: Font,
  maxW = FIT_W,
  shade = 3,
): void {
  if (prefer !== FONT_SMALL && measureText(prefer, text) <= maxW) {
    drawTextCentered(buf, prefer, text, cx, top, shade);
    return;
  }
  const y = prefer === FONT_SMALL ? top : top + Math.floor((prefer.height - FONT_SMALL.height) / 2);
  const w = measureText(FONT_SMALL, text);
  if (w <= maxW) {
    drawTextCentered(buf, FONT_SMALL, text, cx, y, shade);
    return;
  }
  const left = Math.round(cx - maxW / 2 - 2);
  const right = Math.round(cx + maxW / 2 + 2);
  const period = w + SCROLL_GAP;
  const x = left + 2 - (Math.floor(Math.max(0, tMs) * SCROLL_PX_PER_MS) % period);
  drawTextClipped(buf, FONT_SMALL, text, x, y, shade, left, right);
  drawTextClipped(buf, FONT_SMALL, text, x + period, y, shade, left, right);
}

/** Title over a value, both big; the title alone is centred vertically. */
function titleValue(buf: DmdBuffer, title: string, value: string | null, tMs: number): void {
  if (value === null) {
    fitLine(buf, title, 64, 8, tMs, FONT_BIG);
    return;
  }
  fitLine(buf, title, 64, 0, tMs, FONT_BIG);
  fitLine(buf, value, 64, 17, tMs, FONT_BIG);
}

function pointsText(args: DmdArgs, key: string): string | null {
  const v = num(args, key);
  return v === undefined ? null : formatScore(v);
}

/** Left-to-right reveal over WIPE_MS with a bright leading edge. */
function wipe(buf: DmdBuffer, tMs: number): void {
  if (tMs >= WIPE_MS) return;
  const edge = Math.floor((Math.max(0, tMs) / WIPE_MS) * DMD_W);
  for (let y = 0; y < DMD_H; y++) buf.fill(0, y * DMD_W + edge, (y + 1) * DMD_W);
  vline(buf, edge, 0, DMD_H, 3);
  vline(buf, edge + 1, 0, DMD_H, 2);
}

/** One big centred word in a frame. */
function banner(buf: DmdBuffer, text: string, tMs: number, frameShade: number): void {
  rect(buf, 0, 0, DMD_W, DMD_H, frameShade);
  fitLine(buf, text, 64, 8, tMs, FONT_BIG);
}

function missionIndex(args: DmdArgs, view: GameView): number {
  const n = num(args, 'n');
  if (n !== undefined) return Math.min(4, Math.max(1, Math.round(n))) - 1;
  const fromMode = view.mode === null ? -1 : MISSION_MODES.indexOf(view.mode);
  return Math.max(fromMode, 0);
}

function missionName(args: DmdArgs, view: GameView): string {
  const n = missionIndex(args, view);
  return str(args, 'name', MISSION_NAMES[n] ?? 'MISSION');
}

function missionTotalSecs(args: DmdArgs, view: GameView, secs: number): number {
  const total = num(args, 'total');
  if (total !== undefined && total > 0) return total;
  const name = str(args, 'name', '').toUpperCase();
  let idx = MISSION_NAMES.indexOf(name);
  if (idx < 0 && view.mode !== null) idx = MISSION_MODES.indexOf(view.mode);
  const known = MISSION_SECS[idx];
  return known !== undefined ? Math.max(known, secs) : Math.max(30, secs);
}

/** Up-pointing arrow, 7 dots tall, tip at (cx, top). */
function arrowUp(buf: DmdBuffer, cx: number, top: number, shade: number): void {
  for (let r = 0; r < 4; r++) hline(buf, cx - r, top + r, 2 * r + 1, shade);
  fillRect(buf, cx - 1, top + 4, 3, 3, shade);
}

/** Bright band sweeping across shade-2 dots in rows [y0, y1), once every `periodMs`. */
function shine(buf: DmdBuffer, tMs: number, y0: number, y1: number, periodMs: number): void {
  const band = 8;
  const x0 = Math.floor(((tMs % periodMs) / periodMs) * (DMD_W + 4 * band)) - 2 * band;
  for (let y = y0; y < y1; y++) {
    for (let x = Math.max(0, x0); x < Math.min(DMD_W, x0 + band); x++) {
      const i = y * DMD_W + x;
      if (buf[i] === 2) buf[i] = 3;
    }
  }
}

const sceneScore: SceneDraw = (buf, _args, view, tMs) => {
  fitLine(buf, formatScore(view.score), 64, 2, tMs, FONT_BIG);
  if (view.ballNo > 0) drawTextCentered(buf, FONT_SMALL, `BALL ${view.ballNo}`, 64, 23);
};

const scenePlunge: SceneDraw = (buf, args, _view, tMs) => {
  drawTextCentered(buf, FONT_SMALL, 'PLUNGE FOR THE', 64, 0);
  const centers = [40, 64, 88] as const;
  const letters = ['S', 'U', 'N'] as const;
  for (let i = 0; i < 3; i++) drawTextCentered(buf, FONT_BIG, letters[i] ?? '', centers[i] ?? 64, 9);
  const lane = num(args, 'lane');
  if (lane !== undefined && lane >= 1 && lane <= 3) {
    arrowUp(buf, centers[Math.round(lane) - 1] ?? 64, 25, blinkOn(tMs) ? 3 : 1);
  }
};

const sceneSkillShot: SceneDraw = (buf, args, _view, tMs) => {
  titleValue(buf, 'SKILL SHOT', pointsText(args, 'points'), tMs);
};

const sceneMessage: SceneDraw = (buf, args, _view, tMs) => {
  const text = str(args, 'text', 'LOST SUN');
  const sub = str(args, 'sub', '');
  if (sub === '') {
    fitLine(buf, text, 64, 8, tMs, FONT_BIG);
    return;
  }
  fitLine(buf, text, 64, 1, tMs, FONT_BIG);
  fitLine(buf, sub, 64, 22, tMs, FONT_SMALL);
};

const sceneMissionStart: SceneDraw = (buf, args, view, tMs) => {
  const n = missionIndex(args, view);
  const icon = MISSION_ICONS[n];
  if (icon) drawMissionIcon(buf, icon, Math.floor(tMs / 250) % 2, 3, 4);
  vline(buf, 29, 2, 28, 1);
  drawTextCentered(buf, FONT_SMALL, `MISSION ${n + 1}`, 79, 2);
  fitLine(buf, missionName(args, view), 79, 13, tMs, FONT_BIG, 92);
};

const sceneMissionStatus: SceneDraw = (buf, args, view, tMs) => {
  fitLine(buf, missionName(args, view), 64, 0, tMs, FONT_SMALL);
  const secs = Math.max(0, num(args, 'secs') ?? view.modeMs / 1000);
  const total = missionTotalSecs(args, view, secs);
  rect(buf, 2, 10, 100, 7, 2);
  if (secs > 5 || blinkOn(tMs)) fillRect(buf, 4, 12, Math.round((96 * secs) / total), 3, 3);
  drawTextCentered(buf, FONT_SMALL, String(Math.ceil(secs)), 115, 10);
  const shots = Math.max(0, Math.round(num(args, 'shots') ?? view.modeShotsLeft));
  drawTextCentered(buf, FONT_SMALL, shots === 1 ? '1 SHOT' : `${shots} SHOTS`, 64, 23);
};

const sceneMissionDone: SceneDraw = (buf, args, view, tMs) => {
  fitLine(buf, `${missionName(args, view)} COMPLETE`, 64, 1, tMs, FONT_SMALL);
  const pts = pointsText(args, 'points');
  fitLine(buf, pts ?? 'COMPLETE', 64, 13, tMs, FONT_BIG);
};

const sceneMissionFail: SceneDraw = (buf, args, view, tMs) => {
  fitLine(buf, missionName(args, view), 64, 0, tMs, FONT_BIG);
  if (blinkOn(tMs)) fitLine(buf, 'TIME UP', 64, 17, tMs, FONT_BIG);
};

const sceneLock: SceneDraw = (buf, args, view, tMs) => {
  const n = Math.round(num(args, 'n') ?? Math.max(1, view.ballsLocked));
  banner(buf, `LOCK ${n}`, tMs, 1);
};

const sceneMultiball: SceneDraw = (buf, args, _view, tMs) => {
  fitLine(buf, str(args, 'name', 'MULTIBALL'), 64, 0, tMs, FONT_BIG);
  const cx = 64;
  const cy = 26;
  hline(buf, 0, cy, 52, 1);
  hline(buf, 77, cy, 51, 1);
  // A quarter turn per second; the 8 rays repeat every eighth of a turn.
  const a0 = (Math.max(0, tMs) / 1000) * (Math.PI / 2);
  for (let k = 0; k < 8; k++) {
    const a = a0 + (k * Math.PI) / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    line(buf, cx + c * 6, cy + s * 6, cx + c * 10, cy + s * 10, k % 2 === 0 ? 3 : 2);
  }
  fillCircle(buf, cx, cy, 4, 3);
};

const sceneJackpot: SceneDraw = (buf, args, _view, tMs) => {
  titleValue(buf, 'JACKPOT', pointsText(args, 'points'), tMs);
  wipe(buf, tMs);
};

const sceneSuperJackpot: SceneDraw = (buf, args, _view, tMs) => {
  titleValue(buf, 'SUPER JACKPOT', pointsText(args, 'points'), tMs);
  wipe(buf, tMs);
};

const sceneBallSaved: SceneDraw = (buf, _args, _view, tMs) => {
  banner(buf, 'BALL SAVED', tMs, blinkOn(tMs) ? 3 : 1);
};

const sceneKickback: SceneDraw = (buf, _args, _view, tMs) => {
  banner(buf, 'KICKBACK', tMs, 1);
};

const sceneExtraBall: SceneDraw = (buf, _args, _view, tMs) => {
  banner(buf, 'EXTRA BALL', tMs, 2);
};

const sceneDanger: SceneDraw = (buf, args, _view, tMs) => {
  fitLine(buf, 'DANGER', 64, 2, tMs, FONT_BIG, FIT_W, blinkOn(tMs) ? 3 : 2);
  const n = Math.max(1, Math.round(num(args, 'n') ?? 1));
  drawTextCentered(buf, FONT_SMALL, `WARNING ${n}`, 64, 23);
};

const sceneTilt: SceneDraw = (buf, _args, _view, tMs) => {
  rect(buf, 0, 0, DMD_W, DMD_H, 3);
  rect(buf, 2, 2, DMD_W - 4, DMD_H - 4, 1);
  fitLine(buf, 'TILT', 64, 8, tMs, FONT_BIG);
};

const sceneBonus: SceneDraw = (buf, args, _view, tMs) => {
  const label = str(args, 'label', 'BONUS');
  const value = pointsText(args, 'value');
  const total = pointsText(args, 'total');
  const first = value === null ? label : `${label} ${value}`;
  if (total === null) {
    fitLine(buf, first, 64, 8, tMs, FONT_BIG);
    return;
  }
  fitLine(buf, first, 64, 2, tMs, FONT_SMALL);
  fitLine(buf, total, 64, 14, tMs, FONT_BIG);
};

const sceneHiscoreEntry: SceneDraw = (buf, args, view, tMs) => {
  drawTextCentered(buf, FONT_SMALL, 'ENTER INITIALS', 64, 0);
  const initials = str(args, 'initials', '___');
  const pos = Math.min(2, Math.max(0, Math.round(num(args, 'pos') ?? 0)));
  for (let i = 0; i < 3; i++) {
    const cx = 12 + 14 * i;
    const ch = initials.charAt(i);
    if (ch === '' || ch === '_' || ch === ' ') fillRect(buf, cx - 4, 22, 9, 3, 1);
    else drawTextCentered(buf, FONT_BIG, ch, cx, 10);
    if (i === pos && blinkOn(tMs)) fillRect(buf, cx - 5, 27, 11, 2, 3);
  }
  const score = num(args, 'score') ?? view.score;
  fitLine(buf, formatScore(score), 92, 14, tMs, FONT_SMALL, 66);
};

const sceneAttractTitle: SceneDraw = (buf, _args, _view, tMs) => {
  fitLine(buf, 'LOST SUN', 64, 0, tMs, FONT_BIG, FIT_W, 2);
  shine(buf, tMs, 0, 15, 2500);
  hline(buf, 0, 17, DMD_W, 1);
  drawTextCentered(buf, FONT_SMALL_WIDE, 'EXPEDITION', 64, 21);
};

const sceneAttractScores: SceneDraw = (buf, args, _view, tMs) => {
  const rank = Math.max(1, Math.round(num(args, 'rank') ?? 1));
  drawTextCentered(buf, FONT_SMALL, rank === 1 ? 'GRAND CHAMPION' : `HIGH SCORE ${rank}`, 64, 1);
  hline(buf, 20, 10, 88, 1);
  const name = str(args, 'name', '---');
  fitLine(buf, `${name} ${formatScore(num(args, 'score') ?? 0)}`, 64, 14, tMs, FONT_BIG);
};

const sceneAttractStart: SceneDraw = (buf, _args, _view, tMs) => {
  if (blinkOn(tMs)) fitLine(buf, 'PRESS START', 64, 3, tMs, FONT_BIG);
  drawTextCentered(buf, FONT_SMALL, 'FREE PLAY', 64, 23, 2);
};

const sceneGameOver: SceneDraw = (buf, args, view, tMs) => {
  titleValue(buf, 'GAME OVER', formatScore(num(args, 'score') ?? view.score), tMs);
};

export const SCENES: Record<DmdSceneId, SceneDraw> = {
  score: sceneScore,
  plunge: scenePlunge,
  skillShot: sceneSkillShot,
  message: sceneMessage,
  missionStart: sceneMissionStart,
  missionStatus: sceneMissionStatus,
  missionDone: sceneMissionDone,
  missionFail: sceneMissionFail,
  lock: sceneLock,
  multiball: sceneMultiball,
  jackpot: sceneJackpot,
  superJackpot: sceneSuperJackpot,
  ballSaved: sceneBallSaved,
  kickback: sceneKickback,
  extraBall: sceneExtraBall,
  danger: sceneDanger,
  tilt: sceneTilt,
  bonus: sceneBonus,
  hiscoreEntry: sceneHiscoreEntry,
  attractTitle: sceneAttractTitle,
  attractScores: sceneAttractScores,
  attractStart: sceneAttractStart,
  gameOver: sceneGameOver,
};

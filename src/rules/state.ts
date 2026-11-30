import type { ModeId } from '../core/ids';

/**
 * Top-level game flow, following the state machine in docs/table-design.md. GAME_START and DRAIN
 * are instantaneous transitions and have no flow value of their own.
 */
export type Flow = 'attract' | 'ballReady' | 'skillWindow' | 'play' | 'bonus' | 'hiscore' | 'gameOver';

export interface HighScore {
  readonly name: string;
  readonly score: number;
}

export interface BonusLine {
  label: string;
  value: number;
  /** Running total shown next to the line. */
  total: number;
}

export interface BonusCount {
  lines: BonusLine[];
  /** Index of the next line to show; lines.length means "award and continue". */
  next: number;
  nextStep: number;
  award: number;
}

export interface HiscoreEntry {
  /** Confirmed letters so far (0..3). */
  letters: string[];
  /** Letter currently under the cursor, 'A'..'Z'. */
  current: string;
  /** Rank 0..4 the score will take. */
  rank: number;
  /** Entry auto-confirms at this step if the player walks away. */
  timeoutStep: number;
}

/** Step value meaning "never happened"; far enough in the past that every window test fails. */
export const NEVER = -1e12;

export type Triple<T> = [T, T, T];

/** All mutable rules state. Modes read and write it through `RulesContext.state`. */
export interface GameState {
  flow: Flow;
  /** Step at which `flow` was entered. */
  flowStep: number;

  // --- game ---
  score: number;
  /** 1..3 during a game, 0 in attract. */
  ballNo: number;
  /** Shoot-again balls waiting to be played. */
  extraBalls: number;
  /** `lamp.map.extraball`: the Map Room awards an extra ball. */
  extraBallLit: boolean;
  /** The extra ball may be lit only once per game. */
  extraBallLitThisGame: boolean;

  // --- tilt ---
  tilted: boolean;
  tiltMeter: number;
  tiltWarnings: number;

  // --- balls ---
  /** spawnBall effects emitted - drained events - removeBall effects. Held balls count. */
  ballsInPlay: number;
  /** A playfield switch (anything but sw.shooter) has closed this ball. */
  playStarted: boolean;
  /** Ball save covers drains up to this step plus the 2 s grace; NEVER when off. */
  ballSaveEndStep: number;

  // --- skill shot ---
  /** Flashing top lane 1..3 chosen before the plunge. */
  skillLane: number;
  /** End of the 5 s skill window (set when sw.shooter opens). */
  skillWindowEndStep: number;
  skillShotsThisGame: number;

  // --- base features ---
  /** 1..6, reset each ball. */
  bonusX: number;
  /** Lit S-U-N top lanes. */
  topLit: Triple<boolean>;
  /** Bumper hits this game; level = floor(hits / 30), max 4. */
  bumperHits: number;
  /** Spinner scores 2,500 until this step (20 s after sw.inlane.l). */
  spinnerWindowEndStep: number;
  kickbackLit: boolean;
  /** Spinner spins since the kickback was used (relights at 40). */
  kickbackSpins: number;
  /** Combo chain length (0 = last shot did not combo). */
  comboChain: number;
  /** Step of the last ramp or counted orbit. */
  lastShotStep: number;
  /** Last close of sw.orbit.l / sw.orbit.r, for the 3 s de-duplication. */
  orbitCloseStep: [number, number];

  // --- per-ball counters (bonus) ---
  rampsThisBall: number;
  orbitsThisBall: number;
  /** Standups plus drop targets. */
  targetsThisBall: number;

  // --- shared with modes ---
  /** D, I, G standup letters lit. */
  dig: Triple<boolean>;
  /** `lamp.map.ready`: DIG completed, the Map Room starts a mission. */
  mapReady: boolean;
  /** Sun Gate drop targets currently down. */
  dropsDown: Triple<boolean>;
  /** `lamp.vault`: the bank was completed and the Vault locks the next ball. */
  lockLit: boolean;
  ballsLocked: number;
  missionsDone: [boolean, boolean, boolean, boolean];
  multiballsPlayed: number;
  wizardReady: boolean;
  activeMode: ModeId | null;
  /** Step at which the active mode times out; 0 when untimed. Shifted while a saucer holds a ball. */
  modeEndsAtStep: number;
  /** Shots still needed in the active mode (shown on the HUD). */
  modeShotsLeft: number;

  // --- end of ball / end of game / attract ---
  bonus: BonusCount | null;
  entry: HiscoreEntry | null;
  /** Sorted descending, at most 5. */
  highScores: HighScore[];
  attractPage: number;
  attractNextStep: number;
}

export const DEFAULT_HIGH_SCORES: readonly HighScore[] = [
  { name: 'MQL', score: 5_000_000 },
  { name: 'TKE', score: 4_000_000 },
  { name: 'SUN', score: 3_000_000 },
  { name: 'MAP', score: 2_000_000 },
  { name: 'RVR', score: 1_000_000 },
];

export function createGameState(highScores: readonly HighScore[] = DEFAULT_HIGH_SCORES): GameState {
  const s: GameState = {
    flow: 'attract',
    flowStep: 0,
    score: 0,
    ballNo: 0,
    extraBalls: 0,
    extraBallLit: false,
    extraBallLitThisGame: false,
    tilted: false,
    tiltMeter: 0,
    tiltWarnings: 0,
    ballsInPlay: 0,
    playStarted: false,
    ballSaveEndStep: NEVER,
    skillLane: 1,
    skillWindowEndStep: NEVER,
    skillShotsThisGame: 0,
    bonusX: 1,
    topLit: [false, false, false],
    bumperHits: 0,
    spinnerWindowEndStep: NEVER,
    kickbackLit: false,
    kickbackSpins: 0,
    comboChain: 0,
    lastShotStep: NEVER,
    orbitCloseStep: [NEVER, NEVER],
    rampsThisBall: 0,
    orbitsThisBall: 0,
    targetsThisBall: 0,
    dig: [false, false, false],
    mapReady: false,
    dropsDown: [false, false, false],
    lockLit: false,
    ballsLocked: 0,
    missionsDone: [false, false, false, false],
    multiballsPlayed: 0,
    wizardReady: false,
    activeMode: null,
    modeEndsAtStep: 0,
    modeShotsLeft: 0,
    bonus: null,
    entry: null,
    highScores: sortScores(highScores),
    attractPage: 0,
    attractNextStep: 0,
  };
  return s;
}

/** Reset everything for a new game; high scores survive. */
export function resetForGame(s: GameState): void {
  const highScores = s.highScores;
  Object.assign(s, createGameState(highScores));
  s.highScores = highScores;
  s.ballNo = 1;
  s.kickbackLit = true;
}

/** Reset the per-ball state before a ball is served. */
export function resetForBall(s: GameState): void {
  s.tilted = false;
  s.tiltMeter = 0;
  s.tiltWarnings = 0;
  s.playStarted = false;
  s.ballSaveEndStep = NEVER;
  s.skillWindowEndStep = NEVER;
  s.bonusX = 1;
  s.spinnerWindowEndStep = NEVER;
  s.comboChain = 0;
  s.lastShotStep = NEVER;
  s.orbitCloseStep = [NEVER, NEVER];
  s.rampsThisBall = 0;
  s.orbitsThisBall = 0;
  s.targetsThisBall = 0;
  s.bonus = null;
}

export function sortScores(list: readonly HighScore[]): HighScore[] {
  return [...list].sort((a, b) => b.score - a.score).slice(0, 5);
}

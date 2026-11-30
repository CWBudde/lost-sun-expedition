/** Identifier conventions shared by the table definition, physics, rules, renderer and art. */

/** A switch the rules can see, e.g. `sw.ramp.made`. */
export type SwitchId = `sw.${string}`;
/** A controllable light: insert `lamp.*`, general illumination `gi.*`, flasher `flash.*`. */
export type LampId = `lamp.${string}` | `gi.${string}` | `flash.${string}`;
/** A table element, e.g. `el.flipper.l`. */
export type ElementId = `el.${string}`;
/** A named ball spawn point, e.g. `spawn.plunger`. */
export type SpawnId = `spawn.${string}`;
/** Balls are numbered from 1 in the order they are spawned. */
export type BallId = number;

/** Surface materials; restitution and friction per material live in PhysicsParams. */
export type MaterialId = 'steel' | 'wood' | 'rubber' | 'flipperRubber' | 'plastic';

/** Player-facing actions, produced by every input source. */
export type Action = 'flipL' | 'flipR' | 'plunge' | 'nudgeL' | 'nudgeR' | 'nudgeUp' | 'start' | 'pause';

export type ModeId =
  | 'mission.jungle'
  | 'mission.dig'
  | 'mission.biplane'
  | 'mission.idol'
  | 'multiball'
  | 'wizard';

export type MusicTrack = 'none' | 'attract' | 'normal' | 'mission' | 'multiball' | 'wizard';

/** Sound cues. `sfx.*` are mechanical sounds, `sting.*` musical stingers. */
export type CueId =
  | 'sfx.flipper.up'
  | 'sfx.flipper.down'
  | 'sfx.plunger.pull'
  | 'sfx.plunger.release'
  | 'sfx.sling'
  | 'sfx.bumper'
  | 'sfx.drop.down'
  | 'sfx.drop.reset'
  | 'sfx.standup'
  | 'sfx.rollover'
  | 'sfx.spinner'
  | 'sfx.saucer.in'
  | 'sfx.saucer.kick'
  | 'sfx.ramp.enter'
  | 'sfx.gate'
  | 'sfx.ball.wall'
  | 'sfx.ball.rubber'
  | 'sfx.ball.metal'
  | 'sfx.ball.ball'
  | 'sfx.kickback'
  | 'sfx.drain'
  | 'sfx.trough'
  | 'sfx.knocker'
  | 'sfx.tilt.warn'
  | 'sfx.tilt'
  | 'sfx.vault.open'
  | 'sfx.bonus.tick'
  | 'sting.skill'
  | 'sting.mission.start'
  | 'sting.mission.done'
  | 'sting.mission.fail'
  | 'sting.lock'
  | 'sting.multiball'
  | 'sting.jackpot'
  | 'sting.super'
  | 'sting.extraball'
  | 'sting.gameover'
  | 'sting.hiscore';

/** Dot-matrix display scenes. The rules choose a scene and its args; `ui/dmd` draws it. */
export type DmdSceneId =
  | 'score'
  | 'plunge'
  | 'skillShot'
  | 'message'
  | 'missionStart'
  | 'missionStatus'
  | 'missionDone'
  | 'missionFail'
  | 'lock'
  | 'multiball'
  | 'jackpot'
  | 'superJackpot'
  | 'ballSaved'
  | 'kickback'
  | 'extraBall'
  | 'danger'
  | 'tilt'
  | 'bonus'
  | 'hiscoreEntry'
  | 'attractTitle'
  | 'attractScores'
  | 'attractStart'
  | 'gameOver';

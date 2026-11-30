# DMD scenes: contract between rules and display

The rules emit `{ type: 'dmd', scene, args, priority, ms }` effects (`src/core/events.ts`); `ui/dmd`
draws them. `ms: 0` means "show until replaced by a scene of equal or higher priority". When a timed
scene ends, the display falls back to the last `ms: 0` scene, or to `score` if there is none.
Numbers are passed raw; the display formats them with thousands separators.

Priorities: 0 status (score, missionStatus, attract pages), 1 info (lane/target messages), 2 awards
(jackpot, missionDone, lock), 3 critical (tilt, danger, ballSaved, hiscoreEntry, bonus).

| Scene | Args | Shows |
| --- | --- | --- |
| `score` | none; reads `GameView.score`, `ballNo` | big score, "BALL n" small |
| `plunge` | `lane` 1..3 | "PLUNGE FOR THE SUN", arrow under letter S/U/N |
| `skillShot` | `points` | "SKILL SHOT" + points |
| `message` | `text`, optional `sub` | one or two centred lines |
| `missionStart` | `n` 1..4, `name` | title card with 2-frame icon (1 bridge, 2 shovel, 3 biplane, 4 idol) |
| `missionStatus` | `name`, `secs`, `shots` | name, timer bar (secs of total), "n SHOTS" |
| `missionDone` | `name`, `points` | "name COMPLETE" + points |
| `missionFail` | `name` | "name" + "TIME UP" |
| `lock` | `n` 1..2 | "LOCK n" |
| `multiball` | `name` | name with rotating sun disc |
| `jackpot` | `points` | "JACKPOT" + points, wipe |
| `superJackpot` | `points` | "SUPER JACKPOT" + points, wipe |
| `ballSaved` | none | "BALL SAVED" |
| `kickback` | none | "KICKBACK" |
| `extraBall` | none | "EXTRA BALL" |
| `danger` | `n` warning count | "DANGER" |
| `tilt` | none | "TILT" |
| `bonus` | `label`, `value`, `total` | bonus count line + running total |
| `hiscoreEntry` | `initials` (3 chars, `_` = unset), `pos` 0..2, `score` | "ENTER INITIALS", cursor at pos |
| `attractTitle` | none | "LOST SUN EXPEDITION" |
| `attractScores` | `rank`, `name`, `score` | one high-score line |
| `attractStart` | none | "PRESS START" blinking |
| `gameOver` | `score` | "GAME OVER" + score |

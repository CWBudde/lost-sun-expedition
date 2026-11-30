# Lost Sun Expedition: table design

Original table. In 1934 survey pilot and cartographer Marta Quill flies a mail biplane into an
unmapped river basin to find the Sun Vault of Tamar-Ke (an invented culture). No names, characters,
layouts or art from existing tables, films or games.

Units: mm, origin bottom-left, x right, y up-table. Playfield 514 x 1067, incline 6.5°, ball
diameter 27. The main field is mirrored about x = 239. **(T)** marks values expected to change in
tuning; `src/table/tables/expedition.ts` is authoritative once it exists.

## Layout

| Element | Geometry |
| --- | --- |
| Left wall | x 0-10 |
| Shooter lane | x 474-506, y 60-940; inner wall x 468-474 |
| Orbit arch, outer | centre (239,819), R 229, 0-180°, apex y 1048 |
| Orbit arch, inner | R 195; left part 180°→105°, right part 0°→35°; channel 34 wide |
| Shooter exit | lane top curves left on R 50, enters the arch through one-way gate at arch angle 42-52° (T) |
| Plunger | rest tip (490,95), launch speed up to 3200 mm/s (T) |
| Left outlane / divider / inlane | x 10-42 / 42-47 / 47-84, divider y 205-335 |
| Right inlane / divider / outlane | x 394-431 / 431-436 / 436-468 |
| Inlane guides | left (47,205)→(132,162); right (431,205)→(346,162) |
| Drain | opening x 160-318 at y 60 |
| Flippers | pivots L (146,150), R (332,150); length 78; tip radius 6; rest -30° / 210°, up +27° / 153° (T) |
| Slingshots | left (84,335),(84,228),(136,205), kicking face first→last vertex; right mirrored; kick 1400 mm/s (T) |
| Kickback | left outlane at (26,150), fires +y at 2400 mm/s (T) |
| Pop bumpers | (318,850), (382,815), (330,775); skirt Ø76; kick 1200 mm/s (T) |
| Top lanes S-U-N | centres x 285, 330, 375 at y 935; guides at x 262, 308, 353, 398, y 915-960 (T) |
| Left orbit | lane x 10-44, mouth y 610 |
| Right orbit | lane x 434-468, mouth y 610; spinner at (451,720) |
| Map Room saucer | (92,705), cup Ø30; eject heading -62° at 1600 mm/s (T) |
| Rope Bridge ramp | mouth centre (158,655), width 46, heading 100°; z=55 by y 800; left U-turn centre (104,930) R 48; wire return along x=64 from y 930 to 345; drops into left inlane at (65,340) (T) |
| Sun Gate drop bank | three 26-wide targets at (211,735), (239,735), (267,735), facing -y; side walls (195,735)-(205,815) and (283,735)-(273,815) |
| Vault saucer (lock) | (239,792); eject heading -100° at 1500 mm/s (T) |
| Vault toy | stone sun disc above the vault; rotates 90° and glows when the bank is down |
| DIG standups | (304,668), (326,648), (348,628), face normal 250° (T) |

Flow: the plunge enters the arch counter-clockwise and plunge strength chooses the top lane, which
feeds the bumpers; bumpers exit toward DIG and the right flipper. Left flipper hits right orbit and
spinner, DIG, bumper gap, Sun Gate/vault. Right flipper hits left orbit, Map Room, ramp, Sun
Gate/vault. A fast orbit loops the arch and returns down the other side; slow balls fall into the
top lanes. The ramp returns to the left inlane, setting up the right orbit (ramp→orbit combo).

## Switches

| Id | Position |
| --- | --- |
| `sw.shooter` | (490,120) |
| `sw.outlane.l`, `sw.inlane.l`, `sw.inlane.r`, `sw.outlane.r` | (26,270), (65,270), (413,270), (452,270) |
| `sw.sling.l`, `sw.sling.r` | kicking faces |
| `sw.bumper.1..3` | bumpers in the order listed |
| `sw.top.1..3` | top lanes at y 935 (S, U, N) |
| `sw.orbit.l`, `sw.orbit.r` | (27,700), (451,800) |
| `sw.spinner` | (451,720) |
| `sw.ramp.enter`, `sw.ramp.made` | (156,690), (64,880) |
| `sw.saucer.map`, `sw.saucer.vault` | in the cups |
| `sw.drop.1..3` | drop targets |
| `sw.standup.d`, `sw.standup.i`, `sw.standup.g` | standups |

Drains arrive as the physics `drained` event, not as a switch. Tilt comes from nudge actions.

## Lamps

| Id | Position |
| --- | --- |
| `lamp.shootagain` | (239,70) |
| `lamp.kickback` | (26,215) |
| `lamp.inlane.l`, `lamp.inlane.r` | (65,235), (413,235) |
| `lamp.bonusx.2..6` | x 199, 219, 239, 259, 279 at y 215 |
| `lamp.mission.1..4` | (185,330), (221,345), (257,345), (293,330) |
| `lamp.wizard` | (239,375) |
| `lamp.orbit.l` | (40,560) |
| `lamp.map.ready`, `lamp.map.extraball` | (112,640), (122,615) |
| `lamp.ramp`, `lamp.ramp.jackpot` | (166,590), (170,565) |
| `lamp.drop.1..3` | x 211, 239, 267 at y 700 |
| `lamp.lock.1..3` | x 219, 239, 259 at y 660 |
| `lamp.vault` | (239,630) |
| `lamp.dig.d`, `lamp.dig.i`, `lamp.dig.g` | (290,650), (312,630), (334,610) |
| `lamp.orbit.r`, `lamp.spinner` | (440,560), (446,590) |
| `lamp.top.1..3` | x 285, 330, 375 at y 900 |
| `lamp.bumper.1..3` | bumper caps |
| `gi.lower`, `gi.upper`, `gi.back` | general illumination strings |
| `flash.vault`, `flash.ramp`, `flash.bumpers` | flashers |

Inserts are Ø18 circles, except arrows (22 x 30) and the mission inserts (Ø24).

## Rules

Three balls per game. One mission, multiball or wizard mode runs at a time.

### Scoring

| Event | Points |
| --- | --- |
| Slingshot | 110 |
| Bumper | 1,000; +500 per level, level up every 30 hits, max 3,000 |
| Spinner, per spin | 500; 2,500 for 20 s after `sw.inlane.l` |
| Inlane / outlane | 2,000 / 10,000 |
| Top lane | 3,000 and lights it; flipper presses rotate the lit lanes |
| S-U-N complete | 25,000, bonus X +1, lanes reset |
| Standup | 5,000 and lights its letter |
| DIG complete | 30,000, lights `lamp.map.ready`, letters reset |
| Drop target | 7,500 |
| Sun Gate bank complete | 40,000 and lights the lock (`lamp.vault`) |
| Orbit | 15,000 |
| Ramp (`sw.ramp.made`) | 20,000 |
| Combo | ramp or orbit within 6 s of the previous one: +5,000 per chain step, max +30,000 |
| Saucer | 10,000 |

An orbit counts when `sw.orbit.l` or `sw.orbit.r` closes and the other orbit switch did not close
in the previous 3 s (so a full loop counts once).

### Skill shot

Before the plunge the flippers move one flashing top lane. If that lane is the first top lane hit
within 5 s of `sw.shooter` opening: 75,000 (+25,000 per earlier skill shot this game), bonus X +1.

### Missions

Completing DIG lights the Map Room. `sw.saucer.map` then starts the lowest-numbered uncompleted
mission; the ball is held 2 s for the title card, then ejected. The timer pauses while a ball sits
in a saucer. A timeout ends the mission uncompleted; it can be retried.

| # | Mode id | Name | Time | Shots | Awards |
| --- | --- | --- | --- | --- | --- |
| 1 | `mission.jungle` | Jungle Crossing | 40 s | 3 ramps | 50k, 75k, 100k, +150k complete |
| 2 | `mission.dig` | Desert Dig | 40 s | D, I, G (reset at start), then Map Room | 40k each, 150k complete |
| 3 | `mission.biplane` | Biplane Run | 30 s | 4 orbits, either side; spinner 5,000 per spin | 60k each, +200k complete |
| 4 | `mission.idol` | Idol Chamber | 45 s | 3 drops (reset at start), then Vault | 50k each, 250k complete |

### Lock and multiball

Outside missions, completing the bank lights `lamp.vault`. `sw.saucer.vault` then locks the ball:
it is removed, the lock count goes up, the bank resets, a new ball is auto-plunged. When the lock is
not lit the vault saucer just scores and ejects after 0.5 s. The third lock starts Sun Vault
Multiball: 3 balls released 1.5 s apart, 12 s ball save.

- Jackpots lit on left orbit, ramp and right orbit: 100,000, +25,000 per jackpot collected.
- When all three are collected the Vault is lit for a 500,000 Super Jackpot, then jackpots relight.
- Multiball ends when one ball remains; locks reset to 0.

### Other rules

- **Ball save:** 10 s from the first playfield switch plus 2 s grace; a saved ball is auto-plunged.
- **Kickback:** lit at game start, unlit when used, relit every 40 spinner spins.
- **Extra ball:** lit at the Map Room after the second completed mission, once per game.
- **Tilt:** each nudge adds 1.0 to a meter that decays 0.5/s. A nudge with the meter at 2.0 or
  more gives a warning. The third warning tilts: flippers dead, lamps off, bonus lost, ball drains.
- **Bonus:** (ramps x 5,000 + orbits x 3,000 + targets x 1,000 + completed missions x 25,000) x
  bonus X; X is 1-6 and resets each ball. Counted on the display over at most 4 s; a flipper press
  skips it.
- **Wizard, "Heart of the Sun":** ready when all four missions are completed and one multiball has
  been played. The Map Room starts it: 4 balls, 20 s ball save, every shot 75,000. Collect each of
  orbit L, ramp, Map Room, DIG (any), orbit R and Vault once; the Vault then awards the 2,000,000
  Sun Treasure. Ends at one ball and resets the missions.
- **High scores:** top 5, three initials, defaults 5,000,000 down to 1,000,000.

### State machine

`ATTRACT → GAME_START → BALL_READY → SKILL_WINDOW → PLAY → DRAIN → BONUS → BALL_READY | HISCORE_ENTRY → GAME_OVER → ATTRACT`

`PLAY` has substates `NORMAL`, `MISSION(n)`, `MULTIBALL`, `WIZARD`.

| From | Trigger | To |
| --- | --- | --- |
| NORMAL | map ready and `sw.saucer.map` | MISSION(n) |
| MISSION(n) | complete or timeout | NORMAL |
| NORMAL | third lock | MULTIBALL |
| MULTIBALL | balls in play = 1 | NORMAL |
| NORMAL | wizard ready and `sw.saucer.map` | WIZARD |
| WIZARD | balls in play = 1 | NORMAL |
| any PLAY | third tilt warning | TILTED → DRAIN, no bonus |
| any PLAY | drain with ball save active | same state, auto-plunge |

## Display (128 x 32, amber, 4 shades)

Score with ball number; "PLUNGE FOR THE SUN" with lane arrow; "SKILL SHOT 75,000"; "MAP ROOM OPEN";
mission title cards with a 2-frame icon (bridge, shovel, biplane, idol); mission timer bar with
shots remaining; "LOCK 1", "LOCK 2"; "SUN VAULT MULTIBALL" with a rotating sun disc; "JACKPOT" and
"SUPER JACKPOT" with a wipe; "BALL SAVED", "KICKBACK", "EXTRA BALL", "DANGER", "TILT"; bonus count
lines; high-score entry; attract pages (title, scores, "PRESS START", rules hint).

## Lamp effects

Attract chase bottom to top; radial sun burst from the vault on a jackpot; left/right wipe on a
slingshot; strobe on the shot arrows of the active mission; GI dim during missions; GI off with
flashers on multiball start; all off on tilt; blinking `lamp.shootagain` during ball save; bumper
cap flash on a hit; bonus X ladder fill.

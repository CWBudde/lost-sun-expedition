import type { ElementId, LampId, SpawnId, SwitchId } from '../core/ids';

type Three<T> = readonly [T, T, T];

/** Table elements the rules command. The table definition uses exactly these ids. */
export const EL = {
  flipperL: 'el.flipper.l',
  flipperR: 'el.flipper.r',
  saucerMap: 'el.saucer.map',
  saucerVault: 'el.saucer.vault',
  drops: ['el.drop.1', 'el.drop.2', 'el.drop.3'] as Three<ElementId>,
  kickback: 'el.kickback',
} as const satisfies Record<string, ElementId | Three<ElementId>>;

export const SPAWN_PLUNGER: SpawnId = 'spawn.plunger';

export const SW = {
  shooter: 'sw.shooter',
  outlaneL: 'sw.outlane.l',
  inlaneL: 'sw.inlane.l',
  inlaneR: 'sw.inlane.r',
  outlaneR: 'sw.outlane.r',
  slingL: 'sw.sling.l',
  slingR: 'sw.sling.r',
  bumpers: ['sw.bumper.1', 'sw.bumper.2', 'sw.bumper.3'] as Three<SwitchId>,
  top: ['sw.top.1', 'sw.top.2', 'sw.top.3'] as Three<SwitchId>,
  orbitL: 'sw.orbit.l',
  orbitR: 'sw.orbit.r',
  spinner: 'sw.spinner',
  rampEnter: 'sw.ramp.enter',
  rampMade: 'sw.ramp.made',
  saucerMap: 'sw.saucer.map',
  saucerVault: 'sw.saucer.vault',
  drops: ['sw.drop.1', 'sw.drop.2', 'sw.drop.3'] as Three<SwitchId>,
  /** D, I, G in that order. */
  standups: ['sw.standup.d', 'sw.standup.i', 'sw.standup.g'] as Three<SwitchId>,
} as const satisfies Record<string, SwitchId | Three<SwitchId>>;

export const LAMP = {
  shootAgain: 'lamp.shootagain',
  kickback: 'lamp.kickback',
  inlaneL: 'lamp.inlane.l',
  inlaneR: 'lamp.inlane.r',
  /** Index 0 is the 2X insert, index 4 the 6X insert. */
  bonusX: [
    'lamp.bonusx.2',
    'lamp.bonusx.3',
    'lamp.bonusx.4',
    'lamp.bonusx.5',
    'lamp.bonusx.6',
  ] as readonly LampId[],
  missions: ['lamp.mission.1', 'lamp.mission.2', 'lamp.mission.3', 'lamp.mission.4'] as readonly [
    LampId,
    LampId,
    LampId,
    LampId,
  ],
  wizard: 'lamp.wizard',
  orbitL: 'lamp.orbit.l',
  mapReady: 'lamp.map.ready',
  mapExtraBall: 'lamp.map.extraball',
  ramp: 'lamp.ramp',
  rampJackpot: 'lamp.ramp.jackpot',
  drops: ['lamp.drop.1', 'lamp.drop.2', 'lamp.drop.3'] as Three<LampId>,
  locks: ['lamp.lock.1', 'lamp.lock.2', 'lamp.lock.3'] as Three<LampId>,
  vault: 'lamp.vault',
  dig: ['lamp.dig.d', 'lamp.dig.i', 'lamp.dig.g'] as Three<LampId>,
  orbitR: 'lamp.orbit.r',
  spinner: 'lamp.spinner',
  top: ['lamp.top.1', 'lamp.top.2', 'lamp.top.3'] as Three<LampId>,
  bumpers: ['lamp.bumper.1', 'lamp.bumper.2', 'lamp.bumper.3'] as Three<LampId>,
  gi: ['gi.lower', 'gi.upper', 'gi.back'] as Three<LampId>,
  flashVault: 'flash.vault',
  flashRamp: 'flash.ramp',
  flashBumpers: 'flash.bumpers',
} as const satisfies Record<string, LampId | readonly LampId[]>;

/** Insert positions from the design doc (mm), used for the attract chase. GI and flashers excluded. */
export const LAMP_POS: ReadonlyArray<readonly [LampId, number, number]> = [
  [LAMP.shootAgain, 239, 70],
  [LAMP.kickback, 26, 215],
  [LAMP.inlaneL, 65, 235],
  [LAMP.inlaneR, 413, 235],
  ...LAMP.bonusX.map((id, i) => [id, 199 + 20 * i, 215] as const),
  [LAMP.missions[0], 185, 330],
  [LAMP.missions[1], 221, 345],
  [LAMP.missions[2], 257, 345],
  [LAMP.missions[3], 293, 330],
  [LAMP.wizard, 239, 375],
  [LAMP.orbitL, 40, 560],
  [LAMP.mapReady, 112, 640],
  [LAMP.mapExtraBall, 122, 615],
  [LAMP.ramp, 166, 590],
  [LAMP.rampJackpot, 170, 565],
  ...LAMP.drops.map((id, i) => [id, 211 + 28 * i, 700] as const),
  ...LAMP.locks.map((id, i) => [id, 219 + 20 * i, 660] as const),
  [LAMP.vault, 239, 630],
  [LAMP.dig[0], 290, 650],
  [LAMP.dig[1], 312, 630],
  [LAMP.dig[2], 334, 610],
  [LAMP.orbitR, 440, 560],
  [LAMP.spinner, 446, 590],
  ...LAMP.top.map((id, i) => [id, 285 + 45 * i, 900] as const),
  [LAMP.bumpers[0], 318, 850],
  [LAMP.bumpers[1], 382, 815],
  [LAMP.bumpers[2], 330, 775],
];

/** Every lamp the base rules drive (inserts and GI; flashers are fired as `flasher` effects). */
export const ALL_LAMPS: readonly LampId[] = [...LAMP_POS.map(([id]) => id), ...LAMP.gi];

/** Playfield x (mm) of each switch, for stereo panning of its sound. */
export const SWITCH_X: Readonly<Partial<Record<SwitchId, number>>> = {
  [SW.shooter]: 490,
  [SW.outlaneL]: 26,
  [SW.inlaneL]: 65,
  [SW.inlaneR]: 413,
  [SW.outlaneR]: 452,
  // Slingshot kicking faces run x 84..136 (left), mirrored about x = 239.
  [SW.slingL]: 110,
  [SW.slingR]: 368,
  [SW.bumpers[0]]: 318,
  [SW.bumpers[1]]: 382,
  [SW.bumpers[2]]: 330,
  [SW.top[0]]: 285,
  [SW.top[1]]: 330,
  [SW.top[2]]: 375,
  [SW.orbitL]: 27,
  [SW.orbitR]: 451,
  [SW.spinner]: 451,
  [SW.rampEnter]: 156,
  [SW.rampMade]: 64,
  [SW.saucerMap]: 92,
  [SW.saucerVault]: 239,
  [SW.drops[0]]: 211,
  [SW.drops[1]]: 239,
  [SW.drops[2]]: 267,
  [SW.standups[0]]: 304,
  [SW.standups[1]]: 326,
  [SW.standups[2]]: 348,
};

export const SAUCER_X: Readonly<Record<string, number>> = {
  [EL.saucerMap]: 92,
  [EL.saucerVault]: 239,
};

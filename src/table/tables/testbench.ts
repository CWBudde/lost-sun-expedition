import type { TableDef } from '../schema';

/**
 * Test bench: a small closed box with two flippers and one of each device. Physics, renderer and
 * overlay are developed against this table; it is not meant to play well.
 */
export const testbench: TableDef = {
  name: 'testbench',
  layoutVersion: 1,
  width: 400,
  height: 700,
  inclineDeg: 6.5,
  spawns: [
    { id: 'spawn.plunger', at: [378, 60] },
    { id: 'spawn.center', at: [180, 400] },
  ],
  elements: [
    // Outer box; the bottom is open between the flippers (drain).
    {
      id: 'el.wall.outer',
      kind: 'wall',
      material: 'wood',
      pts: [
        [80, 110],
        [10, 150],
        [10, 600],
      ],
    },
    {
      id: 'el.wall.right',
      kind: 'wall',
      material: 'wood',
      pts: [
        [390, 600],
        [390, 40],
        [366, 40],
      ],
    },
    {
      id: 'el.wall.left.low',
      kind: 'wall',
      material: 'wood',
      pts: [
        [10, 150],
        [10, 0],
      ],
    },
    { id: 'el.arc.top', kind: 'arc', center: [200, 600], radius: 190, a0: 0, a1: 180, material: 'steel' },
    // Shooter lane inner wall and the right inlane guide.
    {
      id: 'el.wall.shooter',
      kind: 'wall',
      material: 'steel',
      pts: [
        [366, 40],
        [366, 560],
      ],
    },
    {
      id: 'el.wall.guide.r',
      kind: 'wall',
      material: 'steel',
      pts: [
        [366, 150],
        [280, 110],
      ],
    },
    { id: 'el.gate.shooter', kind: 'gate', a: [366, 560], b: [366, 600] },
    { id: 'el.plunger', kind: 'plunger', rest: [378, 60], radius: 20, dirDeg: 90, switch: 'sw.shooter' },
    {
      id: 'el.flipper.l',
      kind: 'flipper',
      pivot: [88, 100],
      length: 78,
      baseRadius: 9,
      tipRadius: 5.5,
      restDeg: -30,
      upDeg: 27,
      action: 'flipL',
    },
    {
      id: 'el.flipper.r',
      kind: 'flipper',
      pivot: [272, 100],
      length: 78,
      baseRadius: 9,
      tipRadius: 5.5,
      restDeg: 210,
      upDeg: 153,
      action: 'flipR',
    },
    { id: 'el.drain', kind: 'drain', a: [10, 20], b: [366, 20] },
    { id: 'el.bumper.1', kind: 'bumper', center: [200, 500], radius: 30, switch: 'sw.bumper.1' },
    { id: 'el.sling.l', kind: 'sling', a: [40, 300], b: [70, 210], c: [40, 210], switch: 'sw.sling.l' },
    { id: 'el.post.1', kind: 'post', center: [300, 420], radius: 8, material: 'rubber' },
    {
      id: 'el.standup.1',
      kind: 'standup',
      center: [320, 330],
      width: 26,
      normalDeg: 200,
      switch: 'sw.standup.1',
    },
    {
      id: 'el.drops',
      kind: 'dropBank',
      width: 26,
      normalDeg: 270,
      targets: [
        { id: 'el.drop.1', center: [150, 430], switch: 'sw.drop.1' },
        { id: 'el.drop.2', center: [178, 430], switch: 'sw.drop.2' },
      ],
    },
    { id: 'el.rollover.1', kind: 'rollover', center: [100, 560], radius: 8, switch: 'sw.top.1' },
    { id: 'el.spinner.1', kind: 'spinner', a: [14, 420], b: [50, 420], switch: 'sw.spinner' },
    {
      id: 'el.wall.spinnerlane',
      kind: 'wall',
      material: 'steel',
      pts: [
        [54, 380],
        [54, 460],
      ],
    },
    {
      id: 'el.saucer.1',
      kind: 'saucer',
      center: [260, 540],
      radius: 15,
      maxCaptureSpeed: 1500,
      ejectDeg: 250,
      ejectSpeed: 1500,
      switch: 'sw.saucer.1',
    },
    {
      id: 'el.kickback',
      kind: 'kickback',
      center: [26, 180],
      radius: 12,
      dirDeg: 90,
      speed: 2400,
      switch: 'sw.outlane.l',
    },
    {
      id: 'el.insert.1',
      kind: 'insert',
      center: [200, 250],
      shape: 'circle',
      size: [18, 18],
      color: '#ffb030',
      lamp: 'lamp.test.1',
    },
    {
      id: 'el.insert.2',
      kind: 'insert',
      center: [200, 300],
      shape: 'arrow',
      size: [22, 30],
      rotDeg: 90,
      color: '#ff4030',
      lamp: 'lamp.test.2',
    },
  ],
};

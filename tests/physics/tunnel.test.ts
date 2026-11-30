import { describe, expect, test } from 'vitest';
import { createRng, type Rng } from '../../src/core/rng';
import { collideShape, newContact, type StaticShape, shapeBounds } from '../../src/physics/colliders';
import { Grid } from '../../src/physics/grid';

const W = 400;
const H = 700;
const BALL_R = 13.5;
const SPEED = 8000;
const DT = 0.0005;
const STEPS = 20_000;
const SEEDS = 50;
const MARGIN = BALL_R + 5;

function randomObstacle(rng: Rng): StaticShape {
  const kind = rng.int(3);
  if (kind === 0) {
    const len = rng.range(20, 120);
    const ang = rng.range(0, 2 * Math.PI);
    const ax = rng.range(20, W - 20);
    const ay = rng.range(20, H - 20);
    return { type: 'seg', ax, ay, bx: ax + len * Math.cos(ang), by: ay + len * Math.sin(ang) };
  }
  if (kind === 1) {
    const a0 = rng.range(0, 2 * Math.PI);
    return {
      type: 'arc',
      cx: rng.range(0, W),
      cy: rng.range(0, H),
      r: rng.range(30, 150),
      a0,
      a1: a0 + rng.range(0.5, 4),
    };
  }
  return { type: 'circle', cx: rng.range(20, W - 20), cy: rng.range(20, H - 20), r: rng.range(5, 30) };
}

function buildArena(rng: Rng): { shapes: StaticShape[]; grid: Grid<StaticShape> } {
  const shapes: StaticShape[] = [
    { type: 'seg', ax: 0, ay: 0, bx: W, by: 0 },
    { type: 'seg', ax: W, ay: 0, bx: W, by: H },
    { type: 'seg', ax: W, ay: H, bx: 0, by: H },
    { type: 'seg', ax: 0, ay: H, bx: 0, by: 0 },
  ];
  for (let i = 0; i < 30; i++) shapes.push(randomObstacle(rng));
  const grid = new Grid<StaticShape>(W, H);
  for (const s of shapes) grid.insert(s, shapeBounds(s), MARGIN);
  return { shapes, grid };
}

describe('tunnelling', () => {
  test('a ball at top speed never leaves the arena nor stays deep in an obstacle', () => {
    const c = newContact();
    const lo = BALL_R - 0.5;
    const hiX = W - BALL_R + 0.5;
    const hiY = H - BALL_R + 0.5;
    let maxDepth = 0;
    let contacts = 0;

    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRng(seed);
      const { shapes, grid } = buildArena(rng);

      // Rejection-sample a free start position.
      let x = 0;
      let y = 0;
      for (let tries = 0; ; tries++) {
        expect(tries).toBeLessThan(10_000);
        x = rng.range(BALL_R + 1, W - BALL_R - 1);
        y = rng.range(BALL_R + 1, H - BALL_R - 1);
        if (!shapes.some((s) => collideShape(s, x, y, BALL_R, c))) break;
      }
      const dir = rng.range(0, 2 * Math.PI);
      let vx = SPEED * Math.cos(dir);
      let vy = SPEED * Math.sin(dir);

      for (let step = 0; step < STEPS; step++) {
        x += vx * DT;
        y += vy * DT;
        // Pushing out of one shape can push the ball into a neighbour (a wedge), so relax a few
        // passes until no shape overlaps, as the real solver must too.
        for (let pass = 0; pass < 8; pass++) {
          let hit = false;
          for (const s of grid.query(x, y)) {
            if (!collideShape(s, x, y, BALL_R, c)) continue;
            hit = true;
            contacts++;
            x += c.nx * c.depth;
            y += c.ny * c.depth;
            const vn = vx * c.nx + vy * c.ny;
            if (vn < 0) {
              vx -= 2 * vn * c.nx;
              vy -= 2 * vn * c.ny;
            }
          }
          if (!hit) break;
        }
        const sp = Math.hypot(vx, vy);
        vx *= SPEED / sp;
        vy *= SPEED / sp;

        let worst = 0;
        for (const s of grid.query(x, y)) {
          if (collideShape(s, x, y, BALL_R, c) && c.depth > worst) worst = c.depth;
        }
        if (worst > maxDepth) maxDepth = worst;
        // One combined check per step keeps the expect overhead out of the hot loop.
        if (!(x >= lo && x <= hiX && y >= lo && y <= hiY) || worst >= 4.5) {
          throw new Error(
            `seed ${seed} step ${step}: ball at (${x}, ${y}) v=(${vx}, ${vy}), remaining depth ${worst}`,
          );
        }
      }
    }
    expect(maxDepth).toBeLessThan(4.5);
    // Guard against a vacuous pass: the ball must actually have hit things.
    expect(contacts).toBeGreaterThan(SEEDS * 100);
  });
});

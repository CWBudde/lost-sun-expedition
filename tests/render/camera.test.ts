import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { type BallFocus, cameraPose, followWindow } from '../../src/render/camera';
import { framingPoints, machineLayout, tableToWorld } from '../../src/render/layout';
import { testbench } from '../../src/table/tables/testbench';

function project(aspect: number): Vector3[] {
  const { width, height, inclineDeg } = testbench;
  const pose = cameraPose(width, height, aspect, inclineDeg);
  const cam = new PerspectiveCamera(pose.fov, aspect, 20, 30000);
  cam.position.fromArray(pose.position);
  cam.lookAt(new Vector3().fromArray(pose.target));
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return framingPoints(machineLayout(width, height, inclineDeg)).map((p) => p.clone().project(cam));
}

describe('cameraPose', () => {
  for (const [name, aspect] of [
    ['16:9', 16 / 9],
    ['4:3', 4 / 3],
    ['9:19.5', 9 / 19.5],
  ] as const) {
    test(`${name}: playfield corners and display are inside the frustum`, () => {
      for (const p of project(aspect)) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
        expect(p.z).toBeGreaterThan(-1);
        expect(p.z).toBeLessThan(1);
      }
    });
  }

  test('portrait: playfield fills the width and at least 55% of the height', () => {
    const pts = project(9 / 19.5).slice(0, 4);
    const ys = pts.map((p) => p.y);
    const xs = pts.map((p) => p.x);
    expect((Math.max(...ys) - Math.min(...ys)) / 2).toBeGreaterThanOrEqual(0.55);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.6);
  });

  test('landscape looks from the player end toward the back', () => {
    const pose = cameraPose(testbench.width, testbench.height, 16 / 9);
    expect(pose.position[2]).toBeGreaterThan(pose.target[2]);
    expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
    expect(pose.fov).toBeGreaterThan(25);
    expect(pose.fov).toBeLessThan(50);
  });
});

describe('followWindow', () => {
  const H = 1067;
  const ball = (y: number, vy = 0, held = false): BallFocus => ({ y, vy, held });

  test('no free ball gives the overview', () => {
    expect(followWindow(H, [])).toBeNull();
    expect(followWindow(H, [ball(500, 0, true)])).toBeNull();
  });

  test('stays on the table and contains the ball', () => {
    for (let y = 0; y <= H; y += 50) {
      const w = followWindow(H, [ball(y)]);
      if (!w) throw new Error('expected a window');
      expect(w.y0).toBeGreaterThanOrEqual(0);
      expect(w.y1).toBeLessThanOrEqual(H + 1e-9);
      expect(y).toBeGreaterThanOrEqual(w.y0);
      expect(y).toBeLessThanOrEqual(w.y1);
    }
  });

  test('the flipper end is in view while the ball is in the lower 40% of the table', () => {
    expect(followWindow(H, [ball(0.4 * H)])?.y0).toBe(0);
  });

  test('widens for several balls and gives up when they span the table', () => {
    const w = followWindow(H, [ball(100), ball(800)]);
    expect(w && w.y1 - w.y0).toBeGreaterThan(0.62 * H);
    expect(followWindow(H, [ball(50), ball(1000)])).toBeNull();
  });
});

describe('follow pose', () => {
  test('is closer than the overview and keeps the window in the frustum', () => {
    const { width, height, inclineDeg } = testbench;
    for (const aspect of [16 / 9, 9 / 19.5]) {
      const win = { y0: 0, y1: 0.62 * height };
      const pose = cameraPose(width, height, aspect, inclineDeg, win);
      const over = cameraPose(width, height, aspect, inclineDeg);
      const d = (p: typeof pose): number =>
        new Vector3().fromArray(p.position).distanceTo(new Vector3().fromArray(p.target));
      expect(d(pose)).toBeLessThan(d(over));
      const cam = new PerspectiveCamera(pose.fov, aspect, 20, 30000);
      cam.position.fromArray(pose.position);
      cam.lookAt(new Vector3().fromArray(pose.target));
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      const l = machineLayout(width, height, inclineDeg);
      for (const [x, y] of [
        [0, win.y0],
        [width, win.y0],
        [0, win.y1],
        [width, win.y1],
      ] as const) {
        const p = tableToWorld(l, x, y, 0, new Vector3()).project(cam);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
      }
    }
  });
});

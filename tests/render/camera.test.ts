import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { cameraPose } from '../../src/render/camera';
import { framingPoints, machineLayout } from '../../src/render/layout';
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

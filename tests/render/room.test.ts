import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { buildTableScene } from '../../src/render/build';
import { BODY_BOTTOM } from '../../src/render/cabinet';
import { cameraPose } from '../../src/render/camera';
import { machineLayout } from '../../src/render/layout';
import { createMaterials } from '../../src/render/materials';
import { buildRoom, FLOOR_Y } from '../../src/render/room';
import { expedition } from '../../src/table/tables/expedition';
import { testbench } from '../../src/table/tables/testbench';

describe.each([
  ['testbench', testbench],
  ['expedition', expedition],
])('temple room around %s', (_name, def) => {
  const layout = machineLayout(def.width, def.height, def.inclineDeg);
  const m = createMaterials(def, null);
  const room = buildRoom(layout, m);
  room.group.updateMatrixWorld(true);
  const machine = new Box3().setFromObject(buildTableScene(def, layout, m, () => {}).root);

  test('the floor is below the cabinet body and the walls stand clear of the machine', () => {
    expect(FLOOR_Y).toBeLessThan(BODY_BOTTOM);
    const walls = room.group.children.find((o) => o instanceof Mesh && o.material === m.roomWall);
    expect(walls).toBeDefined();
    if (!(walls instanceof Mesh)) return;
    const pos = walls.geometry.getAttribute('position');
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      // Every wall and pillar vertex lies outside the machine's footprint.
      const inside = p.x > machine.min.x && p.x < machine.max.x && p.z > machine.min.z && p.z < machine.max.z;
      expect(inside).toBe(false);
    }
  });

  test('the cameras stay inside the room', () => {
    const bounds = new Box3().setFromObject(room.group);
    for (const aspect of [0.46, 1, 1.6, 2.2]) {
      const pose = cameraPose(def.width, def.height, aspect, def.inclineDeg);
      const [x, , z] = pose.position;
      expect(x).toBeGreaterThan(bounds.min.x);
      expect(x).toBeLessThan(bounds.max.x);
      expect(z).toBeLessThan(bounds.max.z);
    }
  });

  test('the braziers flicker deterministically', () => {
    room.update(1234);
    const a = room.torches.map((l) => l.intensity);
    room.update(5678);
    const b = room.torches.map((l) => l.intensity);
    room.update(1234);
    expect(room.torches.map((l) => l.intensity)).toEqual(a);
    expect(b).not.toEqual(a);
    expect(room.torches.length).toBe(2);
  });
});

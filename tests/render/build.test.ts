import { Box3, Mesh, type Object3D, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import type { WorldSnapshot } from '../../src/core/types';
import { buildTableScene } from '../../src/render/build';
import { machineLayout } from '../../src/render/layout';
import { createMaterials } from '../../src/render/materials';
import type { ElementKind, TableDef } from '../../src/table/schema';
import { testbench } from '../../src/table/tables/testbench';

/** Testbench plus one of each kind it lacks, so every builder runs. */
const everything: TableDef = {
  ...testbench,
  name: 'everything',
  elements: [
    ...testbench.elements,
    {
      id: 'el.ramp',
      kind: 'rampSurface',
      layer: 1,
      halfWidth: 20,
      path: [
        [120, 300],
        [140, 400],
        [160, 500],
      ],
      heights: [0, 30, 50],
    },
    {
      id: 'el.ramp.wall',
      kind: 'wall',
      layer: 1,
      material: 'plastic',
      pts: [
        [100, 300],
        [140, 500],
      ],
    },
    {
      id: 'el.wire',
      kind: 'wireRail',
      layer: 1,
      exitLayer: 0,
      captureRadius: 20,
      path: [
        [160, 500],
        [250, 520],
        [330, 400],
        [340, 200],
      ],
      heights: [50, 55, 40, 10],
    },
    {
      id: 'el.plastic',
      kind: 'plastic',
      z: 40,
      artCell: 0,
      outline: [
        [30, 200],
        [80, 200],
        [60, 260],
      ],
    },
    { id: 'el.flasher', kind: 'flasher', center: [330, 600], lamp: 'flash.test', color: '#ffffff' },
    {
      id: 'el.insert.rect',
      kind: 'insert',
      center: [150, 250],
      shape: 'rect',
      size: [12, 24],
      color: '#30ff60',
      lamp: 'lamp.test.3',
    },
    {
      id: 'el.insert.star',
      kind: 'insert',
      center: [250, 250],
      shape: 'star',
      size: [24, 24],
      color: '#3080ff',
      lamp: 'lamp.test.4',
    },
    { id: 'el.post.steel', kind: 'post', center: [120, 470], radius: 5, material: 'steel' },
    {
      id: 'el.wall.closed',
      kind: 'wall',
      material: 'rubber',
      closed: true,
      pts: [
        [240, 380],
        [270, 380],
        [255, 410],
      ],
    },
  ],
};

/** Kinds that are invisible by design. */
const INVISIBLE: readonly ElementKind[] = ['drain', 'portal'];

const snap: WorldSnapshot = {
  step: 0,
  balls: [
    {
      id: 1,
      x: 200,
      y: 300,
      z: 0,
      vx: 0,
      vy: 0,
      spin: 0,
      layer: 0,
      heldBy: null,
    },
  ],
  flippers: [{ id: 'el.flipper.l', angle: 0.4, omega: 0 }],
  drops: { 'el.drop.1': false },
  spinners: { 'el.spinner.1': 1 },
  plunger: 0.5,
};

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
}

describe.each([
  ['testbench', testbench],
  ['every kind', everything],
])('scene graph for %s', (_name, def) => {
  const layout = machineLayout(def.width, def.height, def.inclineDeg);
  const built = buildTableScene(def, layout, createMaterials(def, null), () => {});
  built.dyn.update(snap, 16);
  built.lamps.update(null, 1000);
  built.root.updateMatrixWorld(true);
  const all = meshes(built.root);

  test('at least one mesh per visible element kind', () => {
    const kinds = new Set(all.flatMap((m) => (m.userData.kinds as string[] | undefined) ?? []));
    const wanted = new Set(def.elements.map((e) => e.kind).filter((k) => !INVISIBLE.includes(k)));
    for (const k of wanted) expect(kinds, k).toContain(k);
    expect(kinds).toContain('cabinet');
    expect(kinds).toContain('playfield');
  });

  test('no NaN positions and every bounding box is near the table', () => {
    const sane = new Box3(
      new Vector3(-200, -600, -def.height - 500),
      new Vector3(def.width + 200, def.height + 600, 300),
    );
    const box = new Box3();
    for (const m of all) {
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.array.length; i++) expect(Number.isFinite(pos.array[i])).toBe(true);
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      expect(bb).not.toBeNull();
      if (!bb) continue;
      box.copy(bb).applyMatrix4(m.matrixWorld);
      expect(sane.containsBox(box), `${String(m.userData.kinds)} ${JSON.stringify(box)}`).toBe(true);
    }
  });
});

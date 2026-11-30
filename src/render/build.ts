import { Group } from 'three';
import type { TableDef } from '../table/schema';
import { DynamicScene } from './dynamicMeshes';
import { LampController } from './lamps';
import type { MachineLayout } from './layout';
import type { Materials } from './materials';
import { buildStatic, type StaticScene } from './staticMeshes';

export interface TableScene {
  root: Group;
  /** Inclined playfield frame: rotated about x through the player end. */
  playfield: Group;
  statics: StaticScene;
  dyn: DynamicScene;
  lamps: LampController;
}

/** Build the whole scene graph for a table. Needs no WebGL context, so it runs in Node too. */
export function buildTableScene(
  def: TableDef,
  layout: MachineLayout,
  m: Materials,
  setGi: (level: number) => void,
): TableScene {
  const root = new Group();
  const playfield = new Group();
  playfield.rotation.x = layout.incline;
  const statics = buildStatic(def, layout, m);
  const dyn = new DynamicScene(def, m);
  const lamps = new LampController(def, m, dyn, setGi);
  playfield.add(statics.table, dyn.group, lamps.group);
  root.add(playfield, statics.level);
  return { root, playfield, statics, dyn, lamps };
}

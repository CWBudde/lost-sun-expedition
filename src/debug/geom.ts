import type { ElementId, SwitchId } from '../core/ids';
import type { ElementDef, FlipperDef, Pt, TableDef } from '../table/schema';

/** A representative point of an element, used for labels and switch flashes. */
export function elementAnchor(el: ElementDef): Pt {
  switch (el.kind) {
    case 'wall': {
      const p = el.pts[0] ?? [0, 0];
      return p;
    }
    case 'arc': {
      const a = ((el.a0 + el.a1) / 2) * (Math.PI / 180);
      return [el.center[0] + el.radius * Math.cos(a), el.center[1] + el.radius * Math.sin(a)];
    }
    case 'post':
    case 'bumper':
    case 'standup':
    case 'rollover':
    case 'saucer':
    case 'kickback':
    case 'insert':
    case 'flasher':
      return el.center;
    case 'flipper':
      return el.pivot;
    case 'plunger':
      return el.rest;
    case 'sling':
      return [(el.a[0] + el.b[0] + el.c[0]) / 3, (el.a[1] + el.b[1] + el.c[1]) / 3];
    case 'spinner':
    case 'gate':
    case 'drain':
    case 'portal':
      return [(el.a[0] + el.b[0]) / 2, (el.a[1] + el.b[1]) / 2];
    case 'dropBank':
      return el.targets[0]?.center ?? [0, 0];
    case 'rampSurface':
    case 'wireRail':
      return el.path[0] ?? [0, 0];
    case 'plastic':
      return el.outline[0] ?? [0, 0];
  }
}

/** Lookups derived once per table definition and shared by every frame. */
export interface TableIndex {
  /** Switch id -> point where a closed switch is flashed. */
  switchPos: Map<SwitchId, Pt>;
  flippers: Map<ElementId, FlipperDef>;
  /** Drop target id -> geometry of its face (centre, unit tangent, half width). */
  drops: Map<string, { center: Pt; tx: number; ty: number; half: number }>;
}

const cache = new WeakMap<TableDef, TableIndex>();

export function tableIndex(def: TableDef): TableIndex {
  const hit = cache.get(def);
  if (hit) return hit;
  const idx: TableIndex = { switchPos: new Map(), flippers: new Map(), drops: new Map() };
  for (const el of def.elements) {
    if (el.kind === 'flipper') idx.flippers.set(el.id, el);
    if (el.kind === 'dropBank') {
      const n = el.normalDeg * (Math.PI / 180);
      for (const t of el.targets) {
        idx.switchPos.set(t.switch, t.center);
        idx.drops.set(t.id, { center: t.center, tx: -Math.sin(n), ty: Math.cos(n), half: el.width / 2 });
      }
      continue;
    }
    if ('switch' in el && el.switch !== undefined) idx.switchPos.set(el.switch, elementAnchor(el));
  }
  cache.set(def, idx);
  return idx;
}

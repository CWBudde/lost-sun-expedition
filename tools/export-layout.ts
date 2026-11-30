/**
 * Writes table/layout.json, the table geometry as plain JSON for the Go art helpers
 * (.claude/skills/gfx-imagegen/tools: guide, inscheck). Run: `bun tools/export-layout.ts` (or
 * `just layout`, which also renders the layout guides).
 *
 * Format: `{ name, layoutVersion, units, width, height, elements: [...] }`. Each element is the
 * table definition object from src/table/tables/expedition.ts serialised as is (see
 * src/table/schema.ts): `id`, `kind`, `layer` (0 when omitted) and its geometry. All lengths are mm,
 * points are `[x, y]` pairs with the origin bottom-left and +y up-table, angles are degrees
 * counter-clockwise from +x. Walls carry `pts`; arcs `center`, `radius`, `a0`, `a1`; flippers `pivot`,
 * `length`, `baseRadius`, `tipRadius`, `restDeg`, `upDeg`; inserts `center`, `shape`, `size`,
 * `rotDeg`, `lamp`; ramps `path`, `heights`, `halfWidth`. Numbers are rounded to 0.001 mm so the file
 * stays readable. tests/table/layout-export.test.ts fails when the committed file is out of date.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { TableDef } from '../src/table/schema';
import { expedition } from '../src/table/tables/expedition';

export const LAYOUT_PATH = resolve(import.meta.dirname, '../table/layout.json');

const round = (v: number): number => Math.round(v * 1000) / 1000 + 0;

function plain(value: unknown): unknown {
  if (typeof value === 'number') return round(value);
  if (Array.isArray(value)) return value.map(plain);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = plain(v);
    }
    return out;
  }
  return value;
}

/** The layout.json document for a table. */
export function exportLayout(table: TableDef): unknown {
  return {
    name: table.name,
    layoutVersion: table.layoutVersion,
    units: 'mm; points [x, y], origin bottom-left, +y up-table; angles in degrees CCW from +x',
    width: table.width,
    height: table.height,
    elements: table.elements.map((e) => plain({ ...e, layer: e.layer ?? 0 })),
  };
}

export function layoutJson(table: TableDef): string {
  return `${JSON.stringify(exportLayout(table), null, 2)}\n`;
}

const argv1 = process.argv[1];
if (argv1 !== undefined && import.meta.url === pathToFileURL(resolve(argv1)).href) {
  writeFileSync(LAYOUT_PATH, layoutJson(expedition));
  console.log(`wrote ${LAYOUT_PATH} (${expedition.name} v${expedition.layoutVersion})`);
}

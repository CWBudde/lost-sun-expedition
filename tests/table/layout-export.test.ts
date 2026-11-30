import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { expedition } from '../../src/table/tables/expedition';
import { exportLayout, LAYOUT_PATH } from '../../tools/export-layout';

test('table/layout.json is up to date with the table definition (run `just layout`)', () => {
  const committed: unknown = JSON.parse(readFileSync(LAYOUT_PATH, 'utf8'));
  expect(committed).toEqual(exportLayout(expedition));
});

test('layout.json carries the geometry the art helpers read', () => {
  const doc = exportLayout(expedition) as {
    layoutVersion: number;
    elements: { id: string; kind: string; layer: number }[];
  };
  expect(doc.layoutVersion).toBe(expedition.layoutVersion);
  expect(doc.elements).toHaveLength(expedition.elements.length);
  for (const e of doc.elements) expect(typeof e.layer).toBe('number');
  const flipper = doc.elements.find((e) => e.kind === 'flipper') as unknown as Record<string, unknown>;
  for (const k of ['pivot', 'length', 'baseRadius', 'tipRadius', 'restDeg'])
    expect(flipper).toHaveProperty(k);
});

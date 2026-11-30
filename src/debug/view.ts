/**
 * Table (mm, origin bottom-left, +y up) to canvas (px, origin top-left, +y down) mapping.
 * Pure maths so it can be tested headless.
 */
export interface ViewTransform {
  /** Pixels per millimetre. */
  scale: number;
  /** Canvas position of the table's left edge. */
  ox: number;
  /** Canvas position of the table's top edge (table y = tableHeight). */
  oy: number;
  tableHeight: number;
}

/** Uniformly scale the table into the canvas, centred, leaving at least `marginPx` on every side. */
export function fitView(
  tableW: number,
  tableH: number,
  canvasW: number,
  canvasH: number,
  marginPx = 12,
): ViewTransform {
  const availW = Math.max(1, canvasW - 2 * marginPx);
  const availH = Math.max(1, canvasH - 2 * marginPx);
  const scale = Math.min(availW / tableW, availH / tableH);
  return {
    scale,
    ox: (canvasW - tableW * scale) / 2,
    oy: (canvasH - tableH * scale) / 2,
    tableHeight: tableH,
  };
}

export function toCanvas(v: ViewTransform, x: number, y: number): [number, number] {
  return [v.ox + x * v.scale, v.oy + (v.tableHeight - y) * v.scale];
}

export function toTable(v: ViewTransform, cx: number, cy: number): [number, number] {
  return [(cx - v.ox) / v.scale, v.tableHeight - (cy - v.oy) / v.scale];
}

/** Canvas x of a table x, without allocating. */
export function cx(v: ViewTransform, x: number): number {
  return v.ox + x * v.scale;
}

/** Canvas y of a table y, without allocating. */
export function cy(v: ViewTransform, y: number): number {
  return v.oy + (v.tableHeight - y) * v.scale;
}

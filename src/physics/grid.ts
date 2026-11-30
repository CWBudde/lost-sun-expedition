import type { Bounds } from './colliders';

/** Uniform grid over [0,width] x [0,height]. Items are inserted once with their bounds inflated by `margin`. */
export class Grid<T> {
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly cells: T[][];

  constructor(width: number, height: number, cellSize = 32) {
    this.cellSize = cellSize;
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.cells = [];
    for (let i = 0; i < this.cols * this.rows; i++) this.cells.push([]);
  }

  private col(x: number): number {
    const c = Math.floor(x / this.cellSize);
    // NaN falls through both comparisons; map it to cell 0 rather than an invalid index.
    if (!(c >= 0)) return 0;
    return c >= this.cols ? this.cols - 1 : c;
  }

  private row(y: number): number {
    const r = Math.floor(y / this.cellSize);
    if (!(r >= 0)) return 0;
    return r >= this.rows ? this.rows - 1 : r;
  }

  insert(item: T, bounds: Bounds, margin: number): void {
    const c0 = this.col(bounds.minX - margin);
    const c1 = this.col(bounds.maxX + margin);
    const r0 = this.row(bounds.minY - margin);
    const r1 = this.row(bounds.maxY + margin);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        this.cells[r * this.cols + c]?.push(item);
      }
    }
  }

  /** Items whose inflated bounds overlap the cell containing (x,y). Points outside the grid clamp to the border cell. The returned array must not be mutated and is valid until the next insert. */
  query(x: number, y: number): readonly T[] {
    // The index is always in range because col/row clamp; the fallback only satisfies the type checker.
    return this.cells[this.row(y) * this.cols + this.col(x)] ?? [];
  }
}

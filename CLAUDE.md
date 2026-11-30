# Lost Sun Expedition (browser 3D pinball)

TypeScript + three.js, bun, Vite. One original pinball table; rules in `docs/table-design.md`.

## Commands

- `just check` — Biome lint/format check and `tsc --noEmit`. `just fmt` applies formatting.
- `just test` — headless unit tests, one-shot. To run one file: `just test tests/physics/foo.test.ts`.
  Never start the test runner in watch mode (a machine hook blocks it; it has exhausted memory before).
- `just e2e` — Playwright smoke test (builds, serves on :4173, screenshots to `build/e2e/`).
- `just dev` — dev server.

## Conventions

- Units everywhere: mm, seconds, mm/s, radians; table definitions use mm and degrees. Origin
  bottom-left, +y up-table. See `src/core/units.ts`. Physics runs at a fixed 2000 steps/s (`STEP_HZ`);
  game timing is counted in steps, never wall-clock time.
- `src/core` holds the frozen contracts (events, ids, interfaces). Do not change them from a
  feature task; report what is missing instead.
- Import rules are enforced by `tests/arch/imports.test.ts`: `core`, `physics`, `table`, `rules`
  and `sim` are headless (no three.js, DOM, `Math.random`, `Date.now`); only `app` may import
  everything. Use `createRng` from `src/core/rng.ts` for randomness.
- Geometry lives only in `src/table/tables/*.ts`; physics, renderer and art all derive from it.
- TypeScript strict with `noUncheckedIndexedAccess`; no `any`, no non-null `!` unless an invariant
  is stated in a comment. Comments say why, not what.
- All of it is original work: no names, layouts, characters or art from existing pinball tables,
  films or games.

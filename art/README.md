# Art

Art direction and pinned masters for Lost Sun Expedition. The workflow lives in the
`gfx-imagegen` skill (`.claude/skills/gfx-imagegen/SKILL.md`).

| Path | What |
| --- | --- |
| `style.md` | shared preamble, palette, world notes, avoid list, one prompt section per kind |
| `prompts.md` | the prompt kit: one entry per asset (PF1, PF2, BG1, PL1, TY1, CB1, CB2, AP1, BC1, DC1, LG1) |
| `pipeline/gfx.env.example` | template for the git-ignored `pipeline/gfx.env` (gfx machine host, remote dir, codex path) |
| `manifest.json` | every installed master with its sha256, size, source try and the layout version it was painted for |
| `masters/` | picked images, unchanged PNGs `<asset>-v<N>.png`, plus `<asset>.md` with the prompt and notes |

Try loop: (1) assemble a prompt from `style.md` + `prompts.md` and run `gen.sh` on the gfx machine;
(2) measure the try with the Go helpers (`inscheck`, `wstat`, …) before judging it; (3) change the
prompt only for a measured or visible fault; (4) stop after 4 tries per image; (5) record every try
in `build/review/gen-<date>/<group>/review.md` and install the pick with `install.sh`.

Layout guides: `just layout` exports `table/layout.json` from `src/table/tables/expedition.ts` and
renders `build/art/guide-lower.png` (table y 0–771) and `build/art/guide-upper.png` (y 296–1067) at
2 px/mm. A unit test fails when `table/layout.json` is stale. Bumping `layoutVersion` in the table
marks playfield masters painted for an older version as stale.

Runtime textures are derived from the masters in code in a later step (stitching the playfield halves,
cropping, scaling, WebP encoding); masters are never edited in place, so every texture can be rebuilt
from a pinned PNG.

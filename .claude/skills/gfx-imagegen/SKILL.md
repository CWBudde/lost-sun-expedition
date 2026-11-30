---
name: gfx-imagegen
description: Use when generating, regenerating or trying art for the Lost Sun Expedition pinball game (playfield halves, plastics, toys, backglass, cabinet side/front, apron, decals, bumper caps, logo), or when asked to run "imagegen on .20" or "on the gfx machine". Claude cannot make images itself; this runs Codex's built-in image tool over ssh on the owner's gfx machine and covers prompt assembly, layout guides, measuring tries, review records and installing a pick as a pinned master.
---

# Image generation through Codex on the gfx machine

Run from the repo root with `K=.claude/skills/gfx-imagegen`; repo paths (`build/`, `art/`, `table/`)
are relative to the root. The scripts work from any cwd.

## Hard rules

- **Never run a local `codex`.** Images come only from Codex on the owner's gfx machine, through
  `$K/scripts/gen.sh`. Do not write any other runner and do not call `ssh`/`scp` by hand.
- **Nothing on the remote machine is created or deleted without the owner's explicit approval** —
  this includes the first run of `gen.sh` in a session if the owner has not said to go ahead.
- The remote base directory (`GFX_REMOTE_DIR` in `art/pipeline/gfx.env`) may only contain
  `build/review/gen-<date>/`. `gen.sh` refuses when the base directory does not exist and never creates
  it; it only creates `build/review/<gen-dir>/<group>/` inside it.
- At most **three** Codex runs at once on the gfx machine (other agents share it); `gen.sh` waits for a
  free slot. It refuses under 2 GB free remote disk.
- No Python, no ImageMagick (on either machine): the helpers here are Go, standard library only.
- Inserts, lettering, lamps, arrows and the logo text are drawn by the engine; art never contains them
  (LG1 is the one exception and falls back to code lettering).

## Configuration

`art/pipeline/gfx.env` (git-ignored; template `art/pipeline/gfx.env.example`), plain `KEY=value`:
`GFX_HOST` (ssh host), `GFX_REMOTE_DIR` (existing dedicated base directory, absolute or `~/…`),
`GFX_CODEX` (absolute or `~/…` path of codex there), optional `GFX_MAX` (≤ 3). `gen.sh` fails with a
clear message if the file or a key is missing. Nothing about the host is hard-coded in the scripts.

## Runner

```sh
$K/scripts/gen.sh <group>-<NN> <prompt.txt> [ref.png ...]      # e.g. pf1-02; GEN_DIR=gen-YYYY-MM-DD (default today)
GFX_DRY_RUN=1 $K/scripts/gen.sh pf1-01 p.txt build/art/guide-lower.png   # print the remote commands only
```

It first checks that `GFX_REMOTE_DIR` exists remotely (refuses otherwise), refuses an id whose
`<id>.png` exists there or here (suggesting a free id such as `<id>b`; `GEN_FORCE=1` overrides), waits
for a free slot, checks free space, then copies the prompt and refs to
`build/review/$GEN_DIR/<group>/` on the gfx machine and runs
`codex exec --skip-git-repo-check -C <base> -s workspace-write --json -o <id>-last.txt -i <ref>… "<wrapper>" < prompt`.
Back come `<id>.jsonl` and `<id>-last.txt`; the local `<id>.png` is fetched by its exec id from
`~/.codex/generated_images/*/exec-<uuid>.png` and sha-checked (a `WARN` if the remote `<id>.png`
differs; falls back to the remote `<id>.png` with a `WARN` only if no exec image is found). The last
line is `OK <png> <exec-….png>` or `FAILED <id>…` with the log tail. 1–3 min per image: run it with
`run_in_background`, at most three at once. Attachments are numbered in the order given. A dry run
makes no connection and no local writes and ends with `DRY <png> exec-<uuid>.png`.

## Prompt assembly

```sh
$K/scripts/assemble.sh playfield PF1 "Image 1 is the layout guide of this half; take every position from it, do not paint its outlines, grey shapes, hatching or red corner marks." > p.txt
$K/scripts/assemble.sh edit my-edit.txt "Image 1 is the picked backglass; change only …" > p.txt
```

- A full prompt is the `art/style.md` **Preamble** text block, a blank line, the text block of the
  kind (`playfield|backglass|plastics|cabinet|decal`; `$K/scripts/preamble.sh <kind>` prints both), a
  blank line, the entry from `art/prompts.md` **verbatim** (the ```text block after `**<ID> …**`), a
  blank line, then one line naming each attachment by number: what to take from it and what not to copy.
- `edit` prompts (regrade, retouch, extend a pick) are the edit text plus the attachment line only.
- To change an entry for a try, write the edited entry to a file and pass the file instead of the ID.
- House rules (`art/prompts.md` top): scale twice (mm→px and as a fraction of the canvas); explicit
  LANDSCAPE/PORTRAIT and aspect; RGB targets with lit and shaded values; a concrete avoid line; an
  attachment line per image. Transparent items say "alpha zero outside the object, no ground plate, no
  halo, no checkerboard, no cast shadow". Add a previous winner only to lock a palette.

## Playfield specifics

- The table is 514 × 1067 mm, too tall for one 2:3 canvas. It is painted as **two overlapping 2:3
  portrait halves** of 1024×1536: PF1 covers y 0–771, PF2 y 296–1067, overlap 475 mm (946 px).
  PF2 attaches the picked PF1 for continuity. Join with `bin/stitch` (overlap 946, feather 120–200).
- Each half is generated against its **layout guide**: `just layout` exports `table/layout.json` from
  `src/table/tables/expedition.ts` and renders `build/art/guide-lower.png` and `guide-upper.png`
  (2 px/mm, white ground, black collider outlines, grey keep-clear shapes for inserts, saucers and the
  drain gap, light-grey hatching under ramps, red crop marks). Attach the guide as image 1.
- **Inserts and lettering are never part of the art**; the engine draws them. Under each keep-clear
  shape the art must be calm: `bin/inscheck` fails a try with σL\* > 6 in any insert zone.
- The **layout version** the art was painted for is pinned in `art/manifest.json` (`layoutVersion`).
  When `layoutVersion` in the table changes, the playfield masters are stale: re-check them with
  `inscheck` against the new layout and regenerate if inserts or rails moved.

## Measuring

Build once: `$K/tools/build.sh` (each helper has its own `go.mod`; binaries in `$K/bin/`, git-ignored).
Measure every try **before** judging it, then look at it.

| Helper | Use |
| --- | --- |
| `bin/wstat in.png [gx gy]` | mean RGB, L\*, σL\*, a\*, b\*, chroma, hue of opaque pixels; alpha fractions; per grid cell |
| `bin/bbox in.png cols rows` | alpha>128 box, cover and edge contact per sheet cell (item sizes) |
| `bin/axis in.png [px/unit]` | principal axis angle, extent, alpha haze 1–31 %, solid mean RGB (cut-outs) |
| `bin/seam in.png` | wrap-edge vs interior luma step (tileable textures) |
| `bin/tile in.png out.png nx ny down` | repeat a period and downscale, to see repetition |
| `bin/comp in.png out.png r g b` | composite RGBA over a flat colour for viewing |
| `bin/rectcrop in.png out.png x y w h` | crop any rectangle (details, overlap strips) |
| `bin/guide layout.json out.png x0 y0 x1 y1 px/mm` | render a layout guide for a table rectangle |
| `bin/inscheck layout.json art.png x0 y0 x1 y1 [-max-sigma 6]` | real canvas size, px/mm in x and y (anisotropy > 2 % flagged), L\*/σL\*/gradient per insert zone |
| `bin/stitch lower.png upper.png out.png overlapPx featherPx` | join the playfield halves with a cross-fade |
| `bin/cutsheet sheet.png outDir [-alpha 32] [-min-area 400]` | threshold alpha haze, split a sheet into items in reading order |
| `bin/grade in.png out.png -L n [-a n] [-b n] [-contrast f]` | move mean L\*/a\*/b\* to targets, scale L\* contrast |
| `bin/manifest info|add|list|verify …` | sha256 and size of a PNG; the manifest entries (used by install.sh) |

Also record the real canvas size (`bin/manifest info x.png` or `file x.png`).

## Try loop

1. Assemble the prompt, write it to `build/review/$GEN_DIR/<group>/<id>-prompt.txt`, run `gen.sh`.
2. Measure (`inscheck` for playfield halves, `wstat` for colour, `bbox`/`axis` for sheets), look (also
   composited over the playfield colour, or stitched), write the review section.
3. Change the prompt **only** to fix a measured or visible failure, and feed back the measured number
   ("the previous try painted the camp clearing 2× too large; paint it 250 px across").
4. At most **4 tries** per image. Then pick the best, or report that the entry needs another approach.
5. Each try gets a **new id** (`pf1-02`, `pf1-02b`), never `GEN_FORCE=1` for a retry.

## Records

Per image group, `build/review/gen-<date>/<group>/` holds `<id>-prompt.txt`, `<id>.png`, `<id>.jsonl`,
`<id>-last.txt` and a `review.md`:

```markdown
# PF1 Playfield, lower half
Attachments (all tries): image 1 guide-lower.png. Target: 1024x1536 opaque, insert zones σL* <= 6.

## pf1-02 (exec-581f2c30-…)
Change: <what changed in the prompt and why>.
Stats: <real canvas size, px/mm x/y, worst insert zone σL*, wstat means>.
Verdict: reject | second | best. <faults>.

Pick: pf1-03.
```

## Installing a pick (only when the owner asks to commit art)

```sh
GEN_DIR=gen-2026-12-01 $K/scripts/install.sh playfield-lower pf1/pf1-03 section.md
```

It copies the native PNG **unchanged** to `art/masters/<asset>-v<N>.png` (next free N, never
overwrites), appends `{ asset, file, sha256, width, height, layoutVersion, source, installed }` to
`art/manifest.json` through `bin/manifest` (layoutVersion from `table/layout.json`, or
`LAYOUT_VERSION=<n>`), and appends `section.md` plus the prompt (without the shared style text) to
`art/masters/<asset>.md`. `section.md` is a `## v<N> <entry> (YYYY-MM-DD)` heading and a paragraph:
file and short exec id, native size, what it is, measured faults, the attachments, ending "The prompt
was the `art/style.md` Preamble and <Kind> text, then:". `bin/manifest verify art/manifest.json .`
re-checks every pin. Runtime textures (crops, resizes, WebP) are derived from the masters in code
later; the masters themselves are never edited.

## Lessons

- **Sizes come out 1.5–3× too large.** State sizes in px *and* as canvas fractions ("about 1/19 of
  the canvas width"), and feed the measured size back in the next try.
- **Canvases drift** (a 1536×1024 request can come back 1672×941). Say LANDSCAPE or PORTRAIT and the
  aspect explicitly; record the real size in the review (`inscheck` prints px/mm in x and y).
- **Angles drift toward 45°.** Give end-point coordinates and the width:height extent of the subject.
- **Colour and contrast drift.** Grade in code (`bin/grade`) rather than re-prompting for small shifts.
- **Transparent sheets carry alpha haze 1–31 in the gutters.** Threshold alpha when cutting
  (`bin/cutsheet -alpha 32`).
- Name what to avoid concretely once a try shows it.
- **The remote `<id>.png` is not proof of the run's image**: Codex sometimes copies with `cp -n`, so a
  retry under an old id kept the old picture. The exec image is the source of truth; give each try a
  new id (`<id>b`, `<id>c`) rather than `GEN_FORCE=1`.

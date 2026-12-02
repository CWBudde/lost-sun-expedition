# Native desktop build on ThreeRT

The browser build stays the game. This folder runs the same table in a desktop window on
[ThreeRT](https://github.com/meshy-dev/ThreeRT)'s `path` renderer, a wgpu path tracer.

## How it works

- `game.ts` is a ThreeRT game (`defineGame`). Its frame script runs the headless game (`src/sim`,
  `src/rules`, `src/physics`) at the fixed 2000 steps/s inside QuickJS. It also runs the DMD director.
- The scene is not rebuilt for ThreeRT. The browser renderer's own builders (`src/render/build.ts`,
  `room.ts`, `materials.ts`) build the three.js scene graph inside QuickJS. `bridge.ts` then mirrors
  the finished triangles into a `@threert/scene` scene.
  - Each frame, `bridge.sync()` copies transforms, visibility, material colours and emission,
    per-insert lamp colours and point lights.
  - A geometry or table change in `src/` therefore reaches the native build without any work here.
- **Lighting is physical.**
  - One directional key light, in lux, placed like the page's.
  - Lamps, flashers and the torches' flames are emissive surfaces, in nits.
  - The torches' point lights are scaled to candela.
- **Things the browser fakes are dropped**, because the path tracer does them for real or a thin pane
  only adds noise:
  - the blob shadows
  - the insert glow sprites
  - the faint flame glow cards
  - the playfield glass
- **Balls glow faintly** (`ballNits`). A small, fast mirror ball at 1 sample per pixel is otherwise
  smeared away by the live denoiser.
- **The DMD** is a `DataTexture` with 2×2 texels per dot. It is rewritten only when the frame changes.

## Setup

1. Build ThreeRT next to this repo, at `../ThreeRT`, or set `THREERT`:
   ```sh
   cd ../ThreeRT && npm install --ignore-scripts && bun renderer/build.ts
   ```
2. Create the assets. This converts the webp art to png and bakes the procedural canvases (wood, stone
   and relief maps) with headless Chrome through Playwright:
   ```sh
   just native-assets
   ```
   It writes `native/assets/`, which is ignored by git.

## Run

```sh
just native                  # window; dynamic resolution, 60 fps target
just native --scale 0.4      # fixed internal resolution (faster on small GPUs)
just native-still            # path-traced still, two balls placed by still.json
bun native/drive.ts game     # headless: start, plunge, flip; snapshots in native/out/
bun native/drive.ts roll     # headless: drop a ball and snapshot it rolling
```

| Key | Action |
| --- | --- |
| S, 1 | start |
| Space, Enter, Down | plunger: hold and release |
| Left, Shift, Z, A | left flipper |
| Right, /, M, D | right flipper |
| Q, E, W | nudge left, right, up |

`threert-render play` draws no HUD. The score is on the DMD, and `--hud-log` prints it.

## Measured (NVIDIA T550 Laptop, no RT cores, so BVH traversal runs in software; 2026-12-02)

| What | Result |
| --- | --- |
| Cornell box, 720p, 256 spp | 40 M samples/s |
| This table, 720p, 32 spp still | about 3.4 M samples/s (26 k triangles, 3 k emissive triangles) |
| Live, scale 1.0 (720p internal) | GPU about 155 ms, about 6 fps |
| Live, scale 0.5 | GPU about 41 ms, about 23–25 fps; `play` picks this on its own and settles near 16 fps |
| Live, scale 0.4 | GPU about 27 ms, about 37 fps |

The simulation in QuickJS runs at 9 k–25 k steps/s, depending on the balls in play and machine load;
the game needs 2000. That costs 3–12 ms of the frame script's 50 ms budget. The whole frame script
takes about 9 ms median on an idle machine.

**Frame budget.** The runtime aborts a frame script after 50 ms, and an abort mid-step would leave the
physics half-stepped. The frame script therefore stops stepping after 26 ms and carries the remaining
steps over: on a slow frame the game runs slower instead of breaking.

## Not yet / known gaps

- **No sound.** The page synthesises audio with Web Audio. ThreeRT plays files through `audio.play`, so
  native sound needs the cues rendered to files first; `just sfx` already does that for the effects.
- **No follow camera.** The camera is fixed; `CameraRig` supports follow mode, but it is not wired to a
  key yet.
- **The ball smears at speed.** This comes from the live denoiser's history; the glow hides most of it.
- **Plastics are approximations.** Translucent plastics become transmissive `MeshPhysicalMaterial`, a
  stand-in for the page's alpha blending.
- **The ember particles** (`Points`) are not mirrored.

## Releases

`.github/workflows/release.yml` runs release-please on every push to `main`. It keeps a release PR open from the
Conventional Commits (`feat:`, `fix:`, …); merging it tags the version and creates the GitHub release. The workflow
then builds this desktop build for macOS (Apple silicon) and Linux (x86-64) and attaches one archive per platform:

- `bin/threert-render` (ThreeRT at the commit pinned in the workflow, `THREERT_REV`), `presets/`, `game/` (bundle and
  assets), a launcher (`play.command` on macOS, `play.sh` on Linux) and ThreeRT's licence.
- `native/package.sh` makes the archive; it runs the same way locally.
- The macOS build is not signed: clear the quarantine flag once after downloading
  (`xattr -dr com.apple.quarantine <folder>`).

The launchers' settings come from measurements:
- **macOS:** `--scale 0.34 --reconstruction metalfx`. On a Retina display the scale applies to the physical pixels.
  MetalFX's joint denoiser (`metalfx-denoised`) leaves trails behind the ball; ThreeRT's denoiser with MetalFX
  upscaling does not.
- **Linux:** `--scale 0.67 --reconstruction fsr`.

Started by hand (Actions, "Release", Run workflow), the builds run without a release and leave the archives as
workflow artifacts.

# Lost Sun Expedition - task runner

default:
    @just --list

# Start the dev server
dev:
    bun run dev

# Lint, format check and type check
check:
    bun run lint
    bun run typecheck

# Apply formatter and safe lint fixes
fmt:
    bun run format

# Headless unit tests (one-shot, two workers)
test *ARGS:
    bun run test {{ARGS}}

# Browser smoke test
e2e:
    bun run e2e

# Production build into dist/
build:
    bun run build

# Render all procedural sound effects into public/assets/audio
sfx:
    cd tools/sfxgen && go run . -out ../../public/assets/audio

# Export table/layout.json and render the playfield layout guides into build/art/
layout:
    bun tools/export-layout.ts
    bunx biome format --write table/layout.json
    .claude/skills/gfx-imagegen/tools/build.sh >/dev/null
    mkdir -p build/art
    .claude/skills/gfx-imagegen/bin/guide table/layout.json build/art/guide-lower.png 0 0 514 771 2
    .claude/skills/gfx-imagegen/bin/guide table/layout.json build/art/guide-upper.png 0 296 514 1067 2

# Derive runtime textures in public/assets/tex from art/masters
art:
    tools/derive-art.sh

# ThreeRT checkout used by the native desktop build (native/README.md)
threert := env_var_or_default('THREERT', justfile_directory() / '../ThreeRT')

# Native build: convert the art and bake the procedural textures into native/assets
native-assets:
    bun native/bake.ts

# Native build: bundle native/game.ts for the ThreeRT runtime
native-bundle:
    node {{threert}}/tools/bundle-game.ts {{justfile_directory()}}/native/game.ts -o {{justfile_directory()}}/native/out/pinball.js

# Play the table on the ThreeRT path tracer in a desktop window
native *ARGS: native-bundle
    {{threert}}/renderer/target/release/threert-render play native/out/pinball.js --assets native/assets {{ARGS}}

# Path-traced still of the table into native/out/native-still.png
native-still: native-bundle
    {{threert}}/renderer/target/release/threert-render render native/out/pinball.js -o native/out/native-still.png --assets native/assets --state native/still.json

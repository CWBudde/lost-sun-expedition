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

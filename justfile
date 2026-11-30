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

#!/bin/sh
# preamble.sh <playfield|backglass|plastics|cabinet|decal>
# Prints the art/style.md "## Preamble" text block, a blank line, and the text block of the section
# for the kind (## Playfield, ## Backglass, ## Plastics, ## Cabinet, ## Decal).
set -eu
[ $# -eq 1 ] || { echo "usage: preamble.sh <playfield|backglass|plastics|cabinet|decal>" >&2; exit 2; }
kind=$1
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)
style=$repo/art/style.md
[ -f "$style" ] || { echo "no $style" >&2; exit 1; }
case $kind in
  playfield) sec=Playfield;; backglass) sec=Backglass;; plastics) sec=Plastics;;
  cabinet) sec=Cabinet;; decal) sec=Decal;;
  *) echo "unknown kind $kind" >&2; exit 2;;
esac
block() { # first ```text block under "## $1"
  awk -v h="## $1" '
    $0 == h { in_sec = 1; next }
    in_sec && /^## / { exit }
    in_sec && !inb && $0 == "```text" { inb = 1; next }
    inb && $0 == "```" { exit }
    inb { print }' "$style"
}
out=$(block Preamble)
[ -n "$out" ] || { echo "no Preamble block in $style" >&2; exit 1; }
sect=$(block "$sec")
[ -n "$sect" ] || { echo "no $sec block in $style" >&2; exit 1; }
printf '%s\n\n%s\n' "$out" "$sect"

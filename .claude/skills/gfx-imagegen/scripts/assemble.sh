#!/bin/sh
# assemble.sh <kind|edit> <entry> "<attachment line>" > prompt.txt
#
# <kind>  playfield|backglass|plastics|cabinet|decal: art/style.md Preamble + the kind's section text,
#         a blank line, the entry, a blank line, the attachment line.
# edit    edits of a picked image (regrade, retouch, extend): the entry text and the attachment line
#         only, no preamble.
# <entry> a prompt-kit ID from art/prompts.md (e.g. PF1, BG1, DC1; the first ```text block after the
#         line starting "**<ID> "), or a file holding the entry text (an edited or extended entry).
set -eu
[ $# -eq 3 ] || { echo 'usage: assemble.sh <kind|edit> <entry-ID|file> "<attachment line>"' >&2; exit 2; }
kind=$1; entry=$2; attach=$3
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)
kit=$repo/art/prompts.md
case $kind in playfield|backglass|plastics|cabinet|decal|edit) ;; *) echo "unknown kind $kind" >&2; exit 2;; esac
if [ -f "$entry" ]; then
  text=$(cat "$entry")
else
  [ -f "$kit" ] || { echo "no $kit" >&2; exit 1; }
  text=$(awk -v id="$entry" '
    !found && index($0, "**" id " ") == 1 { found = 1; next }
    !found && index($0, "**" id ".") == 1 { found = 1; next }
    found && !inb && $0 == "```text" { inb = 1; next }
    inb && $0 == "```" { exit }
    inb { print }' "$kit")
  [ -n "$text" ] || { echo "no prompt-kit entry $entry in art/prompts.md" >&2; exit 1; }
fi
if [ "$kind" != edit ]; then
  "$here/preamble.sh" "$kind"
  echo
fi
printf '%s\n\n%s\n' "$text" "$attach"

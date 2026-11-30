#!/bin/sh
# install.sh <asset> <group/id> <section.md>
#
# Installs a picked try as a master. Only when the owner asks to commit art.
# - copies build/review/$GEN_DIR/<group/id>.png UNCHANGED to art/masters/<asset>-v<N>.png, N the next
#   free version (never overwrites);
# - appends { asset, file, sha256, width, height, layoutVersion, source, installed } to
#   art/manifest.json through the Go helper bin/manifest (layoutVersion from table/layout.json, the
#   layout the guides were rendered from; override with LAYOUT_VERSION=<n> if the art was painted for
#   an older layout);
# - appends <section.md> and the prompt (without the shared style.md text, when it starts with it) as a
#   ```text block to art/masters/<asset>.md.
#
# <asset> is lower-case words joined by "-", e.g. playfield-lower, backglass, plastics, decals.
# <section.md> starts with "## v<N> <entry> (YYYY-MM-DD)" and says: file and short exec id, native
# size, what it is, measured faults, attachments, and ends "The prompt was the `art/style.md` Preamble
# and <Kind> text, then:" (or "The prompt was:" for an edit prompt).
# Env: GEN_DIR (default gen-YYYY-MM-DD, today), LAYOUT_VERSION (optional).
set -eu
[ $# -eq 3 ] || { echo "usage: install.sh <asset> <group/id> <section.md>" >&2; exit 2; }
asset=$1; pick=$2; sec=$3
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)
bin=$here/../bin
gendir=${GEN_DIR:-gen-$(date +%F)}
G=$repo/build/review/$gendir
src=$G/$pick.png
prompt=$G/$pick-prompt.txt
layout=$repo/table/layout.json
man=$repo/art/manifest.json
echo "$asset" | grep -Eq '^[a-z0-9]+(-[a-z0-9]+)*$' || { echo "asset must be lower-case words joined by -" >&2; exit 2; }
case $pick in */*) ;; *) echo "pick must be <group>/<id>" >&2; exit 2;; esac
for f in "$src" "$prompt" "$sec" "$layout" "$man"; do [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }; done
[ -x "$bin/manifest" ] || "$here/../tools/build.sh" >/dev/null

dst_dir=$repo/art/masters
mkdir -p "$dst_dir"
n=1
while [ -e "$dst_dir/$asset-v$n.png" ]; do n=$((n + 1)); done
name=$asset-v$n.png

# Strip the shared style text when the prompt starts with it (it is documented in art/style.md).
pre=$(mktemp); body=$(mktemp)
trap 'rm -f "$pre" "$body"' EXIT
cp "$prompt" "$body"
for kind in playfield backglass plastics cabinet decal; do
  "$here/preamble.sh" "$kind" > "$pre" 2>/dev/null || continue
  k=$(wc -l < "$pre")
  if [ "$k" -gt 0 ] && head -n "$k" "$prompt" | cmp -s - "$pre"; then
    tail -n +"$((k + 2))" "$prompt" > "$body"
    break
  fi
done
sed -i -e :a -e '/^\n*$/{$d;N;ba' -e '}' "$body"   # drop trailing blank lines

lv=${LAYOUT_VERSION:-}
cp "$src" "$dst_dir/$name"
if [ -n "$lv" ]; then
  set -- -layout "$lv"
else
  set -- -layout-json "$layout"
fi
if ! "$bin/manifest" add "$man" "$dst_dir/$name" -asset "$asset" -file "art/masters/$name" \
  -source "$gendir/$pick" -installed "$(date +%F)" "$@"; then
  rm -f "$dst_dir/$name"
  exit 1
fi
md=$dst_dir/$asset.md
# shellcheck disable=SC2016 # backticks are Markdown
[ -f "$md" ] || printf '# %s\n\nInstalled masters of `%s`, newest last. Pins: art/manifest.json.\n' "$asset" "$asset" > "$md"
{ echo; cat "$sec"; echo; echo '```text'; cat "$body"; echo '```'; } >> "$md"
echo "installed art/masters/$name (see art/masters/$asset.md); commit both with art/manifest.json"

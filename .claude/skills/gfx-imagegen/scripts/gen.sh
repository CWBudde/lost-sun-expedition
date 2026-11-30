#!/bin/sh
# Remote commands are built here on purpose (local expansion; ~ and $HOME expand on the gfx machine):
# shellcheck disable=SC2029,SC2087,SC2088
# gen.sh <id> <prompt.txt> [ref.png ...]
#
# Generates ONE image with Codex's built-in image tool on the owner's graphics machine over ssh (its
# own Codex account). NEVER runs a local codex.
#
# Configuration comes from art/pipeline/gfx.env (shell KEY=value lines, see gfx.env.example):
#   GFX_HOST        ssh host of the gfx machine
#   GFX_REMOTE_DIR  dedicated base directory there (absolute or ~/...); must already exist, it is
#                   never created by this script
#   GFX_CODEX       absolute or ~/... path of the codex binary there
#   GFX_MAX         optional, concurrent Codex runs allowed there (default 3, capped at 3)
#
# <id> is <group>-<NN>, e.g. pf1-02; <group> is the id up to its last "-". The prompt and refs go to
# build/review/$GEN_DIR/<group>/ on both machines; back come <id>.png, <id>.jsonl, <id>-last.txt.
# The local <id>.png is the run's own image, fetched by its exec id from ~/.codex/generated_images/
# on the gfx machine (Codex's copy to <id>.png there never overwrites, so that file can hold an older
# try). Refuses an <id> whose <id>.png already exists there or here, unless GEN_FORCE=1.
# Last line: "OK <local png> <exec-....png>", or "FAILED <id>..." with the log tail before it (exit 1).
# Warnings start with "WARN".
#
# Env: GEN_DIR     date folder under build/review/ (default gen-YYYY-MM-DD, today)
#      GEN_FORCE   1 = run even if <id>.png exists (the new image replaces the local one; the remote
#                  file stays)
#      GEN_WAIT    seconds to wait for a free slot before giving up (default 1800)
#      GFX_DRY_RUN 1 = print every remote command instead of running it (no ssh, no scp, no local
#                  writes); the last line is then "DRY <local png> <exec placeholder>"
# Takes 1-3 minutes per image. Runnable from any cwd.
set -eu
[ $# -ge 2 ] || { echo "usage: gen.sh <id> <prompt.txt> [ref.png ...]" >&2; exit 2; }
id=$1; prompt=$2; shift 2
case $id in *-*) ;; *) echo "id must be <group>-<NN>" >&2; exit 2;; esac
[ -f "$prompt" ] || { echo "no prompt file $prompt" >&2; exit 2; }
for r in "$@"; do [ -f "$r" ] || { echo "no ref file $r" >&2; exit 2; }; done

here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)   # .claude/skills/gfx-imagegen/scripts -> repo root
[ -f "$repo/package.json" ] && [ -d "$repo/art" ] || { echo "cannot find the repo root from $here" >&2; exit 2; }

# Configuration: parsed, not sourced, so nothing in it is executed or expanded locally.
env_file=$repo/art/pipeline/gfx.env
[ -f "$env_file" ] || {
  echo "missing $env_file: copy art/pipeline/gfx.env.example and fill in GFX_HOST, GFX_REMOTE_DIR, GFX_CODEX" >&2
  exit 2
}
cfg() { # last KEY=value line for $1; strips one pair of surrounding quotes
  sed -n "s/^[[:space:]]*$1=//p" "$env_file" | tail -n 1 | sed -e 's/[[:space:]]*$//' \
    -e "s/^\"\(.*\)\"\$/\1/" -e "s/^'\(.*\)'\$/\1/"
}
host=$(cfg GFX_HOST); base=$(cfg GFX_REMOTE_DIR); codex=$(cfg GFX_CODEX); max=$(cfg GFX_MAX)
for k in GFX_HOST GFX_REMOTE_DIR GFX_CODEX; do
  [ -n "$(cfg $k)" ] || { echo "$env_file: $k is missing or empty" >&2; exit 2; }
done
case $base in
  /?*|'~/'?*) ;;
  *) echo "$env_file: GFX_REMOTE_DIR must be an absolute or ~/ path below home, not '$base'" >&2; exit 2;;
esac
case $base in /|'~/') echo "$env_file: GFX_REMOTE_DIR must be a dedicated directory" >&2; exit 2;; esac
case $codex in
  /?*|'~/'?*) ;;
  *) echo "$env_file: GFX_CODEX must be an absolute or ~/ path, not '$codex'" >&2; exit 2;;
esac
case $base$codex in *[[:space:]\'\"\;\&\|\`\$]*)
  echo "$env_file: GFX_REMOTE_DIR and GFX_CODEX must not contain spaces, quotes or shell characters" >&2; exit 2;;
esac
case $max in '') max=3;; *[!0-9]*) echo "$env_file: GFX_MAX must be a number" >&2; exit 2;; esac
[ "$max" -ge 1 ] && [ "$max" -le 3 ] || max=3

# remote: for remote shell commands ($HOME expands there, also inside double quotes).
# sremote: for scp paths (relative paths are relative to the remote home).
case $base in
  '~/'*) remote="\$HOME/${base#'~/'}"; sremote=${base#'~/'};;
  *) remote=$base; sremote=$base;;
esac
# pgrep pattern for real codex processes only (not the sh -c wrapper that starts them).
case $codex in
  '~/'*) codex_re="\$HOME/$(printf '%s' "${codex#'~/'}" | sed 's/[.]/[.]/g')";;
  *) codex_re=$(printf '%s' "$codex" | sed 's/[.]/[.]/g');;
esac

gendir=${GEN_DIR:-gen-$(date +%F)}
case $gendir in gen-*) ;; *) echo "GEN_DIR must start with gen-" >&2; exit 2;; esac
case $gendir in */*|*..*) echo "GEN_DIR must be a single folder name" >&2; exit 2;; esac
group=${id%-*}
rel=build/review/$gendir/$group
local=$repo/$rel
wait=${GEN_WAIT:-1800}
force=${GEN_FORCE:-0}
dry=${GFX_DRY_RUN:-0}

# All remote access goes through rsh/rcp so a dry run can print it instead.
rsh() { # rsh <command> [stdin is passed on]
  if [ "$dry" = 1 ]; then
    echo "DRY ssh $host \"$1\"" >&2
    [ -t 0 ] || sed 's/^/DRY   | /' >&2
    case $1 in
      *'[ -d '*) echo yes;;
      *df\ -Pk*) echo 999999999;;
      *pgrep*) echo 0;;
    esac
    return 0
  fi
  ssh "$host" "$1"
}
rcp() { # rcp <from> <to>  (host:path on one side)
  if [ "$dry" = 1 ]; then echo "DRY scp -q $1 $2" >&2; return 0; fi
  scp -q "$1" "$2"
}
lrun() { # local side effects, skipped in a dry run
  if [ "$dry" = 1 ]; then echo "DRY local: $*" >&2; return 0; fi
  "$@"
}

# The base directory must exist already: this script never creates it (owner's approval needed).
ok=$(rsh "if [ -d $remote ]; then echo yes; else echo no; fi" </dev/null) ||
  { echo "FAILED $id: could not reach $host over ssh"; exit 1; }
if [ "$ok" != yes ]; then
  echo "$host:$base does not exist; it is never created by gen.sh. Ask the owner to create it (or fix GFX_REMOTE_DIR)." >&2
  echo "FAILED $id: remote base directory $base missing on $host"
  exit 1
fi

# An existing <id>.png means a retry under the same id: Codex would not overwrite it remotely.
listing=$(rsh "ls -1 $remote/$rel 2>/dev/null || true" </dev/null)
has() { [ -e "$local/$1.png" ] || printf '%s\n' "$listing" | grep -qxF "$1.png"; }
old_sha=
if has "$id"; then
  where=; [ -e "$local/$id.png" ] && where="here"
  printf '%s\n' "$listing" | grep -qxF "$id.png" && where="${where:+$where and }on $host"
  if [ "$force" != 1 ]; then
    alt=
    for s in b c d e f g h i j k l m n o p q r s t u v w x y z; do has "$id$s" || { alt=$id$s; break; }; done
    echo "$id.png already exists $where; use a new id such as ${alt:-<id>b}, or GEN_FORCE=1 to run anyway" >&2
    echo "FAILED $id: $id.png exists $where (try ${alt:-a new id} or GEN_FORCE=1)"
    exit 1
  fi
  old_sha=$(rsh "sha256sum $remote/$rel/$id.png 2>/dev/null || true" </dev/null | cut -d' ' -f1)
  echo "WARN $id.png exists $where; GEN_FORCE=1: the new image replaces the local one, $host keeps its file"
fi

# At most $max Codex runs at once on the gfx machine (other agents share it). Count real codex
# processes only.
waited=0
while :; do
  n=$(rsh "pgrep -c -f \"^$codex_re exec\" || true" </dev/null)
  [ "${n:-0}" -lt "$max" ] && break
  [ $waited -ge "$wait" ] && { echo "FAILED $id: $n Codex runs busy on $host for ${waited}s"; exit 1; }
  sleep 20; waited=$((waited + 20))
done
free=$(rsh "df -Pk $remote | awk 'NR==2{print \$4}'" </dev/null)
[ "${free:-0}" -gt 2097152 ] || { echo "FAILED $id: under 2 GB free on $host:$base" >&2; exit 1; }

lrun mkdir -p "$local"
rsh "mkdir -p $remote/$rel" </dev/null   # only below the existing base directory
[ "$(readlink -f "$prompt")" = "$(readlink -f "$local/$id-prompt.txt")" ] || lrun cp "$prompt" "$local/$id-prompt.txt"
rcp "$local/$id-prompt.txt" "$host:$sremote/$rel/$id-prompt.txt"
imgs=""
for r in "$@"; do
  b=$(basename "$r")
  rcp "$r" "$host:$sremote/$rel/$b"
  imgs="$imgs -i $rel/$b"
done
msg="Use the imagegen skill with the built-in image_gen tool. Generate exactly one image from the prompt in the stdin block, with the attached images as references as the prompt describes. Copy the generated PNG unchanged to $rel/$id.png. Do not create, edit or delete any other file, do not run other commands, do not commit."
rsh "cd $remote && $codex exec --skip-git-repo-check -C $remote -s workspace-write --json -o $rel/$id-last.txt $imgs \"$msg\" < $rel/$id-prompt.txt > $rel/$id.jsonl 2>&1" </dev/null || true
rcp "$host:$sremote/$rel/$id.jsonl" "$local/" 2>/dev/null || true
rcp "$host:$sremote/$rel/$id-last.txt" "$local/" 2>/dev/null || true

fail() {
  echo "FAILED $id${1:+: $1}"; tail -c 800 "$local/$id.jsonl" 2>/dev/null || true
  cat "$local/$id-last.txt" 2>/dev/null || true
  exit 1
}

# The run's own image lives in ~/.codex/generated_images/<thread>/exec-<uuid>.png on the gfx machine.
# Its name is in the log (Codex's copy command); if not, take the newest image of this run's thread.
ex=$(grep -o 'exec-[0-9a-f-]*\.png' "$local/$id.jsonl" 2>/dev/null | head -1 || true)
thread=$(grep -o '"thread_id":"[0-9a-f-]*"' "$local/$id.jsonl" 2>/dev/null | head -1 | cut -d'"' -f4 || true)
info=$(rsh 'sh -s' <<EOF
p=
if [ -n "$ex" ]; then
  for f in \$HOME/.codex/generated_images/*/$ex; do [ -f "\$f" ] && { p=\$f; break; }; done
fi
if [ -z "\$p" ] && [ -n "$thread" ]; then
  p=\$(ls -1t \$HOME/.codex/generated_images/$thread/exec-*.png 2>/dev/null | head -1)
fi
[ -n "\$p" ] && echo "EXEC \$p \$(sha256sum < "\$p" | cut -d' ' -f1)"
[ -f "$remote/$rel/$id.png" ] && echo "ID \$(sha256sum < "$remote/$rel/$id.png" | cut -d' ' -f1)"
true
EOF
) || true
if [ "$dry" = 1 ]; then
  # Show the fetch the real run would do, with a placeholder exec image.
  rcp "$host:<exec image path from the log>" "$local/.$id.png.part"
  echo "DRY $local/$id.png exec-<uuid>.png"
  exit 0
fi
exec_path=$(printf '%s\n' "$info" | awk '$1=="EXEC"{print $2}')
exec_sha=$(printf '%s\n' "$info" | awk '$1=="EXEC"{print $3}')
id_sha=$(printf '%s\n' "$info" | awk '$1=="ID"{print $2}')

tmp=$local/.$id.png.part
if [ -n "$exec_path" ]; then
  ex=$(basename "$exec_path")
  if [ -n "$id_sha" ] && [ "$id_sha" != "$exec_sha" ]; then
    echo "WARN $host:$rel/$id.png differs from $ex (an older try?); using $ex"
  elif [ -z "$id_sha" ]; then
    echo "WARN Codex did not copy $id.png on $host; using $ex"
  fi
  rcp "$host:$exec_path" "$tmp" 2>/dev/null || { rm -f "$tmp"; fail "could not fetch $exec_path"; }
  got=$(sha256sum < "$tmp" | cut -d' ' -f1)
  [ "$got" = "$exec_sha" ] || { rm -f "$tmp"; fail "fetched $ex has sha $got, expected $exec_sha"; }
elif [ -n "$id_sha" ]; then
  [ "$id_sha" != "$old_sha" ] || fail "no exec image found and $host:$rel/$id.png is the old file"
  echo "WARN exec image ${ex:-of thread $thread} not found on $host; using $rel/$id.png"
  rcp "$host:$sremote/$rel/$id.png" "$tmp" 2>/dev/null || { rm -f "$tmp"; fail "could not fetch $id.png"; }
else
  fail
fi
mv -f "$tmp" "$local/$id.png"
echo "OK $local/$id.png $ex"

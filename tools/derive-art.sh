#!/bin/sh
# Derive the runtime textures in public/assets/tex/ from the pinned masters in art/masters/.
# The masters are never edited; rerun this after installing a new master version.
# Needs ffmpeg (WebP encoding) and the Go helpers of the gfx-imagegen skill.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
k=$repo/.claude/skills/gfx-imagegen
"$k/tools/build.sh" >/dev/null
m=$repo/art/masters
out=$repo/public/assets/tex
tmp=$repo/build/art/derive
mkdir -p "$out" "$tmp"

webp() { # in out quality [filter]
  ffmpeg -loglevel error -y -i "$1" ${4:+-vf "$4"} -c:v libwebp -quality "$3" "$2"
}

# Playfield: PF2's repeat of the lower strip is misplaced, so only its top 680 rows are used and
# joined just above PF1's top edge (overlap 90 px, feather 70 px). Result 1024x2126 = 514x1067 mm.
"$k/bin/rectcrop" "$m/playfield-upper-v1.png" "$tmp/upper-top.png" 0 0 1024 680 >/dev/null
"$k/bin/stitch" "$m/playfield-lower-v1.png" "$tmp/upper-top.png" "$tmp/playfield.png" 90 70 >/dev/null
webp "$tmp/playfield.png" "$out/playfield_albedo.webp" 88

webp "$m/backglass-v1.png" "$out/backglass.webp" 88
webp "$m/cabinet-side-v1.png" "$out/cabinet_side.webp" 85
webp "$m/cabinet-front-v1.png" "$out/cabinet_front.webp" 85
# The apron is a strip in the game: the band with the cards and the sun.
webp "$m/apron-v1.png" "$out/apron.webp" 85 "crop=1536:440:0:300"
webp "$m/bumper-cap-v1.png" "$out/bumper_cap.webp" 88 "scale=512:512:flags=lanczos"
webp "$m/logo-v1.png" "$out/logo.webp" 90 "crop=1536:640:0:180,scale=1024:-1:flags=lanczos"
ls -l "$out"

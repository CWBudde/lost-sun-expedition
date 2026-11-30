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

# Site icons and the social preview image (public/ root, referenced from index.html and the manifest).
pub=$repo/public
mkdir -p "$pub/icons"
cap="crop=1221:1221:15:17" # alpha box of the bumper cap
bg=0x0b0a10               # page background
icon() { # out size
  ffmpeg -loglevel error -y -i "$m/bumper-cap-v1.png" -vf "$cap,scale=$2:$2:flags=lanczos" -frames:v 1 "$1"
}
padded() { # out size capSize: the cap centred on an opaque square
  o=$((($2 - $3) / 2))
  ffmpeg -loglevel error -y -i "$m/bumper-cap-v1.png" -filter_complex \
    "color=c=$bg:s=$2x$2,format=rgba[b];[0]$cap,scale=$3:$3:flags=lanczos[c];[b][c]overlay=$o:$o,format=rgb24" \
    -frames:v 1 "$1"
}
icon "$pub/icons/icon-192.png" 192
icon "$pub/icons/icon-512.png" 512
# Maskable: launchers may crop to the central 80 % circle, so the cap stays inside it.
padded "$pub/icons/icon-maskable-512.png" 512 400
# iOS shows no transparency and rounds the corners itself.
padded "$pub/icons/apple-touch-icon.png" 180 156
ffmpeg -loglevel error -y -i "$m/bumper-cap-v1.png" -filter_complex \
  "[0]$cap,split=3[a][b][c];[a]scale=16:16:flags=lanczos[s16];[b]scale=32:32:flags=lanczos[s32];[c]scale=48:48:flags=lanczos[s48]" \
  -map "[s16]" -map "[s32]" -map "[s48]" -f ico "$pub/favicon.ico"
# Social preview 1200x630: the backglass with the logo in the empty sky at the top right.
ffmpeg -loglevel error -y -i "$m/backglass-v1.png" -i "$m/logo-v1.png" -filter_complex \
  "[0]crop=1536:806:0:40,scale=1200:630:flags=lanczos[b];[1]crop=1470:636:33:197,scale=450:-1:flags=lanczos[l];[b][l]overlay=735:6" \
  -frames:v 1 -q:v 3 "$pub/og.jpg"
ls -l "$pub/icons" "$pub/favicon.ico" "$pub/og.jpg"

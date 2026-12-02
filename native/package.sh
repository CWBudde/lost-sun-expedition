#!/bin/sh
# Packs the desktop build into one archive: the ThreeRT renderer, its presets, the game bundle and its assets, and
# a launcher for the platform.
#
#   native/package.sh <macos|linux> <threert checkout> <out dir> [version]
#
# Expects native/out/pinball.js (just native-bundle) and native/assets (just native-assets), and the renderer built
# in <threert checkout>/renderer/target/release.
set -eu
platform=$1
threert=$2
outdir=$3
version=${4:-dev}
here=$(cd "$(dirname "$0")" && pwd)
name="lost-sun-expedition-${version}-${platform}-$(uname -m)"
stage="${outdir}/${name}"
rm -rf "$stage"
# The renderer finds its presets in a `presets` folder above the binary.
mkdir -p "$stage/bin" "$stage/presets" "$stage/game"
cp "$threert/renderer/target/release/threert-render" "$stage/bin/"
cp "$threert/presets/cinematic.json" "$threert/presets/preview.json" "$stage/presets/"
cp "$threert/LICENSE" "$stage/LICENSE-ThreeRT"
cp "$here/out/pinball.js" "$stage/game/"
cp -R "$here/assets" "$stage/game/assets"
case "$platform" in
  macos) cp "$here/launch/play.command" "$stage/" ;;
  linux) cp "$here/launch/play.sh" "$stage/" ;;
  *) echo "unknown platform $platform" >&2; exit 1 ;;
esac
cat > "$stage/README.txt" <<TXT
Lost Sun Expedition ${version}, desktop build on the ThreeRT path tracer (https://github.com/meshy-dev/ThreeRT).

Start: macOS: double-click play.command. Linux: ./play.sh

macOS: the build is not signed. After downloading, clear the quarantine flag once:
  xattr -dr com.apple.quarantine "${name}"

Keys: S start, Space plunger (hold and release), Left/Shift and Right/Slash flippers, Q/E/W nudge.
TXT
tar -C "$outdir" -czf "${outdir}/${name}.tar.gz" "$name"
echo "${outdir}/${name}.tar.gz"

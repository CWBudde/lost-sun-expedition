#!/bin/zsh
# Lost Sun Expedition, desktop build (ThreeRT path tracer), macOS on Apple silicon.
# 1280x720 window. On a Retina display that is 2560x1440 pixels, and --scale applies to those: 0.34 traces about
# 870x490 and MetalFX upscales it. ThreeRT's own denoiser runs first; MetalFX's joint denoiser smears the ball.
# On a non-Retina display, try --scale 0.67. Extra arguments are passed on (a later --scale wins).
cd "$(dirname "$0")"
exec bin/threert-render play game/pinball.js --assets game/assets \
  --width 1280 --height 720 --scale 0.34 --reconstruction metalfx "$@"

#!/bin/sh
# Lost Sun Expedition, desktop build (ThreeRT path tracer), Linux (Vulkan).
# 1280x720 window, traced at 67 % and upscaled with FSR: about 14 fps on a GPU without ray-tracing hardware
# (NVIDIA T550); a faster GPU can take --scale 1. Extra arguments are passed on (a later --scale wins).
cd "$(dirname "$0")" || exit 1
exec bin/threert-render play game/pinball.js --assets game/assets \
  --width 1280 --height 720 --scale 0.67 --reconstruction fsr "$@"

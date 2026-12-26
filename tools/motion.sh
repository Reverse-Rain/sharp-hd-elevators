#!/bin/bash
# Measures in the 3D scene where every point moves between two frames. No rendering, under a minute a scene.
#   tools/motion.sh shot ...      writes .render/motion/<shot>.npy
cd "$(dirname "$0")/.." || exit 1; mkdir -p .render/motion
for s in "$@"; do nice -n 10 blender -b --factory-startup -P tools/film.py -- --shot $s --out .render/tmp --fonts .render/fonts --motion .render/motion --limit 0 > .render/motion/$s.log 2>&1; grep -q "^MOTION" .render/motion/$s.log || { echo "no motion for $s, see .render/motion/$s.log"; exit 1; }; done

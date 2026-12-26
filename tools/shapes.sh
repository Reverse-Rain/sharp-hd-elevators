#!/bin/bash
# Writes the 3D shapes the page lays the frames over. No rendering, a few seconds a scene.
#   tools/shapes.sh shot ...      writes v1/film/shapes/<shot>.bin
cd "$(dirname "$0")/.." || exit 1; mkdir -p .render/shapes
for s in "$@"; do nice -n 10 blender -b --factory-startup -P tools/film.py -- --shot $s --out .render/tmp --fonts .render/fonts --shapes tools/shapes.py > .render/shapes/$s.log 2>&1; grep "^SHAPES" .render/shapes/$s.log || { echo "no shapes for $s, see .render/shapes/$s.log"; grep -A6 Traceback .render/shapes/$s.log; exit 1; }; done

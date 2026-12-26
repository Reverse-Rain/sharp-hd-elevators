#!/bin/bash
# Turns rendered frames into the film on the page, without rendering anything again:
# sharpen and enlarge, make one new frame between every two, repair the shaft, add the ground-floor sign, colour, WebP.
#   tools/finish.sh [shot ...]      needs a Mac with macOS 26 or later, Xcode tools and Pillow
cd "$(dirname "$0")/.." || exit 1
PY=.render/venv/bin/python; [ -x $PY ] || PY=python3; mkdir -p .render/smooth
[ .render/enhance -nt tools/enhance.swift ] || swiftc -O tools/enhance.swift -o .render/enhance || exit 1
for shot in ${@:-doors parts tower home hospital goods escalator shaft}; do
  last=$(ls .render/frames/${shot}_*.png | tail -1 | grep -oE '[0-9]{3}\.png' | cut -c1-3); .render/enhance .render/frames .render/smooth $shot 0 $((10#$last)) || exit 1
  [ $shot = shaft ] && { $PY tools/shaft_blur.py || exit 1; }
  $PY tools/grade.py $shot --force || exit 1
  [ $shot = doors ] && { $PY tools/ground.py && $PY tools/grade.py ground --force || exit 1; }
done
exit 0

#!/bin/bash
# Turns rendered frames into the film on the page, without rendering anything again:
# enlarge and sharpen, add the ground-floor sign, colour, WebP, then the motion that carries one frame into the next.
#   tools/finish.sh [shot ...]      needs a Mac with macOS 26 or later, Xcode tools, Blender, and Python with Pillow and numpy
cd "$(dirname "$0")/.." || exit 1
PY=.render/venv/bin/python; [ -x $PY ] || PY=python3; mkdir -p .render/sharp .render/todo .render/motion
[ .render/sharpen -nt tools/sharpen.swift ] || swiftc -O tools/sharpen.swift -o .render/sharpen || exit 1
for shot in ${@:-doors parts tower home hospital goods escalator shaft}; do
  # only frames that are new since last time
  rm -f .render/todo/*.png; for f in .render/frames/${shot}_*.png; do o=.render/sharp/${f##*/}; [ $o -nt $f ] || { rm -f $o; ln $f .render/todo/; }; done
  nice .render/sharpen .render/todo .render/sharp || exit 1
  $PY tools/grade.py $shot || exit 1
  [ $shot = doors ] && { $PY tools/ground.py && $PY tools/grade.py ground --force || exit 1; }
  [ .render/motion/$shot.npy -nt tools/film.py ] || tools/motion.sh $shot || exit 1
  $PY tools/pack_motion.py $shot || exit 1
done
exit 0

#!/bin/bash
# Writes scenes of the live 3D page into v2/models: models, light and patterns. One Blender at a time, at low priority. No film frames are rendered.
#   tools/live.sh hospital goods ...      settings: BAKE (dots across the light picture) SPB (samples) ARGS
cd "$(dirname "$0")/.." || exit 1; mkdir -p .render/live v2/models; PY=.render/venv/bin/python
for s in "$@"; do
  nice -n 10 blender -b --factory-startup -P tools/film.py -- --shot $s --out .render/tmp --fonts .render/fonts --shapes tools/live.py --bake ${BAKE:-2048} --spb ${SPB:-96} $ARGS > .render/live/$s.txt 2>&1
  grep -E "^SHAPES $s " .render/live/$s.txt > /dev/null || { echo "$s failed"; grep -A12 -E "Traceback|Error" .render/live/$s.txt | head -30; exit 1; }
  grep -E "^SHAPES" .render/live/$s.txt
  [[ "$ARGS" == *--nobake* ]] || nice -n 10 blender -b --factory-startup -P tools/live_clean.py -- .render/live/${s}_light?.npy 2>&1 | grep -E "^CLEAN|Error|Traceback"   # takes the grain out
  $PY tools/live_pack.py $s || exit 1
done

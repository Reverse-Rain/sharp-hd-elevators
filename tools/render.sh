#!/bin/bash
# Renders the film without straining the computer: one Blender at a time, lowest priority,
# started once per scene, a pause after each frame, and a stop if memory runs short
# (at once when nearly out, after 15 s when merely low: starting up dips for a moment).
# Safe to interrupt. Run it again and it carries on from the last finished frame.
#   tools/render.sh [shot ...]      settings: W H SPP BATCH REST MINFREE
cd "$(dirname "$0")/.." || exit 1
W=${W:-1280} H=${H:-720} SPP=${SPP:-10} BATCH=${BATCH:-60} REST=${REST:-2} MINFREE=${MINFREE:-28}
OUT=.render/frames; mkdir -p "$OUT"; STATUS=.render/status.txt
if ! mkdir .render/lock 2>/dev/null; then echo "A render is already running (or crashed: remove .render/lock)"; exit 1; fi
trap 'kill $pid 2>/dev/null; rmdir .render/lock' EXIT; trap 'exit 130' INT TERM
free() { memory_pressure | awk -F': ' '/free percentage/ {print int($2)}'; }
count() { grep -oE "^COUNT = dict\(.*\)" tools/film.py | grep -oE "$1=[0-9]+" | cut -d= -f2; }
for shot in ${@:-doors parts tower home hospital goods escalator shaft}; do
  while [ "$(ls $OUT/${shot}_*.png 2>/dev/null | wc -l)" -lt "$(count $shot)" ]; do
    n=0; while [ "$(free)" -lt $((MINFREE + 10)) ]; do echo "$(date +%T) waiting for memory ($(free)% free)" >> $STATUS; sleep 20; n=$((n+1)); [ $n -gt 30 ] && { echo "Gave up waiting for memory"; exit 2; }; done
    [ -f .render/pause ] && { echo "$(date +%T) paused" >> $STATUS; exit 0; }
    before=$(ls $OUT/${shot}_*.png 2>/dev/null | wc -l)
    taskpolicy -c utility nice -n 19 blender -b --factory-startup -P tools/film.py -- --shot $shot --out $OUT --fonts .render/fonts --all --limit $BATCH --rest $REST --w $W --h $H --spp $SPP > .render/$shot.log 2>&1 & pid=$!
    low=0; crit=0; while kill -0 $pid 2>/dev/null; do sleep 3; f=$(free); [ "$f" -lt "$MINFREE" ] && low=$((low+1)) || low=0; [ "$f" -lt 12 ] && crit=$((crit+1)) || crit=0; if [ $crit -ge 2 ] || [ $low -ge 5 ]; then echo "$(date +%T) memory at $f%, pausing" >> $STATUS; kill $pid; sleep 15; fi; done
    wait $pid 2>/dev/null; after=$(ls $OUT/${shot}_*.png 2>/dev/null | wc -l); echo "$(date +%T) $shot $((after))/$(count $shot), $(free)% memory free" >> $STATUS
    [ "$after" -eq "$before" ] && { fails=$((fails+1)); [ $fails -ge 3 ] && { echo "$shot makes no progress, see .render/$shot.log"; exit 3; }; } || fails=0
  done
  # the finished scene goes straight into the page
  PY=.render/venv/bin/python; [ -x $PY ] || PY=python3; nice -n 19 $PY tools/grade.py $shot > /dev/null && echo "$(date +%T) $shot is in the page" >> $STATUS
done
echo "$(date +%T) finished" >> $STATUS; echo "Film finished"

#!/bin/bash
# Captures en parallèle : tools/shots.sh colonnes sortie.png "params1" "params2" ...
c=$1; o=$2; shift 2; i=0; f=()
for p in "$@"; do i=$((i+1)); n=shots/_$i.png; rm -f $n; T=${T:-45000} timeout 70 node tools/shot.mjs $n "$p" 2>&1 | cut -c1-${LOG:-300} & f+=($n); [ $((i%${J:-2})) = 0 ] && wait; done; wait
python3 tools/sheet.py $o $c "${f[@]}"

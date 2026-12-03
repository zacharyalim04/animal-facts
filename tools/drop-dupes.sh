#!/bin/sh
# Removes exact-duplicate fact lines reported by the build from data/src/x*.txt files, then rebuilds.
for i in 1 2 3 4 5 6 7 8 9 10; do
  out=$(node build.mjs 2>&1)
  d=$(echo "$out" | grep -E '^x[^:]+:[0-9]+ duplicate fact$' | sort -t: -k2 -nr)
  [ -z "$d" ] && { echo "$out" | head -1; exit 0; }
  echo "$d" | while IFS=: read f rest; do n=${rest%% *}; echo "drop $f:$n $(sed -n ${n}p data/src/$f)"; sed -i "${n}d" data/src/$f; done
done

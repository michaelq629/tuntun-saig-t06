#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.."
BASE=${1:-http://localhost:5768}
MIN_FREE_GB=4
for piece in home judge protocol admin guide; do
  for lang in zh en; do
    for size in 1440x900 390x844; do
      while [ "$(free -g | awk '/Mem:/ {print $7}')" -lt "$MIN_FREE_GB" ]; do echo "waiting for memory"; sleep 15; done
      nice -n 10 node tests/e2e.mjs "$piece" "$lang" "$size" "$BASE" | grep -E "FAIL|: [0-9]+/[0-9]+$"
    done
  done
done
node -e "const r=require('./docs/e2e/results.json');let p=0,t=0;for(const v of Object.values(r)){p+=v.pass;t+=v.total}console.log('ALL', p+'/'+t)"

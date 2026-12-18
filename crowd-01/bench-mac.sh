#!/bin/bash
# One command on a Mac: ./bench-mac.sh   → times every sample image 3 times, prints PASS/FAIL for ≤1 s per image.
cd "$(dirname "$0")" || exit 1
xattr -dr com.apple.quarantine . 2>/dev/null
NODE=node; [ -x ./runtime/node ] && NODE=./runtime/node
exec "$NODE" scripts/bench.mjs "${1:-3}"

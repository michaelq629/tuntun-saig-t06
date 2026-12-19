#!/usr/bin/env bash
cd "$(dirname "$0")/.."
PAGES=${*:-/ /m /admin /guide /judge}
for page in $PAGES; do for lang in zh en; do for dev in phone mac; do
  timeout 600 nice -n 19 node --import tsx scripts/clicks.ts "$page" "$lang" "$dev" 2>&1 | grep -v "Call log\|^  - " | head -4
done; done; done

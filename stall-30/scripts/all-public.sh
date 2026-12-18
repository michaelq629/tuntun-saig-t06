#!/usr/bin/env bash
# Runs every check against the public URL and keeps the logs in stall-30/eval/logs/.
cd "$(dirname "$0")/../.." || exit 1
B=${BASE:-https://stall-t06.besafr.app}
L=stall-30/eval/logs
node --import tsx --test stall-30/test/checker.test.ts > $L/checker-test.log 2>&1; echo "checker exit $?"
LIVE=1 node --import tsx --test stall-30/test/live.test.ts > $L/checker-live.log 2>&1; echo "live exit $?"
BASE=$B node --import tsx stall-30/scripts/shots.ts > $L/shots.log 2>&1; echo "shots exit $?"
BASE=$B node --import tsx stall-30/scripts/buttons.ts > $L/buttons.log 2>&1; echo "buttons exit $?"
BASE=$B node --import tsx stall-30/scripts/messy.ts > $L/messy.log 2>&1; echo "messy exit $?"
BASE=$B node --import tsx stall-30/scripts/monkey.ts > $L/monkey.log 2>&1; echo "monkey exit $?"

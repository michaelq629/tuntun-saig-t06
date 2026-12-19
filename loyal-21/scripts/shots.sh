#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
shot() { nice -n 19 node --import tsx scripts/look.ts "$@"; }
shot /m phone zh shots/1-join-one-tap.png order-join
shot /m phone zh shots/2-member-card.png member
shot /m phone zh shots/3-inbox-unsubscribe.png inbox
shot /admin mac zh shots/4-owner-dashboard.png admin
shot /judge mac zh shots/5-judge-demo.png judge-5 | tail -1

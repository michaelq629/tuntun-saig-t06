#!/bin/bash
# (Re)start the board as a persistent systemd user service on :5744 (Linux demo host). Data stays in ./data.
D="$(cd "$(dirname "$0")/.." && pwd)"
systemctl --user stop t01-board 2>/dev/null; systemctl --user reset-failed t01-board 2>/dev/null
systemd-run --user --unit=t01-board --property=Restart=always --property=RestartSec=2 --property=WorkingDirectory="$D" \
  --setenv=PORT=5744 --setenv=DATA_DIR="$D/data" "$(command -v node)" "$D/server.mjs"

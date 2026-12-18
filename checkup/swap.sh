#!/usr/bin/env bash
# 重启线上服务换上新代码：停旧进程并确认它真的退出，端口空出来后再启动，确认端口归新进程所有，最后从公网链接检查。
# Usage: checkup/swap.sh [port] [public-url]
set -u
PORT="${1:-8731}"
URL="${2:-}"
cd "$(dirname "$0")/.."
LOG="${CHECKUP_LOG:-/tmp/checkup-$PORT.log}"
listener() { lsof -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1; }

old=$(listener)
if [ -n "$old" ]; then
  kill "$old"
  for _ in $(seq 1 50); do kill -0 "$old" 2>/dev/null || break; sleep 0.1; done
  kill -0 "$old" 2>/dev/null && { kill -9 "$old"; sleep 0.3; }
fi
for _ in $(seq 1 50); do [ -z "$(listener)" ] && break; sleep 0.1; done
[ -n "$(listener)" ] && { echo "FAIL: port $PORT still held by $(listener)"; exit 1; }

PORT="$PORT" nohup node --import tsx checkup/server.ts >>"$LOG" 2>&1 &
new=$!
for _ in $(seq 1 100); do [ "$(listener)" = "$new" ] && break; sleep 0.1; done
if [ "$(listener)" != "$new" ]; then echo "FAIL: new server ($new) is not listening; see $LOG"; exit 1; fi
echo "old pid ${old:-none} stopped, new pid $new listening"
echo "local: $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")"
if [ -n "$URL" ]; then echo "public: $(curl -s -m 10 -o /dev/null -w "%{http_code}" "$URL/")"; fi

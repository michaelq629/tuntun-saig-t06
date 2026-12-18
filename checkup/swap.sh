#!/usr/bin/env bash
# 重启线上服务换上新代码：停旧进程，等端口真正空出来，再启动，最后从公网链接检查。
# Usage: checkup/swap.sh [port] [public-url]
set -u
PORT="${1:-8731}"
URL="${2:-}"
cd "$(dirname "$0")/.."
LOG="${CHECKUP_LOG:-/tmp/checkup-$PORT.log}"

old=$(lsof -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null)
[ -n "$old" ] && kill $old
for _ in $(seq 1 50); do
  lsof -t -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1 || break
  sleep 0.1
done

PORT="$PORT" nohup node --import tsx checkup/server.ts >>"$LOG" 2>&1 &
for _ in $(seq 1 50); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")" = 200 ] && break
  sleep 0.2
done
echo "local: $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")"
if [ -n "$URL" ]; then echo "public: $(curl -s -m 10 -o /dev/null -w "%{http_code}" "$URL/")"; fi

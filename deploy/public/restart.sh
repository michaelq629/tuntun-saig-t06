#!/bin/bash
set -uo pipefail
NODE_BIN="$HOME/.nvm/versions/node/v24.18.0/bin"

restart() {
  local name="$1" cmd="$2" url="$3"
  if tmux has-session -t "=$name" 2>/dev/null; then
    tmux send-keys -t "=$name:" C-c
    for _ in $(seq 1 20); do
      tmux has-session -t "=$name" 2>/dev/null || break
      sleep 1
    done
    tmux kill-session -t "=$name" 2>/dev/null
  fi
  tmux new-session -d -s "$name" "$cmd"
  for _ in $(seq 1 60); do
    if body="$(curl -sf -m 5 "$url")"; then
      echo "$name up $body"
      return 0
    fi
    sleep 3
  done
  echo "$name DOWN after 180 s"
  return 1
}

ok=0
restart tuntun-public "bash $HOME/tuntun-public/app/deploy/public/run.sh" http://127.0.0.1:8793/api/health || ok=1
restart tuntun-web "export PATH=$NODE_BIN:\$PATH; cd $HOME/saig-receptionist; npm start 2>&1 | tee -a $HOME/saig-receptionist/server.log" http://127.0.0.1:8792/api/health || ok=1
tmux ls
exit $ok

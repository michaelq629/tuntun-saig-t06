#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
# The live site runs from a frozen release copy (a git worktree pinned to a tested commit, built
# by deploy/public/release.sh), so edits in the working checkout never reach the live site by accident.
# BOX_APP / BOX_DATA let release.sh run its smoke test in the same sandbox with a scratch data dir.
APP="${BOX_APP:-$ROOT/release}"
[ -d "$APP/node_modules" ] && [ -d "$APP/web/dist" ] || APP="$ROOT/app"
DATA="${BOX_DATA:-$ROOT/data}"
NODE_DIR="$HOME/.nvm/versions/node/v24.18.0"
exec bwrap --unshare-all --die-with-parent --new-session \
  --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib64 /lib64 --symlink usr/bin /bin --symlink usr/sbin /sbin \
  --ro-bind-try /etc/ssl /etc/ssl --ro-bind-try /etc/ca-certificates /etc/ca-certificates \
  --proc /proc --dev /dev --tmpfs /tmp \
  --ro-bind "$NODE_DIR" /opt/node --ro-bind "$APP" /app --bind "$DATA" /data \
  --chdir /app --clearenv \
  --setenv PATH /opt/node/bin:/usr/bin:/bin --setenv HOME /tmp --setenv LANG C.UTF-8 --setenv TZ UTC \
  --setenv HTTPS_PROXY http://127.0.0.1:3128 --setenv NODE_USE_ENV_PROXY 1 \
  --setenv XAI_TOKEN_CMD "cat /data/xai-token" --setenv TUNTUN_DB /data/tuntun.db --setenv TUNTUN_SOCKET /data/app.sock --setenv TUNTUN_TTS_CACHE /data/tts-cache \
  --setenv TUNTUN_TRUST_PROXY cloudflare --setenv NODE_OPTIONS --max-old-space-size=768 \
  --setenv TUNTUN_CAP_IP_DAY 400 --setenv TUNTUN_CAP_IP_MINUTE 30 \
  --setenv FRONTDESK_KEY_FILE /data/frontdesk-key --setenv PRESENTER_KEY_FILE /data/presenter-key \
  /bin/bash -c 'python3 /app/deploy/public/relay.py 127.0.0.1 3128 /data/egress.sock & sleep 0.3; exec "$@"' box "$@"

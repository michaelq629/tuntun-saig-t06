#!/usr/bin/env bash
# Tiny thumbnails (~5 KB) for the sample strip, so the first screen loads fast on slow links.
set -euo pipefail; cd "$(dirname "$0")/../samples"
for d in */; do mkdir -p "$d/thumbs"; for f in "$d"*.jpg; do ffmpeg -loglevel error -y -i "$f" -vf scale=240:-2 -q:v 7 "$d/thumbs/$(basename "$f")"; done; done
du -sh */thumbs

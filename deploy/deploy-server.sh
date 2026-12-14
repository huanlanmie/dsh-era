#!/usr/bin/env bash
# Run from the checkout. Uses the same packer and installer as the dashboard.
set -euo pipefail
HOST="${1:?usage: deploy-server.sh <ssh-alias> [port]}"
PORT="${2:-18765}"
GENERATOR="${ERA_GENERATOR:-scripted}"
[[ "$PORT" =~ ^[0-9]{1,5}$ && "$GENERATOR" =~ ^(scripted|openai)$ ]] || exit 2
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"
PYTHON="$REPO/python/.venv/bin/python"
if [[ ! -x "$PYTHON" ]]; then PYTHON=python3; fi
archive="$(mktemp "${TMPDIR:-/tmp}/era-app-XXXXXXXX")"
trap 'rm -f -- "$archive"' EXIT
digest="$("$PYTHON" -X utf8 "$REPO/tools/era_bundle.py" --out "$archive")"
[[ "$digest" =~ ^[a-f0-9]{64}$ ]] || exit 1
remote="app-${archive##*/}.tgz"
ssh -o BatchMode=yes "$HOST" "umask 077 && mkdir -p ~/era && cat > ~/era/$remote" < "$archive"
ssh -o BatchMode=yes "$HOST" "bash -s -- $PORT $GENERATOR '' $remote $digest" < "$HERE/era-server-install.sh"
echo "Deployed on $HOST. Forward 127.0.0.1:$PORT over SSH to access ERA."

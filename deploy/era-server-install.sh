#!/usr/bin/env bash
# Sent over SSH. Every release has immutable paths for its app and virtual environment.
set -euo pipefail
umask 077
PORT="${1:-18765}"
GENERATOR="${2:-openai}"
BUNDLE="${4:-app.tgz}"
EXPECTED="${5:-}"
[[ "$PORT" =~ ^[0-9]{1,5}$ && "$GENERATOR" =~ ^(scripted|openai)$ ]] || exit 2
[[ "$BUNDLE" =~ ^app(-[a-zA-Z0-9-]+)?\.tgz$ ]] || exit 2
ROOT="${ERA_DEPLOY_ROOT:-$HOME/era}"
mkdir -p "$ROOT"/{tasks,runs,logs,entries,releases}
cd "$ROOT"
exec 9>"$ROOT/deploy.lock"
flock -n 9 || { echo 'Another deployment is in progress' >&2; exit 1; }
if [[ -n "$EXPECTED" || "$BUNDLE" != app.tgz ]]; then
  [[ "$EXPECTED" =~ ^[a-f0-9]{64}$ ]] || exit 2
  BUNDLE_PATH="$ROOT/$BUNDLE"
  trap 'rm -f -- "$BUNDLE_PATH"' EXIT
  printf '%s  %s\n' "$EXPECTED" "$BUNDLE" | sha256sum -c -
fi

RELEASE="$(mktemp -d "$ROOT/releases/era-XXXXXXXX")"
APP="$RELEASE/app"
mkdir "$APP"
tar xzf "$BUNDLE" -C "$APP"
export PATH="$HOME/.local/bin:$PATH"
if ! command -v uv >/dev/null 2>&1; then
  curl -LsSf --max-time 30 https://astral.sh/uv/install.sh | sh || python3 -m pip install --user uv
fi
export UV_PROJECT_ENVIRONMENT="$RELEASE/venv"
cd "$APP/python"
uv sync --frozen --python 3.12 --extra cpu --extra notebook --extra upstream --no-dev
PYTHON="$RELEASE/venv/bin/python"
export ERA_ENTRIES_DIR="$APP/entries"
export ERA_USER_ENTRIES_DIR="$ROOT/entries"
export ERA_UPSTREAM_DIR="$APP/upstream/era"
export ERA_UPSTREAM_MANIFEST="$APP/upstream/era.manifest.jsonl"
export ERA_UPSTREAM_TOOL="$APP/tools/era_upstream.py"
export ERA_TASKS_DIR="$APP/tasks" ERA_USER_TASKS_DIR="$ROOT/tasks" ERA_RUNS_DIR="$ROOT/runs"
export ERA_GENERATOR="$GENERATOR" ERA_LLM_API_KEY_ENV=ERA_LLM_API_KEY
if [[ "$GENERATOR" == scripted ]]; then
  scripts="${3:-$APP/examples/scripted}"
  export ERA_SCRIPTED_PROGRAMS="${scripts/#\~/$HOME}"
fi
echo "Checking official archive and extracted source in $RELEASE"
"$PYTHON" "$ERA_UPSTREAM_TOOL" verify --archive "$APP/upstream/era.tar.gz" --manifest "$ERA_UPSTREAM_MANIFEST"
tar xzf "$APP/upstream/era.tar.gz" -C "$APP/upstream" era
rm -f -- "$APP/upstream/era.tar.gz"
"$RELEASE/venv/bin/era" entries --wait
"$PYTHON" "$APP/deploy/switch_service.py" "$PORT"

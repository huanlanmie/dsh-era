#!/usr/bin/env bash
# Install or update the ERA service on a GPU server, then (re)start it.
#
# Runs ON THE SERVER. The caller (deploy.ts / deploy-server.sh) uploads an app tarball to
# ~/era/app.tgz, then pipes this script to `ssh <host> 'bash -s' -- <args>`. No sudo, everything
# under ~/era:
#
#   ~/era/app/          the era-runner sources (python/), the scripted example programs and the
#                       built-in task definitions (app/tasks, read-only for the service)
#   ~/era/tasks/        the tasks created in the dashboard (writable, every save a git commit)
#   ~/era/runs/         the runs
#   ~/era/logs/         service log
#   ~/era/service.env   the environment the service starts with (default generator)
#
# Usage (on the server): bash era-server-install.sh <port> [ generator ] [ scripted-programs-dir ]
set -euo pipefail

PORT="${1:-18765}"
GENERATOR="${2:-openai}"

ERA_ROOT="$HOME/era"
APP_DIR="$ERA_ROOT/app"
ENV_FILE="$ERA_ROOT/service.env"
# The Python environment lives beside the app so an update only has to install what changed.
export UV_PROJECT_ENVIRONMENT="$ERA_ROOT/venv"
# The caller cannot know the server home, so a leading ~ in the argument is normalized here.
SCRIPTED_DIR="${3:-$APP_DIR/examples/scripted}"
SCRIPTED_DIR="${SCRIPTED_DIR/#\~/$HOME}"

mkdir -p "$ERA_ROOT/tasks" "$ERA_ROOT/runs" "$ERA_ROOT/logs"

echo "== unpacking the app =="
if [ -f "$ERA_ROOT/app.tgz" ]; then
  # Unpack beside the app, then swap: a half-unpacked archive never replaces a working install,
  # and the app directory is replaced, not merged, so a file deleted from the sources cannot
  # survive the update. Whatever happens next, the leftovers of the swap are removed on exit.
  rm -rf "$APP_DIR.new"
  mkdir -p "$APP_DIR.new"
  trap 'rm -rf "$APP_DIR.new" "$APP_DIR.old"' EXIT
  tar xzf "$ERA_ROOT/app.tgz" -C "$APP_DIR.new"
  rm -rf "$APP_DIR.old"
  if [ -d "$APP_DIR" ]; then mv "$APP_DIR" "$APP_DIR.old"; fi
  mv "$APP_DIR.new" "$APP_DIR"
  rm -rf "$APP_DIR.old"
else
  echo "note: no $ERA_ROOT/app.tgz; updating an existing install" >&2
fi

echo "== ensuring uv and a modern Python =="
# uv lives in ~/.local/bin after its installer; a later run must find it before checking.
export PATH="$HOME/.local/bin:$PATH"
if ! command -v uv >/dev/null 2>&1; then
  # Primary: the standalone installer. Fallback: pip from PyPI (uv ships self-contained wheels).
  curl -LsSf --max-time 30 https://astral.sh/uv/install.sh | sh \
    || pip3 install --user uv \
    || python3 -m pip install --user uv
fi
command -v uv >/dev/null 2>&1 || { echo "uv could not be installed" >&2; exit 1; }
cd "$APP_DIR/python"
uv python install 3.12 >/dev/null 2>&1 || true
uv sync --extra cpu --extra notebook

echo "== writing $ENV_FILE =="
cat > "$ENV_FILE" <<ENV
export ERA_GENERATOR="$GENERATOR"
export ERA_LLM_API_KEY_ENV="ERA_LLM_API_KEY"
ENV
if [ "$GENERATOR" = "scripted" ] && [ -n "$SCRIPTED_DIR" ]; then
  echo "export ERA_SCRIPTED_PROGRAMS=\"$SCRIPTED_DIR\"" >> "$ENV_FILE"
fi
chmod 600 "$ENV_FILE"

echo "== stopping a previous service =="
# Only the service on this port: worker processes of running searches are left alone, and the
# new service picks them up again (liveness reconcile).
pkill -u "$(id -u)" -f "era serve --host 127.0.0.1 --port $PORT" 2>/dev/null || true
pkill -u "$(id -u)" -f "cli.py serve --host 127.0.0.1 --port $PORT" 2>/dev/null || true
pkill -u "$(id -u)" -f "cli\" serve --host 127.0.0.1 --port $PORT" 2>/dev/null || true
sleep 1

echo "== starting the service on 127.0.0.1:$PORT =="
cd "$APP_DIR/python"
# shellcheck disable=SC1090
source "$ENV_FILE"
nohup uv run era serve --host 127.0.0.1 --port "$PORT" \
  --tasks-dir "$APP_DIR/tasks" --user-tasks-dir "$ERA_ROOT/tasks" --runs-dir "$ERA_ROOT/runs" \
  >> "$ERA_ROOT/logs/serve.log" 2>&1 &

echo "== health check =="
for _ in $(seq 1 40); do
  sleep 1
  status=$(curl -sS -m 3 -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PORT/era/api/health" 2>/dev/null || echo 000)
  if [ "$status" = "200" ]; then
    echo "healthy: http://127.0.0.1:$PORT/era/api/health"
    curl -sS -m 3 "http://127.0.0.1:$PORT/era/api/health" | head -c 400; echo
    exit 0
  fi
done
echo "the service did not become healthy; last log lines:" >&2
tail -20 "$ERA_ROOT/logs/serve.log" >&2
exit 1

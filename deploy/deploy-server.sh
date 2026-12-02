#!/usr/bin/env bash
# Deploy the ERA service to a server over SSH and start it there.
#
#   ./deploy-server.sh <ssh-alias> [port]
#
# Example: ./deploy-server.sh gpu-server 18765
#
# What it does:
#   1. packs the era-runner sources and the scripted example programs into a tarball,
#   2. uploads it (plus the task definitions) to ~/era/ on the server,
#   3. runs era-server-install.sh there: uv + Python 3.12 + dependencies + service restart,
#   4. checks the health endpoint through an SSH tunnel.
#
# The service binds the server's loopback only; nothing is exposed to the network. The plugin
# later reaches it through its own tunnel (config `targets: [{kind: ssh, ...}]`).
set -euo pipefail

HOST="${1:?usage: deploy-server.sh <ssh-alias> [port]}"
PORT="${2:-18765}"
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"

echo "== packing =="
TARBALL="$(mktemp -t era-app-XXXX.tgz)"
tar czf "$TARBALL" -C "$REPO" python/pyproject.toml python/uv.lock python/src examples/scripted tasks/cpu_regression tasks/nnunet_lidc tasks/README.md
ls -la "$TARBALL"

echo "== uploading =="
ssh -o BatchMode=yes -o LogLevel=ERROR "$HOST" "mkdir -p ~/era/tasks ~/era/runs ~/era/logs"
scp -o BatchMode=yes -o LogLevel=ERROR -q "$TARBALL" "$HOST:era/app.tgz"
scp -o BatchMode=yes -o LogLevel=ERROR -q -r "$REPO/tasks/." "$HOST:era/tasks/"
rm -f "$TARBALL"

echo "== installing and starting on $HOST =="
# The install script reads the tarball from ~/era/app.tgz; it arrives on stdin.
ssh -o BatchMode=yes -o LogLevel=ERROR "$HOST" 'bash -s --' < "$HERE/era-server-install.sh" "$PORT" "${ERA_GENERATOR:-scripted}"

echo "== verifying through a tunnel =="
ssh -f -N -o BatchMode=yes -o ExitOnForwardFailure=yes -L "127.0.0.1:18799:127.0.0.1:$PORT" "$HOST"
sleep 2
curl -sS -m 10 "http://127.0.0.1:18799/era/api/health" | head -c 400; echo
echo
echo "done. The service on $HOST answers at 127.0.0.1:$PORT (server-local);"
echo "this machine can reach it through a tunnel: ssh -N -L 127.0.0.1:<local>:127.0.0.1:$PORT $HOST"
pkill -f "127.0.0.1:18799:127.0.0.1:$PORT" 2>/dev/null || true

"""Replace only the managed ERA listener. Keep prior releases alive for detached workers."""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import ProxyHandler, build_opener

import psutil


def health(port: int) -> dict:
    local = build_opener(ProxyHandler({}))
    with local.open(f"http://127.0.0.1:{port}/era/api/health", timeout=4) as response:
        return json.load(response)


def listener(port: int) -> psutil.Process | None:
    for sock in psutil.net_connections(kind="tcp4"):
        if sock.status == psutil.CONN_LISTEN and sock.laddr == ("127.0.0.1", port):
            if sock.pid is None:
                raise RuntimeError(f"cannot identify the owner of port {port}")
            return psutil.Process(sock.pid)
    return None


def start(command: list[str], cwd: Path, env: dict[str, str], log: Path) -> subprocess.Popen:
    with log.open("ab") as output:
        return subprocess.Popen(
            command, cwd=cwd, env=env, start_new_session=True, stdin=subprocess.DEVNULL,
            stdout=output, stderr=subprocess.STDOUT,
        )


def wait_ready(process: subprocess.Popen, port: int, commit: str | None = None) -> None:
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"service exited with code {process.returncode}, see logs/serve.log")
        try:
            status = health(port)
        except OSError:
            time.sleep(0.5)
            continue
        owner = listener(port)
        if owner is None or owner.pid != process.pid or status.get("service") != "era-runner":
            raise RuntimeError("the answering process is not the new ERA service")
        if commit is None:
            return
        source = status.get("upstream", {})
        if source.get("state") in ("verifying", "unknown"):
            time.sleep(1)
            continue
        if source.get("state") != "verified" or source.get("commit") != commit:
            raise RuntimeError(f"service source verification failed: {source}")
        if "entries" not in status.get("capabilities", []):
            raise RuntimeError("service does not support original entries")
        return
    raise RuntimeError("timed out waiting for the service to verify its source")


def switch(port: int) -> None:
    app = Path(__file__).resolve().parents[1]
    release = app.parent
    root = release.parents[1]
    current = root / "app"
    log = root / "logs/serve.log"
    with (app / "upstream/era.manifest.jsonl").open(encoding="utf-8") as manifest:
        commit = json.loads(manifest.readline())["commit"]
    pending = release / "pending"
    pending.symlink_to(app)
    old = listener(port)
    previous = None
    if old is not None:
        command = old.cmdline()
        cwd = Path(old.cwd())
        if cwd != current.resolve() / "python" or "serve" not in command or old.uids().real != os.getuid():
            raise RuntimeError(f"port {port} is not managed by this installation")
        status = health(port)
        if status.get("service") != "era-runner":
            raise RuntimeError("port is occupied by a different service")
        if status.get("queued_runs") or (not current.is_symlink() and status.get("active_runs")):
            raise RuntimeError("wait for queued runs and any active legacy runs before upgrading")
        previous = (command, cwd, old.environ())
    command = [str(release / "venv/bin/era"), "serve", "--host", "127.0.0.1", "--port", str(port)]
    legacy = release / "previous-app"
    candidate = None
    try:
        if old is not None:
            old.terminate()
            old.wait(timeout=30)
        candidate = start(command, app / "python", dict(os.environ), log)
        wait_ready(candidate, port, commit)
        if current.is_dir() and not current.is_symlink():
            current.rename(legacy)
        pending.replace(current)
    except BaseException:
        if candidate is not None and candidate.poll() is None:
            candidate.terminate()
            candidate.wait(timeout=30)
        if legacy.is_dir() and not current.exists():
            legacy.rename(current)
        if previous and listener(port) is None:
            wait_ready(start(*previous, log), port)
            print("Previous ERA service restored", file=sys.stderr)
        raise
    print(f"ERA ready on 127.0.0.1:{port}, commit {commit}, release {release.name}")


def interrupted(signum: int, _frame: object) -> None:
    raise InterruptedError(f"installation interrupted by signal {signum}")


if __name__ == "__main__":
    signal.signal(signal.SIGHUP, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    switch(int(sys.argv[1]))

"""The process tree of an original entry: who they are, whether they live, how they end.

Shared by the service (which starts a run and reads its state back) and the per-run
supervisor (``era_runner.upstream_worker``), and kept free of service imports so the
supervisor starts fast. Everything here works on Windows and on POSIX.
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import psutil

from era_runner.engine.eventlog import read_json

# Every process of a run carries this, so one that left its process group can still be found.
RUN_MARKER = "ERA_UPSTREAM_RUN_ID"
# The plugin's own worker knobs never reach an entry: no model configuration is injected.
PLUGIN_ENV = ("ERA_GENERATOR", "ERA_SCRIPTED_PROGRAMS")
# Nor does the service's own bearer token: an entry reads its own credential (declared in its
# descriptor), and a secret of this service has no business in a third-party process.
PLUGIN_ENV_PREFIX = "ERA_LLM_"
SERVICE_TOKEN = "ERA_SERVICE_TOKEN"
STOP_GRACE_SEC = 5.0
KILL_WAIT_SEC = 3.0


def identity() -> dict[str, Any]:
    """pid plus the process creation time, so a recycled pid is never mistaken for the original."""
    return identity_of(os.getpid())


def identity_of(pid: int) -> dict[str, Any]:
    who: dict[str, Any] = {"pid": pid}
    try:
        who["create_time"] = psutil.Process(pid).create_time()
    except psutil.Error:  # noqa: PERF203 - identity is best effort; liveness falls back to the pid
        who["create_time"] = None
    return who


def entry_environment(base: Mapping[str, str], additions: Mapping[str, str]) -> dict[str, str]:
    """What an entry runs with: the service's environment without the plugin's worker knobs and
    without the service's own token, plus what the entry's own launcher declares."""
    env = {
        key: value
        for key, value in base.items()
        if not key.startswith(PLUGIN_ENV_PREFIX) and key not in PLUGIN_ENV and key != SERVICE_TOKEN
    }
    env.update(additions)
    return env


def process_alive(record: Mapping[str, Any] | None, *, must_mention: str = "") -> bool:
    """Whether the process a record names still runs. A record without a creation time is
    trusted only when the command line says who it is.

    A process that died but has not been collected by its parent yet (a zombie, on POSIX)
    still has its pid and its creation time: it is dead all the same. A supervisor that was
    killed is one, until the service that started it collects it."""
    if not record or not isinstance(record.get("pid"), int):
        return False
    pid = int(record["pid"])
    try:
        if not psutil.pid_exists(pid):
            return False
        process = psutil.Process(pid)
        if process.status() == psutil.STATUS_ZOMBIE:
            return False
        created = record.get("create_time")
        if created is not None:
            return abs(process.create_time() - float(created)) < 0.5
        return not must_mention or any(must_mention in part for part in process.cmdline())
    except psutil.Error:
        return False


def record_alive(run_dir: Path, *names: str, must_mention: str = "") -> bool:
    """The first record that names a live process, checking the files in order."""
    for name in names:
        if process_alive(read_json(run_dir / name), must_mention=must_mention):
            return True
    return False


def _carries(process: psutil.Process | None, run_id: str) -> bool:
    """Whether the process is still the run's own (it carries the run's marker)."""
    if process is None:
        return False
    try:
        return process.environ().get(RUN_MARKER) == run_id
    except psutil.Error:
        return False


def terminate_tree(pid: int, run_id: str, *, grace: float = STOP_GRACE_SEC) -> None:
    """Ends the process and everything it started.

    POSIX: the entry runs in a session of its own, so the whole group gets SIGTERM, then
    SIGKILL. Windows has no polite signal for console programs, so the OS ends the tree by
    parent id. Either way a last pass looks for processes of the run that left the tree.
    """
    root: psutil.Process | None = None
    try:
        root = psutil.Process(pid)
        tree = [*root.children(recursive=True), root]
    except psutil.Error:
        tree = []
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, check=False)
    elif _carries(root, run_id):
        # Only a process that is still the run's own has its group signalled: the moment it
        # exits its pid may be given to something else. What is left of the group is swept below.
        try:
            os.killpg(pid, signal.SIGTERM)
        except OSError:
            pass
    for process in reversed(tree):
        try:
            process.terminate()
        except psutil.Error:
            # Already gone, or not ours to signal: the kill below and the sweep are the safety net.
            continue
    _, alive = psutil.wait_procs(tree, timeout=grace)
    for process in alive:
        try:
            process.kill()
        except psutil.Error:
            continue
    psutil.wait_procs(alive, timeout=KILL_WAIT_SEC)
    _sweep(run_id)


def _sweep(run_id: str) -> None:
    """Kills what is left of a run: processes still carrying its marker (one that called
    setsid, a double-forking daemon)."""
    for process in psutil.process_iter():
        try:
            if process.environ().get(RUN_MARKER) == run_id:
                process.kill()
        except psutil.Error:
            continue

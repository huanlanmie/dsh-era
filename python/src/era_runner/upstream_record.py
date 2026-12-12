"""The records of an original-entry run, written by the service and by the supervisor.

Both write ``summary.json`` and read each other's files, so the names and the one function
that ends a run live here. A run folder (``runs/<run_id>/``) holds:

  summary.json       the state, as the service and then the supervisor write it
  request.json       what was submitted: the entry, every input as sent, the request id
  entry.json         the descriptor as it was when the run started
  plan.json          what the supervisor executes (argv, cwd, files, output folder)
  stdin.bin          the standard input of the entry, when an input goes that way
  launch.json        the supervisor's pid, written by the service right after starting it
  supervisor.json    the supervisor's own identity (pid and creation time)
  process.json       the entry's process: pid, creation time, start, end, exit code
  upstream.log       everything the entry printed
  supervisor.log     what went wrong on this side, if it did
  source_check.json  the verification report of the source tree (official entries)
  upstream.json      how it ended: state, failure, exit code, times
  STOP               touched to stop: the supervisor sees it and ends the entry's process tree
  results/           the entry's output folder, unless the entry writes somewhere of its own
  work/              the writable copy of the source tree (official entries)
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from era_runner.engine.eventlog import read_json, write_json

SOURCE = "upstream"
STOP_FILE = "STOP"
REQUESTS_DIR = "_requests"
LOG_FILE = "upstream.log"
SUPERVISOR_LOG = "supervisor.log"
RECORD_FILE = "upstream.json"
PLAN_FILE = "plan.json"
ENTRY_FILE = "entry.json"
REQUEST_FILE = "request.json"
LAUNCH_FILE = "launch.json"
SUPERVISOR_FILE = "supervisor.json"
PROCESS_FILE = "process.json"
CHECK_FILE = "source_check.json"
STDIN_FILE = "stdin.bin"
RESULTS_DIR = "results"
WORK_DIR = "work"
INPUTS_DIR = "inputs"
RUN_FILES = (
    LOG_FILE,
    REQUEST_FILE,
    PLAN_FILE,
    ENTRY_FILE,
    CHECK_FILE,
    RECORD_FILE,
    SUPERVISOR_FILE,
    SUPERVISOR_LOG,
    LAUNCH_FILE,
    PROCESS_FILE,
)
SUPERVISOR_MENTION = "era_runner.upstream_worker"

# How a run that is not "completed" ended:
#   cancelled     stopped while it was still waiting for a slot
#   stopped       stopped by the user while it ran
#   experiment    the entry exited with another code than its success needs
#   no-result     the entry exited as expected but did not write its results
#   launch        the entry's process could not be started
#   source-check  the source tree did not verify as the pinned tree
#   interrupted   the processes are gone and no final record was written
FAILURES = ("cancelled", "stopped", "experiment", "no-result", "launch", "source-check", "interrupted")


def now_iso() -> str:
    from datetime import UTC, datetime

    return datetime.now(UTC).isoformat()


def write_stub(summary: Mapping[str, Any]) -> None:
    run_dir = Path(summary["run_dir"])
    write_json(run_dir / "summary.json", dict(summary))


def read_summary(run_dir: Path) -> dict[str, Any] | None:
    return read_json(run_dir / "summary.json")


def finish(run_dir: Path, *, state: str, failure: str, reason: str, exit_code: int | None, at: str) -> dict[str, Any]:
    """Ends a run: the final record and, on top of what is already there, the summary.
    Returns the summary as written."""
    previous = read_json(run_dir / RECORD_FILE) or {}
    process = read_json(run_dir / PROCESS_FILE) or {}
    write_json(
        run_dir / RECORD_FILE,
        {
            **previous,
            "state": state,
            "failure": failure,
            "reason": reason,
            "exit_code": exit_code if exit_code is not None else previous.get("exit_code"),
            "started_at": process.get("started_at") or previous.get("started_at"),
            "finished_at": at,
        },
    )
    summary = read_summary(run_dir) or {}
    merged = {
        **summary,
        "state": state,
        "failure": failure,
        "error": None if state == "completed" else reason,
        "exit_code": exit_code if exit_code is not None else summary.get("exit_code"),
        "started_at": process.get("started_at") or summary.get("started_at"),
        "finished_at": at,
        "updated_at": at,
    }
    write_json(run_dir / "summary.json", merged)
    return merged


def touch_stop(run_dir: Path) -> None:
    (run_dir / STOP_FILE).touch()


def stop_requested(run_dir: Path) -> bool:
    return (run_dir / STOP_FILE).exists()


def tail(path: Path, limit: int) -> str:
    """The last ``limit`` bytes of a text file, starting at a whole line."""
    try:
        size = path.stat().st_size
        if size == 0:
            return ""
        with path.open("rb") as handle:
            handle.seek(max(0, size - limit))
            data = handle.read()
    except OSError:
        return ""
    if size > limit:
        data = data.partition(b"\n")[2]
    return data.decode("utf-8", errors="replace")


def summarize(summary: Mapping[str, Any], *, clock: Callable[[], str] = now_iso) -> dict[str, Any]:
    """The summary fields every original-entry run has, with the missing ones filled."""
    return {
        "schema_version": 1,
        "source": SOURCE,
        "state": "running",
        "created_at": clock(),
        "updated_at": clock(),
        "exit_code": None,
        "error": None,
        "failure": "",
        **dict(summary),
    }

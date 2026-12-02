"""One search as an independent process: ``python -m era_runner.worker``.

The service starts one worker per run and never owns the search itself, so a service restart
leaves running searches untouched. A failure that keeps a run from starting is recorded in the
run's ``worker.json`` (``state: error``) so the service reports it instead of a vanished run.
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from era_runner.engine.eventlog import write_json
from era_runner.engine.generators import ScriptedGenerator, build_generator
from era_runner.engine.run import RunOptions, execute_run
from era_runner.protocol.task_spec import load_task

WORKER_FILE = "worker.json"


def process_identity() -> dict[str, Any]:
    """pid plus process creation time, so a recycled pid is never mistaken for a live worker."""
    identity: dict[str, Any] = {"pid": os.getpid()}
    try:
        import psutil

        identity["create_time"] = psutil.Process().create_time()
    except Exception:  # noqa: BLE001 - the identity is best effort; liveness falls back to the pid
        identity["create_time"] = None
    return identity


def _record(runs_dir: Path, run_id: str, started_at: str, **fields: Any) -> None:
    try:
        write_json(
            runs_dir / run_id / WORKER_FILE,
            {**process_identity(), "started_at": started_at, **fields},
        )
    except OSError:
        pass


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="era-worker")
    parser.add_argument("--task", required=True, help="path to the task.yaml")
    parser.add_argument("--runs-dir", required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--generator", default="openai")
    parser.add_argument("--scripted", nargs="*", default=[], help="programs for --generator scripted")
    parser.add_argument("--iterations", type=int, default=None)
    parser.add_argument("--label", default="")
    parser.add_argument("--baseline-only", action="store_true", help="evaluate the baseline only (task validation)")
    args = parser.parse_args(argv)

    runs_dir = Path(args.runs_dir).resolve()
    started_at = datetime.now(UTC).isoformat()
    _record(runs_dir, args.run_id, started_at, state="running")
    try:
        task = load_task(args.task)
        # A baseline-only run never generates: no model configuration is needed for it.
        generator = (
            ScriptedGenerator([])
            if args.baseline_only
            else build_generator(args.generator, scripted=[Path(p) for p in args.scripted])
        )
        summary = execute_run(
            task,
            runs_dir=runs_dir,
            generator=generator,
            options=RunOptions(
                run_id=args.run_id, iterations=args.iterations, label=args.label, baseline_only=args.baseline_only
            ),
        )
    except Exception as error:  # noqa: BLE001 - reported through the file, never as an unreadable traceback
        message = f"{type(error).__name__}: {error}"
        _record(
            runs_dir,
            args.run_id,
            started_at,
            finished_at=datetime.now(UTC).isoformat(),
            state="error",
            error=message,
        )
        print(f"era-worker: {message}", file=sys.stderr)
        return 2
    _record(
        runs_dir,
        args.run_id,
        started_at,
        finished_at=datetime.now(UTC).isoformat(),
        state=summary["state"],
    )
    return 0 if summary["state"] == "completed" else 1


if __name__ == "__main__":
    raise SystemExit(main())

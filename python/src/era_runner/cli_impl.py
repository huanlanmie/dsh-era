"""The ``run``, ``list`` and ``show`` commands (kept out of ``cli.py`` so ``--help`` stays instant)."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from era_runner.engine import view
from era_runner.engine.errors import TaskNotReady
from era_runner.engine.eventlog import read_events, read_json
from era_runner.engine.generators import GenerationError, build_generator
from era_runner.engine.run import RunOptions, execute_run
from era_runner.protocol.events import Event
from era_runner.protocol.task_spec import load_task

SAFE_RUN_ID = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-")


def _runs_dir(args: argparse.Namespace) -> Path:
    return Path(getattr(args, "runs_dir", None) or os.environ.get("ERA_RUNS_DIR") or "runs").resolve()


def _brief(value: float | None) -> str:
    return "-" if value is None else f"{value:.6g}"


def _first_line(text: str | None, limit: int = 160) -> str:
    return (text or "").splitlines()[0][:limit] if text else ""


def _trace(event: Event) -> None:
    """One line per notable event of a foreground run."""
    data = event.data
    if event.type == "baseline.evaluated":
        print(f"baseline C00: {_brief(data.primary_value)}")
    elif event.type == "iteration.started":
        top = ", ".join(f"{p.candidate_id}={p.puct:.3f}" for p in sorted(data.puct, key=lambda p: -p.puct)[:3])
        print(f"round {data.iteration}: parent {data.parent_id}  (puct {top})")
    elif event.type == "candidate.generated":
        print(f"  {data.candidate_id}: {_first_line(data.hypothesis)}")
    elif event.type == "candidate.evaluated":
        guards = "" if all(g.passed for g in data.guards) else " GUARD VIOLATED"
        print(f"  {data.candidate_id}: {_brief(data.primary_value)}{guards}{' (cached)' if data.cached else ''}")
    elif event.type == "candidate.failed":
        print(f"  {data.candidate_id}: FAILED at {data.stage}: {_first_line(data.reason)}")
    elif event.type == "run.error":
        print(f"  ! {data.message}")


def run_command(args: argparse.Namespace) -> int:
    runs_dir = _runs_dir(args)
    try:
        task = load_task(args.task)
        generator = build_generator(args.generator, scripted=args.scripted or ())
    except (OSError, ValueError, LookupError, GenerationError) as error:
        print(f"era run: {error}", file=sys.stderr)
        return 2

    try:
        summary = execute_run(
            task,
            runs_dir=runs_dir,
            generator=generator,
            options=RunOptions(iterations=args.iterations, label=args.label),
            on_event=None if args.quiet else _trace,
        )
    except (NotImplementedError, TaskNotReady) as error:
        print(f"era run: {error}", file=sys.stderr)
        return 2
    except GenerationError as error:
        print(f"era run: {error}", file=sys.stderr)
        return 2

    best = summary.get("best") or {}
    print(
        f"run {summary['run_id']}: {summary['state']}; "
        f"{summary['iterations']['completed']}/{summary['iterations']['total']} rounds; "
        f"best {best.get('candidate_id', '-')} = {_brief(best.get('value'))}"
    )
    return 0 if summary["state"] == "completed" else 1


def load_summary(runs_dir: Path, run_id: str) -> dict | None:
    """The stored summary; when it is missing (a crash before the last write) the fold of the log."""
    if not run_id or any(ch not in SAFE_RUN_ID for ch in run_id):
        return None
    summary = read_json(runs_dir / run_id / "summary.json")
    if summary is None and (runs_dir / run_id / "events.jsonl").is_file():
        summary = view.fold_events(view.empty_summary(), read_events(runs_dir / run_id / "events.jsonl"))
    return summary


def _origin(summary: dict) -> str:
    """How a run was started, in a word: the entry it ran, or the plugin's own search."""
    if summary.get("source") == "upstream":
        return f"entry {summary.get('entry_id', '?')}"
    return f"task {summary.get('task_id', '?')}"


def list_command(args: argparse.Namespace) -> int:
    runs_dir = _runs_dir(args)
    rows: list[str] = []
    if runs_dir.is_dir():
        for path in sorted(p for p in runs_dir.iterdir() if p.is_dir() and not p.name.startswith(("_", "."))):
            summary = load_summary(runs_dir, path.name)
            if summary is None:
                continue
            if summary.get("source") == "upstream":
                exit_code = summary.get("exit_code")
                ended = "" if summary.get("state") != "failed" else f"  exit code {exit_code}"
                rows.append(
                    f"{path.name:<34} {summary.get('state', '?'):<9} "
                    f"[original {_origin(summary)}]{ended}  {summary.get('label', '')}".rstrip()
                )
                continue
            best = summary.get("best") or {}
            iterations = summary.get("iterations", {})
            score = f"best {best.get('candidate_id', '-')} = {_brief(best.get('value'))}"
            rows.append(
                f"{path.name:<34} {summary.get('state', '?'):<9} "
                f"{iterations.get('completed', 0):>3}/{str(iterations.get('total') or '?'):<3} "
                f"{score}  {summary.get('label', '')}".rstrip()
            )
    print("\n".join(rows) if rows else f"no runs in {runs_dir}")
    return 0


def show_command(args: argparse.Namespace) -> int:
    runs_dir = _runs_dir(args)
    summary = load_summary(runs_dir, args.run_id)
    if summary is None:
        print(f"no run {args.run_id!r} in {runs_dir}")
        return 1
    iterations = summary.get("iterations", {})
    best = summary.get("best") or {}
    print(
        f"run {summary.get('run_id')}  {_origin(summary)}  state {summary.get('state')}  "
        f"rounds {iterations.get('completed')}/{iterations.get('total')}"
    )
    if summary.get("source") == "upstream":
        # An original entry: what was submitted, how it ended and where the results are.
        request = read_json(runs_dir / args.run_id / "request.json") or {}
        plan = read_json(runs_dir / args.run_id / "plan.json") or {}
        print(
            f"entry {summary.get('entry_id')}  label {summary.get('label', '')!r}  "
            f"request id {summary.get('request_id') or '-'}"
        )
        for name, record in (request.get("inputs") or {}).items():
            shown = record.get("delivered") or ""
            if record.get("state") == "omitted":
                shown = "(omitted: the entry's own default)"
            print(f"  {name}: {record.get('state')}  {shown[:160]}")
        print(f"command: {' '.join(plan.get('argv') or [])[:400]}")
        print(f"exit code {summary.get('exit_code')}  output {summary.get('output_dir', '')}")
        print(f"error: {summary.get('error')}")
        return 0
    print(f"best {best.get('candidate_id', '-')} = {_brief(best.get('value'))}  error: {summary.get('error')}")
    baseline = summary.get("baseline")
    if baseline:
        print(f"  C00  round 0   <- -     baseline    value={_brief(baseline.get('value'))}")
    for row in summary.get("rows", []):
        failure = row.get("failure") or {}
        print(
            f"  {row['candidate_id']:<4} round {row['iteration']:<3} <- {row.get('parent_id') or '-':<4} "
            f"{row['state']:<10} value={_brief(row.get('value'))} {_first_line(failure.get('reason'), 100)}"
        )
    return 0


def entries_command(args: argparse.Namespace) -> int:
    """The original entries this machine knows, and whether each can start here — said by this
    machine's own process: the interpreter, the dependencies, the data and the official source
    tree are looked for here, not on the machine that deployed them.

    With ``--wait`` the verification of the source tree is waited for, and the exit code says
    whether what an original entry needs to run here is in place: a descriptor that did not
    load, or a source tree that is not the pinned one, ends with 1. An entry that is not ready
    for its own reasons (a credential, data that has to be fetched, a notebook) does not.
    """
    from era_runner.cli import service_config
    from era_runner.service.runs import RunManager

    wait = bool(getattr(args, "wait", False))
    config = service_config(runs_dir=getattr(args, "runs_dir", None))
    manager = RunManager(config)
    loaded = manager.entry_problems()
    for problem in loaded:
        print(f"not loaded: {problem}")
    rows = manager.list_entries(wait=wait)
    if not rows:
        print(
            f"no original entries are registered here (built-in: {config.entries_dir}, own: {config.user_entries_dir})"
        )
    for entry in rows:
        state = "ready" if entry.ready else "not ready"
        print(f"{entry.entry_id:<40} {state:<10} [{entry.source.kind} {entry.source.version or '-'}] {entry.title}")
        print(f"{'':<40} from {entry.file}")
        for blocker in entry.blockers:
            print(f"{'':<40} - {blocker}")
    source = manager.source_status()
    what = {
        "verified": "is the pinned tree",
        "mismatch": "is NOT the pinned tree",
        "verifying": "is being verified",
    }.get(source.state, "is not installed")
    print(f"source tree {source.commit[:12] or '-'}: {what}")
    for problem in source.problems:
        print(f"{'':<20}- {problem}")
    if not wait:
        return 0
    return 0 if source.state == "verified" and not loaded and rows else 1

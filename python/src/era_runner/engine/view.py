"""A pure fold of a run's events into its summary (the Python twin of ``plugin/src/viewmodel.ts``).

The service and the conversation tools read the same records as the dashboard: both fold
``events.jsonl`` the same way (design rule 10).
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from era_runner.protocol.events import Event

ACTIVE_CANDIDATE_STATES = ("executing", "evaluating", "generating")


def empty_summary() -> dict[str, Any]:
    return {
        "run_id": None,
        "task_id": None,
        "state": "running",
        "iterations": {"completed": 0, "total": None},
        "created_at": None,
        "updated_at": None,
        "finished_at": None,
        "baseline": None,
        "rows": [],
        "best": None,
        "stopped_reason": None,
        "error": None,
        "last_seq": 0,
    }


def _new_row(candidate_id: str, iteration: int, parent_id: str | None) -> dict[str, Any]:
    return {
        "candidate_id": candidate_id,
        "iteration": iteration,
        "parent_id": parent_id,
        "state": "queued",
        "hypothesis": "",
        "changes": [],
        "program_hash": None,
        "model": None,
        "value": None,
        "search_score": None,
        "guards_passed": None,
        "failure": None,
        "attempt_id": None,
        "epoch": None,
        "epochs": None,
        "started_at": None,
        "finished_at": None,
        "cached": False,
    }


def _scored(row: dict[str, Any], time: str, data: Any) -> dict[str, Any]:
    return {
        **row,
        "state": "completed",
        "value": data.primary_value,
        "search_score": data.search_score,
        "guards_passed": all(verdict.passed for verdict in data.guards),
        "cached": data.cached,
        "finished_at": time,
    }


ACTIVE_STATES = ("queued", *ACTIVE_CANDIDATE_STATES)


BASELINE_ID = "C00"


def _patch(
    rows: list[dict[str, Any]],
    candidate_id: str,
    changes: dict[str, Any],
    *,
    failed: tuple[int, str | None] | None = None,
) -> list[dict[str, Any]]:
    """Updates one candidate's row.

    The baseline (C00) lives in ``summary["baseline"]``, never in the rows. A candidate that failed
    before it was generated has no row yet: ``failed`` carries its (iteration, parent) to create one.
    """
    if candidate_id == BASELINE_ID:
        return rows
    for index, row in enumerate(rows):
        if row["candidate_id"] == candidate_id:
            return [*rows[:index], {**row, **changes}, *rows[index + 1 :]]
    if failed is None:
        return rows
    return [*rows, {**_new_row(candidate_id, failed[0], failed[1]), **changes}]


def leader(summary: dict[str, Any]) -> dict[str, Any] | None:
    """The completed candidate with the highest search score: FUTS's own criterion.

    The baseline counts too (it is the root of the tree), so a run whose candidates never beat it
    still reports a leader.
    """
    candidates = [summary.get("baseline"), *summary.get("rows", [])]
    done = [row for row in candidates if row and row["state"] == "completed" and row["search_score"] is not None]
    if not done:
        return None
    return _pick(max(done, key=lambda row: row["search_score"]))


def _pick(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "candidate_id": row["candidate_id"],
        "iteration": row["iteration"],
        "value": row["value"],
        "guards_passed": row["guards_passed"],
    }


def fold_events(summary: dict[str, Any], events: Iterable[Event]) -> dict[str, Any]:
    """Folds events (in ``seq`` order) into a copy of ``summary``; events already folded are skipped."""
    state = {**summary, "iterations": dict(summary["iterations"])}
    rows = [dict(row) for row in summary["rows"]]
    for event in events:
        if event.seq <= state["last_seq"]:
            continue
        state["last_seq"] = event.seq
        state["updated_at"] = event.time.isoformat()
        time = event.time.isoformat()
        data = event.data
        if event.type == "run.created":
            state.update(run_id=event.run_id, task_id=data.task_id, created_at=time)
            state["iterations"]["total"] = data.num_iterations
        elif event.type == "baseline.evaluated":
            state["baseline"] = _scored(_new_row(data.candidate_id, 0, None), time, data)
        elif event.type == "candidate.generated":
            rows.append(
                {
                    **_new_row(data.candidate_id, data.iteration, data.parent_id),
                    "hypothesis": data.hypothesis,
                    "changes": list(data.changes),
                    "program_hash": data.program_hash,
                    "model": data.model,
                }
            )
        elif event.type == "attempt.started":
            stage = "executing" if data.stage == "execute" else "evaluating"
            rows = _patch(rows, data.candidate_id, {"attempt_id": data.attempt_id, "state": stage, "started_at": time})
        elif event.type == "attempt.progress":
            rows = _patch(rows, data.candidate_id, {"epoch": data.epoch, "epochs": data.epochs})
        elif event.type == "candidate.evaluated":
            for index, row in enumerate(rows):
                if row["candidate_id"] == data.candidate_id:
                    rows[index] = _scored(row, time, data)
                    break
        elif event.type == "candidate.failed":
            failure = {"stage": data.stage, "reason": data.reason}
            rows = _patch(
                rows,
                data.candidate_id,
                {"state": "failed", "failure": failure, "finished_at": time},
                failed=(data.iteration, data.parent_id),
            )
        elif event.type == "iteration.completed":
            state["iterations"]["completed"] = data.iteration
        elif event.type == "run.completed":
            state.update(state="completed", finished_at=time)
            state["best"] = next(
                (_pick(row) for row in rows if row["candidate_id"] == data.best_id),
                None,
            ) or {"candidate_id": data.best_id, "iteration": None, "value": data.best_value, "guards_passed": None}
        elif event.type == "run.stopped":
            state.update(state="stopped", stopped_reason=data.reason, finished_at=time)
            rows = [{**row, "state": "stopped"} if row["state"] in ACTIVE_STATES else row for row in rows]
        elif event.type == "run.error":
            if data.fatal:
                state.update(state="failed", error=data.message, finished_at=time)
            else:
                state["error"] = data.message
    state["rows"] = rows
    # A completed run takes its best from the engine (run.completed); every other state shows the
    # leader so far, recomputed on each fold so it follows the latest results.
    if state["state"] != "completed" or state["best"] is None:
        state["best"] = leader(state)
    return state


def current_candidate(summary: dict[str, Any]) -> dict[str, Any] | None:
    """The candidate being worked on right now (the newest active one, else the first queued)."""
    rows = summary["rows"]
    for active in reversed(ACTIVE_CANDIDATE_STATES):
        found = next((row for row in reversed(rows) if row["state"] == active), None)
        if found is not None:
            return found
    return next((row for row in rows if row["state"] == "queued"), None)


def candidate_counts(summary: dict[str, Any]) -> dict[str, int]:
    rows = summary["rows"]
    return {
        "completed": sum(1 for row in rows if row["state"] == "completed"),
        "failed": sum(1 for row in rows if row["state"] == "failed"),
        "running": sum(1 for row in rows if row["state"] in ACTIVE_CANDIDATE_STATES),
    }


def highest_value(summary: dict[str, Any], direction: str) -> dict[str, Any] | None:
    """The completed candidate with the best raw primary value, guard lines ignored."""
    done = [row for row in summary["rows"] if row["state"] == "completed" and row["value"] is not None]
    if not done:
        return None
    key = max if direction == "max" else min
    return _pick(key(done, key=lambda row: row["value"]))

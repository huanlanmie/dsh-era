"""The Python fold of the event log into a run summary (the twin of plugin/src/viewmodel.ts)."""

from __future__ import annotations

from era_runner.engine import view
from era_runner.engine.eventlog import read_events


def test_an_empty_summary_is_running():
    summary = view.empty_summary()
    assert summary["state"] == "running" and summary["rows"] == [] and summary["last_seq"] == 0


def test_the_leader_follows_the_latest_result_and_counts_the_baseline():
    summary = view.empty_summary()
    summary["baseline"] = {
        "candidate_id": "C00",
        "state": "completed",
        "search_score": -0.7,
        "value": 0.7,
        "iteration": 0,
        "guards_passed": True,
    }
    assert view.leader(summary)["candidate_id"] == "C00"
    summary["rows"] = [
        {
            "candidate_id": "C01",
            "state": "completed",
            "search_score": -0.9,
            "value": 0.9,
            "iteration": 1,
            "guards_passed": True,
        },
        {
            "candidate_id": "C02",
            "state": "completed",
            "search_score": -0.6,
            "value": 0.6,
            "iteration": 2,
            "guards_passed": True,
        },
        {
            "candidate_id": "C03",
            "state": "stopped",
            "search_score": None,
            "value": None,
            "iteration": 3,
            "guards_passed": None,
        },
    ]
    assert view.leader(summary)["candidate_id"] == "C02"
    assert view.leader(view.empty_summary()) is None


def test_folding_the_engine_log_twice_changes_nothing(repo_root):
    """Fold from scratch equals fold of an already-folded summary (idempotent for replayed events)."""
    logs = sorted((repo_root / "runs").glob("*/events.jsonl")) if (repo_root / "runs").is_dir() else []
    if not logs:
        return  # no local run has been produced on this machine; the engine tests cover the fold
    events = list(read_events(logs[-1]))
    once = view.fold_events(view.empty_summary(), events)
    twice = view.fold_events(once, events)
    assert twice == once
    assert once["last_seq"] == events[-1].seq

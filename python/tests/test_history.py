"""The runs that already exist keep their numbers.

``<repo>/runs`` holds what this plugin wrote before original entries existed (cpu_regression and
wizard_demo searches). Those records have no ``source`` field: they are read as plugin runs,
with the rounds, candidates and best values they recorded, and their candidates can still be
compared. The test works on a copy, because reading a run that never started marks it failed.
Where no such records exist (a fresh checkout, CI) it is skipped.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from upstream_helpers import ECHO, service

RECORDS = Path(__file__).resolve().parents[2] / "runs"
TERMINAL = ("completed", "failed", "stopped")


def _recorded() -> list[Path]:
    """The run folders recorded on this machine that predate the `source` field."""
    if not RECORDS.is_dir():
        return []
    found = []
    for folder in sorted(RECORDS.iterdir()):
        try:
            summary = json.loads((folder / "summary.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if "source" not in summary:
            found.append(folder)
    return found


def _stored(run_id: str) -> dict:
    return json.loads((RECORDS / run_id / "summary.json").read_text(encoding="utf-8"))


def _leader(stored: dict) -> dict | None:
    """The baseline or the candidate with the best search score of a record."""
    scored = [
        row for row in [stored.get("baseline"), *stored.get("rows", [])] if row and row.get("search_score") is not None
    ]
    return max(scored, key=lambda row: row["search_score"]) if scored else None


@pytest.mark.skipif(not _recorded(), reason="no recorded runs under <repo>/runs on this machine")
def test_the_runs_recorded_before_original_entries_keep_their_numbers(tmp_path: Path):
    recorded = _recorded()
    runs = tmp_path / "runs"
    for folder in recorded:
        shutil.copytree(folder, runs / folder.name)
    client = service(tmp_path, ECHO, runs_dir=runs)
    try:
        listed = client.get("/era/api/runs").json()
        assert sorted(run["run_id"] for run in listed) == [folder.name for folder in recorded]
        for run in listed:
            run_id = run["run_id"]
            # A record without `source` is a run of the plugin's own, read as one.
            assert run["source"] == "plugin" and run["entry_id"] is None, run_id
            assert client.get(f"/era/api/runs/{run_id}/upstream").status_code == 404
            stored = _stored(run_id)
            if stored["state"] not in TERMINAL:
                # Left behind as "running" by a run that never started: said so, and no number made up.
                assert run["state"] == "failed" and "never started" in run["error"], run_id
                continue
            assert run["state"] == stored["state"], run_id
            assert run["iterations"] == stored["iterations"], run_id
            best, stored_best = run["best"] or {}, stored["best"] or {}
            if stored["state"] == "completed":
                # Which candidate is best and by what number. A baseline that is the best of all
                # has no round and no guard verdict in the record; the summary calls it round 0.
                assert (best.get("candidate_id"), best.get("value")) == (
                    stored_best.get("candidate_id"),
                    stored_best.get("value"),
                ), run_id
                if stored_best.get("iteration") is not None:
                    assert (best["iteration"], best["guards_passed"]) == (
                        stored_best["iteration"],
                        stored_best["guards_passed"],
                    ), run_id
            else:
                # A run that did not complete shows the leader so far, recomputed from its records.
                leader = _leader(stored) or {}
                assert (best.get("candidate_id"), best.get("value")) == (
                    leader.get("candidate_id"),
                    leader.get("value"),
                ), run_id
            assert run["baseline_value"] == (stored["baseline"] or {}).get("value"), run_id
            assert client.get(f"/era/api/runs/{run_id}/files", params={"path": "summary.json"}).status_code == 200

        # The candidates are still there, one by one, and can be compared with each other.
        with_candidates = [
            folder.name
            for folder in recorded
            if (folder / "events.jsonl").is_file() and _stored(folder.name)["best"] is not None
        ]
        assert with_candidates, "the recorded runs should include at least one search with candidates"
        for run_id in with_candidates:
            stored = _stored(run_id)
            page = client.get(f"/era/api/runs/{run_id}/events", params={"since": 0, "limit": 5000}).json()
            assert page["events"] and page["events"][-1]["seq"] == stored["last_seq"], run_id
            best = stored["best"]["candidate_id"]
            detail = client.get(f"/era/api/runs/{run_id}/candidates/{best}")
            assert detail.status_code == 200 and detail.json()["primary_value"] == stored["best"]["value"], run_id
            done = [
                row["candidate_id"]
                for row in stored["rows"]
                if row["state"] == "completed" and row.get("value") is not None
            ]
            if len(done) >= 2:
                first, second = done[0], done[1]
                values = {row["candidate_id"]: row["value"] for row in stored["rows"]}
                compared = client.get(f"/era/api/runs/{run_id}/compare", params={"a": first, "b": second})
                assert compared.status_code == 200, run_id
                metric = stored["primary_metric"]
                assert compared.json()["metric_deltas"][metric] == pytest.approx(values[second] - values[first]), run_id
    finally:
        client.__exit__(None, None, None)

"""The search engine (D1-D4): parents, failures, the score cache, guard lines, stops."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from era_runner.engine import run as run_module
from era_runner.engine.eventlog import read_events
from era_runner.engine.generators import GenerationError, ScriptedGenerator
from era_runner.engine.interfaces import GenerationContext
from era_runner.engine.run import RunOptions, execute_run, program_hash
from era_runner.vendor.era import futs as era_futs
from helpers import (
    BASE_TASK,
    INITIAL_PROGRAM,
    FakeEvaluator,
    FakeRunner,
    load_task_dir,
    make_task_dir,
    marker_of,
    prog,
)

BASE_RMSE = 0.7


def _with(metrics: list | None = None, guards: list | None = None, **top) -> dict:
    task = {**BASE_TASK, **top}
    if metrics is not None:
        task["metrics"] = metrics
    if guards is not None:
        task["guards"] = guards
    return task


def _run(
    monkeypatch, task_dir: Path, runs_dir: Path, programs, *, runner=None, evaluator=None, generator=None, **options
):
    monkeypatch.setenv("ERA_NO_GIT", "1")  # commits are covered by the real-task tests
    runner = runner or FakeRunner()
    evaluator = evaluator or FakeEvaluator({"BASE": {"rmse": BASE_RMSE}})
    monkeypatch.setattr(run_module, "prepare_environment", lambda *args, **kwargs: None)
    monkeypatch.setattr(run_module, "build_runner", lambda *args, **kwargs: runner)
    monkeypatch.setattr(run_module, "build_evaluator", lambda *args, **kwargs: evaluator)
    events = []
    summary = execute_run(
        load_task_dir(task_dir),
        runs_dir=runs_dir,
        generator=generator or ScriptedGenerator(programs),
        options=RunOptions(run_id="20261130-120000-tiny-aaaa", **options),
        on_event=events.append,
    )
    return summary, events, runner


def _typed(events, type_: str):
    return [event for event in events if event.type == type_]


# ---- D1: the observed search is the upstream search ------------------------------------------


def test_parents_match_a_direct_upstream_run_and_no_mirror_mismatch(monkeypatch, tmp_path):
    """The observer never changes the search: same parents as calling futs.search ourselves."""
    task_dir = make_task_dir(tmp_path / "task")
    scores = {"P1": 0.9, "P2": 0.2, "P3": 0.6, "P4": 0.3, "P5": 0.1}
    metrics = {**{k: {"rmse": v} for k, v in scores.items()}, "BASE": {"rmse": BASE_RMSE}}

    # The reference: upstream search, driven by hand.
    parents = []

    def reference_generate(problem, parent, parent_score):
        parents.append(marker_of(parent.program))
        return era_futs.Solution(prog(f"P{len(parents)}"))

    def reference_execute(problem, solution):
        return -scores[marker_of(solution.program)]

    era_futs.search(
        era_futs.Problem("tiny"),
        era_futs.Solution(prog("BASE")),
        -BASE_RMSE,
        reference_generate,
        reference_execute,
        num_iterations=5,
    )

    summary, events, _ = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog(f"P{i}") for i in range(1, 6)],
        evaluator=FakeEvaluator(metrics),
        iterations=5,
    )

    expected = ["C00" if p == "BASE" else f"C{int(p[1:]):02d}" for p in parents]
    assert [event.data.parent_id for event in _typed(events, "iteration.started")] == expected
    assert _typed(events, "run.error") == [], "the mirror must agree with upstream's choice"
    assert [event.data.candidate_id for event in _typed(events, "candidate.generated")] == [
        "C01",
        "C02",
        "C03",
        "C04",
        "C05",
    ]
    assert summary["state"] == "completed"
    assert summary["best"] == {"candidate_id": "C05", "iteration": 5, "value": 0.1, "guards_passed": True}
    assert summary["iterations"] == {"completed": 5, "total": 5}


def test_the_puct_table_is_recorded_with_the_selection(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    _, events, _ = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog("P1"), prog("P2")],
        evaluator=FakeEvaluator({"BASE": {"rmse": 0.7}, "P1": {"rmse": 0.7}, "P2": {"rmse": 0.2}}),
        iterations=2,
    )
    second = _typed(events, "iteration.started")[1]
    table = {entry.candidate_id: entry for entry in second.data.puct}
    # Two nodes with equal visits: rank + 1 * (1/2) * sqrt(2) / 2.
    assert table["C01"].rank_score == 1.0 and table["C00"].rank_score == 0.0
    assert table["C01"].puct == pytest.approx(1.3536, abs=1e-4)
    assert table["C00"].puct == pytest.approx(0.3536, abs=1e-4)
    assert second.data.num_nodes == 2 and second.data.parent_id == "C01"


def test_every_event_is_on_disk_in_order_and_the_summary_is_its_fold(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    runs_dir = tmp_path / "runs"
    summary, events, _ = _run(monkeypatch, task_dir, runs_dir, [prog("P1")])
    on_disk = list(read_events(runs_dir / summary["run_id"] / "events.jsonl"))
    assert [event.seq for event in on_disk] == list(range(1, len(events) + 1))
    assert [event.type for event in on_disk] == [event.type for event in events]
    stored = json.loads((runs_dir / summary["run_id"] / "summary.json").read_text(encoding="utf-8"))
    assert stored["state"] == "completed" and stored["last_seq"] == len(events)
    types = [event.type for event in on_disk]
    assert types[0] == "run.created"
    assert types[1:7] == [
        "attempt.started",
        "attempt.progress",
        "attempt.finished",
        "attempt.started",
        "attempt.finished",
        "baseline.evaluated",
    ]
    assert types[-1] == "run.completed"


# ---- rule 11 and D3: failures never end the search -------------------------------------------


def test_a_failed_candidate_gets_the_failure_score_and_the_search_goes_on(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    scores = {"P1": 0.5, "P2": 0.1, "P3": 0.4}
    summary, events, runner = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog(f"P{i}") for i in (1, 2, 3)],
        runner=FakeRunner({"P2": "exit3"}),
        evaluator=FakeEvaluator({**{k: {"rmse": v} for k, v in scores.items()}, "BASE": {"rmse": BASE_RMSE}}),
    )
    failed = _typed(events, "candidate.failed")
    assert [(e.data.candidate_id, e.data.stage) for e in failed] == [("C02", "execute")]
    assert "exit code 3" in failed[0].data.reason and failed[0].data.log_path == "candidates/C02/run.log"
    row = next(r for r in summary["rows"] if r["candidate_id"] == "C02")
    assert row["state"] == "failed" and row["value"] is None
    assert summary["state"] == "completed"
    assert summary["best"]["candidate_id"] == "C03"  # P2 would have won (0.1) had it run


def test_the_error_log_of_a_failed_parent_reaches_the_generator(monkeypatch, tmp_path):
    """D3: when FUTS picks a failed node as parent, the generator is told what went wrong."""
    task_dir = make_task_dir(tmp_path / "task")
    seen: list[GenerationContext] = []

    class Recording(ScriptedGenerator):
        def draw(self, problem, parent, parent_score, context):
            seen.append(context)
            return super().draw(problem, parent, parent_score, context)

    programs = [prog("P1"), prog("P2"), prog("P3"), prog("P4")]
    runner = FakeRunner({"P1": "exit3", "P2": "exit3", "P3": "exit3", "P4": "exit3"})
    # A huge exploration constant makes the under-visited failed nodes attractive.
    _, events, _ = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        programs,
        runner=runner,
        generator=Recording(programs),
        iterations=4,
        c_puct=1000.0,
    )
    parents = [e.data.parent_id for e in _typed(events, "iteration.started")]
    assert "C02" in parents[1:], "the scenario must select a failed node"
    index = parents.index("C02", 1)  # the draw that produced the child of C02
    context = seen[index]
    assert context.last_error_log is not None and "exit code 3" in context.last_error_log
    assert context.parent_hypothesis == "P2"


def test_an_exception_inside_the_runner_is_contained(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    _, events, _ = _run(monkeypatch, task_dir, tmp_path / "runs", [prog("P1")], runner=FakeRunner({"P1": "raise"}))
    failed = _typed(events, "candidate.failed")
    assert failed[0].data.stage == "execute" and "crashed inside the runner" in failed[0].data.reason


def test_a_timeout_is_a_failure_not_a_hang(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    _, events, _ = _run(monkeypatch, task_dir, tmp_path / "runs", [prog("P1")], runner=FakeRunner({"P1": "timeout"}))
    assert "timeout after 5s" in _typed(events, "candidate.failed")[0].data.reason


def test_a_missing_guarded_metric_is_an_evaluation_failure(monkeypatch, tmp_path):
    task_dir = make_task_dir(
        tmp_path / "task",
        _with(
            metrics=[
                {"name": "rmse", "label": "RMSE", "direction": "min", "primary": True},
                {"name": "aux", "label": "aux", "direction": "max"},
            ],
            guards=[{"metric": "aux", "op": ">=", "value": 0.5, "locked": True}],
        ),
    )
    _, events, _ = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog("P1")],
        evaluator=FakeEvaluator({"BASE": {"rmse": BASE_RMSE, "aux": 1.0}, "P1": {"rmse": 0.3}}),
    )
    failed = _typed(events, "candidate.failed")[0]
    assert failed.data.stage == "evaluate" and "missing or non-finite metrics: ['aux']" in failed.data.reason


def test_generation_failure_costs_an_iteration_but_no_execution(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")

    class Broken(ScriptedGenerator):
        def draw(self, problem, parent, parent_score, context):
            raise GenerationError("endpoint down")

    summary, events, runner = _run(monkeypatch, task_dir, tmp_path / "runs", [], generator=Broken([]), iterations=2)
    assert [(e.data.candidate_id, e.data.stage) for e in _typed(events, "candidate.failed")] == [
        ("C01", "generate"),
        ("C02", "generate"),
    ]
    assert runner.calls == ["BASE"], "nothing is executed for a candidate that was never generated"
    assert summary["state"] == "completed" and summary["best"]["candidate_id"] == "C00"


def test_an_invalid_program_is_rejected_before_it_runs(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    _, events, runner = _run(monkeypatch, task_dir, tmp_path / "runs", ["def other(): pass\n"])
    assert _typed(events, "candidate.failed")[0].data.stage == "generate"
    assert "does not define `train_and_predict`" in _typed(events, "candidate.failed")[0].data.reason

    assert runner.calls == ["BASE"]


def test_a_draft_identical_to_its_parent_is_refused(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    _, events, runner = _run(monkeypatch, task_dir, tmp_path / "runs", [INITIAL_PROGRAM], iterations=1)
    failed = _typed(events, "candidate.failed")[0]
    assert failed.data.candidate_id == "C01"
    assert failed.data.stage == "generate" and "identical to its parent" in failed.data.reason
    assert runner.calls == ["BASE"]


# ---- D4: the program-hash cache ---------------------------------------------------------------


def test_a_duplicate_program_is_not_executed_again(monkeypatch, tmp_path):
    """D4: a program already evaluated (here a sibling, not the parent) is scored from the cache."""
    task_dir = make_task_dir(tmp_path / "task")
    # A huge exploration constant rotates the parents: C00 -> C01 (P1) -> C02 (P2) -> C02 again,
    # so the third program repeats its sibling C01.
    summary, events, runner = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog("P1"), prog("P2"), prog("P1")],
        evaluator=FakeEvaluator({"BASE": {"rmse": BASE_RMSE}, "P1": {"rmse": 0.2}, "P2": {"rmse": 0.9}}),
        iterations=3,
        c_puct=1000.0,
    )
    assert [e.data.parent_id for e in _typed(events, "iteration.started")] == ["C00", "C01", "C02"]
    assert runner.calls == ["BASE", "P1", "P2"]
    scored = {e.data.candidate_id: e.data for e in _typed(events, "candidate.evaluated")}
    assert scored["C03"].cached is True and scored["C03"].primary_value == 0.2
    assert scored["C01"].cached is False
    row = next(r for r in summary["rows"] if r["candidate_id"] == "C03")
    assert row["state"] == "completed" and row["cached"] is True


def test_program_hash_ignores_line_endings_and_trailing_spaces():
    assert program_hash("a = 1\nb = 2\n") == program_hash("a = 1  \r\nb = 2")


def test_the_cache_can_be_switched_off(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task", _with(search={**BASE_TASK["search"], "dedupe_by_program_hash": False}))
    _, events, runner = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog("P1"), prog("P2"), prog("P1")],
        evaluator=FakeEvaluator({"BASE": {"rmse": BASE_RMSE}, "P1": {"rmse": 0.2}, "P2": {"rmse": 0.9}}),
        iterations=3,
        c_puct=1000.0,
    )
    assert runner.calls == ["BASE", "P1", "P2", "P1"]  # the duplicate runs again
    assert [e.data.cached for e in _typed(events, "candidate.evaluated")] == [False, False, False]


# ---- D2: guard lines ---------------------------------------------------------------------------


def test_a_guard_violation_scores_below_every_valid_candidate(monkeypatch, tmp_path):
    task_dir = make_task_dir(
        tmp_path / "task",
        _with(
            metrics=[
                {"name": "rmse", "label": "RMSE", "direction": "min", "primary": True},
                {"name": "aux", "label": "aux", "direction": "max"},
            ],
            guards=[{"metric": "aux", "op": ">=", "value": 5.0, "locked": True}],
        ),
    )
    summary, events, _ = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog("P1"), prog("P2")],
        evaluator=FakeEvaluator(
            {"BASE": {"rmse": 0.7, "aux": 9.0}, "P1": {"rmse": 0.2, "aux": 1.0}, "P2": {"rmse": 0.6, "aux": 9.0}}
        ),
    )
    scored = {e.data.candidate_id: e.data for e in _typed(events, "candidate.evaluated")}
    assert scored["C01"].primary_value == 0.2  # the raw metric is kept as it is
    assert scored["C01"].search_score == -1000.0  # violation_score, although 0.2 is the best rmse
    assert scored["C01"].guards[0].passed is False and "violated" in scored["C01"].guards[0].reason
    assert scored["C02"].search_score == -0.6
    assert summary["best"]["candidate_id"] == "C02", "the best candidate is the best one that passes"
    row = next(r for r in summary["rows"] if r["candidate_id"] == "C01")
    assert row["state"] == "completed" and row["guards_passed"] is False


def test_min_direction_negates_the_raw_metric(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    _, events, _ = _run(
        monkeypatch,
        task_dir,
        tmp_path / "runs",
        [prog("P1")],
        evaluator=FakeEvaluator({"BASE": {"rmse": BASE_RMSE}, "P1": {"rmse": 0.25}}),
    )
    assert _typed(events, "candidate.evaluated")[0].data.search_score == -0.25


# ---- stops -------------------------------------------------------------------------------------


def test_a_stop_request_ends_the_run_cleanly(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    runner = FakeRunner()
    monkeypatch.setenv("ERA_NO_GIT", "1")
    monkeypatch.setattr(run_module, "prepare_environment", lambda *args, **kwargs: None)
    monkeypatch.setattr(run_module, "build_runner", lambda *args, **kwargs: runner)
    monkeypatch.setattr(
        run_module, "build_evaluator", lambda *args, **kwargs: FakeEvaluator({"BASE": {"rmse": BASE_RMSE}})
    )
    events = []
    summary = execute_run(
        load_task_dir(task_dir),
        runs_dir=tmp_path / "runs",
        generator=ScriptedGenerator([prog(f"P{i}") for i in range(1, 5)]),
        options=RunOptions(run_id="20261130-120000-tiny-bbbb", iterations=4),
        stop=lambda: len(runner.calls) >= 3,
        on_event=events.append,
    )
    assert summary["state"] == "stopped" and len(runner.calls) == 3
    assert [e.type for e in events].count("run.stopped") == 1
    assert summary["iterations"]["completed"] == 2


def test_the_stop_file_of_the_run_directory_is_honored(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    runner = FakeRunner()

    def stop_file_after_two_calls() -> bool:
        # Reached through the runner's stop probe: write the STOP file once two candidates ran.
        if len(runner.calls) >= 2 and not (tmp_path / "runs" / "20261130-120000-tiny-cccc" / "STOP").exists():
            (tmp_path / "runs" / "20261130-120000-tiny-cccc" / "STOP").touch()
        return False

    monkeypatch.setenv("ERA_NO_GIT", "1")
    monkeypatch.setattr(run_module, "prepare_environment", lambda *args, **kwargs: None)
    monkeypatch.setattr(run_module, "build_runner", lambda *args, **kwargs: runner)
    monkeypatch.setattr(
        run_module, "build_evaluator", lambda *args, **kwargs: FakeEvaluator({"BASE": {"rmse": BASE_RMSE}})
    )
    summary = execute_run(
        load_task_dir(task_dir),
        runs_dir=tmp_path / "runs",
        generator=ScriptedGenerator([prog(f"P{i}") for i in range(1, 5)]),
        options=RunOptions(run_id="20261130-120000-tiny-cccc", iterations=4),
        stop=stop_file_after_two_calls,
    )
    assert summary["state"] == "stopped" and len(runner.calls) == 2


# ---- task readiness ----------------------------------------------------------------------------


def test_an_unready_task_is_refused_before_anything_is_written(tmp_path):
    task_dir = make_task_dir(
        tmp_path / "task", _with(guards=[{"metric": "rmse", "op": "<=", "value": 1.0, "locked": False}])
    )
    with pytest.raises(run_module.TaskNotReady, match="unlocked guard"):
        execute_run(load_task_dir(task_dir), runs_dir=tmp_path / "runs", generator=ScriptedGenerator([prog("P1")]))
    assert not (tmp_path / "runs").exists()


def test_a_failed_baseline_is_a_fatal_run_error(monkeypatch, tmp_path):
    task_dir = make_task_dir(tmp_path / "task")
    summary, events, _ = _run(
        monkeypatch, task_dir, tmp_path / "runs", [prog("P1")], runner=FakeRunner({"BASE": "exit3"})
    )
    assert summary["state"] == "failed"
    error = _typed(events, "run.error")[0]
    assert error.data.fatal is True and "baseline program failed" in error.data.message

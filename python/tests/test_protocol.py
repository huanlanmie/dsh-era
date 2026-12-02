"""Tests of the wire protocol: task specs, events and API models."""

import copy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pytest
import yaml
from pydantic import ValidationError

from era_runner.protocol import api_models as api
from era_runner.protocol import events
from era_runner.protocol.task_spec import TaskSpec, load_task
from era_runner.vendor.era import ERA_UPSTREAM_COMMIT

NOW = datetime(2026, 11, 30, 12, 0, tzinfo=timezone.utc)


def _task_yaml(task_dir: Path) -> dict[str, Any]:
    return yaml.safe_load((task_dir / "task.yaml").read_text(encoding="utf-8"))


def _spec(base: dict[str, Any], **overrides: Any) -> TaskSpec:
    data = copy.deepcopy(base)
    data.update(overrides)
    return TaskSpec.model_validate(data)


@pytest.fixture(scope="module")
def cpu_task_dict(repo_root: Path) -> dict[str, Any]:
    return _task_yaml(repo_root / "tasks" / "cpu_regression")


# ---- task specs on disk -------------------------------------------------------


def test_cpu_regression_task_loads_and_is_ready(repo_root: Path) -> None:
    loaded = load_task(repo_root / "tasks" / "cpu_regression" / "task.yaml")
    assert loaded.spec.id == "cpu_regression"
    assert loaded.spec.blockers(loaded.dir) == []
    assert loaded.spec.primary_metric.direction == "min"
    assert loaded.spec.search.failure_score <= loaded.spec.search.violation_score


def test_the_nnunet_task_is_complete_but_waits_for_its_guard_lines(repo_root: Path) -> None:
    loaded = load_task(repo_root / "tasks" / "nnunet_lidc" / "task.yaml")
    blockers = loaded.spec.blockers(loaded.dir)
    assert loaded.spec.primary_metric.direction == "max"
    assert loaded.spec.v2 is not None and loaded.spec.executor.template == "trainer"
    assert loaded.spec.entry_point == "EraTrainer" and loaded.spec.editable == "era_trainer.py"
    # Every file is there; only the two thresholds the team has to lock keep it from running.
    assert blockers == ["unlocked guard: lesion_recall >= 0.0", "unlocked guard: fp_per_scan <= 0.0"]
    for name in ("problem.md", "era_trainer.py", "launch_nnunet.py", "evaluate_lidc_val.py"):
        assert (loaded.dir / name).is_file()


# ---- task spec rules ------------------------------------------------------------


def test_exactly_one_primary_metric(cpu_task_dict: dict[str, Any]) -> None:
    metrics = [dict(m) for m in cpu_task_dict["metrics"]]
    metrics.append({"name": "mae", "label": "MAE", "direction": "min", "primary": True})
    with pytest.raises(ValidationError, match="exactly one metric"):
        _spec(cpu_task_dict, metrics=metrics)


def test_guard_must_reference_a_known_metric(cpu_task_dict: dict[str, Any]) -> None:
    guard = {"metric": "nope", "op": ">=", "value": 0.5, "locked": True}
    with pytest.raises(ValidationError, match="unknown metrics"):
        _spec(cpu_task_dict, guards=[guard])


def test_failure_score_must_not_be_above_violation_score(cpu_task_dict: dict[str, Any]) -> None:
    search = {**cpu_task_dict["search"], "failure_score": -1.0, "violation_score": -10.0}
    with pytest.raises(ValidationError, match="failure_score"):
        _spec(cpu_task_dict, search=search)


def test_sentinels_must_be_finite(cpu_task_dict: dict[str, Any]) -> None:
    search = {**cpu_task_dict["search"], "failure_score": float("-inf")}
    with pytest.raises(ValidationError):
        _spec(cpu_task_dict, search=search)


def test_candidate_is_a_single_file(cpu_task_dict: dict[str, Any]) -> None:
    problem = {**cpu_task_dict["problem"], "editable": ["a.py", "b.py"]}
    with pytest.raises(ValidationError):
        _spec(cpu_task_dict, problem=problem)


def test_unknown_fields_are_rejected(cpu_task_dict: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        _spec(cpu_task_dict, surprise=True)


# ---- events ---------------------------------------------------------------------


def test_event_types_cover_the_planned_vocabulary() -> None:
    assert events.EVENT_TYPES == (
        "run.created",
        "baseline.evaluated",
        "iteration.started",
        "candidate.generated",
        "attempt.started",
        "attempt.progress",
        "attempt.finished",
        "candidate.evaluated",
        "candidate.failed",
        "iteration.completed",
        "run.completed",
        "run.stopped",
        "run.error",
    )


def test_events_round_trip_through_json_lines() -> None:
    samples = [
        events.RunCreated(
            seq=1,
            time=NOW,
            run_id="r1",
            data=events.RunCreatedData(
                task_id="cpu_regression",
                num_iterations=5,
                c_puct=1.0,
                era_commit=ERA_UPSTREAM_COMMIT,
                generator="demo",
                config_hash="abc",
            ),
        ),
        events.IterationStarted(
            seq=2,
            time=NOW,
            run_id="r1",
            data=events.IterationStartedData(
                iteration=1,
                parent_id="C00",
                num_nodes=1,
                puct=[events.PuctEntry(candidate_id="C00", rank_score=0.5, num_visits=1, puct=1.0)],
            ),
        ),
        events.CandidateGenerated(
            seq=3,
            time=NOW,
            run_id="r1",
            data=events.CandidateGeneratedData(
                candidate_id="C01",
                iteration=1,
                parent_id="C00",
                hypothesis="try a random forest",
                changes=["replace the model"],
                program_hash="00" * 32,
                model="demo",
            ),
        ),
        events.AttemptProgress(
            seq=4,
            time=NOW,
            run_id="r1",
            data=events.AttemptProgressData(candidate_id="C01", attempt_id="C01-a1", epoch=19, epochs=50),
        ),
        events.CandidateEvaluated(
            seq=5,
            time=NOW,
            run_id="r1",
            data=events.ScoredData(
                candidate_id="C01",
                iteration=1,
                metrics={"rmse": 0.6},
                primary_metric="rmse",
                primary_value=0.6,
                search_score=-0.6,
            ),
        ),
    ]
    for event in samples:
        back = events.parse_event(event.model_dump_json())
        assert back == event
        assert back.type == event.type


def test_unknown_event_type_is_rejected() -> None:
    with pytest.raises(ValidationError):
        events.parse_event(
            {"schema_version": 1, "seq": 1, "time": NOW.isoformat(), "run_id": "r1", "type": "nope", "data": {}}
        )


def test_non_finite_search_score_is_rejected() -> None:
    """Design rule 11: -inf is not valid JSON, so sentinels stay finite."""
    with pytest.raises(ValidationError, match="finite"):
        events.ScoredData(
            candidate_id="C01",
            iteration=1,
            metrics={},
            primary_metric="rmse",
            primary_value=1.0,
            search_score=float("-inf"),
        )


# ---- API models -----------------------------------------------------------------


def test_api_models_build() -> None:
    health = api.HealthResponse(
        version="0.0.1", era_commit=ERA_UPSTREAM_COMMIT, python="3.12", tasks_dir="tasks", runs_dir="runs"
    )
    assert health.service == "era-runner"
    assert api.EventsPage(run_id="r1", events=[], last_seq=0).next_seq is None
    assert api.API_PREFIX == "/era/api"

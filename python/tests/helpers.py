"""Shared test helpers: a tiny synthetic task and in-process fakes for the runner and evaluator."""

from __future__ import annotations

import csv
import random
from pathlib import Path
from typing import Any

import yaml

from era_runner.engine.interfaces import EvaluationResult, ExecutionResult, Progress
from era_runner.protocol.task_spec import LoadedTask, TaskSpec

BASE_TASK: dict[str, Any] = {
    "schema_version": 1,
    "id": "tiny",
    "title": "Tiny regression",
    "problem": {
        "description_file": "problem.md",
        "initial_solution": "initial.py",
        "editable": ["solution.py"],
        "entry_point": "train_and_predict",
    },
    "executor": {"runner": "python_subprocess", "env": {}, "budget": {"timeout_sec": 5, "retries": 0}, "seed": 0},
    "evaluator": {
        "evaluator": "rmse",
        "version": "test-split",
        "config": {"data_file": "data/train.csv", "target_column": "y"},
    },
    "metrics": [{"name": "rmse", "label": "RMSE", "unit": "", "direction": "min", "primary": True}],
    "guards": [],
    "baseline": None,
    "search": {"num_iterations": 3, "c_puct": 1.0, "failure_score": -1000.0, "violation_score": -1000.0},
}

INITIAL_PROGRAM = '''\
# BASE
"""Baseline: predict the training mean."""

import pandas as pd


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    return [train["y"].mean()] * len(pd.read_csv(test_path))
'''


def make_task_dir(root: Path, task: dict[str, Any] | None = None, *, with_data: bool = True) -> Path:
    """Writes a task directory; ``task`` replaces the default spec wholesale."""
    root.mkdir(parents=True, exist_ok=True)
    (root / "task.yaml").write_text(yaml.safe_dump(task or BASE_TASK), encoding="utf-8")
    (root / "problem.md").write_text(
        "# Tiny\n\nPredict `y` from `x1` and `x2`; RMSE, lower is better.\n", encoding="utf-8"
    )
    (root / "initial.py").write_text(INITIAL_PROGRAM, encoding="utf-8")
    if with_data:
        data = root / "data"
        data.mkdir(exist_ok=True)
        rng = random.Random(7)
        with (data / "train.csv").open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(["x1", "x2", "y"])
            for _ in range(100):
                x1, x2 = rng.uniform(0, 1), rng.uniform(0, 1)
                writer.writerow([round(x1, 4), round(x2, 4), round(3 * x1 - 2 * x2 + 0.1 * rng.gauss(0, 1), 4)])
    return root


def load_task_dir(root: Path) -> LoadedTask:
    return LoadedTask(
        spec=TaskSpec.model_validate(yaml.safe_load((root / "task.yaml").read_text(encoding="utf-8"))), dir=root
    )


def prog(marker: str) -> str:
    """A valid candidate program whose identity is a marker comment."""
    return f"# {marker}\n\n\ndef train_and_predict(train_path: str, test_path: str):\n    return {marker!r}\n"


def marker_of(program: str) -> str:
    return program.splitlines()[0].lstrip("# ").strip()


class FakeRunner:
    """Maps a program's marker to an outcome; records every call."""

    def __init__(self, behaviors: dict[str, str] | None = None) -> None:
        self.behaviors = behaviors or {}
        self.calls: list[str] = []

    def run(self, problem, solution, spec, workdir, progress) -> ExecutionResult:
        marker = marker_of(solution.program)
        self.calls.append(marker)
        progress(Progress(epoch=1, epochs=2))
        behavior = self.behaviors.get(marker, "ok")
        if behavior == "raise":
            raise RuntimeError(f"{marker} crashed inside the runner")
        if behavior == "exit3":
            return ExecutionResult(
                exit_code=3, duration_sec=0.01, log_tail=f"Traceback: {marker} failed with exit code 3"
            )
        if behavior == "timeout":
            return ExecutionResult(exit_code=None, duration_sec=5.0, log_tail="", error="timeout after 5s")
        return ExecutionResult(exit_code=0, duration_sec=0.01, log_tail=f"{marker} ok")


class FakeEvaluator:
    """Returns fixed metrics per marker; a marker without an entry yields no metrics."""

    def __init__(self, metrics: dict[str, dict[str, float]]) -> None:
        self.metrics = metrics

    def evaluate(self, problem, solution, execution, spec, metrics, workdir) -> EvaluationResult:
        return EvaluationResult(
            metrics=dict(self.metrics.get(marker_of(solution.program), {})), data_version=spec.version
        )

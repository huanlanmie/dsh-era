"""Evaluator ``rmse`` and the data split of the ``cpu_regression`` task.

The split mirrors ``prepare_data()`` of the upstream ``playground_s3e1.py``: the first 80% of
``train.csv`` trains, the last 20% is held out and scored, so results are comparable with the
upstream example.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

from era_runner.engine.errors import TaskNotReady
from era_runner.engine.interfaces import EvaluationResult, ExecutionResult
from era_runner.engine.scoring import CandidateFailure
from era_runner.protocol.task_spec import EvaluatorSpec, MetricSpec
from era_runner.vendor.era import futs as era_futs


@dataclass(frozen=True)
class SplitPaths:
    data_dir: Path
    train: Path
    test: Path
    targets: Path


def prepare_split(
    task_dir: Path, data_dir: Path, *, data_file: str, target_column: str, split: float = 0.8
) -> SplitPaths:
    """Writes the local train/held-out split once (``local_train.csv``, ``local_test.csv``, ``targets.npy``)."""
    paths = SplitPaths(data_dir, data_dir / "local_train.csv", data_dir / "local_test.csv", data_dir / "targets.npy")
    if paths.targets.is_file() and paths.train.is_file() and paths.test.is_file():
        return paths

    source = task_dir / data_file
    if not source.is_file():
        raise TaskNotReady(f"data file missing: {data_file} (fetch it with tasks/cpu_regression/fetch_data.py)")

    import numpy as np
    import pandas as pd

    frame = pd.read_csv(source)
    if target_column not in frame.columns:
        raise TaskNotReady(f"column {target_column!r} not found in {data_file}")
    size = int(split * len(frame))
    train = frame.iloc[:size]
    test = frame.iloc[size:]

    data_dir.mkdir(parents=True, exist_ok=True)
    staging = data_dir / f".staging-{os.getpid()}"
    staging.mkdir(exist_ok=True)
    train.to_csv(staging / "local_train.csv", index=False)
    test.drop(columns=[target_column]).to_csv(staging / "local_test.csv", index=False)
    np.save(staging / "targets.npy", test[target_column].to_numpy(dtype="float64"))
    (staging / "SPLIT.json").write_text(
        json.dumps({"source": data_file, "rows": len(frame), "train_rows": size, "test_rows": len(test)}),
        encoding="utf-8",
    )
    for name in ("local_train.csv", "local_test.csv", "targets.npy", "SPLIT.json"):
        os.replace(staging / name, data_dir / name)
    staging.rmdir()
    return paths


class RMSEEvaluator:
    def __init__(self, targets: Path) -> None:
        self.targets = targets

    def evaluate(
        self,
        problem: era_futs.Problem,
        solution: era_futs.Solution,
        execution: ExecutionResult,
        spec: EvaluatorSpec,
        metrics: list[MetricSpec],
        workdir: Path,
    ) -> EvaluationResult:
        import numpy as np

        predictions_path = workdir / "predictions.npy"
        if not predictions_path.is_file():
            raise CandidateFailure("evaluate", "the program wrote no predictions.npy")
        predictions = np.asarray(np.load(predictions_path), dtype="float64").reshape(-1)
        targets = np.asarray(np.load(self.targets), dtype="float64").reshape(-1)
        if predictions.shape != targets.shape:
            raise CandidateFailure("evaluate", f"prediction length {predictions.shape[0]} != {targets.shape[0]}")
        if not np.isfinite(predictions).all():
            raise CandidateFailure("evaluate", "predictions contain NaN or inf")

        rmse = float(np.sqrt(np.mean((predictions - targets) ** 2)))
        return EvaluationResult(
            metrics={metric.name: rmse for metric in metrics if metric.name == "rmse"},
            data_version=spec.version,
        )

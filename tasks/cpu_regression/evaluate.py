#!/usr/bin/env python
"""Evaluator of the cpu_regression task: RMSE on the held-out rows.

The engine runs this after a candidate finished, with ``--out`` (the candidate's results) and
``--data`` (the prepared split). The script prints one JSON object of metrics — that is all the
engine reads. It is a task file, so the scoring logic never enters the prompt the model sees.

    python evaluate.py --out <candidate out folder> --data <prepared data folder> [--input name=path ...]
"""

from __future__ import annotations

import sys

from era_runner.engine import runtime


def main() -> int:
    args = runtime.parse_evaluator_flags()
    assert args.data is not None, "this evaluator needs --data (the prepared split)"

    import numpy as np

    predictions_path = args.out / "predictions.npy"
    if not predictions_path.is_file():
        print("the candidate wrote no predictions.npy", file=sys.stderr)
        return 1
    predictions = np.asarray(np.load(predictions_path), dtype="float64").reshape(-1)
    targets = np.asarray(np.load(args.data / "targets.npy"), dtype="float64").reshape(-1)
    if predictions.shape != targets.shape:
        print(f"prediction length {predictions.shape[0]} != {targets.shape[0]}", file=sys.stderr)
        return 1
    if not np.isfinite(predictions).all():
        print("predictions contain NaN or inf", file=sys.stderr)
        return 1

    rmse = float(np.sqrt(np.mean((predictions - targets) ** 2)))
    runtime.write_metrics({"rmse": rmse})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

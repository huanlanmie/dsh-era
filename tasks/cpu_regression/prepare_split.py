#!/usr/bin/env python
"""Prepare step of the cpu_regression task: the local 80/20 split of ``data/train.csv``.

The engine runs this once (into ``{data}``, before the first run) and again when a task file
changes. The split mirrors ``prepare_data()`` of the upstream ``playground_s3e1.py``: the
first 80% trains, the last 20% is held out and scored, so results are comparable with the
upstream example and with every earlier run of this task.

    python prepare_split.py --source <train.csv> --out <data folder> [--target-column MedHouseVal]
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path, help="the full training table (csv)")
    parser.add_argument("--out", required=True, type=Path, help="where the split is written")
    parser.add_argument("--target-column", default="MedHouseVal")
    parser.add_argument("--ratio", type=float, default=0.8, help="share of rows used for training")
    args = parser.parse_args()

    import numpy as np
    import pandas as pd

    frame = pd.read_csv(args.source)
    if args.target_column not in frame.columns:
        print(f"column {args.target_column!r} not found in {args.source}")
        return 1
    size = int(args.ratio * len(frame))
    train = frame.iloc[:size]
    test = frame.iloc[size:]

    args.out.mkdir(parents=True, exist_ok=True)
    staging = args.out / f".staging-{os.getpid()}"
    staging.mkdir(exist_ok=True)
    train.to_csv(staging / "local_train.csv", index=False)
    test.drop(columns=[args.target_column]).to_csv(staging / "local_test.csv", index=False)
    np.save(staging / "targets.npy", test[args.target_column].to_numpy(dtype="float64"))
    (staging / "SPLIT.json").write_text(
        json.dumps(
            {
                "source": args.source.name,
                "rows": len(frame),
                "train_rows": size,
                "test_rows": len(test),
            }
        ),
        encoding="utf-8",
    )
    for name in ("local_train.csv", "local_test.csv", "targets.npy", "SPLIT.json"):
        os.replace(staging / name, args.out / name)
    staging.rmdir()
    print(f"split {len(frame)} rows: {size} train, {len(test)} held out")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

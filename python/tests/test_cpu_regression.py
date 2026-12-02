"""The cpu_regression pipeline for real: candidate programs run in their own Python processes."""

from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path

from era_runner.engine.eventlog import read_events
from era_runner.engine.generators import ScriptedGenerator
from era_runner.engine.run import RunOptions, execute_run
from helpers import load_task_dir, make_task_dir

RUN_ID = "20261130-120000-tiny-dddd"

LINEAR_PROGRAM = """\
# Fit a linear model instead of predicting the mean.

import pandas as pd
from sklearn.linear_model import LinearRegression


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    model = LinearRegression()
    model.fit(train[["x1", "x2"]], train["y"])
    return model.predict(test[["x1", "x2"]])
"""


def _run(tmp_path: Path, programs: list[str], *, timeout_sec: float = 20) -> tuple[dict, Path, list]:
    task_dir = make_task_dir(tmp_path / "task")
    task_dir.joinpath("task.yaml").write_text(
        task_dir.joinpath("task.yaml")
        .read_text(encoding="utf-8")
        .replace("timeout_sec: 5", f"timeout_sec: {timeout_sec:g}"),
        encoding="utf-8",
    )
    runs_dir = tmp_path / "runs"
    summary = execute_run(
        load_task_dir(task_dir),
        runs_dir=runs_dir,
        generator=ScriptedGenerator(programs),
        options=RunOptions(run_id=RUN_ID, iterations=len(programs)),
    )
    events = list(read_events(runs_dir / RUN_ID / "events.jsonl"))
    return summary, runs_dir / RUN_ID, events


def test_a_candidate_program_runs_in_a_subprocess_and_beats_the_baseline(tmp_path):
    summary, run_dir, events = _run(tmp_path, [LINEAR_PROGRAM])
    baseline, row = summary["baseline"], summary["rows"][0]
    assert baseline["state"] == "completed" and row["state"] == "completed"
    # The synthetic target is linear in x1 and x2, so linear regression must beat the mean predictor.
    assert 0 < row["value"] < baseline["value"]

    detail = json.loads((run_dir / "candidates" / "C01" / "detail.json").read_text(encoding="utf-8"))
    assert detail["program_path"] == "solution.py"
    assert detail["config"]["seed"] == 0 and detail["config"]["evaluator"]["version"] == "test-split"
    assert detail["hypothesis"] == "Fit a linear model instead of predicting the mean."
    assert detail["commit"], "each candidate is committed in the run's workspace"
    assert (run_dir / "candidates" / "C01" / "diff_vs_parent.patch").is_file()
    assert any(a["path"] == "candidates/C01/run.log" for a in detail["artifacts"])

    # One commit per candidate, baseline first.
    log = subprocess.run(
        ["git", "log", "--reverse", "--format=%s"], cwd=run_dir / "workspace", capture_output=True, text=True
    )
    assert log.stdout.splitlines() == [
        "C00: baseline (the task's initial solution)",
        "C01: Fit a linear model instead of predicting the mean.",
    ]
    assert (run_dir / "workspace" / "solution.py").read_text(encoding="utf-8") == LINEAR_PROGRAM

    assert not list((run_dir / "candidates").rglob("__pycache__")), "no bytecode is written into candidate folders"
    assert (tmp_path / "runs" / "_data" / "tiny" / "targets.npy").is_file(), "the data split is cached per task"
    assert [e.type for e in events].count("baseline.evaluated") == 1


def test_a_crashing_program_is_a_failed_candidate_with_its_log(tmp_path):
    crashing = "def train_and_predict(train_path, test_path):\n    raise RuntimeError('deliberate boom')\n"
    summary, run_dir, events = _run(tmp_path, [crashing])
    failed = next(e for e in events if e.type == "candidate.failed")
    assert failed.data.stage == "execute" and "exit code 1" in failed.data.reason
    detail = json.loads((run_dir / "candidates" / "C01" / "detail.json").read_text(encoding="utf-8"))
    assert "deliberate boom" in detail["log_tail"]
    assert summary["state"] == "completed" and summary["best"]["candidate_id"] == "C00"


def test_a_slow_program_is_killed_at_the_time_limit(tmp_path):
    slow = "import time\n\n\ndef train_and_predict(train_path, test_path):\n    time.sleep(60)\n"
    started = time.monotonic()
    summary, run_dir, events = _run(tmp_path, [slow], timeout_sec=1)
    assert time.monotonic() - started < 30
    failed = next(e for e in events if e.type == "candidate.failed")
    assert failed.data.reason.startswith("timeout after 1s")
    assert summary["rows"][0]["state"] == "failed"


def test_predictions_with_nan_are_an_evaluation_failure(tmp_path):
    broken = (
        "import numpy as np\n\n\ndef train_and_predict(train_path, test_path):\n"
        "    import pandas as pd\n"
        "    return np.full(len(pd.read_csv(test_path)), np.nan)\n"
    )
    _, _, events = _run(tmp_path, [broken])
    failed = next(e for e in events if e.type == "candidate.failed")
    assert failed.data.stage == "evaluate" and "NaN or inf" in failed.data.reason


def test_the_candidate_cannot_see_the_service_environment(tmp_path):
    """The sandbox passes a minimal environment: a variable of the service is not leaked."""
    spying = (
        "import os\n\n\ndef train_and_predict(train_path, test_path):\n"
        "    raise RuntimeError('LEAKED' if os.environ.get('ERA_SECRET_SENTINEL') else 'clean')\n"
    )
    task_dir = make_task_dir(tmp_path / "task")
    import os

    os.environ["ERA_SECRET_SENTINEL"] = "1"
    try:
        execute_run(
            load_task_dir(task_dir),
            runs_dir=tmp_path / "runs",
            generator=ScriptedGenerator([spying]),
            options=RunOptions(run_id=RUN_ID),
        )
    finally:
        os.environ.pop("ERA_SECRET_SENTINEL", None)
    log = (tmp_path / "runs" / RUN_ID / "candidates" / "C01" / "run.log").read_text(encoding="utf-8")
    # The traceback echoes the raising source line, so judge the exception message itself.
    assert log.rstrip().endswith("RuntimeError: clean")

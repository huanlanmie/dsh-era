"""Runner ``python_subprocess``: executes a candidate program in a separate Python process.

Isolation (design rule 12, best effort on Windows): the program runs in its own candidate
directory with a minimal environment, under the task's time limit, with no network sandbox. It
never runs inside the service process, and a timeout or a stop request kills it.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

from era_runner.engine.errors import RunStopped
from era_runner.engine.interfaces import ExecutionResult, Progress
from era_runner.protocol.task_spec import Budget, ExecutorSpec
from era_runner.vendor.era import futs as era_futs

LOG_TAIL_CHARS = 2000
POLL_INTERVAL_SEC = 0.25

# Loads the candidate by path (isolated mode keeps the script folder off sys.path), seeds the RNGs
# the candidate sees, calls the entry point with the data paths, and saves the predictions.
WRAPPER = """\
import importlib.util
import json
import random
import sys

import numpy as np

with open("job.json", "r", encoding="utf-8") as handle:
    job = json.load(handle)

random.seed(job["seed"])
np.random.seed(job["seed"])

spec = importlib.util.spec_from_file_location("era_candidate", job["module"])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

predictions = getattr(module, job["entry"])(job["train"], job["test"])
np.save(job["out"], np.asarray(predictions))
print("ERA_CANDIDATE_OK")
"""


class PythonSubprocessRunner:
    def __init__(
        self,
        *,
        editable: str,
        entry_point: str,
        train_path: Path,
        test_path: Path,
        budget: Budget,
        seed: int | None,
        python: str = sys.executable,
        stop: Callable[[], bool] | None = None,
    ) -> None:
        self.editable = editable
        self.entry_point = entry_point
        self.train_path = train_path
        self.test_path = test_path
        self.timeout_sec = budget.timeout_sec
        self.seed = seed
        self.python = python
        self._stop = stop

    def run(
        self,
        problem: era_futs.Problem,
        solution: era_futs.Solution,
        spec: ExecutorSpec,
        workdir: Path,
        progress: Callable[[Progress], None],
    ) -> ExecutionResult:
        workdir.mkdir(parents=True, exist_ok=True)
        (workdir / self.editable).write_text(solution.program, encoding="utf-8")
        (workdir / "_era_wrapper.py").write_text(WRAPPER, encoding="utf-8")
        (workdir / "job.json").write_text(
            json.dumps(
                {
                    "module": self.editable,
                    "entry": self.entry_point,
                    "train": str(self.train_path),
                    "test": str(self.test_path),
                    "out": "predictions.npy",
                    "seed": self.seed if self.seed is not None else 0,
                }
            ),
            encoding="utf-8",
        )

        log_path = workdir / "run.log"
        error: str | None = None
        started = time.monotonic()
        with log_path.open("w", encoding="utf-8") as log:
            process = subprocess.Popen(
                [self.python, "-I", "-B", "-X", "utf8", "_era_wrapper.py"],
                cwd=workdir,
                env=_minimal_env(),
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=subprocess.STDOUT,
                text=True,
            )
            while process.poll() is None:
                if self._stop is not None and self._stop():
                    process.kill()
                    process.wait()
                    raise RunStopped
                if self.timeout_sec is not None and time.monotonic() - started > self.timeout_sec:
                    process.kill()
                    process.wait()
                    error = f"timeout after {self.timeout_sec:g}s"
                    break
                time.sleep(POLL_INTERVAL_SEC)

        duration = time.monotonic() - started
        return ExecutionResult(
            exit_code=process.returncode,
            duration_sec=round(duration, 3),
            log_tail=_tail(log_path),
            error=error,
        )


def _minimal_env() -> dict[str, str]:
    """What a Python process needs on Windows and POSIX and nothing more."""
    keep = (
        "PATH",
        "SYSTEMROOT",
        "SystemRoot",
        "WINDIR",
        "TEMP",
        "TMP",
        "TMPDIR",
        "HOME",
        "USERPROFILE",
        "LANG",
        "LC_ALL",
    )
    env = {name: value for name in keep if (value := os.environ.get(name))}
    env.update(
        {
            "OMP_NUM_THREADS": "1",
            "OPENBLAS_NUM_THREADS": "1",
            "MKL_NUM_THREADS": "1",
        }
    )
    return env


def _tail(path: Path, limit: int = LOG_TAIL_CHARS) -> str:
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    return text[-limit:]

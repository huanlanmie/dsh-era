"""The v2 execution templates and evaluator kinds.

A v2 task names a template (``executor.template``) and an evaluator kind (``evaluator.kind``);
everything else is files in the task folder. This module runs them:

* ``prepare``: the task's one-time ``prepare`` command, into ``{data}`` (cached by a marker);
* :class:`TemplateRunner`: runs one candidate — ``python_function`` (a function in its own
  process), ``script`` (a command the task writes), ``trainer`` (a fixed launcher drives the
  candidate class), ``notebook`` (a tagged cell is replaced, the notebook executed);
* :class:`TemplateEvaluator`: ``metrics_json``, ``stdout_json`` or ``script``.

Isolation (design rule 12, best effort on Windows): every candidate runs in a separate
process, in its own work folder, with a small environment, under the task's time limit.
Progress is a convention: a line ``ERA_PROGRESS {"epoch": 3, "epochs": 50, ...}`` on stdout
becomes an ``attempt.progress`` event (``era_runner.engine.runtime.report_progress`` prints it).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from era_runner.engine import runtime
from era_runner.engine.errors import RunStopped, TaskNotReady
from era_runner.engine.interfaces import EvaluationResult, ExecutionResult, Progress
from era_runner.engine.scoring import CandidateFailure
from era_runner.protocol.task_spec import EvaluatorSpecV2, ExecutorSpecV2, LoadedTask, MetricSpec, TaskSpecV2
from era_runner.vendor.era import futs as era_futs

LOG_TAIL_CHARS = 2000
POLL_INTERVAL_SEC = 0.25
PREPARE_MARKER = ".era-prepared.json"
PREPARE_LOCK = ".era-prepare.lock"
PREPARE_WAIT_SEC = 600.0
EVALUATOR_LOG = "evaluate.log"
EVALUATOR_CONFIG_FILE = "era_evaluator_config.json"

_PLACEHOLDER = re.compile(r"\{([A-Za-z_][A-Za-z0-9_]*)\}")

# Loads the candidate by path (isolated mode keeps the candidate folder off sys.path), seeds the
# RNGs, calls the entry point with the input paths in the declared order, and saves what it returns.
FUNCTION_WRAPPER = """\
import importlib.util
import json
import os
import random
import sys

with open("job.json", "r", encoding="utf-8") as handle:
    job = json.load(handle)

random.seed(job["seed"])
try:
    import numpy as np
except ImportError:
    np = None
if np is not None:
    np.random.seed(job["seed"])

spec = importlib.util.spec_from_file_location("era_candidate", job["module"])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

arguments = [job["inputs"][name] for name in job["arguments"]]
result = getattr(module, job["entry"])(*arguments)
out = os.environ["ERA_OUT"]
if job["returns"] == "predictions":
    if np is None:
        sys.exit("the task expects predictions, but numpy is not installed")
    np.save(os.path.join(out, job["output"]), np.asarray(result))
elif job["returns"] == "metrics":
    with open(os.path.join(out, "metrics.json"), "w", encoding="utf-8") as handle:
        json.dump({key: float(value) for key, value in result.items()}, handle)
print("ERA_CANDIDATE_OK")
"""


# ---- where things are -------------------------------------------------------------------------


@dataclass(frozen=True)
class TaskContext:
    """The folders and programs one task uses on this machine (shared by runner and evaluator)."""

    spec: TaskSpecV2
    task_dir: Path
    data_dir: Path
    python: str
    inputs: dict[str, Path]
    stop: Callable[[], bool] | None = None

    def placeholders(self, candidate_dir: Path | None = None) -> dict[str, str]:
        values: dict[str, Any] = {"task": self.task_dir, "data": self.data_dir, "python": self.python}
        if candidate_dir is not None:
            out, work = candidate_dir / "out", candidate_dir / "work"
            values.update(
                candidate=candidate_dir, candidate_file=candidate_dir / self.spec.editable, out=out, work=work
            )
        values.update(self.inputs)
        if self.spec.evaluator.script:
            values["script"] = self.task_dir / self.spec.evaluator.script
        return {name: str(value) for name, value in values.items()}


def context_for(task: LoadedTask, runs_dir: Path, *, stop: Callable[[], bool] | None = None) -> TaskContext:
    """Resolves the inputs of a v2 task; a task input that is missing makes the task not ready."""
    spec = task.spec.v2
    if spec is None:
        raise TypeError(f"task {task.spec.id} is schema version 1")
    data_dir = runs_dir / "_data" / spec.id
    inputs: dict[str, Path] = {}
    for name, item in spec.executor.inputs.items():
        if item.source == "server":
            path = Path(item.path)
        else:
            base = task.dir if item.source == "task" else data_dir
            path = base / item.path
            if item.source == "task" and not path.exists():
                raise TaskNotReady(f"input {name}: missing {item.path}")
        inputs[name] = path
    return TaskContext(
        spec=spec,
        task_dir=task.dir,
        data_dir=data_dir,
        python=spec.executor.python or sys.executable,
        inputs=inputs,
        stop=stop,
    )


def resolve(text: str, values: Mapping[str, str]) -> str:
    """Fills ``{placeholders}``; other braces are left alone; an unknown name is an error."""
    unknown = sorted(set(_PLACEHOLDER.findall(text)) - set(values))
    if unknown:
        raise ValueError(f"unknown placeholder {unknown}; known: {', '.join(sorted(values))}")
    return _PLACEHOLDER.sub(lambda match: values[match.group(1)], text)


def tokenize(template: str) -> list[str]:
    """The words of a command template: whitespace separates, quotes group. Backslashes are literal.

    No backslash escapes on purpose: templates carry Windows paths, where a backslash is part
    of the path. Put a path with spaces in quotes (or use a placeholder — its value is one
    word whatever it contains).
    """
    words: list[str] = []
    current: list[str] = []
    quote: str | None = None
    for char in template:
        if quote is not None:
            if char == quote:
                quote = None
            else:
                current.append(char)
        elif char in "\"'":
            quote = char
        elif char.isspace():
            if current:
                words.append("".join(current))
                current = []
        else:
            current.append(char)
    if quote is not None:
        raise ValueError("a quote is not closed in the command")
    if current:
        words.append("".join(current))
    return words


def split_command(template: str, values: Mapping[str, str]) -> list[str]:
    """A command template as an argument list (no shell), placeholders filled after the split."""
    return [resolve(word, values) for word in tokenize(template)]


def environment(
    ctx: TaskContext,
    candidate_dir: Path | None = None,
    extra: Mapping[str, str] | None = None,
) -> dict[str, str]:
    """What a candidate, launcher or evaluator process sees: the minimum, the task's env, the ERA names."""
    env = _minimal_env()
    env.update(ctx.spec.executor.env)
    env.update(
        {
            "PYTHONUNBUFFERED": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
            "PYTHONIOENCODING": "utf-8",
            "ERA_TASK": str(ctx.task_dir),
            "ERA_DATA": str(ctx.data_dir),
            "ERA_SEED": str(ctx.spec.executor.seed if ctx.spec.executor.seed is not None else 0),
        }
    )
    if candidate_dir is not None:
        env.update(
            {
                "ERA_CANDIDATE": str(candidate_dir),
                "ERA_OUT": str(candidate_dir / "out"),
                "ERA_WORK": str(candidate_dir / "work"),
            }
        )
    for name, path in ctx.inputs.items():
        env[f"{runtime.INPUT_PREFIX}{name.upper()}"] = str(path)
    # A task may run its launcher and evaluator with another interpreter (a conda environment
    # with its own training stack). They still import era_runner.engine.runtime, so the package's
    # parent folder goes on the path — after whatever the task itself put there.
    package_parent = str(Path(runtime.__file__).resolve().parents[2])
    env["PYTHONPATH"] = os.pathsep.join(part for part in (env.get("PYTHONPATH"), package_parent) if part)
    env.update(extra or {})
    return env


def _minimal_env() -> dict[str, str]:
    """What a process needs on Windows and POSIX and nothing more (plus what GPU stacks look up)."""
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
        "LD_LIBRARY_PATH",
        "CUDA_HOME",
        "CUDA_PATH",
        "CUDA_VISIBLE_DEVICES",
        "NVIDIA_VISIBLE_DEVICES",
        "XDG_CACHE_HOME",
    )
    env = {name: value for name in keep if (value := os.environ.get(name))}
    env.update({"OMP_NUM_THREADS": "1", "OPENBLAS_NUM_THREADS": "1", "MKL_NUM_THREADS": "1"})
    return env


# ---- running a process ------------------------------------------------------------------------


class _LogFollower:
    """Reads a log as another process writes it, line by line (bytes, so a half character is safe)."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.offset = 0
        self.pending = b""

    def lines(self) -> list[str]:
        try:
            with open(self.path, "rb") as handle:
                handle.seek(self.offset)
                chunk = handle.read()
                self.offset = handle.tell()
        except OSError:
            return []
        parts = (self.pending + chunk).split(b"\n")
        self.pending = parts.pop()
        return [part.decode("utf-8", errors="replace").rstrip("\r") for part in parts]


def run_process(
    argv: list[str],
    *,
    cwd: Path,
    env: Mapping[str, str],
    log_path: Path,
    timeout_sec: float | None,
    stop: Callable[[], bool] | None,
    on_line: Callable[[str], None] | None = None,
) -> ExecutionResult:
    """Runs one subprocess to the end (or the limit, or a stop), logging to ``log_path``."""
    log_path.parent.mkdir(parents=True, exist_ok=True)
    follower = _LogFollower(log_path)
    error: str | None = None
    started = time.monotonic()
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(
            argv,
            cwd=str(cwd),
            env=dict(env),
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            text=True,
        )
        while process.poll() is None:
            if on_line is not None:
                for line in follower.lines():
                    on_line(line)
            if stop is not None and stop():
                process.kill()
                process.wait()
                raise RunStopped
            if timeout_sec is not None and time.monotonic() - started > timeout_sec:
                process.kill()
                process.wait()
                error = f"timeout after {timeout_sec:g}s"
                break
            time.sleep(POLL_INTERVAL_SEC)
    # A process that finished between two polls may have printed its last lines after the last
    # read (a short candidate prints everything at once): read what is left.
    if on_line is not None:
        for line in follower.lines():
            on_line(line)
    return ExecutionResult(
        exit_code=process.returncode,
        duration_sec=round(time.monotonic() - started, 3),
        log_tail=_tail(log_path),
        error=error,
    )


def _tail(path: Path, limit: int = LOG_TAIL_CHARS) -> str:
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    return text[-limit:]


def progress_of(line: str) -> Progress | None:
    """The ``Progress`` of one ``ERA_PROGRESS {...}`` line; None for any other line (or a broken one)."""
    if not line.startswith(runtime.PROGRESS_PREFIX):
        return None
    try:
        payload = json.loads(line[len(runtime.PROGRESS_PREFIX) :])
    except ValueError:
        return None
    if not isinstance(payload, dict):
        return None

    def number(key: str) -> float | None:
        value = payload.get(key)
        return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None

    metrics = {
        key: float(value)
        for key, value in payload.items()
        if key not in ("epoch", "epochs", "completed", "total", "message")
        and isinstance(value, (int, float))
        and not isinstance(value, bool)
    }
    message = payload.get("message")
    return Progress(
        epoch=_int(number("epoch")),
        epochs=_int(number("epochs")),
        completed=number("completed"),
        total=number("total"),
        metrics=metrics,
        message=message if isinstance(message, str) else "",
    )


def _int(value: float | None) -> int | None:
    return int(value) if value is not None else None


# ---- one-time preparation ---------------------------------------------------------------------


def prepare(task: LoadedTask, runs_dir: Path) -> None:
    """Runs the task's ``prepare`` command into ``{data}`` when its inputs changed since the last time."""
    ctx = context_for(task, runs_dir)
    executor = ctx.spec.executor
    ctx.data_dir.mkdir(parents=True, exist_ok=True)
    if executor.prepare is None:
        return
    command = split_command(executor.prepare, ctx.placeholders())
    key = hashlib.sha256(json.dumps([command, _fingerprint(ctx.task_dir)]).encode("utf-8")).hexdigest()
    marker = ctx.data_dir / PREPARE_MARKER
    if _marker_key(marker) == key:
        return

    lock = ctx.data_dir / PREPARE_LOCK
    deadline = time.monotonic() + PREPARE_WAIT_SEC
    while True:
        try:
            lock.mkdir()
            break
        except FileExistsError:
            if time.monotonic() > deadline:
                lock.rmdir()
                raise TaskNotReady(f"another run has been preparing {ctx.spec.id} for too long") from None
            time.sleep(1.0)
    try:
        if _marker_key(marker) != key:
            log_path = ctx.data_dir / "prepare.log"
            result = run_process(
                command,
                cwd=ctx.data_dir,
                env=environment(ctx),
                log_path=log_path,
                timeout_sec=None,
                stop=ctx.stop,
            )
            if result.error is not None or result.exit_code != 0:
                raise TaskNotReady(
                    f"prepare failed ({result.error or f'exit code {result.exit_code}'}):\n{result.log_tail[-800:]}"
                )
            marker.write_text(json.dumps({"key": key, "command": " ".join(command)}), encoding="utf-8")
    finally:
        lock.rmdir()


def _marker_key(marker: Path) -> str | None:
    try:
        return str(json.loads(marker.read_text(encoding="utf-8")).get("key"))
    except (OSError, ValueError, AttributeError):
        return None


def _fingerprint(task_dir: Path) -> list[list[Any]]:
    """What a change to any task file (except its data folder) invalidates: the prepared data."""
    entries: list[list[Any]] = []
    for path in sorted(task_dir.rglob("*")):
        if not path.is_file() or "data" in path.relative_to(task_dir).parts[:-1]:
            continue
        info = path.stat()
        entries.append([path.relative_to(task_dir).as_posix(), info.st_size, int(info.st_mtime_ns)])
    return entries


# ---- running a candidate ----------------------------------------------------------------------


class TemplateRunner:
    """Runs one candidate with the task's template."""

    def __init__(self, ctx: TaskContext) -> None:
        self.ctx = ctx

    def run(
        self,
        problem: era_futs.Problem,
        solution: era_futs.Solution,
        spec: ExecutorSpecV2,
        workdir: Path,
        progress: Callable[[Progress], None],
    ) -> ExecutionResult:
        workdir.mkdir(parents=True, exist_ok=True)
        (workdir / "out").mkdir(exist_ok=True)
        (workdir / "work").mkdir(exist_ok=True)
        (workdir / self.ctx.spec.editable).write_text(solution.program, encoding="utf-8")

        def on_line(line: str) -> None:
            seen = progress_of(line)
            if seen is not None:
                progress(seen)

        executor = self.ctx.spec.executor
        if executor.function is not None:
            argv, cwd = self._function(workdir)
        elif executor.script is not None:
            values = self.ctx.placeholders(workdir)
            argv = split_command(executor.script.command, values)
            cwd = self.ctx.task_dir if executor.script.cwd == "task" else workdir
        elif executor.trainer is not None:
            argv, cwd = self._trainer(workdir)
        else:
            argv, cwd = self._notebook(workdir)
        return run_process(
            argv,
            cwd=cwd,
            env=environment(self.ctx, workdir),
            log_path=workdir / "run.log",
            timeout_sec=executor.budget.timeout_sec,
            stop=self.ctx.stop,
            on_line=on_line,
        )

    def _function(self, workdir: Path) -> tuple[list[str], Path]:
        function = self.ctx.spec.executor.function
        assert function is not None
        (workdir / "_era_wrapper.py").write_text(FUNCTION_WRAPPER, encoding="utf-8")
        (workdir / "job.json").write_text(
            json.dumps(
                {
                    "module": self.ctx.spec.editable,
                    "entry": function.entry_point,
                    "arguments": list(function.arguments),
                    "inputs": {name: str(path) for name, path in self.ctx.inputs.items()},
                    "returns": function.returns,
                    "output": function.output,
                    "seed": self.ctx.spec.executor.seed or 0,
                }
            ),
            encoding="utf-8",
        )
        return [self.ctx.python, "-I", "-B", "-u", "-X", "utf8", "_era_wrapper.py"], workdir

    def _trainer(self, workdir: Path) -> tuple[list[str], Path]:
        trainer = self.ctx.spec.executor.trainer
        assert trainer is not None
        values = self.ctx.placeholders(workdir)
        argv = [
            self.ctx.python,
            "-B",
            "-u",
            "-X",
            "utf8",
            str(self.ctx.task_dir / trainer.launcher),
            "--candidate-file",
            values["candidate_file"],
            "--class-name",
            trainer.class_name,
            "--out",
            values["out"],
            "--work",
            values["work"],
            "--data",
            values["data"],
        ]
        seed = self.ctx.spec.executor.seed
        if trainer.epochs is not None:
            argv += ["--epochs", str(trainer.epochs)]
        if seed is not None:
            argv += ["--seed", str(seed)]
        for name in self.ctx.inputs:
            argv += ["--input", f"{name}={values[name]}"]
        return argv, workdir

    def _notebook(self, workdir: Path) -> tuple[list[str], Path]:
        notebook = self.ctx.spec.executor.notebook
        assert notebook is not None
        program = (workdir / self.ctx.spec.editable).read_text(encoding="utf-8")
        document = json.loads((self.ctx.task_dir / notebook.file).read_text(encoding="utf-8"))
        cells = [
            cell
            for cell in document.get("cells", [])
            if notebook.cell_tag in (cell.get("metadata") or {}).get("tags", []) and cell.get("cell_type") == "code"
        ]
        if len(cells) != 1:
            raise CandidateFailure(
                "execute",
                f"{notebook.file} has {len(cells)} code cells tagged {notebook.cell_tag!r} (exactly one is needed)",
            )
        cells[0]["source"] = _notebook_source(program)
        cells[0]["outputs"] = []
        cells[0]["execution_count"] = None
        target = workdir / Path(notebook.file).name
        target.write_text(json.dumps(document, ensure_ascii=False, indent=1), encoding="utf-8")
        timeout = self.ctx.spec.executor.budget.timeout_sec
        argv = [
            self.ctx.python,
            "-m",
            "era_runner.engine.notebook_exec",
            str(target),
            str(workdir / "out" / "executed.ipynb"),
            str(int(timeout) if timeout is not None else -1),
        ]
        return argv, workdir


def _notebook_source(program: str) -> list[str]:
    """Notebook cell sources are lists of lines that keep their newline."""
    lines = program.splitlines(keepends=True)
    return lines if lines else [""]


# ---- scoring a candidate -----------------------------------------------------------------------


class TemplateEvaluator:
    """Reads the metrics of a finished candidate the way the task's evaluator kind says."""

    def __init__(self, ctx: TaskContext) -> None:
        self.ctx = ctx

    def evaluate(
        self,
        problem: era_futs.Problem,
        solution: era_futs.Solution,
        execution: ExecutionResult,
        spec: EvaluatorSpecV2,
        metrics: list[MetricSpec],
        workdir: Path,
    ) -> EvaluationResult:
        values = self._values(spec, workdir)
        missing = [metric.name for metric in metrics if metric.name not in values]
        if missing:
            raise CandidateFailure("evaluate", f"no value for the metric(s) {missing}")
        reported = {metric.name: values[metric.name] for metric in metrics}
        non_finite = [name for name, value in reported.items() if not _finite(value)]
        if non_finite:
            raise CandidateFailure("evaluate", f"metrics {non_finite} are NaN or inf")
        return EvaluationResult(metrics=reported, data_version=spec.version)

    def _values(self, spec: EvaluatorSpecV2, workdir: Path) -> dict[str, float]:
        if spec.kind == "metrics_json":
            return runtime.read_metrics(Path(resolve(spec.metrics_file, self.ctx.placeholders(workdir))))
        if spec.kind == "stdout_json":
            return last_json_object(workdir / "run.log")
        return self._script(spec, workdir)

    def _script(self, spec: EvaluatorSpecV2, workdir: Path) -> dict[str, float]:
        assert spec.script is not None
        values = self.ctx.placeholders(workdir)
        command = spec.command or "{python} {script} --candidate {candidate} --out {out} --work {work} --data {data}"
        argv = split_command(command, values)
        for name in self.ctx.inputs:
            argv += ["--input", f"{name}={values[name]}"]
        config = workdir / "out" / EVALUATOR_CONFIG_FILE
        config.write_text(json.dumps(spec.config), encoding="utf-8")
        result = run_process(
            argv,
            cwd=workdir,
            env=environment(self.ctx, workdir, {"ERA_EVALUATOR_CONFIG": json.dumps(spec.config)}),
            log_path=workdir / EVALUATOR_LOG,
            timeout_sec=self.ctx.spec.executor.budget.timeout_sec,
            stop=self.ctx.stop,
        )
        if result.error is not None or result.exit_code != 0:
            raise CandidateFailure(
                "evaluate",
                f"evaluator script failed ({result.error or f'exit code {result.exit_code}'}):"
                f"\n{result.log_tail[-800:]}",
            )
        try:
            return last_json_object(workdir / EVALUATOR_LOG)
        except CandidateFailure:
            metrics_file = workdir / "out" / runtime.METRICS_FILE
            if metrics_file.is_file():
                return runtime.read_metrics(metrics_file)
            raise


def last_json_object(path: Path) -> dict[str, float]:
    """The last JSON object of numbers printed in a log (``ERA_PROGRESS`` lines do not count)."""
    found: dict[str, float] | None = None
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError as error:
        raise CandidateFailure("evaluate", f"cannot read {path.name}: {error}") from error
    for line in lines:
        line = line.strip()
        if not line.startswith("{") or not line.endswith("}") or line.startswith(runtime.PROGRESS_PREFIX):
            continue
        try:
            values = runtime.flatten_metrics(json.loads(line))
        except ValueError:
            continue
        if values:
            found = values
    if found is None:
        raise CandidateFailure("evaluate", f"no JSON object of metrics was printed ({path.name})")
    return found


def _finite(value: float) -> bool:
    return value == value and value not in (float("inf"), float("-inf"))

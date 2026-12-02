"""Helpers for the files a v2 TASK ships: trainer launchers and evaluator scripts.

The engine starts a launcher (template ``trainer``) or an evaluator script (kind ``script``)
with standard flags and a standard environment. Both are task files — written by the task
author, never by the model — and both may import this module from the era_runner package
they run in. What they get here:

* ``parse_flags()`` / ``parse_evaluator_flags()`` — the flags the engine passed;
* ``report_progress(...)`` — one ``ERA_PROGRESS`` line, which the dashboard turns into the
  candidate's epoch progress;
* ``write_metrics({...})`` / ``read_metrics(path)`` — the metrics file of an evaluation;
* ``load_class(path, name)`` — the candidate class of a trainer task.

Everything here depends on the standard library only, so a launcher works in any
environment that has the era-runner package installed.
"""

from __future__ import annotations

import importlib.util
import json
import math
import os
import sys
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

PROGRESS_PREFIX = "ERA_PROGRESS "
METRICS_FILE = "metrics.json"
INPUT_PREFIX = "ERA_INPUT_"


def out_dir() -> Path:
    """Where the results of this candidate go (the evaluator reads here)."""
    return Path(os.environ["ERA_OUT"])


def work_dir() -> Path:
    """Scratch space of this candidate (checkpoints, caches)."""
    return Path(os.environ["ERA_WORK"])


def candidate_dir() -> Path:
    """The candidate's work folder: the candidate file is ``editable[0]`` inside it."""
    return Path(os.environ["ERA_CANDIDATE"])


def data_dir() -> Path | None:
    """The task's prepared data folder, when the task has inputs from there."""
    value = os.environ.get("ERA_DATA")
    return Path(value) if value else None


def task_dir() -> Path:
    return Path(os.environ["ERA_TASK"])


def inputs() -> dict[str, Path]:
    """Every input by name, as the engine resolved it on this machine."""
    return {
        name[len(INPUT_PREFIX) :].lower(): Path(value)
        for name, value in os.environ.items()
        if name.startswith(INPUT_PREFIX)
    }


def seed() -> int:
    return int(os.environ.get("ERA_SEED", "0"))


def report_progress(
    *,
    epoch: int | None = None,
    epochs: int | None = None,
    completed: float | None = None,
    total: float | None = None,
    message: str = "",
    **metrics: float | None,
) -> None:
    """Prints one progress line. ``epoch``/``epochs`` drive the dashboard's bar; other numbers are plotted.

    A metric that is None (nothing logged yet) is left out; numpy numbers are fine.
    """
    payload: dict[str, object] = {}
    for key, value in (("epoch", epoch), ("epochs", epochs), ("completed", completed), ("total", total)):
        if value is not None:
            payload[key] = value
    if message:
        payload["message"] = message
    for key, value in metrics.items():
        # None and NaN/inf cannot be plotted and NaN is not JSON: both are left out.
        if value is not None:
            number = float(value)
            if math.isfinite(number):
                payload[key] = number
    print(PROGRESS_PREFIX + json.dumps(payload), flush=True)


def write_metrics(values: Mapping[str, float], path: str | Path | None = None) -> Path:
    """Writes the metrics file (``{out}/metrics.json`` unless a path is given) and prints it too."""
    target = Path(path) if path is not None else out_dir() / METRICS_FILE
    target.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps({key: float(value) for key, value in values.items()})
    target.write_text(text + "\n", encoding="utf-8")
    print(text, flush=True)
    return target


def read_metrics(path: str | Path) -> dict[str, float]:
    """The metrics file an evaluator script (or a candidate) wrote."""
    return flatten_metrics(json.loads(Path(path).read_text(encoding="utf-8")))


def flatten_metrics(value: object, prefix: str = "") -> dict[str, float]:
    """Numbers of a JSON object, nested objects joined with ``.``; anything else is an error."""
    if not isinstance(value, dict):
        raise ValueError("metrics must be a JSON object of numbers")
    flat: dict[str, float] = {}
    for key, item in value.items():
        name = f"{prefix}{key}"
        if isinstance(item, dict):
            flat.update(flatten_metrics(item, f"{name}."))
        elif isinstance(item, bool) or not isinstance(item, (int, float)):
            raise ValueError(f"metric {name!r} is not a number: {item!r}")
        else:
            flat[name] = float(item)
    return flat


def load_class(path: str | Path, name: str) -> type:
    """The class ``name`` a candidate module defines (a trainer task's ``class_name``)."""
    spec = importlib.util.spec_from_file_location("era_candidate", Path(path))
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load candidate {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    try:
        return getattr(module, name)
    except AttributeError as error:
        raise ImportError(f"the candidate does not define class {name!r}") from error


def _parse(argv: list[str] | None, names: tuple[str, ...]) -> tuple[dict[str, str], dict[str, Path], list[str]]:
    """Reads ``--flag value`` and repeated ``--input name=path`` from ``argv``; other words are returned."""
    words: list[str] = []
    for word in sys.argv[1:] if argv is None else argv:
        # ``--flag=value`` means the same as ``--flag value``.
        if word.startswith("--") and "=" in word:
            key, _, value = word.partition("=")
            words.extend((key, value))
        else:
            words.append(word)
    wanted = {f"--{name.replace('_', '-')}": name for name in names}
    flags: dict[str, str] = {}
    found: dict[str, Path] = {}
    rest: list[str] = []
    index = 0
    while index < len(words):
        word = words[index]
        if word in wanted and index + 1 < len(words):
            flags[wanted[word]] = words[index + 1]
            index += 2
        elif word == "--input" and index + 1 < len(words):
            name, _, value = words[index + 1].partition("=")
            found[name] = Path(value)
            index += 2
        else:
            rest.append(word)
            index += 1
    return flags, found, rest


@dataclass(frozen=True)
class LauncherArgs:
    """What the engine passes to a trainer launcher."""

    candidate_file: Path
    class_name: str
    out: Path
    work: Path
    data: Path | None
    epochs: int | None
    inputs: dict[str, Path] = field(default_factory=dict)
    """Words the launcher did not know (its own options come from ``extra_config``/env)."""
    rest: list[str] = field(default_factory=list)
    """The task's seed, when it has one (also in the environment as ERA_SEED)."""
    seed: int | None = None

    def load_class(self) -> type:
        return load_class(self.candidate_file, self.class_name)


def parse_flags(argv: list[str] | None = None) -> LauncherArgs:
    flags, found, rest = _parse(argv, ("candidate_file", "class_name", "out", "work", "data", "epochs", "seed"))
    for required in ("candidate_file", "class_name", "out", "work"):
        if required not in flags:
            raise SystemExit(f"launcher started without --{required.replace('_', '-')}: run it through era")
    return LauncherArgs(
        candidate_file=Path(flags["candidate_file"]),
        class_name=flags["class_name"],
        out=Path(flags["out"]),
        work=Path(flags["work"]),
        data=Path(flags["data"]) if "data" in flags else None,
        epochs=int(flags["epochs"]) if "epochs" in flags else None,
        inputs=found,
        rest=rest,
        seed=int(flags["seed"]) if "seed" in flags else None,
    )


@dataclass(frozen=True)
class EvaluatorArgs:
    """What the engine passes to an evaluator script."""

    candidate: Path
    out: Path
    work: Path
    data: Path | None
    inputs: dict[str, Path] = field(default_factory=dict)
    rest: list[str] = field(default_factory=list)

    def config(self) -> dict:
        """The task's ``evaluator.config`` (free settings of the script)."""
        return evaluator_config()


def parse_evaluator_flags(argv: list[str] | None = None) -> EvaluatorArgs:
    flags, found, rest = _parse(argv, ("candidate", "out", "work", "data"))
    for required in ("candidate", "out", "work"):
        if required not in flags:
            raise SystemExit(f"evaluator started without --{required}: run it through era")
    return EvaluatorArgs(
        candidate=Path(flags["candidate"]),
        out=Path(flags["out"]),
        work=Path(flags["work"]),
        data=Path(flags["data"]) if "data" in flags else None,
        inputs=found,
        rest=rest,
    )


def evaluator_config() -> dict:
    """``evaluator.config`` of the task, as a dict (empty when the task has none)."""
    raw = os.environ.get("ERA_EVALUATOR_CONFIG", "")
    return json.loads(raw) if raw else {}

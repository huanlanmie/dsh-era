"""Registry of task adapters: how a task runs and scores, chosen by its ``task.yaml``.

* Schema version 1 names Python adapters by id (``executor.runner`` / ``evaluator.evaluator``);
  ``build_runner`` / ``build_evaluator`` resolve them here. Imports are lazy so the service never
  needs numpy or PyTorch until a task that uses them runs.
* Schema version 2 names a template and an evaluator kind; ``era_runner.engine.templates``
  runs every v2 task the same way, with no code in the engine for a particular task.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from era_runner.engine import templates
from era_runner.engine.interfaces import Evaluator, Runner
from era_runner.protocol.task_spec import LoadedTask

_NOT_IMPLEMENTED = "the {name} adapter arrives in milestone M5"


def data_dir_for(task: LoadedTask, runs_dir: Path) -> Path:
    """Per-task scratch space shared by all runs (prepared data, caches)."""
    return runs_dir / "_data" / task.spec.id


def prepare_environment(task: LoadedTask, runs_dir: Path) -> None:
    """Prepares what every run of the task needs (the v1 cpu_regression data split; a v2 ``prepare``)."""
    if task.spec.v2 is not None:
        templates.prepare(task, runs_dir)
        return
    spec = task.spec.v1
    assert spec is not None
    if spec.executor.runner == "python_subprocess" and spec.evaluator.evaluator == "rmse":
        from era_runner.engine.adapters.cpu import prepare_split

        prepare_split(
            task.dir,
            data_dir_for(task, runs_dir),
            data_file=str(spec.evaluator.config.get("data_file", "data/train.csv")),
            target_column=str(spec.evaluator.config.get("target_column", "MedHouseVal")),
        )


def build_runner(task: LoadedTask, *, runs_dir: Path, stop: Callable[[], bool] | None = None) -> Runner:
    spec = task.spec.v1
    if spec is None:
        return templates.TemplateRunner(templates.context_for(task, runs_dir, stop=stop))
    data_dir = data_dir_for(task, runs_dir)
    if spec.executor.runner == "python_subprocess":
        from era_runner.engine.adapters.cpu import prepare_split
        from era_runner.engine.adapters.python_subprocess import PythonSubprocessRunner

        paths = prepare_split(
            task.dir,
            data_dir,
            data_file=str(spec.evaluator.config.get("data_file", "data/train.csv")),
            target_column=str(spec.evaluator.config.get("target_column", "MedHouseVal")),
        )
        return PythonSubprocessRunner(
            editable=spec.problem.editable[0],
            entry_point=spec.problem.entry_point,
            train_path=paths.train,
            test_path=paths.test,
            budget=spec.executor.budget,
            seed=spec.executor.seed,
            stop=stop,
        )
    if spec.executor.runner == "nnunet_trainer":
        raise NotImplementedError(_NOT_IMPLEMENTED.format(name=spec.executor.runner))
    raise LookupError(f"no runner adapter named {spec.executor.runner!r}")


def build_evaluator(task: LoadedTask, *, runs_dir: Path, stop: Callable[[], bool] | None = None) -> Evaluator:
    spec = task.spec.v1
    if spec is None:
        return templates.TemplateEvaluator(templates.context_for(task, runs_dir, stop=stop))
    data_dir = data_dir_for(task, runs_dir)
    if spec.evaluator.evaluator == "rmse":
        from era_runner.engine.adapters.cpu import RMSEEvaluator

        return RMSEEvaluator(data_dir / "targets.npy")
    if spec.evaluator.evaluator == "nnunet_val_original_space":
        raise NotImplementedError(_NOT_IMPLEMENTED.format(name=spec.evaluator.evaluator))
    raise LookupError(f"no evaluator adapter named {spec.evaluator.evaluator!r}")

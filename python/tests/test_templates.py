"""Task protocol v2 for real: templates run candidates in their own processes, evaluators score them.

Every task here is a folder written by the test — ``task.yaml`` plus files — and nothing is
registered in the engine for it. That is the point of v2: a task is configuration and files.
"""

from __future__ import annotations

import csv
import hashlib
import json
from pathlib import Path
from typing import Any

import pytest
import yaml
from pydantic import ValidationError

from era_runner.engine import runtime, templates
from era_runner.engine.errors import TaskNotReady
from era_runner.engine.generators import ScriptedGenerator
from era_runner.engine.run import RunOptions, execute_run
from era_runner.protocol.task_spec import TaskSpec, load_task
from helpers import BASE_TASK, make_task_dir

# ---- tiny task folders ------------------------------------------------------------------------


def _write(root: Path, spec: dict[str, Any], files: dict[str, str]) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    (root / "task.yaml").write_text(yaml.safe_dump(spec, allow_unicode=True, sort_keys=False), encoding="utf-8")
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


def _data(root: Path, rows: int = 50) -> None:
    """y = 2.5 * x: the best weight is 2.5, so a candidate that finds it beats the baseline weight 1."""
    folder = root / "data"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "train.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["x", "y"])
        for index in range(rows):
            writer.writerow([index / rows, 2.5 * index / rows])


RMSE_METRICS = [{"name": "rmse", "label": "RMSE", "unit": "", "direction": "min", "primary": True}]
SEARCH = {"num_iterations": 2, "c_puct": 1.0, "failure_score": -1000.0, "violation_score": -1000.0}

# A launcher of the script template: a JSON config (the candidate) and a fixed script that applies it.
INFER = """\
import json
import sys
from pathlib import Path

from era_runner.engine import runtime

# The engine passes the inputs and folders as environment variables (flags are optional).
config = json.loads(Path(sys.argv[sys.argv.index("--config") + 1]).read_text(encoding="utf-8"))
rows = [float(line.split(",")[0]) for line in runtime.inputs()["train"].read_text().splitlines()[1:]]
targets = [float(line.split(",")[1]) for line in runtime.inputs()["train"].read_text().splitlines()[1:]]
predictions = [config["weight"] * x for x in rows]
rmse = (sum((p - t) ** 2 for p, t in zip(predictions, targets)) / len(targets)) ** 0.5
if "--print" in sys.argv:
    runtime.report_progress(epoch=1, epochs=1, rows=len(rows))
    print(json.dumps({"rmse": rmse}))
else:
    runtime.write_metrics({"rmse": rmse})
"""


def _script_task(root: Path, *, evaluator: dict[str, Any], extra_executor: dict[str, Any] | None = None) -> Path:
    _data(root)
    executor = {
        "template": "script",
        "inputs": {"train": "data/train.csv"},
        "script": {
            "command": "{python} {task}/infer.py --config {candidate_file} --out {out} --input train={train}"
            + (" --print" if evaluator["kind"] == "stdout_json" else "")
        },
        "budget": {"timeout_sec": 30, "retries": 0},
        **(extra_executor or {}),
    }
    spec = {
        "schema_version": 2,
        "id": "weights",
        "title": "Weight by config",
        "problem": {
            "description_file": "problem.md",
            "initial_solution": "config.json",
            "editable": ["config.json"],
        },
        "executor": executor,
        "evaluator": evaluator,
        "metrics": RMSE_METRICS,
        "search": SEARCH,
    }
    return _write(
        root,
        spec,
        {
            "problem.md": '# Weights\n\n`config.json` holds `{"weight": w}`; predictions are `w * x`. RMSE, lower is better.\n',  # noqa: E501
            "config.json": '{"weight": 1.0}\n',
            "infer.py": INFER,
        },
    )


def _run(task_dir: Path, programs: list[str], **options: Any) -> tuple[dict[str, Any], list]:
    events: list = []
    summary = execute_run(
        load_task(task_dir / "task.yaml"),
        runs_dir=task_dir.parent / "runs",
        generator=ScriptedGenerator(programs),
        options=RunOptions(run_id="20261130-120000-weights-0001", **options),
        on_event=events.append,
    )
    return summary, events


def _typed(events: list, type_: str) -> list:
    return [event for event in events if event.type == type_]


def _metrics(events: list) -> dict[str, dict[str, float]]:
    """Every metric of every scored candidate (summary rows carry the primary value only)."""
    return {
        event.data.candidate_id: dict(event.data.metrics)
        for event in events
        if event.type in ("candidate.evaluated", "baseline.evaluated")
    }


@pytest.fixture(autouse=True)
def _no_git(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ERA_NO_GIT", "1")


# ---- the spec ---------------------------------------------------------------------------------


def test_v2_validates_its_template_section() -> None:
    base = {
        "schema_version": 2,
        "id": "t",
        "title": "T",
        "problem": {"description_file": "p.md", "initial_solution": "s.py", "editable": ["s.py"]},
        "executor": {"template": "script", "script": {"command": "{python} x.py"}},
        "evaluator": {"kind": "metrics_json"},
        "metrics": RMSE_METRICS,
        "search": SEARCH,
    }
    assert TaskSpec.model_validate(base).v2 is not None
    with pytest.raises(ValidationError, match="needs an executor.function"):
        TaskSpec.model_validate({**base, "executor": {"template": "python_function"}})
    with pytest.raises(ValidationError, match="belongs to template 'script'"):
        TaskSpec.model_validate(
            {
                **base,
                "executor": {
                    "template": "trainer",
                    "script": {"command": "x"},
                    "trainer": {"launcher": "l", "class_name": "C"},
                },
            }
        )
    with pytest.raises(ValidationError, match="reserved placeholders"):
        TaskSpec.model_validate(
            {**base, "executor": {"template": "script", "inputs": {"out": "x"}, "script": {"command": "x"}}}
        )
    with pytest.raises(ValidationError, match="argument 'nope' is not an input"):
        TaskSpec.model_validate(
            {
                **base,
                "executor": {"template": "python_function", "function": {"entry_point": "f", "arguments": ["nope"]}},
            }
        )
    with pytest.raises(ValidationError, match="needs evaluator.script"):
        TaskSpec.model_validate({**base, "evaluator": {"kind": "script"}})
    with pytest.raises(ValidationError, match="belong to kind 'script'"):
        TaskSpec.model_validate({**base, "evaluator": {"kind": "metrics_json", "script": "e.py"}})


def test_input_shorthand_and_the_v1_shape_still_load(tmp_path: Path) -> None:
    task_dir = make_task_dir(tmp_path / "v1")
    v1 = load_task(task_dir / "task.yaml").spec
    assert v1.v1 is not None and v1.schema_version == 1 and v1.entry_point == "train_and_predict"
    v2 = TaskSpec.model_validate(
        {
            "schema_version": 2,
            "id": "t",
            "title": "T",
            "problem": {"description_file": "p.md", "initial_solution": "s.py", "editable": ["s.py"]},
            "executor": {
                "template": "trainer",
                "inputs": {"a": "data/a.csv", "b": {"source": "data", "path": "b.csv"}},
                "trainer": {"launcher": "l.py", "class_name": "C"},
            },
            "evaluator": {"kind": "metrics_json"},
            "metrics": RMSE_METRICS,
            "search": SEARCH,
        }
    )
    assert v2.entry_point == "C" and v2.editable == "s.py"
    inputs = v2.executor.inputs
    assert inputs["a"].path == "data/a.csv" and inputs["a"].source == "task"
    assert inputs["b"].source == "data"
    with pytest.raises(ValidationError):
        TaskSpec.model_validate({**BASE_TASK, "schema_version": 3})


def test_blockers_name_what_is_missing_and_an_archived_task_is_not_ready(tmp_path: Path) -> None:
    task_dir = _script_task(tmp_path / "task", evaluator={"kind": "metrics_json"})
    spec = load_task(task_dir / "task.yaml").spec
    assert spec.blockers(task_dir) == []
    assert spec.referenced_files() == ["problem.md", "config.json"]
    (task_dir / "infer.py").unlink()
    assert "missing file: infer.py" not in spec.blockers(task_dir)  # the command names it, not the spec
    (task_dir / "data" / "train.csv").unlink()
    assert "input train: missing data/train.csv" in spec.blockers(task_dir)
    archived = TaskSpec.model_validate({**spec.model_dump(mode="json"), "archived": True})
    assert archived.blockers(task_dir) == ["archived task", "input train: missing data/train.csv"]
    server = {
        **spec.model_dump(mode="json"),
        "executor": {
            "template": "script",
            "inputs": {"train": {"source": "server", "path": "relative.csv"}},
            "script": {"command": "{python} x.py"},
        },
    }
    assert "input train: a server path must be absolute" in TaskSpec.model_validate(server).blockers(task_dir)


def test_the_contract_follows_the_template(tmp_path: Path) -> None:
    task_dir = _script_task(tmp_path / "task", evaluator={"kind": "metrics_json"})
    spec = load_task(task_dir / "task.yaml").spec
    assert any("--config {candidate_file}" in line for line in spec.contract())
    function = TaskSpec.model_validate(
        {
            **spec.model_dump(mode="json"),
            "executor": {
                "template": "python_function",
                "inputs": {"train": "data/train.csv"},
                "function": {"entry_point": "f", "arguments": ["train"], "returns": "metrics"},
            },
        }
    )
    lines = function.contract()
    assert any("`f(train)`" in line for line in lines) and any("dict of numbers" in line for line in lines)


# ---- commands and placeholders ----------------------------------------------------------------


def test_a_command_template_splits_on_spaces_quotes_group_and_backslashes_are_literal() -> None:
    assert templates.tokenize('--a "two words" {python} --out "{out}/x y"') == [
        "--a",
        "two words",
        "{python}",
        "--out",
        "{out}/x y",
    ]
    assert templates.tokenize(r"python C:\data run.py") == ["python", r"C:\data", "run.py"]
    assert templates.tokenize("  ") == []
    with pytest.raises(ValueError, match="not closed"):
        templates.tokenize('--a "open')
    values = {"python": r"C:\venv\python.exe", "out": r"C:\out dir"}
    assert templates.split_command('"{python}" --out={out}/metrics.json', values) == [
        r"C:\venv\python.exe",
        r"--out=C:\out dir/metrics.json",
    ]
    with pytest.raises(ValueError, match="unknown placeholder"):
        templates.resolve("{nope}", values)
    # Braces that are not a known name stay as they are (a JSON fragment in a command, say).
    assert templates.resolve('echo {"a": 1}', values) == 'echo {"a": 1}'


def test_a_missing_task_input_makes_the_task_not_ready(tmp_path: Path) -> None:
    task_dir = _script_task(tmp_path / "task", evaluator={"kind": "metrics_json"})
    (task_dir / "data" / "train.csv").unlink()
    with pytest.raises(TaskNotReady, match="input train: missing data/train.csv"):
        templates.context_for(load_task(task_dir / "task.yaml"), tmp_path / "runs")


def test_progress_lines_become_progress_and_other_lines_do_not() -> None:
    assert templates.progress_of("hello") is None
    assert templates.progress_of("ERA_PROGRESS not json") is None
    seen = templates.progress_of(
        'ERA_PROGRESS {"epoch": 3, "epochs": 50, "loss": 0.42, "lr": 1e-4, "message": "train"}'
    )
    assert seen is not None
    assert (seen.epoch, seen.epochs, seen.message) == (3, 50, "train")
    assert seen.metrics == {"loss": 0.42, "lr": 1e-4}
    assert templates.last_json_object  # the evaluator side is covered below


# ---- template: script, evaluator: metrics_json ------------------------------------------------


def test_a_script_task_runs_a_non_python_candidate_and_scores_its_metrics_file(tmp_path: Path) -> None:
    task_dir = _script_task(tmp_path / "task", evaluator={"kind": "metrics_json"})
    summary, events = _run(task_dir, ['{"weight": 2.5}\n'], iterations=1)
    baseline, child = summary["baseline"], summary["rows"][0]
    assert baseline["state"] == child["state"] == "completed"
    assert child["value"] < baseline["value"] < 1.0
    assert [e.data.program_hash for e in _typed(events, "candidate.generated")] == [child["program_hash"]]
    detail = json.loads(
        (task_dir.parent / "runs" / "20261130-120000-weights-0001" / "candidates" / "C01" / "detail.json").read_text(
            encoding="utf-8"
        )
    )
    assert detail["program_path"] == "config.json"
    assert detail["config"]["evaluator"] == {
        "kind": "metrics_json",
        "metrics_file": "{out}/metrics.json",
        "version": "",
        "config": {},
        "script": None,
        "command": None,
    }


def test_stdout_json_reads_the_last_json_object_the_candidate_printed(tmp_path: Path) -> None:
    task_dir = _script_task(tmp_path / "task", evaluator={"kind": "stdout_json"})
    events: list = []
    summary = execute_run(
        load_task(task_dir / "task.yaml"),
        runs_dir=task_dir.parent / "runs",
        generator=ScriptedGenerator([]),
        options=RunOptions(run_id="20261130-120000-weights-0002", baseline_only=True),
        on_event=events.append,
    )
    assert summary["baseline"]["state"] == "completed", summary["error"]
    progress = _typed(events, "attempt.progress")
    assert progress and progress[0].data.epochs == 1 and progress[0].data.metrics == {"rows": 50}


def test_a_candidate_that_prints_no_json_fails_the_evaluation_with_a_reason(tmp_path: Path) -> None:
    task_dir = _script_task(tmp_path / "task", evaluator={"kind": "stdout_json"})
    infer = task_dir / "infer.py"
    infer.write_text(
        infer.read_text(encoding="utf-8").replace('print(json.dumps({"rmse": rmse}))', 'print("rmse", rmse)'),
        encoding="utf-8",
    )
    # A failed baseline ends the run; its reason is the run's error (there is no row for C00).
    summary, _ = _run(task_dir, ['{"weight": 2.5}\n'], iterations=1, baseline_only=True)
    assert summary["state"] == "failed" and "no JSON object of metrics" in summary["error"]


# ---- template: python_function, evaluator: script ----------------------------------------------


FUNCTION_TASK = {
    "schema_version": 2,
    "id": "weights_fn",
    "title": "Weight by function",
    "problem": {"description_file": "problem.md", "initial_solution": "solution.py", "editable": ["solution.py"]},
    "executor": {
        "template": "python_function",
        "inputs": {"train": "data/train.csv"},
        "budget": {"timeout_sec": 30, "retries": 0},
        "seed": 7,
        "function": {"entry_point": "predict", "arguments": ["train"], "returns": "predictions"},
    },
    "evaluator": {
        "kind": "script",
        "script": "evaluate.py",
        "config": {"tolerance": 0.1},
        "version": "test-split",
    },
    "metrics": [
        {"name": "rmse", "label": "RMSE", "unit": "", "direction": "min", "primary": True},
        {"name": "within", "label": "within tolerance", "unit": "", "direction": "max"},
    ],
    "search": SEARCH,
}

FUNCTION_FILES = {
    "problem.md": "# Weights\n\nReturn predictions for the rows of the given csv.\n",
    "solution.py": "def predict(train_path):\n    return [0.0] * 50\n",
    "evaluate.py": """\
import sys
from pathlib import Path

import numpy as np

from era_runner.engine import runtime

args = runtime.parse_evaluator_flags()
config = runtime.evaluator_config()
targets = np.array([float(line.split(",")[1]) for line in Path(args.inputs["train"]).read_text().splitlines()[1:]])
predictions = np.load(args.out / "predictions.npy").reshape(-1)
if predictions.shape != targets.shape:
    sys.exit(f"prediction length {predictions.shape[0]} != {targets.shape[0]}")
rmse = float(np.sqrt(np.mean((predictions - targets) ** 2)))
runtime.write_metrics({"rmse": rmse, "within": 1.0 if rmse < config["tolerance"] else 0.0})
""",
}


def _function_task(root: Path) -> Path:
    _data(root)
    return _write(root, FUNCTION_TASK, FUNCTION_FILES)


def test_a_function_task_passes_inputs_by_name_and_a_script_evaluator_scores_with_its_config(tmp_path: Path) -> None:
    task_dir = _function_task(tmp_path / "task")
    better = "import csv\n\n\ndef predict(train_path):\n    rows = list(csv.DictReader(open(train_path, encoding='utf-8')))\n    return [2.5 * float(r['x']) for r in rows]\n"  # noqa: E501
    summary, events = _run(task_dir, [better], iterations=1)
    assert summary["rows"][0]["state"] == "completed"
    scored = _metrics(events)
    assert scored["C00"] == {"rmse": pytest.approx(1.4, abs=0.1), "within": 0.0}
    assert scored["C01"]["rmse"] < 1e-9 and scored["C01"]["within"] == 1.0
    run_dir = task_dir.parent / "runs" / "20261130-120000-weights-0001" / "candidates" / "C01"
    detail = json.loads((run_dir / "detail.json").read_text(encoding="utf-8"))
    assert detail["data_version"] == "test-split"
    log = (run_dir / "evaluate.log").read_text(encoding="utf-8")
    assert '"within": 1.0' in log
    # The evaluator ran in the candidate's folder with its config file written next to the results.
    assert json.loads((run_dir / "out" / "era_evaluator_config.json").read_text(encoding="utf-8")) == {"tolerance": 0.1}
    assert (run_dir / "out" / "predictions.npy").is_file()


def test_a_function_may_return_its_metrics_and_a_bad_shape_is_a_failed_candidate(tmp_path: Path) -> None:
    spec = {
        **FUNCTION_TASK,
        "executor": {
            **FUNCTION_TASK["executor"],
            "function": {"entry_point": "run", "arguments": [], "returns": "metrics"},
        },
        "evaluator": {"kind": "metrics_json"},
    }
    task_dir = _write(
        tmp_path / "task",
        spec,
        {**FUNCTION_FILES, "solution.py": "def run():\n    return {'rmse': 1.0, 'within': 0.0}\n"},
    )
    _data(task_dir)
    summary, events = _run(task_dir, ["def run():\n    return {'rmse': 0.5, 'within': 1.0}\n"], iterations=1)
    assert _metrics(events)["C01"] == {"rmse": 0.5, "within": 1.0}
    missing = _write(
        tmp_path / "missing",
        spec,
        {**FUNCTION_FILES, "solution.py": "def run():\n    return {'rmse': 1.0, 'within': 0.0}\n"},
    )
    _data(missing)
    summary, _ = _run(missing, ["def run():\n    return {'other': 0.5}\n"], iterations=1)
    failure = summary["rows"][0]["failure"]
    assert failure["stage"] == "evaluate"
    assert "no value for the metric(s) ['rmse', 'within']" in failure["reason"]


# ---- template: trainer ------------------------------------------------------------------------


TRAINER_TASK = {
    "schema_version": 2,
    "id": "tiny_trainer",
    "title": "Tiny trainer",
    "problem": {"description_file": "problem.md", "initial_solution": "model.py", "editable": ["model.py"]},
    "executor": {
        "template": "trainer",
        "inputs": {"train": "data/train.csv"},
        "budget": {"timeout_sec": 30, "retries": 0},
        "seed": 1,
        "trainer": {"launcher": "launch.py", "class_name": "Model", "epochs": 3},
    },
    "evaluator": {"kind": "metrics_json"},
    "metrics": [{"name": "loss", "label": "final loss", "unit": "", "direction": "min", "primary": True}],
    "search": SEARCH,
}

TRAINER_FILES = {
    "problem.md": "# Trainer\n\nDefine `class Model` with `fit(report)` and `weight`.\n",
    "model.py": "class Model:\n    weight = 1.0\n\n    def fit(self, report):\n        for epoch in range(1, 4):\n            report(epoch, abs(2.5 - self.weight))\n",  # noqa: E501
    "launch.py": '''\
"""The fixed launcher of the task: drives whatever class the candidate defines."""

from era_runner.engine import runtime


def main() -> None:
    args = runtime.parse_flags()
    assert args.epochs == 3 and args.inputs["train"].name == "train.csv"
    model = args.load_class()()
    state = {"epoch": 0}

    def report(epoch, loss):
        state.update(epoch=epoch, loss=loss)
        runtime.report_progress(epoch=epoch, epochs=args.epochs, loss=loss)

    model.fit(report)
    args.work.mkdir(parents=True, exist_ok=True)
    (args.work / "state.json").write_text(f'{{"epoch": {state["epoch"]}}}', encoding="utf-8")
    runtime.write_metrics({"loss": state["loss"]})


if __name__ == "__main__":
    main()
''',
}


def test_a_trainer_task_drives_the_candidate_class_and_reports_every_epoch(tmp_path: Path) -> None:
    task_dir = _write(tmp_path / "task", TRAINER_TASK, TRAINER_FILES)
    _data(task_dir)
    summary, events = _run(
        task_dir,
        [
            "class Model:\n    weight = 2.0\n\n    def fit(self, report):\n        for epoch in range(1, 4):\n            report(epoch, abs(2.5 - self.weight))\n"  # noqa: E501
        ],
        iterations=1,
    )
    child = summary["rows"][0]
    assert _metrics(events) == {"C00": {"loss": 1.5}, "C01": {"loss": 0.5}}
    progress = [e.data for e in _typed(events, "attempt.progress") if e.data.candidate_id == "C01"]
    assert [(p.epoch, p.epochs, p.metrics["loss"]) for p in progress] == [(1, 3, 0.5), (2, 3, 0.5), (3, 3, 0.5)]
    assert child["epoch"] == 3 and child["epochs"] == 3
    # A reply without the class is rejected before it runs; the contract names it.
    summary, events = _run(task_dir, ["weight = 2.0\n"], iterations=1)
    assert (
        _typed(events, "candidate.failed")
        and "does not define `Model`" in _typed(events, "candidate.failed")[0].data.reason
    )


# ---- template: notebook -----------------------------------------------------------------------


def test_a_notebook_task_runs_with_its_tagged_cell_replaced(tmp_path: Path) -> None:
    pytest.importorskip("nbclient")
    pytest.importorskip("ipykernel")
    notebook = {
        "cells": [
            {"cell_type": "code", "metadata": {}, "source": ["weight = 1.0\n"], "outputs": [], "execution_count": None},
            {
                "cell_type": "code",
                "metadata": {"tags": ["era_candidate"]},
                "source": ["import os\n", "os.environ['ERA_NOTEBOOK_SEEN'] = '1'\n"],
                "outputs": [],
                "execution_count": None,
            },
        ],
        "metadata": {
            "kernelspec": {"name": "python3", "display_name": "Python 3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    spec = {
        "schema_version": 2,
        "id": "nb",
        "title": "Notebook",
        "problem": {"description_file": "problem.md", "initial_solution": "cell.py", "editable": ["cell.py"]},
        "executor": {
            "template": "notebook",
            "inputs": {"train": "data/train.csv"},
            "budget": {"timeout_sec": 60, "retries": 0},
            "notebook": {"file": "exp.ipynb", "cell_tag": "era_candidate"},
        },
        "evaluator": {"kind": "metrics_json"},
        "metrics": RMSE_METRICS,
        "search": SEARCH,
    }
    cell = (
        "import json, os\nrows = open(os.environ['ERA_INPUT_TRAIN']).read().splitlines()[1:]\n"
        "targets = [float(r.split(',')[1]) for r in rows]\n"
        "rmse = (sum((w - t) ** 2 for w, t in zip([1.0] * len(targets), targets)) / len(targets)) ** 0.5\n"
        "open(os.path.join(os.environ['ERA_OUT'], 'metrics.json'), 'w').write(json.dumps({'rmse': rmse}))\n"
    )
    task_dir = _write(
        tmp_path / "task", spec, {"problem.md": "# NB\n", "cell.py": cell, "exp.ipynb": json.dumps(notebook)}
    )
    _data(task_dir)
    summary, events = _run(
        task_dir, [cell.replace("[1.0] * len(targets)", "[2.5 * float(r.split(',')[0]) for r in rows]")], iterations=1
    )
    baseline, child = summary["baseline"], summary["rows"][0]
    assert baseline["state"] == "completed" and child["value"] < baseline["value"]
    run_dir = task_dir.parent / "runs" / "20261130-120000-weights-0001" / "candidates" / "C01"
    executed = json.loads((run_dir / "out" / "executed.ipynb").read_text(encoding="utf-8"))
    assert executed["cells"][1]["source"] == (run_dir / "cell.py").read_text(encoding="utf-8").splitlines(keepends=True)
    assert len(_typed(events, "attempt.progress")) == 4, "one progress line per code cell, baseline and child"


def test_a_notebook_without_exactly_one_tagged_cell_fails_with_a_reason(tmp_path: Path) -> None:
    pytest.importorskip("nbclient")
    notebook = {
        "cells": [
            {
                "cell_type": "code",
                "metadata": {"tags": ["other"]},
                "source": ["x = 1\n"],
                "outputs": [],
                "execution_count": None,
            }
        ],
        "metadata": {},
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    spec = {
        "schema_version": 2,
        "id": "nb",
        "title": "Notebook",
        "problem": {"description_file": "problem.md", "initial_solution": "cell.py", "editable": ["cell.py"]},
        "executor": {"template": "notebook", "notebook": {"file": "exp.ipynb"}},
        "evaluator": {"kind": "metrics_json"},
        "metrics": RMSE_METRICS,
        "search": SEARCH,
    }
    task_dir = _write(
        tmp_path / "task", spec, {"problem.md": "# NB\n", "cell.py": "x = 1\n", "exp.ipynb": json.dumps(notebook)}
    )
    summary, _ = _run(task_dir, [], baseline_only=True)
    assert summary["state"] == "failed" and "0 code cells tagged 'era_candidate'" in summary["error"]


# ---- prepare ----------------------------------------------------------------------------------


def test_prepare_runs_once_into_the_data_folder_and_again_when_a_task_file_changes(tmp_path: Path) -> None:
    task_dir = _script_task(
        tmp_path / "task",
        evaluator={"kind": "metrics_json"},
        extra_executor={"prepare": "{python} {task}/count.py --out {data}"},
    )
    (task_dir / "count.py").write_text(
        "import sys\nfrom pathlib import Path\nout = Path(sys.argv[sys.argv.index('--out') + 1])\n"
        "n = int((out / 'count.txt').read_text()) if (out / 'count.txt').exists() else 0\n(out / 'count.txt').write_text(str(n + 1))\n",  # noqa: E501
        encoding="utf-8",
    )
    task = load_task(task_dir / "task.yaml")
    runs = tmp_path / "runs"
    data = runs / "_data" / "weights"
    templates.prepare(task, runs)
    templates.prepare(task, runs)
    assert (data / "count.txt").read_text() == "1"
    (task_dir / "infer.py").write_text(
        (task_dir / "infer.py").read_text(encoding="utf-8") + "\n# edited\n", encoding="utf-8"
    )
    templates.prepare(task, runs)
    assert (data / "count.txt").read_text() == "2"
    broken = _script_task(
        tmp_path / "broken",
        evaluator={"kind": "metrics_json"},
        extra_executor={"prepare": "{python} -c \"import sys; sys.exit('no data')\""},
    )
    with pytest.raises(TaskNotReady, match="prepare failed"):
        templates.prepare(load_task(broken / "task.yaml"), tmp_path / "runs2")
    assert not (tmp_path / "runs2" / "_data" / "weights" / ".era-prepare.lock").exists(), (
        "a failed prepare releases its lock"
    )


# ---- the real task: v2 gives the v1 numbers ---------------------------------------------------


def test_the_v2_split_is_byte_identical_to_the_v1_adapters_split(repo_root: Path, tmp_path: Path) -> None:
    source = repo_root / "tasks" / "cpu_regression" / "data" / "train.csv"
    if not source.is_file():
        pytest.skip("the cpu_regression data is not in this checkout (tasks/cpu_regression/fetch_data.py)")
    from era_runner.engine.adapters.cpu import prepare_split

    task = load_task(repo_root / "tasks" / "cpu_regression" / "task.yaml")
    assert task.spec.v2 is not None and task.spec.blockers(task.dir) == []
    templates.prepare(task, tmp_path / "v2")
    prepare_split(task.dir, tmp_path / "v1", data_file="data/train.csv", target_column="MedHouseVal")
    prepared = tmp_path / "v2" / "_data" / "cpu_regression"
    for name in ("local_train.csv", "local_test.csv", "targets.npy"):
        v2 = hashlib.sha256((prepared / name).read_bytes()).hexdigest()
        v1 = hashlib.sha256((tmp_path / "v1" / name).read_bytes()).hexdigest()
        assert v2 == v1, name


def test_the_real_cpu_regression_task_keeps_its_v1_results(repo_root: Path, tmp_path: Path) -> None:
    if not (repo_root / "tasks" / "cpu_regression" / "data" / "train.csv").is_file():
        pytest.skip("the cpu_regression data is not in this checkout")
    programs = [
        (repo_root / "examples" / "scripted" / "01_ridge.py").read_text(encoding="utf-8"),
        (repo_root / "examples" / "scripted" / "02_random_forest.py").read_text(encoding="utf-8"),
    ]
    events: list = []
    summary = execute_run(
        load_task(repo_root / "tasks" / "cpu_regression" / "task.yaml"),
        runs_dir=tmp_path / "runs",
        generator=ScriptedGenerator(programs),
        options=RunOptions(run_id="20261201-120000-cpu_regression-v2a1", iterations=2),
        on_event=events.append,
    )
    assert summary["state"] == "completed" and summary["error"] is None
    # The values every v1 run of this task produced (the same split, the same seeds, the same
    # wrapper); the last digit can differ between machines, so the check is relative.
    assert summary["baseline"]["value"] == pytest.approx(0.7339448894714726, rel=1e-12)
    assert [row["value"] for row in summary["rows"]] == pytest.approx(
        [0.7339421443369849, 0.6254858556521674], rel=1e-12
    )
    assert summary["best"]["candidate_id"] == "C02"
    # And exactly what the v1 evaluator computes on the same predictions, on this machine.
    from era_runner.engine.adapters.cpu import RMSEEvaluator

    targets = tmp_path / "runs" / "_data" / "cpu_regression" / "targets.npy"
    for candidate, value in [
        ("C00", summary["baseline"]["value"]),
        *[(r["candidate_id"], r["value"]) for r in summary["rows"]],
    ]:
        predictions = (
            tmp_path
            / "runs"
            / "20261201-120000-cpu_regression-v2a1"
            / "candidates"
            / candidate
            / "out"
            / "predictions.npy"
        )
        v1 = RMSEEvaluator(targets)
        scored = v1.evaluate(
            None,
            None,
            None,
            type("S", (), {"version": "v1"})(),
            [type("M", (), {"name": "rmse"})()],
            predictions.parent,
        )
        assert scored.metrics["rmse"] == value, candidate
    scored = _typed(events, "candidate.evaluated")
    assert [e.data.primary_metric for e in scored] == ["rmse", "rmse"]
    detail = json.loads(
        (tmp_path / "runs" / "20261201-120000-cpu_regression-v2a1" / "candidates" / "C02" / "detail.json").read_text(
            encoding="utf-8"
        )
    )
    assert detail["data_version"] == "playground-s3e1-local-split-80-20"
    assert (
        any(a["path"] == "candidates/C02/evaluate.log" for a in detail["artifacts"]) is False
    )  # only run.log is listed
    assert any(a["path"] == "candidates/C02/run.log" for a in detail["artifacts"])


# ---- runtime helpers --------------------------------------------------------------------------


def test_progress_reporting_leaves_out_what_cannot_be_plotted(capsys) -> None:
    # None (nothing logged yet) and NaN (an empty class in a batch) are dropped; NaN is not JSON.
    runtime.report_progress(epoch=1, epochs=3, loss=None, ratio=float("nan"), rate=2, step=None)
    printed = capsys.readouterr().out.strip()
    assert printed == 'ERA_PROGRESS {"epoch": 1, "epochs": 3, "rate": 2.0}'
    assert templates.progress_of(printed).metrics == {"rate": 2.0}


def test_the_runtime_helpers_parse_the_engine_flags() -> None:
    args = runtime.parse_flags(
        [
            "--candidate-file",
            "c/solution.py",
            "--class-name",
            "Model",
            "--out",
            "o",
            "--work",
            "w",
            "--data",
            "d",
            "--epochs",
            "5",
            "--input",
            "train=t.csv",
            "--mine",
            "x",
        ]
    )
    assert (args.class_name, args.epochs, args.inputs["train"], args.rest) == (
        "Model",
        5,
        Path("t.csv"),
        ["--mine", "x"],
    )
    evaluated = runtime.parse_evaluator_flags(["--candidate=c", "--out", "o", "--work", "w", "--input", "a=1"])
    assert evaluated.candidate == Path("c") and evaluated.inputs == {"a": Path("1")}
    assert runtime.flatten_metrics({"a": 1, "b": {"c": 2.5}}) == {"a": 1.0, "b.c": 2.5}
    with pytest.raises(ValueError, match="not a number"):
        runtime.flatten_metrics({"a": "1"})

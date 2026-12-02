"""Task protocol: the declarative half of a task (``task.yaml``).

Two schema versions load:

* **v1** (the original protocol): the task names a Python *adapter* for running
  (``executor.runner``) and for scoring (``evaluator.evaluator``). Kept so that runs and
  installs made before v2 keep working; new tasks use v2.
* **v2**: the task picks an execution *template* (``executor.template``:
  ``python_function``, ``script``, ``trainer`` or ``notebook``) and an evaluator *kind*
  (``evaluator.kind``: ``metrics_json``, ``stdout_json`` or ``script``). No adapter code is
  written for the engine; everything a task needs is a file in its folder.

A candidate is always a single file: it replaces ``problem.editable[0]`` in the run
workspace. What the file must contain depends on the template (see ``TaskSpecV2.contract``).

Paths in a v2 task may name *inputs*; commands and paths may contain ``{placeholders}``:
``{task}`` (the task folder, read-only), ``{data}`` (the task's prepared data folder),
``{candidate}`` (the candidate's work folder), ``{out}`` (``{candidate}/out``, what an
evaluation reads), ``{work}`` (``{candidate}/work``, scratch), ``{python}`` (the
interpreter) and every input by name.
"""

from __future__ import annotations

import math
import re
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Annotated, Any, Literal, NamedTuple

import yaml
from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    JsonValue,
    RootModel,
    field_validator,
    model_validator,
)

Direction = Literal["max", "min"]
GuardOp = Literal["<=", ">=", "<", ">", "=="]
TemplateName = Literal["python_function", "script", "trainer", "notebook"]
EvaluatorKind = Literal["metrics_json", "stdout_json", "script"]

ID_PATTERN = r"^[a-z0-9][a-z0-9_-]*$"
METRIC_NAME_PATTERN = r"^[a-z][a-z0-9_]*$"
IDENTIFIER_PATTERN = r"^[A-Za-z_][A-Za-z0-9_]*$"
INPUT_NAME_PATTERN = r"^[A-Za-z][A-Za-z0-9_]*$"
# Input names that would collide with the placeholders every task has.
RESERVED_INPUT_NAMES = frozenset({"task", "data", "candidate", "candidate_file", "out", "work", "python"})


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MetricSpec(_Strict):
    """One metric an evaluator reports."""

    name: str = Field(pattern=METRIC_NAME_PATTERN)
    label: str
    unit: str = ""
    direction: Direction
    primary: bool = False


class GuardSpec(_Strict):
    """A guard line (保护线) on a metric.

    ``locked`` marks a threshold the team has committed to. A task with any
    unlocked guard cannot start a run (see ``TaskSpec.blockers``).
    """

    metric: str = Field(pattern=METRIC_NAME_PATTERN)
    op: GuardOp
    value: float = Field(allow_inf_nan=False)
    label: str = ""
    locked: bool = False


class Budget(_Strict):
    """What one candidate execution may consume."""

    timeout_sec: float | None = Field(default=None, gt=0)
    max_epochs: int | None = Field(default=None, ge=1)
    iters_per_epoch: int | None = Field(default=None, ge=1)
    retries: int = Field(default=0, ge=0)
    extra: dict[str, JsonValue] = Field(default_factory=dict)


class SearchSpec(_Strict):
    """Search budget and the finite sentinels of D2 (both in search-score space).

    FUTS maximizes the search score. ``failure_score`` is assigned when a candidate
    fails to execute or evaluate; ``violation_score`` when it violates a guard line.
    Both must stay finite so the event log is valid JSON.
    """

    num_iterations: int = Field(ge=1)
    c_puct: float = Field(default=1.0, gt=0, allow_inf_nan=False)
    failure_score: float = Field(default=-1e18, allow_inf_nan=False)
    violation_score: float = Field(default=-1e9, allow_inf_nan=False)
    dedupe_by_program_hash: bool = True


def _check_metrics(metrics: list[MetricSpec], guards: list[GuardSpec], baseline: dict[str, float] | None) -> None:
    names = [m.name for m in metrics]
    if len(set(names)) != len(names):
        raise ValueError("metric names must be unique")
    if sum(m.primary for m in metrics) != 1:
        raise ValueError("exactly one metric must be primary")
    unknown_guards = [g.metric for g in guards if g.metric not in names]
    if unknown_guards:
        raise ValueError(f"guards reference unknown metrics: {unknown_guards}")
    if baseline is not None:
        unknown_baseline = [k for k in baseline if k not in names]
        if unknown_baseline:
            raise ValueError(f"baseline references unknown metrics: {unknown_baseline}")


def _check_sentinels(failure: float, violation: float) -> None:
    if failure > violation:
        raise ValueError("failure_score must not be above violation_score")


def _finite_baseline(value: dict[str, float] | None) -> dict[str, float] | None:
    if value is not None:
        bad = [k for k, v in value.items() if not math.isfinite(v)]
        if bad:
            raise ValueError(f"baseline values must be finite: {bad}")
    return value


# ---- version 1: named adapters -----------------------------------------------------------------


class ExecutorSpec(_Strict):
    """v1: how a candidate program is run, by adapter id."""

    runner: str = Field(pattern=ID_PATTERN)
    env: dict[str, str] = Field(default_factory=dict)
    budget: Budget = Field(default_factory=Budget)
    seed: int | None = Field(default=None, ge=0)


class EvaluatorSpec(_Strict):
    """v1: how a finished candidate is scored, by adapter id."""

    evaluator: str = Field(pattern=ID_PATTERN)
    script: str | None = None
    version: str = ""
    config: dict[str, JsonValue] = Field(default_factory=dict)


class ProblemSpec(_Strict):
    """v1: what the generator is shown and what a candidate may replace."""

    description_file: str
    initial_solution: str
    editable: list[str] = Field(min_length=1, max_length=1)
    entry_point: str
    research_materials: list[str] = Field(default_factory=list)


class TaskSpecV1(_Strict):
    """A v1 ``task.yaml``: the task names its adapters."""

    schema_version: Literal[1] = 1
    id: str = Field(pattern=ID_PATTERN)
    title: str
    summary: str = ""
    problem: ProblemSpec
    executor: ExecutorSpec
    evaluator: EvaluatorSpec
    metrics: list[MetricSpec] = Field(min_length=1)
    guards: list[GuardSpec] = Field(default_factory=list)
    baseline: dict[str, float] | None = None
    search: SearchSpec

    _baseline = field_validator("baseline")(_finite_baseline)

    @model_validator(mode="after")
    def _consistent(self) -> TaskSpecV1:
        _check_metrics(self.metrics, self.guards, self.baseline)
        _check_sentinels(self.search.failure_score, self.search.violation_score)
        return self

    @property
    def primary_metric(self) -> MetricSpec:
        return next(m for m in self.metrics if m.primary)

    @property
    def editable(self) -> str:
        return self.problem.editable[0]

    @property
    def entry_point(self) -> str:
        return self.problem.entry_point

    @property
    def archived(self) -> bool:
        return False

    def referenced_files(self) -> list[str]:
        """Every task-relative file path the spec names.

        ``problem.editable`` is not included: it names the file a candidate
        replaces inside the run workspace, not a file shipped with the task.
        An evaluator ``config.data_file`` (a string) is a task file too.
        """
        problem = self.problem
        files = [problem.description_file, problem.initial_solution, *problem.research_materials]
        if self.evaluator.script:
            files.append(self.evaluator.script)
        data_file = self.evaluator.config.get("data_file")
        if isinstance(data_file, str) and data_file:
            files.append(data_file)
        return files

    def blockers(self, task_dir: Path) -> list[str]:
        """Reasons this task cannot start a run yet (empty list = ready)."""
        found: list[str] = []
        for rel in self.referenced_files():
            if not (task_dir / rel).is_file():
                found.append(f"missing file: {rel}")
        for guard in self.guards:
            if not guard.locked:
                found.append(f"unlocked guard: {guard.metric} {guard.op} {guard.value}")
        return found

    def contract(self) -> list[str]:
        """The program contract, as lines the generator is told (and ``_problem_text`` repeats)."""
        return [
            f"- The program is a single Python file named `{self.editable}`.",
            f"- It must define `{self.entry_point}` at the top level.",
        ]


# ---- version 2: templates ----------------------------------------------------------------------


def _input(value: Any) -> Any:
    """``name: path`` is shorthand for ``name: {path: path, source: task}``."""
    if isinstance(value, str):
        return {"path": value}
    return value


class InputSpec(_Strict):
    """A named file (or folder) a candidate works on.

    ``source`` says where ``path`` is looked up: in the task folder (``task``, the
    default), in the task's prepared data folder (``data``, produced by ``prepare``), or
    on the execution server as written (``server``: an absolute path; such a task is not
    portable between servers).
    """

    path: str = Field(min_length=1)
    source: Literal["task", "data", "server"] = "task"


class FunctionSpec(_Strict):
    """Template ``python_function``: the candidate defines one function.

    The function is called with the paths of ``arguments`` (input names, in order) and what
    it returns is saved under ``{out}``: an array (``predictions``) or a dict of numbers
    (``metrics``).
    """

    entry_point: str = Field(pattern=IDENTIFIER_PATTERN)
    arguments: list[str] = Field(default_factory=list)
    returns: Literal["predictions", "metrics", "none"] = "predictions"
    output: str = Field(default="predictions.npy", pattern=r"^[^/\\]+$")


class ScriptSpec(_Strict):
    """Template ``script``: the candidate is run by a command the task writes.

    The command is split into words (shell quoting rules, no shell) and every
    ``{placeholder}`` is replaced by a path. A ``{candidate}`` placeholder in the command
    names the candidate's work folder; ``{candidate_file}`` the candidate file itself.
    """

    command: str = Field(min_length=1)
    cwd: Literal["candidate", "task"] = "candidate"


class TrainerSpec(_Strict):
    """Template ``trainer``: the candidate defines a class; a fixed launcher trains it.

    The launcher (a task file, never written by the model) is run as
    ``{python} {launcher} --candidate-file ... --class-name ... [--epochs N] [--seed S]
    --out ... --work ... --data ... --input name=path ...`` (one ``--input`` per input of the
    task) and reports progress with ``ERA_PROGRESS`` lines (``era_runner.engine.runtime``
    helps with both).
    """

    launcher: str = Field(min_length=1)
    class_name: str = Field(pattern=IDENTIFIER_PATTERN)
    epochs: int | None = Field(default=None, ge=1)


class NotebookSpec(_Strict):
    """Template ``notebook``: the candidate is the source of one tagged cell of a notebook.

    The notebook with that cell replaced is executed cell by cell in the candidate's work folder
    (``era_runner.engine.notebook_exec``, one progress line per code cell; needs the
    ``notebook`` extra on the machine that runs it).
    """

    file: str = Field(min_length=1)
    cell_tag: str = Field(default="era_candidate", min_length=1)


class ExecutorSpecV2(_Strict):
    """v2: how a candidate is run, by template."""

    template: TemplateName
    inputs: dict[str, Annotated[InputSpec, BeforeValidator(_input)]] = Field(default_factory=dict)
    """A command run once per task (into ``{data}``) before the first run; re-run when it changes."""
    prepare: str | None = Field(default=None, min_length=1)
    env: dict[str, str] = Field(default_factory=dict)
    budget: Budget = Field(default_factory=Budget)
    seed: int | None = Field(default=None, ge=0)
    """The interpreter candidates run with; the service's own by default."""
    python: str | None = Field(default=None, min_length=1)
    function: FunctionSpec | None = None
    script: ScriptSpec | None = None
    trainer: TrainerSpec | None = None
    notebook: NotebookSpec | None = None

    @model_validator(mode="after")
    def _template_section(self) -> ExecutorSpecV2:
        sections = {
            "python_function": self.function,
            "script": self.script,
            "trainer": self.trainer,
            "notebook": self.notebook,
        }
        for name, section in sections.items():
            if name == self.template and section is None:
                raise ValueError(f"template {name!r} needs an executor.{_SECTION_FIELD[name]} section")
            if name != self.template and section is not None:
                raise ValueError(f"executor.{_SECTION_FIELD[name]} belongs to template {name!r}, not {self.template!r}")
        for argument in self.function.arguments if self.function else []:
            if argument not in self.inputs:
                raise ValueError(f"argument {argument!r} is not an input")
        clash = sorted(set(self.inputs) & RESERVED_INPUT_NAMES)
        if clash:
            raise ValueError(f"input names {clash} are reserved placeholders")
        bad_names = [name for name in self.inputs if not re.fullmatch(INPUT_NAME_PATTERN, name)]
        if bad_names:
            raise ValueError(f"input names must be identifiers: {bad_names}")
        return self

    def input_names(self) -> list[str]:
        return list(self.inputs)


_SECTION_FIELD = {"python_function": "function", "script": "script", "trainer": "trainer", "notebook": "notebook"}


class EvaluatorSpecV2(_Strict):
    """v2: how a finished candidate is scored, by kind.

    * ``metrics_json``: numbers are read from ``metrics_file`` (default ``{out}/metrics.json``).
    * ``stdout_json``: the last JSON object the candidate printed is the metrics.
    * ``script``: a task script is run and the last JSON object it prints is the metrics
      (or ``{out}/metrics.json`` when it prints none). ``command`` defaults to
      ``{python} {script} --candidate {candidate} --out {out} --work {work} --data {data}``
      plus ``--input name=path`` for every input. ``config`` reaches the script as the
      environment variable ``ERA_EVALUATOR_CONFIG`` (JSON) and the file
      ``{out}/era_evaluator_config.json``.
    """

    kind: EvaluatorKind
    script: str | None = Field(default=None, min_length=1)
    command: str | None = Field(default=None, min_length=1)
    metrics_file: str = Field(default="{out}/metrics.json", min_length=1)
    version: str = ""
    config: dict[str, JsonValue] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _kind_fields(self) -> EvaluatorSpecV2:
        if self.kind == "script" and self.script is None:
            raise ValueError("evaluator kind 'script' needs evaluator.script")
        if self.kind != "script" and (self.script is not None or self.command is not None):
            raise ValueError("evaluator.script and evaluator.command belong to kind 'script'")
        return self


class ProblemSpecV2(_Strict):
    """v2: what the generator is shown and which file a candidate replaces.

    What the candidate file must contain is the template's business (``function.entry_point``,
    ``trainer.class_name``, the notebook cell): there is no ``entry_point`` here.
    """

    description_file: str
    initial_solution: str
    editable: list[str] = Field(min_length=1, max_length=1)
    research_materials: list[str] = Field(default_factory=list)


class TaskSpecV2(_Strict):
    """A v2 ``task.yaml``: templates and evaluator kinds, no adapter code."""

    schema_version: Literal[2] = 2
    id: str = Field(pattern=ID_PATTERN)
    title: str
    summary: str = ""
    """An archived task stays readable (its runs, its files) but starts no new run."""
    archived: bool = False
    problem: ProblemSpecV2
    executor: ExecutorSpecV2
    evaluator: EvaluatorSpecV2
    metrics: list[MetricSpec] = Field(min_length=1)
    guards: list[GuardSpec] = Field(default_factory=list)
    baseline: dict[str, float] | None = None
    search: SearchSpec

    _baseline = field_validator("baseline")(_finite_baseline)

    @model_validator(mode="after")
    def _consistent(self) -> TaskSpecV2:
        _check_metrics(self.metrics, self.guards, self.baseline)
        _check_sentinels(self.search.failure_score, self.search.violation_score)
        return self

    @property
    def primary_metric(self) -> MetricSpec:
        return next(m for m in self.metrics if m.primary)

    @property
    def editable(self) -> str:
        return self.problem.editable[0]

    @property
    def entry_point(self) -> str:
        """The name the candidate must define, or '' when the template has none."""
        if self.executor.function is not None:
            return self.executor.function.entry_point
        if self.executor.trainer is not None:
            return self.executor.trainer.class_name
        return ""

    def referenced_files(self) -> list[str]:
        """Every task-relative file path the spec names.

        Inputs are not listed: a task input may be a whole folder (a dataset), and inputs from
        ``data`` or ``server`` cannot be checked here. ``blockers`` looks at them separately.
        """
        problem = self.problem
        files = [problem.description_file, problem.initial_solution, *problem.research_materials]
        if self.evaluator.script:
            files.append(self.evaluator.script)
        if self.executor.trainer is not None:
            files.append(self.executor.trainer.launcher)
        if self.executor.notebook is not None:
            files.append(self.executor.notebook.file)
        return files

    def blockers(self, task_dir: Path) -> list[str]:
        """Reasons this task cannot start a run yet (empty list = ready)."""
        found: list[str] = []
        if self.archived:
            found.append("archived task")
        for rel in self.referenced_files():
            if not (task_dir / rel).is_file():
                found.append(f"missing file: {rel}")
        for guard in self.guards:
            if not guard.locked:
                found.append(f"unlocked guard: {guard.metric} {guard.op} {guard.value}")
        for name, item in self.executor.inputs.items():
            if item.source == "task" and not (task_dir / item.path).exists():
                found.append(f"input {name}: missing {item.path}")
            # Absolute on the machine the path names, whichever platform this service runs on.
            if item.source == "server" and not (
                PurePosixPath(item.path).is_absolute() or PureWindowsPath(item.path).is_absolute()
            ):
                found.append(f"input {name}: a server path must be absolute")
        return found

    def contract(self) -> list[str]:
        """The program contract, as lines the generator is told (and ``_problem_text`` repeats)."""
        executor = self.executor
        one_file = f"- The program is ONE file named `{self.editable}`; always reply with the complete file."
        lines: list[str] = []
        if executor.function is not None:
            function = executor.function
            arguments = ", ".join(function.arguments)
            lines.append(one_file)
            lines.append(f"- It must define `{function.entry_point}({arguments})` at the top level.")
            what = {
                "predictions": (
                    f"It returns the predictions array (saved as `{function.output}`) for the given inputs."
                ),
                "metrics": "It returns a dict of numbers: the metrics of the run.",
                "none": "It returns nothing; results are the files it writes to the folder named `ERA_OUT`.",
            }[function.returns]
            lines.append(f"- {what}")
            lines.append("- Input arguments are paths; the evaluator never sees the program, only what it produces.")
        elif executor.script is not None:
            script = executor.script
            lines.append(one_file)
            where = "the candidate's work folder" if script.cwd == "candidate" else "the task folder (read-only)"
            lines.append(f"- It is run, with the working directory {where}, by this command: `{script.command}`")
            lines.append(
                "- Curly-brace names in the command are paths the engine fills in "
                "(the candidate folder, its `out` and `work` subfolders, the inputs)."
            )
        elif executor.trainer is not None:
            trainer = executor.trainer
            lines.append(one_file)
            lines.append(
                f"- It must define the class `{trainer.class_name}` at the top level; "
                f"the task's launcher `{trainer.launcher}` instantiates and drives it."
            )
            if trainer.epochs is not None:
                lines.append(f"- The launcher trains for {trainer.epochs} epochs; report progress once per epoch.")
        elif executor.notebook is not None:
            notebook = executor.notebook
            lines.append(
                f"- The program is the complete source of the notebook cell tagged "
                f"`{notebook.cell_tag}` in `{notebook.file}`; always reply with the complete cell."
            )
            lines.append(
                "- The other cells of the notebook are fixed; the notebook is executed top to bottom "
                "in the candidate's work folder."
            )
        return lines


# ---- the spec of a task, either version ---------------------------------------------------------


class TaskSpec(RootModel[Annotated[TaskSpecV2 | TaskSpecV1, Field(discriminator="schema_version")]]):
    """``task.yaml`` of either version. Version-specific fields are reached through ``v2``/``v1``."""

    @property
    def version(self) -> type[TaskSpecV2] | type[TaskSpecV1]:
        """The class of the loaded version (for ``isinstance``)."""
        return type(self.root)

    @property
    def v2(self) -> TaskSpecV2 | None:
        return self.root if isinstance(self.root, TaskSpecV2) else None

    @property
    def v1(self) -> TaskSpecV1 | None:
        return self.root if isinstance(self.root, TaskSpecV1) else None

    def __getattr__(self, name: str) -> Any:
        # Everything a task has in common (id, metrics, search, blockers, ...) lives on the version.
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self.root, name)


class LoadedTask(NamedTuple):
    spec: TaskSpec
    dir: Path


def load_task(path: str | Path) -> LoadedTask:
    """Read and validate a ``task.yaml``; relative paths resolve against its folder."""
    task_file = Path(path).resolve()
    data = yaml.safe_load(task_file.read_text(encoding="utf-8"))
    return LoadedTask(spec=TaskSpec.model_validate(data), dir=task_file.parent)

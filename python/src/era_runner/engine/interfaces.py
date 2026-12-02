"""Engine seams. M1 implements them; the decision behind each seam is in ``docs/decisions.md``.

Nothing here runs yet. The engine (M1) will call the vendored
``era_runner.vendor.era.futs.search`` with two callbacks built from these seams
and write an event per loop position (D1).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

from era_runner.protocol.events import ArtifactRef, GuardVerdict
from era_runner.protocol.task_spec import EvaluatorSpec, EvaluatorSpecV2, ExecutorSpec, ExecutorSpecV2, MetricSpec
from era_runner.vendor.era import futs as era_futs


@dataclass(frozen=True)
class GenerationContext:
    """What the generator may see besides the problem text (D10)."""

    parent_hypothesis: str | None = None
    parent_changes: list[str] = field(default_factory=list)
    parent_metrics: dict[str, float] = field(default_factory=dict)
    parent_guards: list[GuardVerdict] = field(default_factory=list)
    last_error_log: str | None = None
    research_materials: list[str] = field(default_factory=list)
    # The program contract the reply must honor.
    editable: str = ""
    entry_point: str = ""
    primary_metric: str = ""
    direction: str = "max"


@dataclass(frozen=True)
class CandidateDraft:
    """One generator reply, parsed."""

    program: str
    hypothesis: str
    changes: list[str]
    model: str
    usage: dict[str, int] = field(default_factory=dict)


@dataclass(frozen=True)
class ExecutionResult:
    """Outcome of one execution attempt. ``exit_code`` is None when the process never finished normally."""

    exit_code: int | None
    duration_sec: float
    artifacts: list[ArtifactRef] = field(default_factory=list)
    log_tail: str = ""
    """Why the attempt did not finish normally (timeout, spawn failure); None otherwise."""
    error: str | None = None


@dataclass(frozen=True)
class EvaluationResult:
    """Raw metrics only; guard lines and the score mapping of D2 are applied by the engine."""

    metrics: dict[str, float]
    data_version: str = ""
    artifacts: list[ArtifactRef] = field(default_factory=list)


class Generator(Protocol):
    """D10: returns one child program for a parent."""

    def draw(
        self,
        problem: era_futs.Problem,
        parent: era_futs.Solution,
        parent_score: float,
        context: GenerationContext,
    ) -> CandidateDraft: ...


@dataclass(frozen=True)
class Progress:
    """Generic progress of one execution attempt, as a runner observes it (epoch, samples, steps...).

    A runner does not know which candidate or attempt it serves: the engine adds that identity
    when it turns a ``Progress`` into an ``attempt.progress`` event.
    """

    epoch: int | None = None
    epochs: int | None = None
    completed: float | None = None
    total: float | None = None
    metrics: dict[str, float] = field(default_factory=dict)
    message: str = ""


class Runner(Protocol):
    """D11: executes one candidate in isolation (untrusted code: rule 12) and reports progress."""

    def run(
        self,
        problem: era_futs.Problem,
        solution: era_futs.Solution,
        spec: ExecutorSpec | ExecutorSpecV2,
        workdir: Path,
        progress: Callable[[Progress], None],
    ) -> ExecutionResult: ...


class Evaluator(Protocol):
    """D2: computes the raw metrics of a finished candidate."""

    def evaluate(
        self,
        problem: era_futs.Problem,
        solution: era_futs.Solution,
        execution: ExecutionResult,
        spec: EvaluatorSpec | EvaluatorSpecV2,
        metrics: list[MetricSpec],
        workdir: Path,
    ) -> EvaluationResult: ...

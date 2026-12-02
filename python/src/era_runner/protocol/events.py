"""Event protocol: the append-only ``events.jsonl`` vocabulary.

``events.jsonl`` is the single source of truth of a run (design rule 10). Every
line is one event, ``seq`` increases by one per line, readers rebuild state by
folding events in order and resume after a refresh with ``since=<seq>``.

All numbers must be finite: ``-inf`` and ``NaN`` are not valid JSON (design rule 11).
"""

from __future__ import annotations

import json
import math
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, JsonValue, TypeAdapter

from era_runner.protocol.task_spec import GuardOp

RunState = Literal["queued", "running", "completed", "failed", "stopped"]
CandidateState = Literal["queued", "generating", "executing", "evaluating", "completed", "failed", "stopped"]
FailureStage = Literal["generate", "execute", "evaluate"]
AttemptStage = Literal["execute", "evaluate"]
ArtifactKind = Literal["program", "diff", "log", "config", "checkpoint", "eval", "other"]


def _finite(value: float) -> float:
    if not math.isfinite(value):
        raise ValueError("value must be finite (-inf and NaN are not valid JSON)")
    return value


FiniteFloat = Annotated[float, AfterValidator(_finite)]


class _Data(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ArtifactRef(_Data):
    """A file under the run directory."""

    kind: ArtifactKind
    path: str
    label: str = ""
    size_bytes: int | None = Field(default=None, ge=0)


class GuardVerdict(_Data):
    """One guard line applied to one candidate (D2)."""

    metric: str
    op: GuardOp
    value: FiniteFloat
    actual: FiniteFloat
    passed: bool
    reason: str = ""


class PuctEntry(_Data):
    """Selection terms of one node at the moment a parent is chosen (D1)."""

    candidate_id: str
    rank_score: FiniteFloat
    num_visits: int = Field(ge=0)
    puct: FiniteFloat


class RunCreatedData(_Data):
    task_id: str
    # 0 for a baseline-only run (a task validation): the baseline is evaluated, nothing is searched.
    num_iterations: int = Field(ge=0)
    c_puct: FiniteFloat
    era_commit: str
    generator: str
    config_hash: str


class ScoredData(_Data):
    """Shared by ``baseline.evaluated`` and ``candidate.evaluated``."""

    candidate_id: str
    iteration: int = Field(ge=0)
    metrics: dict[str, FiniteFloat]
    primary_metric: str
    primary_value: FiniteFloat
    search_score: FiniteFloat
    guards: list[GuardVerdict] = Field(default_factory=list)
    cached: bool = False
    duration_sec: FiniteFloat | None = Field(default=None, ge=0)
    artifacts: list[ArtifactRef] = Field(default_factory=list)


class IterationStartedData(_Data):
    iteration: int = Field(ge=1)
    parent_id: str
    num_nodes: int = Field(ge=1)
    puct: list[PuctEntry] = Field(default_factory=list)


class CandidateGeneratedData(_Data):
    candidate_id: str
    iteration: int = Field(ge=1)
    parent_id: str
    hypothesis: str
    changes: list[str] = Field(default_factory=list)
    program_hash: str
    model: str
    usage: dict[str, int] = Field(default_factory=dict)
    attempt: int = Field(default=1, ge=1)
    raw_response_path: str | None = None


class AttemptStartedData(_Data):
    candidate_id: str
    attempt_id: str
    stage: AttemptStage


class AttemptProgressData(_Data):
    """Generic progress of one attempt (epoch, samples, steps...)."""

    candidate_id: str
    attempt_id: str
    epoch: int | None = Field(default=None, ge=1)
    epochs: int | None = Field(default=None, ge=1)
    completed: FiniteFloat | None = Field(default=None, ge=0)
    total: FiniteFloat | None = Field(default=None, ge=0)
    metrics: dict[str, FiniteFloat] = Field(default_factory=dict)
    message: str = ""


class AttemptFinishedData(_Data):
    candidate_id: str
    attempt_id: str
    stage: AttemptStage
    exit_code: int | None = None
    duration_sec: FiniteFloat = Field(ge=0)


class CandidateFailedData(_Data):
    candidate_id: str
    iteration: int = Field(ge=1)
    attempt_id: str | None = None
    stage: FailureStage
    reason: str
    log_path: str | None = None
    # The candidate this one was meant to improve (None when it was never generated from a known parent).
    parent_id: str | None = None


class IterationCompletedData(_Data):
    iteration: int = Field(ge=1)
    candidate_id: str
    best_id: str
    best_value: FiniteFloat


class RunCompletedData(_Data):
    best_id: str
    best_value: FiniteFloat
    iterations_completed: int = Field(ge=0)


class RunStoppedData(_Data):
    reason: str
    by: Literal["user", "system"]


class RunErrorData(_Data):
    message: str
    fatal: bool = False


class _Event(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    seq: int = Field(ge=1)
    time: datetime = Field(description="UTC, ISO 8601")
    run_id: str


class RunCreated(_Event):
    type: Literal["run.created"] = "run.created"
    data: RunCreatedData


class BaselineEvaluated(_Event):
    type: Literal["baseline.evaluated"] = "baseline.evaluated"
    data: ScoredData


class IterationStarted(_Event):
    type: Literal["iteration.started"] = "iteration.started"
    data: IterationStartedData


class CandidateGenerated(_Event):
    type: Literal["candidate.generated"] = "candidate.generated"
    data: CandidateGeneratedData


class AttemptStarted(_Event):
    type: Literal["attempt.started"] = "attempt.started"
    data: AttemptStartedData


class AttemptProgress(_Event):
    type: Literal["attempt.progress"] = "attempt.progress"
    data: AttemptProgressData


class AttemptFinished(_Event):
    type: Literal["attempt.finished"] = "attempt.finished"
    data: AttemptFinishedData


class CandidateEvaluated(_Event):
    type: Literal["candidate.evaluated"] = "candidate.evaluated"
    data: ScoredData


class CandidateFailed(_Event):
    type: Literal["candidate.failed"] = "candidate.failed"
    data: CandidateFailedData


class IterationCompleted(_Event):
    type: Literal["iteration.completed"] = "iteration.completed"
    data: IterationCompletedData


class RunCompleted(_Event):
    type: Literal["run.completed"] = "run.completed"
    data: RunCompletedData


class RunStopped(_Event):
    type: Literal["run.stopped"] = "run.stopped"
    data: RunStoppedData


class RunError(_Event):
    type: Literal["run.error"] = "run.error"
    data: RunErrorData


_EVENT_CLASSES = (
    RunCreated,
    BaselineEvaluated,
    IterationStarted,
    CandidateGenerated,
    AttemptStarted,
    AttemptProgress,
    AttemptFinished,
    CandidateEvaluated,
    CandidateFailed,
    IterationCompleted,
    RunCompleted,
    RunStopped,
    RunError,
)

EVENT_TYPES: tuple[str, ...] = tuple(cls.model_fields["type"].default for cls in _EVENT_CLASSES)  # type: ignore[misc]

Event = Annotated[
    RunCreated
    | BaselineEvaluated
    | IterationStarted
    | CandidateGenerated
    | AttemptStarted
    | AttemptProgress
    | AttemptFinished
    | CandidateEvaluated
    | CandidateFailed
    | IterationCompleted
    | RunCompleted
    | RunStopped
    | RunError,
    Field(discriminator="type"),
]

_EVENT_ADAPTER: TypeAdapter = TypeAdapter(Event)


def event_class_for(type_: str) -> type[_Event]:
    """The event model of one ``type`` (the envelope every ``data`` payload is wrapped in)."""
    for cls in _EVENT_CLASSES:
        if cls.model_fields["type"].default == type_:
            return cls
    raise KeyError(f"unknown event type: {type_}")


def parse_event(payload: dict[str, JsonValue] | str) -> Event:
    """Validate one event from a parsed JSON object or a raw ``events.jsonl`` line."""
    if isinstance(payload, str):
        payload = json.loads(payload)
    return _EVENT_ADAPTER.validate_python(payload)

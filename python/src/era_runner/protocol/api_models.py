"""Request and response bodies of the HTTP service.

Mirrors ``plugin/src/wire.ts``; the contract document is ``docs/protocol.md``.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue, field_validator, model_validator

from era_runner.protocol.events import ArtifactRef, CandidateState, Event, GuardVerdict, RunState
from era_runner.protocol.task_spec import Direction

API_PREFIX = "/era/api"

ErrorCode = Literal[
    "bad-request",
    "not-found",
    "forbidden",
    "method-error",
    "too-large",
    "task-not-ready",
    "service-unavailable",
    "internal",
]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ErrorResponse(_Model):
    code: ErrorCode
    message: str


class GpuInfo(_Model):
    index: int = Field(ge=0)
    name: str
    memory_total_mb: int = Field(ge=0)
    memory_used_mb: int = Field(default=0, ge=0)
    utilization_pct: int = Field(default=0, ge=0)


class HealthResponse(_Model):
    service: Literal["era-runner"] = "era-runner"
    version: str
    era_commit: str
    python: str
    tasks_dir: str
    runs_dir: str
    generator: str = ""
    max_active_runs: int = Field(default=1, ge=1)
    tasks: int = Field(default=0, ge=0)
    gpus: list[GpuInfo] = Field(default_factory=list)
    active_runs: int = Field(default=0, ge=0)
    queued_runs: int = Field(default=0, ge=0)
    hostname: str = ""


class GuardLine(_Model):
    """A guard line as the task declares it."""

    metric: str
    op: str
    value: float
    label: str = ""
    locked: bool = True


class TaskImportRequest(_Model):
    """A task bundle: the task definition plus its small text files.

    Large data does not travel with the bundle; tasks reference it through path
    placeholders that each execution target resolves.
    """

    task_id: str
    files: dict[str, str]
    """The task definition as a JSON object: it is written as ``task.yaml`` (which then need not be in files)."""
    spec: dict[str, JsonValue] | None = None
    """True for a copy pushed from another target: it lands in the synced root, not the user root."""
    sync: bool = False

    @field_validator("files")
    @classmethod
    def _bounded(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 400:
            raise ValueError("at most 400 files per bundle")
        total = sum(len(content) for content in value.values())
        if total > 16 * 1024 * 1024:
            raise ValueError("bundle text exceeds 16 MB; large datasets belong beside the target, not in it")
        return value

    @model_validator(mode="after")
    def _has_definition(self) -> TaskImportRequest:
        if self.spec is None and "task.yaml" not in self.files:
            raise ValueError("a task bundle needs task.yaml (files or spec)")
        return self


class TaskImportResponse(_Model):
    task_id: str
    # sha256 over the written files; the syncing side compares it to skip no-op imports.
    hash: str
    files: int = Field(ge=1)
    ready: bool
    blockers: list[str] = Field(default_factory=list)
    # Git version of the saved task in the writable root (None without git, always for a sync target).
    version: str | None = None


class TaskFilesResponse(_Model):
    """One task as a bundle, for the editing form and for syncing to other execution targets."""

    task_id: str
    files: dict[str, str]
    hash: str
    """``task.yaml`` parsed (None when it does not load): the editing form never parses YAML itself."""
    spec: dict[str, JsonValue] | None = None


class TaskSummary(_Model):
    id: str
    title: str
    summary: str = ""
    primary_metric: str
    primary_label: str = ""
    unit: str = ""
    direction: Direction
    ready: bool
    blockers: list[str] = Field(default_factory=list)
    """``user`` (created in the dashboard), ``synced`` (pushed from another target) or ``builtin``."""
    source: str = "builtin"
    version: str | None = None
    updated_at: str | None = None
    schema_version: int = 1
    """How a candidate runs and is scored: the v2 template / evaluator kind, or the v1 adapter ids."""
    template: str = ""
    evaluator: str = ""
    archived: bool = False
    editable: str = ""
    entry_point: str = ""
    default_iterations: int | None = Field(default=None, ge=1)
    """Same-budget reference value of the primary metric, when the task declares one."""
    baseline: float | None = None
    guards: list[GuardLine] = Field(default_factory=list)


class WorkerEnvMixin(_Model):
    """Environment variables for the WORKER process only (generator config such as ERA_LLM_MODEL).

    The candidate program never sees them: the runner gives candidates a minimal environment.
    The service keeps them in memory and never writes them to disk. Keys are uppercase
    identifiers; at most 32 entries of 4 KiB each.
    """

    env: dict[str, str] = Field(default_factory=dict)

    @field_validator("env")
    @classmethod
    def _safe_env(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 32:
            raise ValueError("at most 32 environment variables")
        for key, content in value.items():
            if not re.fullmatch(r"[A-Z_][A-Z0-9_]{0,63}", key):
                raise ValueError(f"invalid environment variable name: {key!r}")
            if len(content) > 4096:
                raise ValueError(f"value of {key} is too long (max 4096 characters)")
        return value


class CreateRunRequest(WorkerEnvMixin):
    task_id: str
    iterations: int | None = Field(default=None, ge=1)
    label: str = ""
    # Evaluate the baseline program only (task validation): no search, the run completes at once.
    baseline_only: bool = False


class ValidateTaskRequest(WorkerEnvMixin):
    """Body of the validation endpoint; the task is in the path."""

    label: str = ""


class IterationProgress(_Model):
    completed: int = Field(ge=0)
    # 0 for a baseline-only run (nothing is searched).
    total: int = Field(ge=0)


class CandidateCounts(_Model):
    completed: int = Field(default=0, ge=0)
    failed: int = Field(default=0, ge=0)
    running: int = Field(default=0, ge=0)


class BestCandidate(_Model):
    candidate_id: str
    iteration: int = Field(ge=0)
    value: float
    guards_passed: bool


class CurrentCandidate(_Model):
    candidate_id: str
    iteration: int = Field(ge=1)
    state: CandidateState
    epoch: int | None = Field(default=None, ge=1)
    epochs: int | None = Field(default=None, ge=1)


class RunSummary(_Model):
    run_id: str
    task_id: str
    label: str = ""
    state: RunState
    created_at: str
    updated_at: str
    iterations: IterationProgress
    candidates: CandidateCounts
    best: BestCandidate | None = None
    current: CurrentCandidate | None = None
    """The baseline's primary value (the dashed line on the chart)."""
    baseline_value: float | None = None
    """The completed candidate with the best raw primary value, guard lines ignored."""
    highest: BestCandidate | None = None
    generator: str = ""
    error: str | None = None


class EventsPage(_Model):
    run_id: str
    events: list[Event]
    last_seq: int = Field(ge=0)
    next_seq: int | None = Field(default=None, ge=1)


class AttemptInfo(_Model):
    attempt_id: str
    exit_code: int | None = None
    duration_sec: float | None = Field(default=None, ge=0)
    log_path: str | None = None


class FailureInfo(_Model):
    stage: str
    reason: str


class CandidateDetail(_Model):
    run_id: str
    candidate_id: str
    iteration: int = Field(ge=0)
    parent_id: str | None = None
    state: CandidateState
    hypothesis: str = ""
    changes: list[str] = Field(default_factory=list)
    program: str
    program_hash: str = ""
    diff_vs_parent: str = ""
    diff_vs_baseline: str = ""
    metrics: dict[str, float] = Field(default_factory=dict)
    primary_metric: str
    primary_value: float | None = None
    search_score: float | None = None
    guards: list[GuardVerdict] = Field(default_factory=list)
    commit: str | None = None
    config: dict[str, JsonValue] = Field(default_factory=dict)
    seed: int | None = Field(default=None, ge=0)
    attempts: list[AttemptInfo] = Field(default_factory=list)
    artifacts: list[ArtifactRef] = Field(default_factory=list)
    program_path: str = ""
    model: str = ""
    cached: bool = False
    """Why a sentinel score was used (empty when the raw metric was used)."""
    score_reason: str = ""
    epoch: int | None = Field(default=None, ge=1)
    epochs: int | None = Field(default=None, ge=1)
    failure: FailureInfo | None = None
    """The last lines of the execution log (the file itself is available through files.get)."""
    log_tail: str = ""
    started_at: str | None = None
    finished_at: str | None = None


class CompareResult(_Model):
    run_id: str
    a: CandidateDetail
    b: CandidateDetail
    metric_deltas: dict[str, float] = Field(description="b minus a, per metric")


class FileContent(_Model):
    run_id: str
    path: str
    encoding: Literal["utf-8", "base64"]
    content: str
    size_bytes: int = Field(ge=0)
    truncated: bool = False


class StopRunResponse(_Model):
    run_id: str
    accepted: bool
    state: RunState


# ---- folders (the dashboard's directory picker) ------------------------------------------------


class FsEntry(_Model):
    """One folder or file inside a listed folder."""

    name: str
    path: str
    kind: Literal["dir", "file"]
    size: int | None = Field(default=None, ge=0)


class FsListing(_Model):
    """What is directly inside one folder on this machine."""

    path: str
    parent: str | None
    home: str
    entries: list[FsEntry]
    truncated: bool = False


class FsMkdirRequest(_Model):
    path: str


class FsMkdirResponse(_Model):
    path: str

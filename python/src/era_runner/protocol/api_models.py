"""Request and response bodies of the HTTP service.

Mirrors ``plugin/src/wire.ts``; the contract document is ``docs/protocol.md``, and the request
samples both sides are tested against are in ``docs/contracts/``.
"""

from __future__ import annotations

import math
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue, StrictBool, field_validator, model_validator

from era_runner.protocol.entry_spec import INPUT_ID, MAX_INPUTS, MAX_TEXT_BYTES, InputValue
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
    "entry-not-ready",
    "service-unavailable",
    "conflict",
    "internal",
]

CAPABILITIES = ["entries", "entry-registration", "runs-page", "file-stream"]
"""What this service can do beyond the plugin's own runs. A service without the field is an
older one: it must never be sent an original-entry request. ``entries``: it starts original
entries (section 8). ``entry-registration``: a project is registered from the dashboard
(``/entries/preview``, ``/entries/registration``, ``/entries/{id}/refresh``, ``/entries/problems``).
``runs-page``: the runs are read a page at a time (``/runs/page``). ``file-stream``: a file of a
run is downloaded whole, whatever its size (``/runs/{id}/file``)."""

REQUEST_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{7,79}$")
MAX_REGISTRATION_FILES = 400
MAX_RUN_PAGE = 200
DEFAULT_RUN_PAGE = 50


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


class SourceStatus(_Model):
    """What the service, from its own process, knows of the official source tree its original
    entries run from. ``state`` is ``verified`` (every file is the pinned commit's), ``mismatch``
    (``problems`` say what differs), ``verifying`` (the answer is being computed), ``missing``
    (no tree, manifest or verification tool is installed here) or ``unknown`` (nothing was asked)."""

    commit: str = ""
    root_tree: str = ""
    state: Literal["verified", "mismatch", "verifying", "missing", "unknown"] = "unknown"
    problems: list[str] = Field(default_factory=list)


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
    capabilities: list[str] = Field(default_factory=lambda: list(CAPABILITIES))
    """The official source tree as installed here. Absent on an older service."""
    upstream: SourceStatus = Field(default_factory=SourceStatus)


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
    # Absent for an original-entry run: the entry does not report rounds or candidates.
    iterations: IterationProgress | None = None
    candidates: CandidateCounts | None = None
    best: BestCandidate | None = None
    current: CurrentCandidate | None = None
    """The baseline's primary value (the dashed line on the chart)."""
    baseline_value: float | None = None
    """The completed candidate with the best raw primary value, guard lines ignored."""
    highest: BestCandidate | None = None
    generator: str = ""
    error: str | None = None
    """``plugin``: one of the plugin's own searches. ``upstream``: an original entry launched as
    it is. A stored record without the field is an old plugin run."""
    source: Literal["plugin", "upstream"] = "plugin"
    entry_id: str | None = None
    exit_code: int | None = None


class EventsPage(_Model):
    run_id: str
    events: list[Event]
    last_seq: int = Field(ge=0)
    next_seq: int | None = Field(default=None, ge=1)


class RunPage(_Model):
    """One page of a machine's runs, newest first (``GET /runs/page``). ``next`` is the id of the
    last run of the page and the cursor of the page after it; null when nothing follows — so a
    machine with years of runs is never read whole for one page."""

    runs: list[RunSummary] = Field(default_factory=list)
    next: str | None = None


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


# ---- original entries (sections 8 and 9 of the protocol) ----------------------------------------


class StartEntryRequest(_Model):
    """Start an entry as it is. Only what the entry declared may be sent: the model, the budget
    and the guard lines are the entry's own business.

    ``inputs`` is keyed by the ids the entry declares. An id that is absent means "leave it to
    the entry's default"; a value is passed on as given; ``""`` is an explicit empty text. The
    same rules hold in ``plugin/src/wire.ts`` and both are tested against one sample file.
    """

    inputs: dict[str, InputValue] = Field(default_factory=dict)
    label: str = Field(default="", max_length=200)
    """Makes a retried request return the run it started instead of starting another."""
    request_id: str = Field(default="", pattern=REQUEST_ID)

    @field_validator("inputs")
    @classmethod
    def _bounded(cls, value: dict[str, InputValue]) -> dict[str, InputValue]:
        if len(value) > MAX_INPUTS:
            raise ValueError(f"at most {MAX_INPUTS} inputs")
        for key, content in value.items():
            if not INPUT_ID.fullmatch(key):
                raise ValueError(f"invalid input id: {key!r}")
            if isinstance(content, str):
                try:
                    size = len(content.encode("utf-8"))
                except UnicodeEncodeError:
                    raise ValueError(f"input {key!r} is not valid text") from None
                if size > MAX_TEXT_BYTES:
                    raise ValueError(f"input {key!r} is longer than {MAX_TEXT_BYTES} bytes")
            elif isinstance(content, float) and not math.isfinite(content):
                raise ValueError(f"input {key!r} is not a finite number")
        return value


class EntrySourceView(_Model):
    kind: str
    commit: str = ""
    label: str = ""
    """The upstream commit (short) or the digest of a project entry's own files."""
    version: str = ""
    changed: list[str] = Field(default_factory=list)
    """The registered files that are no longer what was registered, in the order the entry names
    them (a project entry after its files changed); empty while all is as registered."""


class EntryLaunchView(_Model):
    cwd: str
    command: list[str]
    platforms: list[str] = Field(default_factory=list)


class EntryInputView(_Model):
    id: str
    label: str = ""
    help: str = ""
    type: str
    flag: str = ""
    channel: str = "argv"
    required: bool = False
    default: JsonValue = None
    min: float | None = None
    max: float | None = None
    choices: list[str] = Field(default_factory=list)
    origin: str = "user"


class EntryPromptView(_Model):
    channel: str
    input: str = ""
    note: str = ""


class EntryCredentialView(_Model):
    kind: str
    label: str = ""
    # The variable name, or the file's path — never what it holds.
    name: str = ""
    path: str = ""
    present: bool | None = None


class EntryDependencyView(_Model):
    kind: str
    label: str = ""
    ok: bool = False
    detail: str = ""


class EntryOutputsView(_Model):
    root: str


class EntryArtifactView(_Model):
    id: str
    label: str = ""
    paths: list[str] = Field(default_factory=list)


class EntryMetricView(_Model):
    id: str
    label: str = ""
    direction: Direction
    unit: str = ""


class EntrySuccessView(_Model):
    exit_code: int = 0
    files: list[str] = Field(default_factory=list)


class EntrySummary(_Model):
    """One entry as the dashboard shows it, with what is true of it on this machine right now."""

    entry_id: str
    title: str = ""
    summary: str = ""
    kind: str = "script"
    launchable: bool = False
    ready: bool = False
    blockers: list[str] = Field(default_factory=list)
    """``builtin`` (shipped with this project) or ``user`` (written on this machine)."""
    origin: str = "user"
    file: str = ""
    source: EntrySourceView
    root: str = ""
    launch: EntryLaunchView | None = None
    """The interpreter the command runs with when it uses the service's; empty when the command
    names its own."""
    interpreter: str = ""
    inputs: list[EntryInputView] = Field(default_factory=list)
    prompt: EntryPromptView
    credential: EntryCredentialView | None = None
    dependencies: list[EntryDependencyView] = Field(default_factory=list)
    outputs: EntryOutputsView
    artifacts: list[EntryArtifactView] = Field(default_factory=list)
    metrics: list[EntryMetricView] = Field(default_factory=list)
    success: EntrySuccessView = Field(default_factory=EntrySuccessView)
    manual: str = ""


def own_file_problem(item: str) -> str | None:
    """Why ``item`` is not a file of a project as a registration names it, or None. The same
    rule is written in ``plugin/src/wire.ts`` and both are tested against one sample file."""
    parts = item.split("/")
    if not item or len(item) > 500:
        return f"files names a path of 1 to 500 characters: {item!r}"
    if "\\" in item or ":" in item:
        return f"files writes paths with / between folders and no ':': {item!r}"
    if any(part in ("", ".", "..") for part in parts):
        return f"files holds paths inside the project folder, without '..' or an empty part: {item!r}"
    return None


class EntryRegistrationRequest(_Model):
    """A project entry as the registration form holds it, to be looked at on this machine and —
    when nothing stops it — written into the folder of the machine's own descriptors.

    ``descriptor`` is what the descriptor file will hold, held to the rules of a file's
    (``EntryDescriptor``). ``files`` are the launcher's own files, relative to the root: their
    digests are computed here, on the machine the files are on, and become ``source.files`` —
    the entry's version. Nothing of the project is run.
    """

    descriptor: dict[str, JsonValue]
    files: list[str] = Field(default_factory=list, max_length=MAX_REGISTRATION_FILES)
    """Write over an entry of the same id — one of the machine's own, or a built-in one that the
    new descriptor then replaces in the listing. Without it an existing entry is refused (409)."""
    replace: StrictBool = False

    @field_validator("files")
    @classmethod
    def _own_files(cls, value: list[str]) -> list[str]:
        for item in value:
            problem = own_file_problem(item)
            if problem is not None:
                raise ValueError(problem)
        twice = sorted({item for item in value if value.count(item) > 1})
        if twice:
            raise ValueError(f"files names {twice[0]!r} twice")
        return value


class EntryProblem(_Model):
    """Why a descriptor — a file on this machine, or a draft — cannot be used: the file, where in
    it, and what is wrong. ``file`` is empty for a draft; ``field`` is empty when no one field is
    the cause (``files``: a file the registration names; ``root``: where the project lies)."""

    file: str = ""
    field: str = ""
    message: str = ""


class EntryProblems(_Model):
    """The descriptor files of this machine that did not load."""

    problems: list[EntryProblem] = Field(default_factory=list)


class EntryFingerprint(_Model):
    """One file of a project entry and the digest of its bytes as they are on this machine."""

    path: str
    sha256: str
    size_bytes: int = Field(ge=0)


class EntryExisting(_Model):
    """What is registered under an entry id on this machine already."""

    origin: str
    file: str
    title: str = ""


class EntryRegistrationView(_Model):
    """What a registration comes to on this machine — before anything is written (a preview) and
    after it was. ``problems`` is what keeps it from being saved; whether the entry can *start*
    here is ``summary``: an entry may well be registered and still lack a credential."""

    file: str = ""
    """The descriptor as it is saved, ``source.files`` filled in from the machine."""
    descriptor: dict[str, JsonValue] | None = None
    """The entry's version: the digest of the fingerprinted files (empty when there are none)."""
    version: str = ""
    fingerprints: list[EntryFingerprint] = Field(default_factory=list)
    summary: EntrySummary | None = None
    """An entry of this id is registered here already (not said once it was written over)."""
    existing: EntryExisting | None = None
    problems: list[EntryProblem] = Field(default_factory=list)


class InputRecord(_Model):
    """What one input came to (``omitted``, ``explicit`` or ``empty`` for what the user sent,
    ``service`` for a value filled in by the service). ``value`` is the text as submitted;
    ``sha256`` is the digest of the bytes the entry received."""

    id: str
    state: str
    value: InputValue | None = None
    delivered: str = ""
    sha256: str = ""
    size_bytes: int | None = Field(default=None, ge=0)
    source_path: str = ""


class ProcessInfo(_Model):
    pid: int | None = None
    create_time: float | None = None
    command: list[str] = Field(default_factory=list)
    cwd: str = ""
    interpreter: str = ""
    started_at: str | None = None
    finished_at: str | None = None
    exit_code: int | None = None


class SourceCheck(_Model):
    """The T02 verification of the source tree, done before the entry started (None when the
    entry is not an official one or has not got that far)."""

    ok: bool | None = None
    commit: str = ""
    root_tree: str = ""
    entries: int = 0
    mode_check: str = ""
    problems: int = 0
    report_path: str = ""


class UpstreamArtifact(_Model):
    """A file of the run. ``path`` is what ``files.get`` takes: relative to the run, with
    ``results/`` being the entry's output folder wherever it is."""

    path: str
    size_bytes: int = Field(default=0, ge=0)


class MetricSample(_Model):
    """One number of the entry's output, and the file, the place in it and the digest of the
    bytes it was read from. ``path`` is how ``files.get`` names that file."""

    value: float
    file: str
    pointer: str = ""
    sha256: str = ""
    path: str = ""


class MetricValue(_Model):
    """A number read from the entry's own output files, with where each one came from."""

    id: str
    label: str = ""
    direction: Direction
    unit: str = ""
    value: float | None = None
    values: list[MetricSample] = Field(default_factory=list)
    problem: str = ""


class UpstreamRunDetail(_Model):
    """An original-entry run: what was submitted, how it was started, how it ended and what it
    produced. Every number names the file it was read from."""

    run_id: str
    entry_id: str
    entry_title: str
    source: EntrySourceView
    origin: str = ""
    label: str = ""
    state: RunState
    created_at: str = ""
    updated_at: str = ""
    started_at: str | None = None
    finished_at: str | None = None
    exit_code: int | None = None
    error: str | None = None
    # How a run that is not completed ended (upstream_record.FAILURES):
    # "" | "cancelled" | "stopped" | "source-check" | "launch" | "experiment" | "no-result" | "interrupted"
    failure: str = ""
    request_id: str = ""
    inputs: list[InputRecord] = Field(default_factory=list)
    command: list[str] = Field(default_factory=list)
    cwd: str = ""
    work_dir: str = ""
    output_dir: str = ""
    """The interpreter the command ran with when it used the service's, else ""."""
    interpreter: str = ""
    credential: EntryCredentialView | None = None
    source_check: SourceCheck | None = None
    process: ProcessInfo = Field(default_factory=ProcessInfo)
    supervisor: ProcessInfo = Field(default_factory=ProcessInfo)
    log_path: str = ""
    log_tail: str = ""
    """The last lines of the service's own log of the run (``supervisor.log``): empty unless
    something went wrong on this side — a supervisor that could not even start."""
    supervisor_log_tail: str = ""
    artifacts: list[UpstreamArtifact] = Field(default_factory=list)
    artifacts_truncated: bool = False
    # What the entry declared, with the files each group matched.
    artifact_groups: dict[str, list[str]] = Field(default_factory=dict)
    metrics: list[MetricValue] = Field(default_factory=list)


ARTIFACT_LIMIT = 2000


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

from __future__ import annotations

import os
import platform
import re
import subprocess
import sys
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as package_version
from pathlib import Path
from typing import Any

import psutil

from era_runner import __version__
from era_runner.engine import view
from era_runner.engine.adapters import build_evaluator, build_runner
from era_runner.engine.eventlog import read_events, read_json, write_json
from era_runner.engine.generators import (
    GenerationError,
    generator_kind_from_env,
    generator_problem,
    scripted_programs_from_env,
)
from era_runner.engine.run import new_run_id
from era_runner.protocol import api_models as api
from era_runner.protocol import entry_spec as spec
from era_runner.protocol.entry_spec import LoadedEntry
from era_runner.protocol.events import Event
from era_runner.protocol.task_spec import LoadedTask, TaskSpec
from era_runner.service import files, hostinfo
from era_runner.service.entries import (
    EntryRegistry,
    Upstream,
    fingerprint,
    readonly_problem,
    repo_root_from,
    source_version,
)
from era_runner.service.files import ServiceError
from era_runner.service.taskstore import TaskStore, bundle_hash, check_task_id, read_bundle
from era_runner.service.upstream_process import UpstreamRuns
from era_runner.vendor.era import ERA_UPSTREAM_COMMIT

SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$")
TERMINAL_WORKER_STATES = {"completed", "failed", "stopped", "error"}
RUN_STATES = ("queued", "running", "completed", "failed", "stopped")
# A running stub without any worker record after this long was never started.
NEVER_STARTED_GRACE_SEC = 120.0


def _is_upstream(summary: dict[str, Any]) -> bool:
    return summary.get("source") == "upstream"


@dataclass(frozen=True)
class ManagerConfig:
    tasks_dir: Path
    runs_dir: Path
    generator: str = "openai"
    max_active: int = 1
    max_event_page: int = 5000
    # More read-only task roots, searched after tasks_dir (e.g. a server's shipped examples).
    extra_tasks_dirs: tuple[Path, ...] = ()
    # Where tasks created in the dashboard (and synced bundles) are written; None = tasks_dir itself.
    user_tasks_dir: Path | None = None
    synced_tasks_dir: Path | None = None
    # Original entries: this project's descriptors, the machine's own, and where the pinned
    # official tree, its manifest and the verification tool are. None = not installed here.
    entries_dir: Path | None = None
    user_entries_dir: Path | None = None
    upstream_dir: Path | None = None
    upstream_manifest: Path | None = None
    upstream_tool: Path | None = None

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> ManagerConfig:
        env = os.environ if env is None else env
        extra = tuple(Path(part).resolve() for part in env.get("ERA_EXTRA_TASKS_DIRS", "").split(os.pathsep) if part)
        user_dir = env.get("ERA_USER_TASKS_DIR")
        repo = repo_root_from(Path.cwd())
        upstream = Path(env["ERA_UPSTREAM_DIR"]).resolve() if env.get("ERA_UPSTREAM_DIR") else None
        if upstream is None and repo is not None and (repo / "upstream" / "era").is_dir():
            upstream = repo / "upstream" / "era"
        return cls(
            extra_tasks_dirs=extra,
            user_tasks_dir=Path(user_dir).resolve() if user_dir else None,
            synced_tasks_dir=Path(synced_dir).resolve() if (synced_dir := env.get("ERA_SYNCED_TASKS_DIR")) else None,
            tasks_dir=Path(env.get("ERA_TASKS_DIR", "tasks")).resolve(),
            runs_dir=Path(env.get("ERA_RUNS_DIR", "runs")).resolve(),
            generator=generator_kind_from_env(env),
            max_active=max(1, int(env.get("ERA_MAX_ACTIVE_RUNS", "1"))),
            entries_dir=Path(env["ERA_ENTRIES_DIR"]).resolve()
            if env.get("ERA_ENTRIES_DIR")
            else (repo / "entries" if repo is not None and (repo / "entries").is_dir() else None),
            user_entries_dir=Path(env["ERA_USER_ENTRIES_DIR"]).resolve() if env.get("ERA_USER_ENTRIES_DIR") else None,
            upstream_dir=upstream,
            upstream_manifest=Path(env["ERA_UPSTREAM_MANIFEST"]).resolve()
            if env.get("ERA_UPSTREAM_MANIFEST")
            else (upstream.parent / "era.manifest.jsonl" if upstream is not None else None),
            upstream_tool=Path(env["ERA_UPSTREAM_TOOL"]).resolve()
            if env.get("ERA_UPSTREAM_TOOL")
            else (repo / "tools" / "era_upstream.py" if repo is not None else None),
        )


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _check_id(value: str, what: str) -> str:
    if not SAFE_ID.match(value) or value in (".", ".."):
        raise ServiceError("bad-request", f"invalid {what}: {value!r}", 400)
    return value


# A rule that concerns a whole section of a descriptor names no field of it (``launch``,
# ``prompt``, or the entry itself); the field to fix is read off the rule's own sentence.
_BY_SENTENCE = (
    ("the problem text comes from input", "prompt.input"),
    ("cwd uses the unknown placeholder", "launch.cwd"),
    ("command uses the unknown placeholder", "launch.command"),
    ("input ", "inputs"),
    ("names its root", "root"),
    ("credential", "credential"),
)


def _invalid_at(item: dict[str, Any], error: ValueError) -> api.EntryProblem:
    """One fault of a descriptor draft: where it is and what is wrong, so that the form may
    open on the field to fix."""
    where = ".".join(str(part) for part in item.get("loc", ()))
    message = str(item.get("msg", error)).removeprefix("Value error, ")
    if where in ("", "entry", "launch", "prompt"):
        for words, field in _BY_SENTENCE:
            if words in message:
                where = field
                break
        else:
            where = where or "entry"
    return api.EntryProblem(field=where, message=message)


class RunManager:
    def __init__(self, config: ManagerConfig, *, clock: Callable[[], str] = _now) -> None:
        self.config = config
        self._clock = clock
        # Pushed copies get a root of their own beside the user root unless one is configured.
        synced = (
            config.synced_tasks_dir
            if config.synced_tasks_dir is not None
            else (config.user_tasks_dir.parent / "tasks-synced" if config.user_tasks_dir is not None else None)
        )
        self.tasks = TaskStore(
            config.tasks_dir,
            extra_dirs=config.extra_tasks_dirs,
            user_dir=config.user_tasks_dir,
            synced_dir=synced,
        )
        # Run ids waiting for a slot, oldest first (in-memory; see _reconcile).
        self._queue: deque[str] = deque()
        # Per-run worker environment (generator config, API key): memory only, never written to disk.
        self._run_env: dict[str, dict[str, str]] = {}
        # Original entries: their descriptors, and the runs started from them.
        self.entries = EntryRegistry(config.entries_dir, config.user_entries_dir)
        self.upstream_info = Upstream(config.upstream_dir, config.upstream_manifest, config.upstream_tool)
        self.upstream = UpstreamRuns(
            runs_dir=config.runs_dir, registry=self.entries, upstream=self.upstream_info, clock=clock
        )

    # ---- tasks ---------------------------------------------------------------------------

    def _task(self, task_id: str) -> LoadedTask:
        return self.tasks.load(task_id)

    def list_tasks(self) -> list[api.TaskSummary]:
        return [self.tasks.summary(task, source=source) for task, source in self.tasks.list()]

    def import_task(self, body: api.TaskImportRequest) -> api.TaskImportResponse:
        return self.tasks.save(body.task_id, body.files, body.spec, sync=body.sync)

    def task_files(self, task_id: str) -> api.TaskFilesResponse:
        folder = self.tasks.locate(check_task_id(task_id))
        if folder is None:
            raise ServiceError("not-found", f"no task named {task_id!r}", 404)
        files = read_bundle(folder)
        try:
            spec = self.tasks.load(task_id).spec.model_dump(mode="json")
        except ServiceError:
            spec = None
        return api.TaskFilesResponse(task_id=task_id, files=files, hash=bundle_hash(files), spec=spec)

    def delete_task(self, task_id: str) -> None:
        self.tasks.delete(task_id)

    def _spec_of(self, task_id: str) -> TaskSpec | None:
        try:
            return self.tasks.load(task_id).spec
        except ServiceError:
            return None

    # ---- original entries ------------------------------------------------------------------
    #
    # Nothing of the plugin's own path is involved here: no task is synced, no worker
    # environment is attached, there is no default generator and no task validation. The
    # entry gets what it declared and decides everything else itself.

    def list_entries(self, *, wait: bool = False) -> list[api.EntrySummary]:
        """The entries as this machine shows them. ``wait``: let the caller (``era entries
        --wait``, the install script) have the verdict on the source tree instead of "verifying"."""
        entries, _problems = self.entries.entries()
        return [self.entries.status(entry, self.upstream_info, self.config.runs_dir, wait=wait) for entry in entries]

    def source_status(self, *, fresh: bool = True) -> api.SourceStatus:
        return self.entries.source_status(self.upstream_info, fresh=fresh)

    def entry_problems(self) -> list[str]:
        """Descriptor files that did not load (said in the log, never dropped silently)."""
        return self.entries.entries()[1]

    def descriptor_problems(self) -> list[api.EntryProblem]:
        """The same files with the file, the field and the reason apart, for the dashboard."""
        return self.entries.problems()

    # ---- registering a project from the dashboard -------------------------------------------
    #
    # Registering and starting are two different things. Nothing here runs the project or
    # writes into its folder: what is written is one descriptor, in the folder of the machine's
    # own descriptors, and only when the user asked for it (``save``).

    NO_OWN_FOLDER = (
        "this service was started without a folder for the machine's own entries "
        "(era serve --user-entries-dir <folder>): nothing can be registered here"
    )

    def registration(self, body: api.EntryRegistrationRequest, *, save: bool = False) -> api.EntryRegistrationView:
        """What a registration comes to on this machine: a preview when ``save`` is False
        (nothing is written), else the entry as the machine lists it once it was saved."""
        try:
            draft = spec.EntryDescriptor.model_validate(dict(body.descriptor))
        except ValueError as error:
            errors = error.errors() if hasattr(error, "errors") else []
            return api.EntryRegistrationView(problems=[_invalid_at(item, error) for item in (errors[:20] or [{}])])
        entry_id = draft.entry_id
        existing = self.entries.existing(entry_id)
        file = self.entries.descriptor_file(entry_id)
        if file is None:
            return api.EntryRegistrationView(problems=[api.EntryProblem(field="service", message=self.NO_OWN_FOLDER)])
        # An entry of the machine's own is written over where it lies, whatever its file is called.
        if existing is not None and existing.origin == "user":
            file = Path(existing.file)

        def stopped(problems: list[api.EntryProblem]) -> api.EntryRegistrationView:
            return api.EntryRegistrationView(file=str(file), existing=existing, problems=problems)

        entry = LoadedEntry(draft, file, "user")
        values = self.entries.values(entry, self.upstream_info, self.config.runs_dir)
        root = Path(values["root"])
        guarded = readonly_problem(root, (self.upstream_info.tree, self.entries.builtin_dir))
        if guarded is not None:
            return stopped([api.EntryProblem(field="root", message=guarded)])
        marks = fingerprint(root, body.files)
        if marks.problems:
            return stopped(marks.problems)
        descriptor = draft.model_copy(update={"source": draft.source.model_copy(update={"files": marks.digests})})
        if save:
            self.entries.register(descriptor, file, replace=body.replace)
            # Said again by the machine itself: the entry as its listing now shows it.
            listed = self.entries.get(entry_id)
            if listed is None or listed.path != file:
                return api.EntryRegistrationView(
                    file=str(file),
                    problems=[
                        api.EntryProblem(
                            field="entry",
                            message="the descriptor was written but does not load: " + "; ".join(self.entry_problems()),
                        )
                    ],
                )
            entry, existing = listed, None
        return api.EntryRegistrationView(
            file=str(file),
            descriptor=descriptor.model_dump(mode="json"),
            version=source_version(descriptor),
            fingerprints=marks.items,
            summary=self.entries.status(entry, self.upstream_info, self.config.runs_dir),
            existing=existing,
            problems=[],
        )

    def refresh_registration(self, entry_id: str) -> api.EntryRegistrationView:
        """Records the version of the machine's own project entry as its files are now — the same
        files, read again. Nothing is run and no file of the project is touched."""
        _check_id(entry_id, "entry id")
        entry = self.entries.get(entry_id)
        if entry is None:
            raise ServiceError("not-found", f"no entry named {entry_id!r} is registered here", 404)
        if entry.origin != "user":
            raise ServiceError(
                "conflict", f"entry {entry_id!r} is built in: only the machine's own are re-registered here", 409
            )
        descriptor = entry.descriptor
        if descriptor.source.kind != "project" or not descriptor.source.files:
            raise ServiceError(
                "conflict", f"entry {entry_id!r} names no files of its own, so there is no version to record", 409
            )
        raw = read_json(entry.path)
        if raw is None:
            raise ServiceError("conflict", f"{entry.path} cannot be read", 409)
        body = api.EntryRegistrationRequest(descriptor=raw, files=sorted(descriptor.source.files), replace=True)
        return self.registration(body, save=True)

    def start_entry(self, entry_id: str, body: api.StartEntryRequest) -> api.RunSummary:
        _check_id(entry_id, "entry id")
        entry = self.entries.get(entry_id)
        if entry is None:
            raise ServiceError("not-found", f"no entry named {entry_id!r} is registered here", 404)
        status = self.entries.status(entry, self.upstream_info, self.config.runs_dir, wait=True)
        if not status.ready:
            raise ServiceError(
                "entry-not-ready", f"entry {entry_id!r} cannot start here: " + "; ".join(status.blockers), 409
            )
        with self.upstream.lock:
            run_id, created = self.upstream.create(entry, body, queued=self._capacity() <= 0)
            if not created:
                return self.get_run(run_id)  # the same request again: the run it started before
            run_dir = self.config.runs_dir / run_id
            if (self._raw_summary(run_dir) or {}).get("state") == "queued":
                self._queue.append(run_id)
            else:
                # False means the supervisor could not be started: the run says why it ended.
                self.upstream.launch(run_dir)
        return self.get_run(run_id)

    def upstream_detail(self, run_id: str) -> api.UpstreamRunDetail:
        run_dir = self._run_dir(run_id)
        summary = self._reconcile(self._raw_summary(run_dir) or {}, run_dir)
        if not _is_upstream(summary):
            raise ServiceError("not-found", f"run {run_id!r} was not started from an original entry", 404)
        return self.upstream.detail(run_id, run_dir, summary)

    # ---- starting a run ------------------------------------------------------------------

    def start_run(self, body: api.CreateRunRequest) -> api.RunSummary:
        task = self._task(body.task_id)
        spec = task.spec
        blockers = spec.blockers(task.dir)
        if blockers:
            raise ServiceError("task-not-ready", f"task {spec.id!r} is not ready: " + "; ".join(blockers), 409)
        for build in (build_runner, build_evaluator):
            try:
                build(task, runs_dir=self.config.runs_dir)
            except NotImplementedError as error:
                # An adapter that is announced but not written yet (M5): refuse before spawning.
                raise ServiceError("task-not-ready", str(error), 409) from None
            except Exception:  # noqa: BLE001 - environment problems are reported by the worker
                pass
        # A validation never generates, so it needs no generator; a search does. The generator
        # comes with the run (its environment on top of the service's own), so the dashboard can
        # switch models without touching anything on this target.
        kind = body.env.get("ERA_GENERATOR", self.config.generator)
        run_env = {**os.environ, **body.env}
        if not body.baseline_only:
            problem = generator_problem(kind, scripted=scripted_programs_from_env(run_env), env=run_env)
            if problem is not None:
                raise ServiceError("service-unavailable", f"the generator cannot run: {problem}", 409)
        try:
            scripted_programs_from_env(run_env)  # only to fail early, before anything is written
        except GenerationError as error:
            # A folder that does not exist on this target is a configuration problem, not a
            # crashed run: say so before anything is written.
            raise ServiceError(
                "service-unavailable", f"the scripted programs are not reachable: {error}", 409
            ) from None

        run_id = new_run_id(spec.id)
        run_dir = self.config.runs_dir / run_id
        run_dir.mkdir(parents=True, exist_ok=False)
        queued = self._capacity() <= 0
        self._write_stub(run_id, task, body, queued=queued)
        if queued:
            # The target is busy: the run waits in line. The queue is in-memory on purpose —
            # a service restart fails queued runs in _reconcile instead of leaving them stuck.
            self._queue.append(run_id)
        else:
            self._spawn(run_id, task, body)
        return self.get_run(run_id)

    def _capacity(self) -> int:
        """How many runs may still start right now."""
        active = [run for run in self.list_runs() if run.state == "running"]
        return self.config.max_active - len(active)

    def promote(self) -> int:
        """Starts queued runs while there is capacity; the app calls this periodically."""
        started = 0
        while True:
            # A cancellation must not slip between removing a queued run and launching it.
            with self.upstream.lock:
                if not self._queue or self._capacity() <= 0:
                    break
                run_id = self._queue.popleft()
                run_dir = self.config.runs_dir / run_id
                request = read_json(run_dir / "request.json")
                summary = self._raw_summary(run_dir)
                if request is None or summary is None or summary.get("state") != "queued":
                    continue
                if _is_upstream(request):
                    # The stub said queued; the run starts now, so it says running until the
                    # supervisor's own record replaces it.
                    write_json(run_dir / "summary.json", {**summary, "state": "running", "updated_at": self._clock()})
                    self.upstream.launch(run_dir)
                    started += 1
                    continue
            try:
                task = self._task(str(request.get("task_id")))
            except ServiceError:
                self._fail_queued(run_dir, f"task {request.get('task_id')!r} vanished while queued")
                continue
            body = api.CreateRunRequest(
                task_id=str(request.get("task_id") or ""),
                iterations=request.get("iterations"),
                label=str(request.get("label") or ""),
                env=self._run_env.get(run_id, {}),
                baseline_only=bool(request.get("baseline_only")),
            )
            # The stub said queued; the run starts now, so the stub says running until the
            # worker's own first summary replaces it.
            write_json(run_dir / "summary.json", {**summary, "state": "running"})
            self._spawn(run_id, task, body)
            started += 1
        return started

    def queued_count(self) -> int:
        return len(self._queue)

    def _fail_queued(self, run_dir: Path, message: str) -> None:
        summary = self._raw_summary(run_dir) or {}
        if summary.get("state") not in (None, "queued"):
            return
        write_json(
            run_dir / "summary.json",
            {
                **summary,
                "state": "failed",
                "error": message,
                "failure": "cancelled" if _is_upstream(summary) else "",
                "finished_at": self._clock(),
            },
        )

    def _write_stub(self, run_id: str, task: LoadedTask, body: api.CreateRunRequest, *, queued: bool) -> None:
        """What the run looks like before the worker's first event (a crash then still leaves a trace).

        ``queued=False`` means the worker starts right away and the stub already says ``running``;
        a queued run keeps state ``queued`` until ``promote`` starts it and flips the stub.
        """
        primary = task.spec.primary_metric
        self._run_env[run_id] = dict(body.env)
        total = 0 if body.baseline_only else (body.iterations or task.spec.search.num_iterations)
        stub = {
            **view.empty_summary(),
            "run_id": run_id,
            "task_id": task.spec.id,
            "task_dir": str(task.dir),
            "label": body.label,
            "state": "queued" if queued else "running",
            "primary_metric": primary.name,
            "direction": primary.direction,
            "unit": primary.unit,
            "generator": body.env.get("ERA_GENERATOR", self.config.generator),
            "created_at": self._clock(),
            "updated_at": self._clock(),
            "iterations": {"completed": 0, "total": total},
            "requested_label": body.label,
        }
        write_json(self.config.runs_dir / run_id / "summary.json", stub)
        write_json(
            self.config.runs_dir / run_id / "request.json",
            {
                "task_id": task.spec.id,
                "iterations": body.iterations,
                "label": body.label,
                "baseline_only": body.baseline_only,
                # Names only: the values (an API key among them) live in memory, see _run_env.
                "env_keys": sorted(body.env),
                "requested_at": self._clock(),
            },
        )

    def _spawn(self, run_id: str, task: LoadedTask, body: api.CreateRunRequest) -> None:
        run_dir = self.config.runs_dir / run_id
        kind, run_env = self._generator_for(run_id)
        command = [
            sys.executable,
            "-m",
            "era_runner.worker",
            "--task",
            str(task.dir / "task.yaml"),
            "--runs-dir",
            str(self.config.runs_dir),
            "--run-id",
            run_id,
            "--generator",
            kind,
        ]
        if body.iterations is not None:
            command += ["--iterations", str(body.iterations)]
        if body.label:
            command += ["--label", body.label]
        if body.baseline_only:
            command += ["--baseline-only"]
        # A validation never generates (the worker uses an empty scripted generator).
        if kind == "scripted" and not body.baseline_only:
            command += ["--scripted", *[str(path) for path in scripted_programs_from_env(run_env)]]
        options: dict[str, Any] = {}
        if os.name == "nt":
            options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
        else:
            options["start_new_session"] = True
        try:
            with (run_dir / "worker.log").open("ab") as sink:
                process = subprocess.Popen(
                    command,
                    stdin=subprocess.DEVNULL,
                    stdout=sink,
                    stderr=subprocess.STDOUT,
                    cwd=str(self.config.runs_dir),
                    env=run_env,
                    close_fds=True,
                    **options,
                )
        except OSError as error:
            raise ServiceError("internal", f"cannot start the worker: {error}", 500) from None
        write_json(
            run_dir / "launch.json",
            {"pid": process.pid, "started_at": self._clock(), "command": command},
        )

    def _generator_for(self, run_id: str) -> tuple[str, dict[str, str]]:
        """The generator kind and the full worker environment of one run (per-run on top of the service's)."""
        env = {**os.environ, **self._run_env.get(run_id, {})}
        return env.get("ERA_GENERATOR", self.config.generator), env

    # ---- runs ----------------------------------------------------------------------------

    def _run_dir(self, run_id: str) -> Path:
        _check_id(run_id, "run id")
        run_dir = self.config.runs_dir / run_id
        if not run_dir.is_dir():
            raise ServiceError("not-found", f"no run {run_id!r}", 404)
        return run_dir

    def list_runs(self) -> list[api.RunSummary]:
        root = self.config.runs_dir
        if not root.is_dir():
            return []
        summaries = []
        for folder in sorted(root.iterdir(), reverse=True):
            if folder.is_dir() and not folder.name.startswith((".", "_")) and SAFE_ID.match(folder.name):
                try:
                    summaries.append(self.get_run(folder.name))
                except ServiceError:
                    continue
        return summaries

    def _project_names(self) -> dict[str, str]:
        """What each project of this machine is called, by id: a task's title, an entry's."""
        names: dict[str, str] = {}
        try:
            names.update({task.spec.id: task.spec.title for task, _source in self.tasks.list()})
        except Exception:  # noqa: BLE001 - names are a convenience of the search; ids always match
            pass
        try:
            names.update({entry.id: entry.descriptor.title for entry in self.entries.entries()[0]})
        except Exception:  # noqa: BLE001 - the same
            pass
        return names

    def page_runs(self, *, limit: int, before: str = "", query: str = "", state: str = "") -> api.RunPage:
        """Up to ``limit`` runs, newest first, from after ``before`` (the id of the last run of
        the page before). ``query`` matches a run's name, its id, its project's id and its
        project's name; ``state`` keeps the runs in one state. Only what may be on the page is
        read in full: the rest of a long history costs one small file each, or nothing at all
        when nothing is searched for."""
        root = self.config.runs_dir
        if not root.is_dir():
            return api.RunPage(runs=[])
        folders = [
            folder
            for folder in sorted(root.iterdir(), reverse=True)  # run ids start with their time
            if folder.is_dir() and not folder.name.startswith((".", "_")) and SAFE_ID.match(folder.name)
        ]
        if before:
            # A run that was deleted since the page before does not end the history.
            cut = next((index for index, folder in enumerate(folders) if folder.name < before), len(folders))
            folders = folders[cut:]
        if state and state not in RUN_STATES:
            raise ServiceError("bad-request", f"unknown state {state!r}: one of {', '.join(RUN_STATES)}", 400)
        needle = query.strip().lower()
        names = self._project_names() if needle else {}
        # A run whose worker died says `running` in its file and `failed` once it is read.
        wanted = {"failed", "running", "queued"} if state == "failed" else {state}
        runs: list[api.RunSummary] = []
        last = ""
        for folder in folders:
            if len(runs) >= limit:
                return api.RunPage(runs=runs, next=last or None)
            raw = self._raw_summary(folder)
            if raw is None:  # nothing was ever recorded there
                continue
            if state and raw.get("state") not in wanted:
                continue
            project = str(raw.get("entry_id") or raw.get("task_id") or "")
            if needle:
                said = [str(raw.get("label") or ""), str(raw.get("requested_label") or ""), folder.name, project]
                said.append(names.get(project, ""))
                if not any(needle in text.lower() for text in said):
                    continue
            try:
                summary = self.get_run(folder.name)
            except ServiceError:
                continue
            if state and summary.state != state:
                continue
            runs.append(summary)
            last = folder.name
        return api.RunPage(runs=runs)

    def _raw_summary(self, run_dir: Path) -> dict[str, Any] | None:
        summary = read_json(run_dir / "summary.json")
        if summary is not None:
            return summary
        log = run_dir / "events.jsonl"
        if log.is_file():
            return view.fold_events(view.empty_summary(), read_events(log))
        return None

    def _worker_alive(self, run_dir: Path) -> bool | None:
        """True/False when it can be told; None when there is nothing to go by."""
        record = read_json(run_dir / "worker.json") or read_json(run_dir / "launch.json")
        if record is None:
            return None
        if record.get("state") in TERMINAL_WORKER_STATES:
            return False
        pid = record.get("pid")
        if not isinstance(pid, int):
            return None
        try:
            if not psutil.pid_exists(pid):
                return False
            created = record.get("create_time")
            if created is not None:
                return abs(psutil.Process(pid).create_time() - float(created)) < 0.5
            return True
        except psutil.Error:
            return False

    def get_run(self, run_id: str) -> api.RunSummary:
        run_dir = self._run_dir(run_id)
        summary = self._raw_summary(run_dir)
        if summary is None:
            raise ServiceError("not-found", f"run {run_id!r} has no records", 404)
        summary = self._reconcile(summary, run_dir)
        if _is_upstream(summary):
            return self.upstream.to_api(summary)
        task_id = summary.get("task_id") or ""
        spec = self._spec_of(task_id)
        return _run_summary(summary, spec)

    def _reconcile(self, summary: dict[str, Any], run_dir: Path) -> dict[str, Any]:
        """What the files alone cannot say: whether a 'running' run is still alive, and whether a
        'queued' run still has its place in line (the queue dies with the service)."""
        if _is_upstream(summary):
            with self.upstream.lock:
                return self._reconcile_upstream(summary, run_dir)
        if (
            summary.get("state") == "queued"
            and run_dir.name not in self._queue
            and not (run_dir / "launch.json").is_file()
        ):
            message = "the run was queued but never started (the service restarted)"
            self._fail_queued(run_dir, message)
            return {**summary, "state": "failed", "error": message}
        if summary.get("state") != "running":
            return summary
        worker = read_json(run_dir / "worker.json")
        if worker is not None and worker.get("state") == "error":
            return {
                **summary,
                "state": "failed",
                "error": worker.get("error", "the worker failed to start"),
                "finished_at": worker.get("finished_at"),
            }
        alive = self._worker_alive(run_dir)
        if alive is False:
            return {
                **summary,
                "state": "failed",
                "error": (summary.get("error") or "the worker process is no longer running (interrupted)"),
                "finished_at": worker.get("finished_at") if worker else None,
            }
        if alive is None and self._never_started(run_dir):
            # The stub says running, but no worker was ever recorded: the spawn failed, or
            # the service died between the stub and the spawn. Left alone it would hold a
            # slot (and the queue behind it) forever.
            message = "the worker process never started (the run was interrupted before it began)"
            return {**summary, "state": "failed", "error": message, "finished_at": _now()}
        return summary

    def _reconcile_upstream(self, summary: dict[str, Any], run_dir: Path) -> dict[str, Any]:
        """The same two questions for a run of an original entry. Its processes are watched by a
        supervisor of its own; this only reads what they left behind."""
        if (
            summary.get("state") == "queued"
            and run_dir.name not in self._queue
            and not (run_dir / "launch.json").is_file()
        ):
            message = "the run was queued but never started (the service restarted)"
            self._fail_queued(run_dir, message)
            return {**summary, "state": "failed", "error": message, "failure": "cancelled"}
        return self.upstream.reconcile(summary, run_dir)

    @staticmethod
    def _never_started(run_dir: Path) -> bool:
        """No worker record at all, and the request is older than any spawn could take."""
        request = read_json(run_dir / "request.json") or {}
        requested_at = request.get("requested_at")
        try:
            age = datetime.now(UTC) - datetime.fromisoformat(str(requested_at))
        except ValueError:
            return False
        return age > timedelta(seconds=NEVER_STARTED_GRACE_SEC)

    def stop_run(self, run_id: str) -> api.StopRunResponse:
        run_dir = self._run_dir(run_id)
        summary = self._reconcile(self._raw_summary(run_dir) or {}, run_dir)
        state = summary.get("state", "running")
        if _is_upstream(summary):
            return self._stop_upstream(run_id, run_dir)
        if state != "running":
            return api.StopRunResponse(run_id=run_id, accepted=False, state=state)
        (run_dir / "STOP").touch()
        return api.StopRunResponse(run_id=run_id, accepted=True, state="running")

    def _stop_upstream(self, run_id: str, run_dir: Path) -> api.StopRunResponse:
        """A queued run gives up its place; a running one is ended with its whole process tree
        (the STOP marker alone does not stop an ordinary script)."""
        with self.upstream.lock:
            summary = self._reconcile(self._raw_summary(run_dir) or {}, run_dir)
            state = summary.get("state", "running")
            accepted = False
            if state == "queued":
                if run_id in self._queue:
                    self._queue.remove(run_id)
                accepted = self.upstream.cancel_queued(run_dir)
            elif state == "running":
                accepted = self.upstream.stop(run_dir)
            after = (self._raw_summary(run_dir) or summary).get("state") or state
            return api.StopRunResponse(run_id=run_id, accepted=accepted, state=after)

    # ---- events, candidates, files -------------------------------------------------------

    def read_events(self, run_id: str, since: int, limit: int) -> api.EventsPage:
        run_dir = self._run_dir(run_id)
        log = run_dir / "events.jsonl"
        events: list[Event] = []
        if log.is_file():
            for event in read_events(log):
                if event.seq <= since:
                    continue
                if len(events) >= limit:
                    return api.EventsPage(
                        run_id=run_id, events=events, last_seq=events[-1].seq if events else since, next_seq=event.seq
                    )
                events.append(event)
        return api.EventsPage(run_id=run_id, events=events, last_seq=events[-1].seq if events else since, next_seq=None)

    def candidate_detail(self, run_id: str, candidate_id: str) -> api.CandidateDetail:
        run_dir = self._run_dir(run_id)
        _check_id(candidate_id, "candidate id")
        detail = read_json(run_dir / "candidates" / candidate_id / "detail.json")
        if detail is None:
            raise ServiceError("not-found", f"run {run_id!r} has no candidate {candidate_id!r} (yet)", 404)
        folder = run_dir / "candidates" / candidate_id
        return _candidate_detail(run_id, detail, folder)

    def compare(self, run_id: str, a: str, b: str) -> api.CompareResult:
        first = self.candidate_detail(run_id, a)
        second = self.candidate_detail(run_id, b)
        deltas = {name: second.metrics[name] - first.metrics[name] for name in second.metrics if name in first.metrics}
        return api.CompareResult(run_id=run_id, a=first, b=second, metric_deltas=deltas)

    def read_file(self, run_id: str, path: str, max_bytes: int) -> api.FileContent:
        run_dir = self._run_dir(run_id)
        summary = self._raw_summary(run_dir) or {}
        # An original entry may write its results outside the run folder.
        located = self.upstream.resolve_file(run_dir, path) if _is_upstream(summary) else None
        content = files.read_run_file(run_dir, path, max_bytes, path=located)
        return content.model_copy(update={"run_id": run_id})

    def locate_file(self, run_id: str, relative: str) -> Path:
        """The file a download sends: found by the rules of ``read_file`` (inside the run folder,
        or where an original entry wrote its results; never the workspace git database) and
        looked at before a single byte goes out, so that a missing file is still an answer."""
        run_dir = self._run_dir(run_id)
        summary = self._raw_summary(run_dir) or {}
        located = self.upstream.resolve_file(run_dir, relative) if _is_upstream(summary) else None
        target = files.resolve_inside(run_dir, relative) if located is None else located
        if not target.exists():
            raise ServiceError("not-found", f"no such file: {relative}", 404)
        if not target.is_file():
            raise ServiceError("bad-request", f"not a file: {relative}", 400)
        return target

    def health(self) -> dict[str, Any]:
        return {
            "service": "era-runner",
            "version": _package_version(),
            "era_commit": ERA_UPSTREAM_COMMIT,
            "python": _python_version(),
            "tasks_dir": str(self.config.tasks_dir),
            "runs_dir": str(self.config.runs_dir),
            "generator": self.config.generator,
            "max_active_runs": self.config.max_active,
            "tasks": len(self.list_tasks()),
            "hostname": platform.node(),
            "gpus": [gpu.model_dump() for gpu in hostinfo.gpu_info()],
            "active_runs": sum(1 for run in self.list_runs() if run.state == "running"),
            "queued_runs": self.queued_count(),
            "capabilities": list(api.CAPABILITIES),
            "upstream": self.entries.source_status(self.upstream_info, fresh=False).model_dump(),
        }


def _run_summary(summary: dict[str, Any], spec: TaskSpec | None) -> api.RunSummary:
    current = view.current_candidate(summary)
    iterations = summary.get("iterations") or {}
    # A run that has not completed shows the leader so far, recomputed from its records (runs written
    # before this rule stored the first leader and never updated it).
    best = summary.get("best") or None
    if summary.get("state") != "completed":
        best = view.leader(summary)
    highest = view.highest_value(summary, spec.primary_metric.direction) if spec else None
    baseline = summary.get("baseline") or None
    return api.RunSummary(
        run_id=summary.get("run_id") or "",
        task_id=summary.get("task_id") or "",
        label=summary.get("label") or summary.get("requested_label") or "",
        state=summary.get("state") or "running",
        created_at=summary.get("created_at") or "",
        updated_at=summary.get("updated_at") or "",
        iterations=api.IterationProgress(
            completed=int(iterations.get("completed") or 0),
            total=1 if iterations.get("total") is None else int(iterations["total"]),
        ),
        candidates=api.CandidateCounts(**view.candidate_counts(summary)),
        best=_best(best) if best else None,
        current=api.CurrentCandidate(
            candidate_id=current["candidate_id"],
            iteration=int(current["iteration"]),
            state=current["state"],
            epoch=current.get("epoch"),
            epochs=current.get("epochs"),
        )
        if current
        else None,
        baseline_value=baseline.get("value") if baseline else None,
        highest=_best(highest) if highest else None,
        generator=summary.get("generator") or "",
        error=summary.get("error"),
    )


def _best(entry: dict[str, Any] | None) -> api.BestCandidate | None:
    if not entry or entry.get("candidate_id") is None:
        return None
    return api.BestCandidate(
        candidate_id=entry["candidate_id"],
        iteration=int(entry.get("iteration") or 0),
        value=entry.get("value"),
        guards_passed=entry.get("guards_passed") is not False,
    )


def _candidate_detail(run_id: str, detail: dict[str, Any], folder: Path) -> api.CandidateDetail:
    def text(name: str) -> str:
        path = folder / name
        return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else ""

    attempts = []
    if detail.get("attempt_id"):
        log_path = f"candidates/{detail['candidate_id']}/run.log"
        attempts.append(
            api.AttemptInfo(
                attempt_id=detail["attempt_id"], log_path=log_path if (folder / "run.log").is_file() else None
            )
        )
    return api.CandidateDetail(
        run_id=run_id,
        candidate_id=detail["candidate_id"],
        iteration=int(detail.get("iteration") or 0),
        parent_id=detail.get("parent_id"),
        state=detail.get("state") or "queued",
        hypothesis=detail.get("hypothesis") or "",
        changes=list(detail.get("changes") or []),
        program=text("program.py"),
        program_path=detail.get("program_path") or "",
        program_hash=detail.get("program_hash") or "",
        diff_vs_parent=text("diff_vs_parent.patch"),
        diff_vs_baseline=text("diff_vs_baseline.patch"),
        metrics=dict(detail.get("metrics") or {}),
        primary_metric=detail.get("primary_metric") or "",
        primary_value=detail.get("primary_value"),
        search_score=detail.get("search_score"),
        guards=[api.GuardVerdict(**g) for g in detail.get("guards") or []],
        commit=detail.get("commit"),
        config=dict(detail.get("config") or {}),
        seed=(detail.get("config") or {}).get("seed"),
        attempts=attempts,
        artifacts=[api.ArtifactRef(**a) for a in detail.get("artifacts") or []],
        model=detail.get("model") or "",
        cached=bool(detail.get("cached")),
        score_reason=detail.get("score_reason") or "",
        epoch=detail.get("epoch"),
        epochs=detail.get("epochs"),
        failure=api.FailureInfo(**detail["failure"]) if detail.get("failure") else None,
        log_tail=detail.get("log_tail") or "",
        started_at=detail.get("started_at"),
        finished_at=detail.get("finished_at"),
    )


def _package_version() -> str:
    try:
        return package_version("era-runner")
    except PackageNotFoundError:
        return __version__


def _python_version() -> str:
    return platform.python_version()

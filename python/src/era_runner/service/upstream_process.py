"""Original entries on the service side: starting a run, reading it back, stopping it.

The work itself is done by one supervisor process per run (``era_runner.upstream_worker``).
This module decides what a run is (its plan), starts the supervisor, and turns the files of
a run into what the API returns. ``RunManager`` delegates here for runs whose ``source`` is
``upstream``; the queue and the slot limit are shared with the plugin's own runs.
"""

from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Mapping
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from era_runner import process_tree
from era_runner.engine.eventlog import read_json, write_json
from era_runner.engine.run import new_run_id
from era_runner.process_tree import RUN_MARKER
from era_runner.protocol import api_models as api
from era_runner.protocol import entry_spec as spec
from era_runner.protocol.entry_spec import (
    EntryDescriptor,
    EntryRequestError,
    LaunchPlan,
    LoadedEntry,
    PlannedInput,
    read_metric,
)
from era_runner.service.entries import EntryRegistry, Upstream, source_version
from era_runner.service.files import ServiceError, resolve_inside
from era_runner.upstream_record import (
    CHECK_FILE,
    ENTRY_FILE,
    LAUNCH_FILE,
    LOG_FILE,
    PLAN_FILE,
    PROCESS_FILE,
    REQUEST_FILE,
    REQUESTS_DIR,
    RESULTS_DIR,
    RUN_FILES,
    SOURCE,
    STDIN_FILE,
    SUPERVISOR_FILE,
    SUPERVISOR_LOG,
    SUPERVISOR_MENTION,
    WORK_DIR,
    finish,
    read_summary,
    tail,
    touch_stop,
)

LOG_TAIL_BYTES = 16_384

# A look that finds no process of a 'running' run is not a verdict by itself: a record can be
# unreadable for an instant (another program holds the file). The run is ended only when a
# second look, this much later, finds nothing either.
GONE_CONFIRM_SEC = 1.0
# Nor while the run is this new: a supervisor that is still starting has written nothing yet,
# and a launch record names a process that may be gone while its supervisor is not. Starting
# takes a third of a second on a quiet machine and was seen to take more than eight on a loaded
# one, so only a run that had real time to come up is judged by what is missing.
START_GRACE_SEC = 30.0


def _named(prefix: str, relative: str) -> str:
    """How a file of the output folder is named in ``files.get``."""
    return f"{prefix}/{relative}".replace("\\", "/")


class UpstreamRuns:
    def __init__(
        self,
        *,
        runs_dir: Path,
        registry: EntryRegistry,
        upstream: Upstream,
        clock: Callable[[], str],
    ) -> None:
        self.runs_dir = runs_dir
        self.registry = registry
        self.upstream = upstream
        self._clock = clock
        # Creating, launching and declaring a run dead never interleave.
        self.lock = threading.RLock()
        # The supervisors this service started and has not collected yet, by run id. A process
        # that ended stays a zombie until its parent collects it, and a zombie still has a pid.
        # While a handle is here and its process has not ended, that supervisor is alive,
        # whatever a record says.
        self._spawned: dict[str, subprocess.Popen[bytes]] = {}
        # When each running run was first found without any live process (see GONE_CONFIRM_SEC).
        self._gone_since: dict[str, float] = {}
        # How the supervisors that ended exited, by run id: a run that ends without a final
        # record says so.
        self._exited: dict[str, int] = {}
        self._monotonic = time.monotonic

    def reap(self) -> None:
        """Collects the supervisors this service started that have ended."""
        with self.lock:
            for run_id, process in list(self._spawned.items()):
                code = process.poll()
                if code is not None:
                    del self._spawned[run_id]
                    self._exited[run_id] = code

    # ---- starting ----------------------------------------------------------------------------

    def _values(self, entry: LoadedEntry, run_dir: Path) -> dict[str, str]:
        """The placeholders of the descriptor for this run, ``work_dir`` included: the copy of
        the tree for an official entry, else the entry's own working folder."""
        launch = entry.descriptor.launch
        if launch is None:
            raise ServiceError("entry-not-ready", f"entry {entry.id!r} cannot be started from here", 409)
        values = self.registry.values(entry, self.upstream, self.runs_dir, run_id=run_dir.name, run_dir=str(run_dir))
        if launch.workspace == "copy":
            work: Path = run_dir / WORK_DIR
        else:
            folder = Path(spec.expand(launch.cwd, values))
            work = folder if folder.is_absolute() else Path(values["root"], folder)
        values["work_dir"] = str(work)
        return values

    @staticmethod
    def _check_files(descriptor: EntryDescriptor, plan: LaunchPlan) -> None:
        """A file input has to be there, and not be larger than the entry takes, before a run
        is made for it."""
        limits = {item.id: item.max_bytes for item in descriptor.inputs}
        for item in plan.files:
            if item.kind != "copy":
                continue
            source = Path(item.source).expanduser()
            if not source.is_file():
                raise ServiceError(
                    "bad-request",
                    f'input "{item.input_id}": there is no file at {item.source} on this machine',
                    400,
                )
            limit = limits.get(item.input_id)
            size = source.stat().st_size
            if limit is not None and size > limit:
                raise ServiceError(
                    "too-large",
                    f'input "{item.input_id}": {source} is {size} bytes; this input takes at most {limit}',
                    413,
                )

    def create(self, entry: LoadedEntry, body: api.StartEntryRequest, *, queued: bool) -> tuple[str, bool]:
        """The run id of a start, and whether it is new. A request id seen before gives the run
        that request started, whatever its state, instead of a second run. ``queued`` is what
        the run says until a slot is given."""
        descriptor = entry.descriptor
        with self.lock:
            known = self.by_request(body.request_id)
            if known is not None and (self.runs_dir / known).is_dir():
                return known, False
            launch = descriptor.launch
            assert launch is not None  # guarded by the caller (a launchable entry)
            run_id = new_run_id(descriptor.entry_id)
            run_dir = self.runs_dir / run_id
            values = self._values(entry, run_dir)
            try:
                plan = spec.plan_launch(descriptor, body.inputs, values)
            except EntryRequestError as error:
                raise ServiceError(error.code, error.message, error.status) from None
            self._check_files(descriptor, plan)
            copy = launch.workspace == "copy"
            work = Path(values["work_dir"])
            cwd = Path(plan.cwd) if Path(plan.cwd).is_absolute() else work / plan.cwd
            output_dir = Path(plan.output_dir)
            now = self._clock()
            run_dir.mkdir(parents=True, exist_ok=False)
            write_json(
                run_dir / REQUEST_FILE,
                {
                    "source": SOURCE,
                    "entry_id": descriptor.entry_id,
                    "request_id": body.request_id,
                    "label": body.label,
                    "inputs": {record.id: record.as_dict() for record in plan.inputs},
                    "requested_at": now,
                    "entry_version": source_version(descriptor),
                    "entry_file": str(entry.path),
                    "entry_origin": entry.origin,
                },
            )
            write_json(run_dir / ENTRY_FILE, descriptor.model_dump(mode="json"))
            write_json(run_dir / PLAN_FILE, self._plan_doc(run_id, entry, plan, values, cwd, output_dir))
            if plan.stdin is not None:
                (run_dir / STDIN_FILE).write_bytes(plan.stdin)
            write_json(
                run_dir / "summary.json",
                {
                    "schema_version": 1,
                    "run_id": run_id,
                    "source": SOURCE,
                    "task_id": descriptor.entry_id,
                    "entry_id": descriptor.entry_id,
                    "label": body.label,
                    "state": "queued" if queued else "running",
                    "created_at": now,
                    "updated_at": now,
                    "started_at": None,
                    "finished_at": None,
                    "exit_code": None,
                    "error": None,
                    "failure": "",
                    "request_id": body.request_id,
                    "output_dir": str(output_dir),
                    "work_dir": str(work) if copy else "",
                    "entry_version": source_version(descriptor),
                },
            )
            if body.request_id:
                write_json(self.runs_dir / REQUESTS_DIR / body.request_id, {"run_id": run_id})
            return run_id, True

    def _plan_doc(
        self,
        run_id: str,
        entry: LoadedEntry,
        plan: LaunchPlan,
        values: dict[str, str],
        cwd: Path,
        output_dir: Path,
    ) -> dict[str, Any]:
        """What the supervisor executes. It carries no credential: the entry reads its own."""
        descriptor = entry.descriptor
        launch = descriptor.launch
        assert launch is not None
        copy = launch.workspace == "copy"
        verify = None
        if descriptor.source.kind == "official":
            verify = {
                "tool": str(self.upstream.tool),
                "tree": str(self.upstream.tree),
                "manifest": str(self.upstream.manifest),
            }
        return {
            "run_id": run_id,
            "entry_id": descriptor.entry_id,
            "argv": plan.argv,
            "cwd": str(cwd),
            "source_root": values["root"],
            "work_dir": values["work_dir"] if copy else "",
            "copy": {"from": values["root"], "paths": list(launch.copy_paths)} if copy else None,
            "env": {
                **{key: spec.expand(template, values) for key, template in descriptor.env.items()},
                RUN_MARKER: run_id,
            },
            "stdin_file": STDIN_FILE if plan.stdin is not None else "",
            "files": [
                {
                    "kind": item.kind,
                    "input_id": item.input_id,
                    "source": item.source,
                    "target": item.target,
                    "text": item.data.decode("utf-8") if item.kind == "write" else "",
                }
                for item in plan.files
            ],
            "output_dir": str(output_dir),
            "verify": verify,
            "interpreter": self.registry.interpreter_of(entry),
        }

    def by_request(self, request_id: str) -> str | None:
        """The run a request id started, if any."""
        if not request_id:
            return None
        record = read_json(self.runs_dir / REQUESTS_DIR / request_id)
        run_id = (record or {}).get("run_id")
        return str(run_id) if run_id else None

    def launch(self, run_dir: Path) -> bool:
        """Starts the supervisor of a run. A run whose supervisor cannot be started is ended
        right here, so it holds no slot and still says why."""
        with self.lock:
            if (run_dir / LAUNCH_FILE).is_file():
                return False  # never twice, whatever asked
            self.reap()
            command = [sys.executable, "-m", "era_runner.upstream_worker", "--run-dir", str(run_dir)]
            options: dict[str, Any] = {}
            if os.name == "nt":
                options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
            else:
                options["start_new_session"] = True
            try:
                with (run_dir / SUPERVISOR_LOG).open("ab") as sink:
                    process = subprocess.Popen(
                        command,
                        stdin=subprocess.DEVNULL,
                        stdout=sink,
                        stderr=subprocess.STDOUT,
                        cwd=str(run_dir),
                        env=os.environ.copy(),
                        close_fds=True,
                        **options,
                    )
            except OSError as error:
                message = f"cannot start the supervisor: {error}"
                finish(
                    run_dir,
                    state="failed",
                    failure="launch",
                    reason=message,
                    exit_code=None,
                    at=self._clock(),
                )
                (run_dir / SUPERVISOR_LOG).write_bytes(message.encode("utf-8"))
                return False
            self._spawned[run_dir.name] = process
            write_json(
                run_dir / LAUNCH_FILE,
                {**process_tree.identity_of(process.pid), "started_at": self._clock(), "command": command},
            )
            return True

    # ---- reading back ------------------------------------------------------------------------

    def supervisor_alive(self, run_dir: Path) -> bool:
        """Whether the run's supervisor still runs. One this service started is asked through
        the handle held for it: that cannot be wrong while it is still starting and has
        written nothing yet, and does not depend on a file being readable. Any other (a run
        taken over after a restart) is known by its records."""
        started = self._spawned.get(run_dir.name)
        if started is not None and started.poll() is None:
            return True
        return process_tree.record_alive(run_dir, SUPERVISOR_FILE, LAUNCH_FILE, must_mention=SUPERVISOR_MENTION)

    def _still_coming_up(self, run_dir: Path, summary: Mapping[str, Any]) -> bool:
        """Whether the run was launched too recently for a missing process to mean anything:
        a supervisor that is only slow to start has written nothing yet."""
        launched = read_json(run_dir / LAUNCH_FILE) or {}
        stamps = [summary.get("created_at"), launched.get("started_at")]
        try:
            born = max(datetime.fromisoformat(str(value)) for value in stamps if value)
            age = datetime.fromisoformat(self._clock()) - born
        except (TypeError, ValueError):
            return False  # no telling when it started: judge it as it is
        return age < timedelta(seconds=START_GRACE_SEC)

    def reconcile(self, summary: dict[str, Any], run_dir: Path) -> dict[str, Any]:
        """What the files alone cannot say: whether a 'running' run still has a process."""
        if summary.get("state") != "running":
            self._exited.pop(run_dir.name, None)  # the run ended with a record of its own
            return summary
        with self.lock:
            self.reap()
            if self.supervisor_alive(run_dir) or process_tree.record_alive(run_dir, PROCESS_FILE):
                self._gone_since.pop(run_dir.name, None)
                return summary
            fresh = read_summary(run_dir) or summary
            if fresh.get("state") != "running":
                return fresh  # the supervisor ended it a moment ago
            first = self._gone_since.setdefault(run_dir.name, self._monotonic())
            if self._monotonic() - first < GONE_CONFIRM_SEC or self._still_coming_up(run_dir, fresh):
                return summary  # found nothing once, or the run is too new for that to mean anything
            del self._gone_since[run_dir.name]
            code = self._exited.pop(run_dir.name, None)
            how = f" (its supervisor exited with code {code})" if code is not None else ""
            message = (
                "interrupted: the entry's process and its supervisor are gone and no final record was written" + how
            )
            return finish(
                run_dir, state="failed", failure="interrupted", reason=message, exit_code=None, at=self._clock()
            )

    def stop(self, run_dir: Path) -> bool:
        """Ends a running entry. The supervisor watches for the marker and ends the process
        tree itself; when no supervisor is left, it is ended from here."""
        with self.lock:
            summary = read_summary(run_dir) or {}
            if summary.get("state") != "running":
                return False
            touch_stop(run_dir)
            if not self.supervisor_alive(run_dir):
                if process_tree.record_alive(run_dir, PROCESS_FILE):
                    pid = (read_json(run_dir / PROCESS_FILE) or {}).get("pid")
                    if isinstance(pid, int):
                        process_tree.terminate_tree(pid, run_dir.name)
                finish(
                    run_dir,
                    state="stopped",
                    failure="stopped",
                    reason="stopped by the user",
                    exit_code=None,
                    at=self._clock(),
                )
            return True

    def cancel_queued(self, run_dir: Path) -> bool:
        """A run still waiting for a slot is given up: its place in line is free again."""
        with self.lock:
            summary = read_summary(run_dir) or {}
            if summary.get("state") != "queued":
                return False
            finish(
                run_dir,
                state="stopped",
                failure="cancelled",
                reason="cancelled before a slot was given",
                exit_code=None,
                at=self._clock(),
            )
            return True

    def resolve_file(self, run_dir: Path, relative: str) -> Path:
        """Where ``files.get`` reads: the run folder, with ``results/…`` standing for the
        entry's output folder wherever the entry put it."""
        plan = read_json(run_dir / PLAN_FILE) or {}
        output_dir = plan.get("output_dir")
        pure = relative.replace("\\", "/")
        external = output_dir and not Path(output_dir).is_relative_to(run_dir)
        if external and (pure == RESULTS_DIR or pure.startswith(f"{RESULTS_DIR}/")):
            rest = pure[len(RESULTS_DIR) :].lstrip("/")
            if not rest:
                raise ServiceError("bad-request", f"not a file: {relative}", 400)
            return resolve_inside(Path(output_dir), rest)
        return resolve_inside(run_dir, relative)

    def to_api(self, summary: dict[str, Any]) -> api.RunSummary:
        return api.RunSummary(
            run_id=summary.get("run_id") or "",
            task_id=summary.get("task_id") or summary.get("entry_id") or "",
            label=summary.get("label") or "",
            state=summary.get("state") or "running",
            created_at=summary.get("created_at") or "",
            updated_at=summary.get("updated_at") or "",
            iterations=None,
            candidates=None,
            source=SOURCE,
            entry_id=summary.get("entry_id"),
            exit_code=summary.get("exit_code"),
            error=summary.get("error"),
        )

    def detail(self, run_id: str, run_dir: Path, summary: dict[str, Any]) -> api.UpstreamRunDetail:
        request = read_json(run_dir / REQUEST_FILE) or {}
        plan = read_json(run_dir / PLAN_FILE) or {}
        descriptor = EntryDescriptor.model_validate(read_json(run_dir / ENTRY_FILE))
        entry = LoadedEntry(
            descriptor, Path(request.get("entry_file") or ""), str(request.get("entry_origin") or "user")
        )
        values = self.registry.values(entry, self.upstream, self.runs_dir)
        records = list((request.get("inputs") or {}).values())
        launch_plan = LaunchPlan(
            argv=[str(item) for item in plan.get("argv") or []],
            cwd=str(plan.get("cwd") or ""),
            output_dir=str(plan.get("output_dir") or ""),
            inputs=[
                PlannedInput(**{key: record.get(key) for key in PlannedInput.__dataclass_fields__})
                for record in records
            ],
        )
        shown = spec.argv_text(launch_plan)
        output_dir = Path(plan.get("output_dir") or run_dir / RESULTS_DIR)
        artifacts: list[api.UpstreamArtifact] = []
        for name in RUN_FILES:
            if (run_dir / name).is_file():
                artifacts.append(api.UpstreamArtifact(path=name, size_bytes=(run_dir / name).stat().st_size))
        # How a file of the output folder is named in ``files.get``: by its place in the run
        # folder, or as ``results/…`` when the entry wrote somewhere else.
        external = not output_dir.is_relative_to(run_dir)
        prefix = RESULTS_DIR if external else output_dir.relative_to(run_dir).as_posix()
        files: list[tuple[str, int]] = []
        more = False
        groups: dict[str, list[str]] = {}
        if output_dir.is_dir():
            # What the entry declared is listed first; bytecode caches never are.
            files, more, groups = spec.list_artifacts(descriptor, output_dir, api.ARTIFACT_LIMIT - len(artifacts))
        # A group's files and a metric's source are named the way ``artifacts`` names them, so
        # each can be opened with the same path.
        groups = {group: [_named(prefix, name) for name in names] for group, names in groups.items()}
        artifacts += [api.UpstreamArtifact(path=_named(prefix, relative), size_bytes=size) for relative, size in files]
        metrics = []
        for metric in descriptor.metrics:
            value, samples, problem = read_metric(metric.source, output_dir)
            metrics.append(
                api.MetricValue(
                    id=metric.id,
                    label=metric.label,
                    direction=metric.direction,
                    unit=metric.unit,
                    value=value,
                    values=[
                        api.MetricSample(**{**sample, "path": _named(prefix, sample["file"])}) for sample in samples
                    ],
                    problem=problem,
                )
            )
        process = read_json(run_dir / PROCESS_FILE) or {}
        # What the service wrote when it started the supervisor, completed by what the supervisor
        # wrote about itself.
        supervisor = {**(read_json(run_dir / LAUNCH_FILE) or {}), **(read_json(run_dir / SUPERVISOR_FILE) or {})}
        log = run_dir / LOG_FILE
        side_log = run_dir / SUPERVISOR_LOG
        return api.UpstreamRunDetail(
            run_id=run_id,
            entry_id=descriptor.entry_id,
            entry_title=descriptor.title,
            source=api.EntrySourceView(
                kind=descriptor.source.kind,
                commit=descriptor.source.commit,
                label=descriptor.source.label,
                version=source_version(descriptor),
            ),
            origin=entry.origin,
            label=str(summary.get("label") or ""),
            state=summary.get("state") or "running",
            created_at=str(summary.get("created_at") or ""),
            updated_at=str(summary.get("updated_at") or ""),
            started_at=process.get("started_at") or summary.get("started_at"),
            finished_at=summary.get("finished_at"),
            exit_code=summary.get("exit_code"),
            error=summary.get("error"),
            failure=str(summary.get("failure") or ""),
            request_id=str(summary.get("request_id") or ""),
            inputs=[api.InputRecord(**record) for record in records],
            command=shown,
            cwd=str(plan.get("cwd") or ""),
            work_dir=str(summary.get("work_dir") or ""),
            output_dir=str(plan.get("output_dir") or ""),
            interpreter=str(plan.get("interpreter") or ""),
            credential=self.registry.credential(entry, values),
            source_check=self._source_check(run_dir),
            process=api.ProcessInfo(
                pid=process.get("pid"),
                create_time=process.get("create_time"),
                command=shown if process else [],
                cwd=str(process.get("cwd") or ""),
                interpreter=str(process.get("interpreter") or ""),
                started_at=process.get("started_at"),
                finished_at=process.get("finished_at"),
                exit_code=process.get("exit_code"),
            ),
            supervisor=api.ProcessInfo(
                pid=supervisor.get("pid"),
                create_time=supervisor.get("create_time"),
                command=[str(item) for item in supervisor.get("command") or []],
                started_at=supervisor.get("started_at"),
                finished_at=supervisor.get("finished_at"),
                exit_code=supervisor.get("exit_code"),
            ),
            log_path=LOG_FILE if log.is_file() else "",
            log_tail=tail(log, LOG_TAIL_BYTES) if log.is_file() else "",
            supervisor_log_tail=tail(side_log, LOG_TAIL_BYTES) if side_log.is_file() else "",
            artifacts=artifacts,
            artifacts_truncated=more,
            artifact_groups=groups,
            metrics=metrics,
        )

    @staticmethod
    def _source_check(run_dir: Path) -> api.SourceCheck | None:
        report = read_json(run_dir / CHECK_FILE)
        if report is None:
            return None
        return api.SourceCheck(
            ok=report.get("ok"),
            commit=str(report.get("commit") or ""),
            root_tree=str(report.get("root_tree") or ""),
            entries=int(report.get("entries") or 0),
            mode_check=str(report.get("mode_check") or ""),
            problems=len(report.get("problems") or []),
            report_path=CHECK_FILE,
        )

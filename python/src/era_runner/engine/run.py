"""The search engine (D1): the vendored ``futs.search`` with two observed callbacks.

Upstream ``futs.search`` is never modified. Everything the dashboard and the tools need is
observed through the two callbacks it calls:

- ``generate_fn(problem, parent_solution, parent_score)`` is called right after FUTS picked a
  parent. The observer recomputes the PUCT table on a mirror of the tree with the upstream pure
  functions, checks that the mirror agrees with the parent upstream actually chose, and records
  the selection.
- ``execute_fn(problem, solution)`` scores the child. The observer runs it, evaluates it, maps the
  metrics to a search score (D2) and records everything. It never raises: an exception here would
  end the whole search.

Also implemented here: D3 the last error log goes back to the generator, D4 a program whose hash
was already evaluated is not executed again, and rule 11 a failed candidate gets the finite
``failure_score`` and stays in the tree.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from era_runner import __version__
from era_runner.engine import view
from era_runner.engine.adapters.registry import build_evaluator, build_runner, prepare_environment
from era_runner.engine.diff import unified_diff
from era_runner.engine.errors import RunStopped, TaskNotReady
from era_runner.engine.eventlog import EventLog, RunStore, write_json
from era_runner.engine.generators import validate_program
from era_runner.engine.interfaces import (
    Evaluator,
    GenerationContext,
    Generator,
    Progress,
    Runner,
)
from era_runner.engine.scoring import CandidateFailure, search_score
from era_runner.protocol import events as ev
from era_runner.protocol.task_spec import LoadedTask
from era_runner.vendor.era import ERA_UPSTREAM_COMMIT
from era_runner.vendor.era import futs as era_futs

GENERATION_ATTEMPTS = 3
PROGRESS_MIN_INTERVAL_SEC = 1.0
LOG_TAIL_FOR_PROMPT = 2000


class RunOptions:
    """Per-run settings that override or complete the task's search budget."""

    def __init__(
        self,
        *,
        run_id: str | None = None,
        iterations: int | None = None,
        c_puct: float | None = None,
        label: str = "",
        baseline_only: bool = False,
    ) -> None:
        self.run_id = run_id
        self.iterations = iterations
        self.c_puct = c_puct
        self.label = label
        # Evaluate the baseline program and stop: what a task validation runs. No model is involved.
        self.baseline_only = baseline_only


def new_run_id(task_id: str, now: datetime | None = None) -> str:
    """A run id that is safe on the wire: ``YYYYMMDD-HHMMSS-<task>-<4 hex>``."""
    stamp = (now or datetime.now(UTC)).astimezone().strftime("%Y%m%d-%H%M%S")
    return f"{stamp}-{task_id}-{uuid.uuid4().hex[:4]}"


def program_hash(program: str) -> str:
    """Identity of a program for the score cache: normalized newlines, trimmed trailing spaces."""
    normalized = "\n".join(line.rstrip() for line in program.replace("\r\n", "\n").split("\n")).strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def generator_name_of(generator: Generator) -> str:
    """What to record as the generator: the model id when there is one, else the class."""
    config = getattr(generator, "config", None)
    model = getattr(config, "model", None)
    return str(model) if model else type(generator).__name__


def execute_run(
    task: LoadedTask,
    *,
    runs_dir: Path,
    generator: Generator,
    options: RunOptions | None = None,
    stop: Callable[[], bool] | None = None,
    on_event: Callable[[ev.Event], None] | None = None,
) -> dict[str, Any]:
    """Runs one search and returns its summary. Failures end up in the event log, never in a traceback."""
    return _Engine(
        task, runs_dir=runs_dir, generator=generator, options=options or RunOptions(), stop=stop, on_event=on_event
    ).run()


def _now() -> str:
    return datetime.now(UTC).isoformat()


class _Pending:
    """The child upstream has just been handed and is about to execute."""

    __slots__ = ("index", "parent_index", "solution", "score")

    def __init__(self, index: int, parent_index: int, solution: era_futs.Solution) -> None:
        self.index = index
        self.parent_index = parent_index
        self.solution = solution
        self.score = 0.0


class GitWorkspace:
    """The run's code history: one commit per candidate. Best effort — git is optional."""

    def __init__(self, root: Path) -> None:
        self.root = root
        root.mkdir(parents=True, exist_ok=True)
        (root / ".gitignore").write_text("job.json\npredictions.npy\nrun.log\n__pycache__/\n", encoding="utf-8")
        # ERA_NO_GIT=1 turns the history off (tests that do not care about commits run much faster).
        self.enabled = not os.environ.get("ERA_NO_GIT") and (
            self._git("init", "-q")
            and self._git("config", "user.email", "era-runner@local")
            and self._git("config", "user.name", "era-runner")
            and self._git("config", "core.autocrlf", "false")
        )

    def commit(self, message: str) -> str | None:
        if not self.enabled:
            return None
        self._git("add", "-A")
        if not self._git("commit", "-q", "-m", message):
            return None
        result = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=self.root, capture_output=True, text=True, check=False
        )
        return result.stdout.strip() or None

    def _git(self, *args: str) -> bool:
        return (
            subprocess.run(["git", *args], cwd=self.root, capture_output=True, text=True, check=False).returncode == 0
        )


class _Engine:
    def __init__(
        self,
        task: LoadedTask,
        *,
        runs_dir: Path,
        generator: Generator,
        options: RunOptions,
        stop: Callable[[], bool] | None,
        on_event: Callable[[ev.Event], None] | None,
    ) -> None:
        self.task = task
        self.spec = task.spec
        self.runs_dir = runs_dir
        self.generator = generator
        self.options = options
        self.generator_name = generator_name_of(generator)
        self._stop = stop
        self._on_event = on_event
        self.iterations = 0 if options.baseline_only else (options.iterations or self.spec.search.num_iterations)
        self.c_puct = options.c_puct if options.c_puct is not None else self.spec.search.c_puct
        self.run_id = options.run_id or new_run_id(self.spec.id)
        self.store = RunStore(runs_dir / self.run_id)
        # candidate id -> in-memory record (also written to candidates/<id>/detail.json)
        self.records: dict[str, dict[str, Any]] = {}
        # program hash -> record of the completed candidate that first had it (D4)
        self.score_by_hash: dict[str, dict[str, Any]] = {}
        # mirror of upstream's node list: same order, same scores, same visit counts
        self.mirror: list[era_futs.Node] = []
        # id(Solution) -> candidate id (strong references keep the ids valid)
        self.identity: dict[int, str] = {}
        self.pending: _Pending | None = None
        self.summary: dict[str, Any] = {
            **view.empty_summary(),
            "task_id": self.spec.id,
            "task_dir": str(self.task.dir),
            "label": options.label,
            "primary_metric": self.spec.primary_metric.name,
            "direction": self.spec.primary_metric.direction,
            "unit": self.spec.primary_metric.unit,
            "generator": self.generator_name,
            "era_commit": ERA_UPSTREAM_COMMIT,
        }
        self.baseline_program = ""
        self.research_materials: list[str] = []
        self.log: EventLog
        self.workspace: GitWorkspace
        self.runner: Runner
        self.evaluator: Evaluator
        self.problem: era_futs.Problem

    # ---- lifecycle ---------------------------------------------------------------------------

    def run(self) -> dict[str, Any]:
        blockers = self.spec.blockers(self.task.dir)
        if blockers:
            raise TaskNotReady("; ".join(blockers))
        prepare_environment(self.task, self.runs_dir)

        self.store.root.mkdir(parents=True, exist_ok=True)
        self.log = EventLog(self.store.events_path, self.run_id)
        self.baseline_program = (self.task.dir / self.spec.problem.initial_solution).read_text(encoding="utf-8")
        self.research_materials = [
            (self.task.dir / name).read_text(encoding="utf-8") for name in self.spec.problem.research_materials
        ]
        write_json(self.store.root / "run.json", self._run_record())

        self.workspace = GitWorkspace(self.store.workspace)
        self.runner = build_runner(self.task, runs_dir=self.runs_dir, stop=self._stop_requested)
        self.evaluator = build_evaluator(self.task, runs_dir=self.runs_dir, stop=self._stop_requested)
        self.problem = era_futs.Problem(self._problem_text())

        self._emit(
            "run.created",
            ev.RunCreatedData(
                task_id=self.spec.id,
                num_iterations=self.iterations,
                c_puct=self.c_puct,
                era_commit=ERA_UPSTREAM_COMMIT,
                generator=self.generator_name,
                config_hash=program_hash(json.dumps(self.spec.model_dump(mode="json"), sort_keys=True)),
            ),
        )

        baseline = era_futs.Solution(self.baseline_program)
        self.identity[id(baseline)] = "C00"
        try:
            record = self._execute("C00", 0, None, baseline, is_baseline=True)
        except RunStopped:
            self._emit("run.stopped", ev.RunStoppedData(reason="stopped before the baseline finished", by="user"))
            return self._finish()
        if record["state"] != "completed":
            failure = record.get("failure") or {}
            self._emit(
                "run.error",
                ev.RunErrorData(message=f"the baseline program failed: {failure.get('reason', 'unknown')}", fatal=True),
            )
            return self._finish()

        self.mirror.append(era_futs.Node(index=0, parent_index=None, solution=baseline, score=record["search_score"]))
        if self.options.baseline_only:
            self._emit(
                "run.completed",
                ev.RunCompletedData(
                    best_id="C00",
                    best_value=record["value"] if record["value"] is not None else 0.0,
                    iterations_completed=0,
                ),
            )
            return self._finish()
        try:
            best, _ = era_futs.search(
                problem=self.problem,
                initial_solution=baseline,
                initial_score=record["search_score"],
                generate_fn=self._on_generate,
                execute_fn=self._on_execute,
                num_iterations=self.iterations,
                c_puct=self.c_puct,
            )
            self._sync()
            best_id = self.identity.get(id(best), "C00")
            best_record = self.records[best_id]
            self._emit(
                "run.completed",
                ev.RunCompletedData(
                    best_id=best_id,
                    best_value=best_record["value"] if best_record["value"] is not None else 0.0,
                    iterations_completed=len(self.mirror) - 1,
                ),
            )
        except RunStopped:
            self._emit("run.stopped", ev.RunStoppedData(reason="stopped by user", by="user"))
        except Exception as error:  # the search itself failed: record it and keep the log intact
            self._emit("run.error", ev.RunErrorData(message=f"{type(error).__name__}: {error}", fatal=True))
        return self._finish()

    def _finish(self) -> dict[str, Any]:
        self._write_summary()
        self.log.close()
        return self.summary

    def _run_record(self) -> dict[str, Any]:
        return {
            "run_id": self.run_id,
            "task_id": self.spec.id,
            "task_dir": str(self.task.dir),
            "task": self.spec.model_dump(mode="json"),
            "label": self.options.label,
            "created_at": _now(),
            "era_commit": ERA_UPSTREAM_COMMIT,
            "era_runner_version": __version__,
            "generator": self.generator_name,
            "iterations": self.iterations,
            "c_puct": self.c_puct,
        }

    def _problem_text(self) -> str:
        description = (self.task.dir / self.spec.problem.description_file).read_text(encoding="utf-8")
        contract = "\n".join(
            [
                "",
                "",
                "# Program contract",
                *self.spec.contract(),
                f"- Primary metric: `{self.spec.primary_metric.name}`"
                f" ({'higher' if self.spec.primary_metric.direction == 'max' else 'lower'} is better).",
                f"- Time limit per run: {self.spec.executor.budget.timeout_sec or 'none'} seconds.",
            ]
        )
        return description.strip() + contract

    def _rejection(self, program: str) -> str | None:
        """Why a generated program cannot be used. Without an entry point the template decides the content."""
        if program.strip() == "":
            return "the program is empty"
        if self.spec.entry_point == "":
            return None
        return validate_program(program, self.spec.entry_point)

    # ---- the two observed callbacks (D1) ------------------------------------------------------

    def _on_generate(
        self, problem: era_futs.Problem, parent: era_futs.Solution, parent_score: float
    ) -> era_futs.Solution:
        """Called by upstream right after it selected ``parent``."""
        self._sync()
        self._raise_if_stopped()

        parent_index = self._index_of(parent)
        era_futs.compute_rank_scores(self.mirror)
        era_futs.compute_pucts(self.mirror, self.c_puct)
        table = [
            ev.PuctEntry(
                candidate_id=self._cid(node.index),
                rank_score=node.rank_score,
                num_visits=node.num_visits,
                puct=node.puct,
            )
            for node in self.mirror
        ]
        selected = max(self.mirror, key=lambda node: node.puct).index
        if selected != parent_index:
            self._emit(
                "run.error",
                ev.RunErrorData(
                    message=(
                        f"mirror mismatch: the mirror ranked {self._cid(selected)} first,"
                        f" upstream selected {self._cid(parent_index)}"
                    ),
                    fatal=False,
                ),
            )

        iteration = len(self.mirror)  # the child upstream is about to create has this index
        candidate_id = self._cid(iteration)
        self._emit(
            "iteration.started",
            ev.IterationStartedData(
                iteration=iteration, parent_id=self._cid(parent_index), num_nodes=len(self.mirror), puct=table
            ),
        )
        solution = self._generate(candidate_id, iteration, self._cid(parent_index), parent, parent_score)
        self.identity[id(solution)] = candidate_id
        self.pending = _Pending(index=iteration, parent_index=parent_index, solution=solution)
        return solution

    def _on_execute(self, problem: era_futs.Problem, solution: era_futs.Solution) -> float:
        """Called by upstream to score the child. Raises only for a stop."""
        pending = self.pending
        assert pending is not None and pending.solution is solution
        candidate_id = self._cid(pending.index)
        record = self.records[candidate_id]
        if record["state"] == "failed":  # generation failed: an unchanged child, nothing to execute
            pending.score = self.spec.search.failure_score
            return pending.score
        try:
            record = self._execute(candidate_id, pending.index, self._cid(pending.parent_index), solution)
        except RunStopped:
            self.pending = None
            raise
        pending.score = record["search_score"] if record["state"] == "completed" else self.spec.search.failure_score
        return pending.score

    def _sync(self) -> None:
        """Applies what upstream did after the last execute: append the child, back-propagate its visit."""
        pending = self.pending
        if pending is None:
            return
        node = era_futs.Node(
            index=pending.index, parent_index=pending.parent_index, solution=pending.solution, score=pending.score
        )
        self.mirror.append(node)
        era_futs.backpropagate_visit(self.mirror, node)
        self.pending = None
        leader = self._leader()
        self._emit(
            "iteration.completed",
            ev.IterationCompletedData(
                iteration=pending.index,
                candidate_id=self._cid(pending.index),
                best_id=leader["candidate_id"],
                best_value=leader["value"],
            ),
        )

    # ---- generating a child (D3, D10) ---------------------------------------------------------

    def _generate(
        self, candidate_id: str, iteration: int, parent_id: str, parent: era_futs.Solution, parent_score: float
    ) -> era_futs.Solution:
        record = self.records.setdefault(candidate_id, self._new_record(candidate_id, iteration, parent_id))
        parent_record = self.records.get(parent_id, {})
        primary = self.spec.primary_metric
        context = GenerationContext(
            parent_hypothesis=parent_record.get("hypothesis") or None,
            parent_changes=list(parent_record.get("changes") or []),
            parent_metrics={k: v for k, v in (parent_record.get("metrics") or {}).items()},
            parent_guards=list(parent_record.get("guards") or []),
            last_error_log=(parent_record.get("log_tail") or None) if parent_record.get("state") == "failed" else None,
            research_materials=self.research_materials,
            editable=self.spec.editable,
            entry_point=self.spec.entry_point,
            primary_metric=primary.name,
            direction=primary.direction,
        )

        errors: list[str] = []
        for _ in range(GENERATION_ATTEMPTS):
            self._raise_if_stopped()
            try:
                draft = self.generator.draw(self.problem, parent, parent_score, context)
                rejection = self._rejection(draft.program)
                if rejection is None and program_hash(draft.program) == program_hash(parent.program):
                    rejection = "the program is identical to its parent; propose an actual change"
            except RunStopped:
                raise
            except Exception as error:
                errors.append(f"{type(error).__name__}: {error}")
                continue
            if rejection:
                errors.append(rejection)
                continue

            candidate_dir = self.store.candidate_dir(candidate_id)
            candidate_dir.mkdir(parents=True, exist_ok=True)
            (candidate_dir / "program.py").write_text(draft.program, encoding="utf-8")
            (candidate_dir / "diff_vs_parent.patch").write_text(
                unified_diff(
                    parent.program,
                    draft.program,
                    fromfile=f"{parent_id}/{context.editable}",
                    tofile=f"{candidate_id}/{context.editable}",
                ),
                encoding="utf-8",
            )
            (candidate_dir / "diff_vs_baseline.patch").write_text(
                unified_diff(
                    self.baseline_program,
                    draft.program,
                    fromfile=f"C00/{context.editable}",
                    tofile=f"{candidate_id}/{context.editable}",
                ),
                encoding="utf-8",
            )
            (self.workspace.root / context.editable).write_text(draft.program, encoding="utf-8")
            digest = program_hash(draft.program)
            record.update(
                hypothesis=draft.hypothesis,
                changes=list(draft.changes),
                model=draft.model,
                usage=dict(draft.usage),
                program_hash=digest,
                state="queued",
            )
            record["commit"] = self.workspace.commit(
                f"{candidate_id}: {draft.hypothesis.splitlines()[0] if draft.hypothesis else ''}"
            )
            self._emit(
                "candidate.generated",
                ev.CandidateGeneratedData(
                    candidate_id=candidate_id,
                    iteration=iteration,
                    parent_id=parent_id,
                    hypothesis=draft.hypothesis,
                    changes=list(draft.changes),
                    program_hash=digest,
                    model=draft.model,
                    usage={k: v for k, v in draft.usage.items() if isinstance(v, int)},
                    attempt=1,
                ),
            )
            return era_futs.Solution(draft.program)

        reason = "generation failed: " + "; ".join(errors)
        record.update(state="failed", failure={"stage": "generate", "reason": reason}, finished_at=_now())
        self._emit(
            "candidate.failed",
            ev.CandidateFailedData(
                candidate_id=candidate_id, iteration=iteration, attempt_id=None, stage="generate", reason=reason
            ),
        )
        # Nothing was generated, so the candidate directory does not exist yet.
        self.store.candidate_dir(candidate_id).mkdir(parents=True, exist_ok=True)
        self._write_detail(record)
        # Upstream needs a solution: an unchanged child, which _on_execute scores at failure_score
        # without executing anything. Raising here would end the whole search (rule 11).
        return era_futs.Solution(parent.program)

    # ---- executing and scoring a candidate (D2, D4) --------------------------------------------

    def _execute(
        self,
        candidate_id: str,
        iteration: int,
        parent_id: str | None,
        solution: era_futs.Solution,
        *,
        is_baseline: bool = False,
    ) -> dict[str, Any]:
        """Runs and scores one candidate; returns its record (``state`` is completed or failed)."""
        record = self.records.setdefault(candidate_id, self._new_record(candidate_id, iteration, parent_id))
        candidate_dir = self.store.candidate_dir(candidate_id)
        candidate_dir.mkdir(parents=True, exist_ok=True)
        if not (candidate_dir / "program.py").exists():
            (candidate_dir / "program.py").write_text(solution.program, encoding="utf-8")
        if is_baseline:
            record.update(
                hypothesis="baseline (the task's initial solution)",
                state="queued",
                program_hash=program_hash(solution.program),
            )
            (self.workspace.root / self.spec.editable).write_text(solution.program, encoding="utf-8")
            # Every later candidate is committed when it is generated; the baseline has no such step.
            record["commit"] = self.workspace.commit("C00: baseline (the task's initial solution)")

        digest = program_hash(solution.program)
        cached = self.score_by_hash.get(digest) if self.spec.search.dedupe_by_program_hash and not is_baseline else None
        if cached is not None:
            record.update(
                state="completed",
                metrics=dict(cached["metrics"]),
                value=cached["value"],
                search_score=cached["search_score"],
                guards=list(cached["guards"]),
                score_reason="score served from the program-hash cache",
                cached=True,
                finished_at=_now(),
            )
            self._emit_scored(record)
            self._write_detail(record)
            return record

        attempts = 1 + self.spec.executor.budget.retries
        for attempt in range(1, attempts + 1):
            self._raise_if_stopped()
            attempt_id = f"{candidate_id}-a{attempt}"
            record.update(attempt_id=attempt_id, started_at=_now())
            outcome = self._attempt(candidate_id, attempt_id, solution, candidate_dir, record)
            if outcome is None:
                return record  # completed (the attempt emitted candidate.evaluated)
            if attempt < attempts:
                continue
            record.update(state="failed", failure=outcome, finished_at=_now())
            self._emit_failed(record, attempt_id)
            self._write_detail(record)
            return record
        raise AssertionError("unreachable")

    def _emit_failed(self, record: dict[str, Any], attempt_id: str | None) -> None:
        """``candidate.failed`` exists from iteration 1 on; a failed baseline is reported by ``run()``."""
        if record["iteration"] == 0:
            return
        failure = record["failure"] or {}
        self._emit(
            "candidate.failed",
            ev.CandidateFailedData(
                candidate_id=record["candidate_id"],
                iteration=record["iteration"],
                attempt_id=attempt_id,
                stage=failure.get("stage", "execute"),
                reason=failure.get("reason", "unknown"),
                log_path=self._log_path(record["candidate_id"]),
                parent_id=record.get("parent_id"),
            ),
        )

    def _attempt(
        self,
        candidate_id: str,
        attempt_id: str,
        solution: era_futs.Solution,
        candidate_dir: Path,
        record: dict[str, Any],
    ) -> dict[str, Any] | None:
        """One execution + evaluation attempt. Returns None on success, else the failure (stage, reason)."""
        started = time.monotonic()
        stage = "execute"
        try:
            self._emit(
                "attempt.started",
                ev.AttemptStartedData(candidate_id=candidate_id, attempt_id=attempt_id, stage="execute"),
            )
            last_progress = 0.0

            def on_progress(progress: Progress) -> None:
                # A new epoch is always worth an event; anything else is rate limited.
                nonlocal last_progress
                moment = time.monotonic()
                if (
                    progress.epoch is not None and progress.epoch != record.get("epoch")
                ) or moment - last_progress >= PROGRESS_MIN_INTERVAL_SEC:
                    last_progress = moment
                    record["epoch"], record["epochs"] = progress.epoch, progress.epochs
                    self._emit(
                        "attempt.progress",
                        ev.AttemptProgressData(
                            candidate_id=candidate_id,
                            attempt_id=attempt_id,
                            epoch=progress.epoch,
                            epochs=progress.epochs,
                            completed=progress.completed,
                            total=progress.total,
                            metrics=dict(progress.metrics),
                            message=progress.message,
                        ),
                    )

            execution = self.runner.run(self.problem, solution, self.spec.executor, candidate_dir, on_progress)
            log_path = candidate_dir / "run.log"
            if not log_path.is_file() and execution.log_tail:
                # A runner that keeps the log to itself (or none at all): the tail is still evidence.
                log_path.write_text(execution.log_tail, encoding="utf-8")
            record["log_tail"] = execution.log_tail[-LOG_TAIL_FOR_PROMPT:]
            self._emit(
                "attempt.finished",
                ev.AttemptFinishedData(
                    candidate_id=candidate_id,
                    attempt_id=attempt_id,
                    stage="execute",
                    exit_code=execution.exit_code,
                    duration_sec=execution.duration_sec,
                ),
            )
            if execution.error is not None:
                raise CandidateFailure("execute", execution.error)
            if execution.exit_code != 0:
                raise CandidateFailure("execute", f"exit code {execution.exit_code}\n{execution.log_tail[-800:]}")

            stage = "evaluate"
            evaluate_started = time.monotonic()
            self._emit(
                "attempt.started",
                ev.AttemptStartedData(candidate_id=candidate_id, attempt_id=attempt_id, stage="evaluate"),
            )
            evaluation = self.evaluator.evaluate(
                self.problem, solution, execution, self.spec.evaluator, self.spec.metrics, candidate_dir
            )
            score, guards, reason = search_score(evaluation.metrics, self.spec)
            self._emit(
                "attempt.finished",
                ev.AttemptFinishedData(
                    candidate_id=candidate_id,
                    attempt_id=attempt_id,
                    stage="evaluate",
                    exit_code=0,
                    duration_sec=round(time.monotonic() - evaluate_started, 3),
                ),
            )
        except RunStopped:
            # A stopped candidate is not a failure: no candidate.failed, run.stopped closes the active rows.
            record.update(state="stopped", failure={"stage": stage, "reason": "stopped by user"}, finished_at=_now())
            self._emit(
                "attempt.finished",
                ev.AttemptFinishedData(
                    candidate_id=candidate_id,
                    attempt_id=attempt_id,
                    stage=stage,
                    exit_code=None,
                    duration_sec=round(time.monotonic() - started, 3),
                ),
            )
            self._write_detail(record)
            raise
        except CandidateFailure as error:
            return {"stage": error.stage, "reason": error.reason}
        except Exception as error:
            return {"stage": stage, "reason": f"{type(error).__name__}: {error}"}

        artifacts = [a.model_dump(mode="json") for a in execution.artifacts]
        log_path = self._log_path(candidate_id)
        if log_path:
            artifacts.append({"kind": "log", "path": log_path, "label": "execution log", "size_bytes": None})
        for artifact in evaluation.artifacts:
            path = Path(artifact.path)
            absolute = path if path.is_absolute() else candidate_dir / path
            if absolute.is_file():
                artifacts.append(
                    {
                        **artifact.model_dump(mode="json"),
                        "path": self.store.relative(absolute),
                        "size_bytes": absolute.stat().st_size,
                    }
                )
        record.update(
            state="completed",
            metrics=dict(evaluation.metrics),
            value=evaluation.metrics[self.spec.primary_metric.name],
            search_score=score,
            guards=guards,
            score_reason=reason,
            cached=False,
            data_version=evaluation.data_version,
            artifacts=artifacts,
            finished_at=_now(),
        )
        self.score_by_hash[program_hash(solution.program)] = record
        self._emit_scored(record)
        self._write_detail(record)
        return None

    # ---- records, events and files -------------------------------------------------------------

    def _new_record(self, candidate_id: str, iteration: int, parent_id: str | None) -> dict[str, Any]:
        return {
            "candidate_id": candidate_id,
            "iteration": iteration,
            "parent_id": parent_id,
            "state": "queued",
            "hypothesis": "",
            "changes": [],
            "program_hash": None,
            "model": None,
            "usage": {},
            "metrics": {},
            "value": None,
            "search_score": None,
            "guards": [],
            "score_reason": "",
            "failure": None,
            "attempt_id": None,
            "attempts": [],
            "epoch": None,
            "epochs": None,
            "artifacts": [],
            "commit": None,
            "cached": False,
            "started_at": None,
            "finished_at": None,
            "log_tail": "",
            "data_version": "",
        }

    def _scored_data(self, record: dict[str, Any]) -> ev.ScoredData:
        verdicts = [v.model_copy() for v in record["guards"]]
        return ev.ScoredData(
            candidate_id=record["candidate_id"],
            iteration=record["iteration"],
            metrics=record["metrics"],
            primary_metric=self.spec.primary_metric.name,
            primary_value=record["value"],
            search_score=record["search_score"],
            guards=verdicts,
            cached=record["cached"],
            duration_sec=None,
            artifacts=[ev.ArtifactRef(**a) for a in record["artifacts"]],
        )

    def _emit_scored(self, record: dict[str, Any]) -> None:
        """Iteration 0 is the baseline; every later candidate emits ``candidate.evaluated``."""
        self._emit(
            "baseline.evaluated" if record["iteration"] == 0 else "candidate.evaluated", self._scored_data(record)
        )

    def _emit(self, type_: str, data: Any) -> ev.Event:
        event = self.log.append(type_, data)
        self.summary = view.fold_events(self.summary, [event])
        self._write_summary()
        if self._on_event is not None:
            self._on_event(event)
        return event

    def _write_summary(self) -> None:
        write_json(self.store.summary_path, self.summary)

    def _write_detail(self, record: dict[str, Any]) -> None:
        config = {
            "executor": self.spec.executor.model_dump(mode="json"),
            "evaluator": self.spec.evaluator.model_dump(mode="json"),
            "search": self.spec.search.model_dump(mode="json"),
            "seed": self.spec.executor.seed,
            "generator": self.generator_name,
            "era_commit": ERA_UPSTREAM_COMMIT,
            "era_runner_version": __version__,
        }
        payload = {
            **{k: v for k, v in record.items() if k not in ("guards", "log_tail")},
            "run_id": self.run_id,
            "task_id": self.spec.id,
            "program_path": self.spec.editable,
            "primary_metric": self.spec.primary_metric.name,
            "primary_value": record["value"],
            "guards": [g.model_dump(mode="json") for g in record["guards"]],
            "config": config,
            "epoch": record.get("epoch"),
            "epochs": record.get("epochs"),
            "log_tail": record.get("log_tail", "")[-LOG_TAIL_FOR_PROMPT:],
        }
        write_json(self.store.candidate_dir(record["candidate_id"]) / "detail.json", payload)

    def _leader(self) -> dict[str, Any]:
        """The completed candidate with the highest search score: FUTS's own criterion."""
        done = [r for r in self.records.values() if r["state"] == "completed" and r["search_score"] is not None]
        if not done:
            baseline = self.records["C00"]
            # A validation (baseline only) ends here: the baseline is the leader, guards and all.
            verdicts = baseline.get("guards") or []
            return {
                "candidate_id": "C00",
                "value": baseline["value"],
                "guards_passed": all(getattr(verdict, "passed", True) for verdict in verdicts),
            }
        top = max(done, key=lambda r: r["search_score"])
        return {"candidate_id": top["candidate_id"], "value": top["value"]}

    def _log_path(self, candidate_id: str) -> str | None:
        path = self.store.candidate_dir(candidate_id) / "run.log"
        return self.store.relative(path) if path.is_file() else None

    def _cid(self, index: int) -> str:
        return "C00" if index == 0 else f"C{index:02d}"

    def _index_of(self, solution: era_futs.Solution) -> int:
        candidate_id = self.identity.get(id(solution))
        if candidate_id is None:
            for node in self.mirror:
                if node.solution.program == solution.program:
                    return node.index
            raise KeyError("the parent upstream selected is not in the mirror")
        return 0 if candidate_id == "C00" else int(candidate_id[1:])

    def _stop_requested(self) -> bool:
        return self.store.stop_requested() or (self._stop is not None and self._stop())

    def _raise_if_stopped(self) -> None:
        if self._stop_requested():
            raise RunStopped

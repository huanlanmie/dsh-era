"""Task storage: read-only roots (built-in tasks), a synced root and a user root.

- ``roots`` are searched in order — the user root, the synced root, then the read-only ones —
  and the first folder that has a ``task.yaml`` for an id wins: a task created in the
  dashboard shadows a synced copy, which shadows a built-in of the same name.
- The user root holds tasks created in the dashboard: every save is a git commit there (best
  effort: without git the save works, only the version stamp is missing).
- The synced root holds copies the dashboard pushes from its source target (``sync=True``):
  not versioned, never edited here. A built-in task updated by a deploy therefore shows up
  as soon as nothing older shadows it in the user root.
- A task bundle is the text files of one task folder (``data/`` included), within the caps.
  Binary files are skipped, so large datasets never travel through a bundle.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Literal

import yaml
from pydantic import JsonValue

from era_runner.protocol import api_models as api
from era_runner.protocol.task_spec import LoadedTask, TaskSpec, load_task
from era_runner.service.files import ServiceError

MAX_FILES = 400
MAX_FILE_CHARS = 16 * 1024 * 1024
MAX_TOTAL_CHARS = 16 * 1024 * 1024
SKIP_DIRS = {".git", "__pycache__"}
SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$")
TaskSource = Literal["user", "synced", "builtin"]


def check_task_id(value: str) -> str:
    if not SAFE_ID.match(value) or value in (".", ".."):
        raise ServiceError("bad-request", f"invalid task id: {value!r}", 400)
    return value


def safe_relpath(name: str) -> bool:
    """A bundle file name must stay inside the task folder and away from git metadata."""
    pure = PurePosixPath(name.replace("\\", "/"))
    return (
        not pure.is_absolute()
        and ".." not in pure.parts
        and bool(pure.parts)
        and not any(part in SKIP_DIRS for part in pure.parts)
    )


def bundle_hash(files: dict[str, str]) -> str:
    """sha256 over the bundle's files; the syncing side compares it to skip no-op imports."""
    canonical = json.dumps({name: files[name] for name in sorted(files)}, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def read_bundle(task_dir: Path) -> dict[str, str]:
    """The text files of one task folder, within the caps (binary and oversized files are skipped)."""
    files: dict[str, str] = {}
    total = 0
    for path in sorted(task_dir.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(task_dir)
        if any(part in SKIP_DIRS for part in relative.parts):
            continue
        try:
            if path.stat().st_size > MAX_FILE_CHARS:
                continue
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        if "\0" in text or total + len(text) > MAX_TOTAL_CHARS:
            continue
        files[relative.as_posix()] = text
        total += len(text)
    return files


class TaskStore:
    def __init__(
        self,
        tasks_dir: Path,
        *,
        extra_dirs: Sequence[Path] = (),
        user_dir: Path | None = None,
        synced_dir: Path | None = None,
    ) -> None:
        self.readonly = [tasks_dir, *extra_dirs]
        self.builtin = tasks_dir
        # Without a separate writable root the first root is writable too (single-root setups).
        self.user = user_dir if user_dir is not None else tasks_dir
        # Copies pushed by the dashboard from another target; not versioned, never edited here.
        self.synced = synced_dir
        self._cache: dict[tuple[str, str], tuple[float, LoadedTask]] = {}

    @property
    def roots(self) -> list[Path]:
        """Search order: the user root, the synced root, then the read-only ones."""
        ordered = [self.user, *([self.synced] if self.synced is not None else []), *self.readonly]
        seen: set[str] = set()
        unique: list[Path] = []
        for root in ordered:
            key = os.path.normcase(str(root))
            if key not in seen:
                seen.add(key)
                unique.append(root)
        return unique

    def is_user_task(self, task_id: str) -> bool:
        return self.source_of(task_id) == "user"

    def source_of(self, task_id: str) -> TaskSource | None:
        """Where the task that wins for an id lives; None when there is none."""
        folder = self.locate(task_id)
        if folder is None:
            return None
        return self._source_of(folder)

    def _source_of(self, folder: Path) -> TaskSource:
        root = folder.parent
        if root == self.user and self.user != self.builtin:
            return "user"
        if self.synced is not None and root == self.synced:
            return "synced"
        if root == self.user:
            return "user"  # single-root setup: everything there is writable
        return "builtin"

    def locate(self, task_id: str) -> Path | None:
        for root in self.roots:
            if (root / task_id / "task.yaml").is_file():
                return root / task_id
        return None

    def load(self, task_id: str) -> LoadedTask:
        check_task_id(task_id)
        folder = self.locate(task_id)
        if folder is None:
            raise ServiceError("not-found", f"no task named {task_id!r}", 404)
        yaml = folder / "task.yaml"
        try:
            stamp = yaml.stat().st_mtime
        except OSError:
            raise ServiceError("not-found", f"no task named {task_id!r}", 404) from None
        cached = self._cache.get((str(folder), task_id))
        if cached is not None and cached[0] == stamp:
            return cached[1]
        try:
            loaded = load_task(yaml)
        except (OSError, ValueError) as error:
            raise ServiceError("internal", f"task {task_id!r} is invalid: {error}", 500) from None
        self._cache[(str(folder), task_id)] = (stamp, loaded)
        return loaded

    def list(self) -> list[tuple[LoadedTask, TaskSource]]:
        """Every task found in the roots: (task, source). A name is listed once, user root first."""
        found: list[tuple[LoadedTask, TaskSource]] = []
        seen: set[str] = set()
        for root in self.roots:
            if not root.is_dir():
                continue
            for folder in sorted(root.iterdir()):
                if not folder.is_dir() or folder.name.startswith((".", "_")) or not (folder / "task.yaml").is_file():
                    continue
                if folder.name in seen:
                    continue
                try:
                    found.append((self.load(folder.name), self._source_of(folder)))
                    seen.add(folder.name)
                except ServiceError:
                    continue
        return found

    def summary(self, task: LoadedTask, *, source: TaskSource) -> api.TaskSummary:
        spec = task.spec
        v2 = spec.v2
        primary = spec.primary_metric
        folder = task.dir
        return api.TaskSummary(
            id=spec.id,
            title=spec.title,
            summary=spec.summary,
            schema_version=spec.schema_version,
            # What runs the candidate and what scores it: template and kind (v2) or adapter ids (v1).
            template=v2.executor.template if v2 else spec.executor.runner,
            evaluator=v2.evaluator.kind if v2 else spec.evaluator.evaluator,
            archived=spec.archived,
            editable=spec.editable,
            entry_point=spec.entry_point,
            primary_metric=primary.name,
            primary_label=primary.label,
            unit=primary.unit,
            direction=primary.direction,
            ready=not spec.blockers(folder),
            blockers=spec.blockers(folder),
            default_iterations=spec.search.num_iterations,
            baseline=(spec.baseline or {}).get(primary.name),
            guards=[
                api.GuardLine(metric=g.metric, op=g.op, value=g.value, label=g.label, locked=g.locked)
                for g in spec.guards
            ],
            source=source,
            version=self.version(folder) if source == "user" else None,
            updated_at=self.updated_at(folder),
        )

    @staticmethod
    def updated_at(task_dir: Path) -> str | None:
        try:
            return datetime.fromtimestamp((task_dir / "task.yaml").stat().st_mtime, UTC).isoformat()
        except OSError:
            return None

    # ---- writing ---------------------------------------------------------------------------------

    def save(
        self,
        task_id: str,
        files: dict[str, str],
        spec: dict[str, JsonValue] | None = None,
        *,
        sync: bool = False,
    ) -> api.TaskImportResponse:
        """Writes a task bundle into a writable root and validates it.

        The bundle lands in a staging folder first: one that fails validation never replaces an
        existing good task. Writing the same bundle twice is fine (a sync may retry).
        ``spec`` (the definition as JSON, from the dashboard's form) becomes ``task.yaml``.
        ``sync`` marks a copy pushed from another target: it goes to the synced root when
        there is one, and is not committed.
        """
        check_task_id(task_id)
        root = self.synced if sync and self.synced is not None else self.user
        if spec is not None:
            files = {**files, "task.yaml": yaml.safe_dump(spec, allow_unicode=True, sort_keys=False)}
        if "task.yaml" not in files:
            raise ServiceError("bad-request", "the bundle has no task.yaml", 400)
        forbidden = [name for name in files if not safe_relpath(name)]
        if forbidden:
            raise ServiceError("forbidden", f"bundle paths must be relative and inside the task: {forbidden[:3]}", 403)
        root.mkdir(parents=True, exist_ok=True)
        staging = root / f".staging-{os.getpid()}-{task_id}"
        target = root / task_id
        shutil.rmtree(staging, ignore_errors=True)
        staging.mkdir(parents=True)
        for name, content in files.items():
            path = staging.joinpath(*PurePosixPath(name.replace("\\", "/")).parts)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8", newline="\n")
        try:
            loaded = load_task(staging / "task.yaml")
            blockers = loaded.spec.blockers(staging)
        except (OSError, ValueError) as error:
            shutil.rmtree(staging, ignore_errors=True)
            raise ServiceError("bad-request", f"the bundle is not a valid task: {error}", 400) from None
        if loaded.spec.id != task_id:
            # Identity = folder name on every target; a mismatch would split the task in two.
            shutil.rmtree(staging, ignore_errors=True)
            raise ServiceError(
                "bad-request",
                f"the bundle's task.yaml declares id {loaded.spec.id!r} but was sent as {task_id!r}",
                400,
            )
        replaced = root / f".replaced-{os.getpid()}-{task_id}"
        shutil.rmtree(replaced, ignore_errors=True)
        had_previous = target.exists()
        if had_previous:
            os.replace(target, replaced)  # the old task stays intact until the new one is in place
        try:
            os.replace(staging, target)
        except OSError:
            if had_previous:
                os.replace(replaced, target)
            shutil.rmtree(staging, ignore_errors=True)
            raise
        shutil.rmtree(replaced, ignore_errors=True)
        self._cache.pop((str(target), task_id), None)
        version = self._commit(task_id, files) if root == self.user else None
        return api.TaskImportResponse(
            task_id=task_id,
            hash=bundle_hash(files),
            files=len(files),
            ready=not blockers,
            blockers=blockers,
            version=version,
        )

    def delete(self, task_id: str) -> None:
        check_task_id(task_id)
        target = self.user / task_id
        if not (target / "task.yaml").is_file():
            raise ServiceError("not-found", f"no user task named {task_id!r}", 404)
        shutil.rmtree(target)
        self._cache.pop((str(target), task_id), None)
        self._git("rm", "-r", "-q", "--ignore-unmatch", "--", task_id)
        self._commit(task_id, None, subject=f"task {task_id}: deleted")

    # ---- git versioning (best effort) -----------------------------------------------------------

    def _git(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["git", "-C", str(self.user), *args], capture_output=True, text=True, timeout=60, check=False
        )

    def _commit(self, task_id: str, files: dict[str, str] | None, *, subject: str | None = None) -> str | None:
        if shutil.which("git") is None:
            return None
        if not (self.user / ".git").is_dir():
            if self._git("init", "-q").returncode != 0:
                return None
            self._git("config", "user.email", "era-runner@local")
            self._git("config", "user.name", "era-runner")
            self._git("config", "core.autocrlf", "false")
            (self.user / ".gitignore").write_text(".staging-*\n.replaced-*\n__pycache__/\n", encoding="utf-8")
        self._git("add", "-A", "--", ".gitignore", task_id)
        message = subject or (f"task {task_id}: {bundle_hash(files)[:12] if files is not None else 'update'}")
        # An unchanged bundle produces no commit; the previous version then still stands.
        if self._git("commit", "-q", "-m", message, "--allow-empty-message").returncode != 0:
            pass
        return self.version(self.user / task_id) if (self.user / task_id).exists() else None

    def version(self, task_dir: Path) -> str | None:
        """The short hash of the commit that last touched this task (None outside a git root)."""
        root = task_dir.parent
        if not (root / ".git").is_dir():
            return None
        result = subprocess.run(
            ["git", "-C", str(root), "log", "-1", "--format=%h", "--", task_dir.name],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        return result.stdout.strip() or None


def spec_of(task: LoadedTask) -> TaskSpec:
    return task.spec

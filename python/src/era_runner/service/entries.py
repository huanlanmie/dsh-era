"""The entries a service knows, and what is true of each on this machine.

Descriptors are read from two folders: this project's own ``entries/`` and a folder of the
machine's (``ERA_USER_ENTRIES_DIR``), where a launcher someone wrote themselves is
registered. They are re-read on every call, so a changed descriptor is seen at once; a
descriptor that does not load is reported, never silently dropped.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from era_runner.protocol import api_models as api
from era_runner.protocol import entry_spec as spec
from era_runner.protocol.entry_spec import (
    EntryDependency,
    EntryDescriptor,
    EntrySpecError,
    LoadedEntry,
    current_platform,
    expand,
    load_descriptor,
)
from era_runner.service.files import ServiceError
from era_runner.upstream_source import problems_in_words, tree_stamp, verify_tree

PROBE_TIMEOUT_SEC = 60.0
PROBE_TTL_SEC = 60.0
# How long a start waits for the verification of the tree its entry runs from.
VERIFY_WAIT_SEC = 300.0
VERIFYING = "the source tree is being verified; look again in a moment"
# How long the state of a tree is taken as last seen before it is looked at again for a listing
# or a health check (a start always looks afresh, and the supervisor verifies before it runs).
RECHECK_SEC = 60.0
# (files, folders, bytes, newest mtime) of a tree, the verdict once it is in, the thread asking.
_Verified = tuple[tuple[int, int, int, int], list[str] | None, threading.Thread | None]
_Stamp = tuple[int, int, int, int]


def _warn(message: str) -> None:
    logging.getLogger("era-runner").warning(message)


def repo_root_from(start: Path) -> Path | None:
    """The dsh-era checkout a folder belongs to (it holds ``python/pyproject.toml`` and ``plugin``)."""
    for folder in (start, *start.resolve().parents):
        if (folder / "python" / "pyproject.toml").is_file() and (folder / "plugin").is_dir():
            return folder
    return None


@dataclass(frozen=True)
class Upstream:
    """Where the pinned official tree, its manifest and the verification tool are on this machine."""

    tree: Path | None
    manifest: Path | None
    tool: Path | None


def file_digest(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def changed_files(files: dict[str, str], root: Path) -> list[str]:
    """The files named in an entry snapshot that are missing, unreadable or no longer what was
    registered, in the order the snapshot names them."""
    changed = []
    for path, digest in files.items():
        file = root.joinpath(*path.split("/"))
        try:
            if file.is_file() and file_digest(file) == digest:
                continue
        except OSError:
            pass
        changed.append(path)
    return changed


def changed_problems(changed: list[str]) -> list[str]:
    if not changed:
        return []
    return ["not the registered version of the entry's files: " + ", ".join(changed[:5])]


def project_problems(files: dict[str, str], root: Path) -> list[str]:
    """Check the exact files named in the entry snapshot, including missing or unreadable files."""
    return changed_problems(changed_files(files, root))


def source_version(descriptor: EntryDescriptor) -> str:
    """What is shown as an entry's version: the upstream commit, or a digest over the files a
    project entry registered."""
    if descriptor.source.kind == "official":
        return descriptor.source.commit[:12]
    if not descriptor.source.files:
        return ""
    lines = "\n".join(f"{path} {digest}" for path, digest in sorted(descriptor.source.files.items()))
    return hashlib.sha256(lines.encode("utf-8")).hexdigest()[:12]


# ---- registering a project from the dashboard ----------------------------------------------------
#
# A project is registered by saying where it lies and what starts it; the digests of its files —
# its version — are computed here, on the machine the files are on. Nothing of the project is
# run on the way, and nothing is written anywhere but the folder of the machine's own descriptors.


def within(folder: Path, of: Path) -> bool:
    """Whether ``folder`` is ``of`` or lies inside it, as this machine spells paths (on Windows
    links and case do not tell two names of one folder apart)."""

    def spelled(path: Path) -> str:
        return os.path.normcase(str(path.resolve()))

    inner, outer = spelled(folder), spelled(of)
    return inner == outer or inner.startswith(outer.rstrip(os.sep) + os.sep)


def readonly_problem(root: Path, readonly: tuple[Path | None, ...]) -> str | None:
    """Why a project may not be registered where its folder lies. The official source tree and
    the built-in entries are this installation's, verified and read-only: an entry runs inside
    its own folder, so a project of a user's own lives outside them."""
    for folder in readonly:
        if folder is not None and within(root, folder):
            return (
                f"the project folder is inside {folder}, which this installation keeps read-only: "
                "a project of your own lives in a folder of its own"
            )
    return None


@dataclass(frozen=True)
class Fingerprints:
    """The files a project entry's version is made of, as they are on this machine right now."""

    digests: dict[str, str]
    items: list[api.EntryFingerprint]
    problems: list[api.EntryProblem]


def fingerprint(root: Path, files: list[str]) -> Fingerprints:
    """``path -> sha256`` of the files named (relative to the root), read on this machine. A file
    that is not there, or cannot be read, is a problem in its place — never a digest of nothing."""
    digests: dict[str, str] = {}
    items: list[api.EntryFingerprint] = []
    problems: list[api.EntryProblem] = []
    for relative in files:
        file = root.joinpath(*relative.split("/"))
        try:
            if not file.is_file():
                problems.append(
                    api.EntryProblem(field="files", message=f"there is no file {relative} in the project folder")
                )
                continue
            size = file.stat().st_size
            digest = file_digest(file)
        except OSError as error:
            problems.append(
                api.EntryProblem(field="files", message=f"{relative} cannot be read: {error.strerror or error}")
            )
            continue
        digests[relative] = digest
        items.append(api.EntryFingerprint(path=relative, sha256=digest, size_bytes=size))
    return Fingerprints(digests, items, problems)


def _problem(error: EntrySpecError) -> api.EntryProblem:
    return api.EntryProblem(file=str(error.path or ""), field=error.field, message=error.detail or str(error))


def _replace(temporary: Path, file: Path, tries: int = 5) -> None:
    """Moves the finished document over the old one. Another program may hold the old file for an
    instant (a scanner reading a folder that just changed): that is waited out, not given up on."""
    for attempt in range(tries):
        try:
            os.replace(temporary, file)
            return
        except PermissionError:
            if attempt == tries - 1:
                raise
            time.sleep(0.05 * (attempt + 1))


class EntryRegistry:
    def __init__(
        self,
        builtin_dir: Path | None = None,
        user_dir: Path | None = None,
        *,
        env: dict[str, str] | None = None,
        python: str = sys.executable,
        probe_ttl: float = PROBE_TTL_SEC,
        clock: Callable[[], float] = time.monotonic,
        log: Callable[[str], None] | None = None,
    ) -> None:
        self.builtin_dir = builtin_dir
        self.user_dir = user_dir
        self.env = os.environ if env is None else env
        self.python = python
        self.probe_ttl = probe_ttl
        self._clock = clock
        self._log = log if log is not None else _warn
        self._reported: list[str] | None = None
        # (interpreter, module) -> (when, importable): importing a heavy library is slow.
        self._probes: dict[tuple[str, str], tuple[float, bool]] = {}
        self._manifests: dict[Path, tuple[tuple[int, int], str, str, set[str]]] = {}
        # What the real verification said of an installed tree, by tree, as long as the tree
        # keeps the state it had then. Hashing every file takes seconds, so it runs in the
        # background: a listing never waits for it, a start does.
        self._verified: dict[Path, _Verified] = {}
        # When a tree's state was last looked at, so that a poll every few seconds does not walk it.
        self._stamped: dict[Path, tuple[float, _Stamp]] = {}
        self._state = threading.Lock()

    # ---- reading the descriptors ------------------------------------------------------------

    @staticmethod
    def _read_all(folder: Path | None, origin: str) -> tuple[list[LoadedEntry], list[EntrySpecError]]:
        if folder is None or not folder.is_dir():
            return [], []
        found: list[LoadedEntry] = []
        errors: list[EntrySpecError] = []
        for path in sorted(folder.glob("*.json")):
            try:
                found.append(load_descriptor(path, origin))
            except EntrySpecError as error:
                errors.append(error)
        return found, errors

    def _load(self) -> tuple[list[LoadedEntry], list[EntrySpecError]]:
        """Every loadable entry (built-in first, then the machine's own; a user descriptor
        replaces a built-in one of the same id) and the errors of the files that did not load."""
        builtin, errors = self._read_all(self.builtin_dir, "builtin")
        user, user_errors = self._read_all(self.user_dir, "user")
        errors += user_errors
        overridden = {entry.id for entry in user}
        return [entry for entry in builtin if entry.id not in overridden] + user, errors

    def entries(self) -> tuple[list[LoadedEntry], list[str]]:
        """Every loadable entry and the files that did not load, each in a sentence."""
        loaded, errors = self._load()
        problems = [str(error) for error in errors]
        if problems != self._reported:  # said in the log whenever it changes, not on every call
            self._reported = problems
            for problem in problems:
                self._log(f"entry descriptor not loaded: {problem}")
        return loaded, problems

    def problems(self) -> list[api.EntryProblem]:
        """The descriptor files that did not load, each with its file, its field and the reason
        (what the dashboard shows beside the registration form)."""
        return [_problem(error) for error in self._load()[1]]

    def get(self, entry_id: str) -> LoadedEntry | None:
        entries, _ = self.entries()
        return next((entry for entry in entries if entry.id == entry_id), None)

    # ---- registering a project from the dashboard --------------------------------------------

    def descriptor_file(self, entry_id: str) -> Path | None:
        """Where the machine's own descriptor of an entry id lives; None when the service was
        started without a folder for them."""
        if self.user_dir is None or not spec.ENTRY_ID.fullmatch(entry_id):
            return None
        return self.user_dir / f"{entry_id}.json"

    def existing(self, entry_id: str) -> api.EntryExisting | None:
        """What is registered under ``entry_id`` already: the entry the listing shows (the
        machine's own when there is one, else a built-in one) or, when nothing loads under that
        id, the file of that name in the machine's own folder."""
        entry = self.get(entry_id)
        if entry is not None:
            return api.EntryExisting(origin=entry.origin, file=str(entry.path), title=entry.descriptor.title)
        own = self.descriptor_file(entry_id)
        if own is not None and own.is_file():
            return api.EntryExisting(origin="user", file=str(own), title="")
        return None

    def register(self, descriptor: EntryDescriptor, file: Path, *, replace: bool = False) -> None:
        """Writes a descriptor into the folder of the machine's own descriptors. An entry of that
        id, or a file of that name, is written over only when ``replace`` is set. The file is
        replaced as a whole — a reader finds the old descriptor or the new one, never a half of
        either — and nothing else is touched: not the project, not the built-in entries."""
        if self.user_dir is None:
            raise ServiceError(
                "service-unavailable",
                "this service was started without a folder for the machine's own entries "
                "(era serve --user-entries-dir <folder>): nothing can be registered here",
                409,
            )
        if not file.resolve().is_relative_to(self.user_dir.resolve()):
            raise ServiceError("forbidden", f"{file} is not in the folder of the machine's own entries", 403)
        existing = self.existing(descriptor.entry_id)
        if existing is not None and not replace:
            raise ServiceError(
                "conflict",
                f"entry {descriptor.entry_id!r} is registered here already "
                f"({existing.origin}: {existing.file}); it is written over only when `replace` is set",
                409,
            )
        self.user_dir.mkdir(parents=True, exist_ok=True)
        text = json.dumps(descriptor.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n"
        # Written beside the file it becomes, then moved over it: one name, one whole document.
        handle_fd, temporary = tempfile.mkstemp(prefix=f".{file.stem}.", suffix=".tmp", dir=file.parent)
        temporary_path = Path(temporary)
        try:
            with os.fdopen(handle_fd, "w", encoding="utf-8", newline="\n") as handle:
                handle.write(text)
                handle.flush()
                os.fsync(handle.fileno())
            _replace(temporary_path, file)
        except BaseException:
            with contextlib.suppress(OSError):
                temporary_path.unlink()
            raise

    # ---- what is true on this machine --------------------------------------------------------

    def values(self, entry: LoadedEntry, upstream: Upstream, runs_dir: Path, **extra: str) -> dict[str, str]:
        """Every placeholder of a descriptor, filled in for this machine and this run. Without
        a run, ``run_id`` and ``run_dir`` stay as they are written (the listing shows them)."""
        values: dict[str, str] = {
            "home": str(Path.home()),
            "upstream": str(upstream.tree) if upstream.tree is not None else "",
            "entries_dir": str(entry.path.parent),
            "runs_dir": str(runs_dir),
            "python": self.python,
            "run_id": "${run_id}",
            "run_dir": "${run_dir}",
            "root": "",
        }
        if entry.descriptor.root:
            values["root"] = expand(entry.descriptor.root, values)
        values.update(extra)
        return values

    def interpreter_of(self, entry: LoadedEntry) -> str:
        """The interpreter the entry runs with when it uses the service's, else "" (the
        command names its own)."""
        launch = entry.descriptor.launch
        if launch is not None and any("${python}" in part for part in launch.command):
            return self.python
        return ""

    def _manifest(self, manifest: Path) -> tuple[str, str, set[str]]:
        """The commit and root tree a manifest pins and the paths it lists (cached while the file
        is unchanged)."""
        info = manifest.stat()
        stamp = (info.st_mtime_ns, info.st_size)
        cached = self._manifests.get(manifest)
        if cached is not None and cached[0] == stamp:
            return cached[1], cached[2], cached[3]
        commit = ""
        root_tree = ""
        paths: set[str] = set()
        with manifest.open("r", encoding="utf-8") as handle:
            for line in handle:
                try:
                    record = json.loads(line)
                except ValueError:
                    continue
                if record.get("kind") == "era-upstream-manifest":
                    commit = str(record.get("commit") or "")
                    root_tree = str(record.get("root_tree") or "")
                elif "path" in record:
                    paths.add(str(record["path"]))
        self._manifests[manifest] = (stamp, commit, root_tree, paths)
        return commit, root_tree, paths

    def _importable(self, interpreter: str, module: str) -> bool:
        key = (interpreter, module)
        known = self._probes.get(key)
        if known is not None and self._clock() - known[0] < self.probe_ttl:
            return known[1]
        try:
            done = subprocess.run(
                [interpreter, "-c", f"import importlib; importlib.import_module({module!r})"],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=PROBE_TIMEOUT_SEC,
                check=False,
            )
            ok = done.returncode == 0
        except (OSError, subprocess.SubprocessError):
            ok = False
        self._probes[key] = (self._clock(), ok)
        return ok

    def _dependency(self, item: EntryDependency, values: dict[str, str], interpreter: str) -> api.EntryDependencyView:
        name = item.label or item.path or item.name or item.kind
        if item.kind == "file":
            path = Path(expand(item.path, values))
            if not path.is_file():
                return api.EntryDependencyView(kind=item.kind, label=name, detail=f"not found: {path}")
            if item.sha256 and file_digest(path) != item.sha256:
                return api.EntryDependencyView(kind=item.kind, label=name, detail=f"not the registered version: {path}")
            return api.EntryDependencyView(kind=item.kind, label=name, ok=True, detail=str(path))
        if item.kind == "program":
            target = expand(item.path, values)
            if os.sep in target or "/" in target:
                path = Path(target)
                if not path.is_file():
                    return api.EntryDependencyView(kind=item.kind, label=name, detail=f"not found: {path}")
                if os.name == "posix" and not os.access(path, os.X_OK):
                    return api.EntryDependencyView(kind=item.kind, label=name, detail=f"not executable: {path}")
                return api.EntryDependencyView(kind=item.kind, label=name, ok=True, detail=str(path))
            found = shutil.which(target)
            if found is None:
                return api.EntryDependencyView(kind=item.kind, label=name, detail=f"not on PATH: {target}")
            return api.EntryDependencyView(kind=item.kind, label=name, ok=True, detail=found)
        if item.kind == "env":
            present = bool(self.env.get(item.name))
            return api.EntryDependencyView(
                kind=item.kind, label=name, ok=present, detail=item.name if present else f"{item.name} is not set"
            )
        if item.kind == "python_module":
            use = expand(item.python, values) if item.python else (interpreter or self.python)
            ok = self._importable(use, item.name)
            return api.EntryDependencyView(
                kind=item.kind, label=name, ok=ok, detail=item.name if ok else f"{item.name} is not importable"
            )
        if item.kind == "platform":
            here = current_platform()
            ok = here in item.platforms
            return api.EntryDependencyView(
                kind=item.kind, label=name, ok=ok, detail=here if ok else ", ".join(item.platforms)
            )
        return api.EntryDependencyView(kind="missing", label=name, detail=item.message)

    def credential(self, entry: LoadedEntry, values: dict[str, str]) -> api.EntryCredentialView | None:
        """Whether the entry's credential is there. The view carries a name or a path, never a value."""
        item = entry.descriptor.credential
        if item is None:
            return None
        if item.kind == "env":
            return api.EntryCredentialView(
                kind="env", label=item.label, name=item.name, present=bool(self.env.get(item.name))
            )
        path = Path(expand(item.path, values))
        return api.EntryCredentialView(kind="file", label=item.label, path=str(path), present=path.is_file())

    def status(self, entry: LoadedEntry, upstream: Upstream, runs_dir: Path, *, wait: bool = False) -> api.EntrySummary:
        """The entry as the dashboard shows it, with its blockers on this machine. ``wait``:
        let a start wait for the verification of the tree instead of reporting it as pending."""
        descriptor = entry.descriptor
        values = self.values(entry, upstream, runs_dir)
        blockers: list[str] = []
        if not values["root"] or not Path(values["root"]).is_dir():
            blockers.append(f"the entry's folder is not on this machine: {values['root'] or '(no root)'}")
        if descriptor.source.kind == "official":
            changed: list[str] = []
            blockers += self._official_problems(entry, upstream, wait=wait)
        else:
            # Said twice: as a blocker sentence, and as the files themselves (the dashboard offers
            # to record the version as the files are now).
            changed = changed_files(descriptor.source.files, Path(values["root"]))
            blockers += changed_problems(changed)
        credential = self.credential(entry, values)
        credential_variable = (
            descriptor.credential.name
            if descriptor.credential is not None and descriptor.credential.kind == "env"
            else None
        )
        if credential is not None and credential.present is False:
            missing = credential.path or credential.name
            named = f"{credential.label} ({missing})" if credential.label else missing
            blockers.append(f"the credential is missing: {named}")
        views = [self._dependency(item, values, self.interpreter_of(entry)) for item in descriptor.dependencies]
        # The credential's own variable is said once, by the credential line (its view still shows it).
        blockers += [
            f"{view.label}: {view.detail}"
            for item, view in zip(descriptor.dependencies, views, strict=True)
            if not view.ok and item.name != credential_variable
        ]
        launch = descriptor.launch
        launchable = launch is not None
        if launch is not None and current_platform() not in launch.platforms:
            launchable = False
            blockers.append(
                f"this entry runs on {', '.join(launch.platforms)} only; this machine is {current_platform()}"
            )
        elif launch is None:
            blockers.append(f"cannot be started from here: {descriptor.manual or 'it is started by hand'}")
        return api.EntrySummary(
            entry_id=descriptor.entry_id,
            title=descriptor.title,
            summary=descriptor.summary,
            kind=descriptor.kind,
            launchable=launchable,
            ready=launchable and not blockers,
            blockers=blockers,
            origin=entry.origin,
            file=str(entry.path),
            source=api.EntrySourceView(
                kind=descriptor.source.kind,
                commit=descriptor.source.commit,
                label=descriptor.source.label,
                version=source_version(descriptor),
                changed=changed,
            ),
            root=values["root"],
            launch=None
            if launch is None
            else api.EntryLaunchView(
                cwd=spec.expand(launch.cwd, values),
                command=[spec.expand(part, values) for part in launch.command],
                platforms=list(launch.platforms),
            ),
            interpreter=self.interpreter_of(entry),
            inputs=[
                api.EntryInputView(
                    id=item.id,
                    label=item.label,
                    help=item.help,
                    type=item.type,
                    flag=item.flag,
                    channel=item.channel,
                    required=item.required,
                    default=item.default,
                    min=item.min,
                    max=item.max,
                    choices=list(item.choices),
                    origin=item.origin,
                )
                for item in descriptor.inputs
                if item.origin == "user"
            ],
            prompt=api.EntryPromptView(
                channel=descriptor.prompt.channel, input=descriptor.prompt.input, note=descriptor.prompt.note
            ),
            credential=credential,
            dependencies=views,
            outputs=api.EntryOutputsView(root=descriptor.outputs.root),
            artifacts=[
                api.EntryArtifactView(id=group.id, label=group.label, paths=list(group.paths))
                for group in descriptor.artifacts
            ],
            metrics=[
                api.EntryMetricView(id=metric.id, label=metric.label, direction=metric.direction, unit=metric.unit)
                for metric in descriptor.metrics
            ],
            success=api.EntrySuccessView(exit_code=descriptor.success.exit_code, files=list(descriptor.success.files)),
            manual=descriptor.manual,
        )

    def _official_problems(self, entry: LoadedEntry, upstream: Upstream, *, wait: bool = False) -> list[str]:
        descriptor = entry.descriptor
        commit, _root_tree, paths, problems = self._source_problems(upstream)
        if problems:
            return problems  # nothing to verify against
        if commit != descriptor.source.commit:
            problems.append(
                f"the installed source tree is commit {commit[:12]}; this entry belongs to "
                f"{descriptor.source.commit[:12]}"
            )
        unknown = [path for path in descriptor.source.paths if path not in paths]
        if unknown:
            problems.append("not in the pinned tree: " + ", ".join(unknown[:5]))
        if problems:
            return problems
        return self._tree_problems(upstream, wait)

    def _source_problems(self, upstream: Upstream) -> tuple[str, str, set[str], list[str]]:
        """(commit, root tree, paths, problems) of the installed official tree before any file
        is hashed: whether the tree, its manifest and the verification tool are there at all."""
        if upstream.tree is None or not upstream.tree.is_dir():
            return "", "", set(), ["the official source tree is not installed on this machine"]
        if upstream.manifest is None or not upstream.manifest.is_file():
            return "", "", set(), [f"the manifest of the official tree is missing: {upstream.manifest}"]
        commit, root_tree, paths = self._manifest(upstream.manifest)
        if not commit:
            return "", "", set(), [f"the manifest names no commit: {upstream.manifest}"]
        if upstream.tool is None or not upstream.tool.is_file():
            return commit, root_tree, paths, [f"the verification tool of the source tree is missing: {upstream.tool}"]
        return commit, root_tree, paths, []

    def source_status(self, upstream: Upstream, *, fresh: bool = True) -> api.SourceStatus:
        """What this process knows of the official tree (``api.SourceStatus``): the same
        verification the listing of the entries relies on, asked for here when nothing has.
        ``fresh`` False (a health check, asked every few seconds) goes by the state of the tree
        as last seen; a listing or a start looks at the tree itself."""
        commit, root_tree, _paths, problems = self._source_problems(upstream)
        if problems:
            return api.SourceStatus(commit=commit, root_tree=root_tree, state="missing", problems=problems)
        verdict = self._tree_problems(upstream, wait=False, fresh=fresh)
        if verdict == [VERIFYING]:
            return api.SourceStatus(commit=commit, root_tree=root_tree, state="verifying")
        return api.SourceStatus(
            commit=commit,
            root_tree=root_tree,
            state="verified" if not verdict else "mismatch",
            problems=verdict,
        )

    def _stamp_of(self, tree: Path) -> _Stamp:
        """The tree's state as last seen. It is looked at again at most every ``RECHECK_SEC``: a
        walk of the whole tree is not free and a health check comes every few seconds."""
        now = time.monotonic()
        with self._state:
            when, stamp = self._stamped.get(tree, (0.0, ()))
            if stamp and now - when < RECHECK_SEC:
                return stamp
        stamp = tree_stamp(tree)
        with self._state:
            self._stamped[tree] = (now, stamp)
        return stamp

    def _tree_problems(self, upstream: Upstream, wait: bool, fresh: bool = True) -> list[str]:
        """What the real verification (the T02 tool, every file hashed) says of the installed
        tree. It is asked once per state of the tree and remembered while the tree keeps that
        state. The supervisor verifies again, in full, right before an entry starts."""
        tree = upstream.tree
        if tree is None:
            return []
        stamp = tree_stamp(tree) if wait or fresh else self._stamp_of(tree)
        asking: threading.Thread | None
        with self._state:
            known = self._verified.get(tree)
            if known is not None and known[0] == stamp:
                if known[1] is not None:
                    return known[1]
                asking = known[2]
            else:
                asking = threading.Thread(
                    target=self._verify_tree, args=(upstream, stamp), name="era-tree-verify", daemon=True
                )
                self._verified[tree] = (stamp, None, asking)
                asking.start()
        if not wait:
            return [VERIFYING]
        assert asking is not None  # a verdict that is in was returned above
        asking.join(VERIFY_WAIT_SEC)
        with self._state:
            known = self._verified.get(tree)
        if known is None or known[0] != stamp or known[1] is None:
            return ["the source tree could not be verified in time: look at the service log"]
        return known[1]

    def _verify_tree(self, upstream: Upstream, stamp: _Stamp) -> None:
        tree, manifest, tool = upstream.tree, upstream.manifest, upstream.tool
        assert tree is not None and manifest is not None and tool is not None  # guarded by the caller
        try:
            report = verify_tree(tool, tree, manifest)
            problems = (
                [] if report.get("ok") else [f"the source tree is not the pinned tree {problems_in_words(report)}"]
            )
        except Exception as error:  # noqa: BLE001 - a failure to verify is a problem to report
            problems = [f"the source tree could not be verified: {type(error).__name__}: {error}"]
        with self._state:
            known = self._verified.get(tree)
            if known is not None and known[0] == stamp:  # not superseded by a newer state
                self._verified[tree] = (stamp, problems, None)

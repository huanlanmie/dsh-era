#!/usr/bin/env python3
"""The complete official ERA source tree: pinned, listed, verified and packaged.

The original ERA entries run from the whole tree of one commit of
https://github.com/google-research/era, so every copy of it has to be the same tree: a
development checkout, a CI runner, a release archive and the directory a server unpacked.
Git's own objects are the reference; this standard-library-only tool works from them.

  manifest  the reference list, generated from the Git objects of the pinned commit: one line
            per entry with its path, type, mode and content id (the blob object name), under a
            header naming the source, the commit and the root tree.
  verify    a directory tree or an archive against the manifest. Bytes are hashed the way Git
            hashes a blob, so one changed byte — a converted line ending included — is one
            changed path, and a file the tree does not contain is one extra path. Where the
            platform has an executable bit and symlinks, modes and link targets are compared.
  archive   the release package: the whole tree read from the Git objects plus its manifest,
            written in a fixed order so a commit gives the same package.
  sync      a new checkout, or one made with line-ending conversion on: brought to the pinned
            commit with conversion off, then verified.

Standard library only on purpose: the same file verifies on a server that has Python and
nothing else. Exit codes: 0 the copy is the tree, 1 it is not, 2 the tool could not decide.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import posixpath
import re
import stat
import subprocess
import sys
import tarfile
import time
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

TOOL_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOL_DIR.parent
DEFAULT_TREE = REPO_ROOT / "upstream" / "era"
DEFAULT_MANIFEST = REPO_ROOT / "upstream" / "era.manifest.jsonl"
DEFAULT_ARCHIVE_DIR = REPO_ROOT / "upstream" / "dist"
SOURCE_URL = "https://github.com/google-research/era"

MANIFEST_KIND = "era-upstream-manifest"
MANIFEST_VERSION = 1
ARCHIVE_KIND = "era-upstream-archive"
ARCHIVE_VERSION = 1
ARCHIVE_HEADER = "era-upstream.json"
ARCHIVE_MANIFEST = "era.manifest.jsonl"
ARCHIVE_PREFIX = "era"

READ_CHUNK = 1 << 20
EXIT_MISMATCH, EXIT_ERROR = 1, 2
MAX_LISTED = 200

PROBLEM_KINDS = ("manifest", "commit", "missing", "changed", "extra", "type", "mode", "symlink", "gitlink", "package")
_OID = re.compile(r"^[0-9a-f]{40}$")
_MODES = {"100644", "100755", "120000", "160000", "040000"}
SYMLINK_MODE = "120000"
LINE_ENDINGS = "line endings were converted to CRLF"


class ToolError(Exception):
    """The tool cannot decide: git is missing, a path is not what it should be, a bad manifest."""


# ---- Git ---------------------------------------------------------------------------------------


def git(repo: Path | None, *args: str, stdin: bytes | None = None) -> bytes:
    command = ["git"]
    if repo is not None:
        command += ["-C", str(repo)]
    command += args
    try:
        done = subprocess.run(command, input=stdin, capture_output=True, check=False)
    except OSError as error:
        raise ToolError(f"git could not be run: {error}") from None
    if done.returncode != 0:
        message = done.stderr.decode("utf-8", "replace").strip()
        raise ToolError(f"git {' '.join(args)} failed: {message}")
    return done.stdout


def commit_info(repo: Path, commit: str) -> dict[str, str]:
    """The full commit name, its root tree and its commit time (ISO 8601)."""
    full = git(repo, "rev-parse", "--verify", f"{commit}^{{commit}}").decode().strip()
    tree = git(repo, "rev-parse", "--verify", f"{full}^{{tree}}").decode().strip()
    when = git(repo, "show", "-s", "--format=%cI", full).decode().strip()
    # Git writes Z for UTC; Python reads it only from 3.11 on.
    when = when[:-1] + "+00:00" if when.endswith("Z") else when
    return {"commit": full, "tree": tree, "commit_time": when}


def _decode(raw: bytes) -> str:
    return raw.decode("utf-8", "surrogateescape")


def _encode(text: str) -> bytes:
    return text.encode("utf-8", "surrogateescape")


@dataclass(frozen=True)
class Entry:
    """One line of the manifest: what Git records for one path of the tree."""

    path: str
    mode: str  # 100644 | 100755 | 120000 | 040000 | 160000
    type: str  # blob | tree | commit
    oid: str
    size: int | None  # blobs only

    @property
    def name(self) -> str:
        return posixpath.basename(self.path)

    @property
    def parent(self) -> str:
        return posixpath.dirname(self.path)

    @property
    def executable(self) -> bool:
        return self.mode == "100755"

    def line(self) -> dict[str, object]:
        return {"path": self.path, "mode": self.mode, "type": self.type, "oid": self.oid, "size": self.size}


def read_tree(repo: Path, commit: str) -> list[Entry]:
    """Every entry of the commit's tree, directories included, in the order Git lists them."""
    listing = git(repo, "ls-tree", "-r", "-t", "-z", "-l", "--full-tree", commit)
    entries: list[Entry] = []
    for record in listing.split(b"\0"):
        if not record:
            continue
        meta, separator, raw_path = record.partition(b"\t")
        if not separator:
            raise ToolError(f"unexpected ls-tree record: {record[:80]!r}")
        mode, type_, oid, size = meta.split()
        entries.append(
            Entry(
                path=_decode(raw_path),
                mode=_decode(mode),
                type=_decode(type_),
                oid=_decode(oid),
                size=None if size == b"-" else int(size),
            )
        )
    return entries


# ---- content ids ------------------------------------------------------------------------------


def _sha1() -> hashlib._Hash:  # type: ignore[name-defined]
    # An object name, not a security device: allowed where SHA-1 is switched off for security use.
    # (Some builds do not take the keyword; the digest is the same either way.)
    try:
        return hashlib.sha1(usedforsecurity=False)
    except TypeError:
        return hashlib.sha1()  # Match Git object names on older builds.


def blob_oid(data: bytes) -> str:
    digest = _sha1()
    digest.update(b"blob %d\0" % len(data))
    digest.update(data)
    return digest.hexdigest()


def _stream_oid(source: io.BufferedIOBase, size: int) -> str:
    digest = _sha1()
    digest.update(b"blob %d\0" % size)
    remaining = size
    while remaining > 0:
        chunk = source.read(min(READ_CHUNK, remaining))
        if not chunk:
            break
        digest.update(chunk)
        remaining -= len(chunk)
    return digest.hexdigest()


def _raw_chunks(path: Path) -> Iterator[bytes]:
    """The file in chunks; a CR that ends a chunk waits for the byte that starts the next one."""
    pending = b""
    with open(path, "rb") as source:
        while chunk := source.read(READ_CHUNK):
            data = pending + chunk
            if data.endswith(b"\r"):
                pending, data = b"\r", data[:-1]
            else:
                pending = b""
            yield data
    if pending:
        yield pending


def oid_with_lf_endings(path: Path, size: int) -> str | None:
    """The content id the file would have with CRLF read as LF; None when it holds no CRLF."""
    removed = sum(data.count(b"\r\n") for data in _raw_chunks(path))
    if removed == 0:
        return None
    digest = _sha1()
    digest.update(b"blob %d\0" % (size - removed))
    for data in _raw_chunks(path):
        digest.update(data.replace(b"\r\n", b"\n"))
    return digest.hexdigest()


def tree_oid(children: Sequence[Entry]) -> str:
    """The tree object name of a directory from its entries, in Git's own order."""
    payload = b"".join(
        child.mode.lstrip("0").encode("ascii") + b" " + _encode(child.name) + b"\0" + bytes.fromhex(child.oid)
        for child in children
    )
    digest = _sha1()
    digest.update(b"tree %d\0" % len(payload))
    digest.update(payload)
    return digest.hexdigest()


# ---- the manifest --------------------------------------------------------------------------------


class Manifest:
    """The reference list of one commit: a header line and one line per entry."""

    def __init__(self, header: dict[str, object], entries: list[Entry], raw: bytes, source: str = "") -> None:
        self.header = header
        self.entries = entries
        self.raw = raw
        self.source = source
        self.by_path = {entry.path: entry for entry in entries}
        self.children: dict[str, list[Entry]] = {}
        for entry in entries:
            self.children.setdefault(entry.parent, []).append(entry)

    @property
    def commit(self) -> str:
        return str(self.header["commit"])

    @property
    def root_tree(self) -> str:
        return str(self.header["root_tree"])

    @property
    def blobs(self) -> list[Entry]:
        return [entry for entry in self.entries if entry.type == "blob"]

    @property
    def description(self) -> str:
        return f"commit {self.commit}, root tree {self.root_tree}, {len(self.entries)} entries"

    @classmethod
    def build(cls, entries: list[Entry], info: dict[str, str]) -> Manifest:
        blobs = [entry for entry in entries if entry.type == "blob"]
        header: dict[str, object] = {
            "kind": MANIFEST_KIND,
            "version": MANIFEST_VERSION,
            "source": SOURCE_URL,
            "commit": info["commit"],
            "commit_time": info["commit_time"],
            "root_tree": info["tree"],
            "entries": len(entries),
            "blobs": len(blobs),
            "trees": sum(1 for entry in entries if entry.type == "tree"),
            "symlinks": sum(1 for entry in blobs if entry.mode == SYMLINK_MODE),
            "executables": sum(1 for entry in blobs if entry.executable),
            "gitlinks": sum(1 for entry in entries if entry.type == "commit"),
        }
        return cls(header, entries, b"")

    def dumps(self) -> bytes:
        lines = [self.header, *(entry.line() for entry in self.entries)]
        text = "".join(json.dumps(line, separators=(",", ":")) + "\n" for line in lines)
        return text.encode("ascii")

    @classmethod
    def load(cls, path: Path) -> Manifest:
        try:
            raw = path.read_bytes()
        except OSError as error:
            raise ToolError(f"the manifest cannot be read: {error}") from None
        return cls.parse(raw, source=str(path))

    @classmethod
    def parse(cls, raw: bytes, source: str = "") -> Manifest:
        lines = raw.decode("ascii").splitlines()
        if not lines:
            raise ToolError("the manifest is empty")
        try:
            header = json.loads(lines[0])
            records = [json.loads(line) for line in lines[1:]]
        except ValueError as error:
            raise ToolError(f"the manifest is not valid: {error}") from None
        if not isinstance(header, dict) or header.get("kind") != MANIFEST_KIND:
            raise ToolError("the manifest header does not name it an era-upstream manifest")
        if header.get("version") != MANIFEST_VERSION:
            raise ToolError(f"unsupported manifest version: {header.get('version')!r}")
        for key in ("commit", "root_tree"):
            if not _OID.match(str(header.get(key)) or ""):
                raise ToolError(f"the manifest header has no valid {key}")
        if len(records) != header.get("entries"):
            raise ToolError(f"the manifest header counts {header.get('entries')} entries, the file has {len(records)}")
        entries: list[Entry] = []
        seen: set[str] = set()
        for record in records:
            try:
                entry = Entry(
                    path=str(record["path"]),
                    mode=str(record["mode"]),
                    type=str(record["type"]),
                    oid=str(record["oid"]),
                    size=record["size"],
                )
            except (KeyError, TypeError) as error:
                raise ToolError(f"a manifest line has no {error}") from None
            if entry.path.startswith("/") or "" in entry.path.split("/") or "\\" in entry.path:
                raise ToolError(f"a manifest path is not a clean relative path: {entry.path!r}")
            if not _OID.match(entry.oid) or entry.mode not in _MODES:
                raise ToolError(f"a manifest line is malformed: {entry.path!r}")
            if entry.path in seen:
                raise ToolError(f"a path is listed twice: {entry.path}")
            seen.add(entry.path)
            entries.append(entry)
        return cls(header, entries, raw, source)

    def check(self) -> list[str]:
        """Why the list cannot be trusted (empty when it can): a directory whose recorded name is
        not the name its own entries produce, or a root tree that differs from the header."""
        problems: list[str] = []
        for path, children in self.children.items():
            if path == "":
                continue
            computed = tree_oid(children)
            if computed != self.by_path[path].oid:
                problems.append(f"tree {path}: recorded {self.by_path[path].oid}, its entries give {computed}")
        root = tree_oid(self.children.get("", []))
        if root != self.root_tree:
            problems.append(f"root tree: the header records {self.root_tree}, the entries give {root}")
        return problems


# ---- reports -------------------------------------------------------------------------------------


@dataclass
class Report:
    """What one verification found. ``ok`` needs a consistent manifest, the pinned commit and no
    problem of any kind; every problem names its path."""

    kind: str  # directory | archive
    target: str
    manifest: str
    description: str
    commit: str
    root_tree: str
    entries: int
    head_commit: str | None = None
    blobs_ok: int = 0
    trees_ok: int = 0
    mode_check: str = ""
    problems: list[tuple[str, str, str]] = field(default_factory=list)
    elapsed_sec: float = 0.0

    @property
    def ok(self) -> bool:
        return not self.problems

    def counts(self) -> dict[str, int]:
        return {kind: sum(1 for problem in self.problems if problem[0] == kind) for kind in PROBLEM_KINDS}

    def to_dict(self) -> dict[str, object]:
        counts = self.counts()
        listed = self.problems[:MAX_LISTED]
        return {
            "ok": self.ok,
            "kind": self.kind,
            "target": self.target,
            "manifest": self.manifest,
            "commit": self.commit,
            "root_tree": self.root_tree,
            "entries": self.entries,
            "head_commit": self.head_commit,
            "blobs_ok": self.blobs_ok,
            "trees_ok": self.trees_ok,
            "mode_check": self.mode_check,
            # Problems by kind, under one key: as top-level keys "manifest" and "commit" would
            # have overwritten the manifest's path and the commit it pins.
            "counts": counts,
            "problems": [{"kind": kind, "path": path, "detail": detail} for kind, path, detail in listed],
            "problems_listed": len(listed),
            "elapsed_sec": round(self.elapsed_sec, 3),
        }

    def text(self) -> str:
        counts = self.counts()
        head = "" if self.head_commit is None else f" [git HEAD {self.head_commit}]"
        found = ", ".join(f"{count} {kind}" for kind, count in counts.items() if count) or "none"
        lines = [
            f"era-upstream verify: {self.kind} {self.target}{head}",
            f"  manifest : {self.manifest}",
            f"             {self.description}",
            f"  content  : {self.blobs_ok} blobs and {self.trees_ok} trees match",
            f"  problems : {found}",
            f"  modes    : {self.mode_check}",
            f"  result   : {'OK' if self.ok else 'NOT the tree'}",
        ]
        lines += [f"  - {kind}: {path} ({detail})" for kind, path, detail in self.problems[:MAX_LISTED]]
        if len(self.problems) > MAX_LISTED:
            lines.append(f"  ... {len(self.problems) - MAX_LISTED} more")
        return "\n".join(lines)


def _new_report(kind: str, target: Path, manifest: Manifest, started: float) -> Report:
    report = Report(
        kind=kind,
        target=str(target),
        manifest=manifest.source or "(a manifest given in memory)",
        description=manifest.description,
        commit=manifest.commit,
        root_tree=manifest.root_tree,
        entries=len(manifest.entries),
    )
    report.problems.extend(("manifest", ".", problem) for problem in manifest.check())
    report.elapsed_sec = time.monotonic() - started
    return report


def _head_commit(root: Path) -> str | None:
    """The checked-out commit when the directory is a Git working tree, else None."""
    if not os.path.lexists(root / ".git"):
        return None
    try:
        return git(root, "rev-parse", "HEAD").decode().strip()
    except ToolError:
        return None


def _mode_check(what: str) -> str:
    if os.name == "posix":
        return f"verified ({sys.platform}: {what} the executable bit)"
    return f"not checked ({sys.platform} has no executable bit)"


def _kind_of(mode: int) -> str:
    if stat.S_ISDIR(mode):
        return "a directory"
    if stat.S_ISLNK(mode):
        return "a symlink"
    if stat.S_ISREG(mode):
        return "a regular file"
    return "something else"


# ---- verifying a directory -----------------------------------------------------------------------


def verify_directory(root: Path, manifest: Manifest, *, paths: Sequence[str] | None = None) -> Report:
    """Check a checkout, or the exact subset copied into an entry's private workspace."""
    started = time.monotonic()
    report = _new_report("directory", root, manifest, started)
    report.mode_check = _mode_check("every file is compared on")
    if not root.is_dir():
        report.problems.append(("type", ".", "not a directory"))
        return report
    if paths is not None:
        known = {entry.path for entry in manifest.entries}
        for path in paths:
            if path not in known:
                report.problems.append(("missing", path, "not in the pinned tree"))
    else:
        report.head_commit = _head_commit(root)
    if report.head_commit is not None and report.head_commit != manifest.commit:
        detail = f"the checkout is at {report.head_commit}, the manifest pins {manifest.commit}"
        report.problems.append(("commit", ".", detail))
    check_mode = os.name == "posix"
    insensitive = os.path.normcase("Aa") != "Aa"
    pending = [""]
    while pending:
        parent = pending.pop()
        folder = root if parent == "" else root.joinpath(*parent.split("/"))
        try:
            on_disk = list(os.scandir(folder))
        except OSError as error:
            report.problems.append(("type", parent or ".", f"cannot be read: {error}"))
            continue
        names = {item.name for item in on_disk}
        expected = manifest.children.get(parent, [])
        if paths is not None:
            expected = [
                entry for entry in expected
                if any(entry.path == p or entry.path.startswith(p + "/") or p.startswith(entry.path + "/") for p in paths)
            ]
        expected_names = {entry.name for entry in expected}
        for entry in expected:
            if entry.name not in names:
                detail = "not on disk"
                if insensitive:
                    folded = os.path.normcase(entry.name)
                    other = next((name for name in names if os.path.normcase(name) == folded), None)
                    if other is not None:
                        detail = f"only {other!r} is on disk: the name differs by case"
                report.problems.append(("missing", entry.path, detail))
                continue
            path = folder / entry.name
            if entry.type == "tree":
                if path.is_dir() and not path.is_symlink():
                    report.trees_ok += 1
                    pending.append(entry.path)
                else:
                    report.problems.append(("type", entry.path, "a directory is expected"))
            elif entry.type == "blob":
                _verify_file(report, path, entry, check_mode)
            else:
                detail = "a submodule: its content is not part of this manifest"
                report.problems.append(("gitlink", entry.path, detail))
        folded_expected = {os.path.normcase(name) for name in expected_names}
        for item in on_disk:
            if parent == "" and item.name == ".git":
                continue
            if item.name in expected_names or (insensitive and os.path.normcase(item.name) in folded_expected):
                continue  # present, or the same entry under another case (reported with that entry)
            where = posixpath.join(parent, item.name)
            if item.is_dir(follow_symlinks=False):
                report.problems.append(
                    ("extra", where, f"a directory the tree does not contain ({_inside(folder / item.name)})")
                )
            else:
                report.problems.append(("extra", where, "a file the tree does not contain"))
    report.elapsed_sec = time.monotonic() - started
    return report


def _inside(folder: Path) -> str:
    """A few names from a directory the tree does not contain, to say what it holds."""
    try:
        names = sorted(item.name for item in os.scandir(folder))
    except OSError:
        return "cannot be read"
    shown = ", ".join(names[:5])
    return f"holds {shown}{' …' if len(names) > 5 else ''}" if names else "empty"


def _verify_file(report: Report, path: Path, entry: Entry, check_mode: bool) -> None:
    try:
        info = os.lstat(path)
    except OSError as error:
        report.problems.append(("type", entry.path, f"cannot be read: {error}"))
        return
    if entry.mode == SYMLINK_MODE:
        if not stat.S_ISLNK(info.st_mode):
            detail = f"the tree has a symlink here; on disk is {_kind_of(info.st_mode)}"
            report.problems.append(("symlink", entry.path, detail))
        elif blob_oid(os.fsencode(os.readlink(path))) != entry.oid:
            report.problems.append(("changed", entry.path, "the link target is not the recorded one"))
        else:
            report.blobs_ok += 1
        return
    if not stat.S_ISREG(info.st_mode):
        detail = f"a regular file is expected, on disk is {_kind_of(info.st_mode)}"
        report.problems.append(("type", entry.path, detail))
        return
    with open(path, "rb") as source:
        found = _stream_oid(source, info.st_size)
    if found != entry.oid:
        report.problems.append(("changed", entry.path, _why_changed(path, entry, found, info.st_size)))
        return
    report.blobs_ok += 1
    if check_mode and bool(stat.S_IMODE(info.st_mode) & 0o111) != entry.executable:
        detail = f"the tree records {entry.mode}, on disk is {'100755' if info.st_mode & 0o111 else '100644'}"
        report.problems.append(("mode", entry.path, detail))


def _why_changed(path: Path, entry: Entry, found: str, size: int) -> str:
    """One sentence on how a file left the tree: converted line endings, its size, or its bytes."""
    if entry.size is not None and size > entry.size and oid_with_lf_endings(path, size) == entry.oid:
        return f"{LINE_ENDINGS}: {size - entry.size} of them"
    if entry.size is not None and size != entry.size:
        return f"recorded {entry.size} bytes, found {size}"
    return f"recorded content id {entry.oid}, found {found}"


# ---- verifying an archive ------------------------------------------------------------------------


def _member_path(name: str) -> str:
    name = name.rstrip("/")
    while name.startswith("./"):
        name = name[2:]
    return name


def _prepend(first: tarfile.TarInfo | None, rest: Iterator[tarfile.TarInfo]) -> Iterator[tarfile.TarInfo]:
    if first is not None:
        yield first
    yield from rest


def verify_archive(archive: Path, manifest: Manifest | None = None, *, prefix: str = "") -> tuple[Report, Manifest]:
    """The members of a tar archive against the manifest. A package built by ``archive`` carries
    its own manifest, which must equal the one given, if one is. Any other tar file is read as
    the tree itself (optionally under ``prefix``)."""
    started = time.monotonic()
    embedded: Manifest | None = None
    with tarfile.open(archive, mode="r|*") as tar:
        members = iter(tar)
        first = next(members, None)
        bundle = first is not None and _member_path(first.name) == ARCHIVE_HEADER
        if bundle:
            embedded = _embedded_manifest(tar, first, members, archive)
            rest: Iterator[tarfile.TarInfo] = members
        else:
            rest = _prepend(first, members)
        used = manifest if manifest is not None else embedded
        if used is None:
            raise ToolError(f"{archive} carries no manifest: pass --manifest, or verify a package built by `archive`")
        report = _new_report("archive", archive, used, started)
        report.mode_check = "verified (the archive records a mode for every entry)"
        if embedded is not None and embedded.dumps() != used.dumps():
            detail = "the manifest inside the archive is not the one given"
            report.problems.append(("package", ARCHIVE_MANIFEST, detail))
        seen: set[str] = set()
        for member in rest:
            if member.type == tarfile.XHDTYPE and member.name == "pax_global_header":
                continue
            name = _member_path(member.name)
            if bundle:
                if name == ARCHIVE_PREFIX:
                    continue  # the root directory itself
                if not name.startswith(ARCHIVE_PREFIX + "/"):
                    report.problems.append(("package", member.name, f"outside {ARCHIVE_PREFIX}/"))
                    continue
                relative = name[len(ARCHIVE_PREFIX) + 1 :]
            elif prefix:
                if not name.startswith(prefix):
                    report.problems.append(("package", member.name, f"outside the prefix {prefix}"))
                    continue
                relative = name[len(prefix) :]
            else:
                relative = name
            if relative in seen:
                report.problems.append(("package", relative, "listed twice in the archive"))
                continue
            seen.add(relative)
            entry = used.by_path.get(relative)
            if entry is None:
                report.problems.append(("extra", relative, "an entry the tree does not contain"))
                continue
            _verify_member(report, tar, member, entry)
        for entry in used.entries:
            if entry.path not in seen and not (entry.type == "tree" and _implied(entry.path, seen)):
                report.problems.append(("missing", entry.path, "not in the archive"))
    report.elapsed_sec = time.monotonic() - started
    return report, used


def _implied(folder: str, seen: set[str]) -> bool:
    return any(path.startswith(folder + "/") for path in seen)


def _embedded_manifest(
    tar: tarfile.TarFile, header_member: tarfile.TarInfo, members: Iterator[tarfile.TarInfo], archive: Path
) -> Manifest:
    stream = tar.extractfile(header_member)
    if stream is None:
        raise ToolError(f"{archive}: {ARCHIVE_HEADER} cannot be read")
    try:
        header = json.loads(stream.read())
    except ValueError as error:
        raise ToolError(f"{archive}: {ARCHIVE_HEADER} is not valid: {error}") from None
    if not isinstance(header, dict) or header.get("kind") != ARCHIVE_KIND:
        raise ToolError(f"{archive}: {ARCHIVE_HEADER} does not name it an era-upstream archive")
    if header.get("version") != ARCHIVE_VERSION:
        raise ToolError(f"{archive}: unsupported archive version {header.get('version')!r}")
    second = next(members, None)
    if second is None or _member_path(second.name) != ARCHIVE_MANIFEST:
        raise ToolError(f"{archive}: {ARCHIVE_MANIFEST} does not follow {ARCHIVE_HEADER}")
    stream = tar.extractfile(second)
    if stream is None:
        raise ToolError(f"{archive}: {ARCHIVE_MANIFEST} cannot be read")
    manifest = Manifest.parse(stream.read(), source=f"{archive}::{ARCHIVE_MANIFEST}")
    if manifest.commit != header.get("commit") or manifest.root_tree != header.get("root_tree"):
        raise ToolError(f"{archive}: {ARCHIVE_HEADER} and {ARCHIVE_MANIFEST} name different trees")
    return manifest


def _verify_member(report: Report, tar: tarfile.TarFile, member: tarfile.TarInfo, entry: Entry) -> None:
    if entry.type == "tree":
        if member.isdir():
            report.trees_ok += 1
        else:
            report.problems.append(("type", entry.path, "a directory is expected"))
        return
    if entry.type != "blob":
        detail = "a submodule: its content is not part of this manifest"
        report.problems.append(("gitlink", entry.path, detail))
        return
    if entry.mode == SYMLINK_MODE:
        if not member.issym():
            report.problems.append(("symlink", entry.path, "the tree has a symlink; the archive has a regular entry"))
        elif blob_oid(_encode(member.linkname)) != entry.oid:
            report.problems.append(("changed", entry.path, "the link target is not the recorded one"))
        else:
            report.blobs_ok += 1
        return
    if not member.isreg():
        report.problems.append(("type", entry.path, "a regular file is expected"))
        return
    stream = tar.extractfile(member)
    assert stream is not None  # a regular member always has a stream
    found = _stream_oid(stream, member.size)
    if found != entry.oid:
        report.problems.append(("changed", entry.path, f"recorded content id {entry.oid}, the archive has {found}"))
        return
    report.blobs_ok += 1
    if bool(member.mode & 0o111) != entry.executable:
        detail = f"the tree records {entry.mode}, the archive has {'100755' if member.mode & 0o111 else '100644'}"
        report.problems.append(("mode", entry.path, detail))


# ---- writing the release package ----------------------------------------------------------------


class _BlobReader:
    """Blobs streamed out of one ``git cat-file --batch`` process."""

    def __init__(self, repo: Path) -> None:
        try:
            self._process = subprocess.Popen(
                ["git", "-C", str(repo), "cat-file", "--batch"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
        except OSError as error:
            raise ToolError(f"git could not be run: {error}") from None

    def _announce(self, oid: str) -> int:
        assert self._process.stdin is not None and self._process.stdout is not None
        self._process.stdin.write(oid.encode("ascii") + b"\n")
        self._process.stdin.flush()
        line = self._process.stdout.readline()
        parts = line.split()
        if len(parts) != 3 or parts[1] != b"blob":
            raise ToolError(f"{oid} is not a blob of the repository: {line.decode().strip()}")
        return int(parts[2])

    def read(self, oid: str) -> bytes:
        size = self._announce(oid)
        data = self._process.stdout.read(size)  # type: ignore[union-attr]
        self._end_of_blob()
        return data

    def stream(self, oid: str, size: int) -> io.RawIOBase:
        """A read-only stream over one blob; ``end_of_blob`` closes it."""
        if self._announce(oid) != size:
            raise ToolError(f"{oid} is not {size} bytes in the repository")
        return _BlobStream(self._process.stdout, size)  # type: ignore[arg-type]

    def _end_of_blob(self) -> None:
        self._process.stdout.read(1)  # type: ignore[union-attr]  # the newline cat-file prints after a blob

    def close(self) -> None:
        try:
            if self._process.stdin is not None:
                self._process.stdin.close()
            self._process.wait(timeout=30)
        finally:
            if self._process.poll() is None:  # type: ignore[type-check]
                self._process.kill()


class _BlobStream(io.RawIOBase):
    def __init__(self, stdout: io.BufferedIOBase, left: int) -> None:
        super().__init__()
        self._stdout = stdout
        self._left = left

    def readable(self) -> bool:
        return True

    def readinto(self, buffer: memoryview) -> int:  # type: ignore[override]
        if self._left <= 0:
            return 0
        data = self._stdout.read(min(len(buffer), self._left))
        if not data:
            raise ToolError("git cat-file ended before the blob did")
        buffer[: len(data)] = data
        self._left -= len(data)
        return len(data)


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as source:
        while chunk := source.read(READ_CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


def write_archive(repo: Path, commit: str, manifest: Manifest, out: Path) -> dict[str, object]:
    """The release package of one commit: the header, the manifest, then the whole tree read from
    the Git objects — so the bytes and modes are the recorded ones, whatever this checkout has."""
    info = commit_info(repo, commit)
    if info["commit"] != manifest.commit or info["tree"] != manifest.root_tree:
        detail = f"the manifest pins {manifest.commit} (tree {manifest.root_tree}), the commit is {info['commit']}"
        raise ToolError(detail)
    problems = manifest.check()
    if problems:
        raise ToolError("the manifest cannot be trusted: " + "; ".join(problems))
    if read_tree(repo, info["commit"]) != manifest.entries:
        raise ToolError("the manifest does not list the entries of the commit's tree")
    mtime = int(datetime.fromisoformat(info["commit_time"]).timestamp())
    raw = manifest.raw or manifest.dumps()
    header = {
        "kind": ARCHIVE_KIND,
        "version": ARCHIVE_VERSION,
        "source": SOURCE_URL,
        "commit": info["commit"],
        "commit_time": info["commit_time"],
        "root_tree": info["tree"],
        "entries": len(manifest.entries),
        "tree": ARCHIVE_PREFIX,
        "manifest": ARCHIVE_MANIFEST,
        "manifest_sha256": hashlib.sha256(raw).hexdigest(),
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    temporary = out.with_name(out.name + ".tmp")
    with (
        open(temporary, "wb") as file,
        gzip.GzipFile(filename="", mode="wb", fileobj=file, compresslevel=6, mtime=0) as compressed,
        tarfile.open(fileobj=compressed, mode="w", format=tarfile.PAX_FORMAT) as tar,
    ):
        _add_bytes(tar, ARCHIVE_HEADER, json.dumps(header, sort_keys=True, indent=2).encode() + b"\n", mtime)
        _add_bytes(tar, ARCHIVE_MANIFEST, raw, mtime)
        _add_directory(tar, ARCHIVE_PREFIX, mtime)
        reader = _BlobReader(repo)
        try:
            for entry in manifest.entries:
                name = f"{ARCHIVE_PREFIX}/{entry.path}"
                if entry.type == "tree":
                    _add_directory(tar, name, mtime)
                elif entry.type == "commit":
                    raise ToolError(f"{entry.path} is a submodule: its content is not in this repository")
                elif entry.mode == SYMLINK_MODE:
                    _add_symlink(tar, name, _decode(reader.read(entry.oid)), mtime)
                else:
                    assert entry.size is not None
                    stream = reader.stream(entry.oid, entry.size)
                    _add_file(tar, name, entry.size, entry.mode, mtime, stream)
                    reader._end_of_blob()
        finally:
            reader.close()
    os.replace(temporary, out)
    return {
        "path": str(out),
        "size_bytes": out.stat().st_size,
        "sha256": _file_sha256(out),
        "commit": info["commit"],
        "root_tree": info["tree"],
        "entries": len(manifest.entries),
    }


def _member(name: str, mtime: int, mode: int, kind: bytes) -> tarfile.TarInfo:
    info = tarfile.TarInfo(name)
    info.type = kind
    info.mode = mode
    info.mtime = mtime
    info.uid = info.gid = 0
    info.uname = info.gname = ""
    return info


def _add_bytes(tar: tarfile.TarFile, name: str, data: bytes, mtime: int) -> None:
    info = _member(name, mtime, 0o644, tarfile.REGTYPE)
    info.size = len(data)
    tar.addfile(info, io.BytesIO(data))


def _add_directory(tar: tarfile.TarFile, name: str, mtime: int) -> None:
    tar.addfile(_member(name, mtime, 0o755, tarfile.DIRTYPE))


def _add_file(tar: tarfile.TarFile, name: str, size: int, mode: str, mtime: int, stream: io.RawIOBase) -> None:
    info = _member(name, mtime, 0o755 if mode == "100755" else 0o644, tarfile.REGTYPE)
    info.size = size
    tar.addfile(info, stream)


def _add_symlink(tar: tarfile.TarFile, name: str, target: str, mtime: int) -> None:
    info = _member(name, mtime, 0o777, tarfile.SYMTYPE)
    info.linkname = target
    tar.addfile(info)


# ---- a checkout ----------------------------------------------------------------------------------


def sync(superproject: Path, tree: Path, manifest_path: Path, *, repair: bool = True) -> tuple[Report, list[str]]:
    """Brings the submodule at ``tree`` to the commit the superproject pins, with line-ending
    conversion off, and verifies it. Files whose only difference is CRLF are checked out again
    with conversion off when ``repair`` is set; anything else is reported."""
    manifest = Manifest.load(manifest_path)
    try:
        relative = tree.resolve().relative_to(superproject.resolve()).as_posix()
    except ValueError:
        raise ToolError(f"{tree} is not inside {superproject}") from None
    # Conversion off for this checkout, and off for the ones that follow in this clone.
    git(superproject, "-c", "core.autocrlf=false", "submodule", "update", "--init", "--recursive", "--", relative)
    git(tree, "config", "core.autocrlf", "false")
    report = verify_directory(tree, manifest)
    converted: list[str] = []
    if not report.ok and repair:
        converted = [
            path for kind, path, detail in report.problems if kind == "changed" and detail.startswith(LINE_ENDINGS)
        ]
        if converted:
            # Git's own writer with conversion off: the bytes of the objects. ``--index`` makes it
            # record the new stat information too — otherwise the index keeps the converted size
            # and ``git status`` reports every rewritten file as modified.
            paths = b"".join(_encode(path) + b"\0" for path in converted)
            git(
                tree,
                "-c",
                "core.autocrlf=false",
                "checkout-index",
                "--force",
                "--index",
                "-z",
                "--stdin",
                stdin=paths,
            )
            report = verify_directory(tree, manifest)
    return report, converted


# ---- the command line ----------------------------------------------------------------------------


def _json(value: object) -> str:
    return json.dumps(value, indent=2, ensure_ascii=False)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="era-upstream", description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)

    listing = commands.add_parser("manifest", help="write the reference list of a commit")
    listing.add_argument("--repo", type=Path, default=DEFAULT_TREE, help="a checkout of the official repository")
    listing.add_argument("--commit", default="HEAD")
    listing.add_argument("--out", type=Path, default=DEFAULT_MANIFEST)
    listing.add_argument("--json", action="store_true")

    checking = commands.add_parser("verify", help="verify a directory tree or an archive")
    checking.add_argument("--tree", type=Path, help="a directory holding the tree (default: the submodule)")
    checking.add_argument("--archive", type=Path, help="a tar archive instead of a directory")
    checking.add_argument("--manifest", type=Path, help="default: the committed manifest")
    checking.add_argument("--prefix", default="", help="archive only: the tree sits under this directory")
    checking.add_argument("--json", action="store_true")

    packing = commands.add_parser("archive", help="write the release package of a commit")
    packing.add_argument("--repo", type=Path, default=DEFAULT_TREE)
    packing.add_argument("--commit", default="HEAD")
    packing.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    packing.add_argument("--out", type=Path, help="default: upstream/dist/era-upstream-<commit>.tar.gz")
    packing.add_argument("--json", action="store_true")

    updating = commands.add_parser("sync", help="make a checkout the pinned tree and verify it")
    updating.add_argument("--superproject", type=Path, default=REPO_ROOT)
    updating.add_argument("--tree", type=Path, default=DEFAULT_TREE)
    updating.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    updating.add_argument("--no-repair", action="store_true", help="report converted line endings, do not rewrite them")
    updating.add_argument("--json", action="store_true")

    args = parser.parse_args(argv)
    try:
        if args.command == "manifest":
            info = commit_info(args.repo, args.commit)
            manifest = Manifest.build(read_tree(args.repo, info["commit"]), info)
            problems = manifest.check()
            if problems:
                raise ToolError("the tree of the commit cannot be listed consistently: " + "; ".join(problems))
            args.out.parent.mkdir(parents=True, exist_ok=True)
            temporary = args.out.with_name(args.out.name + ".tmp")
            temporary.write_bytes(manifest.dumps())
            os.replace(temporary, args.out)
            summary = {
                "manifest": str(args.out),
                **{key: manifest.header[key] for key in ("source", "commit", "commit_time", "root_tree")},
                **{
                    key: manifest.header[key]
                    for key in ("entries", "blobs", "trees", "symlinks", "executables", "gitlinks")
                },
            }
            print(_json(summary) if args.json else f"era-upstream manifest: {args.out}\n  {manifest.description}")
            return 0
        if args.command == "verify":
            if args.archive is not None:
                manifest = Manifest.load(args.manifest) if args.manifest else None
                report, used = verify_archive(args.archive, manifest, prefix=args.prefix)
            else:
                tree = args.tree or DEFAULT_TREE
                report = verify_directory(tree, Manifest.load(args.manifest or DEFAULT_MANIFEST))
                used = None
            if args.json:
                print(_json({**report.to_dict(), "root_tree": used.root_tree if used else report.root_tree}))
            else:
                print(report.text())
            return 0 if report.ok else EXIT_MISMATCH
        if args.command == "archive":
            manifest = Manifest.load(args.manifest)
            info = commit_info(args.repo, args.commit)
            out = args.out or DEFAULT_ARCHIVE_DIR / f"era-upstream-{info['commit'][:12]}.tar.gz"
            summary = write_archive(args.repo, info["commit"], manifest, out)
            print(
                _json(summary)
                if args.json
                else "era-upstream archive: " + "\n  ".join(f"{k}: {v}" for k, v in summary.items())
            )
            return 0
        if args.command == "sync":
            report, repaired = sync(args.superproject, args.tree, args.manifest, repair=not args.no_repair)
            if args.json:
                print(_json({**report.to_dict(), "repaired": repaired}))
            else:
                print(report.text())
                if repaired:
                    print(f"  rewritten from the Git objects (line endings): {len(repaired)} files")
            return 0 if report.ok else EXIT_MISMATCH
        raise AssertionError(args.command)
    except ToolError as error:
        print(f"era-upstream: {error}", file=sys.stderr)
        return EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())

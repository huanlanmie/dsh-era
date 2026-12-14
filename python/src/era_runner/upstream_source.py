"""The T02 verification, run from inside the service.

An official entry is about to run from a copy of the pinned tree, so the tree is verified
first with the very tool that verifies a checkout, a CI runner and a release archive
(``tools/era_upstream.py``). The tool is loaded from its file: it is standard library only
and is not part of the package, so there is one implementation and one report format.

Two places ask: the supervisor, right before it starts an entry (nothing runs from a tree
that does not verify), and the entry listing, so that the dashboard can say "the source
version matches" — or why it does not — before anybody clicks start.
"""

from __future__ import annotations

import importlib.util
import os
import stat
import sys
from collections.abc import Mapping
from pathlib import Path
from types import ModuleType
from typing import Any

PROBLEM_KINDS = ("manifest", "commit", "missing", "changed", "extra", "type", "mode", "symlink", "gitlink", "package")


def _undecided(tree: Path, manifest: Path, error: BaseException) -> dict[str, Any]:
    counts = {kind: 0 for kind in PROBLEM_KINDS}
    return {
        "ok": False,
        "kind": "directory",
        "target": str(tree),
        "manifest": str(manifest),
        "commit": "",
        "root_tree": "",
        "entries": 0,
        "head_commit": None,
        "blobs_ok": 0,
        "trees_ok": 0,
        "mode_check": "",
        "counts": counts,
        "problems": [{"kind": "tool", "path": ".", "detail": f"{type(error).__name__}: {error}"}],
        "problems_listed": 1,
        "elapsed_sec": 0.0,
    }


def load_tool(path: Path) -> ModuleType:
    spec = importlib.util.spec_from_file_location("era_upstream_tool", path)
    if spec is None or spec.loader is None:
        raise OSError(f"cannot load the verification tool: {path}")
    module = importlib.util.module_from_spec(spec)
    # The tool defines dataclasses: they look their module up while being created.
    sys.modules[spec.name] = module
    try:
        spec.loader.exec_module(module)
    except BaseException:
        sys.modules.pop(spec.name, None)
        raise
    return module


def verify_tree(tool_path: Path, tree: Path, manifest: Path, *, paths: list[str] | None = None) -> dict[str, Any]:
    """``Report.to_dict()`` of the tool, or a report saying why the tool could not decide
    (``ok`` is False in that case too)."""
    try:
        tool = load_tool(tool_path)
        return dict(tool.verify_directory(tree, tool.Manifest.load(manifest), paths=paths).to_dict())
    except Exception as error:  # noqa: BLE001 - a tool that cannot decide must still report
        return _undecided(tree, manifest, error)


def problems_in_words(report: Mapping[str, Any], shown: int = 3) -> str:
    """What a report that is not OK found, in one sentence: the first few problems by path,
    then how many more there are."""
    problems = [item for item in report.get("problems") or [] if isinstance(item, Mapping)]
    total = sum((report.get("counts") or {}).values()) or len(problems)
    first = "; ".join(f"{item.get('kind')}: {item.get('path')}" for item in problems[:shown])
    more = f"; and {total - shown} more" if total > shown else ""
    return f"({total} problems): {first}{more}"


def tree_stamp(tree: Path) -> tuple[int, int, int, int]:
    """What a walk of a tree sees without reading a file: how many files and folders, how many
    bytes, and the newest modification time. Enough to know when the tree changed since it
    was last verified — which cost seconds, because it hashes every file."""
    files = folders = 0
    size = 0
    newest = 0
    for folder, names, files_here in os.walk(tree):
        folders += len(names)
        files += len(files_here)
        for name in files_here:
            try:
                info = os.lstat(os.path.join(folder, name))
            except OSError:
                continue
            if stat.S_ISREG(info.st_mode):
                size += info.st_size
            newest = max(newest, info.st_mtime_ns)
    return files, folders, size, newest

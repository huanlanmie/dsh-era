"""Folders on this machine, listed for the dashboard's directory picker.

Read-only, except for creating a folder the user names in the picker. The service runs as its own
user, so the picker sees exactly what that user may see; nothing here elevates anything. Only
names are listed, never file contents.
"""

from __future__ import annotations

import os
from pathlib import Path

from era_runner.protocol import api_models as api
from era_runner.service.files import ServiceError

MAX_ENTRIES = 5000


def expand(raw: str) -> Path:
    """`~` is the service user's home; anything else must be absolute."""
    text = raw.strip()
    if text in ("", "~"):
        return Path.home()
    if text.startswith(("~/", "~\\")):
        return Path.home() / text[2:]
    path = Path(text)
    if not path.is_absolute():
        raise ServiceError("bad-request", f"not an absolute path: {raw!r} (start with / or ~)", 400)
    return path.resolve()


def list_folder(raw: str, *, files: bool = False) -> api.FsListing:
    """The folders (and, with ``files``, the files) directly inside one folder."""
    path = expand(raw)
    if not path.is_dir():
        raise ServiceError("not-found", f"not a folder: {path}", 404)
    try:
        children = sorted(path.iterdir(), key=lambda item: item.name.lower())
    except PermissionError as error:
        raise ServiceError("forbidden", f"permission denied: {path}", 403) from error
    except OSError as error:
        raise ServiceError("not-found", f"cannot read {path}: {error.strerror or error}", 404) from error

    entries: list[api.FsEntry] = []
    truncated = False
    for child in children:
        try:
            if child.is_dir():  # follows symlinks: a link to a folder is listed as a folder
                entry = api.FsEntry(name=child.name, path=str(child), kind="dir")
            elif files and child.is_file():
                entry = api.FsEntry(name=child.name, path=str(child), kind="file", size=child.stat().st_size)
            else:
                continue
        except OSError:
            continue  # a dangling link or a folder the user may not look into
        if len(entries) >= MAX_ENTRIES:
            truncated = True
            break
        entries.append(entry)
    entries.sort(key=lambda entry: (entry.kind != "dir", entry.name.startswith("."), entry.name.lower()))
    parent = path.parent
    return api.FsListing(
        path=str(path),
        parent=None if parent == path else str(parent),
        home=str(Path.home()),
        entries=entries,
        truncated=truncated,
    )


def make_folder(raw: str) -> Path:
    """Creates a folder (and whatever parents it needs); an existing folder is fine."""
    path = expand(raw)
    try:
        path.mkdir(parents=True, exist_ok=True)
    except PermissionError as error:
        raise ServiceError("forbidden", f"permission denied: {path}", 403) from error
    except OSError as error:
        raise ServiceError("bad-request", f"cannot create {path}: {error.strerror or error}", 400) from error
    if not os.access(path, os.W_OK):
        raise ServiceError("forbidden", f"{path} exists but is not writable by the service user", 403)
    return path

"""Safe read access to one run directory's files (logs, programs, diffs, evaluation outputs).

Paths are always relative to the run directory and must resolve inside it; the workspace's git
database is off limits; text is capped to the last ``max_bytes`` (the tail is what matters in a
log) and binaries beyond the cap are refused rather than truncated.
"""

from __future__ import annotations

import base64
from collections.abc import Iterator
from pathlib import Path, PurePosixPath
from urllib.parse import quote

from era_runner.protocol import api_models as api

TEXT_EXTENSIONS = {
    ".log",
    ".txt",
    ".md",
    ".json",
    ".jsonl",
    ".patch",
    ".diff",
    ".py",
    ".yaml",
    ".yml",
    ".csv",
    ".tsv",
    ".toml",
    ".ini",
    ".cfg",
    ".sh",
    ".ps1",
    ".out",
    ".err",
}
SNIFF_BYTES = 8192
# A streamed download reads this much at a time: a file of any size goes out without being held.
CHUNK_BYTES = 1 << 20


class ServiceError(Exception):
    """A failure that maps to an ErrorResponse and an HTTP status."""

    def __init__(self, code: str, message: str, status: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def resolve_inside(root: Path, relative: str) -> Path:
    """The absolute path of ``relative`` under ``root``, or a ServiceError when it escapes."""
    pure = PurePosixPath(relative.replace("\\", "/"))
    if pure.is_absolute() or ".." in pure.parts or not pure.parts:
        raise ServiceError("forbidden", "path must be a relative path inside the run directory", 403)
    root = root.resolve()
    path = (root / Path(*pure.parts)).resolve()
    if not path.is_relative_to(root):
        raise ServiceError("forbidden", "path must be a relative path inside the run directory", 403)
    if ".git" in path.relative_to(root).parts:
        raise ServiceError("forbidden", "the workspace git database is not readable", 403)
    return path


def read_run_file(run_dir: Path, relative: str, max_bytes: int, *, path: Path | None = None) -> api.FileContent:
    """One file of a run. ``path`` says where the file really is when it is not under the run
    folder (an original entry may write its results elsewhere on the machine)."""
    target = resolve_inside(run_dir, relative) if path is None else path
    if not target.exists():
        raise ServiceError("not-found", f"no such file: {relative}", 404)
    if not target.is_file():
        raise ServiceError("bad-request", f"not a file: {relative}", 400)

    size = target.stat().st_size
    with target.open("rb") as handle:
        head = handle.read(SNIFF_BYTES)
    binary = target.suffix.lower() not in TEXT_EXTENSIONS and b"\0" in head
    if binary:
        if size > max_bytes:
            raise ServiceError(
                "too-large", f"{relative} is {size} bytes; the limit for binary files is {max_bytes}", 413
            )
        return api.FileContent(
            run_id=run_dir.name,
            path=relative,
            encoding="base64",
            content=base64.b64encode(target.read_bytes()).decode("ascii"),
            size_bytes=size,
            truncated=False,
        )

    truncated = size > max_bytes
    with target.open("rb") as handle:
        data = handle.read(max_bytes)
        if truncated:
            # Keep the tail, starting at a whole line; when the last line alone exceeds the cap,
            # keep the end of that line rather than returning nothing.
            handle.seek(size - max_bytes)
            handle.readline()
            data = handle.read(max_bytes)
            if not data:
                handle.seek(size - max_bytes)
                data = handle.read(max_bytes)
    return api.FileContent(
        run_id=run_dir.name,
        path=relative,
        encoding="utf-8",
        content=data.decode("utf-8", errors="replace"),
        size_bytes=size,
        truncated=truncated,
    )


# ---- a file downloaded whole, whatever its size ------------------------------------------------
#
# `read_run_file` is for looking at a file in the dashboard: it keeps to a cap, and a binary
# file over it is refused. A download is the other use: the bytes go out as they are read, from
# the same places `read_run_file` reads and under the same rules (the path stays inside the run,
# the workspace git database is off limits).


def download_name(relative: str) -> str:
    """What a downloaded file is saved as: the last stretch of its path in the run."""
    return PurePosixPath(relative.replace("\\", "/")).name


def download_headers(relative: str) -> dict[str, str]:
    """Headers that make a browser save the answer as the file it is, under its own name."""
    return {
        "content-disposition": f"attachment; filename*=UTF-8''{quote(download_name(relative))}",
        "cache-control": "no-store",
    }


def stream_run_file(target: Path, chunk_bytes: int = CHUNK_BYTES) -> Iterator[bytes]:
    """The bytes of a file as they are read. Whatever the file's size, no more than one chunk of
    it is held at a time; a file that changes while it goes out is sent as it is read."""
    with target.open("rb") as handle:
        while chunk := handle.read(chunk_bytes):
            yield chunk

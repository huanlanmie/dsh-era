"""The append-only event log of a run and the layout of its run directory (design rule 10).

``events.jsonl`` is the single source of truth. ``summary.json`` is a projection rewritten after
every event so that listing runs never folds the log.
"""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from era_runner.protocol import events as ev

STOP_FILE = "STOP"


class EventLog:
    """Appends events to ``events.jsonl``; ``seq`` continues from what is already on disk."""

    def __init__(self, path: Path, run_id: str) -> None:
        self.path = path
        self.run_id = run_id
        self.last_seq = 0
        if path.exists():
            for event in read_events(path):
                self.last_seq = event.seq
        self._handle = path.open("a", encoding="utf-8")

    def append(self, type_: str, data: BaseModel) -> ev.Event:
        event = ev.event_class_for(type_)(
            seq=self.last_seq + 1,
            time=datetime.now(UTC),
            run_id=self.run_id,
            data=data,
        )
        self._handle.write(event.model_dump_json() + "\n")
        self._handle.flush()
        self.last_seq = event.seq
        return event

    def close(self) -> None:
        self._handle.close()


def read_events(path: Path) -> Iterator[ev.Event]:
    """Events of a log file in ``seq`` order; a truncated last line (a crash mid-write) is skipped."""
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                yield ev.parse_event(line)
            except ValueError:
                continue


READ_ATTEMPTS = 50
RETRY_SEC = 0.02


def read_json(path: Path) -> dict[str, Any] | None:
    """The JSON object a file holds, or None when there is no such file or it holds none.

    A file that is there but cannot be opened at this instant is asked again for a moment
    before it counts as missing: on Windows another program may hold it (a scanner going
    through the folder that was just written), and a record that cannot be read is not a
    record that is not there."""
    for attempt in range(READ_ATTEMPTS):
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except PermissionError:
            if attempt == READ_ATTEMPTS - 1:
                return None
            time.sleep(RETRY_SEC)
        except (OSError, ValueError):
            return None
    return None


def write_json(path: Path, payload: dict[str, Any]) -> None:
    """Writes atomically (a temp file replaced into place), creating the folder when needed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    _replace(tmp, path)


REPLACE_ATTEMPTS = 50


def _replace(tmp: Path, path: Path) -> None:
    """Replaces ``path`` with ``tmp``, waiting out a reader.

    On Windows a replace fails while another process has the target open — the dashboard's
    poll reading ``summary.json`` exactly when the worker rewrites it. The reader lets go
    within milliseconds, so a few short retries turn that race into nothing.
    """
    for attempt in range(REPLACE_ATTEMPTS):
        try:
            tmp.replace(path)
            return
        except PermissionError:
            if attempt == REPLACE_ATTEMPTS - 1:
                raise
            time.sleep(0.02)


class RunStore:
    """One run directory."""

    def __init__(self, root: Path) -> None:
        self.root = root

    @property
    def events_path(self) -> Path:
        return self.root / "events.jsonl"

    @property
    def summary_path(self) -> Path:
        return self.root / "summary.json"

    @property
    def stop_path(self) -> Path:
        return self.root / STOP_FILE

    @property
    def workspace(self) -> Path:
        return self.root / "workspace"

    @property
    def candidates(self) -> Path:
        return self.root / "candidates"

    def candidate_dir(self, candidate_id: str) -> Path:
        return self.candidates / candidate_id

    def request_stop(self) -> None:
        self.stop_path.touch()

    def stop_requested(self) -> bool:
        return self.stop_path.exists()

    def relative(self, path: Path) -> str:
        """A path under the run directory as a forward-slash relative path (the wire form)."""
        try:
            return path.resolve().relative_to(self.root.resolve()).as_posix()
        except ValueError:
            return path.as_posix()

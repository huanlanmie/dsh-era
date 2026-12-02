"""Unified diffs between a candidate and its parent or the baseline."""

from __future__ import annotations

import difflib

MAX_DIFF_LINES = 4000


def unified_diff(old: str, new: str, *, fromfile: str, tofile: str, path: str = "program") -> str:
    """A unified diff (3 lines of context); empty when the texts are identical."""
    lines = difflib.unified_diff(
        old.splitlines(keepends=True),
        new.splitlines(keepends=True),
        fromfile=fromfile,
        tofile=tofile,
        n=3,
    )
    text = "".join(lines)
    if text and not text.endswith("\n"):
        text += "\n\\ No newline at end of file\n"
    return text


def clip_diff(text: str, max_lines: int = MAX_DIFF_LINES) -> tuple[str, bool]:
    """The first ``max_lines`` lines of a diff and whether anything was cut."""
    lines = text.splitlines(keepends=True)
    if len(lines) <= max_lines:
        return text, False
    return "".join(lines[:max_lines]) + f"\n... ({len(lines) - max_lines} more lines)\n", True

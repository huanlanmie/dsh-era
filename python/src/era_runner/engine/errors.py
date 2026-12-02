"""Exceptions shared by the engine and its adapters."""

from __future__ import annotations


class RunStopped(Exception):
    """A stop was requested (the run directory's STOP file); the search ends where it is."""


class TaskNotReady(Exception):
    """The task cannot run yet: a file is missing or a guard line is not locked."""

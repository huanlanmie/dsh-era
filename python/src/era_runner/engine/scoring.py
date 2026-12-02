"""Scoring (D2): raw metrics -> guard verdicts -> the one score FUTS maximizes.

FUTS maximizes the search score. ``direction: max`` maps the primary metric to itself,
``direction: min`` maps it to its negative. A candidate that violates a guard line gets
``search.violation_score``; one that fails to execute or evaluate gets ``search.failure_score``.
Both sentinels are finite so the event log stays valid JSON (design rule 11).
"""

from __future__ import annotations

import math
from typing import Literal

from era_runner.protocol.events import GuardVerdict
from era_runner.protocol.task_spec import GuardSpec, TaskSpec

FailureStage = Literal["generate", "execute", "evaluate"]

_OPS = {
    "<=": lambda a, b: a <= b,
    ">=": lambda a, b: a >= b,
    "<": lambda a, b: a < b,
    ">": lambda a, b: a > b,
    "==": lambda a, b: a == b,
}


class CandidateFailure(Exception):
    """A candidate could not be produced, executed or evaluated."""

    def __init__(self, stage: FailureStage, reason: str) -> None:
        super().__init__(reason)
        self.stage: FailureStage = stage
        self.reason = reason


def evaluate_guards(metrics: dict[str, float], guards: list[GuardSpec]) -> list[GuardVerdict]:
    """Applies every guard line to the candidate's metrics."""
    verdicts: list[GuardVerdict] = []
    for guard in guards:
        if guard.metric not in metrics:
            raise CandidateFailure("evaluate", f"the evaluator did not report the guarded metric {guard.metric!r}")
        actual = metrics[guard.metric]
        passed = _OPS[guard.op](actual, guard.value)
        relation = f"{guard.metric}={actual:.6g} {guard.op} {guard.value:.6g}"
        verdicts.append(
            GuardVerdict(
                metric=guard.metric,
                op=guard.op,
                value=guard.value,
                actual=actual,
                passed=passed,
                reason=relation if passed else f"{relation} (violated)",
            )
        )
    return verdicts


def search_score(metrics: dict[str, float], task: TaskSpec) -> tuple[float, list[GuardVerdict], str]:
    """The search score, the guard verdicts and why a sentinel was used (empty string when not)."""
    declared = list(dict.fromkeys([m.name for m in task.metrics] + [g.metric for g in task.guards]))
    missing = [n for n in declared if n not in metrics or not math.isfinite(metrics[n])]
    if missing:
        raise CandidateFailure("evaluate", f"missing or non-finite metrics: {missing}")

    verdicts = evaluate_guards(metrics, task.guards)
    violated = [v for v in verdicts if not v.passed]
    if violated:
        return task.search.violation_score, verdicts, "guard violated: " + "; ".join(v.reason for v in violated)

    primary = task.primary_metric
    raw = metrics[primary.name]
    return (raw if primary.direction == "max" else -raw), verdicts, ""

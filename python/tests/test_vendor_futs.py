"""Smoke tests of the vendored upstream futs.py (pinned ERA commit)."""

import hashlib
from pathlib import Path

import pytest

from era_runner.vendor.era import ERA_FUTS_SHA256, futs

FUTS_PATH = Path(futs.__file__)


def test_vendored_file_is_verbatim() -> None:
    """Design rule 9: the upstream algorithm is never edited."""
    assert hashlib.sha256(FUTS_PATH.read_bytes()).hexdigest() == ERA_FUTS_SHA256


def test_search_returns_best_by_raw_score() -> None:
    problem = futs.Problem("demo")
    scripts = iter(["v1", "v2", "v3"])
    scores = {"v0": 0.0, "v1": -0.5, "v2": 0.2, "v3": -0.1}

    def generate(problem: futs.Problem, parent_solution: futs.Solution, parent_score: float) -> futs.Solution:
        return futs.Solution(next(scripts))

    def execute(problem: futs.Problem, solution: futs.Solution) -> float:
        return scores[solution.program]

    best, score = futs.search(
        problem=problem,
        initial_solution=futs.Solution("v0"),
        initial_score=0.0,
        generate_fn=generate,
        execute_fn=execute,
        num_iterations=3,
    )

    assert (best.program, score) == ("v2", pytest.approx(0.2))


def test_rank_scores_are_ascending_ranks() -> None:
    nodes = [
        futs.Node(index=0, parent_index=None, solution=futs.Solution("a"), score=0.0),
        futs.Node(index=1, parent_index=0, solution=futs.Solution("b"), score=1.0),
        futs.Node(index=2, parent_index=0, solution=futs.Solution("c"), score=-1.0),
    ]
    futs.compute_rank_scores(nodes)
    assert [n.rank_score for n in nodes] == [0.5, 1.0, 0.0]

    # A single node gets 0.5 in the code (the paper says 1; either way the root is selected).
    futs.compute_rank_scores(nodes[:1])
    assert nodes[0].rank_score == 0.5


def test_puct_prefers_highest_rank_on_equal_visits() -> None:
    nodes = [
        futs.Node(index=0, parent_index=None, solution=futs.Solution("a"), score=0.0),
        futs.Node(index=1, parent_index=0, solution=futs.Solution("b"), score=1.0),
        futs.Node(index=2, parent_index=0, solution=futs.Solution("c"), score=-1.0),
    ]
    for node in nodes:
        node.num_visits = 1
    futs.compute_rank_scores(nodes)
    futs.compute_pucts(nodes, c_puct=1.0)
    assert max(nodes, key=lambda n: n.puct).index == 1


def test_backpropagate_visit_climbs_to_the_root() -> None:
    nodes = [
        futs.Node(index=0, parent_index=None, solution=futs.Solution("a"), score=0.0),
        futs.Node(index=1, parent_index=0, solution=futs.Solution("b"), score=1.0),
    ]
    futs.backpropagate_visit(nodes, nodes[1])
    assert [n.num_visits for n in nodes] == [1, 1]


def test_exception_in_execute_aborts_the_whole_search() -> None:
    """Why design rule 11 exists: the engine's execute callback must never raise."""

    def generate(problem: futs.Problem, parent_solution: futs.Solution, parent_score: float) -> futs.Solution:
        return futs.Solution("child")

    def execute(problem: futs.Problem, solution: futs.Solution) -> float:
        raise RuntimeError("candidate crashed")

    with pytest.raises(RuntimeError, match="candidate crashed"):
        futs.search(
            problem=futs.Problem("demo"),
            initial_solution=futs.Solution("root"),
            initial_score=0.0,
            generate_fn=generate,
            execute_fn=execute,
            num_iterations=1,
        )

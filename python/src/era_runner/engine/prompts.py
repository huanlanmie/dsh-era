"""The prompt of the generator (D10).

It follows what the paper's real runs did: the problem description, the parent program and its
results, the research idea behind it, and — when the parent failed — the execution error, so the
model repairs instead of guessing. The reply is one JSON object (hypothesis, changes, program).
"""

from __future__ import annotations

from era_runner.engine.interfaces import GenerationContext

SYSTEM_PROMPT = (
    "You are an expert Python programmer and data scientist. You improve a program one focused,"
    " well-motivated change at a time, and you always answer with a single JSON object."
)

_JSON_FENCE = "```"


def _fence(program: str, language: str = "python") -> str:
    return f"{_JSON_FENCE}{language}\n{program.rstrip()}\n{_JSON_FENCE}"


def build_messages(
    *,
    problem_description: str,
    parent_program: str,
    context: GenerationContext,
) -> list[dict[str, str]]:
    """Chat messages for one draw; after an invalid reply append ``feedback_messages`` instead."""
    better = "higher is better" if context.direction == "max" else "lower is better"
    sections = [
        "# Problem",
        problem_description.strip(),
        (
            "# Program contract\n"
            f"- The program is ONE Python file named `{context.editable}`; always reply with the complete file.\n"
            f"- It must define `{context.entry_point}` at the top level.\n"
            "- Keep every constraint of the problem statement (allowed libraries, time limit, output shape)."
        ),
        "# Current program (the parent)",
        _fence(parent_program),
    ]

    if context.parent_metrics:
        primary_value = context.parent_metrics.get(context.primary_metric, float("nan"))
        lines = [f"- primary metric `{context.primary_metric}`: {primary_value:.6g} ({better})"]
        others = [
            f"- `{name}`: {value:.6g}"
            for name, value in context.parent_metrics.items()
            if name != context.primary_metric
        ]
        lines.extend(others)
        if context.parent_guards:
            lines.append("- guard lines:")
            lines.extend(
                f"  - {v.metric} {v.op} {v.value:g}: {v.actual:.6g} → {'ok' if v.passed else 'VIOLATED'}"
                for v in context.parent_guards
            )
        sections.extend(["# Results of the current program", "\n".join(lines)])
    if context.parent_hypothesis:
        sections.extend(["# Hypothesis behind the current program", context.parent_hypothesis.strip()])
    if context.parent_changes:
        sections.extend(
            ["# Changes that produced the current program", "\n".join(f"- {c}" for c in context.parent_changes)]
        )
    if context.last_error_log:
        sections.extend(
            [
                "# Last execution error (fix this first)",
                "The current program failed. Repair the error before trying anything else.\n"
                + _fence(context.last_error_log.rstrip(), ""),
            ]
        )
    for index, material in enumerate(context.research_materials, start=1):
        sections.extend([f"# Research material {index}", material.strip()])

    task = (
        "Propose ONE child program: a single focused change that is likely to improve the primary"
        " metric while respecting every guard line. Do not rewrite working parts without a reason.\n"
        "Reply with ONE JSON object and nothing else:\n"
        '{"hypothesis": "<1-2 sentences: what you change and why>", '
        '"changes": ["<change>", ...], "program": "<the complete file>"}\n'
        'Write "hypothesis" and "changes" in the language of the problem statement.'
    )
    sections.append("# Your task")
    sections.append(task)

    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": "\n\n".join(sections)},
    ]


def feedback_messages(reply: str, rejection: str) -> list[dict[str, str]]:
    """Appended after an invalid reply so the model can correct itself."""
    return [
        {"role": "assistant", "content": reply},
        {
            "role": "user",
            "content": (
                f"Your reply was rejected: {rejection}\n"
                "Answer again with ONE JSON object that contains the complete corrected program."
            ),
        },
    ]

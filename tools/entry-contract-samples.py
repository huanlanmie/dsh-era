#!/usr/bin/env python3
"""Write the request samples both contract sides are tested against.

``docs/contracts/entry-launch.samples.json`` holds start-entry requests with the verdict each
must get from the TypeScript schema (``plugin/src/wire.ts``) and from the Python one
(``python/src/era_runner/protocol/api_models.py``). This script writes the file, computing the
reference digests of the accepted text, so neither side is tested against its own output.

Standard library only. Run it after changing a sample; the tests only read the file.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT = REPO_ROOT / "docs" / "contracts" / "entry-launch.samples.json"

CASES = [
    ("nothing at all: every input is left to the entry", {}, "accept"),
    ("an empty inputs object", {"inputs": {}}, "accept"),
    (
        "numbers, a switch, a label and a request id",
        {"inputs": {"nodes": 10, "ratio": 0.5, "skip": True}, "label": "对照运行", "request_id": "a1b2c3d4-run-0001"},
        "accept",
    ),
    ("chinese text", {"inputs": {"prompt": "请改进批次整合：使用 BBKNN。"}}, "accept"),
    ("several lines, a tab, a trailing newline", {"inputs": {"prompt": "第一行\nsecond line\n\tindented\nlast line\n"}}, "accept"),
    (
        "quotes, a backslash, variable-looking text, percent signs",
        {"inputs": {"prompt": 'He said "hello" and \'bye\'; backslash \\ and $HOME ${root} %PATH%'}},
        "accept",
    ),
    ("backticks and a fenced block", {"inputs": {"prompt": "run `scanpy.pp.neighbors` then ```python\nimport scanpy\n```"}}, "accept"),
    ("leading and trailing whitespace", {"inputs": {"prompt": "  leading and trailing  \n\t"}}, "accept"),
    (
        "a Windows path with spaces",
        {"inputs": {"config": "C:\\data sets\\my input\\train.csv"}},
        "accept",
    ),
    ("a POSIX path with spaces", {"inputs": {"config": "/home/cx/my data/input.h5ad"}}, "accept"),
    ("an explicit empty text", {"inputs": {"prompt": ""}}, "accept"),
    (
        "shell metacharacters: one argument, never a command",
        {"inputs": {"prompt": "a; rm -rf / && $(id) `id` | cat"}},
        "accept",
    ),
    (
        "mixed scripts and an emoji",
        {"inputs": {"prompt": "中文 with émoji 🧬 and quotes “”‘’"}},
        "accept",
    ),
    ("the model is not the entry's to take", {"inputs": {}, "model": "gpt-4"}, "reject", "model"),
    ("the round budget is not the entry's to take", {"inputs": {}, "iterations": 5}, "reject", "iterations"),
    ("a worker environment is not the entry's to take", {"inputs": {}, "env": {"ERA_LLM_MODEL": "x"}}, "reject", "env"),
    ("guard lines are not the entry's to take", {"inputs": {}, "guards": []}, "reject", "guards"),
    ("a task id is not the entry's to take", {"inputs": {}, "task_id": "tiny"}, "reject", "task_id"),
    ("null is not a value", {"inputs": {"prompt": None}}, "reject", "prompt"),
    ("an array is not a value", {"inputs": {"nodes": [1, 2]}}, "reject", "nodes"),
    ("an object is not a value", {"inputs": {"nodes": {"value": 1}}}, "reject", "nodes"),
    ("inputs is an object, not a list", {"inputs": []}, "reject", "inputs"),
    ("an input id is a declared id, lower case", {"inputs": {"Bad-Id": 1}}, "reject", "Bad-Id"),
    ("at most 64 inputs", {"inputs": {f"input_{index:02d}": index for index in range(65)}}, "reject", "inputs"),
    ("a request id has a restricted alphabet", {"request_id": "has space"}, "reject", "request_id"),
    ("a label has at most 200 characters", {"label": "标" * 201}, "reject", "label"),
    ("a text input has at most 1 MiB", {"inputs": {"prompt": "a" * (1_048_576 + 1)}}, "reject", "prompt"),
    ("the body is an object", [], "reject", ""),
]


def main() -> int:
    cases = []
    for index, (name, request, verdict, *field) in enumerate(CASES, start=1):
        case = {"id": f"s{index:02d}", "name": name, "request": request, "expect": verdict}
        if field and field[0]:
            # A rejected request must say which field is wrong: this word is in the error on
            # both sides.
            case["field"] = field[0]
        if verdict == "accept" and isinstance(request, dict):
            digests = {
                key: hashlib.sha256(value.encode("utf-8")).hexdigest()
                for key, value in (request.get("inputs") or {}).items()
                if isinstance(value, str)
            }
            if digests:
                case["utf8_sha256"] = digests
        cases.append(case)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "description": (
                    "Start-entry request samples for the contract test of both sides: "
                    "EraParamSchemas['entries.start'].body (TypeScript, plugin/src/wire.ts) and "
                    "StartEntryRequest (Python, era_runner.protocol.api_models). Each case must get "
                    "the verdict in `expect`; a rejected request must name the word in `field`; "
                    "an accepted text must still have the digest in `utf8_sha256` after parsing "
                    "(nothing is trimmed, rewritten or re-encoded)."
                ),
                "cases": cases,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"wrote {OUT.relative_to(REPO_ROOT)}: {len(cases)} cases")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

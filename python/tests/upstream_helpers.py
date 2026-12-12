"""Stand-in entries for the tests: short programs that give back what they were given, the
descriptors that launch them, and a service with those entries installed.

The descriptors are written into a folder of the test's own (``${entries_dir}`` is their
root); the programs come from ``fixtures/upstream`` and their digests are computed here, so a
descriptor is never out of step with its program.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import time
from pathlib import Path

from fastapi.testclient import TestClient

from era_runner.service.app import create_app
from era_runner.service.runs import ManagerConfig

FIXTURES = Path(__file__).parent / "fixtures" / "upstream"
REPO_ROOT = FIXTURES.parents[3]
CONTRACT = REPO_ROOT / "docs" / "contracts"


def _files(*names: str) -> dict[str, str]:
    return {name: hashlib.sha256((FIXTURES / name).read_bytes()).hexdigest() for name in names}


ECHO: dict = {
    "schema_version": 1,
    "entry_id": "echo",
    "title": "Echo (test entry)",
    "summary": "Gives back exactly what it was given.",
    "source": {"kind": "project", "label": "test fixture", "files": _files("echo_entry.py")},
    "root": "${entries_dir}",
    "launch": {"command": ["${python}", "echo_entry.py", "${run_dir}/results/echo.json"], "cwd": "."},
    "inputs": [
        {"id": "nodes", "flag": "--nodes", "type": "int", "min": 2, "label": "节点数"},
        {"id": "ratio", "flag": "--ratio", "type": "number"},
        {"id": "strategy", "flag": "--strategy", "type": "choice", "choices": ["era", "bon"]},
        {"id": "skip", "flag": "--skip-holdout", "type": "flag"},
        {"id": "prompt", "flag": "--prompt", "type": "text", "required": True, "label": "提示词"},
        {"id": "problem", "type": "text", "channel": "stdin"},
        {"id": "notes", "type": "text", "channel": "file", "target": "notes/problem.md"},
        {"id": "config", "flag": "--config", "type": "file", "max_bytes": 1_000_000},
    ],
    "prompt": {"channel": "argv", "input": "prompt", "note": "提示词原样作为一个命令行参数交给入口。"},
    "dependencies": [],
    "artifacts": [{"id": "record", "label": "echo record", "paths": ["echo.json"]}],
    "metrics": [],
    "success": {"exit_code": 0, "files": ["echo.json"]},
}

SLEEP: dict = {
    "schema_version": 1,
    "entry_id": "sleep",
    "title": "Sleep (test entry)",
    "summary": "Keeps running, with a child, until it is stopped.",
    "source": {"kind": "project", "label": "test fixture", "files": _files("sleep_entry.py")},
    "root": "${entries_dir}",
    "launch": {"command": ["${python}", "sleep_entry.py", "${run_dir}/state.json", "--child"], "cwd": "."},
    "inputs": [],
    "prompt": {"channel": "none"},
    "dependencies": [],
    "success": {"exit_code": 0},
}

RESULT: dict = {
    "schema_version": 1,
    "entry_id": "result",
    "title": "Result (test entry)",
    "summary": "Writes results the way a real entry does.",
    "source": {"kind": "project", "label": "test fixture", "files": _files("result_entry.py")},
    "root": "${entries_dir}",
    "launch": {"command": ["${python}", "result_entry.py"], "cwd": "."},
    "inputs": [
        {"id": "out", "flag": "--out", "type": "text", "origin": "service"},
        {"id": "exit_code", "flag": "--exit", "type": "int"},
        {"id": "best", "flag": "--best", "type": "number"},
        {"id": "no_files", "flag": "--no-files", "type": "flag"},
    ],
    "prompt": {"channel": "builtin", "note": "此入口使用内置任务。"},
    "dependencies": [],
    "outputs": {"root": "run://results"},
    "artifacts": [
        {"id": "report", "label": "运行报告", "paths": ["report.json", "status.json"]},
        {"id": "best_programs", "label": "最佳程序", "paths": ["replica_*/best.py"]},
    ],
    "metrics": [
        {
            "id": "best_training_score",
            "label": "最佳训练分",
            "direction": "max",
            "source": {"file": "report.json", "pointer": "/replicas/*/best_training_score", "aggregate": "max"},
        },
        {
            "id": "by_replica",
            "label": "各重复的最佳训练分",
            "direction": "max",
            "source": {"file": "report.json", "pointer": "/replicas/*/best_training_score", "aggregate": "each"},
        },
        {
            "id": "first_replica",
            "label": "第一个重复的最佳训练分",
            "direction": "max",
            "source": {"file": "report.json", "pointer": "/replicas/0/best_training_score"},
        },
    ],
    "success": {"exit_code": 0, "files": ["report.json"]},
}


def install(tmp_path: Path, *descriptors: dict, folder_name: str = "entries") -> Path:
    """Copies the programs of the descriptors and writes the descriptors into one folder."""
    folder = tmp_path / folder_name
    folder.mkdir(parents=True, exist_ok=True)
    for descriptor in descriptors:
        for name in descriptor["source"].get("files", {}):
            target = folder / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(FIXTURES / name, target)
        path = folder / f"{descriptor['entry_id']}.json"
        path.write_text(json.dumps(descriptor, ensure_ascii=False, indent=2), encoding="utf-8")
    return folder


def service(
    tmp_path: Path,
    *descriptors: dict,
    max_active: int = 1,
    user_dir: Path | None = None,
    builtin_dir: Path | None = None,
    **config: object,
) -> TestClient:
    """A service with the entries installed as the machine's own (``user_dir``, by default
    ``tmp_path/entries`` made from ``descriptors``) and its runs in ``tmp_path/runs``. Entered
    eagerly, so the promote loop (the queue) is running."""
    folder = user_dir if user_dir is not None else install(tmp_path, *descriptors)
    full: dict = {
        "tasks_dir": tmp_path / "tasks",
        "runs_dir": tmp_path / "runs",
        "user_entries_dir": folder,
        "entries_dir": builtin_dir,
        "max_active": max_active,
    }
    full.update(config)
    client = TestClient(create_app(config=ManagerConfig(**full), token=""))
    client.__enter__()
    return client


def manager_of(client: TestClient):
    return client.app.state.manager


def wait(client: TestClient, run_id: str, predicate, timeout: float = 90.0) -> dict:
    deadline = time.monotonic() + timeout
    run: dict = {}
    while time.monotonic() < deadline:
        run = client.get(f"/era/api/runs/{run_id}").json()
        if predicate(run):
            return run
        time.sleep(0.2)
    raise AssertionError(f"run did not reach the expected state in {timeout}s: {run}")


def settle(client: TestClient, run_id: str, timeout: float = 90.0) -> dict:
    return wait(client, run_id, lambda run: run["state"] in ("completed", "failed", "stopped"), timeout)


def start(client: TestClient, entry_id: str, inputs: dict | None = None, **body) -> dict:
    response = client.post(f"/era/api/entries/{entry_id}/start", json={"inputs": inputs or {}, **body})
    assert response.status_code == 202, response.text
    return response.json()


def text_samples() -> list[tuple[str, str]]:
    """(name, text) of every accepted text of the shared contract samples: these are the texts
    that must reach an entry byte for byte."""
    data = json.loads((CONTRACT / "entry-launch.samples.json").read_text(encoding="utf-8"))
    found = []
    for case in data["cases"]:
        if case["expect"] != "accept":
            continue
        for key, value in (case["request"].get("inputs") or {}).items():
            if isinstance(value, str) and value:
                found.append((f"{case['id']}-{key}", value))
    return found

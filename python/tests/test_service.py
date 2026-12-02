"""The HTTP service against real worker processes (the contract of docs/protocol.md section 3)."""

from __future__ import annotations

import base64
import json
import os
import time
from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from era_runner.service.app import create_app
from era_runner.service.runs import ManagerConfig
from helpers import BASE_TASK, INITIAL_PROGRAM, make_task_dir

LINEAR_PROGRAM = """\
# Fit a linear model instead of predicting the mean.

import pandas as pd
from sklearn.linear_model import LinearRegression


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    model = LinearRegression()
    model.fit(train[["x1", "x2"]], train["y"])
    return model.predict(test[["x1", "x2"]])
"""

SLOW_PROGRAM = "import time\n\n\ndef train_and_predict(train_path, test_path):\n    time.sleep(120)\n"


def _env(monkeypatch, tmp_path: Path, programs: list[str], *, max_active: int = 1) -> Path:
    tasks = tmp_path / "tasks"
    make_task_dir(tasks / "tiny")
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    for index, program in enumerate(programs, start=1):
        (scripts / f"{index:02d}.py").write_text(program, encoding="utf-8")
    monkeypatch.setenv("ERA_GENERATOR", "scripted")
    monkeypatch.setenv("ERA_SCRIPTED_PROGRAMS", str(scripts))
    monkeypatch.setenv("ERA_MAX_ACTIVE_RUNS", str(max_active))
    monkeypatch.delenv("ERA_SERVICE_TOKEN", raising=False)
    return tasks


def _client(tmp_path: Path, tasks: Path, runs: Path | None = None, **kwargs) -> TestClient:
    config = ManagerConfig(tasks_dir=tasks, runs_dir=runs or tmp_path / "runs", generator="scripted")
    # Entered eagerly so the app's lifespan (the promote loop for queued runs) is running.
    client = TestClient(create_app(config=config, token="", **kwargs))
    client.__enter__()
    return client


def _wait(client: TestClient, run_id: str, predicate, timeout: float = 90.0) -> dict:
    deadline = time.monotonic() + timeout
    run = {}
    while time.monotonic() < deadline:
        run = client.get(f"/era/api/runs/{run_id}").json()
        if predicate(run):
            return run
        time.sleep(0.25)
    raise AssertionError(f"run did not reach the expected state in {timeout}s: {run}")


def _start(client: TestClient, **body) -> dict:
    response = client.post("/era/api/runs", json={"task_id": "tiny", **body})
    assert response.status_code == 202, response.text
    return response.json()


# ---- health and auth ----------------------------------------------------------------------------


def test_health_and_the_bearer_token(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    config = ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs")
    anonymous = TestClient(create_app(config=config, token=""))
    assert anonymous.get("/era/api/health").status_code == 200
    assert anonymous.get("/era/api/tasks").status_code == 200

    guarded = TestClient(create_app(config=config, token="s3cret"))
    health = guarded.get("/era/api/health")
    assert health.status_code == 200 and health.json()["service"] == "era-runner"
    assert health.json()["era_commit"].startswith("012c2d39")
    assert guarded.get("/era/api/tasks").status_code == 401
    assert guarded.get("/era/api/tasks", headers={"authorization": "Bearer wrong"}).status_code == 401
    assert guarded.get("/era/api/tasks", headers={"authorization": "Bearer s3cret"}).status_code == 200


def test_the_token_can_come_from_the_environment(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    monkeypatch.setenv("ERA_SERVICE_TOKEN", "from-env")
    client = TestClient(create_app(config=ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs")))
    assert client.get("/era/api/runs").status_code == 401
    assert client.get("/era/api/runs", headers={"authorization": "Bearer from-env"}).status_code == 200


# ---- tasks --------------------------------------------------------------------------------------


def test_tasks_list_what_the_dashboard_needs(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    make_task_dir(
        tasks / "guarded",
        {
            **BASE_TASK,
            "id": "guarded",
            "baseline": {"rmse": 0.9},
            "metrics": [
                {"name": "rmse", "label": "RMSE", "unit": "", "direction": "min", "primary": True},
                {"name": "aux", "label": "Aux", "direction": "max"},
            ],
            "guards": [{"metric": "aux", "op": ">=", "value": 2.0, "label": "aux floor", "locked": False}],
        },
    )
    (tasks / "_scratch").mkdir()
    (tasks / "broken").mkdir()
    listing = (
        TestClient(create_app(config=ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs")))
        .get("/era/api/tasks")
        .json()
    )
    by_id = {task["id"]: task for task in listing}
    assert set(by_id) == {"tiny", "guarded"}
    assert by_id["tiny"]["ready"] is True and by_id["tiny"]["default_iterations"] == 3
    assert by_id["guarded"]["ready"] is False and by_id["guarded"]["blockers"] == ["unlocked guard: aux >= 2.0"]
    assert by_id["guarded"]["baseline"] == 0.9
    assert by_id["guarded"]["guards"] == [
        {"metric": "aux", "op": ">=", "value": 2.0, "label": "aux floor", "locked": False}
    ]
    assert by_id["guarded"]["primary_label"] == "RMSE" and by_id["guarded"]["direction"] == "min"


# ---- the life of a run ---------------------------------------------------------------------------


def test_a_run_from_start_to_candidate_details(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    client = _client(tmp_path, tasks)
    started = _start(client, iterations=1, label="linear vs mean")
    run_id = started["run_id"]
    assert started["state"] == "running" and started["iterations"] == {"completed": 0, "total": 1}
    assert started["label"] == "linear vs mean"

    run = _wait(client, run_id, lambda r: r["state"] == "completed")
    assert run["iterations"] == {"completed": 1, "total": 1}
    assert run["candidates"] == {"completed": 1, "failed": 0, "running": 0}
    assert run["best"]["candidate_id"] == "C01" and run["highest"]["candidate_id"] == "C01"
    assert 0 < run["best"]["value"] < run["baseline_value"]
    assert run["current"] is None

    # Events arrive in order and page by seq.
    first = client.get(f"/era/api/runs/{run_id}/events", params={"since": 0, "limit": 4}).json()
    assert [e["seq"] for e in first["events"]] == [1, 2, 3, 4] and first["next_seq"] == 5
    rest = client.get(f"/era/api/runs/{run_id}/events", params={"since": first["last_seq"]}).json()
    assert rest["next_seq"] is None
    types = [e["type"] for e in first["events"] + rest["events"]]
    assert types[0] == "run.created" and types[-1] == "run.completed" and "baseline.evaluated" in types
    assert client.get(f"/era/api/runs/{run_id}/events", params={"since": 10_000}).json() == {
        "run_id": run_id,
        "events": [],
        "last_seq": 10_000,
        "next_seq": None,
    }

    detail = client.get(f"/era/api/runs/{run_id}/candidates/C01").json()
    assert detail["program"] == LINEAR_PROGRAM and detail["program_path"] == "solution.py"
    assert detail["parent_id"] == "C00" and detail["state"] == "completed"
    assert detail["diff_vs_parent"].startswith("--- C00/solution.py") and detail["commit"]
    assert (
        detail["config"]["seed"] == 0 and detail["hypothesis"] == "Fit a linear model instead of predicting the mean."
    )
    assert any(a["path"] == "candidates/C01/run.log" for a in detail["artifacts"])
    assert client.get(f"/era/api/runs/{run_id}/candidates/C00").json()["parent_id"] is None
    assert client.get(f"/era/api/runs/{run_id}/candidates/C99").status_code == 404

    compared = client.get(f"/era/api/runs/{run_id}/compare", params={"a": "C00", "b": "C01"}).json()
    assert compared["metric_deltas"]["rmse"] < 0 and compared["a"]["candidate_id"] == "C00"

    listing = client.get("/era/api/runs").json()
    assert [r["run_id"] for r in listing] == [run_id]
    assert client.post(f"/era/api/runs/{run_id}/stop").json() == {
        "run_id": run_id,
        "accepted": False,
        "state": "completed",
    }


def test_files_are_read_only_inside_the_run(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    client = _client(tmp_path, tasks)
    run_id = _start(client, iterations=1)["run_id"]
    _wait(client, run_id, lambda r: r["state"] == "completed")

    log = client.get(f"/era/api/runs/{run_id}/files", params={"path": "candidates/C01/run.log"}).json()
    assert log["encoding"] == "utf-8" and "ERA_CANDIDATE_OK" in log["content"] and log["truncated"] is False
    capped = client.get(
        f"/era/api/runs/{run_id}/files", params={"path": "candidates/C01/run.log", "max_bytes": 5}
    ).json()
    # The candidate's stdout has platform line endings (\r\n on Windows): compare without them.
    assert capped["truncated"] is True and capped["content"].rstrip().endswith("_OK"), capped
    (tmp_path / "runs" / run_id / "candidates" / "C01" / "long.log").write_text(
        "a" * 50 + "\n" + "short tail\n", encoding="utf-8"
    )
    tail = client.get(
        f"/era/api/runs/{run_id}/files", params={"path": "candidates/C01/long.log", "max_bytes": 12}
    ).json()
    assert tail["truncated"] is True and tail["content"].rstrip() == "short tail"

    binary = client.get(
        f"/era/api/runs/{run_id}/files", params={"path": "candidates/C01/predictions.npy", "max_bytes": 8_388_608}
    )
    assert binary.status_code == 200 and binary.json()["encoding"] == "base64"
    assert len(base64.b64decode(binary.json()["content"])) == binary.json()["size_bytes"]
    assert (
        client.get(
            f"/era/api/runs/{run_id}/files", params={"path": "candidates/C01/predictions.npy", "max_bytes": 16}
        ).status_code
        == 413
    )

    assert client.get(f"/era/api/runs/{run_id}/files", params={"path": "../../etc/passwd"}).status_code == 403
    assert client.get(f"/era/api/runs/{run_id}/files", params={"path": "workspace/.git/config"}).status_code == 403
    assert client.get(f"/era/api/runs/{run_id}/files", params={"path": "nope.txt"}).status_code == 404
    assert client.get(f"/era/api/runs/{run_id}/files", params={"path": "candidates"}).status_code == 400


# ---- starting rules ------------------------------------------------------------------------------


def test_an_unready_or_unknown_task_is_refused(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    make_task_dir(
        tasks / "locked",
        {**BASE_TASK, "id": "locked", "guards": [{"metric": "rmse", "op": "<=", "value": 1.0, "locked": False}]},
    )
    client = _client(tmp_path, tasks)
    assert client.post("/era/api/runs", json={"task_id": "nope"}).status_code == 404
    refused = client.post("/era/api/runs", json={"task_id": "locked"})
    assert refused.status_code == 409 and refused.json()["code"] == "task-not-ready"
    assert "unlocked guard" in refused.json()["message"]
    assert client.post("/era/api/runs", json={"task_id": "tiny", "iterations": 0}).status_code == 400
    assert client.post("/era/api/runs", json={"task_id": "../web"}).status_code == 400
    assert client.get("/era/api/runs").json() == [], "nothing was started"


def test_a_second_run_queues_until_a_slot_frees(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [SLOW_PROGRAM, LINEAR_PROGRAM], max_active=1)
    client = _client(tmp_path, tasks)
    first = _start(client, iterations=1)
    _wait(client, first["run_id"], lambda r: r["candidates"]["running"] >= 1)
    second = client.post("/era/api/runs", json={"task_id": "tiny", "iterations": 1})
    assert second.status_code == 202, second.text
    assert second.json()["state"] == "queued"

    # Queued runs do not occupy a slot: capacity is measured in running runs.
    health = client.get("/era/api/health").json()
    assert health["queued_runs"] >= 1 and health["active_runs"] == 1

    assert client.post(f"/era/api/runs/{first['run_id']}/stop").json()["accepted"] is True
    stopped = _wait(client, first["run_id"], lambda r: r["state"] == "stopped")
    assert stopped["state"] == "stopped"

    # The promote loop starts the queued run once the slot frees (every scripted worker starts
    # at program #1, so the promoted run simply runs the same slow program; then we stop it too).
    promoted_id = second.json()["run_id"]
    _wait(client, promoted_id, lambda r: r["state"] == "running", timeout=20)
    assert client.post(f"/era/api/runs/{promoted_id}/stop").json()["accepted"] is True
    _wait(client, promoted_id, lambda r: r["state"] == "stopped")


def test_an_unconfigured_generator_is_refused_before_a_worker_starts(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    monkeypatch.setenv("ERA_GENERATOR", "openai")
    monkeypatch.delenv("ERA_LLM_API_KEY", raising=False)
    monkeypatch.delenv("ERA_LLM_MODEL", raising=False)
    client = TestClient(
        create_app(config=ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs", generator="openai"), token="")
    )
    response = client.post("/era/api/runs", json={"task_id": "tiny"})
    assert response.status_code == 409 and "not configured" in response.json()["message"]
    assert client.get("/era/api/runs").json() == []


# ---- what the files alone cannot say -------------------------------------------------------------


def test_a_dead_worker_turns_a_running_run_into_a_failed_one(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    runs = tmp_path / "runs"
    run_dir = runs / "20261130-120000-tiny-dead"
    run_dir.mkdir(parents=True)
    (run_dir / "summary.json").write_text(
        json.dumps(
            {
                "run_id": run_dir.name,
                "task_id": "tiny",
                "state": "running",
                "iterations": {"completed": 0, "total": 3},
                "rows": [],
            }
        ),
        encoding="utf-8",
    )
    # A pid that cannot exist any more, with a creation time that does not match anything.
    (run_dir / "worker.json").write_text(
        json.dumps({"pid": 999_999, "create_time": 1.0, "state": "running"}), encoding="utf-8"
    )
    run = _client(tmp_path, tasks, runs=runs).get(f"/era/api/runs/{run_dir.name}").json()
    assert run["state"] == "failed" and "no longer running" in run["error"]


def test_a_worker_that_failed_to_start_is_reported(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    runs = tmp_path / "runs"
    run_dir = runs / "20261130-120000-tiny-boom"
    run_dir.mkdir(parents=True)
    (run_dir / "summary.json").write_text(
        json.dumps(
            {
                "run_id": run_dir.name,
                "task_id": "tiny",
                "state": "running",
                "iterations": {"completed": 0, "total": 3},
                "rows": [],
            }
        ),
        encoding="utf-8",
    )
    (run_dir / "worker.json").write_text(
        json.dumps({"pid": os.getpid(), "state": "error", "error": "TaskNotReady: data file missing"}), encoding="utf-8"
    )
    run = _client(tmp_path, tasks, runs=runs).get(f"/era/api/runs/{run_dir.name}").json()
    assert run["state"] == "failed" and "data file missing" in run["error"]


def test_a_running_stub_that_never_got_a_worker_stops_holding_a_slot(tmp_path, monkeypatch):
    """The stub is written before the worker is spawned; a spawn that failed leaves a ghost."""
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM], max_active=1)
    runs = tmp_path / "runs"

    def stub(name: str, requested_at: str) -> Path:
        run_dir = runs / name
        run_dir.mkdir(parents=True)
        summary = {
            "run_id": name,
            "task_id": "tiny",
            "state": "running",
            "iterations": {"completed": 0, "total": 3},
            "rows": [],
        }
        (run_dir / "summary.json").write_text(json.dumps(summary), encoding="utf-8")
        request = {"task_id": "tiny", "baseline_only": True, "requested_at": requested_at}
        (run_dir / "request.json").write_text(json.dumps(request), encoding="utf-8")
        return run_dir

    old = stub("20261130-120000-tiny-ghost", "2026-11-30T12:00:00+00:00")
    fresh = stub("20261130-120000-tiny-new", datetime.now(UTC).isoformat())
    client = _client(tmp_path, tasks, runs=runs)
    ghost = client.get(f"/era/api/runs/{old.name}").json()
    assert ghost["state"] == "failed" and "never started" in ghost["error"]
    # A stub written a moment ago gets the benefit of the doubt (the spawn may still be running).
    assert client.get(f"/era/api/runs/{fresh.name}").json()["state"] == "running"
    health = client.get("/era/api/health").json()
    assert health["active_runs"] == 1, "only the fresh stub counts"
    assert health["queued_runs"] == 0


def test_invalid_ids_are_rejected_before_touching_the_disk(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    client = _client(tmp_path, tasks)
    assert client.get("/era/api/runs/..%2F..%2Fetc").status_code in (400, 404)
    assert client.get("/era/api/runs/abc/candidates/x%2Fy").status_code in (400, 404)
    assert client.get("/era/api/tasks").status_code == 200


def test_a_live_worker_is_left_alone(tmp_path, monkeypatch):
    """The reconcile step must not touch a run whose worker is this very process."""
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    runs = tmp_path / "runs"
    run_dir = runs / "20261130-120000-tiny-live"
    run_dir.mkdir(parents=True)
    (run_dir / "summary.json").write_text(
        json.dumps(
            {
                "run_id": run_dir.name,
                "task_id": "tiny",
                "state": "running",
                "iterations": {"completed": 0, "total": 3},
                "rows": [],
            }
        ),
        encoding="utf-8",
    )
    import psutil

    (run_dir / "worker.json").write_text(
        json.dumps({"pid": os.getpid(), "create_time": psutil.Process().create_time(), "state": "running"}),
        encoding="utf-8",
    )
    run = _client(tmp_path, tasks, runs=runs).get(f"/era/api/runs/{run_dir.name}").json()
    assert run["state"] == "running"


def test_programs_outside_the_task_folder_are_not_tasks(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    (tasks / "notes.md").write_text("not a task", encoding="utf-8")
    client = _client(tmp_path, tasks)
    assert [t["id"] for t in client.get("/era/api/tasks").json()] == ["tiny"]


# ---- task bundles (execution targets sync tasks this way) --------------------------------------


def _bundle(task_id: str, yaml_text: str) -> dict:
    return {
        "task_id": task_id,
        "files": {
            "task.yaml": yaml_text,
            "problem.md": "# Tiny\n\nPredict `y`.\n",
            "initial.py": INITIAL_PROGRAM,
        },
    }


def test_task_import_writes_and_validates(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])  # a program, so a run may start
    client = _client(tmp_path, tasks)
    tiny = tasks / "tiny"
    yaml_text = (tiny / "task.yaml").read_text(encoding="utf-8").replace("id: tiny", "id: synced")
    bundle = _bundle("synced", yaml_text)
    bundle["files"]["data/train.csv"] = (tiny / "data" / "train.csv").read_text(encoding="utf-8")
    response = client.post("/era/api/tasks/import", json=bundle)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["task_id"] == "synced" and body["ready"] is True and body["files"] == 4
    assert len(body["hash"]) == 64
    assert (tasks / "synced" / "task.yaml").is_file()
    assert (tasks / "synced" / "data" / "train.csv").is_file()
    listing = [t["id"] for t in client.get("/era/api/tasks").json()]
    assert "synced" in listing
    # A run can start on the imported task without touching the original.
    started = client.post("/era/api/runs", json={"task_id": "synced", "iterations": 1})
    assert started.status_code == 202


def test_task_import_replaces_and_rejects_bad_bundles(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    client = _client(tmp_path, tasks)
    tiny = tasks / "tiny"
    yaml_text = (tiny / "task.yaml").read_text(encoding="utf-8").replace("id: tiny", "id: synced")
    bundle = _bundle("synced", yaml_text)
    bundle["files"]["data/train.csv"] = (tiny / "data" / "train.csv").read_text(encoding="utf-8")
    assert client.post("/era/api/tasks/import", json=bundle).status_code == 200
    # An update (e.g. a different round count) replaces the task in place.
    updated = yaml_text.replace("num_iterations: 3", "num_iterations: 7")
    assert client.post("/era/api/tasks/import", json=_bundle("synced", updated)).status_code == 200
    assert "num_iterations: 7" in (tasks / "synced" / "task.yaml").read_text(encoding="utf-8")

    broken = dict(_bundle("bad", yaml_text), files={"task.yaml": "schema_version: 1\nid: bad\nnonsense: true\n"})
    assert client.post("/era/api/tasks/import", json=broken).status_code == 400
    assert not (tasks / "bad").exists(), "a bundle that fails validation leaves nothing behind"

    escape = {"task_id": "evil", "files": {"task.yaml": yaml_text, "../evil.txt": "x"}}
    assert client.post("/era/api/tasks/import", json=escape).status_code == 403
    assert not (tasks / "evil").exists()

    # Identity is the folder name: a bundle whose yaml declares another id is refused.
    mismatched = dict(_bundle("other", yaml_text))
    mismatch = client.post("/era/api/tasks/import", json=mismatched)
    assert mismatch.status_code == 400 and "declares id" in mismatch.json()["message"]
    assert not (tasks / "other").exists()

    assert client.post("/era/api/tasks/import", json={"task_id": "nope", "files": {}}).status_code == 400


# ---- task bundles carry data; user tasks vs built-in tasks; validation; secrets off disk --------


def _full_bundle(tasks: Path, source: str, task_id: str) -> dict:
    """A complete bundle of a task folder (data included), as the host sends it."""
    tiny = tasks / source
    yaml_text = (tiny / "task.yaml").read_text(encoding="utf-8").replace(f"id: {source}", f"id: {task_id}")
    return {
        "task_id": task_id,
        "files": {
            "task.yaml": yaml_text,
            "problem.md": (tiny / "problem.md").read_text(encoding="utf-8"),
            "initial.py": (tiny / "initial.py").read_text(encoding="utf-8"),
            "data/train.csv": (tiny / "data" / "train.csv").read_text(encoding="utf-8"),
        },
    }


def test_a_synced_bundle_keeps_the_task_runnable(tmp_path, monkeypatch):
    """The dashboard syncs a task to a target before every run; the bundle must carry the data,
    because the sync replaces the whole task folder."""
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    client = _client(tmp_path, tasks)
    response = client.post("/era/api/tasks/import", json=_full_bundle(tasks, "tiny", "synced"))
    assert response.status_code == 200, response.text
    assert response.json()["ready"] is True
    run = client.post("/era/api/runs", json={"task_id": "synced", "iterations": 1})
    assert run.status_code == 202
    finished = _wait(client, run.json()["run_id"], lambda r: r["state"] != "running")
    assert finished["state"] == "completed" and finished["candidates"]["completed"] == 1


def test_task_files_round_trip_includes_data(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    client = _client(tmp_path, tasks)
    files = client.get("/era/api/tasks/tiny/files").json()
    assert files["task_id"] == "tiny" and len(files["hash"]) == 64
    assert set(files["files"]) == {"task.yaml", "problem.md", "initial.py", "data/train.csv"}
    assert client.get("/era/api/tasks/nope/files").status_code == 404
    # The parsed definition travels with the files: the dashboard's form edits JSON, not YAML.
    assert files["spec"]["id"] == "tiny" and files["spec"]["executor"]["runner"] == "python_subprocess"


def test_a_task_may_arrive_as_a_json_definition_that_becomes_task_yaml(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    user = tmp_path / "user_tasks"
    config = ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs", generator="scripted", user_tasks_dir=user)
    client = TestClient(create_app(config=config, token=""))
    client.__enter__()
    spec = {**BASE_TASK, "id": "from_json"}
    files = {"problem.md": "# Tiny\n", "initial.py": INITIAL_PROGRAM, "data/train.csv": "x,y\n1,2\n"}
    response = client.post("/era/api/tasks/import", json={"task_id": "from_json", "files": files, "spec": spec})
    assert response.status_code == 200, response.text
    written = (user / "from_json" / "task.yaml").read_text(encoding="utf-8")
    assert "schema_version: 1" in written and "id: from_json" in written
    read_back = client.get("/era/api/tasks/from_json/files").json()
    assert read_back["spec"]["id"] == "from_json" and set(read_back["files"]) == {*files, "task.yaml"}
    listed = {task["id"]: task for task in client.get("/era/api/tasks").json()}
    assert listed["from_json"]["source"] == "user" and listed["from_json"]["version"]
    # Without task.yaml and without a spec there is nothing to save; an invalid spec is a bad request.
    assert client.post("/era/api/tasks/import", json={"task_id": "x", "files": files}).status_code == 400
    broken = client.post("/era/api/tasks/import", json={"task_id": "x", "files": files, "spec": {"id": "x"}})
    assert broken.status_code == 400 and "not a valid task" in broken.json()["message"]


def test_a_pushed_copy_lands_in_the_synced_root_and_a_dashboard_task_shadows_it(tmp_path, monkeypatch):
    """The dashboard pushes a task to every target before a run. Those copies must not pile up in
    the user root, where an old copy would keep hiding a built-in task that a deploy updated."""
    tasks = _env(monkeypatch, tmp_path, [])
    user, synced = tmp_path / "user-tasks", tmp_path / "synced-tasks"
    config = ManagerConfig(
        tasks_dir=tasks, runs_dir=tmp_path / "runs", generator="scripted", user_tasks_dir=user, synced_tasks_dir=synced
    )
    client = TestClient(create_app(config=config, token=""))
    client.__enter__()
    tiny = tasks / "tiny"
    files = {
        "task.yaml": (tiny / "task.yaml").read_text(encoding="utf-8"),
        "problem.md": (tiny / "problem.md").read_text(encoding="utf-8"),
        "initial.py": INITIAL_PROGRAM,
    }

    def source_of(task_id: str) -> str:
        return {t["id"]: t for t in client.get("/era/api/tasks").json()}[task_id]["source"]

    assert (
        client.post("/era/api/tasks/import", json={"task_id": "tiny", "files": files, "sync": True}).status_code == 200
    )
    assert (synced / "tiny" / "task.yaml").is_file() and not (user / "tiny").exists()
    assert not (user / ".git").exists(), "a pushed copy is not versioned"
    assert source_of("tiny") == "synced"
    # The same bundle created in the dashboard goes to the user root and wins over the pushed copy.
    assert client.post("/era/api/tasks/import", json={"task_id": "tiny", "files": files}).status_code == 200
    assert source_of("tiny") == "user" and (user / ".git").is_dir()
    # Deleting it (a user task) lets the pushed copy show again; pushed copies are not deletable.
    assert client.delete("/era/api/tasks/tiny").status_code == 200
    assert source_of("tiny") == "synced"
    assert client.delete("/era/api/tasks/tiny").status_code == 404 and (synced / "tiny").exists()
    # Without a synced root a pushed copy falls back to the user root, as before.
    plain = _client(tmp_path, tasks)
    assert (
        plain.post("/era/api/tasks/import", json={"task_id": "tiny", "files": files, "sync": True}).status_code == 200
    )


def test_folders_can_be_listed_and_created_for_the_directory_picker(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    client = _client(tmp_path, tasks)
    home = client.get("/era/api/fs").json()
    assert home["path"] == str(Path.home())
    assert all(entry["kind"] == "dir" for entry in home["entries"]), "folders only by default"

    listing = client.get("/era/api/fs", params={"path": str(tasks / "tiny"), "files": True}).json()
    names = {entry["name"]: entry["kind"] for entry in listing["entries"]}
    assert names == {"data": "dir", "initial.py": "file", "problem.md": "file", "task.yaml": "file"}
    assert listing["parent"] == str(tasks) and listing["truncated"] is False
    # A tilde means the service user's home; anything relative is refused; a missing folder is 404.
    assert client.get("/era/api/fs", params={"path": "~"}).json()["home"] == str(Path.home())
    assert client.get("/era/api/fs", params={"path": "tasks/tiny"}).status_code == 400
    assert client.get("/era/api/fs", params={"path": str(tmp_path / "nope")}).status_code == 404
    assert client.get("/era/api/fs", params={"path": str(tasks / "tiny" / "task.yaml")}).status_code == 404

    # Creating a folder names it in the listing; an existing folder is not an error.
    target = tmp_path / "data" / "era" / "runs"
    assert client.post("/era/api/fs/mkdir", json={"path": str(target)}).json() == {"path": str(target)}
    assert target.is_dir() and client.post("/era/api/fs/mkdir", json={"path": str(target)}).status_code == 200
    assert "era" in {
        entry["name"] for entry in client.get("/era/api/fs", params={"path": str(tmp_path / "data")}).json()["entries"]
    }
    assert client.post("/era/api/fs/mkdir", json={"path": "relative/x"}).status_code == 400


def test_user_tasks_live_in_their_own_root_and_are_versioned(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    runs = tmp_path / "runs"
    user = tmp_path / "user-tasks"
    config = ManagerConfig(tasks_dir=tasks, runs_dir=runs, generator="scripted", user_tasks_dir=user)
    client = TestClient(create_app(config=config, token=""))
    client.__enter__()
    try:
        listing = {t["id"]: t for t in client.get("/era/api/tasks").json()}
        assert listing["tiny"]["source"] == "builtin" and listing["tiny"]["version"] is None
        # The built-in task is not writable: deleting it is a 404 and changes nothing.
        assert client.delete("/era/api/tasks/tiny").status_code == 404
        assert (tasks / "tiny" / "task.yaml").is_file()

        saved = client.post("/era/api/tasks/import", json=_full_bundle(tasks, "tiny", "mine")).json()
        assert saved["version"], "every save of a user task is a git commit"
        assert (user / "mine" / "task.yaml").is_file() and not (tasks / "mine").exists()
        listing = {t["id"]: t for t in client.get("/era/api/tasks").json()}
        assert listing["mine"]["source"] == "user" and listing["mine"]["version"] == saved["version"]
        assert listing["mine"]["updated_at"]

        # A second save of the same content keeps the version; a change makes a new one.
        again = client.post("/era/api/tasks/import", json=_full_bundle(tasks, "tiny", "mine")).json()
        assert again["version"] == saved["version"]
        changed = _full_bundle(tasks, "tiny", "mine")
        changed["files"]["task.yaml"] = changed["files"]["task.yaml"].replace("num_iterations: 3", "num_iterations: 4")
        assert client.post("/era/api/tasks/import", json=changed).json()["version"] != saved["version"]

        assert client.delete("/era/api/tasks/mine").status_code == 200
        assert not (user / "mine").exists()
        assert "mine" not in {t["id"] for t in client.get("/era/api/tasks").json()}
    finally:
        client.__exit__(None, None, None)


def test_validate_runs_the_baseline_only_without_a_model(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    monkeypatch.setenv("ERA_GENERATOR", "openai")  # the service itself would refuse a search...
    config = ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs", generator="openai")
    client = TestClient(create_app(config=config, token=""))
    client.__enter__()
    try:
        # ...but a validation never generates, so it runs with no model configuration at all.
        response = client.post("/era/api/tasks/tiny/validate", json={})
        assert response.status_code == 202, response.text
        run_id = response.json()["run_id"]
        finished = _wait(client, run_id, lambda r: r["state"] != "running")
        assert finished["state"] == "completed"
        assert finished["iterations"] == {"completed": 0, "total": 0}
        assert finished["best"]["candidate_id"] == "C00" and 0 < finished["best"]["value"] < 1
        assert finished["candidates"] == {"completed": 0, "failed": 0, "running": 0}
        events = client.get(f"/era/api/runs/{run_id}/events").json()["events"]
        types = [e["type"] for e in events]
        assert types[-1] == "run.completed" and "baseline.evaluated" in types
        assert "candidate.generated" not in types and "iteration.started" not in types
    finally:
        client.__exit__(None, None, None)


def test_per_run_environment_reaches_the_worker_but_never_the_disk(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    runs = tmp_path / "runs"
    config = ManagerConfig(tasks_dir=tasks, runs_dir=runs, generator="scripted")
    client = TestClient(create_app(config=config, token=""))
    client.__enter__()
    try:
        run_id = _start(client, iterations=1, env={"ERA_LLM_MODEL": "secret-model", "ERA_LLM_API_KEY": "sk-SECRET"})[
            "run_id"
        ]
        _wait(client, run_id, lambda r: r["state"] != "running")
        request = json.loads((runs / run_id / "request.json").read_text(encoding="utf-8"))
        assert request["env_keys"] == ["ERA_LLM_API_KEY", "ERA_LLM_MODEL"], "names only"
        for path in (runs / run_id).rglob("*"):
            if path.is_file() and path.suffix in {".json", ".jsonl", "log"}:
                assert "sk-SECRET" not in path.read_text(encoding="utf-8", errors="replace"), path
        # Invalid names are refused before anything is created.
        bad = client.post("/era/api/runs", json={"task_id": "tiny", "env": {"lower case": "x"}})
        assert bad.status_code == 400
    finally:
        client.__exit__(None, None, None)


def test_health_reports_host_and_gpus_fields(tmp_path, monkeypatch):
    tasks = _env(monkeypatch, tmp_path, [])
    health = _client(tmp_path, tasks).get("/era/api/health").json()
    assert health["hostname"] and isinstance(health["gpus"], list)
    for gpu in health["gpus"]:
        assert {"index", "name", "memory_total_mb", "memory_used_mb", "utilization_pct"} <= set(gpu)


def test_the_generator_follows_the_run_not_the_target(tmp_path, monkeypatch):
    """The dashboard switches models per run: the run's environment decides the generator kind."""
    tasks = _env(monkeypatch, tmp_path, [LINEAR_PROGRAM])
    scripts = tmp_path / "scripts"
    # The service itself is configured for a model it has no key for ...
    config = ManagerConfig(tasks_dir=tasks, runs_dir=tmp_path / "runs", generator="openai")
    client = TestClient(create_app(config=config, token=""))
    client.__enter__()
    try:
        refused = client.post("/era/api/runs", json={"task_id": "tiny", "iterations": 1})
        assert refused.status_code == 409 and "not configured" in refused.json()["message"]
        # ... but a run that brings a scripted generator runs anyway.
        run = client.post(
            "/era/api/runs",
            json={
                "task_id": "tiny",
                "iterations": 1,
                "env": {"ERA_GENERATOR": "scripted", "ERA_SCRIPTED_PROGRAMS": str(scripts)},
            },
        )
        assert run.status_code == 202, run.text
        finished = _wait(client, run.json()["run_id"], lambda r: r["state"] != "running")
        assert finished["state"] == "completed" and finished["generator"] == "ScriptedGenerator"
    finally:
        client.__exit__(None, None, None)

"""Original entries through the HTTP service, with real processes (T03's contract and T04's
scenarios): what an entry is given, how it is started, read back, stopped and survived."""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import subprocess
import tarfile
import time
from pathlib import Path

import psutil
import pytest

from era_runner import process_tree
from era_runner.upstream_source import load_tool
from upstream_helpers import (
    ECHO,
    REPO_ROOT,
    RESULT,
    read_bytes,
    read_record,
    service,
    settle,
    start,
    verified_entries,
    wait,
)

PINNED = "012c2d3957a3a6a249af2bbeeae53bbbd2182558"
TERMINAL = ("completed", "failed", "stopped")


def _run_dir(tmp_path: Path, run: dict) -> Path:
    return tmp_path / "runs" / run["run_id"]


def _detail(client, run: dict) -> dict:
    response = client.get(f"/era/api/runs/{run['run_id']}/upstream")
    assert response.status_code == 200, response.text
    return response.json()


def _alive(pid) -> bool:
    try:
        return pid is not None and psutil.pid_exists(int(pid)) and psutil.Process(int(pid)).is_running()
    except psutil.Error:
        return False


def _dead_eventually(pids, timeout: float = 15.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if not any(_alive(pid) for pid in pids):
            return
        time.sleep(0.2)
    raise AssertionError(f"processes of a stopped run are still alive: {pids}")


# ---- listing and refusing -----------------------------------------------------------------------


def test_health_says_what_the_service_can_do(tmp_path: Path):
    client = service(tmp_path, ECHO)
    try:
        health = client.get("/era/api/health").json()
        assert health["capabilities"][0] == "entries"
    finally:
        client.__exit__(None, None, None)


def test_entries_say_what_is_true_of_each_on_this_machine(tmp_path: Path):
    notebook = {**ECHO, "entry_id": "notebook", "kind": "notebook", "launch": None, "manual": "open it"}
    lacking = {
        **ECHO,
        "entry_id": "lacking",
        "dependencies": [
            {"kind": "env", "name": "ERA_TEST_KEY", "label": "the key"},
            {"kind": "file", "path": "${root}/not-here.bin", "label": "data"},
            {"kind": "missing", "label": "沙箱实现", "message": "公开提交里没有沙箱实现"},
        ],
    }
    changed = {
        **ECHO,
        "entry_id": "changed",
        "source": {"kind": "project", "files": {**ECHO["source"]["files"], "echo_entry.py": "0" * 64}},
    }
    client = service(tmp_path, ECHO, notebook, lacking, changed)
    try:
        listing = {entry["entry_id"]: entry for entry in client.get("/era/api/entries").json()}
        echo = listing["echo"]
        assert echo["ready"] and echo["launchable"] and echo["origin"] == "user"
        assert echo["launch"]["command"][:2] == [os.sys.executable, "echo_entry.py"]
        assert echo["launch"]["cwd"] == "."  # as declared, relative to the root
        assert echo["interpreter"] == os.sys.executable
        assert [item["id"] for item in echo["inputs"]] == [
            "nodes",
            "ratio",
            "strategy",
            "skip",
            "prompt",
            "problem",
            "notes",
            "config",
        ]
        assert echo["inputs"][0]["required"] is False and echo["inputs"][4]["required"] is True
        assert echo["prompt"]["channel"] == "argv" and echo["prompt"]["input"] == "prompt"
        assert echo["source"]["kind"] == "project" and len(echo["source"]["version"]) == 12
        assert echo["root"] == str(tmp_path / "entries") and echo["file"].endswith("echo.json")

        book = listing["notebook"]
        assert not book["launchable"] and not book["ready"] and book["launch"] is None
        assert book["blockers"] == ["cannot be started from here: open it"] and book["manual"] == "open it"

        missing = listing["lacking"]
        assert not missing["ready"]
        assert "the key: ERA_TEST_KEY is not set" in missing["blockers"]
        assert f"data: not found: {tmp_path / 'entries' / 'not-here.bin'}" in missing["blockers"]
        assert "沙箱实现: 公开提交里没有沙箱实现" in missing["blockers"]

        assert listing["changed"]["blockers"] == ["not the registered version of the entry's files: echo_entry.py"]
    finally:
        client.__exit__(None, None, None)


def test_a_descriptor_that_does_not_load_is_reported_not_dropped(tmp_path: Path, caplog):
    client = service(tmp_path, ECHO)
    try:
        with caplog.at_level(logging.WARNING, logger="era-runner"):
            (tmp_path / "entries" / "broken.json").write_text("{not json", encoding="utf-8")
            assert [entry["entry_id"] for entry in client.get("/era/api/entries").json()] == ["echo"]
            assert [entry["entry_id"] for entry in client.get("/era/api/entries").json()] == ["echo"]
        # Said in the log when it appears — once, not on every listing.
        said = [record.message for record in caplog.records if "broken.json" in record.getMessage()]
        assert len(said) == 1 and said[0].startswith("entry descriptor not loaded: ")
        problems = client.app.state.manager.entry_problems()
        assert len(problems) == 1 and problems[0].endswith(
            "broken.json: not valid JSON: Expecting property name enclosed in double quotes: line 1 column 2 (char 1)"
        )
    finally:
        client.__exit__(None, None, None)


def test_an_unknown_or_unready_entry_makes_no_run(tmp_path: Path):
    notebook = {**ECHO, "entry_id": "notebook", "kind": "notebook", "launch": None}
    client = service(tmp_path, ECHO, notebook)
    try:
        unknown = client.post("/era/api/entries/nowhere/start", json={"inputs": {}})
        assert unknown.status_code == 404 and unknown.json()["code"] == "not-found"
        here = client.post("/era/api/entries/notebook/start", json={"inputs": {}})
        assert here.status_code == 409 and here.json()["code"] == "entry-not-ready"
        assert "cannot be started from here" in here.json()["message"]
        assert not (tmp_path / "runs").exists() or not any(p.is_dir() for p in (tmp_path / "runs").iterdir())
    finally:
        client.__exit__(None, None, None)


def test_a_request_the_entry_cannot_take_is_refused_and_nothing_is_written(tmp_path: Path):
    client = service(tmp_path, ECHO)
    try:
        cases = [
            ({"inputs": {"prompt": "x"}, "model": "gpt"}, 400, "model"),
            ({"inputs": {"prompt": "x", "iterations": 3}}, 400, "decided by the entry"),
            ({"inputs": {"prompt": "x", "guards": "none"}}, 400, "decided by the entry"),
            ({"inputs": {"prompt": "x", "temperature": 0.2}}, 400, "unknown input"),
            ({"inputs": {}}, 400, '"prompt" is required'),
            ({"inputs": {"prompt": "x", "nodes": 1}}, 400, "at least 2"),
            ({"inputs": {"prompt": "x", "config": "/nowhere/a.bin"}}, 400, "there is no file"),
        ]
        for body, status, words in cases:
            response = client.post("/era/api/entries/echo/start", json=body)
            assert response.status_code == status, (body, response.text)
            assert response.json()["code"] == "bad-request" and words in response.json()["message"], response.text
        assert client.get("/era/api/runs").json() == []
    finally:
        client.__exit__(None, None, None)


# ---- what the entry receives --------------------------------------------------------------------


def _echo_run(client, inputs: dict) -> tuple[dict, dict, Path]:
    run = start(client, "echo", inputs, label="逐字对照")
    run = wait(client, run["run_id"], lambda r: r["state"] in TERMINAL)
    assert run["state"] == "completed" and run["exit_code"] == 0, run
    record = client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": "results/echo.json"})
    assert record.status_code == 200, record.text
    return run, record.json(), None


def test_the_entry_gets_the_bytes_that_were_submitted(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ERA_GENERATOR", "openai")
    monkeypatch.setenv("ERA_LLM_MODEL", "some-model")
    monkeypatch.setenv("ERA_LLM_API_KEY", "sk-secret-value-000")
    monkeypatch.setenv("ERA_SCRIPTED_PROGRAMS", str(tmp_path / "scripts"))
    monkeypatch.setenv("ERA_SERVICE_TOKEN", "service-bearer-token-000")
    data = tmp_path / "my data" / "input with spaces.bin"
    data.parent.mkdir()
    payload = b"\x00\x01binary\xff bytes\n" * 3
    data.write_bytes(payload)
    prompt = "请改进批次整合：使用 BBKNN。\nsecond `line` with \"quotes\" and 'bye'  \n$(not-a-command); rm -rf /\n"
    problem = "  问题文本：多行\n\t第二行 🧬\n"
    notes = "# 笔记\n\n- `scanpy`\n"
    client = service(tmp_path, ECHO)
    try:
        run, record, _ = _echo_run(
            client,
            {
                "prompt": prompt,
                "problem": problem,
                "notes": notes,
                "config": str(data),
                "nodes": 10,
                "ratio": 0.5,
                "strategy": "bon",
                "skip": True,
            },
        )
        record = json.loads(record["content"])
        arguments = [bytes.fromhex(item).decode("utf-8") for item in record["argv_hex"]]
        # One argument per value: nothing was trimmed, split, unescaped or run.
        assert arguments == [
            "--nodes",
            "10",
            "--ratio",
            "0.5",
            "--strategy",
            "bon",
            "--skip-holdout",
            "--prompt",
            prompt,
            "--config",
            arguments[-1],
        ]
        prompt_digest = record["argv_sha256"][arguments.index(prompt)]
        assert prompt_digest == hashlib.sha256(prompt.encode("utf-8")).hexdigest()
        assert record["stdin_hex"] == problem.encode("utf-8").hex()
        assert record["cwd"] == str(tmp_path / "entries")
        # The file input: the entry read a copy that holds the very same bytes.
        staged = Path(arguments[-1])
        assert staged == _run_dir(tmp_path, run) / "inputs" / "config" / "input with spaces.bin"
        assert record["files"][arguments[-1]] == {"sha256": hashlib.sha256(payload).hexdigest(), "size": len(payload)}
        assert read_bytes(tmp_path / "entries" / "notes" / "problem.md") == notes.encode("utf-8")
        # The environment: the run's marker, and none of the plugin's worker knobs, nor the
        # service's own token — an entry reads its own credential.
        names = record["env_names"]
        assert record["marker"] == run["run_id"]
        assert not {"ERA_GENERATOR", "ERA_LLM_MODEL", "ERA_LLM_API_KEY", "ERA_SCRIPTED_PROGRAMS"} & set(names)
        assert "ERA_SERVICE_TOKEN" not in names

        # The same launch by hand — same argv, folder, environment and input — gives the same record.
        run_dir = _run_dir(tmp_path, run)
        plan = read_record(run_dir / "plan.json")
        by_hand_env = process_tree.entry_environment(os.environ, plan["env"])
        stdin_bytes = read_bytes(run_dir / "stdin.bin")
        (run_dir / "results" / "echo.json").unlink()
        by_hand = subprocess.run(
            plan["argv"], cwd=plan["cwd"], env=by_hand_env, input=stdin_bytes, capture_output=True, check=False
        )
        assert by_hand.returncode == 0, by_hand.stderr
        by_hand_record = read_record(run_dir / "results" / "echo.json")
        for key in ("argv_hex", "argv_sha256", "stdin_hex", "stdin_sha256", "files", "cwd", "env_names", "python"):
            assert by_hand_record[key] == record[key], key

        detail = _detail(client, run)
        states = {item["id"]: item for item in detail["inputs"]}
        assert states["nodes"]["state"] == "explicit" and states["nodes"]["value"] == 10
        assert states["strategy"]["state"] == "explicit" and states["strategy"]["value"] == "bon"
        assert states["skip"]["state"] == "explicit" and states["skip"]["value"] is True
        assert states["prompt"]["value"] == prompt and states["prompt"]["sha256"] == prompt_digest
        assert states["problem"]["size_bytes"] == len(problem.encode("utf-8"))
        assert states["config"]["sha256"] == hashlib.sha256(payload).hexdigest()
        assert states["config"]["source_path"] == str(data)
        assert detail["process"]["exit_code"] == 0 and detail["process"]["pid"] is not None
        assert detail["process"]["started_at"] and detail["finished_at"]
        assert [Path(item) for item in detail["command"][1:3]] == [
            Path("echo_entry.py"),
            run_dir / "results" / "echo.json",
        ]
        assert detail["cwd"] == str(tmp_path / "entries") and detail["label"] == "逐字对照"
        assert detail["source_check"] is None and detail["failure"] == ""
        assert "results/echo.json" in [item["path"] for item in detail["artifacts"]]
        assert detail["artifact_groups"] == {"record": ["results/echo.json"]}
        assert detail["metrics"] == []
        # The run summary of an original entry carries no rounds or candidates.
        summary = client.get(f"/era/api/runs/{run['run_id']}").json()
        assert summary["source"] == "upstream" and summary["entry_id"] == "echo"
        assert summary["iterations"] is None and summary["candidates"] is None
        assert summary["best"] is None and summary["exit_code"] == 0
        # Nothing of the service's model configuration reached the disk.
        for path in run_dir.rglob("*"):
            if path.is_file():
                assert b"sk-secret-value-000" not in read_bytes(path), path
    finally:
        client.__exit__(None, None, None)


def test_a_file_input_may_be_too_large_and_is_refused_before_a_run_exists(tmp_path: Path):
    big = tmp_path / "big.bin"
    big.write_bytes(b"x" * 1_000_001)
    client = service(tmp_path, ECHO)
    try:
        response = client.post("/era/api/entries/echo/start", json={"inputs": {"prompt": "x", "config": str(big)}})
        assert response.status_code == 413 and response.json()["code"] == "too-large"
        assert "at most 1000000" in response.json()["message"]
        assert client.get("/era/api/runs").json() == []
    finally:
        client.__exit__(None, None, None)


# ---- reading the results -------------------------------------------------------------------------


def test_results_are_read_from_the_entrys_own_files(tmp_path: Path):
    client = service(tmp_path, RESULT)
    try:
        run = start(client, "result", {"best": 0.7})
        run = settle(client, run["run_id"])
        assert run["state"] == "completed"
        detail = _detail(client, run)
        metrics = {metric["id"]: metric for metric in detail["metrics"]}
        assert metrics["best_training_score"]["value"] == 0.7
        assert [sample["pointer"] for sample in metrics["best_training_score"]["values"]] == [
            "/replicas/0/best_training_score",
            "/replicas/1/best_training_score",
            "/replicas/2/best_training_score",
        ]
        report = _run_dir(tmp_path, run) / "results" / "report.json"
        digest = hashlib.sha256(read_bytes(report)).hexdigest()
        assert {sample["sha256"] for sample in metrics["best_training_score"]["values"]} == {digest}
        assert metrics["by_replica"]["value"] is None
        assert [sample["value"] for sample in metrics["by_replica"]["values"]] == [0.68, 0.7, 0.65]
        assert metrics["first_replica"]["value"] == 0.68
        # A group's files and a number's source are named the way the dashboard opens them.
        assert detail["artifact_groups"] == {
            "report": ["results/report.json", "results/status.json"],
            "best_programs": ["results/replica_1/best.py", "results/replica_2/best.py", "results/replica_3/best.py"],
        }
        assert {sample["path"] for sample in metrics["best_training_score"]["values"]} == {"results/report.json"}
        for path in [
            *detail["artifact_groups"]["report"],
            *detail["artifact_groups"]["best_programs"],
            metrics["best_training_score"]["values"][0]["path"],
        ]:
            opened = client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": path})
            assert opened.status_code == 200, path
        paths = {item["path"] for item in detail["artifacts"]}
        assert {
            "results/report.json",
            "results/replica_2/best.py",
            "upstream.log",
            "request.json",
            "plan.json",
        } <= paths
        program = client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": "results/replica_2/best.py"})
        best = _run_dir(tmp_path, run) / "results" / "replica_2" / "best.py"
        assert program.status_code == 200
        # What is downloaded is the file, byte for byte as the entry wrote it on this platform.
        assert program.json()["content"] == read_bytes(best).decode("utf-8")
        assert "SCORE = 0.7" in program.json()["content"]
        assert (
            client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": "results/nowhere.json"}).status_code
            == 404
        )
        assert (
            client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": "results/../../etc/passwd"}).status_code
            == 403
        )
        # An original entry has no rounds and no candidates, and says so instead of inventing them.
        assert client.get(f"/era/api/runs/{run['run_id']}/events").json()["events"] == []
        assert client.get(f"/era/api/runs/{run['run_id']}/candidates/C01").status_code == 404
    finally:
        client.__exit__(None, None, None)


def test_results_written_outside_the_run_are_still_reachable(tmp_path: Path):
    entry = {**RESULT, "outputs": {"root": "${root}/out/${run_id}"}}
    client = service(tmp_path, entry)
    try:
        run = settle(client, start(client, "result", {})["run_id"])
        assert run["state"] == "completed"
        outside = tmp_path / "entries" / "out" / run["run_id"]
        assert (outside / "report.json").is_file() and not (_run_dir(tmp_path, run) / "results").exists()
        detail = _detail(client, run)
        assert detail["output_dir"] == str(outside)
        assert "results/report.json" in {item["path"] for item in detail["artifacts"]}
        fetched = client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": "results/report.json"})
        assert (
            fetched.status_code == 200
            and json.loads(fetched.json()["content"])["replicas"][1]["best_training_score"] == 0.62
        )
        # But not anything else under the sun.
        assert (
            client.get(f"/era/api/runs/{run['run_id']}/files", params={"path": "results/echo_entry.py"}).status_code
            == 404
        )
    finally:
        client.__exit__(None, None, None)


def test_a_failed_experiment_and_a_missing_result_are_told_apart(tmp_path: Path):
    client = service(tmp_path, RESULT)
    try:
        crashed = settle(client, start(client, "result", {"exit_code": 3})["run_id"])
        assert crashed["state"] == "failed" and crashed["exit_code"] == 3
        detail = _detail(client, crashed)
        assert detail["failure"] == "experiment"
        assert detail["error"] == "the entry exited with code 3, expected 0"

        empty = settle(client, start(client, "result", {"no_files": True})["run_id"])
        assert empty["state"] == "failed" and empty["exit_code"] == 0
        detail = _detail(client, empty)
        assert detail["failure"] == "no-result"
        assert detail["error"] == "the entry exited with code 0 but wrote none of: report.json"
        assert all(metric["value"] is None for metric in detail["metrics"])
    finally:
        client.__exit__(None, None, None)


def test_a_command_that_cannot_start_is_a_failed_launch(tmp_path: Path):
    entry = {**ECHO, "launch": {**ECHO["launch"], "command": ["${root}/no-such-program", "x"]}}
    client = service(tmp_path, entry)
    try:
        run = settle(client, start(client, "echo", {"prompt": "x"})["run_id"])
        assert run["state"] == "failed" and run["exit_code"] is None
        detail = _detail(client, run)
        assert detail["failure"] == "launch" and "cannot start the entry" in detail["error"]
        assert not (_run_dir(tmp_path, run) / "process.json").exists()
    finally:
        client.__exit__(None, None, None)


def test_the_same_request_twice_is_one_run(tmp_path: Path):
    client = service(tmp_path, RESULT)
    try:
        first = start(client, "result", {"best": 0.9}, request_id="retry-0001")
        again = start(client, "result", {"best": 0.9}, request_id="retry-0001")
        assert again["run_id"] == first["run_id"]
        assert len(client.get("/era/api/runs").json()) == 1
        other = start(client, "result", {"best": 0.9}, request_id="retry-0002")
        assert other["run_id"] != first["run_id"]
        for run in (first, other):
            settle(client, run["run_id"])
    finally:
        client.__exit__(None, None, None)


# ---- official entries: a verified copy of a pinned tree -------------------------------------------


def _git(repo: Path, *args: str) -> str:
    done = subprocess.run(
        [
            "git",
            "-C",
            str(repo),
            # The tree must be the bytes of the commit whatever this machine does to line endings.
            "-c",
            "core.autocrlf=false",
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.invalid",
            "-c",
            "commit.gpgsign=false",
            *args,
        ],
        capture_output=True,
        check=True,
    )
    return done.stdout.decode().strip()


def mini_upstream(tmp_path: Path) -> tuple[dict, Path, Path, Path]:
    """A tiny 'official tree': a git repository of two files, checked out from its commit, with
    a manifest made by the real tool. Returns (descriptor, tree, manifest, tool)."""
    repo = tmp_path / "repo"
    (repo / "pkg").mkdir(parents=True)
    hello = (
        b"import os\nimport sys\nimport pkg\n\n"
        b"open(sys.argv[1], 'w').write(pkg.MESSAGE + ' ' + os.path.basename(__file__))\n"
        b"print('hello from the tree')\n"
    )
    (repo / "hello.py").write_bytes(hello)
    (repo / "pkg" / "__init__.py").write_bytes(b"MESSAGE = 'hi'\n")
    _git(repo, "init", "-q")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "mini")
    commit = _git(repo, "rev-parse", "HEAD")
    tree, manifest = tmp_path / "upstream" / "era", tmp_path / "upstream" / "era.manifest.jsonl"
    tree.mkdir(parents=True)
    archive = subprocess.run(
        ["git", "-C", str(repo), "-c", "core.autocrlf=false", "archive", commit],
        capture_output=True,
        check=True,
    ).stdout
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        tar.extractall(tree, filter="data")
    tool_path = REPO_ROOT / "tools" / "era_upstream.py"
    tool = load_tool(tool_path)
    manifest.write_bytes(tool.Manifest.build(tool.read_tree(repo, commit), tool.commit_info(repo, commit)).dumps())
    descriptor = {
        "schema_version": 1,
        "entry_id": "mini",
        "title": "Mini official entry",
        "source": {"kind": "official", "commit": commit, "label": "mini", "paths": ["hello.py", "pkg/__init__.py"]},
        "root": "${upstream}",
        "launch": {
            "command": ["${python}", "hello.py", "${run_dir}/out.txt"],
            "cwd": ".",
            "workspace": "copy",
            "copy_paths": ["hello.py", "pkg"],
        },
        "inputs": [],
        "prompt": {"channel": "builtin"},
    }
    return descriptor, tree, manifest, tool_path


def test_an_official_entry_runs_from_a_verified_copy_of_the_tree(tmp_path: Path):
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    client = service(
        tmp_path,
        descriptor,
        upstream_dir=tree,
        upstream_manifest=manifest,
        upstream_tool=tool,
    )
    try:
        listing = verified_entries(client)
        assert listing["mini"]["ready"], listing["mini"]["blockers"]
        assert listing["mini"]["source"]["commit"] == descriptor["source"]["commit"]
        run = settle(client, start(client, "mini")["run_id"], timeout=120)
        assert run["state"] == "completed", (run, _detail(client, run))
        run_dir = _run_dir(tmp_path, run)
        assert read_bytes(run_dir / "out.txt") == b"hi hello.py"
        assert (run_dir / "work" / "pkg" / "__init__.py").is_file()
        # The entry ran in the copy: the tree itself is untouched (not even a __pycache__).
        assert not (tree / "pkg" / "__pycache__").exists()
        assert (run_dir / "work" / "pkg" / "__pycache__").is_dir()
        detail = _detail(client, run)
        assert detail["source_check"]["ok"] is True
        assert detail["source_check"]["commit"] == descriptor["source"]["commit"]
        assert detail["source_check"]["entries"] == 3  # hello.py, pkg/, pkg/__init__.py
        assert detail["cwd"] == str(run_dir / "work")
        assert detail["work_dir"] == str(run_dir / "work")
        report = read_record(run_dir / "source_check.json")
        assert report["ok"] and report["blobs_ok"] == 2
        assert "hello from the tree" in detail["log_tail"]
    finally:
        client.__exit__(None, None, None)


def test_a_tree_that_is_not_the_pinned_one_is_said_so_before_any_run_exists(tmp_path: Path):
    """The listing verifies the installed tree itself, so a dashboard shows why an official
    entry cannot start here; a start is refused, and nothing is started."""
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    original = (tree / "hello.py").read_bytes()
    assert b"hello from the tree" in original
    (tree / "hello.py").write_bytes(original.replace(b"hello", b"HELLO"))
    client = service(tmp_path, descriptor, upstream_dir=tree, upstream_manifest=manifest, upstream_tool=tool)
    try:
        mini = verified_entries(client)["mini"]
        assert not mini["ready"]
        assert "changed: hello.py" in " ".join(mini["blockers"])
        refused = client.post("/era/api/entries/mini/start", json={"inputs": {}})
        assert refused.status_code == 409 and refused.json()["code"] == "entry-not-ready"
        assert "changed: hello.py" in refused.json()["message"]
        assert client.get("/era/api/runs").json() == []
        # Repaired, it is ready again without anything being restarted.
        (tree / "hello.py").write_bytes(original)
        assert verified_entries(client)["mini"]["ready"]
        run = settle(client, start(client, "mini")["run_id"], timeout=120)
        assert run["state"] == "completed", (run, _detail(client, run))
    finally:
        client.__exit__(None, None, None)


def test_a_change_the_listing_cannot_see_is_still_caught_before_the_entry_starts(tmp_path: Path):
    """The listing remembers its verdict while the tree keeps its shape. A byte swapped for
    another of the same size under the same modification time is invisible to that — and is
    still caught by the supervisor, which hashes every file right before an entry starts."""
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    client = service(tmp_path, descriptor, upstream_dir=tree, upstream_manifest=manifest, upstream_tool=tool)
    try:
        assert verified_entries(client)["mini"]["ready"]  # verified once, and remembered
        hello = tree / "hello.py"
        before = hello.stat()
        hello.write_bytes(read_bytes(hello).replace(b"hello", b"HELLO"))
        os.utime(hello, ns=(before.st_atime_ns, before.st_mtime_ns))
        assert verified_entries(client)["mini"]["ready"]  # as far as the listing can tell
        run = settle(client, start(client, "mini")["run_id"], timeout=120)
        assert run["state"] == "failed" and run["exit_code"] is None, (run, _detail(client, run))
        detail = _detail(client, run)
        assert detail["failure"] == "source-check"
        assert "changed: hello.py" in detail["error"]
        assert detail["source_check"]["ok"] is False
        assert not (_run_dir(tmp_path, run) / "process.json").exists()  # the entry never started
    finally:
        client.__exit__(None, None, None)


def test_an_extra_file_in_the_tree_is_found_too(tmp_path: Path):
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    (tree / "pkg" / "futs.py").write_text("def search():\n    return 'shadowed'\n", encoding="utf-8")
    client = service(tmp_path, descriptor, upstream_dir=tree, upstream_manifest=manifest, upstream_tool=tool)
    try:
        mini = verified_entries(client)["mini"]
        assert not mini["ready"]
        assert "extra: pkg/futs.py" in " ".join(mini["blockers"])
    finally:
        client.__exit__(None, None, None)


def test_a_tree_of_another_commit_is_not_ready(tmp_path: Path):
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    descriptor["source"]["commit"] = "0" * 40
    client = service(tmp_path, descriptor, upstream_dir=tree, upstream_manifest=manifest, upstream_tool=tool)
    try:
        mini = {entry["entry_id"]: entry for entry in client.get("/era/api/entries").json()}["mini"]
        assert not mini["ready"]
        assert any("this entry belongs to 000000000000" in blocker for blocker in mini["blockers"])
    finally:
        client.__exit__(None, None, None)


def _absl() -> bool:
    try:
        import absl  # noqa: F401
    except ImportError:
        return False
    return True


@pytest.mark.skipif(not _absl(), reason="absl-py is not installed (uv sync --extra upstream)")
@pytest.mark.skipif(
    not (REPO_ROOT / "upstream" / "era" / "implementation" / "futs_test.py").is_file(),
    reason="the pinned tree is not checked out",
)
def test_the_official_unit_test_entry_of_the_pinned_tree(tmp_path: Path):
    """The real thing: an official script of commit 012c2d39, verified against the real manifest
    with the real tool, run from a copy through the service."""
    client = service(
        tmp_path,
        builtin_dir=REPO_ROOT / "entries",
        upstream_dir=REPO_ROOT / "upstream" / "era",
        upstream_manifest=REPO_ROOT / "upstream" / "era.manifest.jsonl",
        upstream_tool=REPO_ROOT / "tools" / "era_upstream.py",
    )
    try:
        listing = verified_entries(client, timeout=300)
        assert len(listing) == 5
        official = listing["official-futs-test"]
        assert official["ready"], official["blockers"]
        assert official["source"] == {
            "kind": "official",
            "commit": PINNED,
            "label": "google-research/era",
            "version": PINNED[:12],
            "changed": [],  # the official tree is watched by its commit, not by files of its own
        }
        assert official["origin"] == "builtin"
        run = settle(client, start(client, "official-futs-test")["run_id"], timeout=180)
        assert run["state"] == "completed" and run["exit_code"] == 0, (run, _detail(client, run))
        detail = _detail(client, run)
        assert detail["source_check"]["ok"] is True and detail["source_check"]["entries"] == 6600
        assert "OK" in detail["log_tail"]  # absltest's own verdict
        assert detail["metrics"] == [] and detail["inputs"] == []
        assert detail["interpreter"] == os.sys.executable
        # The others are registered with their real status.
        assert listing["official-notebook-single-cell"]["launchable"] is False
        housing = listing["official-california-housing"]
        assert not housing["ready"]
        # The key's variable is named once, by the credential line; its dependency view still shows it.
        named = [blocker for blocker in housing["blockers"] if "GEMINI_API_KEY" in blocker]
        if os.environ.get("GEMINI_API_KEY"):
            assert named == []
        else:
            assert named == [
                "the credential is missing: Gemini API 密钥（脚本从环境变量 GEMINI_API_KEY 读取） (GEMINI_API_KEY)"
            ]
        key_view = next(view for view in housing["dependencies"] if view["kind"] == "env")
        assert key_view["ok"] is bool(os.environ.get("GEMINI_API_KEY"))
        assert housing["credential"]["name"] == "GEMINI_API_KEY"
        assert housing["credential"]["present"] is bool(os.environ.get("GEMINI_API_KEY"))
        assert any("沙箱实现" in blocker for blocker in housing["blockers"])
        assert housing["prompt"]["channel"] == "builtin" and housing["prompt"]["input"] == ""
        assert "此入口使用内置任务" in housing["prompt"]["note"]
        assert [metric["id"] for metric in housing["metrics"]] == ["best_neg_rmse"]
        assert "负 RMSE" in housing["metrics"][0]["label"]
    finally:
        client.__exit__(None, None, None)

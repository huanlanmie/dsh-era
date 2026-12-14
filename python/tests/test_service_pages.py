"""The history read a page at a time, and a file of a run downloaded whole (the two services of
`docs/protocol.md` section 3 that a machine with a long history needs)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from fastapi.testclient import TestClient

from era_runner.engine import view
from era_runner.service import files
from helpers import make_task_dir
from upstream_helpers import manager_of, service

COUNT = 120


def make_run(runs: Path, index: int, **fields) -> str:
    """A finished run of the plugin's own as an older service stored it, by its number in time."""
    run_id = f"202601{1 + index // 24:02d}-{index % 24:02d}0000-tiny-{index:04x}"
    folder = runs / run_id
    folder.mkdir(parents=True)
    summary = {**view.empty_summary(), "run_id": run_id, "task_id": "tiny", "state": "completed", **fields}
    (folder / "summary.json").write_text(json.dumps(summary), encoding="utf-8")
    return run_id


def page(client: TestClient, **params) -> dict:
    answer = client.get("/era/api/runs/page", params=params)
    assert answer.status_code == 200, answer.text
    return answer.json()


def ids(answer: dict) -> list[str]:
    return [run["run_id"] for run in answer["runs"]]


def history(tmp_path: Path, count: int = COUNT, **fields) -> tuple[TestClient, list[str]]:
    client = service(tmp_path)
    made = [make_run(tmp_path / "runs", index, **fields) for index in range(count)]
    return client, made


# ---- pages ---------------------------------------------------------------------------------------


def test_the_history_is_read_a_page_at_a_time_newest_first(tmp_path: Path):
    client, made = history(tmp_path)
    try:
        first = page(client, limit=50)
        assert ids(first) == made[::-1][:50]
        # The cursor is the last run of the page: the page after it starts with the next older one.
        assert first["next"] == made[::-1][49]
        second = page(client, limit=50, before=first["next"])
        assert ids(second) == made[::-1][50:100] and second["next"] == made[::-1][99]
        third = page(client, limit=50, before=second["next"])
        assert ids(third) == made[::-1][100:] and third["next"] is None
        assert page(client, before=made[0]) == {"runs": [], "next": None}
        # The same history as the one the unbroken listing gives, for a client that asks for it all.
        assert [run["run_id"] for run in client.get("/era/api/runs").json()] == made[::-1]
        assert page(client, limit=5)["runs"][0]["state"] == "completed"
    finally:
        client.__exit__(None, None, None)


def test_a_page_reads_only_what_is_on_it(tmp_path: Path, monkeypatch):
    client, _made = history(tmp_path)
    try:
        manager = manager_of(client)
        read: list[str] = []
        get_run = manager.get_run

        def counting(run_id: str):
            read.append(run_id)
            return get_run(run_id)

        monkeypatch.setattr(manager, "get_run", counting)
        assert len(page(client, limit=20)["runs"]) == 20
        # Each run of the page once, and not one run more: the other hundred cost nothing.
        assert len(read) == len(set(read)) == 20
        read.clear()
        # A search looks at one small file per run, and reads in full only what it returns.
        page(client, limit=20, query="202601")  # every run's id says when it was made
        assert len(read) == 20
    finally:
        client.__exit__(None, None, None)


def test_a_page_after_a_run_that_is_gone_goes_on_from_the_next_one(tmp_path: Path):
    client, made = history(tmp_path, 30)
    try:
        deleted = made[12]
        for file in (tmp_path / "runs" / deleted).iterdir():
            file.unlink()
        (tmp_path / "runs" / deleted).rmdir()
        # The cursor still names it: the page after starts with the next older run.
        assert ids(page(client, limit=5, before=made[13])) == [made[11], made[10], made[9], made[8], made[7]]
        assert ids(page(client, limit=5, before=made[12])) == [made[11], made[10], made[9], made[8], made[7]]
    finally:
        client.__exit__(None, None, None)


def test_a_search_is_made_by_the_machine_over_names_ids_and_projects(tmp_path: Path):
    tasks = tmp_path / "tasks"
    make_task_dir(tasks / "tiny")
    client = service(tmp_path, tasks_dir=tasks)
    try:
        made = [make_run(tmp_path / "runs", index, label="周末预测" if index % 10 == 0 else "") for index in range(30)]
        wanted = [run_id for run_id in made[::-1] if int(run_id[-4:], 16) % 10 == 0]  # the named ones, newest first
        assert len(wanted) == 3
        found = page(client, limit=2, query="周末")
        assert ids(found) == wanted[:2] and found["next"] == wanted[1]
        rest = page(client, limit=2, query=" 周末 ", before=found["next"])
        assert ids(rest) == wanted[2:]
        # The project's id and its name match too, whatever the case; nothing else does.
        assert len(page(client, query="TINY")["runs"]) == 30
        assert len(page(client, query="regression")["runs"]) == 30
        assert page(client, query=made[3][-4:])["runs"][0]["run_id"] == made[3]
        assert page(client, query="no such run") == {"runs": [], "next": None}
    finally:
        client.__exit__(None, None, None)


def test_a_page_keeps_one_state_and_says_what_a_dead_worker_means(tmp_path: Path):
    client = service(tmp_path)
    try:
        runs = tmp_path / "runs"
        made = [make_run(runs, index, state="failed" if index % 7 == 0 else "completed") for index in range(40)]
        dead = make_run(runs, 90, state="running")
        (runs / dead / "request.json").write_text(
            json.dumps({"task_id": "tiny", "requested_at": "2020-01-01T00:00:00+00:00"}), encoding="utf-8"
        )
        by_its_own = [run_id for run_id in made if int(run_id[-4:], 16) % 7 == 0]
        failed = [dead, *by_its_own[::-1]]  # newest first, the dead worker's run among them
        assert ids(page(client, state="failed")) == failed
        assert ids(page(client, state="completed")) == [run_id for run_id in made[::-1] if run_id not in by_its_own]
        # Its file says running; read, it is a run whose worker never started.
        assert page(client, state="running") == {"runs": [], "next": None}
        both = page(client, state="failed", limit=2)
        assert ids(both) == failed[:2] and both["next"] == failed[1]
        refused = client.get("/era/api/runs/page", params={"state": "finished"})
        assert refused.status_code == 400 and "unknown state" in refused.json()["message"]
    finally:
        client.__exit__(None, None, None)


def test_the_limits_of_a_page(tmp_path: Path):
    client, made = history(tmp_path, 10)
    try:
        assert len(page(client, limit=1)["runs"]) == 1
        assert page(client, limit=200)["runs"][0]["run_id"] == made[-1]
        for limit in (0, 201, -1):
            assert client.get("/era/api/runs/page", params={"limit": limit}).status_code == 400
        assert client.get("/era/api/runs/page", params={"query": "x" * 201}).status_code == 400
    finally:
        client.__exit__(None, None, None)


def test_an_empty_history_is_an_empty_page(tmp_path: Path):
    client = service(tmp_path)
    try:
        assert page(client) == {"runs": [], "next": None}
        assert "runs-page" in client.get("/era/api/health").json()["capabilities"]
    finally:
        client.__exit__(None, None, None)


# ---- a file downloaded whole ---------------------------------------------------------------------


def test_a_file_larger_than_the_reading_limit_is_downloaded_whole(tmp_path: Path):
    client = service(tmp_path)
    try:
        payload = bytes(index % 251 for index in range(12 * 1024 * 1024 + 7))  # NUL bytes in it: a binary file
        folder = tmp_path / "runs" / make_run(tmp_path / "runs", 1)
        (folder / "results").mkdir()
        (folder / "results" / "big.bin").write_bytes(payload)
        # Looking at it in the dashboard is still capped, as before ...
        looked = client.get(
            f"/era/api/runs/{folder.name}/files", params={"path": "results/big.bin", "max_bytes": 8_388_608}
        )
        assert looked.status_code == 413 and looked.json()["code"] == "too-large"
        # ... while a download brings back every byte, under the file's own name.
        answer = client.get(f"/era/api/runs/{folder.name}/file", params={"path": "results/big.bin"})
        assert answer.status_code == 200
        assert answer.headers["content-length"] == str(len(payload))
        assert answer.headers["content-disposition"] == "attachment; filename*=UTF-8''big.bin"
        assert answer.headers["cache-control"] == "no-store"
        assert hashlib.sha256(answer.content).hexdigest() == hashlib.sha256(payload).hexdigest()
    finally:
        client.__exit__(None, None, None)


def test_a_download_reads_what_the_dashboard_reads_and_nothing_else(tmp_path: Path):
    client = service(tmp_path)
    try:
        run_id = make_run(tmp_path / "runs", 1)
        folder = tmp_path / "runs" / run_id
        (folder / "upstream.log").write_text("line\n", encoding="utf-8", newline="\n")
        (folder / "结果 报告.json").write_text("{}", encoding="utf-8")
        (folder / ".git").mkdir()
        (folder / ".git" / "config").write_text("secret", encoding="utf-8")
        text = client.get(f"/era/api/runs/{run_id}/file", params={"path": "upstream.log"})
        assert text.status_code == 200 and text.text == "line\n"
        named = client.get(f"/era/api/runs/{run_id}/file", params={"path": "结果 报告.json"})
        assert (
            named.headers["content-disposition"]
            == "attachment; filename*=UTF-8''%E7%BB%93%E6%9E%9C%20%E6%8A%A5%E5%91%8A.json"
        )
        for path, status in (("results/missing.txt", 404), (".git/config", 403), ("../escape", 403), ("", 403)):
            answer = client.get(f"/era/api/runs/{run_id}/file", params={"path": path})
            assert answer.status_code == status, (path, answer.text)
            assert answer.json()["code"] in ("not-found", "forbidden")
        assert client.get("/era/api/runs/nowhere/file", params={"path": "x"}).status_code == 404
    finally:
        client.__exit__(None, None, None)


def test_the_results_an_entry_wrote_outside_its_run_are_downloaded_too(tmp_path: Path):
    client = service(tmp_path)
    try:
        run_id = make_run(tmp_path / "runs", 1, source="upstream", entry_id="echo")
        outside = tmp_path / "elsewhere" / "results"
        outside.mkdir(parents=True)
        (outside / "report.json").write_bytes(b"x" * 9_000_000)
        folder = tmp_path / "runs" / run_id
        (folder / "plan.json").write_text(json.dumps({"output_dir": str(outside)}), encoding="utf-8")
        answer = client.get(f"/era/api/runs/{run_id}/file", params={"path": "results/report.json"})
        assert answer.status_code == 200 and len(answer.content) == 9_000_000
        assert answer.headers["content-disposition"] == "attachment; filename*=UTF-8''report.json"
    finally:
        client.__exit__(None, None, None)


def test_a_file_goes_out_in_chunks_not_whole(tmp_path: Path):
    target = tmp_path / "chunked.bin"
    target.write_bytes(b"123456789")
    assert list(files.stream_run_file(target, chunk_bytes=4)) == [b"1234", b"5678", b"9"]
    assert list(files.stream_run_file(target, chunk_bytes=4)) == [b"1234", b"5678", b"9"]  # it can be read again
    assert files.download_name("results/replica_1/best.py") == "best.py"
    assert files.download_headers("a/b/c.txt")["content-disposition"] == "attachment; filename*=UTF-8''c.txt"

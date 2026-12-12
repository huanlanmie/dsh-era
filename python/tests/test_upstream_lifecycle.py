"""The four scenarios of T04, with real processes: two runs in parallel and only one stopped;
a service restart over a running entry; a queued run given up; a failed start followed by a
good one. Plus what happens to processes that vanish without a final record.

Stopped runs are waited for until nothing of them is left, so no sleeper outlives its test.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from pathlib import Path

import psutil

from era_runner.service import upstream_process
from test_service_entries import TERMINAL, _alive, _dead_eventually, _detail, _run_dir
from upstream_helpers import ECHO, RESULT, SLEEP, service, settle, start, wait


def _folder(client, run_id: str) -> Path:
    return client.app.state.manager.config.runs_dir / run_id


def _running_sleep(client, run_id: str) -> dict:
    """Waits until the sleep entry has written its state file: it and its child are up."""
    state_file = _folder(client, run_id) / "state.json"
    run = wait(client, run_id, lambda r: r["state"] in TERMINAL or state_file.is_file(), timeout=60)
    assert run["state"] == "running", run
    return json.loads(state_file.read_text(encoding="utf-8"))


def _health(client) -> dict:
    return client.get("/era/api/health").json()


def _stop_all(client) -> None:
    """No sleeper outlives its test, whatever went wrong in it."""
    for _ in range(5):
        running = [run for run in client.get("/era/api/runs").json() if run["state"] in ("running", "queued")]
        if not running:
            return
        for run in running:
            client.post(f"/era/api/runs/{run['run_id']}/stop")
        time.sleep(1.0)


def _exit(client) -> None:
    _stop_all(client)
    client.__exit__(None, None, None)


def _completes(client, run: dict) -> dict:
    """Waits for the run and requires it to have completed; a failure says why it did not."""
    done = settle(client, run["run_id"])
    assert done["state"] == "completed", (done, _detail(client, done))
    return done


def _is_started_process(started_pid, own_pid) -> bool:
    """Whether the entry's own pid is the process the supervisor started. Under a Windows
    venv, ``python.exe`` is only a launcher and the interpreter is its child."""
    if started_pid == own_pid:
        return True
    return os.name == "nt" and psutil.Process(own_pid).ppid() == started_pid


# ---- scenario 1: two in parallel, stop only one -------------------------------------------------


def test_two_runs_in_parallel_and_only_one_is_stopped(tmp_path: Path):
    client = service(tmp_path, SLEEP, RESULT, max_active=2)
    second = first_run = second_run = None
    try:
        first_run = start(client, "sleep", label="first")
        first = _running_sleep(client, first_run["run_id"])
        second_run = start(client, "sleep", label="second")
        second = _running_sleep(client, second_run["run_id"])
        assert first["pid"] != second["pid"] and first["child_pid"] != second["child_pid"]
        assert _health(client)["active_runs"] == 2
        # The same file names in two runs: each record is in its own folder.
        first_dir, second_dir = _run_dir(tmp_path, first_run), _run_dir(tmp_path, second_run)
        assert json.loads((first_dir / "state.json").read_text(encoding="utf-8")) == first
        assert json.loads((second_dir / "state.json").read_text(encoding="utf-8")) == second

        stopped = client.post(f"/era/api/runs/{first_run['run_id']}/stop").json()
        assert stopped["accepted"] is True
        first_after = settle(client, first_run["run_id"])
        assert first_after["state"] == "stopped"
        _dead_eventually([first["pid"], first["child_pid"]])  # the whole tree, child included

        # The other one never noticed.
        assert _alive(second["pid"]) and _alive(second["child_pid"])
        assert client.get(f"/era/api/runs/{second_run['run_id']}").json()["state"] == "running"
        assert _health(client)["active_runs"] == 1

        detail = _detail(client, first_after)
        assert detail["failure"] == "stopped"
        assert detail["error"].startswith("stopped by the user (exit code ")
        assert (first_dir / "STOP").is_file()
        # Stopping what is already over changes nothing.
        again = client.post(f"/era/api/runs/{first_run['run_id']}/stop").json()
        assert again == {"run_id": first_run["run_id"], "accepted": False, "state": "stopped"}

        # Stopping the second one ends its tree too.
        second_id = second_run["run_id"]
        assert client.post(f"/era/api/runs/{second_id}/stop").json()["accepted"] is True
        assert settle(client, second_id)["state"] == "stopped"
    finally:
        _exit(client)
    _dead_eventually([second["pid"], second["child_pid"]])
    assert (
        json.loads((_run_dir(tmp_path, second_run) / "upstream.json").read_text(encoding="utf-8"))["state"] == "stopped"
    )


# ---- scenario 2: restart the host, the same run is still there ----------------------------------


def test_a_running_entry_is_still_there_after_the_service_restarts(tmp_path: Path):
    client = service(tmp_path, SLEEP, RESULT)
    try:
        run = start(client, "sleep", label="survives")
        state = _running_sleep(client, run["run_id"])
    finally:
        client.__exit__(None, None, None)
    assert _alive(state["pid"])

    restarted = service(tmp_path, SLEEP, RESULT)  # a new service over the same folders
    try:
        after = restarted.get(f"/era/api/runs/{run['run_id']}").json()
        assert after["state"] == "running" and after["source"] == "upstream" and after["entry_id"] == "sleep"
        assert after["label"] == "survives" and after["created_at"] == run["created_at"]
        detail = _detail(restarted, after)
        assert _is_started_process(detail["process"]["pid"], state["pid"])
        assert detail["supervisor"]["pid"] is not None
        assert "sleep_entry started" in detail["log_tail"]
        # The new service can still stop it.
        assert restarted.post(f"/era/api/runs/{run['run_id']}/stop").json()["accepted"] is True
        assert settle(restarted, run["run_id"])["state"] == "stopped"
        _dead_eventually([state["pid"], state["child_pid"]])
    finally:
        _exit(restarted)


def test_processes_that_vanish_without_a_record_leave_an_interrupted_run(tmp_path: Path):
    client = service(tmp_path, SLEEP)
    try:
        run = start(client, "sleep")
        state = _running_sleep(client, run["run_id"])
        supervisor = json.loads((_folder(client, run["run_id"]) / "supervisor.json").read_text(encoding="utf-8"))
        for pid in (supervisor["pid"], state["pid"], state["child_pid"]):
            psutil.Process(int(pid)).kill()
        after = wait(client, run["run_id"], lambda r: r["state"] in TERMINAL)
        assert after["state"] == "failed" and after["exit_code"] is None
        detail = _detail(client, after)
        assert detail["failure"] == "interrupted" and "no final record was written" in detail["error"]
        assert _health(client)["active_runs"] == 0  # it holds no slot
    finally:
        _exit(client)


def test_stop_still_works_when_only_the_supervisor_is_gone(tmp_path: Path):
    client = service(tmp_path, SLEEP)
    try:
        run = start(client, "sleep")
        state = _running_sleep(client, run["run_id"])
        supervisor = json.loads((_folder(client, run["run_id"]) / "supervisor.json").read_text(encoding="utf-8"))
        psutil.Process(int(supervisor["pid"])).kill()
        time.sleep(0.5)
        # The entry itself is still running: the run honestly says so.
        assert client.get(f"/era/api/runs/{run['run_id']}").json()["state"] == "running"
        assert client.post(f"/era/api/runs/{run['run_id']}/stop").json()["accepted"] is True
        assert settle(client, run["run_id"])["state"] == "stopped"
        _dead_eventually([state["pid"], state["child_pid"]])
    finally:
        _exit(client)


# ---- scenario 3: a queued run is given up ---------------------------------------------------------


def test_a_queued_run_can_be_given_up_and_frees_its_place(tmp_path: Path):
    client = service(tmp_path, SLEEP, RESULT, max_active=1)
    try:
        first_run = start(client, "sleep")
        first = _running_sleep(client, first_run["run_id"])
        queued = start(client, "result", {"best": 0.5})
        assert queued["state"] == "queued"
        assert _health(client)["queued_runs"] == 1 and _health(client)["active_runs"] == 1
        assert not (_run_dir(tmp_path, queued) / "launch.json").exists()

        given_up = client.post(f"/era/api/runs/{queued['run_id']}/stop").json()
        assert given_up == {"run_id": queued["run_id"], "accepted": True, "state": "stopped"}
        assert _health(client)["queued_runs"] == 0 and _health(client)["active_runs"] == 1
        detail = _detail(client, client.get(f"/era/api/runs/{queued['run_id']}").json())
        assert detail["failure"] == "cancelled" and detail["error"] == "cancelled before a slot was given"
        assert detail["process"]["pid"] is None

        # The next one waits for the slot, and takes it when the first is stopped.
        third = start(client, "result", {"best": 0.8})
        assert third["state"] == "queued"
        assert client.post(f"/era/api/runs/{first_run['run_id']}/stop").json()["accepted"] is True
        _dead_eventually([first["pid"], first["child_pid"]])
        done = settle(client, third["run_id"])
        assert done["state"] == "completed" and done["exit_code"] == 0
        states = {run["run_id"]: run["state"] for run in client.get("/era/api/runs").json()}
        assert states == {
            first_run["run_id"]: "stopped",
            queued["run_id"]: "stopped",
            third["run_id"]: "completed",
        }
        assert _health(client)["active_runs"] == 0 and _health(client)["queued_runs"] == 0
    finally:
        _exit(client)


# ---- scenario 4: a failed start, then a good one ---------------------------------------------------


def test_a_failed_start_holds_no_slot_and_the_next_one_starts(tmp_path: Path):
    broken = {**ECHO, "launch": {**ECHO["launch"], "command": ["${root}/no-such-program", "x"]}}
    client = service(tmp_path, broken, RESULT, max_active=1)
    try:
        failed = settle(client, start(client, "echo", {"prompt": "x"})["run_id"])
        assert failed["state"] == "failed"
        assert _detail(client, failed)["failure"] == "launch"
        assert _health(client)["active_runs"] == 0
        good = start(client, "result", {})
        assert good["state"] == "running"
        assert _completes(client, good)["exit_code"] == 0
    finally:
        _exit(client)


def test_a_supervisor_that_cannot_be_started_ends_the_run_at_once(tmp_path: Path, monkeypatch):
    client = service(tmp_path, RESULT, max_active=1)
    real_popen = subprocess.Popen

    def no(*args, **kwargs):
        raise OSError("cannot spawn")

    try:
        monkeypatch.setattr(upstream_process.subprocess, "Popen", no)
        response = client.post("/era/api/entries/result/start", json={"inputs": {}})
        # The start is answered with the run, and the run says at once how it ended.
        assert response.status_code == 202
        failed = response.json()
        assert failed["state"] == "failed" and failed["source"] == "upstream"
        runs = client.get("/era/api/runs").json()
        assert [run["run_id"] for run in runs] == [failed["run_id"]]
        assert _detail(client, failed)["failure"] == "launch"
        assert "cannot start the supervisor: cannot spawn" in failed["error"]
        assert _health(client)["active_runs"] == 0  # the slot was given back
        assert not (_folder(client, failed["run_id"]) / "launch.json").exists()
        # Starting the same entry again is not blocked by the dead one.
        monkeypatch.setattr(upstream_process.subprocess, "Popen", real_popen)
        good = start(client, "result", {})
        assert _completes(client, good)["exit_code"] == 0
    finally:
        monkeypatch.undo()
        _exit(client)


def test_a_run_queued_before_a_restart_is_never_started_and_says_so(tmp_path: Path):
    client = service(tmp_path, SLEEP, RESULT, max_active=1)
    try:
        first_run = start(client, "sleep")
        first = _running_sleep(client, first_run["run_id"])
        queued = start(client, "result", {})
        assert queued["state"] == "queued"
    finally:
        client.__exit__(None, None, None)
    restarted = service(tmp_path, SLEEP, RESULT, max_active=1)
    try:
        after = restarted.get(f"/era/api/runs/{queued['run_id']}").json()
        assert after["state"] == "failed"
        assert "queued but never started (the service restarted)" in after["error"]
        assert _detail(restarted, after)["failure"] == "cancelled"
        # The slot is still honestly taken by the entry that is running.
        assert restarted.get(f"/era/api/runs/{first_run['run_id']}").json()["state"] == "running"
        assert _health(restarted)["active_runs"] == 1 and _health(restarted)["queued_runs"] == 0
        assert restarted.post(f"/era/api/runs/{first_run['run_id']}/stop").json()["accepted"] is True
        _dead_eventually([first["pid"], first["child_pid"]])
    finally:
        _exit(restarted)

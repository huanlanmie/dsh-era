"""The four scenarios of T04, with real processes: two runs in parallel and only one stopped;
a service restart over a running entry; a queued run given up; a failed start followed by a
good one. Plus what happens to processes that vanish without a final record, and to records
that cannot be read for an instant.

Stopped runs are waited for until nothing of them is left, so no sleeper outlives its test.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psutil

from era_runner import process_tree
from era_runner.engine import eventlog
from era_runner.service import upstream_process
from era_runner.upstream_record import LAUNCH_FILE, PROCESS_FILE, RECORD_FILE, SUPERVISOR_FILE
from test_service_entries import TERMINAL, _alive, _dead_eventually, _detail, _run_dir
from upstream_helpers import ECHO, ORPHAN, RESULT, SLEEP, read_record, service, settle, start, wait


def _folder(client, run_id: str) -> Path:
    return client.app.state.manager.config.runs_dir / run_id


def _why(client, run: dict) -> str:
    """A run's record in a few lines, for an assertion message that has to say what went wrong."""
    detail = _detail(client, run)
    folder = _folder(client, run["run_id"])
    return json.dumps(
        {
            "summary": run,
            "failure": detail["failure"],
            "process": detail["process"],
            "supervisor": detail["supervisor"],
            "log_tail": detail["log_tail"][-600:],
            "supervisor_log_tail": detail.get("supervisor_log_tail", "")[-1500:],
            "files": sorted(path.name for path in folder.iterdir()) if folder.is_dir() else None,
        },
        ensure_ascii=False,
        indent=1,
    )


def _running_sleep(client, run_id: str) -> dict:
    """Waits until the sleep entry has written its state file: it and its child are up."""
    state_file = _folder(client, run_id) / "state.json"
    run = wait(client, run_id, lambda r: r["state"] in TERMINAL or state_file.is_file())
    assert run["state"] == "running", _why(client, run)
    return read_record(state_file)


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
    assert done["state"] == "completed", _why(client, done)
    # The supervisor closes its own record right after the run's: when it ended, and its exit code.
    deadline = time.monotonic() + 30.0
    own: dict = {}
    while time.monotonic() < deadline:
        own = _detail(client, done)["supervisor"]
        if own["exit_code"] is not None:
            assert own["exit_code"] == 0 and own["finished_at"], own
            return done
        time.sleep(0.05)
    raise AssertionError(f"the supervisor did not close its record: {own}")


def _is_started_process(started_pid, own_pid) -> bool:
    """Whether the entry's own pid is the process the supervisor started. Under a Windows
    venv, ``python.exe`` is only a launcher and the interpreter is its child."""
    if started_pid == own_pid:
        return True
    return os.name == "nt" and psutil.Process(own_pid).ppid() == started_pid


def _records_unreadable(monkeypatch) -> None:
    """Every record that names a process is "not there" at this moment: what a reader sees
    while another program holds the file for an instant (an antivirus scanner, on Windows)."""
    real = process_tree.read_json
    names = (SUPERVISOR_FILE, LAUNCH_FILE, PROCESS_FILE)
    monkeypatch.setattr(process_tree, "read_json", lambda path: None if path.name in names else real(path))


def _born_long_ago(client, run_id: str) -> None:
    """Makes a run look as if it had been going for a long time: whether its processes are still
    there is then judged at once, not after the time a new run is given to come up."""
    folder = _folder(client, run_id)
    for name, key in (("summary.json", "created_at"), (LAUNCH_FILE, "started_at")):
        record = read_record(folder / name)
        record[key] = "2000-01-01T00:00:00+00:00"
        eventlog.write_json(folder / name, record)


def test_a_record_held_by_another_program_for_an_instant_is_read_a_moment_later(tmp_path: Path, monkeypatch):
    """On Windows another program can hold a file for an instant. A record that is there but
    cannot be opened right now is asked again before it counts as missing: a run whose
    summary is read at that moment is not "a run without records"."""
    monkeypatch.setattr(eventlog, "RETRY_SEC", 0)
    path = tmp_path / "summary.json"
    eventlog.write_json(path, {"state": "running"})
    real = Path.read_text
    held = {"left": 3}

    def read_text(self, *args, **kwargs):
        if self == path and held["left"] > 0:
            held["left"] -= 1
            raise PermissionError(13, "another program is using this file")
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", read_text)
    assert eventlog.read_json(path) == {"state": "running"}
    assert held["left"] == 0  # it took asking again

    def held_for_good(self, *args, **kwargs):
        raise PermissionError(13, "another program is using this file")

    # Held for good is still no record, and no error either.
    monkeypatch.setattr(Path, "read_text", held_for_good)
    assert eventlog.read_json(path) is None
    assert eventlog.read_json(tmp_path / "no-such.json") is None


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
        assert read_record(first_dir / "state.json") == first
        assert read_record(second_dir / "state.json") == second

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
    assert read_record(_run_dir(tmp_path, second_run) / "upstream.json")["state"] == "stopped"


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
        supervisor = read_record(_folder(client, run["run_id"]) / SUPERVISOR_FILE)
        _born_long_ago(client, run["run_id"])
        killed_at = datetime.now(UTC)
        for pid in (supervisor["pid"], state["pid"], state["child_pid"]):
            psutil.Process(int(pid)).kill()
        after = wait(client, run["run_id"], lambda r: r["state"] in TERMINAL)
    finally:
        _exit(client)
    assert after["state"] == "failed" and after["exit_code"] is None
    detail = _detail(client, after)
    assert detail["failure"] == "interrupted" and "no final record was written" in detail["error"]
    assert "its supervisor exited with code" in detail["error"]  # and says how it ended
    assert _health(client)["active_runs"] == 0  # it holds no slot
    # One look that finds nothing is not a verdict: the next one, a moment later, is.
    waited = datetime.fromisoformat(after["updated_at"]) - killed_at
    assert waited >= timedelta(seconds=upstream_process.GONE_CONFIRM_SEC - 0.1), waited


def test_stop_still_works_when_only_the_supervisor_is_gone(tmp_path: Path):
    client = service(tmp_path, SLEEP)
    try:
        run = start(client, "sleep")
        state = _running_sleep(client, run["run_id"])
        supervisor = read_record(_folder(client, run["run_id"]) / "supervisor.json")
        psutil.Process(int(supervisor["pid"])).kill()
        time.sleep(0.5)
        # The entry itself is still running: the run honestly says so.
        assert client.get(f"/era/api/runs/{run['run_id']}").json()["state"] == "running"
        assert client.post(f"/era/api/runs/{run['run_id']}/stop").json()["accepted"] is True
        assert settle(client, run["run_id"])["state"] == "stopped"
        _dead_eventually([state["pid"], state["child_pid"]])
    finally:
        _exit(client)


def test_stop_ends_a_grandchild_that_left_the_tree(tmp_path: Path):
    """A process of the run that nothing in the process table points at any more (started in a
    session of its own by a child that is already gone) is found by the run's marker and ended
    with the rest."""
    client = service(tmp_path, ORPHAN)
    try:
        run = start(client, "orphan")
        state = _running_sleep(client, run["run_id"])
        orphan = int(state["orphan_pid"])
        assert _alive(orphan)
        tree = psutil.Process(int(state["pid"])).children(recursive=True)
        assert orphan not in {process.pid for process in tree}  # it is nobody's child by now
        assert client.post(f"/era/api/runs/{run['run_id']}/stop").json()["accepted"] is True
        assert settle(client, run["run_id"])["state"] == "stopped"
    finally:
        _exit(client)
    _dead_eventually([state["pid"], state["child_pid"], orphan])


def test_records_that_cannot_be_read_for_an_instant_do_not_end_a_run(tmp_path: Path, monkeypatch):
    """The service started this supervisor and holds its handle: whether it is alive does not
    depend on a file being readable right then. A run is not ended because a record could not
    be read, not even in the moment before the supervisor has written anything of its own."""
    client = service(tmp_path, RESULT)
    done = {}
    try:
        _records_unreadable(monkeypatch)
        run = start(client, "result", {"best": 0.25})
        assert run["state"] == "running", _why(client, run)
        done = settle(client, run["run_id"])
    finally:
        monkeypatch.undo()
        _exit(client)
    assert done["state"] == "completed" and done["exit_code"] == 0, _why(client, done)
    record = read_record(_folder(client, run["run_id"]) / RECORD_FILE)
    assert record["state"] == "completed" and record["failure"] == ""


def test_without_a_visible_process_only_a_run_that_had_time_to_come_up_is_declared_interrupted(
    tmp_path: Path, monkeypatch
):
    """A service that did not start the supervisor (it took the run over after a restart) has
    only the files to go by. One look that finds no process is not a verdict: the records may
    be unreadable at that instant, and a run that was launched a moment ago may simply have a
    supervisor that is still starting. Only a run that had time to come up, and that still
    shows nothing, is ended."""
    client = service(tmp_path, SLEEP)
    try:
        run = start(client, "sleep")
        state = _running_sleep(client, run["run_id"])
    finally:
        client.__exit__(None, None, None)

    restarted = service(tmp_path, SLEEP)
    folder = _folder(restarted, run["run_id"])
    try:
        _records_unreadable(monkeypatch)
        at_that_moment = restarted.get(f"/era/api/runs/{run['run_id']}").json()
        monkeypatch.undo()
        assert at_that_moment["state"] == "running", _why(restarted, at_that_moment)
        assert not (folder / RECORD_FILE).exists()  # and nothing was written
        assert restarted.get(f"/era/api/runs/{run['run_id']}").json()["state"] == "running"

        # Gone for good while the run is still new: two looks find nothing, and it is not ended.
        supervisor = read_record(folder / SUPERVISOR_FILE)
        for pid in (supervisor["pid"], state["pid"], state["child_pid"]):
            psutil.Process(int(pid)).kill()
        first = restarted.get(f"/era/api/runs/{run['run_id']}").json()
        assert first["state"] == "running", _why(restarted, first)
        time.sleep(2 * upstream_process.GONE_CONFIRM_SEC + 0.3)
        later = restarted.get(f"/era/api/runs/{run['run_id']}").json()
        assert later["state"] == "running", _why(restarted, later)
        assert not (folder / RECORD_FILE).exists()

        # Old enough for the absence to mean something: now it is ended.
        _born_long_ago(restarted, run["run_id"])
        after = settle(restarted, run["run_id"])
    finally:
        monkeypatch.undo()
        _exit(restarted)
    assert after["state"] == "failed" and after["exit_code"] is None
    assert _detail(restarted, after)["failure"] == "interrupted"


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


def test_queued_project_rechecks_the_registered_files_before_launch(tmp_path: Path):
    client = service(tmp_path, SLEEP, RESULT, ECHO, max_active=1)
    try:
        first = start(client, "sleep")
        _running_sleep(client, first["run_id"])
        queued = start(client, "result")
        assert queued["state"] == "queued"
        program = tmp_path / "entries" / "result_entry.py"
        program.write_bytes(program.read_bytes() + b"\n# changed while queued\n")
        following = start(client, "echo", {"prompt": "next"})
        assert client.post(f"/era/api/runs/{first['run_id']}/stop").json()["accepted"]

        done = settle(client, queued["run_id"])
        assert done["state"] == "failed" and done["exit_code"] is None
        assert _detail(client, done)["failure"] == "source-check"
        assert program.name in done["error"]
        assert not (_run_dir(tmp_path, queued) / PROCESS_FILE).exists()
        assert settle(client, following["run_id"])["state"] == "completed"
    finally:
        _exit(client)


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

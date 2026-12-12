"""What a server reports of itself after a deploy (T06): from its own process, whether the
official source tree it was given is the pinned one, and whether each original entry can start
there. The install script asks the same two things before it switches a new version in."""

from __future__ import annotations

import json
import shutil
import time
from argparse import Namespace
from pathlib import Path

from era_runner import cli_impl
from era_runner.service import entries as entries_module
from test_service_entries import mini_upstream
from upstream_helpers import ECHO, REPO_ROOT, install, read_bytes, service, verified_entries


def _env(monkeypatch, folder: Path, tree: Path, manifest: Path) -> None:
    """The environment the install script gives the service's command line."""
    for name, value in (("ERA_TASKS_DIR", "tasks"), ("ERA_RUNS_DIR", "runs"), ("ERA_ENTRIES_DIR", "entries")):
        monkeypatch.setenv(name, str(folder / value))
    monkeypatch.setenv("ERA_USER_TASKS_DIR", str(folder / "own-tasks"))
    monkeypatch.delenv("ERA_USER_ENTRIES_DIR", raising=False)
    monkeypatch.setenv("ERA_UPSTREAM_DIR", str(tree))
    monkeypatch.setenv("ERA_UPSTREAM_MANIFEST", str(manifest))
    monkeypatch.setenv("ERA_UPSTREAM_TOOL", str(REPO_ROOT / "tools" / "era_upstream.py"))


def _health_source(client) -> dict:
    return client.get("/era/api/health").json()["upstream"]


def _settled(client, timeout: float = 60.0) -> dict:
    """The source status once it is neither new nor being computed."""
    deadline = time.monotonic() + timeout
    state: dict = {}
    while time.monotonic() < deadline:
        state = _health_source(client)
        if state["state"] not in ("unknown", "verifying"):
            return state
        time.sleep(0.1)
    raise AssertionError(f"the source status never settled: {state}")


# ---- the health check ---------------------------------------------------------------------------


def test_health_says_what_this_process_verified_of_the_source_tree(tmp_path: Path):
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    client = service(tmp_path, descriptor, upstream_dir=tree, upstream_manifest=manifest, upstream_tool=tool)
    try:
        # A health check never waits for the answer; it says the answer is being computed.
        first = _health_source(client)
        assert first["commit"] == descriptor["source"]["commit"] and first["root_tree"]
        assert first["state"] in ("verifying", "verified")
        settled = _settled(client)
        assert settled["state"] == "verified" and settled["problems"] == []

        # A health check comes every few seconds, so it goes by the tree as last seen: the
        # verdict is looked at again only so often. A listing looks at the tree itself.
        (tree / "hello.py").write_bytes(b"print('not the tree')\n")
        assert _health_source(client)["state"] == "verified"
        assert "changed: hello.py" in " ".join(verified_entries(client)["mini"]["blockers"])
        original = entries_module.RECHECK_SEC
        entries_module.RECHECK_SEC = 0.2
        try:
            deadline = time.monotonic() + 30.0
            while time.monotonic() < deadline and _health_source(client)["state"] != "mismatch":
                time.sleep(0.1)
            after = _settled(client)
        finally:
            entries_module.RECHECK_SEC = original
        assert after["state"] == "mismatch" and "changed: hello.py" in " ".join(after["problems"])
    finally:
        client.__exit__(None, None, None)


def test_health_names_what_is_missing_of_the_source_tree(tmp_path: Path):
    # No official tree is configured on this machine at all.
    bare = service(tmp_path / "bare", ECHO)
    try:
        assert _health_source(bare) == {
            "commit": "",
            "root_tree": "",
            "state": "missing",
            "problems": ["the official source tree is not installed on this machine"],
        }
    finally:
        bare.__exit__(None, None, None)

    # A tree without the tool that verifies it is named with the tool that is not there. The
    # tool of this repository is not the test's to remove: the service is given a copy of it.
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    copied = tmp_path / "upstream" / "era_upstream.py"
    shutil.copy2(tool, copied)
    client = service(tmp_path, descriptor, upstream_dir=tree, upstream_manifest=manifest, upstream_tool=copied)
    try:
        verified_entries(client)
        copied.unlink()
        after = _settled(client)
        assert after["state"] == "missing" and after["commit"] == descriptor["source"]["commit"]
        assert after["problems"] == [f"the verification tool of the source tree is missing: {copied}"]
        # The entry says the same, and cannot start.
        assert verified_entries(client)["mini"]["blockers"] == after["problems"]
    finally:
        client.__exit__(None, None, None)


# ---- the command the install script asks ---------------------------------------------------------


def _entries(monkeypatch, capsys, folder: Path, tree: Path, manifest: Path, *options: str) -> tuple[int, str]:
    _env(monkeypatch, folder, tree, manifest)
    code = cli_impl.entries_command(Namespace(runs_dir=folder / "runs", wait="--wait" in options))
    return code, capsys.readouterr().out


def _machine(tmp_path: Path) -> tuple[Path, Path, Path, Path]:
    """A server as the install script leaves it: the entries in their folder, the tree beside.
    Returns (folder, tree, manifest, tool)."""
    descriptor, tree, manifest, tool = mini_upstream(tmp_path)
    folder = tmp_path / "machine"
    (folder / "entries").mkdir(parents=True)
    (folder / "entries" / "mini.json").write_text(json.dumps(descriptor), encoding="utf-8")
    return folder, tree, manifest, tool


def test_era_entries_wait_says_by_its_exit_code_that_original_entries_can_run_here(tmp_path: Path, monkeypatch, capsys):
    folder, tree, manifest, tool = _machine(tmp_path)

    # Without --wait a listing does not wait for the verification of the tree.
    code, out = _entries(monkeypatch, capsys, folder, tree, manifest)
    assert code == 0 and "mini" in out and "being verified" in out

    code, out = _entries(monkeypatch, capsys, folder, tree, manifest, "--wait")
    assert code == 0, out
    assert "ready" in out and "is the pinned tree" in out and "changed" not in out

    # A byte of the installed tree that is not the pinned one's: said so, and the exit code is 1.
    original = read_bytes(tree / "hello.py")
    (tree / "hello.py").write_bytes(original.replace(b"hello", b"HELLO"))
    code, out = _entries(monkeypatch, capsys, folder, tree, manifest, "--wait")
    assert code == 1, out
    assert "not ready" in out and "changed: hello.py" in out and "is NOT the pinned tree" in out

    # A tree that is not there at all is said so too.
    (tree / "hello.py").write_bytes(original)
    tree.rename(tmp_path / "gone")
    code, out = _entries(monkeypatch, capsys, folder, tree, manifest, "--wait")
    assert code == 1 and "is not installed" in out


def test_era_entries_wait_does_not_fail_an_entry_that_only_lacks_its_own_things(tmp_path: Path, monkeypatch, capsys):
    """A library an entry needs and this machine has not: why the entry is not ready is for its
    owner to read, not a broken install."""
    folder, tree, manifest, tool = _machine(tmp_path)
    needing = {
        **ECHO,
        "entry_id": "needing",
        "title": "Needing (test entry)",
        "dependencies": [{"kind": "python_module", "name": "no_such_module_for_era"}],
    }
    install(folder, needing)
    code, out = _entries(monkeypatch, capsys, folder, tree, manifest, "--wait")
    assert code == 0, out
    assert "needing" in out and "not ready" in out and "no_such_module_for_era" in out


def test_a_descriptor_that_does_not_load_fails_era_entries_wait(tmp_path: Path, monkeypatch, capsys):
    folder, tree, manifest, tool = _machine(tmp_path)
    (folder / "entries" / "broken.json").write_text("{not json", encoding="utf-8")
    code, out = _entries(monkeypatch, capsys, folder, tree, manifest, "--wait")
    assert code == 1 and "not loaded" in out and "broken.json" in out

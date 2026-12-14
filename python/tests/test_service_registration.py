"""Registering a project from the dashboard, through the HTTP service.

A preview reads the project's files and says what the entry would be on this machine; a save
writes one descriptor into the folder of the machine's own descriptors and nothing else; the
machine lists the entry again; a changed file is seen for what it is and its version can be
recorded again. Nothing of the project is run on the way.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from era_runner.protocol.entry_spec import EntryDescriptor
from era_runner.service.app import create_app
from era_runner.service.entries import source_version
from era_runner.service.runs import ManagerConfig
from upstream_helpers import ECHO, install, service

# A project that leaves a trace in its folder only if somebody runs it.
PROJECT = """import json
import sys
from pathlib import Path

Path("ran.txt").write_text("ran", encoding="utf-8")
out = Path(sys.argv[sys.argv.index("--out") + 1])
out.mkdir(parents=True, exist_ok=True)
(out / "report.json").write_text(json.dumps({"score": 0.5}), encoding="utf-8")
"""
DIGEST = hashlib.sha256(PROJECT.encode("utf-8")).hexdigest()


def project(folder: Path) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    # Written with its own line endings, so its digest is the same on every machine.
    (folder / "search.py").write_text(PROJECT, encoding="utf-8", newline="\n")
    return folder


def draft(root: Path, **changes) -> dict:
    return {
        "schema_version": 1,
        "entry_id": "my-search",
        "title": "我的搜索",
        "summary": "给回它收到的东西。",
        "source": {"kind": "project", "label": "my project"},
        "root": str(root),
        "launch": {"command": ["${python}", "search.py"], "cwd": "."},
        "inputs": [
            {"id": "prompt", "type": "text", "flag": "--prompt", "required": True, "label": "提示词"},
            {"id": "nodes", "type": "int", "flag": "--nodes", "default": 10},
        ],
        "prompt": {"channel": "argv", "input": "prompt"},
        "outputs": {"root": "run://results"},
        "success": {"exit_code": 0, "files": ["report.json"]},
        **changes,
    }


def body(descriptor: dict, files: tuple[str, ...] = ("search.py",), **extra) -> dict:
    return {"descriptor": descriptor, "files": list(files), **extra}


def listing(client: TestClient) -> dict[str, dict]:
    return {entry["entry_id"]: entry for entry in client.get("/era/api/entries").json()}


def assert_nothing_ran(client: TestClient, folder: Path) -> None:
    assert not (folder / "ran.txt").exists()
    assert client.get("/era/api/runs").json() == []


# ---- what the service says of itself ------------------------------------------------------------


def test_health_says_it_registers_entries(tmp_path: Path):
    client = service(tmp_path)
    try:
        assert client.get("/era/api/health").json()["capabilities"][:2] == ["entries", "entry-registration"]
    finally:
        client.__exit__(None, None, None)


# ---- preview -------------------------------------------------------------------------------------


def test_a_preview_reads_the_project_and_writes_nothing(tmp_path: Path):
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        answer = client.post("/era/api/entries/preview", json=body(draft(folder))).json()
        assert answer["problems"] == [] and answer["existing"] is None
        assert answer["file"] == str(tmp_path / "entries" / "my-search.json")
        assert not Path(answer["file"]).exists()
        assert answer["descriptor"]["source"]["files"] == {"search.py": DIGEST}
        assert answer["fingerprints"] == [
            {"path": "search.py", "sha256": DIGEST, "size_bytes": len(PROJECT.encode("utf-8"))}
        ]
        assert answer["version"] == source_version(EntryDescriptor.model_validate(answer["descriptor"]))
        assert len(answer["version"]) == 12
        summary = answer["summary"]
        assert summary["entry_id"] == "my-search" and summary["origin"] == "user"
        assert summary["ready"] and summary["launchable"] and summary["blockers"] == []
        # The entry, its working folder and what the user may fill in: as they are on this machine.
        assert summary["launch"]["command"][:2] == [os.sys.executable, "search.py"]
        assert summary["launch"]["cwd"] == "." and summary["root"] == str(folder)
        assert [(item["id"], item["required"]) for item in summary["inputs"]] == [("prompt", True), ("nodes", False)]
        assert summary["outputs"]["root"] == "run://results"
        # Read, not run, not written: the listing and the project are as they were.
        assert listing(client) == {}
        assert sorted(path.name for path in folder.iterdir()) == ["search.py"]
        assert sorted(path.name for path in (tmp_path / "entries").iterdir()) == []
        assert_nothing_ran(client, folder)
    finally:
        client.__exit__(None, None, None)


def test_what_the_descriptor_gets_wrong_is_said_field_by_field(tmp_path: Path):
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        cases = [
            (draft(folder, entry_id="My Search"), "entry_id"),
            (draft(folder, inputs=[{"id": "prompt", "type": "choice", "flag": "--prompt"}]), "inputs.0"),
            (draft(folder, prompt={"channel": "argv", "input": "nowhere"}), "prompt.input"),
            (draft(folder, launch={"command": ["${python}", "search.py"], "cwd": "${run_id}"}), "launch.cwd"),
            (draft(folder, outputs={"root": "results"}), "outputs.root"),
            (draft(folder, success={"exit_code": 0, "files": ["../report.json"]}), "success.files"),
        ]
        for broken, field in cases:
            answer = client.post("/era/api/entries/preview", json=body(broken)).json()
            assert [problem["field"] for problem in answer["problems"]] == [field], (field, answer)
            assert answer["problems"][0]["message"] and answer["descriptor"] is None and answer["summary"] is None
            # What cannot be saved is not saved, and it says the same thing when it is tried.
            refused = client.post("/era/api/entries/registration", json=body(broken)).json()
            assert refused["problems"] == answer["problems"]
        assert listing(client) == {}
    finally:
        client.__exit__(None, None, None)


def test_a_file_that_is_not_there_is_a_problem_in_its_place(tmp_path: Path):
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        asked = body(draft(folder), ("search.py", "gone.py"))
        answer = client.post("/era/api/entries/preview", json=asked).json()
        assert [problem["field"] for problem in answer["problems"]] == ["files"]
        assert "there is no file gone.py" in answer["problems"][0]["message"]
        assert answer["descriptor"] is None
        assert client.post("/era/api/entries/registration", json=asked).json()["problems"] == answer["problems"]
        assert not (tmp_path / "entries" / "my-search.json").exists()
    finally:
        client.__exit__(None, None, None)


def test_a_registered_entry_may_still_lack_what_it_needs_to_start(tmp_path: Path):
    """Registering and starting are two things: what the entry lacks to start is said, not held
    against the registration."""
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        asked = draft(
            folder,
            credential={"kind": "env", "name": "ERA_TEST_REGISTRATION_KEY", "label": "模型密钥"},
            dependencies=[{"kind": "env", "name": "ERA_TEST_REGISTRATION_KEY", "label": "模型密钥"}],
        )
        answer = client.post("/era/api/entries/registration", json=body(asked)).json()
        assert answer["problems"] == []
        assert answer["summary"]["launchable"] is True and answer["summary"]["ready"] is False
        assert answer["summary"]["blockers"] == ["the credential is missing: 模型密钥 (ERA_TEST_REGISTRATION_KEY)"]
        assert listing(client)["my-search"]["ready"] is False
    finally:
        client.__exit__(None, None, None)


# ---- saving --------------------------------------------------------------------------------------


def test_a_save_writes_one_descriptor_and_the_machine_lists_the_entry_again(tmp_path: Path):
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        saved = client.post("/era/api/entries/registration", json=body(draft(folder))).json()
        assert saved["problems"] == [] and saved["existing"] is None
        written = Path(saved["file"])
        assert written == tmp_path / "entries" / "my-search.json" and written.is_file()
        # The file holds exactly what the answer said, and loads as a descriptor.
        assert json.loads(written.read_text(encoding="utf-8")) == saved["descriptor"]
        assert EntryDescriptor.model_validate_json(written.read_text(encoding="utf-8")).entry_id == "my-search"
        # No half of a document is left beside it.
        assert [path.name for path in written.parent.iterdir()] == ["my-search.json"]
        entry = listing(client)["my-search"]
        assert entry["origin"] == "user" and entry["ready"] and entry["file"] == str(written)
        assert entry["source"]["kind"] == "project" and entry["source"]["version"] == saved["version"]
        assert sorted(path.name for path in folder.iterdir()) == ["search.py"]
        assert_nothing_ran(client, folder)
    finally:
        client.__exit__(None, None, None)


def test_an_entry_that_is_registered_already_is_written_over_only_when_asked(tmp_path: Path):
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        first = client.post("/era/api/entries/registration", json=body(draft(folder))).json()
        # The preview says what is there, so the form can ask before anything is written over.
        seen = client.post("/era/api/entries/preview", json=body(draft(folder, title="改名后"))).json()
        assert seen["problems"] == []
        assert seen["existing"] == {"origin": "user", "file": first["file"], "title": "我的搜索"}
        assert seen["file"] == first["file"]
        refused = client.post("/era/api/entries/registration", json=body(draft(folder, title="改名后")))
        assert refused.status_code == 409 and refused.json()["code"] == "conflict"
        assert "my-search.json" in refused.json()["message"]
        assert listing(client)["my-search"]["title"] == "我的搜索"
        # Asked for: the same file, whole, with what changed.
        replaced = client.post(
            "/era/api/entries/registration", json=body(draft(folder, title="改名后"), replace=True)
        ).json()
        assert replaced["problems"] == [] and replaced["existing"] is None
        assert replaced["file"] == first["file"] and replaced["version"] == first["version"]
        assert [entry["title"] for entry in listing(client).values()] == ["改名后"]
        assert_nothing_ran(client, folder)
    finally:
        client.__exit__(None, None, None)


def test_a_built_in_entry_is_replaced_in_the_listing_only_when_asked(tmp_path: Path):
    folder = project(tmp_path / "project")
    builtin = install(tmp_path, ECHO, folder_name="builtin")
    client = service(tmp_path, builtin_dir=builtin)
    try:
        asked = body(draft(folder, entry_id="echo", title="自己的 echo"))
        seen = client.post("/era/api/entries/preview", json=asked).json()
        assert seen["problems"] == []
        assert seen["existing"]["origin"] == "builtin" and seen["existing"]["title"] == "Echo (test entry)"
        assert seen["file"] == str(tmp_path / "entries" / "echo.json")  # the built-in file is never written
        refused = client.post("/era/api/entries/registration", json=asked)
        assert refused.status_code == 409 and refused.json()["code"] == "conflict"
        assert listing(client)["echo"]["origin"] == "builtin"
        replaced = client.post(
            "/era/api/entries/registration",
            json=body(draft(folder, entry_id="echo", title="自己的 echo"), replace=True),
        )
        assert replaced.status_code == 200 and replaced.json()["problems"] == []
        entry = listing(client)["echo"]
        assert entry["origin"] == "user" and entry["title"] == "自己的 echo" and entry["ready"]
        assert (builtin / "echo.json").is_file() and not (builtin / "echo.json").samefile(replaced.json()["file"])
    finally:
        client.__exit__(None, None, None)


def test_a_project_inside_the_official_tree_is_refused_and_nothing_is_written(tmp_path: Path):
    tree = tmp_path / "upstream" / "era"
    inside = project(tree / "implementation")
    client = service(tmp_path, upstream_dir=tree)
    try:
        for root in (tree, inside, inside / ".."):
            answer = client.post("/era/api/entries/registration", json=body(draft(root))).json()
            assert [problem["field"] for problem in answer["problems"]] == ["root"], answer
            assert "read-only" in answer["problems"][0]["message"]
        assert not (tmp_path / "entries" / "my-search.json").exists()
        assert sorted(path.name for path in (tmp_path / "entries").iterdir()) == []
        assert sorted(path.name for path in inside.iterdir()) == ["search.py"]
    finally:
        client.__exit__(None, None, None)


def test_the_project_folder_may_not_lie_in_the_built_in_entries_either(tmp_path: Path):
    builtin = install(tmp_path, ECHO, folder_name="builtin")
    folder = project(builtin / "sub")
    client = service(tmp_path, builtin_dir=builtin)
    try:
        answer = client.post("/era/api/entries/registration", json=body(draft(folder))).json()
        assert [problem["field"] for problem in answer["problems"]] == ["root"]
    finally:
        client.__exit__(None, None, None)


def test_without_a_folder_for_its_own_entries_nothing_can_be_registered(tmp_path: Path):
    folder = project(tmp_path / "project")
    config = ManagerConfig(tasks_dir=tmp_path / "tasks", runs_dir=tmp_path / "runs", user_entries_dir=None)
    with TestClient(create_app(config=config, token="")) as client:
        answer = client.post("/era/api/entries/registration", json=body(draft(folder))).json()
        assert [problem["field"] for problem in answer["problems"]] == ["service"]
        assert "--user-entries-dir" in answer["problems"][0]["message"]
        assert sorted(path.name for path in folder.iterdir()) == ["search.py"]


# ---- recording the version again -----------------------------------------------------------------


def test_a_changed_file_is_seen_and_its_version_recorded_again(tmp_path: Path):
    folder = project(tmp_path / "project")
    client = service(tmp_path)
    try:
        saved = client.post("/era/api/entries/registration", json=body(draft(folder))).json()
        assert listing(client)["my-search"]["ready"]
        (folder / "search.py").write_text(PROJECT + "# a change\n", encoding="utf-8")
        changed = listing(client)["my-search"]
        assert changed["blockers"] == ["not the registered version of the entry's files: search.py"]
        assert changed["source"]["version"] == saved["version"]  # what was registered, not what lies there
        # The files themselves are said too, apart from the sentence: the dashboard offers to
        # record the version again from that, not from reading English.
        assert changed["source"]["changed"] == ["search.py"]

        again = client.post("/era/api/entries/my-search/refresh")
        assert again.status_code == 200, again.text
        again = again.json()
        assert again["problems"] == [] and again["file"] == saved["file"] and again["version"] != saved["version"]
        assert again["fingerprints"][0]["sha256"] != DIGEST
        entry = listing(client)["my-search"]
        assert entry["ready"] and entry["blockers"] == [] and entry["source"]["version"] == again["version"]
        assert entry["source"]["changed"] == []
        assert json.loads(Path(saved["file"]).read_text(encoding="utf-8")) == again["descriptor"]
        assert_nothing_ran(client, folder)

        # A file that is gone is not recorded as anything: the registration stays as it was.
        (folder / "search.py").unlink()
        refused = client.post("/era/api/entries/my-search/refresh").json()
        assert [problem["field"] for problem in refused["problems"]] == ["files"]
        assert json.loads(Path(saved["file"]).read_text(encoding="utf-8")) == again["descriptor"]
        assert listing(client)["my-search"]["source"]["changed"] == ["search.py"]
    finally:
        client.__exit__(None, None, None)


def test_only_the_machines_own_entries_are_registered_again(tmp_path: Path):
    builtin = install(tmp_path, ECHO, folder_name="builtin")
    client = service(tmp_path, builtin_dir=builtin)
    try:
        unknown = client.post("/era/api/entries/nowhere/refresh")
        assert unknown.status_code == 404 and unknown.json()["code"] == "not-found"
        builtin_entry = client.post("/era/api/entries/echo/refresh")
        assert builtin_entry.status_code == 409 and builtin_entry.json()["code"] == "conflict"
        assert listing(client)["echo"]["origin"] == "builtin"
    finally:
        client.__exit__(None, None, None)


# ---- the files that did not load -----------------------------------------------------------------


def test_the_files_that_did_not_load_are_named_with_their_field_and_reason(tmp_path: Path):
    client = service(tmp_path, ECHO)
    own = tmp_path / "entries"
    broken = own / "broken.json"
    broken.write_text(
        json.dumps(
            draft(tmp_path, entry_id="broken", prompt={"channel": "none"}, inputs=[{"id": "x", "type": "choice"}])
        ),
        encoding="utf-8",
    )
    try:
        assert client.get("/era/api/entries/problems").json() == {
            "problems": [{"file": str(broken), "field": "inputs.0", "message": "a choice lists its values"}]
        }
        not_json = own / "not-json.json"
        not_json.write_text("{not json", encoding="utf-8")
        problems = client.get("/era/api/entries/problems").json()["problems"]
        assert [(problem["file"], problem["field"]) for problem in problems] == [
            (str(broken), "inputs.0"),
            (str(not_json), "json"),
        ]
        assert problems[1]["message"].startswith("not valid JSON")
        assert [entry["entry_id"] for entry in client.get("/era/api/entries").json()] == ["echo"]
        broken.write_text(json.dumps(draft(tmp_path, entry_id="broken")), encoding="utf-8")
        assert [problem["file"] for problem in client.get("/era/api/entries/problems").json()["problems"]] == [
            str(not_json)
        ]
        not_json.unlink()
        assert client.get("/era/api/entries/problems").json() == {"problems": []}
    finally:
        client.__exit__(None, None, None)


# ---- the request itself --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "files",
    [
        ["/etc/passwd"],
        ["../x.py"],
        ["src\\x.py"],
        ["C:/x.py"],
        ["src//x.py"],
        ["./x.py"],
        ["src/../x.py"],
        ["a.py", "a.py"],
        [""],
        ["x" * 501],
        [f"f{index}.py" for index in range(401)],
    ],
)
def test_the_request_names_files_of_the_project_only(tmp_path: Path, files: list[str]):
    client = service(tmp_path)
    try:
        answer = client.post("/era/api/entries/preview", json=body(draft(tmp_path), tuple(files)))
        assert answer.status_code == 400, answer.text
        assert answer.json()["code"] == "bad-request" and "files" in answer.json()["message"]
    finally:
        client.__exit__(None, None, None)


@pytest.mark.parametrize(
    "changes",
    [{"descriptor": []}, {"descriptor": "x"}, {"descriptor": None}, {"replace": "yes"}, {"extra": True}, {}],
)
def test_what_the_request_may_hold(tmp_path: Path, changes: dict):
    client = service(tmp_path)
    try:
        asked = {**body(draft(tmp_path), ()), **changes}
        answer = client.post("/era/api/entries/preview", json=asked)
        if changes:
            assert answer.status_code == 400, answer.text
        else:
            # A whole request, with nothing said twice, is what the service takes.
            assert answer.status_code == 200 and answer.json()["problems"] == []
    finally:
        client.__exit__(None, None, None)


def test_an_entry_id_may_not_be_used_to_write_outside_the_folder(tmp_path: Path):
    client = service(tmp_path)
    try:
        answer = client.post("/era/api/entries/preview", json=body(draft(tmp_path, entry_id="../elsewhere")))
        assert answer.status_code == 200
        assert [problem["field"] for problem in answer.json()["problems"]] == ["entry_id"]
    finally:
        client.__exit__(None, None, None)

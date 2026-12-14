"""The contract both halves share, tested against the same two files.

``docs/contracts/entry-launch.samples.json`` holds start requests with the verdict each must
get. ``docs/contracts/entry-responses.json`` holds what the service answers, captured from a
real service. The TypeScript side (``plugin/test/entries.test.ts``) reads the same files: the
same requests must get the same verdict there, and the same responses must parse.

The response file is rewritten when a test run sets ``ERA_UPDATE_CONTRACTS=1`` (only after the
protocol changed on purpose). Otherwise every live answer must have exactly the shape — the
same keys, the same JSON types — as the stored one, and the stored file must still validate.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import socket
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter

from era_runner.protocol import api_models as api
from era_runner.vendor.era import ERA_UPSTREAM_COMMIT as PINNED
from test_service_entries import mini_upstream
from upstream_helpers import RESULT, SLEEP, install, service, settle, start, verified_entries, wait

CONTRACT = Path(__file__).resolve().parents[2] / "docs" / "contracts"
REQUESTS = CONTRACT / "entry-launch.samples.json"
REGISTRATION = CONTRACT / "entry-registration.samples.json"
RESPONSES = CONTRACT / "entry-responses.json"
SAMPLE_KEY = "ERA_CONTRACT_SAMPLE_KEY"
UPDATE = os.environ.get("ERA_UPDATE_CONTRACTS") == "1"

# What each stored response must validate as.
MODELS: dict[str, Any] = {
    "health": api.HealthResponse,
    "entries": list[api.EntrySummary],
    "start.queued": api.RunSummary,
    "start.repeated": api.RunSummary,
    "start.not-ready": api.ErrorResponse,
    "start.manual": api.ErrorResponse,
    "start.unknown": api.ErrorResponse,
    "start.undeclared": api.ErrorResponse,
    "stop.queued": api.StopRunResponse,
    "runs.list": list[api.RunSummary],
    "runs.page": api.RunPage,
    "runs.page.search": api.RunPage,
    "runs.upstream": api.UpstreamRunDetail,
    "runs.upstream.official": api.UpstreamRunDetail,
    "files.get": api.FileContent,
    "run.legacy": api.RunSummary,
    "registration.problems": api.EntryProblems,
    "registration.preview": api.EntryRegistrationView,
    "registration.saved": api.EntryRegistrationView,
    "registration.exists": api.ErrorResponse,
    "registration.invalid": api.EntryRegistrationView,
    "registration.refreshed": api.EntryRegistrationView,
}

DESCRIPTION = (
    "What the era-runner service answers to the original-entry methods, captured from a real "
    "service by python/tests/test_contract.py (machine paths, run ids and times replaced). "
    "Validated by the Python models (era_runner.protocol.api_models) and by the TypeScript "
    "schemas of plugin/src/wire.ts. `run.legacy` is written by hand: a plugin run as an older "
    "service stored it, with no `source` field."
)

# A draft as the registration form sends one: a project with one small file, started by the
# service's own interpreter, taking one text and telling nothing else.
REGISTERED: dict = {
    "schema_version": 1,
    "entry_id": "contract-registered",
    "title": "Contract sample: registered here",
    "summary": "Written by the registration form.",
    "source": {"kind": "project", "label": "test fixture"},
    "root": "<project>",
    "launch": {"command": ["${python}", "hello.py"], "cwd": "."},
    "inputs": [{"id": "ask", "flag": "--ask", "type": "text", "required": True, "label": "问题"}],
    "prompt": {"channel": "argv", "input": "ask"},
    "dependencies": [{"kind": "python_module", "label": "json", "name": "json"}],
    "outputs": {"root": "run://results"},
    "success": {"exit_code": 0, "files": []},
}

# A run of the plugin's own search, as an older service stored and answered it: no ``source``,
# no ``entry_id``, and rounds and candidates that are known. It is read as a plugin run.
LEGACY_RUN: dict[str, Any] = {
    "run_id": "tiny_wizard-7f3a9c",
    "task_id": "wizard_demo",
    "label": "baseline check",
    "state": "completed",
    "created_at": "2026-11-20T08:00:00+00:00",
    "updated_at": "2026-11-20T08:00:41+00:00",
    "iterations": {"completed": 1, "total": 1},
    "candidates": {"completed": 1, "failed": 0, "running": 0},
    "best": {"candidate_id": "C00", "iteration": 0, "value": 0.7339448894714725, "guards_passed": True},
    "current": None,
    "baseline_value": 0.7339448894714725,
    "highest": None,
    "generator": "scripted",
    "error": None,
}

READY: dict = {
    **RESULT,
    "entry_id": "contract-ready",
    "title": "Contract sample: ready",
    "summary": "Every kind of result a run can have.",
    "dependencies": [
        {"kind": "platform", "label": "platform", "platforms": ["linux", "darwin", "windows"]},
        {"kind": "python_module", "label": "json", "name": "json"},
        {"kind": "file", "label": "the program", "path": "${root}/result_entry.py"},
    ],
}

BLOCKED: dict = {
    **RESULT,
    "entry_id": "contract-blocked",
    "title": "Contract sample: not ready",
    "summary": "Declares what it needs and does not have it here.",
    "credential": {"kind": "env", "name": SAMPLE_KEY, "label": "model key"},
    "dependencies": [
        {"kind": "env", "label": "model key", "name": SAMPLE_KEY},
        {"kind": "python_module", "label": "no such module", "name": "era_contract_no_such_module"},
        {"kind": "missing", "label": "sandbox", "message": "the sandbox program is not installed"},
    ],
}

MANUAL: dict = {
    "schema_version": 1,
    "entry_id": "contract-manual",
    "title": "Contract sample: by hand",
    "summary": "Registered, but started outside the service.",
    "source": {"kind": "project", "label": "test fixture", "files": dict(RESULT["source"]["files"])},
    "root": "${entries_dir}",
    "launch": None,
    "prompt": {"channel": "none"},
    "manual": "Open the notebook and run its cells in order.",
}


# ---- requests ------------------------------------------------------------------------------------


def _cases() -> list[dict]:
    return json.loads(REQUESTS.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", _cases(), ids=lambda case: case["id"])
def test_every_request_sample_gets_its_verdict(case: dict) -> None:
    try:
        parsed = api.StartEntryRequest.model_validate(case["request"])
    except ValueError as error:
        assert case["expect"] == "reject", f"accepted: {case['name']}"
        if case.get("field"):
            assert case["field"] in str(error), (case["name"], str(error))
        return
    assert case["expect"] == "accept", f"rejected: {case['name']}"
    # Nothing is trimmed, rewritten or re-encoded on the way in.
    for key, digest in case.get("utf8_sha256", {}).items():
        value = parsed.inputs[key]
        assert isinstance(value, str)
        assert hashlib.sha256(value.encode("utf-8")).hexdigest() == digest, key
    for key, value in (case["request"].get("inputs") or {}).items():
        assert parsed.inputs[key] == value, key


def test_the_request_samples_cover_both_verdicts_and_every_refused_knob() -> None:
    cases = _cases()
    assert any(case["expect"] == "accept" for case in cases)
    refused = {case.get("field") for case in cases if case["expect"] == "reject"}
    assert {"model", "iterations", "env", "guards", "task_id"} <= refused


# ---- responses -----------------------------------------------------------------------------------


def _capture(tmp_path: Path) -> tuple[dict[str, dict], dict[str, str]]:
    """The answers of a real service, in the order a session would see them, and the names of
    its own folders and runs (to replace them in what is stored)."""
    official, tree, manifest, tool = mini_upstream(tmp_path)
    client = service(
        tmp_path,
        READY,
        BLOCKED,
        MANUAL,
        SLEEP,
        builtin_dir=install(tmp_path, official, folder_name="builtin"),
        upstream_dir=tree,
        upstream_manifest=manifest,
        upstream_tool=tool,
    )
    captured: dict[str, dict] = {}

    def keep(name: str, response) -> dict:
        captured[name] = {"status": response.status_code, "body": response.json()}
        return captured[name]["body"]

    try:
        keep("health", client.get("/era/api/health"))
        verified_entries(client)  # the listing does not wait for the tree's verification; the sample shows the answer
        keep("entries", client.get("/era/api/entries"))
        sleeper = start(client, "sleep")
        state_file = tmp_path / "runs" / sleeper["run_id"] / "state.json"
        wait(client, sleeper["run_id"], lambda run: state_file.is_file() or run["state"] != "running")

        body = {"inputs": {"best": 0.5}, "label": "contract sample", "request_id": "contract-sample-0001"}
        queued = keep("start.queued", client.post("/era/api/entries/contract-ready/start", json=body))
        assert queued["state"] == "queued", queued
        again = keep("start.repeated", client.post("/era/api/entries/contract-ready/start", json=body))
        assert again["run_id"] == queued["run_id"]
        blocked = keep("start.not-ready", client.post("/era/api/entries/contract-blocked/start", json={"inputs": {}}))
        assert SAMPLE_KEY in blocked["message"], blocked
        assert "era_contract_no_such_module" in blocked["message"], blocked
        manual = keep("start.manual", client.post("/era/api/entries/contract-manual/start", json={"inputs": {}}))
        assert "Open the notebook" in manual["message"]
        keep("start.unknown", client.post("/era/api/entries/no-such-entry/start", json={"inputs": {}}))
        keep("start.undeclared", client.post("/era/api/entries/contract-ready/start", json={"inputs": {"model": "x"}}))
        given_up = keep("stop.queued", client.post(f"/era/api/runs/{queued['run_id']}/stop"))
        assert given_up["accepted"] is True
        client.post(f"/era/api/runs/{sleeper['run_id']}/stop")
        assert settle(client, sleeper["run_id"])["state"] == "stopped"  # how it ended is part of runs.list

        done = settle(client, start(client, "contract-ready", {"best": 0.8})["run_id"])
        assert done["state"] == "completed", done
        keep("runs.upstream", client.get(f"/era/api/runs/{done['run_id']}/upstream"))
        official_run = settle(client, start(client, "mini")["run_id"], timeout=120)
        assert official_run["state"] == "completed", official_run
        keep("runs.upstream.official", client.get(f"/era/api/runs/{official_run['run_id']}/upstream"))
        keep("runs.list", client.get("/era/api/runs"))
        keep(
            "files.get",
            client.get(f"/era/api/runs/{official_run['run_id']}/files", params={"path": "upstream.json"}),
        )
        # The history a page at a time: two runs, then the cursor of the page after them; and a
        # search made by the machine.
        keep("runs.page", client.get("/era/api/runs/page", params={"limit": 2}))
        keep("runs.page.search", client.get("/era/api/runs/page", params={"query": "contract sample"}))
        # A project registered from the dashboard: read first, then written, then asked for once
        # more under an id that is taken (test_service_registration.py has the rules themselves).
        project = tmp_path / "project"
        project.mkdir()
        (project / "hello.py").write_text('print("hello")\n', encoding="utf-8", newline="\n")
        draft = {**REGISTERED, "root": str(project)}
        asked = {"descriptor": draft, "files": ["hello.py"]}
        keep("registration.preview", client.post("/era/api/entries/preview", json=asked))
        keep("registration.saved", client.post("/era/api/entries/registration", json=asked))
        keep("registration.exists", client.post("/era/api/entries/registration", json=asked))
        keep(
            "registration.invalid",
            client.post(
                "/era/api/entries/preview", json={"descriptor": {**draft, "entry_id": "Not An Id"}, "files": []}
            ),
        )
        keep("registration.refreshed", client.post("/era/api/entries/contract-registered/refresh"))
        (tmp_path / "entries" / "broken.json").write_text(
            json.dumps(
                {
                    "schema_version": 1,
                    "entry_id": "broken",
                    "source": {"kind": "project"},
                    "root": str(project),
                    "prompt": {"channel": "none"},
                    "inputs": [{"id": "x", "type": "choice"}],
                }
            ),
            encoding="utf-8",
        )
        keep("registration.problems", client.get("/era/api/entries/problems"))
    finally:
        client.__exit__(None, None, None)
    return captured, _names(client)


def _names(client: TestClient) -> dict[str, str]:
    """The machine's own folders, interpreter and run ids, to be replaced in what is stored."""
    runs_dir: Path = client.app.state.manager.config.runs_dir
    repo = Path(__file__).resolve().parents[2]
    python = Path(sys.executable)
    names: dict[str, str] = {}
    for path, placeholder in ((runs_dir, "<runs>"), (runs_dir.parent, "<tmp>"), (repo, "<repo>"), (python, "<python>")):
        names[str(path)] = placeholder
        names[path.as_posix()] = placeholder
    for index, path in enumerate(sorted(runs_dir.iterdir())):
        if path.is_dir():
            for form in (str(path), path.as_posix(), path.name):
                names[form] = f"<run {index}>"
    return names


def _canon(item: Any) -> str:
    """The shape of one list item, as text."""
    return json.dumps(_shape(item), sort_keys=True)


def _shape(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _shape(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_shape(item) for item in value]
    return type(value).__name__


def _readable(value: Any, names: dict[str, str]) -> Any:
    """The same answer with the machine's own paths, run ids and times replaced by placeholders,
    so the stored file reads the same wherever it was captured. So are its process numbers,
    their creation times and the service's build: they belong to the moment of capture."""
    if isinstance(value, dict):
        clean = {key: _readable(item, names) for key, item in value.items()}
        if "hostname" in clean:  # of /health: the machine's name and hardware are nobody's business
            clean["hostname"], clean["gpus"] = "<host>", []
            clean["version"] = "<version>"
        for key in ("pid", "ppid", "child_pid"):
            if isinstance(clean.get(key), int):
                clean[key] = 0
        if isinstance(clean.get("create_time"), float):
            clean["create_time"] = 0.0
        if clean.get("state") == "service" and re.fullmatch(r"[0-9a-f]{64}", str(clean.get("sha256"))):
            clean["sha256"] = "<digest>"  # of a folder the service names after the run
        if re.fullmatch(r"[0-9a-f]{40}", str(clean.get("commit"))) and clean["commit"] != PINNED:
            clean["commit"] = "<commit>"  # the tree the test builds itself: a new one at every capture
        if clean.get("kind") == "official" and "version" in clean:
            clean["version"] = "<version>"
        return clean
    if isinstance(value, list):
        return [_readable(item, names) for item in value]
    if isinstance(value, str):
        for name in sorted(names, key=len, reverse=True):
            value = value.replace(name, names[name])
        return re.sub(r"\d{4}-\d\d-\d\dT[\d:.]+?(\+00:00|Z)", "<time>", value)
    return value


def _comparable(name: str, body: Any) -> Any:
    """A body with what may differ between two healthy machines left out."""
    if name == "health":
        return {key: item for key, item in body.items() if key not in ("gpus", "hostname")}
    return body


def _stored() -> dict[str, dict]:
    return json.loads(RESPONSES.read_text(encoding="utf-8"))["responses"]


def _difference(live: Any, stored: Any, where: str = "") -> list[str]:
    """Where two answers differ in shape, in words (empty when they do not). A list is judged by
    what its items look like, in any order; an empty list on either side demands nothing of the
    other (a machine may simply have none of them)."""
    if isinstance(live, dict) and isinstance(stored, dict):
        found = [f"{where}: only live has {key!r}" for key in live.keys() - stored.keys()]
        found += [f"{where}: only stored has {key!r}" for key in stored.keys() - live.keys()]
        for key in live.keys() & stored.keys():
            found += _difference(live[key], stored[key], f"{where}.{key}" if where else key)
        return found
    if isinstance(live, list) and isinstance(stored, list):
        if not live or not stored:
            return []
        old = sorted(map(_canon, stored))
        return [
            f"{where}[{index}]: live item has no twin in stored"
            for index, item in enumerate(live)
            if _canon(item) not in old
        ]
    if type(live) is type(stored):
        return []
    return [f"{where}: live {type(live).__name__}, stored {type(stored).__name__}"]


def _same_shape(live: Any, stored: Any) -> bool:
    return not _difference(live, stored)


def test_the_service_answers_with_the_stored_shapes(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv(SAMPLE_KEY, raising=False)  # the blocked entry's key is absent, everywhere
    captured, names = _capture(tmp_path)
    for response in captured.values():
        response["body"] = _readable(response["body"], names)
    captured["run.legacy"] = {"status": 200, "body": LEGACY_RUN}
    if UPDATE:
        RESPONSES.write_text(
            json.dumps({"description": DESCRIPTION, "responses": captured}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )
    stored = _stored()
    assert set(captured) == set(MODELS) == set(stored), sorted(set(MODELS) ^ set(captured) ^ set(stored))
    for name, model in MODELS.items():
        # The stored file is still what the service's models answer ...
        TypeAdapter(model).validate_python(stored[name]["body"])
        # ... and the live answer still has exactly the stored shape.
        assert captured[name]["status"] == stored[name]["status"], name
        difference = _difference(_comparable(name, captured[name]["body"]), _comparable(name, stored[name]["body"]))
        assert not difference, f"{name}: {difference}"


def _strings(value: Any):
    if isinstance(value, dict):
        for item in value.values():
            yield from _strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from _strings(item)
    elif isinstance(value, str):
        yield value


def test_the_stored_file_names_no_machine_or_user() -> None:
    """The file is committed: nothing that names the machine or the account that captured it."""
    user = Path.home().name.lower()
    host = socket.gethostname().lower()
    marks = {f"-of-{user}", f"/home/{user}", f"\\users\\{user}", "appdata", "pytest-of"}
    marks |= {host} if len(host) >= 4 else set()
    for text in _strings(json.loads(RESPONSES.read_text(encoding="utf-8"))):
        lowered = text.lower()
        found = [mark for mark in marks if mark in lowered]
        assert not found, (found, text[:120])


def test_the_stored_file_validates_and_shows_what_it_claims() -> None:
    stored = _stored()
    for name, model in MODELS.items():
        TypeAdapter(model).validate_python(stored[name]["body"])
    entries = {entry["entry_id"]: entry for entry in stored["entries"]["body"]}
    assert entries["mini"]["origin"] == "builtin" and entries["mini"]["source"]["kind"] == "official"
    assert entries["mini"]["ready"] is True
    assert entries["contract-ready"]["ready"] is True and entries["contract-ready"]["origin"] == "user"
    blocked = entries["contract-blocked"]
    assert blocked["launchable"] is True and blocked["ready"] is False
    assert blocked["credential"] == {
        "kind": "env",
        "label": "model key",
        "name": SAMPLE_KEY,
        "path": "",
        "present": False,
    }
    manual = entries["contract-manual"]
    assert manual["launchable"] is False and manual["launch"] is None and manual["manual"]
    assert "entries" in stored["health"]["body"]["capabilities"]
    queued = stored["start.queued"]["body"]
    assert queued["state"] == "queued" and queued["source"] == "upstream"
    assert queued["iterations"] is None and queued["candidates"] is None
    assert stored["start.repeated"]["body"]["run_id"] == queued["run_id"]
    assert stored["start.not-ready"]["status"] == 409 and stored["start.unknown"]["status"] == 404
    assert stored["start.undeclared"]["status"] == 400
    official = stored["runs.upstream.official"]["body"]
    assert official["source_check"]["ok"] is True and official["source"]["kind"] == "official"
    assert stored["runs.upstream"]["body"]["source_check"] is None
    assert [metric["id"] for metric in stored["runs.upstream"]["body"]["metrics"]] == [
        "best_training_score",
        "by_replica",
        "first_replica",
    ]
    # The old record has no `source` field at all; it must still be a valid plugin run.
    assert "source" not in stored["run.legacy"]["body"]
    parsed = api.RunSummary.model_validate(stored["run.legacy"]["body"])
    assert parsed.source == "plugin" and parsed.iterations is not None
    # The history a page at a time: the newest two, and where the page after them begins.
    page = stored["runs.page"]["body"]
    assert [run["run_id"] for run in page["runs"]] == [run["run_id"] for run in stored["runs.list"]["body"][:2]]
    assert page["next"] == page["runs"][-1]["run_id"]
    # The search is made by the machine, over what a run is called and what its project is
    # called: every run of the entries named "Contract sample: …" that were ever started.
    found = stored["runs.page.search"]["body"]["runs"]
    assert {run["entry_id"] for run in found} == {"contract-ready"} and len(found) >= 2
    # A registration as the machine shows it: the same version before and after it was saved.
    preview = stored["registration.preview"]["body"]
    saved = stored["registration.saved"]["body"]
    assert preview["problems"] == [] and preview["existing"] is None
    assert preview["summary"]["ready"] is True and preview["file"].endswith("contract-registered.json")
    assert saved["file"].endswith("contract-registered.json") and saved["summary"]["origin"] == "user"
    assert saved["descriptor"]["source"]["files"] == {"hello.py": saved["fingerprints"][0]["sha256"]}
    assert saved["version"] == preview["version"] == stored["registration.refreshed"]["body"]["version"]
    assert len(saved["version"]) == 12 and saved["summary"]["ready"] is True
    assert stored["registration.exists"]["status"] == 409
    assert stored["registration.exists"]["body"]["code"] == "conflict"
    invalid = stored["registration.invalid"]["body"]
    assert [problem["field"] for problem in invalid["problems"]] == ["entry_id"]
    assert invalid["descriptor"] is None and invalid["summary"] is None
    broken = stored["registration.problems"]["body"]["problems"]
    assert [(problem["file"].replace("\\", "/"), problem["field"], problem["message"]) for problem in broken] == [
        ("<tmp>/entries/broken.json", "inputs.0", "a choice lists its values")
    ]


# ---- registration requests ------------------------------------------------------------------------


def _registration() -> dict:
    return json.loads(REGISTRATION.read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", _registration()["envelope"], ids=lambda case: case["id"])
def test_every_registration_envelope_gets_its_verdict(case: dict) -> None:
    try:
        api.EntryRegistrationRequest.model_validate(case["body"])
    except ValueError as error:
        assert case["expect"] == "reject", f"accepted: {case['name']}"
        first = error.errors()[0]
        said = ".".join(str(part) for part in first.get("loc", ())) + " " + str(first.get("msg", ""))
        if case.get("field"):
            assert case["field"] in said, (case["name"], said)
        return
    assert case["expect"] == "accept", f"rejected: {case['name']}"


def test_the_envelope_samples_cover_every_refusal(tmp_path: Path) -> None:
    refused = {case.get("field") for case in _registration()["envelope"] if case["expect"] == "reject"}
    assert {"files", "descriptor", "replace", "extra"} <= refused


def test_every_registration_draft_is_judged_on_its_field(tmp_path: Path) -> None:
    """What the service says of a descriptor draft: accepted whole, or refused at one named field."""
    project = tmp_path / "project"
    project.mkdir()
    (project / "search.py").write_text('print("search")\n', encoding="utf-8", newline="\n")
    client = service(tmp_path)
    try:
        for case in _registration()["draft"]:
            descriptor = {**case["descriptor"], "root": str(project)}
            answer = client.post(
                "/era/api/entries/preview", json={"descriptor": descriptor, "files": case.get("files", [])}
            )
            assert answer.status_code == 200, (case["id"], answer.text)
            problems = answer.json()["problems"]
            if case["expect"] == "reject":
                assert [problem["field"] for problem in problems] == [case["field"]], (case["id"], problems)
            else:
                assert problems == [] and answer.json()["summary"]["ready"], (case["id"], problems)
    finally:
        client.__exit__(None, None, None)

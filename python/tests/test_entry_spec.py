"""Entry descriptors and the launch plan: the rules that decide what an original entry gets."""

from __future__ import annotations

import copy
import hashlib
import json
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from era_runner.protocol import entry_spec as spec
from era_runner.protocol.entry_spec import (
    EntryDescriptor,
    EntryRequestError,
    EntrySpecError,
    artifact_paths,
    load_descriptor,
    plan_launch,
    read_metric,
    resolve_pointer,
    success_of,
)
from upstream_helpers import ECHO, RESULT, text_samples

REPO_ROOT = Path(__file__).resolve().parents[2]


def entry(data: dict) -> EntryDescriptor:
    return EntryDescriptor.model_validate(data)


def values(tmp_path: Path, run_id: str = "r1") -> dict[str, str]:
    run_dir = tmp_path / "runs" / run_id
    return {
        "root": str(tmp_path),
        "home": str(tmp_path),
        "python": sys.executable,
        "entries_dir": str(tmp_path),
        "runs_dir": str(tmp_path / "runs"),
        "run_id": run_id,
        "run_dir": str(run_dir),
        "work_dir": str(tmp_path),
    }


def plan(tmp_path: Path, data: dict, inputs: dict | None = None) -> spec.LaunchPlan:
    return plan_launch(entry(data), inputs or {}, values(tmp_path))


# ---- descriptors -------------------------------------------------------------------------------


def test_a_descriptor_says_where_the_entry_comes_from_and_how_it_starts():
    loaded = load_descriptor(REPO_ROOT / "entries" / "official-futs-test.json", "builtin")
    descriptor = loaded.descriptor
    assert loaded.id == "official-futs-test" and loaded.origin == "builtin"
    assert descriptor.source.kind == "official"
    assert descriptor.source.commit == "012c2d3957a3a6a249af2bbeeae53bbbd2182558"
    assert descriptor.launch is not None
    assert descriptor.launch.command == ["${python}", "implementation/futs_test.py"]
    assert descriptor.launch.workspace == "copy"
    assert descriptor.prompt.channel == "none"


@pytest.mark.parametrize(
    ("change", "words"),
    [
        (lambda d: d.update(model="x"), "Extra inputs"),  # a field no descriptor has
        (lambda d: d["inputs"].append({"id": "nodes", "flag": "--again", "type": "int"}), "declared twice"),
        (lambda d: d["inputs"].append({"id": "x", "flag": "--x", "type": "int", "min": 5, "max": 1}), "min"),
        (lambda d: d["inputs"].append({"id": "x", "type": "text"}), "names its flag"),
        (lambda d: d["inputs"].append({"id": "x", "flag": "--x", "type": "choice"}), "choice"),
        (lambda d: d["inputs"].append({"id": "x", "flag": "--x", "type": "text", "channel": "file"}), "target"),
        (
            lambda d: d["inputs"].append({"id": "x", "flag": "--x", "type": "file", "channel": "stdin"}),
            "path on the command line",
        ),
        (lambda d: d["prompt"].update(input="nowhere"), "not declared"),
        (lambda d: d["launch"].update(command=["${python}", "x.py", "${nope}"]), "unknown placeholder"),
        (lambda d: d["launch"].update(copy_paths=["implementation"]), "workspace"),
        (lambda d: d["metrics"].append("not a metric"), "metrics"),
        (lambda d: d.update(outputs={"root": "${run_id}"}), "must be absolute"),
        (lambda d: d.update(root="${python}"), "root must be absolute"),
        (lambda d: d.update(env={"bad name": "1"}), "environment variable name"),
        (lambda d: d.update(success={"files": ["../escape"]}), "relative"),
        (lambda d: d.update(metrics=[{"id": "m", "direction": "up", "source": {"file": "a.json"}}]), "direction"),
        (
            lambda d: d.update(metrics=[{"id": "m", "direction": "max", "source": {"file": "a.json", "pointer": "a"}}]),
            "JSON pointer",
        ),
        (lambda d: d.update(credential={"kind": "env", "name": "1BAD"}), "names its variable"),
        (
            lambda d: d.update(credential={"kind": "file", "path": "llm.json", "label": "x"}),
            "credential.path must be absolute",
        ),
    ],
)
def test_a_descriptor_that_cannot_be_followed_is_refused_with_the_reason(change, words):
    data = copy.deepcopy(ECHO)
    change(data)
    with pytest.raises(ValidationError, match=words):
        entry(data)


def test_an_official_entry_never_runs_inside_the_verified_tree():
    data = copy.deepcopy(ECHO)
    data["source"] = {
        "kind": "official",
        "commit": "012c2d3957a3a6a249af2bbeeae53bbbd2182558",
        "paths": ["echo_entry.py"],
    }
    with pytest.raises(ValidationError, match="commit it belongs to|40-digit"):
        entry({**data, "source": {**data["source"], "commit": "abc"}})
    with pytest.raises(ValidationError, match="runs in a copy"):
        entry(data)
    with pytest.raises(ValidationError, match="lists the upstream files"):
        entry(
            {
                **data,
                "source": {**data["source"], "paths": []},
                "launch": {**data["launch"], "workspace": "copy", "copy_paths": ["x"]},
            }
        )


def test_a_project_entry_carries_its_own_version():
    files = {"a.py": "0" * 64, "b/c.py": "1" * 64}
    data = copy.deepcopy(ECHO)
    data["source"] = {"kind": "project", "files": files}
    descriptor = entry(data)
    assert descriptor.source.commit == ""
    assert set(descriptor.source.files) == {"a.py", "b/c.py"}
    with pytest.raises(ValidationError, match="upstream commit"):
        entry({**data, "source": {**data["source"], "commit": "0" * 40}})
    with pytest.raises(ValidationError, match="sha256"):
        entry({**data, "source": {"kind": "project", "files": {"a.py": "not-a-digest"}}})


def test_a_registered_entry_may_have_no_launch():
    data = copy.deepcopy(ECHO)
    data.update(launch=None, kind="notebook", manual="open it in Jupyter")
    descriptor = entry(data)
    assert descriptor.launch is None
    with pytest.raises(EntryRequestError) as refused:
        plan_launch(descriptor, {}, values(Path("/tmp")))
    assert refused.value.code == "entry-not-ready" and refused.value.status == 409


def test_a_broken_descriptor_file_names_the_file_and_the_place(tmp_path: Path):
    path = tmp_path / "bad.json"
    path.write_text(json.dumps({**ECHO, "inputs": "none"}), encoding="utf-8")
    with pytest.raises(EntrySpecError, match=r"bad\.json: invalid at inputs"):
        load_descriptor(path)
    path.write_text("{not json", encoding="utf-8")
    with pytest.raises(EntrySpecError, match="not valid JSON"):
        load_descriptor(path)


def test_the_built_in_descriptors_belong_to_the_pinned_tree():
    manifest = REPO_ROOT / "upstream" / "era.manifest.jsonl"
    lines = manifest.read_text(encoding="ascii").splitlines()
    header = json.loads(lines[0])
    paths = {json.loads(line)["path"] for line in lines[1:]}
    for path in sorted((REPO_ROOT / "entries").glob("*.json")):
        descriptor = load_descriptor(path, "builtin").descriptor
        assert descriptor.source.kind == "official", path.name
        assert descriptor.source.commit == header["commit"], path.name
        assert descriptor.source.paths, path.name
        for listed in descriptor.source.paths:
            assert listed in paths, f"{path.name} names a file that is not in the tree: {listed}"


# ---- the three states of a parameter -------------------------------------------------------------


def test_a_parameter_is_omitted_explicit_or_an_explicit_empty(tmp_path: Path):
    omitted = plan(tmp_path, ECHO, {"prompt": "x"})
    assert omitted.argv == [
        sys.executable,
        "echo_entry.py",
        f"{values(tmp_path)['run_dir']}/results/echo.json",
        "--prompt",
        "x",
    ]
    assert [record.state for record in omitted.inputs] == [
        "omitted",  # nodes
        "omitted",  # ratio
        "omitted",  # strategy
        "omitted",  # skip
        "explicit",  # prompt
        "omitted",  # problem
        "omitted",  # notes
        "omitted",  # config
    ]

    explicit = plan(tmp_path, ECHO, {"prompt": "x", "nodes": 10, "ratio": 0.5, "strategy": "bon", "skip": True})
    assert (
        explicit.argv[-8:]
        == ["--nodes", "10", "--ratio", "0.5", "--strategy", "bon", "--skip-holdout", "--prompt", "x"][-8:]
    )
    assert "--skip-holdout" in explicit.argv
    # A switch that is explicitly off is recorded, and passes nothing.
    off = plan(tmp_path, ECHO, {"prompt": "x", "skip": False})
    assert "--skip-holdout" not in off.argv
    assert next(record for record in off.inputs if record.id == "skip").state == "explicit"

    empty = plan(tmp_path, ECHO, {"prompt": ""})
    assert empty.argv[-2:] == ["--prompt", ""]
    assert next(record for record in empty.inputs if record.id == "prompt").state == "empty"
    assert empty.inputs[4].sha256 == hashlib.sha256(b"").hexdigest()


def test_an_empty_text_is_not_a_number(tmp_path: Path):
    with pytest.raises(EntryRequestError, match='input "nodes" of this entry expects a whole number'):
        plan(tmp_path, ECHO, {"prompt": "x", "nodes": ""})


@pytest.mark.parametrize(("name", "text"), text_samples(), ids=[name for name, _ in text_samples()])
def test_text_reaches_the_entry_as_the_bytes_that_were_submitted(tmp_path: Path, name: str, text: str):
    planned = plan(tmp_path, ECHO, {"prompt": text})
    position = planned.argv.index("--prompt")
    assert planned.argv[position + 1] == text  # one argument, nothing trimmed, split or unescaped
    record = planned.inputs[4]
    assert record.value == text and record.delivered == text
    assert record.sha256 == hashlib.sha256(text.encode("utf-8")).hexdigest()
    assert len(planned.argv) == position + 2  # a space, a quote or a newline never made another argument


def test_text_on_stdin_and_in_a_file_is_the_same_bytes(tmp_path: Path):
    text = '第一行\nsecond `line` with "quotes" and  trailing  '
    planned = plan(tmp_path, ECHO, {"prompt": "x", "problem": text, "notes": text})
    assert planned.stdin == text.encode("utf-8")
    assert planned.files == [
        spec.PlannedFile("notes", "", str(tmp_path / "notes" / "problem.md"), "write", text.encode("utf-8"))
    ]
    stdin_record = next(record for record in planned.inputs if record.id == "problem")
    assert stdin_record.sha256 == hashlib.sha256(text.encode("utf-8")).hexdigest()
    assert stdin_record.size_bytes == len(text.encode("utf-8"))
    assert planned.stdin is not None and not planned.stdin.endswith(b"\n")  # nothing is added either


def test_stdin_empty_is_zero_bytes(tmp_path: Path):
    planned = plan(tmp_path, ECHO, {"prompt": "x", "problem": ""})
    assert planned.stdin == b""
    assert next(record for record in planned.inputs if record.id == "problem").state == "empty"


def test_a_file_input_is_staged_in_the_run_and_the_entry_reads_the_copy(tmp_path: Path):
    planned = plan(tmp_path, ECHO, {"prompt": "x", "config": "/data sets/my input.h5ad"})
    staged = str(Path(values(tmp_path)["run_dir"], "inputs", "config", "my input.h5ad"))
    assert planned.argv[-2:] == ["--config", staged]
    assert planned.files == [spec.PlannedFile("config", "/data sets/my input.h5ad", staged, "copy")]
    with pytest.raises(EntryRequestError, match="absolute path"):
        plan(tmp_path, ECHO, {"prompt": "x", "config": "relative/input.h5ad"})


def test_only_what_the_entry_declared_gets_through(tmp_path: Path):
    for knob in ("model", "iterations", "env", "guards", "baseline"):
        with pytest.raises(EntryRequestError) as refused:
            plan(tmp_path, ECHO, {"prompt": "x", knob: "anything"})
        assert knob in str(refused.value) and "decided by the entry" in str(refused.value)
        assert refused.value.code == "bad-request" and refused.value.status == 400
    with pytest.raises(EntryRequestError, match='unknown input "temperature".*It takes: nodes, ratio'):
        plan(tmp_path, ECHO, {"prompt": "x", "temperature": 0.2})


def test_what_an_entry_needs_it_says(tmp_path: Path):
    with pytest.raises(EntryRequestError, match='input "prompt" is required'):
        plan(tmp_path, ECHO, {})
    with pytest.raises(EntryRequestError, match=r"at least 2; got 1"):
        plan(tmp_path, ECHO, {"prompt": "x", "nodes": 1})
    with pytest.raises(EntryRequestError, match="whole number"):
        plan(tmp_path, ECHO, {"prompt": "x", "nodes": 2.5})
    with pytest.raises(EntryRequestError, match="one of era, bon"):
        plan(tmp_path, ECHO, {"prompt": "x", "strategy": "other"})
    with pytest.raises(EntryRequestError, match="a switch"):
        plan(tmp_path, ECHO, {"prompt": "x", "skip": "yes"})
    with pytest.raises(EntryRequestError, match="NUL"):
        plan(tmp_path, ECHO, {"prompt": "a\x00b"})
    limit = entry(ECHO).inputs[4].max_length
    assert len(plan(tmp_path, ECHO, {"prompt": "x" * limit}).argv[-1]) == limit
    with pytest.raises(EntryRequestError, match="longer than"):
        plan(tmp_path, ECHO, {"prompt": "x" * (limit + 1)})


def test_the_service_fills_in_what_only_it_knows(tmp_path: Path):
    planned = plan(tmp_path, RESULT, {})
    output = planned.argv[planned.argv.index("--out") + 1]
    assert Path(output) == tmp_path / "runs" / "r1" / "results"
    assert planned.output_dir == output
    assert planned.inputs[0].state == "service" and planned.inputs[0].value == output
    assert [record.state for record in planned.inputs[1:]] == ["omitted"] * 3


def test_the_output_folder_follows_the_entrys_own_convention(tmp_path: Path):
    data = copy.deepcopy(RESULT)
    data["outputs"] = {"root": "${root}/results/${run_id}"}
    planned = plan_launch(entry(data), {}, values(tmp_path, "run-42"))
    assert planned.output_dir == str(tmp_path / "results" / "run-42")
    data["outputs"] = {"root": "run://work/results"}
    planned = plan_launch(entry(data), {}, values(tmp_path, "run-42"))
    assert planned.output_dir == str(tmp_path / "runs" / "run-42" / "work" / "results")
    with pytest.raises(ValidationError):
        entry({**data, "outputs": {"root": "run://"}})


# ---- reading the results ------------------------------------------------------------------------


def test_a_pointer_with_a_star_reads_every_replica_and_says_where_each_came_from():
    report = {"replicas": [{"best_training_score": 0.6}, {"best_training_score": 0.7}, {"other": 1}]}
    assert resolve_pointer(report, "/replicas/*/best_training_score") == [
        (0.6, "/replicas/0/best_training_score"),
        (0.7, "/replicas/1/best_training_score"),
    ]
    assert resolve_pointer(report, "") == [(report, "")]
    assert resolve_pointer(report, "/missing") == []


def test_metrics_name_the_file_the_place_and_the_bytes(tmp_path: Path):
    descriptor = entry(RESULT)
    (tmp_path / "report.json").write_text(
        json.dumps(
            {"replicas": [{"best_training_score": 0.6}, {"best_training_score": 0.7}, {"best_training_score": 0.55}]}
        ),
        encoding="utf-8",
    )
    digest = hashlib.sha256((tmp_path / "report.json").read_bytes()).hexdigest()
    best, samples, problem = read_metric(descriptor.metrics[0].source, tmp_path)
    assert best == 0.7 and problem == ""
    assert [sample["pointer"] for sample in samples] == [
        "/replicas/0/best_training_score",
        "/replicas/1/best_training_score",
        "/replicas/2/best_training_score",
    ]
    assert {sample["file"] for sample in samples} == {"report.json"}
    assert {sample["sha256"] for sample in samples} == {digest}
    value, samples, _ = read_metric(descriptor.metrics[1].source, tmp_path)
    assert value is None and [sample["value"] for sample in samples] == [0.6, 0.7, 0.55]
    value, samples, _ = read_metric(descriptor.metrics[2].source, tmp_path)
    assert value == 0.6 and samples[0]["pointer"] == "/replicas/0/best_training_score"
    assert read_metric(descriptor.metrics[0].source, tmp_path / "elsewhere") == (
        None,
        [],
        "report.json was not written",
    )
    (tmp_path / "bad.json").write_text("{", encoding="utf-8")
    broken = descriptor.metrics[0].source.model_copy(update={"file": "bad.json"})
    assert "cannot be read" in read_metric(broken, tmp_path)[2]


def test_an_exit_code_of_zero_alone_is_not_a_successful_experiment(tmp_path: Path):
    descriptor = entry(RESULT)
    assert success_of(descriptor, 1, tmp_path) == (False, "the entry exited with code 1, expected 0")
    assert success_of(descriptor, 0, tmp_path) == (False, "the entry exited with code 0 but wrote none of: report.json")
    (tmp_path / "report.json").write_text("{}", encoding="utf-8")
    assert success_of(descriptor, 0, tmp_path) == (True, "")


def test_artifacts_are_grouped_as_declared(tmp_path: Path):
    for index in (1, 2):
        (tmp_path / f"replica_{index}").mkdir()
        (tmp_path / f"replica_{index}" / "best.py").write_text("pass", encoding="utf-8")
    (tmp_path / "report.json").write_text("{}", encoding="utf-8")
    assert artifact_paths(entry(RESULT), tmp_path) == {
        "report": ["report.json"],
        "best_programs": ["replica_1/best.py", "replica_2/best.py"],
    }


def test_a_listing_shows_what_was_declared_and_never_bytecode(tmp_path: Path):
    """A sandboxed entry mirrors a whole environment's bytecode into each of its folders (2065
    ``.pyc`` files around 15 real ones, seen on the GPU server). What was declared must not
    drown in them, and nobody opens a ``.pyc`` on purpose."""
    (tmp_path / "replica_1").mkdir()
    (tmp_path / "replica_1" / "best.py").write_text("pass", encoding="utf-8")
    (tmp_path / "report.json").write_text("{}", encoding="utf-8")
    for index in range(600):
        cache = tmp_path / "nodes" / f"{index:04d}" / "work" / "cache" / "pycache" / "home" / "x" / "lib"
        cache.mkdir(parents=True)
        (cache / "mod.cpython-311.pyc").write_bytes(b"\x00")
    (tmp_path / "__pycache__").mkdir()
    (tmp_path / "__pycache__" / "c.pyc").write_bytes(b"\x00")

    files, more, groups = spec.list_artifacts(entry(RESULT), tmp_path, 50)
    assert groups == {"report": ["report.json"], "best_programs": ["replica_1/best.py"]}
    assert files == [("report.json", 2), ("replica_1/best.py", 4)]
    assert more is False
    # A limit below what was declared says so, and still starts with the declared files.
    files, more, _ = spec.list_artifacts(entry(RESULT), tmp_path, 1)
    assert files == [("report.json", 2)] and more is True


def test_long_text_is_shown_by_digest_in_the_command(tmp_path: Path):
    text = "line one\n" + "x" * 300
    planned = plan(tmp_path, ECHO, {"prompt": text})
    shown = spec.argv_text(planned)
    assert text not in shown
    assert shown[-1] == f"<text sha256={hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]}… {len(text)} chars>"
    assert spec.argv_text(plan(tmp_path, ECHO, {"prompt": "short"}))[-1] == "short"

"""One original-entry run as an independent process: ``python -m era_runner.upstream_worker``.

The service starts one supervisor per run and hands it the plan (``plan.json``). The
supervisor verifies the source tree, makes the working copy, stages the inputs, starts the
entry exactly as planned, waits for it and records how it ended. The service never owns the
entry: a service restart leaves both alone, and the new service reads their state back.

What reaches the entry is what the descriptor and the request say — never a prompt, a model
configuration, a generator, a scorer or a de-duplication callback of the plugin's.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from era_runner import process_tree
from era_runner.engine.eventlog import read_json, write_json
from era_runner.protocol.entry_spec import EntryDescriptor, success_of
from era_runner.service.entries import project_problems
from era_runner.upstream_record import (
    CHECK_FILE,
    ENTRY_FILE,
    LOG_FILE,
    PLAN_FILE,
    PROCESS_FILE,
    REQUEST_FILE,
    STDIN_FILE,
    SUPERVISOR_FILE,
    finish,
    now_iso,
    stop_requested,
)
from era_runner.upstream_source import problems_in_words, verify_tree

POLL_SEC = 0.5
READ_CHUNK = 1 << 20


class PrepareError(Exception):
    """The run could not be brought to the point where the entry starts."""

    def __init__(self, failure: str, message: str) -> None:
        super().__init__(message)
        self.failure = failure


def _digest_file(path: Path) -> tuple[str, int]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as handle:
        while chunk := handle.read(READ_CHUNK):
            digest.update(chunk)
            size += len(chunk)
    return digest.hexdigest(), size


def _copy(source: Path, target: Path) -> tuple[str, int]:
    """Copies ``source`` to ``target`` and returns the digest and size of the bytes delivered,
    after checking that the copy really holds them."""
    target.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    size = 0
    with source.open("rb") as reader, target.open("wb") as writer:
        while chunk := reader.read(READ_CHUNK):
            digest.update(chunk)
            writer.write(chunk)
            size += len(chunk)
    copied, copied_size = _digest_file(target)
    if copied != digest.hexdigest() or copied_size != size:
        raise OSError(f"the copy of {source} does not hold the same bytes")
    return copied, size


def prepare(run_dir: Path, plan: dict[str, Any], descriptor: EntryDescriptor) -> None:
    """Everything that has to be true before the entry starts: a verified tree, the working
    copy, the inputs, the output folder."""
    verify = plan.get("verify")
    if verify:
        report = verify_tree(Path(verify["tool"]), Path(verify["tree"]), Path(verify["manifest"]))
        if report.get("commit") != descriptor.source.commit:
            report["ok"] = False
            report["problems"].append({"kind": "commit", "path": ".", "detail": "entry version changed"})
            report["counts"]["commit"] += 1
        write_json(run_dir / CHECK_FILE, report)
        if not report.get("ok"):
            raise PrepareError("source-check", f"the source tree is not the pinned tree {problems_in_words(report)}")
    copy = plan.get("copy")
    if copy:
        source_root, work = Path(copy["from"]), Path(plan["work_dir"])
        for path in copy["paths"]:
            parts = path.split("/")
            source, target = source_root.joinpath(*parts), work.joinpath(*parts)
            if source.is_dir():
                shutil.copytree(source, target, symlinks=True, copy_function=shutil.copy2)
            elif source.is_file():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, target, follow_symlinks=False)
            else:
                raise PrepareError("source-check", f"{path} is not in the source tree")
        if verify:
            staged = verify_tree(Path(verify["tool"]), work, Path(verify["manifest"]), paths=copy["paths"])
            if not staged["ok"]:
                write_json(run_dir / CHECK_FILE, staged)
                raise PrepareError("source-check", f"working copy mismatch {problems_in_words(staged)}")

    request = read_json(run_dir / REQUEST_FILE) or {}
    records: dict[str, Any] = dict(request.get("inputs") or {})
    for item in plan.get("files") or []:
        target = Path(item["target"])
        if item["kind"] == "write":
            if target.exists():
                raise PrepareError(
                    "launch",
                    f'input "{item["input_id"]}": {target} already exists in the entry\'s folder '
                    "and was not overwritten",
                )
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(item["text"].encode("utf-8"))
            continue
        source = Path(item["source"]).expanduser()
        try:
            digest, size = _copy(source, target)
        except OSError as error:
            raise PrepareError("launch", f'input "{item["input_id"]}": {source} could not be staged: {error}') from None
        records[item["input_id"]] = {**records.get(item["input_id"], {}), "sha256": digest, "size_bytes": size}
    # A file the entry reads where it lies: record what it held when the run started.
    for record in records.values():
        if record.get("source_path") and not record.get("sha256"):
            source = Path(record["source_path"]).expanduser()
            if source.is_file():
                digest, size = _digest_file(source)
                record.update(sha256=digest, size_bytes=size)
    request["inputs"] = records
    write_json(run_dir / REQUEST_FILE, request)
    Path(plan["output_dir"]).mkdir(parents=True, exist_ok=True)

    # A queued project can change after admission. Use the descriptor saved with this
    # request, never the current registration which might already name another version.
    if descriptor.source.kind == "project" and descriptor.source.files:
        root = Path(plan["source_root"])
        problems = project_problems(descriptor.source.files, root)
        if copy:
            copied = {
                path: digest
                for path, digest in descriptor.source.files.items()
                if any(path == item or path.startswith(item + "/") for item in copy["paths"])
            }
            problems += project_problems(copied, Path(plan["work_dir"]))
        if problems:
            raise PrepareError("source-check", problems[0])


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="era-upstream-worker")
    parser.add_argument("--run-dir", required=True, help="the run folder, holding plan.json")
    args = parser.parse_args(argv)
    run_dir = Path(args.run_dir).resolve()
    run_id = run_dir.name
    write_json(run_dir / SUPERVISOR_FILE, {**process_tree.identity(), "started_at": now_iso(), "state": "running"})

    def end(state: str, failure: str, reason: str, code: int | None) -> int:
        finish(run_dir, state=state, failure=failure, reason=reason, exit_code=code, at=now_iso())
        own = 0 if state == "completed" else 1
        # The supervisor's own record is closed last, with when it ended and how it will exit.
        write_json(
            run_dir / SUPERVISOR_FILE,
            {
                **(read_json(run_dir / SUPERVISOR_FILE) or {}),
                "state": "exited",
                "finished_at": now_iso(),
                "exit_code": own,
            },
        )
        return own

    plan = read_json(run_dir / PLAN_FILE)
    if not plan:
        return end("failed", "launch", "plan.json is missing: the run cannot be started", None)
    try:
        descriptor = EntryDescriptor.model_validate(read_json(run_dir / ENTRY_FILE))
        prepare(run_dir, plan, descriptor)
    except PrepareError as error:
        return end("failed", error.failure, str(error), None)
    except Exception as error:  # noqa: BLE001 - the run record must say what went wrong
        return end("failed", "launch", f"preparing the run failed: {type(error).__name__}: {error}", None)

    env = process_tree.entry_environment(os.environ, plan.get("env") or {})
    options: dict[str, Any] = {}
    if sys.platform == "win32":
        options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
    else:
        options["start_new_session"] = True
    log = (run_dir / LOG_FILE).open("ab", buffering=0)
    source = subprocess.DEVNULL
    if plan.get("stdin_file"):
        source = open(run_dir / STDIN_FILE, "rb")  # noqa: SIM115 - closed with the run, below
    try:
        process = subprocess.Popen(  # noqa: S603 - the command is the entry's own, an argv array without a shell
            plan["argv"],
            cwd=plan["cwd"],
            env=env,
            stdin=source,
            stdout=log,
            stderr=subprocess.STDOUT,
            close_fds=True,
            **options,
        )
    except OSError as error:
        log.close()
        if source is not subprocess.DEVNULL:
            source.close()
        return end("failed", "launch", f"cannot start the entry: {error}", None)
    write_json(
        run_dir / PROCESS_FILE,
        {
            **process_tree.identity_of(process.pid),
            "command": plan["argv"],
            "cwd": plan["cwd"],
            "interpreter": plan.get("interpreter") or "",
            "started_at": now_iso(),
        },
    )

    stopped = False
    while True:
        if not stopped and stop_requested(run_dir):
            process_tree.terminate_tree(process.pid, run_id)
            stopped = True
        code = process.poll()
        if code is not None:
            break
        time.sleep(POLL_SEC)
    log.close()
    if source is not subprocess.DEVNULL:
        source.close()
    write_json(
        run_dir / PROCESS_FILE,
        {**(read_json(run_dir / PROCESS_FILE) or {}), "finished_at": now_iso(), "exit_code": code},
    )
    if stopped or (stop_requested(run_dir) and descriptor.success.exit_code != code):
        return end("stopped", "stopped", f"stopped by the user (exit code {code})", code)
    ok, reason = success_of(descriptor, code, Path(plan["output_dir"]))
    if ok:
        return end("completed", "", "", code)
    failure = "experiment" if code != descriptor.success.exit_code else "no-result"
    return end("failed", failure, reason, code)


if __name__ == "__main__":
    raise SystemExit(main())

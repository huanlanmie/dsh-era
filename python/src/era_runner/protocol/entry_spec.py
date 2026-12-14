"""Entry descriptors: how an original ERA entry is launched and what it needs.

Nothing is composed for an original entry. A descriptor says where the entry lives, which
command starts it, which inputs it accepts and through which channel they reach it, what has
to exist before it can start, and where it writes its results and metrics. The service reads
descriptors from its entries folders (this project's ``entries/``, then the user's own); the
browser only ever sees them through ``EntrySummary``.

The launch plan is decided here, as a pure function of the descriptor and the request, so the
rules below are the same whichever process carries them out:

* a parameter is **omitted** when its id is absent from the request (the entry then applies
  its own default), **explicit** when a value is given, and an **empty text** when ``""`` is
  given: the entry receives exactly that, even where it makes no sense;
* values travel as separate argv items — never through a shell, never spliced into a string —
  so what the entry receives is byte for byte what was submitted;
* a parameter the entry did not declare is refused with the list of those it did.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from era_runner.protocol.task_spec import Direction

SCHEMA_VERSION = 1
ENTRY_ID = re.compile(r"^[a-z0-9][a-z0-9.-]{0,79}$")
INPUT_ID = re.compile(r"^[a-z][a-z0-9_]{0,39}$")
ENV_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")
PLACEHOLDER = re.compile(r"\$\{([a-z_]+)\}")
PLACEHOLDERS = ("root", "home", "upstream", "entries_dir", "runs_dir", "run_id", "run_dir", "python")
# Which placeholders a template may use. ``run_dir`` is the run's own folder, ``python`` the
# interpreter of the service; neither says anything about the entry before a run exists.
IN_COMMAND = ("root", "home", "upstream", "entries_dir", "runs_dir", "run_dir", "python")
IN_CWD = ("root", "home", "upstream", "entries_dir", "runs_dir", "run_dir")
IN_OUTPUTS = ("root", "home", "upstream", "entries_dir", "runs_dir", "run_id", "run_dir")
# Names of the old plugin's own knobs: refused with a sentence, not just "unknown input".
PLUGIN_KNOBS = ("model", "iterations", "env", "guards", "generator", "baseline", "task_id")
PLATFORMS = {"linux": "linux", "darwin": "darwin", "win32": "windows"}
MAX_INPUTS = 64
MAX_TEXT_BYTES = 1_048_576
# What a listing of an output folder never shows: bytecode nobody wrote on purpose.
CACHE_SUFFIXES = (".pyc", ".pyo")

InputType = Literal["int", "number", "text", "choice", "flag", "file"]
InputValue = str | int | float | bool


def current_platform() -> str:
    return PLATFORMS.get(sys.platform, sys.platform)


class EntrySpecError(ValueError):
    """A descriptor that cannot be used: the path is part of the message.

    ``path``, ``field`` and ``detail`` say the same thing apart — which file, where in it, and
    what is wrong — for the dashboard, which shows each on its own (the text of the error is
    unchanged).
    """

    def __init__(self, message: str, *, path: Path | None = None, field: str = "", detail: str = "") -> None:
        super().__init__(message)
        self.path = path
        # Where in the descriptor it went wrong: ``inputs.2.flag``, ``entry`` for the whole of it.
        self.field = field
        # What is wrong, without the file and the field.
        self.detail = detail


class EntryRequestError(Exception):
    """A start request the entry cannot take: maps to an ErrorResponse."""

    def __init__(self, message: str, code: str = "bad-request", status: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status = status


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _relative(value: str, what: str) -> str:
    """A posix path under some root: relative, free of ``..`` and of empty parts."""
    pure = PurePosixPath(value.replace("\\", "/"))
    if pure.is_absolute() or not pure.parts or ".." in pure.parts or ":" in value:
        raise ValueError(f"{what} must be a relative path without '..': {value!r}")
    return pure.as_posix()


def _placeholders(value: str, allowed: Iterable[str], what: str) -> None:
    for name in PLACEHOLDER.findall(value):
        if name not in allowed:
            raise ValueError(f"{what} uses the unknown placeholder ${{{name}}}")


ABSOLUTE_START = ("${root}", "${home}", "${upstream}", "${entries_dir}", "${runs_dir}", "/", "~")
IN_PATHS = ("root", "home", "upstream", "entries_dir", "runs_dir", "run_dir", "python")


def _absolute(value: str, what: str) -> str:
    """A path template that names a place: absolute, or starting with a placeholder that is.
    A relative one would depend on where the service happens to run."""
    _placeholders(value, IN_PATHS, what)
    if not value.startswith(ABSOLUTE_START) and not re.match(r"^[A-Za-z]:[\\/]", value):
        raise ValueError(f"{what} must be absolute, or start with a placeholder that is: {value!r}")
    return value


def expand(template: str, values: Mapping[str, str]) -> str:
    """Replaces every ``${name}`` of a template with its value."""

    def one(match: re.Match[str]) -> str:
        name = match.group(1)
        if name not in values:
            raise EntrySpecError(f"no value for the placeholder ${{{name}}}")
        return values[name]

    return PLACEHOLDER.sub(one, template)


# ---- the descriptor -----------------------------------------------------------------------------


class EntrySource(_Model):
    """Where the entry comes from. An official entry is part of the pinned upstream tree; a
    project entry is a launcher someone wrote themselves and carries its own version."""

    kind: Literal["official", "project"]
    """The upstream commit an official entry is verified against (40 hex digits)."""
    commit: str = ""
    label: str = ""
    """Official: the files of the tree this entry reads (they must be in the manifest)."""
    paths: list[str] = Field(default_factory=list)
    """Project: ``path -> sha256`` of the launcher's own files, relative to the root."""
    files: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _consistent(self) -> EntrySource:
        if self.kind == "official":
            if not re.fullmatch(r"[0-9a-f]{40}", self.commit):
                raise ValueError("an official entry names the 40-digit commit it belongs to")
            if self.files:
                raise ValueError("an official entry takes its files from the upstream tree, not from `files`")
        else:
            if self.commit or self.paths:
                raise ValueError("a project entry has no upstream commit; list its own files instead")
            for path, digest in self.files.items():
                _relative(path, "source.files path")
                if not re.fullmatch(r"[0-9a-f]{64}", digest):
                    raise ValueError(f"source.files[{path!r}] must be a sha256 hex digest")
        return self


class EntryLaunch(_Model):
    """The command that starts the entry, the way a person would type it — as an argv array."""

    cwd: str = "."
    command: list[str] = Field(min_length=1)
    """``copy``: a per-run writable copy of ``copy_paths`` is made from the verified tree and the
    entry runs there (an official entry must not write into the tree). ``inplace``: the root
    itself, as for a project's own launcher."""
    workspace: Literal["copy", "inplace"] = "inplace"
    copy_paths: list[str] = Field(default_factory=list)
    platforms: list[Literal["linux", "darwin", "windows"]] = Field(
        default_factory=lambda: ["linux", "darwin", "windows"]
    )

    @model_validator(mode="after")
    def _shape(self) -> EntryLaunch:
        if not self.command[0]:
            raise ValueError("the command starts with the program to run")
        for part in self.command:
            _placeholders(part, IN_COMMAND, "command")
        _placeholders(self.cwd, IN_CWD, "cwd")
        if self.workspace == "copy":
            if not self.copy_paths:
                raise ValueError("workspace 'copy' names the folders of the tree it copies")
            for path in self.copy_paths:
                _relative(path, "copy_paths entry")
        elif self.copy_paths:
            raise ValueError("copy_paths belong to workspace 'copy'")
        return self


class EntryInput(_Model):
    """One parameter the entry takes. What is not declared here cannot be sent."""

    id: str = Field(pattern=INPUT_ID)
    label: str = ""
    help: str = ""
    type: InputType
    """The argv item put before the value (``""``: the value is positional)."""
    flag: str = ""
    """``argv``: a command-line item. ``stdin``: the bytes are the process's standard input.
    ``file``: written to ``target`` inside the run's working folder."""
    channel: Literal["argv", "stdin", "file"] = "argv"
    required: bool = False
    """Shown as a hint only: it is the entry's own default and is never sent unless the user
    types it."""
    default: str | int | float | bool | None = None
    min: float | None = None
    max: float | None = None
    choices: list[str] = Field(default_factory=list)
    """``user``: supplied by whoever starts the run. ``service``: filled in here —
    ``output_dir`` hands the entry the folder prepared for its results."""
    origin: Literal["user", "service"] = "user"
    service_value: Literal["", "output_dir"] = ""
    target: str = ""
    max_length: int = Field(default=64 * 1024, ge=1, le=MAX_TEXT_BYTES)
    max_bytes: int | None = Field(default=None, ge=1)
    """``file`` inputs: ``copy`` gives the entry a private copy of the bytes (the default);
    ``reference`` passes the path on as given."""
    link: Literal["copy", "reference"] = "copy"

    @model_validator(mode="after")
    def _shape(self) -> EntryInput:
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("min is greater than max")
        if self.type == "choice" and not self.choices:
            raise ValueError("a choice lists its values")
        if self.type != "choice" and self.choices:
            raise ValueError("choices belong to type 'choice'")
        if self.type == "flag":
            if self.channel != "argv":
                raise ValueError("a flag is a command-line item")
            if not self.flag:
                raise ValueError("a flag needs its command-line item")
        if self.channel == "argv" and self.type != "flag" and not self.flag:
            raise ValueError("a command-line input names its flag")
        if self.channel == "file":
            if self.type != "text":
                raise ValueError("only text can be written to a file")
            self.target = _relative(self.target, "target")
            if not self.target:
                raise ValueError("a file channel names the file it writes (target)")
        elif self.target:
            raise ValueError("target belongs to channel 'file'")
        if self.type == "file" and self.channel != "argv":
            raise ValueError("a file input is handed over as a path on the command line")
        if self.origin == "service":
            if self.type != "text" or self.channel != "argv":
                raise ValueError("a service-filled input is a path passed on the command line")
        elif self.service_value:
            raise ValueError("service_value belongs to origin 'service'")
        if self.max_bytes is not None and self.type != "file":
            raise ValueError("max_bytes belongs to a file input")
        return self


class EntryPrompt(_Model):
    """Where the problem text comes from."""

    channel: Literal["builtin", "argv", "stdin", "file", "none"]
    """The id of the input that carries the problem text (argv / stdin / file)."""
    input: str = ""
    note: str = ""

    @model_validator(mode="after")
    def _shape(self) -> EntryPrompt:
        if self.channel in ("argv", "stdin", "file") and not self.input:
            raise ValueError("name the input that carries the problem text")
        if self.channel in ("builtin", "none") and self.input:
            raise ValueError("a builtin problem text has no input")
        return self


class EntryCredential(_Model):
    """The credential the entry reads itself. The service only checks that it is there and
    passes an environment variable on; the value never enters a run record."""

    kind: Literal["file", "env"]
    path: str = ""
    name: str = ""
    label: str = ""

    @model_validator(mode="after")
    def _shape(self) -> EntryCredential:
        if self.kind == "file":
            if not self.path:
                raise ValueError("a file credential names its path")
            _absolute(self.path, "credential.path")
        elif not ENV_NAME.fullmatch(self.name):
            raise ValueError("an environment credential names its variable")
        return self


class EntryDependency(_Model):
    """Something that has to be true on the machine before the entry can start."""

    kind: Literal["file", "program", "env", "python_module", "platform", "missing"]
    label: str = ""
    path: str = ""
    sha256: str = ""
    name: str = ""
    """``python_module``: the interpreter that must be able to import it (default: the
    entry's own, else the service's)."""
    python: str = ""
    platforms: list[Literal["linux", "darwin", "windows"]] = Field(default_factory=list)
    """``missing``: why this cannot be provided here, in one sentence."""
    message: str = ""

    @model_validator(mode="after")
    def _shape(self) -> EntryDependency:
        if self.path:
            _absolute(self.path, "dependency.path")
        if self.python:
            _absolute(self.python, "dependency.python")
        if self.kind in ("file", "program") and not self.path:
            raise ValueError(f"a {self.kind} dependency names its path")
        if self.kind == "env" and not ENV_NAME.fullmatch(self.name):
            raise ValueError("an env dependency names its variable")
        if self.kind == "python_module" and not self.name:
            raise ValueError("a python_module dependency names the module")
        if self.kind == "platform" and not self.platforms:
            raise ValueError("a platform dependency lists its platforms")
        if self.kind == "missing" and not self.message:
            raise ValueError("a missing dependency says what is missing")
        if self.sha256 and not re.fullmatch(r"[0-9a-f]{64}", self.sha256):
            raise ValueError("sha256 must be a hex digest")
        return self


RUN_URL_PREFIX = "run://"


class EntryOutputs(_Model):
    """Where the entry writes. ``run://results`` (the default) is a folder of the run; any
    other ``run://<folder>`` is a folder of the run too. Anything else is the entry's own
    convention, with placeholders (``${root}/results/${run_id}``)."""

    root: str = "run://results"

    @field_validator("root")
    @classmethod
    def _shape(cls, value: str) -> str:
        if value.startswith(RUN_URL_PREFIX):
            _relative(value[len(RUN_URL_PREFIX) :], "outputs.root")
            return value
        _placeholders(value, IN_OUTPUTS, "outputs.root")
        if not value.startswith(ABSOLUTE_START) and not re.match(r"^[A-Za-z]:[\\/]", value):
            raise ValueError(f"outputs.root must be absolute, or start with a placeholder that is: {value!r}")
        return value


def output_folder(entry: EntryDescriptor, values: Mapping[str, str]) -> Path:
    """The folder the entry writes its results to (``run_dir`` is one of the values)."""
    root = entry.outputs.root
    if root.startswith(RUN_URL_PREFIX):
        return Path(values["run_dir"], *root[len(RUN_URL_PREFIX) :].split("/"))
    return Path(expand(root, values))


class EntryMetricSource(_Model):
    """A value read from a JSON file of the results. ``pointer`` is a JSON pointer whose
    segments may be ``*`` (every member of an object, every element of an array)."""

    file: str
    pointer: str = ""
    aggregate: Literal["", "max", "min", "mean", "each"] = ""

    @model_validator(mode="after")
    def _shape(self) -> EntryMetricSource:
        pattern = _relative(self.file, "metric source file")
        if "{" in pattern or "[" in pattern:
            raise ValueError("a metric source file may use * and ** only")
        if self.pointer and not self.pointer.startswith("/"):
            raise ValueError("a JSON pointer starts with / (or is empty for the whole document)")
        return self


class EntryMetric(_Model):
    id: str = Field(pattern=INPUT_ID)
    label: str = ""
    direction: Direction
    unit: str = ""
    source: EntryMetricSource


class EntryArtifact(_Model):
    """Files of the results worth showing, by pattern relative to the outputs folder."""

    id: str = Field(pattern=INPUT_ID)
    label: str = ""
    paths: list[str] = Field(min_length=1)

    @field_validator("paths")
    @classmethod
    def _shape(cls, value: list[str]) -> list[str]:
        for pattern in value:
            _relative(pattern, "artifact pattern")
        return value


class EntrySuccess(_Model):
    """When a run counts as completed: the exit code, and files that must then exist. An exit
    code of 0 alone is not a successful experiment."""

    exit_code: int = 0
    files: list[str] = Field(default_factory=list)

    @field_validator("files")
    @classmethod
    def _shape(cls, value: list[str]) -> list[str]:
        for pattern in value:
            _relative(pattern, "success file")
        return value


class EntryDescriptor(_Model):
    """One entry, as written in a descriptor file."""

    schema_version: Literal[1] = SCHEMA_VERSION
    entry_id: str = Field(pattern=ENTRY_ID)
    title: str = ""
    summary: str = ""
    kind: Literal["script", "notebook"] = "script"
    source: EntrySource
    """Template of the folder everything is relative to."""
    root: str = ""
    """Absent for an entry that is registered but cannot be started from here (a notebook)."""
    launch: EntryLaunch | None = None
    inputs: list[EntryInput] = Field(default_factory=list, max_length=MAX_INPUTS)
    prompt: EntryPrompt
    credential: EntryCredential | None = None
    dependencies: list[EntryDependency] = Field(default_factory=list)
    outputs: EntryOutputs = Field(default_factory=EntryOutputs)
    artifacts: list[EntryArtifact] = Field(default_factory=list)
    metrics: list[EntryMetric] = Field(default_factory=list)
    success: EntrySuccess = Field(default_factory=EntrySuccess)
    """Environment the original launcher sets before the entry starts (never a secret:
    credentials are declared separately)."""
    env: dict[str, str] = Field(default_factory=dict)
    """How a person starts it by hand, shown when it cannot be started from here."""
    manual: str = ""

    @field_validator("root")
    @classmethod
    def _root(cls, value: str) -> str:
        # Empty only for an entry that is registered but cannot be started from here.
        return _absolute(value, "root") if value else value

    @field_validator("env")
    @classmethod
    def _env(cls, value: dict[str, str]) -> dict[str, str]:
        for key, content in value.items():
            if not ENV_NAME.fullmatch(key):
                raise ValueError(f"invalid environment variable name: {key!r}")
            _placeholders(content, ("root", "home", "upstream", "entries_dir", "runs_dir"), f"env[{key}]")
        return value

    @model_validator(mode="after")
    def _shape(self) -> EntryDescriptor:
        seen: set[str] = set()
        stdin = 0
        for spec in self.inputs:
            if spec.id in seen:
                raise ValueError(f"input {spec.id!r} is declared twice")
            seen.add(spec.id)
            stdin += spec.channel == "stdin"
        if stdin > 1:
            raise ValueError("at most one input can be the standard input")
        if self.prompt.input and self.prompt.input not in seen:
            raise ValueError(f"the problem text comes from input {self.prompt.input!r}, which is not declared")
        if self.launch is not None and not self.root:
            raise ValueError("an entry that can be started names its root")
        if self.source.kind == "official":
            if self.launch is not None and self.launch.workspace == "inplace":
                raise ValueError("an official entry runs in a copy, never in the verified tree")
            if self.launch is not None and not self.source.paths:
                raise ValueError("an official entry lists the upstream files it reads (source.paths)")
        if self.credential is not None and self.credential.kind == "env":
            declared = {item.name for item in self.dependencies if item.kind == "env"}
            if self.credential.name not in declared:
                raise ValueError("an environment credential is also declared as an env dependency")
        return self


# ---- loading ------------------------------------------------------------------------------------


@dataclass(frozen=True)
class LoadedEntry:
    descriptor: EntryDescriptor
    path: Path
    """``builtin`` (shipped with this project) or ``user`` (written on the machine)."""
    origin: str

    @property
    def id(self) -> str:
        return self.descriptor.entry_id


def load_descriptor(path: Path, origin: str = "user") -> LoadedEntry:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except OSError as error:
        reason = f"cannot be read: {error}"
        raise EntrySpecError(f"{path}: {reason}", path=path, field="file", detail=reason) from None
    except ValueError as error:
        reason = f"not valid JSON: {error}"
        raise EntrySpecError(f"{path}: {reason}", path=path, field="json", detail=reason) from None
    try:
        descriptor = EntryDescriptor.model_validate(raw)
    except ValueError as error:
        first = error.errors()[0] if hasattr(error, "errors") else {}
        where = ".".join(str(part) for part in first.get("loc", ())) or "entry"
        said = str(first.get("msg", error))
        detail = said.removeprefix("Value error, ")
        raise EntrySpecError(f"{path}: invalid at {where}: {said}", path=path, field=where, detail=detail) from None
    return LoadedEntry(descriptor, path, origin)


def descriptor_from(data: Mapping[str, Any]) -> EntryDescriptor:
    """A descriptor given in memory (tests); a plain ``ValueError`` says what is wrong."""
    return EntryDescriptor.model_validate(data)


# ---- the launch plan ----------------------------------------------------------------------------


@dataclass(frozen=True)
class PlannedFile:
    """A file the launching process provides. ``copy``: the bytes of ``source`` go to
    ``target``. ``write``: ``data`` is written to ``target``."""

    input_id: str
    source: str
    target: str
    kind: Literal["copy", "write"]
    data: bytes = b""


@dataclass(frozen=True)
class PlannedInput:
    """What one input came to. ``state`` is omitted / explicit / empty for what the user sent,
    ``service`` for a value filled in here. ``sha256`` is the digest of the bytes as delivered
    (text inputs: their UTF-8; file inputs are hashed when they are copied)."""

    id: str
    state: str
    value: InputValue | None = None
    delivered: str = ""
    sha256: str = ""
    size_bytes: int | None = None
    source_path: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "state": self.state,
            "value": self.value,
            "delivered": self.delivered,
            "sha256": self.sha256,
            "size_bytes": self.size_bytes,
            "source_path": self.source_path,
        }


@dataclass(frozen=True)
class LaunchPlan:
    """Everything the launching process needs, decided before anything is written."""

    argv: list[str]
    cwd: str
    output_dir: str
    inputs: list[PlannedInput]
    stdin: bytes | None = None
    files: list[PlannedFile] = field(default_factory=list)


def _fail(spec: EntryInput, message: str) -> None:
    raise EntryRequestError(f'input "{spec.id}" of this entry {message}')


def _check(spec: EntryInput, value: Any) -> InputValue:
    """One value against its declaration; the value in its canonical form."""
    if spec.type == "flag":
        if not isinstance(value, bool):
            _fail(spec, "is a switch: send true or false")
    elif spec.type == "int":
        if (
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or (isinstance(value, float) and not value.is_integer())
        ):
            _fail(spec, "expects a whole number")
        value = int(value)
    elif spec.type == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            _fail(spec, "expects a number")
        value = float(value)
    elif spec.type in ("text", "choice"):
        if not isinstance(value, str):
            _fail(spec, "expects text")
        if len(value.encode("utf-8", "surrogatepass")) > spec.max_length:
            _fail(spec, f"is longer than the {spec.max_length} bytes this input takes")
        if spec.type == "choice" and value not in spec.choices:
            _fail(spec, f"must be one of {', '.join(spec.choices)}; got {value!r}")
    elif spec.type == "file":
        if not isinstance(value, str):
            _fail(spec, "expects the path of a file on this machine")
        if not value.startswith(("~", "/")) and not re.match(r"^[A-Za-z]:[\\/]", value):
            _fail(spec, "is a path on this machine: give an absolute path")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if spec.min is not None and value < spec.min:
            _fail(spec, f"must be at least {spec.min:g}; got {value:g}")
        if spec.max is not None and value > spec.max:
            _fail(spec, f"must be at most {spec.max:g}; got {value:g}")
    return value  # type: ignore[return-value]


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def plan_launch(
    entry: EntryDescriptor,
    inputs: Mapping[str, InputValue],
    values: Mapping[str, str],
) -> LaunchPlan:
    """The argv, cwd, stdin, files and output folder of one start.

    ``values`` fills the placeholders (root, home, python, run_id, …) and names the run's own
    folders (``run_dir``: where inputs are staged, ``work_dir``: the entry's working folder).
    Raises ``EntryRequestError`` for anything the entry did not declare or cannot take.
    """
    if entry.launch is None:
        raise EntryRequestError(f"entry {entry.entry_id!r} cannot be started from here", "entry-not-ready", 409)
    declared = {spec.id: spec for spec in entry.inputs}
    unknown = [name for name in inputs if name not in declared]
    if unknown:
        name = unknown[0]
        takes = ", ".join(declared) or "nothing"
        if name in PLUGIN_KNOBS:
            raise EntryRequestError(
                f'"{name}" is not something this entry takes: the model, the budget and the guard '
                f"lines are decided by the entry {entry.entry_id!r} itself. It takes: {takes}."
            )
        raise EntryRequestError(f'unknown input "{name}" for entry {entry.entry_id!r}. It takes: {takes}.')
    missing = [spec.id for spec in entry.inputs if spec.origin == "user" and spec.required and spec.id not in inputs]
    if missing:
        raise EntryRequestError(f'input "{missing[0]}" is required by entry {entry.entry_id!r} and was not given')

    output_dir = str(output_folder(entry, values))
    argv = [expand(part, values) for part in entry.launch.command]
    cwd = expand(entry.launch.cwd, values)
    stdin: bytes | None = None
    files: list[PlannedFile] = []
    records: list[PlannedInput] = []
    for spec in entry.inputs:
        if spec.origin == "service":
            delivered = output_dir
            argv += [spec.flag, delivered]
            records.append(PlannedInput(spec.id, "service", delivered, delivered, _digest(delivered.encode("utf-8"))))
            continue
        if spec.id not in inputs:
            records.append(PlannedInput(spec.id, "omitted"))
            continue
        value = _check(spec, inputs[spec.id])
        state = "empty" if value == "" else "explicit"
        if spec.channel == "stdin":
            stdin = value.encode("utf-8")
            records.append(PlannedInput(spec.id, state, value, "", _digest(stdin), len(stdin)))
        elif spec.channel == "file":
            # The text is written into the entry's working folder at `target`.
            data = value.encode("utf-8")
            target = Path(values["work_dir"]).joinpath(*spec.target.split("/"))
            files.append(PlannedFile(spec.id, "", str(target), "write", data))
            delivered = str(target) if spec.flag else spec.target
            if spec.flag:
                argv += [spec.flag, delivered]
            records.append(PlannedInput(spec.id, state, value, delivered, _digest(data), len(data)))
        elif spec.type == "flag":
            if value:
                argv.append(spec.flag)
            records.append(PlannedInput(spec.id, state, value, spec.flag if value else ""))
        elif spec.type == "file":
            # "copy": the bytes are staged in the run and the entry reads the copy;
            # "reference": the path is passed on as given.
            delivered = value
            if spec.link == "copy":
                name = PurePosixPath(value.replace("\\", "/")).name
                delivered = str(Path(values["run_dir"], "inputs", spec.id, name))
                files.append(PlannedFile(spec.id, value, delivered, "copy"))
            argv += [spec.flag, delivered]
            records.append(PlannedInput(spec.id, state, value, delivered, source_path=value))
        else:
            text = value if isinstance(value, str) else str(value)
            if "\x00" in text:
                _fail(spec, "contains a NUL character, which a command line cannot carry")
            argv += [spec.flag, text]
            records.append(PlannedInput(spec.id, state, value, text, _digest(text.encode("utf-8"))))
    return LaunchPlan(argv, cwd, output_dir, records, stdin, files)


def argv_text(plan: LaunchPlan, limit: int = 120) -> list[str]:
    """The command for display: a long or multi-line text input is shown as its digest (the
    text itself is in the input records)."""
    texts = {record.delivered for record in plan.inputs if record.state in ("explicit", "empty") and record.delivered}
    shown = []
    for item in plan.argv:
        if item in texts and (len(item) > limit or "\n" in item):
            shown.append(f"<text sha256={_digest(item.encode('utf-8'))[:16]}… {len(item)} chars>")
        else:
            shown.append(item)
    return shown


# ---- reading the results ------------------------------------------------------------------------


def resolve_pointer(document: Any, pointer: str) -> list[tuple[Any, str]]:
    """What a JSON pointer (with ``*`` segments) selects, each value with the concrete pointer
    it was found at; a missing segment selects nothing."""
    found = [(document, "")]
    for raw in pointer.split("/")[1:]:
        segment = raw.replace("~1", "/").replace("~0", "~")
        nxt: list[tuple[Any, str]] = []
        for item, where in found:
            if segment == "*":
                if isinstance(item, dict):
                    nxt.extend(
                        (value, f"{where}/{key.replace('~', '~0').replace('/', '~1')}") for key, value in item.items()
                    )
                elif isinstance(item, list):
                    nxt.extend((value, f"{where}/{index}") for index, value in enumerate(item))
            elif isinstance(item, dict):
                if segment in item:
                    nxt.append((item[segment], f"{where}/{raw}"))
            elif isinstance(item, list) and segment.isdigit() and int(segment) < len(item):
                nxt.append((item[int(segment)], f"{where}/{segment}"))
        found = nxt
    return found


def read_metric(source: EntryMetricSource, output_dir: Path) -> tuple[float | None, list[dict[str, Any]], str]:
    """(value, every value with its file, pointer and digest, why it could not be read)."""
    relative = source.file.replace("\\", "/")
    path = output_dir.joinpath(*relative.split("/"))
    if not path.is_file():
        return None, [], f"{source.file} was not written"
    try:
        data = path.read_bytes()
        document = json.loads(data.decode("utf-8"))
    except (OSError, ValueError) as error:
        return None, [], f"{source.file} cannot be read: {error}"
    digest = hashlib.sha256(data).hexdigest()
    found = [
        {"value": item, "file": source.file, "pointer": where, "sha256": digest}
        for item, where in resolve_pointer(document, source.pointer)
        if isinstance(item, (int, float)) and not isinstance(item, bool)
    ]
    if not found:
        return None, [], f"{source.file}{source.pointer or ''} holds no number"
    numbers = [float(item["value"]) for item in found]
    if source.aggregate == "each":
        return None, found, ""
    if source.aggregate == "max":
        return max(numbers), found, ""
    if source.aggregate == "min":
        return min(numbers), found, ""
    return sum(numbers) / len(numbers), found, ""


def success_of(entry: EntryDescriptor, exit_code: int, output_dir: Path) -> tuple[bool, str]:
    """Whether a finished run is the experiment it should have been, and why not."""
    if exit_code != entry.success.exit_code:
        return False, f"the entry exited with code {exit_code}, expected {entry.success.exit_code}"
    missing = []
    for pattern in entry.success.files:
        if not next(output_dir.glob(pattern.replace("\\", "/")), None):
            missing.append(pattern)
    if missing:
        return False, "the entry exited with code 0 but wrote none of: " + ", ".join(missing)
    return True, ""


def artifact_paths(entry: EntryDescriptor, output_dir: Path) -> dict[str, list[str]]:
    """For each declared artifact group, the files that exist (relative to the outputs folder)."""
    groups: dict[str, list[str]] = {}
    for group in entry.artifacts:
        found: set[str] = set()
        for pattern in group.paths:
            for path in sorted(output_dir.glob(pattern.replace("\\", "/"))):
                if path.is_file():
                    found.add(path.relative_to(output_dir).as_posix())
        groups[group.id] = sorted(found)
    return groups


def iter_files(root: Path, limit: int, *, except_paths: Collection[str] = ()) -> tuple[list[tuple[str, int]], bool]:
    """Up to ``limit`` files under ``root`` as (relative path, size), and whether there were more.

    Bytecode caches are left out: a sandboxed entry may mirror a whole environment's worth of
    ``.pyc`` files into each of its folders, and nobody opens those on purpose. The walk stops
    as soon as the limit is reached, however large the tree is."""
    found: list[tuple[str, int]] = []
    if limit <= 0:
        return found, False
    base = root.resolve()
    for folder, dirs, files in os.walk(base):
        dirs[:] = sorted(name for name in dirs if name != "__pycache__")
        for name in sorted(files):
            if name.endswith(CACHE_SUFFIXES):
                continue
            path = Path(folder, name)
            try:
                if path.is_symlink() or not path.is_file():
                    continue
                relative = path.relative_to(base).as_posix()
                size = path.stat().st_size
            except OSError:
                continue
            if relative in except_paths:
                continue
            if len(found) >= limit:
                return found, True
            found.append((relative, size))
    return found, False


def list_artifacts(
    entry: EntryDescriptor, output_dir: Path, limit: int
) -> tuple[list[tuple[str, int]], bool, dict[str, list[str]]]:
    """The files of a run's output folder worth listing, and the declared groups they belong to.

    What the entry declared comes first, so it is listed however many other files there are;
    the rest of the folder follows up to ``limit`` files in all."""
    groups = artifact_paths(entry, output_dir)
    found: list[tuple[str, int]] = []
    seen: set[str] = set()
    for names in groups.values():
        for name in names:
            try:
                size = output_dir.joinpath(*name.split("/")).stat().st_size
            except OSError:
                continue
            if len(found) >= limit:
                return found, True, groups
            seen.add(name)
            found.append((name, size))
    rest, more = iter_files(output_dir, limit - len(found), except_paths=seen)
    return found + rest, more, groups

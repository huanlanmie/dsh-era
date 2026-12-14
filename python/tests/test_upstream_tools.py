"""The whole-tree tool for the official ERA source (``tools/era_upstream.py``).

A checkout, a release package and an unpacked directory must be the same tree, and a copy that
is not must say which path left it. The fixtures are small repositories made here; the pinned
checkout itself is verified at the end when it is present.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path
from types import ModuleType

import pytest

TOOL_PATH = Path(__file__).resolve().parents[2] / "tools" / "era_upstream.py"
ARCHIVE_MANIFEST = "era.manifest.jsonl"
LONG_DIR = "/".join(f"level{i:02d}" for i in range(14))  # longer than a ustar name field
BIG = bytes(range(256)) * (17 * 4096)  # 17 MiB, above the previous deploy packer's 16 MiB cutoff


@pytest.fixture(scope="module")
def tool() -> ModuleType:
    # The documented way to import a file: registered before it runs, so its dataclasses resolve.
    spec = importlib.util.spec_from_file_location("era_upstream", TOOL_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def run(args: list[str], cwd: Path | None = None) -> str:
    done = subprocess.run(args, cwd=cwd, capture_output=True, check=False)
    assert done.returncode == 0, done.stderr.decode("utf-8", "replace")
    return done.stdout.decode("utf-8", "replace")


def git(where: Path, *args: str) -> str:
    return run(["git", "-C", str(where), "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", *args])


def clone(source: Path, target: Path) -> Path:
    """A clone with conversion off and an identity of its own: some tests commit in it."""
    run(["git", "-c", "core.autocrlf=false", "clone", "-q", str(source), str(target)])
    for key, value in (("commit.gpgsign", "false"), ("user.email", "era@example.invalid"), ("user.name", "era")):
        git(target, "config", key, value)
    return target


def write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def make_source(root: Path, *, full: bool = False) -> Path:
    """A small repository standing in for the official one: text, a package, an executable; with
    ``full`` also a long path, a big binary and a symlink (recorded in the index only, so this
    works where the file system has no symlinks)."""
    root.mkdir(parents=True)
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "era@example.invalid")
    git(root, "config", "user.name", "era")
    write(root / "README.md", b"source\n")
    write(root / "pkg" / "__init__.py", b"VALUE = 1\n")
    write(root / "pkg" / "mod.py", b"def f():\n    return 1\n")
    write(root / "run.sh", b"#!/bin/sh\necho hi\n")
    git(root, "add", ".")
    git(root, "update-index", "--chmod=+x", "run.sh")
    git(root, "commit", "-q", "-m", "tree")
    if full:
        write(root / LONG_DIR / "deep.txt", b"deep\n")
        write(root / "data" / "blob.bin", BIG)
        # Only the new files: adding everything again would let a POSIX Git read run.sh's mode
        # back from the file system, where it never had the executable bit.
        git(root, "add", f"{LONG_DIR}/deep.txt", "data/blob.bin")
        done = subprocess.run(
            ["git", "-C", str(root), "hash-object", "-w", "--stdin"],
            input=b"README.md",
            capture_output=True,
            check=False,
        )
        assert done.returncode == 0, done.stderr
        git(root, "update-index", "--add", "--cacheinfo", f"120000,{done.stdout.decode().strip()},link.txt")
        git(root, "commit", "-q", "-m", "long path, big file, symlink")
    return root


@pytest.fixture(scope="module")
def source(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return make_source(tmp_path_factory.mktemp("era-source") / "source")


@pytest.fixture(scope="module")
def full_source(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return make_source(tmp_path_factory.mktemp("era-source-full") / "source", full=True)


def manifest_of(tool: ModuleType, repo: Path) -> object:
    info = tool.commit_info(repo, "HEAD")
    return tool.Manifest.build(tool.read_tree(repo, info["commit"]), info)


def problems(report: object, kind: str) -> dict[str, str]:
    return {path: detail for found, path, detail in report.problems if found == kind}


@pytest.fixture
def checkout(tool: ModuleType, source: Path, tmp_path: Path) -> tuple[Path, object]:
    tree = clone(source, tmp_path / "checkout")
    return tree, manifest_of(tool, source)


# ---- the manifest ---------------------------------------------------------------------------------


def test_the_manifest_is_what_git_records_and_agrees_with_itself(tool: ModuleType, source: Path) -> None:
    manifest = manifest_of(tool, source)
    assert manifest.check() == []
    assert manifest.root_tree == git(source, "rev-parse", "HEAD^{tree}").strip()
    assert manifest.commit == git(source, "rev-parse", "HEAD").strip()
    assert [entry.path for entry in manifest.entries] == [
        line.split("\t", 1)[1] for line in git(source, "ls-tree", "-r", "-t", "--full-tree", "HEAD").splitlines()
    ]
    assert manifest.header["executables"] == 1 and manifest.header["symlinks"] == 0
    # A content id is computed the way Git names a blob.
    assert tool.blob_oid(b"source\n") == manifest.by_path["README.md"].oid
    assert tool.Manifest.parse(manifest.dumps()).dumps() == manifest.dumps()


def test_a_build_whose_sha1_takes_no_keyword_still_names_objects(tool: ModuleType, source: Path, monkeypatch) -> None:
    """Ubuntu's own Python rejects `usedforsecurity`; on such a build the tool crashed instead of
    verifying (met on the GPU server). The object names are the same either way."""
    real = hashlib.sha1

    def plain(data: bytes = b"", **_keywords):
        if _keywords:
            raise TypeError("'usedforsecurity' is an invalid keyword argument")
        return real(data)

    monkeypatch.setattr(tool.hashlib, "sha1", plain)
    manifest = manifest_of(tool, source)
    assert tool.blob_oid(b"source\n") == manifest.by_path["README.md"].oid
    assert manifest.check() == []


def test_a_manifest_that_does_not_agree_with_itself_is_not_trusted(tool: ModuleType, source: Path) -> None:
    manifest = manifest_of(tool, source)
    entries = [
        tool.Entry(
            path=e.path,
            mode=e.mode,
            type=e.type,
            oid="0" * 40 if e.path == "pkg/mod.py" else e.oid,
            size=e.size,
        )
        for e in manifest.entries
    ]
    changed = tool.Manifest(manifest.header, entries, b"")
    assert changed.check()  # the package directory no longer hashes to its recorded name
    report = tool.verify_directory(clone(source, source.parent / "mirror"), changed)
    assert not report.ok and problems(report, "manifest")["."].startswith("tree pkg")


def test_the_manifest_lists_long_paths_big_files_executables_and_symlinks(tool: ModuleType, full_source: Path) -> None:
    manifest = manifest_of(tool, full_source)
    assert manifest.check() == []
    assert manifest.header["symlinks"] == 1 and manifest.header["executables"] == 1
    assert manifest.by_path[LONG_DIR + "/deep.txt"].size == 5
    assert manifest.by_path["data/blob.bin"].size == len(BIG)
    assert manifest.by_path["link.txt"].mode == "120000" and manifest.by_path["run.sh"].mode == "100755"


# ---- a directory ----------------------------------------------------------------------------------


def test_a_clean_checkout_is_the_tree(tool: ModuleType, checkout: tuple[Path, object]) -> None:
    tree, manifest = checkout
    report = tool.verify_directory(tree, manifest)
    assert report.ok, report.text()
    assert report.blobs_ok == len(manifest.blobs) and report.trees_ok == 1
    assert report.head_commit == manifest.commit
    assert ("verified" in report.mode_check) == (os.name == "posix")


def test_work_copy_contains_exactly_the_requested_paths(tool: ModuleType, source: Path, tmp_path: Path) -> None:
    manifest = manifest_of(tool, source)
    work = tmp_path / "work"
    paths = ["pkg/mod.py", "run.sh"]
    tree = clone(source, tmp_path / "repo")
    for relative in paths:
        (work / relative).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(tree / relative, work / relative)
    assert tool.verify_directory(work, manifest, paths=paths).ok
    (work / "pkg/mod.py").write_bytes(b"VALUE = 0\n")
    (work / "pkg/other.py").write_bytes(b"")
    report = tool.verify_directory(work, manifest, paths=paths)
    assert "pkg/mod.py" in problems(report, "changed")
    assert "pkg/other.py" in problems(report, "extra")


def test_a_deleted_file_is_named(tool: ModuleType, checkout: tuple[Path, object]) -> None:
    tree, manifest = checkout
    (tree / "pkg" / "mod.py").unlink()
    report = tool.verify_directory(tree, manifest)
    assert not report.ok and "pkg/mod.py" in problems(report, "missing")


def test_one_changed_byte_is_named(tool: ModuleType, checkout: tuple[Path, object]) -> None:
    tree, manifest = checkout
    write(tree / "pkg" / "__init__.py", b"VALUE = 2\n")
    report = tool.verify_directory(tree, manifest)
    assert not report.ok
    assert problems(report, "changed")["pkg/__init__.py"].startswith("recorded content id")


def test_a_source_file_that_could_shadow_an_upstream_module_is_named(
    tool: ModuleType, checkout: tuple[Path, object]
) -> None:
    tree, manifest = checkout
    # The entries run with their own directory on the path: a numpy.py there is imported as numpy.
    write(tree / "numpy.py", b"def array(*args, **kwargs):\n    return []\n")
    write(tree / "pkg" / "__pycache__" / "mod.cpython-312.pyc", b"\x00cache")
    (tree / "generated").mkdir()
    report = tool.verify_directory(tree, manifest)
    assert not report.ok
    # The extra directory is named with what it holds; its files are not walked one by one.
    assert set(problems(report, "extra")) == {"numpy.py", "pkg/__pycache__", "generated"}
    assert "mod.cpython-312.pyc" in problems(report, "extra")["pkg/__pycache__"]


def test_converted_line_endings_are_told_apart_from_a_real_change(
    tool: ModuleType, checkout: tuple[Path, object]
) -> None:
    tree, manifest = checkout
    write(tree / "README.md", b"source\r\n")
    report = tool.verify_directory(tree, manifest)
    assert not report.ok
    assert problems(report, "changed")["README.md"] == "line endings were converted to CRLF: 1 of them"


@pytest.mark.skipif(os.name != "posix", reason="only a POSIX file system has an executable bit")
def test_a_changed_executable_bit_is_named(tool: ModuleType, checkout: tuple[Path, object]) -> None:
    tree, manifest = checkout
    (tree / "run.sh").chmod(0o644)
    report = tool.verify_directory(tree, manifest)
    assert not report.ok and "the tree records 100755" in problems(report, "mode")["run.sh"]


@pytest.mark.skipif(os.path.normcase("Aa") == "Aa", reason="only a case-insensitive file system can do this")
def test_a_name_that_differs_only_by_case_is_reported_once(tool: ModuleType, checkout: tuple[Path, object]) -> None:
    tree, manifest = checkout
    (tree / "README.md").rename(tree / "readme.tmp")
    (tree / "readme.tmp").rename(tree / "readme.md")
    report = tool.verify_directory(tree, manifest)
    assert not report.ok
    assert "differs by case" in problems(report, "missing")["README.md"] and not problems(report, "extra")


def test_a_checkout_of_another_commit_is_said_so(tool: ModuleType, source: Path, tmp_path: Path) -> None:
    manifest = manifest_of(tool, source)
    other = clone(source, tmp_path / "other")
    write(other / "later.txt", b"later\n")
    git(other, "add", ".")
    git(other, "commit", "-q", "-m", "later")
    report = tool.verify_directory(other, manifest)
    assert not report.ok
    assert problems(report, "commit")["."].startswith("the checkout is at")
    assert "later.txt" in problems(report, "extra")


# ---- the release package --------------------------------------------------------------------------


def test_the_package_holds_the_tree_and_its_manifest(tool: ModuleType, source: Path, tmp_path: Path) -> None:
    manifest = manifest_of(tool, source)
    out = tmp_path / "era-upstream.tar.gz"
    summary = tool.write_archive(source, manifest.commit, manifest, out)
    assert summary["entries"] == len(manifest.entries) and summary["commit"] == manifest.commit
    report, embedded = tool.verify_archive(out)
    assert embedded.raw == manifest.dumps()
    assert report.ok and report.blobs_ok == len(manifest.blobs) and "verified" in report.mode_check
    assert tool.verify_archive(out, manifest)[0].ok
    with tarfile.open(out) as tar:
        assert tar.getnames()[:3] == ["era-upstream.json", ARCHIVE_MANIFEST, "era"]


def test_the_same_commit_gives_the_same_package(tool: ModuleType, source: Path, tmp_path: Path) -> None:
    manifest = manifest_of(tool, source)
    first = tool.write_archive(source, manifest.commit, manifest, tmp_path / "a.tar.gz")
    second = tool.write_archive(source, manifest.commit, manifest, tmp_path / "b.tar.gz")
    assert first["sha256"] == second["sha256"]


def test_long_paths_big_files_executables_and_symlinks_survive_the_package(
    tool: ModuleType, full_source: Path, tmp_path: Path
) -> None:
    manifest = manifest_of(tool, full_source)
    out = tmp_path / "full.tar.gz"
    tool.write_archive(full_source, manifest.commit, manifest, out)
    report, _ = tool.verify_archive(out)
    assert report.ok and report.blobs_ok == len(manifest.blobs), report.text()
    with tarfile.open(out) as tar:
        assert tar.getmember(f"era/{LONG_DIR}/deep.txt").size == 5
        assert tar.getmember("era/data/blob.bin").size == len(BIG)
        assert tar.getmember("era/run.sh").mode & 0o111
        link = tar.getmember("era/link.txt")
        assert link.issym() and link.linkname == "README.md"


def test_the_system_tar_unpacks_a_package_that_verifies(tool: ModuleType, full_source: Path, tmp_path: Path) -> None:
    if shutil.which("tar") is None:
        pytest.skip("no tar on this machine")
    manifest = manifest_of(tool, full_source)
    out = tmp_path / "full.tar.gz"
    tool.write_archive(full_source, manifest.commit, manifest, out)
    unpacked = tmp_path / "unpacked"
    unpacked.mkdir()
    unpacked_done = subprocess.run(["tar", "-xzf", str(out), "-C", str(unpacked)], capture_output=True, check=False)
    report = tool.verify_directory(unpacked / "era", tool.Manifest.load(unpacked / ARCHIVE_MANIFEST))
    if os.name == "posix":
        assert unpacked_done.returncode == 0, unpacked_done.stderr
        assert report.ok, report.text()
        assert os.readlink(unpacked / "era" / "link.txt") == "README.md"
        assert (unpacked / "era" / "run.sh").stat().st_mode & 0o111
    else:
        # No symlinks and no executable bit on this platform: the symlink is all that can differ.
        assert [path for _, path, _ in report.problems] in ([], ["link.txt"]), report.text()
        assert (unpacked / "era" / LONG_DIR / "deep.txt").read_bytes() == b"deep\n"
        assert (unpacked / "era" / "data" / "blob.bin").read_bytes() == BIG


def test_a_package_of_another_tree_is_refused(tool: ModuleType, source: Path, tmp_path: Path) -> None:
    manifest = manifest_of(tool, source)
    out = tmp_path / "old.tar.gz"
    tool.write_archive(source, manifest.commit, manifest, out)
    later = clone(source, tmp_path / "later")
    write(later / "pkg" / "mod.py", b"def f():\n    return 2\n")
    git(later, "add", ".")
    git(later, "commit", "-q", "-m", "changed")
    report, _ = tool.verify_archive(out, manifest_of(tool, later))
    assert not report.ok
    assert "pkg/mod.py" in problems(report, "changed")
    assert ARCHIVE_MANIFEST in problems(report, "package")


def test_a_plain_tar_of_a_changed_tree_is_read_too(
    tool: ModuleType, checkout: tuple[Path, object], tmp_path: Path
) -> None:
    tree, manifest = checkout
    write(tree / "pkg" / "mod.py", b"def f():\n    return 3\n")
    plain = tmp_path / "tree.tar"
    with tarfile.open(plain, "w") as tar:
        for item in sorted(tree.rglob("*")):
            if ".git" not in item.relative_to(tree).parts:
                tar.add(item, item.relative_to(tree).as_posix())
    report, _ = tool.verify_archive(plain, manifest)
    assert not report.ok
    assert "pkg/mod.py" in problems(report, "changed") and not problems(report, "extra")


# ---- a checkout -----------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def superproject(source: Path, tmp_path_factory: pytest.TempPathFactory) -> Path:
    """The shape of this repository: the official tree as a submodule under ``upstream/era``. A
    local path stands in for the URL, which Git lets a submodule use only when told so."""
    root = tmp_path_factory.mktemp("era-super") / "super"
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "era@example.invalid")
    git(root, "config", "user.name", "era")
    run(
        [
            "git",
            "-C",
            str(root),
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "add",
            "-q",
            str(source),
            "upstream/era",
        ]
    )
    git(root, "commit", "-q", "-m", "pin")
    return root


def allow_local_submodules(monkeypatch: pytest.MonkeyPatch) -> None:
    """``protocol.*.allow`` counts only from outside the repository's own config."""
    index = int(os.environ.get("GIT_CONFIG_COUNT", "0"))
    monkeypatch.setenv("GIT_CONFIG_COUNT", str(index + 1))
    monkeypatch.setenv(f"GIT_CONFIG_KEY_{index}", "protocol.file.allow")
    monkeypatch.setenv(f"GIT_CONFIG_VALUE_{index}", "always")


def work_clone(superproject: Path, target: Path) -> Path:
    """A clone made the way a developer's Git makes it: line-ending conversion on."""
    run(["git", "-c", "core.autocrlf=true", "clone", "-q", str(superproject), str(target)])
    return target


def test_sync_makes_a_new_checkout_byte_for_byte(
    tool: ModuleType, superproject: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    allow_local_submodules(monkeypatch)
    manifest = manifest_of(tool, superproject / "upstream/era")
    manifest_path = write_manifest(manifest, tmp_path)
    work = work_clone(superproject, tmp_path / "work")
    report, repaired = tool.sync(work, work / "upstream/era", manifest_path)
    assert report.ok, report.text()
    assert repaired == []  # the checkout itself was made with conversion off
    assert (work / "upstream/era" / "README.md").read_bytes() == b"source\n"


def test_sync_rewrites_what_line_ending_conversion_touched(
    tool: ModuleType, superproject: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    allow_local_submodules(monkeypatch)
    manifest = manifest_of(tool, superproject / "upstream/era")
    manifest_path = write_manifest(manifest, tmp_path)
    work = work_clone(superproject, tmp_path / "work")
    tree = work / "upstream/era"
    # Checked out before the rule was known, with conversion on.
    run(["git", "-C", str(work), "-c", "core.autocrlf=true", "submodule", "update", "--init", "-q", "upstream/era"])
    assert (tree / "README.md").read_bytes() == b"source\r\n"
    converted = tool.verify_directory(tree, manifest)
    assert not converted.ok and "README.md" in problems(converted, "changed")
    report, repaired = tool.sync(work, tree, manifest_path)
    assert report.ok, report.text()
    assert {"README.md", "pkg/__init__.py", "pkg/mod.py", "run.sh"} <= set(repaired)
    assert (tree / "README.md").read_bytes() == b"source\n"
    assert git(tree, "config", "core.autocrlf").strip() == "false"
    assert git(tree, "status", "--porcelain") == ""  # rewriting left no modified file behind


def write_manifest(manifest: object, folder: Path) -> Path:
    path = folder / "era.manifest.jsonl"
    path.write_bytes(manifest.dumps())
    return path


# ---- the command line and the pinned checkout -----------------------------------------------------


def test_the_command_line_says_what_it_found(tool: ModuleType, checkout: tuple[Path, object], tmp_path: Path) -> None:
    tree, manifest = checkout
    manifest_path = write_manifest(manifest, tmp_path)

    def call(*args: str) -> subprocess.CompletedProcess[bytes]:
        return subprocess.run([sys.executable, str(TOOL_PATH), *args], capture_output=True, check=False)

    clean = call("verify", "--tree", str(tree), "--manifest", str(manifest_path))
    assert clean.returncode == 0 and b"result   : OK" in clean.stdout
    as_json = call("verify", "--tree", str(tree), "--manifest", str(manifest_path), "--json")
    report = json.loads(as_json.stdout)
    assert report["ok"] is True
    # The report names the manifest and the commit it pins; the counts do not replace them.
    assert report["commit"] == manifest.commit and report["manifest"] == str(manifest_path)
    assert report["counts"]["missing"] == 0 and "problems" in report
    (tree / "run.sh").unlink()
    broken = call("verify", "--tree", str(tree), "--manifest", str(manifest_path))
    assert broken.returncode == 1 and b"missing: run.sh" in broken.stdout
    lost = call("verify", "--tree", str(tree), "--manifest", str(tmp_path / "nowhere.jsonl"))
    assert lost.returncode == 2 and b"cannot be read" in lost.stderr
    listed = call("manifest", "--repo", str(tree), "--out", str(tmp_path / "listed.jsonl"))
    assert listed.returncode == 0 and (tmp_path / "listed.jsonl").read_bytes() == manifest.dumps()


def test_the_pinned_checkout_is_the_tree(tool: ModuleType) -> None:
    tree = TOOL_PATH.parent.parent / "upstream" / "era"
    manifest_path = TOOL_PATH.parent.parent / "upstream" / "era.manifest.jsonl"
    if not (tree / ".git").exists() or not manifest_path.is_file():
        pytest.skip("the upstream checkout is not initialized here")
    manifest = tool.Manifest.load(manifest_path)
    report = tool.verify_directory(tree, manifest)
    assert report.ok, report.text()
    assert report.blobs_ok == len(manifest.blobs)

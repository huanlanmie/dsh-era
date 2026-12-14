"""Build the same self-contained deployment bundle for the dashboard and SSH CLI."""

from __future__ import annotations

import argparse
import hashlib
import os
import tarfile
import tempfile
from pathlib import Path

import era_upstream as upstream

APP_FILES = (
    "python/pyproject.toml",
    "python/uv.lock",
    "python/src",
    "examples/scripted",
    "tasks",
    "entries",
    "deploy/switch_service.py",
    "tools/era_upstream.py",
    "upstream/era.manifest.jsonl",
)
EXCLUDED = {".venv", "__pycache__", ".git", "node_modules", "runs", "logs"}


def app_file(member: tarfile.TarInfo) -> tarfile.TarInfo | None:
    if EXCLUDED.intersection(member.name.split("/")):
        return None
    return member


def build_bundle(root: Path, destination: Path) -> str:
    manifest = upstream.Manifest.load(root / "upstream/era.manifest.jsonl")
    archive = root / "upstream/dist" / f"era-upstream-{manifest.commit[:12]}.tar.gz"
    with tempfile.TemporaryDirectory(dir=destination.parent) as scratch:
        if not archive.is_file():
            archive = Path(scratch) / "official.tar.gz"
            upstream.write_archive(root / "upstream/era", manifest.commit, manifest, archive)
        report, _ = upstream.verify_archive(archive, manifest)
        if not report.ok:
            raise upstream.ToolError(report.text())
        # Keep the verified archive intact. Its PAX headers carry the original paths and modes.
        bundle = Path(scratch) / "app.tgz"
        with tarfile.open(bundle, "w:gz", compresslevel=1, format=tarfile.PAX_FORMAT) as tar:
            for name in APP_FILES:
                tar.add(root / name, arcname=name, filter=app_file)
            tar.add(archive, arcname="upstream/era.tar.gz")
        digest = hashlib.sha256()
        with bundle.open("rb") as stream:
            while chunk := stream.read(1024 * 1024):
                digest.update(chunk)
        os.replace(bundle, destination)
    return digest.hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        print(build_bundle(upstream.REPO_ROOT, args.out.resolve()))
    except (OSError, tarfile.TarError, upstream.ToolError) as exc:
        parser.exit(1, f"Cannot package ERA: {exc}\n")

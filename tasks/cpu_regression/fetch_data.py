#!/usr/bin/env python
"""Fetch the data of the cpu_regression task from the pinned ERA commit and verify it.

The data is not committed (3.6 MB): run this once after cloning.

    python tasks/cpu_regression/fetch_data.py
"""

from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

ERA_COMMIT = "012c2d3957a3a6a249af2bbeeae53bbbd2182558"
BASE_URL = f"https://raw.githubusercontent.com/google-research/era/{ERA_COMMIT}/implementation/data/playground-series-s3e1"
# sha256 of every file at that commit.
FILES = {
    "train.csv": "043cce98df4225f4527565e6b949f95212e3eace85a49c0272bc6871d812491a",
}
DATA_DIR = Path(__file__).resolve().parent / "data"


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    for name, expected in FILES.items():
        target = DATA_DIR / name
        if target.is_file() and _sha256(target) == expected:
            print(f"{name}: already present and verified")
            continue
        print(f"{name}: downloading from ERA@{ERA_COMMIT[:8]} ...")
        with urllib.request.urlopen(f"{BASE_URL}/{name}", timeout=120) as response:  # noqa: S310 - fixed https host
            payload = response.read()
        digest = hashlib.sha256(payload).hexdigest()
        if digest != expected:
            print(f"{name}: checksum mismatch (got {digest}, expected {expected}); nothing written", file=sys.stderr)
            return 1
        target.write_bytes(payload)
        print(f"{name}: written ({len(payload)} bytes)")
    return 0


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


if __name__ == "__main__":
    raise SystemExit(main())

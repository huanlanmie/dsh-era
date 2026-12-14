"""A stand-in for an original entry, for the tests: it gives back exactly what it was given.

    python echo_entry.py <output.json> [argument ...]

The record holds every argument as its UTF-8 bytes in hex with a digest, the standard input
the same way, the digest of every argument that names a file, the working directory and the
NAMES of the environment variables (never their values), so a test compares bytes and not
what a console made of them.
"""

import hashlib
import json
import os
import sys


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _file_digest(path: str) -> dict | None:
    try:
        with open(path, "rb") as handle:
            data = handle.read()
    except OSError:
        return None
    return {"sha256": _digest(data), "size": len(data)}


def main() -> int:
    output = sys.argv[1]
    arguments = sys.argv[2:]
    stdin = sys.stdin.buffer.read()
    files = {}
    for argument in arguments:
        found = _file_digest(argument)
        if found is not None:
            files[argument] = found
    record = {
        "argv_hex": [argument.encode("utf-8", "surrogateescape").hex() for argument in arguments],
        "argv_sha256": [_digest(argument.encode("utf-8", "surrogateescape")) for argument in arguments],
        "stdin_hex": stdin.hex(),
        "stdin_sha256": _digest(stdin),
        "stdin_size": len(stdin),
        "files": files,
        "cwd": os.getcwd(),
        "env_names": sorted(os.environ),
        "marker": os.environ.get("ERA_UPSTREAM_RUN_ID"),
        "python": sys.executable,
    }
    with open(output, "w", encoding="utf-8") as handle:
        json.dump(record, handle, indent=2)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

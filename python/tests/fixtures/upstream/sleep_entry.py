"""A stand-in entry that keeps running, for the stop tests.

    python sleep_entry.py <state.json> [--child]

Writes its pid (and its child's, with ``--child``) to the state file, says so on stdout and
then sleeps. The tests stop it through the service and check that nothing of it is left.
"""

import json
import os
import subprocess
import sys
import time


def main() -> int:
    state = {"pid": os.getpid(), "child_pid": None}
    if "--child" in sys.argv:
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
        state["child_pid"] = child.pid
    with open(sys.argv[1], "w", encoding="utf-8") as handle:
        json.dump(state, handle)
    print(f"sleep_entry started pid {os.getpid()} child {state['child_pid']}", flush=True)
    time.sleep(600)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""A stand-in entry that keeps running, for the stop tests.

    python sleep_entry.py <state.json> [--child] [--orphan]

Writes its pid (and its child's, with ``--child``) to the state file, says so on stdout and
then sleeps. With ``--orphan`` it also leaves behind a grandchild that nothing in the process
table points at: a child of the entry starts it in a session of its own and is gone before the
entry goes on, so only the run's marker in its environment tells whose it is. The tests stop
the entry through the service and check that nothing of it is left, that one included.
"""

import json
import os
import subprocess
import sys
import time


def _leave_an_orphan(pid_file: str) -> int:
    """Starts a sleeper that outlives this process's place in the tree, then exits at once."""
    code = f"import os, time; open({pid_file!r}, 'w').write(str(os.getpid())); time.sleep(600)"
    subprocess.Popen([sys.executable, "-c", code], start_new_session=True)
    return 0


def main() -> int:
    if "--leave-an-orphan" in sys.argv:
        return _leave_an_orphan(sys.argv[1])
    state = {"pid": os.getpid(), "child_pid": None, "orphan_pid": None}
    if "--child" in sys.argv:
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
        state["child_pid"] = child.pid
    if "--orphan" in sys.argv:
        pid_file = sys.argv[1] + ".orphan"
        subprocess.run([sys.executable, __file__, pid_file, "--leave-an-orphan"], check=True)
        while not os.path.exists(pid_file):
            time.sleep(0.05)
        with open(pid_file, encoding="utf-8") as handle:
            state["orphan_pid"] = int(handle.read())
    # In place at once, so a reader never sees half of it.
    with open(sys.argv[1] + ".tmp", "w", encoding="utf-8") as handle:
        json.dump(state, handle)
    os.replace(sys.argv[1] + ".tmp", sys.argv[1])
    print(f"sleep_entry started pid {os.getpid()} child {state['child_pid']}", flush=True)
    time.sleep(600)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

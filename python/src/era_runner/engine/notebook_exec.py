"""Executes a notebook in place (template ``notebook``), one progress line per code cell.

Started by the engine as a subprocess of its own:

    python -m era_runner.engine.notebook_exec <notebook.ipynb> <executed.ipynb> <timeout seconds>

``-1`` means no time limit (the engine's own limit still applies). Needs the ``notebook``
extra of era-runner on the machine that runs it (``nbclient``, ``nbformat``, ``ipykernel``).
"""

from __future__ import annotations

import sys
from pathlib import Path

from era_runner.engine import runtime

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_USAGE = 2


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 3:
        print(__doc__, file=sys.stderr)
        return EXIT_USAGE
    source, target, timeout = Path(args[0]), Path(args[1]), int(args[2])
    try:
        import nbformat
        from nbclient import NotebookClient
        from nbclient.exceptions import CellExecutionError
    except ImportError as error:
        print(f"the notebook template needs the 'notebook' extra: {error}", file=sys.stderr)
        return EXIT_FAILED

    notebook = nbformat.read(str(source), as_version=4)
    client = NotebookClient(notebook, timeout=timeout if timeout >= 0 else None, kernel_name="python3")
    cells = [index for index, cell in enumerate(notebook.cells) if cell.cell_type == "code"]
    try:
        # One kernel for the whole notebook, cells in order: names defined earlier stay visible.
        with client.setup_kernel():
            for done, index in enumerate(cells, start=1):
                runtime.report_progress(epoch=done, epochs=len(cells))
                client.execute_cell(notebook.cells[index], index)
    except CellExecutionError as error:
        print(error, file=sys.stderr)
        return EXIT_FAILED
    target.parent.mkdir(parents=True, exist_ok=True)
    nbformat.write(notebook, str(target))
    print(f"executed {len(cells)} cells -> {target}")
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())

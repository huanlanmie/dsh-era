"""A stand-in entry that writes results the way a real one does, for the reading tests.

    python result_entry.py --out <output_dir> [--exit N] [--no-files] [--best SCORE]

Writes ``report.json`` (three replicas with a best training score each, and the best node),
``status.json`` and ``replica_N/best.py`` under the output folder, then exits with the code
it was given (0 unless ``--exit`` says otherwise). ``--no-files`` writes nothing: an entry
that ends well but produced no results.
"""

import argparse
import json
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--exit", type=int, default=0)
    parser.add_argument("--no-files", action="store_true")
    parser.add_argument("--best", type=float, default=0.62)
    args = parser.parse_args()
    if not args.no_files:
        scores = [round(args.best - 0.02, 6), args.best, round(args.best - 0.05, 6)]
        output = Path(args.out)
        output.mkdir(parents=True, exist_ok=True)
        replicas = []
        for index, score in enumerate(scores, start=1):
            folder = output / f"replica_{index}"
            folder.mkdir(exist_ok=True)
            program = f"# best program of replica {index}\nSCORE = {score}\n"
            (folder / "best.py").write_text(program, encoding="utf-8")
            replicas.append(
                {
                    "replica": index,
                    "nodes": 200,
                    "successful_nodes": 195,
                    "best_node": 100 + index,
                    "best_training_score": score,
                }
            )
        report = {"settings": {"model": "stand-in", "nodes": 200}, "replicas": replicas}
        (output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        (output / "status.json").write_text(json.dumps({"status": "complete"}), encoding="utf-8")
    return args.exit


if __name__ == "__main__":
    raise SystemExit(main())

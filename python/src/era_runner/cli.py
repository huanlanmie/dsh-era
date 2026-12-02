"""Command line of era-runner: ``run`` one search, ``serve`` the HTTP service, ``list`` and ``show`` runs."""

from __future__ import annotations

import argparse
import os
from collections.abc import Sequence
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as package_version
from pathlib import Path

from era_runner import __version__
from era_runner.engine.generators import generator_kind_from_env

# 18765 rather than a common dev port: the default must not collide with other local services.
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 18765


def _version() -> str:
    try:
        return package_version("era-runner")
    except PackageNotFoundError:
        return __version__


def _runs_dir(value: Path | None) -> Path:
    return Path(value or os.environ.get("ERA_RUNS_DIR") or "runs").resolve()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="era", description="ERA (Flat UCB tree search) runner for the dsh-era plugin."
    )
    parser.add_argument("--version", action="version", version=f"era-runner {_version()}")
    commands = parser.add_subparsers(dest="command", required=True, metavar="COMMAND")

    run = commands.add_parser("run", help="run one search in the foreground")
    run.add_argument("task", help="path to a task.yaml")
    run.add_argument("--iterations", type=int, help="override search.num_iterations")
    run.add_argument("--label", default="", help="a free-text label stored with the run")
    run.add_argument("--generator", choices=["openai", "scripted"], default="openai", help="default: openai")
    run.add_argument(
        "--scripted",
        nargs="+",
        type=Path,
        metavar="PROGRAM",
        help="with --generator scripted: the programs to hand out, in order",
    )
    run.add_argument("--runs-dir", type=Path, default=None, help="default: $ERA_RUNS_DIR or ./runs")
    run.add_argument("--quiet", action="store_true", help="print only the final result")

    serve = commands.add_parser("serve", help="start the HTTP service")
    serve.add_argument("--host", default=DEFAULT_HOST)
    serve.add_argument("--port", type=int, default=DEFAULT_PORT)
    serve.add_argument("--tasks-dir", type=Path, default=None, help="default: $ERA_TASKS_DIR or ./tasks")
    serve.add_argument(
        "--user-tasks-dir",
        type=Path,
        default=None,
        help="where tasks created in the dashboard are written (default: $ERA_USER_TASKS_DIR, else the tasks dir)",
    )
    serve.add_argument(
        "--synced-tasks-dir",
        type=Path,
        default=None,
        help="where copies pushed from other targets go (default: $ERA_SYNCED_TASKS_DIR, else 'tasks-synced' "
        "beside the user tasks dir)",
    )
    serve.add_argument("--runs-dir", type=Path, default=None, help="default: $ERA_RUNS_DIR or ./runs")

    listing = commands.add_parser("list", help="list runs")
    listing.add_argument("--runs-dir", type=Path, default=None)

    show = commands.add_parser("show", help="print one run")
    show.add_argument("run_id")
    show.add_argument("--runs-dir", type=Path, default=None)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "serve":
        import uvicorn

        from era_runner.service.app import create_app
        from era_runner.service.runs import ManagerConfig

        user_dir = args.user_tasks_dir or os.environ.get("ERA_USER_TASKS_DIR")
        synced_dir = args.synced_tasks_dir or os.environ.get("ERA_SYNCED_TASKS_DIR")
        config = ManagerConfig(
            user_tasks_dir=Path(user_dir).resolve() if user_dir else None,
            synced_tasks_dir=Path(synced_dir).resolve() if synced_dir else None,
            tasks_dir=Path(args.tasks_dir or os.environ.get("ERA_TASKS_DIR") or "tasks").resolve(),
            runs_dir=Path(args.runs_dir or os.environ.get("ERA_RUNS_DIR") or "runs").resolve(),
            generator=generator_kind_from_env(),
            max_active=max(1, int(os.environ.get("ERA_MAX_ACTIVE_RUNS", "1"))),
        )
        uvicorn.run(create_app(config=config), host=args.host, port=args.port)
        return 0
    if args.command == "run":
        from era_runner.cli_impl import run_command

        return run_command(args)
    if args.command == "list":
        from era_runner.cli_impl import list_command

        return list_command(args)
    if args.command == "show":
        from era_runner.cli_impl import show_command

        return show_command(args)
    return 2


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())

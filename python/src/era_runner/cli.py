"""Command line of era-runner: ``serve`` the HTTP service, ``run`` one search, ``list`` and
``show`` runs, ``entries`` list the original entries."""

from __future__ import annotations

import argparse
import os
from collections.abc import Sequence
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as package_version
from pathlib import Path
from typing import TYPE_CHECKING

from era_runner import __version__

if TYPE_CHECKING:
    from era_runner.service.runs import ManagerConfig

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
    # Original entries: the descriptors of this project, the machine's own, and the official tree.
    serve.add_argument("--entries-dir", type=Path, default=None, help="default: $ERA_ENTRIES_DIR, else <repo>/entries")
    serve.add_argument(
        "--user-entries-dir",
        type=Path,
        default=None,
        help="where the machine's own entry descriptors are (default: $ERA_USER_ENTRIES_DIR, else none)",
    )
    serve.add_argument(
        "--upstream-dir", type=Path, default=None, help="default: $ERA_UPSTREAM_DIR, else <repo>/upstream/era"
    )
    serve.add_argument(
        "--upstream-manifest", type=Path, default=None, help="default: era.manifest.jsonl beside the tree"
    )
    serve.add_argument("--upstream-tool", type=Path, default=None, help="default: <repo>/tools/era_upstream.py")

    entries = commands.add_parser("entries", help="list the original entries and whether they can start here")
    entries.add_argument("--runs-dir", type=Path, default=None)
    entries.add_argument(
        "--wait",
        action="store_true",
        help="wait for the source tree to be verified and say by the exit code whether original entries can run here",
    )

    listing = commands.add_parser("list", help="list runs")
    listing.add_argument("--runs-dir", type=Path, default=None)

    show = commands.add_parser("show", help="print one run")
    show.add_argument("run_id")
    show.add_argument("--runs-dir", type=Path, default=None)
    return parser


def service_config(
    *,
    tasks_dir: Path | None = None,
    user_tasks_dir: Path | None = None,
    synced_tasks_dir: Path | None = None,
    runs_dir: Path | None = None,
    entries_dir: Path | None = None,
    user_entries_dir: Path | None = None,
    upstream_dir: Path | None = None,
    upstream_manifest: Path | None = None,
    upstream_tool: Path | None = None,
) -> ManagerConfig:
    """The service's configuration: the environment, with what was given on the command line on
    top. Where the original entries and the official tree are comes from the environment
    (``ERA_ENTRIES_DIR``, ``ERA_UPSTREAM_DIR``, ...) when no folder is given."""
    import os
    from dataclasses import replace

    from era_runner.service.entries import repo_root_from
    from era_runner.service.runs import ManagerConfig

    env = os.environ
    base = ManagerConfig.from_env()
    user = user_tasks_dir or env.get("ERA_USER_TASKS_DIR")
    synced = synced_tasks_dir or env.get("ERA_SYNCED_TASKS_DIR")
    config = replace(
        base,
        user_tasks_dir=Path(user).resolve() if user else None,
        synced_tasks_dir=Path(synced).resolve() if synced else None,
        tasks_dir=Path(tasks_dir or env.get("ERA_TASKS_DIR") or "tasks").resolve(),
        runs_dir=Path(runs_dir or env.get("ERA_RUNS_DIR") or "runs").resolve(),
        entries_dir=entries_dir if entries_dir is not None else base.entries_dir,
        user_entries_dir=user_entries_dir if user_entries_dir is not None else base.user_entries_dir,
        upstream_dir=upstream_dir if upstream_dir is not None else base.upstream_dir,
        upstream_manifest=upstream_manifest if upstream_manifest is not None else base.upstream_manifest,
        upstream_tool=upstream_tool if upstream_tool is not None else base.upstream_tool,
    )
    # A tree given without its manifest or its tool gets the ones that belong to it.
    if config.upstream_manifest is None and config.upstream_dir is not None:
        config = replace(config, upstream_manifest=config.upstream_dir.parent / "era.manifest.jsonl")
    if config.upstream_tool is None and config.upstream_dir is not None:
        repo = repo_root_from(config.upstream_dir)
        if repo is not None:
            config = replace(config, upstream_tool=repo / "tools" / "era_upstream.py")
    return config


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "serve":
        import uvicorn

        from era_runner.service.app import create_app

        config = service_config(
            tasks_dir=args.tasks_dir,
            user_tasks_dir=args.user_tasks_dir,
            synced_tasks_dir=args.synced_tasks_dir,
            runs_dir=args.runs_dir,
            entries_dir=args.entries_dir,
            user_entries_dir=args.user_entries_dir,
            upstream_dir=args.upstream_dir,
            upstream_manifest=args.upstream_manifest,
            upstream_tool=args.upstream_tool,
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
    if args.command == "entries":
        from era_runner.cli_impl import entries_command

        return entries_command(args)
    return 2


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())

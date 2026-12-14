"""The HTTP service of era-runner (FastAPI).

Routes mirror ``docs/protocol.md`` section 3. The service answers with plain resource bodies; the
``{ok, value} | {ok, error}`` envelope belongs to the DSH host route that fronts it.

Set ``ERA_SERVICE_TOKEN`` to require ``Authorization: Bearer <token>`` on every route except
``/health``.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse

from era_runner.protocol import api_models as api
from era_runner.service import files, fs
from era_runner.service.files import ServiceError
from era_runner.service.runs import ManagerConfig, RunManager

DEFAULT_FILE_LIMIT = 262_144
MAX_FILE_LIMIT = 8_388_608
DEFAULT_EVENT_PAGE = 500
MAX_EVENT_PAGE = 5000
PROMOTE_INTERVAL_SEC = 2.0


async def _promote_loop(manager: RunManager) -> None:
    """Starts queued runs when capacity frees up (runs settle on their own; nothing pushes)."""
    import asyncio

    while True:
        await asyncio.sleep(PROMOTE_INTERVAL_SEC)
        try:
            manager.promote()
        except Exception:  # noqa: BLE001 - the loop must survive a bad run; the log records it
            import logging

            logging.getLogger("era-runner").exception("promote pass failed")


def create_app(
    *,
    config: ManagerConfig | None = None,
    token: str | None = None,
    manager: RunManager | None = None,
) -> FastAPI:
    """``config`` defaults to the environment (ERA_TASKS_DIR, ERA_RUNS_DIR, ERA_GENERATOR, ...)."""
    resolved_token = os.environ.get("ERA_SERVICE_TOKEN", "") if token is None else token
    state = manager or RunManager(config or ManagerConfig.from_env())

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # The service owns no search; it only hands queued runs a slot when one frees up.
        import asyncio

        task = asyncio.create_task(_promote_loop(state))
        try:
            yield
        finally:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

    app = FastAPI(
        title="era-runner",
        version=state.health()["version"],
        openapi_url=f"{api.API_PREFIX}/openapi.json",
        docs_url=f"{api.API_PREFIX}/docs",
        lifespan=lifespan,
    )
    app.state.manager = state
    app.state.token = resolved_token or None

    def authorized(request: Request) -> None:
        expected = app.state.token
        if expected and request.headers.get("authorization") != f"Bearer {expected}":
            raise ServiceError("forbidden", "missing or invalid bearer token", 401)

    guard = [Depends(authorized)]

    @app.exception_handler(ServiceError)
    async def on_service_error(request: Request, error: ServiceError) -> JSONResponse:
        return JSONResponse(
            status_code=error.status, content=api.ErrorResponse(code=error.code, message=error.message).model_dump()
        )

    @app.exception_handler(RequestValidationError)
    async def on_invalid_request(request: Request, error: RequestValidationError) -> JSONResponse:
        first = error.errors()[0] if error.errors() else {}
        where = ".".join(str(part) for part in first.get("loc", ()))
        return JSONResponse(
            status_code=400,
            content=api.ErrorResponse(
                code="bad-request", message=f"invalid request at {where or 'body'}: {first.get('msg', 'invalid')}"
            ).model_dump(),
        )

    @app.get(f"{api.API_PREFIX}/health", response_model=api.HealthResponse, tags=["meta"])
    def health() -> dict[str, Any]:
        return state.health()

    @app.get(f"{api.API_PREFIX}/tasks", response_model=list[api.TaskSummary], tags=["tasks"], dependencies=guard)
    def list_tasks() -> list[api.TaskSummary]:
        return state.list_tasks()

    @app.post(
        f"{api.API_PREFIX}/tasks/import",
        response_model=api.TaskImportResponse,
        tags=["tasks"],
        dependencies=guard,
    )
    def import_task(body: api.TaskImportRequest) -> api.TaskImportResponse:
        return state.import_task(body)

    @app.get(
        f"{api.API_PREFIX}/tasks/{{task_id}}/files",
        response_model=api.TaskFilesResponse,
        tags=["tasks"],
        dependencies=guard,
    )
    def task_files(task_id: str) -> api.TaskFilesResponse:
        return state.task_files(task_id)

    @app.delete(f"{api.API_PREFIX}/tasks/{{task_id}}", tags=["tasks"], dependencies=guard)
    def delete_task(task_id: str) -> dict[str, bool]:
        state.delete_task(task_id)
        return {"deleted": True}

    # The directory picker of the dashboard (section 3 of the protocol): names only.
    @app.get(f"{api.API_PREFIX}/fs", response_model=api.FsListing, tags=["fs"], dependencies=guard)
    def list_folder(path: str = Query(default="~"), files: bool = False) -> api.FsListing:
        return fs.list_folder(path, files=files)

    @app.post(f"{api.API_PREFIX}/fs/mkdir", response_model=api.FsMkdirResponse, tags=["fs"], dependencies=guard)
    def make_folder(body: api.FsMkdirRequest) -> api.FsMkdirResponse:
        return api.FsMkdirResponse(path=str(fs.make_folder(body.path)))

    @app.post(
        f"{api.API_PREFIX}/tasks/{{task_id}}/validate",
        response_model=api.RunSummary,
        status_code=202,
        tags=["tasks"],
        dependencies=guard,
    )
    def validate_task(task_id: str, body: api.ValidateTaskRequest) -> api.RunSummary:
        # A baseline-only run on this target: the task must be executable here before a search starts.
        return state.start_run(
            api.CreateRunRequest(
                task_id=task_id, baseline_only=True, label=body.label or "baseline check", env=body.env
            )
        )

    @app.post(
        f"{api.API_PREFIX}/runs", response_model=api.RunSummary, status_code=202, tags=["runs"], dependencies=guard
    )
    def create_run(body: api.CreateRunRequest) -> api.RunSummary:
        return state.start_run(body)

    @app.get(f"{api.API_PREFIX}/runs", response_model=list[api.RunSummary], tags=["runs"], dependencies=guard)
    def list_runs() -> list[api.RunSummary]:
        return state.list_runs()

    # A page of the history (before `/runs/{run_id}`, which would take "page" for a run id). An
    # older client never asks; a newer one asks only when /health says "runs-page".
    @app.get(f"{api.API_PREFIX}/runs/page", response_model=api.RunPage, tags=["runs"], dependencies=guard)
    def page_runs(
        limit: int = Query(default=api.DEFAULT_RUN_PAGE, ge=1, le=api.MAX_RUN_PAGE),
        before: str = Query(default="", max_length=200),
        query: str = Query(default="", max_length=200),
        # `state` in the query string; named apart here, where `state` is the run manager.
        wanted: str = Query(default="", alias="state", max_length=20),
    ) -> api.RunPage:
        return state.page_runs(limit=limit, before=before, query=query, state=wanted)

    # Original entries (sections 8 and 9 of the protocol). An older client never calls these;
    # a newer client calls them only when /health says "entries" in `capabilities`.
    @app.get(f"{api.API_PREFIX}/entries", response_model=list[api.EntrySummary], tags=["entries"], dependencies=guard)
    def list_entries() -> list[api.EntrySummary]:
        return state.list_entries()

    @app.post(
        f"{api.API_PREFIX}/entries/{{entry_id}}/start",
        response_model=api.RunSummary,
        status_code=202,
        tags=["entries"],
        dependencies=guard,
    )
    def start_entry(entry_id: str, body: api.StartEntryRequest) -> api.RunSummary:
        return state.start_entry(entry_id, body)

    # Registering a project from the dashboard (section 7 of the protocol). Nothing here runs
    # the project: a preview reads its files, a save writes one descriptor of the machine's own.
    @app.get(
        f"{api.API_PREFIX}/entries/problems",
        response_model=api.EntryProblems,
        tags=["entries"],
        dependencies=guard,
    )
    def descriptor_problems() -> api.EntryProblems:
        return api.EntryProblems(problems=state.descriptor_problems())

    @app.post(
        f"{api.API_PREFIX}/entries/preview",
        response_model=api.EntryRegistrationView,
        tags=["entries"],
        dependencies=guard,
    )
    def preview_entry(body: api.EntryRegistrationRequest) -> api.EntryRegistrationView:
        return state.registration(body, save=False)

    @app.post(
        f"{api.API_PREFIX}/entries/registration",
        response_model=api.EntryRegistrationView,
        tags=["entries"],
        dependencies=guard,
    )
    def register_entry(body: api.EntryRegistrationRequest) -> api.EntryRegistrationView:
        return state.registration(body, save=True)

    @app.post(
        f"{api.API_PREFIX}/entries/{{entry_id}}/refresh",
        response_model=api.EntryRegistrationView,
        tags=["entries"],
        dependencies=guard,
    )
    def refresh_entry(entry_id: str) -> api.EntryRegistrationView:
        return state.refresh_registration(entry_id)

    @app.get(
        f"{api.API_PREFIX}/runs/{{run_id}}/upstream",
        response_model=api.UpstreamRunDetail,
        tags=["runs"],
        dependencies=guard,
    )
    def get_upstream_run(run_id: str) -> api.UpstreamRunDetail:
        return state.upstream_detail(run_id)

    @app.get(f"{api.API_PREFIX}/runs/{{run_id}}", response_model=api.RunSummary, tags=["runs"], dependencies=guard)
    def get_run(run_id: str) -> api.RunSummary:
        return state.get_run(run_id)

    @app.get(
        f"{api.API_PREFIX}/runs/{{run_id}}/events", response_model=api.EventsPage, tags=["runs"], dependencies=guard
    )
    def get_events(
        run_id: str,
        since: int = Query(default=0, ge=0),
        limit: int = Query(default=DEFAULT_EVENT_PAGE, ge=1, le=MAX_EVENT_PAGE),
    ) -> api.EventsPage:
        return state.read_events(run_id, since, limit)

    @app.get(
        f"{api.API_PREFIX}/runs/{{run_id}}/candidates/{{candidate_id}}",
        response_model=api.CandidateDetail,
        tags=["candidates"],
        dependencies=guard,
    )
    def get_candidate(run_id: str, candidate_id: str) -> api.CandidateDetail:
        return state.candidate_detail(run_id, candidate_id)

    @app.get(
        f"{api.API_PREFIX}/runs/{{run_id}}/compare",
        response_model=api.CompareResult,
        tags=["candidates"],
        dependencies=guard,
    )
    def compare_candidates(run_id: str, a: str, b: str) -> api.CompareResult:
        return state.compare(run_id, a, b)

    @app.get(
        f"{api.API_PREFIX}/runs/{{run_id}}/files", response_model=api.FileContent, tags=["files"], dependencies=guard
    )
    def get_file(
        run_id: str,
        path: str,
        max_bytes: int = Query(default=DEFAULT_FILE_LIMIT, ge=1, le=MAX_FILE_LIMIT),
    ) -> api.FileContent:
        return state.read_file(run_id, path, max_bytes)

    # A file downloaded whole, whatever its size: the bytes stream out and are never held in
    # memory (and never in a JSON envelope). Only a service that says "file-stream" has it.
    @app.get(f"{api.API_PREFIX}/runs/{{run_id}}/file", tags=["files"], dependencies=guard)
    def stream_file(run_id: str, path: str) -> StreamingResponse:
        target = state.locate_file(run_id, path)
        return StreamingResponse(
            files.stream_run_file(target),
            media_type="application/octet-stream",
            headers={**files.download_headers(path), "content-length": str(target.stat().st_size)},
        )

    @app.post(
        f"{api.API_PREFIX}/runs/{{run_id}}/stop", response_model=api.StopRunResponse, tags=["runs"], dependencies=guard
    )
    def stop_run(run_id: str) -> api.StopRunResponse:
        return state.stop_run(run_id)

    return app


app = create_app()

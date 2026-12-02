/**
 * Typed HTTP client for the era-runner service. The host half reaches the service only through
 * this module (D5), so switching the transport later touches one place.
 */
import type { CandidateDetail, CompareResult, CreateRunRequest, ErrorResponse, EventsPage, FileContent, HealthResponse, RunSummary, StopRunResponse, FsListing, TaskFilesResponse, TaskImportRequest, TaskImportResponse, TaskSummary } from './wire.ts';
export interface EraClientOptions {
    /** Base URL of the service, without a trailing slash. */
    baseUrl: string;
    /** Optional bearer token. Read from the environment named by `tokenEnv`, never from settings. */
    token?: string;
    /** Request timeout in milliseconds. */
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
}
export type EraClientCode = ErrorResponse['code'] | 'unreachable';
export declare class EraClientError extends Error {
    readonly code: EraClientCode;
    readonly status?: number | undefined;
    constructor(code: EraClientCode, message: string, status?: number | undefined);
}
export declare class EraClient {
    private readonly baseUrl;
    private readonly token;
    private readonly timeoutMs;
    private readonly fetchImpl;
    constructor(options: EraClientOptions);
    health(): Promise<HealthResponse>;
    importTask(body: TaskImportRequest): Promise<TaskImportResponse>;
    /** One task as a bundle (its text files, data included), for editing and for syncing. */
    taskFiles(taskId: string): Promise<TaskFilesResponse>;
    deleteTask(taskId: string): Promise<void>;
    /** A baseline-only run: the task must be executable on this target before a search starts. */
    validateTask(taskId: string, body: {
        label?: string;
        env?: Record<string, string>;
    }): Promise<RunSummary>;
    fsList(path: string, files?: boolean): Promise<FsListing>;
    fsMkdir(path: string): Promise<{
        path: string;
    }>;
    listTasks(): Promise<TaskSummary[]>;
    createRun(body: CreateRunRequest): Promise<RunSummary>;
    listRuns(): Promise<RunSummary[]>;
    getRun(runId: string): Promise<RunSummary>;
    getEvents(runId: string, since?: number, limit?: number): Promise<EventsPage>;
    getCandidate(runId: string, candidateId: string): Promise<CandidateDetail>;
    compare(runId: string, a: string, b: string): Promise<CompareResult>;
    getFile(runId: string, path: string, maxBytes?: number): Promise<FileContent>;
    stopRun(runId: string): Promise<StopRunResponse>;
    private get;
    private post;
    private delete;
    private request;
}

/**
 * Typed HTTP client for the era-runner service. The host half reaches the service only through
 * this module (D5), so switching the transport later touches one place.
 */
import type { CandidateDetail, CompareResult, CreateRunRequest, EntryProblems, EntryRegistrationBody, EntryRegistrationView, EntrySummary, ErrorResponse, EventsPage, FileContent, HealthResponse, RunPage, RunState, RunSummary, StartEntryRequest, StopRunResponse, FsListing, TaskFilesResponse, TaskImportRequest, TaskImportResponse, TaskSummary, UpstreamRunDetail } from './wire.ts';
/** What a page of the runs is asked for (`GET /runs/page`). */
export interface RunPageQuery {
    limit?: number;
    /** The id of the last run of the page before. */
    before?: string;
    /** Matched by the machine against a run's name, its id and its project. */
    query?: string;
    state?: RunState;
}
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
    /** One page of a runs, newest first. Only a service that lists "runs-page" in /health
     * `capabilities` has the route; an older one is read whole, by `listRuns`. */
    pageRuns(query?: RunPageQuery): Promise<RunPage>;
    getRun(runId: string): Promise<RunSummary>;
    getEvents(runId: string, since?: number, limit?: number): Promise<EventsPage>;
    getCandidate(runId: string, candidateId: string): Promise<CandidateDetail>;
    compare(runId: string, a: string, b: string): Promise<CompareResult>;
    getFile(runId: string, path: string, maxBytes?: number): Promise<FileContent>;
    stopRun(runId: string): Promise<StopRunResponse>;
    /** The entries the service knows, each with what is true of it on its machine right now. */
    listEntries(): Promise<EntrySummary[]>;
    /** Starts an original entry. The body travels as given: the entry decides its prompt, model,
     * budget and guard lines itself, so nothing of the plugin's settings is added here. */
    startEntry(entryId: string, body: StartEntryRequest): Promise<RunSummary>;
    /** An original-entry run: what was submitted, how it was started and what it produced. */
    upstreamRun(runId: string): Promise<UpstreamRunDetail>;
    /** What a registration comes to on this machine; nothing is written. */
    previewEntry(body: EntryRegistrationBody): Promise<EntryRegistrationView>;
    /** Writes the descriptor into the folder of the machine's own descriptors, and says how the
     * machine lists the entry from then on. */
    registerEntry(body: EntryRegistrationBody): Promise<EntryRegistrationView>;
    /** Records the version of the machine's own entry as its files are now (the same files, read again). */
    refreshEntry(entryId: string): Promise<EntryRegistrationView>;
    /** The descriptor files of the machine that did not load, each with its file, field and reason. */
    entryProblems(): Promise<EntryProblems>;
    /**
     * A file of a run as the service sends it: the answer itself — its status, its headers and a
     * body that streams, so a file of any size goes out without being held. The status is the
     * caller's to read: a refusal is the service's own JSON. Only a service that lists
     * "file-stream" has the route. No timeout of its own: `signal` is the caller's.
     */
    streamFile(runId: string, path: string, signal?: AbortSignal): Promise<Response>;
    private get;
    private post;
    private delete;
    private request;
}

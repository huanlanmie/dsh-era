/**
 * Typed HTTP client for the era-runner service. The host half reaches the service only through
 * this module (D5), so switching the transport later touches one place.
 */
import type {
  CandidateDetail,
  CompareResult,
  CreateRunRequest,
  EntryProblems,
  EntryRegistrationBody,
  EntryRegistrationView,
  EntrySummary,
  ErrorResponse,
  EventsPage,
  FileContent,
  HealthResponse,
  RunPage,
  RunState,
  RunSummary,
  StartEntryRequest,
  StopRunResponse,
  FsListing,
  TaskFilesResponse,
  TaskImportRequest,
  TaskImportResponse,
  TaskSummary,
  UpstreamRunDetail,
} from './wire.ts'
import { ErrorResponse as ErrorResponseSchema } from './wire.ts'

/** Path prefix of every route of the era-runner service. */
const SERVICE_PREFIX = '/era/api'

/** What a page of the runs is asked for (`GET /runs/page`). */
export interface RunPageQuery {
  limit?: number
  /** The id of the last run of the page before. */
  before?: string
  /** Matched by the machine against a run's name, its id and its project. */
  query?: string
  state?: RunState
}

export interface EraClientOptions {
  /** Base URL of the service, without a trailing slash. */
  baseUrl: string
  /** Optional bearer token. Read from the environment named by `tokenEnv`, never from settings. */
  token?: string
  /** Request timeout in milliseconds. */
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export type EraClientCode = ErrorResponse['code'] | 'unreachable'

export class EraClientError extends Error {
  constructor(
    readonly code: EraClientCode,
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'EraClientError'
  }
}

const encode = encodeURIComponent

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

export class EraClient {
  private readonly baseUrl: string
  private readonly token: string | undefined
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: EraClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.token = options.token || undefined
    this.timeoutMs = options.timeoutMs ?? 10_000
    this.fetchImpl = options.fetchImpl ?? ((input: string | URL | Request, init?: RequestInit) => fetch(input, init))
  }

  health(): Promise<HealthResponse> {
    return this.get('/health')
  }

  importTask(body: TaskImportRequest): Promise<TaskImportResponse> {
    return this.post('/tasks/import', body)
  }

  /** One task as a bundle (its text files, data included), for editing and for syncing. */
  taskFiles(taskId: string): Promise<TaskFilesResponse> {
    return this.get(`/tasks/${encode(taskId)}/files`)
  }

  deleteTask(taskId: string): Promise<void> {
    return this.delete(`/tasks/${encode(taskId)}`)
  }

  /** A baseline-only run: the task must be executable on this target before a search starts. */
  validateTask(taskId: string, body: { label?: string; env?: Record<string, string> }): Promise<RunSummary> {
    return this.post(`/tasks/${encode(taskId)}/validate`, body)
  }

  // ---- folders (the directory picker) --------------------------------------------------------

  fsList(path: string, files = false): Promise<FsListing> {
    const query = new URLSearchParams({ path, files: files ? '1' : '0' })
    return this.get(`/fs?${query}`)
  }

  fsMkdir(path: string): Promise<{ path: string }> {
    return this.post('/fs/mkdir', { path })
  }

  listTasks(): Promise<TaskSummary[]> {
    return this.get('/tasks')
  }

  createRun(body: CreateRunRequest): Promise<RunSummary> {
    return this.post('/runs', body)
  }

  listRuns(): Promise<RunSummary[]> {
    return this.get('/runs')
  }

  /** One page of a runs, newest first. Only a service that lists "runs-page" in /health
   * `capabilities` has the route; an older one is read whole, by `listRuns`. */
  pageRuns(query: RunPageQuery = {}): Promise<RunPage> {
    const params = new URLSearchParams()
    for (const [name, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(name, String(value))
    const search = params.toString()
    return this.get(`/runs/page${search === '' ? '' : `?${search}`}`)
  }

  getRun(runId: string): Promise<RunSummary> {
    return this.get(`/runs/${encode(runId)}`)
  }

  getEvents(runId: string, since = 0, limit = 500): Promise<EventsPage> {
    const query = new URLSearchParams({ since: String(since), limit: String(limit) })
    return this.get(`/runs/${encode(runId)}/events?${query}`)
  }

  getCandidate(runId: string, candidateId: string): Promise<CandidateDetail> {
    return this.get(`/runs/${encode(runId)}/candidates/${encode(candidateId)}`)
  }

  compare(runId: string, a: string, b: string): Promise<CompareResult> {
    const query = new URLSearchParams({ a, b })
    return this.get(`/runs/${encode(runId)}/compare?${query}`)
  }

  getFile(runId: string, path: string, maxBytes?: number): Promise<FileContent> {
    const query = new URLSearchParams({ path })
    if (maxBytes !== undefined) query.set('max_bytes', String(maxBytes))
    return this.get(`/runs/${encode(runId)}/files?${query}`)
  }

  stopRun(runId: string): Promise<StopRunResponse> {
    return this.post(`/runs/${encode(runId)}/stop`)
  }

  // ---- original entries (sections 8 and 9 of the protocol) --------------------------------------
  // Only a service that lists "entries" under /health `capabilities` has these routes.

  /** The entries the service knows, each with what is true of it on its machine right now. */
  listEntries(): Promise<EntrySummary[]> {
    return this.get('/entries')
  }

  /** Starts an original entry. The body travels as given: the entry decides its prompt, model,
   * budget and guard lines itself, so nothing of the plugin's settings is added here. */
  startEntry(entryId: string, body: StartEntryRequest): Promise<RunSummary> {
    return this.post(`/entries/${encode(entryId)}/start`, body)
  }

  /** An original-entry run: what was submitted, how it was started and what it produced. */
  upstreamRun(runId: string): Promise<UpstreamRunDetail> {
    return this.get(`/runs/${encode(runId)}/upstream`)
  }

  // ---- registering a project from the dashboard -----------------------------------------------
  // Only a service that lists "entry-registration" under /health `capabilities` has these routes.
  // None of them runs the project: a preview reads its files, a save writes one descriptor.

  /** What a registration comes to on this machine; nothing is written. */
  previewEntry(body: EntryRegistrationBody): Promise<EntryRegistrationView> {
    return this.post('/entries/preview', body)
  }

  /** Writes the descriptor into the folder of the machine's own descriptors, and says how the
   * machine lists the entry from then on. */
  registerEntry(body: EntryRegistrationBody): Promise<EntryRegistrationView> {
    return this.post('/entries/registration', body)
  }

  /** Records the version of the machine's own entry as its files are now (the same files, read again). */
  refreshEntry(entryId: string): Promise<EntryRegistrationView> {
    return this.post(`/entries/${encode(entryId)}/refresh`)
  }

  /** The descriptor files of the machine that did not load, each with its file, field and reason. */
  entryProblems(): Promise<EntryProblems> {
    return this.get('/entries/problems')
  }

  // ---- a file downloaded whole ----------------------------------------------------------------

  /**
   * A file of a run as the service sends it: the answer itself — its status, its headers and a
   * body that streams, so a file of any size goes out without being held. The status is the
   * caller's to read: a refusal is the service's own JSON. Only a service that lists
   * "file-stream" has the route. No timeout of its own: `signal` is the caller's.
   */
  async streamFile(runId: string, path: string, signal?: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/octet-stream' }
    if (this.token !== undefined) headers.authorization = `Bearer ${this.token}`
    try {
      return await this.fetchImpl(`${this.baseUrl}${SERVICE_PREFIX}/runs/${encode(runId)}/file?${new URLSearchParams({ path })}`, {
        method: 'GET',
        headers,
        signal,
      })
    } catch (error) {
      throw new EraClientError('unreachable', `ERA service unreachable at ${this.baseUrl}: ${describe(error)}`)
    }
  }

  private get<T>(path: string): Promise<T> {
    return this.request('GET', path)
  }

  private post<T>(path: string, body?: unknown): Promise<T> {
    return this.request('POST', path, body)
  }

  private delete<T>(path: string): Promise<T> {
    return this.request('DELETE', path)
  }

  private async request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (this.token !== undefined) headers.authorization = `Bearer ${this.token}`
    if (body !== undefined) headers['content-type'] = 'application/json'

    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}${SERVICE_PREFIX}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error) {
      throw new EraClientError('unreachable', `ERA service unreachable at ${this.baseUrl}: ${describe(error)}`)
    }

    if (!response.ok) {
      const errorBody = ErrorResponseSchema.safeParse(await response.json().catch(() => null))
      if (errorBody.success) throw new EraClientError(errorBody.data.code, errorBody.data.message, response.status)
      throw new EraClientError('internal', `ERA service answered ${response.status} ${response.statusText}`, response.status)
    }

    return (await response.json()) as T
  }
}

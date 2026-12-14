/**
 * The only transport module of the browser half (D5): typed access to the host route
 * `POST /era/api/<method>`. Types come from the shared wire module; validation lives on the host.
 *
 * Every service-backed call carries an optional `target` (the execution target's name); the host
 * resolves it and, for runs.create, syncs the task bundle first. An original entry
 * (`entries.start`) is sent as given: the entry decides its prompt, model and budget itself.
 */
import type { EraMethod, EraParams, EraResults } from '../wire.ts'

export const DEFAULT_API_PREFIX = '/era/api'

export class EraApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'EraApiError'
  }
}

export interface EraApiOptions {
  prefix?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

export class EraApi {
  private readonly prefix: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number

  constructor(options: EraApiOptions = {}) {
    this.prefix = options.prefix ?? DEFAULT_API_PREFIX
    this.fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init))
    this.timeoutMs = options.timeoutMs ?? 15_000
  }

  async call<M extends EraMethod>(method: M, params: EraParams[M], signal?: AbortSignal): Promise<EraResults[M]> {
    const timeout = AbortSignal.timeout(this.timeoutMs)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    const response = await this.fetchImpl(`${this.prefix}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ params }),
      signal: combined,
    })
    let body!: { ok?: boolean; value?: unknown; error?: { code: string; message: string } }
    try {
      body = (await response.json()) as typeof body
    } catch (error) {
      // A request cancelled while its body was still arriving is the caller's doing (a newer
      // selection superseded it): report the cancellation, not a broken answer.
      if (combined.aborted) throw error
      throw new EraApiError('internal', `the host answered HTTP ${response.status} with a body that is not JSON`, response.status)
    }
    if (typeof body !== 'object' || body === null) {
      throw new EraApiError('internal', `the host answered HTTP ${response.status} without an answer body`, response.status)
    }
    if (body.ok !== true) throw new EraApiError(body.error?.code ?? 'internal', body.error?.message ?? 'unknown error', response.status)
    return body.value as EraResults[M]
  }

  // ---- settings and servers -----------------------------------------------------------------

  config(signal?: AbortSignal) {
    return this.call('client.config', {}, signal)
  }

  settings(signal?: AbortSignal) {
    return this.call('settings.get', {}, signal)
  }

  /** Saves a patch; `passwords`, by server name: '' forgets, a server left out keeps its password. */
  saveSettings(
    patch: EraParams['settings.update']['patch'],
    apiKey?: string,
    passwords?: Record<string, string>,
    signal?: AbortSignal,
  ) {
    const extra = {
      ...(apiKey === undefined ? {} : { apiKey }),
      ...(passwords === undefined || Object.keys(passwords).length === 0 ? {} : { passwords }),
    }
    return this.call('settings.update', { patch, ...extra }, signal)
  }

  testTarget(target: EraParams['targets.test']['target'], signal?: AbortSignal) {
    return this.call('targets.test', { target }, signal)
  }

  /** Where a target keeps its folders when its own are left empty (shown as hints in the form). */
  targetDefaults(target: EraParams['targets.test']['target'], signal?: AbortSignal) {
    return this.call('targets.defaults', { target }, signal)
  }

  /** Records a server's host key the user decided to trust. */
  trustHostKey(host: string, line: string, signal?: AbortSignal) {
    return this.call('targets.trust', { host, key: line }, signal)
  }

  // ---- the directory picker -----------------------------------------------------------------

  /** One folder, on a saved server, on a draft server, or (no target) on this machine. */
  fsList(args: { target?: string; draft?: EraParams['targets.test']['target']; path: string; files?: boolean }, signal?: AbortSignal) {
    return this.call('fs.list', { path: args.path, files: args.files ?? false, ...(args.target ? { target: args.target } : {}), ...(args.draft ? { draft: args.draft } : {}) }, signal)
  }

  fsMkdir(args: { target?: string; draft?: EraParams['targets.test']['target']; path: string }, signal?: AbortSignal) {
    return this.call('fs.mkdir', { path: args.path, ...(args.target ? { target: args.target } : {}), ...(args.draft ? { draft: args.draft } : {}) }, signal)
  }

  deploy(target: EraParams['targets.deploy']['target'], signal?: AbortSignal) {
    return this.call('targets.deploy', { target }, signal)
  }

  jobLog(jobId: string, since?: number, signal?: AbortSignal) {
    return this.call('targets.log', { jobId, since }, signal)
  }

  testModel(args: EraParams['model.test'], signal?: AbortSignal) {
    return this.call('model.test', args, signal)
  }

  // ---- tasks -------------------------------------------------------------------------------

  listTasks(target: string | undefined, signal?: AbortSignal) {
    return this.call('tasks.list', { target } as EraParams['tasks.list'], signal)
  }

  /** Saves a task; with `spec` (the definition as JSON) the service writes task.yaml itself. */
  saveTask(taskId: string, files: Record<string, string>, spec?: EraParams['tasks.save']['spec'], signal?: AbortSignal) {
    return this.call('tasks.save', { taskId, files, ...(spec === undefined ? {} : { spec }) }, signal)
  }

  taskFiles(taskId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('tasks.files', { taskId, target } as EraParams['tasks.files'], signal)
  }

  deleteTask(taskId: string, signal?: AbortSignal) {
    return this.call('tasks.delete', { taskId }, signal)
  }

  validateTask(taskId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('tasks.validate', { taskId, target } as EraParams['tasks.validate'], signal)
  }

  // ---- runs --------------------------------------------------------------------------------

  listRuns(target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.list', { target } as EraParams['runs.list'], signal)
  }

  getRun(runId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.get', { runId, target } as EraParams['runs.get'], signal)
  }

  createRun(body: EraParams['runs.create']['body'], target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.create', { body, target } as EraParams['runs.create'], signal)
  }

  stopRun(runId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.stop', { runId, target } as EraParams['runs.stop'], signal)
  }

  events(runId: string, since: number, target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.events', { runId, since, limit: 2000, target } as EraParams['runs.events'], signal)
  }

  candidate(runId: string, candidateId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('candidates.get', { runId, candidateId, target } as EraParams['candidates.get'], signal)
  }

  /** A file of a run folder. `maxBytes` is the most that is read: a longer text comes back as
   * its end (with `truncated`), a longer binary file is refused. */
  file(runId: string, path: string, target: string | undefined, signal?: AbortSignal, maxBytes = 262_144) {
    return this.call('files.get', { runId, path, maxBytes, target } as EraParams['files.get'], signal)
  }

  // ---- original entries (sections 8 and 9 of the protocol) -----------------------------------

  /** The entries a machine knows, each with what is true of it there right now. */
  listEntries(target: string | undefined, signal?: AbortSignal) {
    return this.call('entries.list', { target } as EraParams['entries.list'], signal)
  }

  /** Starts an original entry with only the inputs it declares. The same `request_id` sent
   * twice (a retry, a double click) is one run. */
  startEntry(entryId: string, body: EraParams['entries.start']['body'], target: string | undefined, signal?: AbortSignal) {
    return this.call('entries.start', { entryId, body, target } as EraParams['entries.start'], signal)
  }

  /** An original-entry run: the submission, the launch, the log and the results. */
  upstreamRun(runId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.upstream', { runId, target } as EraParams['runs.upstream'], signal)
  }

  // ---- registering a project from the dashboard -----------------------------------------------
  // None of these starts anything: a preview reads the project's files on its machine, a save
  // writes one descriptor there.

  /** What a registration comes to on a machine; nothing is written. */
  previewEntry(body: EraParams['entries.preview']['body'], target: string | undefined, signal?: AbortSignal) {
    return this.call('entries.preview', { body, target } as EraParams['entries.preview'], signal)
  }

  /** Writes the descriptor into the folder of the machine's own descriptors, and says how the
   * machine lists the entry from then on. `body.replace`: write over an entry of that id. */
  registerEntry(body: EraParams['entries.register']['body'], target: string | undefined, signal?: AbortSignal) {
    return this.call('entries.register', { body, target } as EraParams['entries.register'], signal)
  }

  /** Records the version of the machine's own entry as its files are now. */
  refreshEntry(entryId: string, target: string | undefined, signal?: AbortSignal) {
    return this.call('entries.refresh', { entryId, target } as EraParams['entries.refresh'], signal)
  }

  /** The descriptor files of a machine that did not load, each with its file, field and reason. */
  entryProblems(target: string | undefined, signal?: AbortSignal) {
    return this.call('entries.problems', { target } as EraParams['entries.problems'], signal)
  }

  // ---- the history, a page at a time -----------------------------------------------------------

  /** One page of a machine's runs. `before` is the cursor the page before ended with. */
  pageRuns(query: Omit<EraParams['runs.page'], 'target'>, target: string | undefined, signal?: AbortSignal) {
    return this.call('runs.page', { ...query, target } as EraParams['runs.page'], signal)
  }

  /** Pushes a task to one machine by hand. It is the import a save makes, for that machine
   * alone: no run comes of it. */
  syncTask(taskId: string, target: string, signal?: AbortSignal) {
    return this.call('tasks.sync', { taskId, target }, signal)
  }

  // ---- a file downloaded whole ----------------------------------------------------------------

  /**
   * A file of a run as a stream of bytes, whatever its size (`GET /era/api/file`: the one
   * request outside the JSON envelope). The response is the caller's to read as it arrives; a
   * refusal — a service too old for it, a file that is not there — is an error like any other.
   * No timeout of its own: a long download is the caller's to give up (`signal`).
   */
  async streamFile(runId: string, path: string, target: string | undefined, signal?: AbortSignal): Promise<Response> {
    const query = new URLSearchParams({ runId, path })
    if (target !== undefined) query.set('target', target)
    const response = await this.fetchImpl(`${this.prefix}/file?${query}`, { method: 'GET', headers: { accept: 'application/octet-stream' }, signal })
    if (response.ok) return response
    let detail: { error?: { code?: string; message?: string } } | undefined
    try {
      detail = (await response.json()) as typeof detail
    } catch {
      // Not the envelope: said as it came.
    }
    throw new EraApiError(detail?.error?.code ?? 'internal', detail?.error?.message ?? `the host answered HTTP ${response.status}`, response.status)
  }
}

/** The service of an error, for the banner. */
export function describeError(error: unknown): string {
  return error instanceof EraApiError ? error.message : error instanceof Error ? error.message : String(error)
}

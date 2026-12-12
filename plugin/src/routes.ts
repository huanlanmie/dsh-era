/**
 * The host route that carries the dashboard (D5): one prefix route, `/era/api`, fenced the same
 * way as the `/api` gateway, answering every method with a `{ ok, value } | { ok, error }` envelope.
 *
 * Every service-backed method names its execution target (`params.target`, omitted = the default).
 * `runs.create` first syncs the task to that target and attaches the run's worker environment
 * (generator config, key), so the same settings drive every server. An original entry
 * (`entries.start`) is the opposite: its request carries only the entry, the machine and the
 * inputs the entry declares, and reaches the service unchanged — no task sync, no worker
 * environment, no fallback to a plugin run when the service is too old to know entries.
 *
 * Rules this module lives by:
 *   - the prefix is registered exactly once (a duplicate fails the whole plugin tree at boot);
 *   - no exception ever escapes the handler: an unhandled rejection kills the dsh process;
 *   - every request passes the browser-trust fence before anything else happens.
 */
import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { EraClientError, type EraClient, type EraClientCode } from './era-client.ts'
import type { ManagedTarget } from './registry.ts'
import { SettingsError } from './settings.ts'
import { isTrustedApiRequest } from './trust-fence.ts'
import type { EraWebRuntime } from './types.ts'
import {
  ERA_API_PREFIX,
  ERA_METHODS,
  EraParamSchemas,
  EraRequestBody,
  type ClientConfig,
  type EraMethod,
  type EraParams,
  type EraResults,
  type ErrorResponse,
  type EraSettingsView,
  type JobLog,
  type ModelTestReport,
  type SettingsPatch,
  type TargetConfig,
  type TargetStatus,
  type FsListing,
  type TargetDefaults,
  type TargetTestReport,
} from './wire.ts'

/** Body size bound of one request (defense against unbounded reads). */
const MAX_BODY_BYTES = 1 << 20
/** Task bundles carry their (text) data; the CPU regression's CSV alone is 3.6 MB. */
const MAX_BUNDLE_BODY_BYTES = 64 << 20
const BUNDLE_METHODS: ReadonlySet<EraMethod> = new Set<EraMethod>(['tasks.save', 'runs.create'])
/** A start request may carry one text input of 1 MiB; the JSON around it needs some room. */
const MAX_START_BODY_BYTES = 4 << 20

/** The most a method's body may weigh. */
export function bodyLimitOf(method: EraMethod): number {
  if (BUNDLE_METHODS.has(method)) return MAX_BUNDLE_BODY_BYTES
  if (method === 'entries.start') return MAX_START_BODY_BYTES
  return MAX_BODY_BYTES
}

/** What a user is told whose service predates original entries. */
export const UPGRADE_NOTICE =
  '这台机器上的 ERA 服务版本较旧，不支持启动原版入口：请先在「服务器」页升级该机器的服务，再回来启动'

/** Whether a service starts original entries: it says so in /health `capabilities`. Takes any
 * health report, of any age. */
export function announcesEntries(health: unknown): boolean {
  const capabilities = (health as { capabilities?: readonly string[] } | null | undefined)?.capabilities
  return Array.isArray(capabilities) && capabilities.includes('entries')
}

/**
 * Asks whether the target's service starts original entries. Its last health report settles it
 * when that says yes; otherwise it is asked now, so a service that was just upgraded is
 * recognised at once, and one that was never upgraded is told apart before anything reaches it.
 */
export async function supportsEntries(entry: ManagedTarget): Promise<boolean> {
  if (announcesEntries(entry.health)) return true
  try {
    entry.health = await entry.client.health()
  } catch {
    return false // unreachable: requireTarget's own message has already said why
  }
  return announcesEntries(entry.health)
}

/** What the host half does for the route; `index.ts` wires it. */
export interface EraHost {
  settingsView(): EraSettingsView
  /** `passwords`, by target name: '' forgets, a target left out keeps its password. */
  updateSettings(patch: SettingsPatch, apiKey?: string, passwords?: Record<string, string>): EraSettingsView
  targets(): TargetStatus[]
  defaultTarget(): string | null
  /** The managed target a call goes to (the default one when no name is given). */
  entry(name?: string): ManagedTarget | undefined
  /** The worker environment of a run on this target: generator config and, if there is one, the key. */
  runEnv(entry: ManagedTarget): Record<string, string>
  /** Makes sure the target has the current version of a task (a no-op on the target it lives on). */
  syncTask(entry: ManagedTarget, taskId: string): Promise<void>
  /** Where tasks are created and read from: the local target if there is one, else the first. */
  taskSource(): ManagedTarget | undefined
  testTarget(target: TargetConfig): Promise<TargetTestReport>
  /** Starts a deploy in the background and returns its job id. */
  deploy(target: TargetConfig): string
  jobLog(jobId: string, since?: number): JobLog
  testModel(args: EraParams['model.test']): Promise<ModelTestReport>
  /** The folders a target uses when its own are left empty. */
  targetDefaults(target: TargetConfig): TargetDefaults
  /** One folder of a target: through its service when online, else over ssh or on this machine. */
  listFolder(where: FolderWhere, path: string, files: boolean): Promise<FsListing>
  makeFolder(where: FolderWhere, path: string): Promise<string>
  /** Records a server's host key the user decided to trust (first contact). */
  trustHostKey(host: string, port: number | undefined, line: string): { trusted: boolean; fingerprint: string }
  trustedHosts(): readonly string[]
}

/** Where to list folders: a saved target by name, or a draft (a server not saved yet). */
export interface FolderWhere {
  target: string | undefined
  draft: TargetConfig | undefined
}

/** One service-backed method: how it maps onto the target's client. */
const DISPATCH: Partial<{
  [M in EraMethod]: (client: EraClient, params: EraParams[M], env: Record<string, string>) => Promise<EraResults[M]>
}> = {
  health: (client) => client.health(),
  'tasks.list': (client) => client.listTasks(),
  'runs.create': (client, params, env) =>
    client.createRun({ ...params.body, env: { ...env, ...(params.body.env ?? {}) } }),
  'runs.list': (client) => client.listRuns(),
  'runs.get': (client, params) => client.getRun(params.runId),
  'runs.events': (client, params) => client.getEvents(params.runId, params.since ?? 0, params.limit ?? 500),
  'candidates.get': (client, params) => client.getCandidate(params.runId, params.candidateId),
  'candidates.compare': (client, params) => client.compare(params.runId, params.a, params.b),
  'files.get': (client, params) => client.getFile(params.runId, params.path, params.maxBytes),
  'runs.stop': (client, params) => client.stopRun(params.runId),
  'entries.list': (client) => client.listEntries(),
  'entries.start': (client, params) => client.startEntry(params.entryId, params.body),
  'runs.upstream': (client, params) => client.upstreamRun(params.runId),
}

type Dispatch = (client: EraClient, params: unknown, env: Record<string, string>) => Promise<unknown>

type FoldError = 'not-found' | 'forbidden' | 'bad-request' | 'service-unavailable'
const FOLDER_ERRORS: ReadonlySet<string> = new Set<FoldError>(['not-found', 'forbidden', 'bad-request', 'service-unavailable'])

/** A failure that is the client's or the deployment's fault and maps to a clean HTTP answer. */
class RouteError extends Error {
  constructor(
    readonly code: ErrorResponse['code'],
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'RouteError'
  }
}

function isEraMethod(value: string): value is EraMethod {
  return (ERA_METHODS as readonly string[]).includes(value)
}

/** The method is the single path segment after the prefix; anything else is not a method. */
export function extractMethod(requestUrl: string | undefined): string | undefined {
  const pathname = new URL(requestUrl ?? '/', 'http://dsh.internal').pathname
  if (!pathname.startsWith(`${ERA_API_PREFIX}/`)) return undefined
  const rest = pathname.slice(ERA_API_PREFIX.length + 1)
  return rest === '' || rest.includes('/') ? undefined : rest
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  let tooLarge = false
  for await (const chunk of req) {
    // Once over the limit nothing more is kept, but the request is still read to its end: a body
    // left unread fills the socket, and the browser waits for an answer it never gets.
    if (tooLarge) continue
    const buffer = Buffer.from(chunk as string | Uint8Array)
    total += buffer.length
    if (total > maxBytes) {
      tooLarge = true
      chunks.length = 0
      continue
    }
    chunks.push(buffer)
  }
  if (tooLarge) throw new RouteError('too-large', 'request body too large', 413)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new RouteError('bad-request', 'request body is not valid JSON', 400)
  }
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

/** Best-effort failure writer: never throws while the handler is already failing. */
function writeError(res: ServerResponse, error: { code: ErrorResponse['code']; message: string }, status: number): void {
  try {
    if (res.headersSent) {
      res.destroy()
      return
    }
    writeJson(res, status, { ok: false, error })
  } catch {
    // The socket is gone; there is nothing left to report.
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** HTTP status for a failure the service reported; `undefined` keeps the service's own status. */
function statusFor(code: EraClientCode, fallback: number | undefined): number {
  switch (code) {
    case 'unreachable':
      return 503
    case 'bad-request':
      return 400
    case 'not-found':
      return 404
    case 'forbidden':
      return 403
    case 'method-error':
      return 405
    case 'too-large':
      return 413
    case 'task-not-ready':
    case 'service-unavailable':
      return 409
    default:
      return fallback ?? 502
  }
}

/** The target a call is meant for, or a clean error saying why there is none. */
function requireTarget(host: EraHost, name: string | undefined): ManagedTarget {
  const entry = host.entry(name)
  if (entry === undefined) {
    throw new RouteError(
      'service-unavailable',
      name ? `unknown execution target "${name}"` : 'no execution target is configured: add one under 服务器',
      503,
    )
  }
  if (!entry.online) {
    throw new RouteError(
      'service-unavailable',
      `execution target "${entry.config.name}" is not online: ${entry.detail ?? 'not reachable'}`,
      503,
    )
  }
  return entry
}

async function handle(req: IncomingMessage, res: ServerResponse, host: EraHost): Promise<void> {
  if (!isTrustedApiRequest(req, host.trustedHosts())) {
    writeError(res, { code: 'forbidden', message: 'forbidden' }, 403)
    return
  }

  const method = extractMethod(req.url)
  if (method === undefined || !isEraMethod(method)) {
    writeError(res, { code: 'not-found', message: `unknown ERA API method "${method ?? ''}"` }, 404)
    return
  }
  if (req.method !== 'POST') {
    writeError(res, { code: 'method-error', message: 'method not allowed' }, 405)
    return
  }

  const body = EraRequestBody.safeParse(await readJsonBody(req, bodyLimitOf(method)))
  if (!body.success) {
    writeError(res, { code: 'bad-request', message: `invalid request body: ${body.error.message}` }, 400)
    return
  }
  const params = EraParamSchemas[method].safeParse(body.data.params)
  if (!params.success) {
    writeError(res, { code: 'bad-request', message: `invalid params for "${method}": ${params.error.message}` }, 400)
    return
  }

  const value = await dispatch(host, method, params.data)
  writeJson(res, 200, { ok: true, value })
}

async function dispatch(host: EraHost, method: EraMethod, data: unknown): Promise<unknown> {
  switch (method) {
    case 'client.config':
      return { pollMs: host.settingsView().pollMs, defaultTarget: host.defaultTarget(), targets: host.targets() }
    case 'settings.get':
      return host.settingsView()
    case 'settings.update': {
      const { patch, apiKey, passwords } = data as EraParams['settings.update']
      return host.updateSettings(patch, apiKey, passwords)
    }
    case 'targets.defaults':
      return host.targetDefaults((data as EraParams['targets.defaults']).target)
    case 'targets.trust': {
      const { host: server, port, key } = data as EraParams['targets.trust']
      return host.trustHostKey(server, port, key)
    }
    case 'fs.list': {
      const { target, draft, path, files } = data as EraParams['fs.list']
      return host.listFolder({ target, draft }, path, files ?? false)
    }
    case 'fs.mkdir': {
      const { target, draft, path } = data as EraParams['fs.mkdir']
      return { path: await host.makeFolder({ target, draft }, path) }
    }
    case 'targets.test':
      return host.testTarget((data as EraParams['targets.test']).target)
    case 'targets.deploy':
      return { jobId: host.deploy((data as EraParams['targets.deploy']).target) }
    case 'targets.log': {
      const { jobId, since } = data as EraParams['targets.log']
      return host.jobLog(jobId, since)
    }
    case 'model.test':
      return host.testModel(data as EraParams['model.test'])
    case 'tasks.save': {
      const { taskId, files, spec } = data as EraParams['tasks.save']
      const source = host.taskSource()
      if (source === undefined) throw new RouteError('service-unavailable', 'no execution target to save the task on', 503)
      const bundle = { task_id: taskId, files, ...(spec === undefined ? {} : { spec }) }
      const result = await source.client.importTask(bundle)
      // Every other online target gets the task right away; an offline one syncs it on the next run.
      const others = host.targets().filter((target) => target.online && target.name !== source.config.name)
      const synced = await Promise.all(
        others.map(async (target) => {
          const entry = host.entry(target.name)
          if (entry === undefined) return { target: target.name, ok: false, error: 'target vanished' }
          try {
            // A copy pushed to another target: the service keeps it out of that target's user root.
            await entry.client.importTask({ ...bundle, sync: true })
            return { target: target.name, ok: true, error: null }
          } catch (error) {
            return { target: target.name, ok: false, error: describe(error) }
          }
        }),
      )
      return { result, synced }
    }
    case 'tasks.files':
      return requireTarget(host, (data as EraParams['tasks.files']).target).client.taskFiles(
        (data as EraParams['tasks.files']).taskId,
      )
    case 'tasks.delete': {
      const { taskId } = data as EraParams['tasks.delete']
      const source = host.taskSource()
      if (source === undefined) throw new RouteError('service-unavailable', 'no execution target to delete the task on', 503)
      await source.client.deleteTask(taskId)
      for (const target of host.targets()) {
        if (!target.online || target.name === source.config.name) continue
        await host.entry(target.name)?.client.deleteTask(taskId).catch(() => undefined)
      }
      return { deleted: true }
    }
    case 'tasks.validate': {
      const { taskId, target } = data as EraParams['tasks.validate']
      const entry = requireTarget(host, target)
      await host.syncTask(entry, taskId)
      return entry.client.validateTask(taskId, { env: host.runEnv(entry) })
    }
    case 'runs.create': {
      const entry = requireTarget(host, (data as EraParams['runs.create']).target)
      const env = host.runEnv(entry)
      if (env.ERA_GENERATOR === 'openai' && !env.ERA_LLM_API_KEY) {
        throw new RouteError(
          'service-unavailable',
          '模型密钥还没有配置：到「模型」页填写，或设置环境变量后重启 DSH',
          409,
        )
      }
      if (env.ERA_SCRIPTED_PROGRAMS !== undefined && !existsSync(env.ERA_SCRIPTED_PROGRAMS)) {
        throw new RouteError(
          'service-unavailable',
          `脚本序列的目录不存在：${env.ERA_SCRIPTED_PROGRAMS}（到「模型」页修改脚本目录）`,
          409,
        )
      }
      await host.syncTask(entry, (data as EraParams['runs.create']).body.task_id)
      return (DISPATCH[method] as Dispatch)(entry.client, data, env)
    }
    case 'entries.list':
    case 'entries.start': {
      const named = (data as { target?: string }).target
      const entry = requireTarget(host, named)
      // Only a service that announces entries is asked, and then only with what the user
      // submitted. An older one gets the upgrade notice here: nothing is sent that it could
      // turn into a run of the plugin's own.
      if (!(await supportsEntries(entry))) throw new RouteError('service-unavailable', UPGRADE_NOTICE, 409)
      return (DISPATCH[method] as Dispatch)(entry.client, data, {})
    }
    default: {
      const named = (data as { target?: string }).target
      const entry = method === 'health' ? (host.entry(named) ?? requireTarget(host, named)) : requireTarget(host, named)
      return (DISPATCH[method] as Dispatch)(entry.client, data, {})
    }
  }
}

/** Registers `/era/api` on `ctx.webServer` and returns the disposer. */
export function registerEraRoutes(ctx: Context, host: EraHost): () => void {
  return ctx.webServer.register({
    kind: 'prefix',
    path: ERA_API_PREFIX,
    handler: async (req, res) => {
      try {
        await handle(req, res, host)
      } catch (error) {
        if (error instanceof EraClientError) {
          const code: ErrorResponse['code'] = error.code === 'unreachable' ? 'service-unavailable' : error.code
          writeError(res, { code, message: error.message }, statusFor(error.code, error.status))
          return
        }
        // A folder that is not there or not ours to read: the picker shows the reason. (A
        // RouteError already carries its own status and is handled below.)
        const folderCode = (error as { code?: unknown }).code
        if (!(error instanceof RouteError) && typeof folderCode === 'string' && FOLDER_ERRORS.has(folderCode)) {
          const code = folderCode as FoldError
          writeError(res, { code, message: describe(error) }, statusFor(code, undefined))
          return
        }
        // A refused change (invalid settings, a server removed while it has runs) is the user's to fix.
        if (error instanceof SettingsError) {
          writeError(res, { code: 'service-unavailable', message: error.message }, 409)
          return
        }
        const failure = error instanceof RouteError ? error : new RouteError('internal', describe(error), 500)
        if (failure.code === 'internal') ctx.logger.error(`dsh-era: /era/api failure — ${failure.message}`)
        writeError(res, { code: failure.code, message: failure.message }, failure.status)
      }
    },
  })
}

/** The web runtime's trust list, read per request (`ctx.get` is a lazy probe: the service is optional). */
export function trustedHostsOf(ctx: Context): () => readonly string[] {
  return () => {
    const runtime = ctx.get('webRuntime') as EraWebRuntime | undefined
    return runtime?.trustedHosts ?? []
  }
}

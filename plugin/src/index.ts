/**
 * dsh-era — host half entry.
 *
 * Settings live in one store (`~/.dsh/era/settings.json`, see settings.ts) that the dashboard
 * edits; the row config in `cordis.patch.yml` only seeds it the first time. Every target is an
 * `era-runner` service somewhere — this machine (`local`), a server reached through an SSH tunnel
 * (`ssh`), or an already reachable URL (`url`); the registry starts, stops and restarts them as
 * the settings change, with no restart of DSH.
 *
 * Named exports only (`name` / `inject` / `apply` / `Config`): a default export drops `inject`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { Config, type EraConfig } from './config.ts'
export {
  CONFIG_NS,
  Config,
  type EraConfig,
  type GeneratorKind,
  type TargetConfig,
  type TargetKind,
  type TopologyMode,
} from './config.ts'
import { deployTarget, testTarget } from './deploy.ts'
import { makeLocalFolder, listLocalFolder } from './localfs.ts'
import { JobRegistry } from './jobs.ts'
import { resolveLocalPythonBin, resolvesCommand, targetDefaults, TargetRegistry, type ManagedTarget } from './registry.ts'
import { registerEraRoutes, trustedHostsOf, type EraHost, type FolderWhere } from './routes.ts'
import { EraClientError } from './era-client.ts'
import { EraSettingsStore, SettingsError } from './settings.ts'
export { EraSettingsStore, SettingsError } from './settings.ts'
import { ERA_TOOL_NAMES, registerEraTools } from './tools.ts'
import type {
  EraSettings,
  EraSettingsView,
  GeneratorSettings,
  FsListing,
  JobLog,
  ModelTestReport,
  SettingsPatch,
  TargetConfig as TargetConfigWire,
  TaskSyncResult,
  TargetTestReport,
} from './wire.ts'
import { fingerprintOf, listRemoteFolder, makeRemoteFolder, trustHostKey } from './ssh.ts'
export { isLoopbackHostname, isTrustedApiRequest } from './trust-fence.ts'

/** Plugin identity for cordis.yml rows. */
export const name = 'dsh-era'

/** Services required before mounting: the web server that carries `/era/api`. */
export const inject = ['webServer']

/** `<plugin>/lib`: an empty path in the row config falls back to the repository around the plugin. */
const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '..', '..')
const dataHome = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'era')
const SETTINGS_FILE = join(dataHome, 'settings.json')

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** The effective target list of a row config: the configured one, or one built from the legacy fields. */
export function effectiveTargets(config: EraConfig): TargetConfigWire[] {
  if (config.targets.length > 0) {
    return config.targets.map((target) => ({ ...target, userTasksDir: '' }))
  }
  return [
    {
      name: 'local',
      kind: config.mode === 'local' ? 'local' : 'url',
      serviceUrl: config.serviceUrl,
      sshHost: '',
      localPort: 18766,
      remotePort: 18765,
      sshArgs: [],
      pythonBin: config.pythonBin,
      tasksDir: config.tasksDir,
      userTasksDir: '',
      runsDir: config.runsDir,
      logDir: config.logDir,
    },
  ]
}

/** The first store content: whatever the row config says (the one-time migration off YAML). */
export function migrateConfig(config: EraConfig): EraSettings {
  const targets = effectiveTargets(config)
  const generator: GeneratorSettings = {
    kind: config.generator,
    model: config.llmModel,
    baseUrl: config.llmBaseUrl,
    apiKeyEnv: config.llmApiKeyEnv,
    apiKey: '',
    temperature: 0.7,
    scriptedPrograms: config.scriptedPrograms,
  }
  return {
    pollMs: config.pollMs,
    tokenEnv: config.tokenEnv,
    toolsEnabled: config.toolsEnabled,
    defaultTarget: targets[0]?.name ?? 'local',
    generator,
    targets,
  }
}

/**
 * The worker environment of one run: generator config and, for a model, the key. The key comes
 * from the store (the user's explicit choice) or from the named environment variable.
 */
export function buildRunEnv(
  generator: GeneratorSettings,
  envKey: (name: string) => string | undefined,
  isLocal: boolean,
  defaultScriptedDir = '',
): Record<string, string> {
  const env: Record<string, string> = { ERA_GENERATOR: generator.kind }
  if (generator.kind === 'openai') {
    env.ERA_LLM_API_KEY_ENV = 'ERA_LLM_API_KEY'
    if (generator.model !== '') env.ERA_LLM_MODEL = generator.model
    if (generator.baseUrl !== '') env.ERA_LLM_BASE_URL = generator.baseUrl
    env.ERA_LLM_TEMPERATURE = String(generator.temperature)
    const key = generator.apiKey !== '' ? generator.apiKey : (envKey(generator.apiKeyEnv) ?? '')
    if (key !== '') env.ERA_LLM_API_KEY = key
  } else if (isLocal) {
    // A folder on this machine means nothing on a server; servers use the programs shipped at deploy.
    const scriptedDir = generator.scriptedPrograms !== '' ? generator.scriptedPrograms : defaultScriptedDir
    if (scriptedDir !== '') env.ERA_SCRIPTED_PROGRAMS = scriptedDir
  }
  return env
}

export function apply(ctx: Context, config: EraConfig): void {
  const store = new EraSettingsStore(SETTINGS_FILE, () => migrateConfig(config))
  if (store.recovered !== null) ctx.logger.warn(`dsh-era: ${store.recovered}`)

  const registry = new TargetRegistry(ctx, {
    repositoryRoot,
    dataHome,
    token: process.env[store.get().tokenEnv],
    passwordOf: (target) => store.passwordOf(target),
    log: (message) => ctx.logger.info(`dsh-era: ${message}`),
  })
  registry.apply(store.get())
  ctx.effect(() => () => registry.disposeAll(), 'dsh-era: execution targets')
  // A password replaced from the dashboard is not part of the target definition, so the
  // store says which targets changed beyond their definition and those are restarted.
  ctx.effect(
    () =>
      store.subscribe(() => {
        registry.apply(store.get(), store.takePasswordChanges())
      }),
    'dsh-era: settings → execution targets',
  )

  // Deploys are on record in `<data home>/deploys.json`, so one that was going when DSH was
  // closed is still known after the restart (and is no longer shown as going).
  const jobs = new JobRegistry({ file: join(dataHome, 'deploys.json') })
  jobs.restore()
  /** Hash of the task bundle each target last received; a target that is up to date is not re-sent. */
  const synced = new Map<string, string>()

  const envKey = (name: string): string | undefined => process.env[name]
  const settingsView = (): EraSettingsView => store.view(envKey)
  const entryOf = (name?: string): ManagedTarget | undefined => {
    if (name !== undefined) return registry.resolve(name)
    const settings = store.get()
    const preferred = settings.targets.some((target) => target.name === settings.defaultTarget)
      ? settings.defaultTarget
      : settings.targets[0]?.name
    return preferred === undefined ? undefined : registry.resolve(preferred)
  }

  const syncTask = async (entry: ManagedTarget, taskId: string): Promise<void> => {
    const source = registry.source()
    if (source === undefined || source.config.name === entry.config.name) return
    const bundle = await source.client.taskFiles(taskId)
    const key = `${entry.config.name}\n${taskId}`
    if (synced.get(key) === bundle.hash) return
    // sync: a pushed copy, kept by the target outside its user root.
    await entry.client.importTask({ task_id: taskId, files: bundle.files, sync: true })
    synced.set(key, bundle.hash)
  }

  /**
   * Pushes a task to one machine by hand — what a save pushes to every online machine, for the
   * one that did not take it. It is the same import and nothing more: no run comes of it, however
   * often it is asked for.
   */
  const syncTaskTo = async (entry: ManagedTarget, taskId: string): Promise<TaskSyncResult> => {
    const source = registry.source()
    // The machine the task is saved on already holds it.
    if (source === undefined || source.config.name === entry.config.name) {
      return { target: entry.config.name, ok: true, error: null, result: null }
    }
    try {
      const bundle = await source.client.taskFiles(taskId)
      const result = await entry.client.importTask({ task_id: taskId, files: bundle.files, sync: true })
      synced.set(`${entry.config.name}\n${taskId}`, bundle.hash)
      return { target: entry.config.name, ok: true, error: null, result }
    } catch (error) {
      return { target: entry.config.name, ok: false, error: messageOf(error), result: null }
    }
  }

  /** A draft as the form holds it, completed with what is stored for a server of that name. */
  const fullTarget = (target: TargetConfigWire): TargetConfigWire => {
    const saved = store.get().targets.find((item) => item.name === target.name)
    return {
      ...target,
      auth: target.auth ?? saved?.auth ?? 'key',
      password: target.password !== undefined ? target.password : saved ? store.passwordOf(saved) : '',
    }
  }

  /** Folders of a target: through its service when online, else over ssh or on this machine. */
  const listFolder = async (where: FolderWhere, path: string, files: boolean): Promise<FsListing> => {
    const entry = where.target === undefined ? undefined : registry.resolve(where.target)
    const config = where.draft ?? entry?.config
    if (config === undefined) {
      throw Object.assign(new Error(`unknown execution target "${where.target ?? ''}"`), { code: 'not-found' })
    }
    if (entry !== undefined && entry.online) {
      try {
        return await entry.client.fsList(path, files)
      } catch (error) {
        // A service from before the picker existed answers 404 for the route: list over ssh then.
        const missingRoute = error instanceof EraClientError && error.status === 404 && error.code === 'internal'
        if (!(config.kind === 'ssh' && missingRoute)) throw error
      }
    }
    if (config.kind === 'local') return listLocalFolder(path, files)
    if (config.kind === 'ssh') {
      const ssh = { ...fullTarget(config), dataHome }
      const listing = await listRemoteFolder(ssh, path, files)
      return { ...listing, entries: listing.entries.map((item) => ({ ...item, size: null })) }
    }
    throw Object.assign(new Error(`execution target "${config.name}" is not online: ${entry?.detail ?? 'not reachable'}`), { code: 'service-unavailable' })
  }

  const makeFolder = async (where: FolderWhere, path: string): Promise<string> => {
    const entry = where.target === undefined ? undefined : registry.resolve(where.target)
    const config = where.draft ?? entry?.config
    if (entry !== undefined && entry.online) {
      try {
        return (await entry.client.fsMkdir(path)).path
      } catch (error) {
        const missingRoute = error instanceof EraClientError && error.status === 404 && error.code === 'internal'
        if (!(config?.kind === 'ssh' && missingRoute)) throw error
      }
    }
    if (config === undefined) {
      throw Object.assign(new Error(`unknown execution target "${where.target ?? ''}"`), { code: 'not-found' })
    }
    if (config.kind === 'local') return makeLocalFolder(path)
    if (config.kind === 'ssh') return makeRemoteFolder({ ...fullTarget(config), dataHome }, path)
    throw Object.assign(new Error(`execution target "${config.name}" is not online: ${entry?.detail ?? 'not reachable'}`), { code: 'service-unavailable' })
  }

  const host: EraHost = {
    settingsView,
    updateSettings: (patch, apiKey, passwords = {}) => {
      // A server with runs going keeps its tunnel: the dashboard could no longer reach them.
      if (patch.targets !== undefined) {
        const kept = new Set(patch.targets.map((target) => target.name))
        const busy = registry.status().filter((target) => !kept.has(target.name) && ((target.health?.active_runs ?? 0) + (target.health?.queued_runs ?? 0)) > 0)
        if (busy.length > 0) {
          throw new SettingsError(`execution target ${busy.map((target) => target.name).join(', ')} still has runs going or queued`)
        }
      }
      store.update(patch, apiKey, passwords)
      return settingsView()
    },
    targets: () => registry.status(),
    defaultTarget: () => store.get().defaultTarget || null,
    entry: entryOf,
    runEnv: (entry) => {
      const bundledScripted = join(repositoryRoot, 'examples', 'scripted')
      return buildRunEnv(
        store.get().generator,
        envKey,
        entry.config.kind === 'local',
        existsSync(bundledScripted) ? bundledScripted : '',
      )
    },
    syncTask,
    syncTaskTo,
    taskSource: () => registry.source(),
    testTarget: (target) =>
      testTarget({
        target,
        localVersion: registry.source()?.health?.version ?? null,
        pythonBinResolves: (bin) => resolvesCommand(resolveLocalPythonBin(bin, repositoryRoot)),
        dataHome,
        password: target.auth === 'password' ? (target.password ?? (store.get().targets.find((item) => item.name === target.name) ? store.passwordOf(store.get().targets.find((item) => item.name === target.name)!) : '')) : undefined,
      }),
    deploy: (target) => {
      // Whether the server has a service now decides what a failure — or an interruption — may have left.
      const hadService = registry.status().find((status) => status.name === target.name)?.online === true
      const job = jobs.create({ kind: 'deploy', target: target.name, hadService })
      const started = Date.now()
      const saved = store.get().targets.find((item) => item.name === target.name)
      void deployTarget({
        target,
        generatorKind: store.get().generator.kind,
        repoRoot: repositoryRoot,
        dataHome,
        password: target.auth === 'password' ? (target.password ?? (saved ? store.passwordOf(saved) : '')) : undefined,
        log: (line) => jobs.append(job, line),
      })
        .then((outcome) => {
          jobs.append(job, outcome.ok ? 'done: the service is up on the server' : 'deploy failed')
          jobs.finish(job, outcome.ok, outcome.exitCode)
        })
        .catch((error: unknown) => {
          jobs.append(job, `deploy failed: ${messageOf(error)} (${Math.round((Date.now() - started) / 1000)}s)`)
          jobs.finish(job, false, null)
        })
      return job.id
    },
    jobLog: (jobId, since): JobLog => {
      const job = jobs.get(jobId)
      if (job === undefined) return { lines: [], done: true, ok: null, exitCode: null, until: 0 }
      const from = Math.min(since ?? 0, job.lines.length)
      return {
        lines: job.lines.slice(from),
        done: job.done,
        ok: job.ok,
        exitCode: job.exitCode,
        until: job.lines.length,
        target: job.target,
        hadService: job.hadService,
        interrupted: job.interrupted,
      }
    },
    deployJobs: () =>
      jobs.list().map((job) => ({
        jobId: job.id,
        target: job.target,
        startedAt: job.startedAt,
        done: job.done,
        ok: job.ok,
        hadService: job.hadService,
        interrupted: job.interrupted,
      })),
    targetDefaults: (target) => targetDefaults(target, { dataHome, repositoryRoot }),
    listFolder,
    makeFolder,
    trustHostKey: (_host, _port, line) => {
      // The line is the one ssh-keyscan returned (host, key type, key); its digest is what was shown.
      const fingerprint = fingerprintOf(line)
      trustHostKey(dataHome, { line, fingerprint, host: line.split(/\s+/)[0] ?? '' })
      return { trusted: true, fingerprint }
    },
    testModel: async (args): Promise<ModelTestReport> => {
      const generator = store.get().generator
      const key = args.apiKey !== undefined && args.apiKey !== '' ? args.apiKey : generator.apiKey !== '' ? generator.apiKey : (envKey(args.apiKeyEnv) ?? '')
      const redact = (text: string): string => (key === '' ? text : text.split(key).join('•'))
      if (key === '') return { ok: false, latencyMs: 0, message: '没有可用的密钥：填写密钥，或设置环境变量后重启 DSH' }
      const started = Date.now()
      try {
        const response = await fetch(`${args.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: args.model, messages: [{ role: 'user', content: 'Reply with the single word: ok' }], max_tokens: 8 }),
          signal: AbortSignal.timeout(30_000),
        })
        const latencyMs = Date.now() - started
        if (!response.ok) return { ok: false, latencyMs, message: `接口返回 HTTP ${response.status}：${redact((await response.text()).slice(0, 200))}` }
        const payload = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> }
        const content = payload.choices?.[0]?.message?.content
        return typeof content === 'string'
          ? { ok: true, latencyMs, message: `模型回复：${content.slice(0, 60)}` }
          : { ok: false, latencyMs, message: '接口可用，但返回里没有 choices[0].message.content' }
      } catch (error) {
        return { ok: false, latencyMs: Date.now() - started, message: redact(messageOf(error)) }
      }
    },
    trustedHosts: trustedHostsOf(ctx),
  }

  ctx.effect(() => registerEraRoutes(ctx, host), 'dsh-era: /era/api')

  // The tools service is optional: without it the dashboard still works.
  ctx.inject(['tools'], (toolsCtx) => {
    if (!store.get().toolsEnabled) return
    toolsCtx.effect(() => {
      const dispose = registerEraTools(toolsCtx, (targetName?: string) => entryOf(targetName)?.client ?? undefined)
      ctx.logger.info(`dsh-era: ${ERA_TOOL_NAMES.length} conversation tools registered (${ERA_TOOL_NAMES.join(', ')})`)
      return dispose
    }, 'dsh-era: tools')
  })
}

/** The server-side install script, for anything that needs to show or ship it. */
export function installScript(): string {
  const path = join(repositoryRoot, 'deploy', 'era-server-install.sh')
  return existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : ''
}

export type { SettingsPatch, TargetTestReport }

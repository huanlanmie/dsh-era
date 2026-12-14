/**
 * The execution targets the host half currently manages: one client each, plus the resource that
 * reaches it — a supervised local service, an SSH tunnel, or nothing (a reachable URL).
 *
 * `apply(settings)` reconciles the managed set with the settings: a target that was added starts
 * right away, one that was removed stops, one that was edited restarts. Nothing waits for a
 * restart of DSH. A slow background probe keeps `online`, `detail` and the last health report
 * current for the dashboard.
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { EraClient } from './era-client.ts'
import { sameTarget } from './settings.ts'
import { EraSupervisor, type SupervisorStatus } from './supervisor.ts'
import { SshTunnel, type TunnelState } from './tunnels.ts'
import type { EraSettings, HealthResponse, TargetConfig, TargetDefaults, TargetStatus } from './wire.ts'

const HEALTH_INTERVAL_MS = 15_000

export interface ManagedTarget {
  readonly config: TargetConfig
  readonly client: EraClient
  online: boolean
  /** The last connection problem in words, when the target is not online. */
  detail: string | null
  health: HealthResponse | null
  supervisorStatus(): SupervisorStatus | undefined
}

export interface RegistryOptions {
  repositoryRoot: string
  /** `<DSH home>/era`: the default place for the local service's runs, logs and user tasks. */
  dataHome: string
  token: string | undefined
  /** The ssh password of a target that logs in with one (saved, or given for this session). */
  passwordOf: (target: TargetConfig) => string
  log: (message: string) => void
}

/** Where a target keeps its folders when its own fields are left empty (what the form shows). */
export function targetDefaults(target: TargetConfig, opts: { dataHome: string; repositoryRoot: string }): TargetDefaults {
  if (target.kind === 'local') {
    return {
      tasksDir: target.tasksDir === '' ? resolve(opts.repositoryRoot, 'tasks') : target.tasksDir,
      userTasksDir: target.userTasksDir === '' ? join(opts.dataHome, 'tasks') : target.userTasksDir,
      syncedTasksDir: target.userTasksDir === '' ? join(opts.dataHome, 'tasks-synced') : resolve(target.userTasksDir, '..', 'tasks-synced'),
      runsDir: target.runsDir === '' ? join(opts.dataHome, 'runs') : target.runsDir,
      logDir: target.logDir === '' ? join(opts.dataHome, 'logs') : target.logDir,
      entriesDir: join(opts.dataHome, 'entries'),
    }
  }
  // A server: the layout the install script makes under the login user's home.
  return {
    tasksDir: target.tasksDir === '' ? '~/era/app/tasks' : target.tasksDir,
    userTasksDir: target.userTasksDir === '' ? '~/era/tasks' : target.userTasksDir,
    syncedTasksDir: target.userTasksDir === '' ? '~/era/tasks-synced' : '~/tasks-synced',
    runsDir: target.runsDir === '' ? '~/era/runs' : target.runsDir,
    logDir: target.logDir === '' ? '~/era/logs' : target.logDir,
    entriesDir: '~/era/entries',
  }
}

interface Entry extends ManagedTarget {
  config: TargetConfig
  client: EraClient
  online: boolean
  detail: string | null
  health: HealthResponse | null
  supervisor?: EraSupervisor
  tunnel?: SshTunnel
  tunnelState: TunnelState
  probe?: NodeJS.Timeout
  probing: boolean
  dispose: () => void
}

/** Whether `pythonBin` names a runnable program (`era` on PATH only counts when PATH really has it). */
export function resolvesCommand(pythonBin: string): boolean {
  if (pythonBin === '') return false
  if (pythonBin.includes('/') || pythonBin.includes('\\')) return existsSync(pythonBin)
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [pythonBin], { windowsHide: true })
  return probe.status === 0
}

/**
 * Resolves the local `era` launcher: an explicit path stays untouched; an empty value or bare
 * `era` prefers PATH and otherwise falls back to `<repo>/python/.venv` created by `uv sync`.
 */
export function resolveLocalPythonBin(
  pythonBin: string,
  repositoryRoot: string,
  platform: NodeJS.Platform = process.platform,
  hasCommand: (cmd: string) => boolean = resolvesCommand,
): string {
  const configured = pythonBin.trim()
  if (configured !== '' && configured !== 'era') return configured
  if (hasCommand('era')) return 'era'
  const venvBin =
    platform === 'win32'
      ? join(repositoryRoot, 'python', '.venv', 'Scripts', 'era.exe')
      : join(repositoryRoot, 'python', '.venv', 'bin', 'era')
  if (existsSync(venvBin)) return venvBin
  return 'era'
}

export class TargetRegistry {
  private readonly entries = new Map<string, Entry>()
  private readonly opts: RegistryOptions

  constructor(
    private readonly ctx: Context,
    opts: RegistryOptions,
  ) {
    this.opts = opts
  }

  /**
   * Reconciles the managed targets with the settings (see the module comment). A target in
   * `changed` is restarted even if its definition reads the same: its password, which is not part
   * of that definition, was replaced.
   */
  apply(settings: EraSettings, changed: ReadonlySet<string> = new Set()): void {
    const wanted = new Map(settings.targets.map((target) => [target.name, target]))
    for (const [name, entry] of [...this.entries]) {
      const next = wanted.get(name)
      if (next === undefined) {
        this.opts.log(`target ${name}: removed`)
        this.stop(entry)
        this.entries.delete(name)
      } else if (!sameTarget(next, entry.config) || changed.has(name)) {
        this.opts.log(`target ${name}: changed, restarting`)
        this.stop(entry)
        this.entries.set(name, this.start(next))
      } else {
        entry.config = next
      }
    }
    for (const [name, target] of wanted) {
      if (!this.entries.has(name)) {
        this.opts.log(`target ${name}: added (${target.kind})`)
        this.entries.set(name, this.start(target))
      }
    }
  }

  resolve(name?: string): Entry | undefined {
    if (name === undefined) return this.entries.values().next().value as Entry | undefined
    return this.entries.get(name)
  }

  /** The target through which tasks are created and read: the local one if there is, else the first. */
  source(): Entry | undefined {
    for (const entry of this.entries.values()) {
      if (entry.config.kind === 'local') return entry
    }
    return this.entries.values().next().value as Entry | undefined
  }

  status(): TargetStatus[] {
    return [...this.entries.values()].map((entry) => ({
      name: entry.config.name,
      kind: entry.config.kind,
      online: entry.online,
      detail: entry.detail,
      health: entry.health,
    }))
  }

  disposeAll(): void {
    for (const entry of this.entries.values()) this.stop(entry)
    this.entries.clear()
  }

  private stop(entry: Entry): void {
    entry.dispose()
  }

  private start(target: TargetConfig): Entry {
    const client = new EraClient({ baseUrl: target.serviceUrl, token: this.opts.token, timeoutMs: 15_000 })
    const entry: Entry = {
      config: target,
      client,
      online: target.kind === 'url',
      detail: null,
      health: null,
      tunnelState: 'stopped',
      probing: false,
      dispose: () => {},
      supervisorStatus: () => entry.supervisor?.getStatus(),
    }
    const disposers: Array<() => void> = []
    entry.dispose = () => {
      for (const dispose of disposers.splice(0)) dispose()
    }
    if (target.kind === 'local') this.startLocal(entry, disposers)
    if (target.kind === 'ssh') this.startTunnel(entry, disposers)
    // A slow probe keeps the status line honest; it never blocks a request.
    const probe = setInterval(() => void this.probe(entry), HEALTH_INTERVAL_MS)
    probe.unref?.()
    entry.probe = probe
    disposers.push(() => clearInterval(probe))
    void this.probe(entry)
    return entry
  }

  private startLocal(entry: Entry, disposers: Array<() => void>): void {
    const target = entry.config
    const pythonBin = resolveLocalPythonBin(target.pythonBin, this.opts.repositoryRoot)
    if (!resolvesCommand(pythonBin)) {
      entry.online = false
      entry.detail = `找不到启动服务的程序「${pythonBin}」`
      this.ctx.logger.warn(`dsh-era: target ${target.name}: ${entry.detail}`)
      return
    }
    const url = new URL(target.serviceUrl)
    const home = this.opts.dataHome
    const supervisor = new EraSupervisor({
      command: [
        pythonBin,
        'serve',
        '--host',
        url.hostname,
        '--port',
        url.port || '80',
        '--tasks-dir',
        target.tasksDir === '' ? resolve(this.opts.repositoryRoot, 'tasks') : target.tasksDir,
        '--user-tasks-dir',
        target.userTasksDir === '' ? join(home, 'tasks') : target.userTasksDir,
        // Copies pushed to this machine from another target live beside the user tasks.
        '--synced-tasks-dir',
        target.userTasksDir === '' ? join(home, 'tasks-synced') : resolve(target.userTasksDir, '..', 'tasks-synced'),
        '--runs-dir',
        target.runsDir === '' ? join(home, 'runs') : target.runsDir,
        // Original entries: the ones shipped with this checkout, and the machine's own.
        '--entries-dir',
        resolve(this.opts.repositoryRoot, 'entries'),
        '--user-entries-dir',
        join(home, 'entries'),
      ],
      cwd: this.opts.repositoryRoot,
      logDir: target.logDir === '' ? join(home, 'logs') : target.logDir,
      probe: () => entry.client.health(),
      healthTimeoutMs: 30_000,
      onExit: () => {
        entry.online = false
        entry.health = null
      },
    })
    entry.supervisor = supervisor
    disposers.push(() => supervisor.stop())
    void supervisor
      .start()
      .then(() => {
        entry.online = true
        this.opts.log(`target ${entry.config.name}: ERA service is up at ${entry.config.serviceUrl}`)
      })
      .catch((error: unknown) => {
        entry.online = false
        const detail = supervisor.getStatus().message ?? (error instanceof Error ? error.message : String(error))
        entry.detail = detail
        this.ctx.logger.warn(`dsh-era: target ${entry.config.name}: ${detail}`)
      })
  }

  private startTunnel(entry: Entry, disposers: Array<() => void>): void {
    const target = entry.config
    const tunnel = new SshTunnel(
      {
        sshHost: target.sshHost,
        localPort: target.localPort,
        remotePort: target.remotePort,
        sshArgs: target.sshArgs,
        auth: target.auth ?? 'key',
        password: this.opts.passwordOf(target),
        onState: (state, message) => {
        entry.tunnelState = state
        if (state === 'error') {
          entry.detail = message ?? 'tunnel problem'
          entry.online = false
        }
        if (state === 'up') {
          entry.detail = null
          // The service behind a tunnel that just came up is asked right away, not 15 s later.
          void this.probe(entry)
        }
        if (state === 'error' && message !== undefined) entry.detail = message
      },
      },
      { dataHome: this.opts.dataHome },
    )
    entry.tunnel = tunnel
    disposers.push(() => tunnel.stop())
    tunnel.start()
  }

  private async probe(entry: Entry): Promise<void> {
    if (entry.probing) return
    if (entry.config.kind === 'local' && entry.supervisor?.getStatus().state !== 'running') return
    if (entry.config.kind === 'ssh' && entry.tunnelState !== 'up' && entry.tunnelState !== 'starting') {
      entry.online = false
      return
    }
    entry.probing = true
    try {
      // Through the target's own client: it carries the service token, if there is one.
      entry.health = await entry.client.health()
      entry.online = true
      entry.detail = null
    } catch (error: unknown) {
      // A tunnel that is still coming up is not an error; anything else is reported in words.
      const starting = entry.config.kind === 'ssh' && entry.tunnelState === 'starting'
      entry.online = false
      entry.health = null
      entry.detail = starting
        ? null
        : entry.config.kind === 'ssh'
          ? '连不上服务器上的 ERA 服务：检查服务器上的服务是否在运行，或在「服务器」页点「部署 / 更新」'
          : (error instanceof Error ? error.message : String(error))
    } finally {
      entry.probing = false
    }
  }
}

/**
 * Local topology (D9): the plugin starts and supervises `era serve` and releases it when the
 * plugin unloads. In `remote` mode no supervisor exists and the plugin only connects.
 *
 * Search runs never live in this process's memory: each run is a worker subprocess of the
 * service, so a DSH restart or a service restart leaves running searches untouched.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'

export type SupervisorState = 'stopped' | 'starting' | 'running' | 'stopping' | 'error'

export interface SupervisorStatus {
  state: SupervisorState
  pid?: number
  message?: string
}

export interface EraSupervisorOptions {
  /** The command line of `era serve`, for example `['era.exe', 'serve', '--port', '8765']`. */
  command: string[]
  cwd?: string
  env?: Record<string, string>
  /** Folder receiving the service log; omitted disables logging to a file. */
  logDir?: string
  /** Resolves once the service answers its health check. */
  probe: () => Promise<unknown>
  /** How long `start()` waits for the health check before giving up. */
  healthTimeoutMs?: number
  /** Called whenever the service process exits, with the resulting status. */
  onExit?: (status: SupervisorStatus) => void
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export class EraSupervisor {
  private child: ChildProcess | undefined
  private status: SupervisorStatus = { state: 'stopped' }

  constructor(readonly options: EraSupervisorOptions) {}

  getStatus(): SupervisorStatus {
    return this.status
  }

  /** Spawns the service and waits until it answers the health check. */
  async start(): Promise<void> {
    if (this.child !== undefined) return
    const [command, ...args] = this.options.command
    if (command === undefined || command === '') {
      this.status = { state: 'error', message: 'no executable configured for the ERA service' }
      throw new Error(this.status.message)
    }

    let logFd: number | undefined
    if (this.options.logDir) {
      mkdirSync(this.options.logDir, { recursive: true })
      logFd = openSync(join(this.options.logDir, `era-service-${new Date().toISOString().replace(/[:.]/g, '-')}.log`), 'a')
    }

    this.status = { state: 'starting' }
    const child = spawn(command, args, {
      cwd: this.options.cwd,
      env: { ...process.env, ...this.options.env },
      stdio: ['ignore', logFd ?? 'ignore', logFd ?? 'ignore'],
      windowsHide: true,
    })
    this.child = child

    // Windows does not terminate children when the parent dies: re-kill on our own exit.
    const onParentExit = (): void => {
      if (child.exitCode === null) child.kill()
    }
    process.on('exit', onParentExit)

    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
    child.on('error', (error) => {
      this.status = { state: 'error', message: `cannot start the ERA service: ${error.message}` }
    })
    child.on('exit', (code, signal) => {
      process.off('exit', onParentExit)
      if (logFd !== undefined) closeSync(logFd)
      if (this.child === child) {
        this.child = undefined
        const wasStopping = this.status.state === 'stopping'
        this.status = wasStopping
          ? { state: 'stopped' }
          : { state: 'error', message: `the ERA service exited (code ${code ?? 'null'}, signal ${signal ?? 'none'})` }
        this.options.onExit?.(this.status)
      }
    })

    const deadline = Date.now() + (this.options.healthTimeoutMs ?? 20_000)
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`the ERA service exited early with code ${child.exitCode}`)
      try {
        await this.options.probe()
        this.status = { state: 'running', pid: child.pid }
        return
      } catch {
        await sleep(250)
      }
    }
    await this.stop()
    await exited
    throw new Error(`the ERA service did not become healthy within ${this.options.healthTimeoutMs ?? 20_000} ms`)
  }

  /** Stops the service. Running searches are worker subprocesses and keep going. */
  async stop(): Promise<void> {
    const child = this.child
    if (child === undefined) return
    this.status = { state: 'stopping' }
    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
    child.kill()
    await Promise.race([exited, sleep(5_000)])
    if (child.exitCode === null) child.kill('SIGKILL')
    await exited
    this.status = { state: 'stopped' }
  }
}

/**
 * SSH tunnel to one remote execution target.
 *
 * The service on the target listens on its loopback only; the tunnel is the only path to it:
 *   ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes -L 127.0.0.1:<local>:127.0.0.1:<remote> <host>
 * (a target with password authentication drops BatchMode and answers through the askpass helper,
 * see ssh.ts).
 *
 * The tunnel dies with the plugin (an effect disposer). A tunnel that exits on its own is
 * restarted with a backoff, because network drops are routine; the search on the target is a
 * separate process and does not care.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { sshInvocation, type SshHome, type SshTarget } from './ssh.ts'

export type TunnelState = 'stopped' | 'starting' | 'up' | 'retrying' | 'error'

export interface SshTunnelOptions extends SshTarget {
  /** Loopback port on THIS machine that forwards to the target's service. */
  localPort: number
  /** The service's port on the target (default 18765). */
  remotePort?: number
  /** Fired on every state change, for the host log. */
  onState?: (state: TunnelState, message?: string) => void
}

const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000]
const RETRY_CAP_MS = 30_000

export class SshTunnel {
  private child: ChildProcess | undefined
  private state: TunnelState = 'stopped'
  private retryTimer: NodeJS.Timeout | undefined
  private attempt = 0
  private stoppedByUs = false

  constructor(
    readonly options: SshTunnelOptions,
    readonly home: SshHome,
  ) {}

  getState(): TunnelState {
    return this.state
  }

  /** The ssh command line, exposed for tests and for the settings card. */
  commandLine(): string[] {
    return [
      'ssh',
      '-N',
      ...sshInvocation(this.options, this.home).args,
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ServerAliveInterval=15',
      '-o',
      'ServerAliveCountMax=3',
      '-L',
      `127.0.0.1:${this.options.localPort}:127.0.0.1:${this.options.remotePort ?? 18765}`,
      this.options.sshHost,
    ]
  }

  start(): void {
    if (this.child !== undefined) return
    this.stoppedByUs = false
    this.spawn()
  }

  stop(): void {
    this.stoppedByUs = true
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer)
      this.retryTimer = undefined
    }
    const child = this.child
    this.child = undefined
    if (child !== undefined) {
      this.setState('stopped')
      child.kill()
    } else {
      this.setState('stopped')
    }
  }

  private setState(state: TunnelState, message?: string): void {
    this.state = state
    this.options.onState?.(state, message)
  }

  private spawn(): void {
    const [command = 'ssh', ...args] = this.commandLine()
    let env: NodeJS.ProcessEnv
    try {
      env = sshInvocation(this.options, this.home).env
    } catch (error) {
      this.setState('error', error instanceof Error ? error.message : String(error))
      return
    }
    // windowsHide keeps console windows off the user's desktop; the child writes nothing we need.
    const child: ChildProcess = spawn(command, args, { stdio: ['ignore', 'ignore', 'ignore'] as const, windowsHide: true, env })
    this.child = child
    this.setState(this.attempt === 0 ? 'starting' : 'retrying')
    child.on('exit', (code: number | null) => {
      if (this.child !== child) return
      this.child = undefined
      if (this.stoppedByUs) return
      // ExitOnForwardFailure makes a busy local port exit immediately; a refused password ends the
      // process the same way. Both are reported, then retried with a backoff.
      this.setState('error', `the tunnel exited (code ${code ?? 'null'}); retrying`)
      const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)] ?? RETRY_CAP_MS
      this.attempt += 1
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined
        if (!this.stoppedByUs) this.spawn()
      }, delay)
    })
    // A tunnel that stays up resets the backoff. There is no protocol handshake to observe,
    // so "up" simply means: alive for a few seconds after spawn.
    setTimeout(() => {
      if (this.child === child && !this.stoppedByUs) {
        this.attempt = 0
        this.setState('up')
      }
    }, 3000).unref?.()
  }
}

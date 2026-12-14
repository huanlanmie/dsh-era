/**
 * The server form's rules: what a fresh machine of each kind starts as, what keeps it from being
 * saved, when what was tested no longer counts, and what a deploy's log says in so many words.
 * Pure functions (no React, no DOM), so they are tested without rendering the page.
 */
import type { TargetConfig, TargetKind, TargetTestReport } from '../wire.ts'

/** A server reached over ssh: the only kind a service is deployed to from here. */
export type SshTarget = TargetConfig & { kind: 'ssh' }

const FIRST_SERVICE_PORT = 18765
const FIRST_TUNNEL_PORT = 18766

export type DraftProblem = 'nameRequired' | 'nameDuplicate' | 'sshHostRequired' | 'addressInvalid'

/** Ports a target definition uses: its service port and its tunnel port. */
function portsOf(target: TargetConfig): number[] {
  const ports = [target.localPort]
  try {
    ports.push(Number(new URL(target.serviceUrl).port || '80'))
  } catch {
    // An address that does not parse claims no port.
  }
  return ports
}

/** A fresh draft of a given kind, with ports no existing target uses. */
export function newTarget(kind: TargetKind, existing: readonly TargetConfig[]): TargetConfig {
  const taken = new Set<number>()
  for (const target of existing) for (const port of portsOf(target)) taken.add(port)
  const free = (start: number): number => {
    let port = start
    while (taken.has(port)) port += 1
    taken.add(port)
    return port
  }
  const tunnelPort = free(FIRST_TUNNEL_PORT)
  const servicePort = kind === 'local' ? free(FIRST_SERVICE_PORT) : tunnelPort
  return {
    name: '',
    kind,
    serviceUrl: `http://127.0.0.1:${servicePort}`,
    sshHost: '',
    remotePort: FIRST_SERVICE_PORT,
    localPort: tunnelPort,
    sshArgs: [],
    pythonBin: '',
    tasksDir: '',
    userTasksDir: '',
    runsDir: '',
    logDir: '',
  }
}

/** Splits extra ssh arguments on whitespace (quotes are not interpreted: none are needed here). */
export function splitArgs(text: string): string[] {
  return text.trim() === '' ? [] : text.trim().split(/\s+/)
}

/** The problem with the way a draft is reached (needed to test it), or null. */
export function addressProblem(draft: TargetConfig): 'sshHostRequired' | 'addressInvalid' | null {
  if (draft.kind === 'ssh' && draft.sshHost.trim() === '') return 'sshHostRequired'
  try {
    const url = new URL(draft.serviceUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'addressInvalid'
  } catch {
    return 'addressInvalid'
  }
  return null
}

/** The problem that keeps a draft from being saved, or null. */
export function draftProblem(draft: TargetConfig, others: readonly TargetConfig[]): DraftProblem | null {
  const name = draft.name.trim()
  if (name === '') return 'nameRequired'
  if (others.some((target) => target.name === name)) return 'nameDuplicate'
  return addressProblem(draft)
}

/**
 * What a connection test says something about: the kind of place, its host, its login and — for
 * a place reached by address — the address. Two forms with the same key are reached the same way,
 * so a report of one holds for the other; a different key means the report is about a machine
 * that is no longer being configured.
 */
export function connectionKey(draft: TargetConfig, args: string, typedPassword: string): string {
  return JSON.stringify([
    draft.kind,
    draft.sshHost.trim(),
    splitArgs(args).join(' '),
    draft.auth ?? 'key',
    draft.auth === 'password' ? typedPassword : '',
    draft.pythonBin.trim(),
    draft.kind === 'ssh' ? '' : draft.serviceUrl.trim(),
  ])
}

/** Where a server's service is installed: the folder its reported folders lie in (`~/era`). */
export function installRoot(defaults: { runsDir: string }): string | null {
  const runs = defaults.runsDir.replace(/[\\/]+$/, '')
  const cut = Math.max(runs.lastIndexOf('/'), runs.lastIndexOf('\\'))
  return cut > 0 ? runs.slice(0, cut) : null
}

/** What the test of a machine is doing while nothing has answered yet. */
export function checkingNow(kind: TargetKind, draft: TargetConfig): 'checkingLocal' | 'checkingUrl' | 'checkingSshPassword' | 'checkingSshKey' {
  if (kind === 'local') return 'checkingLocal'
  if (kind === 'url') return 'checkingUrl'
  return draft.auth === 'password' ? 'checkingSshPassword' : 'checkingSshKey'
}

/** What becomes of a deploy once it failed, by what its log says in so many words. */
export type DeployRecovery = 'nothing-to-restore' | 'restored' | 'unknown'

/**
 * What a failed deploy says about the service that was running before. The installer writes
 * `Previous ERA service restored` when it put the old service back; a failed deploy of a server
 * that had a service and no such line leaves its state to be checked, not assumed.
 */
export function deployRecovery(lines: readonly string[], failed: boolean, hadService: boolean): DeployRecovery | null {
  if (!failed) return null
  if (!hadService) return 'nothing-to-restore'
  return lines.some((line) => line.includes('Previous ERA service restored')) ? 'restored' : 'unknown'
}

/**
 * What the local machine's service says of itself. The service a deploy installs is this one:
 * a server that answers as it does runs the new service, and one that answers otherwise — an
 * older version, or the same version number without what this one can do — runs what ran before.
 */
export interface LocalService {
  version: string
  /** Its `/health` `capabilities`; absent from an older one. */
  capabilities?: string[]
}

/**
 * What the installed service can do that the one answering cannot. Nothing when their version
 * numbers differ: then that alone tells them apart, and the version is what the page shows.
 */
function missingOf(health: NonNullable<TargetTestReport['health']>, local: LocalService): string[] {
  if (health.version !== local.version) return []
  return (local.capabilities ?? []).filter((name) => !health.capabilities?.includes(name))
}

/** Whether the service that answers is the one a deploy installs: the local version, and nothing the local one can do is missing there. */
function isInstalled(health: NonNullable<TargetTestReport['health']>, local: LocalService): boolean {
  return health.version === local.version && missingOf(health, local).length === 0
}

/** What is true of a server once a deploy to it was cut short by a restart of the host. */
export type DeployVerdict =
  /** The service the deploy installs is running (the log says it came up, or the service answers as the installed one does). */
  | { kind: 'deployed'; version: string }
  /**
   * The service that ran before is what answers: it was never switched, or the installer put it
   * back (`restored`). `missing`: the version number is the same as the installed one's, and these
   * are what it cannot do — the reason it is told for the service that ran before.
   */
  | { kind: 'previous'; version: string; restored: boolean; missing: string[] }
  /** The server can be reached, and no ERA service answers on the port. */
  | { kind: 'absent' }
  /** Nothing can be said: the server itself could not be asked (`detail`: why). */
  | { kind: 'unknown'; detail: string }

/**
 * What became of a deploy that a restart of the host cut short. Nothing is assumed: the deploy's
 * own log says when the new service had come up, and otherwise the server's service is asked what
 * is running now (`report`: the connection test, with its health report). A server that cannot be
 * asked leaves the question open — "待确认", never a guess that it is fine.
 */
export function deployVerdict(
  deploy: { lines: readonly string[]; hadService: boolean },
  report: TargetTestReport | null,
  local: LocalService | null,
): DeployVerdict {
  // The installer's last line: the new service was up and verified when it was printed.
  if (deploy.lines.some((line) => line.startsWith('ERA ready on'))) return { kind: 'deployed', version: report?.health?.version ?? '' }
  if (report === null) return { kind: 'unknown', detail: '' }
  if (!report.sshOk) return { kind: 'unknown', detail: report.messages.join('；') }
  const health = report.health
  if (!report.serviceOk || health === null) return { kind: 'absent' }
  const restored = deploy.lines.some((line) => line.includes('Previous ERA service restored'))
  // Without a local service to compare with, the new service is told from the old by whether there was one.
  if (local === null) return deploy.hadService ? { kind: 'previous', version: health.version, restored, missing: [] } : { kind: 'deployed', version: health.version }
  return isInstalled(health, local)
    ? { kind: 'deployed', version: health.version }
    : { kind: 'previous', version: health.version, restored, missing: missingOf(health, local) }
}

/**
 * The phase a deploy is in, by the last line of its log that names one. The installer reports no
 * stages of its own: these are read off what it prints, and anything it does not name is "still
 * going" with its latest output shown.
 */
export function deployStage(lines: readonly string[]): 'packing' | 'uploading' | 'installing' | 'starting' | null {
  let stage: ReturnType<typeof deployStage> = null
  for (const line of lines) {
    if (line.startsWith('packing era-runner')) stage = 'packing'
    else if (line.startsWith('uploading ')) stage = 'uploading'
    else if (line.startsWith('installing on the server')) stage = 'installing'
    // From the archive check on, the new service is being started and looked over.
    else if (line.startsWith('Checking official archive')) stage = 'starting'
    else if (line.startsWith('ERA ready on')) return null
  }
  return stage
}

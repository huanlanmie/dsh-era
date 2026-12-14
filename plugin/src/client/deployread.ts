/**
 * Reading a deploy that is over (plugin/src/client/components/DeployWatcher.tsx does it for each
 * the panel knows): its log, when it came from the host's record, and — when the record says a
 * restart of the host cut it short — what its server says is true of its service now.
 *
 * Each deploy is read on its own. What was asked for is kept only while it is still waited for:
 * the machine's deploy is still this one, no newer asking superseded it, and nothing was said
 * since. Another deploy's answer arriving while this one was on its way is no reason to drop it.
 */
import type { TargetConfig, TargetTestReport } from '../wire.ts'
import { describeError } from './api.ts'
import type { DeployMemory } from './memory.ts'
import { deployVerdict, type DeployVerdict, type LocalService } from './serverform.ts'

/** The installer's last line, once the service it installs was up and looked over. */
const READY = 'ERA ready on'

/**
 * Whether a reading is still waited for: the machine's deploy is still this one, nothing was said
 * of it since, and no newer asking superseded it (asking again clears what was said, and is told
 * apart by `checks`).
 */
export function waitingFor(read: Pick<DeployMemory, 'jobId' | 'checks'>, now: DeployMemory | undefined): boolean {
  return now !== undefined && now.jobId === read.jobId && now.checks === read.checks && now.verdict === null
}

/** What reading a deploy needs from outside: the host's answers, and where what was found goes. */
export interface SettledReader {
  /** The log of the job, whole. */
  log(jobId: string): Promise<{ lines: string[] }>
  /** Asks the machine what is true of its service now. */
  test(config: TargetConfig): Promise<TargetTestReport>
  /** Keeps the log that was read. */
  keepLines(name: string, lines: readonly string[]): void
  /** Says what became of the deploy. */
  say(name: string, verdict: DeployVerdict): void
  /** Whether the deploy being read is still waited for (`waitingFor`). */
  current(): boolean
}

/**
 * Reads one deploy that is over. Its log is read when it came from the host's record; its server
 * is asked when a restart cut it short and nothing was said of it yet. Nothing is assumed from the
 * record alone: a server that cannot be asked leaves the question open.
 *
 * Returns what went wrong in the reading itself, for the page to report, or null.
 */
export async function readSettled(
  job: DeployMemory,
  reader: SettledReader,
  options: { config: TargetConfig | undefined; local: LocalService | null },
): Promise<unknown | null> {
  try {
    let lines: readonly string[] = job.lines
    if (job.fromRecord) {
      const log = await reader.log(job.jobId)
      if (!reader.current()) return null
      lines = log.lines
      reader.keepLines(job.name, log.lines)
    }
    if (!job.interrupted || job.verdict !== null) return null
    const asked = async (config: TargetConfig): Promise<DeployVerdict> => {
      try {
        return deployVerdict({ lines, hadService: job.hadService }, await reader.test(config), options.local)
      } catch (error) {
        return { kind: 'unknown', detail: describeError(error) }
      }
    }
    const verdict: DeployVerdict = lines.some((line) => line.startsWith(READY))
      ? // The installer's own word that the new service came up needs no second opinion.
        { kind: 'deployed', version: '' }
      : // A machine that is not configured any more cannot be asked.
        options.config === undefined
        ? { kind: 'unknown', detail: '' }
        : await asked(options.config)
    if (reader.current()) reader.say(job.name, verdict)
    return null
  } catch (error) {
    return error
  }
}

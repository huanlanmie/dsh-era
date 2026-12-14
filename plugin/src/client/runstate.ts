/**
 * How one run is read on the dashboard: which screen it opens on, what its failure is called and
 * what to do about it. Pure functions over what the service answered (no React, no DOM), so they
 * are tested against captured records.
 *
 * Nothing here invents a stage, a percentage or a cause. A failure is named by what the service
 * recorded (`failure`, `error`) and by the first line of the log that says something definite;
 * when neither does, the service's own words are shown as they are.
 */
import type { RunSummary, UpstreamRunDetail } from '../wire.ts'
import { RECORD_FILES } from './upstream.ts'

export type RunPhase =
  /** The run is being read. */
  | 'loading'
  /** The service has no such run. */
  | 'not-found'
  /** The machine cannot be asked: what is shown is what was last confirmed. */
  | 'offline'
  | 'queued'
  /** The user asked to stop; the service has not said yet that it did. */
  | 'stopping'
  | 'running'
  /** Completed, and it produced results. */
  | 'done'
  /** Completed, and all it left is its log (a test). */
  | 'log-only'
  | 'failed'
  | 'stopped'

const ACTIVE: ReadonlySet<string> = new Set(['queued', 'running'])

/**
 * The screen a run opens on. What the service says comes first: a stop the user asked for is
 * only "stopping" until the service confirms it, and a run that finished on its own in the
 * meantime is shown as finished.
 */
export function phaseOf(args: {
  run: RunSummary | null
  upstream: UpstreamRunDetail | null
  /** Whether the machine can be asked right now. */
  reachable: boolean
  stopRequested: boolean
  notFound?: boolean
}): RunPhase {
  const { run, upstream, reachable, stopRequested } = args
  if (run === null) {
    if (args.notFound) return 'not-found'
    // Nothing was ever confirmed of a run whose machine cannot be asked.
    return reachable ? 'loading' : 'offline'
  }
  if (!reachable) return 'offline'
  if (stopRequested && ACTIVE.has(run.state)) return 'stopping'
  if (run.state === 'queued') return 'queued'
  if (run.state === 'running') return 'running'
  if (run.state === 'completed' && upstream !== null) {
    // An original run that exported no number and no file of its own left nothing but its log.
    const onlyRecords = upstream.metrics.length === 0 && upstream.artifacts.every((file) => RECORD_FILES.has(file.path))
    if (onlyRecords) return 'log-only'
  }
  return run.state === 'completed' ? 'done' : run.state
}

/** How many tests the official self-test ran, when its log says so in so many words. */
export function selfTestCount(log: string): number | null {
  const match = /\bRan (\d+) tests? in [\d.]+s/.exec(log)
  return match?.[1] === undefined ? null : Number(match[1])
}

/** What a definite error line of a log is about. */
export type ErrorKind = 'quota' | 'rate-limit' | 'auth' | 'module' | 'file'

/** Read narrowly on purpose: a wrong guess would send the user to fix the wrong thing. */
const ERROR_PATTERNS: ReadonlyArray<readonly [ErrorKind, RegExp]> = [
  ['quota', /quota|insufficient[ _-]?balance|out of credits|额度|余额|exceeded your (current )?(quota|credit)/i],
  ['rate-limit', /HTTP(?:\/\d(?:\.\d)?)?\s*429\b|status(?:\s+code)?\s*[:=]?\s*429\b|too many requests|rate[ _-]?limit/i],
  [
    'auth',
    /HTTP(?:\/\d(?:\.\d)?)?\s*40[13]\b|status(?:\s+code)?\s*[:=]?\s*40[13]\b|unauthori[sz]ed|forbidden|invalid[ _-]?(api[ _-]?)?key|api[ _-]?key[^\n]{0,40}(invalid|expired|revoked|not valid)|authentication[ _-]?error|permission[ _-]?error/i,
  ],
  ['module', /ModuleNotFoundError|No module named|ImportError/i],
  ['file', /FileNotFoundError|No such file or directory/i],
]

/** What `text` is definitely about, or null when it does not say. */
export function classifyError(text: string): ErrorKind | null {
  for (const [kind, pattern] of ERROR_PATTERNS) if (pattern.test(text)) return kind
  return null
}

/** The first line of a log that says something definite, with what it is about. */
export function firstCause(log: string): { kind: ErrorKind; line: string } | null {
  for (const line of log.split('\n')) {
    const kind = classifyError(line)
    if (kind !== null) return { kind, line: line.trim().slice(0, 400) }
  }
  return null
}

/** Whether a failed original run never got as far as running the project (so nothing of it was executed). */
export function neverRan(detail: UpstreamRunDetail): boolean {
  return detail.failure === 'launch' || detail.failure === 'source-check'
}

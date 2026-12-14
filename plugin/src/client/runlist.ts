/**
 * The list of runs across every machine: how they are named, ordered and filtered. Pure
 * functions (no React, no DOM), so the rules are tested without rendering the list.
 *
 * A run is (machine, run id): two machines may well hold the same run id, so everything here
 * keeps the pair. What a machine could not be asked is kept as last seen, with the time it was
 * seen, and nothing is concluded about it meanwhile.
 */
import type { EntrySummary, RunState, RunSummary, TaskSummary } from '../wire.ts'
import { isUpstream } from './upstream.ts'
import { SELF_TEST } from './selection.ts'

/** One run plus the machine it lives on. */
export type ListedRun = RunSummary & {
  target: string
  /** When the machine's list was last read from its service. */
  syncedAt: number
  /** The machine could not be asked at the last refresh: this is what was last seen. */
  stale: boolean
}

export interface RunFilter {
  status: 'all' | RunState
  /** A machine by name, or 'all'. */
  target: string | 'all'
  /** Matched against the run's name, its project's name and its id. */
  query: string
}

/** Where a run's project comes from, as the list says beside its name. */
export type RunKind = 'mine' | 'official' | 'selftest' | 'legacy'

export const isActive = (run: Pick<RunSummary, 'state'>): boolean => run.state === 'running' || run.state === 'queued'

export const isSelfTest = (run: Pick<RunSummary, 'entry_id'> & { source?: RunSummary['source'] }): boolean =>
  isUpstream(run) && run.entry_id === SELF_TEST

const byNewest = (a: Pick<RunSummary, 'created_at' | 'run_id'> & { target: string }, b: Pick<RunSummary, 'created_at' | 'run_id'> & { target: string }): number => {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  if (a.run_id !== b.run_id) return a.run_id < b.run_id ? 1 : -1
  // The same id on two machines: by machine, so the order never depends on how they were asked.
  return a.target < b.target ? -1 : a.target > b.target ? 1 : 0
}

/** What one machine answered when its runs were asked for. */
export type RunRead =
  | {
      target: string
      ok: true
      runs: RunSummary[]
      /**
       * A machine that pages its history says where the page before this one begins; null when
       * this was the last page. Left out by a machine that gave its whole history at once.
       */
      next?: string | null
      /** The page was asked for a search or a status: it says what matched, not what else the machine holds. */
      filtered?: boolean
    }
  | { target: string; ok: false }

/** Whether a machine answered with a page of its history rather than all of it. */
const paged = (read: RunRead): read is Extract<RunRead, { ok: true }> & { next: string | null } => read.ok && read.next !== undefined

/**
 * What was read before and still stands after a machine answered. Run ids start with their time,
 * so "older" is "smaller".
 *
 *   - a page asked for a search or a status says what matched: what was known of the machine's
 *     other runs stays, and the page's runs stand for those of the same id;
 *   - a machine whose whole history was on the page it answered (it said there is no page before)
 *     leaves nothing of what was known;
 *   - else the pages older than this one, read before, stay as last seen.
 */
function before(previous: readonly ListedRun[], read: RunRead): ListedRun[] {
  if (!paged(read)) return []
  const known = previous.filter((run) => run.target === read.target)
  if (read.filtered === true) {
    const ids = new Set(read.runs.map((run) => run.run_id))
    return known.filter((run) => !ids.has(run.run_id))
  }
  const edge = read.runs.at(-1)?.run_id
  if (read.next === null || edge === undefined) return []
  return known.filter((run) => run.run_id < edge)
}

/**
 * The list after a refresh. A machine that answered replaces what was known of it; one that did
 * not keeps its runs, marked as last seen; a machine that is gone takes its runs along. Of a
 * machine that pages its history, what was read of the pages older than the one it answered
 * stays, as last seen.
 */
export function mergeRuns(previous: ListedRun[], reads: readonly RunRead[], known: readonly string[], now: number): ListedRun[] {
  const next = previous.filter((run) => known.includes(run.target) && !reads.some((read) => read.target === run.target))
  for (const read of reads) {
    if (read.ok) {
      next.push(...before(previous, read).map((run) => ({ ...run })))
      next.push(...read.runs.map((run) => ({ ...run, target: read.target, syncedAt: now, stale: false })))
    } else next.push(...previous.filter((run) => run.target === read.target).map((run) => ({ ...run, stale: true })))
  }
  return next.sort(byNewest)
}

/** The list with one page more of a machine's history: the page's runs as they are now, each once. */
export function appendPage(runs: readonly ListedRun[], read: Extract<RunRead, { ok: true }>, now: number): ListedRun[] {
  const fresh = read.runs.map((run) => ({ ...run, target: read.target, syncedAt: now, stale: false }))
  const ids = new Set(fresh.map((run) => run.run_id))
  return [...runs.filter((run) => run.target !== read.target || !ids.has(run.run_id)), ...fresh].sort(byNewest)
}

/**
 * Whether the machines the list shows may have runs older than what was read: one of them pages
 * its history and said the page it answered was not its last.
 */
export const moreOf = (cursors: Readonly<Record<string, string | null>>, target: string | 'all'): boolean =>
  Object.entries(cursors).some(([name, cursor]) => cursor !== null && (target === 'all' || name === target))

/** The run to open when the user has not chosen one: what is still going, else the newest. */
export function pickInitial(runs: readonly ListedRun[]): ListedRun | null {
  return runs.find((run) => isActive(run) && !run.stale) ?? runs[0] ?? null
}

/** Where a run's project comes from. */
export function runKind(run: ListedRun, entry: EntrySummary | undefined): RunKind {
  if (!isUpstream(run)) return 'legacy'
  if (run.entry_id === SELF_TEST) return 'selftest'
  return entry?.origin === 'user' ? 'mine' : 'official'
}

/**
 * What a run is called: the name the user gave it, else its entry's or its task's title, else
 * its id.
 */
export function runTitle(run: ListedRun, entry: EntrySummary | undefined, task: TaskSummary | undefined): string {
  if (run.label.trim() !== '') return run.label
  if (isUpstream(run)) return entry?.title ?? run.entry_id ?? ''
  return task?.title ?? run.task_id
}

const needles = (run: ListedRun, title: string, project: string): string[] =>
  [title, project, run.run_id, run.label, run.entry_id ?? '', run.task_id].map((text) => text.toLowerCase())

/** The runs a filter lets through. `names` gives what a run is called and what its project is called. */
export function filterRuns(
  runs: readonly ListedRun[],
  filter: RunFilter,
  names: (run: ListedRun) => { title: string; project: string },
): ListedRun[] {
  const query = filter.query.trim().toLowerCase()
  return runs.filter((run) => {
    if (filter.status !== 'all' && run.state !== filter.status) return false
    if (filter.target !== 'all' && run.target !== filter.target) return false
    if (query === '') return true
    const { title, project } = names(run)
    return needles(run, title, project).some((text) => text.includes(query))
  })
}

/** The machines that could not be asked at the last refresh, with when their runs were last seen. */
export function unreachable(runs: readonly ListedRun[], targets: ReadonlyArray<{ name: string; online: boolean }>): Array<{ name: string; syncedAt: number | null }> {
  return targets
    .filter((target) => !target.online)
    .map((target) => ({
      name: target.name,
      syncedAt: runs.filter((run) => run.target === target.name).reduce((latest, run) => Math.max(latest, run.syncedAt), 0) || null,
    }))
}

/** What the status filter is called when it names what is still going. */
export const STATUS_ORDER: readonly RunState[] = ['running', 'queued', 'completed', 'failed', 'stopped']

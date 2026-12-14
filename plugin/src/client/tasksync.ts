/**
 * What became of a saved task on each machine. A task is saved through one machine — the host's
 * source: the local one if there is one, else the first — and pushed from there to every other
 * machine that is online; a machine that is offline gets it before its next run. "已保存" on its
 * own says nothing about the other machines, which is how a task is not found on one of them.
 *
 * Pure functions (no React, no DOM), so they are tested without rendering the page.
 */

export interface SyncRow {
  target: string
  ok: boolean
  error: string | null
}

export interface SyncReport {
  /** The machine the task was saved on; null when no machine is configured. */
  source: string | null
  /** Every other machine that was online, and whether it took the task. */
  synced: readonly SyncRow[]
  /** Machines that were offline: the task reaches them before their next run. */
  later: readonly string[]
  ok: number
  failed: number
}

/** One machine asked for the task again. */
export interface SyncAttempt {
  target: string
  ok: boolean
  error: string | null
}

/** The machines the task still has to reach: those that did not take it, and those that were offline. */
export const owedTo = (report: SyncReport | null | undefined): string[] =>
  report === null || report === undefined ? [] : [...new Set([...report.synced.filter((row) => !row.ok).map((row) => row.target), ...report.later])]

/**
 * The report after one machine was asked for the task again. Its row says what this attempt
 * did — a machine that took the task now is one that took it; one that did not says why — and
 * nothing else of the report changes.
 */
export function retried(report: SyncReport, attempt: SyncAttempt): SyncReport {
  const known = report.synced.some((row) => row.target === attempt.target)
  const synced = known ? report.synced.map((row) => (row.target === attempt.target ? attempt : row)) : [...report.synced, attempt]
  return {
    source: report.source,
    synced,
    later: report.later.filter((name) => name !== attempt.target),
    ok: synced.filter((row) => row.ok).length,
    failed: synced.filter((row) => !row.ok).length,
  }
}

/** The machine a task is saved through: the local one if there is one, else the first (as the host chooses). */
export function sourceTarget(targets: ReadonlyArray<{ name: string; kind: string }>): string | null {
  return (targets.find((target) => target.kind === 'local') ?? targets[0])?.name ?? null
}

/** The report of one save, by what the host answered and which machines exist. */
export function syncReport(saved: { synced: readonly SyncRow[] }, targets: ReadonlyArray<{ name: string; kind: string; online: boolean }>): SyncReport {
  const source = sourceTarget(targets)
  const pushed = new Set(saved.synced.map((row) => row.target))
  return {
    source,
    synced: saved.synced,
    later: targets.map((target) => target.name).filter((name) => name !== source && !pushed.has(name)),
    ok: saved.synced.filter((row) => row.ok).length,
    failed: saved.synced.filter((row) => !row.ok).length,
  }
}

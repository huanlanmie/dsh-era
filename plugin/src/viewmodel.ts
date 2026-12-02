/**
 * View model: a pure fold of a run's events into what the dashboard and the conversation tools
 * show (design rule 10 — the event log is the single source of truth, and both read it the same way).
 *
 * No Node or DOM access: this module is inlined into the host half and the browser half alike.
 */
import type { ArtifactRef, CandidateState, EraEvent, GuardVerdict, RunState } from './wire.ts'

export interface FailureInfo {
  stage: 'generate' | 'execute' | 'evaluate'
  reason: string
}

export interface CandidateRow {
  candidateId: string
  iteration: number
  parentId: string | null
  state: CandidateState
  hypothesis: string
  changes: string[]
  programHash: string | null
  model: string | null
  /** Value of the primary metric in raw units; null until the candidate is evaluated. */
  value: number | null
  /** What FUTS maximizes; never shown on the y axis. */
  searchScore: number | null
  guardVerdicts: GuardVerdict[]
  /** True when every guard line passes (also when the task has no guard line). */
  guardsPassed: boolean | null
  failure: FailureInfo | null
  attemptId: string | null
  epoch: number | null
  epochs: number | null
  progressMetrics: Record<string, number>
  metrics: Record<string, number>
  artifacts: ArtifactRef[]
  cached: boolean
  startedAt: string | null
  finishedAt: string | null
}

export interface RunView {
  runId: string | null
  taskId: string | null
  state: RunState
  iterationsTotal: number | null
  iterationsDone: number
  createdAt: string | null
  finishedAt: string | null
  /** Seq of the last folded event; the next poll starts after it. */
  lastSeq: number
  /** The root of the search tree (the task's initial solution). */
  baseline: CandidateRow | null
  /** C01, C02, ... in creation order. */
  rows: CandidateRow[]
  /** Best node by the search's own criterion (raw primary value), as reported by the engine. */
  bestId: string | null
  bestValue: number | null
  stoppedReason: string | null
  error: string | null
}

export function emptyView(): RunView {
  return {
    runId: null,
    taskId: null,
    state: 'running',
    iterationsTotal: null,
    iterationsDone: 0,
    createdAt: null,
    finishedAt: null,
    lastSeq: 0,
    baseline: null,
    rows: [],
    bestId: null,
    bestValue: null,
    stoppedReason: null,
    error: null,
  }
}

function newRow(candidateId: string, iteration: number, parentId: string | null): CandidateRow {
  return {
    candidateId,
    iteration,
    parentId,
    state: 'queued',
    hypothesis: '',
    changes: [],
    programHash: null,
    model: null,
    value: null,
    searchScore: null,
    guardVerdicts: [],
    guardsPassed: null,
    failure: null,
    attemptId: null,
    epoch: null,
    epochs: null,
    progressMetrics: {},
    metrics: {},
    artifacts: [],
    cached: false,
    startedAt: null,
    finishedAt: null,
  }
}

const allGuardsPassed = (verdicts: GuardVerdict[]): boolean => verdicts.every((verdict) => verdict.passed)

/**
 * Folds new events (in `seq` order) into `view` and returns the next view. `view` is not mutated.
 */
export function foldEvents(view: RunView, events: readonly EraEvent[]): RunView {
  let next = view
  for (const event of events) {
    if (event.seq <= next.lastSeq) continue
    next = foldOne(next, event)
  }
  return next
}

const BASELINE_ID = 'C00'

function foldOne(view: RunView, event: EraEvent): RunView {
  // `event.data` is read inside each case so TypeScript narrows it by `event.type`.
  switch (event.type) {
    case 'run.created':
      return {
        ...view,
        runId: event.run_id,
        taskId: event.data.task_id,
        iterationsTotal: event.data.num_iterations,
        createdAt: event.time,
        lastSeq: event.seq,
      }
    case 'baseline.evaluated':
      return {
        ...view,
        lastSeq: event.seq,
        baseline: scoredRow(newRow(event.data.candidate_id, 0, null), event.time, event.data),
      }
    case 'candidate.generated':
      return {
        ...view,
        lastSeq: event.seq,
        rows: [
          ...view.rows,
          {
            ...newRow(event.data.candidate_id, event.data.iteration, event.data.parent_id),
            hypothesis: event.data.hypothesis,
            changes: event.data.changes,
            programHash: event.data.program_hash,
            model: event.data.model,
          },
        ],
      }
    case 'attempt.started':
      if (event.data.candidate_id === BASELINE_ID) return withBaseline(view, event.seq, {
        attemptId: event.data.attempt_id,
        state: event.data.stage === 'execute' ? 'executing' : 'evaluating',
        startedAt: event.time,
      })
      return {
        ...view,
        lastSeq: event.seq,
        rows: update(view.rows, event.data.candidate_id, {
          attemptId: event.data.attempt_id,
          state: event.data.stage === 'execute' ? 'executing' : 'evaluating',
          startedAt: event.time,
        }),
      }
    case 'attempt.progress':
      if (event.data.candidate_id === BASELINE_ID) return withBaseline(view, event.seq, { epoch: event.data.epoch, epochs: event.data.epochs })
      return {
        ...view,
        lastSeq: event.seq,
        rows: update(view.rows, event.data.candidate_id, {
          epoch: event.data.epoch,
          epochs: event.data.epochs,
          progressMetrics: {
            ...rowOf(view.rows, event.data.candidate_id)?.progressMetrics,
            ...event.data.metrics,
          },
        }),
      }
    case 'candidate.evaluated':
      return {
        ...view,
        lastSeq: event.seq,
        rows: update(view.rows, event.data.candidate_id, (row) => scoredRow(row, event.time, event.data)),
      }
    case 'candidate.failed':
      return {
        ...view,
        lastSeq: event.seq,
        rows: update(view.rows, event.data.candidate_id, {
          state: 'failed',
          failure: { stage: event.data.stage, reason: event.data.reason },
          finishedAt: event.time,
        }, { iteration: event.data.iteration, parentId: event.data.parent_id }),
      }
    case 'iteration.completed':
      return { ...view, lastSeq: event.seq, iterationsDone: event.data.iteration }
    case 'run.completed':
      return {
        ...view,
        lastSeq: event.seq,
        state: 'completed',
        bestId: event.data.best_id,
        bestValue: event.data.best_value,
        finishedAt: event.time,
      }
    case 'run.stopped':
      return {
        ...view,
        lastSeq: event.seq,
        state: 'stopped',
        stoppedReason: event.data.reason,
        finishedAt: event.time,
        // Whatever was in flight ends as stopped; finished candidates keep their state.
        rows: view.rows.map((row) => (ACTIVE_STATES.has(row.state) ? { ...row, state: 'stopped' as const } : row)),
      }
    case 'run.error':
      return event.data.fatal
        ? { ...view, lastSeq: event.seq, state: 'failed', error: event.data.message, finishedAt: event.time }
        : { ...view, lastSeq: event.seq, error: event.data.message }
    case 'attempt.finished':
    case 'iteration.started':
      return { ...view, lastSeq: event.seq }
  }
}

/** Folds an attempt event of the baseline (C00): it lives in `view.baseline`, never in the candidate rows. */
function withBaseline(view: RunView, seq: number, patch: Partial<CandidateRow>): RunView {
  return { ...view, lastSeq: seq, baseline: { ...(view.baseline ?? newRow(BASELINE_ID, 0, null)), ...patch } }
}

function rowOf(rows: readonly CandidateRow[], candidateId: string): CandidateRow | undefined {
  return rows.find((row) => row.candidateId === candidateId)
}

const ACTIVE_STATES: ReadonlySet<CandidateState> = new Set(['queued', 'generating', 'executing', 'evaluating'])

function update(
  rows: readonly CandidateRow[],
  candidateId: string,
  patch: Partial<CandidateRow> | ((row: CandidateRow) => CandidateRow),
  identity?: { iteration: number; parentId: string | null },
): CandidateRow[] {
  const found = rowOf(rows, candidateId)
  if (found === undefined) {
    // An event for a candidate we never saw generated (a log that starts mid-run, or a candidate that
    // failed before it existed): keep the fold total.
    const created = { ...newRow(candidateId, identity?.iteration ?? 0, identity?.parentId ?? null) }
    return [...rows, typeof patch === 'function' ? patch(created) : { ...created, ...patch }]
  }
  return rows.map((row) => (row.candidateId === candidateId ? (typeof patch === 'function' ? patch(row) : { ...row, ...patch }) : row))
}

type Scored = Extract<EraEvent, { type: 'candidate.evaluated' | 'baseline.evaluated' }>['data']

function scoredRow(row: CandidateRow, time: string, scored: Scored): CandidateRow {
  return {
    ...row,
    state: 'completed',
    metrics: scored.metrics,
    value: scored.primary_value,
    searchScore: scored.search_score,
    guardVerdicts: scored.guards,
    guardsPassed: allGuardsPassed(scored.guards),
    artifacts: scored.artifacts,
    cached: scored.cached,
    finishedAt: time,
  }
}

function completed(view: RunView): CandidateRow[] {
  return view.rows.filter((row) => row.state === 'completed')
}

export interface RunKpis {
  finishedCandidates: number
  failedCandidates: number
  current: CandidateRow | null
  /** Best primary value among candidates that pass every guard line; null when there is none. */
  bestWithinGuards: CandidateRow | null
  runningAttempts: number
}

export function kpisOf(view: RunView, direction: 'max' | 'min'): RunKpis {
  const rows = view.rows
  const finished = completed(view)
  const passing = finished.filter((row) => row.guardsPassed !== false)
  const better = (a: CandidateRow, b: CandidateRow): CandidateRow =>
    direction === 'max' ? ((a.value ?? -Infinity) >= (b.value ?? -Infinity) ? a : b) : ((a.value ?? Infinity) <= (b.value ?? Infinity) ? a : b)
  return {
    finishedCandidates: finished.length,
    failedCandidates: rows.filter((row) => row.state === 'failed').length,
    current: rows.find((row) => row.state === 'generating' || row.state === 'executing' || row.state === 'evaluating') ?? rows.find((row) => row.state === 'queued') ?? null,
    bestWithinGuards: passing.reduce<CandidateRow | null>((best, row) => (best === null ? row : better(best, row)), null),
    runningAttempts: rows.filter((row) => row.state === 'executing' || row.state === 'evaluating').length,
  }
}

/** The candidate a user refers to by round ("第 4 轮"): iteration N is candidate C0N. */
export function candidateIdForIteration(iteration: number): string {
  return `C${String(iteration).padStart(2, '0')}`
}

export function rowById(view: RunView, candidateId: string): CandidateRow | undefined {
  if (view.baseline?.candidateId === candidateId) return view.baseline
  return rowOf(view.rows, candidateId)
}

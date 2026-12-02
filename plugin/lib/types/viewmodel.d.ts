/**
 * View model: a pure fold of a run's events into what the dashboard and the conversation tools
 * show (design rule 10 — the event log is the single source of truth, and both read it the same way).
 *
 * No Node or DOM access: this module is inlined into the host half and the browser half alike.
 */
import type { ArtifactRef, CandidateState, EraEvent, GuardVerdict, RunState } from './wire.ts';
export interface FailureInfo {
    stage: 'generate' | 'execute' | 'evaluate';
    reason: string;
}
export interface CandidateRow {
    candidateId: string;
    iteration: number;
    parentId: string | null;
    state: CandidateState;
    hypothesis: string;
    changes: string[];
    programHash: string | null;
    model: string | null;
    /** Value of the primary metric in raw units; null until the candidate is evaluated. */
    value: number | null;
    /** What FUTS maximizes; never shown on the y axis. */
    searchScore: number | null;
    guardVerdicts: GuardVerdict[];
    /** True when every guard line passes (also when the task has no guard line). */
    guardsPassed: boolean | null;
    failure: FailureInfo | null;
    attemptId: string | null;
    epoch: number | null;
    epochs: number | null;
    progressMetrics: Record<string, number>;
    metrics: Record<string, number>;
    artifacts: ArtifactRef[];
    cached: boolean;
    startedAt: string | null;
    finishedAt: string | null;
}
export interface RunView {
    runId: string | null;
    taskId: string | null;
    state: RunState;
    iterationsTotal: number | null;
    iterationsDone: number;
    createdAt: string | null;
    finishedAt: string | null;
    /** Seq of the last folded event; the next poll starts after it. */
    lastSeq: number;
    /** The root of the search tree (the task's initial solution). */
    baseline: CandidateRow | null;
    /** C01, C02, ... in creation order. */
    rows: CandidateRow[];
    /** Best node by the search's own criterion (raw primary value), as reported by the engine. */
    bestId: string | null;
    bestValue: number | null;
    stoppedReason: string | null;
    error: string | null;
}
export declare function emptyView(): RunView;
/**
 * Folds new events (in `seq` order) into `view` and returns the next view. `view` is not mutated.
 */
export declare function foldEvents(view: RunView, events: readonly EraEvent[]): RunView;
export interface RunKpis {
    finishedCandidates: number;
    failedCandidates: number;
    current: CandidateRow | null;
    /** Best primary value among candidates that pass every guard line; null when there is none. */
    bestWithinGuards: CandidateRow | null;
    runningAttempts: number;
}
export declare function kpisOf(view: RunView, direction: 'max' | 'min'): RunKpis;
/** The candidate a user refers to by round ("第 4 轮"): iteration N is candidate C0N. */
export declare function candidateIdForIteration(iteration: number): string;
export declare function rowById(view: RunView, candidateId: string): CandidateRow | undefined;

/**
 * How one run is read on the dashboard: which screen it opens on, what its failure is called and
 * what to do about it. Pure functions over what the service answered (no React, no DOM), so they
 * are tested against captured records.
 *
 * Nothing here invents a stage, a percentage or a cause. A failure is named by what the service
 * recorded (`failure`, `error`) and by the first line of the log that says something definite;
 * when neither does, the service's own words are shown as they are.
 */
import type { RunSummary, UpstreamRunDetail } from '../wire.ts';
export type RunPhase = 
/** The run is being read. */
'loading'
/** The service has no such run. */
 | 'not-found'
/** The machine cannot be asked: what is shown is what was last confirmed. */
 | 'offline' | 'queued'
/** The user asked to stop; the service has not said yet that it did. */
 | 'stopping' | 'running'
/** Completed, and it produced results. */
 | 'done'
/** Completed, and all it left is its log (a test). */
 | 'log-only' | 'failed' | 'stopped';
/**
 * The screen a run opens on. What the service says comes first: a stop the user asked for is
 * only "stopping" until the service confirms it, and a run that finished on its own in the
 * meantime is shown as finished.
 */
export declare function phaseOf(args: {
    run: RunSummary | null;
    upstream: UpstreamRunDetail | null;
    /** Whether the machine can be asked right now. */
    reachable: boolean;
    stopRequested: boolean;
    notFound?: boolean;
}): RunPhase;
/** How many tests the official self-test ran, when its log says so in so many words. */
export declare function selfTestCount(log: string): number | null;
/** What a definite error line of a log is about. */
export type ErrorKind = 'quota' | 'rate-limit' | 'auth' | 'module' | 'file';
/** What `text` is definitely about, or null when it does not say. */
export declare function classifyError(text: string): ErrorKind | null;
/** The first line of a log that says something definite, with what it is about. */
export declare function firstCause(log: string): {
    kind: ErrorKind;
    line: string;
} | null;
/** Whether a failed original run never got as far as running the project (so nothing of it was executed). */
export declare function neverRan(detail: UpstreamRunDetail): boolean;

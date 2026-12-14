/**
 * The list of runs across every machine: how they are named, ordered and filtered. Pure
 * functions (no React, no DOM), so the rules are tested without rendering the list.
 *
 * A run is (machine, run id): two machines may well hold the same run id, so everything here
 * keeps the pair. What a machine could not be asked is kept as last seen, with the time it was
 * seen, and nothing is concluded about it meanwhile.
 */
import type { EntrySummary, RunState, RunSummary, TaskSummary } from '../wire.ts';
/** One run plus the machine it lives on. */
export type ListedRun = RunSummary & {
    target: string;
    /** When the machine's list was last read from its service. */
    syncedAt: number;
    /** The machine could not be asked at the last refresh: this is what was last seen. */
    stale: boolean;
};
export interface RunFilter {
    status: 'all' | RunState;
    /** A machine by name, or 'all'. */
    target: string | 'all';
    /** Matched against the run's name, its project's name and its id. */
    query: string;
}
/** Where a run's project comes from, as the list says beside its name. */
export type RunKind = 'mine' | 'official' | 'selftest' | 'legacy';
export declare const isActive: (run: Pick<RunSummary, "state">) => boolean;
export declare const isSelfTest: (run: Pick<RunSummary, "entry_id"> & {
    source?: RunSummary["source"];
}) => boolean;
/** What one machine answered when its runs were asked for. */
export type RunRead = {
    target: string;
    ok: true;
    runs: RunSummary[];
    /**
     * A machine that pages its history says where the page before this one begins; null when
     * this was the last page. Left out by a machine that gave its whole history at once.
     */
    next?: string | null;
    /** The page was asked for a search or a status: it says what matched, not what else the machine holds. */
    filtered?: boolean;
} | {
    target: string;
    ok: false;
};
/**
 * The list after a refresh. A machine that answered replaces what was known of it; one that did
 * not keeps its runs, marked as last seen; a machine that is gone takes its runs along. Of a
 * machine that pages its history, what was read of the pages older than the one it answered
 * stays, as last seen.
 */
export declare function mergeRuns(previous: ListedRun[], reads: readonly RunRead[], known: readonly string[], now: number): ListedRun[];
/** The list with one page more of a machine's history: the page's runs as they are now, each once. */
export declare function appendPage(runs: readonly ListedRun[], read: Extract<RunRead, {
    ok: true;
}>, now: number): ListedRun[];
/**
 * Whether the machines the list shows may have runs older than what was read: one of them pages
 * its history and said the page it answered was not its last.
 */
export declare const moreOf: (cursors: Readonly<Record<string, string | null>>, target: string | "all") => boolean;
/** The run to open when the user has not chosen one: what is still going, else the newest. */
export declare function pickInitial(runs: readonly ListedRun[]): ListedRun | null;
/** Where a run's project comes from. */
export declare function runKind(run: ListedRun, entry: EntrySummary | undefined): RunKind;
/**
 * What a run is called: the name the user gave it, else its entry's or its task's title, else
 * its id.
 */
export declare function runTitle(run: ListedRun, entry: EntrySummary | undefined, task: TaskSummary | undefined): string;
/** The runs a filter lets through. `names` gives what a run is called and what its project is called. */
export declare function filterRuns(runs: readonly ListedRun[], filter: RunFilter, names: (run: ListedRun) => {
    title: string;
    project: string;
}): ListedRun[];
/** The machines that could not be asked at the last refresh, with when their runs were last seen. */
export declare function unreachable(runs: readonly ListedRun[], targets: ReadonlyArray<{
    name: string;
    online: boolean;
}>): Array<{
    name: string;
    syncedAt: number | null;
}>;
/** What the status filter is called when it names what is still going. */
export declare const STATUS_ORDER: readonly RunState[];

/**
 * Everything the experiment pages know about runs: the list across every machine, each machine's
 * projects (for their names and whether they are ready), the run being looked at, and what is
 * asked of the service on the user's behalf (start, stop). No React here — the pages render
 * snapshots of it — so its rules are tested without rendering anything.
 *
 * Rules it lives by:
 *   - a run is (machine, run id). The machine a run lives on is never taken from what the
 *     new-experiment page has selected: starting and looking are two separate things.
 *   - a machine that cannot be asked keeps what was last read of it, marked with that time;
 *     nothing is concluded about its runs meanwhile.
 *   - one click of "start" is one request id. A lost answer is asked again under the same id,
 *     so a slow start is never two runs.
 */
import type { CandidateDetail, CreateRunRequest, EntrySummary, EraEvent, RunSummary, StartEntryRequest, TargetStatus, TaskSummary, UpstreamRunDetail } from '../wire.ts';
import { EraApi } from './api.ts';
import { type EntryFormValues } from './entryform.ts';
import { type ListedRun, type RunFilter, type RunKind } from './runlist.ts';
/** What the store needs of the API; a test hands in an object with the same methods. */
export type RunApi = Pick<EraApi, 'candidate' | 'createRun' | 'events' | 'getRun' | 'listEntries' | 'listRuns' | 'listTasks' | 'startEntry' | 'stopRun' | 'upstreamRun'> & Partial<Pick<EraApi, 'pageRuns'>>;
/** What is known of the projects on one machine. */
export interface Catalog {
    entries: EntrySummary[] | null;
    tasks: TaskSummary[] | null;
    /** Why the entries could not be read; null when they could. */
    problem: string | null;
    /** The machine's service predates original entries. */
    needsUpgrade: boolean;
    readAt: number;
}
export interface RunRef {
    target: string;
    runId: string;
}
/** The run being looked at, as last confirmed by its machine. */
export interface RunDetail extends RunRef {
    run: RunSummary | null;
    upstream: UpstreamRunDetail | null;
    /** The run's event log as read so far (a run of the plugin's own). */
    events: EraEvent[];
    error: string | null;
    /** When the service last answered about this run; null before the first answer. */
    syncedAt: number | null;
    /** The last ask did not get through: what is shown is what was last confirmed. */
    lost: boolean;
    notFound: boolean;
    /** The read-only sample result (sample.ts): on no machine, asked of nobody, in no list. */
    sample: boolean;
}
/** A start that was sent and not yet answered. */
export interface Submit {
    /** `entry`: an original project, asked again under its request id until it answers. `task`: a task of the plugin's own, sent once. */
    kind: 'entry' | 'task';
    requestId: string;
    entryId: string;
    entryTitle: string;
    target: string;
    label: string;
    /** What was sent, by input id. */
    inputs: StartEntryRequest['inputs'];
    startedAt: number;
    /** How many times the same request was sent. */
    attempts: number;
    /** The sends stopped without an answer: whether the run started is not known. */
    unconfirmed: boolean;
}
export interface CandidateView {
    id: string | null;
    metric: string | null;
    detail: CandidateDetail | null;
    error: string | null;
}
export interface RunSnapshot {
    targets: TargetStatus[];
    /** When the machines' statuses were last refreshed. */
    statusAt: number;
    runs: ListedRun[];
    historyLoading: boolean;
    /** Every configured machine has been asked for its runs at least once. */
    historyLoaded: boolean;
    /**
     * For each machine that pages its history: where the page before the last one read begins
     * (null: that was its last page). A machine that gives its whole history is not in it.
     */
    more: Readonly<Record<string, string | null>>;
    loadingMore: boolean;
    catalog: Readonly<Record<string, Catalog>>;
    selected: RunRef | null;
    detail: RunDetail | null;
    /** Keys of the runs the user asked to stop, until the service confirms how they ended. */
    stopRequested: readonly string[];
    submitting: Submit | null;
    candidate: CandidateView;
}
export interface RunStoreOptions {
    report?: (error: unknown) => void;
    now?: () => number;
    /** A run was created from here: the panel opens it. */
    onCreated?: (run: ListedRun) => void;
    /** How a start whose answer is lost is asked again (the same request each time). */
    start?: {
        attempts?: number;
        pauseMs?: number;
    };
    /** How long the machines wait for the user to stop typing before they are asked again. */
    searchPauseMs?: number;
}
/** The service refused because it predates original entries (it said so with a 409). */
export declare function needsUpgrade(error: unknown): boolean;
export declare class RunStore {
    private readonly api;
    private state;
    private readonly listeners;
    private readonly report;
    private readonly now;
    private readonly start;
    private onCreated;
    /** Bumped whenever another run is looked at: an answer for the one before is dropped. */
    private generation;
    private readonly catalogGenerations;
    private readonly catalogReads;
    private ticks;
    private ticking;
    private listing;
    /** A refresh was asked for while one was going: it runs once more when that one is done. */
    private listingAgain;
    private loadingMore;
    private creating;
    /** How the list is being looked at: a search or a status is the machines' own to answer. */
    private filter;
    private searchTimer;
    /**
     * For each machine that pages its history: the cursor after the last page read without a
     * search (null: its history was read to the end at the time).
     */
    private readonly oldest;
    private readonly searchPauseMs;
    /** Set once a run was chosen (or the list was known and had none): new data never steals it. */
    private settled;
    /** The sample result is what is being looked at. */
    private sampleOpen;
    constructor(api: RunApi, options?: RunStoreOptions);
    get: () => RunSnapshot;
    subscribe: (listener: () => void) => (() => void);
    private set;
    private patchDetail;
    /** The machines as the shell last learned of them. */
    setTargets(targets: TargetStatus[]): void;
    target(name: string): TargetStatus | undefined;
    private isReachable;
    catalogOf(target: string): Catalog | undefined;
    entryOf(target: string, entryId: string | null | undefined): EntrySummary | undefined;
    taskOf(target: string, taskId: string): TaskSummary | undefined;
    /** The entries of a machine as last read; null while they were never read. */
    entries(target: string): EntrySummary[] | null;
    /** What a run is called, what its project is called, and where that project comes from. */
    namesOf(run: ListedRun): {
        title: string;
        project: string;
        kind: RunKind;
    };
    /** Reads what a machine's projects are unless it was read a moment ago. */
    ensureCatalog(target: string, force?: boolean): Promise<void>;
    /** Whether the machine's service pages its history (an older one gives all of it at once). */
    private pages;
    /** What of the filter the machines are told: a search and a status are theirs to answer, a machine is not. */
    private askedFor;
    /**
     * Remembers how the list is being looked at. A search or a status is answered by the machines
     * that page their history (the rest is filtered here), so they are asked again once the user
     * stops typing; what was read of their older pages stays.
     */
    setFilter(filter: RunFilter): void;
    /**
     * Whether a machine's first page, as just answered, joins on to what was read of its history
     * before: the newest run known of it is on the page, and the page reaches down to (or past)
     * the oldest run known of it. Then the pages read before still follow the page without a
     * gap. Otherwise — the history grew at its old end, or grew at its new end past what was
     * read — there may be pages in between that were never read, so the reading starts again from
     * the page before this one (pages read already are not added twice).
     */
    private joinsOn;
    /** Asks every machine for its runs (and, now and then, for its projects). */
    refreshAll(): Promise<void>;
    /**
     * Reads the page before the last one read, of every machine the list shows that has one. A
     * machine that does not answer keeps its page to be asked for again.
     */
    loadMore(): Promise<void>;
    /** Whether a machine's runs are known as of now (it answered, or it has none to hide). */
    private asked;
    /**
     * Chooses the run to show when the user has not chosen one: the one they looked at last time
     * if it is still there, else what is still going, else the newest. A machine that could not be
     * asked yet leaves the question open rather than settling on something else.
     */
    private settle;
    select(target: string, runId: string): void;
    private lookAt;
    /**
     * Opens the read-only sample result (sample.ts) in place of a run. It is in no list and on no
     * machine: nothing is asked for it, it is not remembered as the run looked at last, and a
     * refresh of the machines does not close it.
     */
    openSample(): void;
    /** A run another page started or asks to open (a baseline validation, a run just created). */
    adopt(run: RunSummary, target: string): void;
    /** Opens a run by its id on its machine, and reads the list again so the row is there too. */
    openRun(target: string, runId: string): void;
    /** Reads the selected run's whole record again (after an interruption). */
    resync(): Promise<void>;
    /** One poll: the selected run, and now and then the list. */
    tick(): Promise<void>;
    private loadDetail;
    private readDetail;
    /** A run that just produced its first evaluated candidate: open the leader, so the page is never empty for long. */
    private openLeader;
    private pollDetail;
    selectCandidate(id: string | null): void;
    setMetric(metric: string): void;
    /** Reads the selected candidate again (its record changes while it runs). */
    readCandidate(): Promise<void>;
    /** Starts the official self-test on a machine. */
    startSelfTest(target: string): Promise<RunSummary | null>;
    /**
     * Starts an original project with only what its descriptor declares. The request goes under
     * the id of this one click; an answer that has to be asked for again is the same run.
     */
    startEntry(entry: EntrySummary, values: EntryFormValues, extra: {
        target: string;
        label?: string;
    }): Promise<RunSummary | null>;
    private sendEntry;
    /** Asks again whether a start that got no answer did start (the same request, so never a second run). */
    confirmSubmit(): Promise<RunSummary | null>;
    /** Stops asking about a start that got no answer. The run may exist: the list says so. */
    abandonSubmit(): Promise<void>;
    /** Starts a task of the plugin's own. Nothing here makes a repeated send the same run, so it is sent once. */
    createRun(body: CreateRunRequest, target: string, title?: string): Promise<RunSummary | null>;
    private created;
    /** Lets a page say what happens when a run is created from here. */
    onRunCreated(listener: ((run: ListedRun) => void) | undefined): void;
    /**
     * Asks the service to stop a run (or to drop it from the queue). Until the service reports
     * how the run ended, the page shows it as stopping; if it finished on its own in the meantime,
     * that is what is shown.
     */
    stop(target: string, runId: string): Promise<void>;
    isStopRequested(target: string, runId: string): boolean;
}

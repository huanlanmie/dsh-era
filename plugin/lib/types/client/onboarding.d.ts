/**
 * The first-run guide: what it checks before it offers to run the self-test, and what it offers
 * once the self-test is done. Pure functions over what the host and the services answered (no
 * React, no DOM), so each situation is tested without rendering the page.
 *
 * The guide never guesses. A check that has not answered yet is shown as pending, not as
 * something missing; a machine that cannot be asked says so instead of listing nothing.
 */
import type { EntryDependencyView, EntrySummary, TargetStatus } from '../wire.ts';
import type { Catalog } from './runstore.ts';
export type SelfTestState = 
/** No machine is configured at all. */
{
    kind: 'no-machine';
}
/** The machine's own service is being started; `slow` once that took longer than it should. */
 | {
    kind: 'connecting';
    slow: boolean;
}
/** The local service cannot be started: its launcher was not found (`detail` says which). */
 | {
    kind: 'no-launcher';
    detail: string;
}
/** The machine cannot be reached. */
 | {
    kind: 'offline';
    detail: string | null;
}
/** The machine's service predates original entries. */
 | {
    kind: 'upgrade';
}
/** The machine's entries are not read yet (`problem`: why the last read failed, if it did). */
 | {
    kind: 'reading';
    problem: string | null;
}
/** The official source tree is not what it must be, or is still being verified. */
 | {
    kind: 'source';
    state: 'missing' | 'mismatch' | 'verifying' | 'unknown';
    problems: string[];
}
/** The service lists no self-test. */
 | {
    kind: 'unlisted';
}
/** The self-test is there but something it needs is not. */
 | {
    kind: 'dependency';
    entry: EntrySummary;
    missing: EntryDependencyView[];
} | {
    kind: 'ready';
    entry: EntrySummary;
};
/** How long a local service may take to come up before the user is offered a look at it. */
export declare const STARTUP_WINDOW_MS = 30000;
export declare function selfTestState(args: {
    machine: TargetStatus | null;
    catalog: Catalog | undefined;
    /** How long the machine has been in its current (not yet reachable) state. */
    waitedMs: number;
}): SelfTestState;
export type NextStep = 
/** There is a project on this machine that can start now. */
{
    kind: 'projects';
    ready: EntrySummary[];
}
/** Projects are there but each lacks something; `first` is the first thing the user can supply. */
 | {
    kind: 'conditions';
    entry: EntrySummary;
    first: EntryDependencyView | null;
    count: number;
}
/** Nothing but the self-test and entries that run by hand: nothing to start from here. */
 | {
    kind: 'manual';
    manual: EntrySummary[];
};
/** What to offer once the self-test is done, going by what this machine's projects are. */
export declare function afterSelfTest(entries: readonly EntrySummary[] | null): NextStep;
/** Whether an entry is the official self-test. */
export declare const isSelfTestEntry: (entry: Pick<EntrySummary, "entry_id">) => boolean;
/**
 * Whether the experiments page shows the first-run guide rather than the runs. Only once every
 * reachable machine was asked and there turned out to be no run at all: a machine that cannot be
 * asked is not an empty history, and someone who has runs is shown them.
 */
export declare function showGuide(args: {
    onboarding: 'skipped' | 'done' | null;
    historyLoaded: boolean;
    runCount: number;
    anyOnline: boolean;
    hasMachine: boolean;
}): boolean;

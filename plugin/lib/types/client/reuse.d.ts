/**
 * "用此配置新建": what of a run's settings a new experiment may be given again, and what has to
 * be looked at again before it starts. Pure functions (no React, no DOM), so each situation is
 * tested without rendering the page.
 *
 * A copy is a new run, not the old one over again. What is carried is what the user decided at
 * the time — the project, the machine, the inputs given explicitly — and nothing the service
 * decided for them: a credential, the output folder it makes for a run, or a value derived from
 * one of those is resolved anew. Nothing here promises the same result: a search that asks a
 * model does not answer the same way twice.
 */
import type { EntrySummary, UpstreamRunDetail } from '../wire.ts';
import type { EntryFormValues } from './entryform.ts';
import type { Translate } from './locales.ts';
/** What has to be looked at again before the copy is started. */
export type ReuseNote = 
/** The run was made on another machine than the one the copy would run on. */
{
    kind: 'machine';
    name: string;
}
/** The machine's projects are not read yet: whether the project is there, and what it takes, is checked once they are. */
 | {
    kind: 'unread';
}
/** The project is not listed on the machine: nothing of the run can be started from here. */
 | {
    kind: 'gone';
}
/** The project is another version now: what its inputs mean may have changed with it. */
 | {
    kind: 'version';
    from: string;
    to: string;
}
/** An input the run was given no longer exists in the project: what was given is not carried. */
 | {
    kind: 'dropped';
    id: string;
}
/** An input is defined differently now (its type or its choices): it has to be filled again. */
 | {
    kind: 'changed';
    id: string;
}
/** A file the run read: whether it is still where it was is asked of the machine before anything starts. */
 | {
    kind: 'file';
    id: string;
    label: string;
};
export interface ReusePlan {
    /** What the form is filled with, by input id. */
    values: EntryFormValues;
    notes: ReuseNote[];
}
/** A run the new-experiment page fills itself from: its own record, and how it is called. */
export interface RunSource {
    title: string;
    /** The machine the run was made on; '' for the sample result, which was made on none. */
    target: string;
    /** When the run was created. */
    at: string;
    /** The sample result that ships with the plugin (sample.ts). */
    sample: boolean;
    run: Pick<UpstreamRunDetail, 'run_id' | 'entry_id' | 'inputs' | 'source'>;
}
/**
 * What a new experiment is given of a run. Only inputs the user gave explicitly are carried, and
 * only into the input of the same name; a file among them is carried as a path that is checked
 * again. The project's version is compared with the one the run was made with.
 */
export declare function reuseOf(run: Pick<UpstreamRunDetail, 'inputs' | 'source'>, entry: EntrySummary | null): ReusePlan;
/** What has to be looked at again, as the page shows it now that the machine may have been changed on it. */
export declare function reuseNotes(notes: readonly ReuseNote[], origin: string, target: string | null): ReuseNote[];
/** The first input the user has to fill again, if any: the page puts the focus there. */
export declare const refillFirst: (notes: readonly ReuseNote[]) => string | null;
export declare function reuseNoteText(note: ReuseNote, t: Translate, sample?: boolean): string;

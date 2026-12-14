/**
 * The draft of a new experiment: what the user filled in for one project on one machine. Pure
 * functions (no React, no DOM), so the rules are tested without rendering the page.
 *
 * A draft belongs to (machine, project, version). Changing any of the three is another draft, so
 * a form filled for a project is never carried into another one, and a project that was upgraded
 * since starts clean.
 */
import type { EntrySummary } from '../wire.ts';
import type { EntryFormValues } from './entryform.ts';
import type { ReuseNote } from './reuse.ts';
/** The run a draft was filled from ("用此配置新建"): named on the page for as long as the draft is. */
export interface DraftOrigin {
    title: string;
    /** The machine the run was made on; '' for the sample result, which was made on none. */
    target: string;
    runId: string;
    sample: boolean;
    /** When the run was created. */
    at: string;
    /** What had to be looked at again when the draft was filled. */
    notes: ReuseNote[];
}
export interface ExperimentDraft {
    /** The machine the experiment would run on. */
    target: string;
    /** `entry:<id>` for an original project, `task:<id>` for a task of the plugin's own. */
    project: string;
    /** The project's version when the draft was made (the entry's source version, a task's). */
    version: string;
    values: EntryFormValues;
    label: string;
    /** Rounds of a task of the plugin's own; an original entry has none. */
    iterations: string;
    /** The run this draft copies the settings of ("用此配置新建"), if any. */
    origin: DraftOrigin | null;
    updatedAt: number;
}
export declare function draftKey(target: string, project: string, version: string): string;
export declare function newDraft(target: string, project: string, version: string, now?: number): ExperimentDraft;
export declare const isClean: (draft: ExperimentDraft) => boolean;
/** The inputs that name a place on the machine: a path picked on one machine means nothing on another. */
export declare function machineBoundInputs(entry: Pick<EntrySummary, 'inputs'>): ReadonlySet<string>;
/**
 * The draft for the same project on another machine: what the user typed is kept (a question is
 * the same question everywhere), a file is not — it has to be picked again there. An input the
 * project does not have on that machine is dropped.
 */
export declare function carryToTarget(draft: ExperimentDraft, entry: EntrySummary | null): EntryFormValues;
/** The ids of the inputs a draft holds that the project no longer has (it was upgraded): what the user has to fill again. */
export declare function droppedInputs(draft: ExperimentDraft, entry: EntrySummary | null): string[];

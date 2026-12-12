import type { ReactElement } from 'react';
import type { EntrySummary } from '../../wire.ts';
import type { EntryFormProblem, EntryFormValues } from '../entryform.ts';
import type { Translate } from '../locales.ts';
import type { PathTarget } from './PathPicker.tsx';
interface Props {
    entry: EntrySummary;
    values: EntryFormValues;
    problems: EntryFormProblem[];
    onChange: (id: string, value: string | boolean | undefined) => void;
    /** Where a file input is looked for; omitted means this machine. */
    target: PathTarget | undefined;
    t: Translate;
}
/**
 * What an entry is on this machine and what it takes: whether it can start here and why not,
 * how it gets its question, and a control for each input it declares — nothing else. No model
 * setting, round budget or guard line has a place on this form.
 */
export declare function EntryStartForm({ entry, values, problems, onChange, target, t }: Props): ReactElement;
export {};

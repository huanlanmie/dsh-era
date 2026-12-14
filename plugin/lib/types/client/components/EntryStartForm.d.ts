import { type ReactElement } from 'react';
import type { EntrySummary } from '../../wire.ts';
import { type EntryFormProblem, type EntryFormValues } from '../entryform.ts';
import type { Translate } from '../locales.ts';
/** The id of a field of an entry's input, wherever the page asks for it to be focused. */
export declare const fieldId: (inputId: string) => string;
interface Props {
    entry: EntrySummary;
    values: EntryFormValues;
    problems: EntryFormProblem[];
    /** Whether an input's problem is shown: it was left, or a submit ran into it. */
    showProblem: (inputId: string) => boolean;
    onChange: (id: string, value: string | boolean | undefined) => void;
    onBlur: (inputId: string) => void;
    /** The machine a file is looked for on. */
    target: {
        name: string;
    };
    /** The input whose field gets the focus when the page is (re)shown. */
    focusId: string | null;
    onFocused: () => void;
    /** Why a typed file path is not usable on the machine, by input id; null when it is. */
    fileFault: (inputId: string) => string | null;
    t: Translate;
}
/**
 * What an original project takes as input, and nothing else. The inputs come first; what the
 * project is technically (its source, its command, its dependencies) sits folded below. No model
 * setting, round budget or guard line has a place on this form: those are the project's own.
 */
export declare function EntryStartForm({ entry, values, problems, showProblem, onChange, onBlur, target, focusId, onFocused, fileFault, t }: Props): ReactElement;
export {};

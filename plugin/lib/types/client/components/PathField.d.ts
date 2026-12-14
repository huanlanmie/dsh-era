import type { ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import { type PathTarget } from './PathPicker.tsx';
/**
 * A path field with a browse button: the dialog fills the box, typing still works. A path means
 * something on one machine, so the field always says which one — and its picker looks there only.
 */
export declare function PathField({ t, label, hint, error, value, onChange, onBlur, mode, target, placeholder, wide, id, buttonLabel, }: {
    /** Spans every column of the form grid. */
    wide?: boolean;
    t: Translate;
    label: string;
    hint?: string;
    error?: string | null;
    value: string;
    onChange: (path: string) => void;
    onBlur?: () => void;
    /** `file`: only a file can be chosen. `dir`: only a folder. */
    mode?: 'dir' | 'file';
    /** The machine the path belongs to; omitted means this machine. */
    target?: PathTarget;
    placeholder?: string;
    /** A fixed id, for focusing the field from elsewhere. */
    id?: string;
    /** What the browse button says; by default it names the machine. */
    buttonLabel?: string;
}): ReactElement;

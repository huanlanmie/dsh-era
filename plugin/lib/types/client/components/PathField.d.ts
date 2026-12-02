import type { ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import { type PathTarget } from './PathPicker.tsx';
/** A path field with a "browse" button: the dialog fills the box, typing still works. */
export declare function PathField({ t, label, hint, value, onChange, mode, target, placeholder, wide, }: {
    /** Spans every column of the form grid. */
    wide?: boolean;
    t: Translate;
    label: string;
    hint?: string;
    value: string;
    onChange: (path: string) => void;
    mode?: 'dir' | 'file';
    /** Where to look; omitted means this machine. */
    target?: PathTarget;
    placeholder?: string;
}): ReactElement;

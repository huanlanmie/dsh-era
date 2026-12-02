import type { ReactElement, ReactNode } from 'react';
/** A labelled form control (the label wraps the control, so clicking the text focuses it). */
export declare function Field({ label, hint, wide, grow, children, }: {
    label: string;
    hint?: string;
    /** Spans every column of the form grid. */
    wide?: boolean;
    /** Takes the remaining width of a row. */
    grow?: boolean;
    children: ReactNode;
}): ReactElement;

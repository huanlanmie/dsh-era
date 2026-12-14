import { type ReactElement, type ReactNode } from 'react';
/**
 * Props a control spreads to be named and described by the field around it, so that a screen
 * reader announces the label, the hint and the problem of the field with the control.
 */
export declare function fieldProps(): {
    id: string;
    'aria-describedby': string | undefined;
    'aria-invalid': true | undefined;
};
/**
 * A labelled form control. The label wraps its control, so clicking the text focuses it. A
 * `hint` says what to put in; an `error` (shown under the control) says what is wrong with it.
 */
export declare function Field({ label, hint, error, wide, grow, id, children, }: {
    label: string;
    hint?: string;
    /** Why the control is not acceptable as it is; shown under it. */
    error?: string | null;
    /** Spans every column of the form grid. */
    wide?: boolean;
    /** Takes the remaining width of a row. */
    grow?: boolean;
    /** A fixed id, for focusing the field from elsewhere. */
    id?: string;
    children: ReactNode;
}): ReactElement;

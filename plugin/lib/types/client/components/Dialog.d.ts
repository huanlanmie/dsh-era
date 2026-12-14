import { type ReactElement, type ReactNode } from 'react';
/**
 * A modal dialog: focus moves into it and stays there, Escape and the backdrop close it, and
 * when it closes focus goes back to whatever opened it.
 */
export declare function Dialog({ title, onClose, children, footer, testId, }: {
    title: string;
    onClose: () => void;
    children?: ReactNode;
    /** The buttons; the first one gets the focus (make it the one that changes nothing). */
    footer: ReactNode;
    testId?: string;
}): ReactElement;
/**
 * Asks before something that cannot be taken back. It says what will happen, to what and where;
 * the button that changes nothing is focused first, so Escape and Enter both leave things as
 * they are.
 */
export declare function ConfirmDialog({ title, what, confirmLabel, cancelLabel, onConfirm, onCancel, testId, }: {
    title: string;
    /** The project, the machine and what the action does to them. */
    what: ReactNode;
    confirmLabel: string;
    cancelLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
    testId?: string;
}): ReactElement;

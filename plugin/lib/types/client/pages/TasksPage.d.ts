import type { ReactElement } from 'react';
import type { RunRef } from '../EraPanel.tsx';
import type { PageProps } from '../EraPanel.tsx';
/**
 * The tasks of one server: what is there, whether each one is ready to run, the way to find
 * out (a baseline validation: the initial solution only, no model), and the form that
 * creates and changes tasks without touching files — a five-step wizard whose result is the
 * task definition plus its files.
 */
export declare function TasksPage({ api, t, targets, report, notice, openTab, onOpenRun }: PageProps & {
    onOpenRun: (ref: RunRef) => void;
}): ReactElement;

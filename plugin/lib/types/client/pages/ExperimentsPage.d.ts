import type { ReactElement } from 'react';
import type { PageProps, RunRef } from '../EraPanel.tsx';
/**
 * The experiment dashboard: pick a target, a task, start or follow a run, read progress and
 * the candidate scatter, and open any candidate down to its diff, config, log and artifacts.
 */
export declare function ExperimentsPage({ api, t, targets, settings, report, openTab, focus }: PageProps & {
    focus: {
        ref: RunRef;
        token: number;
    } | null;
}): ReactElement;

import type { ReactElement } from 'react';
import type { PageProps, RunRef } from '../EraPanel.tsx';
/**
 * The experiment dashboard: pick a target and an entry (or a task of the plugin's own), start
 * or follow a run. A run of an original entry is shown as the entry left it; a plugin run gets
 * its progress, the candidate scatter, and any candidate down to its diff, config, log and
 * artifacts.
 */
export declare function ExperimentsPage({ api, t, targets, settings, report, notice, openTab, focus }: PageProps & {
    focus: {
        ref: RunRef;
        token: number;
    } | null;
}): ReactElement;

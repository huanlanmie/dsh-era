import type { ReactElement } from 'react';
import type { PageProps } from '../shell.ts';
/**
 * The new-experiment page: one machine, one project, what that project asks for, and the button
 * that starts it — always saying where. It is independent of the run being looked at: a run may
 * be going on machine A while this page prepares one for machine B.
 *
 * The form is a draft that belongs to (machine, project, version). It survives leaving the page
 * — to fix a server, to look something up — and comes back with what was typed, what was open
 * and where the focus was.
 */
export declare function NewExperimentPage({ api, t, targets, settings, memory, runs, openTab }: PageProps): ReactElement;

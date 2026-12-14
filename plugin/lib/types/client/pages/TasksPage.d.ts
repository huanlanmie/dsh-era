import type { ReactElement } from 'react';
import type { PageProps } from '../shell.ts';
/**
 * The tasks of the plugin's own protocol (what versions before original entries ran): each with
 * whether it is ready on this machine, a baseline validation (the initial solution only, no
 * model), and the five-step form that creates and changes them without touching files. They
 * are shown for one machine, which the projects page picks.
 *
 * The form checks one step at a time — "下一步" is refused only by the step it is on, and says
 * so under the field concerned — and what a save became on each machine is reported per machine:
 * "saved" on its own is how a task is later not found on another server.
 */
export declare function TasksPage({ api, t, targets, report, notice, memory, runs, targetName }: PageProps & {
    targetName: string;
}): ReactElement;

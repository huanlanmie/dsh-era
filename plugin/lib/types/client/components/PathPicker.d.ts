/**
 * The directory picker: one dialog for every path field of the dashboard.
 *
 * A field asks `pickPath({ title, mode, target, start })` and receives the chosen path or null.
 * The folders come from the host route `fs.list`: through the ERA service of an online server,
 * over ssh for a server without the service yet, or from this machine when no server is named.
 */
import { type ReactElement, type ReactNode } from 'react';
import type { TargetStatus } from '../../wire.ts';
import type { Translate } from '../locales.ts';
import { EraApi } from '../api.ts';
import type { TargetConfig } from '../../wire.ts';
export interface PickRequest {
    title: string;
    /** `dir` chooses a folder; `file` may also choose a file. */
    mode: 'dir' | 'file';
    /** Where to look: a saved server by name, or the draft of one being added. Omitted: this machine. */
    target?: PathTarget;
    /** A path to open the dialog at. */
    start?: string;
}
/** A draft of a `local` target: the host lists this machine's own folders. */
export declare const THIS_MACHINE: TargetConfig;
export interface PathTarget {
    name?: string;
    draft?: TargetConfig;
}
export type PickPath = (request: PickRequest) => Promise<string | null>;
/** The dialog opener every page uses. */
export declare function usePathPicker(): PickPath;
/** Renders the dialog; put it once around the pages (the shell does). */
export declare function PathPickerProvider({ api, t, targets, children, }: {
    api: EraApi;
    t: Translate;
    targets: TargetStatus[];
    children: ReactNode;
}): ReactElement;

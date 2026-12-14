/**
 * The file and folder picker: one dialog for every path field of the dashboard.
 *
 * A field asks `pickPath({ title, mode, target, start })` and receives the chosen path or null.
 * The dialog is bound to one machine — the one the path will be used on — and says so in its
 * title. The folders come from the host route `fs.list`: through the ERA service of an online
 * server, over ssh for a server without the service yet, or from this machine when no server is
 * named.
 *
 * File mode lets a file be chosen and nothing else: a folder can be entered, never confirmed.
 * A path picked here belongs to the machine it was picked on by construction; a path typed by
 * hand is checked where it is used (see filecheck.ts).
 */
import { type ReactElement, type ReactNode } from 'react';
import type { Translate } from '../locales.ts';
import { EraApi } from '../api.ts';
import type { TargetConfig } from '../../wire.ts';
export interface PickRequest {
    title: string;
    /** `dir` chooses a folder; `file` chooses a file. */
    mode: 'dir' | 'file';
    /** The machine the path belongs to: a saved server by name, or the draft of one being added. Omitted: this machine. */
    target?: PathTarget;
    /** A folder to open the dialog at. */
    start?: string;
    /** A path to have selected once the dialog stands (the file the field already holds). */
    select?: string;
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
export declare function PathPickerProvider({ api, t, children, }: {
    api: EraApi;
    t: Translate;
    children: ReactNode;
}): ReactElement;
/** What a path field calls the machine a path belongs to. */
export declare function ownerName(target: PathTarget | undefined, t: Translate): string;

/**
 * Whether the file inputs of a start form name files that are on the machine the experiment runs
 * on. Pure logic over a listing function (no React, no DOM), so it is tested without a service.
 *
 * A path picked in the dialog is on its machine by construction. A path typed by hand is the one
 * way a path of another machine can reach a form — a Windows path in an experiment about to run
 * on a Linux server, a folder on a laptop the server has never seen. It is checked here, before
 * anything is sent, by asking that machine to list the folder the path is in.
 *
 * Nothing is concluded beyond what the machine answered: a folder that could not be listed is
 * reported as that, and a listing that was cut short as too short to tell.
 */
import type { FsEntry, FsListing } from '../wire.ts';
import type { EntryFormValues } from './entryform.ts';
import type { Translate } from './locales.ts';
export type FileProblem = 'missing' | 'not-a-file' | 'unreadable' | 'too-many';
export interface FileCheck {
    id: string;
    /** The path as it was checked. */
    value: string;
    problem: FileProblem | null;
    /** Why the machine could not be asked to look, when it could not. */
    detail: string | null;
}
/** Whether the picker may hand an entry back in a mode: a file in file mode, a folder in folder mode. */
export declare const canChoose: (mode: "dir" | "file", entry: Pick<FsEntry, "kind">) => boolean;
/** The file a selection names, when it names a listed file: the only thing file mode may confirm. */
export declare function chosenFile(listing: FsListing | null, selected: string | null): FsEntry | null;
/** The folder a path is in, and the name it has there; null for a root or a bare name. */
export declare function splitPath(path: string): {
    parent: string;
    name: string;
} | null;
/** The entry of a listing that one of `paths` names, compared the way the listing's machine spells paths. */
export declare function findEntry(listing: FsListing, paths: readonly string[]): FsEntry | undefined;
/**
 * Asks the machine for each typed file path, listing each folder once. Inputs that hold nothing
 * are not checked (the entry's own rule about a missing value applies to them).
 */
export declare function checkFiles(inputs: ReadonlyArray<{
    id: string;
    type: string;
}>, values: EntryFormValues, list: (folder: string) => Promise<FsListing>): Promise<FileCheck[]>;
/** What a failed check says under the field, naming the machine the file has to be on. */
export declare function fileProblemText(check: FileCheck, t: Translate, machine: string): string | null;

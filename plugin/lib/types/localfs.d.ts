import type { FsListing } from './wire.ts';
/** `~` is this user's home; anything else must be absolute. */
export declare function expandHome(raw: string): string;
/** The folders (and with `files`, the files) directly inside one folder. */
export declare function listLocalFolder(raw: string, files?: boolean): FsListing;
/** Creates a folder (and whatever parents it needs); an existing folder is fine. */
export declare function makeLocalFolder(raw: string): string;

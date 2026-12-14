/**
 * Bringing a file of a run back to the user's machine, two ways:
 *
 *   - as `files.get` brought it back in one answer — text as it was read (UTF-8), anything else
 *     as what its base64 held — up to the limit of one answer;
 *   - as a stream (`GET /era/api/file`), read while it arrives, whatever its size: where the
 *     browser lets a page ask where a file goes, the file is written as the bytes come; elsewhere
 *     they are held until they are all there and offered as one file.
 *
 * Pure of React, and taking the browser's parts as arguments, so a test can follow every way.
 */
import type { FileContent } from '../wire.ts';
export declare function fileBytes(file: Pick<FileContent, 'encoding' | 'content'>): Uint8Array;
/** A streamed body read as it arrives, held until it is whole. */
export declare function collectStream(body: ReadableStream<Uint8Array>): Promise<Blob>;
/** How long a download offered as a blob keeps its address: the browser needs it to start. */
export declare const OFFERED_FOR_MS = 60000;
/** Offers bytes as a file to save: a link the browser turns into a download, under the name given. */
export declare function offerBlob(blob: Blob, name: string, scope?: Pick<Document, 'createElement' | 'body'>, urls?: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>, delay?: (call: () => void, ms: number) => void): string;
/** Asks where a file goes; null when the user changed their mind. */
export type OpenFile = (name: string) => Promise<WritableStream | null>;
/**
 * Brings a file back whole as a stream. Where it goes is asked first, while the click that asked
 * for it still counts for something; then the file is fetched and read as it arrives. Without a
 * place to ask for (null, or a browser without the dialog) the bytes are offered as one file once
 * they are all there. False when the user changed their mind, and nothing was fetched.
 */
export declare function saveStream(name: string, fetchFile: () => Promise<Response>, open?: OpenFile | null, offer?: (blob: Blob, name: string) => void): Promise<boolean>;

/**
 * The bytes of a file as `files.get` brought them back: text as it was read (UTF-8), anything
 * else as what its base64 held. Pure, so a test can compare them with the file on disk.
 */
import type { FileContent } from '../wire.ts';
export declare function fileBytes(file: Pick<FileContent, 'encoding' | 'content'>): Uint8Array;

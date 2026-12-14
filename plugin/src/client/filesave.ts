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
import type { FileContent } from '../wire.ts'

export function fileBytes(file: Pick<FileContent, 'encoding' | 'content'>): Uint8Array {
  if (file.encoding === 'utf-8') return new TextEncoder().encode(file.content)
  const binary = atob(file.content)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** A streamed body read as it arrives, held until it is whole. */
export async function collectStream(body: ReadableStream<Uint8Array>): Promise<Blob> {
  const parts: Uint8Array[] = []
  const reader = body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value !== undefined) parts.push(value)
  }
  return new Blob(parts.map((part) => part as BlobPart))
}

/** How long a download offered as a blob keeps its address: the browser needs it to start. */
export const OFFERED_FOR_MS = 60_000

/** Offers bytes as a file to save: a link the browser turns into a download, under the name given. */
export function offerBlob(
  blob: Blob,
  name: string,
  scope: Pick<Document, 'createElement' | 'body'> = globalThis.document,
  urls: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL,
  delay: (call: () => void, ms: number) => void = (call, ms) => setTimeout(call, ms),
): string {
  const url = urls.createObjectURL(blob)
  const anchor = scope.createElement('a')
  anchor.href = url
  anchor.download = name
  scope.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Not at once: a download that has not begun yet still needs the address.
  delay(() => urls.revokeObjectURL(url), OFFERED_FOR_MS)
  return url
}

/** Asks where a file goes; null when the user changed their mind. */
export type OpenFile = (name: string) => Promise<WritableStream | null>

/**
 * Brings a file back whole as a stream. Where it goes is asked first, while the click that asked
 * for it still counts for something; then the file is fetched and read as it arrives. Without a
 * place to ask for (null, or a browser without the dialog) the bytes are offered as one file once
 * they are all there. False when the user changed their mind, and nothing was fetched.
 */
export async function saveStream(
  name: string,
  fetchFile: () => Promise<Response>,
  open: OpenFile | null = null,
  offer: (blob: Blob, name: string) => void = offerBlob,
): Promise<boolean> {
  const into = open === null ? null : await open(name)
  if (open !== null && into === null) return false
  const body = (await fetchFile()).body
  if (body === null) throw new Error('the answer holds no file')
  if (into !== null) {
    await body.pipeTo(into)
    return true
  }
  offer(await collectStream(body), name)
  return true
}

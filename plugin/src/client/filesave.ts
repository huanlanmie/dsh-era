/**
 * The bytes of a file as `files.get` brought them back: text as it was read (UTF-8), anything
 * else as what its base64 held. Pure, so a test can compare them with the file on disk.
 */
import type { FileContent } from '../wire.ts'

export function fileBytes(file: Pick<FileContent, 'encoding' | 'content'>): Uint8Array {
  if (file.encoding === 'utf-8') return new TextEncoder().encode(file.content)
  const binary = atob(file.content)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

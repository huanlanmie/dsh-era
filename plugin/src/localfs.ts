/**
 * Folders of THIS machine, for the directory picker when the target is the local service or a
 * server that is not saved yet: the host half lists them itself (node:fs), names only.
 */
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import type { FsEntry, FsListing } from './wire.ts'

const MAX_ENTRIES = 5000

/** `~` is this user's home; anything else must be absolute. */
export function expandHome(raw: string): string {
  const text = raw.trim()
  if (text === '' || text === '~') return homedir()
  if (text === '~/') return homedir()
  if (text.startsWith('~/') || text.startsWith('~\\')) return join(homedir(), text.slice(2))
  if (!isAbsolute(text)) throw Object.assign(new Error(`not an absolute path: ${raw} (start with the drive or /, or ~)`), { code: 'bad-request' })
  return resolve(text)
}

function failure(path: string, error: NodeJS.ErrnoException): never {
  if (error.code === 'ENOENT') throw Object.assign(new Error(`not a folder: ${path}`), { code: 'not-found' })
  if (error.code === 'EACCES' || error.code === 'EPERM') throw Object.assign(new Error(`permission denied: ${path}`), { code: 'forbidden' })
  if (error.code === 'ENOTDIR') throw Object.assign(new Error(`not a folder: ${path}`), { code: 'not-found' })
  throw Object.assign(new Error(`cannot read ${path}: ${error.message}`), { code: 'internal' })
}

/** The folders (and with `files`, the files) directly inside one folder. */
export function listLocalFolder(raw: string, files = false): FsListing {
  const path = expandHome(raw)
  let names: string[]
  try {
    if (!statSync(path).isDirectory()) failure(path, Object.assign(new Error('ENOTDIR'), { code: 'ENOTDIR' }))
    names = readdirSync(path)
  } catch (error) {
    failure(path, error as NodeJS.ErrnoException)
  }
  const entries: FsEntry[] = []
  let truncated = false
  for (const name of names.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
    if (entries.length >= MAX_ENTRIES) {
      truncated = true
      break
    }
    try {
      const info = statSync(join(path, name)) // follows links: a link to a folder is a folder
      if (info.isDirectory()) entries.push({ name, path: join(path, name), kind: 'dir', size: null })
      else if (files && info.isFile()) entries.push({ name, path: join(path, name), kind: 'file', size: info.size })
    } catch {
      // a dangling link, or a folder this user may not look into
    }
  }
  entries.sort(
    (a, b) =>
      Number(a.kind !== 'dir') - Number(b.kind !== 'dir') ||
      Number(a.name.startsWith('.')) - Number(b.name.startsWith('.')) ||
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
  )
  const parent = dirname(path)
  return { path, parent: parent === path ? null : parent, home: homedir(), entries, truncated }
}

/** Creates a folder (and whatever parents it needs); an existing folder is fine. */
export function makeLocalFolder(raw: string): string {
  const path = expandHome(raw)
  try {
    mkdirSync(path, { recursive: true })
  } catch (error) {
    failure(path, error as NodeJS.ErrnoException)
  }
  if (!existsSync(path)) failure(path, Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
  return path
}

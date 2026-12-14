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
import type { FsEntry, FsListing } from '../wire.ts'
import type { EntryFormValues } from './entryform.ts'
import type { Translate } from './locales.ts'

export type FileProblem = 'missing' | 'not-a-file' | 'unreadable' | 'too-many'

export interface FileCheck {
  id: string
  /** The path as it was checked. */
  value: string
  problem: FileProblem | null
  /** Why the machine could not be asked to look, when it could not. */
  detail: string | null
}

/** Whether the picker may hand an entry back in a mode: a file in file mode, a folder in folder mode. */
export const canChoose = (mode: 'dir' | 'file', entry: Pick<FsEntry, 'kind'>): boolean => (mode === 'file' ? entry.kind === 'file' : entry.kind === 'dir')

/** The file a selection names, when it names a listed file: the only thing file mode may confirm. */
export function chosenFile(listing: FsListing | null, selected: string | null): FsEntry | null {
  if (listing === null || selected === null) return null
  return listing.entries.find((entry) => entry.path === selected && entry.kind === 'file') ?? null
}

/** The folder a path is in, and the name it has there; null for a root or a bare name. */
export function splitPath(path: string): { parent: string; name: string } | null {
  const trimmed = path.trim().replace(/[\\/]+$/, '')
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  if (cut <= 0 || cut === trimmed.length - 1) return null
  const folder = trimmed.slice(0, cut)
  return { parent: /^[A-Za-z]:$/.test(folder) ? `${folder}\\` : folder, name: trimmed.slice(cut + 1) }
}

/** Whether two spellings name the same place: separators and a trailing slash are style, and on
 * Windows so is case. */
function samePlace(a: string, b: string, windows: boolean): boolean {
  const fold = (path: string): string => path.trim().replace(/[\\/]+$/, '').replace(/\\/g, '/')
  const left = fold(a)
  const right = fold(b)
  return windows ? left.toLowerCase() === right.toLowerCase() : left === right
}

/** The entry of a listing that one of `paths` names, compared the way the listing's machine spells paths. */
export function findEntry(listing: FsListing, paths: readonly string[]): FsEntry | undefined {
  const windows = /^[A-Za-z]:[\\/]/.test(listing.path)
  return listing.entries.find((entry) => paths.some((path) => samePlace(path, entry.path, windows)))
}

/**
 * Asks the machine for each typed file path, listing each folder once. Inputs that hold nothing
 * are not checked (the entry's own rule about a missing value applies to them).
 */
export async function checkFiles(
  inputs: ReadonlyArray<{ id: string; type: string }>,
  values: EntryFormValues,
  list: (folder: string) => Promise<FsListing>,
): Promise<FileCheck[]> {
  const typed = inputs.filter((input) => {
    const value = values[input.id]
    return input.type === 'file' && typeof value === 'string' && value.trim() !== ''
  })
  const listeds = new Map<string, Promise<FsListing>>()
  const listed = (folder: string): Promise<FsListing> => {
    const asked = listeds.get(folder)
    if (asked !== undefined) return asked
    const fresh = list(folder)
    listeds.set(folder, fresh)
    return fresh
  }
  return Promise.all(
    typed.map(async (input): Promise<FileCheck> => {
      const value = values[input.id] as string
      const check: FileCheck = { id: input.id, value, problem: null, detail: null }
      const parts = splitPath(value)
      // A root or a bare name has no folder to ask about: the entry will say whether it can read it.
      if (parts === null) return check
      try {
        const listing = await listed(parts.parent)
        // The machine spells the folder its own way (`~` becomes `/home/cx`): the file is the name in it.
        const found = findEntry(listing, [value, `${listing.path.replace(/[\\/]+$/, '')}/${parts.name}`])
        if (found === undefined) {
          // A listing that was cut short did not say the file is absent.
          check.problem = listing.truncated ? 'too-many' : 'missing'
        } else if (found.kind !== 'file') check.problem = 'not-a-file'
      } catch (error) {
        check.problem = 'unreadable'
        check.detail = error instanceof Error ? error.message : String(error)
      }
      return check
    }),
  )
}

/** What a failed check says under the field, naming the machine the file has to be on. */
export function fileProblemText(check: FileCheck, t: Translate, machine: string): string | null {
  switch (check.problem) {
    case 'missing':
      return t('fileNotOnMachine', { name: machine })
    case 'not-a-file':
      return t('fileIsFolder')
    case 'unreadable':
      return t('filePlaceUnreadable', { name: machine, detail: check.detail ?? '' })
    case 'too-many':
      return t('fileTooMany', { name: machine })
    default:
      return null
  }
}

/**
 * "用此配置新建": what of a run's settings a new experiment may be given again, and what has to
 * be looked at again before it starts. Pure functions (no React, no DOM), so each situation is
 * tested without rendering the page.
 *
 * A copy is a new run, not the old one over again. What is carried is what the user decided at
 * the time — the project, the machine, the inputs given explicitly — and nothing the service
 * decided for them: a credential, the output folder it makes for a run, or a value derived from
 * one of those is resolved anew. Nothing here promises the same result: a search that asks a
 * model does not answer the same way twice.
 */
import type { EntryInputView, EntrySummary, InputValue, UpstreamRunDetail } from '../wire.ts'
import type { EntryFormValues } from './entryform.ts'
import type { Translate } from './locales.ts'

/** What has to be looked at again before the copy is started. */
export type ReuseNote =
  /** The run was made on another machine than the one the copy would run on. */
  | { kind: 'machine'; name: string }
  /** The machine's projects are not read yet: whether the project is there, and what it takes, is checked once they are. */
  | { kind: 'unread' }
  /** The project is not listed on the machine: nothing of the run can be started from here. */
  | { kind: 'gone' }
  /** The project is another version now: what its inputs mean may have changed with it. */
  | { kind: 'version'; from: string; to: string }
  /** An input the run was given no longer exists in the project: what was given is not carried. */
  | { kind: 'dropped'; id: string }
  /** An input is defined differently now (its type or its choices): it has to be filled again. */
  | { kind: 'changed'; id: string }
  /** A file the run read: whether it is still where it was is asked of the machine before anything starts. */
  | { kind: 'file'; id: string; label: string }

export interface ReusePlan {
  /** What the form is filled with, by input id. */
  values: EntryFormValues
  notes: ReuseNote[]
}

/** A run the new-experiment page fills itself from: its own record, and how it is called. */
export interface RunSource {
  title: string
  /** The machine the run was made on; '' for the sample result, which was made on none. */
  target: string
  /** When the run was created. */
  at: string
  /** The sample result that ships with the plugin (sample.ts). */
  sample: boolean
  run: Pick<UpstreamRunDetail, 'run_id' | 'entry_id' | 'inputs' | 'source'>
}

/** What a run was given, as the form holds it; undefined when the input no longer takes that kind of value. */
function carried(input: EntryInputView, given: InputValue | null | undefined): string | boolean | undefined {
  if (input.type === 'flag') return typeof given === 'boolean' ? given : undefined
  // A switch that became something else, or the other way round: what was given no longer fits.
  if (given === null || given === undefined || typeof given === 'boolean') return undefined
  if (input.type === 'choice') return input.choices.includes(String(given)) ? String(given) : undefined
  return String(given)
}

/**
 * What a new experiment is given of a run. Only inputs the user gave explicitly are carried, and
 * only into the input of the same name; a file among them is carried as a path that is checked
 * again. The project's version is compared with the one the run was made with.
 */
export function reuseOf(run: Pick<UpstreamRunDetail, 'inputs' | 'source'>, entry: EntrySummary | null): ReusePlan {
  if (entry === null) return { values: {}, notes: [{ kind: 'gone' }] }
  const notes: ReuseNote[] = []
  if (entry.source.version !== run.source.version) notes.push({ kind: 'version', from: run.source.version, to: entry.source.version })
  const values: EntryFormValues = {}
  for (const record of run.inputs) {
    // What the service filled in (the output folder, a secret) is the service's to fill in again.
    if (record.state !== 'explicit' && record.state !== 'empty') continue
    const input = entry.inputs.find((item) => item.id === record.id && item.origin !== 'service')
    if (input === undefined) {
      notes.push({ kind: 'dropped', id: record.id })
      continue
    }
    // An input the user cleared is sent as the empty text; the copy says the same.
    const value = record.state === 'empty' && input.type !== 'flag' ? '' : carried(input, record.value)
    if (value === undefined) {
      notes.push({ kind: 'changed', id: input.id })
      continue
    }
    values[input.id] = value
    if (input.type === 'file' && value !== '') notes.push({ kind: 'file', id: input.id, label: input.label || input.id })
  }
  return { values, notes }
}

/** What has to be looked at again, as the page shows it now that the machine may have been changed on it. */
export function reuseNotes(notes: readonly ReuseNote[], origin: string, target: string | null): ReuseNote[] {
  const machine: ReuseNote[] = origin === '' || origin === target ? [] : [{ kind: 'machine', name: origin }]
  return [...machine, ...notes.filter((note) => note.kind !== 'machine')]
}

/** The first input the user has to fill again, if any: the page puts the focus there. */
export const refillFirst = (notes: readonly ReuseNote[]): string | null => notes.find((note) => note.kind === 'changed')?.id ?? null

export function reuseNoteText(note: ReuseNote, t: Translate, sample = false): string {
  switch (note.kind) {
    case 'machine':
      return t('reuse_note_machine', { name: note.name })
    case 'unread':
      return t('reuse_note_unread')
    case 'gone':
      return sample ? t('reuse_note_gone_sample') : t('reuse_note_gone')
    case 'version':
      return t('reuse_note_version', { from: note.from, to: note.to })
    case 'dropped':
      return t('reuse_note_dropped', { id: note.id })
    case 'changed':
      return t('reuse_note_changed', { id: note.id })
    case 'file':
      return t('reuse_note_file', { label: note.label })
  }
}

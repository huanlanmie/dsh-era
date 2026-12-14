/**
 * "用此配置新建": what of a finished or failed run a new experiment is given again, and what
 * the page has to tell the user to look at again. Nothing starts here: the copy is a draft the
 * user reads, changes and submits (the store gives that one click its own request id).
 */
import { describe, expect, it } from 'vitest'
import { en, type Translate, zh } from '../src/client/locales.ts'
import { refillFirst, reuseNoteText, reuseNotes, reuseOf, type ReuseNote } from '../src/client/reuse.ts'
import type { EntryInputView, EntrySummary, InputRecord } from '../src/wire.ts'

// ---- fixtures -----------------------------------------------------------------------------------------

const input = (id: string, patch: Partial<EntryInputView> = {}): EntryInputView => ({
  id,
  label: '',
  help: '',
  type: 'text',
  flag: `--${id}`,
  channel: 'argv',
  required: false,
  default: null,
  min: null,
  max: null,
  choices: [],
  origin: 'user',
  ...patch,
})

const project = (inputs: EntryInputView[], patch: Partial<EntrySummary> = {}): EntrySummary => ({
  entry_id: 'sales',
  title: '门店需求预测',
  summary: '',
  kind: 'script',
  launchable: true,
  ready: true,
  blockers: [],
  origin: 'user',
  file: 'sales.json',
  source: { kind: 'project', label: 'my project', version: 'v1' },
  root: '/project',
  launch: { cwd: '.', command: ['python', 'sales.py'], platforms: [] },
  interpreter: '',
  inputs,
  prompt: { channel: 'argv', input: 'question', note: '' },
  credential: { kind: 'env', label: 'key', name: 'SALES_KEY', path: '', present: true },
  dependencies: [],
  outputs: { root: 'run://results' },
  artifacts: [],
  metrics: [],
  success: { exit_code: 0, files: [] },
  manual: '',
  ...patch,
})

/** What the run's record says about one input. */
const given = (id: string, state: InputRecord['state'], value: InputRecord['value'] = null): InputRecord => ({ id, state, value, delivered: '', sha256: '', size_bytes: null, source_path: '' })

const v1 = { kind: 'project', label: 'my project', version: 'v1' } as const

/** The translate function as the host binds it: the text, with `{name}` filled in. */
const speaker = (words: Record<string, string>): Translate => (key, params) => {
  let text: string = words[key] ?? ''
  for (const [name, value] of Object.entries(params ?? {})) text = text.replaceAll(`{${name}}`, String(value))
  return text
}

// ---- what is carried -----------------------------------------------------------------------------------

describe('what a new experiment is given of a run', () => {
  it('carries what the user gave explicitly, as the form holds it: text as typed, numbers and switches as their own type', () => {
    const entry = project([
      input('question', { required: true }),
      input('days', { type: 'int' }),
      input('threshold', { type: 'number' }),
      input('weekends', { type: 'flag' }),
      input('region', { type: 'choice', choices: ['north', 'south'] }),
    ])
    const plan = reuseOf(
      {
        source: v1,
        inputs: [given('question', 'explicit', '预测未来一周'), given('days', 'explicit', 7), given('threshold', 'explicit', 0.5), given('weekends', 'explicit', true), given('region', 'explicit', 'north')],
      },
      entry,
    )
    expect(plan.values).toEqual({ question: '预测未来一周', days: '7', threshold: '0.5', weekends: true, region: 'north' })
    expect(plan.notes).toEqual([])
  })

  it('leaves out what the service decided — the output folder it made for the run — and what was simply not given', () => {
    const entry = project([input('question'), input('out', { type: 'file', channel: 'file', origin: 'service' })])
    const plan = reuseOf({ source: v1, inputs: [given('question', 'omitted'), given('out', 'service', '/runs/r1/results')] }, entry)
    expect(plan).toEqual({ values: {}, notes: [] })
  })

  it('says "cleared on purpose" again: the empty text goes as the empty text, and an empty number is left out', () => {
    const entry = project([input('question'), input('days', { type: 'int' })])
    const plan = reuseOf({ source: v1, inputs: [given('question', 'empty'), given('days', 'empty')] }, entry)
    // '' in the form is a number the user cleared, which the request leaves out (entryform.ts).
    expect(plan.values).toEqual({ question: '', days: '' })
    expect(plan.notes).toEqual([])
  })

  it('gives nothing, and says so, when the project is no longer on the machine', () => {
    expect(reuseOf({ source: v1, inputs: [given('days', 'explicit', 7)] }, null)).toEqual({ values: {}, notes: [{ kind: 'gone' }] })
  })

  it('carries the values of a run made with another version of the project, and names both versions', () => {
    const entry = project([input('days', { type: 'int' })], { source: { kind: 'project', label: 'my project', version: 'v2' } })
    const plan = reuseOf({ source: v1, inputs: [given('days', 'explicit', 7)] }, entry)
    expect(plan.values).toEqual({ days: '7' })
    expect(plan.notes).toEqual([{ kind: 'version', from: 'v1', to: 'v2' }])
  })

  it('drops an input the project no longer has, and one that no longer takes what was given', () => {
    const entry = project([input('mode', { type: 'choice', choices: ['fast', 'full'] }), input('verbose', { type: 'text' }), input('toggle', { type: 'flag' })])
    const plan = reuseOf(
      // 'slow' is not a choice any more; a switch that is now a text takes no boolean; a text that is now a switch takes no string.
      { source: v1, inputs: [given('gone', 'explicit', 'x'), given('mode', 'explicit', 'slow'), given('verbose', 'explicit', true), given('toggle', 'explicit', 'on')] },
      entry,
    )
    expect(plan.values).toEqual({})
    expect(plan.notes).toEqual([
      { kind: 'dropped', id: 'gone' },
      { kind: 'changed', id: 'mode' },
      { kind: 'changed', id: 'verbose' },
      { kind: 'changed', id: 'toggle' },
    ])
  })

  it('carries a file as its path, to be looked for on the machine again before anything starts', () => {
    const entry = project([input('data', { type: 'file', channel: 'file', label: '销售数据' }), input('model', { type: 'file', channel: 'file' })])
    const plan = reuseOf({ source: v1, inputs: [given('data', 'explicit', '/data/sales.csv'), given('model', 'explicit', '')] }, entry)
    expect(plan.values).toEqual({ data: '/data/sales.csv', model: '' })
    // The one with a path is what has to be found again; the one left empty has no place to be at. An input without a label is named by its id.
    expect(plan.notes).toEqual([{ kind: 'file', id: 'data', label: '销售数据' }])
    expect(reuseOf({ source: v1, inputs: [given('model', 'explicit', '/models/a.pt')] }, entry).notes).toEqual([{ kind: 'file', id: 'model', label: 'model' }])
  })
})

// ---- what the page says -------------------------------------------------------------------------------

describe('what the page says about the copy', () => {
  const file: ReuseNote = { kind: 'file', id: 'data', label: '数据' }

  it('names the machine the run was made on only when the copy goes to another one', () => {
    expect(reuseNotes([file], 'GPU', 'GPU')).toEqual([file])
    expect(reuseNotes([file], 'GPU', '本机')).toEqual([{ kind: 'machine', name: 'GPU' }, file])
    // The sample result was made on no machine.
    expect(reuseNotes([file], '', '本机')).toEqual([file])
    expect(reuseNotes([file], 'GPU', null)).toEqual([{ kind: 'machine', name: 'GPU' }, file])
  })

  it('replaces what it said about the machine before, and never says it twice', () => {
    const notes: ReuseNote[] = [{ kind: 'machine', name: 'A' }, { kind: 'unread' }, file]
    expect(reuseNotes(notes, 'B', 'B')).toEqual([{ kind: 'unread' }, file])
    expect(reuseNotes(notes, 'B', 'C')).toEqual([{ kind: 'machine', name: 'B' }, { kind: 'unread' }, file])
  })

  it('puts the focus on the first input that has to be filled again, if there is one', () => {
    expect(refillFirst([{ kind: 'version', from: 'v1', to: 'v2' }, { kind: 'changed', id: 'mode' }, { kind: 'changed', id: 'verbose' }])).toBe('mode')
    // A file or a missing value is not "fill again": its own field says what is wrong with it.
    expect(refillFirst([{ kind: 'file', id: 'data', label: '数据' }, { kind: 'gone' }])).toBeNull()
  })

  it('says every kind of note in both languages, with its details filled in', () => {
    const notes: ReuseNote[] = [
      { kind: 'machine', name: 'GPU' },
      { kind: 'unread' },
      { kind: 'gone' },
      { kind: 'version', from: 'v1', to: 'v2' },
      { kind: 'dropped', id: 'x' },
      { kind: 'changed', id: 'y' },
      { kind: 'file', id: 'z', label: '数据' },
    ]
    for (const words of [zh, en]) {
      const said = notes.map((note) => reuseNoteText(note, speaker(words)))
      for (const text of said) expect(text).not.toBe('')
      // Nothing is left to fill in, and every detail named by the note is in what is said of it.
      expect(said.join('\n')).not.toMatch(/[{}]/)
      expect(said[0]).toContain('GPU')
      expect(said[3]).toContain('v1')
      expect(said[3]).toContain('v2')
      expect(said[4]).toContain('x')
      expect(said[6]).toContain('数据')
    }
    // A project that is not there is said differently when the run is the sample.
    expect(reuseNoteText({ kind: 'gone' }, speaker(zh), true)).not.toBe(reuseNoteText({ kind: 'gone' }, speaker(zh)))
    expect(reuseNoteText({ kind: 'gone' }, speaker(zh), true)).toBe(zh.reuse_note_gone_sample)
  })
})

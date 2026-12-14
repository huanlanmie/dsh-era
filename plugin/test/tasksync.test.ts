/**
 * What a saved task became on each machine, and what the wizard shows before a save: "saved"
 * alone is how a task is later not found on another server.
 */
import { describe, expect, it } from 'vitest'
import { emptyWizard, problems, reviewOf } from '../src/client/taskspec.ts'
import { owedTo, retried, sourceTarget, syncReport } from '../src/client/tasksync.ts'

const machines = [
  { name: 'local', kind: 'local', online: true },
  { name: 'GPU', kind: 'ssh', online: true },
  { name: 'lab', kind: 'ssh', online: true },
  { name: 'spare', kind: 'ssh', online: false },
]

describe('what a saved task became on each machine', () => {
  it('is saved through the local machine when there is one, else through the first', () => {
    expect(sourceTarget(machines)).toBe('local')
    expect(sourceTarget(machines.slice(1))).toBe('GPU')
    expect(sourceTarget([])).toBeNull()
  })

  it('counts the machines that took it and those that did not, and names the ones that were offline', () => {
    const report = syncReport({ synced: [{ target: 'GPU', ok: true, error: null }, { target: 'lab', ok: false, error: 'connection reset' }] }, machines)
    expect(report).toMatchObject({ source: 'local', ok: 1, failed: 1, later: ['spare'] })
    // A machine that refused it keeps its reason, to be shown on request.
    expect(report.synced[1]).toEqual({ target: 'lab', ok: false, error: 'connection reset' })
  })

  it('is brought up to date by one machine asked again, and names the machines the task still has to reach', () => {
    const report = syncReport({ synced: [{ target: 'GPU', ok: true, error: null }, { target: 'lab', ok: false, error: 'connection reset' }] }, machines)
    expect(owedTo(report)).toEqual(['lab', 'spare'])
    const again = retried(report, { target: 'lab', ok: true, error: null })
    expect(again).toMatchObject({ ok: 2, failed: 0, later: ['spare'] })
    expect(again.synced.map((row) => [row.target, row.ok])).toEqual([
      ['GPU', true],
      ['lab', true],
    ])
    // A machine that was offline is asked now: it is no longer one the task merely reaches later.
    const now = retried(report, { target: 'spare', ok: false, error: 'execution target "spare" is not online' })
    expect(now).toMatchObject({ ok: 1, failed: 2, later: [] })
    expect(now.synced.at(-1)).toEqual({ target: 'spare', ok: false, error: 'execution target "spare" is not online' })
    // A machine asked about again is not counted twice.
    expect(retried(again, { target: 'lab', ok: true, error: null }).synced).toHaveLength(2)
    expect(owedTo(again)).toEqual(['spare'])
    expect(owedTo({ source: 'local', synced: [], later: [], ok: 0, failed: 0 })).toEqual([])
    expect(owedTo(null)).toEqual([])
    expect(owedTo(undefined)).toEqual([])
  })

  it('says when no other machine was online, rather than a success that did not happen', () => {
    const report = syncReport({ synced: [] }, machines)
    expect(report).toMatchObject({ source: 'local', ok: 0, failed: 0, later: ['GPU', 'lab', 'spare'] })
  })
})

describe('the look-over before a save', () => {
  it('lists what was filled in and leaves out what was not', () => {
    const wizard = {
      ...emptyWizard('script'),
      id: 'sales',
      title: '门店销量预测',
      inputs: [{ name: 'train', source: 'task' as const, path: 'data/train.csv' }, { name: '', source: 'task' as const, path: '' }],
      command: 'python main.py',
      metrics: [
        { name: 'mae', label: '', unit: '', direction: 'min' as const, primary: true },
        { name: 'bias', label: '', unit: '', direction: 'max' as const, primary: false },
      ],
      guards: [{ metric: 'bias', op: '<=' as const, value: '0.1', label: '', locked: false }],
    }
    expect(reviewOf(wizard, ' (primary)').map((row) => [row.field, row.text])).toEqual([
      ['taskId', 'sales'],
      ['taskTitle', '门店销量预测'],
      ['template', 'script'],
      ['editableFile', wizard.editable],
      ['inputs', 'train'],
      ['command', 'python main.py'],
      ['metricRows', 'mae (primary) (min), bias (max)'],
      ['guards2', 'bias <= 0.1'],
      ['evaluatorKind', wizard.evaluatorKind],
      ['iterations2', wizard.iterations],
    ])
    expect(reviewOf(emptyWizard('trainer'), '*').some((row) => row.field === 'command')).toBe(false)
  })

  it('holds a missing launcher against the step that asks for it', () => {
    const wizard = { ...emptyWizard('trainer'), id: 't', title: 'T', description: 'd', editable: 'model.py', initial: 'class Model: pass', className: 'Model', launcher: '' }
    // Not against the step before, which would then refuse to go on for a field it does not show.
    expect(problems(wizard)).toEqual(['4:launcher'])
    // The wizard writes the launcher's code into the file the name points at, so a name is all it takes.
    expect(problems({ ...wizard, launcher: 'train.py' })).toEqual([])
  })
})

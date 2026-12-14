/**
 * The registration form's rules (plugin/src/client/registration.ts): what it builds from what was
 * filled in, what keeps it from going on, and where the service's word leads back to.
 */
import { describe, expect, it } from 'vitest'
import type { EntryRegistrationView } from '../src/wire.ts'
import { EraParamSchemas } from '../src/wire.ts'
import {
  canSave,
  draftStamp,
  emptyInput,
  emptyMetric,
  emptyRegistration,
  problems,
  registrationBody,
  registrationSupport,
  relativeInside,
  stepOfField,
  stepProblems,
  toDescriptor,
  versionFiles,
  withTarget,
} from '../src/client/registration.ts'

const PROJECT = 'C:\\Users\\cx\\projects\\sales'
const START = `${PROJECT}\\src\\run.py`

function draft() {
  return {
    ...emptyRegistration('local'),
    entryId: 'sales-forecast',
    title: '周末销量预测',
    summary: '预测下周每天的销量。',
    sourceLabel: 'sales',
    root: PROJECT,
    startFile: START,
    inputs: [{ ...emptyInput(), id: 'prompt', label: '说明', flag: '--prompt', required: true }],
    prompt: 'input' as const,
    promptInput: 'prompt',
  }
}

describe('the descriptor the form builds', () => {
  it('is a registration the host accepts, with the project files named relative to their folder', () => {
    const body = registrationBody(draft())
    expect(EraParamSchemas['entries.register'].safeParse({ body, target: 'local' }).success).toBe(true)
    expect(body.files).toEqual(['src/run.py'])
    const descriptor = body.descriptor
    expect(descriptor).toMatchObject({
      schema_version: 1,
      entry_id: 'sales-forecast',
      title: '周末销量预测',
      kind: 'script',
      source: { kind: 'project', label: 'sales' },
      root: PROJECT,
      launch: { command: ['${python}', 'src/run.py'], cwd: '.', workspace: 'inplace' },
      prompt: { channel: 'argv', input: 'prompt' },
      outputs: { root: 'run://results' },
      success: { exit_code: 0, files: [] },
      artifacts: [],
    })
    // What the user may fill in, and the folder the service prepares for the results.
    expect(descriptor.inputs).toEqual([
      { id: 'prompt', type: 'text', label: '说明', help: '', channel: 'argv', flag: '--prompt', required: true },
      { id: 'out', type: 'text', flag: '--out', origin: 'service', service_value: 'output_dir' },
    ])
    // A project of the user's own runs in its own folder; nothing is copied from an official tree.
    expect(descriptor.launch).not.toHaveProperty('copy_paths')
  })

  it('carries nothing of the plugin own settings, and never a credential value', () => {
    const full = draft()
    full.args = '--seed 42\n"a b c"\n--name "quoted, with comma"'
    full.outputs = 'own'
    full.outputsRoot = '${root}/results/${run_id}'
    full.successCode = '0'
    full.successFiles = 'report.json\nreplica_*/best.py'
    full.credential = 'env'
    full.credentialName = 'SALES_MODEL_KEY'
    full.credentialLabel = '模型密钥'
    full.modules = 'pandas, sklearn'
    full.envs = 'SALES_DATA_DIR'
    full.metrics = [{ ...emptyMetric(), id: 'best_score', label: '最佳得分', direction: 'min', unit: '', file: 'report.json', pointer: '/replicas/*/rmse', aggregate: 'min' }]
    full.inputs.push(
      { ...emptyInput(), id: 'config', type: 'file', flag: '--config' },
      { ...emptyInput(), id: 'plan', type: 'choice', flag: '--plan', choices: 'a\nb\n', default: 'a' },
      { ...emptyInput(), id: 'notes', type: 'text', channel: 'file', target: 'notes/problem.md' },
      { ...emptyInput(), id: 'nodes', type: 'int', flag: '--nodes', default: '10' },
      { ...emptyInput(), id: 'fast', type: 'flag', flag: '--fast' },
    )
    const descriptor = toDescriptor(full)
    const text = JSON.stringify(descriptor)
    expect(text).not.toMatch(/ERA_|iterations|guards|task_id|generator|baseline/)
    // Each line is one argv item: quotes and commas are the entry's to read, not a shell's to take apart.
    expect(descriptor.launch.command).toEqual(['${python}', 'src/run.py', '--seed 42', '"a b c"', '--name "quoted, with comma"'])
    expect(descriptor.outputs).toEqual({ root: '${root}/results/${run_id}' })
    expect(descriptor.success).toEqual({ exit_code: 0, files: ['report.json', 'replica_*/best.py'] })
    expect(descriptor.credential).toEqual({ kind: 'env', label: '模型密钥', name: 'SALES_MODEL_KEY' })
    // An environment credential is also an env dependency: that is how the list says it is missing.
    expect(descriptor.dependencies).toEqual([
      { kind: 'python_module', label: 'pandas', name: 'pandas' },
      { kind: 'python_module', label: 'sklearn', name: 'sklearn' },
      { kind: 'env', label: 'SALES_DATA_DIR', name: 'SALES_DATA_DIR' },
      { kind: 'env', label: '模型密钥', name: 'SALES_MODEL_KEY' },
    ])
    expect(descriptor.metrics).toEqual([
      { id: 'best_score', label: '最佳得分', direction: 'min', unit: '', source: { file: 'report.json', pointer: '/replicas/*/rmse', aggregate: 'min' } },
    ])
    // The project decides where it writes, so the service hands over no folder: the inputs are the user own.
    expect(descriptor.inputs.slice(1)).toEqual([
      { id: 'config', type: 'file', label: '', help: '', channel: 'argv', flag: '--config' },
      { id: 'plan', type: 'choice', label: '', help: '', channel: 'argv', flag: '--plan', default: 'a', choices: ['a', 'b'] },
      { id: 'notes', type: 'text', label: '', help: '', channel: 'file', target: 'notes/problem.md' },
      { id: 'nodes', type: 'int', label: '', help: '', channel: 'argv', flag: '--nodes', default: 10 },
      { id: 'fast', type: 'flag', label: '', help: '', channel: 'argv', flag: '--fast' },
    ])
    // No results folder is handed over unless the entry is told where by a flag.
    expect(toDescriptor({ ...full, outputs: 'run', outFlag: '' }).inputs.some((input) => input.id === 'out')).toBe(false)
    expect(EraParamSchemas['entries.register'].safeParse({ body: registrationBody(full) }).success).toBe(true)
  })
})

describe('paths of the machine the project is on', () => {
  it('are written relative to the project folder, whatever their separators and case on Windows', () => {
    expect(relativeInside(PROJECT, START)).toBe('src/run.py')
    expect(relativeInside('C:/Users/cx/projects/sales', 'c:\\users\\cx\\PROJECTS\\sales\\run.py')).toBe('run.py')
    expect(relativeInside(PROJECT, `${PROJECT}\\..\\sales\\other\\run.py`)).toBeNull() // ".." is not resolved: a file must be picked inside
    expect(relativeInside(PROJECT, 'C:\\Users\\cx\\projects\\sales2\\run.py')).toBeNull()
    expect(relativeInside('/home/cx/sales', '/home/cx/sales/src/run.py')).toBe('src/run.py')
    expect(relativeInside('/home/cx/sales', '/home/cx/Sales/run.py')).toBeNull() // a Linux machine tells two spellings apart
    expect(relativeInside('/home/cx/sales', '/home/cx/sales')).toBeNull()
    expect(relativeInside('', START)).toBeNull()
  })

  it('start with the start file, and name each file once', () => {
    const one = draft()
    one.versionFiles = 'src\\run.py\nlib/helpers.py\n\n  lib/helpers.py  \n../outside.py'
    expect(versionFiles(one)).toEqual(['src/run.py', 'lib/helpers.py', '../outside.py'])
    // The machine is asked only for clean relative paths; the rest is a problem of the step.
    expect(stepProblems(one, 2)).toEqual(['2:versionFiles'])
  })

  it('are forgotten when another machine is chosen, and kept when it is the same', () => {
    const one = { ...draft(), runner: 'own-python' as const, runnerPath: 'C:\\envs\\sales\\python.exe' }
    expect(withTarget(one, 'gpu')).toMatchObject({ target: 'gpu', root: '', startFile: '', runnerPath: '' })
    expect(withTarget(one, 'gpu')).toMatchObject({ entryId: 'sales-forecast', inputs: one.inputs, args: one.args })
    expect(withTarget(one, 'local')).toBe(one)
  })
})

describe('what keeps the form from going on', () => {
  it('is said in the order the user meets it, on the step that asks for it', () => {
    expect(problems(emptyRegistration('local'))).toEqual(['2:title', '2:entryId', '2:root', '2:startFile'])
    expect(problems(draft())).toEqual([])
    const lost = { ...draft(), entryId: 'Sales Forecast', startFile: 'D:\\elsewhere\\run.py' }
    expect(problems(lost)).toEqual(['2:entryId', '2:startFileInside'])
    expect(stepProblems(lost, 3)).toEqual([])
    expect(problems({ ...draft(), runner: 'command', runnerPath: 'python 3' })).toEqual(['2:commandName'])
    expect(problems({ ...draft(), runner: 'own-python' })).toEqual(['2:runner'])
    expect(problems({ ...draft(), cwd: 'C:\\absolute' })).toEqual(['2:cwd'])
    expect(problems({ ...draft(), cwd: 'src/..' })).toEqual(['2:cwd'])
    expect(problems({ ...draft(), cwd: 'src' })).toEqual([])
  })

  it('holds each input against what the service takes, and the results folder against the id it goes under', () => {
    // A fixed task: what is checked here is each input on its own, not which of them carries the problem text.
    const base = { ...draft(), prompt: 'none' as const }
    const input = (patch: Partial<ReturnType<typeof emptyInput>>) => ({ ...emptyInput(), id: 'x', flag: '--x', ...patch })
    expect(problems({ ...base, inputs: [input({ id: 'X', flag: '' })] })).toEqual(['3:inputs.0.id', '3:inputs.0.flag'])
    expect(problems({ ...base, inputs: [input({}), input({})] })).toEqual(['3:inputs.1.id'])
    expect(problems({ ...base, inputs: [input({ type: 'choice' })] })).toEqual(['3:inputs.0.choices'])
    expect(problems({ ...base, inputs: [input({ channel: 'file' })] })).toEqual(['3:inputs.0.target'])
    expect(problems({ ...base, inputs: [input({ channel: 'stdin', flag: '' }), input({ id: 'y', channel: 'stdin', flag: '' })] })).toEqual(['3:inputs'])
    expect(problems({ ...base, inputs: [input({ type: 'file', channel: 'stdin', flag: '--x' })] })).toEqual(['3:inputs.0.channel'])
    expect(problems({ ...base, inputs: [input({ flag: '--two words' })] })).toEqual(['3:inputs.0.flag'])
    // The folder the service fills in goes under `out`: an input may not take its place.
    expect(problems({ ...base, inputs: [input({ id: 'out' })] })).toEqual(['3:outFlag'])
    expect(problems({ ...base, inputs: [input({ id: 'out' })], outFlag: '' })).toEqual([])
    // The input said to carry the problem text has to be one of the inputs (padding is not a difference).
    expect(problems({ ...base, prompt: 'input', promptInput: 'nowhere' })).toEqual(['3:promptInput'])
    expect(problems({ ...draft(), promptInput: ' prompt ' })).toEqual([])
    expect(problems({ ...base, outputs: 'own', outputsRoot: 'results' })).toEqual(['3:outputsRoot'])
    expect(problems({ ...base, successCode: 'zero' })).toEqual(['3:successCode'])
    expect(problems({ ...base, successFiles: '../report.json' })).toEqual(['3:successFiles'])
    expect(problems({ ...base, metrics: [{ ...emptyMetric(), id: 'best score', file: '' }] })).toEqual(['3:metrics.0'])
    expect(problems({ ...base, credential: 'env', credentialName: 'my key' })).toEqual(['3:credentialName'])
    expect(problems({ ...base, credential: 'file', credentialName: 'key.txt' })).toEqual(['3:credentialName'])
    expect(problems({ ...base, credential: 'file', credentialName: '~/.keys/sales' })).toEqual([])
    expect(problems({ ...base, envs: 'A-B' })).toEqual(['3:envs'])
  })
})

describe('the word of the machine', () => {
  it('leads back to the step that asks for the field it names', () => {
    expect(stepOfField('entry_id')).toBe(2)
    expect(stepOfField('launch.cwd')).toBe(2)
    expect(stepOfField('root')).toBe(2)
    expect(stepOfField('files')).toBe(2)
    expect(stepOfField('inputs.0.flag')).toBe(3)
    expect(stepOfField('prompt.input')).toBe(3)
    expect(stepOfField('outputs.root')).toBe(3)
    expect(stepOfField('credential')).toBe(3)
    expect(stepOfField('entry')).toBe(2)
    expect(stepOfField('dependencies.0.name')).toBe(3)
  })

  it('says whether a draft can be saved: nothing wrong, and nothing in its place that was not agreed to', () => {
    const view = (patch: Partial<EntryRegistrationView>): EntryRegistrationView => ({
      file: '/home/cx/era/entries/sales.json',
      descriptor: {},
      version: 'abc123def456',
      fingerprints: [],
      summary: null,
      existing: null,
      problems: [],
      ...patch,
    })
    expect(canSave(null, false)).toBe(false)
    expect(canSave(view({}), false)).toBe(true)
    expect(canSave(view({ problems: [{ file: '', field: 'root', message: 'inside the official source tree' }] }), true)).toBe(false)
    expect(canSave(view({ descriptor: null }), false)).toBe(false)
    const taken = { origin: 'builtin', file: '/app/entries/echo.json', title: 'Echo' }
    expect(canSave(view({ existing: taken }), false)).toBe(false)
    expect(canSave(view({ existing: taken }), true)).toBe(true)
  })

  it('is told apart by the one capability asked for', () => {
    expect(registrationSupport({ health: { capabilities: ['entries', 'entry-registration'] } }, false)).toBe('yes')
    expect(registrationSupport({ health: { capabilities: ['entries'] } }, false)).toBe('no')
    // Nothing said yet: an old service shows as needing an upgrade on the projects page, and is no surprise here.
    expect(registrationSupport({ health: null }, true)).toBe('no')
    expect(registrationSupport({ health: null }, false)).toBe('unknown')
    expect(registrationSupport(null, false)).toBe('unknown')
  })

  it('changes whenever anything the machine is asked about changed', () => {
    const one = draft()
    const stamp = draftStamp(one)
    expect(draftStamp({ ...one })).toBe(stamp)
    expect(draftStamp({ ...one, title: '新名字' })).not.toBe(stamp)
    expect(draftStamp({ ...one, versionFiles: 'lib/a.py' })).not.toBe(stamp)
    expect(draftStamp({ ...one, inputs: [...one.inputs, { ...emptyInput(), id: 'x', flag: '--x' }] })).not.toBe(stamp)
  })
})

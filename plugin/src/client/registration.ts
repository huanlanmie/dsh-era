/**
 * The registration form's rules: what a project entry is built from, what keeps the form from
 * going on, and where the service's word about a draft leads back to. Pure functions (no React,
 * no DOM), so they are tested without rendering the form.
 *
 * Registering a project and starting an experiment are two different things. The form builds a
 * descriptor — where the project lies, what starts it, which inputs it takes and where it writes —
 * and the machine the project lives on does the rest: it reads the files, computes their digests
 * (the entry's version) and says whether the entry would be ready there. Nothing of the project
 * is run on the way.
 *
 * The rules of a descriptor itself live in one place, the service's model; what is checked here
 * is what the form can see before the machine is asked.
 */
import type { EntryRegistrationBody, EntryRegistrationView } from '../wire.ts'

export type InputType = 'text' | 'int' | 'number' | 'choice' | 'flag' | 'file'
export type InputChannel = 'argv' | 'stdin' | 'file'

export interface RegInput {
  /** `^[a-z][a-z0-9_]{0,39}$`: the key a start request names it by. */
  id: string
  label: string
  help: string
  type: InputType
  /** How the value reaches the entry: a command-line item, its standard input, or a file written for it. */
  channel: InputChannel
  /** The argv item put before the value. */
  flag: string
  /** A `file` channel: the file the text is written to, relative to the entry's working folder. */
  target: string
  required: boolean
  /** A hint only: the entry's own default, never sent unless the user types it. */
  default: string
  /** A choice's values, one per line. */
  choices: string
}

export interface RegMetric {
  id: string
  label: string
  direction: 'max' | 'min'
  unit: string
  /** A JSON file of the results, relative to the results folder. */
  file: string
  /** A JSON pointer into that file; a segment may be `*`. */
  pointer: string
  aggregate: '' | 'max' | 'min' | 'mean' | 'each'
}

export interface Registration {
  /** The machine the project lives on and its descriptor is saved on. */
  target: string
  entryId: string
  title: string
  summary: string
  /** What the source is called in the list (a repository, a group). */
  sourceLabel: string
  /** The project folder, on the machine. */
  root: string
  /** The file that starts it, on the machine. */
  startFile: string
  runner: 'service-python' | 'own-python' | 'command'
  /** `own-python`: the interpreter's path on the machine; `command`: a name on its PATH. */
  runnerPath: string
  /** Fixed arguments, one per line: each line is one argv item, never a shell line. */
  args: string
  /** The folder the entry runs in, relative to the project folder. */
  cwd: string
  /** The files whose digests make up the entry's version, one per line (the start file always is one). */
  versionFiles: string
  prompt: 'builtin' | 'none' | 'input'
  /** The id of the input that carries the problem text, when `prompt` is `input`. */
  promptInput: string
  inputs: RegInput[]
  /** `run`: the folder the service prepares for each run; `own`: where the project itself writes. */
  outputs: 'run' | 'own'
  /** The argv item that hands the entry its results folder; '': the entry is not told. */
  outFlag: string
  /** `own`: where the entry writes, absolute or with placeholders. */
  outputsRoot: string
  successCode: string
  /** Files that must exist for a run to count as a success, one glob per line. */
  successFiles: string
  metrics: RegMetric[]
  credential: 'none' | 'env' | 'file'
  /** A variable's name, or a file's path — never what it holds. */
  credentialName: string
  credentialLabel: string
  /** Python modules that must be importable on the machine, separated by commas. */
  modules: string
  /** Environment variables that must be set on the machine, separated by commas. */
  envs: string
}

export const REGISTRATION_STEPS = ['regStep1', 'regStep2', 'regStep3', 'regStep4', 'regStep5'] as const

export const emptyInput = (): RegInput => ({
  id: '',
  label: '',
  help: '',
  type: 'text',
  channel: 'argv',
  flag: '',
  target: '',
  required: false,
  default: '',
  choices: '',
})

export const emptyMetric = (): RegMetric => ({ id: '', label: '', direction: 'max', unit: '', file: '', pointer: '', aggregate: '' })

export function emptyRegistration(target: string): Registration {
  return {
    target,
    entryId: '',
    title: '',
    summary: '',
    sourceLabel: '',
    root: '',
    startFile: '',
    runner: 'service-python',
    runnerPath: '',
    args: '',
    cwd: '.',
    versionFiles: '',
    prompt: 'none',
    promptInput: '',
    inputs: [],
    outputs: 'run',
    outFlag: '--out',
    outputsRoot: 'run://results',
    successCode: '0',
    successFiles: '',
    metrics: [],
    credential: 'none',
    credentialName: '',
    credentialLabel: '',
    modules: '',
    envs: '',
  }
}

/** The paths of a draft that belong to the machine it is on: another machine means other paths. */
export function withTarget(draft: Registration, target: string): Registration {
  if (draft.target === target) return draft
  return { ...draft, target, root: '', startFile: '', runnerPath: draft.runner === 'own-python' ? '' : draft.runnerPath }
}

const ENTRY_ID = /^[a-z0-9][a-z0-9.-]{0,79}$/
const INPUT_ID = /^[a-z][a-z0-9_]{0,39}$/
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/

const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')

/** Names separated by commas (Chinese or ASCII), semicolons or spaces. */
const names = (text: string): string[] =>
  text
    .split(/[,，;；\s]+/)
    .map((name) => name.trim())
    .filter((name) => name !== '')

/**
 * `path` written relative to `root`, with `/` between its folders; null when it is not inside
 * `root`. On a Windows machine two spellings of one folder differ in case and separators.
 */
export function relativeInside(root: string, path: string): string | null {
  const windows = /[\\/]/.test(root.trim()) && !root.trim().startsWith('/')
  const parts = (value: string): string[] | null => {
    const found = value
      .trim()
      .split(/[\\/]/)
      .filter((part) => part !== '' && part !== '.')
    // `..` is not resolved here: a path is inside a folder as it is written, or it is not.
    return found.includes('..') ? null : found
  }
  const base = parts(root)
  const inner = parts(path)
  if (base === null || inner === null) return null
  const same = (a: string, b: string): boolean => (windows ? a.toLowerCase() === b.toLowerCase() : a === b)
  if (base.length === 0 || inner.length <= base.length || !base.every((part, index) => same(part, inner[index] ?? ''))) return null
  return inner.slice(base.length).join('/')
}

/** Why a name is not a clean relative path (the folders of a project, as the service takes them), or undefined. */
function cleanProblem(value: string): string | undefined {
  if (value === '') return 'empty'
  const slash = value.replace(/\\/g, '/')
  if (slash.startsWith('/') || /^[A-Za-z]:/.test(slash) || slash.includes(':')) return 'outside'
  if (slash.split('/').some((part) => part === '' || part === '.' || part === '..')) return 'outside'
  return undefined
}

/** The folder an entry runs in, as the machine spells it: the project folder and the working folder inside it. */
export function workingFolder(root: string, cwd: string): string {
  const here = cwd.trim()
  if (here === '' || here === '.') return root
  if (/^(\$\{|\/|[A-Za-z]:[\\/])/.test(here)) return here
  const separator = root.includes('\\') && !root.includes('/') ? '\\' : '/'
  return `${root.replace(/[\\/]+$/, '')}${separator}${here.replace(/[\\/]+$/, '')}`
}

/** The files whose digests make up the entry's version: the start file and the ones named. */
export function versionFiles(draft: Registration): string[] {
  const start = relativeInside(draft.root, draft.startFile)
  return [...new Set([...(start === null ? [] : [start]), ...lines(draft.versionFiles).map((line) => line.replace(/\\/g, '/'))])]
}

const runnerOf = (draft: Registration): string => {
  if (draft.runner === 'service-python') return '${python}'
  return draft.runner === 'command' ? draft.runnerPath.trim() : draft.runnerPath.trim().replace(/\\/g, '/')
}

/** The descriptor the form builds, typed as far as the form is concerned; the service judges the rest. */
export interface BuiltDescriptor {
  schema_version: number
  entry_id: string
  title: string
  summary: string
  kind: 'script'
  source: { kind: 'project'; label: string; files?: Record<string, string> }
  root: string
  launch: { command: string[]; cwd: string; workspace: 'inplace' }
  inputs: Record<string, unknown>[]
  prompt: { channel: string; input?: string }
  outputs: { root: string }
  success: { exit_code: number; files: string[] }
  artifacts: never[]
  dependencies?: Array<{ kind: string; label: string; name: string }>
  credential?: { kind: 'env' | 'file'; label: string; name?: string; path?: string }
  metrics?: Array<Record<string, unknown>>
  [key: string]: unknown
}

/** The descriptor the form builds, as the service will judge and save it. */
export function toDescriptor(draft: Registration): BuiltDescriptor {
  const start = relativeInside(draft.root, draft.startFile)
  const inputs: Record<string, unknown>[] = draft.inputs.map((input) => {
    const spec: Record<string, unknown> = { id: input.id.trim(), type: input.type, label: input.label.trim(), help: input.help.trim(), channel: input.channel }
    const flag = input.flag.trim()
    if (flag !== '' && input.channel !== 'stdin') spec.flag = flag
    if (input.channel === 'file') spec.target = input.target.trim()
    if (input.required) spec.required = true
    const fallback = input.default.trim()
    if (fallback !== '') {
      spec.default = input.type === 'flag' ? true : (input.type === 'int' || input.type === 'number') && Number.isFinite(Number(fallback)) ? Number(fallback) : fallback
    }
    if (input.type === 'choice') spec.choices = lines(input.choices)
    return spec
  })
  // The results folder the service prepares, handed to the entry under the flag it takes.
  if (draft.outputs === 'run' && draft.outFlag.trim() !== '') {
    inputs.push({ id: 'out', type: 'text', flag: draft.outFlag.trim(), origin: 'service', service_value: 'output_dir' })
  }
  const carrier = draft.prompt === 'input' ? draft.inputs.find((input) => input.id.trim() === draft.promptInput.trim()) : undefined
  const descriptor: BuiltDescriptor = {
    schema_version: 1,
    entry_id: draft.entryId.trim(),
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    kind: 'script',
    source: { kind: 'project', label: draft.sourceLabel.trim() },
    root: draft.root.trim(),
    launch: { command: [runnerOf(draft), ...(start === null ? [] : [start]), ...lines(draft.args)], cwd: draft.cwd.trim() === '' ? '.' : draft.cwd.trim(), workspace: 'inplace' },
    inputs,
    // The problem text comes from the input's own channel; a channel without an input says what the entry does by itself.
    prompt: carrier === undefined ? { channel: draft.prompt === 'input' ? 'none' : draft.prompt } : { channel: carrier.channel, input: carrier.id.trim() },
    outputs: { root: draft.outputs === 'run' ? 'run://results' : draft.outputsRoot.trim() },
    success: { exit_code: Number(draft.successCode.trim() || 0), files: lines(draft.successFiles) },
    artifacts: [],
  }
  const dependencies: Array<{ kind: string; label: string; name: string }> = names(draft.modules).map((name) => ({ kind: 'python_module', label: name, name }))
  const envs = names(draft.envs)
  for (const name of envs) dependencies.push({ kind: 'env', label: name, name })
  const secret = draft.credentialName.trim()
  if (draft.credential === 'env' && secret !== '' && !envs.includes(secret)) {
    // An environment credential is also declared as an env dependency: that is how the list says it is missing.
    dependencies.push({ kind: 'env', label: draft.credentialLabel.trim() || secret, name: secret })
  }
  if (dependencies.length > 0) descriptor.dependencies = dependencies
  if (draft.credential !== 'none' && secret !== '') {
    descriptor.credential = { kind: draft.credential, label: draft.credentialLabel.trim(), ...(draft.credential === 'env' ? { name: secret } : { path: secret }) }
  }
  const metrics = draft.metrics.filter((metric) => metric.id.trim() !== '' || metric.file.trim() !== '')
  if (metrics.length > 0) {
    descriptor.metrics = metrics.map((metric) => ({
      id: metric.id.trim(),
      label: metric.label.trim(),
      direction: metric.direction,
      unit: metric.unit.trim(),
      source: { file: metric.file.trim(), pointer: metric.pointer.trim(), ...(metric.aggregate === '' ? {} : { aggregate: metric.aggregate }) },
    }))
  }
  return descriptor
}

/** What is sent for a check or a save: the descriptor and the files whose digests become its version. */
export function registrationBody(draft: Registration, replace = false): EntryRegistrationBody {
  return { descriptor: toDescriptor(draft), files: versionFiles(draft), ...(replace ? { replace: true } : {}) }
}

/** What the form filled in, as one text: changed when anything the machine is asked about changed. */
export const draftStamp = (draft: Registration): string => JSON.stringify(registrationBody(draft))

/** What keeps the form from going on, as `step:key` (an input's as `3:inputs.2.flag`), in the order the user meets it. */
export function problems(draft: Registration): string[] {
  const found: string[] = []
  const root = draft.root.trim()
  const absolute = /^(\/|[A-Za-z]:[\\/])/.test(root)
  // In the order the form shows them, so that the first one is the first the user meets.
  if (draft.title.trim() === '') found.push('2:title')
  if (!ENTRY_ID.test(draft.entryId.trim())) found.push('2:entryId')
  if (root === '') found.push('2:root')
  else if (!absolute) found.push('2:rootAbsolute')
  if (draft.startFile.trim() === '') found.push('2:startFile')
  else if (absolute && relativeInside(root, draft.startFile) === null) found.push('2:startFileInside')
  if (draft.runner !== 'service-python' && draft.runnerPath.trim() === '') found.push('2:runner')
  if (draft.runner === 'command' && /\s/.test(draft.runnerPath.trim())) found.push('2:commandName')
  const cwd = draft.cwd.trim()
  if (cwd !== '' && cwd !== '.' && cleanProblem(cwd.replace(/\\/g, '/')) !== undefined) found.push('2:cwd')
  if (lines(draft.versionFiles).some((line) => cleanProblem(line.replace(/\\/g, '/')) !== undefined)) found.push('2:versionFiles')

  const ids = new Set<string>()
  let stdin = 0
  draft.inputs.forEach((input, index) => {
    const at = `3:inputs.${index}`
    const id = input.id.trim()
    if (!INPUT_ID.test(id) || ids.has(id)) found.push(`${at}.id`)
    ids.add(id)
    // A file of the machine and a switch are command-line items by nature.
    if ((input.type === 'file' || input.type === 'flag') && input.channel !== 'argv') found.push(`${at}.channel`)
    const flag = input.flag.trim()
    if ((input.channel === 'argv' || input.type === 'flag') && flag === '') found.push(`${at}.flag`)
    if (flag !== '' && /\s/.test(flag)) found.push(`${at}.flag`)
    if (input.type === 'choice' && lines(input.choices).length === 0) found.push(`${at}.choices`)
    if (input.channel === 'file' && cleanProblem(input.target.trim().replace(/\\/g, '/')) !== undefined) found.push(`${at}.target`)
    stdin += input.channel === 'stdin' ? 1 : 0
  })
  if (stdin > 1) found.push('3:inputs')
  // The folder the service fills in goes under the id `out`: an input of the form may not take its place.
  if (draft.outputs === 'run' && draft.outFlag.trim() !== '' && ids.has('out')) found.push('3:outFlag')
  if (draft.outputs === 'run' && /\s/.test(draft.outFlag.trim())) found.push('3:outFlag')
  const carrier = draft.promptInput.trim()
  if (draft.prompt === 'input' && (carrier === '' || !draft.inputs.some((input) => input.id.trim() === carrier))) found.push('3:promptInput')
  if (draft.outputs === 'own' && !/^(\$\{|\/|[A-Za-z]:[\\/])/.test(draft.outputsRoot.trim())) found.push('3:outputsRoot')
  if (!/^-?\d+$/.test(draft.successCode.trim())) found.push('3:successCode')
  if (lines(draft.successFiles).some((line) => cleanProblem(line.replace(/\\/g, '/')) !== undefined)) found.push('3:successFiles')
  const metricIds = new Set<string>()
  draft.metrics.forEach((metric, index) => {
    if (!INPUT_ID.test(metric.id.trim()) || metricIds.has(metric.id.trim()) || metric.file.trim() === '') found.push(`3:metrics.${index}`)
    metricIds.add(metric.id.trim())
  })
  if (draft.credential === 'env' && !ENV_NAME.test(secretName(draft))) found.push('3:credentialName')
  // A file credential names a place: absolute, a home folder, or a placeholder that is one.
  if (draft.credential === 'file' && !/^(\$\{|\/|[A-Za-z]:[\\/]|~)/.test(secretName(draft))) found.push('3:credentialName')
  if (names(draft.envs).some((name) => !ENV_NAME.test(name))) found.push('3:envs')
  return found
}

const secretName = (draft: Registration): string => draft.credentialName.trim()

/** The problems of one step. */
export const stepProblems = (draft: Registration, step: number): string[] => problems(draft).filter((problem) => problem.startsWith(`${step}:`))

/** The id of the field a problem is about, so that it is focused and fixed where it is. */
export const fieldId = (problem: string): string => `era-reg-${problem.replace(/:/g, '-')}`

/**
 * The step a field of the service's word leads back to. The service names a field of the
 * descriptor (`inputs.2.flag`, `launch.cwd`, `root`); the form opens on the step that asks for it.
 */
export function stepOfField(field: string): number {
  const head = field.split(/[.[\]]/)[0] ?? ''
  if (['entry', 'entry_id', 'title', 'summary', 'kind', 'schema_version', 'root', 'launch', 'source', 'files', 'env', 'manual'].includes(head)) return 2
  return 3
}

/** What a machine's service says of registering a project from the dashboard. */
export function registrationSupport(
  machine: { health: { capabilities?: string[] } | null } | null | undefined,
  needsUpgrade: boolean,
): 'yes' | 'no' | 'unknown' {
  if (machine === null || machine === undefined) return 'unknown'
  const capabilities = machine.health?.capabilities
  if (capabilities === undefined) return needsUpgrade ? 'no' : 'unknown'
  return capabilities.includes('entry-registration') ? 'yes' : 'no'
}

/** Whether a check said the draft can be saved as it is: nothing wrong, and nothing in its place that was not agreed to. */
export function canSave(view: EntryRegistrationView | null, replace: boolean): boolean {
  if (view === null || view.problems.length > 0 || view.descriptor === null) return false
  return view.existing === null || replace
}

/** The service's word about a preview, in the order the form shows it: what stops it first, then what it would be. */
export function previewProblems(view: EntryRegistrationView | null): Array<{ step: number; field: string; message: string }> {
  if (view === null) return []
  return view.problems.map((problem) => ({ step: stepOfField(problem.field), field: problem.field, message: problem.message }))
}

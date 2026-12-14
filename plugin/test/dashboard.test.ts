/**
 * The experiment dashboard's rules, without rendering anything: the list of runs across machines,
 * how one run is read by its state, drafts, the first-run guide, and the store that asks the
 * service on the user's behalf. Each test is a rule of the design:
 *
 *   - a run is (machine, run id): the same id on two machines is two runs, never mixed up;
 *   - looking at a run and choosing where a new one goes are two separate things;
 *   - a machine that cannot be asked is not an empty history, and its runs are not "failed";
 *   - one click of "start" is one request: a lost answer is asked about, never repeated as a new run;
 *   - a stop is "stopping" only until the service says how the run ended.
 */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RunSummary, UpstreamRunDetail, type DeployJobInfo, type EntrySummary, type RunSummary as Run, type TargetStatus, type UpstreamRunDetail as Own } from '../src/wire.ts'
import { EraApiError } from '../src/client/api.ts'
import { carryToTarget, draftKey, machineBoundInputs, newDraft } from '../src/client/draft.ts'
import { PanelMemory } from '../src/client/memory.ts'
import { STARTUP_WINDOW_MS, afterSelfTest, selfTestState, showGuide } from '../src/client/onboarding.ts'
import { preference } from '../src/client/preference.ts'
import { appendPage, filterRuns, mergeRuns, moreOf, pickInitial, runKind, runTitle, unreachable, type ListedRun } from '../src/client/runlist.ts'
import { classifyError, firstCause, phaseOf, selfTestCount } from '../src/client/runstate.ts'
import { RECORD_FILES } from '../src/client/upstream.ts'
import { RunStore, type RunApi } from '../src/client/runstore.ts'
import { SELF_TEST, runKey } from '../src/client/selection.ts'

// ---- fixtures -----------------------------------------------------------------------------------------

const run = (patch: Partial<Run> & { run_id: string }): Run => {
  const { run_id, ...rest } = patch
  return RunSummary.parse({
    run_id,
    task_id: 'task',
    label: '',
    state: 'completed',
    created_at: '2026-12-13T10:00:00+00:00',
    updated_at: '2026-12-13T10:00:00+00:00',
    generator: '',
    error: null,
    baseline_value: null,
    best: null,
    current: null,
    highest: null,
    ...rest,
  })
}

const listed = (summary: Run, target: string, patch: Partial<ListedRun> = {}): ListedRun => ({ ...summary, target, syncedAt: 1_000, stale: false, ...patch })

const machine = (name: string, patch: Partial<TargetStatus> = {}): TargetStatus => ({ name, kind: 'ssh', online: true, detail: null, health: null, ...patch })

/** A machine whose service pages its history, and says so in its health. */
const paging = (name: string): TargetStatus => ({
  ...machine(name),
  health: {
    service: 'era-runner',
    version: '1',
    era_commit: '',
    python: '',
    tasks_dir: '',
    runs_dir: '',
    generator: '',
    max_active_runs: 0,
    tasks: 0,
    gpus: [],
    active_runs: 0,
    queued_runs: 0,
    hostname: '',
    capabilities: ['runs-page'],
    upstream: { commit: '', root_tree: '', state: 'unknown', problems: [] },
  },
})

/** A run id as the service writes them: the local time first, so that "later" is "greater". */
const at = (hour: number): string => `20261213-${String(hour).padStart(2, '0')}0000-task-aaaa`

const entry = (patch: Partial<EntrySummary> = {}): EntrySummary => ({
  entry_id: 'my-search',
  title: '我的搜索',
  summary: '',
  kind: 'script',
  launchable: true,
  ready: true,
  blockers: [],
  origin: 'user',
  file: 'my-search.json',
  source: { kind: 'project', label: 'my project', version: 'v1' },
  root: '/project',
  launch: { cwd: '.', command: ['python', 'search.py'], platforms: [] },
  interpreter: '/venv/bin/python',
  inputs: [],
  prompt: { channel: 'argv', input: 'prompt', note: '' },
  credential: null,
  dependencies: [],
  outputs: { root: 'run://results' },
  artifacts: [],
  metrics: [],
  success: { exit_code: 0, files: [] },
  manual: '',
  ...patch,
})

const contract = JSON.parse(readFileSync(new URL('../../docs/contracts/entry-responses.json', import.meta.url), 'utf8')) as {
  responses: Record<string, { status: number; body: unknown }>
}
/** A real original run as the service answered it. */
const own = (): Own => UpstreamRunDetail.parse(contract.responses['runs.upstream']?.body)

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** A service for every machine the store knows, with what each answers. */
function fakeApi() {
  const world = {
    runs: new Map<string, Run[]>(),
    own: new Map<string, Own>(),
    entries: new Map<string, EntrySummary[] | Error>(),
    started: [] as Array<{ entryId: string; body: { request_id?: string; inputs?: Record<string, unknown> }; target: string }>,
    offline: new Set<string>(),
    /** What the next start does; replaced by a test. */
    start: async (_entryId: string, _body: unknown, _target: string): Promise<Run> => run({ run_id: 'new-1', state: 'queued', source: 'upstream', entry_id: 'my-search' }),
  }
  const api: RunApi = {
    listRuns: async (target) => {
      if (target === undefined || world.offline.has(target)) throw new EraApiError('service-unavailable', `execution target "${target ?? ''}" is not online`, 503)
      return world.runs.get(target) ?? []
    },
    // The same history, two runs to a page, searched and sorted the way the service does it. A
    // method that needs its object, as the real one is: taken off it, it does not work.
    pageRuns: vi.fn(async function (this: unknown, query: { before?: string; query?: string; state?: string }, target?: string) {
      if (this === undefined || this === null) throw new TypeError('pageRuns was called without its object')
      if (target === undefined || world.offline.has(target)) throw new EraApiError('service-unavailable', `execution target "${target ?? ''}" is not online`, 503)
      const needle = (query.query ?? '').toLowerCase()
      const kept = [...(world.runs.get(target) ?? [])]
        .sort((a, b) => (a.run_id < b.run_id ? 1 : -1))
        .filter((item) => query.before === undefined || item.run_id < query.before)
        .filter((item) => query.state === undefined || item.state === query.state)
        .filter((item) => needle === '' || item.run_id.includes(needle) || item.label.toLowerCase().includes(needle))
      const page = kept.slice(0, 2)
      return { runs: page, next: kept.length > 2 ? (page.at(-1)?.run_id ?? null) : null }
    }),
    getRun: vi.fn(async (runId: string, target?: string) => {
      if (target === undefined || world.offline.has(target)) throw new EraApiError('service-unavailable', `execution target "${target ?? ''}" is not online`, 503)
      const found = (world.runs.get(target ?? '') ?? []).find((item) => item.run_id === runId)
      if (found === undefined) throw new EraApiError('not-found', `no run ${runId}`, 404)
      return found
    }),
    events: async () => ({ run_id: 'x', events: [], last_seq: 0, next_seq: null }),
    upstreamRun: async (runId) => {
      const detail = world.own.get(runId)
      if (detail === undefined) throw new EraApiError('not-found', 'not an original run', 404)
      return detail
    },
    stopRun: vi.fn(async (runId: string) => ({ run_id: runId, accepted: true, state: 'running' as const })),
    startEntry: vi.fn(async (entryId: string, body: { request_id?: string; inputs?: Record<string, unknown> }, target?: string) => {
      world.started.push({ entryId, body, target: target ?? '' })
      return world.start(entryId, body, target ?? '')
    }),
    createRun: vi.fn(async () => run({ run_id: 'legacy-1', state: 'queued' })),
    candidate: async () => {
      throw new Error('no candidate')
    },
    listEntries: async (target) => {
      const listed = world.entries.get(target ?? '')
      if (listed instanceof Error) throw listed
      return listed ?? []
    },
    listTasks: async () => [{ id: 'cpu', title: 'CPU 回归', summary: '', primary_metric: 'rmse', primary_label: '', unit: '', direction: 'min', ready: true, blockers: [], guards: [], baseline: null, default_iterations: null }],
  }
  return { api, world }
}

/** What `fetch` rejects with when the host did not answer in time: the answer was lost, not refused. */
const timeout = (): Error => Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// ---- the list of runs ----------------------------------------------------------------------------------

describe('the list of runs across machines', () => {
  it('takes what a machine that answered said, keeps what was last seen of one that did not, and forgets a machine that is gone', () => {
    const before = [
      listed(run({ run_id: 'deleted-there' }), 'A'),
      listed(run({ run_id: 'b' }), 'B'),
      listed(run({ run_id: 'gone' }), 'C'),
    ]
    const after = mergeRuns(
      before,
      [
        { target: 'A', ok: true, runs: [run({ run_id: 'a2', created_at: '2026-12-13T12:00:00+00:00' })] },
        { target: 'B', ok: false },
      ],
      ['A', 'B'],
      5_000,
    )
    expect(after.map((item) => [item.target, item.run_id, item.stale, item.syncedAt])).toEqual([
      ['A', 'a2', false, 5_000],
      ['B', 'b', true, 1_000],
    ])
  })

  it('tells the same run id on two machines apart', () => {
    const a = listed(run({ run_id: 'same' }), 'A')
    const b = listed(run({ run_id: 'same' }), 'B')
    expect(runKey(a.target, a.run_id)).not.toBe(runKey(b.target, b.run_id))
    expect(runTitle(listed(run({ run_id: 'same', task_id: 'same' }), 'A'), undefined, undefined)).toBe('same')
    expect(filterRuns([a, b], { status: 'all', target: 'B', query: '' }, () => ({ title: '', project: '' })).map((item) => item.target)).toEqual(['B'])
  })

  it('names a run by what the user called it, else by its project, else by its id', () => {
    expect(runTitle(listed(run({ run_id: 'r1', label: '周末预测' }), 'A'), undefined, undefined)).toBe('周末预测')
    expect(runTitle(listed(run({ run_id: 'r2', label: '', source: 'upstream', entry_id: 'e' }), 'A'), entry(), undefined)).toBe('我的搜索')
    expect(runTitle(listed(run({ run_id: 'r3', label: '', source: 'upstream', entry_id: 'e' }), 'A'), undefined, undefined)).toBe('e')
    expect(runTitle(listed(run({ run_id: 'r4', label: '', task_id: 'cpu' }), 'A'), undefined, { title: 'CPU 回归' } as never)).toBe('CPU 回归')
  })

  it('says where a run project comes from', () => {
    expect(runKind(listed(run({ run_id: 'l' }), 'A'), undefined)).toBe('legacy')
    expect(runKind(listed(run({ run_id: 's', source: 'upstream', entry_id: SELF_TEST }), 'A'), undefined)).toBe('selftest')
    expect(runKind(listed(run({ run_id: 'm', source: 'upstream', entry_id: 'e' }), 'A'), entry())).toBe('mine')
    expect(runKind(listed(run({ run_id: 'o', source: 'upstream', entry_id: 'e' }), 'A'), entry({ origin: 'builtin' }))).toBe('official')
  })

  it('filters by status, by machine, and by what a run or its project is called', () => {
    const runs = [
      listed(run({ run_id: '1', label: '周末销量预测', state: 'completed' }), 'GPU'),
      listed(run({ run_id: '2', label: '', source: 'upstream', entry_id: 'p', state: 'failed', created_at: '2026-12-13T09:00:00+00:00' }), 'GPU'),
      listed(run({ run_id: '3', state: 'running', created_at: '2026-12-13T08:00:00+00:00' }), '本机'),
    ]
    const names = (item: ListedRun) => ({ title: runTitle(item, undefined, undefined), project: item.run_id === '2' ? '门店需求预测' : '' })
    const all = { status: 'all', target: 'all', query: '' } as const
    expect(filterRuns(runs, { ...all, status: 'failed' }, names).map((item) => item.run_id)).toEqual(['2'])
    expect(filterRuns(runs, { ...all, target: '本机' }, names).map((item) => item.run_id)).toEqual(['3'])
    expect(filterRuns(runs, { ...all, query: ' 门店 ' }, names).map((item) => item.run_id)).toEqual(['2'])
    expect(filterRuns(runs, { ...all, query: 'run-3' }, names)).toEqual([])
    expect(filterRuns(runs, { ...all, query: '3' }, names).map((item) => item.run_id)).toEqual(['3'])
  })

  it('opens what is still going when nobody chose, else the newest, never a run only last seen', () => {
    const done = listed(run({ run_id: 'd' }), 'A')
    const going = listed(run({ run_id: 'g', state: 'running' }), 'A')
    const staleGoing = listed(run({ run_id: 's', state: 'running' }), 'B', { stale: true })
    expect(pickInitial([done, going, staleGoing])?.run_id).toBe('g')
    expect(pickInitial([done, staleGoing])?.run_id).toBe('d')
    expect(pickInitial([])).toBeNull()
  })

  it('says which machines could not be asked, and when their runs were last seen', () => {
    const runs = [listed(run({ run_id: 'a' }), 'A', { syncedAt: 900 }), listed(run({ run_id: 'b' }), 'A', { syncedAt: 700 }), listed(run({ run_id: 'c' }), 'B')]
    expect(unreachable(runs, [{ name: 'A', online: false }, { name: 'B', online: true }, { name: 'C', online: false }])).toEqual([
      { name: 'A', syncedAt: 900 },
      { name: 'C', syncedAt: null },
    ])
  })

  it('keeps what was read of the pages older than the one a machine answered, unless it said that was all it holds', () => {
    const read = [5, 4, 3, 2, 1].map((hour) => listed(run({ run_id: at(hour), label: hour === 2 ? '周末销量' : '' }), 'A'))
    const page = (hours: number[], next: string | null, filtered = false) => ({ target: 'A', ok: true as const, runs: hours.map((hour) => run({ run_id: at(hour) })), next, filtered })
    // Read again: the first page as it is now, and the pages before it as they were last seen.
    const again = mergeRuns(read, [page([5, 4], at(4))], ['A'], 5_000)
    expect(again.map((item) => [item.run_id, item.syncedAt])).toEqual([
      [at(5), 5_000],
      [at(4), 5_000],
      [at(3), 1_000],
      [at(2), 1_000],
      [at(1), 1_000],
    ])
    // The machine said there is no page before the one it answered: its whole history was on it.
    expect(mergeRuns(read, [page([5], null)], ['A'], 5_000).map((item) => item.run_id)).toEqual([at(5)])
    expect(mergeRuns(read, [page([], null)], ['A'], 5_000)).toEqual([])
    // A page asked for a search says what matched, not what else the machine holds.
    expect(mergeRuns(read, [page([2], null, true)], ['A'], 5_000).map((item) => [item.run_id, item.syncedAt])).toEqual([
      [at(5), 1_000],
      [at(4), 1_000],
      [at(3), 1_000],
      [at(2), 5_000],
      [at(1), 1_000],
    ])
    // One page more: its runs as they are now, each once.
    expect(appendPage(again.slice(0, 2), page([4, 3], at(3)), 7_000).map((item) => [item.run_id, item.syncedAt])).toEqual([
      [at(5), 5_000],
      [at(4), 7_000],
      [at(3), 7_000],
    ])
    expect(moreOf({ A: at(4) }, 'all')).toBe(true)
    expect(moreOf({ A: at(4) }, 'B')).toBe(false)
    expect(moreOf({ A: null, B: null }, 'all')).toBe(false)
    expect(moreOf({}, 'all')).toBe(false)
  })
})

// ---- how one run is read --------------------------------------------------------------------------------

describe('how a run is read by its state', () => {
  const completed = run({ run_id: 'r', state: 'completed', source: 'upstream', entry_id: 'e' })

  it('is "stopping" only until the service says how it ended', () => {
    const running = run({ run_id: 'r', state: 'running', source: 'upstream', entry_id: 'e' })
    expect(phaseOf({ run: running, upstream: null, reachable: true, stopRequested: true })).toBe('stopping')
    expect(phaseOf({ run: running, upstream: null, reachable: true, stopRequested: false })).toBe('running')
    // It finished on its own in the meantime: that is what is shown.
    expect(phaseOf({ run: completed, upstream: null, reachable: true, stopRequested: true })).toBe('done')
    expect(phaseOf({ run: run({ run_id: 'q', state: 'queued' }), upstream: null, reachable: true, stopRequested: false })).toBe('queued')
  })

  it('opens a finished original run on its results, or on its log when that is all it left', () => {
    const detail = own()
    expect(phaseOf({ run: completed, upstream: detail, reachable: true, stopRequested: false })).toBe('done')
    const records = detail.artifacts.filter((file) => RECORD_FILES.has(file.path))
    expect(records.length).toBeGreaterThan(0)
    const onlyLog = { ...detail, metrics: [], artifacts: records }
    expect(phaseOf({ run: completed, upstream: onlyLog, reachable: true, stopRequested: false })).toBe('log-only')
    const wroteAFile = { ...detail, metrics: [], artifacts: [...detail.artifacts, { path: 'results/report.json', size_bytes: 3 }] }
    expect(phaseOf({ run: completed, upstream: wroteAFile, reachable: true, stopRequested: false })).toBe('done')
  })

  it('is not failed because its machine cannot be asked', () => {
    const running = run({ run_id: 'r', state: 'running' })
    expect(phaseOf({ run: running, upstream: null, reachable: false, stopRequested: false })).toBe('offline')
    expect(phaseOf({ run: null, upstream: null, reachable: false, stopRequested: false })).toBe('offline')
    expect(phaseOf({ run: null, upstream: null, reachable: true, stopRequested: false })).toBe('loading')
    expect(phaseOf({ run: null, upstream: null, reachable: true, stopRequested: false, notFound: true })).toBe('not-found')
  })

  it('counts the self-test checks only when its log says so', () => {
    expect(selfTestCount('....\n-----\nRan 4 tests in 0.012s\n\nOK')).toBe(4)
    expect(selfTestCount('Ran 1 test in 0.001s')).toBe(1)
    expect(selfTestCount('OK')).toBeNull()
    expect(selfTestCount('')).toBeNull()
  })

  it('says what a definite error is about, and says nothing about a guess', () => {
    expect(classifyError('quota_error: apikey_quota_exhausted')).toBe('quota')
    expect(classifyError('HTTP 429 Too Many Requests')).toBe('rate-limit')
    expect(classifyError('HTTP 429: User quota exceeded')).toBe('quota')
    expect(classifyError('HTTP 401 Unauthorized')).toBe('auth')
    expect(classifyError('score 0.401 is below 0.413')).toBeNull()
    expect(classifyError('exit code 403')).toBeNull()
    expect(classifyError('ModuleNotFoundError: No module named scanpy')).toBe('module')
    expect(classifyError('FileNotFoundError: No such file or directory')).toBe('file')
    expect(classifyError('something went wrong')).toBeNull()
    expect(firstCause('Loaded data\nModel request failed · HTTP 429\nProcess exited with code 1')).toEqual({ kind: 'rate-limit', line: 'Model request failed · HTTP 429' })
    expect(firstCause('nothing definite here')).toBeNull()
  })
})

// ---- drafts ----------------------------------------------------------------------------------------------

describe('the draft of a new experiment', () => {
  it('belongs to a machine, a project and its version', () => {
    expect(draftKey('A', 'entry:x', 'v1')).not.toBe(draftKey('B', 'entry:x', 'v1'))
    expect(draftKey('A', 'entry:x', 'v1')).not.toBe(draftKey('A', 'entry:y', 'v1'))
    expect(draftKey('A', 'entry:x', 'v1')).not.toBe(draftKey('A', 'entry:x', 'v2'))
  })

  it('carries what was typed to another machine, but never a file picked on the first', () => {
    const withInputs = entry({
      inputs: [
        { id: 'prompt', label: '', help: '', type: 'text', flag: '--prompt', channel: 'argv', required: true, origin: 'user', min: null, max: null, choices: [] },
        { id: 'nodes', label: '', help: '', type: 'int', flag: '--nodes', channel: 'argv', required: false, origin: 'user', min: null, max: null, choices: [] },
        { id: 'data', label: '', help: '', type: 'file', flag: '--data', channel: 'argv', required: false, origin: 'user', min: null, max: null, choices: [] },
      ],
    })
    expect([...machineBoundInputs(withInputs)]).toEqual(['data'])
    const draft = { ...newDraft('A', 'entry:x', 'v1'), values: { prompt: '预测销量', nodes: '10', data: '/on/A/data.csv', gone: 'x' } }
    expect(carryToTarget(draft, withInputs)).toEqual({ prompt: '预测销量', nodes: '10' })
    // The project on the other machine no longer has the input: it is not carried into it.
    const upgraded = entry({ inputs: withInputs.inputs.filter((input) => input.id !== 'nodes') })
    expect(carryToTarget(draft, upgraded)).toEqual({ prompt: '预测销量' })
    expect(carryToTarget(draft, null)).toEqual({})
  })
})

// ---- the first-run guide --------------------------------------------------------------------------------

describe('the first-run guide', () => {
  const local = (patch: Partial<TargetStatus> = {}): TargetStatus => machine('本机', { kind: 'local', ...patch })
  const test = entry({ entry_id: SELF_TEST, origin: 'builtin' })
  const ready = { entries: [test], tasks: null, problem: null, needsUpgrade: false, readAt: 0 }

  it('follows what the checks found, and never shows a pending check as something missing', () => {
    expect(selfTestState({ machine: null, catalog: undefined, waitedMs: 0 })).toEqual({ kind: 'no-machine' })
    expect(selfTestState({ machine: local({ online: false }), catalog: undefined, waitedMs: 0 })).toEqual({ kind: 'connecting', slow: false })
    expect(selfTestState({ machine: local({ online: false }), catalog: undefined, waitedMs: STARTUP_WINDOW_MS })).toEqual({ kind: 'connecting', slow: true })
    expect(selfTestState({ machine: local({ online: false, detail: '找不到启动服务的程序「era」' }), catalog: undefined, waitedMs: 0 })).toEqual({
      kind: 'no-launcher',
      detail: '找不到启动服务的程序「era」',
    })
    expect(selfTestState({ machine: machine('GPU', { online: false, detail: '连不上' }), catalog: undefined, waitedMs: 0 })).toEqual({ kind: 'offline', detail: '连不上' })
    expect(selfTestState({ machine: local(), catalog: { ...ready, needsUpgrade: true }, waitedMs: 0 })).toEqual({ kind: 'upgrade' })
    const verifying = { ...local(), health: { service: 'era-runner' as const, version: '1', era_commit: '', python: '', tasks_dir: '', runs_dir: '', generator: '', max_active_runs: 0, tasks: 0, gpus: [], active_runs: 0, queued_runs: 0, hostname: '', capabilities: ['entries'], upstream: { commit: 'c', root_tree: 't', state: 'verifying' as const, problems: [] } } }
    // The entry is listed as not ready while the tree is verified: that is not a missing dependency.
    expect(selfTestState({ machine: verifying, catalog: { ...ready, entries: [{ ...test, ready: false, blockers: ['正在校验，稍后再看'] }] }, waitedMs: 0 })).toEqual({
      kind: 'source',
      state: 'verifying',
      problems: [],
    })
    expect(selfTestState({ machine: local(), catalog: undefined, waitedMs: 0 })).toEqual({ kind: 'reading', problem: null })
    expect(selfTestState({ machine: local(), catalog: { ...ready, entries: [] }, waitedMs: 0 })).toEqual({ kind: 'unlisted' })
    const missing = { ...test, ready: false, blockers: ['absl'], dependencies: [{ kind: 'python_module', label: 'absl-py', ok: false, detail: 'no module absl' }] }
    expect(selfTestState({ machine: local(), catalog: { ...ready, entries: [missing] }, waitedMs: 0 })).toEqual({ kind: 'dependency', entry: missing, missing: missing.dependencies })
    expect(selfTestState({ machine: local(), catalog: ready, waitedMs: 0 })).toEqual({ kind: 'ready', entry: test })
  })

  it('offers what this machine has once the self-test passed', () => {
    const canRun = entry({ entry_id: 'a' })
    const needsKey = entry({ entry_id: 'b', ready: false, dependencies: [{ kind: 'env', label: 'KEY', ok: false, detail: '' }] })
    const notebook = entry({ entry_id: 'n', launchable: false, manual: 'open in Jupyter' })
    expect(afterSelfTest([test, canRun])).toEqual({ kind: 'projects', ready: [canRun] })
    expect(afterSelfTest([test, needsKey])).toEqual({ kind: 'conditions', entry: needsKey, first: needsKey.dependencies[0], count: 1 })
    expect(afterSelfTest([test, notebook])).toEqual({ kind: 'manual', manual: [notebook] })
    expect(afterSelfTest(null)).toEqual({ kind: 'manual', manual: [] })
  })

  it('is shown only once history is known to be empty', () => {
    const base = { onboarding: null, historyLoaded: true, runCount: 0, anyOnline: true, hasMachine: true } as const
    expect(showGuide(base)).toBe(true)
    expect(showGuide({ ...base, onboarding: 'skipped' })).toBe(false)
    expect(showGuide({ ...base, historyLoaded: false })).toBe(false)
    expect(showGuide({ ...base, runCount: 1 })).toBe(false)
    expect(showGuide({ ...base, anyOnline: false })).toBe(false)
    expect(showGuide({ ...base, hasMachine: false })).toBe(false)
  })
})

// ---- what the panel remembers -----------------------------------------------------------------------------

describe('what the panel remembers', () => {
  it('keeps a draft per machine, project and version, and only while the panel is open', () => {
    const memory = new PanelMemory()
    memory.putDraft({ ...newDraft('A', 'entry:x', 'v1'), values: { prompt: '预测销量' } })
    expect(memory.draft('A', 'entry:x', 'v1')?.values).toEqual({ prompt: '预测销量' })
    expect(memory.draft('B', 'entry:x', 'v1')).toBeNull()
    expect(memory.draft('A', 'entry:x', 'v2')).toBeNull()
    // Nothing of a draft is written to the store that outlives the panel.
    expect(globalThis.localStorage.getItem('dsh-era:last-run')).toBeNull()
    memory.dropDraft('A', 'entry:x', 'v1')
    expect(memory.draft('A', 'entry:x', 'v1')).toBeNull()
  })

  it('remembers where the user was, and what the tabs were called before', () => {
    globalThis.localStorage.setItem('dsh-era:tab', 'tasks')
    expect(preference.tab()).toBe('projects')
    globalThis.localStorage.setItem('dsh-era:tab', 'model')
    expect(preference.tab()).toBe('settings')
    globalThis.localStorage.setItem('dsh-era:tab', 'nonsense')
    expect(preference.tab()).toBe('experiments')
    const memory = new PanelMemory()
    memory.openTab('servers')
    expect(preference.tab()).toBe('servers')
    expect(memory.get().tab).toBe('servers')
  })

  it('keeps the new-experiment page open across other pages, and closes it on request', () => {
    const memory = new PanelMemory()
    memory.openCompose({ target: 'GPU', project: 'entry:x' })
    memory.openTab('servers')
    expect(memory.get().compose).toEqual({ target: 'GPU', project: 'entry:x' })
    memory.patchCompose({ target: 'GPU-2' })
    memory.openTab('experiments')
    expect(memory.get().compose).toEqual({ target: 'GPU-2', project: 'entry:x' })
    memory.closeCompose()
    expect(memory.get().compose).toBeNull()
  })

  it('goes back to the draft with the machine that was just added', () => {
    const memory = new PanelMemory()
    memory.openCompose({ project: 'entry:x' })
    memory.addMachine('ssh')
    expect(memory.get()).toMatchObject({ tab: 'servers', serverIntent: 'ssh', useAfterSave: true })
    expect(memory.takeServerIntent()).toBe('ssh')
    expect(memory.takeServerIntent()).toBeNull()
    memory.machineSaved('GPU')
    expect(memory.get()).toMatchObject({ tab: 'experiments', compose: { target: 'GPU', project: 'entry:x' }, serverIntent: null, useAfterSave: false })
  })

  it('brings back a deploy a restart of the host cut short, until the user closes it, and never one that went well', () => {
    const job = (jobId: string, patch: Partial<DeployJobInfo> = {}): DeployJobInfo => ({ jobId, target: 'gpu', startedAt: 1, done: true, ok: null, hadService: true, interrupted: false, ...patch })
    const machines = [{ name: 'gpu' }, { name: 'lab' }]
    const memory = new PanelMemory()
    // The host's record, newest first: a deploy that went well is not news the next time; one that failed, or was cut short, is.
    memory.adoptDeploys(
      [job('gone', { target: 'removed', interrupted: true }), job('cut', { interrupted: true }), job('old', { ok: false }), job('fine', { target: 'lab', ok: true })],
      machines,
    )
    // One per machine, the newest the host lists; a machine that is gone takes nothing home.
    expect(memory.get().deploys.gpu).toMatchObject({ jobId: 'cut', name: 'gpu', done: true, ok: null, interrupted: true, hadService: true, verdict: null, fromRecord: true, checks: 0, lines: [] })
    expect(Object.keys(memory.get().deploys)).toEqual(['gpu'])

    // The server is asked again only when the user asks for it.
    memory.setDeployVerdict('gpu', { kind: 'absent' })
    expect(memory.get().deploys.gpu?.verdict).toEqual({ kind: 'absent' })
    memory.recheckDeploy('gpu')
    expect(memory.get().deploys.gpu).toMatchObject({ verdict: null, checks: 1 })
    memory.recheckDeploy('nowhere')

    // The record is looked at once for a machine: a later look does not bring back what it said before.
    memory.adoptDeploys([job('cut', { interrupted: true }), job('later-failed', { ok: false })], machines)
    expect(Object.keys(memory.get().deploys)).toEqual(['gpu'])

    // A deploy the panel follows itself is left alone by the record.
    memory.setDeploy('lab', { name: 'lab', jobId: 'live', lines: [], done: false, ok: null, startedAt: 5, hadService: false, interrupted: false, verdict: null, fromRecord: false, checks: 0 })
    memory.setDeploy('lab', null)
    memory.adoptDeploys([job('old', { target: 'lab', ok: false, interrupted: true })], machines)
    expect(memory.get().deploys.lab).toBeUndefined()

    // Closed is closed: the host may go on remembering it, the panel does not bring it back — nor an older one.
    memory.setDeploy('gpu', null)
    memory.adoptDeploys([job('cut', { interrupted: true }), job('old', { ok: false })], machines)
    expect(memory.get().deploys.gpu).toBeUndefined()
  })

  it('remembers that the guide was skipped or done', () => {
    const memory = new PanelMemory()
    expect(memory.get().onboarding).toBeNull()
    memory.finishOnboarding(false)
    expect(memory.get().onboarding).toBe('skipped')
    expect(new PanelMemory().get().onboarding).toBe('skipped')
  })
})

// ---- the store: what is asked of the service on the user's behalf --------------------------------------------

describe('the runs the panel knows', () => {
  it('reads every machine and opens what is still going', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [run({ run_id: 'done-a' }), run({ run_id: 'going-a', state: 'running', created_at: '2026-12-13T09:00:00+00:00' })])
    world.runs.set('B', [run({ run_id: 'queued-b', state: 'queued', created_at: '2026-12-13T11:00:00+00:00' })])
    const store = new RunStore(api)
    store.setTargets([machine('A'), machine('B')])
    await store.refreshAll()
    expect(store.get()).toMatchObject({ historyLoaded: true, historyLoading: false, selected: { target: 'B', runId: 'queued-b' } })
    expect(store.get().runs.map((item) => `${item.target}/${item.run_id}`)).toEqual(['B/queued-b', 'A/done-a', 'A/going-a'])
  })

  it('never mixes up the same run id on two machines', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [run({ run_id: 'same', label: 'A 的', state: 'running' })])
    world.runs.set('B', [run({ run_id: 'same', label: 'B 的', state: 'failed' })])
    const store = new RunStore(api)
    store.setTargets([machine('A'), machine('B')])
    await store.refreshAll()
    store.select('B', 'same')
    await flush()
    expect(api.getRun).toHaveBeenLastCalledWith('same', 'B')
    expect(store.get().detail).toMatchObject({ target: 'B', runId: 'same', run: { label: 'B 的', state: 'failed' } })
    // Both are in the list, each still called what it was called on its own machine.
    for (const [name, title] of [
      ['A', 'A 的'],
      ['B', 'B 的'],
    ] as const) {
      const listed = store.get().runs.find((item) => item.target === name)
      expect(store.namesOf(listed!).title, name).toBe(title)
    }
  })

  it('restores the run looked at last time, and later data does not steal the choice', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [run({ run_id: 'chosen' }), run({ run_id: 'other', state: 'running', created_at: '2026-12-13T09:00:00+00:00' })])
    preference.saveLastRun(runKey('A', 'chosen'))
    const store = new RunStore(api)
    store.setTargets([machine('A'), machine('B')])
    await store.refreshAll()
    expect(store.get().selected).toEqual({ target: 'A', runId: 'chosen' })
    world.runs.set('B', [run({ run_id: 'newer', state: 'running', created_at: '2026-12-13T12:00:00+00:00' })])
    await store.refreshAll()
    expect(store.get().selected).toEqual({ target: 'A', runId: 'chosen' })
    // Only a run the user looked at is remembered, never one chosen for them.
    preference.saveLastRun('')
    const fresh = new RunStore(api)
    fresh.setTargets([machine('A'), machine('B')])
    await fresh.refreshAll()
    expect(preference.lastRun()).toBe('')
  })

  it('reads a long history a page at a time, and leaves a search to the machine that pages', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [5, 4, 3, 2, 1].map((hour) => run({ run_id: at(hour), label: hour === 2 ? '周末销量' : '' })))
    const store = new RunStore(api, { searchPauseMs: 0 })
    store.setTargets([paging('A')])
    await store.refreshAll()
    // The first page only: the newest two runs, and where the page before begins.
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4)])
    expect(store.get().more).toEqual({ A: at(4) })

    await store.loadMore()
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4), at(3), at(2)])
    await store.loadMore()
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4), at(3), at(2), at(1)])
    expect(store.get().more).toEqual({ A: null })
    expect(store.get().loadingMore).toBe(false)
    await store.loadMore()
    expect(api.pageRuns).toHaveBeenCalledTimes(3) // nothing is left to ask for

    // Reading the list again does not fold the pages that were read back up.
    await store.refreshAll()
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4), at(3), at(2), at(1)])
    expect(store.get().more).toEqual({ A: null })

    // A search and a status are the machine's own to answer: it is asked with them, and what was read without them stays.
    store.setFilter({ status: 'all', target: 'all', query: ' 周末 ' })
    await flush()
    expect(api.pageRuns).toHaveBeenLastCalledWith({ query: '周末' }, 'A')
    store.setFilter({ status: 'failed', target: 'all', query: '' })
    await flush()
    expect(api.pageRuns).toHaveBeenLastCalledWith({ state: 'failed' }, 'A')
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4), at(3), at(2), at(1)])
    // The search over, the reading without it is where it was: nothing read before is asked for twice.
    store.setFilter({ status: 'all', target: 'all', query: '' })
    await flush()
    expect(store.get().more).toEqual({ A: null })
    // Seven pages in all: the first, two more, the list read again, and three times for the filter.
    expect(api.pageRuns).toHaveBeenCalledTimes(7)
  })

  it('offers the pages again when a history that was read to its end grows past what was read', async () => {
    // One run, read to its end. Then runs appear that it had never seen: there is a page to ask for.
    const { api, world } = fakeApi()
    world.runs.set('A', [5].map((hour) => run({ run_id: at(hour) })))
    const store = new RunStore(api)
    store.setTargets([paging('A')])
    await store.refreshAll()
    expect(store.get().more).toEqual({ A: null })
    world.runs.set('A', [5, 4, 3, 2, 1].map((hour) => run({ run_id: at(hour) })))
    await store.refreshAll()
    expect(store.get().more).toEqual({ A: at(4) })
    await store.loadMore()
    await store.loadMore()
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4), at(3), at(2), at(1)])
    expect(store.get().more).toEqual({ A: null })
  })

  it('does not offer a page that was read already, and never loses one behind runs that are newer', async () => {
    const { api, world } = fakeApi()
    const history = (hours: number[]): void => void world.runs.set('A', hours.map((hour) => run({ run_id: at(hour) })))
    history([3, 2, 1])
    const store = new RunStore(api)
    store.setTargets([paging('A')])
    await store.refreshAll()
    await store.loadMore()
    await store.loadMore()
    expect(store.get().more).toEqual({ A: null })
    // Two runs newer than everything known: the newest run known is no longer on the first page,
    // so the reading starts again from the page before it — what was read is not added twice.
    history([5, 4, 3, 2, 1])
    await store.refreshAll()
    expect(store.get().more).toEqual({ A: at(4) })
    await store.loadMore()
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(5), at(4), at(3), at(2), at(1)])
    // A newer run that leaves the newest known one on the first page changes nothing.
    await store.loadMore()
    history([6, 5, 4, 3, 2, 1])
    await store.refreshAll()
    expect(store.get().runs.map((item) => item.run_id)).toEqual([at(6), at(5), at(4), at(3), at(2), at(1)])
    expect(store.get().more).toEqual({ A: null })
  })

  it('asks the machines once the user stops typing, not for every letter', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [5, 4, 3].map((hour) => run({ run_id: at(hour) })))
    vi.useFakeTimers()
    try {
      const store = new RunStore(api, { searchPauseMs: 250 })
      store.setTargets([paging('A')])
      await store.refreshAll()
      store.setFilter({ status: 'all', target: 'all', query: '周' })
      store.setFilter({ status: 'all', target: 'all', query: '周末' })
      await vi.advanceTimersByTimeAsync(100)
      expect(api.pageRuns).toHaveBeenCalledTimes(1) // the first page, and nothing for the letters so far
      await vi.advanceTimersByTimeAsync(200)
      expect(api.pageRuns).toHaveBeenCalledTimes(2)
      expect(api.pageRuns).toHaveBeenLastCalledWith({ query: '周末' }, 'A')
    } finally {
      vi.useRealTimers()
    }
  })

  it('opens the run looked at last time even when it is older than the first page of its machine', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [5, 4, 3, 2, 1].map((hour) => run({ run_id: at(hour) })))
    preference.saveLastRun(runKey('A', at(1)))
    const store = new RunStore(api)
    store.setTargets([paging('A')])
    await store.refreshAll()
    await flush()
    // Not among the runs that were read: asked for by its id all the same.
    expect(store.get().selected).toEqual({ target: 'A', runId: at(1) })
    expect(store.get().detail?.run?.run_id).toBe(at(1))
    await store.loadMore()
    await store.loadMore()
    expect(store.get().runs.some((item) => item.target === 'A' && item.run_id === at(1))).toBe(true)
  })

  it('keeps what was last seen of a machine that cannot be asked, and does not call its run failed', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [run({ run_id: 'r', state: 'running' })])
    const store = new RunStore(api, { now: () => 2_000 })
    store.setTargets([machine('A')])
    await store.refreshAll()
    store.select('A', 'r')
    await flush()
    expect(store.get().detail?.run?.state).toBe('running')
    world.offline.add('A')
    store.setTargets([machine('A', { online: false, detail: '连不上' })])
    await store.refreshAll()
    expect(store.get().runs).toMatchObject([{ target: 'A', run_id: 'r', stale: true, syncedAt: 2_000 }])
    await store.tick()
    // The state is what was last confirmed; the run is not "failed" because the network is.
    expect(store.get().detail).toMatchObject({ lost: true, run: { state: 'running' } })
    expect(phaseOf({ run: store.get().detail!.run, upstream: null, reachable: false, stopRequested: false })).toBe('offline')
  })

  it('sends one request id per click, and asks again under the same id when the answer is lost', async () => {
    const { api, world } = fakeApi()
    let answers = 0
    world.start = async () => {
      answers += 1
      if (answers <= 2) throw timeout()
      return run({ run_id: 'started', state: 'queued', source: 'upstream', entry_id: 'my-search' })
    }
    const created: string[] = []
    const store = new RunStore(api, { start: { attempts: 3, pauseMs: 0 }, onCreated: (item) => created.push(item.run_id) })
    store.setTargets([machine('A')])
    const asks = entry({
      inputs: [{ id: 'prompt', label: '', help: '', type: 'text', flag: '--prompt', channel: 'argv', required: true, origin: 'user', min: null, max: null, choices: [] }],
    })
    const summary = await store.startEntry(asks, { prompt: '预测' }, { target: 'A' })
    expect(summary?.run_id).toBe('started')
    expect(world.started).toHaveLength(3)
    expect(new Set(world.started.map((sent) => sent.body.request_id)).size).toBe(1)
    expect(world.started[0]?.body.inputs).toEqual({ prompt: '预测' })
    expect(world.started[0]?.target).toBe('A')
    expect(store.get()).toMatchObject({ submitting: null, selected: { target: 'A', runId: 'started' } })
    expect(created).toEqual(['started'])
  })

  it('does not know whether a start happened when no answer comes, and asking about it is the same request', async () => {
    const { api, world } = fakeApi()
    let lose = true
    world.start = async () => {
      if (lose) throw timeout()
      return run({ run_id: 'maybe', state: 'queued', source: 'upstream', entry_id: 'my-search' })
    }
    const store = new RunStore(api, { start: { attempts: 2, pauseMs: 0 } })
    store.setTargets([machine('A')])
    expect(await store.startEntry(entry(), {}, { target: 'A' })).toBeNull()
    const pending = store.get().submitting
    expect(pending).toMatchObject({ kind: 'entry', unconfirmed: true, attempts: 2, target: 'A', entryTitle: '我的搜索' })
    expect(store.get().selected).toBeNull()
    lose = false
    expect(await store.confirmSubmit()).toMatchObject({ run_id: 'maybe' })
    expect(new Set(world.started.map((sent) => sent.body.request_id)).size).toBe(1)
    expect(pending?.requestId).toBe(world.started.at(-1)?.body.request_id)
    expect(store.get().submitting).toBeNull()
  })

  it('reports a start the service refused, and does not leave the page waiting', async () => {
    const { api, world } = fakeApi()
    const reported: unknown[] = []
    world.start = async () => {
      throw new EraApiError('entry-not-ready', 'this entry cannot start here', 409)
    }
    const store = new RunStore(api, { start: { attempts: 3, pauseMs: 0 }, report: (error) => reported.push(error) })
    store.setTargets([machine('A')])
    expect(await store.startEntry(entry(), {}, { target: 'A' })).toBeNull()
    expect(store.get().submitting).toBeNull()
    expect(reported).toHaveLength(1)
  })

  it('runs the self-test by its entry id on the machine asked for', async () => {
    const { api, world } = fakeApi()
    world.entries.set('本机', [entry({ entry_id: SELF_TEST, origin: 'builtin' })])
    const store = new RunStore(api, { start: { attempts: 1, pauseMs: 0 } })
    store.setTargets([machine('本机')])
    await store.refreshAll()
    expect(await store.startSelfTest('本机')).toMatchObject({ run_id: 'new-1' })
    expect(world.started[0]).toMatchObject({ entryId: SELF_TEST, target: '本机', body: { inputs: {} } })
    // Nothing is sent for a machine whose projects were not read.
    expect(await store.startSelfTest('elsewhere')).toBeNull()
    expect(world.started).toHaveLength(1)
  })

  it('shows a stop as stopping until the service says how the run ended', async () => {
    const { api, world } = fakeApi()
    world.runs.set('A', [run({ run_id: 'r', state: 'running' })])
    const store = new RunStore(api)
    store.setTargets([machine('A')])
    await store.refreshAll()
    await store.stop('A', 'r')
    expect(store.isStopRequested('A', 'r')).toBe(true)
    expect(store.get().detail?.run?.state).toBe('running')
    // It finished on its own before the stop took: the record says completed, and it stays.
    world.runs.set('A', [run({ run_id: 'r', state: 'completed' })])
    await store.tick()
    expect(store.isStopRequested('A', 'r')).toBe(false)
    expect(store.get().detail?.run?.state).toBe('completed')
  })

  it('tells a service that predates original entries apart before anything is sent to it', async () => {
    const { api, world } = fakeApi()
    world.entries.set('old', new EraApiError('service-unavailable', '请先升级', 409))
    const store = new RunStore(api)
    store.setTargets([machine('old')])
    await store.refreshAll()
    expect(store.catalogOf('old')).toMatchObject({ entries: null, needsUpgrade: true, problem: '请先升级' })
    expect(store.get().catalog['old']?.tasks).toHaveLength(1)
    expect(await store.startSelfTest('old')).toBeNull()
    expect(world.started).toHaveLength(0)
  })
})

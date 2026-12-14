/**
 * The read-only sample result: a finished experiment that ships with the plugin, for someone who
 * has nothing finished of their own to look at. It is example data and says so. What matters is
 * that it never becomes more than that: it is not in the list of runs, it is not remembered as
 * the run looked at last, and no service is asked anything for it.
 */
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EraApiError } from '../src/client/api.ts'
import { preference } from '../src/client/preference.ts'
import { RunStore, type RunApi } from '../src/client/runstore.ts'
import { SAMPLE_DETAIL, SAMPLE_ENTRY, SAMPLE_ENTRY_ID, SAMPLE_FILES, SAMPLE_PROGRESS, SAMPLE_RUN, SAMPLE_RUN_ID, hasSampleFile, sampleFile, sampleSource } from '../src/client/sample.ts'
import { runKey } from '../src/client/selection.ts'
import { artifactGroups, isUpstream } from '../src/client/upstream.ts'
import { EntrySummary, RunSummary, UpstreamRunDetail, type RunState, type RunSummary as Run, type TargetStatus } from '../src/wire.ts'

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const bytes = (text: string): number => new TextEncoder().encode(text).length

/** Every string in the sample that names a place (a JSON pointer into a file names a place in the file, not on a machine). */
function places(value: unknown, out: string[] = [], key = ''): string[] {
  if (typeof value === 'string') {
    if (key !== 'pointer') out.push(value)
  } else if (Array.isArray(value)) for (const item of value) places(item, out)
  else if (value !== null && typeof value === 'object') for (const [name, item] of Object.entries(value)) places(item, out, name)
  return out
}

// ---- the data -----------------------------------------------------------------------------------------

describe('the sample result', () => {
  it('is a record a service could have answered: it passes the schemas every real run passes', () => {
    expect(RunSummary.parse(SAMPLE_RUN)).toEqual(SAMPLE_RUN)
    expect(UpstreamRunDetail.parse(SAMPLE_DETAIL)).toEqual(SAMPLE_DETAIL)
    expect(EntrySummary.parse(SAMPLE_ENTRY)).toEqual(SAMPLE_ENTRY)
    expect(isUpstream(SAMPLE_RUN)).toBe(true)
    expect(SAMPLE_DETAIL.state).toBe('completed')
  })

  it('reads its metric from the file it names, at the places it names', () => {
    const rounds = JSON.parse(SAMPLE_PROGRESS) as Array<{ iteration: number; best_score: number }>
    const metric = SAMPLE_DETAIL.metrics[0]
    expect(metric).toBeDefined()
    // One number per round of the example, each where the file has it.
    expect(metric?.values).toHaveLength(rounds.length)
    for (const sample of metric?.values ?? []) {
      const round = rounds[Number(sample.pointer.split('/')[1])]
      expect(round?.best_score).toBe(sample.value)
      expect(sample.path).toBe('results/futs_progress.json')
    }
    // The entry keeps the highest; the best so far only rises, so that is the last round.
    expect(metric?.value).toBe(Math.max(...(metric?.values ?? []).map((sample) => sample.value)))
    expect(metric?.value).toBe(rounds.at(-1)?.best_score)
  })

  it('shows the digest of the file its numbers were read from, and the true size of its files', () => {
    const digest = createHash('sha256').update(SAMPLE_PROGRESS, 'utf8').digest('hex')
    for (const sample of SAMPLE_DETAIL.metrics[0]?.values ?? []) expect(sample.sha256).toBe(digest)
    for (const [path, content] of Object.entries(SAMPLE_FILES)) {
      expect(SAMPLE_DETAIL.artifacts.find((artifact) => artifact.path === path)?.size_bytes).toBe(bytes(content))
    }
  })

  it('puts the file the project declares first, under the label the project gives it', () => {
    const groups = artifactGroups(SAMPLE_DETAIL, SAMPLE_ENTRY, { records: 'records', other: 'other' })
    expect(groups[0]).toEqual({ id: 'progress', label: SAMPLE_ENTRY.artifacts[0]?.label, files: [{ path: 'results/futs_progress.json', size_bytes: bytes(SAMPLE_PROGRESS) }] })
    // The rest is the technical record of how the run was made, last.
    expect(groups.at(-1)?.id).toBe('records')
  })

  it('points at no folder of anyone’s machine', () => {
    const absolute = places([SAMPLE_DETAIL, SAMPLE_ENTRY]).filter((text) => text.startsWith('/') || /^[A-Za-z]:[\\/]/.test(text))
    expect(absolute.length).toBeGreaterThan(0)
    for (const path of absolute) expect(path).toMatch(/^\/example\//)
  })

  it('lets two of its files be looked at, and no other', () => {
    expect(Object.keys(SAMPLE_FILES).sort()).toEqual(['results/futs_progress.json', 'upstream.log'])
    const progress = sampleFile('results/futs_progress.json')
    expect(progress).toEqual({ run_id: SAMPLE_RUN_ID, path: 'results/futs_progress.json', encoding: 'utf-8', content: SAMPLE_PROGRESS, size_bytes: bytes(SAMPLE_PROGRESS), truncated: false })
    // Nothing is read into the sample from elsewhere — not a record file, and not a key of every object.
    expect(sampleFile('request.json')).toBeNull()
    expect(sampleFile('constructor')).toBeNull()
    expect(hasSampleFile('toString')).toBe(false)
    expect(hasSampleFile('__proto__')).toBe(false)
  })

  it('is given to "用此配置新建" as made on no machine', () => {
    const source = sampleSource()
    expect(source.target).toBe('')
    expect(source.sample).toBe(true)
    expect(source.run.entry_id).toBe(SAMPLE_ENTRY_ID)
    expect(source.title).not.toBe('')
    expect(source.at).toBe(SAMPLE_DETAIL.created_at)
  })
})

// ---- the store ----------------------------------------------------------------------------------------

const run = (run_id: string, state: RunState = 'completed'): Run =>
  RunSummary.parse({
    run_id,
    task_id: 'task',
    label: '',
    state,
    created_at: '2026-12-13T10:00:00+00:00',
    updated_at: '2026-12-13T10:00:00+00:00',
    generator: '',
    error: null,
    baseline_value: null,
    best: null,
    current: null,
    highest: null,
  })

const machine = (name: string): TargetStatus => ({ name, kind: 'local', online: true, detail: null, health: null })

/** A service with runs on some machines; every ask is written down. */
function service(runsOf: Record<string, Run[]> = {}) {
  const asked: string[] = []
  const api: RunApi = {
    listRuns: async (target) => {
      asked.push(`listRuns ${target ?? ''}`)
      return runsOf[target ?? ''] ?? []
    },
    getRun: async (runId, target) => {
      asked.push(`getRun ${runId}`)
      const found = (runsOf[target ?? ''] ?? []).find((item) => item.run_id === runId)
      if (found === undefined) throw new EraApiError('not-found', `no run ${runId}`, 404)
      return found
    },
    events: async (runId) => {
      asked.push(`events ${runId}`)
      return { run_id: runId, events: [], last_seq: 0, next_seq: null }
    },
    upstreamRun: async (runId) => {
      asked.push(`upstreamRun ${runId}`)
      throw new EraApiError('not-found', 'not an original run', 404)
    },
    listEntries: async () => [],
    listTasks: async () => [],
    candidate: async () => {
      throw new Error('no candidate')
    },
    createRun: async () => {
      throw new Error('not here')
    },
    startEntry: async () => {
      throw new Error('not here')
    },
    stopRun: async () => {
      throw new Error('not here')
    },
  }
  return { api, asked }
}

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

describe('looking at the sample result', () => {
  it('shows it whole, in no list, remembered as no run, and asks nothing for it', async () => {
    const { api, asked } = service({ 本机: [run('r1')] })
    const store = new RunStore(api)
    store.setTargets([machine('本机')])
    await store.refreshAll()
    await flush()
    asked.length = 0

    store.openSample()
    await flush()
    const shown = store.get()
    expect(shown.detail?.sample).toBe(true)
    expect(shown.detail?.upstream).toEqual(SAMPLE_DETAIL)
    expect(shown.detail?.run).toEqual(SAMPLE_RUN)
    expect(shown.detail?.lost).toBe(false)
    // The runs are what the machines have: the sample is not added to them.
    expect(shown.runs.map((item) => item.run_id)).toEqual(['r1'])
    expect(preference.lastRun()).not.toBe(runKey('', SAMPLE_RUN_ID))
    expect(asked).toEqual([])

    // Nor on a poll, nor when the list is read again: new data never replaces it.
    await store.tick()
    expect(asked).toEqual([])
    await store.refreshAll()
    expect(store.get().selected).toEqual({ target: '', runId: SAMPLE_RUN_ID })
    expect(asked.filter((call) => call.includes(SAMPLE_RUN_ID))).toEqual([])
  })

  it('stays open while the machines change, and comes back whole after a reconnect', async () => {
    const { api, asked } = service({ 本机: [run('r1')] })
    const store = new RunStore(api)
    store.setTargets([machine('本机')])
    await store.refreshAll()
    store.openSample()
    // A machine that disappears closes a run of that machine; the sample is on none.
    store.setTargets([machine('GPU')])
    expect(store.get().detail?.sample).toBe(true)
    expect(store.get().detail?.upstream).toEqual(SAMPLE_DETAIL)
    asked.length = 0
    await store.resync()
    expect(store.get().detail?.sample).toBe(true)
    expect(store.get().detail?.upstream).toEqual(SAMPLE_DETAIL)
    expect(asked.filter((call) => call.includes(SAMPLE_RUN_ID))).toEqual([])
  })

  it('is left for a run that is looked at, which is then the run remembered', async () => {
    const { api } = service({ 本机: [run('r1')] })
    const store = new RunStore(api)
    store.setTargets([machine('本机')])
    store.openSample()
    await flush()
    expect(preference.lastRun()).toBeNull()

    store.select('本机', 'r1')
    await flush()
    expect(store.get().detail?.sample).toBe(false)
    expect(store.get().detail?.run?.run_id).toBe('r1')
    expect(preference.lastRun()).toBe(runKey('本机', 'r1'))

    // Looking at the sample again does not change what is remembered.
    store.openSample()
    await flush()
    expect(preference.lastRun()).toBe(runKey('本机', 'r1'))
  })
})

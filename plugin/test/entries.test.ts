/**
 * Original entries on the TypeScript side, against the same two files the Python side is tested
 * with (`python/tests/test_contract.py`):
 *
 *   - `docs/contracts/entry-launch.samples.json`: every start request gets the verdict it must;
 *   - `docs/contracts/entry-responses.json`: what the service answered there parses here.
 *
 * And the host route, which is where an old service is told apart: an original-entry request
 * never becomes a plugin run, and never carries the plugin's task sync or worker environment.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { EraClient } from '../src/era-client.ts'
import { UPGRADE_NOTICE, announcesEntries, bodyLimitOf } from '../src/routes.ts'
import {
  EntrySummary,
  EraParamSchemas,
  ErrorResponse,
  FileContent,
  HealthResponse,
  RunSummary,
  StopRunResponse,
  UpstreamRunDetail,
  type RunSummary as Run,
  type StartEntryRequest,
} from '../src/wire.ts'
import { JSON_HEADERS, call, fakeHost, start, stop, target } from './route-harness.ts'

interface RequestCase {
  id: string
  name: string
  request: unknown
  expect: 'accept' | 'reject'
  field?: string
  utf8_sha256?: Record<string, string>
}

interface Responses {
  description: string
  responses: Record<string, { status: number; body: unknown }>
}

const requests = JSON.parse(readFileSync(new URL('../../docs/contracts/entry-launch.samples.json', import.meta.url), 'utf8')) as {
  cases: RequestCase[]
}
const responses = JSON.parse(readFileSync(new URL('../../docs/contracts/entry-responses.json', import.meta.url), 'utf8')) as Responses

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

describe('the start-entry request contract', () => {
  for (const sample of requests.cases) {
    it(`gives sample ${sample.id} its verdict: ${sample.name}`, () => {
      const parsed = EraParamSchemas['entries.start'].safeParse({ entryId: 'some-entry', body: sample.request })
      if (sample.expect === 'reject') {
        expect(parsed.success).toBe(false)
        if (!parsed.success && sample.field) expect(JSON.stringify(parsed.error.issues)).toContain(sample.field)
        return
      }
      expect(parsed.success).toBe(true)
      if (!parsed.success) return
      const inputs = parsed.data.body.inputs ?? {}
      for (const [key, digest] of Object.entries(sample.utf8_sha256 ?? {})) {
        // Nothing is trimmed, rewritten or re-encoded on the way in.
        expect(typeof inputs[key]).toBe('string')
        expect(sha256(String(inputs[key]))).toBe(digest)
      }
      // The body that leaves for the service is the body that was submitted.
      expect(parsed.data.body).toEqual(sample.request)
    })
  }

  it('names the entry and the machine, and nothing else', () => {
    expect(EraParamSchemas['entries.start'].safeParse({ entryId: 'futs', body: {}, target: 'gpu-box' }).success).toBe(true)
    expect(EraParamSchemas['entries.start'].safeParse({ entryId: 'Futs', body: {} }).success).toBe(false)
    // A second key of the plugin's own (a task, a worker environment) has no place in the request.
    expect(EraParamSchemas['entries.start'].safeParse({ entryId: 'futs', body: {}, task_id: 'tiny' }).success).toBe(false)
  })
})

describe('the response contract', () => {
  const schemas: Record<string, z.ZodType> = {
    health: HealthResponse,
    entries: z.array(EntrySummary),
    'start.queued': RunSummary,
    'start.repeated': RunSummary,
    'start.not-ready': ErrorResponse,
    'start.manual': ErrorResponse,
    'start.unknown': ErrorResponse,
    'start.undeclared': ErrorResponse,
    'stop.queued': StopRunResponse,
    'runs.list': z.array(RunSummary),
    'runs.upstream': UpstreamRunDetail,
    'runs.upstream.official': UpstreamRunDetail,
    'files.get': FileContent,
    'run.legacy': RunSummary,
  }

  it('parses every answer the Python side captured', () => {
    expect(Object.keys(responses.responses).sort()).toEqual(Object.keys(schemas).sort())
    for (const [name, schema] of Object.entries(schemas)) {
      const parsed = schema.safeParse(responses.responses[name]?.body)
      expect(parsed.success, `${name}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`).toBe(true)
    }
  })

  it('keeps the capabilities the client decides by', () => {
    const health = HealthResponse.parse(responses.responses['health']?.body)
    expect(announcesEntries(health)).toBe(true)
    expect(announcesEntries({ service: 'era-runner', version: '0.1.0' })).toBe(false) // an older service
    expect(announcesEntries(null)).toBe(false)
  })

  it('shows a fixed-prompt entry as using its own task, and a text entry as taking text', () => {
    const entries = z.array(EntrySummary).parse(responses.responses['entries']?.body)
    const byId = new Map(entries.map((entry) => [entry.entry_id, entry]))
    expect(byId.get('contract-ready')?.prompt).toMatchObject({ channel: 'builtin', note: '此入口使用内置任务。' })
    // Only what the user may fill in is listed; a value the service fills in itself is not.
    expect(byId.get('contract-ready')?.inputs.map((input) => input.id)).not.toContain('out')
    expect(byId.get('contract-blocked')?.ready).toBe(false)
    expect(byId.get('contract-blocked')?.credential).toMatchObject({ name: 'ERA_CONTRACT_SAMPLE_KEY', present: false })
    expect(byId.get('contract-manual')?.launchable).toBe(false)
  })

  it('reads rounds and candidates as not reported, for an original entry', () => {
    const queued = RunSummary.parse(responses.responses['start.queued']?.body)
    expect(queued.source).toBe('upstream')
    expect(queued.iterations).toBeNull()
    expect(queued.candidates).toBeNull()
    // An old record without `source` is a plugin run, with rounds it does know.
    const legacy = RunSummary.parse(responses.responses['run.legacy']?.body)
    expect(legacy.source).toBeUndefined()
    expect(legacy.iterations).toEqual({ completed: 1, total: 1 })
  })

  it('brings every number back to the file it was read from', () => {
    const detail = UpstreamRunDetail.parse(responses.responses['runs.upstream']?.body)
    const metric = detail.metrics.find((item) => item.id === 'best_training_score')
    expect(metric?.value).toBe(0.8)
    expect(metric?.values.map((sample) => sample.pointer)).toEqual([
      '/replicas/0/best_training_score',
      '/replicas/1/best_training_score',
      '/replicas/2/best_training_score',
    ])
    expect(new Set(metric?.values.map((sample) => sample.sha256)).size).toBe(1)
    expect(detail.source_check).toBeNull()
    const official = UpstreamRunDetail.parse(responses.responses['runs.upstream.official']?.body)
    expect(official.source_check).toMatchObject({ ok: true, problems: 0 })
    expect(official.inputs).toEqual([])
    expect(responses.responses['files.get']?.body).toMatchObject({ path: 'upstream.json', encoding: 'utf-8' })
  })
})

// ---- the host route ------------------------------------------------------------------------------

interface Call {
  method: string
  path: string
  body: unknown
}

/** A real client over a service that only records what it is asked. */
function recordingService(answer: (method: string, path: string) => { status: number; body: unknown }) {
  const calls: Call[] = []
  const client = new EraClient({
    baseUrl: 'http://era.test',
    fetchImpl: async (input, init) => {
      const url = new URL(String(input))
      const method = init?.method ?? 'GET'
      const path = url.pathname + url.search
      calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
      const reply = answer(method, path)
      return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } })
    },
  })
  return { client, calls }
}

/** A service that predates original entries: no `capabilities` in its health report. */
const OLD_HEALTH: { service: string; version: string } = { service: 'era-runner', version: '0.1.0' }
/** The full report of a service that knows entries (the captured sample). */
const NEW_HEALTH = HealthResponse.parse(responses.responses['health']?.body)
const START_BODY = { inputs: { prompt: '第一行\nsecond `x` "y"', nodes: 10 }, label: '对照运行', request_id: 'a1b2c3d4-run-0001' }

function serviceThat(capable: boolean, startAnswer: { status: number; body: unknown } = { status: 202, body: { run_id: 'r-1' } }) {
  return recordingService((method, path) => {
    if (method === 'GET' && path === '/era/api/health') return { status: 200, body: capable ? NEW_HEALTH : OLD_HEALTH }
    if (method === 'POST' && path === '/era/api/entries/futs/start') return startAnswer
    if (method === 'GET' && path === '/era/api/entries') return { status: 200, body: [{ entry_id: 'futs' }] }
    if (method === 'GET' && path === '/era/api/runs/r-1/upstream') return { status: 200, body: { run_id: 'r-1' } }
    return { status: 200, body: {} }
  })
}

async function post(port: number, method: string, params: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const answer = await call(port, `/era/api/${method}`, { headers: JSON_HEADERS, body: JSON.stringify({ params }) })
  return { status: answer.status, body: JSON.parse(answer.body) as Record<string, unknown> }
}

describe('original entries through the host route', () => {
  it('tells an older service apart and sends it nothing but the question', async () => {
    const service = recordingService(() => ({ status: 200, body: OLD_HEALTH }))
    const host = fakeHost(service.client)
    const local = await start(host)
    try {
      const listed = await post(local.port, 'entries.list', {})
      expect(listed.status).toBe(409)
      expect(listed.body).toEqual({ ok: false, error: { code: 'service-unavailable', message: UPGRADE_NOTICE } })
      const started = await post(local.port, 'entries.start', { entryId: 'futs', body: START_BODY })
      expect(started.status).toBe(409)
      expect(started.body.error).toEqual({ code: 'service-unavailable', message: UPGRADE_NOTICE })
      // It was asked what it can do; it was never asked for a run of any kind.
      expect(service.calls.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /era/api/health', 'GET /era/api/health'])
      expect(host.calls.filter((entry) => entry.startsWith('sync'))).toEqual([])
    } finally {
      await stop(local)
    }
  })

  it('starts an entry with the submitted body alone: no task sync, no worker environment', async () => {
    let environments = 0
    const service = serviceThat(true)
    const host = fakeHost(service.client, {
      entry: () => target(service.client, { health: NEW_HEALTH }),
      runEnv: () => {
        environments += 1
        return { ERA_GENERATOR: 'scripted', ERA_LLM_API_KEY: 'never-sent' }
      },
    })
    const local = await start(host)
    try {
      const started = await post(local.port, 'entries.start', { entryId: 'futs', body: START_BODY, target: 'local' })
      expect(started.status).toBe(200)
      expect(started.body).toEqual({ ok: true, value: { run_id: 'r-1' } })
      // A health report that already says "entries" is trusted: nothing else was asked first.
      expect(service.calls.map((call) => `${call.method} ${call.path}`)).toEqual(['POST /era/api/entries/futs/start'])
      // Byte for byte the submitted body: no environment, no generator, no default anything.
      expect(service.calls[0]?.body).toEqual(START_BODY)
      expect(host.calls).toEqual([])
      expect(environments).toBe(0)
    } finally {
      await stop(local)
    }
  })

  it('asks a service it has not heard from whether it knows entries, then starts', async () => {
    const service = serviceThat(true)
    const local = await start(fakeHost(service.client))
    try {
      const listed = await post(local.port, 'entries.list', {})
      expect(listed.body).toEqual({ ok: true, value: [{ entry_id: 'futs' }] })
      expect(service.calls.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /era/api/health', 'GET /era/api/entries'])
      const detail = await post(local.port, 'runs.upstream', { runId: 'r-1' })
      expect(detail.body).toEqual({ ok: true, value: { run_id: 'r-1' } })
    } finally {
      await stop(local)
    }
  })

  it('passes the service refusal on with its own code, and starts nothing else', async () => {
    const service = serviceThat(true, {
      status: 409,
      body: { code: 'entry-not-ready', message: "entry 'futs' cannot start here: the credential is missing: KEY" },
    })
    const local = await start(fakeHost(service.client))
    try {
      const started = await post(local.port, 'entries.start', { entryId: 'futs', body: { inputs: {} } })
      expect(started.status).toBe(409)
      expect(started.body).toEqual({
        ok: false,
        error: { code: 'entry-not-ready', message: "entry 'futs' cannot start here: the credential is missing: KEY" },
      })
      expect(service.calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual(['/era/api/entries/futs/start'])
    } finally {
      await stop(local)
    }
  })

  it('refuses what the entry does not take before the service is involved', async () => {
    const service = serviceThat(true)
    const local = await start(fakeHost(service.client))
    try {
      const model = await post(local.port, 'entries.start', { entryId: 'futs', body: { inputs: {}, model: 'gpt-4' } })
      expect(model.status).toBe(400)
      expect(JSON.stringify(model.body)).toContain('model')
      expect(service.calls).toEqual([])
    } finally {
      await stop(local)
    }
  })

  it('carries a text input of a full mebibyte, and refuses a body over the limit', async () => {
    const limit = bodyLimitOf('entries.start')
    expect(limit).toBeGreaterThan(1_048_576)
    const big = '字'.repeat(349_000) // 1 047 000 UTF-8 bytes: just under the text limit
    const service = serviceThat(true)
    const local = await start(fakeHost(service.client))
    try {
      const text = await post(local.port, 'entries.start', { entryId: 'futs', body: { inputs: { prompt: big } } })
      expect(text.status).toBe(200)
      const sent = service.calls.find((call) => call.path.endsWith('/start'))
      expect(((sent?.body as { inputs: { prompt: string } }).inputs.prompt)).toBe(big)
      const tooMuch = { inputs: { a: 'x'.repeat(2_200_000), b: 'y'.repeat(2_200_000) } } // 4.4 MB, over the route's limit
      const refused = await post(local.port, 'entries.start', { entryId: 'futs', body: tooMuch })
      expect(refused.status).toBe(413)
    } finally {
      await stop(local)
    }
  })

  it('names a target that is unknown or offline before asking it anything', async () => {
    const service = serviceThat(true)
    const local = await start(fakeHost(service.client, { entry: () => target(service.client, { online: false, detail: '连不上' }) }))
    try {
      const answer = await post(local.port, 'entries.start', { entryId: 'futs', body: { inputs: {} } })
      expect(answer.status).toBe(503)
      expect(service.calls).toEqual([])
    } finally {
      await stop(local)
    }
  })
})

describe('RunSummary consumers', () => {
  it('treat a run without rounds as not reporting them', async () => {
    const { fmtRounds } = await import('../src/client/format.ts')
    const run = RunSummary.parse(responses.responses['start.queued']?.body)
    const legacy = RunSummary.parse(responses.responses['run.legacy']?.body)
    expect(fmtRounds(run satisfies Run, '未提供')).toBe('未提供')
    expect(fmtRounds(legacy satisfies Run, '未提供')).toBe('1/1')
  })
})

// ---- the start form (plugin/src/client/entryform.ts) ---------------------------------------------

const listed = z.array(EntrySummary).parse(responses.responses['entries']?.body)

/** The ready sample entry, with the inputs of a real entry: numbers, a switch, a choice, text and a file. */
function echoEntry(): EntrySummary {
  const base = listed.find((entry) => entry.entry_id === 'contract-ready')
  if (!base) throw new Error('the contract has no ready entry')
  const input = (fields: Partial<EntrySummary['inputs'][number]> & { id: string }): EntrySummary['inputs'][number] => ({
    label: '',
    help: '',
    type: 'text',
    flag: '',
    channel: 'argv',
    required: false,
    min: null,
    max: null,
    choices: [],
    origin: 'user',
    ...fields,
  })
  return {
    ...base,
    inputs: [
      input({ id: 'nodes', type: 'int', flag: '--nodes', min: 2 }),
      input({ id: 'ratio', type: 'number', flag: '--ratio' }),
      input({ id: 'strategy', type: 'choice', flag: '--strategy', choices: ['era', 'bon'] }),
      input({ id: 'skip', type: 'flag', flag: '--skip-holdout' }),
      input({ id: 'prompt', type: 'text', flag: '--prompt', required: true }),
      input({ id: 'config', type: 'file', flag: '--config' }),
      input({ id: 'out', type: 'text', flag: '--out', origin: 'service' }),
    ],
  }
}

const START = EraParamSchemas['entries.start']

describe('the start form of an entry', () => {
  const entry = echoEntry()

  it('sends nothing for inputs the user never touched', async () => {
    const { entryStartBody, formInputs } = await import('../src/client/entryform.ts')
    expect(formInputs(entry).map((input) => input.id)).not.toContain('out') // the service fills it in
    const body = entryStartBody(entry, {})
    expect(body).toEqual({ inputs: {} })
    expect(START.safeParse({ entryId: 'echo', body }).success).toBe(true)
  })

  it('gives each input its own type: numbers as numbers, a switch that is on, text byte for byte', async () => {
    const { entryStartBody } = await import('../src/client/entryform.ts')
    const on = entryStartBody(entry, { nodes: '10', ratio: '0.5', skip: true, strategy: 'bon' })
    expect(on).toEqual({ inputs: { nodes: 10, ratio: 0.5, skip: true, strategy: 'bon' } })
    expect(START.safeParse({ entryId: 'echo', body: on }).success).toBe(true)
    // A switch that is off is left out, as the entry's own default.
    expect(entryStartBody(entry, { skip: false })).toEqual({ inputs: {} })
    for (const sample of requests.cases) {
      const inputs = (sample.request as { inputs?: Record<string, unknown> }).inputs
      if (sample.expect !== 'accept' || typeof inputs?.prompt !== 'string') continue
      const body = entryStartBody(entry, { prompt: inputs.prompt })
      expect(body).toEqual(sample.request)
      expect(sha256(String(body.inputs?.prompt))).toBe(sample.utf8_sha256?.prompt)
    }
  })

  it('keeps an omitted input, an explicit value and the empty text apart', async () => {
    const { entryStartBody, formProblems } = await import('../src/client/entryform.ts')
    expect(entryStartBody(entry, {}).inputs).toEqual({}) // omitted: the entry's default
    expect(entryStartBody(entry, { prompt: '' }).inputs).toEqual({ prompt: '' }) // the empty text, said so
    // A cleared number or choice is not a value: it is left out again.
    expect(entryStartBody(entry, { nodes: '', strategy: '' }).inputs).toEqual({})
    // The empty text is a value the entry is told about, even where the input is required.
    expect(formProblems(entry, { prompt: '' })).toEqual([])
    expect(formProblems(entry, {})).toEqual([{ id: 'prompt', code: 'required' }])
  })

  it('finds what the form cannot send before the service is asked', async () => {
    const { formProblems } = await import('../src/client/entryform.ts')
    const prompt = { id: 'prompt', code: 'required' } as const
    expect(formProblems(entry, { prompt: 'x', nodes: 'abc' })).toEqual([{ id: 'nodes', code: 'integer' }])
    expect(formProblems(entry, { prompt: 'x', nodes: '2.5' })).toEqual([{ id: 'nodes', code: 'integer' }])
    expect(formProblems(entry, { prompt: 'x', nodes: '1' })).toEqual([{ id: 'nodes', code: 'min', min: 2 }])
    expect(formProblems(entry, { prompt: 'x', ratio: 'soon' })).toEqual([{ id: 'ratio', code: 'number' }])
    expect(formProblems(entry, { prompt: 'x', nodes: ' 12 ' })).toEqual([])
  })

  it('has no place for the plugin own settings: model environment, round budget, single-file convention, guard lines', async () => {
    const { entryStartBody } = await import('../src/client/entryform.ts')
    // What a plugin run carries: the generator settings of the model page, the wizard's budget,
    // the task's editable file and its guard lines. None of it is an argument here.
    const settings = { env: { ERA_LLM_MODEL: 'x' }, iterations: 5, editable: 'initial_program', guards: [{ metric: 'm', op: '<=', value: 1 }] }
    const body = entryStartBody(entry, { prompt: '改进它', nodes: '3' }, { label: '对照', requestId: 'run-a1b2c3d4-0001' })
    expect(JSON.stringify(body)).not.toMatch(/ERA_|model|iterations|editable|program|guards/)
    expect(Object.keys(body).sort()).toEqual(['inputs', 'label', 'request_id'])
    for (const [name, extra] of Object.entries({ env: settings.env, iterations: settings.iterations, guards: settings.guards, task_id: 'cpu_regression' })) {
      // And the wire has no field for any of them either.
      expect(START.safeParse({ entryId: 'echo', body: { ...body, [name]: extra } }).success).toBe(false)
    }
  })

  it('makes a request id a repeated send can share, and sends again only when the answer was lost', async () => {
    const { answerWasLost, newRequestId, startEntrySurely } = await import('../src/client/entryform.ts')
    const { EraApiError } = await import('../src/client/api.ts')
    const id = newRequestId(1_700_000_000, () => '0123456789abcdef')
    expect(START.safeParse({ entryId: 'echo', body: { inputs: {}, request_id: id } }).success).toBe(true)
    expect(answerWasLost(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))).toBe(true)
    expect(answerWasLost(new TypeError('fetch failed'))).toBe(true)
    expect(answerWasLost(new EraApiError('service-unavailable', 'ERA service unreachable: TimeoutError: The operation was aborted due to timeout', 503))).toBe(true)
    expect(answerWasLost(new EraApiError('entry-not-ready', "entry 'echo' cannot start here: KEY is not set", 409))).toBe(false)

    // Lost three times, then answered: the same body each time, so it is one run.
    const bodies: StartEntryRequest[] = []
    const run = RunSummary.parse(responses.responses['start.queued']?.body)
    const started = await startEntrySurely(
      async (body) => {
        bodies.push(body)
        if (bodies.length < 4) throw new DOMException('aborted', 'TimeoutError')
        return run
      },
      { inputs: {}, request_id: id },
      { pauseMs: 0 },
    )
    expect(started.run_id).toBe(run.run_id)
    expect(bodies).toHaveLength(4)
    expect(new Set(bodies.map((body) => body.request_id))).toEqual(new Set([id]))

    // A refusal is shown at once, not asked again.
    let asks = 0
    await expect(
      startEntrySurely(
        async () => {
          asks += 1
          throw new EraApiError('entry-not-ready', 'not ready', 409)
        },
        { inputs: {} },
        { pauseMs: 0 },
      ),
    ).rejects.toThrow('not ready')
    expect(asks).toBe(1)
  })
})

// ---- reading an original run (plugin/src/client/upstream.ts) --------------------------------------

describe('what the dashboard shows of an original run', () => {
  const detail = UpstreamRunDetail.parse(responses.responses['runs.upstream']?.body)
  const entry = listed.find((item) => item.entry_id === detail.entry_id) ?? null
  const labels = { records: '运行记录', other: '其他文件' }

  it('tells an original run from a plugin run, including a record that predates the field', async () => {
    const { isUpstream } = await import('../src/client/upstream.ts')
    const legacy = RunSummary.parse(responses.responses['run.legacy']?.body)
    expect(isUpstream(RunSummary.parse(responses.responses['start.queued']?.body))).toBe(true)
    expect(isUpstream(legacy)).toBe(false)
    expect(isUpstream(null)).toBe(false)
  })

  it('lists the artifacts under the groups the entry declared, each file once', async () => {
    const { artifactGroups } = await import('../src/client/upstream.ts')
    const groups = artifactGroups(detail, entry, labels)
    expect(groups.map((group) => [group.id, group.label, group.files.map((file) => file.path)])).toEqual([
      ['records', '运行记录', ['upstream.log', 'request.json', 'plan.json', 'entry.json', 'upstream.json', 'supervisor.json', 'supervisor.log', 'launch.json', 'process.json']],
      ['report', '运行报告', ['results/report.json', 'results/status.json']],
      ['best_programs', '最佳程序', ['results/replica_1/best.py', 'results/replica_2/best.py', 'results/replica_3/best.py']],
    ])
    // Every listed artifact is in exactly one group: nothing is dropped and nothing is doubled.
    const shown = groups.flatMap((group) => group.files.map((file) => file.path))
    expect([...shown].sort()).toEqual(detail.artifacts.map((file) => file.path).sort())
    // Without the entry's labels (it is not listed any more) a group is named by its id.
    expect(artifactGroups(detail, null, labels).map((group) => group.label)).toEqual(['运行记录', 'report', 'best_programs'])
    // A file no group names is still listed.
    const extra = { ...detail, artifacts: [...detail.artifacts, { path: 'results/notes.txt', size_bytes: 3 }] }
    expect(artifactGroups(extra, entry, labels).at(-1)).toEqual({ id: 'other', label: '其他文件', files: [{ path: 'results/notes.txt', size_bytes: 3 }] })
  })

  it('brings every number back to its file, under the label the entry gave it', async () => {
    const { metricLines } = await import('../src/client/upstream.ts')
    const lines = metricLines(detail.metrics)
    expect(lines.map((line) => [line.title, line.direction, line.value])).toEqual([
      ['最佳训练分', 'max', 0.8],
      ['各重复的最佳训练分', 'max', null],
      ['第一个重复的最佳训练分', 'max', 0.78],
    ])
    expect(lines[1]?.samples.map((sample) => sample.value)).toEqual([0.78, 0.8, 0.75])
    // Each sample names the file the way the dashboard opens it, and the place in the file.
    for (const line of lines) {
      expect(line.samples.every((sample) => sample.path === 'results/report.json' && sample.pointer.startsWith('/replicas/'))).toBe(true)
    }
    // RMSE and a negated RMSE are two metrics of the entry's: they keep their own names, ways and values.
    const rmse = metricLines([
      { id: 'rmse', label: 'RMSE', direction: 'min', unit: '', value: 0.5, values: [], problem: '' },
      { id: 'neg_rmse', label: '负 RMSE', direction: 'max', unit: '', value: -0.5, values: [], problem: '' },
    ])
    expect(rmse.map((line) => [line.title, line.direction, line.value])).toEqual([
      ['RMSE', 'min', 0.5],
      ['负 RMSE', 'max', -0.5],
    ])
  })
})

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

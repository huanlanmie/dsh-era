import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EraClientError, type EraClient } from '../src/era-client.ts'
import { extractMethod } from '../src/routes.ts'
import { SettingsError } from '../src/settings.ts'
import { JSON_HEADERS, STATUS, call, fakeHost, start, stop, target } from './route-harness.ts'

describe('extractMethod', () => {
  it('takes the single segment after the prefix', () => {
    expect(extractMethod('/era/api/health')).toBe('health')
    expect(extractMethod('/era/api/runs.get?x=1')).toBe('runs.get')
    expect(extractMethod('/era/api/runs/abc/events')).toBeUndefined()
    expect(extractMethod('/era/api/')).toBeUndefined()
    expect(extractMethod('/api/health')).toBeUndefined()
    expect(extractMethod(undefined)).toBeUndefined()
  })
})

describe('the /era/api host route', () => {
  let up: { server: Server; port: number }

  const client = {
    health: async () => ({ service: 'era-runner', version: '0' }),
    listRuns: async () => {
      throw new EraClientError('unreachable', 'ERA service unreachable at http://127.0.0.1:1')
    },
    getRun: async (runId: string) => {
      throw new EraClientError('not-found', `no run ${runId}`, 404)
    },
    listTasks: async () => {
      throw new Error('boom')
    },
    createRun: async (body: { task_id: string; env?: Record<string, string> }) => ({ run_id: 'r-new', task_id: body.task_id, env: body.env }),
    importTask: async (body: { task_id: string }) => ({ task_id: body.task_id, hash: 'h', files: 1, ready: true, blockers: [], version: null }),
    validateTask: async (taskId: string, body: { env?: Record<string, string> }) => ({ run_id: 'r-validate', task_id: taskId, env: body.env }),
  } as unknown as EraClient

  const host = fakeHost(client)
  beforeAll(async () => {
    up = await start(host)
  })
  afterAll(() => stop(up))

  it('tells the browser half its settings and targets without the service', async () => {
    const answer = await call(up.port, '/era/api/client.config', { headers: JSON_HEADERS, body: '{"params":{}}' })
    expect(JSON.parse(answer.body)).toEqual({
      ok: true,
      value: { pollMs: 2500, defaultTarget: 'local', targets: [STATUS], deploys: [] },
    })
    const settings = await call(up.port, '/era/api/settings.get', { headers: JSON_HEADERS, body: '{"params":{}}' })
    expect(JSON.parse(settings.body).value.generator.kind).toBe('scripted')
  })

  it('passes a settings patch and the key instruction to the host untouched', async () => {
    const answer = await call(up.port, '/era/api/settings.update', {
      headers: JSON_HEADERS,
      body: '{"params":{"patch":{"pollMs":1000},"apiKey":"sk-test"}}',
    })
    expect(answer.status).toBe(200)
    expect(host.calls).toContain('update:{"pollMs":1000}:sk-test:{}')
    const keep = await call(up.port, '/era/api/settings.update', {
      headers: JSON_HEADERS,
      body: '{"params":{"patch":{"toolsEnabled":false}}}',
    })
    expect(keep.status).toBe(200)
    expect(host.calls).toContain('update:{"toolsEnabled":false}:<keep>:{}')
    // A malformed patch is refused before the host sees it.
    const bad = await call(up.port, '/era/api/settings.update', {
      headers: JSON_HEADERS,
      body: '{"params":{"patch":{"pollMs":1}}}',
    })
    expect(bad.status).toBe(400)
  })

  it('refuses a forged Host, a cross-site Origin and a cross-site marker before anything else', async () => {
    const forged = await call(up.port, '/era/api/health', { headers: { ...JSON_HEADERS, host: 'evil.example' }, body: '{"params":{}}' })
    expect(forged.status).toBe(403)
    const crossOrigin = await call(up.port, '/era/api/health', {
      headers: { ...JSON_HEADERS, origin: 'http://evil.example' },
      body: '{"params":{}}',
    })
    expect(crossOrigin.status).toBe(403)
    const crossSite = await call(up.port, '/era/api/health', {
      headers: { ...JSON_HEADERS, 'sec-fetch-site': 'cross-site' },
      body: '{"params":{}}',
    })
    expect(crossSite.status).toBe(403)
  })

  it('answers 404, 405, 400 for an unknown method, the wrong verb and bad params', async () => {
    expect((await call(up.port, '/era/api/nope', { headers: JSON_HEADERS, body: '{"params":{}}' })).status).toBe(404)
    expect((await call(up.port, '/era/api/health', { method: 'GET' })).status).toBe(405)
    const bad = await call(up.port, '/era/api/runs.get', { headers: JSON_HEADERS, body: '{"params":{"x":1}}' })
    expect(bad.status).toBe(400)
    expect(JSON.parse(bad.body).error.code).toBe('bad-request')
    expect((await call(up.port, '/era/api/health', { headers: JSON_HEADERS, body: '{oops' })).status).toBe(400)
  })

  it('starts a run only after syncing the task, with the run environment attached', async () => {
    host.calls.length = 0
    const answer = await call(up.port, '/era/api/runs.create', {
      headers: JSON_HEADERS,
      body: '{"params":{"body":{"task_id":"tiny","iterations":2}}}',
    })
    expect(answer.status).toBe(200)
    expect(host.calls).toEqual(['sync:tiny'])
    expect(JSON.parse(answer.body).value.env).toEqual({ ERA_GENERATOR: 'scripted' })
  })

  it('refuses a model-driven run when no key is available, before touching the service', async () => {
    const strict = fakeHost(client, { runEnv: () => ({ ERA_GENERATOR: 'openai', ERA_LLM_MODEL: 'm' }) })
    const local = await start(strict)
    try {
      const answer = await call(local.port, '/era/api/runs.create', {
        headers: JSON_HEADERS,
        body: '{"params":{"body":{"task_id":"tiny"}}}',
      })
      expect(answer.status).toBe(409)
      expect(JSON.parse(answer.body).error.message).toContain('模型密钥')
      expect(strict.calls).toEqual([])
    } finally {
      await stop(local)
    }
  })

  it('names the target that is unknown or offline', async () => {
    const unknown = await call(up.port, '/era/api/health', { headers: JSON_HEADERS, body: '{"params":{"target":"nope"}}' })
    expect(unknown.status).toBe(503)
    expect(JSON.parse(unknown.body).error.message).toContain('unknown execution target "nope"')
    const offline = fakeHost(client, { entry: () => target(client, { online: false, detail: '连不上服务器' }) })
    const local = await start(offline)
    try {
      const answer = await call(local.port, '/era/api/runs.list', { headers: JSON_HEADERS, body: '{"params":{}}' })
      expect(answer.status).toBe(503)
      expect(JSON.parse(answer.body).error.message).toContain('连不上服务器')
    } finally {
      await stop(local)
    }
  })

  it('saves a task on the source target and syncs it to the other online targets', async () => {
    const synced: string[] = []
    // A pushed copy is marked `sync` so the target keeps it out of its user root (D17).
    const remote = {
      importTask: async (body: { task_id: string; sync?: boolean }) => {
        synced.push(`${body.task_id}:${body.sync === true ? 'pushed' : 'saved'}`)
        return { task_id: body.task_id, hash: 'r', files: 1, ready: true, blockers: [], version: null }
      },
    } as unknown as EraClient
    const broken = { importTask: async () => { throw new Error('disk full') } } as unknown as EraClient
    const multi = fakeHost(client, {
      targets: () => [
        STATUS,
        { name: 'srv', kind: 'ssh', online: true, detail: null, health: null },
        { name: 'off', kind: 'ssh', online: false, detail: '连不上', health: null },
        { name: 'bad', kind: 'ssh', online: true, detail: null, health: null },
      ],
      entry: (name) => {
        if (name === undefined || name === 'local') return target(client)
        if (name === 'srv') return target(remote, { config: { ...target(client).config, name: 'srv', kind: 'ssh' } })
        if (name === 'bad') return target(broken, { config: { ...target(client).config, name: 'bad', kind: 'ssh' } })
        return undefined
      },
    })
    const local = await start(multi)
    try {
      const answer = await call(local.port, '/era/api/tasks.save', {
        headers: JSON_HEADERS,
        body: '{"params":{"taskId":"t1","files":{"task.yaml":"schema_version: 1\\nid: t1"}}}',
      })
      expect(answer.status).toBe(200)
      expect(synced).toEqual(['t1:pushed'])
      const value = JSON.parse(answer.body).value
      expect(value.result.task_id).toBe('t1')
      expect(value.synced).toEqual([
        { target: 'srv', ok: true, error: null },
        { target: 'bad', ok: false, error: 'disk full' },
      ])
    } finally {
      await stop(local)
    }
  })

  it('validates a task on a target after syncing it', async () => {
    host.calls.length = 0
    const answer = await call(up.port, '/era/api/tasks.validate', {
      headers: JSON_HEADERS,
      body: '{"params":{"taskId":"tiny","target":"local"}}',
    })
    expect(answer.status).toBe(200)
    expect(host.calls).toEqual(['sync:tiny'])
    expect(JSON.parse(answer.body).value).toEqual({ run_id: 'r-validate', task_id: 'tiny', env: { ERA_GENERATOR: 'scripted' } })
  })

  it('starts a deploy in the background and serves its log by cursor', async () => {
    const started = await call(up.port, '/era/api/targets.deploy', {
      headers: JSON_HEADERS,
      body: '{"params":{"target":{"name":"s","kind":"ssh","serviceUrl":"http://127.0.0.1:18766","sshHost":"s","remotePort":18765,"localPort":18766,"sshArgs":[],"pythonBin":"","tasksDir":"","userTasksDir":"","runsDir":"","logDir":""}}}',
    })
    expect(JSON.parse(started.body)).toEqual({ ok: true, value: { jobId: 'job-1' } })
    expect(host.calls).toContain('deploy')
    const log = await call(up.port, '/era/api/targets.log', { headers: JSON_HEADERS, body: '{"params":{"jobId":"job-1","since":1}}' })
    expect(JSON.parse(log.body).value.lines).toEqual(['uploading', 'done'])
    const tested = await call(up.port, '/era/api/targets.test', {
      headers: JSON_HEADERS,
      body: '{"params":{"target":{"name":"s","kind":"url","serviceUrl":"http://127.0.0.1:18765","sshHost":"","remotePort":18765,"localPort":18766,"sshArgs":[],"pythonBin":"","tasksDir":"","userTasksDir":"","runsDir":"","logDir":""}}}',
    })
    expect(JSON.parse(tested.body).value.messages).toEqual(['ok'])
  })

  it('maps service failures to statuses and never lets one escape', async () => {
    const down = await call(up.port, '/era/api/runs.list', { headers: JSON_HEADERS, body: '{"params":{}}' })
    expect(down.status).toBe(503)
    expect(JSON.parse(down.body).error.code).toBe('service-unavailable')
    const missing = await call(up.port, '/era/api/runs.get', { headers: JSON_HEADERS, body: '{"params":{"runId":"r1"}}' })
    expect(missing.status).toBe(404)
    expect(JSON.parse(missing.body)).toMatchObject({ ok: false, error: { code: 'not-found' } })
    const crashed = await call(up.port, '/era/api/tasks.list', { headers: JSON_HEADERS, body: '{"params":{}}' })
    expect(crashed.status).toBe(500)
    expect(JSON.parse(crashed.body).error.code).toBe('internal')
  })

  it('accepts a trusted non-loopback authority', async () => {
    const trusted = await start(fakeHost(client, { trustedHosts: () => ['192.0.2.2:3080'] }))
    try {
      const answer = await call(trusted.port, '/era/api/health', { headers: { ...JSON_HEADERS, host: '192.0.2.2:3080' }, body: '{"params":{}}' })
      expect(answer.status).toBe(200)
    } finally {
      await stop(trusted)
    }
  })

  it('carries typed passwords to the host and answers folder listings with their errors mapped', async () => {
    host.calls.length = 0
    const passwords = await call(up.port, '/era/api/settings.update', {
      headers: JSON_HEADERS,
      body: '{"params":{"patch":{"pollMs":2500},"passwords":{"gpu-box":"secret","old":""}}}',
    })
    expect(passwords.status).toBe(200)
    expect(host.calls).toEqual(['update:{"pollMs":2500}:<keep>:{"gpu-box":"secret","old":""}'])
    const listed = await call(up.port, '/era/api/fs.list', {
      headers: JSON_HEADERS,
      body: '{"params":{"target":"local","path":"/home/alice","files":true}}',
    })
    expect(JSON.parse(listed.body)).toEqual({
      ok: true,
      value: { path: '/home/alice', parent: '/', home: '/home', entries: [{ name: 'data', path: '/home/alice/data', kind: 'dir' }], truncated: false },
    })
    expect(host.calls.at(-1)).toBe('list:local:/home/alice:true')
    // A draft (a server not saved yet) travels as itself; the path is still validated.
    const draft = await call(up.port, '/era/api/fs.mkdir', {
      headers: JSON_HEADERS,
      body: '{"params":{"draft":{"name":"s","kind":"ssh","serviceUrl":"http://127.0.0.1:18766","sshHost":"s","remotePort":18765,"localPort":18766,"sshArgs":[],"pythonBin":"","tasksDir":"","userTasksDir":"","runsDir":"","logDir":""},"path":"~/era/data"}}',
    })
    expect(JSON.parse(draft.body)).toEqual({ ok: true, value: { path: '~/era/data' } })
    const missing = await call(up.port, '/era/api/fs.list', { headers: JSON_HEADERS, body: '{"params":{"target":"local","path":"/missing"}}' })
    expect(missing.status).toBe(404)
    expect(JSON.parse(missing.body).error.message).toBe('not a folder: /missing')
    const locked = await call(up.port, '/era/api/fs.list', { headers: JSON_HEADERS, body: '{"params":{"target":"local","path":"/locked"}}' })
    expect(locked.status).toBe(403)
    const defaults = await call(up.port, '/era/api/targets.defaults', {
      headers: JSON_HEADERS,
      body: '{"params":{"target":{"name":"s","kind":"local","serviceUrl":"http://127.0.0.1:18765","sshHost":"","remotePort":18765,"localPort":18766,"sshArgs":[],"pythonBin":"","tasksDir":"","userTasksDir":"","runsDir":"","logDir":""}}}',
    })
    expect(JSON.parse(defaults.body).value.userTasksDir).toBe('C:/home/era/tasks')
    const trusted = await call(up.port, '/era/api/targets.trust', {
      headers: JSON_HEADERS,
      body: '{"params":{"host":"192.0.2.2","port":22,"key":"192.0.2.2 ssh-ed25519 AAAAC3"}}',
    })
    expect(JSON.parse(trusted.body)).toEqual({ ok: true, value: { trusted: true, fingerprint: 'ssh-ed25519' } })
  })

  it('answers a refused settings change with 409 and the reason, not a 500', async () => {
    const refusing = fakeHost(client, {
      updateSettings: () => {
        throw new SettingsError('execution target gpu-box still has runs going or queued')
      },
    })
    const local = await start(refusing)
    try {
      const answer = await call(local.port, '/era/api/settings.update', {
        headers: JSON_HEADERS,
        body: '{"params":{"patch":{"pollMs":3000}}}',
      })
      expect(answer.status).toBe(409)
      expect(JSON.parse(answer.body)).toEqual({
        ok: false,
        error: { code: 'service-unavailable', message: 'execution target gpu-box still has runs going or queued' },
      })
    } finally {
      await stop(local)
    }
  })

  it('answers 413 to a body over the limit, and the connection survives it', async () => {
    const over = JSON.stringify({ params: { pad: 'x'.repeat(1_100_000) } })
    const answer = await call(up.port, '/era/api/runs.list', { headers: JSON_HEADERS, body: over })
    expect(answer.status).toBe(413)
    expect(JSON.parse(answer.body)).toEqual({ ok: false, error: { code: 'too-large', message: 'request body too large' } })
    // The body was read to its end: nothing is left in the socket to trip up the next request.
    expect((await call(up.port, '/era/api/client.config', { headers: JSON_HEADERS, body: '{"params":{}}' })).status).toBe(200)
  })
})

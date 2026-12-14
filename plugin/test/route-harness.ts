/**
 * What the tests of the `/era/api` host route share: the route on a real port, a raw HTTP call,
 * and a host with hooks a test can observe. (`routes.test.ts` for the methods every service has,
 * `entries.test.ts` for original entries.)
 */
import type { AddressInfo } from 'node:net'
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type { EraClient } from '../src/era-client.ts'
import type { ManagedTarget } from '../src/registry.ts'
import { registerEraRoutes, type EraHost } from '../src/routes.ts'
import type { EraSettingsView, TargetStatus } from '../src/wire.ts'

export interface Answer {
  status: number
  body: string
}

/** A raw HTTP call, so the Host header can be forged the way a browser never could. */
export function call(port: number, path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Answer> {
  return new Promise((resolvePromise, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, method: init.method ?? 'POST', headers: init.headers ?? {} },
      (res: IncomingMessage) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => resolvePromise({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }))
      },
    )
    req.on('error', reject)
    req.end(init.body)
  })
}

export const JSON_HEADERS = { 'content-type': 'application/json' }

export function start(host: EraHost): Promise<{ server: Server; port: number }> {
  let server: Server | undefined
  const ctx = {
    webServer: {
      register(route: { handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void> }) {
        server = createServer(route.handler)
        return () => {}
      },
    },
    logger: { error: () => undefined },
  } as unknown as Context
  registerEraRoutes(ctx, host)
  return new Promise((resolvePromise) => {
    server!.listen(0, '127.0.0.1', () => {
      resolvePromise({ server: server!, port: (server!.address() as AddressInfo).port })
    })
  })
}

export async function stop(up: { server: Server }): Promise<void> {
  await new Promise<void>((done) => up.server.close(() => done()))
}

export const VIEW: EraSettingsView = {
  pollMs: 2500,
  tokenEnv: 'ERA_SERVICE_TOKEN',
  toolsEnabled: true,
  defaultTarget: 'local',
  generator: { kind: 'scripted', model: '', baseUrl: '', apiKeyEnv: 'ERA_LLM_API_KEY', temperature: 0.7, scriptedPrograms: '' },
  targets: [],
  apiKeyStored: false,
  apiKeyFromEnv: false,
}

export const STATUS: TargetStatus = { name: 'local', kind: 'local', online: true, detail: null, health: null }

export function target(client: EraClient, overrides: Partial<ManagedTarget> = {}): ManagedTarget {
  return {
    config: {
      name: 'local',
      kind: 'local',
      serviceUrl: 'http://127.0.0.1:18765',
      sshHost: '',
      localPort: 18766,
      remotePort: 18765,
      sshArgs: [],
      pythonBin: 'era',
      tasksDir: '',
      userTasksDir: '',
      runsDir: '',
      logDir: '',
    },
    client,
    online: true,
    detail: null,
    health: null,
    supervisorStatus: () => undefined,
    ...overrides,
  }
}

/** A host with one online target (`local`) and hooks a test can observe. */
export function fakeHost(client: EraClient | undefined, extra: Partial<EraHost> = {}): EraHost & { calls: string[] } {
  const calls: string[] = []
  const entry = client === undefined ? undefined : target(client)
  return {
    calls,
    settingsView: () => VIEW,
    updateSettings: (patch, apiKey, passwords) => {
      calls.push(`update:${JSON.stringify(patch)}:${apiKey ?? '<keep>'}:${JSON.stringify(passwords ?? {})}`)
      return VIEW
    },
    targetDefaults: (target) => ({
      tasksDir: target.kind === 'local' ? 'C:/repo/tasks' : '~/era/app/tasks',
      userTasksDir: target.kind === 'local' ? 'C:/home/era/tasks' : '~/era/tasks',
      syncedTasksDir: '~/era/tasks-synced',
      runsDir: '~/era/runs',
      logDir: '~/era/logs',
      entriesDir: '~/era/entries',
    }),
    listFolder: async (where, path, files) => {
      calls.push(`list:${where.target ?? ''}:${path}:${files}`)
      if (path === '/missing') throw Object.assign(new Error('not a folder: /missing'), { code: 'not-found' })
      if (path === '/locked') throw Object.assign(new Error('permission denied: /locked'), { code: 'forbidden' })
      return { path, parent: '/', home: '/home', entries: [{ name: 'data', path: `${path}/data`, kind: 'dir' }], truncated: false }
    },
    makeFolder: async (_where, path) => path,
    trustHostKey: (_host, _port, line) => ({ trusted: true, fingerprint: line.split(' ')[1] ?? '' }),
    targets: () => (entry === undefined ? [] : [STATUS]),
    defaultTarget: () => 'local',
    entry: (name) => (name === undefined || name === 'local' ? entry : undefined),
    runEnv: () => ({ ERA_GENERATOR: 'scripted' }),
    syncTask: async (_entry, taskId) => {
      calls.push(`sync:${taskId}`)
    },
    syncTaskTo: async (entry, taskId) => {
      calls.push(`sync-to:${entry.config.name}:${taskId}`)
      return { target: entry.config.name, ok: true, error: null, result: null }
    },
    taskSource: () => entry,
    testTarget: async () => ({ sshOk: true, sshDetail: '', serviceOk: true, health: null, versionMatches: null, messages: ['ok'] }),
    deploy: () => {
      calls.push('deploy')
      return 'job-1'
    },
    deployJobs: () => [],
    jobLog: (_jobId, since) => ({
      lines: ['packing', 'uploading', 'done'].slice(since ?? 0),
      done: true,
      ok: true,
      exitCode: 0,
      until: 3,
    }),
    testModel: async () => ({ ok: true, latencyMs: 12, message: '模型回复：ok' }),
    trustedHosts: () => [] as readonly string[],
    ...extra,
  }
}

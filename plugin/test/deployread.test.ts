/**
 * Reading a deploy that is over, without rendering anything (plugin/src/client/deployread.ts):
 * one taken from the host's record after a restart, whose server is asked what became of it.
 *   - every deploy is read on its own: one answer does not cancel another on its way;
 *   - an answer is kept only while it is still waited for;
 *   - nothing is assumed: a server that cannot be asked leaves the question open.
 */
import { describe, expect, it, vi } from 'vitest'
import type { TargetConfig, TargetTestReport } from '../src/wire.ts'
import { readSettled, waitingFor, type SettledReader } from '../src/client/deployread.ts'
import { PanelMemory, type DeployMemory } from '../src/client/memory.ts'
import { newTarget } from '../src/client/serverform.ts'

const VERSION = '0.1.0'
const LOCAL = { version: VERSION, capabilities: ['entries', 'entry-registration'] }
const REFUSED = 'ssh: connect to host 127.0.0.1 port 18790: Connection refused'

const machine = (name: string): TargetConfig => ({ ...newTarget('ssh', []), name, sshHost: `cx@${name}` })

const report = (patch: Partial<TargetTestReport> = {}): TargetTestReport => ({
  sshOk: true,
  sshDetail: '',
  serviceOk: true,
  health: { service: 'era-runner', version: VERSION, era_commit: '', python: '', tasks_dir: '', runs_dir: '', generator: '', max_active_runs: 0, tasks: 0, gpus: [], active_runs: 0, queued_runs: 0, hostname: '', capabilities: LOCAL.capabilities },
  versionMatches: null,
  messages: [],
  ...patch,
})

const refused = (): TargetTestReport => report({ sshOk: false, sshDetail: REFUSED, serviceOk: false, health: null, messages: ['登录没有成功', REFUSED] })

/** Two machines whose deploys a restart of the host cut short, as the host's record tells of them. */
function cutShort(): PanelMemory {
  const memory = new PanelMemory()
  const job = (jobId: string, target: string) => ({ jobId, target, startedAt: 1, done: true, ok: null, hadService: true, interrupted: true })
  memory.adoptDeploys([job('job-lab', 'lab'), job('job-gpu', 'gpu')], [{ name: 'gpu' }, { name: 'lab' }])
  return memory
}

/** A reader around the panel's memory: what is found goes where the page reads it. */
function over(memory: PanelMemory) {
  const said: Array<[string, unknown]> = []
  const log = vi.fn(async (_jobId: string): Promise<{ lines: string[] }> => ({ lines: ['packing era-runner', 'installing on the server'] }))
  const test = vi.fn(async (_config: TargetConfig): Promise<TargetTestReport> => report())
  const reader = (name: string): SettledReader => {
    const job = memory.get().deploys[name]
    if (job === undefined) throw new Error(`no deploy of ${name}`)
    return {
      log,
      test,
      keepLines: (target, lines) => {
        memory.patchDeploy(target, { lines: [...lines], fromRecord: false })
      },
      say: (target, verdict) => {
        said.push([target, verdict])
        memory.setDeployVerdict(target, verdict)
      },
      current: () => waitingFor(job, memory.get().deploys[name]),
    }
  }
  return { said, log, test, reader }
}

const read = (job: DeployMemory, reader: SettledReader, config: TargetConfig | undefined = machine(job.name)) => readSettled(job, reader, { config, local: LOCAL })

/** Lets the reads get past the log and to the point of asking their servers. */
const askedBoth = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('reading a deploy that is over', () => {
  it('reads two at once: the answer that comes back first does not drop the one still on its way', async () => {
    const memory = cutShort()
    const { said, test, reader } = over(memory)
    // The servers answer in their own time.
    const tell = new Map<string, (answer: TargetTestReport) => void>()
    test.mockImplementation(
      (config: TargetConfig) =>
        new Promise<TargetTestReport>((resolve) => {
          tell.set(config.name, resolve)
        }),
    )
    const reading = [read(memory.get().deploys.gpu!, reader('gpu')), read(memory.get().deploys.lab!, reader('lab'))]
    await askedBoth()

    tell.get('gpu')!(report())
    await reading[0]
    expect(memory.get().deploys.gpu?.verdict).toEqual({ kind: 'deployed', version: VERSION })
    expect(memory.get().deploys.lab).toMatchObject({ verdict: null, lines: ['packing era-runner', 'installing on the server'] })

    tell.get('lab')!(refused())
    await reading[1]
    expect(said).toEqual([
      ['gpu', { kind: 'deployed', version: VERSION }],
      ['lab', { kind: 'unknown', detail: `登录没有成功；${REFUSED}` }],
    ])
  })

  it('keeps an answer only while it is still waited for', () => {
    const memory = cutShort()
    const job = memory.get().deploys.gpu!
    expect(waitingFor(job, memory.get().deploys.gpu)).toBe(true)
    // Asked again in the meantime: the newer asking is the one to answer.
    memory.recheckDeploy('gpu')
    expect(waitingFor(job, memory.get().deploys.gpu)).toBe(false)
    // Said since: nothing more to add.
    memory.setDeployVerdict('gpu', { kind: 'absent' })
    expect(waitingFor({ ...job, checks: 1 }, memory.get().deploys.gpu)).toBe(false)
    // Another deploy of the machine took its place.
    memory.setDeploy('gpu', { name: 'gpu', jobId: 'later', lines: [], done: false, ok: null, startedAt: 2, hadService: true, interrupted: false, verdict: null, fromRecord: false, checks: 0 })
    expect(waitingFor({ ...job, checks: 1 }, memory.get().deploys.gpu)).toBe(false)
    expect(waitingFor(job, undefined)).toBe(false)
  })

  it('does not say an answer that arrived after the user asked again', async () => {
    const memory = cutShort()
    const { said, test, reader } = over(memory)
    let tell = (_answer: TargetTestReport): void => {}
    test.mockImplementation(
      () =>
        new Promise<TargetTestReport>((resolve) => {
          tell = resolve
        }),
    )
    const reading = read(memory.get().deploys.gpu!, reader('gpu'))
    await askedBoth()
    memory.recheckDeploy('gpu')
    tell(report())
    expect(await reading).toBeNull()
    expect(said).toEqual([])
    expect(memory.get().deploys.gpu).toMatchObject({ verdict: null, checks: 1 })
  })

  it('needs no second opinion of the installer saying the new service came up', async () => {
    const memory = cutShort()
    const { said, test, log, reader } = over(memory)
    log.mockResolvedValueOnce({ lines: ['installing on the server', 'ERA ready on 127.0.0.1:18765, commit abc'] })
    expect(await read(memory.get().deploys.gpu!, reader('gpu'))).toBeNull()
    expect(test).not.toHaveBeenCalled()
    expect(said).toEqual([['gpu', { kind: 'deployed', version: '' }]])
  })

  it('leaves the question open for a server that cannot be asked, saying why when it is known', async () => {
    const memory = cutShort()
    const { said, test, reader } = over(memory)
    test.mockRejectedValueOnce(new Error('the request timed out'))
    await read(memory.get().deploys.gpu!, reader('gpu'))
    expect(said).toEqual([['gpu', { kind: 'unknown', detail: 'the request timed out' }]])
    // A machine that is not configured any more: nothing to ask, and nothing to say why.
    await readSettled(memory.get().deploys.lab!, reader('lab'), { config: undefined, local: LOCAL })
    expect(said[1]).toEqual(['lab', { kind: 'unknown', detail: '' }])
    expect(test).toHaveBeenCalledTimes(1)
  })

  it('reads a deploy that merely failed for its log, and asks nothing', async () => {
    const memory = new PanelMemory()
    memory.adoptDeploys([{ jobId: 'job-old', target: 'gpu', startedAt: 1, done: true, ok: false, hadService: true, interrupted: false }], [{ name: 'gpu' }])
    const { said, test, reader } = over(memory)
    expect(await read(memory.get().deploys.gpu!, reader('gpu'))).toBeNull()
    expect(memory.get().deploys.gpu).toMatchObject({ lines: ['packing era-runner', 'installing on the server'], fromRecord: false, verdict: null })
    expect(test).not.toHaveBeenCalled()
    expect(said).toEqual([])
  })

  it('gives back a log that cannot be read, and says nothing of the deploy', async () => {
    const memory = cutShort()
    const { said, test, log, reader } = over(memory)
    log.mockRejectedValueOnce(new Error('no such job'))
    expect(await read(memory.get().deploys.gpu!, reader('gpu'))).toEqual(new Error('no such job'))
    expect(test).not.toHaveBeenCalled()
    expect(said).toEqual([])
  })
})

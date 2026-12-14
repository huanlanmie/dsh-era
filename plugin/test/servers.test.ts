/**
 * The rules behind the servers page, without rendering it: what a connection test holds for,
 * what a deploy's log says, and what keeps a machine from being saved.
 */
import { describe, expect, it } from 'vitest'
import type { TargetConfig, TargetTestReport } from '../src/wire.ts'
import { addressProblem, checkingNow, connectionKey, deployRecovery, deployStage, deployVerdict, draftProblem, installRoot, newTarget, splitArgs } from '../src/client/serverform.ts'

const machine = (patch: Partial<TargetConfig> = {}): TargetConfig => ({ ...newTarget('ssh', []), name: 'GPU', sshHost: 'cx@10.1.1.3', ...patch })

describe('the server form', () => {
  it('gives a new machine ports no saved one uses', () => {
    const local = newTarget('local', [machine()])
    expect(local.kind).toBe('local')
    expect(local.serviceUrl).toBe('http://127.0.0.1:18765')
    expect(newTarget('ssh', [machine(), { ...machine(), name: 'other', localPort: 18767 }]).localPort).toBe(18768)
  })

  it('says what keeps a machine from being saved, in the order a user meets it', () => {
    const blank = newTarget('ssh', [machine()])
    expect(draftProblem(blank, [machine()])).toBe('nameRequired')
    expect(draftProblem({ ...blank, name: 'GPU' }, [machine()])).toBe('nameDuplicate')
    expect(draftProblem({ ...blank, name: 'GPU-2' }, [machine()])).toBe('sshHostRequired')
    expect(addressProblem({ ...newTarget('url', []), name: 'x', serviceUrl: 'ftp://host' })).toBe('addressInvalid')
    expect(addressProblem({ ...newTarget('url', []), name: 'x', serviceUrl: 'http://10.0.0.8:18765' })).toBeNull()
    expect(splitArgs('  -i ~/.ssh/id   -p 22 ')).toEqual(['-i', '~/.ssh/id', '-p', '22'])
  })

  it('lets a connection test count only for the host and login it tested', () => {
    const base = machine()
    const same = connectionKey({ ...base }, '', '')
    // The same machine written the same way: one report holds for both.
    expect(connectionKey({ ...base }, '  ', '')).toBe(same)
    // The server port and the folders are not how the machine is reached.
    expect(connectionKey({ ...base, remotePort: 19000, runsDir: '~/elsewhere' }, '', '')).toBe(same)
    // Another host, login, key file or kind of place: the report was about another machine.
    expect(connectionKey({ ...base, sshHost: 'cx@10.1.1.2' }, '', '')).not.toBe(same)
    expect(connectionKey({ ...base, auth: 'password' }, '', 'secret')).not.toBe(same)
    expect(connectionKey({ ...base }, '-i ~/.ssh/other', '')).not.toBe(same)
    expect(connectionKey({ ...base, kind: 'url', serviceUrl: 'http://10.1.1.3:18765' }, '', '')).not.toBe(same)
    // The same password typed again is the same login; another password is not.
    expect(connectionKey({ ...base, auth: 'password' }, '', 'secret')).toBe(connectionKey({ ...base, auth: 'password' }, '', 'secret'))
    expect(connectionKey({ ...base, auth: 'password' }, '', 'secret')).not.toBe(connectionKey({ ...base, auth: 'password' }, '', 'other'))
  })

  it('names what a test is checking while nothing has answered', () => {
    expect(checkingNow('local', machine({ kind: 'local' }))).toBe('checkingLocal')
    expect(checkingNow('url', machine({ kind: 'url' }))).toBe('checkingUrl')
    expect(checkingNow('ssh', machine())).toBe('checkingSshKey')
    expect(checkingNow('ssh', machine({ auth: 'password' }))).toBe('checkingSshPassword')
  })
})

describe('what a deploy says', () => {
  const going = ['packing era-runner from C:\\repo', 'uploading 812 KB to cx@10.1.1.3', 'installing on the server (uv, Python 3.12, dependencies) and starting the service']
  const rest = ['Checking official archive and extracted source in /home/cx/era/releases/era-x/app', 'ERA ready on 127.0.0.1:18765, commit abc123, release era-x', 'done: the service is up on the server']

  it('is in the phase the last line that names one says', () => {
    expect(deployStage([])).toBeNull()
    expect(deployStage(going.slice(0, 1))).toBe('packing')
    expect(deployStage(going.slice(0, 2))).toBe('uploading')
    expect(deployStage(going)).toBe('installing')
    // From the archive check on, the new service is being started and looked over.
    expect(deployStage([...going, rest[0]!])).toBe('starting')
    // Ready: there is no phase left to be in.
    expect(deployStage([...going, ...rest])).toBeNull()
    // The installer's own output names no phase: the one before it stands.
    expect(deployStage([...going, rest[0]!, 'resolved 30 packages'])).toBe('starting')
  })

  it('says what became of the old service only by what the log says in so many words', () => {
    const failed = ['install exited with code 1', 'deploy failed']
    expect(deployRecovery(rest, false, true)).toBeNull()
    // Nothing was running there before a first deploy: nothing to restore.
    expect(deployRecovery(failed, true, false)).toBe('nothing-to-restore')
    expect(deployRecovery(failed, true, true)).toBe('unknown')
    // The installer's own record that it put the previous service back.
    expect(deployRecovery(['Previous ERA service restored', ...failed], true, true)).toBe('restored')
  })

  it('finds where a server keeps its service from the folders it reports', () => {
    expect(installRoot({ runsDir: '~/era/runs' })).toBe('~/era')
    expect(installRoot({ runsDir: '/data/era/runs/' })).toBe('/data/era')
    expect(installRoot({ runsDir: 'runs' })).toBeNull()
  })
})

describe('what a deploy cut short by a restart of the host came to', () => {
  const VERSION = '0.3.0'
  /** The local machine's service: what a deploy installs. */
  const LOCAL = { version: VERSION, capabilities: ['entries', 'entry-registration', 'runs-page'] }
  const test = (patch: Partial<TargetTestReport>): TargetTestReport => ({
    sshOk: true,
    sshDetail: '',
    serviceOk: true,
    health: { service: 'era-runner', version: VERSION, era_commit: '', python: '', tasks_dir: '', runs_dir: '', generator: '', max_active_runs: 0, tasks: 0, gpus: [], active_runs: 0, queued_runs: 0, hostname: '', capabilities: LOCAL.capabilities },
    versionMatches: true,
    messages: [],
    ...patch,
  })
  const cut = { lines: ['packing era-runner from C:\\repo', 'uploading 812 KB to cx@10.1.1.3', 'installing on the server'], hadService: true }

  it('is said by the log when the new service had come up, whatever the server answers now', () => {
    const ready = [...cut.lines, 'ERA ready on 127.0.0.1:18765, commit abc123, release era-x']
    expect(deployVerdict({ ...cut, lines: ready }, test({}), LOCAL)).toEqual({ kind: 'deployed', version: VERSION })
    expect(deployVerdict({ ...cut, lines: ready }, null, LOCAL)).toEqual({ kind: 'deployed', version: '' })
  })

  it('is read off the server when it answers: the new service, or the one that ran before', () => {
    expect(deployVerdict(cut, test({}), LOCAL)).toEqual({ kind: 'deployed', version: VERSION })
    // The same version number is not the same service: one that cannot do what the installed one can is the one that ran before.
    const older = test({ health: { ...test({}).health!, capabilities: ['entries'] }, versionMatches: true })
    expect(deployVerdict(cut, older, LOCAL)).toEqual({ kind: 'previous', version: VERSION, restored: false, missing: ['entry-registration', 'runs-page'] })
    const old = test({ health: { ...test({}).health!, version: '0.2.2' }, versionMatches: false })
    expect(deployVerdict(cut, old, LOCAL)).toEqual({ kind: 'previous', version: '0.2.2', restored: false, missing: [] })
    // The installer's own record that it put the previous service back is what "已恢复" is said by.
    expect(deployVerdict({ ...cut, lines: ['Previous ERA service restored'] }, old, LOCAL)).toEqual({ kind: 'previous', version: '0.2.2', restored: true, missing: [] })
    // No local service to compare with: told apart by whether the server had one before.
    expect(deployVerdict(cut, old, null)).toEqual({ kind: 'previous', version: '0.2.2', restored: false, missing: [] })
    expect(deployVerdict({ ...cut, hadService: false }, old, null)).toEqual({ kind: 'deployed', version: '0.2.2' })
  })

  it('says no service answers when none does, and leaves the question open when the server cannot be asked', () => {
    expect(deployVerdict(cut, test({ serviceOk: false, health: null }), LOCAL)).toEqual({ kind: 'absent' })
    expect(deployVerdict({ ...cut, hadService: false }, test({ serviceOk: false, health: null }), LOCAL)).toEqual({ kind: 'absent' })
    const refused = test({ sshOk: false, serviceOk: false, health: null, messages: ['密码登录被拒绝：核对用户名和密码'] })
    expect(deployVerdict(cut, refused, LOCAL)).toEqual({ kind: 'unknown', detail: '密码登录被拒绝：核对用户名和密码' })
    expect(deployVerdict(cut, null, LOCAL)).toEqual({ kind: 'unknown', detail: '' })
  })
})

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EraSettingsStore, defaultSettings } from '../src/settings.ts'
import type { EraSettings, TargetConfig } from '../src/wire.ts'
import { askpassHelper, fingerprintOf, sshInvocation, type SshTarget } from '../src/ssh.ts'
import { listLocalFolder, makeLocalFolder } from '../src/localfs.ts'

const SEED: EraSettings = defaultSettings()

function server(name: string, extra: Partial<TargetConfig> = {}): TargetConfig {
  return {
    name,
    kind: 'ssh',
    serviceUrl: `http://127.0.0.1:18766`,
    sshHost: name,
    remotePort: 18765,
    localPort: 18766,
    sshArgs: [],
    pythonBin: '',
    tasksDir: '',
    userTasksDir: '',
    runsDir: '',
    logDir: '',
    ...extra,
  }
}

function fresh(): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), 'era-passwords-'))
  return { dir, file: join(dir, 'settings.json') }
}

describe('ssh passwords in the settings store', () => {
  it('keeps a saved password in the file and never in the view', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    store.update({ targets: [server('a', { auth: 'password', savePassword: true })] }, undefined, { a: 's3cret' })
    expect(store.passwordOf(store.get().targets[0]!)).toBe('s3cret')
    expect(JSON.parse(readFileSync(file, 'utf8')).targets[0].password).toBe('s3cret')
    const view = store.view(() => undefined)
    expect(JSON.stringify(view)).not.toContain('s3cret')
    expect(view.targets[0]).toMatchObject({ hasPassword: true })
    expect(view.targets[0]).not.toHaveProperty('password')
  })

  it('keeps a password for the session only when the user did not tick save', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    store.update({ targets: [server('a', { auth: 'password', savePassword: false })] }, undefined, { a: 'session-only' })
    expect(store.passwordOf(store.get().targets[0]!)).toBe('session-only')
    expect(JSON.parse(readFileSync(file, 'utf8'))).not.toContain('session-only')
    expect(store.view(() => undefined).targets[0]?.hasPassword).toBe(true)
    // Gone with the process: a new store over the same file has no password.
    expect(new EraSettingsStore(file, () => SEED).passwordOf(store.get().targets[0]!)).toBe('')
  })

  it('keeps whatever a target had when a later update leaves the password out, and forgets on ""', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    store.update({ targets: [server('a', { auth: 'password' })] }, undefined, { a: 'first' })
    store.update({ targets: [server('a', { auth: 'password', remotePort: 18770 })] })
    expect(store.passwordOf(store.get().targets[0]!)).toBe('first')
    expect(store.get().targets[0]?.remotePort).toBe(18770)
    store.update({ targets: [server('a', { auth: 'password' })] }, undefined, { a: '' })
    expect(store.passwordOf(store.get().targets[0]!)).toBe('')
    expect(store.view(() => undefined).targets[0]?.hasPassword).toBe(false)
    // A replaced password is reported once, so the tunnel can be restarted.
    store.update({ targets: [server('a', { auth: 'password' })] }, undefined, { a: 'second' })
    expect([...store.takePasswordChanges()]).toEqual(['a'])
    expect(store.takePasswordChanges().size).toBe(0)
    // Switching back to key authentication keeps nothing to log in with.
    store.update({ targets: [server('a', { auth: 'key' })] })
    expect(store.passwordOf(store.get().targets[0]!)).toBe('second')
    expect(sshInvocation(store.get().targets[0]!, { dataHome: file }).env.ERA_SSH_PASSWORD).toBeUndefined()
  })
})

describe('the askpass helper ssh reads the password from', () => {
  it('is written once without any secret, and only the ssh process gets the password', () => {
    const { dir } = fresh()
    const target: SshTarget = { sshHost: 'alice@192.0.2.10', auth: 'password', password: 'hunter2' }
    const first = sshInvocation(target, { dataHome: dir })
    const second = sshInvocation(target, { dataHome: dir })
    expect(first.env.SSH_ASKPASS).toBe(second.env.SSH_ASKPASS)
    expect(first.env.SSH_ASKPASS_REQUIRE).toBe('force')
    expect(first.env.ERA_SSH_PASSWORD).toBe('hunter2')
    expect(first.args.join(' ')).not.toMatch(/hunter2|BatchMode/)
    expect(first.args).toContain('NumberOfPasswordPrompts=1')
    const helper = readFileSync(askpassHelper(dir), 'utf8')
    expect(helper).not.toContain('hunter2')
    expect(helper).toContain('ERA_SSH_PASSWORD')
    expect(readdirSync(dir)).toEqual(['askpass'])
    // Keys keep batch mode and bring no askpass environment.
    const key = sshInvocation({ sshHost: 'gpu-box', auth: 'key' }, { dataHome: dir })
    expect(key.args).toContain('BatchMode=yes')
    expect(key.env.ERA_SSH_PASSWORD).toBeUndefined()
    expect(key.env.SSH_ASKPASS).toBeUndefined()
    expect(() => sshInvocation({ sshHost: 'x', auth: 'password' }, { dataHome: dir })).toThrow(/no password/)
  })

  it('prints the fingerprint ssh-keygen prints for a key', () => {
    // A key made for this test; OpenSSH itself says what the fingerprint must be.
    const { dir } = fresh()
    const key = join(dir, 'id_test')
    const made = spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key], { encoding: 'utf8', windowsHide: true })
    if (made.error !== undefined || made.status !== 0) return // no ssh-keygen on this machine
    const shown = spawnSync('ssh-keygen', ['-lf', `${key}.pub`], { encoding: 'utf8', windowsHide: true }).stdout
    const tokens = shown.trim().split(/\s+/)
    // "256 SHA256:… comment (ED25519)": the digest and the type are found by shape.
    const expected = tokens.find((token) => token.startsWith('SHA256:')) ?? ''
    expect(tokens.at(-1)).toBe('(ED25519)')
    expect(expected).not.toBe('')
    const line = readFileSync(`${key}.pub`, 'utf8').trim()
    // The plugin's fingerprint adds the key type after the digest OpenSSH prints.
    expect(fingerprintOf(line.split(' ').slice(0, 2).join(' '))).toBe(`${expected} ssh-ed25519`)
    expect(fingerprintOf(`example.com ${line}`)).toBe(`${expected} ssh-ed25519`)
  })
})

describe('folders of this machine', () => {
  it('lists folders for the picker and creates one, with readable reasons otherwise', () => {
    const { dir } = fresh()
    writeFileSync(join(dir, 'notes.txt'), 'x')
    const home = listLocalFolder('~')
    expect(home.path).toBe(home.home)
    expect(home.entries.every((entry) => entry.kind === 'dir')).toBe(true)
    const withFiles = listLocalFolder(dir, true)
    expect(withFiles.entries.map((entry) => entry.kind)).toContain('file')
    expect(withFiles.entries.every((entry) => entry.path.startsWith(dir))).toBe(true)
    expect(makeLocalFolder(join(dir, 'era', 'runs'))).toBe(join(dir, 'era', 'runs'))
    expect(existsSync(join(dir, 'era', 'runs'))).toBe(true)
    expect(listLocalFolder(join(dir, 'era')).entries.map((entry) => entry.name)).toEqual(['runs'])
    expect(() => listLocalFolder('relative/path')).toThrow(/absolute/)
    expect(() => listLocalFolder(join(dir, 'nope'))).toThrow(/not a folder/)
    expect(listLocalFolder(join(dir, 'era', 'runs'), false).entries.length).toBe(0)
  })
})

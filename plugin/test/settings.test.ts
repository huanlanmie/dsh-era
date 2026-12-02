import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildRunEnv } from '../src/index.ts'
import { resolveLocalPythonBin } from '../src/registry.ts'
import { EraSettingsStore, SettingsError, defaultSettings } from '../src/settings.ts'
import type { EraSettings, TargetConfig } from '../src/wire.ts'

const SEED: EraSettings = { ...defaultSettings(), defaultTarget: 'local' }

function target(name: string): TargetConfig {
  return { name, kind: 'ssh', serviceUrl: `http://127.0.0.1:18766`, sshHost: name, remotePort: 18765, localPort: 18766, sshArgs: [], pythonBin: '', tasksDir: '', userTasksDir: '', runsDir: '', logDir: '' }
}

function fresh(): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), 'era-settings-'))
  return { dir, file: join(dir, 'settings.json') }
}

describe('the settings store', () => {
  it('writes the seed the first time, so the migration off the row config happens once', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    expect(store.recovered).toBeNull()
    expect(store.get()).toEqual(SEED)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(SEED)
    store.update({ pollMs: 1000 })
    // A later start with a different row config does not overwrite what was saved.
    const again = new EraSettingsStore(file, () => ({ ...SEED, pollMs: 9999 }))
    expect(again.get().pollMs).toBe(1000)
    expect(again.recovered).toBeNull()
  })

  it('validates the whole settings on every update and never shows the stored key', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    expect(() => store.update({ pollMs: 1 })).toThrow(SettingsError)
    expect(() => store.update({ pollMs: 1 })).toThrow(/pollMs/)
    expect(store.get().pollMs).toBe(2500)

    const saved = store.update({ generator: { kind: 'openai', model: 'm', baseUrl: 'https://x/v1' } }, 'sk-secret')
    expect(saved.generator.apiKey).toBe('sk-secret')
    expect(JSON.stringify(store.view(() => undefined))).not.toContain('sk-secret')
    expect(store.view(() => undefined)).toMatchObject({ apiKeyStored: true, apiKeyFromEnv: false })
    expect(store.view(() => undefined).generator).not.toHaveProperty('apiKey')

    // undefined keeps the stored key, '' forgets it
    store.update({ pollMs: 3000 })
    expect(store.get().generator.apiKey).toBe('sk-secret')
    store.update({}, '')
    expect(store.get().generator.apiKey).toBe('')
    expect(store.view(() => undefined).apiKeyStored).toBe(false)

    // A key that lives in the environment is reported, never shown
    const shown = store.view((name) => (name === 'ERA_LLM_API_KEY' ? 'sk-from-env' : undefined))
    expect(shown.apiKeyFromEnv).toBe(true)
    expect(JSON.stringify(shown)).not.toContain('sk-from-env')

    // A rejected update changes nothing on disk
    const before = readFileSync(file, 'utf8')
    expect(() => store.update({ generator: { temperature: 5 } })).toThrow(/temperature/)
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('refuses duplicate target names and repairs a dangling default target', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    expect(() => store.update({ targets: [target('a'), target('a')] })).toThrow(/duplicate execution target name: "a"/)
    store.update({ targets: [target('a'), target('b')], defaultTarget: 'gone' })
    expect(store.get().defaultTarget).toBe('a')
    store.update({ targets: [target('b')], defaultTarget: 'a' })
    expect(store.get().defaultTarget).toBe('b')
  })

  it('notifies subscribers of saves only, and keeps the previous good copy as the backup', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    let notified = 0
    const unsubscribe = store.subscribe(() => {
      notified += 1
    })
    store.update({ pollMs: 1000 })
    store.update({ pollMs: 1500 })
    unsubscribe()
    store.update({ pollMs: 2000 })
    expect(notified).toBe(2)
    expect(JSON.parse(readFileSync(file, 'utf8')).pollMs).toBe(2000)
    expect(JSON.parse(readFileSync(`${file}.bak`, 'utf8')).pollMs).toBe(1500)
  })

  it('restores the previous save from the backup when the file is corrupt, and keeps that backup good', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => SEED)
    store.update({ pollMs: 1000 })
    store.update({ pollMs: 1500 })
    writeFileSync(file, '{ not json')
    const recovered = new EraSettingsStore(file, () => ({ ...SEED, pollMs: 9999 }))
    // The backup is the copy before the last save, so that is what comes back.
    expect(recovered.get().pollMs).toBe(1000)
    expect(recovered.recovered).toContain('.bak')
    // The restored copy is in place and the corrupt one did not replace the backup.
    expect(JSON.parse(readFileSync(file, 'utf8')).pollMs).toBe(1000)
    expect(JSON.parse(readFileSync(`${file}.bak`, 'utf8')).pollMs).toBe(1000)
  })

  it('starts from the seed when nothing can be read, keeping the unreadable file beside it', () => {
    const { dir, file } = fresh()
    writeFileSync(file, '{ not json')
    writeFileSync(`${file}.bak`, '{ also not json')
    const reset = new EraSettingsStore(file, () => ({ ...SEED, pollMs: 4321 }))
    expect(reset.get().pollMs).toBe(4321)
    expect(reset.recovered).toContain('reset to defaults')
    expect(readFileSync(`${file}.corrupt`, 'utf8')).toBe('{ not json')
    expect(readdirSync(dir).sort()).toEqual(['settings.json', 'settings.json.bak', 'settings.json.corrupt'])
  })

  it('falls back to built-in defaults when the row config is not valid settings', () => {
    const { file } = fresh()
    const store = new EraSettingsStore(file, () => ({ ...SEED, pollMs: 1 }))
    expect(store.get()).toEqual(defaultSettings())
    expect(store.recovered).toContain('built-in defaults')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(defaultSettings())
  })
})

describe('out-of-the-box local fallbacks', () => {
  it('resolves repo python/.venv era launcher when PATH has no era', () => {
    const { dir } = fresh()
    const winBin = join(dir, 'python', '.venv', 'Scripts', 'era.exe')
    const posixBin = join(dir, 'python', '.venv', 'bin', 'era')
    mkdirSync(join(dir, 'python', '.venv', 'Scripts'), { recursive: true })
    mkdirSync(join(dir, 'python', '.venv', 'bin'), { recursive: true })
    writeFileSync(winBin, '')
    writeFileSync(posixBin, '')

    expect(resolveLocalPythonBin('', dir, 'win32', () => false)).toBe(winBin)
    expect(resolveLocalPythonBin('era', dir, 'linux', () => false)).toBe(posixBin)
    // PATH takes priority when era is globally available.
    expect(resolveLocalPythonBin('', dir, 'linux', () => true)).toBe('era')
    // Explicit user path is always preserved.
    expect(resolveLocalPythonBin('/custom/era', dir, 'linux', () => true)).toBe('/custom/era')
  })

  it('falls back to bundled examples/scripted for local scripted runs when empty', () => {
    const gen = defaultSettings().generator
    expect(buildRunEnv(gen, () => undefined, true, '/repo/examples/scripted')).toEqual({
      ERA_GENERATOR: 'scripted',
      ERA_SCRIPTED_PROGRAMS: '/repo/examples/scripted',
    })
    // Explicit scriptedPrograms wins over the fallback.
    expect(buildRunEnv({ ...gen, scriptedPrograms: '/my/scripts' }, () => undefined, true, '/repo/examples/scripted')).toEqual({
      ERA_GENERATOR: 'scripted',
      ERA_SCRIPTED_PROGRAMS: '/my/scripts',
    })
    // Remote targets ignore local scripted directories (servers use the deployed copy).
    expect(buildRunEnv(gen, () => undefined, false, '/repo/examples/scripted')).toEqual({
      ERA_GENERATOR: 'scripted',
    })
  })
})

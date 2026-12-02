/**
 * The settings store: everything the dashboard can change, persisted by the host half.
 *
 * One JSON file, validated as a whole on every write, replaced atomically; the previous good
 * copy is kept as `.bak` and used when the file is ever found corrupt. The row config in
 * `cordis.patch.yml` only seeds the store the first time (migration), so editing YAML and
 * restarting is no longer the way to change anything.
 *
 * Two secrets may live here, by the user's explicit choice: the model API key (instead of an
 * environment variable) and the ssh passwords of servers whose "save password" is ticked; the
 * file is written with owner-only permissions where the platform supports it. Neither is ever
 * shown again; a password the user did not tick is kept in memory for the session only.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import {
  EraSettings as EraSettingsSchema,
  type EraSettings,
  type EraSettingsView,
  type TargetConfig as TargetConfigWire,
} from './wire.ts'

export class SettingsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SettingsError'
  }
}

export class EraSettingsStore {
  private current: EraSettings
  /** Passwords the user chose not to save, by target name; gone when DSH exits. */
  private readonly session = new Map<string, string>()
  /** Targets whose password the last update replaced (the tunnel must be restarted for them). */
  private passwordChanges: ReadonlySet<string> = new Set()
  private readonly listeners = new Set<() => void>()
  /** Set when the file was unreadable and a fallback (backup or seed) was used. */
  recovered: string | null = null

  constructor(
    readonly file: string,
    seed: () => EraSettings,
  ) {
    this.current = this.load(seed)
  }

  private load(seed: () => EraSettings): EraSettings {
    const fromFile = (path: string): EraSettings | null => {
      if (!existsSync(path)) return null
      try {
        return EraSettingsSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
      } catch (error) {
        this.recovered = `${path} is not a valid settings file: ${error instanceof Error ? error.message : String(error)}`
        return null
      }
    }
    const loaded = fromFile(this.file)
    if (loaded !== null) {
      this.recovered = null
      return loaded
    }
    const backup = fromFile(`${this.file}.bak`)
    if (backup !== null) {
      this.recovered = `${this.recovered ?? 'settings unreadable'} — restored from ${this.file}.bak`
      this.replace(backup)
      return backup
    }
    // Nothing usable anywhere. An unreadable file may still hold keys and servers the user
    // typed, so it is kept beside the new one instead of being overwritten.
    if (existsSync(this.file)) {
      renameSync(this.file, `${this.file}.corrupt`)
      this.recovered = `${this.recovered ?? 'settings unreadable'} — reset to defaults (kept as ${basename(this.file)}.corrupt)`
    }
    const seeded = EraSettingsSchema.safeParse(seed())
    if (!seeded.success) {
      this.recovered = `${this.recovered ? `${this.recovered}; ` : ''}the row config is not valid settings (${seeded.error.issues[0]?.message ?? 'invalid'}) — built-in defaults`
      return this.replace(defaultSettings())
    }
    return this.replace(seeded.data)
  }

  get(): EraSettings {
    return this.current
  }

  /** The settings as the browser half may see them: never a stored key or password. */
  view(keyFromEnv: (name: string) => string | undefined): EraSettingsView {
    const { apiKey, ...generator } = this.current.generator
    const { targets, ...rest } = this.current
    return {
      ...rest,
      generator,
      targets: targets.map((target) => {
        const { password: _password, ...shown } = target
        return { ...shown, hasPassword: this.passwordOf(target) !== '' }
      }),
      apiKeyStored: apiKey !== '',
      apiKeyFromEnv: (keyFromEnv(this.current.generator.apiKeyEnv) ?? '') !== '',
    }
  }

  /** The password to reach a target with: the saved one, or the one given for this session only. */
  passwordOf(target: TargetConfigWire): string {
    return target.password !== undefined && target.password !== '' ? target.password : (this.session.get(target.name) ?? '')
  }

  /**
   * Applies a patch (nested objects replaced whole) and persists the result.
   * `apiKey`: undefined keeps the stored key, an empty string forgets it, anything else stores it.
   * `passwords`, by target name, work the same way for a target's ssh password; a target the
   * map leaves out keeps whatever it had. A password is written to the file only when the
   * target says `savePassword` (the default); otherwise it lives in memory for this session.
   */
  update(
    patch: Partial<Omit<EraSettings, 'generator'>> & { generator?: Partial<EraSettings['generator']> },
    apiKey?: string,
    passwords: Record<string, string> = {},
  ): EraSettings {
    const nextGenerator = { ...this.current.generator, ...(patch.generator ?? {}) }
    if (apiKey === '') nextGenerator.apiKey = ''
    else if (apiKey !== undefined) nextGenerator.apiKey = apiKey
    const before = new Map(this.current.targets.map((target) => [target.name, target]))
    const replaced = new Set<string>()
    const targets = patch.targets?.map((target) => {
      const typed = passwords[target.name] ?? target.password
      const effective = typed !== undefined ? typed : before.has(target.name) ? this.passwordOf(before.get(target.name)!) : ''
      const save = target.savePassword !== false
      const { password: _typed, savePassword: _flag, ...rest } = target
      if (typed !== undefined) replaced.add(target.name)
      if (save) this.session.delete(target.name)
      else if (effective !== '') this.session.set(target.name, effective)
      else this.session.delete(target.name)
      return { ...rest, password: save ? effective : '', savePassword: save }
    })
    for (const name of [...this.session.keys()]) {
      if (!targets?.some((target) => target.name === name)) this.session.delete(name)
    }
    const candidate = { ...this.current, ...patch, ...(targets ? { targets } : {}), generator: nextGenerator }
    const parsed = EraSettingsSchema.safeParse(candidate)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new SettingsError(`invalid settings${issue ? ` at ${issue.path.join('.')}: ${issue.message}` : ''}`)
    }
    const names = new Set<string>()
    for (const target of parsed.data.targets) {
      if (names.has(target.name)) throw new SettingsError(`duplicate execution target name: "${target.name}"`)
      names.add(target.name)
    }
    if (parsed.data.targets.length > 0 && !names.has(parsed.data.defaultTarget)) {
      parsed.data.defaultTarget = parsed.data.targets[0]?.name ?? ''
    }
    this.write(parsed.data)
    this.current = parsed.data
    this.passwordChanges = replaced
    for (const listener of [...this.listeners]) listener()
    return this.current
  }

  /** The targets whose password the last update replaced; reading clears the list. */
  takePasswordChanges(): ReadonlySet<string> {
    const changed = this.passwordChanges
    this.passwordChanges = new Set()
    return changed
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private write(next: EraSettings): void {
    if (existsSync(this.file)) {
      try {
        copyFileSync(this.file, `${this.file}.bak`)
      } catch {
        // A missing backup is not a reason to refuse the save.
      }
    }
    this.replace(next)
  }

  /** Puts `next` in place atomically, without touching the backup. */
  private replace(next: EraSettings): EraSettings {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 })
    renameSync(tmp, this.file)
    return next
  }
}

/** What the store falls back to when there is nothing to migrate and nothing to restore. */
export function defaultSettings(): EraSettings {
  return {
    pollMs: 2500,
    tokenEnv: 'ERA_SERVICE_TOKEN',
    toolsEnabled: true,
    defaultTarget: '',
    generator: { kind: 'scripted', model: '', baseUrl: '', apiKeyEnv: 'ERA_LLM_API_KEY', apiKey: '', temperature: 0.7, scriptedPrograms: '' },
    targets: [],
  }
}

/** True when two target definitions mean the same thing (no reconnect needed). */
export function sameTarget(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function fileExists(path: string): boolean {
  return existsSync(path) && statSync(path).isFile()
}

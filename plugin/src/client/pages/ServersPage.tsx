import type { ReactElement } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { TargetConfig, TargetDefaults, TargetKind, TargetStatus, TargetTestReport } from '../../wire.ts'
import { Field } from '../components/Field.tsx'
import { PathField } from '../components/PathField.tsx'
import { gpuSummary } from '../format.ts'
import type { PageProps } from '../EraPanel.tsx'
import styles from '../EraPanel.module.css'

const FIRST_SERVICE_PORT = 18765
const FIRST_TUNNEL_PORT = 18766

const KINDS: ReadonlyArray<{ id: TargetKind; label: 'kind_local' | 'kind_ssh' | 'kind_url'; help: 'kindHelp_local' | 'kindHelp_ssh' | 'kindHelp_url' }> = [
  { id: 'local', label: 'kind_local', help: 'kindHelp_local' },
  { id: 'ssh', label: 'kind_ssh', help: 'kindHelp_ssh' },
  { id: 'url', label: 'kind_url', help: 'kindHelp_url' },
]

export type DraftProblem = 'nameRequired' | 'nameDuplicate' | 'sshHostRequired' | 'addressInvalid'

/** Ports a target definition uses: its service port and its tunnel port. */
function portsOf(target: TargetConfig): number[] {
  const ports = [target.localPort]
  try {
    ports.push(Number(new URL(target.serviceUrl).port || '80'))
  } catch {
    // An address that does not parse claims no port.
  }
  return ports
}

/** A fresh draft of a given kind, with ports no existing target uses. */
export function newTarget(kind: TargetKind, existing: readonly TargetConfig[]): TargetConfig {
  const taken = new Set<number>()
  for (const target of existing) for (const port of portsOf(target)) taken.add(port)
  const free = (start: number): number => {
    let port = start
    while (taken.has(port)) port += 1
    taken.add(port)
    return port
  }
  const tunnelPort = free(FIRST_TUNNEL_PORT)
  const servicePort = kind === 'local' ? free(FIRST_SERVICE_PORT) : tunnelPort
  return {
    name: '',
    kind,
    serviceUrl: `http://127.0.0.1:${servicePort}`,
    sshHost: '',
    remotePort: FIRST_SERVICE_PORT,
    localPort: tunnelPort,
    sshArgs: [],
    pythonBin: '',
    tasksDir: '',
    userTasksDir: '',
    runsDir: '',
    logDir: '',
  }
}

/** Splits extra ssh arguments on whitespace (quotes are not interpreted: none are needed here). */
export function splitArgs(text: string): string[] {
  return text.trim() === '' ? [] : text.trim().split(/\s+/)
}

/** The problem with the way a draft is reached (needed to test it), or null. */
export function addressProblem(draft: TargetConfig): 'sshHostRequired' | 'addressInvalid' | null {
  if (draft.kind === 'ssh' && draft.sshHost.trim() === '') return 'sshHostRequired'
  try {
    const url = new URL(draft.serviceUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'addressInvalid'
  } catch {
    return 'addressInvalid'
  }
  return null
}

/** The problem that keeps a draft from being saved, or null. */
export function draftProblem(draft: TargetConfig, others: readonly TargetConfig[]): DraftProblem | null {
  const name = draft.name.trim()
  if (name === '') return 'nameRequired'
  if (others.some((target) => target.name === name)) return 'nameDuplicate'
  return addressProblem(draft)
}

/** The address line of the server list. */
function addressOf(target: TargetConfig): string {
  if (target.kind === 'ssh') return `${target.sshHost}:${target.remotePort} → 127.0.0.1:${target.localPort}`
  // The launcher path of a local service is long; it is shown as a tooltip of the cell.
  if (target.kind === 'local') return target.serviceUrl
  return target.serviceUrl
}

interface Editor {
  /** Index in the saved list, or null for a new server. */
  index: number | null
  draft: TargetConfig
  /** Whether the saved server has a password (the password itself is never sent to the browser). */
  hasPassword: boolean
}

interface DeployView {
  name: string
  jobId: string
  lines: string[]
  done: boolean
  ok: boolean | null
}

/**
 * The execution servers: what is configured, whether it is reachable right now, what it has
 * (GPUs, queue, version), and the buttons that change any of it — all through the settings
 * store of the host half, so nothing here needs a restart.
 */
export function ServersPage({ api, t, targets, settings, report, notice, reload }: PageProps): ReactElement {
  const configs = settings?.targets ?? []
  const defaultTarget = settings?.defaultTarget ?? ''
  const localVersion = targets.find((target) => target.kind === 'local' && target.health)?.health?.version ?? null

  const [editor, setEditor] = useState<Editor | null>(null)
  const [advanced, setAdvanced] = useState(false)
  const [sshArgsText, setSshArgsText] = useState('')
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [test, setTest] = useState<{ name: string; report: TargetTestReport } | null>(null)
  const [deploy, setDeploy] = useState<DeployView | null>(null)
  // A password typed in the form; it goes to the host with the save (or the test) and is kept
  // nowhere else on this side. `forget` asks the host to drop the saved one.
  const [passwordInput, setPasswordInput] = useState('')
  const [forget, setForget] = useState(false)
  const [trusted, setTrusted] = useState(false)
  const [defaults, setDefaults] = useState<TargetDefaults | null>(null)

  // The deploy log is read by cursor once a second until the job says it is done.
  const jobId = deploy?.jobId
  useEffect(() => {
    if (jobId === undefined) return
    let since = 0
    let stopped = false
    const timer = setInterval(() => {
      void (async () => {
        try {
          const log = await api.jobLog(jobId, since)
          if (stopped) return
          since = log.until
          setDeploy((current) =>
            current === null || current.jobId !== jobId ? current : { ...current, lines: [...current.lines, ...log.lines], done: log.done, ok: log.ok },
          )
          if (log.done) {
            clearInterval(timer)
            void reload()
          }
        } catch (error) {
          if (stopped) return
          clearInterval(timer)
          report(error)
        }
      })()
    }, 1000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [api, jobId, reload, report])

  const statusOf = (name: string): TargetStatus | undefined => targets.find((target) => target.name === name)

  const openNew = () => {
    setAdvanced(false)
    setSshArgsText('')
    setTest(null)
    setPasswordInput('')
    setForget(false)
    setTrusted(false)
    setEditor({ index: null, draft: newTarget('ssh', configs), hasPassword: false })
  }

  const openEdit = (index: number) => {
    const saved = configs[index]
    if (saved === undefined) return
    const { hasPassword = false, ...draft } = saved
    const folders = [draft.tasksDir, draft.userTasksDir, draft.runsDir, draft.logDir]
    setAdvanced(folders.some((folder) => folder !== ''))
    setSshArgsText(draft.sshArgs.join(' '))
    setTest(null)
    setPasswordInput('')
    setForget(false)
    setTrusted(false)
    setEditor({ index, draft: { ...draft, password: undefined }, hasPassword })
  }

  // The hints under the folder fields say what "leave empty" means for this kind of server.
  const draftKind = editor?.draft.kind
  const draftFolders = editor === null ? '' : [editor.draft.tasksDir, editor.draft.userTasksDir, editor.draft.runsDir, editor.draft.logDir].join('\n')
  useEffect(() => {
    if (draftKind === undefined) return
    const current = editor?.draft
    if (current === undefined) return
    const controller = new AbortController()
    void api
      .targetDefaults(current, controller.signal)
      .then((value) => setDefaults(value))
      .catch(() => setDefaults(null))
    return () => controller.abort()
    // Only the kind and the folder fields decide the defaults; the name is for the log only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, draftKind, draftFolders]);

  const patchDraft = (patch: Partial<TargetConfig>) => {
    setEditor((current) => {
      if (current === null) return current
      return { ...current, draft: { ...current.draft, ...patch } }
    })
  }

  const changeKind = (kind: TargetKind) => {
    setEditor((current) => {
      if (current === null) return current
      // The fields of the new kind start at their defaults; what was typed is kept.
      const others = current.index === null ? configs : configs.filter((_, index) => index !== current.index)
      const fresh = newTarget(kind, others)
      return { ...current, draft: { ...fresh, name: current.draft.name, sshHost: current.draft.sshHost, pythonBin: current.draft.pythonBin, serviceUrl: current.draft.serviceUrl } }
    })
    setTest(null)
  }

  /** The draft as it would be saved (the argument list is edited as text); never the password. */
  const finished = (): TargetConfig | null => {
    if (editor === null) return null
    const { name, sshHost, serviceUrl } = editor.draft
    const { password: _typed, ...rest } = editor.draft
    return { ...rest, name: name.trim(), sshHost: sshHost.trim(), serviceUrl: serviceUrl.trim(), sshArgs: splitArgs(sshArgsText) }
  }

  /** The draft with the password typed in the form, for the host to log in with (tests, browsing). */
  const withPassword = (): TargetConfig | null => {
    const draft = finished()
    if (draft === null) return draft
    return passwordInput === '' ? draft : { ...draft, password: passwordInput }
  }

  const runTest = async (draft: TargetConfig) => {
    const problem = addressProblem(draft)
    if (problem !== null) {
      report(new Error(t(problem)))
      return
    }
    if (draft.auth === 'password' && draft.password === undefined && !editor?.hasPassword) {
      report(new Error(t('v_password')))
      return
    }
    setTesting(true)
    setTest(null)
    setTrusted(false)
    try {
      setTest({ name: draft.name === '' ? '—' : draft.name, report: await api.testTarget(draft) })
    } catch (error) {
      report(error)
    } finally {
      setTesting(false)
    }
  }

  /** First contact with a server: the user compared the fingerprint and ticked the box. */
  const trust = async () => {
    const draft = withPassword()
    const key = test?.report.hostKey
    if (draft === null || key === undefined || key === null) return
    try {
      await api.trustHostKey(draft.sshHost, key.line)
      setTrusted(true)
      await runTest(draft)
    } catch (error) {
      report(error)
    }
  }

  const save = async () => {
    const draft = finished()
    if (draft === null || editor === null) return
    const others = editor.index === null ? configs : configs.filter((_, index) => index !== editor.index)
    const problem = draftProblem(draft, others)
    if (problem !== null) {
      report(new Error(t(problem, { name: draft.name })))
      return
    }
    if (draft.auth === 'password' && passwordInput === '' && !editor.hasPassword) {
      report(new Error(t('v_password')))
      return
    }
    setSaving(true)
    try {
      const passwords: Record<string, string> = {}
      if (forget) passwords[draft.name] = ''
      else if (passwordInput !== '') passwords[draft.name] = passwordInput
      await api.saveSettings(
        { targets: editor.index === null ? [...configs, draft] : configs.map((target, index) => (index === editor.index ? draft : target)) },
        undefined,
        passwords,
      )
      setEditor(null)
      await reload()
      notice(t('saved'))
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  const makeDefault = async (name: string) => {
    try {
      await api.saveSettings({ defaultTarget: name })
      await reload()
    } catch (error) {
      report(error)
    }
  }

  /** Runs a server has going (running or queued); a server with runs is not removed. */
  const loadOf = (target: TargetConfig): number => {
    const health = statusOf(target.name)?.health
    return (health?.active_runs ?? 0) + (health?.queued_runs ?? 0)
  }

  const remove = async (target: TargetConfig) => {
    const load = loadOf(target)
    if (load > 0) {
      report(new Error(t('serverBusy', { name: target.name, n: load })))
      return
    }
    if (!globalThis.confirm(t('confirmDeleteServer', { name: target.name }))) return
    try {
      await api.saveSettings({ targets: configs.filter((item) => item.name !== target.name) })
      await reload()
    } catch (error) {
      report(error)
    }
  }

  const startDeploy = async (target: TargetConfig) => {
    if (!globalThis.confirm(t('confirmDeploy', { name: target.name }))) return
    try {
      const { jobId: id } = await api.deploy(target)
      setDeploy({ name: target.name, jobId: id, lines: [], done: false, ok: null })
    } catch (error) {
      report(error)
    }
  }

  const testExisting = async (target: TargetConfig) => {
    setTesting(true)
    setTest(null)
    setTrusted(false)
    try {
      setTest({ name: target.name, report: await api.testTarget(target) })
    } catch (error) {
      report(error)
    } finally {
      setTesting(false)
    }
  }

  const draft = editor?.draft ?? null
  const kindInfo = draft === null ? null : KINDS.find((kind) => kind.id === draft.kind) ?? null
  /** The password login asks for, and whether a saved one exists (shown as a hint, never the value). */
  const savedPassword = editor?.hasPassword ?? false
  const emptyHint = (key: keyof TargetDefaults): string => (defaults === null ? t('optionalHint') : t('defaultIs', { path: defaults[key] }))
  const browse = draft === null ? undefined : { draft: (withPassword() ?? draft) as TargetConfig }

  return (
    <>
      {deploy !== null && (
        <section className={styles.card} data-testid="era-deploy-log">
          <div className={styles.cardHeader}>
            <h3>{deploy.done ? (deploy.ok ? t('deployDone') : t('deployFailed')) : t('deploying', { name: deploy.name })}</h3>
            {deploy.done && (
              <button type="button" className={styles.link} onClick={() => setDeploy(null)}>
                {t('closeLog')}
              </button>
            )}
          </div>
          <div className={styles.muted}>{t('deployLog')}</div>
          <pre className={`${styles.pre} ${styles.preScroll} ${styles.deployLog}`}>{deploy.lines.join('\n') || t('loading')}</pre>
        </section>
      )}

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h3>{t('serversTitle')}</h3>
          {editor === null && (
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={openNew}>
              {t('addServer')}
            </button>
          )}
        </div>
        <p className={`${styles.muted} ${styles.intro}`}>{t('serversIntro')}</p>

        {editor !== null && draft !== null && (
          <div className={styles.editor} data-testid="era-server-editor">
            <div className={styles.form}>
              <Field label={t('serverKind')} hint={kindInfo ? t(kindInfo.help) : undefined}>
                <select value={draft.kind} onChange={(event) => changeKind(event.target.value as TargetKind)}>
                  {KINDS.map((kind) => (
                    <option key={kind.id} value={kind.id}>
                      {t(kind.label)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('serverName')} hint={t('serverNameHint')}>
                <input value={draft.name} onChange={(event) => patchDraft({ name: event.target.value })} placeholder="gpu-server" autoFocus />
              </Field>
              {draft.kind === 'ssh' ? (
                <>
                  <Field label={t('sshHost')} hint={t('sshHostHint')}>
                    <input value={draft.sshHost} onChange={(event) => patchDraft({ sshHost: event.target.value })} placeholder="user@192.168.1.10" />
                  </Field>
                  <Field label={t('remotePort')}>
                    <input type="number" min={1} max={65_535} value={draft.remotePort} onChange={(event) => patchDraft({ remotePort: Number(event.target.value) })} />
                  </Field>
                  <Field label={t('localPort')}>
                    <input type="number" min={1024} max={65_535} value={draft.localPort} onChange={(event) => patchDraft({ localPort: Number(event.target.value) })} />
                  </Field>
                  <Field label={t('sshArgs')} hint={t('sshArgsHint')} wide>
                    <input value={sshArgsText} onChange={(event) => setSshArgsText(event.target.value)} placeholder="-i ~/.ssh/id_ed25519 -p 22" />
                  </Field>
                  <Field label={t('authMethod')} wide>
                    <select value={draft.auth ?? 'key'} onChange={(event) => patchDraft({ auth: event.target.value === 'password' ? 'password' : 'key', savePassword: event.target.value === 'password' ? (draft.savePassword ?? true) : undefined })}>
                      <option value="key">{t('auth_key')}</option>
                      <option value="password">{t('auth_password')}</option>
                    </select>
                    <span className={styles.hint}>{draft.auth === 'password' ? t('authPasswordHint') : t('authKeyHint')}</span>
                  </Field>
                  {draft.auth === 'password' && (
                    <>
                      <Field
                        label={t('sshPassword')}
                        hint={
                          savedPassword && passwordInput === ''
                            ? t('passwordStored')
                            : (draft.savePassword === false ? t('passwordSessionHint') : t('passwordFileHint'))
                        }
                        wide
                      >
                        <span className={styles.pathField}>
                          <input
                            type="password"
                            value={passwordInput}
                            onChange={(event) => {
                              setPasswordInput(event.target.value)
                              setForget(false)
                            }}
                            placeholder={savedPassword ? '••••••••' : ''}
                            autoComplete="new-password"
                          />
                          {savedPassword && passwordInput === '' && (
                            <button type="button" className={styles.button} onClick={() => setForget(true)} disabled={forget}>
                              {forget ? t('passwordForgotten') : t('forgetPassword')}
                            </button>
                          )}
                        </span>
                      </Field>
                      <Field label={t('savePassword')}>
                        <select value={draft.savePassword === false ? '0' : '1'} onChange={(event) => patchDraft({ savePassword: event.target.value === '1' })}>
                          <option value="1">{t('passwordSaveFile')}</option>
                          <option value="0">{t('passwordSaveSession')}</option>
                        </select>
                      </Field>
                    </>
                  )}
                </>
              ) : (
                <>
                  <Field label={t('serverAddress')} hint={draft.kind === 'local' ? t('serverAddressHint_local') : undefined} wide>
                    <input value={draft.serviceUrl} onChange={(event) => patchDraft({ serviceUrl: event.target.value })} placeholder="http://127.0.0.1:18765" />
                  </Field>
                  {draft.kind === 'local' && (
                    <PathField
                      t={t}
                      label={t('pythonBin')}
                      hint={t('pythonBinHint')}
                      mode="file"
                      value={draft.pythonBin}
                      onChange={(pythonBin) => patchDraft({ pythonBin })}
                      target={browse}
                      placeholder="C:\\path\\to\\dsh-era\\python\\.venv\\Scripts\\era.exe"
                    />
                  )}
                </>
              )}

              <div className={`${styles.fieldWide} ${styles.advancedToggle}`}>
                <button type="button" className={styles.link} onClick={() => setAdvanced((current) => !current)}>
                  {advanced ? '▾' : '▸'} {t('advanced')}
                </button>
              </div>
              {advanced && (
                <>
                  <PathField t={t} label={t('tasksDir')} hint={emptyHint('tasksDir')} value={draft.tasksDir} onChange={(tasksDir) => patchDraft({ tasksDir })} target={browse} />
                  <PathField t={t} label={t('userTasksDir')} hint={emptyHint('userTasksDir')} value={draft.userTasksDir} onChange={(userTasksDir) => patchDraft({ userTasksDir })} target={browse} />
                  <PathField t={t} label={t('runsDir')} hint={emptyHint('runsDir')} value={draft.runsDir} onChange={(runsDir) => patchDraft({ runsDir })} target={browse} />
                  <PathField t={t} label={t('logDir')} hint={emptyHint('logDir')} value={draft.logDir} onChange={(logDir) => patchDraft({ logDir })} target={browse} />
                </>
              )}
            </div>

            {test !== null && (
              <div className={`${styles.report} ${test.report.serviceOk ? styles.reportOk : test.report.hostKey ? styles.reportWarn : styles.reportError}`} data-testid="era-test-report">
                <div className={styles.reportTitle}>{t('testingReport')} · {test.name}</div>
                {test.report.messages.map((line, index) => (
                  <div key={index}>{line}</div>
                ))}
                {test.report.hostKey !== undefined && test.report.hostKey !== null && !test.report.serviceOk && (
                  <label className={styles.trustBox}>
                    <input type="checkbox" checked={trusted} onChange={(event) => !event.target.checked && setTrusted(false)} />
                    <span>
                      {t('trustHost', { fingerprint: test.report.hostKey.fingerprint })}
                      {!trusted && (
                        <button type="button" className={styles.link} onClick={() => void trust()}>
                          {t('trustAndRetest')}
                        </button>
                      )}
                    </span>
                  </label>
                )}
              </div>
            )}

            <div className={styles.actions}>
              <button type="button" className={styles.button} onClick={() => withPassword() !== null && void runTest(withPassword()!)} disabled={testing || saving}>
                {testing ? t('testing') : t('testConnection')}
              </button>
              <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void save()} disabled={testing || saving}>
                {t('save')}
              </button>
              <button
                type="button"
                className={styles.button}
                onClick={() => {
                  setEditor(null)
                  setTest(null)
                }}
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        )}

        {configs.length === 0 && editor === null && (
          <div className={`${styles.detailEmpty} ${styles.muted}`}>
            <p>{t('noServers')}</p>
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={openNew}>
              {t('addServer')}
            </button>
          </div>
        )}

        {configs.length > 0 && (
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="era-server-table">
              <thead>
                <tr>
                  <th>{t('serverName')}</th>
                  <th>{t('serverKind')}</th>
                  <th>{t('serverAddress')}</th>
                  <th>{t('status')}</th>
                  <th>{t('gpus')}</th>
                  <th>{t('load')}</th>
                  <th>{t('version')}</th>
                  <th aria-label={t('editServer')} />
                </tr>
              </thead>
              <tbody>
                {configs.map((target, index) => {
                  const status = statusOf(target.name)
                  const health = status?.health ?? null
                  const gpu = gpuSummary(health?.gpus ?? [])
                  const stale = health !== null && localVersion !== null && target.kind !== 'local' && health.version !== localVersion
                  return (
                    <tr key={target.name}>
                      <td>
                        <div className={styles.cellName}>
                          {target.name}
                          {target.name === defaultTarget && <span className={`${styles.badge} ${styles.badgeInfo}`}>{t('isDefault')}</span>}
                        </div>
                      </td>
                      <td className={styles.nowrap} title={t(KINDS.find((kind) => kind.id === target.kind)?.help ?? 'kindHelp_url')}>
                        {t(KINDS.find((kind) => kind.id === target.kind)?.label ?? 'kind_url')}
                      </td>
                      <td className={`${styles.mono} ${styles.cellAddress}`} title={target.kind === 'local' ? target.pythonBin === '' ? 'era' : target.pythonBin : undefined}>{addressOf(target)}</td>
                      <td>
                        <span className={styles.cellStatus}>
                          <span className={`${styles.dot} ${status?.online ? styles.dotOk : styles.dotError}`} aria-hidden="true" />
                          {status?.online ? t('online') : t('offline')}
                        </span>
                        {status?.detail && !status.online && <div className={`${styles.cellDetail} ${styles.errorText}`}>{status.detail}</div>}
                      </td>
                      <td className={styles.gpuCell}>
                        {gpu === null ? (
                          <span className={styles.muted}>{health ? t('noGpu') : '–'}</span>
                        ) : (
                          <span title={t('gpuLine', { name: gpu.names, used: gpu.usedGb, total: gpu.totalGb, util: gpu.util })}>
                            {gpu.names}
                            <div className={styles.muted}>
                              {gpu.usedGb} / {gpu.totalGb} GB · {gpu.util}%
                            </div>
                          </span>
                        )}
                      </td>
                      <td className={`${styles.muted} ${styles.nowrap}`}>{health ? t('queueSummary', { active: health.active_runs, queued: health.queued_runs }) : '–'}</td>
                      <td className={styles.nowrap}>
                        {health ? t('versionLine', { version: health.version }) : '–'}
                        {stale && <div className={styles.cellDetail}>{t('versionStale')}</div>}
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          {target.name !== defaultTarget && (
                            <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => void makeDefault(target.name)}>
                              {t('setDefault')}
                            </button>
                          )}
                          <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => void testExisting(target)} disabled={testing}>
                            {t('testConnection')}
                          </button>
                          {target.kind === 'ssh' && (
                            <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonPrimary}`} onClick={() => void startDeploy(target)} disabled={deploy !== null && !deploy.done}>
                              {t('deploy')}
                            </button>
                          )}
                          <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => openEdit(index)}>
                            {t('editServer')}
                          </button>
                          <button
                            type="button"
                            className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`}
                            onClick={() => void remove(target)}
                            disabled={loadOf(target) > 0}
                            title={loadOf(target) > 0 ? t('serverBusy', { name: target.name, n: loadOf(target) }) : undefined}
                          >
                            {t('deleteServer')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {test !== null && editor === null && (
          <div className={`${styles.report} ${test.report.serviceOk ? styles.reportOk : styles.reportWarn}`} data-testid="era-test-report">
            <div className={styles.reportTitle}>
              {t('testingReport')} · {test.name}
            </div>
            {test.report.messages.map((line, index) => (
              <div key={index}>{line}</div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}

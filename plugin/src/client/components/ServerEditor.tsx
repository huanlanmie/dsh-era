/**
 * The form that adds or changes a machine. It opens on one question — where — and each kind of
 * place asks only for what applies to it: a first SSH server for a name, a host and a login; its
 * ports, extra arguments and folders wait under "高级设置".
 *
 * A connection test says something about exactly what was tested. Change the host or the login
 * and the report is no longer shown as if it were about the form as it stands. The first time a
 * server is met its fingerprint is shown whole, with one action — to trust it and test again.
 * There is no box to tick, so there is no ticked box whose result can differ from the button's.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { EraApi } from '../api.ts'
import type { TargetConfig, TargetDefaults, TargetKind, TargetTestReport } from '../../wire.ts'
import type { Translate } from '../locales.ts'
import { addressProblem, checkingNow, connectionKey, draftProblem, newTarget, splitArgs, type SshTarget } from '../serverform.ts'
import { Field } from './Field.tsx'
import { PathField } from './PathField.tsx'
import { NumberInput, SelectInput, TextInput } from './controls.tsx'
import styles from '../EraPanel.module.css'

export const KINDS: ReadonlyArray<{ id: TargetKind; label: 'kind_local' | 'kind_ssh' | 'kind_url'; help: 'kindHelp_local' | 'kindHelp_ssh' | 'kindHelp_url' }> = [
  { id: 'local', label: 'kind_local', help: 'kindHelp_local' },
  { id: 'ssh', label: 'kind_ssh', help: 'kindHelp_ssh' },
  { id: 'url', label: 'kind_url', help: 'kindHelp_url' },
]

/** A fault of the form, under the field it is about. */
type Faults = Partial<Record<'name' | 'host' | 'address' | 'password', string>>

const FIELD_OF: Record<'nameRequired' | 'nameDuplicate', 'name'> = { nameRequired: 'name', nameDuplicate: 'name' }

export function ServerEditor({
  api,
  t,
  configs,
  /** The saved server being changed; null for a new one. */
  saved,
  /** Whether the saved server has a password (the password itself never reaches the browser). */
  hasPassword,
  kind,
  /** "保存并使用": the page that asked for this machine takes the user back once it is saved. */
  useAfterSave,
  onSaved,
  onCancel,
  onPreview,
  report,
}: {
  api: EraApi
  t: Translate
  /** Every saved server, to keep this one's name and ports apart from theirs. */
  configs: readonly TargetConfig[]
  saved: TargetConfig | null
  hasPassword: boolean
  kind: TargetKind
  useAfterSave: boolean
  /** After the host has stored the server; `name` is what it was saved as. */
  onSaved: (name: string) => Promise<void>
  onCancel: () => void
  /** Shows what a deploy would do to the saved server. */
  onPreview: (target: SshTarget) => void
  report: (error: unknown) => void
}): ReactElement {
  const others = saved === null ? configs : configs.filter((target) => target !== saved)
  const [draft, setDraft] = useState<TargetConfig>(() => (saved === null ? newTarget(kind, others) : { ...saved, password: undefined }))
  const [args, setArgs] = useState(saved?.sshArgs.join(' ') ?? '')
  const foldersSet = [draft.tasksDir, draft.userTasksDir, draft.runsDir, draft.logDir].some((folder) => folder !== '')
  const [advanced, setAdvanced] = useState(foldersSet)
  // A password typed in the form; it goes to the host with the save (or a test) and is kept
  // nowhere else on this side. `forget` asks the host to drop the saved one.
  const [password, setPassword] = useState('')
  const [forget, setForget] = useState(false)
  const [testing, setTesting] = useState(false)
  const [trusting, setTrusting] = useState(false)
  const [test, setTest] = useState<{ key: string; report: TargetTestReport } | null>(null)
  const [faults, setFaults] = useState<Faults>({})
  const [saving, setSaving] = useState(false)
  const [defaults, setDefaults] = useState<TargetDefaults | null>(null)
  const trustButton = useRef<HTMLButtonElement>(null)

  // The hints under the folder fields say what "leave empty" means for this kind of server.
  const foldersKey = `${draft.kind}\n${draft.tasksDir}\n${draft.userTasksDir}\n${draft.runsDir}\n${draft.logDir}`
  useEffect(() => {
    const controller = new AbortController()
    void api
      .targetDefaults({ ...draft, password: undefined }, controller.signal)
      .then((value) => setDefaults(value))
      .catch(() => setDefaults(null))
    return () => controller.abort()
    // Only the kind and the folder fields decide the defaults; the name is for the log only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, foldersKey])

  /** The draft as it would be saved (the argument list is edited as text); never the password. */
  const finished = (): TargetConfig => ({ ...draft, name: draft.name.trim(), sshHost: draft.sshHost.trim(), serviceUrl: draft.serviceUrl.trim(), sshArgs: splitArgs(args), password: undefined })
  /** The draft with the password typed in the form, for the host to log in with (tests, browsing). */
  const withPassword = (): TargetConfig => {
    const plain = finished()
    return password === '' ? plain : { ...plain, password }
  }
  const browse = { draft: withPassword() }

  const patch = (change: Partial<TargetConfig>): void => {
    setDraft((current) => ({ ...current, ...change }))
    // What was wrong with a field is re-judged when it is left or the form is sent again.
    setFaults({})
  }

  const changeKind = (next: TargetKind): void => {
    if (next === draft.kind) return
    // The fields of the new kind start at their defaults; what was typed about the place is kept.
    const fresh = newTarget(next, others)
    setDraft({ ...fresh, name: draft.name, sshHost: draft.sshHost, pythonBin: draft.pythonBin })
    setFaults({})
  }

  const problemsOf = (candidate: TargetConfig): Faults => {
    const found: Faults = {}
    const problem = draftProblem(candidate, others)
    if (problem === 'nameRequired') found.name = t('nameRequired')
    else if (problem === 'nameDuplicate') found.name = t('nameDuplicate', { name: candidate.name })
    else if (problem === 'sshHostRequired') found.host = t('sshHostRequired')
    else if (problem === 'addressInvalid') found.address = t('addressInvalid')
    else if (candidate.auth === 'password' && password === '' && !hasPassword) found.password = t('v_password')
    return found
  }

  /** Says what is wrong where, and puts the focus on the first field that is. */
  const showFaults = (found: Faults): boolean => {
    setFaults(found)
    const first = (['name', 'host', 'address', 'password'] as const).find((field) => found[field] !== undefined)
    if (first === undefined) return false
    globalThis.document?.getElementById(`era-server-${first}`)?.focus()
    return true
  }

  const runTest = async (): Promise<void> => {
    const candidate = withPassword()
    if (addressProblem(candidate) === 'sshHostRequired' || (candidate.auth === 'password' && password === '' && !hasPassword)) {
      showFaults(problemsOf(finished()))
      return
    }
    setTesting(true)
    setTest(null)
    try {
      const answer = await api.testTarget(candidate)
      setTest({ key: connectionKey(candidate, args, password), report: answer })
    } catch (error) {
      report(error)
    } finally {
      setTesting(false)
    }
  }

  /** First contact with a server: one action, after the user compared the fingerprint. */
  const trust = async (): Promise<void> => {
    const line = shown?.hostKey?.line
    if (line === undefined) return
    setTrusting(true)
    try {
      await api.trustHostKey(draft.sshHost.trim(), line)
      await runTest()
    } catch (error) {
      report(error)
    } finally {
      setTrusting(false)
    }
  }

  const save = async (): Promise<void> => {
    const candidate = finished()
    if (showFaults(problemsOf(candidate))) return
    setSaving(true)
    try {
      const passwords: Record<string, string> = {}
      if (forget) passwords[candidate.name] = ''
      else if (candidate.auth === 'password' && password !== '') passwords[candidate.name] = password
      await api.saveSettings({ targets: saved === null ? [...configs, candidate] : configs.map((target) => (target === saved ? candidate : target)) }, undefined, passwords)
      await onSaved(candidate.name)
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  // A report counts only for the form as it was tested: another host or login, and it is gone.
  const key = connectionKey(draft, args, password)
  const shown = test !== null && test.key === key ? test.report : null
  const needsTrust = shown !== null && shown.hostKey !== undefined && shown.hostKey !== null && !shown.serviceOk

  // The one decision the first contact asks for gets the focus: nothing else can go on before it.
  useEffect(() => {
    if (needsTrust) trustButton.current?.focus()
  }, [needsTrust])
  const emptyHint = (field: keyof TargetDefaults): string => (defaults === null ? t('optionalHint') : t('defaultIs', { path: defaults[field] }))
  const faultId = (field: keyof Faults): string => `era-server-${field}`
  const ssh = draft.kind === 'ssh'

  return (
    <form
      className={styles.compose}
      data-testid="era-server-editor"
      noValidate
      onSubmit={(event) => event.preventDefault()}
      aria-busy={testing || saving || trusting}
    >
      <h2 className={styles.editorTitle}>{saved === null ? t('addServer') : `${t('editServer')} · ${saved.name}`}</h2>

      <fieldset className={styles.choice}>
        <legend className={styles.fieldLabel}>{t('chooseLocation')}</legend>
        <div className={styles.choiceRow}>
          {KINDS.map((item) => (
            <label key={item.id} className={`${styles.choiceOption} ${draft.kind === item.id ? styles.choiceOn : ''}`}>
              <input type="radio" name="era-server-kind" value={item.id} checked={draft.kind === item.id} onChange={() => changeKind(item.id)} />
              <span>
                <strong>{t(item.label)}</strong>
                <small>{t(item.help)}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={styles.form}>
        <Field label={t('serverName')} hint={t('serverNameHint')} error={faults.name} id={faultId('name')}>
          <TextInput value={draft.name} onChange={(event) => patch({ name: event.target.value })} placeholder={t('serverNameExample')} autoComplete="off" maxLength={80} />
        </Field>

        {ssh ? (
          <>
            <Field label={t('sshHost')} hint={t('sshHostHint')} error={faults.host} id={faultId('host')}>
              <TextInput value={draft.sshHost} onChange={(event) => patch({ sshHost: event.target.value })} placeholder="user@192.168.1.10" autoComplete="off" />
            </Field>
            <Field label={t('authMethod')} hint={draft.auth === 'password' ? t('authPasswordHint') : t('authKeyHint')}>
              <SelectInput
                value={draft.auth ?? 'key'}
                onChange={(event) => patch({ auth: event.target.value === 'password' ? 'password' : 'key', savePassword: event.target.value === 'password' ? (draft.savePassword ?? true) : undefined })}
              >
                <option value="key">{t('auth_key')}</option>
                <option value="password">{t('auth_password')}</option>
              </SelectInput>
            </Field>
            {draft.auth === 'password' && (
              <>
                <Field
                  label={t('sshPassword')}
                  hint={hasPassword && password === '' ? t('passwordStored') : (draft.savePassword === false ? t('passwordSessionHint') : t('passwordFileHint'))}
                  error={faults.password}
                  id={faultId('password')}
                  wide
                >
                  <span className={styles.pathField}>
                    <TextInput
                      type="password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value)
                        setForget(false)
                      }}
                      placeholder={hasPassword ? '••••••••' : ''}
                      autoComplete="new-password"
                    />
                    {hasPassword && password === '' && (
                      <button type="button" className={styles.button} onClick={() => setForget(true)} disabled={forget}>
                        {forget ? t('passwordForgotten') : t('forgetPassword')}
                      </button>
                    )}
                  </span>
                </Field>
                <Field label={t('savePassword')}>
                  <SelectInput value={draft.savePassword === false ? '0' : '1'} onChange={(event) => patch({ savePassword: event.target.value === '1' })}>
                    <option value="1">{t('passwordSaveFile')}</option>
                    <option value="0">{t('passwordSaveSession')}</option>
                  </SelectInput>
                </Field>
              </>
            )}
          </>
        ) : draft.kind === 'local' ? (
          <PathField
            t={t}
            label={t('pythonBin')}
            hint={t('pythonBinHint')}
            mode="file"
            value={draft.pythonBin}
            onChange={(pythonBin) => patch({ pythonBin })}
            target={browse}
            placeholder="era"
            buttonLabel={t('pickFileOn', { name: t('kind_local') })}
          />
        ) : (
          // A service that already runs elsewhere: its address is all there is to know.
          <>
            <Field label={t('serverAddress')} error={faults.address} id={faultId('address')} wide>
              <TextInput value={draft.serviceUrl} onChange={(event) => patch({ serviceUrl: event.target.value })} placeholder="http://10.0.0.8:18765" />
            </Field>
            <p className={`${styles.muted} ${styles.fieldWide}`}>{t('urlOnlyConnect')}</p>
          </>
        )}
      </div>

      {/* An address that is only reached has nothing to configure beyond that. */}
      {draft.kind !== 'url' && (
      <div className={styles.advancedToggle}>
        <button type="button" className={styles.link} onClick={() => setAdvanced((current) => !current)} aria-expanded={advanced}>
          {advanced ? '▾' : '▸'} {t('advanced')}
        </button>
      </div>
      )}
      {draft.kind !== 'url' && advanced && (
        <div className={styles.form}>
          {ssh ? (
            <>
              <Field label={t('remotePort')} hint={t('remotePortHint')}>
                <NumberInput min={1} max={65_535} value={draft.remotePort} onChange={(event) => patch({ remotePort: Number(event.target.value) })} />
              </Field>
              <Field label={t('localPort')} hint={t('localPortHint')}>
                <NumberInput min={1024} max={65_535} value={draft.localPort} onChange={(event) => patch({ localPort: Number(event.target.value) })} />
              </Field>
              <Field label={t('sshArgs')} hint={t('sshArgsHint')} wide>
                <TextInput value={args} onChange={(event) => setArgs(event.target.value)} placeholder="-i ~/.ssh/id_ed25519 -p 22" />
              </Field>
            </>
          ) : (
            <Field label={t('serverAddress')} hint={t('serverAddressHint_local')} error={faults.address} id={faultId('address')} wide>
              <TextInput value={draft.serviceUrl} onChange={(event) => patch({ serviceUrl: event.target.value })} placeholder="http://127.0.0.1:18765" />
            </Field>
          )}
          <PathField t={t} label={t('tasksDir')} hint={emptyHint('tasksDir')} value={draft.tasksDir} onChange={(tasksDir) => patch({ tasksDir })} target={browse} />
          <PathField t={t} label={t('userTasksDir')} hint={emptyHint('userTasksDir')} value={draft.userTasksDir} onChange={(userTasksDir) => patch({ userTasksDir })} target={browse} />
          <PathField t={t} label={t('runsDir')} hint={emptyHint('runsDir')} value={draft.runsDir} onChange={(runsDir) => patch({ runsDir })} target={browse} />
          <PathField t={t} label={t('logDir')} hint={emptyHint('logDir')} value={draft.logDir} onChange={(logDir) => patch({ logDir })} target={browse} />
        </div>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={() => void runTest()} disabled={testing || saving || trusting} data-testid="era-test-server">
          {testing ? t('testing') : t('testConnection')}
        </button>
      </div>
      {testing && (
        <p className={`${styles.muted} ${styles.tiny}`} role="status">
          {t(checkingNow(draft.kind, draft), { host: draft.sshHost || t('thisServer'), url: draft.serviceUrl })}
        </p>
      )}
      {shown !== null && (
        <div className={`${styles.report} ${shown.serviceOk ? styles.reportOk : needsTrust || shown.sshOk ? styles.reportWarn : styles.reportError}`} data-testid="era-test-report" aria-live="polite">
          <div className={styles.reportTitle}>{t('testingReport')}</div>
          {shown.messages.map((line, index) => (
            <div key={index}>{line}</div>
          ))}
          {needsTrust && (
            <div className={styles.fingerprint} data-testid="era-trust-host">
              <div>{t('trustHost')}</div>
              <code className={styles.mono}>{shown.hostKey?.fingerprint}</code>
              <button ref={trustButton} type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void trust()} disabled={trusting} data-testid="era-trust-and-retest">
                {trusting ? t('trusting') : t('trustAndRetest')}
              </button>
            </div>
          )}
          {!needsTrust && saved?.kind === 'ssh' && (!shown.serviceOk || shown.versionMatches === false) && (
            // Reached, but no service (or an older one): what a deploy would do is one look away.
            <div className={styles.row} data-testid="era-deploy-offer">
              <span>{shown.serviceOk ? t('serverHasOlder') : saved === null ? t('saveBeforeDeploy') : t('serviceNotDeployed')}</span>
              <button type="button" className={styles.button} onClick={() => onPreview({ ...saved, kind: 'ssh' })} data-testid="era-view-deploy">
                {t('viewDeploy')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className={`${styles.apart} ${styles.divider}`}>
        <button type="button" className={styles.link} onClick={onCancel}>
          {saved === null ? t('backToServers') : t('cancel')}
        </button>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLarge}`} onClick={() => void save()} disabled={saving || testing} data-testid="era-save-server">
          {saving ? t('saving') : saved === null && useAfterSave ? t('saveAndUse') : t('save')}
        </button>
      </div>
    </form>
  )
}

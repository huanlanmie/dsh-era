/**
 * "登记我的项目": a project of the user's own, registered on a machine in five steps — choose the
 * machine, find the project and what starts it, say which inputs and outputs it takes, look at
 * the source fingerprint, save and verify.
 *
 * Registering a project and starting an experiment are two different things: nothing here runs
 * the project. The machine it lives on reads its files, computes their digests (the entry's
 * version) and says whether the entry would be ready there. What is written is one descriptor,
 * in the folder of that machine's own descriptors, and only when the user asks for it.
 *
 * Like the task form, a step is looked over before the form leaves it and the first field with
 * something to fix gets the focus. What the machine says of a draft leads back to the step that
 * asks for the field it names. The form itself — draft, step, the machine's word — lives in the
 * panel's memory, so leaving the tab and coming back finds it as it was.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { EntryRegistrationView, EntrySummary, EraSettingsView, TargetStatus } from '../../wire.ts'
import { describeError, EraApi, EraApiError } from '../api.ts'
import { fmtBytes } from '../format.ts'
import { useStore } from '../hooks.ts'
import type { EraLocaleKey, Translate } from '../locales.ts'
import type { PanelMemory } from '../memory.ts'
import {
  canSave,
  draftStamp,
  emptyInput,
  emptyRegistration,
  emptyMetric,
  fieldId,
  previewProblems,
  problems,
  registrationBody,
  registrationSupport,
  versionFiles,
  withTarget,
  workingFolder,
  type Registration,
  type RegInput,
  type RegMetric,
} from '../registration.ts'
import { Field } from './Field.tsx'
import { PathField } from './PathField.tsx'
import { CheckInput, SelectInput, TextArea, TextInput } from './controls.tsx'
import styles from '../EraPanel.module.css'

const STEPS = ['regStep1', 'regStep2', 'regStep3', 'regStep4', 'regStep5'] as const satisfies readonly EraLocaleKey[]
const LAST = STEPS.length
const INPUT_TYPES = ['text', 'int', 'number', 'choice', 'flag', 'file'] as const
const CHANNELS = ['argv', 'stdin', 'file'] as const
const AGGREGATES = ['', 'max', 'min', 'mean', 'each'] as const
/** The keys of step 3 that lie folded away: a problem in them opens the fold. */
const FOLDED = ['credential', 'credentialName', 'envs', 'metrics']

interface Props {
  api: EraApi
  t: Translate
  memory: PanelMemory
  targets: TargetStatus[]
  settings: EraSettingsView | null
  /** Whether the machine's service predates original entries (as the projects page says). */
  needsUpgrade: (name: string) => boolean
  /** The entry was saved: the page reads the machine's listing again, so the entry is seen to be on it. */
  onSaved: (target: string) => void
  /** Opens the new-experiment page for the entry just saved: the other thing, never done by a save. */
  onConfigure: (target: string, entryId: string) => void
}

const folded = (problem: string): boolean => FOLDED.some((key) => problem.startsWith(`3:${key}`))

/** One explicit input as a line: how it is handed over, its name, its kind, whether it must be given. */
function inputLine(input: EntrySummary['inputs'][number], t: Translate): string {
  const how = input.channel === 'argv' ? input.flag : t(`regChannel_${input.channel}`)
  return [how, input.label || input.id, `(${t(`regType_${input.type}`)})`, input.required ? t('regInputRequired') : '', input.origin === 'service' ? t('regFromService') : '']
    .filter((part) => part !== '')
    .join(' ')
}

/** What stands between the entry and a start on this machine: nothing, or the conditions to see to. */
function MachineState({ summary, t }: { summary: EntrySummary; t: Translate }): ReactElement {
  const missing = summary.dependencies.filter((item) => !item.ok)
  if (summary.ready) {
    return <p className={styles.okText} data-testid="era-reg-ready">{t('regReadyHere')}</p>
  }
  return (
    <>
      <p>{t('regNotReadyHere', { n: summary.blockers.length + missing.length })}</p>
      <ul className={styles.changes}>
        {summary.blockers.map((blocker) => (
          <li key={blocker}>{blocker}</li>
        ))}
        {missing.map((item) => (
          <li key={`${item.kind}:${item.label}`}>
            <span className={styles.errorText}>✗</span> {item.label}
            <span className={styles.muted}> · {item.detail}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The files whose digests are the entry's version, as the machine read them. */
function Fingerprints({ view, t }: { view: EntryRegistrationView; t: Translate }): ReactElement {
  if (view.fingerprints.length === 0) {
    return <p className={styles.muted}>{t('regNoFiles')}</p>
  }
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${styles.tiny}`}>
        <thead>
          <tr>
            <th scope="col">{t('regFileName')}</th>
            <th scope="col">sha256</th>
            <th scope="col">{t('regFileSize')}</th>
          </tr>
        </thead>
        <tbody>
          {view.fingerprints.map((item) => (
            <tr key={item.path}>
              <td className={styles.mono}>{item.path}</td>
              <td className={`${styles.mono} ${styles.fingerprint}`}>{item.sha256}</td>
              <td>{fmtBytes(item.size_bytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** What the form would register, as the machine says it comes to: the entry, its folder, its command, its inputs. */
function EntryFacts({ view, t }: { view: EntryRegistrationView; t: Translate }): ReactElement | null {
  const summary = view.summary
  if (summary === null) return null
  return (
    <dl className={styles.kv}>
      <div>
        <dt>{t('regWillRun')}</dt>
        <dd>
          <strong>{summary.title}</strong> <span className={styles.muted}>{summary.entry_id}</span>
        </dd>
      </div>
      <div>
        <dt>{t('regProjectFolder')}</dt>
        <dd className={styles.mono}>{summary.root}</dd>
      </div>
      <div>
        <dt>{t('regWorkingFolder')}</dt>
        <dd className={styles.mono}>{summary.launch === null ? t('needsJupyter') : workingFolder(summary.root, summary.launch.cwd)}</dd>
      </div>
      {summary.launch !== null && (
        <div>
          <dt>{t('regCommand')}</dt>
          <dd>
            {summary.launch.command.map((part, index) => (
              <span key={index}>
                {index > 0 && ' '}
                <code className={styles.mono}>{part}</code>
              </span>
            ))}
          </dd>
        </div>
      )}
      <div>
        <dt>{t('regExplicitInputs')}</dt>
        <dd>{summary.inputs.length === 0 ? <span className={styles.muted}>{t('regNothingToRun')}</span> : <ul className={styles.changes}>{summary.inputs.map((input) => <li key={input.id}>{inputLine(input, t)}</li>)}</ul>}</dd>
      </div>
      <div>
        <dt>{t('regResultsFolder')}</dt>
        <dd className={styles.mono}>{summary.outputs.root}</dd>
      </div>
      <div>
        <dt>{t('fileVersion')}</dt>
        <dd className={styles.mono}>{view.version === '' ? t('regNoVersion') : view.version}</dd>
      </div>
    </dl>
  )
}

export function RegistrationWizard({ api, t, memory, targets, settings, needsUpgrade, onSaved, onConfigure }: Props): ReactElement {
  const panel = useStore(memory)
  const form = panel.registration
  const draft: Registration = form?.draft ?? { ...emptyRegistration(''), target: '' }
  const step = form?.step ?? 1
  const preview = form?.preview ?? null
  const replace = form?.replace ?? false
  const saved = form?.saved ?? null
  const [tried, setTried] = useState<number | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [fold, setFold] = useState(false)
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  /** What the machine said of a field, shown on the step that asks for it. */
  const [said, setSaid] = useState<{ step: number; field: string; message: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [folder, setFolder] = useState<string | null>(null)
  /** The draft the machine was last asked about: a step is not asked twice for the same form. */
  const asked = useRef<string | null>(null)

  const set = (patch: Partial<Registration>): void => memory.patchRegistration({ ...draft, ...patch })
  const online = targets.filter((target) => target.online)
  const machine = targets.find((target) => target.name === draft.target) ?? null
  const support = registrationSupport(machine, draft.target === '' ? false : needsUpgrade(draft.target))
  const offline = draft.target === '' || machine === null || !machine.online
  const machineTarget = draft.target === '' ? undefined : { name: draft.target }
  const all = problems(draft)
  const here = all.filter((problem) => problem.startsWith(`${step}:`))
  const stamp = draftStamp(draft)
  const stale = preview === null || preview.of !== stamp
  const checked = stale || preview === null ? null : preview.view
  const versioned = versionFiles(draft)

  // The first field with something to fix gets the focus.
  useEffect(() => {
    if (focus === null) return
    globalThis.document?.getElementById(focus)?.focus()
    setFocus(null)
  }, [focus])

  // Where this machine keeps its own descriptors: said beside the choice of the machine.
  useEffect(() => {
    const config = settings?.targets.find((item) => item.name === draft.target)
    if (config === undefined) {
      setFolder(null)
      return
    }
    let current = true
    void api.targetDefaults(config).then(
      (defaults) => {
        if (current) setFolder(defaults.entriesDir ?? null)
      },
      () => {
        if (current) setFolder(null)
      },
    )
    return () => {
      current = false
    }
  }, [api, settings, draft.target])

  const check = async (): Promise<void> => {
    const of = stamp
    asked.current = of
    setChecking(true)
    setProblem(null)
    try {
      const view = await api.previewEntry(registrationBody(draft), draft.target)
      // The form may have moved on while the machine was reading: its word is about the draft it was asked about.
      if (asked.current === of) memory.setRegistrationPreview({ of, view })
    } catch (error) {
      if (asked.current === of) {
        memory.setRegistrationPreview(null)
        setProblem(describeError(error))
      }
    } finally {
      if (asked.current === of) setChecking(false)
    }
  }

  // Arriving on the step of the fingerprint asks the machine, once for a draft.
  useEffect(() => {
    if (step !== 4 || offline || support === 'no' || preview?.of === stamp || asked.current === stamp) return
    void check()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, stamp])

  const go = (to: number): void => {
    memory.setRegistrationStep(to)
    setTried(null)
    setFocus(null)
  }

  /** "下一步": only the step it is on may refuse it, and it says where. */
  const next = (): void => {
    if (step === 1 && offline) {
      setTried(1)
      setFocus(fieldId('1:target'))
      return
    }
    const first = here[0]
    if (first !== undefined) {
      if (folded(first)) setFold(true)
      setTried(step)
      setFocus(fieldId(first))
      return
    }
    if (step === LAST || (step === 4 && !canSave(checked, replace))) return
    go(step + 1)
  }

  /** A step of the stepper: back is always allowed; forward only past steps that have nothing to fix. */
  const jump = (to: number): void => {
    if (to <= step) {
      go(to)
      return
    }
    const first = all.find((problem) => Number(problem.split(':')[0]) < to)
    if (first === undefined) {
      go(to)
      return
    }
    const where = Number(first.split(':')[0])
    if (folded(first)) setFold(true)
    memory.setRegistrationStep(where)
    setTried(where)
    setFocus(fieldId(first))
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    setProblem(null)
    try {
      const view = await api.registerEntry(registrationBody(draft, replace), draft.target)
      memory.setRegistrationSaved(view)
      onSaved(draft.target)
    } catch (error) {
      if (error instanceof EraApiError && error.status === 409 && error.code === 'conflict') {
        // An entry of that id is registered there after all, and was not agreed over: say so where it is decided.
        memory.setRegistrationReplace(false)
        asked.current = null
        memory.setRegistrationStep(4)
        void check()
        return
      }
      setProblem(describeError(error))
    } finally {
      setSaving(false)
    }
  }

  const finish = (configure: boolean): void => {
    const target = draft.target
    const entryId = saved?.summary?.entry_id ?? ''
    memory.closeRegistration()
    if (configure) onConfigure(target, entryId)
  }

  /** Why a field of this step is not acceptable, once the form was tried; nothing before that. */
  const fault = (key: string): string | undefined => (tried === step && all.includes(`${step}:${key}`) ? t(`regv_${key}` as EraLocaleKey) : undefined)
  const inputFault = (index: number, key: string): string | undefined =>
    tried === 3 && all.includes(`3:inputs.${index}.${key}`) ? t(`regv_${key}` as EraLocaleKey) : undefined
  const metricFault = (index: number): string | undefined => (tried === 3 && all.includes(`3:metrics.${index}`) ? t('regv_metrics') : undefined)
  const brokenAt = (number: number): boolean => (number === 1 ? tried === 1 && offline : all.some((problem) => problem.startsWith(`${number}:`))) && (number < step || (number === step && tried === step))

  const saidHere = said !== null && said.step === step ? said : null
  const setInputs = (inputs: RegInput[]): void => set({ inputs })

  const body = (() => {
    if (step === 1) {
      return (
        <>
          <Field label={t('regMachine')} hint={folder === null ? t('regMachineWhy') : t('regMachineWhyDir', { dir: folder })} error={tried === 1 && offline ? t('regv_machine') : undefined} id={fieldId('1:target')}>
            <SelectInput
              value={draft.target}
              onChange={(event) => {
                set(withTarget(draft, event.target.value))
                setTried(null)
              }}
            >
              <option value="">{t('regPickMachine')}</option>
              {online.map((target) => (
                <option key={target.name} value={target.name}>
                  {target.name}
                </option>
              ))}
              {draft.target !== '' && !online.some((target) => target.name === draft.target) && (
                <option value={draft.target}>{draft.target}</option>
              )}
            </SelectInput>
          </Field>
          {offline ? (
            <p className={styles.muted} data-testid="era-reg-offline">
              {machine === null || machine.online ? t('regPickMachine') : t('regOffline')}
            </p>
          ) : support === 'no' ? (
            <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-reg-unsupported">
              <p>{t('regSupportNo')}</p>
              <button type="button" className={styles.button} onClick={() => memory.openTab('servers')}>
                {t('goToServers')}
              </button>
            </div>
          ) : support === 'unknown' ? (
            <p className={styles.muted}>{t('regSupportUnknown')}</p>
          ) : (
            <p className={styles.okText}>{t('regSupportYes')}</p>
          )}
          <p className={`${styles.muted} ${styles.fieldWide}`}>{t('regIntro')}</p>
        </>
      )
    }
    if (step === 2) {
      return (
        <>
          <Field label={t('regName')} error={fault('title')} id={fieldId('2:title')}>
            <TextInput value={draft.title} onChange={(event) => set({ title: event.target.value })} />
          </Field>
          <Field label={t('regEntryId')} hint={t('regEntryIdHint')} error={fault('entryId')} id={fieldId('2:entryId')}>
            <TextInput value={draft.entryId} onChange={(event) => set({ entryId: event.target.value.trim() })} spellCheck={false} />
          </Field>
          <Field label={t('regSummary')}>
            <TextInput value={draft.summary} onChange={(event) => set({ summary: event.target.value })} />
          </Field>
          <Field label={t('regSourceLabel')} hint={t('regSourceLabelHint')}>
            <TextInput value={draft.sourceLabel} onChange={(event) => set({ sourceLabel: event.target.value })} />
          </Field>
          <PathField t={t} label={t('regProjectFolder')} error={fault('root') ?? fault('rootAbsolute')} id={fieldId('2:root')} value={draft.root} onChange={(root) => set({ root })} target={machineTarget} wide />
          <PathField
            t={t}
            label={t('regStartFile')}
            hint={t('regStartFileHint')}
            error={fault('startFile') ?? fault('startFileInside')}
            id={fieldId('2:startFile')}
            value={draft.startFile}
            onChange={(startFile) => set({ startFile })}
            mode="file"
            target={machineTarget}
            wide
          />
          <Field label={t('regRunner')}>
            <SelectInput value={draft.runner} onChange={(event) => set({ runner: event.target.value as Registration['runner'] })}>
              <option value="service-python">{t('regRunnerService')}</option>
              <option value="own-python">{t('regRunnerOwn')}</option>
              <option value="command">{t('regRunnerCommand')}</option>
            </SelectInput>
          </Field>
          {draft.runner === 'own-python' && (
            <PathField t={t} label={t('regInterpreter')} error={fault('runner')} id={fieldId('2:runner')} value={draft.runnerPath} onChange={(runnerPath) => set({ runnerPath })} mode="file" target={machineTarget} />
          )}
          {draft.runner === 'command' && (
            <Field label={t('regCommandName')} hint={t('regCommandNameHint')} error={fault('commandName')} id={fieldId('2:commandName')}>
              <TextInput value={draft.runnerPath} onChange={(event) => set({ runnerPath: event.target.value })} spellCheck={false} />
            </Field>
          )}
          <Field label={t('regCwd')} hint={t('regCwdHint')} error={fault('cwd')} id={fieldId('2:cwd')}>
            <TextInput value={draft.cwd} onChange={(event) => set({ cwd: event.target.value })} spellCheck={false} />
          </Field>
          <Field label={t('regVersionFiles')} hint={t('regVersionFilesHint')} error={fault('versionFiles')} id={fieldId('2:versionFiles')} wide>
            <TextArea rows={3} value={draft.versionFiles} onChange={(event) => set({ versionFiles: event.target.value })} spellCheck={false} />
          </Field>
          {versioned.length > 0 && here.every((problem) => !problem.startsWith('2:versionFiles')) && (
            <p className={`${styles.hint} ${styles.fieldWide}`} data-testid="era-reg-versioned">
              {t('regVersioned', { n: versioned.length, files: versioned.join(t('sep')) })}
            </p>
          )}
          <Field label={t('regArgs')} hint={t('regArgsHint')} wide>
            <TextArea rows={2} value={draft.args} onChange={(event) => set({ args: event.target.value })} spellCheck={false} />
          </Field>
        </>
      )
    }
    if (step === 3) {
      return (
        <>
          <Field label={t('regPrompt')} error={fault('promptInput')} id={fieldId('3:promptInput')} wide>
            <SelectInput
              value={draft.prompt === 'input' ? `input:${draft.promptInput}` : draft.prompt}
              onChange={(event) => {
                const value = event.target.value
                if (value.startsWith('input:')) set({ prompt: 'input', promptInput: value.slice('input:'.length) })
                else set({ prompt: value as 'builtin' | 'none' })
              }}
            >
              <option value="none">{t('regPromptNone')}</option>
              <option value="builtin">{t('regPromptBuiltin')}</option>
              {draft.inputs.length > 0 && (
                <optgroup label={t('regPromptInput')}>
                  {draft.inputs.map((input, index) => (
                    <option key={index} value={`input:${input.id.trim()}`}>
                      {input.label.trim() || input.id.trim() || `#${index + 1}`}
                    </option>
                  ))}
                </optgroup>
              )}
            </SelectInput>
          </Field>

          <div className={styles.fieldWide}>
            <div className={styles.apart}>
              <h2 className={styles.sectionTitle}>{t('regInputs')}</h2>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonSmall}`}
                onClick={() => setInputs([...draft.inputs, emptyInput()])}
                data-testid="era-reg-add-input"
              >
                {t('regAddInput')}
              </button>
            </div>
            <p className={styles.hint}>{t('regInputsHint')}</p>
            {draft.inputs.length === 0 && <p className={styles.muted}>{t('regNoInputs')}</p>}
          </div>
          {all.includes('3:inputs') && (
            <p className={`${styles.fieldError} ${styles.fieldWide}`} role="alert">
              {t('regv_inputs')}
            </p>
          )}
          {draft.inputs.map((input, index) => (
            <div className={`${styles.box} ${styles.fieldWide}`} key={index} data-testid="era-reg-input">
              <div className={styles.apart}>
                <strong className={styles.sectionTitle}>{t('regInputN', { n: index + 1 })}</strong>
                <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => setInputs(draft.inputs.filter((_, position) => position !== index))}>
                  {t('regRemoveInput')}
                </button>
              </div>
              <div className={styles.form}>
                <Field label={t('regInputId')} hint={t('regInputIdHint')} error={inputFault(index, 'id')} id={fieldId(`3:inputs.${index}.id`)}>
                  <TextInput value={input.id} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, id: event.target.value.trim() } : item)))} spellCheck={false} />
                </Field>
                <Field label={t('regInputLabel')} id={fieldId(`3:inputs.${index}.label`)}>
                  <TextInput value={input.label} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, label: event.target.value } : item)))} />
                </Field>
                <Field label={t('regInputHelp')} id={fieldId(`3:inputs.${index}.help`)} grow>
                  <TextInput value={input.help} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, help: event.target.value } : item)))} />
                </Field>
                <Field label={t('regInputType')} id={fieldId(`3:inputs.${index}.type`)}>
                  <SelectInput
                    value={input.type}
                    onChange={(event) => {
                      const type = event.target.value as RegInput['type']
                      setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, type, ...(type === 'file' || type === 'flag' ? { channel: 'argv' as const } : {}) } : item)))
                    }}
                  >
                    {INPUT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`regType_${type}`)}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label={t('regInputChannel')} id={fieldId(`3:inputs.${index}.channel`)} error={inputFault(index, 'channel')}>
                  <SelectInput value={input.channel} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, channel: event.target.value as RegInput['channel'] } : item)))}>
                    {CHANNELS.map((channel) => (
                      <option key={channel} value={channel}>
                        {t(`regChannel_${channel}`)}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                {input.channel === 'argv' && (
                  <Field label={t('regInputFlag')} hint={input.type === 'flag' ? t('regFlagHint') : undefined} error={inputFault(index, 'flag')} id={fieldId(`3:inputs.${index}.flag`)}>
                    <TextInput value={input.flag} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, flag: event.target.value } : item)))} spellCheck={false} />
                  </Field>
                )}
                {input.channel === 'file' && (
                  <Field label={t('regInputTarget')} hint={t('regInputTargetHint')} error={inputFault(index, 'target')} id={fieldId(`3:inputs.${index}.target`)} grow>
                    <TextInput value={input.target} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, target: event.target.value } : item)))} spellCheck={false} />
                  </Field>
                )}
                {input.type === 'choice' && (
                  <Field label={t('regInputChoices')} error={inputFault(index, 'choices')} id={fieldId(`3:inputs.${index}.choices`)} wide>
                    <TextArea rows={3} value={input.choices} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, choices: event.target.value } : item)))} />
                  </Field>
                )}
                {input.type !== 'flag' && input.type !== 'file' && (
                  <Field label={t('regInputDefault')} hint={t('regInputDefaultHint')} id={fieldId(`3:inputs.${index}.default`)}>
                    <TextInput value={input.default} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, default: event.target.value } : item)))} />
                  </Field>
                )}
                <Field label={t('regInputRequired')} id={fieldId(`3:inputs.${index}.required`)}>
                  <CheckInput checked={input.required} onChange={(event) => setInputs(draft.inputs.map((item, position) => (position === index ? { ...item, required: event.target.checked } : item)))} />
                </Field>
              </div>
            </div>
          ))}

          <h2 className={`${styles.sectionTitle} ${styles.fieldWide}`}>{t('regOutputs')}</h2>
          <Field label={t('regOutputsWhere')}>
            <SelectInput value={draft.outputs} onChange={(event) => set({ outputs: event.target.value as Registration['outputs'] })}>
              <option value="run">{t('regOutputsRun')}</option>
              <option value="own">{t('regOutputsOwn')}</option>
            </SelectInput>
          </Field>
          {draft.outputs === 'run' ? (
            <Field label={t('regOutFlag')} hint={t('regOutFlagHint')} error={fault('outFlag')} id={fieldId('3:outFlag')} grow>
              <TextInput value={draft.outFlag} onChange={(event) => set({ outFlag: event.target.value.trim() })} spellCheck={false} />
            </Field>
          ) : (
            <Field label={t('regOutputsRoot')} hint={t('regOutputsRootHint')} error={fault('outputsRoot')} id={fieldId('3:outputsRoot')} grow>
              <TextInput value={draft.outputsRoot} onChange={(event) => set({ outputsRoot: event.target.value })} spellCheck={false} />
            </Field>
          )}

          <h2 className={`${styles.sectionTitle} ${styles.fieldWide}`}>{t('regSuccess')}</h2>
          <Field label={t('regSuccessCode')} error={fault('successCode')} id={fieldId('3:successCode')}>
            <TextInput value={draft.successCode} onChange={(event) => set({ successCode: event.target.value })} spellCheck={false} />
          </Field>
          <Field label={t('regSuccessFiles')} hint={t('regSuccessHint')} error={fault('successFiles')} id={fieldId('3:successFiles')} grow>
            <TextArea rows={2} value={draft.successFiles} onChange={(event) => set({ successFiles: event.target.value })} spellCheck={false} />
          </Field>

          <details className={`${styles.details} ${styles.fieldWide}`} open={fold} onToggle={(event) => setFold(event.currentTarget.open)} data-testid="era-reg-advanced">
            <summary>{t('regAdvanced')}</summary>
            <div className={styles.form}>
              <Field label={t('regCredential')} id={fieldId('3:credential')}>
                <SelectInput value={draft.credential} onChange={(event) => set({ credential: event.target.value as Registration['credential'] })}>
                  <option value="none">{t('regCredentialNone')}</option>
                  <option value="env">{t('regCredentialEnv')}</option>
                  <option value="file">{t('regCredentialFile')}</option>
                </SelectInput>
              </Field>
              {draft.credential !== 'none' && (
                <>
                  <Field label={t('regCredentialLabel')}>
                    <TextInput value={draft.credentialLabel} onChange={(event) => set({ credentialLabel: event.target.value })} />
                  </Field>
                  <Field label={draft.credential === 'env' ? t('regCredentialNameEnv') : t('regCredentialNameFile')} hint={t('regCredentialHint')} error={fault('credentialName')} id={fieldId('3:credentialName')} grow>
                    <TextInput value={draft.credentialName} onChange={(event) => set({ credentialName: event.target.value })} spellCheck={false} autoComplete="off" />
                  </Field>
                </>
              )}
              <Field label={t('regModules')} hint={t('regModulesHint')} id={fieldId('3:dependencies')} grow>
                <TextInput value={draft.modules} onChange={(event) => set({ modules: event.target.value })} spellCheck={false} />
              </Field>
              <Field label={t('regEnvs')} error={fault('envs')} id={fieldId('3:envs')} grow>
                <TextInput value={draft.envs} onChange={(event) => set({ envs: event.target.value })} spellCheck={false} />
              </Field>
            </div>
            <div className={styles.apart}>
              <h3 className={styles.sectionTitle}>{t('regMetrics')}</h3>
              <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => set({ metrics: [...draft.metrics, emptyMetric()] })} data-testid="era-reg-add-metric">
                {t('regAddMetric')}
              </button>
            </div>
            {draft.metrics.map((metric, index) => (
              <div className={styles.box} key={index} data-testid="era-reg-metric">
                <div className={styles.apart}>
                  <strong className={styles.sectionTitle}>{t('regMetricN', { n: index + 1 })}</strong>
                  <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => set({ metrics: draft.metrics.filter((_, position) => position !== index) })}>
                    {t('regRemoveMetric')}
                  </button>
                </div>
                <div className={styles.form}>
                  <Field label={t('regMetricId')} error={metricFault(index)} id={fieldId(`3:metrics.${index}`)}>
                    <TextInput value={metric.id} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, id: event.target.value.trim() } : item)) })} spellCheck={false} />
                  </Field>
                  <Field label={t('regMetricLabel')}>
                    <TextInput value={metric.label} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, label: event.target.value } : item)) })} />
                  </Field>
                  <Field label={t('regMetricDirection')}>
                    <SelectInput value={metric.direction} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, direction: event.target.value as RegMetric['direction'] } : item)) })}>
                      <option value="max">{t('regDirectionMax')}</option>
                      <option value="min">{t('regDirectionMin')}</option>
                    </SelectInput>
                  </Field>
                  <Field label={t('regMetricUnit')}>
                    <TextInput value={metric.unit} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, unit: event.target.value } : item)) })} />
                  </Field>
                  <Field label={t('regMetricFile')}>
                    <TextInput value={metric.file} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, file: event.target.value } : item)) })} spellCheck={false} />
                  </Field>
                  <Field label={t('regMetricPointer')} hint={t('regMetricPointerHint')} grow>
                    <TextInput value={metric.pointer} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, pointer: event.target.value } : item)) })} spellCheck={false} />
                  </Field>
                  <Field label={t('regMetricAggregate')} grow>
                    <SelectInput value={metric.aggregate} onChange={(event) => set({ metrics: draft.metrics.map((item, position) => (position === index ? { ...item, aggregate: event.target.value as RegMetric['aggregate'] } : item)) })}>
                      {AGGREGATES.map((aggregate) => (
                        <option key={aggregate} value={aggregate}>
                          {aggregate === '' ? t('regAggNone') : t(`regAgg_${aggregate}`)}
                        </option>
                      ))}
                    </SelectInput>
                  </Field>
                </div>
              </div>
            ))}
          </details>
        </>
      )
    }
    if (step === 4) {
      return (
        <>
          <div className={styles.actions}>
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void check()} disabled={checking || support === 'no' || offline} data-testid="era-reg-check">
              {checking ? t('regChecking', { name: draft.target }) : preview === null ? t('regCheck') : t('regRecheck')}
            </button>
          </div>
          {support === 'no' && (
            <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-reg-unsupported">
              <p>{t('regSupportNo')}</p>
              <button type="button" className={styles.button} onClick={() => memory.openTab('servers')}>
                {t('goToServers')}
              </button>
            </div>
          )}
          {checked !== null && (
            <>
              {checked.problems.length > 0 && (
                <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-reg-problems">
                  <p>{t('regServiceProblems', { n: checked.problems.length })}</p>
                  <ul className={styles.changes}>
                    {previewProblems(checked).map((item) => (
                      <li key={`${item.field}:${item.message}`}>
                        <span className={styles.mono}>{item.field}</span> · {item.message}{' '}
                        <button
                          type="button"
                          className={`${styles.button} ${styles.buttonSmall}`}
                          onClick={() => {
                            setSaid(item)
                            if (folded(`3:${item.field}`)) setFold(true)
                            memory.setRegistrationStep(item.step)
                            setTried(null)
                          }}
                        >
                          {t('regGoToStep', { n: item.step })}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {checked.existing !== null && (
                <label className={styles.inline} data-testid="era-reg-existing">
                  <input type="checkbox" checked={replace} onChange={(event) => memory.setRegistrationReplace(event.target.checked)} />
                  <span>
                    {t('regExisting', { origin: t(`regOrigin_${checked.existing.origin === 'builtin' ? 'builtin' : 'user'}`), title: checked.existing.title, file: checked.existing.file })}
                  </span>
                </label>
              )}
              <EntryFacts view={checked} t={t} />
              <h2 className={styles.sectionTitle}>{t('regSourceFingerprint')}</h2>
              <Fingerprints view={checked} t={t} />
              {checked.summary !== null && (
                <>
                  <h2 className={styles.sectionTitle}>{t('regStateOnMachine')}</h2>
                  <p className={styles.hint}>{t('regStateNote')}</p>
                  <MachineState summary={checked.summary} t={t} />
                </>
              )}
            </>
          )}
          {preview !== null && stale && (
            <p className={styles.hint} data-testid="era-reg-stale">
              {t('regStale')}
            </p>
          )}
          {!checking && checked !== null && !canSave(checked, replace) && checked.problems.length === 0 && (
            <p className={styles.hint}>{t('regAgreeToReplace')}</p>
          )}
        </>
      )
    }
    return (
      <>
        {saved === null ? (
          <>
            {checked === null ? (
              <>
                <p className={styles.muted}>{t('regCheckFirst')}</p>
                <button type="button" className={styles.button} onClick={() => go(4)}>
                  {t('regGoToStep', { n: 4 })}
                </button>
              </>
            ) : (
              <>
                <p>{t('regSaveIntro', { file: checked.file, title: checked.summary?.title ?? draft.title })}</p>
                <dl className={styles.kv}>
                  <div>
                    <dt>{t('regWillRun')}</dt>
                    <dd>
                      <strong>{checked.summary?.title ?? draft.title}</strong> <span className={styles.muted}>{draft.entryId}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fileVersion')}</dt>
                    <dd className={styles.mono}>{checked.version === '' ? t('regNoVersion') : checked.version}</dd>
                  </div>
                </dl>
                <div className={styles.actions}>
                  <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void save()} disabled={saving || !canSave(checked, replace)} data-testid="era-reg-save">
                    {saving ? t('regSaving') : t('regSave')}
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-reg-saved">
            <strong>{t('regSaved', { title: saved.summary?.title ?? draft.title })}</strong>
            <p className={styles.hint}>
              {t('regSavedTo', { file: saved.file })} · {t('fileVersion')} <span className={styles.mono}>{saved.summary?.source.version || saved.version || t('regNoVersion')}</span>
            </p>
            {saved.summary !== null ? (
              <>
                <p className={styles.hint}>{t('regRecognized')}</p>
                <MachineState summary={saved.summary} t={t} />
              </>
            ) : (
              <>
                <p className={styles.errorText}>{t('regNotRecognized')}</p>
                <ul className={styles.changes}>
                  {saved.problems.map((item) => (
                    <li key={`${item.file}:${item.field}:${item.message}`}>
                      <span className={styles.mono}>{item.file}</span> · <span className={styles.mono}>{item.field}</span> · {item.message}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {saved !== null && (
          <div className={styles.actions}>
            {saved.summary !== null && (
              <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => finish(true)} data-testid="era-reg-configure">
                {t('configureExperiment')}
              </button>
            )}
            <button type="button" className={styles.button} onClick={() => finish(false)} data-testid="era-reg-finish">
              {t('regFinish')}
            </button>
          </div>
        )}
      </>
    )
  })()

  const problemsHere = step === 1 ? tried === 1 && offline : here.length > 0 && tried === step

  return (
    <div className={styles.wizard} data-testid="era-registration">
      <ol className={styles.stepper}>
        {STEPS.map((label, index) => {
          const number = index + 1
          return (
            <li key={label}>
              <button type="button" className={`${styles.step} ${step === number ? styles.stepActive : ''} ${brokenAt(number) ? styles.stepBroken : ''}`} onClick={() => jump(number)} aria-current={step === number ? 'step' : undefined}>
                <span className={styles.stepNumber}>{number}</span>
                {t(label)}
              </button>
            </li>
          )
        })}
      </ol>
      {saidHere !== null && (
        <div className={`${styles.notice} ${styles.tiny}`} role="status">
          <strong className={styles.mono}>{saidHere.field}</strong> · {saidHere.message}
        </div>
      )}
      <div className={styles.form}>{body}</div>
      {problemsHere && (
        <div className={`${styles.muted} ${styles.tiny}`} role="alert">
          {t('stepHasProblems', { n: step === 1 ? 1 : here.length })}
        </div>
      )}
      {problem !== null && (
        <div className={`${styles.msg} ${styles.tiny}`} role="alert">
          {problem}
        </div>
      )}
      {saved === null && (
        <div className={styles.actions}>
          {step > 1 && (
            <button type="button" className={styles.button} onClick={() => go(step - 1)}>
              {t('prevStep')}
            </button>
          )}
          {step < LAST && (
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              onClick={next}
              disabled={(step === 1 && (offline || support === 'no')) || (step === 4 && !canSave(checked, replace))}
              data-testid="era-reg-next"
            >
              {t('nextStep')}
            </button>
          )}
          <button type="button" className={styles.button} onClick={() => memory.closeRegistration()}>
            {t('cancel')}
          </button>
        </div>
      )}
    </div>
  )
}

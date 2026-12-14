import { useEffect, useState, type ReactElement } from 'react'
import type { Translate } from '../locales.ts'
import { Field } from './Field.tsx'
import { PathField } from './PathField.tsx'
import { EVALUATORS, TEMPLATES, withTemplate, type Direction, type EvaluatorKind, type EnvRow, type GuardOp, type InputRow, type InputSource, type MetricRow, type Wizard } from '../taskspec.ts'
import styles from '../EraPanel.module.css'

export interface TaskWizardProps {
  t: Translate
  wizard: Wizard
  onChange: (next: Wizard) => void
  step: number
  onStep: (step: number) => void
  /** The steps with something to fix, as `3:launcher`. */
  problems: string[]
  /** Whether this step was tried (to leave it, or to save): its problems are said under their fields then, and not before. */
  showProblems: boolean
  /** The field that gets the focus — the first one with something to fix; null for none. */
  focusKey: string | null
  onFocused: () => void
  /** A new task gets its ID here; an existing one keeps its folder. */
  isNew: boolean
  /** The server the task is meant for; its folders can be browsed for inputs and interpreters. */
  server?: string
}

export const STEP_LABELS = ['step1', 'step2', 'step3', 'step4', 'step5'] as const

/** The id of the field a problem is about, so that it is focused and fixed where it is. */
export const problemField = (step: number, key: string): string => `era-wizard-${step}-${key}`

/** A multi-line text control that keeps its content exactly as typed (code and markdown). */
function CodeArea({
  value,
  onChange,
  rows = 10,
  label,
  hint,
  id,
  error,
}: {
  value: string
  onChange: (value: string) => void
  rows?: number
  label: string
  hint?: string
  id: string
  error?: string
}): ReactElement {
  return (
    <Field label={label} hint={hint} error={error} wide id={id}>
      <textarea id={id} className={styles.codeArea} rows={rows} spellCheck={false} value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  )
}

/** Reads text files the user picks into the task's extra files (one per file, by name). */
function UploadButton({ t, onFiles }: { t: Translate; onFiles: (name: string, text: string) => void }): ReactElement {
  return (
    <label className={styles.button}>
      {t('upload')}
      <input
        type="file"
        multiple
        className={styles.hiddenInput}
        onChange={(event) => {
          for (const file of Array.from(event.target.files ?? [])) {
            if (file.size > 2 * 1024 * 1024) {
              onFiles(file.name, `# too large to upload here (${file.size} bytes): put it on the server and reference it as an input\n`)
              continue
            }
            void file.text().then((text) => onFiles(file.name, text))
          }
          event.target.value = ''
        }}
      />
    </label>
  )
}

function TextRow({ value, onChange, placeholder, wide }: { value: string; onChange: (value: string) => void; placeholder?: string; wide?: boolean }): ReactElement {
  return <input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className={wide ? styles.growInput : undefined} />
}

/** A file typed in by hand (a small csv, a helper module): the alternative to uploading. */
function TypedFile({ t, onAdd }: { t: Translate; onAdd: (name: string, text: string) => void }): ReactElement {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  return (
    <details className={`${styles.fieldWide} ${styles.details}`}>
      <summary>{t('addTypedFile')}</summary>
      <Field label={t('fileName')}>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="data/scores.csv" />
      </Field>
      <CodeArea value={text} onChange={setText} rows={6} label={t('fileContent')} id="era-wizard-typed-file" />
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonSmall}`}
          disabled={name.trim() === ''}
          onClick={() => {
            onAdd(name.trim(), text)
            setName('')
            setText('')
          }}
        >
          {t('addRow')}
        </button>
      </div>
    </details>
  )
}

/**
 * What a step's own problem says under the field it is about, once the step was tried. Before
 * that nothing is said: an empty form is not yet wrong.
 */
function faultsOf(step: number, problems: readonly string[], shown: boolean, t: Translate): (key: string) => string | undefined {
  return (key: string): string | undefined => (shown && problems.includes(`${step}:${key}`) ? t(`v_${key}` as never) : undefined)
}

/**
 * The five steps of the task form. Everything it shows lives in the `wizard` object. Each step
 * asks first for what every task needs; what only some tasks do (environment variables, seeds,
 * the evaluator's own settings) waits folded under "高级参数".
 */
export function TaskWizard({ t, wizard: w, onChange, step, onStep, problems, showProblems, focusKey, onFocused, isNew, server }: TaskWizardProps): ReactElement {
  const browse = server === undefined ? undefined : { name: server }
  const set = (patch: Partial<Wizard>) => onChange({ ...w, ...patch })
  const fault = faultsOf(step, problems, showProblems, t)

  // Sent here from the step buttons: the first field with something to fix gets the focus.
  useEffect(() => {
    if (focusKey === null) return
    const element = globalThis.document?.getElementById(focusKey)
    if (element !== undefined && element !== null) element.focus()
    onFocused()
    // Only a newly requested focus is acted on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey])

  const advanced = (children: ReactElement): ReactElement => (
    <details className={`${styles.fieldWide} ${styles.details} ${styles.advancedParams}`}>
      <summary>{t('advancedParams')}</summary>
      <div className={styles.form}>{children}</div>
    </details>
  )

  const stepBody = (() => {
    switch (step) {
      case 1:
        return (
          <>
            <Field label={t('taskId')} hint={t('taskIdHint')} error={fault('id')}>
              <input id={problemField(1, 'id')} value={w.id} onChange={(event) => set({ id: event.target.value })} disabled={!isNew} placeholder="my_task" />
            </Field>
            <Field label={t('taskTitle')} error={fault('title')}>
              <input id={problemField(1, 'title')} value={w.title} onChange={(event) => set({ title: event.target.value })} />
            </Field>
            <Field label={t('taskSummary')} wide>
              <input value={w.summary} onChange={(event) => set({ summary: event.target.value })} />
            </Field>
          </>
        )
      case 2:
        return (
          <>
            <CodeArea value={w.description} onChange={(description) => set({ description })} rows={14} label={t('taskDescription')} hint={t('taskDescriptionHint')} id={problemField(2, 'description')} error={fault('description')} />
            <p className={`${styles.muted} ${styles.hint} ${styles.fieldWide}`}>{t('constraintsHere')}</p>
          </>
        )
      case 3:
        return (
          <>
            <Field label={t('template')} wide>
              <select value={w.template} onChange={(event) => onChange(withTemplate(w, event.target.value as Wizard['template']))}>
                {TEMPLATES.map((template) => (
                  <option key={template.id} value={template.id}>
                    {t(`tpl_${template.id}`)}
                  </option>
                ))}
              </select>
              <span className={styles.hint}>{t(`tplHelp_${w.template}`)}</span>
            </Field>
            <Field label={t('editableFile')} hint={t('editableFileHint')} error={fault('editable')}>
              <input id={problemField(3, 'editable')} value={w.editable} onChange={(event) => set({ editable: event.target.value })} />
            </Field>
            {w.template === 'python_function' && (
              <>
                <Field label={t('entryPoint')} error={fault('entryPoint')}>
                  <input id={problemField(3, 'entryPoint')} value={w.entryPoint} onChange={(event) => set({ entryPoint: event.target.value })} placeholder="predict" />
                </Field>
                <Field label={t('functionReturns')}>
                  <select value={w.functionReturns} onChange={(event) => set({ functionReturns: event.target.value as Wizard['functionReturns'] })}>
                    <option value="predictions">{t('returns_predictions')}</option>
                    <option value="metrics">{t('returns_metrics')}</option>
                    <option value="none">{t('returns_none')}</option>
                  </select>
                </Field>
              </>
            )}
            {w.template === 'trainer' && (
              <>
                <Field label={t('className')} error={fault('className')}>
                  <input id={problemField(3, 'className')} value={w.className} onChange={(event) => set({ className: event.target.value })} />
                </Field>
                <Field label={t('epochs')}>
                  <input type="number" min={1} value={w.epochs} onChange={(event) => set({ epochs: event.target.value })} />
                </Field>
              </>
            )}
            {w.template === 'notebook' && (
              <>
                <Field label={t('notebookFile')} hint={t('taskFilesHint')} error={fault('notebookFile')}>
                  <input id={problemField(3, 'notebookFile')} value={w.notebookFile} onChange={(event) => set({ notebookFile: event.target.value })} />
                </Field>
                <Field label={t('cellTag')}>
                  <input value={w.cellTag} onChange={(event) => set({ cellTag: event.target.value })} />
                </Field>
              </>
            )}
            <CodeArea value={w.initial} onChange={(initial) => set({ initial })} rows={12} label={`${t('baselineProgram')} · ${w.editable}`} id={problemField(3, 'initial')} error={fault('initial')} />
            <div className={styles.actions}>
              <UploadButton
                t={t}
                onFiles={(name, text) => {
                  // A file with the candidate's name replaces the baseline; anything else is a task file.
                  if (name === w.editable) set({ initial: text })
                  else set({ extraFiles: { ...w.extraFiles, [name]: text } })
                }}
              />
            </div>
          </>
        )
      case 4: {
        const patchInput = (index: number, patch: Partial<InputRow>) =>
          set({ inputs: w.inputs.map((row, position) => (position === index ? { ...row, ...patch } : row)) })
        const sources: InputSource[] = ['task', 'data', 'server']
        const inputsFault = fault('inputs')
        return (
          <>
            <div className={`${styles.fieldWide} ${styles.sectionTitle}`} id={problemField(4, 'inputs')} tabIndex={-1}>
              {t('inputs')}
            </div>
            {inputsFault && (
              <div className={`${styles.fieldWide} ${styles.fieldError}`} role="alert">
                {inputsFault}
              </div>
            )}
            <div className={`${styles.fieldWide} ${styles.rowsTable}`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t('inputName')}</th>
                    <th>{t('inputSource')}</th>
                    <th>{t('inputPath')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {w.inputs.length === 0 && (
                    <tr>
                      <td colSpan={4} className={styles.muted}>
                        {t('optionalHint')}
                      </td>
                    </tr>
                  )}
                  {w.inputs.map((row, index) => (
                    <tr key={index}>
                      <td>
                        <TextRow value={row.name} onChange={(value) => patchInput(index, { name: value })} placeholder="train" />
                      </td>
                      <td>
                        <select value={row.source} onChange={(event) => patchInput(index, { source: event.target.value as InputSource })}>
                          {sources.map((source) => (
                            <option key={source} value={source}>
                              {t(`source_${source}`)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {row.source === 'server' ? (
                          <PathField
                            t={t}
                            label=""
                            value={row.path}
                            onChange={(path) => patchInput(index, { path })}
                            target={browse}
                            placeholder="/data/dataset"
                            buttonLabel={t('browse')}
                          />
                        ) : (
                          <TextRow value={row.path} onChange={(value) => patchInput(index, { path: value })} placeholder="data/train.csv" wide />
                        )}
                      </td>
                      <td>
                        <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => set({ inputs: w.inputs.filter((_, position) => position !== index) })}>
                          {t('removeRow')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={`${styles.fieldWide} ${styles.actions}`}>
              <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => set({ inputs: [...w.inputs, { name: '', source: 'task', path: '' }] })}>
                {t('addInput')}
              </button>
            </div>
            {w.template === 'script' && (
              <>
                <Field label={t('command')} hint={t('commandHint')} error={fault('command')} wide>
                  <input id={problemField(4, 'command')} value={w.command} onChange={(event) => set({ command: event.target.value })} />
                </Field>
                <Field label={t('workDir')}>
                  <select value={w.cwd} onChange={(event) => set({ cwd: event.target.value as 'candidate' | 'task' })}>
                    <option value="candidate">{t('workDirCandidate')}</option>
                    <option value="task">{t('workDirTask')}</option>
                  </select>
                </Field>
              </>
            )}
            {w.template === 'trainer' && (
              <>
                <Field label={t('launcher')} error={fault('launcher')}>
                  <input id={problemField(4, 'launcher')} value={w.launcher} onChange={(event) => set({ launcher: event.target.value })} />
                </Field>
                <CodeArea value={w.launcherCode} onChange={(launcherCode) => set({ launcherCode })} rows={12} label={t('launcherCode')} id={problemField(4, 'launcherCode')} />
              </>
            )}
            <Field label={t('prepare')} hint={t('prepareHint')} wide>
              <input value={w.prepare} onChange={(event) => set({ prepare: event.target.value })} placeholder="{python} {task}/prepare.py --out {data}" />
            </Field>
            {advanced(
              <>
                <div className={`${styles.fieldWide} ${styles.sectionTitle}`}>{t('envVars')}</div>
                {w.env.map((row, index) => (
                  <div key={index} className={`${styles.fieldWide} ${styles.inlineRows}`}>
                    <Field label={t('envKey')}>
                      <TextRow value={row.key} onChange={(value) => set({ env: w.env.map((item, position) => (position === index ? { ...item, key: value } : item)) })} placeholder="CUDA_VISIBLE_DEVICES" />
                    </Field>
                    <Field label={t('envValue')}>
                      <TextRow value={row.value} onChange={(value) => set({ env: w.env.map((item, position) => (position === index ? { ...item, value } : item)) })} placeholder="0" />
                    </Field>
                    <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => set({ env: w.env.filter((_, position) => position !== index) })}>
                      {t('removeRow')}
                    </button>
                  </div>
                ))}
                <div className={`${styles.fieldWide} ${styles.actions}`}>
                  <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => set({ env: [...w.env, { key: '', value: '' }] })}>
                    {t('addRow')}
                  </button>
                </div>
                <PathField t={t} label={t('pythonBin2')} mode="file" value={w.python} onChange={(python) => set({ python })} target={browse} placeholder="python" />
                <Field label={t('timeout')} error={fault('timeout')}>
                  <input id={problemField(4, 'timeout')} type="number" min={1} value={w.timeout} onChange={(event) => set({ timeout: event.target.value })} />
                </Field>
                <Field label={t('retries')}>
                  <input type="number" min={0} value={w.retries} onChange={(event) => set({ retries: event.target.value })} />
                </Field>
                <Field label={t('seed')}>
                  <input type="number" min={0} value={w.seed} onChange={(event) => set({ seed: event.target.value })} />
                </Field>
                <div className={`${styles.fieldWide} ${styles.sectionTitle}`}>{t('otherTaskFiles')}</div>
                <div className={`${styles.fieldWide} ${styles.muted} ${styles.hint}`}>{t('taskFilesHint')}</div>
                <div className={`${styles.fieldWide} ${styles.actions}`}>
                  <UploadButton t={t} onFiles={(name, text) => set({ extraFiles: { ...w.extraFiles, [name]: text } })} />
                </div>
                <TypedFile
                  t={t}
                  onAdd={(name, text) => set({ extraFiles: { ...w.extraFiles, [name]: text } })}
                />
                {Object.keys(w.extraFiles).length > 0 && (
                  <div className={`${styles.fieldWide} ${styles.fileChips}`}>
                    {Object.entries(w.extraFiles).map(([name, text]) => (
                      <span key={name} className={styles.chip} title={`${text.length} characters`}>
                        <span className={styles.mono}>{name}</span>
                        <button
                          type="button"
                          className={styles.link}
                          onClick={() => {
                            const { [name]: _removed, ...rest } = w.extraFiles
                            set({ extraFiles: rest })
                          }}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>,
            )}
          </>
        )
      }
      default: {
        const patchMetric = (index: number, patch: Partial<MetricRow>) =>
          set({ metrics: w.metrics.map((row, position) => (position === index ? { ...row, ...patch } : row)) })
        const patchGuard = (index: number, patch: Partial<{ metric: string; op: GuardOp; value: string; label: string; locked: boolean }>) =>
          set({ guards: w.guards.map((row, position) => (position === index ? { ...row, ...patch } : row)) })
        const ops: GuardOp[] = ['>=', '<=', '>', '<', '==']
        const metricsFault = fault('metrics') ?? fault('primary')
        return (
          <>
            <div className={`${styles.fieldWide} ${styles.sectionTitle}`} id={problemField(5, 'metrics')} tabIndex={-1}>
              {t('metricRows')}
            </div>
            {metricsFault && (
              <div className={`${styles.fieldWide} ${styles.fieldError}`} role="alert">
                {metricsFault}
              </div>
            )}
            <div className={`${styles.fieldWide} ${styles.rowsTable}`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t('metricName')}</th>
                    <th>{t('metricLabel')}</th>
                    <th>{t('unit')}</th>
                    <th>{t('direction')}</th>
                    <th>{t('primary')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {w.metrics.map((row, index) => (
                    <tr key={index}>
                      <td>
                        <TextRow value={row.name} onChange={(value) => patchMetric(index, { name: value })} placeholder="rmse" />
                      </td>
                      <td>
                        <TextRow value={row.label} onChange={(value) => patchMetric(index, { label: value })} />
                      </td>
                      <td>
                        <TextRow value={row.unit} onChange={(value) => patchMetric(index, { unit: value })} />
                      </td>
                      <td>
                        <select value={row.direction} onChange={(event) => patchMetric(index, { direction: event.target.value as Direction })}>
                          <option value="max">{t('higherIsBetter')}</option>
                          <option value="min">{t('lowerIsBetter')}</option>
                        </select>
                      </td>
                      <td>
                        <input type="radio" name="era-primary-metric" checked={row.primary} onChange={() => set({ metrics: w.metrics.map((other, position) => ({ ...other, primary: position === index })) })} />
                      </td>
                      <td>
                        <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => set({ metrics: w.metrics.filter((_, position) => position !== index) })}>
                          {t('removeRow')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={`${styles.fieldWide} ${styles.actions}`}>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonSmall}`}
                onClick={() => set({ metrics: [...w.metrics, { name: '', label: '', unit: '', direction: 'max', primary: w.metrics.length === 0 }] })}
              >
                {t('addRow')}
              </button>
            </div>
            <div className={`${styles.fieldWide} ${styles.sectionTitle}`}>{t('guards2')}</div>
            <div className={`${styles.fieldWide} ${styles.muted} ${styles.hint}`}>{t('lockedHint')}</div>
            {w.guards.map((row, index) => (
              <div key={index} className={`${styles.fieldWide} ${styles.inlineRows}`}>
                <Field label={t('guardMetric')}>
                  <TextRow value={row.metric} onChange={(value) => patchGuard(index, { metric: value })} placeholder="metric_name" />
                </Field>
                <Field label={t('guardOp')}>
                  <select value={row.op} onChange={(event) => patchGuard(index, { op: event.target.value as GuardOp })}>
                    {ops.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t('guardValue')}>
                  <TextRow value={row.value} onChange={(value) => patchGuard(index, { value })} />
                </Field>
                <Field label={t('guardLabel')}>
                  <TextRow value={row.label} onChange={(value) => patchGuard(index, { label: value })} />
                </Field>
                <Field label={t('locked')}>
                  <select value={row.locked ? '1' : '0'} onChange={(event) => patchGuard(index, { locked: event.target.value === '1' })}>
                    <option value="1">{t('locked')}</option>
                    <option value="0">{t('unlocked')}</option>
                  </select>
                </Field>
                <button type="button" className={`${styles.button} ${styles.buttonSmall} ${styles.buttonDanger}`} onClick={() => set({ guards: w.guards.filter((_, position) => position !== index) })}>
                  {t('removeRow')}
                </button>
              </div>
            ))}
            <div className={`${styles.fieldWide} ${styles.actions}`}>
              <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={() => set({ guards: [...w.guards, { metric: '', op: '>=', value: '0', label: '', locked: false }] })}>
                {t('addRow')}
              </button>
            </div>
            <Field label={t('evaluatorKind')} wide>
              <select value={w.evaluatorKind} onChange={(event) => set({ evaluatorKind: event.target.value as EvaluatorKind })}>
                {EVALUATORS.map((kind) => (
                  <option key={kind.id} value={kind.id}>
                    {t(`ev_${kind.id}`)}
                  </option>
                ))}
              </select>
              <span className={styles.hint}>{t(`evHelp_${w.evaluatorKind}`)}</span>
            </Field>
            {w.evaluatorKind === 'script' && (
              <>
                <Field label={t('evaluatorScript')} error={fault('evaluatorScript')}>
                  <input id={problemField(5, 'evaluatorScript')} value={w.evaluatorScript} onChange={(event) => set({ evaluatorScript: event.target.value })} />
                </Field>
                <CodeArea value={w.evaluatorCode} onChange={(evaluatorCode) => set({ evaluatorCode })} rows={10} label={t('evaluatorCode')} id={problemField(5, 'evaluatorCode')} />
                <Field label={t('evaluatorCommand')} wide>
                  <input value={w.evaluatorCommand} onChange={(event) => set({ evaluatorCommand: event.target.value })} placeholder="{python} {script} --candidate {candidate} --out {out} --work {work} --data {data}" />
                </Field>
              </>
            )}
            {w.evaluatorKind === 'metrics_json' && (
              <Field label={t('metricsFile')} wide>
                <input value={w.metricsFile} onChange={(event) => set({ metricsFile: event.target.value })} />
              </Field>
            )}
            {advanced(
              <>
                <Field label={t('evaluatorVersion')} wide>
                  <input value={w.evaluatorVersion} onChange={(event) => set({ evaluatorVersion: event.target.value })} />
                </Field>
                <CodeArea value={w.evaluatorConfig} onChange={(evaluatorConfig) => set({ evaluatorConfig })} rows={4} label={t('evaluatorConfig')} id={problemField(5, 'evaluatorConfig')} error={fault('evaluatorConfig')} />
                <Field label={t('iterations2')} error={fault('iterations')}>
                  <input id={problemField(5, 'iterations')} type="number" min={1} value={w.iterations} onChange={(event) => set({ iterations: event.target.value })} />
                </Field>
                <Field label={t('cPuct')}>
                  <input type="number" min={0.01} step={0.1} value={w.cPuct} onChange={(event) => set({ cPuct: event.target.value })} />
                </Field>
              </>,
            )}
          </>
        )
      }
    }
  })()

  // A step shows as broken once it was tried: not because a form the user has not reached is empty.
  const brokenAt = (number: number): boolean => problems.some((problem) => problem.startsWith(`${number}:`)) && (number < step || (number === step && showProblems))
  const here = problems.filter((problem) => problem.startsWith(`${step}:`))
  return (
    <div className={styles.wizard} data-testid="era-task-wizard">
      <ol className={styles.stepper}>
        {STEP_LABELS.map((label, index) => {
          const number = index + 1
          return (
            <li key={label}>
              <button type="button" className={`${styles.step} ${step === number ? styles.stepActive : ''} ${brokenAt(number) ? styles.stepBroken : ''}`} onClick={() => onStep(number)} aria-current={step === number ? 'step' : undefined}>
                <span className={styles.stepNumber}>{number}</span>
                {t(label)}
              </button>
            </li>
          )
        })}
      </ol>
      <div className={styles.form}>{stepBody}</div>
      {showProblems && here.length > 0 && (
        <div className={`${styles.muted} ${styles.tiny}`} role="alert">
          {t('stepHasProblems', { n: here.length })}
        </div>
      )}
    </div>
  )
}

import { useEffect, type ReactElement } from 'react'
import type { EntryInputView, EntrySummary } from '../../wire.ts'
import { formInputs, type EntryFormProblem, type EntryFormValues } from '../entryform.ts'
import type { EraLocaleKey, Translate } from '../locales.ts'
import { Field } from './Field.tsx'
import { PathField } from './PathField.tsx'
import { CheckInput, NumberInput, SelectInput, TextArea } from './controls.tsx'
import styles from '../EraPanel.module.css'

/** The id of a field of an entry's input, wherever the page asks for it to be focused. */
export const fieldId = (inputId: string): string => `era-field-${inputId}`

interface Props {
  entry: EntrySummary
  values: EntryFormValues
  problems: EntryFormProblem[]
  /** Whether an input's problem is shown: it was left, or a submit ran into it. */
  showProblem: (inputId: string) => boolean
  onChange: (id: string, value: string | boolean | undefined) => void
  onBlur: (inputId: string) => void
  /** The machine a file is looked for on. */
  target: { name: string }
  /** The input whose field gets the focus when the page is (re)shown. */
  focusId: string | null
  onFocused: () => void
  /** Why a typed file path is not usable on the machine, by input id; null when it is. */
  fileFault: (inputId: string) => string | null
  t: Translate
}

/**
 * What an original project takes as input, and nothing else. The inputs come first; what the
 * project is technically (its source, its command, its dependencies) sits folded below. No model
 * setting, round budget or guard line has a place on this form: those are the project's own.
 */
export function EntryStartForm({ entry, values, problems, showProblem, onChange, onBlur, target, focusId, onFocused, fileFault, t }: Props): ReactElement {
  // Back from another page: the field that had the focus gets it again.
  useEffect(() => {
    if (focusId === null) return
    const element = globalThis.document?.getElementById(fieldId(focusId))
    if (element !== undefined && element !== null) element.focus()
    onFocused()
    // Only a newly requested focus is acted on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId])

  const inputs = formInputs(entry)
  const question =
    entry.prompt.channel === 'builtin'
      ? t('builtinTask')
      : entry.prompt.channel === 'none'
        ? t('promptNone')
        : ''
  const questionNote = entry.prompt.channel === 'builtin' || entry.prompt.channel === 'none' ? entry.prompt.note : ''

  /** What will be sent for an input as it stands, and whether that can be undone. */
  const stateOf = (input: EntryInputView, raw: string | boolean | undefined): { text: string; undo: boolean } => {
    const emptyIsAValue = input.type === 'text' || input.type === 'file'
    if (raw === undefined) return { text: input.required ? t('willProvide') : t('usesDefault'), undo: false }
    if (raw === '' && emptyIsAValue) return { text: t('willSendEmpty'), undo: true }
    if (input.type !== 'flag' && String(raw).trim() === '') return { text: input.required ? t('willProvide') : t('usesDefault'), undo: false }
    return { text: input.type === 'flag' && raw === false ? t('usesDefault') : t('willSend'), undo: input.type !== 'flag' }
  }

  return (
    <div className={styles.detail} data-testid="era-entry-form">
      {question !== '' && (
        <p className={styles.muted}>
          {question}
          {questionNote !== '' && <span> {questionNote}</span>}
        </p>
      )}
      {!entry.launchable && entry.manual && (
        <div className={`${styles.msg} ${styles.tiny}`} data-testid="era-entry-manual">
          <strong>{t('entryManualTitle')}</strong>
          <p className={styles.hint}>{t('entryManual', { manual: entry.manual })}</p>
        </div>
      )}
      {entry.blockers.length > 0 && (
        <div className={`${styles.msg} ${styles.tiny}`} role="alert" data-testid="era-entry-blockers">
          <strong>{t('entryNotReady')}</strong>
          <ul className={styles.changes}>
            {entry.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}

      {inputs.length === 0 ? (
        entry.prompt.channel !== 'builtin' && entry.prompt.channel !== 'none' && <p className={styles.muted}>{t('noInputs')}</p>
      ) : (
        <div className={styles.form}>
          {inputs.map((input) => {
            const raw = values[input.id]
            const problem = problems.find((item) => item.id === input.id)
            const problemText = problem !== undefined && showProblem(input.id) ? t(`f_${problem.code}` as EraLocaleKey, { min: problem.min, max: problem.max }) : null
            const label = `${input.label || input.id}${input.required ? ' *' : ''}`
            const id = fieldId(input.id)
            const state = stateOf(input, raw)
            const hintParts = [input.channel === 'argv' && input.type !== 'file' ? t('channel_argv') : '', input.help].filter(Boolean)
            if (input.type === 'int' || input.type === 'number') {
              if (input.min !== null || input.max !== null) hintParts.push(t('rangeHint', { min: input.min ?? '−∞', max: input.max ?? '+∞' }))
            }
            if (input.default !== null && input.default !== undefined) hintParts.push(t('defaultHint', { value: String(input.default) }))
            const undo =
              state.undo ? (
                <button type="button" className={styles.link} onClick={() => onChange(input.id, undefined)}>
                  {t('omitAgain')}
                </button>
              ) : null
            const sent = (
              <span className={styles.hint}>
                {state.text}
                {undo && (
                  <>
                    {' · '}
                    {undo}
                  </>
                )}
              </span>
            )

            if (input.type === 'flag') {
              return (
                <label className={styles.field} key={input.id}>
                  <span className={styles.inline}>
                    <CheckInput checked={raw === true} onChange={(event) => onChange(input.id, event.target.checked)} onBlur={() => onBlur(input.id)} />
                    <span id={id} className={styles.fieldLabel}>
                      {label}
                    </span>
                  </span>
                  {input.help && <span className={styles.hint}>{input.help}</span>}
                  {problemText && <span className={styles.fieldError}>{problemText}</span>}
                </label>
              )
            }
            if (input.type === 'file') {
              return (
                <PathField
                  key={input.id}
                  t={t}
                  id={id}
                  label={label}
                  hint={hintParts.join(' · ')}
                  error={problemText ?? fileFault(input.id)}
                  value={typeof raw === 'string' ? raw : ''}
                  onChange={(path) => onChange(input.id, path)}
                  onBlur={() => onBlur(input.id)}
                  mode="file"
                  target={{ name: target.name }}
                  wide
                  buttonLabel={t('pickFileOn', { name: target.name })}
                />
              )
            }
            return (
              <Field key={input.id} id={id} label={label} hint={hintParts.join(' · ')} error={problemText} wide={input.type === 'text'}>
                {input.type === 'text' ? (
                  <TextArea rows={4} value={typeof raw === 'string' ? raw : ''} placeholder={input.required ? '' : t('usesDefault')} onChange={(event) => onChange(input.id, event.target.value)} onBlur={() => onBlur(input.id)} />
                ) : input.type === 'choice' ? (
                  <SelectInput value={typeof raw === 'string' ? raw : ''} onChange={(event) => onChange(input.id, event.target.value)} onBlur={() => onBlur(input.id)}>
                    <option value="">{t('usesDefault')}</option>
                    {input.choices.map((choice) => (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ))}
                  </SelectInput>
                ) : (
                  <NumberInput
                    value={typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''}
                    min={input.min ?? undefined}
                    max={input.max ?? undefined}
                    step={input.type === 'int' ? 1 : 'any'}
                    placeholder={input.default === null || input.default === undefined ? '' : String(input.default)}
                    onChange={(event) => onChange(input.id, event.target.value)}
                    onBlur={() => onBlur(input.id)}
                  />
                )}
                {sent}
              </Field>
            )
          })}
        </div>
      )}

      <details className={styles.details}>
        <summary>{t('launchInfo')}</summary>
        <dl className={styles.kv}>
          <dt>{t('source')}</dt>
          <dd>
            {entry.source.label} · {t('version')} {entry.source.version}
            {entry.source.commit ? <span className={styles.mono}> · {entry.source.commit}</span> : ''}
          </dd>
          {entry.interpreter && (
            <>
              <dt>{t('interpreter')}</dt>
              <dd className={`${styles.mono} ${styles.wrap}`}>{entry.interpreter}</dd>
            </>
          )}
          {entry.launch && (
            <>
              <dt>{t('command')}</dt>
              <dd className={`${styles.mono} ${styles.wrap}`}>{entry.launch.command.join(' ')}</dd>
              <dt>{t('workingDir')}</dt>
              <dd className={styles.mono}>{entry.launch.cwd}</dd>
            </>
          )}
          <dt>{t('outputDir')}</dt>
          <dd className={styles.mono}>{entry.outputs.root}</dd>
          {entry.credential && (
            <>
              <dt>{t('credential')}</dt>
              <dd>
                {entry.credential.label}
                <span className={styles.muted}>
                  {' '}
                  · {entry.credential.kind === 'env' ? entry.credential.name : entry.credential.path} ·{' '}
                  {entry.credential.present === null ? t('notProvided') : entry.credential.present ? t('credentialPresent') : t('credentialAbsent')}
                </span>
              </dd>
            </>
          )}
          <dt>{t('entryId')}</dt>
          <dd className={styles.mono}>{entry.entry_id}</dd>
        </dl>
        {entry.dependencies.length > 0 && (
          <ul className={styles.changes}>
            {entry.dependencies.map((item) => (
              <li key={`${item.kind}:${item.label}:${item.detail}`}>
                <span className={item.ok ? styles.okText : styles.errorText}>{item.ok ? '✓' : '✗'}</span> {item.label}
                <span className={styles.muted}> · {item.detail}</span>
              </li>
            ))}
          </ul>
        )}
        {entry.manual && entry.launchable && <p className={styles.muted}>{t('byHand', { manual: entry.manual })}</p>}
      </details>
    </div>
  )
}

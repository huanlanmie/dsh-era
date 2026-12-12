import type { ReactElement } from 'react'
import type { EntrySummary } from '../../wire.ts'
import type { EntryFormProblem, EntryFormValues } from '../entryform.ts'
import type { EraLocaleKey, Translate } from '../locales.ts'
import type { PathTarget } from './PathPicker.tsx'
import { Field } from './Field.tsx'
import { PathField } from './PathField.tsx'
import styles from '../EraPanel.module.css'

interface Props {
  entry: EntrySummary
  values: EntryFormValues
  problems: EntryFormProblem[]
  onChange: (id: string, value: string | boolean | undefined) => void
  /** Where a file input is looked for; omitted means this machine. */
  target: PathTarget | undefined
  t: Translate
}

/**
 * What an entry is on this machine and what it takes: whether it can start here and why not,
 * how it gets its question, and a control for each input it declares — nothing else. No model
 * setting, round budget or guard line has a place on this form.
 */
export function EntryStartForm({ entry, values, problems, onChange, target, t }: Props): ReactElement {
  const question =
    entry.prompt.channel === 'builtin'
      ? `${t('builtinTask')}${entry.prompt.note ? ` ${entry.prompt.note}` : ''}`
      : entry.prompt.channel === 'none'
        ? t('promptNone')
        : entry.prompt.note
  return (
    <div className={styles.detail} data-testid="era-entry-form">
      <section className={styles.section}>
        <p>{entry.summary}</p>
        <div className={styles.muted}>
          {t('originUpstream')} · {entry.source.label} · {t('version')} {entry.source.version}
          {entry.source.commit ? ` · ${entry.source.commit}` : ''}
        </div>
        {question && <div className={`${styles.banner} ${styles.bannerInfo}`}>{question}</div>}
        {!entry.launchable && entry.manual && <div className={`${styles.banner} ${styles.bannerWarn}`}>{t('entryManual', { manual: entry.manual })}</div>}
        {entry.blockers.length > 0 && (
          <ul className={styles.changes}>
            {entry.blockers.map((blocker) => (
              <li key={blocker} className={styles.errorText}>
                {blocker}
              </li>
            ))}
          </ul>
        )}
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
      </section>

      {entry.inputs.length > 0 && (
        <section className={styles.section}>
          <div className={styles.form}>
            {entry.inputs.map((input) => {
              const raw = values[input.id]
              const problem = problems.find((item) => item.id === input.id)
              const label = `${input.label || input.id}${input.required ? ' *' : ''}`
              const hint = [input.channel === 'argv' ? input.flag : t(`channel_${input.channel}`), input.help].filter(Boolean).join(' · ')
              const sent = raw === undefined ? t('willOmit') : raw === '' && (input.type === 'text' || input.type === 'file') ? t('willSendEmpty') : t('willSend')
              const footer = (
                <>
                  {hint && <span className={styles.muted}>{hint}</span>}
                  <span className={styles.muted}>
                    {sent}
                    {raw !== undefined && !(input.type === 'flag') ? (
                      <>
                        {' · '}
                        <button type="button" className={styles.link} onClick={() => onChange(input.id, undefined)}>
                          {t('omitAgain')}
                        </button>
                      </>
                    ) : null}
                  </span>
                  {problem && (
                    <span className={styles.errorText}>{t(`f_${problem.code}` as EraLocaleKey, { min: problem.min, max: problem.max })}</span>
                  )}
                </>
              )
              if (input.type === 'flag') {
                return (
                  <label key={input.id} className={styles.field}>
                    <span>
                      <input type="checkbox" checked={raw === true} onChange={(event) => onChange(input.id, event.target.checked)} /> {label}
                    </span>
                    {footer}
                  </label>
                )
              }
              if (input.type === 'file') {
                return (
                  <PathField
                    key={input.id}
                    t={t}
                    label={label}
                    hint=""
                    value={typeof raw === 'string' ? raw : ''}
                    onChange={(path) => onChange(input.id, path)}
                    mode="file"
                    target={target}
                    wide
                  />
                )
              }
              return (
                <Field key={input.id} label={label} wide={input.type === 'text'}>
                  {input.type === 'text' ? (
                    <textarea rows={3} value={typeof raw === 'string' ? raw : ''} onChange={(event) => onChange(input.id, event.target.value)} />
                  ) : input.type === 'choice' ? (
                    <select value={typeof raw === 'string' ? raw : ''} onChange={(event) => onChange(input.id, event.target.value)}>
                      <option value="">{t('willOmit')}</option>
                      {input.choices.map((choice) => (
                        <option key={choice} value={choice}>
                          {choice}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      value={typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''}
                      min={input.min ?? undefined}
                      max={input.max ?? undefined}
                      step={input.type === 'int' ? 1 : 'any'}
                      placeholder={input.default === null || input.default === undefined ? '' : String(input.default)}
                      onChange={(event) => onChange(input.id, event.target.value)}
                    />
                  )}
                  {footer}
                </Field>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}

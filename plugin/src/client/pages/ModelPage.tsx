import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import { Field } from '../components/Field.tsx'
import { PathField } from '../components/PathField.tsx'
import { NumberInput, SelectInput, TextInput } from '../components/controls.tsx'
import type { PageProps } from '../shell.ts'
import styles from '../EraPanel.module.css'

/** The form: numbers are kept as text so the user can type through empty and partial values. */
interface Form {
  kind: 'openai' | 'scripted'
  model: string
  baseUrl: string
  apiKeyEnv: string
  /** What the user typed this time; never the stored key. */
  apiKey: string
  temperature: string
  scriptedPrograms: string
}

function fromSettings(generator: NonNullable<PageProps['settings']>['generator']): Form {
  return {
    kind: generator.kind,
    model: generator.model,
    baseUrl: generator.baseUrl,
    apiKeyEnv: generator.apiKeyEnv,
    apiKey: '',
    temperature: String(generator.temperature),
    scriptedPrograms: generator.scriptedPrograms,
  }
}

/**
 * How the tasks of the plugin's own protocol get their candidates: a model that rewrites the
 * program, or a fixed sequence of scripts. This is for those tasks only — an original project
 * reads its own model configuration from its own environment, so this is not where a project's
 * credential problem is fixed. Saved on its own: nothing of the general settings is sent with it,
 * and the stored key itself is never sent to the browser.
 */
export function ModelPage({ api, t, settings, report, notice, reload }: PageProps): ReactElement | null {
  const [form, setForm] = useState<Form | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  // The form follows the settings until the user starts typing.
  useEffect(() => {
    if (settings !== null && !dirty) setForm(fromSettings(settings.generator))
  }, [settings, dirty])

  if (settings === null || form === null) return <div className={styles.muted}>{t('loading')}</div>

  const patch = (changes: Partial<Form>): void => {
    setDirty(true)
    setResult(null)
    setForm((current) => (current === null ? current : { ...current, ...changes }))
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      const generator = {
        kind: form.kind,
        model: form.model.trim(),
        baseUrl: form.baseUrl.trim(),
        apiKeyEnv: form.apiKeyEnv.trim(),
        temperature: Number(form.temperature),
        scriptedPrograms: form.scriptedPrograms.trim(),
      }
      // Only the generator is saved (a typed key is stored; an empty box keeps whatever is stored).
      await api.saveSettings({ generator }, form.apiKey.trim() === '' ? undefined : form.apiKey.trim())
      setDirty(false)
      await reload()
      notice(t('saved'))
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  const forget = async (): Promise<void> => {
    setSaving(true)
    try {
      await api.saveSettings({}, '')
      setDirty(false)
      await reload()
      notice(t('saved'))
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  const test = async (): Promise<void> => {
    setTesting(true)
    setResult(null)
    try {
      const typed = form.apiKey.trim()
      const result = await api.testModel({
        model: form.model.trim(),
        baseUrl: form.baseUrl.trim(),
        apiKeyEnv: form.apiKeyEnv.trim(),
        ...(typed === '' ? {} : { apiKey: typed }),
      })
      setResult({ ok: result.ok, text: result.ok ? `${t('modelTestOk', { ms: result.latencyMs })} — ${result.message}` : `${t('modelTestFail')} — ${result.message}` })
    } catch (error) {
      report(error)
    } finally {
      setTesting(false)
    }
  }

  const keyStatus = settings.apiKeyStored
    ? t('apiKeyStored')
    : settings.apiKeyFromEnv
      ? t('apiKeyFromEnv', { name: settings.generator.apiKeyEnv })
      : t('apiKeyNone')

  return (
    <section className={styles.box} data-testid="era-legacy-generator">
      <h2 className={styles.groupTitle}>{t('legacyGeneratorTitle')}</h2>
      <p className={`${styles.muted} ${styles.intro}`}>{t('legacyGeneratorScope')}</p>

      <div className={styles.form}>
        <Field label={t('generatorKind')} wide>
          <SelectInput value={form.kind} onChange={(event) => patch({ kind: event.target.value === 'openai' ? 'openai' : 'scripted' })}>
            <option value="openai">{t('gen_openai')}</option>
            <option value="scripted">{t('gen_scripted')}</option>
          </SelectInput>
        </Field>

        {form.kind === 'openai' ? (
          <>
            <Field label={t('modelName')}>
              <TextInput value={form.model} onChange={(event) => patch({ model: event.target.value })} placeholder="deepseek-chat" />
            </Field>
            <Field label={t('baseUrl')} hint={t('baseUrlHint')}>
              <TextInput value={form.baseUrl} onChange={(event) => patch({ baseUrl: event.target.value })} />
            </Field>
            <Field label={t('apiKeyEnv')} hint={t('apiKeyEnvHint')}>
              <TextInput value={form.apiKeyEnv} onChange={(event) => patch({ apiKeyEnv: event.target.value })} />
            </Field>
            <Field label={t('temperature')}>
              <NumberInput min={0} max={2} step={0.1} value={form.temperature} onChange={(event) => patch({ temperature: event.target.value })} />
            </Field>
            <Field label={t('apiKey')} hint={`${keyStatus} ${t('unsavedKeyHint')}`} wide>
              <TextInput
                type="password"
                value={form.apiKey}
                onChange={(event) => patch({ apiKey: event.target.value })}
                placeholder={settings.apiKeyStored ? '••••••••' : 'sk-…'}
                autoComplete="off"
              />
            </Field>
          </>
        ) : (
          <PathField t={t} label={t('scriptedPrograms')} hint={t('scriptedProgramsHint')} wide value={form.scriptedPrograms} onChange={(scriptedPrograms) => patch({ scriptedPrograms })} />
        )}
      </div>

      <div className={styles.actions}>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void save()} disabled={saving} data-testid="era-save-generator">
          {t('saveGenerator')}
        </button>
        {form.kind === 'openai' && (
          <button type="button" className={styles.button} onClick={() => void test()} disabled={testing || form.model.trim() === '' || form.baseUrl.trim() === ''}>
            {testing ? t('testing') : t('testModel')}
          </button>
        )}
        {settings.apiKeyStored && (
          <button type="button" className={`${styles.button} ${styles.buttonDanger}`} onClick={() => void forget()} disabled={saving}>
            {t('forgetKey')}
          </button>
        )}
      </div>
      {testResult && (
        <div className={`${styles.report} ${testResult.ok ? styles.reportOk : styles.reportError}`} role="status">
          {testResult.text}
        </div>
      )}
      {form.kind === 'openai' && !settings.apiKeyStored && !settings.apiKeyFromEnv && form.apiKey.trim() === '' && (
        <div className={`${styles.report} ${styles.reportWarn}`}>{t('apiKeyNone')}</div>
      )}
    </section>
  )
}

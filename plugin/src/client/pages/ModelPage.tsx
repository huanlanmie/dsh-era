import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import type { EraSettingsView } from '../../wire.ts'
import { Field } from '../components/Field.tsx'
import { PathField } from '../components/PathField.tsx'
import type { PageProps } from '../EraPanel.tsx'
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
  pollMs: string
  toolsEnabled: boolean
}

function fromSettings(view: EraSettingsView): Form {
  const { generator } = view
  return {
    kind: generator.kind,
    model: generator.model,
    baseUrl: generator.baseUrl,
    apiKeyEnv: generator.apiKeyEnv,
    apiKey: '',
    temperature: String(generator.temperature),
    scriptedPrograms: generator.scriptedPrograms,
    pollMs: String(view.pollMs),
    toolsEnabled: view.toolsEnabled,
  }
}

/**
 * The generator settings: which model (if any) writes the candidates, where its key comes
 * from, and the two general switches. Everything is saved through the settings store of the
 * host half and travels with every run; the stored key itself is never sent to the browser.
 */
export function ModelPage({ api, t, settings, report, notice, reload }: PageProps): ReactElement {
  const [form, setForm] = useState<Form | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  // The form follows the settings until the user starts typing.
  useEffect(() => {
    if (settings === null || dirty) return
    setForm(fromSettings(settings))
  }, [settings, dirty])

  if (settings === null || form === null) return <div className={styles.muted}>{t('loading')}</div>

  const patch = (changes: Partial<Form>) => {
    setDirty(true)
    setResult(null)
    setForm((current) => (current === null ? current : { ...current, ...changes }))
  }

  const save = async () => {
    const parsed = Number.parseInt(form.pollMs, 10)
    if (!Number.isFinite(parsed) || parsed < 500 || parsed > 60_000) {
      report(new Error(t('pollMs')))
      return
    }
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
      // A typed key is stored; an empty box keeps whatever is stored.
      await api.saveSettings({ generator, pollMs: parsed, toolsEnabled: form.toolsEnabled }, form.apiKey.trim() === '' ? undefined : form.apiKey.trim())
      setDirty(false)
      await reload()
      notice(t('saved'))
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  const forget = async () => {
    try {
      await api.saveSettings({}, '')
      setDirty(false)
      await reload()
      notice(t('saved'))
    } catch (error) {
      report(error)
    }
  }

  const test = async () => {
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
    <>
      <section className={styles.card}>
        <h3>{t('modelTitle')}</h3>
        <p className={`${styles.muted} ${styles.intro}`}>{t('modelIntro')}</p>

        <div className={styles.form}>
          <Field label={t('generatorKind')} wide>
            <select value={form.kind} onChange={(event) => patch({ kind: event.target.value === 'openai' ? 'openai' : 'scripted' })}>
              <option value="openai">{t('gen_openai')}</option>
              <option value="scripted">{t('gen_scripted')}</option>
            </select>
          </Field>

          {form.kind === 'openai' ? (
            <>
              <Field label={t('modelName')}>
                <input value={form.model} onChange={(event) => patch({ model: event.target.value })} placeholder="deepseek-chat" />
              </Field>
              <Field label={t('baseUrl')} hint={t('baseUrlHint')}>
                <input value={form.baseUrl} onChange={(event) => patch({ baseUrl: event.target.value })} />
              </Field>
              <Field label={t('apiKeyEnv')} hint={t('apiKeyEnvHint')}>
                <input value={form.apiKeyEnv} onChange={(event) => patch({ apiKeyEnv: event.target.value })} />
              </Field>
              <Field label={t('temperature')}>
                <input type="number" min={0} max={2} step={0.1} value={form.temperature} onChange={(event) => patch({ temperature: event.target.value })} />
              </Field>
              <Field label={t('apiKey')} hint={`${keyStatus} ${t('unsavedKeyHint')}`} wide>
                <input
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
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void save()} disabled={saving}>
            {t('save')}
          </button>
          {form.kind === 'openai' && (
            <button type="button" className={styles.button} onClick={() => void test()} disabled={testing || form.model.trim() === '' || form.baseUrl.trim() === ''}>
              {testing ? t('testing') : t('testModel')}
            </button>
          )}
          {settings.apiKeyStored && (
            <button type="button" className={`${styles.button} ${styles.buttonDanger}`} onClick={() => void forget()}>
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

      <section className={styles.card}>
        <h3>{t('general')}</h3>
        <div className={styles.form}>
          <Field label={t('pollMs')}>
            <input type="number" min={500} max={60_000} step={100} value={form.pollMs} onChange={(event) => patch({ pollMs: event.target.value })} />
          </Field>
          <Field label={t('toolsEnabled')} hint={t('toolsEnabledHint')}>
            <select value={form.toolsEnabled ? 'on' : 'off'} onChange={(event) => patch({ toolsEnabled: event.target.value === 'on' })}>
              <option value="on">{t('on')}</option>
              <option value="off">{t('off')}</option>
            </select>
          </Field>
        </div>
        <div className={styles.actions}>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void save()} disabled={saving}>
            {t('save')}
          </button>
        </div>
      </section>
    </>
  )
}

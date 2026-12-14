import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import { Field } from '../components/Field.tsx'
import { CheckInput, NumberInput } from '../components/controls.tsx'
import type { PageProps } from '../shell.ts'
import { ModelPage } from './ModelPage.tsx'
import styles from '../EraPanel.module.css'

/** The refresh interval as the form holds it: in seconds, as text, so the user can type through a partial value. */
const secondsOf = (pollMs: number): string => String(Math.round(pollMs / 100) / 10)

const POLL_MIN_SECONDS = 0.5
const POLL_MAX_SECONDS = 60
const POLL_FIELD = 'era-field-poll'

/**
 * "设置": the general settings of the panel, and — under a heading that says what it is for —
 * how the tasks of the plugin's own generate their candidates. The two are saved separately, so
 * saving one never sends what was typed into the other, and neither is the place to fix the
 * credentials of an original project (those are the project's own).
 */
export function SettingsPage(props: PageProps): ReactElement {
  const { api, t, settings, report, notice, reload, memory } = props
  const [pollSeconds, setPollSeconds] = useState('')
  const [pollTouched, setPollTouched] = useState(false)
  const [toolsEnabled, setToolsEnabled] = useState(true)
  const [toolsTouched, setToolsTouched] = useState(false)
  const [follow, setFollow] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // The form follows the settings until the user starts typing.
  useEffect(() => {
    if (settings === null) return
    if (!pollTouched) setPollSeconds(secondsOf(settings.pollMs))
    if (!toolsTouched) setToolsEnabled(settings.toolsEnabled)
    setFollow(memory.get().followLog)
  }, [settings, pollTouched, toolsTouched, memory])

  if (settings === null) return <div className={styles.muted}>{t('loading')}</div>

  const save = async (): Promise<void> => {
    // Only what was changed is sent: the generator's unsaved inputs are not this form's to send.
    const patch: Parameters<typeof api.saveSettings>[0] = {}
    if (pollTouched) {
      const ms = Math.round(Number(pollSeconds) * 1000)
      if (pollSeconds.trim() === '' || !Number.isFinite(ms) || ms < POLL_MIN_SECONDS * 1000 || ms > POLL_MAX_SECONDS * 1000) {
        setProblem(t('pollRange', { min: POLL_MIN_SECONDS, max: POLL_MAX_SECONDS }))
        globalThis.document?.getElementById(POLL_FIELD)?.focus()
        return
      }
      patch.pollMs = ms
    }
    if (toolsTouched) patch.toolsEnabled = toolsEnabled
    if (Object.keys(patch).length === 0) {
      notice(t('nothingToSave'))
      return
    }
    setProblem(null)
    setSaving(true)
    try {
      await api.saveSettings(patch)
      setPollTouched(false)
      setToolsTouched(false)
      await reload()
      notice(t('saved'))
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`${styles.page} ${styles.stack} ${styles.settings}`} data-testid="era-settings">
      <h1>{t('tab_settings')}</h1>

      <section className={styles.box} data-testid="era-settings-general">
        <h2 className={styles.groupTitle}>{t('generalSettings')}</h2>
        <div className={styles.settingRows}>
          <Field
            label={t('pollSeconds')}
            id={POLL_FIELD}
            hint={t('pollSecondsHint')}
            error={pollTouched && problem !== null ? problem : null}
          >
            <NumberInput
              min={POLL_MIN_SECONDS}
              max={POLL_MAX_SECONDS}
              step={0.5}
              value={pollSeconds}
              onChange={(event) => {
                setPollSeconds(event.target.value)
                setPollTouched(true)
                setProblem(null)
              }}
            />
          </Field>
          <Field label={t('toolsEnabled')} hint={t('toolsEnabledHint')}>
            <CheckInput role="switch" checked={toolsEnabled} onChange={event => {
              setToolsEnabled(event.target.checked)
              setToolsTouched(true)
            }} />
          </Field>
          <Field label={t('followLogSetting')} hint={t('followLogSettingHint')}>
            <CheckInput role="switch" checked={follow} onChange={event => {
              setFollow(event.target.checked)
              memory.setFollowLog(event.target.checked)
            }} />
          </Field>
        </div>
        <div className={styles.apart}>
          <p className={styles.muted}>{t('takesEffectNow')}</p>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void save()} disabled={saving} data-testid="era-save-general">
            {t('saveGeneral')}
          </button>
        </div>
      </section>

      <ModelPage {...props} />
    </div>
  )
}

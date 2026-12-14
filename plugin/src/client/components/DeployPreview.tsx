/**
 * "查看部署内容": what a deploy would do to one server, read from the server itself — where it
 * installs, which official source it installs, what service runs there now and what is going on
 * there. Nothing here is guessed: each line comes from the server's defaults, its health report
 * or the local service's report of the official tree, and says so when it has none.
 */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import type { EraApi } from '../api.ts'
import { describeError } from '../api.ts'
import { gpuSummary } from '../format.ts'
import type { Translate } from '../locales.ts'
import { installRoot, type SshTarget } from '../serverform.ts'
import { Dialog } from './Dialog.tsx'
import styles from '../EraPanel.module.css'

export function DeployPreview({
  api,
  t,
  target,
  /** The official source the deploy installs: the commit the local service reports. */
  officialCommit,
  busy,
  onDeploy,
  onClose,
}: {
  api: EraApi
  t: Translate
  target: SshTarget
  officialCommit: string | null
  /** A deploy is going: this one waits. */
  busy: boolean
  onDeploy: () => void
  onClose: () => void
}): ReactElement {
  const [defaults, setDefaults] = useState<{ runsDir: string; logDir: string; tasksDir: string } | null>(null)
  const [report, setReport] = useState<Awaited<ReturnType<EraApi['testTarget']>> | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void api.targetDefaults(target, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setDefaults(value)
      },
      () => undefined, // the folders are a convenience here; without them the rest still holds
    )
    void api
      .testTarget(target, controller.signal)
      .then(
        (value) => {
          if (!controller.signal.aborted) setReport(value)
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setProblem(describeError(error))
        },
      )
    return () => controller.abort()
  }, [api, target])

  const health = report?.health ?? null
  const gpu = gpuSummary(health?.gpus ?? [], t('sep'))
  const load = (health?.active_runs ?? 0) + (health?.queued_runs ?? 0)
  const rows: Array<[string, ReactNode]> = [
    [t('deployTarget'), <span key="host">{target.sshHost}</span>],
    [
      t('deployInstallsTo'),
      <span key="root" className={styles.mono}>
        {defaults === null ? t('loading') : (installRoot(defaults) ?? t('notReported'))}
      </span>,
    ],
    [
      t('deployOfficialVersion'),
      <span key="commit" className={styles.mono}>
        {officialCommit === null ? t('notReported') : officialCommit.slice(0, 12)}
      </span>,
    ],
  ]
  if (report === null && problem === null) rows.push([t('deployExisting'), t('loading')])
  else if (problem !== null) rows.push([t('deployExisting'), problem])
  else if (health === null) rows.push([t('deployExisting'), t('deployNoServiceYet')])
  else {
    rows.push([
      t('deployExisting'),
      <span key="service">
        {t('versionLine', { version: health.version })}
        {health.hostname ? ` · ${health.hostname}` : ''}
        {gpu ? ` · ${gpu.names}` : ''}
        <span className={styles.muted}> · {t('queueSummary', { active: health.active_runs, queued: health.queued_runs })}</span>
      </span>,
    ])
  }
  // The installer waits for queued runs, and for the runs of the plugin's own tasks; a run of an
  // original project is left to finish in its old release.
  const note = (health?.queued_runs ?? 0) > 0 ? t('deployWaitsQueued', { n: health?.queued_runs }) : health !== null && health.active_runs > 0 ? t('deployWaitsActive', { n: health.active_runs }) : null

  return (
    <Dialog
      title={t('viewDeploy')}
      onClose={onClose}
      testId="era-deploy-preview"
      footer={
        <>
          <button type="button" className={styles.button} data-autofocus onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={onDeploy} disabled={busy || report === null} data-testid="era-deploy-confirm">
            {t('deploy')}
          </button>
        </>
      }
    >
      <dl className={styles.kv}>
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {note !== null && <p className={`${styles.msg} ${styles.tiny}`}>{note}</p>}
      <p className={`${styles.muted} ${styles.tiny}`}>{t('deployWhatItDoes')}</p>
    </Dialog>
  )
}

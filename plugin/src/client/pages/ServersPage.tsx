import { Icon } from '../components/Icon.tsx'
/**
 * The "服务器" place: every machine ERA can run on, each with what is true of it right now and
 * the actions that change any of it — all through the settings store of the host half, so nothing
 * here needs a restart.
 *
 * Three things are told apart, each shown where it bears on a decision:
 *   - the list says whether the machine's service answers, and when that was last learned;
 *   - the source line says whether the official tree on that machine is the one it must be;
 *   - whether a project can start there is the project's own row, on the projects page.
 * A service that answers is not a machine where everything is ready.
 *
 * A deploy is followed here whichever page is shown (the panel remembers it), so leaving and
 * coming back finds it still going — and nobody starts a second one by clicking again.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { TargetConfig, TargetKind, TargetStatus, TargetTestReport } from '../../wire.ts'
import type { Translate } from '../locales.ts'
import { fmtWhen, gpuSummary } from '../format.ts'
import { menuKeys, placeMenu, useStore } from '../hooks.ts'
import type { DeployMemory } from '../memory.ts'
import type { PageProps } from '../shell.ts'
import { deployRecovery, deployStage, type DeployVerdict, type SshTarget } from '../serverform.ts'
import { ConfirmDialog } from '../components/Dialog.tsx'
import { DeployPreview } from '../components/DeployPreview.tsx'
import { ServerEditor } from '../components/ServerEditor.tsx'
import styles from '../EraPanel.module.css'

const KIND_LABEL = { local: 'kind_local', ssh: 'kind_ssh', url: 'kind_url' } as const
const STATUS_EVERY_SECONDS = 15

/** The address line of a server: where its service is reached from this machine. */
export function addressOf(target: TargetConfig): string {
  if (target.kind === 'ssh') return `${target.sshHost}:${target.remotePort} → 127.0.0.1:${target.localPort}`
  return target.serviceUrl
}

interface EditorOpen {
  /** The saved server being changed; null for a new one. */
  saved: TargetConfig | null
  hasPassword: boolean
  kind: TargetKind
  /** "保存并使用": another page asked for this machine and takes the user back once it is saved. */
  useAfterSave: boolean
}

/** What the server said became of a deploy that was cut short, in so many words. */
function VerdictLine({ verdict, t }: { verdict: DeployVerdict; t: Translate }): ReactElement {
  const version = (value: string): string => (value === '' ? '' : t('deployVersionIs', { version: value }))
  switch (verdict.kind) {
    case 'deployed':
      return <>{t('deployVerdictDeployed', { version: version(verdict.version) })}</>
    case 'previous': {
      // The same version number as the installed service does not say why it is the one that ran before: what it lacks does.
      const said =
        verdict.missing.length === 0
          ? version(verdict.version)
          : t('deployVersionIsMissing', { version: verdict.version, missing: verdict.missing.join('、') })
      return <>{verdict.restored ? t('deployVerdictRestored', { version: said }) : t('deployVerdictPrevious', { version: said })}</>
    }
    case 'absent':
      return <>{t('deployVerdictAbsent')}</>
    default:
      return <>{t('deployVerdictUnknown', { detail: verdict.detail })}</>
  }
}

/**
 * What a deploy looks like now, by its log: its phase, its latest output, and — once it failed —
 * what became of the old service. One that a restart of the host cut short has no result of its
 * own: what the server said became of it stands in place of one, and the log stays open.
 */
function DeployStatus({ deploy, onClear, onRecheck, t }: { deploy: DeployMemory; onClear: () => void; onRecheck: () => void; t: Translate }): ReactElement {
  const log = useRef<HTMLPreElement>(null)
  const last = deploy.lines.at(-1) ?? ''
  const stage = deployStage(deploy.lines)
  const failed = deploy.done && !deploy.interrupted && deploy.ok !== true
  const recovery = deployRecovery(deploy.lines, failed, deploy.hadService)
  const verdict = deploy.interrupted ? deploy.verdict : null

  // While it goes, the log shows its newest line; once it is over it stays where the user left it.
  useEffect(() => {
    const element = log.current
    if (!deploy.done && element !== null) element.scrollTop = element.scrollHeight
  }, [deploy.lines.length, deploy.done])

  return (
    <div className={`${styles.deployBox} ${deploy.done ? '' : styles.deployGoing}`} data-testid="era-deploy-status" aria-live="polite">
      <div className={styles.apart}>
        <strong className={deploy.done ? (deploy.interrupted ? styles.warnText : deploy.ok === true ? styles.okText : styles.errorText) : undefined}>
          {deploy.interrupted
            ? t('deployInterruptedOn', { name: deploy.name })
            : deploy.done
              ? deploy.ok === true
                ? t('deployDoneOn', { name: deploy.name })
                : t('deployFailedOn', { name: deploy.name })
              : t('deploying', { name: deploy.name })}
        </strong>
        {deploy.done && (
          <button type="button" className={styles.link} onClick={onClear}>
            {t('closeLog')}
          </button>
        )}
      </div>
      {!deploy.done && (
        <div className={`${styles.muted} ${styles.tiny}`} role="status">
          {stage === null ? t('deployWaiting') : t(`deployStage_${stage}`)}
          {last !== '' && <span className={styles.deployLast}> · {last}</span>}
        </div>
      )}
      {deploy.interrupted &&
        (verdict === null ? (
          <div className={`${styles.muted} ${styles.tiny}`} role="status" data-testid="era-deploy-verdict" data-verdict="asking">
            <span className={styles.row}>
              <span className={styles.spinner} aria-hidden="true" />
              {t('deployVerdictAsking', { name: deploy.name })}
            </span>
            {!deploy.fromRecord && deploy.lines.length === 0 && <span>{t('deployLogMissing')}</span>}
          </div>
        ) : (
          <div
            className={`${styles.tiny} ${verdict.kind === 'deployed' ? styles.okText : verdict.kind === 'previous' && verdict.restored ? styles.okText : verdict.kind === 'absent' ? styles.errorText : styles.warnText}`}
            data-testid="era-deploy-verdict"
            data-verdict={verdict.kind}
          >
            <VerdictLine verdict={verdict} t={t} />
            {verdict.kind === 'unknown' && (
              <button type="button" className={`${styles.button} ${styles.buttonSmall}`} onClick={onRecheck} data-testid="era-deploy-recheck">
                {t('deployVerdictAgain')}
              </button>
            )}
          </div>
        ))}
      {recovery === 'restored' && <div className={styles.tiny}>{t('deployRestored')}</div>}
      {recovery === 'unknown' && <div className={`${styles.tiny} ${styles.warnText}`}>{t('deployRecoveryUnknown')}</div>}
      {recovery === 'nothing-to-restore' && <div className={`${styles.tiny} ${styles.muted}`}>{t('deployNothingToRestore')}</div>}
      {/* The log of a deploy that was cut short stays open: it is what there is to debug with. */}
      <details className={styles.details} open={!deploy.done || deploy.interrupted}>
        <summary>{t('deployLog')}</summary>
        <pre ref={log} className={`${styles.pre} ${styles.preScroll} ${styles.deployLog}`}>
          {deploy.lines.join('\n') || (deploy.fromRecord ? t('loading') : t('deployLogEmpty'))}
        </pre>
      </details>
    </div>
  )
}

export function ServersPage({ api, t, targets, settings, report, notice, reload, memory, runs }: PageProps): ReactElement {
  const panel = useStore(memory)
  const { statusAt } = useStore(runs)
  const configs = settings?.targets ?? []
  const defaultTarget = settings?.defaultTarget ?? ''
  const localVersion = targets.find((target) => target.kind === 'local' && target.health)?.health?.version ?? null
  // The official source a deploy installs is the one this installation ships: the local service reports it.
  const officialCommit = targets.find((target) => target.health?.upstream?.commit)?.health?.upstream?.commit ?? null
  const deploys = Object.values(panel.deploys)
  const deploying = deploys.some((job) => !job.done)

  const [editor, setEditor] = useState<EditorOpen | null>(null)
  const [testingName, setTestingName] = useState<string | null>(null)
  const [listTest, setListTest] = useState<{ name: string; report: TargetTestReport } | null>(null)
  const [preview, setPreview] = useState<SshTarget | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<TargetConfig | null>(null)

  const statusOf = (name: string): TargetStatus | undefined => targets.find((target) => target.name === name)
  const sshOf = (target: TargetConfig): SshTarget | null => (target.kind === 'ssh' ? { ...target, kind: 'ssh' } : null)
  const savedHasPassword = (target: TargetConfig): boolean => (target as { hasPassword?: boolean }).hasPassword === true

  const openNew = (kind: TargetKind = 'ssh'): void => {
    setListTest(null)
    setEditor({ saved: null, hasPassword: false, kind, useAfterSave: memory.get().useAfterSave })
  }

  const openEdit = (saved: TargetConfig, hasPassword: boolean): void => {
    setListTest(null)
    setEditor({ saved, hasPassword, kind: saved.kind, useAfterSave: false })
  }

  // Another page may have asked for the form of a new machine of a particular kind.
  const consumed = useRef(false)
  useEffect(() => {
    if (consumed.current) return
    consumed.current = true
    const kind = memory.takeServerIntent()
    if (kind !== null) openNew(kind)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onSaved = async (name: string): Promise<void> => {
    const isNew = editor?.saved === null
    setEditor(null)
    await reload()
    notice(t('saved'))
    // A machine that was asked for from somewhere takes the user back there, selected.
    if (isNew) memory.machineSaved(name)
  }

  const testExisting = async (target: TargetConfig): Promise<void> => {
    setTestingName(target.name)
    setListTest(null)
    try {
      setListTest({ name: target.name, report: await api.testTarget(target) })
    } catch (error) {
      report(error)
    } finally {
      setTestingName(null)
    }
  }

  /** A saved server met again with a key that is not trusted: one action, then the test again. */
  const trustExisting = async (target: TargetConfig, line: string): Promise<void> => {
    setTestingName(target.name)
    try {
      await api.trustHostKey(target.sshHost, line)
      setListTest({ name: target.name, report: await api.testTarget(target) })
    } catch (error) {
      report(error)
    } finally {
      setTestingName(null)
    }
  }

  const startDeploy = (target: SshTarget): void => {
    setPreview(null)
    // Whether the server has a service now decides what a failure may have put back.
    const hadService = statusOf(target.name)?.online === true
    void api
      .deploy(target)
      .then(({ jobId }) => memory.setDeploy(target.name, { name: target.name, jobId, lines: [], done: false, ok: null, startedAt: Date.now(), hadService, interrupted: false, verdict: null, fromRecord: false, checks: 0 }))
      .catch(report)
  }

  const makeDefault = async (name: string): Promise<void> => {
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

  const remove = async (target: TargetConfig): Promise<void> => {
    setConfirmDelete(null)
    try {
      await api.saveSettings({ targets: configs.filter((item) => item !== target) })
      await reload()
    } catch (error) {
      report(error)
    }
  }

  const header = (
    <div className={styles.pageHead}>
      <div>
        <h1>{t('tab_servers')}</h1>
        <p className={`${styles.muted} ${styles.intro}`}>{t('serversIntro')}</p>
      </div>
      {editor === null && (
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => openNew()} data-testid="era-add-server">
          <Icon name="Plus" /> {t('addServer')}
        </button>
      )}
    </div>
  )

  if (settings === null) {
    return (
      <div className={styles.page}>
        {header}
        <p className={styles.muted}>{t('loading')}</p>
      </div>
    )
  }

  return (
    <div className={styles.page} data-testid="era-servers">
      {header}

      {editor !== null && (
        <ServerEditor
          api={api}
          t={t}
          configs={configs}
          saved={editor.saved}
          hasPassword={editor.hasPassword}
          kind={editor.kind}
          useAfterSave={editor.useAfterSave}
          onSaved={onSaved}
          onCancel={() => setEditor(null)}
          onPreview={(target) => setPreview(target)}
          report={report}
        />
      )}

      {editor === null && (
        <>
          <p className={`${styles.muted} ${styles.tiny}`}>{t('serversThreeLayers')}</p>
          {configs.length === 0 && (
            <div className={`${styles.detailEmpty} ${styles.muted}`} data-testid="era-no-servers">
              <p>{t('noServers')}</p>
              <div className={styles.row}>
                <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => openNew('local')} data-testid="era-setup-local">
                  {t('setUpLocal')}
                </button>
                <button type="button" className={styles.button} onClick={() => openNew('ssh')}>
                  {t('connectServer')}
                </button>
              </div>
            </div>
          )}

          {configs.length > 0 && (
            <ul className={styles.servers}>
              {configs.map((target) => {
                const status = statusOf(target.name)
                const health = status?.health ?? null
                const tree = health?.upstream
                const online = status?.online === true
                const gpu = gpuSummary(health?.gpus ?? [], t('sep'))
                const deploy = panel.deploys[target.name]
                const ssh = sshOf(target)
                const versionDiffers = health !== null && localVersion !== null && target.kind !== 'local' && health.version !== localVersion
                const busy = testingName !== null
                return (
                  <li className={styles.serverRow} key={target.name} data-testid="era-server-row" data-server={target.name}>
                    <div className={styles.serverHead}>
                      <span className={styles.tile}><Icon name={target.kind === 'local' ? 'Monitor' : 'Server'} /></span>
                      <div className={`${styles.tiny} ${styles.grow}`}>
                        <span className={styles.cellStatus}>
                          <strong>{target.name}</strong>
                          {target.name === defaultTarget && <span className={`${styles.badge} ${styles.badgeInfo}`}>{t('isDefault')}</span>}
                        </span>
                        <span className={styles.muted}>{t(KIND_LABEL[target.kind])} · <span className={styles.mono}>{addressOf(target)}</span></span>
                      </div>
                      <span data-testid="era-server-service" className={styles.cellStatus}>
                        <span className={`${styles.dot} ${online ? styles.dotOk : status === undefined ? styles.dotQuiet : styles.dotError}`} aria-hidden="true" />
                        {online ? t('online') : t('offline')} · {health ? t('versionLine', { version: health.version }) : t('notReported')}
                      </span>
                    </div>

                    {health && <div className={styles.serverFacts}>
                      {gpu ? <>
                        <div className={styles.tiny}>
                          <small>{t('gpuUsage')}</small>
                          <strong>{gpu.names} · {gpu.util}%</strong>
                        </div>
                        <div className={styles.tiny} title={t('gpuLine', { name: gpu.names, used: gpu.usedGb, total: gpu.totalGb, util: gpu.util })}>
                          <small>{t('memoryUsage')}</small>
                          <strong>{gpu.usedGb} / {gpu.totalGb} GB</strong>
                          {gpu.totalGb > 0 && <span className={styles.gauge} aria-hidden="true">
                            <span style={{ width: `${Math.min(100, Math.max(0, gpu.usedGb / gpu.totalGb * 100))}%` }} />
                          </span>}
                        </div>
                      </> : <span className={styles.muted}>{t('noGpu')}</span>}
                      <div className={styles.tiny}>
                        <small>{t('runQueue')}</small>
                        <strong>{t('queueSummary', { active: health.active_runs, queued: health.queued_runs })}</strong>
                      </div>
                    </div>}
                    {status?.detail && !online && <div className={`${styles.tiny} ${styles.errorText} ${styles.wrap}`}>{status.detail}</div>}

                    {deploy !== undefined && (
                      <DeployStatus deploy={deploy} onClear={() => memory.setDeploy(target.name, null)} onRecheck={() => memory.recheckDeploy(target.name)} t={t} />
                    )}

                    {listTest !== null && listTest.name === target.name && (
                      <div className={`${styles.report} ${listTest.report.serviceOk ? styles.reportOk : styles.reportWarn}`} data-testid="era-test-report" aria-live="polite">
                        <div className={styles.reportTitle}>{t('testingReport')}</div>
                        {listTest.report.messages.map((line, index) => (
                          <div key={index}>{line}</div>
                        ))}
                        {listTest.report.hostKey !== undefined && listTest.report.hostKey !== null && !listTest.report.serviceOk && (
                          <div className={styles.fingerprint} data-testid="era-trust-host">
                            <div>{t('trustHost')}</div>
                            <code className={styles.mono}>{listTest.report.hostKey.fingerprint}</code>
                            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => void trustExisting(target, listTest.report.hostKey?.line ?? '')} disabled={busy} data-testid="era-trust-and-retest">
                              {t('trustAndRetest')}
                            </button>
                          </div>
                        )}
                        {ssh !== null && !listTest.report.serviceOk && (
                          <div className={styles.row}>
                            <span>{t('serviceNotDeployed')}</span>
                            <button type="button" className={styles.button} onClick={() => setPreview(ssh)}>
                              {t('viewDeploy')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className={styles.apart}>
                      <div className={styles.serverSource}>
                        <span className={tree?.state === 'missing' || tree?.state === 'mismatch' ? styles.errorText : styles.muted} title={tree?.problems.join('\n') || tree?.commit} data-testid="era-server-source">
                          <Icon name={tree?.state === 'verified' ? 'ShieldCheck' : 'Folder'} />
                          {t('officialSource')} · {t(`tree_${tree?.state ?? 'unknown'}`, { commit: tree?.commit.slice(0, 12) ?? '' })}
                        </span>
                        {versionDiffers && <span className={styles.warnText}>{t('versionStale')}</span>}
                      </div>
                      <div className={styles.row}>
                        <button type="button" className={styles.button} onClick={() => void testExisting(target)} disabled={busy || deploying} data-testid="era-test-server">
                          <Icon name="Cable" /> {testingName === target.name ? t('testing') : t('testConnection')}
                        </button>
                        {ssh !== null && (
                          <button
                            type="button"
                            className={`${styles.button} ${health && (versionDiffers || tree?.state === 'mismatch' || tree?.state === 'missing') ? styles.buttonPrimary : ''}`}
                            onClick={() => setPreview(ssh)}
                            disabled={deploying || busy}
                            title={deploying ? t('deployInProgress') : undefined}
                            data-testid="era-deploy"
                          >
                            <Icon name="CloudUpload" /> {t('deploy')}
                          </button>
                        )}
                        <button type="button" className={styles.button} onClick={() => openEdit(target, savedHasPassword(target))} data-testid="era-edit-server">
                          <Icon name="Pencil" /> {t('editServer')}
                        </button>
                        <details className={styles.menu} onKeyDown={menuKeys} onToggle={(event) => placeMenu(event.currentTarget)}>
                          <summary className={styles.button} aria-label={t('moreActions')}>
                            ⋯
                          </summary>
                          <div className={styles.menuItems} data-menu-items="">
                            {target.name !== defaultTarget && (
                              <button type="button" className={styles.link} onClick={() => void makeDefault(target.name)}>
                                {t('setDefault')}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`${styles.link} ${styles.errorText}`}
                              onClick={() => {
                                // A server with runs going keeps them: it is not removed from under them.
                                const load = loadOf(target)
                                if (load > 0) report(new Error(t('serverBusy', { name: target.name, n: load })))
                                else setConfirmDelete(target)
                              }}
                              disabled={deploying}
                              data-testid="era-delete-server"
                            >
                              {t('deleteServer')}
                            </button>
                          </div>
                        </details>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {configs.length > 0 && (
            <p className={`${styles.muted} ${styles.tiny}`} data-testid="era-status-time">
              {t('statusRefreshed', { time: fmtWhen(new Date(statusAt).toISOString(), Date.now()), every: STATUS_EVERY_SECONDS })}
            </p>
          )}
        </>
      )}

      {preview !== null && (
        <DeployPreview api={api} t={t} target={preview} officialCommit={officialCommit} busy={deploying} onDeploy={() => startDeploy(preview)} onClose={() => setPreview(null)} />
      )}

      {confirmDelete !== null && (
        <ConfirmDialog
          title={t('deleteServer')}
          what={t('confirmDeleteServer', { name: confirmDelete.name })}
          confirmLabel={t('deleteServer')}
          cancelLabel={t('cancel')}
          onConfirm={() => void remove(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
          testId="era-confirm-delete-server"
        />
      )}
    </div>
  )
}

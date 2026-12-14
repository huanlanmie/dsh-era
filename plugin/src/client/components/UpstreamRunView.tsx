import { Icon } from './Icon.tsx'
import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import type { EntrySummary, FileContent, RunSummary, UpstreamArtifact, UpstreamRunDetail } from '../../wire.ts'
import { fmtBytes, fmtDurationIn, fmtValue, fmtTime, secondsBetween } from '../format.ts'
import type { EraLocaleKey, Translate } from '../locales.ts'
import { afterSelfTest, isSelfTestEntry, type NextStep } from '../onboarding.ts'
import { artifactGroups, downloadName, metricLines, negatedRmse, type MetricLine } from '../upstream.ts'
import { hasSampleFile } from '../sample.ts'
import { fileBytes } from '../filesave.ts'
import { copyText } from '../hooks.ts'
import { firstCause, neverRan, selfTestCount, type ErrorKind, type RunPhase } from '../runstate.ts'
import { MetricChart } from './MetricChart.tsx'
import { trendOf } from '../trend.ts'
import { LogView } from './LogView.tsx'
import styles from '../EraPanel.module.css'

/** The most a file may be to be brought back whole: the limit of `files.get`. */
const WHOLE_FILE_BYTES = 8_388_608

export type DetailTab = 'main' | 'log' | 'info'

interface Preview {
  title: string
  text: string
  truncated: boolean
}

/** A submitted value as shown in the table: a long text by its first 80 characters, whole in the log. */
function shown(value: string | number | boolean | null): string {
  if (value === null) return '–'
  const text = String(value)
  return text.length > 80 ? `${text.slice(0, 80)}…` : text
}

/** A file's digest by its first digits (the whole of it in the tooltip), and its size. */
function digestOf(sha256: string, sizeBytes: number | null): string {
  if (!sha256) return ''
  const size = sizeBytes === null ? '' : ` · ${fmtBytes(sizeBytes)}`
  return `${sha256.slice(0, 12)}…${size}`
}

/** One metric of the entry, with the files and places its numbers were read from. */
function MetricCard({ metric, onOpen, t }: { metric: MetricLine; onOpen: (path: string) => void; t: Translate }): ReactElement {
  const [source, setSource] = useState(false)
  const way = metric.direction === 'max' ? t('higherIsBetter') : t('lowerIsBetter')
  const name = (
    <>
      {metric.title}
      {metric.unit ? ` (${metric.unit})` : ''} · {way}
    </>
  )
  const files = [...new Set(metric.samples.map((sample) => sample.path ?? sample.file))]
  const converted = negatedRmse(metric)
  if (metric.problem) {
    return (
      <div className={styles.metricCard} data-testid="era-upstream-metric">
        <div className={styles.muted}>{name}</div>
        <div className={styles.errorText}>{metric.problem}</div>
      </div>
    )
  }
  // Keep arbitrary project labels intact. Only shorten the official verbose score label.
  const official = metric.id === 'best_neg_rmse' && converted !== null && metric.title.startsWith('最佳得分（负 RMSE')
  const title = official ? t('bestScoreTitle') : metric.title
  const trend = metric.value === null ? null : trendOf(metric.samples)
  const from = t('metricFrom', { n: metric.samples.length, file: files.join(t('sep')) })
  return (
    <div className={styles.metricCard} data-testid="era-upstream-metric">
      <div className={styles.apart}>
        <div className={styles.row} title={metric.title}>
          <h3>{title}</h3>
          <span className={styles.muted}>{official && `${t('negRmse')} · `}{way}</span>
        </div>
        {files.length > 0 && (
          <button type="button" className={styles.link} title={from} onClick={() => setSource(open => !open)} aria-expanded={source}>
            {source ? t('hideMetricSource') : t('viewMetricSource')} <Icon name="ExternalLink" />
          </button>
        )}
      </div>
      {metric.value !== null ? (
        <div className={trend ? styles.figure : undefined}>
          <div className={styles.metricNumber}>
            <div className={styles.metricRow}>
              <span className={styles.metricValue} title={String(metric.value)}>{fmtValue(metric.value, 6)}</span>
              {metric.unit && <small className={styles.metricUnit}>{metric.unit}</small>}
            </div>
            {converted !== null && <span title={t('rmseEquals', { rmse: converted })}>RMSE&nbsp; {fmtValue(converted, 6)}</span>}
          </div>
          {trend && <MetricChart trend={trend} title={official ? `${title}（${t('negRmse')}）` : title} t={t} />}
        </div>
      ) : metric.samples.map((sample, index) => (
        <div className={styles.metricRow} key={index}>
          <span className={styles.metricValue}>{fmtValue(sample.value)}</span>
          {metric.unit && <small className={styles.metricUnit}>{metric.unit}</small>}
          {sample.pointer !== '' && <small className={styles.metricUnit}>{sample.pointer}</small>}
        </div>
      ))}
      {source && (
        <div className={styles.tableWrap}>
          <p className={styles.muted}>{from}</p>
          <table className={styles.table}>
            <thead><tr>
              <th>{t('value')}</th><th>{t('metricFile')}</th><th>{t('metricPointer')}</th><th>{t('fileDigest')}</th>
            </tr></thead>
            <tbody>
              {metric.samples.map((sample, index) => (
                <tr key={index}>
                  <td>{sample.value}</td>
                  <td>
                    <button type="button" className={`${styles.link} ${styles.mono}`} onClick={() => onOpen(sample.path ?? sample.file)} title={sample.pointer}>
                      {sample.path ?? sample.file}
                    </button>
                  </td>
                  <td className={styles.mono}>{sample.pointer}</td>
                  <td className={styles.mono} title={sample.sha256}>{digestOf(sample.sha256, null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

const CAUSE: Record<ErrorKind, EraLocaleKey> = {
  quota: 'cause_quota',
  'rate-limit': 'cause_rate_limit',
  auth: 'cause_auth',
  module: 'cause_module',
  file: 'cause_file',
}

const CAUSE_NEXT: Record<ErrorKind, 'next_log' | 'next_credential' | 'next_environment'> = {
  quota: 'next_credential',
  'rate-limit': 'next_log',
  auth: 'next_credential',
  module: 'next_environment',
  file: 'next_environment',
}

/** How the service said a run failed, in a word. */
const FAILURE: Record<string, EraLocaleKey> = {
  cancelled: 'failure_cancelled',
  stopped: 'failure_stopped',
  experiment: 'failure_experiment',
  'no-result': 'failure_no-result',
  launch: 'failure_launch',
  'source-check': 'failure_source-check',
  interrupted: 'failure_interrupted',
}

interface Props {
  run: RunSummary
  detail: UpstreamRunDetail
  phase: RunPhase
  tab: DetailTab
  /** The entry as it is listed now, for the labels it gives its groups; null once it is not listed any more. */
  entry: EntrySummary | null
  machine: { name: string }
  loadFile: (path: string, maxBytes?: number) => Promise<FileContent>
  /** Brings a file back whole as a stream, whatever its size; null where that cannot be done (a service that predates it, the sample). */
  saveWhole: ((path: string) => Promise<void>) | null
  notice: (text: string) => void
  follow: boolean
  onFollow: (value: boolean) => void
  onTab: (tab: DetailTab) => void
  /** What there is to do on this machine once the self-test passed. */
  next: NextStep | null
  onNextProjects: () => void
  onNextConditions: (entryId: string) => void
  /** The read-only sample result (sample.ts): nothing of it is downloaded, and only the files it carries are looked at. */
  sample?: boolean
  /** Open the new-experiment page filled from this run ("用此配置新建"). */
  onReuse: () => void
  /** Open the read-only sample result in place of this run. */
  onSample: () => void
  /** Start adding a server of the user's own. */
  onServers: () => void
  t: Translate
}

/**
 * An original-entry run as the entry left it, in the order its state asks for: a finished run
 * opens on its results, a failed one on why, a running one on its newest output; the raw log
 * and how it was started sit behind their own tabs. There are no rounds, candidates or guard
 * verdicts on this page: the entry reports none, and nothing here is counted or judged.
 */
export function UpstreamRunView({ run, detail, phase, tab, entry, machine, loadFile, saveWhole, notice, follow, onFollow, onTab, next, onNextProjects, onNextConditions, sample = false, onReuse, onSample, onServers, t }: Props): ReactElement {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)

  // Another run closes whatever file was open.
  useEffect(() => {
    setPreview(null)
    setFileError(null)
  }, [run.run_id])

  const open = async (path: string): Promise<void> => {
    setFileError(null)
    try {
      const file = await loadFile(path)
      if (file.encoding !== 'utf-8') {
        setFileError(t('binaryFile', { size: fmtBytes(file.size_bytes) }))
        return
      }
      setPreview({ title: file.path, text: file.content, truncated: file.truncated })
    } catch (err) {
      setFileError(err instanceof Error ? err.message : String(err))
    }
  }

  /**
   * Brings a file back whole. Where the machine's service streams, it is read as it arrives,
   * whatever its size; elsewhere it comes in one answer up to a limit, and a file over it says
   * where the whole one is instead of saving a part as if it were all.
   */
  const save = async (path: string): Promise<void> => {
    setFileError(null)
    try {
      if (saveWhole !== null) {
        await saveWhole(path)
        return
      }
      const file = await loadFile(path, WHOLE_FILE_BYTES)
      if (file.truncated || file.size_bytes > WHOLE_FILE_BYTES) {
        notice(t('tooLargeToDownload', { limit: fmtBytes(WHOLE_FILE_BYTES), folder: detail.output_dir }))
        return
      }
      const url = URL.createObjectURL(new Blob([fileBytes(file) as BlobPart]))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = downloadName(path)
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      notice(err instanceof Error ? err.message : String(err))
    }
  }

  const copy = async (text: string): Promise<void> => {
    notice((await copyText(text)) ? t('copied') : t('copyFailed'))
  }

  // How long the entry has been running: until it ended, or until now while it still is (the
  // record is read again on every poll, so "now" moves).
  const duration = secondsBetween(detail.started_at, detail.finished_at ?? new Date().toISOString())
  const units = { h: t('unit_hour'), m: t('unit_min'), s: t('unit_sec') }
  const groups = artifactGroups(detail, entry, { records: t('records'), other: t('otherFiles') })
  const metrics = metricLines(detail.metrics)
  const selfTest = isSelfTestEntry(detail)
  const live = phase === 'running' || phase === 'stopping'

  const fileRow = (file: UpstreamArtifact) => {
    const tooLarge = saveWhole === null && file.size_bytes > WHOLE_FILE_BYTES
    // Where the whole file is, for a file that cannot be fetched whole from here.
    const where = `${machine.name} · ${detail.output_dir || '–'} · ${file.path}`
    return (
      <li className={styles.fileRow} key={file.path}>
        <span className={styles.tile} data-code={file.path.endsWith('.py')}>
          <Icon name={file.path.endsWith('.json') ? 'FileJson' : file.path.endsWith('.py') ? 'FileCode2' : 'FileText'} />
        </span>
        <span className={`${styles.tiny} ${styles.fileLabel}`}>
          <span className={`${styles.mono} ${styles.fileName}`} title={file.path}>{downloadName(file.path)}</span>
          <span className={styles.muted}>{fmtBytes(file.size_bytes)}</span>
        </span>
        {sample ? (
          // The sample is example data: what it carries can be looked at, nothing of it is taken away as a result.
          hasSampleFile(file.path) && (
            <button type="button" className={styles.link} onClick={() => void open(file.path)}>
              {t('view')}
            </button>
          )
        ) : tooLarge ? (
          // Over the limit the file is not fetched in part: it says exactly where the whole one is.
          <span className={styles.fileNote}>
            {t('tooLargeToDownload', { limit: fmtBytes(WHOLE_FILE_BYTES), folder: `${machine.name} · ${detail.output_dir || '–'}` })}{' '}
            <button type="button" className={styles.link} onClick={() => void copy(where)}>
              {t('copyPath')}
            </button>
          </span>
        ) : (
          <span className={styles.row}>
            <button type="button" className={styles.link} onClick={() => void open(file.path)}>
              {t('view')}
            </button>
            <button type="button" className={`${styles.button} ${styles.download}`} title={t('download')} aria-label={`${t('download')} ${downloadName(file.path)}`} onClick={() => void save(file.path)}>
              <Icon name="Download" />
            </button>
          </span>
        )}
      </li>
    )
  }

  const files = (title: string): ReactElement => (
    <section className={styles.stack} data-testid="era-upstream-artifacts">
      <h3>{title}</h3>
      {sample && <p className={styles.muted}>{t('sampleFilesNote')}</p>}
      {groups.filter((group) => group.id !== 'records').length === 0 ? (
        <p className={styles.muted}>{t('noOutputFiles')}</p>
      ) : (
        groups
          .filter((group) => group.id !== 'records')
          .map((group) => (
            <div key={group.id} className={styles.tiny}>
              {group.id !== 'other' && <div className={styles.muted}>{group.label}</div>}
              <ul className={styles.artifacts}>{group.files.map(fileRow)}</ul>
            </div>
          ))
      )}
      {groups
        .filter((group) => group.id === 'records')
        .map((group) => (
          <details className={styles.details} key={group.id}>
            <summary>{group.label}</summary>
            <ul className={styles.artifacts}>{group.files.map(fileRow)}</ul>
          </details>
        ))}
      {detail.artifacts_truncated && <p className={styles.muted}>{t('moreFiles', { folder: detail.output_dir })}</p>}
    </section>
  )

  if (preview !== null) {
    return (
      <div className={styles.tiny} data-testid="era-file-preview">
        <div className={styles.apart}>
          <strong className={styles.mono}>{preview.title}</strong>
          <button type="button" className={styles.link} onClick={() => setPreview(null)}>
            {t('backToLog')}
          </button>
        </div>
        {preview.truncated && <div className={styles.muted}>{t('truncated')}</div>}
        <pre className={`${styles.pre} ${styles.preScroll}`}>{preview.text}</pre>
      </div>
    )
  }

  if (tab === 'log') {
    return (
      <div className={styles.stack} data-testid="era-upstream-log">
        {fileError && <div className={`${styles.banner} ${styles.bannerError}`}>{fileError}</div>}
        <LogView
          text={detail.log_tail || (live ? '' : t('noLog'))}
          follow={follow}
          onFollow={onFollow}
          live={live}
          t={t}
          testId="era-upstream-log-text"
        />
        <div className={styles.row}>
          <button type="button" className={styles.button} onClick={() => void open(detail.log_path)}>
            {t('loadFullLog')}
          </button>
          {!sample && (
            <button type="button" className={styles.button} onClick={() => void save(detail.log_path)}>
              {t('download')}
            </button>
          )}
        </div>
        {detail.supervisor_log_tail && (
          <details className={styles.details}>
            <summary>{t('supervisorLog')}</summary>
            <pre className={`${styles.pre} ${styles.preScroll}`}>{detail.supervisor_log_tail}</pre>
          </details>
        )}
      </div>
    )
  }

  if (tab === 'info') {
    return (
      <div className={styles.stack} data-testid="era-upstream-info">
        {fileError && <div className={`${styles.banner} ${styles.bannerError}`}>{fileError}</div>}
        <dl className={styles.kv}>
          <dt>{t('runId')}</dt>
          <dd className={styles.mono}>
            {detail.run_id}{' '}
            <button type="button" className={styles.link} onClick={() => void copy(detail.run_id)}>
              {t('copy')}
            </button>
          </dd>
          <dt>{t('outputDir')}</dt>
          <dd className={`${styles.mono} ${styles.wrap}`}>
            {detail.output_dir || '–'}{' '}
            <button type="button" className={styles.link} onClick={() => void copy(detail.output_dir)}>
              {t('copyPath')}
            </button>
          </dd>
          <dt>{t('source')}</dt>
          <dd>
            {detail.source.label} · {t('version')} {detail.source.version}
            {detail.source.commit ? <span className={styles.mono}> · {detail.source.commit}</span> : ''}
          </dd>
          {detail.interpreter && (
            <>
              <dt>{t('interpreter')}</dt>
              <dd className={`${styles.mono} ${styles.wrap}`}>{detail.interpreter}</dd>
            </>
          )}
          {detail.credential && (
            <>
              <dt>{t('credential')}</dt>
              <dd>
                {detail.credential.label}
                <span className={styles.muted}>
                  {' '}
                  · {detail.credential.kind === 'env' ? detail.credential.name : detail.credential.path} ·{' '}
                  {detail.credential.present === null ? t('notProvided') : detail.credential.present ? t('credentialPresent') : t('credentialAbsent')}
                </span>
              </dd>
            </>
          )}
          <dt>{t('submission')}</dt>
          <dd>
            <table className={styles.table} data-testid="era-upstream-inputs">
              <thead>
                <tr>
                  <th>{t('input')}</th>
                  <th>{t('inputState')}</th>
                  <th>{t('value')}</th>
                </tr>
              </thead>
              {detail.inputs.length === 0 ? null : (
                <tbody>
                  {detail.inputs.map((record) => (
                    <tr key={record.id}>
                      <td className={styles.mono}>{record.id}</td>
                      <td className={styles.muted}>{t(`istate_${record.state}` as EraLocaleKey)}</td>
                      <td className={styles.mono}>
                        {record.state === 'service' ? '' : shown(record.value)}
                        {record.sha256 ? <span className={styles.muted} title={record.sha256}> {digestOf(record.sha256, record.size_bytes)}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {detail.inputs.length === 0 && <span className={styles.muted}>{t('noInputs')}</span>}
          </dd>
          <dt>{t('command')}</dt>
          <dd className={`${styles.mono} ${styles.wrap}`}>{detail.command.join(' ')}</dd>
          <dt>{t('workingDir')}</dt>
          <dd className={`${styles.mono} ${styles.wrap}`}>{detail.cwd || '–'}</dd>
          {detail.source_check && (
            <>
              <dt>{t('sourceCheck')}</dt>
              <dd className={detail.source_check.ok === true ? styles.okText : detail.source_check.ok === false ? styles.errorText : ''}>
                {detail.source_check.ok === true
                  ? t('sourceOk', { commit: detail.source_check.commit })
                  : t('sourceBad', { problems: detail.source_check.problems })}
              </dd>
            </>
          )}
          <dt>{t('process')}</dt>
          <dd>
            {detail.process.pid === null ? '–' : `pid ${detail.process.pid}`}
            {detail.process.started_at ? ` · ${fmtTime(detail.process.started_at)}` : ''}
            {detail.process.finished_at ? ` → ${fmtTime(detail.process.finished_at)}` : ''}
            {detail.process.exit_code !== null ? ` · ${t('exitCode')} ${detail.process.exit_code}` : ''}
          </dd>
        </dl>
      </div>
    )
  }

  // ---- the first screen, by how the run is doing -------------------------------------------------------

  if (selfTest && phase === 'log-only') {
    // The self-test says whether ERA can be started here and read back; it is not an experiment.
    const count = selfTestCount(detail.log_tail)
    return (
      <div className={`${styles.stack} ${styles.selfTestDone}`} data-testid="era-self-test-done">
        <div className={styles.row}>
          <span className={styles.doneIcon} aria-hidden="true">
            ✓
          </span>
          <div className={styles.tiny}>
            <h2>{t('selfTestPassedOn', { name: machine.name })}</h2>
            <span className={styles.muted}>{count === null ? t('selfTestPassedLog') : t('checksPassed', { n: count })}</span>
          </div>
        </div>
        <p className={styles.hint}>{t('selfTestMeans')}</p>
        {next?.kind === 'projects' && (
          <div className={styles.tiny}>
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={onNextProjects} data-testid="era-choose-project">
              {t('chooseExperimentProject')}
            </button>
            <ul className={styles.changes}>
              {next.ready.slice(0, 5).map((ready) => (
                <li key={ready.entry_id}>{ready.title}</li>
              ))}
            </ul>
          </div>
        )}
        {next?.kind === 'conditions' && (
          <div className={styles.tiny}>
            <p className={styles.hint}>{t('afterSelfTestConditions', { n: next.count })}</p>
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => onNextConditions(next.entry.entry_id)} data-testid="era-choose-project">
              {t('checkProjectConditions', { title: next.entry.title })}
            </button>
            <button type="button" className={styles.link} onClick={onNextProjects}>
              {t('viewOtherMachines')}
            </button>
          </div>
        )}
        {next?.kind === 'manual' && (
          <div className={styles.tiny} data-testid="era-after-self-test-manual">
            <p className={styles.hint}>{t('afterSelfTestManual')}</p>
            {/* Nothing to start from here yet: a finished experiment can still be looked at, and the ways to one are named. */}
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={onSample} data-testid="era-view-sample">
              {t('viewSample')}
            </button>
            <div className={styles.row}>
              <button type="button" className={styles.link} onClick={onNextProjects}>
                {t('howToAddProject')}
              </button>
              <button type="button" className={styles.link} onClick={onServers}>
                {t('connectServer')}
              </button>
            </div>
          </div>
        )}
        {next === null && (
          <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={onNextProjects} data-testid="era-choose-project">
            {t('chooseExperimentProject')}
          </button>
        )}
      </div>
    )
  }

  if (phase === 'queued') {
    return (
      <div className={`${styles.box} ${styles.tiny}`} data-testid="era-run-queued">
        <strong>{t('queuedOn', { name: machine.name })}</strong>
        <p className={styles.hint}>{t('queuedText')}</p>
        <p className={styles.muted}>{t('submittedAt', { time: fmtTime(detail.created_at) })}</p>
      </div>
    )
  }

  if (live) {
    return (
      <div className={styles.stack} data-testid="era-run-running" role="status">
        <div className={styles.row}>
          <span className={styles.spinner} aria-hidden="true" />
          <strong>{phase === 'stopping' ? t('stoppingText') : t('runningOn', { name: machine.name })}</strong>
        </div>
        <div className={styles.muted}>
          {t('elapsed')} {fmtDurationIn(duration, units)}
          {detail.started_at ? ` · ${t('startedAt', { time: fmtTime(detail.started_at) })}` : ''}
        </div>
        <h3>{t('latestOutput')}</h3>
        {detail.log_tail ? (
          <LogView text={detail.log_tail} follow={follow} onFollow={onFollow} live t={t} testId="era-upstream-tail" />
        ) : (
          <p className={styles.muted}>{t('noOutputYet')}</p>
        )}
      </div>
    )
  }

  if (phase === 'failed') {
    const failure = detail.failure
    const cause = firstCause(`${detail.error ?? ''}\n${detail.log_tail}`)
    // A project's own files are compared with what was registered: failing that means they changed since.
    const title =
      failure === ''
        ? t('failure_unknown')
        : failure === 'source-check' && entry?.origin === 'user'
          ? t('failure_files_changed')
          : t(FAILURE[failure] ?? 'failure_unknown')
    const nextStep = cause === null ? null : CAUSE_NEXT[cause.kind]
    const credential = detail.credential
    return (
      <div className={styles.stack} data-testid="era-run-failed">
        <div className={`${styles.msg} ${styles.tiny}`} role="alert">
          <strong>{title}</strong>
          {failure === 'experiment' && detail.exit_code !== null && <p className={styles.hint}>{t('exitedWith', { code: detail.exit_code })}</p>}
          {neverRan(detail) && <p className={styles.hint}>{t('neverRan')}</p>}
          {cause !== null ? <p className={styles.hint}>{t(CAUSE[cause.kind])}</p> : null}
        </div>
        {nextStep !== null && (
          <div className={styles.tiny}>
            <h3>{t('howToContinue')}</h3>
            <p className={styles.hint}>{t(nextStep)}</p>
            {nextStep === 'next_credential' && credential && (
              <p className={styles.muted}>
                {credential.label} · {credential.kind === 'env' ? credential.name : credential.path} ·{' '}
                {credential.present === null ? t('notProvided') : credential.present ? t('credentialPresent') : t('credentialAbsent')}
              </p>
            )}
            {nextStep === 'next_environment' && entry !== null && entry.dependencies.some((item) => !item.ok) && (
              <ul className={styles.changes}>
                {entry.dependencies
                  .filter((item) => !item.ok)
                  .map((item) => (
                    <li key={`${item.kind}:${item.label}`}>
                      <span className={styles.errorText}>✗</span> {item.label}
                      <span className={styles.muted}> · {item.detail}</span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
        <div className={styles.row}>
          <button type="button" className={styles.button} onClick={() => onTab('log')} data-testid="era-view-error-log">
            {t('viewErrorLog')}
          </button>
          {/* What this run was given (its inputs, command, credential) is on the next tab: the place to check a setting. */}
          <button type="button" className={styles.button} onClick={() => onTab('info')} data-testid="era-view-settings">
            {t('checkSettings')}
          </button>
          <button type="button" className={styles.button} onClick={onReuse} data-testid="era-reuse">
            {t('reuseConfig')}
          </button>
        </div>
        <details className={styles.details} open={cause === null}>
          <summary>{t('serviceWords')}</summary>
          <pre className={styles.pre}>{detail.error || t('noErrorText')}</pre>
        </details>
        {groups.some((group) => group.id !== 'records') && files(t('keptFiles'))}
      </div>
    )
  }

  if (phase === 'stopped') {
    return (
      <div className={styles.stack} data-testid="era-run-stopped">
        <h2>{detail.failure === 'cancelled' ? t('cancelledTitle') : t('stoppedTitle')}</h2>
        <p className={styles.hint}>{detail.failure === 'cancelled' ? t('cancelledText') : t('stoppedText')}</p>
        {detail.finished_at && <p className={styles.muted}>{t('endedAt', { time: fmtTime(detail.finished_at) })}</p>}
        {groups.some((group) => group.id !== 'records') && files(t('keptFiles'))}
        <div className={styles.row}>
          <button type="button" className={styles.button} onClick={onReuse} data-testid="era-reuse">
            {t('reuseConfig')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={`${styles.stack} ${styles.results}`} data-testid="era-upstream-results">
      {fileError && <div className={`${styles.banner} ${styles.bannerError}`}>{fileError}</div>}
      {metrics.length === 0 ? <p className={styles.muted}>{t('noMetricsExported')}</p> : metrics.map((metric) => <MetricCard key={metric.id} metric={metric} onOpen={(path) => void open(path)} t={t} />)}
      {files(t('resultFiles'))}
    </div>
  )
}

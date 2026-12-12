import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import type { EntrySummary, FileContent, RunSummary, UpstreamRunDetail } from '../../wire.ts'
import { fmtBytes, fmtDuration, fmtTime, fmtValue, secondsBetween } from '../format.ts'
import type { EraLocaleKey, Translate } from '../locales.ts'
import { artifactGroups, downloadName, metricLines, type MetricLine } from '../upstream.ts'
import { fileBytes } from '../filesave.ts'
import styles from '../EraPanel.module.css'

/** The most a file may be to be brought back whole: the limit of `files.get`. */
const WHOLE_FILE_BYTES = 8_388_608

/** A submitted value as shown in the table: a long text by its first line, whole in the log. */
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

interface Props {
  run: RunSummary
  detail: UpstreamRunDetail | null
  loading: boolean
  error: string | null
  /** The entry as it is listed now, for the labels it gives its groups; null once it is not listed any more. */
  entry: EntrySummary | null
  loadFile: (path: string, maxBytes?: number) => Promise<FileContent>
  notice: (text: string) => void
  t: Translate
}

interface Preview {
  title: string
  text: string
  truncated: boolean
}

/**
 * An original-entry run as the entry left it: what was submitted, how it was started, how it
 * ended, its raw log, the numbers it exported (each with the file it came from) and the files
 * it wrote. There are no rounds, candidates or guard verdicts on this page: the entry reports
 * none, and nothing here is counted or judged by the plugin.
 */
export function UpstreamRunView({ run, detail, loading, error, entry, loadFile, notice, t }: Props): ReactElement {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  // Another run closes whatever file was open.
  useEffect(() => {
    setPreview(null)
    setPreviewError(null)
  }, [run.run_id])

  if (error) return <div className={`${styles.banner} ${styles.bannerError}`}>{error}</div>
  if (detail === null) return <div className={styles.muted}>{loading ? t('loading') : t('noRun')}</div>

  const failureKey = detail.failure ? (`failure_${detail.failure}` as EraLocaleKey) : null
  // How long the entry has been running: until it ended, or until now while it still is (the
  // record is read again on every poll, so "now" moves).
  const duration = secondsBetween(detail.started_at, detail.finished_at ?? new Date().toISOString())
  const groups = artifactGroups(detail, entry, { records: t('records'), other: t('otherFiles') })
  const metrics = metricLines(detail.metrics)
  const builtin = entry?.prompt.channel === 'builtin'

  const open = async (path: string): Promise<void> => {
    setPreviewError(null)
    try {
      const file = await loadFile(path)
      if (file.encoding !== 'utf-8') {
        setPreviewError(t('binaryFile', { size: fmtBytes(file.size_bytes) }))
        return
      }
      setPreview({ title: file.path, text: file.content, truncated: file.truncated })
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err))
    }
  }

  /** Brings a file back whole. One that is too large for that says where it is instead of saving a part as if it were all. */
  const save = async (path: string): Promise<void> => {
    setPreviewError(null)
    try {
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

  const fileRow = (path: string, size: number) => (
    <li key={path}>
      <span className={styles.mono}>{path}</span>
      <span className={styles.muted}> · {fmtBytes(size)}</span>
      {' · '}
      <button type="button" className={styles.link} onClick={() => void open(path)}>
        {t('view')}
      </button>
      {' · '}
      <button type="button" className={styles.link} onClick={() => void save(path)}>
        {t('download')}
      </button>
    </li>
  )

  return (
    <div className={styles.detail} data-testid="era-upstream">
      <header className={styles.detailHeader}>
        <div>
          <div className={styles.detailTitle}>
            {detail.entry_title}
            <span className={`${styles.badge} ${run.state === 'failed' ? styles.badgeError : run.state === 'completed' ? styles.badgeOk : styles.badgeInfo}`}>
              {t(`state_${run.state}` as EraLocaleKey)}
            </span>
          </div>
          <div className={styles.muted}>
            {t('originUpstream')} · {detail.source.label} · {detail.source.version}
            {detail.source.commit ? ` · ${detail.source.commit}` : ''}
            {detail.started_at ? ` · ${t('elapsed')} ${fmtDuration(duration)}` : ''}
          </div>
        </div>
      </header>

      {run.error && (
        <div className={`${styles.banner} ${run.state === 'stopped' ? styles.bannerInfo : styles.bannerError}`}>
          <b>{failureKey ? t(failureKey) : ''}</b>
          <pre className={styles.pre}>{run.error}</pre>
        </div>
      )}
      {detail.supervisor_log_tail && (
        <details className={styles.details}>
          <summary>{t('supervisorLog')}</summary>
          <pre className={`${styles.pre} ${styles.preScroll}`}>{detail.supervisor_log_tail}</pre>
        </details>
      )}

      <section className={styles.section} data-testid="era-upstream-inputs">
        <h4>{t('submission')}</h4>
        {builtin && <p>{t('builtinTask')}</p>}
        {detail.inputs.length === 0 ? (
          <span className={styles.muted}>{t('noInputs')}</span>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t('input')}</th>
                <th>{t('inputState')}</th>
                <th>{t('value')}</th>
                <th>{t('fileDigest')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.inputs.map((record) => (
                <tr key={record.id}>
                  <td>{record.id}</td>
                  <td className={styles.muted}>{t(`istate_${record.state}` as EraLocaleKey)}</td>
                  <td className={styles.mono}>{shown(record.value)}</td>
                  <td className={styles.mono} title={record.sha256}>
                    {digestOf(record.sha256, record.size_bytes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={styles.section}>
        <h4>{t('launch')}</h4>
        <dl className={styles.kv}>
          <dt>{t('command')}</dt>
          <dd className={styles.mono}>{detail.command.join(' ')}</dd>
          <dt>{t('workingDir')}</dt>
          <dd className={styles.mono}>{detail.cwd || '–'}</dd>
          <dt>{t('outputDir')}</dt>
          <dd className={styles.mono}>{detail.output_dir || '–'}</dd>
          {detail.interpreter && (
            <>
              <dt>{t('interpreter')}</dt>
              <dd className={styles.mono}>{detail.interpreter}</dd>
            </>
          )}
          {detail.source_check && (
            <>
              <dt>{t('sourceCheck')}</dt>
              <dd className={detail.source_check.ok === true ? styles.okText : detail.source_check.ok === false ? styles.errorText : ''}>
                {detail.source_check.ok === true ? t('sourceOk', { commit: detail.source_check.commit }) : t('sourceBad', { problems: detail.source_check.problems })}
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
      </section>

      <section className={styles.section} data-testid="era-upstream-metrics">
        <h4>{t('metrics')}</h4>
        {metrics.length === 0 ? (
          <span className={styles.muted}>{t('noMetrics')}</span>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t('metric')}</th>
                <th>{t('value')}</th>
                <th>{t('metricSource')}</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((metric) => (
                <MetricRows key={metric.id} metric={metric} open={open} t={t} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={styles.section} data-testid="era-upstream-log">
        <h4>{preview ? preview.title : t('rawLog')}</h4>
        {previewError && <div className={`${styles.banner} ${styles.bannerError}`}>{previewError}</div>}
        {preview ? (
          <>
            <div className={styles.muted}>
              {preview.truncated ? `${t('truncated')} · ` : ''}
              <button type="button" className={styles.link} onClick={() => setPreview(null)}>
                {t('backToLog')}
              </button>
            </div>
            <pre className={`${styles.pre} ${styles.preScroll}`}>{preview.text}</pre>
          </>
        ) : (
          <>
            <pre className={`${styles.pre} ${styles.preScroll}`}>{detail.log_tail || (run.state === 'running' ? t('running') : t('noLog'))}</pre>
            <button type="button" className={styles.button} onClick={() => void open(detail.log_path)}>
              {t('loadFullLog')}
            </button>
            {'  '}
            <button type="button" className={styles.button} onClick={() => void save(detail.log_path)}>
              {t('download')}
            </button>
          </>
        )}
      </section>

      <section className={styles.section} data-testid="era-upstream-artifacts">
        <h4>{t('artifacts')}</h4>
        {detail.artifacts.length === 0 ? (
          <span className={styles.muted}>{t('noArtifacts')}</span>
        ) : (
          groups.map((group) => (
            <div key={group.id}>
              <div className={styles.muted}>{group.label}</div>
              <ul className={styles.artifacts}>{group.files.map((file) => fileRow(file.path, file.size_bytes))}</ul>
            </div>
          ))
        )}
        {detail.artifacts_truncated && <div className={styles.muted}>{t('moreFiles', { folder: detail.output_dir })}</div>}
      </section>
    </div>
  )
}

/**
 * One metric of the entry. A single number is a row; a list the entry exported is a row per
 * value. Each names the file and the place in it the number was read from.
 */
function MetricRows({ metric, open, t }: { metric: MetricLine; open: (path: string) => Promise<void>; t: Translate }): ReactElement {
  const way = metric.direction === 'max' ? t('higherIsBetter') : t('lowerIsBetter')
  const name = (
    <>
      {metric.title}
      {metric.unit ? ` (${metric.unit})` : ''}
      <span className={styles.muted}> · {way}</span>
    </>
  )
  if (metric.problem) {
    return (
      <tr>
        <td>{name}</td>
        <td className={styles.errorText} colSpan={2}>
          {metric.problem}
        </td>
      </tr>
    )
  }
  if (metric.value !== null) {
    return (
      <tr>
        <td>{name}</td>
        <td>{fmtValue(metric.value)}</td>
        <td>
          {[...new Set(metric.samples.map((sample) => sample.path ?? sample.file))].map((path) => (
            <button key={path} type="button" className={`${styles.link} ${styles.mono}`} onClick={() => void open(path)} title={metric.samples[0]?.pointer}>
              {path}
            </button>
          ))}
        </td>
      </tr>
    )
  }
  return (
    <>
      {metric.samples.map((sample, index) => (
        <tr key={`${metric.id}:${index}`}>
          <td>{index === 0 ? name : ''}</td>
          <td>{fmtValue(sample.value)}</td>
          <td>
            <button type="button" className={`${styles.link} ${styles.mono}`} onClick={() => void open(sample.path ?? sample.file)}>
              {sample.pointer}
            </button>
            <span className={styles.muted}> · {sample.file}</span>
          </td>
        </tr>
      ))}
    </>
  )
}

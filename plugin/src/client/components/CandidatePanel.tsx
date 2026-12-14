import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'

import { DiffView } from './DiffView.tsx'
import { fmtBytes, fmtDelta, fmtDuration, fmtValue, secondsBetween } from '../format.ts'
import type { EraLocaleKey } from '../locales.ts'
import type { CandidateDetail, FileContent } from '../../wire.ts'
import styles from '../EraPanel.module.css'

type Tab = 'diff' | 'config' | 'log' | 'artifacts'

interface Props {
  detail: CandidateDetail | null
  loading: boolean
  error: string | null
  parentMetrics: Record<string, number> | null
  baselineMetrics: Record<string, number> | null
  loadFile: (path: string) => Promise<FileContent>
  onSelect: (id: string) => void
  /** The metric the chart and the table are plotting: the one number here that they show, said so beside it. */
  plottedMetric?: string | null
  t: (key: EraLocaleKey, params?: Record<string, unknown>) => string
}

const ACTIVE: ReadonlySet<string> = new Set(['queued', 'generating', 'executing', 'evaluating'])

/** One candidate: hypothesis, metrics with guard verdicts, code diff, config, log, artifacts. */
export function CandidatePanel(props: Props): ReactElement {
  const { detail, loading, error, parentMetrics, baselineMetrics, loadFile, onSelect, plottedMetric = null, t } = props
  const [tab, setTab] = useState<Tab>('diff')
  const [diffTarget, setDiffTarget] = useState<'parent' | 'baseline'>('parent')
  const [preview, setPreview] = useState<{ title: string; text: string; truncated: boolean } | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  // A different candidate resets the open tab and any file preview.
  useEffect(() => {
    setTab('diff')
    setDiffTarget('parent')
    setPreview(null)
    setPreviewError(null)
  }, [detail?.candidate_id])

  if (loading && detail === null) return <div className={styles.muted}>{t('loading')}</div>
  if (error) return <div className={`${styles.banner} ${styles.bannerError}`}>{error}</div>
  if (detail === null) return <div className={`${styles.detailEmpty} ${styles.muted}`}>{t('pickCandidate')}</div>

  const failure = detail.failure
  // Each metric against the baseline program's value (hidden until the candidate has metrics).
  const baselineDeltas = baselineMetrics
    ? Object.keys(detail.metrics).map((name) => {
        const delta = (detail.metrics[name] ?? Number.NaN) - (baselineMetrics[name] ?? Number.NaN)
        return `${name} ${fmtDelta(delta)}`
      })
    : []
  const duration = secondsBetween(detail.started_at ?? null, detail.finished_at ?? null)
  const stateKey = `cstate_${detail.state}` as EraLocaleKey
  const active = ACTIVE.has(detail.state)
  const openFile = async (path: string): Promise<void> => {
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
  const logPath = detail.artifacts.find((a) => a.kind === 'log')?.path ?? (detail.attempts[0]?.log_path ?? null)

  return (
    <div className={styles.detail} data-testid="era-detail">
      <header className={styles.detailHeader}>
        <div>
          <div className={styles.detailTitle}>
            {detail.candidate_id}
            <span className={`${styles.badge} ${detail.state === 'failed' ? styles.badgeError : active ? styles.badgeInfo : styles.badgeOk}`}>
              {t(stateKey)}
            </span>
          </div>
          <div className={styles.muted}>
            {t('round', { n: detail.iteration })} · {t('parent')}:{' '}
            {detail.parent_id ? (
              <button type="button" className={styles.link} onClick={() => onSelect(detail.parent_id as string)}>
                {detail.parent_id}
              </button>
            ) : (
              '–'
            )}
            {duration !== null ? ` · ${fmtDuration(duration)}` : ''}
            {detail.cached ? ` · ${t('cachedScore')}` : ''}
          </div>
        </div>
        {detail.epoch !== null && detail.epochs && (
          <div className={styles.detailProgress}>
            {t('epoch', { done: detail.epoch, total: detail.epochs })}
            <progress className={styles.progressBar} max={detail.epochs} value={detail.epoch} />
          </div>
        )}
      </header>

      {failure && detail.state === 'failed' && (
        <div className={`${styles.banner} ${styles.bannerError}`}>
          <b>{t('failedAt', { stage: failure.stage })}</b>
          <pre className={styles.pre}>{failure.reason}</pre>
        </div>
      )}
      {failure && detail.state === 'stopped' && (
        <div className={`${styles.banner} ${styles.bannerInfo}`}>
          <b>{t('stoppedByUser')}</b>
        </div>
      )}
      {detail.score_reason && <div className={`${styles.banner} ${styles.bannerWarn}`}>{detail.score_reason}</div>}

      <section className={styles.section}>
        <h4>{t('hypothesis')}</h4>
        <p className={styles.hypothesis}>{detail.hypothesis || <span className={styles.muted}>{t('noHypothesis')}</span>}</p>
        {detail.changes.length > 0 && (
          <ul className={styles.changes}>
            {detail.changes.map((change, index) => (
              <li key={index}>{change}</li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section}>
        <h4>{t('metrics')}</h4>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t('metric')}</th>
              <th>{detail.candidate_id}</th>
              <th>Δ {t('vsParent')}</th>
              <th>{t('guards')}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(detail.metrics).length === 0 && (
              <tr>
                <td colSpan={4} className={styles.muted}>
                  {active ? t('waitingForEval') : t('noMetrics')}
                </td>
              </tr>
            )}
            {Object.entries(detail.metrics).map(([name, value]) => {
              const guard = detail.guards.find((g) => g.metric === name)
              const parentValue = parentMetrics?.[name]
              // The number the chart and the table show for this candidate is this one: it is marked, so it can be found.
              const plotted = name === plottedMetric
              return (
                <tr key={name} className={plotted ? styles.rowPlotted : ''}>
                  <td>
                    {name === detail.primary_metric ? <b>{name}</b> : name}
                    {plotted && <span className={styles.muted}> · {t('plottedMetric')}</span>}
                  </td>
                  <td>{fmtValue(value)}</td>
                  <td className={styles.muted}>{parentValue === undefined ? '–' : fmtDelta(value - parentValue)}</td>
                  <td className={guard ? (guard.passed ? styles.okText : styles.errorText) : styles.muted}>
                    {guard ? `${guard.op} ${fmtValue(guard.value, 3)} · ${guard.passed ? t('passed') : t('violated')}` : ''}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {detail.guards.length === 0 && <div className={styles.muted}>{t('noGuards')}</div>}
        {baselineDeltas.length > 0 && detail.parent_id !== null && (
          <div className={styles.muted}>
            {t('vsBaseline')}: {baselineDeltas.join(' · ')}
          </div>
        )}
      </section>

      <nav className={styles.tabs} role="tablist">
        {(['diff', 'config', 'log', 'artifacts'] as Tab[]).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            className={`${styles.tab} ${tab === name ? styles.tabActive : ''}`}
            onClick={() => setTab(name)}
          >
            {t(`tab_${name}`)}
          </button>
        ))}
      </nav>

      {tab === 'diff' && (
        <section className={styles.section}>
          <div className={styles.segmented}>
            <button type="button" className={diffTarget === 'parent' ? styles.tabActive : ''} onClick={() => setDiffTarget('parent')}>
              {t('diff', { id: detail.parent_id ?? 'C00' })}
            </button>
            <button type="button" className={diffTarget === 'baseline' ? styles.tabActive : ''} onClick={() => setDiffTarget('baseline')}>
              {t('diffBaseline')}
            </button>
          </div>
          {diffTarget === 'parent' ? (
            <DiffView text={detail.diff_vs_parent} emptyText={t('noDiff')} />
          ) : detail.candidate_id === 'C00' ? (
            <p className={styles.muted}>{t('isBaseline')}</p>
          ) : (
            <DiffView text={detail.diff_vs_baseline} emptyText={t('noDiff')} />
          )}
          <details className={styles.details}>
            <summary>{t('programPath', { path: detail.program_path || 'program' })}</summary>
            <pre className={styles.pre}>{detail.program}</pre>
          </details>
        </section>
      )}

      {tab === 'config' && (
        <section className={styles.section}>
          <dl className={styles.kv}>
            <dt>model</dt>
            <dd>{detail.model || '–'}</dd>
            <dt>commit</dt>
            <dd className={styles.mono}>{detail.commit ?? '–'}</dd>
            <dt>program</dt>
            <dd className={styles.mono}>{detail.program_hash ? `${detail.program_hash.slice(0, 16)}…` : '–'}</dd>
            {detail.seed !== null && (
              <>
                <dt>seed</dt>
                <dd>{detail.seed}</dd>
              </>
            )}
          </dl>
          <pre className={styles.pre}>{JSON.stringify(detail.config, null, 2)}</pre>
        </section>
      )}

      {tab === 'log' && (
        <section className={styles.section}>
          {previewError && <div className={`${styles.banner} ${styles.bannerError}`}>{previewError}</div>}
          {preview ? (
            <>
              <div className={styles.muted}>
                {preview.title}
                {preview.truncated ? ` · ${t('truncated')}` : ''}
              </div>
              <pre className={`${styles.pre} ${styles.preScroll}`}>{preview.text}</pre>
            </>
          ) : (
            <>
              <pre className={`${styles.pre} ${styles.preScroll}`}>{detail.log_tail || (active ? t('running') : t('noLog'))}</pre>
              {logPath && (
                <button type="button" className={styles.button} onClick={() => void openFile(logPath)}>
                  {t('loadFullLog')}
                </button>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'artifacts' && (
        <section className={styles.section}>
          {previewError && <div className={`${styles.banner} ${styles.bannerError}`}>{previewError}</div>}
          {preview ? (
            <>
              <div className={styles.muted}>
                {preview.title}
                {preview.truncated ? ` · ${t('truncated')}` : ''}
              </div>
              <pre className={`${styles.pre} ${styles.preScroll}`}>{preview.text}</pre>
            </>
          ) : detail.artifacts.length === 0 ? (
            <span className={styles.muted}>{t('noArtifacts')}</span>
          ) : (
            <ul className={styles.artifacts}>
              {detail.artifacts.map((artifact) => (
                <li key={artifact.path}>
                  <span className={styles.artifactKind}>{artifact.kind}</span>
                  <button type="button" className={styles.link} onClick={() => void openFile(artifact.path)}>
                    {artifact.path}
                  </button>
                  <span className={styles.muted}>{artifact.label ? ` · ${artifact.label}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

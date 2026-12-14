import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useMemo } from 'react'
import type { FileContent, RunSummary, TaskSummary } from '../../wire.ts'
import { fmtDurationIn, fmtTime, secondsBetween } from '../format.ts'
import { scrollingParent } from '../hooks.ts'
import type { Translate } from '../locales.ts'
import { emptyView, foldEvents, rowById, type RunView } from '../../viewmodel.ts'
import type { CandidateView, RunDetail as RunDetailState } from '../runstore.ts'
import { CandidatePanel } from './CandidatePanel.tsx'
import { Kpis } from './Kpis.tsx'
import { LogView } from './LogView.tsx'
import { ProgressList } from './ProgressList.tsx'
import { Scatter, toPoints } from './Scatter.tsx'
import type { DetailTab } from './UpstreamRunView.tsx'
import styles from '../EraPanel.module.css'

interface Props {
  detail: RunDetailState
  run: RunSummary
  task: TaskSummary | undefined
  candidate: CandidateView
  tab: DetailTab
  onSelect: (id: string) => void
  onMetric: (metric: string) => void
  loadFile: (path: string, maxBytes?: number) => Promise<FileContent>
  t: Translate
}

/** What had the focus and where things were scrolled when the detail was opened: all of it goes back when the detail closes. */
interface Place {
  opener: HTMLElement | null
  scroller: HTMLElement | null
  scrollTop: number
  tableTop: number
}

/**
 * A run of a task of the plugin's own (what versions before original entries started): its
 * rounds, the candidate scatter, the guard lines, and any candidate down to its diff, config,
 * log and artifacts. It is the plugin's search that is shown here, never an original entry's.
 *
 * The chart and the table find the same candidate: hovering or focusing points one out in both
 * and changes nothing, and choosing it — a click, or Enter — is what both and the detail then
 * show. The detail is opened on demand: a drawer over the analysis on a wide panel, a page of
 * its own on a narrow one. Closing it leaves the chart and the table exactly as they were.
 */
export function PluginRunView({ detail, run, task, candidate, tab, onSelect, onMetric, loadFile, t }: Props): ReactElement {
  const view: RunView = useMemo(() => foldEvents(emptyView(), detail.events), [detail.events])
  const direction = task?.direction ?? 'max'
  const plottedMetric = candidate.metric ?? task?.primary_metric ?? 'value'
  const points = useMemo(() => toPoints(view, plottedMetric, task?.primary_metric), [view, plottedMetric, task?.primary_metric])
  const metricChoices = useMemo(() => {
    const names = new Set<string>()
    if (task?.primary_metric) names.add(task.primary_metric)
    for (const row of view.rows) for (const name of Object.keys(row.metrics)) names.add(name)
    if (view.baseline) for (const name of Object.keys(view.baseline.metrics)) names.add(name)
    return [...names]
  }, [task, view])
  const active = run.state === 'running' || run.state === 'queued'
  const shown = candidate.detail !== null && candidate.detail.candidate_id === candidate.id ? candidate.detail : null
  const selectedRow = candidate.id === null ? undefined : rowById(view, candidate.id)
  const parentRow = selectedRow?.parentId ? rowById(view, selectedRow.parentId) : undefined

  // ---- the detail of one candidate: opened on demand, closed back to where it was opened from -----------------
  const [hovered, setHovered] = useState<string | null>(null)
  const [locate, setLocate] = useState<{ id: string; n: number } | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const layer = useRef<HTMLElement>(null)
  const table = useRef<HTMLDivElement>(null)
  const before = useRef<Place | null>(null)
  /** Opened a moment ago: the focus goes into it and the page is turned to it, once what it shows is there. */
  const fresh = useRef(false)

  const openDetail = (): void => {
    // Already open (another candidate was chosen behind it on a wide panel): where it was opened from is still that.
    if (detailOpen) return
    const focused = globalThis.document?.activeElement
    const scroller = scrollingParent(table.current)
    before.current = {
      opener: focused !== null && focused !== undefined && 'focus' in focused ? (focused as HTMLElement) : null,
      scroller,
      scrollTop: scroller?.scrollTop ?? 0,
      tableTop: table.current?.scrollTop ?? 0,
    }
    fresh.current = true
    setDetailOpen(true)
  }
  const closeDetail = (): void => setDetailOpen(false)
  const loading = candidate.id !== null && shown === null && candidate.error === null
  useEffect(() => {
    if (!detailOpen) {
      // Closed, and the chart and the table shown again: the focus, the list and the page go back to
      // where each was when it was opened. (Not in an animation frame: a panel that is not being
      // painted at the moment — behind another window — would never get there.)
      const was = before.current
      before.current = null
      if (was === null) return
      if (table.current !== null) table.current.scrollTop = was.tableTop
      was.opener?.focus({ preventScroll: true })
      if (was.scroller !== null) was.scroller.scrollTop = was.scrollTop
      return
    }
    // Once what it shows has been read. While the candidate is still being read the detail is one
    // line long: the page turned to it now would be left above it when it grows.
    if (!fresh.current || loading) return
    fresh.current = false
    const node = layer.current
    if (node === null) return
    // The keyboard carries on in the detail, and the page shows where it begins — below the pinned
    // header, by the height it has now (two rows on a narrow panel), not by what is guessed of it.
    node.focus({ preventScroll: true })
    node.scrollIntoView({ block: 'start' })
    const panel = node.closest<HTMLElement>('[data-testid="era-panel"]')
    const header = panel?.querySelector<HTMLElement>('[data-testid="era-pinned"]') ?? null
    if (panel !== null && panel !== undefined && header !== null) {
      const covered = header.getBoundingClientRect().bottom + 8 - node.getBoundingClientRect().top
      if (covered > 0) panel.scrollTop -= covered
    }
  }, [detailOpen, loading])

  /** Choosing a candidate: the chart, the table and the detail all show it from here on. */
  const choose = (id: string): void => {
    onSelect(id)
    setLocate((current) => ({ id, n: (current?.n ?? 0) + 1 }))
    openDetail()
  }
  /** The keyboard arrived at a point: the table finds its row, as a click would. */
  const reachPoint = (id: string): void => {
    setHovered(id)
    setLocate((current) => ({ id, n: (current?.n ?? 0) + 1 }))
  }

  if (tab === 'info') {
    const units = { h: t('unit_hour'), m: t('unit_min'), s: t('unit_sec') }
    const seconds = secondsBetween(run.created_at, run.updated_at)
    return (
      <div className={styles.stack} data-testid="era-run-info">
        <dl className={styles.kv}>
          <dt>{t('origin')}</dt>
          <dd>{t('originPlugin')}</dd>
          <dt>{t('task')}</dt>
          <dd>
            {task?.title ?? run.task_id}
            <span className={styles.muted}> · {run.task_id}</span>
          </dd>
          {run.label && (
            <>
              <dt>{t('experimentName')}</dt>
              <dd>{run.label}</dd>
            </>
          )}
          <dt>{t('generator')}</dt>
          <dd>{run.generator || '–'}</dd>
          <dt>{t('rounds')}</dt>
          <dd>{run.iterations ? `${run.iterations.completed}/${run.iterations.total}` : t('notProvided')}</dd>
          <dt>{t('createdAt')}</dt>
          <dd>{fmtTime(run.created_at)}</dd>
          <dt>{t('duration')}</dt>
          <dd>{fmtDurationIn(seconds, units)}</dd>
          {run.error && (
            <>
              <dt>{t('failure')}</dt>
              <dd className={styles.wrap}>{run.error}</dd>
            </>
          )}
        </dl>
      </div>
    )
  }

  if (tab === 'log') {
    // What the run wrote last: the selected candidate's own log, or the run's events as they came.
    const text = shown?.log_tail || detail.events.slice(-400).map((event) => `${fmtTime(event.time)}  ${event.type}${'candidate_id' in event.data ? `  ${event.data.candidate_id}` : ''}`).join('\n')
    return (
      <div className={styles.stack} data-testid="era-run-log">
        <p className={styles.muted}>{shown ? t('candidateLogOf', { id: shown.candidate_id }) : t('runEventsSoFar')}</p>
        <LogView text={text} follow={false} onFollow={() => undefined} live={active} t={t} testId="era-run-log-text" />
      </div>
    )
  }

  return (
    <div className={styles.stack} data-testid="era-plugin-run">
      <Kpis run={run} view={view} direction={direction} t={t} />

      <div className={`${styles.analysis} ${detailOpen ? styles.candidatesOpen : ''}`} data-open={detailOpen ? 'true' : 'false'}>
        <div className={styles.main}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <h3>{t('scatter')}</h3>
              {metricChoices.length > 1 && (
                <label className={styles.inline}>
                  <span>{t('plottedMetric')}</span>
                  <select value={plottedMetric} onChange={(event) => onMetric(event.target.value)}>
                    {metricChoices.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <Scatter
              points={points}
              metricLabel={plottedMetric === task?.primary_metric ? `${task?.primary_label ?? plottedMetric}${task?.unit ? ` (${task.unit})` : ''}` : plottedMetric}
              direction={direction}
              totalRounds={run.iterations?.total ?? 0}
              baselineValue={run.baseline_value}
              taskBaseline={task?.baseline}
              selectedId={candidate.id}
              hoveredId={hovered}
              onSelect={choose}
              onHover={setHovered}
              onFocusPoint={reachPoint}
              t={t}
            />
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <h3>{t('progress')}</h3>
              <div className={styles.row}>
                <span className={styles.muted}>
                  {run.iterations ? `${run.iterations.completed}/${run.iterations.total}` : t('notProvided')} · {t(`state_${run.state}`)}
                </span>
                {/* Chosen (maybe by the first candidate that was evaluated), not yet looked into. */}
                {candidate.id !== null && !detailOpen && (
                  <button type="button" className={styles.link} onClick={openDetail} data-testid="era-open-candidate">
                    {t('openCandidate', { id: candidate.id })}
                  </button>
                )}
              </div>
            </div>
            <ProgressList
              rows={view.rows}
              baseline={view.baseline}
              metric={plottedMetric}
              primaryMetric={task?.primary_metric}
              selectedId={candidate.id}
              hoveredId={hovered}
              locate={locate}
              listRef={table}
              onSelect={choose}
              onHover={setHovered}
              onFocusRow={setHovered}
              t={t}
            />
          </section>
        </div>

        {detailOpen && (
          <aside
            ref={layer}
            className={styles.candidateLayer}
            tabIndex={-1}
            aria-label={t('detail')}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                closeDetail()
              }
            }}
            data-testid="era-candidate-layer"
          >
            <div className={styles.candidateBar}>
              <button type="button" className={`${styles.link} ${styles.candidateBack}`} onClick={closeDetail} data-testid="era-back-to-chart">
                ‹ {t('backToChart')}
              </button>
              <button type="button" className={`${styles.link} ${styles.candidateClose}`} onClick={closeDetail} data-testid="era-close-candidate">
                {t('closeDetail')}
              </button>
            </div>
            <CandidatePanel
              detail={shown}
              loading={candidate.id !== null && shown === null && candidate.error === null}
              error={candidate.error}
              parentMetrics={parentRow?.metrics ?? null}
              baselineMetrics={view.baseline?.metrics ?? null}
              plottedMetric={plottedMetric}
              loadFile={(path) => loadFile(path)}
              onSelect={choose}
              t={t}
            />
          </aside>
        )}
      </div>
    </div>
  )
}

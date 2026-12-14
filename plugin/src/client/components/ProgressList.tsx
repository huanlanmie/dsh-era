import { useEffect, useRef, type ReactElement, type Ref } from 'react'

import { failureLine, metricOf } from '../candidates.ts'
import { fmtValue } from '../format.ts'
import type { EraLocaleKey } from '../locales.ts'
import type { CandidateRow } from '../../viewmodel.ts'
import styles from '../EraPanel.module.css'

interface Props {
  rows: CandidateRow[]
  baseline: CandidateRow | null
  metric: string
  /** The task's primary metric: what a candidate's own recorded value is worth (candidates.ts). */
  primaryMetric?: string
  /** The chosen candidate: the row that stays marked, the same one the chart and the detail show. */
  selectedId: string | null
  /** The candidate under the pointer or the focus, in the chart or here: its row is pointed out, changing nothing. */
  hoveredId: string | null
  /** Bring this candidate's row into view: set each time it is chosen over in the chart. */
  locate?: { id: string; n: number } | null
  /** The list that scrolls, for whoever has to put it back where it was. */
  listRef?: Ref<HTMLDivElement>
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  /** A row got the focus (the keyboard arrived at it): the chart points out its candidate. */
  onFocusRow: (id: string) => void
  t: (key: EraLocaleKey, params?: Record<string, unknown>) => string
}

/**
 * One row per candidate, newest first; the baseline sits at the end. Hovering or focusing a row
 * points its candidate out — here and in the chart — and changes nothing; clicking it, or Enter
 * on it, chooses the candidate. A candidate chosen in the chart is found here.
 */
export function ProgressList({ rows, baseline, metric, primaryMetric, selectedId, hoveredId, locate, listRef, onSelect, onHover, onFocusRow, t }: Props): ReactElement {
  const own = useRef<HTMLDivElement>(null)
  /** The list goes to whoever asked for it (to put it back where it was) and is here to find a row in. */
  const take = (node: HTMLDivElement | null): void => {
    own.current = node
    if (typeof listRef === 'function') listRef(node)
    else if (listRef !== null && listRef !== undefined) listRef.current = node
  }

  // Only when the user chose it over in the chart: a choice made for them (the first candidate
  // that was evaluated) does not move the list under their eyes.
  useEffect(() => {
    if (locate === null || locate === undefined) return
    const row = own.current === null ? undefined : [...own.current.querySelectorAll<HTMLElement>('[data-id]')].find((item) => item.dataset.id === locate.id)
    row?.scrollIntoView({ block: 'nearest' })
  }, [locate])

  const ordered = [...rows].reverse()
  return (
    <div ref={take} className={styles.queue} data-testid="era-queue">
      <div className={`${styles.queueRow} ${styles.queueHead}`}>
        <span>{t('candidate')}</span>
        <span>{t('parent')}</span>
        <span>{t('progress')}</span>
        <span>{t('metrics')}</span>
        <span>{t('guards')}</span>
      </div>
      {baseline && (
        <Row row={baseline} metric={metric} primaryMetric={primaryMetric} selected={selectedId === baseline.candidateId} hovered={hoveredId === baseline.candidateId} onSelect={onSelect} onHover={onHover} onFocus={onFocusRow} t={t} />
      )}
      {ordered.map((row) => (
        <Row key={row.candidateId} row={row} metric={metric} primaryMetric={primaryMetric} selected={selectedId === row.candidateId} hovered={hoveredId === row.candidateId} onSelect={onSelect} onHover={onHover} onFocus={onFocusRow} t={t} />
      ))}
      {rows.length === 0 && !baseline && <div className={styles.muted}>{t('loading')}</div>}
    </div>
  )
}

function Row({
  row,
  metric,
  primaryMetric,
  selected,
  hovered,
  onSelect,
  onHover,
  onFocus,
  t,
}: {
  row: CandidateRow
  metric: string
  primaryMetric?: string
  selected: boolean
  hovered: boolean
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  onFocus: (id: string) => void
  t: Props['t']
}): ReactElement {
  const progress =
    row.state === 'executing' && row.epoch !== null && row.epochs
      ? t('epoch', { done: row.epoch, total: row.epochs })
      : row.state === 'failed' && row.failure
        ? `${t('cstate_failed')} · ${row.failure.stage}`
        : t(`cstate_${row.state}`)
  const guards = row.guardsPassed === null ? '' : row.guardsPassed ? t('passed') : t('violated')
  // Why it failed, in its own row; the whole of it is in the tooltip and in the detail.
  const reason = row.state === 'failed' ? failureLine(row.failure?.reason) : ''
  const marked = [styles.queueRow, selected ? styles.queueRowSelected : '', hovered && !selected ? styles.queueRowHover : '', row.state === 'failed' ? styles.queueRowFailed : '']
    .filter(Boolean)
    .join(' ')
  return (
    <div
      className={marked}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      data-id={row.candidateId}
      onMouseEnter={() => onHover(row.candidateId)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onFocus(row.candidateId)}
      onBlur={() => onHover(null)}
      onClick={() => onSelect(row.candidateId)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(row.candidateId)
        }
      }}
    >
      <span className={styles.queueId}>{row.candidateId}</span>
      <span className={styles.muted}>{row.parentId ?? '–'}</span>
      <span className={`${styles.queueProgress} ${row.state === 'failed' ? styles.errorText : ''}`}>
        {progress}
        {reason !== '' && (
          <small className={styles.rowReason} title={row.failure?.reason}>
            {reason}
          </small>
        )}
      </span>
      <span>{fmtValue(metricOf(row, metric, primaryMetric))}</span>
      <span className={row.guardsPassed === false ? styles.errorText : styles.muted}>{guards}</span>
    </div>
  )
}

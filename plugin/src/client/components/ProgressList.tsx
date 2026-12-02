import type { ReactElement } from 'react'

import { fmtValue } from '../format.ts'
import type { EraLocaleKey } from '../locales.ts'
import type { CandidateRow } from '../../viewmodel.ts'
import styles from '../EraPanel.module.css'

interface Props {
  rows: CandidateRow[]
  baseline: CandidateRow | null
  metric: string
  selectedId: string | null
  onSelect: (id: string) => void
  t: (key: EraLocaleKey, params?: Record<string, unknown>) => string
}

/** One row per candidate, newest first; the baseline sits at the end. */
export function ProgressList({ rows, baseline, metric, selectedId, onSelect, t }: Props): ReactElement {
  const ordered = [...rows].reverse()
  return (
    <div className={styles.queue} data-testid="era-queue">
      <div className={`${styles.queueRow} ${styles.queueHead}`}>
        <span>{t('candidate')}</span>
        <span>{t('parent')}</span>
        <span>{t('progress')}</span>
        <span>{t('metrics')}</span>
        <span>{t('guards')}</span>
      </div>
      {baseline && (
        <Row
          row={baseline}
          metric={metric}
          selected={selectedId === baseline.candidateId}
          onSelect={onSelect}
          t={t}
        />
      )}
      {ordered.map((row) => (
        <Row key={row.candidateId} row={row} metric={metric} selected={selectedId === row.candidateId} onSelect={onSelect} t={t} />
      ))}
      {rows.length === 0 && !baseline && <div className={styles.muted}>{t('loading')}</div>}
    </div>
  )
}

function Row({ row, metric, selected, onSelect, t }: { row: CandidateRow; metric: string; selected: boolean; onSelect: (id: string) => void; t: Props['t'] }): ReactElement {
  const progress =
    row.state === 'executing' && row.epoch !== null && row.epochs
      ? t('epoch', { done: row.epoch, total: row.epochs })
      : row.state === 'failed' && row.failure
        ? `${t('cstate_failed')} · ${row.failure.stage}`
        : t(`cstate_${row.state}`)
  const guards = row.guardsPassed === null ? '' : row.guardsPassed ? t('passed') : t('violated')
  return (
    <div
      className={`${styles.queueRow} ${selected ? styles.queueRowSelected : ''} ${row.state === 'failed' ? styles.queueRowFailed : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(row.candidateId)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect(row.candidateId)
      }}
    >
      <span className={styles.queueId}>{row.candidateId}</span>
      <span className={styles.muted}>{row.parentId ?? '–'}</span>
      <span className={row.state === 'failed' ? styles.errorText : ''}>{progress}</span>
      <span>{fmtValue(row.metrics[metric] ?? row.value)}</span>
      <span className={row.guardsPassed === false ? styles.errorText : styles.muted}>{guards}</span>
    </div>
  )
}

import type { ReactElement } from 'react'

import { fmtValue, secondsBetween } from '../format.ts'
import type { EraLocaleKey } from '../locales.ts'
import type { RunSummary } from '../../wire.ts'
import { kpisOf, type RunView } from '../../viewmodel.ts'
import styles from '../EraPanel.module.css'

interface Props {
  run: RunSummary | null
  view: RunView
  direction: 'max' | 'min'
  t: (key: EraLocaleKey, params?: Record<string, unknown>) => string
}

export function Kpis({ run, view, direction, t }: Props): ReactElement {
  const kpis = kpisOf(view, direction)
  const total = run?.iterations?.total ?? view.iterationsTotal ?? 0
  const current = run?.current ?? null
  const best = run?.best ?? null
  const highest = run?.highest ?? null
  const stageKey = current ? (`cstate_${current.state}` as EraLocaleKey) : null
  const elapsed = secondsBetween(view.createdAt, view.finishedAt ?? (view.state === 'running' ? new Date().toISOString() : null))
  const higherIsBetter = highest && highest.candidate_id !== best?.candidate_id

  return (
    <div className={styles.kpis} data-testid="era-kpis">
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('finished')}</div>
        <div className={styles.cardValue}>
          {kpis.finishedCandidates}
          <span className={styles.cardUnit}>/ {total}</span>
        </div>
        <div className={styles.cardNote}>
          {t('failed')}: {kpis.failedCandidates} · {view.state === 'running' ? `${t('elapsed')} ${formatElapsed(elapsed)}` : t(`state_${view.state}`)}
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('current')}</div>
        <div className={styles.cardValue}>{current ? `${t('round', { n: current.iteration })} · ${current.candidate_id}` : t('idle')}</div>
        <div className={styles.cardNote}>
          {current && stageKey
            ? `${t(stageKey)}${current.epoch !== null && current.epochs ? ` · ${t('epoch', { done: current.epoch, total: current.epochs })}` : ''}`
            : view.state === 'running'
              ? t('waitingForWorker')
              : view.state === 'stopped'
                ? t('stoppedByUser')
                : (view.error ?? t(`state_${view.state}` as EraLocaleKey))}
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('best')}</div>
        <div className={styles.cardValue}>
          {best ? fmtValue(best.value) : '–'}
          {best && <span className={styles.cardUnit}>{best.candidate_id}</span>}
        </div>
        <div className={styles.cardNote}>
          {best ? '' : t('bestNone')}
          {higherIsBetter && highest ? t('highestViolates', { id: highest.candidate_id, value: fmtValue(highest.value) }) : ''}
        </div>
      </div>
    </div>
  )
}

function formatElapsed(seconds: number | null): string {
  if (seconds === null) return '–'
  if (seconds < 60) return `${Math.floor(seconds)}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}

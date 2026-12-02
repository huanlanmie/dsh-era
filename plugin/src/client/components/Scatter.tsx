import type { ReactElement } from 'react'
import { useMemo, useState } from 'react'

import { fmtValue, niceTicks } from '../format.ts'
import type { EraLocaleKey } from '../locales.ts'
import type { CandidateState } from '../../wire.ts'
import type { CandidateRow } from '../../viewmodel.ts'
import styles from '../EraPanel.module.css'

export interface ScatterPoint {
  id: string
  iteration: number
  value: number | null
  state: CandidateState
  guardsPassed: boolean | null
  hypothesis: string
  isBaseline: boolean
}

const WIDTH = 760
const HEIGHT = 320
const MARGIN = { top: 26, right: 24, bottom: 58, left: 68 }

interface Props {
  points: ScatterPoint[]
  metricLabel: string
  direction: 'max' | 'min'
  totalRounds: number
  /** The baseline program's value (C00): the dashed reference. */
  baselineValue: number | null
  /** The task's same-budget reference value, when declared. */
  taskBaseline: number | null | undefined
  selectedId: string | null
  onSelect: (id: string) => void
  t: (key: EraLocaleKey, params?: Record<string, unknown>) => string
}

const PENDING: ReadonlySet<CandidateState> = new Set(['queued', 'generating', 'executing', 'evaluating'])

export function toPoints(view: { rows: CandidateRow[]; baseline: CandidateRow | null }, metric: string): ScatterPoint[] {
  const map = (row: CandidateRow, isBaseline: boolean): ScatterPoint => ({
    id: row.candidateId,
    iteration: row.iteration,
    value: isBaseline || row.state === 'completed' ? (row.metrics[metric] ?? row.value) : null,
    state: row.state,
    guardsPassed: row.guardsPassed,
    hypothesis: row.hypothesis,
    isBaseline,
  })
  return [...(view.baseline ? [map(view.baseline, true)] : []), ...view.rows.map((row) => map(row, false))]
}

/** Enough significant digits for neighbouring ticks to read differently (ranges can be very narrow). */
export function tickDigits(ticks: number[]): number {
  const step = ticks.length > 1 ? (ticks[1] ?? 0) - (ticks[0] ?? 0) : 1
  if (step === 0) return 6
  return Math.min(8, Math.max(3, 2 - Math.floor(Math.log10(Math.abs(step)))))
}

/** One formal evaluation point per round; the y axis follows the task's metric direction. */
export function Scatter(props: Props): ReactElement {
  const { points, metricLabel, direction, totalRounds, baselineValue, taskBaseline, selectedId, onSelect, t } = props
  const [hover, setHover] = useState<string | null>(null)

  const geometry = useMemo(() => {
    const innerW = WIDTH - MARGIN.left - MARGIN.right
    const innerH = HEIGHT - MARGIN.top - MARGIN.bottom
    const known = points.filter((p) => p.value !== null).map((p) => p.value as number)
    if (baselineValue !== null) known.push(baselineValue)
    if (taskBaseline !== null && taskBaseline !== undefined && Number.isFinite(taskBaseline)) known.push(taskBaseline)
    const low = known.length ? Math.min(...known) : 0
    const high = known.length ? Math.max(...known) : 1
    const pad = (high - low) * 0.12 || Math.abs(high) * 0.05 || 1
    const yLow = low - pad
    const yHigh = high + pad
    const xMax = Math.max(1, totalRounds, ...points.map((p) => p.iteration))
    return {
      innerW,
      innerH,
      x: (iteration: number) => MARGIN.left + (iteration / xMax) * innerW,
      y: (value: number) => MARGIN.top + ((yHigh - value) / (yHigh - yLow)) * innerH,
      ticks: niceTicks(yLow, yHigh, 5),
      // Candidates without a value yet sit in a lane of their own, so they never overlap evaluated points.
      pendingY: MARGIN.top + 10,
      failedY: MARGIN.top + innerH - 10,
    }
  }, [points, baselineValue, taskBaseline, totalRounds])

  const evaluated = points.filter((p) => p.value !== null).length
  const pending = points.filter((p) => PENDING.has(p.state)).length

  return (
    <div className={styles.scatterWrap} data-testid="era-scatter">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.scatter} role="img" aria-label={metricLabel}>
        {geometry.ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={geometry.y(tick)}
              y2={geometry.y(tick)}
              className={styles.gridLine}
            />
            <text x={MARGIN.left - 10} y={geometry.y(tick) + 4} className={styles.axisText} textAnchor="end">
              {fmtValue(tick, tickDigits(geometry.ticks))}
            </text>
          </g>
        ))}
        {Array.from({ length: Math.max(1, totalRounds) + 1 }, (_, i) => i).map((i) =>
          i % Math.ceil(Math.max(1, totalRounds) / 12) === 0 ? (
            <text key={i} x={geometry.x(i)} y={HEIGHT - MARGIN.bottom + 20} className={styles.axisText} textAnchor="middle">
              {i}
            </text>
          ) : null,
        )}
        <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={HEIGHT - MARGIN.bottom} y2={HEIGHT - MARGIN.bottom} className={styles.axisLine} />
        <line x1={MARGIN.left} x2={MARGIN.left} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} className={styles.axisLine} />
        <text x={MARGIN.left - 46} y={MARGIN.top - 8} className={styles.axisTitle}>
          {metricLabel}
        </text>
        <text x={WIDTH - MARGIN.right} y={HEIGHT - 8} className={styles.axisTitle} textAnchor="end">
          {t('iterations')}
        </text>

        {baselineValue !== null && (
          <g>
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={geometry.y(baselineValue)}
              y2={geometry.y(baselineValue)}
              className={styles.refLine}
            />
            <text x={WIDTH - MARGIN.right - 4} y={geometry.y(baselineValue) - 4} className={styles.refText} textAnchor="end">
              {t('baseline')} {fmtValue(baselineValue, 3)}
            </text>
          </g>
        )}
        {taskBaseline !== null && taskBaseline !== undefined && Number.isFinite(taskBaseline) && (
          <g>
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={geometry.y(taskBaseline)}
              y2={geometry.y(taskBaseline)}
              className={styles.refLineFaint}
            />
            <text x={MARGIN.left + 4} y={geometry.y(taskBaseline) - 4} className={styles.refText}>
              {t('taskBaseline')} {fmtValue(taskBaseline, 3)}
            </text>
          </g>
        )}

        {points.map((p) => {
          const selected = p.id === selectedId
          const isPending = PENDING.has(p.state)
          const cx = geometry.x(p.iteration)
          const cy = p.value === null ? (p.state === 'failed' ? geometry.failedY : geometry.pendingY) : geometry.y(p.value)
          const cls = [styles.point, p.isBaseline && styles.pointBaseline, isPending && styles.pointPending, p.state === 'failed' && styles.pointFailed, p.state === 'stopped' && styles.pointStopped, p.guardsPassed === false && styles.pointViolated, selected && styles.pointSelected].filter(Boolean).join(' ')
          const label = `${p.id} · ${t('round', { n: p.iteration })}${p.value !== null ? ` · ${metricLabel} ${fmtValue(p.value)}` : ` · ${t(`cstate_${p.state}`)}`}${p.guardsPassed === false ? ` · ${t('violated')}` : ''}`
          return (
            <g
              key={p.id}
              className={styles.pointGroup}
              onMouseEnter={() => setHover(p.id)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect(p.id)}
              role="button"
              aria-label={label}
            >
              <title>{`${label}\n${p.hypothesis}`}</title>
              <circle cx={cx} cy={cy} r={14} className={styles.pointHit} />
              {p.isBaseline ? (
                <rect x={cx - 5} y={cy - 5} width={10} height={10} transform={`rotate(45 ${cx} ${cy})`} className={cls} />
              ) : p.state === 'failed' ? (
                <path d={`M${cx - 5} ${cy - 5}L${cx + 5} ${cy + 5}M${cx - 5} ${cy + 5}L${cx + 5} ${cy - 5}`} className={cls} />
              ) : (
                <circle cx={cx} cy={cy} r={5} className={cls} />
              )}
              {selected && <circle cx={cx} cy={cy} r={10} className={styles.pointRing} />}
              <text x={cx} y={cy - (selected ? 15 : 10)} className={styles.pointLabel} textAnchor="middle">
                {p.id}
              </text>
            </g>
          )
        })}

        {hover &&
          (() => {
            const p = points.find((q) => q.id === hover)
            if (!p) return null
            const lines = [`${p.id} · ${t('round', { n: p.iteration })} · ${t(`cstate_${p.state}`)}`, p.hypothesis]
            const width = 320
            const x = Math.min(Math.max(MARGIN.left, geometry.x(p.iteration) - width / 2), WIDTH - MARGIN.right - width)
            const y = Math.min(Math.max(MARGIN.top, (p.value === null ? geometry.pendingY : geometry.y(p.value)) + 16), HEIGHT - MARGIN.bottom - 56)
            return (
              <g className={styles.tooltip}>
                <rect x={x} y={y} width={width} height={52} rx={6} />
                {lines.map((line, i) => (
                  <text key={i} x={x + 10} y={y + 20 + i * 16} className={styles.tooltipText}>
                    {line.length > 52 ? `${line.slice(0, 51)}…` : line}
                  </text>
                ))}
              </g>
            )
          })()}
      </svg>
      <div className={styles.legend}>
        <span><i className={`${styles.swatch} ${styles.pointOk}`} /> {t('passed')}</span>
        <span><i className={`${styles.swatch} ${styles.pointViolated}`} /> {t('violated')}</span>
        <span><i className={`${styles.swatch} ${styles.pointPending}`} /> {t('inProgress')}</span>
        <span><i className={`${styles.swatch} ${styles.pointFailed}`} /> {t('cstate_failed')}</span>
        <span><i className={`${styles.swatch} ${styles.pointBaseline}`} /> {t('baseline')}</span>
        <span className={styles.legendNote}>
          {evaluated} {t('evaluatedPoints')}
          {pending > 0 ? ` · ${pending} ${t('inProgress')}` : ''}
          {direction === 'min' ? ` · ${t('lowerIsBetter')}` : ` · ${t('higherIsBetter')}`}
        </span>
      </div>
    </div>
  )
}

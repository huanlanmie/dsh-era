import { useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from 'react'

import { failureLine, fitLine, metricOf, neighbour, tabStopOf } from '../candidates.ts'
import { fmtValue, niceTicks } from '../format.ts'
import type { EraLocaleKey } from '../locales.ts'
import type { CandidateState } from '../../wire.ts'
import type { CandidateRow } from '../../viewmodel.ts'
import styles from '../EraPanel.module.css'

export interface ScatterPoint {
  id: string
  iteration: number
  /** The candidate it was changed from; null for the baseline. */
  parentId: string | null
  /** Its value in the metric being plotted: null while it is not evaluated, when it failed, and when it has no such metric. */
  value: number | null
  state: CandidateState
  guardsPassed: boolean | null
  hypothesis: string
  /** Why it failed, in a line; '' otherwise. */
  reason: string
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
  /** The chosen candidate: the one the chart, the table and the detail all show. */
  selectedId: string | null
  /** The candidate under the pointer or the focus: pointed out here and in the table, changing nothing. */
  hoveredId: string | null
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  /** A point got the focus (the keyboard arrived at it): the table finds its row. */
  onFocusPoint: (id: string) => void
  t: (key: EraLocaleKey, params?: Record<string, unknown>) => string
}

const PENDING: ReadonlySet<CandidateState> = new Set(['queued', 'generating', 'executing', 'evaluating'])

/** One point per candidate in the metric being plotted. `primaryMetric` says what a candidate's own value is (candidates.ts). */
export function toPoints(view: { rows: CandidateRow[]; baseline: CandidateRow | null }, metric: string, primaryMetric?: string): ScatterPoint[] {
  const map = (row: CandidateRow, isBaseline: boolean): ScatterPoint => ({
    id: row.candidateId,
    iteration: row.iteration,
    parentId: row.parentId,
    value: isBaseline || row.state === 'completed' ? metricOf(row, metric, primaryMetric) : null,
    state: row.state,
    guardsPassed: row.guardsPassed,
    hypothesis: row.hypothesis,
    reason: row.state === 'failed' ? failureLine(row.failure?.reason) : '',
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

/**
 * One point per round on the y axis of the task's metric. Hovering or focusing a point points it
 * out — here and in the table — and changes nothing; clicking it, or Enter on it, chooses the
 * candidate. The Tab key stops on one point, and the arrows move between them.
 */
export function Scatter(props: Props): ReactElement {
  const { points, metricLabel, direction, totalRounds, baselineValue, taskBaseline, selectedId, hoveredId, onSelect, onHover, onFocusPoint, t } = props
  const nodes = useRef(new Map<string, SVGGElement>())
  const order = useMemo(() => points.map((point) => point.id), [points])
  const tabStop = tabStopOf(order, selectedId, hoveredId)

  const geometry = useMemo(() => {
    const innerW = WIDTH - MARGIN.left - MARGIN.right
    const innerH = HEIGHT - MARGIN.top - MARGIN.bottom
    // Only what was evaluated sets the scale: a failed or an unfinished candidate is not a number.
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
      // A failed candidate is marked apart as well: it is not a score of zero.
      failedY: MARGIN.top + innerH - 10,
    }
  }, [points, baselineValue, taskBaseline, totalRounds])

  const evaluated = points.filter((p) => p.value !== null).length
  const pending = points.filter((p) => PENDING.has(p.state)).length
  // With many candidates the ids would only overwrite each other: then a point is named when it is
  // pointed out or chosen (and in what it says of itself, for assistive technology and the tooltip).
  const crowded = points.length > 40

  const keys = (event: ReactKeyboardEvent<SVGGElement>, id: string): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(id)
      return
    }
    // Between the points: left and up go back a candidate, right and down go on; Home and End reach the first and the last.
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    const next = step !== 0 ? neighbour(order, id, step) : event.key === 'Home' ? (order[0] ?? null) : event.key === 'End' ? (order.at(-1) ?? null) : null
    if (next !== null) {
      event.preventDefault()
      nodes.current.get(next)?.focus()
    }
  }

  /** What a candidate is, as its point says it: the candidate, its round and where it came from, and its number or why it has none. */
  const said = (p: ScatterPoint): { head: string; score: string } => ({
    head: `${p.id} · ${t('round', { n: p.iteration })}${p.parentId === null ? '' : ` · ${t('fromParent', { id: p.parentId })}`}`,
    score:
      p.value !== null
        ? `${metricLabel} ${fmtValue(p.value)}${p.guardsPassed === false ? ` · ${t('violated')}` : ''}`
        : `${t(`cstate_${p.state}`)}${p.reason === '' ? '' : `: ${p.reason}`}`,
  })

  return (
    <div className={styles.scatterWrap} data-testid="era-scatter">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.scatter} role="group" aria-label={`${metricLabel} · ${t('chartKeys')}`}>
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
          const hovered = p.id === hoveredId
          const isPending = PENDING.has(p.state)
          const cx = geometry.x(p.iteration)
          const cy = p.value === null ? (p.state === 'failed' ? geometry.failedY : geometry.pendingY) : geometry.y(p.value)
          const cls = [styles.point, p.guardsPassed === true && styles.pointOk, p.isBaseline && styles.pointBaseline, isPending && styles.pointPending, p.state === 'failed' && styles.pointFailed, p.state === 'stopped' && styles.pointStopped, p.guardsPassed === false && styles.pointViolated, selected && styles.pointSelected].filter(Boolean).join(' ')
          const { head, score } = said(p)
          return (
            <g
              key={p.id}
              ref={(node) => {
                if (node === null) nodes.current.delete(p.id)
                else nodes.current.set(p.id, node)
              }}
              className={styles.pointGroup}
              tabIndex={p.id === tabStop ? 0 : -1}
              role="button"
              aria-pressed={selected}
              aria-label={`${head} · ${score}`}
              onMouseEnter={() => onHover(p.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onFocusPoint(p.id)}
              onBlur={() => onHover(null)}
              onClick={() => onSelect(p.id)}
              onKeyDown={(event) => keys(event, p.id)}
              data-id={p.id}
            >
              <title>{`${head} · ${score}\n${p.hypothesis}`}</title>
              {/* Generous on purpose (a third again the mark): on a chart scaled down the points crowd, and
                  a wider hit area is worth more than a neat one. The table is the exact way to a candidate. */}
              <circle cx={cx} cy={cy} r={17} className={styles.pointHit} />
              {p.isBaseline ? (
                <rect x={cx - 5} y={cy - 5} width={10} height={10} transform={`rotate(45 ${cx} ${cy})`} className={cls} />
              ) : p.state === 'failed' ? (
                <path d={`M${cx - 5} ${cy - 5}L${cx + 5} ${cy + 5}M${cx - 5} ${cy + 5}L${cx + 5} ${cy - 5}`} className={cls} />
              ) : (
                <circle cx={cx} cy={cy} r={5} className={cls} />
              )}
              {/* Pointed out (pointer or focus): a dashed ring, for as long as that lasts. Chosen: the ring that stays. */}
              {hovered && !selected && <circle cx={cx} cy={cy} r={10} className={styles.pointRingHover} />}
              {selected && <circle cx={cx} cy={cy} r={10} className={styles.pointRing} />}
              <text x={cx} y={cy - (selected || hovered ? 15 : 10)} className={styles.pointLabel} textAnchor="middle" visibility={crowded && !selected && !hovered && !p.isBaseline ? 'hidden' : 'visible'}>
                {p.id}
              </text>
            </g>
          )
        })}

        {hoveredId !== null &&
          (() => {
            const p = points.find((q) => q.id === hoveredId)
            if (!p) return null
            const { head, score } = said(p)
            const lines = [head, score, p.hypothesis]
            const width = 340
            const height = 20 + lines.length * 16
            const x = Math.min(Math.max(MARGIN.left, geometry.x(p.iteration) - width / 2), WIDTH - MARGIN.right - width)
            const y = Math.min(Math.max(MARGIN.top, (p.value === null ? geometry.pendingY : geometry.y(p.value)) + 16), HEIGHT - MARGIN.bottom - height)
            return (
              // Not for the pointer: a box that took the pointer would put out the point it tells of.
              <g className={styles.tooltip} pointerEvents="none">
                <rect x={x} y={y} width={width} height={height} rx={6} />
                {lines.map((line, i) => (
                  <text key={i} x={x + 10} y={y + 20 + i * 16} className={styles.tooltipText}>
                    {fitLine(line, 50)}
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

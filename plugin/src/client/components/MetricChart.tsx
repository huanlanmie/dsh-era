import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react'
import type { Translate } from '../locales.ts'
import type { Trend } from '../trend.ts'
import styles from '../EraPanel.module.css'

/** Keep the axes in screen pixels even when DSH resizes the panel independently of the window. */
export function MetricChart({ trend, title, t }: { trend: Trend; title: string; t: Translate }): ReactElement {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const node = box.current
    if (!node) return
    const update = () => setSize({ width: node.clientWidth, height: node.clientHeight })
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const { width, height } = size
  const { start, values, min, max, ticks, tickLabels, rounds } = trend
  const last = values.length - 1
  const axis = t(rounds ? 'iterations' : 'sampleIndex')
  const active = hover === null ? null : Math.min(last, Math.max(0, hover))
  const label = (i: number) => (rounds ? t('round', { n: start + i }) : `${axis} ${start + i}`) + ' · ' + values[i]
  const compact = width < 390
  const labelSpace = Math.max(...tickLabels.map(tick => tick.length)) * (width > 580 ? 9 : 7) + 12
  const left = Math.max(compact ? 46 : width > 580 ? 92 : 73, labelSpace + (compact ? 0 : 26))
  const bottom = height - (compact ? 32 : width > 580 ? 52 : 45)
  const span = Math.max(1, width - left - 13)
  const x = (i: number) => left + span * i / last
  const y = (v: number) => bottom - (bottom - 12) * ((v - min) / (max - min))
  const line = useMemo(() => 'M' + values.map((v, i) => {
    const px = left + span * i / (values.length - 1)
    const py = bottom - (bottom - 12) * ((v - min) / (max - min))
    return `${px.toFixed(2)} ${py.toFixed(2)}`
  }).join(' L'), [values, left, span, bottom, min, max])
  const step = Math.max(1, Math.ceil(last * Math.max(24, String(start + last).length * 9) / span))
  const xTicks = Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => i * step)
  const position = (clientX: number) => {
    if (box.current) setHover(Math.round((clientX - box.current.getBoundingClientRect().left - left) * last / span))
  }

  return (
    <div className={styles.plot} ref={box} tabIndex={0} role="group" aria-label={`${title} · ${axis}`}
      onPointerMove={e => position(e.clientX)} onPointerDown={e => position(e.clientX)}
      onPointerLeave={() => setHover(null)} onFocus={() => setHover(last)} onBlur={() => setHover(null)}
      onKeyDown={event => {
        if (event.key === 'Escape') setHover(null)
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        setHover((active ?? last) + (event.key === 'ArrowLeft' ? -1 : 1))
      }}>
      {width > 0 && <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".25" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".025" />
          </linearGradient>
        </defs>
        {ticks.map((v, i) => <g key={i}>
          <line x1={left} y1={y(v)} x2={x(last)} y2={y(v)} />
          <text x={left - 8} y={y(v) + 4} textAnchor="end">{tickLabels[i]}</text>
        </g>)}
        {xTicks.map(i => <g key={i}>
          <line x1={x(i)} y1={12} x2={x(i)} y2={bottom} />
          <text x={x(i)} y={bottom + (width > 580 ? 26 : 20)} textAnchor="middle">{start + i}</text>
        </g>)}
        {!compact && <>
          <text textAnchor="middle" x={left + span / 2} y={height - 4}>{axis}</text>
          <text textAnchor="middle" transform={`translate(13 ${(12 + bottom) / 2}) rotate(-90)`}>{title.length <= 16 ? title : title.slice(0, 14) + '…'}</text>
        </>}
        <path d={`${line} V${bottom} H${left} Z`} fill={`url(#${id})`} />
        <path d={`M${left} 12 V${bottom} H${x(last)}`} stroke="var(--era-sub)" opacity=".5" fill="none" />
        <path d={line} stroke="currentColor" strokeWidth={compact ? 2 : 2.5} strokeLinejoin="round" fill="none" />
        {values.map((v, i) => span / last < 10 && active !== i ? null : (
          <circle key={i} cx={x(i)} cy={y(v)} r={active === i ? 6 : compact ? 3.3 : 4.4}
            strokeWidth={2} stroke="currentColor" fill={active === i ? 'currentColor' : 'var(--era-paper)'} />
        ))}
      </svg>}
      {active !== null && <span className={styles.plotTip} role="status" style={{
        left: Math.max(0, Math.min(width - 150, x(active) - 75)),
        top: y(values[active] ?? min) < 40 ? y(values[active] ?? min) + 12 : y(values[active] ?? min) - 40,
      }}>{label(active)}</span>}
    </div>
  )
}

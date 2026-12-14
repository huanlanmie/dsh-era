import type { MetricLine } from './upstream.ts'

/** Only connect neighbouring readings of the same quantity in one ordered JSON array.
 * Never infer rounds from a collection of files, a scalar, or the value being displayed. */
export function trendOf(samples: MetricLine['samples']) {
  const first = samples[0]
  if (!first || samples.length < 2) return null
  const file = first.path ?? first.file
  const pointer = /^\/(\d+)(\/.*)?$/
  const firstMatch = first.pointer.match(pointer)
  const field = firstMatch?.[2]
  const start = Number(firstMatch?.[1])
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(start + samples.length - 1)) return null
  const values: number[] = []
  let low = Infinity
  let high = -Infinity
  for (const sample of samples) {
    const match = sample.pointer.match(pointer)
    if (!match || match[2] !== field || Number(match[1]) !== start + values.length) return null
    if ((sample.path ?? sample.file) !== file || sample.sha256 !== first.sha256 || !Number.isFinite(sample.value)) return null
    values.push(sample.value)
    low = Math.min(low, sample.value)
    high = Math.max(high, sample.value)
  }
  if (low === high) {
    const padding = Math.abs(low) * 0.05 || 0.05
    low -= padding
    high += padding
  }
  // A bounded tick count also handles nearly equal floating-point readings.
  const raw = (high - low) / 5
  const unit = 10 ** Math.floor(Math.log10(raw))
  const multiple = [1, 2, 2.5, 5, 10].find(k => k * unit >= raw) ?? 10
  const step = multiple * unit
  if (!Number.isFinite(step) || step <= 0) return null
  const min = Math.floor(low / step) * step
  const max = Math.ceil(high / step) * step
  if (!(max > min) || !Number.isFinite(max - min)) return null
  const count = Math.max(1, Math.min(8, Math.round((max - min) / step)))
  const ticks = Array.from({ length: count + 1 }, (_, i) => min + (max - min) * (i / count))
  const decimals = Math.max(0, (multiple === 2.5 ? 1 : 0) - Math.floor(Math.log10(unit)))
  const tickLabels = ticks.map(tick => {
    const v = Math.abs(tick) < step * 1e-8 ? 0 : tick
    if (decimals > 5 || Math.abs(v) >= 100000) return v.toExponential(2)
    return v.toFixed(decimals)
  })
  // A scale whose labels would be indistinguishable is misleading. Keep the source table instead.
  if (new Set(tickLabels).size !== ticks.length) return null
  const rounds = /(^|[/\\])futs_progress\.json$/.test(file) && field === '/best_score'
  return { start, values, min, max, ticks, tickLabels, rounds }
}

export type Trend = NonNullable<ReturnType<typeof trendOf>>

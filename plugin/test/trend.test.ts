import { describe, expect, it } from 'vitest'
import { SAMPLE_DETAIL } from '../src/client/sample.ts'
import { trendOf } from '../src/client/trend.ts'

const samples = SAMPLE_DETAIL.metrics[0]!.values
const first = samples[0]!
const second = samples[1]!

describe('result chart', () => {
  it('keeps the initial score, repeated scores and all original readings', () => {
    const trend = trendOf(samples)!
    expect(trend.rounds).toBe(true)
    expect(trend.start).toBe(0)
    expect(trend.values).toEqual(samples.map(s => s.value))
    expect(trend.min).toBeLessThanOrEqual(-0.72136)
    expect(trend.max).toBeGreaterThanOrEqual(-0.49381)
    expect(trend.tickLabels).toContain('-0.50')
  })

  it('does not join unrelated readings, gaps, invalid numbers or different file revisions', () => {
    for (const invalid of [
      { path: 'other.json' }, { pointer: '/1/other' }, { pointer: '/3/best_score' },
      { pointer: '/*/best_score' }, { value: NaN }, { sha256: 'different' },
    ]) expect(trendOf([first, { ...second, ...invalid }])).toBeNull()
    expect(trendOf([])).toBeNull()
    expect(trendOf([first])).toBeNull()
  })

  it('keeps a flat series visible and distinguishes array indices from ERA rounds', () => {
    const trend = trendOf([first, second].map((item, i) => ({ ...item, value: 0, pointer: '/' + (i + 1) })))!
    expect(trend.rounds).toBe(false)
    expect(trend.start).toBe(1)
    expect(trend.min).toBeLessThan(0)
    expect(trend.max).toBeGreaterThan(0)
    expect(trend.ticks.every(Number.isFinite)).toBe(true)
  })
})

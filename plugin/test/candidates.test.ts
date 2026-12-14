/**
 * The candidate analysis of a run of the plugin's own: the chart, the table and the detail all
 * show the same candidate with the same number, a failed candidate is a reason and not a zero,
 * and the keyboard moves between the candidates.
 */
import { describe, expect, it } from 'vitest'
import { failureLine, fitLine, metricOf, neighbour, tabStopOf } from '../src/client/candidates.ts'
import { toPoints } from '../src/client/components/Scatter.tsx'
import type { CandidateRow } from '../src/viewmodel.ts'

const row = (candidateId: string, patch: Partial<CandidateRow> = {}): CandidateRow => ({
  candidateId,
  iteration: Number(candidateId.slice(1)),
  parentId: null,
  state: 'completed',
  hypothesis: '换一个学习率',
  changes: [],
  programHash: null,
  model: null,
  value: 0.7,
  searchScore: 1.2,
  guardVerdicts: [],
  guardsPassed: true,
  failure: null,
  attemptId: null,
  epoch: null,
  epochs: null,
  progressMetrics: {},
  metrics: { rmse: 0.7 },
  artifacts: [],
  cached: false,
  startedAt: null,
  finishedAt: null,
  ...patch,
})

describe('the number a candidate is shown with', () => {
  it('is read by the name of the metric being plotted', () => {
    const scored = row('C01', { value: 0.7, metrics: { rmse: 0.7, latency: 12.5 } })
    expect(metricOf(scored, 'rmse', 'rmse')).toBe(0.7)
    expect(metricOf(scored, 'latency', 'rmse')).toBe(12.5)
  })

  it('falls back to the recorded value only for the primary metric', () => {
    // The engine records the primary metric's value as the candidate's own: that is the same number.
    expect(metricOf(row('C01', { value: 0.7, metrics: {} }), 'rmse', 'rmse')).toBe(0.7)
  })

  it('is nothing at all for another metric the candidate does not have — never the primary number in its place', () => {
    expect(metricOf(row('C01', { value: 0.7, metrics: { rmse: 0.7 } }), 'latency', 'rmse')).toBeNull()
  })

  it('is the recorded value when the task is not known, so a run is never left without its chart', () => {
    expect(metricOf(row('C01', { value: 0.7, metrics: {} }), 'anything', undefined)).toBe(0.7)
  })
})

describe('the points of the chart', () => {
  const baseline = row('C00', { iteration: 0, value: 0.5, metrics: { rmse: 0.5 } })

  it('take each evaluated candidate where its value is, with where it came from', () => {
    const points = toPoints({ rows: [row('C01', { parentId: 'C00' }), row('C02', { parentId: 'C01', value: 0.9, metrics: { rmse: 0.9 } })], baseline }, 'rmse', 'rmse')
    expect(points.map((point) => [point.id, point.iteration, point.parentId, point.value, point.reason])).toEqual([
      ['C00', 0, null, 0.5, ''],
      ['C01', 1, 'C00', 0.7, ''],
      ['C02', 2, 'C01', 0.9, ''],
    ])
  })

  it('give a failed candidate no value — it is not a score of zero — and say why it failed', () => {
    const failed = row('C03', {
      state: 'failed',
      value: null,
      metrics: {},
      guardsPassed: null,
      failure: { stage: 'execute', reason: 'ModuleNotFoundError: No module named sklearn\n  File "program.py", line 3' },
    })
    const [point] = toPoints({ rows: [failed], baseline: null }, 'rmse', 'rmse')
    expect(point).toMatchObject({ id: 'C03', value: null, state: 'failed', reason: 'ModuleNotFoundError: No module named sklearn' })
  })

  it('leave out candidates still running or stopped: nothing is known of their value yet', () => {
    const points = toPoints(
      { rows: [row('C01', { state: 'executing', value: null, metrics: {} }), row('C02', { state: 'stopped', value: null, metrics: {} })], baseline: null },
      'rmse',
      'rmse',
    )
    expect(points.map((point) => point.value)).toEqual([null, null])
  })

  it('have no point for a metric a candidate lacks, rather than a point at its primary value', () => {
    const points = toPoints({ rows: [row('C01')], baseline: null }, 'latency', 'rmse')
    expect(points.map((point) => point.value)).toEqual([null])
  })
})

describe('what a row, a key and a line do', () => {
  it('says why a candidate failed in one line: the first line there is, short enough for the row', () => {
    expect(failureLine(null)).toBe('')
    expect(failureLine('  \n\nTimeoutError: the sandbox did not answer in 60 s\n  at run()')).toBe('TimeoutError: the sandbox did not answer in 60 s')
    const long = 'x'.repeat(200)
    expect(failureLine(long, 40)).toBe(`${'x'.repeat(39)}…`)
    expect(failureLine('x'.repeat(40), 40)).toBe('x'.repeat(40))
  })

  const order = ['C00', 'C01', 'C02', 'C03']

  it('moves one candidate at a time with the arrow keys, and stops at either end', () => {
    expect(neighbour(order, 'C01', 1)).toBe('C02')
    expect(neighbour(order, 'C01', -1)).toBe('C00')
    expect(neighbour(order, 'C03', 1)).toBeNull()
    expect(neighbour(order, 'C00', -1)).toBeNull()
    expect(neighbour(order, 'C09', 1)).toBeNull()
  })

  it('lets the Tab key in at the chosen candidate, else the one pointed out, else the first', () => {
    expect(tabStopOf(order, 'C02', null)).toBe('C02')
    expect(tabStopOf(order, null, 'C03')).toBe('C03')
    expect(tabStopOf(order, 'C07', 'C01')).toBe('C01')
    expect(tabStopOf(order, null, null)).toBe('C00')
    expect(tabStopOf([], null, null)).toBeNull()
  })

  it('cuts a line by the room it takes: a Chinese character is as wide as two Latin ones', () => {
    expect(fitLine('abcdefgh', 8)).toBe('abcdefgh')
    expect(fitLine('abcdefghi', 8)).toBe('abcdefgh…')
    // Six characters, twelve Latin widths.
    expect(fitLine('预测未来一周', 12)).toBe('预测未来一周')
    expect(fitLine('预测未来一周', 10)).toBe('预测未来一…')
    expect(fitLine('预测未来一周的销量', 10)).toBe('预测未来一…')
  })
})

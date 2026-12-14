/**
 * The candidate analysis of a run of the plugin's own: which number of a candidate the chart and
 * the table show, and how the two find the same candidate. Pure functions (no React, no DOM),
 * so the rules are tested without rendering anything.
 *
 * One candidate, one number, wherever it is shown: the chart, the table and the detail all read
 * the metric being plotted by its name. A candidate that has no value for that metric has no
 * point and no number — never another metric's number in its place, and never a zero.
 */
import type { CandidateRow } from '../viewmodel.ts'

/**
 * A candidate's value in the metric being plotted. The engine records the primary metric's value
 * as the candidate's own value; another metric is read by its name, and a candidate without it
 * shows nothing there.
 */
export function metricOf(row: Pick<CandidateRow, 'metrics' | 'value'>, metric: string, primaryMetric: string | undefined): number | null {
  const named = row.metrics[metric]
  if (named !== undefined) return named
  return primaryMetric === undefined || metric === primaryMetric ? row.value : null
}

/** The first line of why a candidate failed, short enough to sit in its row; '' when there is none. */
export function failureLine(reason: string | null | undefined, max = 90): string {
  if (reason === null || reason === undefined) return ''
  const line = reason.split(/\r?\n/).find((text) => text.trim() !== '')?.trim() ?? ''
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/** The candidate one step of the arrow keys reaches from `id` in `order`; null at either end, and for an id that is not there. */
export function neighbour(order: readonly string[], id: string, step: 1 | -1): string | null {
  const index = order.indexOf(id)
  return index === -1 ? null : (order[index + step] ?? null)
}

/** How much room a character takes beside an Latin one: a Chinese character, full-width punctuation and an emoji are twice as wide. */
const wide = (char: string): boolean => char.charCodeAt(0) >= 0x2e80 || char.charCodeAt(0) === 0x2018 || char.charCodeAt(0) === 0x2019

/**
 * `text` cut to `units` character widths, with an ellipsis when something was cut. For one line
 * that must fit a box of a known width (a tooltip): cutting by characters lets a line of Chinese
 * run past it.
 */
export function fitLine(text: string, units: number): string {
  let used = 0
  for (let index = 0; index < text.length; index++) {
    used += wide(text[index] ?? ' ') ? 2 : 1
    if (used > units) return `${text.slice(0, index)}…`
  }
  return text
}

/**
 * Where the Tab key enters the candidates (a roving tab stop: one of them is in the page's tab
 * order, and the arrows move within them): the chosen one, else the one under the pointer, else
 * the first.
 */
export const tabStopOf = (order: readonly string[], selectedId: string | null, hoveredId: string | null): string | null =>
  order.find((id) => id === selectedId) ?? order.find((id) => id === hoveredId) ?? order[0] ?? null

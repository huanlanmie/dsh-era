/**
 * The candidate analysis of a run of the plugin's own: which number of a candidate the chart and
 * the table show, and how the two find the same candidate. Pure functions (no React, no DOM),
 * so the rules are tested without rendering anything.
 *
 * One candidate, one number, wherever it is shown: the chart, the table and the detail all read
 * the metric being plotted by its name. A candidate that has no value for that metric has no
 * point and no number — never another metric's number in its place, and never a zero.
 */
import type { CandidateRow } from '../viewmodel.ts';
/**
 * A candidate's value in the metric being plotted. The engine records the primary metric's value
 * as the candidate's own value; another metric is read by its name, and a candidate without it
 * shows nothing there.
 */
export declare function metricOf(row: Pick<CandidateRow, 'metrics' | 'value'>, metric: string, primaryMetric: string | undefined): number | null;
/** The first line of why a candidate failed, short enough to sit in its row; '' when there is none. */
export declare function failureLine(reason: string | null | undefined, max?: number): string;
/** The candidate one step of the arrow keys reaches from `id` in `order`; null at either end, and for an id that is not there. */
export declare function neighbour(order: readonly string[], id: string, step: 1 | -1): string | null;
/**
 * `text` cut to `units` character widths, with an ellipsis when something was cut. For one line
 * that must fit a box of a known width (a tooltip): cutting by characters lets a line of Chinese
 * run past it.
 */
export declare function fitLine(text: string, units: number): string;
/**
 * Where the Tab key enters the candidates (a roving tab stop: one of them is in the page's tab
 * order, and the arrows move within them): the chosen one, else the one under the pointer, else
 * the first.
 */
export declare const tabStopOf: (order: readonly string[], selectedId: string | null, hoveredId: string | null) => string | null;

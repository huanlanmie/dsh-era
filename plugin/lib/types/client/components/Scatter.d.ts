import { type ReactElement } from 'react';
import type { EraLocaleKey } from '../locales.ts';
import type { CandidateState } from '../../wire.ts';
import type { CandidateRow } from '../../viewmodel.ts';
export interface ScatterPoint {
    id: string;
    iteration: number;
    /** The candidate it was changed from; null for the baseline. */
    parentId: string | null;
    /** Its value in the metric being plotted: null while it is not evaluated, when it failed, and when it has no such metric. */
    value: number | null;
    state: CandidateState;
    guardsPassed: boolean | null;
    hypothesis: string;
    /** Why it failed, in a line; '' otherwise. */
    reason: string;
    isBaseline: boolean;
}
interface Props {
    points: ScatterPoint[];
    metricLabel: string;
    direction: 'max' | 'min';
    totalRounds: number;
    /** The baseline program's value (C00): the dashed reference. */
    baselineValue: number | null;
    /** The task's same-budget reference value, when declared. */
    taskBaseline: number | null | undefined;
    /** The chosen candidate: the one the chart, the table and the detail all show. */
    selectedId: string | null;
    /** The candidate under the pointer or the focus: pointed out here and in the table, changing nothing. */
    hoveredId: string | null;
    onSelect: (id: string) => void;
    onHover: (id: string | null) => void;
    /** A point got the focus (the keyboard arrived at it): the table finds its row. */
    onFocusPoint: (id: string) => void;
    t: (key: EraLocaleKey, params?: Record<string, unknown>) => string;
}
/** One point per candidate in the metric being plotted. `primaryMetric` says what a candidate's own value is (candidates.ts). */
export declare function toPoints(view: {
    rows: CandidateRow[];
    baseline: CandidateRow | null;
}, metric: string, primaryMetric?: string): ScatterPoint[];
/** Enough significant digits for neighbouring ticks to read differently (ranges can be very narrow). */
export declare function tickDigits(ticks: number[]): number;
/**
 * One point per round on the y axis of the task's metric. Hovering or focusing a point points it
 * out — here and in the table — and changes nothing; clicking it, or Enter on it, chooses the
 * candidate. The Tab key stops on one point, and the arrows move between them.
 */
export declare function Scatter(props: Props): ReactElement;
export {};

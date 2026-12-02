import type { ReactElement } from 'react';
import type { EraLocaleKey } from '../locales.ts';
import type { CandidateState } from '../../wire.ts';
import type { CandidateRow } from '../../viewmodel.ts';
export interface ScatterPoint {
    id: string;
    iteration: number;
    value: number | null;
    state: CandidateState;
    guardsPassed: boolean | null;
    hypothesis: string;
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
    selectedId: string | null;
    onSelect: (id: string) => void;
    t: (key: EraLocaleKey, params?: Record<string, unknown>) => string;
}
export declare function toPoints(view: {
    rows: CandidateRow[];
    baseline: CandidateRow | null;
}, metric: string): ScatterPoint[];
/** Enough significant digits for neighbouring ticks to read differently (ranges can be very narrow). */
export declare function tickDigits(ticks: number[]): number;
/** One formal evaluation point per round; the y axis follows the task's metric direction. */
export declare function Scatter(props: Props): ReactElement;
export {};

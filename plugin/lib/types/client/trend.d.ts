import type { MetricLine } from './upstream.ts';
/** Only connect neighbouring readings of the same quantity in one ordered JSON array.
 * Never infer rounds from a collection of files, a scalar, or the value being displayed. */
export declare function trendOf(samples: MetricLine['samples']): {
    start: number;
    values: number[];
    min: number;
    max: number;
    ticks: number[];
    tickLabels: string[];
    rounds: boolean;
} | null;
export type Trend = NonNullable<ReturnType<typeof trendOf>>;

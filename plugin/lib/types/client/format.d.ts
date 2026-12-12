/** Number, time and duration formatting for the dashboard (raw units, never the search score). */
import type { GpuInfo } from '../wire.ts';
export declare function fmtValue(value: number | null | undefined, digits?: number): string;
export declare function fmtDelta(delta: number | null | undefined, digits?: number): string;
export declare function fmtPercent(done: number | null | undefined, total: number | null | undefined): string;
/** "3/5" rounds of a search. An original entry reports no rounds: then `none` ("未提供"),
 * never a made-up count. */
export declare function fmtRounds(run: {
    iterations?: {
        completed: number;
        total: number;
    } | null;
}, none: string): string;
export declare function fmtTime(iso: string | null | undefined): string;
export declare function fmtDuration(seconds: number | null | undefined): string;
/** Seconds between two ISO timestamps. */
export declare function secondsBetween(start: string | null | undefined, end: string | null | undefined): number | null;
export declare function fmtBytes(bytes: number | null | undefined): string;
export interface GpuSummary {
    /** The distinct GPU names with their count, e.g. `GeForce RTX 2080 Ti ×4`. */
    names: string;
    usedGb: number;
    totalGb: number;
    /** Mean utilization over the GPUs that report one. */
    util: number;
}
/** One line for a server's GPUs; null when the server reports none. */
export declare function gpuSummary(gpus: readonly GpuInfo[]): GpuSummary | null;
/** "Nice" tick candidates covering [low, high] (about `count` ticks). */
export declare function niceTicks(low: number, high: number, count?: number): number[];

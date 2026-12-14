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
/** When something happened, shortly: the time if it was today, else the date. */
export declare function fmtWhen(iso: string | null | undefined, now?: number): string;
/** A duration in whole hours, minutes and seconds, for a caller that names the units in the user's language. */
export declare function durationParts(seconds: number | null | undefined): {
    h: number;
    m: number;
    s: number;
} | null;
/** A duration in words: the two largest units that are not zero ("8 分 12 秒", "1 小时 5 分"). */
export declare function fmtDurationIn(seconds: number | null | undefined, units: {
    h: string;
    m: string;
    s: string;
}): string;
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
/** `separator` joins the names the way the user's language lists things. */
export declare function gpuSummary(gpus: readonly GpuInfo[], separator?: string): GpuSummary | null;
/** "Nice" tick candidates covering [low, high] (about `count` ticks). */
export declare function niceTicks(low: number, high: number, count?: number): number[];

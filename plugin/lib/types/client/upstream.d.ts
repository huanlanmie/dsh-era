/**
 * How an original-entry run is read on the dashboard: pure functions over what the service
 * answered (no React, no DOM), so they are tested against the captured contract.
 *
 * An original run has no rounds, no candidates and no lineage of the plugin's: the entry
 * exported what it exported. So nothing here derives a "best" or a progress: every number is
 * shown with the file and the pointer it was read from, under the label the entry gave it.
 */
import type { EntrySummary, MetricValue, RunSummary, UpstreamArtifact, UpstreamRunDetail } from '../wire.ts';
/** The service's own records, present in every run folder. */
export declare const RECORD_FILES: ReadonlySet<string>;
/** Whether a run was started from an original entry. A record without `source` is an old plugin run. */
export declare function isUpstream(run: {
    source?: RunSummary['source'];
} | null | undefined): boolean;
export interface ArtifactGroup {
    id: 'records' | 'other' | (string & {});
    label: string;
    files: UpstreamArtifact[];
}
/**
 * The artifacts of a run in the order worth reading: what the entry declared (each group under
 * its own label), then the rest of its output, and last the service's own records — the
 * technical detail of how the run was made, not what it produced.
 */
export declare function artifactGroups(detail: UpstreamRunDetail, entry: Pick<EntrySummary, 'artifacts'> | null, labels: {
    records: string;
    other: string;
}): ArtifactGroup[];
export interface MetricLine {
    id: string;
    /** The entry's own label: RMSE and a negated RMSE are two metrics and are never merged. */
    title: string;
    unit: string;
    direction: 'max' | 'min';
    value: number | null;
    samples: MetricValue['values'];
    problem: string;
}
/** Every number the entry exported, each with the file and pointer it came from. */
export declare function metricLines(metrics: MetricValue[]): MetricLine[];
/** The name a file is saved under when it is downloaded (the last stretch of its path in the run). */
export declare function downloadName(path: string): string;
/**
 * The RMSE that a metric named as a negated RMSE stands for, for a reader who thinks in RMSE.
 * Null when the metric is not named so. It is an explanation beside the number, never in place
 * of it: the entry's own label, sign and value are what is shown and recorded.
 */
export declare function negatedRmse(line: Pick<MetricLine, 'title' | 'value'>): number | null;

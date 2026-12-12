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
export declare function isUpstream(run: RunSummary | null | undefined): boolean;
export interface ArtifactGroup {
    id: 'records' | 'other' | (string & {});
    label: string;
    files: UpstreamArtifact[];
}
/**
 * The artifacts of a run in the order worth reading: the service's records, then what the
 * entry declared (each group under its own label), then the rest of the output folder.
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

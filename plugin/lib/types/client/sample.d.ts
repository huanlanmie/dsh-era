/**
 * The read-only sample result: a finished run of the official regression example, laid out as the
 * panel shows any finished run — with numbers and files made up for the purpose, and said to be
 * so on the page.
 *
 * It ships with the plugin. It is on no machine and in no list: the store opens it by itself
 * (runstore.ts), nothing is asked of any service for it, and it is never written among the
 * user's runs. It shows what a result page holds — a metric with the file and the place each of
 * its numbers was read from, the result files, how the run was started — for someone whose
 * machine has only the self-test to run.
 */
import type { EntrySummary, FileContent, RunSummary, UpstreamRunDetail } from '../wire.ts';
import type { RunSource } from './reuse.ts';
/** The official example the sample is a run of (`entries/official-california-housing.json`). */
export declare const SAMPLE_ENTRY_ID = "official-california-housing";
export declare const SAMPLE_RUN_ID = "example-california-housing";
/** The progress file, as the official script writes it: one line, one object per round. */
export declare const SAMPLE_PROGRESS: string;
export declare const SAMPLE_LOG = "Preparing local validation split...\nEvaluating initial solution...\nInitial Score (Neg RMSE): -0.72136\nStarting Search...\n\nProgress saved to futs_progress.json\n\nBest Score: -0.49381\n";
/** The files of the sample whose content can be looked at, by the path the page names them by. */
export declare const SAMPLE_FILES: Readonly<Record<string, string>>;
/** Whether the sample carries a file's content. */
export declare const hasSampleFile: (path: string) => boolean;
/** One of the sample's files as `files.get` would answer it; null for a file the sample does not carry. */
export declare function sampleFile(path: string): FileContent | null;
/** The sample as "用此配置新建" takes a run: made on no machine, so the page opens on the one it would use anyway. */
export declare function sampleSource(): RunSource;
/** The project as a machine lists it that has everything the example needs. */
export declare const SAMPLE_ENTRY: EntrySummary;
export declare const SAMPLE_RUN: RunSummary;
export declare const SAMPLE_DETAIL: UpstreamRunDetail;

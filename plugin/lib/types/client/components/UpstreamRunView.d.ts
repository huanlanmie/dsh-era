import type { ReactElement } from 'react';
import type { EntrySummary, FileContent, RunSummary, UpstreamRunDetail } from '../../wire.ts';
import type { Translate } from '../locales.ts';
interface Props {
    run: RunSummary;
    detail: UpstreamRunDetail | null;
    loading: boolean;
    error: string | null;
    /** The entry as it is listed now, for the labels it gives its groups; null once it is not listed any more. */
    entry: EntrySummary | null;
    loadFile: (path: string, maxBytes?: number) => Promise<FileContent>;
    notice: (text: string) => void;
    t: Translate;
}
/**
 * An original-entry run as the entry left it: what was submitted, how it was started, how it
 * ended, its raw log, the numbers it exported (each with the file it came from) and the files
 * it wrote. There are no rounds, candidates or guard verdicts on this page: the entry reports
 * none, and nothing here is counted or judged by the plugin.
 */
export declare function UpstreamRunView({ run, detail, loading, error, entry, loadFile, notice, t }: Props): ReactElement;
export {};

import type { ReactElement } from 'react';
import type { EraLocaleKey } from '../locales.ts';
import type { CandidateDetail, FileContent } from '../../wire.ts';
interface Props {
    detail: CandidateDetail | null;
    loading: boolean;
    error: string | null;
    parentMetrics: Record<string, number> | null;
    baselineMetrics: Record<string, number> | null;
    loadFile: (path: string) => Promise<FileContent>;
    onSelect: (id: string) => void;
    /** The metric the chart and the table are plotting: the one number here that they show, said so beside it. */
    plottedMetric?: string | null;
    t: (key: EraLocaleKey, params?: Record<string, unknown>) => string;
}
/** One candidate: hypothesis, metrics with guard verdicts, code diff, config, log, artifacts. */
export declare function CandidatePanel(props: Props): ReactElement;
export {};

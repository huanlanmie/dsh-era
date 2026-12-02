import type { ReactElement } from 'react';
import type { EraLocaleKey } from '../locales.ts';
import type { CandidateRow } from '../../viewmodel.ts';
interface Props {
    rows: CandidateRow[];
    baseline: CandidateRow | null;
    metric: string;
    selectedId: string | null;
    onSelect: (id: string) => void;
    t: (key: EraLocaleKey, params?: Record<string, unknown>) => string;
}
/** One row per candidate, newest first; the baseline sits at the end. */
export declare function ProgressList({ rows, baseline, metric, selectedId, onSelect, t }: Props): ReactElement;
export {};

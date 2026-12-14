import { type ReactElement, type Ref } from 'react';
import type { EraLocaleKey } from '../locales.ts';
import type { CandidateRow } from '../../viewmodel.ts';
interface Props {
    rows: CandidateRow[];
    baseline: CandidateRow | null;
    metric: string;
    /** The task's primary metric: what a candidate's own recorded value is worth (candidates.ts). */
    primaryMetric?: string;
    /** The chosen candidate: the row that stays marked, the same one the chart and the detail show. */
    selectedId: string | null;
    /** The candidate under the pointer or the focus, in the chart or here: its row is pointed out, changing nothing. */
    hoveredId: string | null;
    /** Bring this candidate's row into view: set each time it is chosen over in the chart. */
    locate?: {
        id: string;
        n: number;
    } | null;
    /** The list that scrolls, for whoever has to put it back where it was. */
    listRef?: Ref<HTMLDivElement>;
    onSelect: (id: string) => void;
    onHover: (id: string | null) => void;
    /** A row got the focus (the keyboard arrived at it): the chart points out its candidate. */
    onFocusRow: (id: string) => void;
    t: (key: EraLocaleKey, params?: Record<string, unknown>) => string;
}
/**
 * One row per candidate, newest first; the baseline sits at the end. Hovering or focusing a row
 * points its candidate out — here and in the chart — and changes nothing; clicking it, or Enter
 * on it, chooses the candidate. A candidate chosen in the chart is found here.
 */
export declare function ProgressList({ rows, baseline, metric, primaryMetric, selectedId, hoveredId, locate, listRef, onSelect, onHover, onFocusRow, t }: Props): ReactElement;
export {};

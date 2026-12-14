import { type ReactElement } from 'react';
import type { FileContent, RunSummary, TaskSummary } from '../../wire.ts';
import type { Translate } from '../locales.ts';
import type { CandidateView, RunDetail as RunDetailState } from '../runstore.ts';
import type { DetailTab } from './UpstreamRunView.tsx';
interface Props {
    detail: RunDetailState;
    run: RunSummary;
    task: TaskSummary | undefined;
    candidate: CandidateView;
    tab: DetailTab;
    onSelect: (id: string) => void;
    onMetric: (metric: string) => void;
    loadFile: (path: string, maxBytes?: number) => Promise<FileContent>;
    t: Translate;
}
/**
 * A run of a task of the plugin's own (what versions before original entries started): its
 * rounds, the candidate scatter, the guard lines, and any candidate down to its diff, config,
 * log and artifacts. It is the plugin's search that is shown here, never an original entry's.
 *
 * The chart and the table find the same candidate: hovering or focusing points one out in both
 * and changes nothing, and choosing it — a click, or Enter — is what both and the detail then
 * show. The detail is opened on demand: a drawer over the analysis on a wide panel, a page of
 * its own on a narrow one. Closing it leaves the chart and the table exactly as they were.
 */
export declare function PluginRunView({ detail, run, task, candidate, tab, onSelect, onMetric, loadFile, t }: Props): ReactElement;
export {};

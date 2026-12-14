import type { ReactElement } from 'react';
import type { EntrySummary, FileContent, RunSummary, UpstreamRunDetail } from '../../wire.ts';
import type { Translate } from '../locales.ts';
import { type NextStep } from '../onboarding.ts';
import { type RunPhase } from '../runstate.ts';
export type DetailTab = 'main' | 'log' | 'info';
interface Props {
    run: RunSummary;
    detail: UpstreamRunDetail;
    phase: RunPhase;
    tab: DetailTab;
    /** The entry as it is listed now, for the labels it gives its groups; null once it is not listed any more. */
    entry: EntrySummary | null;
    machine: {
        name: string;
    };
    loadFile: (path: string, maxBytes?: number) => Promise<FileContent>;
    /** Brings a file back whole as a stream, whatever its size; null where that cannot be done (a service that predates it, the sample). */
    saveWhole: ((path: string) => Promise<void>) | null;
    notice: (text: string) => void;
    follow: boolean;
    onFollow: (value: boolean) => void;
    onTab: (tab: DetailTab) => void;
    /** What there is to do on this machine once the self-test passed. */
    next: NextStep | null;
    onNextProjects: () => void;
    onNextConditions: (entryId: string) => void;
    /** The read-only sample result (sample.ts): nothing of it is downloaded, and only the files it carries are looked at. */
    sample?: boolean;
    /** Open the new-experiment page filled from this run ("用此配置新建"). */
    onReuse: () => void;
    /** Open the read-only sample result in place of this run. */
    onSample: () => void;
    /** Start adding a server of the user's own. */
    onServers: () => void;
    t: Translate;
}
/**
 * An original-entry run as the entry left it, in the order its state asks for: a finished run
 * opens on its results, a failed one on why, a running one on its newest output; the raw log
 * and how it was started sit behind their own tabs. There are no rounds, candidates or guard
 * verdicts on this page: the entry reports none, and nothing here is counted or judged.
 */
export declare function UpstreamRunView({ run, detail, phase, tab, entry, machine, loadFile, saveWhole, notice, follow, onFollow, onTab, next, onNextProjects, onNextConditions, sample, onReuse, onSample, onServers, t }: Props): ReactElement;
export {};

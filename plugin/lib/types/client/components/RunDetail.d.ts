import { type ReactElement } from 'react';
import type { EntrySummary, FileContent, TargetStatus, TaskSummary } from '../../wire.ts';
import type { Translate } from '../locales.ts';
import type { PanelMemory } from '../memory.ts';
import { type RunKind } from '../runlist.ts';
import type { RunPhase } from '../runstate.ts';
import type { RunDetail as RunDetailState, RunStore } from '../runstore.ts';
interface Props {
    detail: RunDetailState;
    phase: RunPhase;
    /** The entry as listed on its machine now; null once it is not listed any more. */
    entry: EntrySummary | null;
    /** Whether the machine's entries were read at all (to tell "not listed" from "not read yet"). */
    entryRead: boolean;
    task: TaskSummary | undefined;
    names: {
        title: string;
        project: string;
        kind: RunKind;
    };
    machine: TargetStatus | undefined;
    runs: RunStore;
    memory: PanelMemory;
    loadFile: (path: string, maxBytes?: number) => Promise<FileContent>;
    /** Brings a file back whole as a stream, whatever its size; null where that cannot be done. */
    saveWhole: ((path: string) => Promise<void>) | null;
    onBack: () => void;
    onProjects: () => void;
    /** Open the project's conditions on the projects page. */
    onConditions: (entryId: string) => void;
    onReconnect: () => void;
    notice: (text: string) => void;
    t: Translate;
}
/**
 * One run, as its state asks to be seen: the title says what and where, the tabs say result /
 * log / how it was run, and the one action that changes something (stop, or leave the queue)
 * lives here and nowhere else. A run is looked at on the machine it lives on, whatever machine
 * a new experiment would go to.
 */
export declare function RunDetail(props: Props): ReactElement;
export {};

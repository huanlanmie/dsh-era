import { type ReactElement } from 'react';
import type { Translate } from '../locales.ts';
import { type ListedRun, type RunFilter, type RunKind } from '../runlist.ts';
export declare const KIND_LABEL: Record<RunKind, 'kind_mine' | 'kind_official' | 'kind_selftest' | 'kind_legacy'>;
interface Props {
    /** The runs the filter lets through, newest first. */
    runs: ListedRun[];
    /** How many there are without the filter. */
    total: number;
    selected: {
        target: string;
        runId: string;
    } | null;
    names: (run: ListedRun) => {
        title: string;
        project: string;
        kind: RunKind;
    };
    filter: RunFilter;
    onFilter: (patch: Partial<RunFilter>) => void;
    /** Look at a run (the keyboard moving through the list does this as it goes). */
    onSelect: (run: ListedRun) => void;
    /** Look at a run and bring its page to the front (what a click, Enter or Space does). */
    onOpen: (run: ListedRun) => void;
    machines: ReadonlyArray<{
        name: string;
        online: boolean;
    }>;
    /** The machines that could not be asked, with when their runs were last seen. */
    offline: ReadonlyArray<{
        name: string;
        syncedAt: number | null;
    }>;
    /** The run being looked at is not among those the filter lets through. */
    selectedHidden: boolean;
    onShowSelected: () => void;
    loaded: boolean;
    /** The machines shown may have runs older than what was read. */
    more: boolean;
    loadingMore: boolean;
    onLoadMore: () => void;
    t: Translate;
}
/**
 * The runs of every machine in one list: newest first, by status, machine or name. Choosing a
 * row is looking at that run; where a new experiment would run is decided elsewhere.
 */
export declare function RunList({ runs, total, selected, names, filter, onFilter, onSelect, onOpen, machines, offline, selectedHidden, onShowSelected, loaded, more, loadingMore, onLoadMore, t }: Props): ReactElement;
export {};

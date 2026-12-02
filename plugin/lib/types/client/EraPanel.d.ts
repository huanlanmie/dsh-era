import type { ReactElement } from 'react';
import type { EraSettingsView, TargetStatus } from '../wire.ts';
import type { Translate } from './locales.ts';
import { EraApi } from './api.ts';
export type EraTab = 'experiments' | 'tasks' | 'servers' | 'model';
export interface Banner {
    kind: 'error' | 'info';
    text: string;
}
/** A run another page asks the experiments page to open. */
export interface RunRef {
    runId: string;
    target: string | undefined;
}
/** What every page gets from the shell. */
export interface PageProps {
    api: EraApi;
    t: Translate;
    targets: TargetStatus[];
    settings: EraSettingsView | null;
    report: (error: unknown) => void;
    notice: (text: string) => void;
    /** Re-reads the settings and the target statuses after something changed. */
    reload: (signal?: AbortSignal) => Promise<void>;
    openTab: (tab: EraTab) => void;
}
/**
 * The ERA panel: a shell with four pages behind one banner — experiments (the dashboard),
 * tasks, servers and the generator. Settings live in the host half; this shell only holds
 * what the pages share (the settings view, the target statuses) and keeps it current.
 */
export declare function EraPanel({ t }: {
    t: Translate;
}): ReactElement;

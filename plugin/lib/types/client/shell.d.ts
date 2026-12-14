/**
 * What the shell (EraPanel) gives every page. Types only: a page imports them without pulling
 * the shell into its own module graph.
 */
import type { EraApi } from './api.ts';
import type { Translate } from './locales.ts';
import type { PanelMemory } from './memory.ts';
import type { RunStore } from './runstore.ts';
import type { EraSettingsView, TargetStatus } from '../wire.ts';
/** The four places of the panel. (`tasks` and `model` are what versions before the redesign called the last two.) */
export type EraTab = 'experiments' | 'projects' | 'servers' | 'settings';
/** A run another page asks the experiments page to open. */
export interface RunRef {
    runId: string;
    /** The machine it lives on; omitted means the default one. */
    target?: string;
}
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
    /** What the panel remembers while it is open: drafts, where the user was, deploy jobs. */
    memory: PanelMemory;
    /** The runs of every machine and the one being looked at. */
    runs: RunStore;
}

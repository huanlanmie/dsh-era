import type { EraSettingsView, TargetStatus } from '../../wire.ts';
import { type EraApi } from '../api.ts';
import type { PanelMemory } from '../memory.ts';
export declare function DeployWatcher({ api, memory, reload, report, settings, targets, }: {
    api: EraApi;
    memory: PanelMemory;
    reload: () => Promise<void>;
    report: (error: unknown) => void;
    settings: EraSettingsView | null;
    targets: TargetStatus[];
}): null;

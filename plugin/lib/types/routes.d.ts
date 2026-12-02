import type { Context } from '@deepseek-ai/cordis';
import type { ManagedTarget } from './registry.ts';
import { type EraParams, type EraSettingsView, type JobLog, type ModelTestReport, type SettingsPatch, type TargetConfig, type TargetStatus, type FsListing, type TargetDefaults, type TargetTestReport } from './wire.ts';
/** What the host half does for the route; `index.ts` wires it. */
export interface EraHost {
    settingsView(): EraSettingsView;
    /** `passwords`, by target name: '' forgets, a target left out keeps its password. */
    updateSettings(patch: SettingsPatch, apiKey?: string, passwords?: Record<string, string>): EraSettingsView;
    targets(): TargetStatus[];
    defaultTarget(): string | null;
    /** The managed target a call goes to (the default one when no name is given). */
    entry(name?: string): ManagedTarget | undefined;
    /** The worker environment of a run on this target: generator config and, if there is one, the key. */
    runEnv(entry: ManagedTarget): Record<string, string>;
    /** Makes sure the target has the current version of a task (a no-op on the target it lives on). */
    syncTask(entry: ManagedTarget, taskId: string): Promise<void>;
    /** Where tasks are created and read from: the local target if there is one, else the first. */
    taskSource(): ManagedTarget | undefined;
    testTarget(target: TargetConfig): Promise<TargetTestReport>;
    /** Starts a deploy in the background and returns its job id. */
    deploy(target: TargetConfig): string;
    jobLog(jobId: string, since?: number): JobLog;
    testModel(args: EraParams['model.test']): Promise<ModelTestReport>;
    /** The folders a target uses when its own are left empty. */
    targetDefaults(target: TargetConfig): TargetDefaults;
    /** One folder of a target: through its service when online, else over ssh or on this machine. */
    listFolder(where: FolderWhere, path: string, files: boolean): Promise<FsListing>;
    makeFolder(where: FolderWhere, path: string): Promise<string>;
    /** Records a server's host key the user decided to trust (first contact). */
    trustHostKey(host: string, port: number | undefined, line: string): {
        trusted: boolean;
        fingerprint: string;
    };
    trustedHosts(): readonly string[];
}
/** Where to list folders: a saved target by name, or a draft (a server not saved yet). */
export interface FolderWhere {
    target: string | undefined;
    draft: TargetConfig | undefined;
}
/** The method is the single path segment after the prefix; anything else is not a method. */
export declare function extractMethod(requestUrl: string | undefined): string | undefined;
/** Registers `/era/api` on `ctx.webServer` and returns the disposer. */
export declare function registerEraRoutes(ctx: Context, host: EraHost): () => void;
/** The web runtime's trust list, read per request (`ctx.get` is a lazy probe: the service is optional). */
export declare function trustedHostsOf(ctx: Context): () => readonly string[];

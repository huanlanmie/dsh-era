import type { Context } from '@deepseek-ai/cordis';
import type { ManagedTarget } from './registry.ts';
import { type EraMethod, type EraParams, type EraSettingsView, type JobLog, type ModelTestReport, type SettingsPatch, type TargetConfig, type TargetStatus, type FsListing, type TargetDefaults, type TargetTestReport, type TaskSyncResult, type DeployJobInfo } from './wire.ts';
/** The most a method's body may weigh. */
export declare function bodyLimitOf(method: EraMethod): number;
/** What a user is told whose service predates original entries. */
export declare const UPGRADE_NOTICE = "\u8FD9\u53F0\u673A\u5668\u4E0A\u7684 ERA \u670D\u52A1\u7248\u672C\u8F83\u65E7\uFF0C\u4E0D\u652F\u6301\u542F\u52A8\u539F\u7248\u5165\u53E3\uFF1A\u8BF7\u5148\u5728\u300C\u670D\u52A1\u5668\u300D\u9875\u5347\u7EA7\u8BE5\u673A\u5668\u7684\u670D\u52A1\uFF0C\u518D\u56DE\u6765\u542F\u52A8";
/** What a user is told whose service predates registering a project from the dashboard. */
export declare const REGISTRATION_NOTICE = "\u8FD9\u53F0\u673A\u5668\u4E0A\u7684 ERA \u670D\u52A1\u7248\u672C\u8F83\u65E7\uFF0C\u4E0D\u652F\u6301\u56FE\u5F62\u5316\u767B\u8BB0\uFF1A\u8BF7\u5148\u5728\u300C\u670D\u52A1\u5668\u300D\u9875\u90E8\u7F72 / \u66F4\u65B0\u8BE5\u673A\u5668\u7684\u670D\u52A1\uFF0C\u518D\u56DE\u6765\u767B\u8BB0";
/** What a user is told whose service predates downloading a file whole. */
export declare const FILE_NOTICE = "\u8FD9\u53F0\u673A\u5668\u4E0A\u7684 ERA \u670D\u52A1\u7248\u672C\u8F83\u65E7\uFF0C\u4E0D\u652F\u6301\u6574\u4EFD\u4E0B\u8F7D\uFF1A\u8BF7\u5148\u5728\u300C\u670D\u52A1\u5668\u300D\u9875\u90E8\u7F72 / \u66F4\u65B0\u8BE5\u673A\u5668\u7684\u670D\u52A1\uFF1B\u5B8C\u6574\u6587\u4EF6\u5728\u5B83\u6240\u5728\u7684\u8FD0\u884C\u76EE\u5F55\u91CC";
/** What a service can do beyond the plugin's own runs: each is a name in /health `capabilities`. */
export declare const CAPABILITY_ENTRIES = "entries";
export declare const CAPABILITY_REGISTRATION = "entry-registration";
export declare const CAPABILITY_FILE_STREAM = "file-stream";
/** Whether a health report, of any age, says the service has a capability. */
export declare function announces(health: unknown, capability: string): boolean;
/** Whether a service starts original entries: it says so in /health `capabilities`. */
export declare function announcesEntries(health: unknown): boolean;
/**
 * Asks whether the target's service has a capability. Its last health report settles it when that
 * says yes; otherwise it is asked now, so a service that was just upgraded is recognised at once,
 * and one that was never upgraded is told apart before anything reaches it.
 */
export declare function supports(entry: ManagedTarget, capability: string): Promise<boolean>;
/** Whether the target's service starts original entries. */
export declare function supportsEntries(entry: ManagedTarget): Promise<boolean>;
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
    /** Pushes a task to one machine by hand — the import a save makes, for that machine alone —
     * and says what became of it. No run comes of it. */
    syncTaskTo(entry: ManagedTarget, taskId: string): Promise<TaskSyncResult>;
    /** The deploys the host remembers, newest first (they outlive a restart of the host). */
    deployJobs(): DeployJobInfo[];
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

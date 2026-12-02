/**
 * The execution targets the host half currently manages: one client each, plus the resource that
 * reaches it — a supervised local service, an SSH tunnel, or nothing (a reachable URL).
 *
 * `apply(settings)` reconciles the managed set with the settings: a target that was added starts
 * right away, one that was removed stops, one that was edited restarts. Nothing waits for a
 * restart of DSH. A slow background probe keeps `online`, `detail` and the last health report
 * current for the dashboard.
 */
import type { Context } from '@deepseek-ai/cordis';
import { EraClient } from './era-client.ts';
import { EraSupervisor, type SupervisorStatus } from './supervisor.ts';
import { SshTunnel, type TunnelState } from './tunnels.ts';
import type { EraSettings, HealthResponse, TargetConfig, TargetDefaults, TargetStatus } from './wire.ts';
export interface ManagedTarget {
    readonly config: TargetConfig;
    readonly client: EraClient;
    online: boolean;
    /** The last connection problem in words, when the target is not online. */
    detail: string | null;
    health: HealthResponse | null;
    supervisorStatus(): SupervisorStatus | undefined;
}
export interface RegistryOptions {
    repositoryRoot: string;
    /** `<DSH home>/era`: the default place for the local service's runs, logs and user tasks. */
    dataHome: string;
    token: string | undefined;
    /** The ssh password of a target that logs in with one (saved, or given for this session). */
    passwordOf: (target: TargetConfig) => string;
    log: (message: string) => void;
}
/** Where a target keeps its folders when its own fields are left empty (what the form shows). */
export declare function targetDefaults(target: TargetConfig, opts: {
    dataHome: string;
    repositoryRoot: string;
}): TargetDefaults;
interface Entry extends ManagedTarget {
    config: TargetConfig;
    client: EraClient;
    online: boolean;
    detail: string | null;
    health: HealthResponse | null;
    supervisor?: EraSupervisor;
    tunnel?: SshTunnel;
    tunnelState: TunnelState;
    probe?: NodeJS.Timeout;
    probing: boolean;
    dispose: () => void;
}
/** Whether `pythonBin` names a runnable program (`era` on PATH only counts when PATH really has it). */
export declare function resolvesCommand(pythonBin: string): boolean;
/**
 * Resolves the local `era` launcher: an explicit path stays untouched; an empty value or bare
 * `era` prefers PATH and otherwise falls back to `<repo>/python/.venv` created by `uv sync`.
 */
export declare function resolveLocalPythonBin(pythonBin: string, repositoryRoot: string, platform?: NodeJS.Platform, hasCommand?: (cmd: string) => boolean): string;
export declare class TargetRegistry {
    private readonly ctx;
    private readonly entries;
    private readonly opts;
    constructor(ctx: Context, opts: RegistryOptions);
    /**
     * Reconciles the managed targets with the settings (see the module comment). A target in
     * `changed` is restarted even if its definition reads the same: its password, which is not part
     * of that definition, was replaced.
     */
    apply(settings: EraSettings, changed?: ReadonlySet<string>): void;
    resolve(name?: string): Entry | undefined;
    /** The target through which tasks are created and read: the local one if there is, else the first. */
    source(): Entry | undefined;
    status(): TargetStatus[];
    disposeAll(): void;
    private stop;
    private start;
    private startLocal;
    private startTunnel;
    private probe;
}
export {};

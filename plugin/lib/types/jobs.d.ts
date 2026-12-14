export interface Job {
    id: string;
    lines: string[];
    done: boolean;
    ok: boolean | null;
    exitCode: number | null;
    startedAt: number;
    /** What the job was for. */
    kind: 'deploy' | 'test';
    /** A deploy: the machine the service was deployed to. */
    target: string;
    /** A deploy: whether the server had a service when it began. */
    hadService: boolean;
    /** A restart of the host cut it short: how it ended is not known here. */
    interrupted: boolean;
}
export interface JobKind {
    kind?: 'deploy' | 'test';
    target?: string;
    hadService?: boolean;
}
export interface JobRegistryOptions {
    /** Where deploys are written to be read back after a restart; left out: memory only. */
    file?: string;
    now?: () => number;
    /** How long a save waits, so that a job printing fast is written once and not per line. */
    saveDelayMs?: number;
}
export declare class JobRegistry {
    private readonly jobs;
    private readonly file;
    private readonly now;
    private readonly saveDelayMs;
    private timer;
    private readonly flush;
    constructor(options?: JobRegistryOptions);
    create(kind?: JobKind): Job;
    get(id: string): Job | undefined;
    /** The deploys that are remembered, newest first (finished, failed, or cut short by a restart). */
    list(): Job[];
    append(job: Job, text: string): void;
    finish(job: Job, ok: boolean, exitCode: number | null): void;
    /**
     * Reads back what was written before a restart. A deploy that was still going then is marked
     * interrupted and is no longer "in progress": what became of the server is for the dashboard to
     * ask the server (its log is kept for the record).
     */
    restore(): void;
    /** Writes the record now, whole: a reader finds the old one or the new one. */
    saveNow(): void;
    private saveSoon;
    private prune;
}

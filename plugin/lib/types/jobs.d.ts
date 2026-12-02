export interface Job {
    id: string;
    lines: string[];
    done: boolean;
    ok: boolean | null;
    exitCode: number | null;
    startedAt: number;
}
export declare class JobRegistry {
    private readonly jobs;
    create(): Job;
    get(id: string): Job | undefined;
    append(job: Job, text: string): void;
    finish(job: Job, ok: boolean, exitCode: number | null): void;
    private prune;
}

/**
 * Reading a deploy that is over (plugin/src/client/components/DeployWatcher.tsx does it for each
 * the panel knows): its log, when it came from the host's record, and — when the record says a
 * restart of the host cut it short — what its server says is true of its service now.
 *
 * Each deploy is read on its own. What was asked for is kept only while it is still waited for:
 * the machine's deploy is still this one, no newer asking superseded it, and nothing was said
 * since. Another deploy's answer arriving while this one was on its way is no reason to drop it.
 */
import type { TargetConfig, TargetTestReport } from '../wire.ts';
import type { DeployMemory } from './memory.ts';
import { type DeployVerdict, type LocalService } from './serverform.ts';
/**
 * Whether a reading is still waited for: the machine's deploy is still this one, nothing was said
 * of it since, and no newer asking superseded it (asking again clears what was said, and is told
 * apart by `checks`).
 */
export declare function waitingFor(read: Pick<DeployMemory, 'jobId' | 'checks'>, now: DeployMemory | undefined): boolean;
/** What reading a deploy needs from outside: the host's answers, and where what was found goes. */
export interface SettledReader {
    /** The log of the job, whole. */
    log(jobId: string): Promise<{
        lines: string[];
    }>;
    /** Asks the machine what is true of its service now. */
    test(config: TargetConfig): Promise<TargetTestReport>;
    /** Keeps the log that was read. */
    keepLines(name: string, lines: readonly string[]): void;
    /** Says what became of the deploy. */
    say(name: string, verdict: DeployVerdict): void;
    /** Whether the deploy being read is still waited for (`waitingFor`). */
    current(): boolean;
}
/**
 * Reads one deploy that is over. Its log is read when it came from the host's record; its server
 * is asked when a restart cut it short and nothing was said of it yet. Nothing is assumed from the
 * record alone: a server that cannot be asked leaves the question open.
 *
 * Returns what went wrong in the reading itself, for the page to report, or null.
 */
export declare function readSettled(job: DeployMemory, reader: SettledReader, options: {
    config: TargetConfig | undefined;
    local: LocalService | null;
}): Promise<unknown | null>;

/**
 * The server form's rules: what a fresh machine of each kind starts as, what keeps it from being
 * saved, when what was tested no longer counts, and what a deploy's log says in so many words.
 * Pure functions (no React, no DOM), so they are tested without rendering the page.
 */
import type { TargetConfig, TargetKind, TargetTestReport } from '../wire.ts';
/** A server reached over ssh: the only kind a service is deployed to from here. */
export type SshTarget = TargetConfig & {
    kind: 'ssh';
};
export type DraftProblem = 'nameRequired' | 'nameDuplicate' | 'sshHostRequired' | 'addressInvalid';
/** A fresh draft of a given kind, with ports no existing target uses. */
export declare function newTarget(kind: TargetKind, existing: readonly TargetConfig[]): TargetConfig;
/** Splits extra ssh arguments on whitespace (quotes are not interpreted: none are needed here). */
export declare function splitArgs(text: string): string[];
/** The problem with the way a draft is reached (needed to test it), or null. */
export declare function addressProblem(draft: TargetConfig): 'sshHostRequired' | 'addressInvalid' | null;
/** The problem that keeps a draft from being saved, or null. */
export declare function draftProblem(draft: TargetConfig, others: readonly TargetConfig[]): DraftProblem | null;
/**
 * What a connection test says something about: the kind of place, its host, its login and — for
 * a place reached by address — the address. Two forms with the same key are reached the same way,
 * so a report of one holds for the other; a different key means the report is about a machine
 * that is no longer being configured.
 */
export declare function connectionKey(draft: TargetConfig, args: string, typedPassword: string): string;
/** Where a server's service is installed: the folder its reported folders lie in (`~/era`). */
export declare function installRoot(defaults: {
    runsDir: string;
}): string | null;
/** What the test of a machine is doing while nothing has answered yet. */
export declare function checkingNow(kind: TargetKind, draft: TargetConfig): 'checkingLocal' | 'checkingUrl' | 'checkingSshPassword' | 'checkingSshKey';
/** What becomes of a deploy once it failed, by what its log says in so many words. */
export type DeployRecovery = 'nothing-to-restore' | 'restored' | 'unknown';
/**
 * What a failed deploy says about the service that was running before. The installer writes
 * `Previous ERA service restored` when it put the old service back; a failed deploy of a server
 * that had a service and no such line leaves its state to be checked, not assumed.
 */
export declare function deployRecovery(lines: readonly string[], failed: boolean, hadService: boolean): DeployRecovery | null;
/**
 * What the local machine's service says of itself. The service a deploy installs is this one:
 * a server that answers as it does runs the new service, and one that answers otherwise — an
 * older version, or the same version number without what this one can do — runs what ran before.
 */
export interface LocalService {
    version: string;
    /** Its `/health` `capabilities`; absent from an older one. */
    capabilities?: string[];
}
/** What is true of a server once a deploy to it was cut short by a restart of the host. */
export type DeployVerdict = 
/** The service the deploy installs is running (the log says it came up, or the service answers as the installed one does). */
{
    kind: 'deployed';
    version: string;
}
/**
 * The service that ran before is what answers: it was never switched, or the installer put it
 * back (`restored`). `missing`: the version number is the same as the installed one's, and these
 * are what it cannot do — the reason it is told for the service that ran before.
 */
 | {
    kind: 'previous';
    version: string;
    restored: boolean;
    missing: string[];
}
/** The server can be reached, and no ERA service answers on the port. */
 | {
    kind: 'absent';
}
/** Nothing can be said: the server itself could not be asked (`detail`: why). */
 | {
    kind: 'unknown';
    detail: string;
};
/**
 * What became of a deploy that a restart of the host cut short. Nothing is assumed: the deploy's
 * own log says when the new service had come up, and otherwise the server's service is asked what
 * is running now (`report`: the connection test, with its health report). A server that cannot be
 * asked leaves the question open — "待确认", never a guess that it is fine.
 */
export declare function deployVerdict(deploy: {
    lines: readonly string[];
    hadService: boolean;
}, report: TargetTestReport | null, local: LocalService | null): DeployVerdict;
/**
 * The phase a deploy is in, by the last line of its log that names one. The installer reports no
 * stages of its own: these are read off what it prints, and anything it does not name is "still
 * going" with its latest output shown.
 */
export declare function deployStage(lines: readonly string[]): 'packing' | 'uploading' | 'installing' | 'starting' | null;

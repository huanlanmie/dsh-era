import { type Readable } from 'node:stream';
export interface SshResult {
    code: number;
    stdout: string;
    stderr: string;
}
/** How to log in to one server: all the host half needs to know about a target for ssh. */
export interface SshTarget {
    sshHost: string;
    sshArgs?: string[];
    auth?: 'key' | 'password';
    /** Only for `auth: 'password'`; the caller keeps it out of logs and files. */
    password?: string;
}
/** Where the host keeps the askpass helper and the known_hosts file of the plugin. */
export interface SshHome {
    dataHome: string;
}
/** The askpass helper for this platform, written once; it contains no secret. */
export declare function askpassHelper(dataHome: string): string;
/** The known_hosts file of the plugin (`<data home>/known_hosts`), when there is one. */
export declare function pluginKnownHosts(dataHome: string): string | undefined;
/** ssh options and environment for one target: batch mode for keys, askpass for passwords. */
export declare function sshInvocation(target: SshTarget, home: SshHome): {
    args: string[];
    env: NodeJS.ProcessEnv;
};
/** `ssh <target> <remote command>`, optionally feeding `input` to its stdin. */
export declare function runSsh(target: SshTarget & SshHome, remote: string, input?: Buffer | Readable, timeoutMs?: number, onOutput?: (chunk: string) => void): Promise<SshResult>;
export type LoginProbe = {
    ok: true;
} | {
    ok: false;
    reason: 'host-key';
    detail: string;
} | {
    ok: false;
    reason: 'denied';
    detail: string;
} | {
    ok: false;
    reason: 'other';
    detail: string;
};
/** Whether `target` can be logged into right now, and if not, which of the three usual reasons it is. */
export declare function probeLogin(target: SshTarget & SshHome): Promise<LoginProbe>;
export interface HostKey {
    /** The line as known_hosts wants it (`host keytype key`), under the name ssh will look up. */
    line: string;
    /** `SHA256:` followed by the base64 digest; what the user compares with the server. */
    fingerprint: string;
    /** The name the key is recorded under. */
    host: string;
}
/** The fingerprint of a public key line, the way `ssh-keygen -l` prints it.
 *  Accepts `keytype key` or a whole known_hosts line (`host keytype key`). */
export declare function fingerprintOf(line: string): string;
/**
 * Asks the server for its public host keys (first contact: nothing is trusted yet).
 * The extra ssh options are honoured the way ssh does: `HostName` says which machine to ask,
 * `HostKeyAlias` says under which name its key is recorded.
 */
export declare function scanHostKey(host: string, port?: number, sshArgs?: string[]): HostKey | undefined;
/** Records a host key the user decided to trust, in the plugin's known_hosts file. */
export declare function trustHostKey(dataHome: string, key: HostKey): void;
export interface RemoteEntry {
    name: string;
    path: string;
    kind: 'dir' | 'file';
    size: null;
}
export interface RemoteListing {
    path: string;
    parent: string | null;
    home: string;
    entries: RemoteEntry[];
    truncated: boolean;
}
/** One folder of the server, with a portable shell loop (names only). */
export declare function listRemoteFolder(target: SshTarget & SshHome, raw: string, files?: boolean): Promise<RemoteListing>;
/** Creates a folder on the server (with whatever parents it needs). */
export declare function makeRemoteFolder(target: SshTarget & SshHome, raw: string): Promise<string>;
export declare function sortEntries<T extends {
    name: string;
    kind: string;
}>(entries: T[]): T[];
/** A loopback port nobody is listening on right now (for a short-lived probe tunnel). */
export declare function freeLoopbackPort(): Promise<number>;

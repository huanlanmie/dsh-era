import type { TargetConfig, TargetTestReport } from './wire.ts';
export interface TarEntry {
    name: string;
    data: Buffer;
    directory?: boolean;
}
/** A ustar archive: 512-byte headers, octal fields, two zero blocks at the end. */
export declare function tar(entries: TarEntry[], mtime?: Date): Buffer;
/** The gzipped app tarball of one repository checkout. */
export declare function buildAppTarball(repoRoot: string): Buffer;
export interface DeployOutcome {
    ok: boolean;
    exitCode: number | null;
}
/** Installs or updates the service on `target` (kind ssh) and restarts it there. */
export declare function deployTarget(options: {
    target: TargetConfig;
    generatorKind: string;
    repoRoot: string;
    dataHome: string;
    /** The password to log in with, when the target uses one. */
    password?: string;
    log: (line: string) => void;
}): Promise<DeployOutcome>;
/**
 * Checks a target the way the "测试连接" button does: for ssh first the login (key or password),
 * then the service through a short-lived tunnel; the report says in plain words what to do next.
 * A server not met before gets its host key in the report, for the user to confirm or refuse.
 */
export declare function testTarget(options: {
    target: TargetConfig;
    /** Version of the local service, to tell whether the target needs an update. */
    localVersion: string | null;
    pythonBinResolves: (pythonBin: string) => boolean;
    dataHome: string;
    /** The password to log in with, when the target uses one. */
    password?: string;
}): Promise<TargetTestReport>;

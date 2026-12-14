import type { TargetConfig, TargetTestReport } from './wire.ts';
export declare function buildAppTarball(repoRoot: string, output: string): Promise<string>;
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

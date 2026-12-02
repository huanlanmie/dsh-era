export type SupervisorState = 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
export interface SupervisorStatus {
    state: SupervisorState;
    pid?: number;
    message?: string;
}
export interface EraSupervisorOptions {
    /** The command line of `era serve`, for example `['era.exe', 'serve', '--port', '8765']`. */
    command: string[];
    cwd?: string;
    env?: Record<string, string>;
    /** Folder receiving the service log; omitted disables logging to a file. */
    logDir?: string;
    /** Resolves once the service answers its health check. */
    probe: () => Promise<unknown>;
    /** How long `start()` waits for the health check before giving up. */
    healthTimeoutMs?: number;
    /** Called whenever the service process exits, with the resulting status. */
    onExit?: (status: SupervisorStatus) => void;
}
export declare class EraSupervisor {
    readonly options: EraSupervisorOptions;
    private child;
    private status;
    constructor(options: EraSupervisorOptions);
    getStatus(): SupervisorStatus;
    /** Spawns the service and waits until it answers the health check. */
    start(): Promise<void>;
    /** Stops the service. Running searches are worker subprocesses and keep going. */
    stop(): Promise<void>;
}

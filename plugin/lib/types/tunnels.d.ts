import { type SshHome, type SshTarget } from './ssh.ts';
export type TunnelState = 'stopped' | 'starting' | 'up' | 'retrying' | 'error';
export interface SshTunnelOptions extends SshTarget {
    /** Loopback port on THIS machine that forwards to the target's service. */
    localPort: number;
    /** The service's port on the target (default 18765). */
    remotePort?: number;
    /** Fired on every state change, for the host log. */
    onState?: (state: TunnelState, message?: string) => void;
}
export declare class SshTunnel {
    readonly options: SshTunnelOptions;
    readonly home: SshHome;
    private child;
    private state;
    private retryTimer;
    private attempt;
    private stoppedByUs;
    constructor(options: SshTunnelOptions, home: SshHome);
    getState(): TunnelState;
    /** The ssh command line, exposed for tests and for the settings card. */
    commandLine(): string[];
    start(): void;
    stop(): void;
    private setState;
    private spawn;
}

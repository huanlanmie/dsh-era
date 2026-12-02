import { type EraSettings, type EraSettingsView, type TargetConfig as TargetConfigWire } from './wire.ts';
export declare class SettingsError extends Error {
    constructor(message: string);
}
export declare class EraSettingsStore {
    readonly file: string;
    private current;
    /** Passwords the user chose not to save, by target name; gone when DSH exits. */
    private readonly session;
    /** Targets whose password the last update replaced (the tunnel must be restarted for them). */
    private passwordChanges;
    private readonly listeners;
    /** Set when the file was unreadable and a fallback (backup or seed) was used. */
    recovered: string | null;
    constructor(file: string, seed: () => EraSettings);
    private load;
    get(): EraSettings;
    /** The settings as the browser half may see them: never a stored key or password. */
    view(keyFromEnv: (name: string) => string | undefined): EraSettingsView;
    /** The password to reach a target with: the saved one, or the one given for this session only. */
    passwordOf(target: TargetConfigWire): string;
    /**
     * Applies a patch (nested objects replaced whole) and persists the result.
     * `apiKey`: undefined keeps the stored key, an empty string forgets it, anything else stores it.
     * `passwords`, by target name, work the same way for a target's ssh password; a target the
     * map leaves out keeps whatever it had. A password is written to the file only when the
     * target says `savePassword` (the default); otherwise it lives in memory for this session.
     */
    update(patch: Partial<Omit<EraSettings, 'generator'>> & {
        generator?: Partial<EraSettings['generator']>;
    }, apiKey?: string, passwords?: Record<string, string>): EraSettings;
    /** The targets whose password the last update replaced; reading clears the list. */
    takePasswordChanges(): ReadonlySet<string>;
    subscribe(listener: () => void): () => void;
    private write;
    /** Puts `next` in place atomically, without touching the backup. */
    private replace;
}
/** What the store falls back to when there is nothing to migrate and nothing to restore. */
export declare function defaultSettings(): EraSettings;
/** True when two target definitions mean the same thing (no reconnect needed). */
export declare function sameTarget(a: unknown, b: unknown): boolean;
export declare function fileExists(path: string): boolean;

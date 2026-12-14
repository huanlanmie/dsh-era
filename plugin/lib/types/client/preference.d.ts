/**
 * What the panel keeps between two openings: where the user was, and a few choices that harm
 * nobody. A draft, a prompt, a credential or a private path is never written here — those live
 * in the session only (see memory.ts).
 */
import type { EraTab } from './shell.ts';
/** `null`: the first-run guide is still to be shown. */
export type Onboarding = 'skipped' | 'done';
export declare const preference: {
    appearance(): "light" | "dark" | undefined;
    saveAppearance(value: "light" | "dark"): void;
    tab(): EraTab;
    saveTab(tab: EraTab): void;
    /** The run the user last looked at, as its key (machine and run id); null when none was chosen. */
    lastRun(): string | null;
    saveLastRun(key: string): void;
    onboarding(): Onboarding | null;
    saveOnboarding(value: Onboarding): void;
    followLog(): boolean;
    saveFollowLog(value: boolean): void;
};
